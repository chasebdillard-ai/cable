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
    let cats: [String]
    let hls: [String]?
    let hevc: Bool?
    let hi10: Bool?
    let httponly: Bool?
    let radio: Bool?
    let freq: String?

    enum CodingKeys: String, CodingKey {
        case n, id, name, call, tag, g, sty, cat, hls, hevc, hi10, httponly, radio, freq
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.n = try c.decode(Int.self, forKey: .n)
        self.id = try c.decode(String.self, forKey: .id)
        self.name = try c.decode(String.self, forKey: .name)
        self.call = try c.decodeIfPresent(String.self, forKey: .call)
        self.tag = try c.decodeIfPresent(String.self, forKey: .tag)
        self.g = try c.decodeIfPresent([String].self, forKey: .g)
        self.sty = try c.decodeIfPresent([String].self, forKey: .sty)
        self.hls = try c.decodeIfPresent([String].self, forKey: .hls)
        self.hevc = try c.decodeIfPresent(Bool.self, forKey: .hevc)
        self.hi10 = try c.decodeIfPresent(Bool.self, forKey: .hi10)
        self.httponly = try c.decodeIfPresent(Bool.self, forKey: .httponly)
        self.radio = try c.decodeIfPresent(Bool.self, forKey: .radio)
        self.freq = try c.decodeIfPresent(String.self, forKey: .freq)

        // live.json stores "cat" as either a String or [String]
        if let single = try? c.decodeIfPresent(String.self, forKey: .cat) {
            self.cats = [single]
        } else if let many = try? c.decodeIfPresent([String].self, forKey: .cat) {
            self.cats = many
        } else {
            self.cats = []
        }
    }

    var isRadio: Bool { radio == true }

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

    var whiteLogoURL: URL? {
        URL(string: "https://chasebdillard-ai.github.io/cable/logos/\(id)-w.png")
    }

    var displayCall: String {
        if let call, !call.isEmpty { return call }
        return String(name.prefix(4)).uppercased()
    }

    var accentColor: Color {
        if let sty, sty.count >= 2, let c = Color(hex: sty[1]) {
            return c
        }
        return CableTheme.red2
    }

    var backgroundColor: Color {
        if let sty, let first = sty.first, let c = Color(hex: first) {
            return c
        }
        return CableTheme.s2
    }

    func matches(category: ChannelCategory) -> Bool {
        let lowerCats = cats.map { $0.lowercased() }
        let genres = (g ?? []).map { $0.lowercased() }
        let lowerTag = (tag ?? "").lowercased()
        let lowerName = name.lowercased()

        switch category {
        case .all:
            return true
        case .myChannels:
            return false // handled by CableService.favoriteIDs
        case .myLocals:
            return false // handled by CableService.localMarket
        case .radio:
            return isRadio || lowerCats.contains("radio") || genres.contains("radio")
        case .vevo:
            return n >= 900 && n <= 999
        case .sports:
            return lowerCats.contains("sports") || genres.contains("sports") || lowerName.contains("sports") || lowerName.contains("nfl") || lowerName.contains("nba") || lowerName.contains("mlb") || lowerName.contains("golf") || lowerName.contains("racing")
        case .news:
            return lowerCats.contains("news") || genres.contains("news") || genres.contains("weather") || lowerName.contains("news")
        case .movies:
            return lowerCats.contains("movies") || genres.contains("movie") || genres.contains("movies") || genres.contains("cinema") || lowerName.contains("movie") || lowerName.contains("cine")
        case .kids:
            return lowerCats.contains("kids") || genres.contains("kids") || genres.contains("family") || genres.contains("animation") || lowerName.contains("lego")
        case .classicTV:
            return lowerCats.contains("classic") || genres.contains("classic") || genres.contains("retro") || lowerTag.contains("classic") || lowerName.contains("classic") || lowerName.contains("retro")
        case .wrestling:
            return lowerCats.contains("wrestling") || genres.contains("wrestling") || lowerName.contains("wrestl") || lowerName.contains("tna") || lowerName.contains("impact") || lowerName.contains("glory")
        case .music:
            return (n >= 900 && n <= 999) || lowerCats.contains("music") || genres.contains("music") || lowerName.contains("stingray") || lowerName.contains("vevo")
        case .scifi:
            return lowerCats.contains("scifi") || genres.contains("sci-fi") || genres.contains("horror") || lowerName.contains("dust") || lowerName.contains("monster") || lowerName.contains("dark matter")
        case .documentary:
            return lowerCats.contains("doc") || genres.contains("documentary") || genres.contains("nature") || genres.contains("history") || lowerName.contains("bbc earth") || lowerName.contains("nature")
        case .lifestyle:
            return lowerCats.contains("lifestyle") || genres.contains("lifestyle") || genres.contains("home") || genres.contains("food") || lowerName.contains("design") || lowerName.contains("home")
        case .entertainment:
            return lowerCats.contains("entertainment") || genres.contains("entertainment") || genres.contains("drama") || genres.contains("comedy") || genres.contains("reality")
        }
    }
}

enum ChannelCategory: String, CaseIterable, Identifiable {
    case all = "All Channels"
    case myChannels = "My Channels"
    case myLocals = "My Locals"
    case radio = "Radio"
    case sports = "Sports"
    case news = "News"
    case movies = "Movies"
    case kids = "Kids"
    case classicTV = "Classic TV"
    case wrestling = "Wrestling"
    case vevo = "Vevo 900s"
    case music = "Music"
    case scifi = "Sci-Fi & Horror"
    case documentary = "Documentary"
    case lifestyle = "Lifestyle"
    case entertainment = "Entertainment"

    var id: String { rawValue }
}

// MARK: - Local Smart Dial & BottomLine Ticker Enums

enum LocalMarket: String, CaseIterable, Identifiable {
    case nyc, la, chi, sf, orl, sea, det, ind, bal, dc, bhm, cin, day, cle, dfw, phi, phx, las, sac, syr, fwa, evv, cha, tor, nat

    var id: String { rawValue }

    var cityState: String {
        switch self {
        case .nyc: return "New York, NY"
        case .la: return "Los Angeles, CA"
        case .chi: return "Chicago, IL"
        case .sf: return "San Francisco, CA"
        case .orl: return "Orlando, FL"
        case .sea: return "Seattle, WA"
        case .det: return "Detroit, MI"
        case .ind: return "Indianapolis, IN"
        case .bal: return "Baltimore, MD"
        case .dc: return "Washington, D.C."
        case .bhm: return "Birmingham, AL"
        case .cin: return "Cincinnati, OH"
        case .day: return "Dayton, OH"
        case .cle: return "Cleveland, OH"
        case .dfw: return "Dallas-Fort Worth, TX"
        case .phi: return "Philadelphia, PA"
        case .phx: return "Phoenix, AZ"
        case .las: return "Las Vegas, NV"
        case .sac: return "Sacramento, CA"
        case .syr: return "Syracuse, NY"
        case .fwa: return "Fort Wayne, IN"
        case .evv: return "Evansville, IN"
        case .cha: return "Chattanooga, TN"
        case .tor: return "Toronto, ON"
        case .nat: return "National"
        }
    }

    var coords: (lat: Double, lon: Double) {
        switch self {
        case .nyc: return (40.7128, -74.0060)
        case .la: return (34.0522, -118.2437)
        case .chi: return (41.8781, -87.6298)
        case .sf: return (37.7749, -122.4194)
        case .orl: return (28.5383, -81.3792)
        case .sea: return (47.6062, -122.3321)
        case .det: return (42.3314, -83.0458)
        case .ind: return (39.7684, -86.1581)
        case .bal: return (39.2904, -76.6122)
        case .dc: return (38.9072, -77.0369)
        case .bhm: return (33.5186, -86.8104)
        case .cin: return (39.1031, -84.5120)
        case .day: return (39.7589, -84.1916)
        case .cle: return (41.4993, -81.6944)
        case .dfw: return (32.7767, -96.7970)
        case .phi: return (39.9526, -75.1652)
        case .phx: return (33.4484, -112.0740)
        case .las: return (36.1699, -115.1398)
        case .sac: return (38.5816, -121.4944)
        case .syr: return (43.0481, -76.1474)
        case .fwa: return (41.0793, -85.1394)
        case .evv: return (37.9716, -87.5711)
        case .cha: return (35.0456, -85.3097)
        case .tor: return (43.6532, -79.3832)
        case .nat: return (39.8283, -98.5795)
        }
    }

    var channelIDs: [String] {
        switch self {
        case .nyc: return ["wcbs", "wnbc", "wnyw", "news12ny", "msgsportszone", "weatherchannel", "foxweather"]
        case .la: return ["kcbs", "knbc", "kttv", "weatherchannel", "foxweather"]
        case .chi: return ["wbbm", "mntwfld", "chgo", "weatherchannel", "foxweather"]
        case .sf: return ["ktvu", "kpix", "kgo", "kntv", "weatherchannel", "foxweather"]
        case .orl: return ["wesh", "wkmg", "wftv", "wofl", "weatherchannel", "foxweather"]
        case .sea: return ["komo", "king", "kiro", "seattlechannel", "weatherchannel", "foxweather"]
        case .det: return ["wdiv", "wxyz", "wwj", "weatherchannel", "foxweather"]
        case .ind: return ["wrtv", "wishtv", "wthr", "weatherchannel", "foxweather"]
        case .bal: return ["wmar", "wjz", "wbff", "charmtv", "wttg", "wusa", "wjla", "wrc", "weatherchannel"]
        case .dc: return ["wrc", "wttg", "wjla", "wusa", "dcnetwork", "pgctv", "pgctvgov", "weatherchannel"]
        case .bhm: return ["alabamaweather", "wrcb", "weatherchannel", "foxweather"]
        case .cin: return ["wcpo", "wkrc", "wxix", "whio", "weatherchannel"]
        case .day: return ["whio", "wkef", "wcpo", "wkrc", "weatherchannel"]
        case .cle: return ["wkyc", "weatherchannel", "foxweather"]
        case .dfw: return ["kdfw", "weatherchannel", "foxweather"]
        case .phi: return ["kyw", "weatherchannel", "foxweather"]
        case .phx: return ["ksaz", "weatherchannel", "foxweather"]
        case .las: return ["ktnv", "weatherchannel", "foxweather"]
        case .sac: return ["kovr", "ktvu", "kpix", "weatherchannel"]
        case .syr: return ["wstm", "wtvh", "wcbs", "wnbc", "weatherchannel"]
        case .fwa: return ["wpta", "wthr", "wrtv", "weatherchannel"]
        case .evv: return ["wfie", "wthr", "wrtv", "weatherchannel"]
        case .cha: return ["wrcb", "alabamaweather", "weatherchannel", "foxweather"]
        case .tor: return ["citynewstoronto", "cbsnews247", "nbcnewsnow", "weatherchannel"]
        case .nat: return ["cbsnews247", "nbcnewsnow", "abcnewslive", "livenow", "weatherchannel", "foxweather"]
        }
    }

    var next: LocalMarket {
        let all = Self.allCases
        let idx = all.firstIndex(of: self) ?? 0
        return all[(idx + 1) % all.count]
    }

    static func detectByTimezone() -> LocalMarket {
        let tz = TimeZone.current.identifier.lowercased()
        if tz.contains("indianapolis") || tz.contains("indiana") { return .ind }
        if tz.contains("detroit") { return .det }
        if tz.contains("chicago") { return .chi }
        if tz.contains("phoenix") { return .phx }
        if tz.contains("los_angeles") { return .la }
        if tz.contains("toronto") { return .tor }
        if tz.contains("new_york") { return .nyc }
        return .nat
    }
}

enum BottomLineMode: String, CaseIterable, Identifiable {
    case all = "On · All"
    case sports = "Sports & Weather"
    case cable = "Guide & Weather"
    case off = "Off"

    var id: String { rawValue }

    var next: BottomLineMode {
        let all = Self.allCases
        let idx = all.firstIndex(of: self) ?? 0
        return all[(idx + 1) % all.count]
    }
}

struct TickerHeadline: Identifiable, Hashable {
    let id = UUID()
    let tag: String
    let text: String
    let kind: String // "wx", "sc", "on", "nw"
}

// MARK: - Settings Enums (Matching Cable's Web/TV Settings)

enum StartupScreen: String, CaseIterable, Identifiable {
    case home = "Home"
    case liveTV = "Live TV"
    case guide = "Guide"

    var id: String { rawValue }

    var next: StartupScreen {
        let all = Self.allCases
        let idx = all.firstIndex(of: self) ?? 0
        return all[(idx + 1) % all.count]
    }
}

enum PictureSize: String, CaseIterable, Identifiable {
    case normal = "Normal"
    case zoom = "Zoom"
    case fill = "Fill"
    case stretch = "Stretch"

    var id: String { rawValue }

    var next: PictureSize {
        let all = Self.allCases
        let idx = all.firstIndex(of: self) ?? 0
        return all[(idx + 1) % all.count]
    }
}

enum SleepDuration: Int, CaseIterable, Identifiable {
    case off = 0
    case m15 = 15
    case m30 = 30
    case m60 = 60
    case m90 = 90
    case m120 = 120

    var id: Int { rawValue }

    var label: String {
        rawValue == 0 ? "Off" : "\(rawValue) min"
    }

    var next: SleepDuration {
        let all = Self.allCases
        let idx = all.firstIndex(of: self) ?? 0
        return all[(idx + 1) % all.count]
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

    var id: String { "\(Int(start))-\(Int(end))-\(title)" }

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
        "\(Self.shortTime(start)) – \(Self.shortTime(end))"
    }

    var startTimeShort: String {
        Self.shortTime(start)
    }

    static func shortTime(_ ts: TimeInterval) -> String {
        let fmt = DateFormatter()
        fmt.dateFormat = "h:mma"
        return fmt.string(from: Date(timeIntervalSince1970: ts))
            .lowercased()
            .replacingOccurrences(of: "am", with: "a")
            .replacingOccurrences(of: "pm", with: "p")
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
