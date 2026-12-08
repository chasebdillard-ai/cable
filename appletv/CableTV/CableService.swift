import Foundation
import Combine

@MainActor
final class CableService: ObservableObject {
    static let liveURL = URL(string: "https://chasebdillard-ai.github.io/cable/live.json")!
    static let epgURL = URL(string: "https://chasebdillard-ai.github.io/cable/epg.json")!

    @Published private(set) var channels: [Channel] = []
    @Published private(set) var epgChannels: [String: [EPGProgram]] = [:]
    @Published private(set) var epgFallbacks: [String: [String]] = [:]
    @Published private(set) var isLoading = false
    @Published private(set) var errorMessage: String?
    @Published private(set) var lastUpdated: Date?

    @Published var favoriteIDs: Set<String> = []
    @Published var recentIDs: [String] = []
    @Published var lastChannelID: String?
    @Published var autoPlayOnLaunch: Bool = true
    @Published var showCornerBug: Bool = true

    private let defaults = UserDefaults.standard
    private let favKey = "cable_tvos_favorites"
    private let recentKey = "cable_tvos_recent"
    private let lastChKey = "cable_tvos_last_ch"
    private let autoPlayKey = "cable_tvos_autoplay"
    private let bugKey = "cable_tvos_bug"

    private var refreshTask: Task<Void, Never>?

    init() {
        loadPreferences()
    }

    deinit {
        refreshTask?.cancel()
    }

    // MARK: - Loading Lineup & EPG

    func loadAll(force: Bool = false) async {
        if isLoading && !force { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            async let liveReq = fetchData(from: Self.liveURL)
            async let epgReq = fetchData(from: Self.epgURL)

            let (liveData, epgData) = try await (liveReq, epgReq)
            let decoder = JSONDecoder()

            let liveResp = try decoder.decode(LiveResponse.self, from: liveData)
            // Keep all live HLS channels (tvOS plays HLS natively via AVPlayer; YouTube channels have no hls array)
            self.channels = liveResp.ch
                .filter { $0.hasLiveHLS && $0.httponly != true }
                .sorted { $0.n < $1.n }

            if let epgResp = try? decoder.decode(EPGResponse.self, from: epgData) {
                var parsed: [String: [EPGProgram]] = [:]
                for (id, ch) in (epgResp.ch ?? [:]) {
                    parsed[id] = ch.p.sorted { $0.start < $1.start }
                }
                self.epgChannels = parsed
                self.epgFallbacks = epgResp.fb ?? [:]
            }

            self.lastUpdated = Date()
            schedulePeriodicEPGRefresh()
        } catch {
            self.errorMessage = "Couldn't load the Cable lineup. Check your network connection and try again."
        }
    }

    func refreshEPGOnly() async {
        do {
            let epgData = try await fetchData(from: Self.epgURL)
            let epgResp = try JSONDecoder().decode(EPGResponse.self, from: epgData)
            var parsed: [String: [EPGProgram]] = [:]
            for (id, ch) in (epgResp.ch ?? [:]) {
                parsed[id] = ch.p.sorted { $0.start < $1.start }
            }
            self.epgChannels = parsed
            self.epgFallbacks = epgResp.fb ?? [:]
            self.lastUpdated = Date()
        } catch {
            // Keep existing guide data silently on background refresh failure
        }
    }

    private func fetchData(from url: URL) async throws -> Data {
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        req.setValue("CableAppleTV/1.0", forHTTPHeaderField: "User-Agent")
        let (data, resp) = try await URLSession.shared.data(for: req)
        if let http = resp as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            throw URLError(.badServerResponse)
        }
        return data
    }

    private func schedulePeriodicEPGRefresh() {
        refreshTask?.cancel()
        refreshTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 15 * 60 * 1_000_000_000)
                if Task.isCancelled { break }
                await self?.refreshEPGOnly()
            }
        }
    }

    // MARK: - EPG Queries

    func currentProgram(for channel: Channel, at date: Date = Date()) -> EPGProgram {
        let now = date.timeIntervalSince1970
        if let list = epgChannels[channel.id],
           let hit = list.first(where: { $0.start <= now && $0.end > now }) {
            return hit
        }
        return fallbackProgram(for: channel, at: date)
    }

    func nextProgram(for channel: Channel, at date: Date = Date()) -> EPGProgram? {
        let now = date.timeIntervalSince1970
        guard let list = epgChannels[channel.id] else { return nil }
        return list.first(where: { $0.start > now })
    }

    func programs(for channel: Channel, from startDate: Date, hours: Int = 3) -> [EPGProgram] {
        let start = startDate.timeIntervalSince1970
        let end = start + Double(hours * 3600)
        if let list = epgChannels[channel.id] {
            let matching = list.filter { $0.end > start && $0.start < end }
            if !matching.isEmpty { return matching }
        }
        return [fallbackProgram(for: channel, at: startDate, duration: Double(hours * 3600))]
    }

    private func fallbackProgram(for channel: Channel, at date: Date, duration: TimeInterval = 3600) -> EPGProgram {
        let floored = floor(date.timeIntervalSince1970 / 1800) * 1800
        if let fb = epgFallbacks[channel.id], !fb.isEmpty {
            let title = fb[0]
            let desc = fb.count > 1 ? fb[1] : (channel.tag ?? "Live broadcast")
            return EPGProgram(start: floored, end: floored + duration, title: title, subtitle: "", description: desc)
        }
        return EPGProgram(
            start: floored,
            end: floored + duration,
            title: channel.name,
            subtitle: "",
            description: channel.tag ?? "Live broadcast on Cable"
        )
    }

    // MARK: - Channel Lookups & Categories

    func channel(byID id: String?) -> Channel? {
        guard let id else { return nil }
        return channels.first { $0.id == id }
    }

    func channel(byNumber num: Int) -> Channel? {
        channels.first { $0.n == num }
    }

    func adjacentChannel(from current: Channel, offset: Int) -> Channel? {
        guard !channels.isEmpty else { return nil }
        guard let idx = channels.firstIndex(of: current) else { return channels.first }
        let nextIdx = (idx + offset % channels.count + channels.count) % channels.count
        return channels[nextIdx]
    }

    func channels(in category: ChannelCategory) -> [Channel] {
        switch category {
        case .all:
            return channels
        case .favorites:
            return channels.filter { favoriteIDs.contains($0.id) }
        default:
            return channels.filter { $0.category == category }
        }
    }

    var favoriteChannels: [Channel] {
        channels.filter { favoriteIDs.contains($0.id) }
    }

    var recentChannels: [Channel] {
        recentIDs.compactMap { id in channels.first { $0.id == id } }
    }

    func search(_ query: String) -> [Channel] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return channels }
        let now = Date()
        return channels.filter { ch in
            if String(ch.n).contains(q) { return true }
            if ch.name.lowercased().contains(q) { return true }
            if ch.displayCall.lowercased().contains(q) { return true }
            if (ch.tag ?? "").lowercased().contains(q) { return true }
            if ch.category.rawValue.lowercased().contains(q) { return true }
            let prog = currentProgram(for: ch, at: now)
            return prog.title.lowercased().contains(q)
        }
    }

    // MARK: - Persistence

    func toggleFavorite(_ channel: Channel) {
        if favoriteIDs.contains(channel.id) {
            favoriteIDs.remove(channel.id)
        } else {
            favoriteIDs.insert(channel.id)
        }
        defaults.set(Array(favoriteIDs), forKey: favKey)
    }

    func isFavorite(_ channel: Channel) -> Bool {
        favoriteIDs.contains(channel.id)
    }

    func recordWatch(_ channel: Channel) {
        lastChannelID = channel.id
        defaults.set(channel.id, forKey: lastChKey)
        recentIDs.removeAll { $0 == channel.id }
        recentIDs.insert(channel.id, at: 0)
        if recentIDs.count > 20 { recentIDs = Array(recentIDs.prefix(20)) }
        defaults.set(recentIDs, forKey: recentKey)
    }

    func clearRecents() {
        recentIDs = []
        defaults.removeObject(forKey: recentKey)
    }

    func setAutoPlay(_ enabled: Bool) {
        autoPlayOnLaunch = enabled
        defaults.set(enabled, forKey: autoPlayKey)
    }

    func setCornerBug(_ enabled: Bool) {
        showCornerBug = enabled
        defaults.set(enabled, forKey: bugKey)
    }

    private func loadPreferences() {
        if let savedFavs = defaults.stringArray(forKey: favKey) {
            favoriteIDs = Set(savedFavs)
        }
        if let savedRecent = defaults.stringArray(forKey: recentKey) {
            recentIDs = savedRecent
        }
        lastChannelID = defaults.string(forKey: lastChKey)
        if defaults.object(forKey: autoPlayKey) != nil {
            autoPlayOnLaunch = defaults.bool(forKey: autoPlayKey)
        }
        if defaults.object(forKey: bugKey) != nil {
            showCornerBug = defaults.bool(forKey: bugKey)
        }
    }
}
