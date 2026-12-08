import SwiftUI

struct FavoritesView: View {
    @EnvironmentObject private var service: CableService

    let onWatch: (Channel) -> Void
    @State private var now = Date()

    private let columns = [
        GridItem(.adaptive(minimum: 310, maximum: 340), spacing: 32)
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 44) {
                section(
                    title: "Favorite Channels",
                    icon: "star.fill",
                    emptyMessage: "Press Favorite on any live channel or Home spotlight to pin it here.",
                    channels: service.favoriteChannels
                )

                section(
                    title: "Recently Watched",
                    icon: "clock.arrow.circlepath",
                    emptyMessage: "Channels you tune to will appear here for quick switching.",
                    channels: service.recentChannels
                )
            }
            .padding(.horizontal, 68)
            .padding(.top, 36)
            .padding(.bottom, 80)
        }
        .onAppear { now = Date() }
    }

    private func section(title: String, icon: String, emptyMessage: String, channels: [Channel]) -> some View {
        VStack(alignment: .leading, spacing: 24) {
            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 26, weight: .bold))
                    .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                Text(title)
                    .font(.system(size: 36, weight: .black, design: .rounded))
                    .foregroundColor(.white)
            }

            if channels.isEmpty {
                Text(emptyMessage)
                    .font(.system(size: 24))
                    .foregroundColor(.white.opacity(0.65))
                    .padding(.vertical, 16)
            } else {
                LazyVGrid(columns: columns, alignment: .leading, spacing: 36) {
                    ForEach(channels) { ch in
                        ChannelCardView(
                            channel: ch,
                            program: service.currentProgram(for: ch, at: now),
                            isFavorite: service.isFavorite(ch),
                            onSelect: { onWatch(ch) }
                        )
                    }
                }
            }
        }
    }
}
