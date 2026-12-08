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
    @Published var startupScreen: StartupScreen = .home
    @Published var pictureSize: PictureSize = .normal
    @Published var sleepDuration: SleepDuration = .off
    @Published var multiviewCount: Int = 2
    @Published var showCornerBug: Bool = true
    @Published var eraTheme: CableEra = .modern
    @Published var localMarket: LocalMarket = LocalMarket.detectByTimezone()
    @Published var bottomLineMode: BottomLineMode = .all
    @Published var localWeatherText: String = ""
    @Published var tickerHeadlines: [TickerHeadline] = []
    @Published var sleepAlertMessage: String?

    private let defaults = UserDefaults.standard
    private let favKey = "cable_tvos_favorites"
    private let recentKey = "cable_tvos_recent"
    private let lastChKey = "cable_tvos_last_ch"
    private let startKey = "cable_tvos_start_screen"
    private let pzKey = "cable_tvos_picture_size"
    private let mvKey = "cable_tvos_mv_count"
    private let bugKey = "cable_tvos_bug"
    private let themeKey = "cable_tvos_theme"
    private let localKey = "cable_tvos_local_market"
    private let tickerKey = "cable_tvos_ticker"

    private var refreshTask: Task<Void, Never>?
    private var sleepTask: Task<Void, Never>?

    init() {
        loadPreferences()
    }

    deinit {
        refreshTask?.cancel()
        sleepTask?.cancel()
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
            Task { await self.refreshTickerAndWeather() }
        } catch {
            self.errorMessage = "Couldn't load the Cable lineup. Check your Wi-Fi or Ethernet connection and try again."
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
        } catch {}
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

    func programs(for channel: Channel, windowStart: TimeInterval, windowEnd: TimeInterval) -> [EPGProgram] {
        if let list = epgChannels[channel.id] {
            let matching = list.filter { $0.end > windowStart && $0.start < windowEnd }
            if !matching.isEmpty { return matching }
        }
        return [fallbackProgram(for: channel, at: Date(timeIntervalSince1970: windowStart), duration: windowEnd - windowStart)]
    }

    private func fallbackProgram(for channel: Channel, at date: Date, duration: TimeInterval = 3600) -> EPGProgram {
        let floored = floor(date.timeIntervalSince1970 / 1800) * 1800
        if let fb = epgFallbacks[channel.id], !fb.isEmpty {
            let title = fb[0]
            let desc = fb.count > 1 ? fb[1] : (channel.tag ?? "LIVE network feed")
            return EPGProgram(start: floored, end: floored + duration, title: title, subtitle: "", description: desc)
        }
        return EPGProgram(
            start: floored,
            end: floored + duration,
            title: "\(channel.name) – Live",
            subtitle: "",
            description: channel.tag ?? "LIVE network feed"
        )
    }

    // MARK: - Channel Lookups, Spotlights & Categories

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
        case .myChannels:
            return favoriteChannels
        case .myLocals:
            return localChannels
        default:
            return channels.filter { $0.matches(category: category) }
        }
    }

    var localChannels: [Channel] {
        var out: [Channel] = []
        for id in localMarket.channelIDs {
            if let ch = channel(byID: id) {
                out.append(ch)
            }
        }
        return out
    }

    /// Featured spotlight rotation for Home hero (matches Cable's spotlight carousel).
    var spotlightChannels: [Channel] {
        var picks: [Channel] = []
        let preferredIDs = [lastChannelID, "moviesphere", "cinevault80s", "universalmonsters", "bbcearth", "vevopop", "dust", "lego"]
        for pid in preferredIDs {
            if let ch = channel(byID: pid), !picks.contains(ch) {
                picks.append(ch)
            }
        }
        for ch in channels where picks.count < 6 {
            if !picks.contains(ch) { picks.append(ch) }
        }
        return Array(picks.prefix(6))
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
            let prog = currentProgram(for: ch, at: now)
            return prog.title.lowercased().contains(q) || prog.description.lowercased().contains(q)
        }
    }

    // MARK: - Persistence & Sleep Timer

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

    func cycleStartupScreen() {
        startupScreen = startupScreen.next
        defaults.set(startupScreen.rawValue, forKey: startKey)
    }

    func cyclePictureSize() {
        pictureSize = pictureSize.next
        defaults.set(pictureSize.rawValue, forKey: pzKey)
    }

    func toggleMultiviewCount() {
        multiviewCount = (multiviewCount == 2) ? 4 : 2
        defaults.set(multiviewCount, forKey: mvKey)
    }

    func toggleCornerBug() {
        showCornerBug.toggle()
        defaults.set(showCornerBug, forKey: bugKey)
    }

    func cycleEraTheme() {
        let nextEra = eraTheme.next
        CableTheme.active = nextEra
        eraTheme = nextEra
        defaults.set(nextEra.rawValue, forKey: themeKey)
    }

    func cycleLocalMarket() {
        localMarket = localMarket.next
        localWeatherText = ""
        defaults.set(localMarket.rawValue, forKey: localKey)
        Task { await refreshTickerAndWeather() }
    }

    func cycleBottomLineMode() {
        bottomLineMode = bottomLineMode.next
        defaults.set(bottomLineMode.rawValue, forKey: tickerKey)
        if bottomLineMode != .off {
            Task { await refreshTickerAndWeather() }
        }
    }

    func refreshTickerAndWeather() async {
        // 1. Fetch Local Weather from NWS Weather.gov (US)
        let coords = localMarket.coords
        if localMarket != .tor,
           let ptsURL = URL(string: String(format: "https://api.weather.gov/points/%.4f,%.4f", coords.lat, coords.lon)) {
            if let data = try? await fetchData(from: ptsURL),
               let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               let props = obj["properties"] as? [String: Any],
               let fStr = props["forecast"] as? String,
               let fURL = URL(string: fStr),
               let fData = try? await fetchData(from: fURL),
               let fObj = try? JSONSerialization.jsonObject(with: fData) as? [String: Any],
               let fProps = fObj["properties"] as? [String: Any],
               let periods = fProps["periods"] as? [[String: Any]],
               let p0 = periods.first {
                let temp = p0["temperature"] as? Int ?? 0
                let short = (p0["shortForecast"] as? String) ?? "Fair"
                self.localWeatherText = "\(temp)°F \(short)"
            }
        }

        // 2. Build BottomLine Ticker headlines (Local Weather + ESPN Scores + On Cable Now)
        var items: [TickerHeadline] = []
        let wxDesc = localWeatherText.isEmpty ? "Local Smart Dial Ready" : localWeatherText
        items.append(TickerHeadline(tag: "LOCAL WX", text: "\(localMarket.cityState.uppercased()) · \(wxDesc)", kind: "wx"))

        if bottomLineMode == .all || bottomLineMode == .sports {
            let leagues: [(String, String)] = [
                ("NFL", "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard"),
                ("NBA", "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard"),
                ("NHL", "https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard"),
                ("MLB", "https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard")
            ]
            for (tag, urlStr) in leagues {
                guard let u = URL(string: urlStr),
                      let data = try? await fetchData(from: u),
                      let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                      let events = obj["events"] as? [[String: Any]] else { continue }
                for ev in events.prefix(4) {
                    guard let comps = ev["competitions"] as? [[String: Any]],
                          let comp = comps.first,
                          let competitors = comp["competitors"] as? [[String: Any]],
                          competitors.count >= 2 else { continue }
                    let away = competitors.first(where: { ($0["homeAway"] as? String) == "away" }) ?? competitors[1]
                    let home = competitors.first(where: { ($0["homeAway"] as? String) == "home" }) ?? competitors[0]
                    let aTeam = (away["team"] as? [String: Any])?["abbreviation"] as? String ?? ""
                    let hTeam = (home["team"] as? [String: Any])?["abbreviation"] as? String ?? ""
                    let statusObj = (comp["status"] as? [String: Any])?["type"] as? [String: Any]
                    let detail = (statusObj?["shortDetail"] as? String) ?? ""
                    let state = (statusObj?["state"] as? String) ?? "pre"
                    let aScore = (away["score"] as? String) ?? "0"
                    let hScore = (home["score"] as? String) ?? "0"
                    let line = state == "pre"
                        ? "\(aTeam) @ \(hTeam) · \(detail)"
                        : "\(aTeam) \(aScore) - \(hTeam) \(hScore) (\(detail))"
                    items.append(TickerHeadline(tag: tag, text: line, kind: "sc"))
                }
            }
        }

        if bottomLineMode == .all || bottomLineMode == .cable {
            let featured = Array(localMarket.channelIDs.prefix(2)) + ["foxsports", "cbssportshq", "abcnewslive", "cbsnews247", "moviesphere", "ion"]
            var seen: Set<String> = []
            for cid in featured where !seen.contains(cid) {
                guard let ch = channel(byID: cid) else { continue }
                seen.insert(cid)
                let prog = currentProgram(for: ch)
                items.append(TickerHeadline(tag: "CH \(ch.n)", text: "\(ch.name) · \(prog.title)", kind: "on"))
            }
        }

        self.tickerHeadlines = items
    }

    func cycleSleepTimer(onSleep: @escaping () -> Void) {
        sleepDuration = sleepDuration.next
        sleepTask?.cancel()
        sleepAlertMessage = nil
        guard sleepDuration != .off else { return }
        let minutes = sleepDuration.rawValue
        sleepTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(minutes) * 60 * 1_000_000_000)
            guard !Task.isCancelled else { return }
            self?.sleepAlertMessage = "Sleep timer reached (\(minutes) min). Press Keep watching to resume."
            self?.sleepDuration = .off
            onSleep()
        }
    }

    private func loadPreferences() {
        if let savedFavs = defaults.stringArray(forKey: favKey) {
            favoriteIDs = Set(savedFavs)
        }
        if let savedRecent = defaults.stringArray(forKey: recentKey) {
            recentIDs = savedRecent
        }
        lastChannelID = defaults.string(forKey: lastChKey)
        if let rawStart = defaults.string(forKey: startKey), let s = StartupScreen(rawValue: rawStart) {
            startupScreen = s
        }
        if let rawPZ = defaults.string(forKey: pzKey), let p = PictureSize(rawValue: rawPZ) {
            pictureSize = p
        }
        let savedMV = defaults.integer(forKey: mvKey)
        if savedMV == 2 || savedMV == 4 { multiviewCount = savedMV }
        if defaults.object(forKey: bugKey) != nil {
            showCornerBug = defaults.bool(forKey: bugKey)
        }
        if let rawTheme = defaults.string(forKey: themeKey), let era = CableEra(rawValue: rawTheme) {
            eraTheme = era
            CableTheme.active = era
        }
        if let rawLocal = defaults.string(forKey: localKey), let mkt = LocalMarket(rawValue: rawLocal) {
            localMarket = mkt
        }
        if let rawTicker = defaults.string(forKey: tickerKey), let bm = BottomLineMode(rawValue: rawTicker) {
            bottomLineMode = bm
        }
    }
}
