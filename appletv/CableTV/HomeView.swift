import SwiftUI

struct HomeView: View {
    @EnvironmentObject private var service: CableService
    @EnvironmentObject private var player: PlayerManager

    let onWatch: (Channel) -> Void
    @State private var now = Date()

    private let shelves: [ChannelCategory] = [
        .vevo, .movies, .news, .sports, .scifi, .entertainment, .kids, .documentary, .lifestyle, .music
    ]

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 46) {
                if let hero = heroChannel {
                    heroBanner(for: hero)
                }

                if !service.recentChannels.isEmpty {
                    channelShelf(title: "Recently Watched", icon: "clock.arrow.circlepath", channels: service.recentChannels)
                }

                if !service.favoriteChannels.isEmpty {
                    channelShelf(title: "My Favorites", icon: "star.fill", channels: service.favoriteChannels)
                }

                ForEach(shelves) { cat in
                    let items = service.channels(in: cat)
                    if !items.isEmpty {
                        channelShelf(title: cat.rawValue, icon: cat.icon, channels: items)
                    }
                }
            }
            .padding(.horizontal, 68)
            .padding(.top, 36)
            .padding(.bottom, 80)
        }
        .onAppear { now = Date() }
    }

    private var heroChannel: Channel? {
        player.currentChannel
            ?? service.channel(byID: service.lastChannelID)
            ?? service.channels.first
    }

    private func heroBanner(for ch: Channel) -> some View {
        let prog = service.currentProgram(for: ch, at: now)
        let isFav = service.isFavorite(ch)

        return HStack(spacing: 42) {
            VStack(alignment: .leading, spacing: 18) {
                HStack(spacing: 14) {
                    Text("LIVE NOW")
                        .font(.system(size: 16, weight: .black))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 5)
                        .background(Color(hex: "#ff2d55") ?? .red)
                        .foregroundColor(.white)
                        .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))

                    Text("CH \(ch.n) · \(ch.name)")
                        .font(.system(size: 24, weight: .bold))
                        .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                }

                Text(prog.title)
                    .font(.system(size: 48, weight: .black, design: .rounded))
                    .foregroundColor(.white)
                    .lineLimit(2)

                if !prog.description.isEmpty {
                    Text(prog.description)
                        .font(.system(size: 22))
                        .foregroundColor(.white.opacity(0.78))
                        .lineLimit(3)
                }

                HStack(spacing: 20) {
                    Button {
                        onWatch(ch)
                    } label: {
                        Label("Watch Live", systemImage: "play.fill")
                            .font(.system(size: 24, weight: .bold))
                            .padding(.horizontal, 28)
                            .padding(.vertical, 14)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color(hex: "#ffcc00") ?? .yellow)
                    .foregroundColor(.black)

                    Button {
                        service.toggleFavorite(ch)
                    } label: {
                        Label(isFav ? "Favorited" : "Add Favorite", systemImage: isFav ? "star.fill" : "star")
                            .font(.system(size: 22, weight: .bold))
                            .padding(.horizontal, 24)
                            .padding(.vertical, 14)
                    }
                    .buttonStyle(.bordered)
                }
                .padding(.top, 6)
            }

            Spacer(minLength: 20)

            VStack(spacing: 14) {
                ChannelLogoView(channel: ch, width: 320, height: 192, cornerRadius: 24)
                Text("\(service.channels.count) Live Channels · Free")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundColor(.white.opacity(0.65))
            }
        }
        .padding(44)
        .background(
            LinearGradient(
                colors: [
                    Color(red: 0.09, green: 0.14, blue: 0.28),
                    Color(red: 0.05, green: 0.07, blue: 0.14)
                ],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
        )
        .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 28, style: .continuous)
                .stroke(Color.white.opacity(0.14), lineWidth: 1.5)
        )
    }

    private func channelShelf(title: String, icon: String, channels: [Channel]) -> some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 24, weight: .bold))
                    .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                Text(title)
                    .font(.system(size: 32, weight: .heavy, design: .rounded))
                    .foregroundColor(.white)
                Text("\(channels.count)")
                    .font(.system(size: 20, weight: .bold))
                    .foregroundColor(.white.opacity(0.45))
            }

            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: 28) {
                    ForEach(channels) { ch in
                        ChannelCardView(
                            channel: ch,
                            program: service.currentProgram(for: ch, at: now),
                            isFavorite: service.isFavorite(ch),
                            onSelect: { onWatch(ch) }
                        )
                    }
                }
                .padding(.vertical, 16)
                .padding(.horizontal, 6)
            }
        }
    }
}

struct ChannelCardView: View {
    let channel: Channel
    let program: EPGProgram
    let isFavorite: Bool
    let onSelect: () -> Void

    var body: some View {
        Button(action: onSelect) {
            VStack(alignment: .leading, spacing: 12) {
                ZStack(alignment: .topLeading) {
                    ChannelLogoView(channel: channel, width: 310, height: 174, cornerRadius: 18)

                    HStack {
                        Text("CH \(channel.n)")
                            .font(.system(size: 16, weight: .black, design: .rounded))
                            .padding(.horizontal, 10)
                            .padding(.vertical, 4)
                            .background(Color.black.opacity(0.72))
                            .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                            .clipShape(Capsule())

                        Spacer()

                        if isFavorite {
                            Image(systemName: "star.fill")
                                .font(.system(size: 16))
                                .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                                .padding(6)
                                .background(Color.black.opacity(0.65))
                                .clipShape(Circle())
                        }
                    }
                    .padding(10)
                }

                VStack(alignment: .leading, spacing: 4) {
                    Text(channel.name)
                        .font(.system(size: 22, weight: .bold))
                        .foregroundColor(.white)
                        .lineLimit(1)
                    Text(program.title)
                        .font(.system(size: 18))
                        .foregroundColor(.white.opacity(0.68))
                        .lineLimit(1)
                }
                .padding(.horizontal, 4)
            }
            .frame(width: 310)
        }
        .buttonStyle(.card)
    }
}
