import SwiftUI

struct ChannelLogoView: View {
    let channel: Channel
    var width: CGFloat = 120
    var height: CGFloat = 72
    var cornerRadius: CGFloat = 12

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                .fill(channel.backgroundColor.opacity(0.92))
                .overlay(
                    RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                        .stroke(Color.white.opacity(0.14), lineWidth: 1)
                )

            if let url = channel.logoURL {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .success(let img):
                        img
                            .resizable()
                            .scaledToFit()
                            .padding(8)
                    default:
                        fallbackBadge
                    }
                }
            } else {
                fallbackBadge
            }
        }
        .frame(width: width, height: height)
        .clipped()
    }

    private var fallbackBadge: some View {
        Text(channel.displayCall)
            .font(.system(size: max(14, height * 0.34), weight: .black, design: .rounded))
            .foregroundColor(channel.accentColor)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .padding(.horizontal, 6)
    }
}

struct CableWordmark: View {
    var fontSize: CGFloat = 34

    var body: some View {
        HStack(spacing: 10) {
            RoundedRectangle(cornerRadius: 6, style: .continuous)
                .fill(Color(hex: "#ffcc00") ?? .yellow)
                .frame(width: fontSize * 0.28, height: fontSize * 0.92)
            Text("CABLE")
                .font(.system(size: fontSize, weight: .black, design: .rounded))
                .tracking(3)
                .foregroundColor(.white)
        }
    }
}
