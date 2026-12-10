import SwiftUI

/// Cut-out, full-colour channel logo — NEVER on a heavy box plate (matching app.css line 72).
struct ChannelLogoView: View {
    let channel: Channel
    var maxWidth: CGFloat = 130
    var maxHeight: CGFloat = 52
    var useWhiteVariant: Bool = false

    var body: some View {
        let url = useWhiteVariant ? (channel.whiteLogoURL ?? channel.logoURL) : channel.logoURL
        Group {
            if let url {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .success(let img):
                        img
                            .resizable()
                            .scaledToFit()
                            .shadow(color: .black.opacity(0.45), radius: 3, y: 1)
                    default:
                        fallbackWordmark
                    }
                }
            } else {
                fallbackWordmark
            }
        }
        .frame(maxWidth: maxWidth, maxHeight: maxHeight)
    }

    private var fallbackWordmark: some View {
        HStack(spacing: 6) {
            Circle()
                .fill(channel.accentColor)
                .frame(width: 9, height: 9)
            Text(channel.displayCall)
                .font(.system(size: max(15, min(28, maxHeight * 0.48)), weight: .heavy, design: .rounded))
                .foregroundColor(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.65)
        }
    }
}

/// Official Cable chrome wordmark (cut-out PNG of the 2026-12 logo art).
struct CableWordmark: View {
    var height: CGFloat = 46

    var body: some View {
        Image("CableLogo")
            .resizable()
            .scaledToFit()
            .frame(height: height)
            .accessibilityLabel("Cable")
    }
}
