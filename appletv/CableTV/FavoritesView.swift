import SwiftUI

/// Cable "My Stuff" screen (#mine): Favorite Channels + Recently Watched with Cable's 16:9 dark gradient cards.
struct FavoritesView: View {
    @EnvironmentObject private var service: CableService

    let onWatch: (Channel) -> Void
    @State private var now = Date()

    private let columns = [
        GridItem(.adaptive(minimum: 340, maximum: 360), spacing: 28)
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 46) {
                Text("My Stuff")
                    .font(.system(size: 46, weight: .heavy, design: .rounded))
                    .foregroundColor(CableTheme.tx)

                section(
                    title: "My Channels",
                    emptyMessage: "No favorites yet — press Favorite while watching any channel or on Home.",
                    channels: service.favoriteChannels
                )

                section(
                    title: "Recently Watched",
                    emptyMessage: "Channels you tune to will appear here for instant switching.",
                    channels: service.recentChannels
                )
            }
            .padding(.horizontal, 68)
            .padding(.top, 18)
            .padding(.bottom, 84)
        }
        .onAppear { now = Date() }
    }

    private func section(title: String, emptyMessage: String, channels: [Channel]) -> some View {
        VStack(alignment: .leading, spacing: 22) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(title)
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .foregroundColor(CableTheme.tx)
                Text("\(channels.count)")
                    .font(.system(size: 20, weight: .medium))
                    .foregroundColor(CableTheme.tx3)
            }

            if channels.isEmpty {
                Text(emptyMessage)
                    .font(.system(size: 22))
                    .foregroundColor(CableTheme.tx3)
                    .padding(.vertical, 12)
            } else {
                LazyVGrid(columns: columns, alignment: .leading, spacing: 34) {
                    ForEach(channels) { ch in
                        let prog = service.currentProgram(for: ch, at: now)
                        ChannelCardView(
                            channel: ch,
                            program: prog,
                            progress: prog.progress(at: now),
                            onSelect: { onWatch(ch) }
                        )
                    }
                }
            }
        }
    }
}
