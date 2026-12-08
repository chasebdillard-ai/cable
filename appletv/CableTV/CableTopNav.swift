import SwiftUI

enum CableScreen: String, CaseIterable, Identifiable {
    case home = "Home"
    case liveTV = "Live TV"
    case guide = "Guide"
    case myStuff = "My Stuff"
    case search = "Search"
    case settings = "Settings"

    var id: String { rawValue }

    var icon: String {
        switch self {
        case .home: return "house.fill"
        case .liveTV: return "tv"
        case .guide: return "list.bullet.rectangle"
        case .myStuff: return "star.fill"
        case .search: return "magnifyingglass"
        case .settings: return "gearshape.fill"
        }
    }
}

/// Exact Cable top navigation bar (#nav): official Cable logo + rounded pill links + live clock.
struct CableTopNav: View {
    @Binding var activeScreen: CableScreen
    let onGoLive: () -> Void

    @Environment(\.cableEra) private var era
    @State private var clockText = Self.formattedClock()
    private let timer = Timer.publish(every: 15, on: .main, in: .common).autoconnect()

    var body: some View {
        let _ = era
        HStack(spacing: 28) {
            CableWordmark(height: 46)

            HStack(spacing: 8) {
                ForEach(CableScreen.allCases) { item in
                    let isSelected = activeScreen == item
                    Button {
                        if item == .liveTV {
                            onGoLive()
                        } else {
                            activeScreen = item
                        }
                    } label: {
                        HStack(spacing: 9) {
                            Image(systemName: item.icon)
                                .font(.system(size: 19, weight: .semibold))
                            Text(item.rawValue)
                                .font(.system(size: 21, weight: .semibold))
                        }
                    }
                    .buttonStyle(CablePillButtonStyle(primary: false, active: isSelected, compact: true))
                }
            }

            Spacer(minLength: 16)

            Text(clockText)
                .font(.system(size: 21, weight: .semibold))
                .monospacedDigit()
                .foregroundColor(CableTheme.tx2)
        }
        .padding(.horizontal, 68)
        .padding(.top, 34)
        .padding(.bottom, 18)
        .background(
            LinearGradient(
                colors: [CableTheme.bg.opacity(0.96), CableTheme.bg.opacity(0.80), .clear],
                startPoint: .top,
                endPoint: .bottom
            )
        )
        .onReceive(timer) { _ in
            clockText = Self.formattedClock()
        }
    }

    private static func formattedClock() -> String {
        let fmt = DateFormatter()
        fmt.dateFormat = "h:mm a"
        return fmt.string(from: Date())
    }
}
