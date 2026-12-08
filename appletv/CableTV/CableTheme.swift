import SwiftUI

/// Exact Cable 2026 visual identity translated 1:1 from app.css for Apple TV (tvOS).
enum CableTheme {
    // Palette (app.css :root)
    static let bg = Color(red: 7/255, green: 9/255, blue: 15/255)          // #07090f
    static let bg2 = Color(red: 12/255, green: 15/255, blue: 23/255)       // #0c0f17
    static let s1 = Color(red: 16/255, green: 19/255, blue: 28/255)        // #10131c
    static let s2 = Color(red: 23/255, green: 27/255, blue: 39/255)        // #171b27
    static let s3 = Color(red: 32/255, green: 38/255, blue: 58/255)        // #20263a
    static let s4 = Color(red: 42/255, green: 49/255, blue: 73/255)        // #2a3149

    static let tx = Color(red: 243/255, green: 245/255, blue: 250/255)     // #f3f5fa
    static let tx2 = Color(red: 170/255, green: 177/255, blue: 195/255)    // #aab1c3
    static let tx3 = Color(red: 111/255, green: 119/255, blue: 144/255)    // #6f7790
    static let darkInk = Color(red: 10/255, green: 12/255, blue: 18/255)   // #0a0c12

    static let red = Color(red: 232/255, green: 23/255, blue: 63/255)      // #e8173f
    static let red2 = Color(red: 255/255, green: 51/255, blue: 85/255)     // #ff3355
    static let gold = Color(red: 245/255, green: 184/255, blue: 65/255)    // #f5b841
    static let ice = Color(red: 124/255, green: 196/255, blue: 255/255)    // #7cc4ff
    static let ok = Color(red: 61/255, green: 220/255, blue: 151/255)      // #3ddc97

    static let ln = Color.white.opacity(0.08)
    static let ln2 = Color.white.opacity(0.16)
}

/// Exact #tv radial ambient glow background from app.css.
struct CableBackdropView: View {
    var body: some View {
        ZStack {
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
        }
        .ignoresSafeArea()
    }
}

/// Cable's signature red pulsing LIVE / ON NOW pill.
struct CableLivePill: View {
    var text: String = "LIVE"
    var accent: Color = CableTheme.red2
    var showDot: Bool = false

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
        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
    }
}

/// Cable's signature rotating red-arc tuning spinner (#cover .cv-txt::after).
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

// MARK: - Cable Signature Pure-White Focus Button Styles

/// Pill button (.btn / .nv / .chip) — inverts to pure white #fff with dark ink #0a0c12 on focus.
struct CablePillButtonStyle: ButtonStyle {
    var primary: Bool = false
    var active: Bool = false
    var compact: Bool = false

    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        let fill: Color = {
            if isFocused { return .white }
            if primary { return .white }
            if active { return Color.white.opacity(0.16) }
            return Color.white.opacity(0.10)
        }()
        let ink: Color = (isFocused || primary) ? CableTheme.darkInk : CableTheme.tx

        configuration.label
            .foregroundColor(ink)
            .padding(.horizontal, compact ? 20 : 26)
            .padding(.vertical, compact ? 11 : 15)
            .background(fill)
            .clipShape(Capsule())
            .shadow(color: isFocused ? Color.black.opacity(0.55) : .clear, radius: 18, y: 8)
            .scaleEffect(configuration.isPressed ? 0.97 : (isFocused ? 1.05 : 1.0))
            .animation(.easeOut(duration: 0.14), value: isFocused)
            .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
    }
}

/// Square-rounded Live TV action tile (#remote button) — pure white on focus.
struct CableTileButtonStyle: ButtonStyle {
    var active: Bool = false
    var activeFill: Color = .white

    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        let fill: Color = isFocused ? .white : (active ? activeFill : CableTheme.s1.opacity(0.88))
        let ink: Color = (isFocused || (active && activeFill == .white)) ? CableTheme.darkInk : .white

        configuration.label
            .foregroundColor(ink)
            .frame(minWidth: 118, minHeight: 88)
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .background(fill)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(isFocused ? Color.white : CableTheme.ln, lineWidth: isFocused ? 2 : 1)
            )
            .shadow(color: isFocused ? Color.black.opacity(0.6) : .clear, radius: 18, y: 8)
            .scaleEffect(configuration.isPressed ? 0.96 : (isFocused ? 1.08 : 1.0))
            .animation(.easeOut(duration: 0.14), value: isFocused)
    }
}

/// Full-width Settings / List row (.set-row) — inverts to pure white #fff with black ink on focus (matches ref_settings.png).
struct CableRowButtonStyle: ButtonStyle {
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundColor(isFocused ? CableTheme.darkInk : CableTheme.tx)
            .padding(.horizontal, 28)
            .padding(.vertical, 22)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(isFocused ? Color.white : CableTheme.s1.opacity(0.92))
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(isFocused ? Color.white : CableTheme.ln, lineWidth: 1)
            )
            .shadow(color: isFocused ? Color.black.opacity(0.45) : .clear, radius: 16, y: 6)
            .scaleEffect(configuration.isPressed ? 0.985 : (isFocused ? 1.015 : 1.0))
            .animation(.easeOut(duration: 0.14), value: isFocused)
    }
}

/// Borderless card focus container (.card) — scales cleanly with white outline ring around the 16:9 artwork.
struct CableCardButtonStyle: ButtonStyle {
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : (isFocused ? 1.06 : 1.0))
            .animation(.easeOut(duration: 0.16), value: isFocused)
    }
}

/// Guide EPG program cell (.g-cell) — #171b27 dark surface that turns PURE WHITE with dark ink on focus (matches ref_guide.png).
struct CableGuideCellButtonStyle: ButtonStyle {
    var isCurrentAir: Bool = false
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundColor(isFocused ? CableTheme.darkInk : CableTheme.tx)
            .background(isFocused ? Color.white : (isCurrentAir ? CableTheme.s2 : CableTheme.s1.opacity(0.9)))
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .stroke(isFocused ? Color.white : CableTheme.ln, lineWidth: isFocused ? 2.5 : 1)
            )
            .shadow(color: isFocused ? Color.black.opacity(0.55) : .clear, radius: 14, y: 6)
            .scaleEffect(isFocused ? 1.02 : 1.0)
            .animation(.easeOut(duration: 0.12), value: isFocused)
    }
}
