import Foundation
import SwiftUI

// MARK: - Live Lineup (live.json)

struct LiveResponse: Decodable {
    let ch: [Channel]
}

struct Channel: Identifiable, Hashable, Decodable {
    let n: Int
    let id: String
    let name: String
    let call: String?
    let tag: String?
    let g: [String]?
    let sty: [String]?
    let cat: String?
    let hls: [String]?
    let hevc: Bool?
    let hi10: Bool?
    let httponly: Bool?

    var hasLiveHLS: Bool {
        guard let streams = hls else { return false }
        return !streams.isEmpty && streams.contains(where: { !$0.hasPrefix("yql:") })
    }

    var playableStreams: [URL] {
        (hls ?? [])
            .filter { !$0.hasPrefix("yql:") }
            .compactMap { URL(string: $0) }
    }

    var logoURL: URL? {
        URL(string: "https://chasebdillard-ai.github.io/cable/logos/\(id).png")
    }

    var displayCall: String {
        if let call, !call.isEmpty { return call }
        return String(name.prefix(4)).uppercased()
    }

    var accentColor: Color {
        if let sty, sty.count >= 2, let c = Color(hex: sty[1]) {
            return c
        }
        return Color(hex: "#ffcc00") ?? .yellow
    }

    var backgroundColor: Color {
        if let sty, let first = sty.first, let c = Color(hex: first) {
            return c
        }
        return Color(red: 0.08, green: 0.11, blue: 0.20)
    }

    var category: ChannelCategory {
        if n >= 900 && n <= 999 { return .vevo }
        let c = (cat ?? "").lowercased()
        let genres = (g ?? []).map { $0.lowercased() }
        if c == "news" || genres.contains("news") || genres.contains("weather") { return .news }
        if c == "sports" || genres.contains("sports") || genres.contains("wrestling") { return .sports }
        if c == "movies" || genres.contains("movie") || genres.contains("movies") || genres.contains("cinema") { return .movies }
        if c == "kids" || genres.contains("kids") || genres.contains("family") || genres.contains("animation") { return .kids }
        if c == "music" || genres.contains("music") { return .music }
        if c == "scifi" || genres.contains("sci-fi") || genres.contains("horror") { return .scifi }
        if c == "doc" || genres.contains("documentary") || genres.contains("nature") || genres.contains("history") { return .documentary }
        if c == "lifestyle" || genres.contains("lifestyle") || genres.contains("home") || genres.contains("food") { return .lifestyle }
        return .entertainment
    }
}

enum ChannelCategory: String, CaseIterable, Identifiable {
    case all = "All"
    case favorites = "Favorites"
    case vevo = "Vevo 900s"
    case movies = "Movies"
    case entertainment = "Entertainment"
    case news = "News"
    case sports = "Sports"
    case scifi = "Sci-Fi & Horror"
    case kids = "Kids & Family"
    case documentary = "Documentary"
    case lifestyle = "Lifestyle"
    case music = "Music"

    var id: String { rawValue }

    var icon: String {
        switch self {
        case .all: return "tv"
        case .favorites: return "star.fill"
        case .vevo: return "music.note.tv"
        case .movies: return "film"
        case .entertainment: return "sparkles.tv"
        case .news: return "newspaper"
        case .sports: return "sportscourt"
        case .scifi: return "moon.stars"
        case .kids: return "face.smiling"
        case .documentary: return "globe.americas"
        case .lifestyle: return "house"
        case .music: return "music.note"
        }
    }
}

// MARK: - Electronic Program Guide (epg.json)

struct EPGResponse: Decodable {
    let built: TimeInterval?
    let until: TimeInterval?
    let ch: [String: EPGChannel]?
    let fb: [String: [String]]?
}

struct EPGChannel: Decodable {
    let p: [EPGProgram]
}

struct EPGProgram: Identifiable, Hashable, Decodable {
    let start: TimeInterval
    let end: TimeInterval
    let title: String
    let subtitle: String
    let description: String

    var id: String { "\(Int(start))-\(title)" }

    init(start: TimeInterval, end: TimeInterval, title: String, subtitle: String = "", description: String = "") {
        self.start = start
        self.end = end
        self.title = title
        self.subtitle = subtitle
        self.description = description
    }

    init(from decoder: Decoder) throws {
        var container = try decoder.unkeyedContainer()
        let startVal = (try? container.decode(Double.self)) ?? Double((try? container.decode(Int.self)) ?? 0)
        let endVal = (try? container.decode(Double.self)) ?? Double((try? container.decode(Int.self)) ?? 0)
        let titleVal = (try? container.decode(String.self)) ?? ""
        let subVal = (try? container.decode(String.self)) ?? ""
        let descVal = (try? container.decode(String.self)) ?? ""
        self.start = startVal
        self.end = endVal
        self.title = titleVal
        self.subtitle = subVal
        self.description = descVal
    }

    func progress(at now: Date) -> Double {
        let t = now.timeIntervalSince1970
        let duration = max(1, end - start)
        return min(1, max(0, (t - start) / duration))
    }

    var timeRangeText: String {
        let fmt = DateFormatter()
        fmt.dateFormat = "h:mm a"
        let s = fmt.string(from: Date(timeIntervalSince1970: start))
        let e = fmt.string(from: Date(timeIntervalSince1970: end))
        return "\(s) – \(e)"
    }
}

// MARK: - Color Hex Helper

extension Color {
    init?(hex: String) {
        var cleaned = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if cleaned.hasPrefix("#") { cleaned.removeFirst() }
        if cleaned.count == 3 {
            cleaned = cleaned.map { "\($0)\($0)" }.joined()
        }
        guard cleaned.count == 6, let val = UInt64(cleaned, radix: 16) else { return nil }
        let r = Double((val >> 16) & 0xFF) / 255.0
        let g = Double((val >> 8) & 0xFF) / 255.0
        let b = Double(val & 0xFF) / 255.0
        self.init(red: r, green: g, blue: b)
    }
}
