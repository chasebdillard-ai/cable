import SwiftUI

/// Cable Era Themes for Apple TV (tvOS) — matching themes.css 1:1.
enum CableEra: String, CaseIterable, Identifiable {
    case modern = "modern"
    case retro80s = "retro80s"
    case retro90s = "retro90s"
    case retro2000s = "retro2000s"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .modern: return "Modern"
        case .retro80s: return "Retro '80s"
        case .retro90s: return "Retro '90s"
        case .retro2000s: return "Retro 2000s"
        }
    }

    var subtitle: String {
        switch self {
        case .modern: return "2026 · Default"
        case .retro80s: return "1986 · CRT Box"
        case .retro90s: return "1996 · Prevue"
        case .retro2000s: return "2006 · HD Glass"
        }
    }

    var next: CableEra {
        let all = Self.allCases
        let idx = all.firstIndex(of: self) ?? 0
        return all[(idx + 1) % all.count]
    }
}

private struct CableEraEnvironmentKey: EnvironmentKey {
    static let defaultValue: CableEra = .modern
}

extension EnvironmentValues {
    var cableEra: CableEra {
        get { self[CableEraEnvironmentKey.self] }
        set { self[CableEraEnvironmentKey.self] = newValue }
    }
}

/// Exact Cable visual identity supporting Modern, Retro '80s, Retro '90s, and Retro 2000s.
enum CableTheme {
    static var active: CableEra = .modern

    static var bg: Color {
        switch active {
        case .modern: return Color(red: 7/255, green: 9/255, blue: 15/255)
        case .retro80s: return Color(red: 7/255, green: 9/255, blue: 20/255)
        case .retro90s: return Color(red: 6/255, green: 18/255, blue: 58/255)
        case .retro2000s: return Color(red: 4/255, green: 14/255, blue: 29/255)
        }
    }

    static var bg2: Color {
        switch active {
        case .modern: return Color(red: 12/255, green: 15/255, blue: 23/255)
        case .retro80s: return Color(red: 13/255, green: 16/255, blue: 36/255)
        case .retro90s: return Color(red: 10/255, green: 29/255, blue: 89/255)
        case .retro2000s: return Color(red: 8/255, green: 26/255, blue: 52/255)
        }
    }

    static var s1: Color {
        switch active {
        case .modern: return Color(red: 16/255, green: 19/255, blue: 28/255)
        case .retro80s: return Color(red: 17/255, green: 23/255, blue: 54/255)
        case .retro90s: return Color(red: 13/255, green: 37/255, blue: 112/255)
        case .retro2000s: return Color(red: 13/255, green: 36/255, blue: 70/255)
        }
    }

    static var s2: Color {
        switch active {
        case .modern: return Color(red: 23/255, green: 27/255, blue: 39/255)
        case .retro80s: return Color(red: 24/255, green: 33/255, blue: 77/255)
        case .retro90s: return Color(red: 20/255, green: 51/255, blue: 143/255)
        case .retro2000s: return Color(red: 19/255, green: 50/255, blue: 95/255)
        }
    }

    static var s3: Color {
        switch active {
        case .modern: return Color(red: 32/255, green: 38/255, blue: 58/255)
        case .retro80s: return Color(red: 33/255, green: 46/255, blue: 107/255)
        case .retro90s: return Color(red: 29/255, green: 68/255, blue: 176/255)
        case .retro2000s: return Color(red: 26/255, green: 68/255, blue: 125/255)
        }
    }

    static var s4: Color {
        switch active {
        case .modern: return Color(red: 42/255, green: 49/255, blue: 73/255)
        case .retro80s: return Color(red: 45/255, green: 61/255, blue: 140/255)
        case .retro90s: return Color(red: 41/255, green: 85/255, blue: 204/255)
        case .retro2000s: return Color(red: 35/255, green: 88/255, blue: 158/255)
        }
    }

    static var tx: Color {
        active == .retro80s ? Color(red: 1.0, green: 246/255, blue: 214/255) : Color(red: 243/255, green: 245/255, blue: 250/255)
    }

    static var tx2: Color {
        switch active {
        case .modern: return Color(red: 170/255, green: 177/255, blue: 195/255)
        case .retro80s: return Color(red: 157/255, green: 232/255, blue: 1.0)
        case .retro90s: return Color(red: 210/255, green: 228/255, blue: 1.0)
        case .retro2000s: return Color(red: 180/255, green: 221/255, blue: 1.0)
        }
    }

    static var tx3: Color {
        switch active {
        case .modern: return Color(red: 111/255, green: 119/255, blue: 144/255)
        case .retro80s: return Color(red: 110/255, green: 148/255, blue: 214/255)
        case .retro90s: return Color(red: 146/255, green: 183/255, blue: 242/255)
        case .retro2000s: return Color(red: 117/255, green: 166/255, blue: 214/255)
        }
    }

    static let darkInk = Color(red: 10/255, green: 12/255, blue: 18/255)

    static var red: Color {
        active == .retro80s ? Color(red: 1.0, green: 46/255, blue: 151/255) : Color(red: 232/255, green: 23/255, blue: 63/255)
    }

    static var red2: Color {
        switch active {
        case .modern: return Color(red: 255/255, green: 51/255, blue: 85/255)
        case .retro80s: return Color(red: 0/255, green: 229/255, blue: 255/255)
        case .retro90s: return Color(red: 255/255, green: 212/255, blue: 59/255)
        case .retro2000s: return Color(red: 92/255, green: 208/255, blue: 255/255)
        }
    }

    static var gold: Color {
        switch active {
        case .modern: return Color(red: 245/255, green: 184/255, blue: 65/255)
        case .retro80s: return Color(red: 255/255, green: 176/255, blue: 0/255)
        case .retro90s: return Color(red: 255/255, green: 212/255, blue: 59/255)
        case .retro2000s: return Color(red: 56/255, green: 198/255, blue: 255/255)
        }
    }

    static var ice: Color { Color(red: 124/255, green: 196/255, blue: 1.0) }
    static var ok: Color { Color(red: 61/255, green: 220/255, blue: 151/255) }

    static var focusFill: Color {
        switch active {
        case .modern: return .white
        case .retro80s: return Color(red: 255/255, green: 176/255, blue: 0/255)
        case .retro90s: return Color(red: 255/255, green: 212/255, blue: 59/255)
        case .retro2000s: return Color(red: 114/255, green: 216/255, blue: 255/255)
        }
    }

    static var cornerRadius: CGFloat {
        switch active {
        case .modern: return 16
        case .retro80s: return 3
        case .retro90s: return 7
        case .retro2000s: return 14
        }
    }

    static var ln: Color {
        switch active {
        case .modern: return Color.white.opacity(0.08)
        case .retro80s: return Color(red: 0, green: 229/255, blue: 1).opacity(0.32)
        case .retro90s: return Color(red: 160/255, green: 198/255, blue: 1).opacity(0.36)
        case .retro2000s: return Color(red: 140/255, green: 215/255, blue: 1).opacity(0.28)
        }
    }

    static var ln2: Color {
        switch active {
        case .modern: return Color.white.opacity(0.16)
        case .retro80s: return Color(red: 255/255, green: 176/255, blue: 0).opacity(0.65)
        case .retro90s: return Color(red: 255/255, green: 212/255, blue: 59/255).opacity(0.72)
        case .retro2000s: return Color(red: 92/255, green: 214/255, blue: 1).opacity(0.58)
        }
    }
}

/// Era-aware #tv backdrop matching Modern, Retro '80s, Retro '90s, and Retro 2000s.
struct CableBackdropView: View {
    @Environment(\.cableEra) private var era

    var body: some View {
        ZStack {
            switch era {
            case .modern:
                CableTheme.bg
                RadialGradient(
                    colors: [Color(red: 26/255, green: 16/255, blue: 48/255).opacity(0.85), .clear],
                    center: UnitPoint(x: 0.82, y: -0.05),
                    startRadius: 20,
                    endRadius: 900
                )
                RadialGradient(
                    colors: [Color(red: 15/255, green: 26/255, blue: 51/255).opacity(0.9), .clear],
                    center: UnitPoint(x: 0.0, y: 0.0),
                    startRadius: 20,
                    endRadius: 850
                )
            case .retro80s:
                LinearGradient(
                    colors: [Color(red: 24/255, green: 33/255, blue: 82/255), Color(red: 7/255, green: 9/255, blue: 20/255)],
                    startPoint: .top,
                    endPoint: .bottom
                )
            case .retro90s:
                LinearGradient(
                    colors: [Color(red: 24/255, green: 63/255, blue: 166/255), Color(red: 11/255, green: 32/255, blue: 99/255), Color(red: 5/255, green: 15/255, blue: 54/255)],
                    startPoint: .top,
                    endPoint: .bottom
                )
            case .retro2000s:
                RadialGradient(
                    colors: [Color(red: 27/255, green: 92/255, blue: 168/255), Color(red: 11/255, green: 36/255, blue: 71/255), Color(red: 4/255, green: 13/255, blue: 28/255)],
                    center: UnitPoint(x: 0.5, y: -0.1),
                    startRadius: 40,
                    endRadius: 1200
                )
            }
        }
        .ignoresSafeArea()
    }
}

/// Cable's signature LIVE / ON NOW pill.
struct CableLivePill: View {
    var text: String = "LIVE"
    var accent: Color = CableTheme.red
    var showDot: Bool = false

    @Environment(\.cableEra) private var era

    var body: some View {
        HStack(spacing: 6) {
            if showDot {
                Circle()
                    .fill(Color.white)
                    .frame(width: 7, height: 7)
            }
            Text(text)
                .font(.system(size: 14, weight: .heavy))
                .tracking(1.1)
                .foregroundColor(.white)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
        .background(accent)
        .clipShape(RoundedRectangle(cornerRadius: era == .retro80s ? 2 : 6, style: .continuous))
    }
}

/// Cable's signature rotating tuning spinner.
struct CableTuningSpinner: View {
    @State private var angle: Double = 0

    var body: some View {
        ZStack {
            Circle()
                .stroke(Color.white.opacity(0.15), lineWidth: 4)
            Circle()
                .trim(from: 0, to: 0.28)
                .stroke(CableTheme.red, style: StrokeStyle(lineWidth: 4, lineCap: .round))
                .rotationEffect(.degrees(angle))
        }
        .frame(width: 48, height: 48)
        .onAppear {
            withAnimation(.linear(duration: 0.85).repeatForever(autoreverses: false)) {
                angle = 360
            }
        }
    }
}

// MARK: - Era-Aware Cable Focus Button Styles

struct CablePillButtonStyle: ButtonStyle {
    var primary: Bool = false
    var active: Bool = false
    var compact: Bool = false

    @Environment(\.isFocused) private var isFocused
    @Environment(\.cableEra) private var era

    func makeBody(configuration: Configuration) -> some View {
        let _ = era
        let fill: Color = {
            if isFocused { return CableTheme.focusFill }
            if primary { return CableTheme.focusFill }
            if active { return CableTheme.s3 }
            return CableTheme.s2.opacity(0.88)
        }()
        let ink: Color = (isFocused || primary) ? CableTheme.darkInk : CableTheme.tx
        let rad: CGFloat = era == .retro80s ? 3 : (era == .retro90s ? 6 : 999)

        configuration.label
            .foregroundColor(ink)
            .padding(.horizontal, compact ? 20 : 26)
            .padding(.vertical, compact ? 11 : 15)
            .background(fill)
            .clipShape(RoundedRectangle(cornerRadius: rad, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: rad, style: .continuous)
                    .stroke(isFocused ? Color.white : CableTheme.ln, lineWidth: isFocused ? 2 : 1)
            )
            .shadow(color: isFocused ? CableTheme.focusFill.opacity(0.45) : .clear, radius: 18, y: 6)
            .scaleEffect(configuration.isPressed ? 0.97 : (isFocused ? 1.05 : 1.0))
            .animation(.easeOut(duration: 0.14), value: isFocused)
            .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
    }
}

struct CableTileButtonStyle: ButtonStyle {
    var active: Bool = false
    var activeFill: Color = .white

    @Environment(\.isFocused) private var isFocused
    @Environment(\.cableEra) private var era

    func makeBody(configuration: Configuration) -> some View {
        let _ = era
        let fill: Color = isFocused ? CableTheme.focusFill : (active ? activeFill : CableTheme.s1.opacity(0.9))
        let ink: Color = (isFocused || (active && activeFill == .white)) ? CableTheme.darkInk : CableTheme.tx
        let rad = CableTheme.cornerRadius

        configuration.label
            .foregroundColor(ink)
            .frame(minWidth: 118, minHeight: 88)
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .background(fill)
            .clipShape(RoundedRectangle(cornerRadius: rad, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: rad, style: .continuous)
                    .stroke(isFocused ? Color.white : CableTheme.ln, lineWidth: isFocused ? 2 : 1)
            )
            .shadow(color: isFocused ? CableTheme.focusFill.opacity(0.45) : .clear, radius: 18, y: 6)
            .scaleEffect(configuration.isPressed ? 0.96 : (isFocused ? 1.08 : 1.0))
            .animation(.easeOut(duration: 0.14), value: isFocused)
    }
}

struct CableRowButtonStyle: ButtonStyle {
    @Environment(\.isFocused) private var isFocused
    @Environment(\.cableEra) private var era

    func makeBody(configuration: Configuration) -> some View {
        let _ = era
        let rad = CableTheme.cornerRadius
        configuration.label
            .foregroundColor(isFocused ? CableTheme.darkInk : CableTheme.tx)
            .padding(.horizontal, 28)
            .padding(.vertical, 22)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(isFocused ? CableTheme.focusFill : CableTheme.s1.opacity(0.92))
            .clipShape(RoundedRectangle(cornerRadius: rad, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: rad, style: .continuous)
                    .stroke(isFocused ? Color.white : CableTheme.ln, lineWidth: isFocused ? 2 : 1)
            )
            .shadow(color: isFocused ? CableTheme.focusFill.opacity(0.4) : .clear, radius: 16, y: 6)
            .scaleEffect(configuration.isPressed ? 0.985 : (isFocused ? 1.015 : 1.0))
            .animation(.easeOut(duration: 0.14), value: isFocused)
    }
}

struct CableCardButtonStyle: ButtonStyle {
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : (isFocused ? 1.06 : 1.0))
            .animation(.easeOut(duration: 0.16), value: isFocused)
    }
}

struct CableGuideCellButtonStyle: ButtonStyle {
    var isCurrentAir: Bool = false
    @Environment(\.isFocused) private var isFocused
    @Environment(\.cableEra) private var era

    func makeBody(configuration: Configuration) -> some View {
        let _ = era
        let rad = max(2, CableTheme.cornerRadius - 4)
        configuration.label
            .foregroundColor(isFocused ? CableTheme.darkInk : CableTheme.tx)
            .background(isFocused ? CableTheme.focusFill : (isCurrentAir ? CableTheme.s2 : CableTheme.s1.opacity(0.92)))
            .clipShape(RoundedRectangle(cornerRadius: rad, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: rad, style: .continuous)
                    .stroke(isFocused ? Color.white : CableTheme.ln, lineWidth: isFocused ? 2.5 : 1)
            )
            .shadow(color: isFocused ? CableTheme.focusFill.opacity(0.45) : .clear, radius: 14, y: 6)
            .scaleEffect(isFocused ? 1.02 : 1.0)
            .animation(.easeOut(duration: 0.12), value: isFocused)
    }
}
