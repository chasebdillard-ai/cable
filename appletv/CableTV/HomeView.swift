import SwiftUI

/// Exact Cable Home screen matching ref_home.png:
/// Split Hero (metadata + Watch now / Guide / Favorite / ‹ › on left, LIVE 16:9 video preview on right)
/// followed by My Channels (+ Add favorite channels) and horizontal live shelves.
struct HomeView: View {
    @EnvironmentObject private var service: CableService
    @EnvironmentObject private var player: PlayerManager

    let onWatch: (Channel) -> Void
    let onOpenGuide: () -> Void
    let onOpenMyStuff: () -> Void

    @State private var spotlightIdx = 0
    @State private var now = Date()

    private let shelves: [(String, ChannelCategory)] = [
        ("Vevo Music Videos · 900s", .vevo),
        ("Movies", .movies),
        ("Sports", .sports),
        ("News", .news),
        ("Sci-Fi & Horror", .scifi),
        ("Classic TV", .classicTV),
        ("Kids & Family", .kids),
        ("Documentary", .documentary),
        ("Lifestyle & Home", .lifestyle),
        ("Entertainment", .entertainment),
        ("Music", .music)
    ]

    private var spotlights: [Channel] {
        service.spotlightChannels
    }

    private var heroChannel: Channel? {
        guard !spotlights.isEmpty else { return player.currentChannel ?? service.channels.first }
        return spotlights[spotlightIdx % spotlights.count]
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 44) {
                if let hero = heroChannel {
                    heroSection(for: hero)
                }

                // My Channels row (exact match to ref_home.png, including "+ Add favorite channels")
                myChannelsShelf

                // Local Smart Dial row
                if !service.localChannels.isEmpty {
                    let wx = service.localWeatherText.isEmpty ? "" : " · \(service.localWeatherText)"
                    channelShelf(
                        title: "Local Smart Dial · \(service.localMarket.cityState)\(wx)",
                        channels: service.localChannels
                    )
                }

                if !service.recentChannels.isEmpty {
                    channelShelf(title: "Recently Watched", channels: service.recentChannels)
                }

                ForEach(shelves, id: \.0) { title, cat in
                    let items = service.channels(in: cat)
                    if !items.isEmpty {
                        channelShelf(title: title, channels: items)
                    }
                }
            }
            .padding(.top, 12)
            .padding(.bottom, 84)
        }
        .onAppear { now = Date() }
    }

    // MARK: - Split Hero (#home .hm-hero)

    private func heroSection(for ch: Channel) -> some View {
        let prog = service.currentProgram(for: ch, at: now)
        let next = service.nextProgram(for: ch, at: now)
        let isFav = service.isFavorite(ch)

        return HStack(alignment: .center, spacing: 52) {
            // Left metadata column (.hh-txt)
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 14) {
                    CableLivePill(
                        text: player.currentChannel?.id == ch.id ? "ON NOW" : "LIVE NOW",
                        accent: player.currentChannel?.id == ch.id ? Color(red: 36/255, green: 112/255, blue: 185/255) : CableTheme.red2,
                        showDot: player.currentChannel?.id != ch.id
                    )
                    ChannelLogoView(channel: ch, maxWidth: 110, maxHeight: 42)
                    Text("\(ch.n) · \(ch.displayCall)")
                        .font(.system(size: 21, weight: .semibold))
                        .foregroundColor(CableTheme.tx2)
                }

                Text(prog.title)
                    .font(.system(size: 56, weight: .heavy, design: .rounded))
                    .foregroundColor(CableTheme.tx)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)

                Text("\(prog.timeRangeText)\(prog.description.isEmpty ? "" : " · \(prog.description)")")
                    .font(.system(size: 22, weight: .regular))
                    .foregroundColor(CableTheme.tx2)
                    .lineLimit(2)

                // Progress bar (.hh-bar)
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.white.opacity(0.14))
                        Capsule()
                            .fill(CableTheme.gold)
                            .frame(width: max(12, geo.size.width * prog.progress(at: now)))
                    }
                }
                .frame(maxWidth: 460)
                .frame(height: 6)
                .padding(.top, 2)

                if let next {
                    Text("Up next \(next.startTimeShort) · \(next.title)")
                        .font(.system(size: 20, weight: .medium))
                        .foregroundColor(CableTheme.tx3)
                        .lineLimit(1)
                }

                // Hero Buttons (.hh-btns)
                HStack(spacing: 14) {
                    Button {
                        onWatch(ch)
                    } label: {
                        Label("Watch now", systemImage: "play.fill")
                            .font(.system(size: 22, weight: .bold))
                    }
                    .buttonStyle(CablePillButtonStyle(primary: true))

                    Button(action: onOpenGuide) {
                        Label("Guide", systemImage: "list.bullet.rectangle")
                            .font(.system(size: 21, weight: .semibold))
                    }
                    .buttonStyle(CablePillButtonStyle())

                    Button {
                        service.toggleFavorite(ch)
                    } label: {
                        Label(isFav ? "Favorited" : "Favorite", systemImage: isFav ? "star.fill" : "star")
                            .font(.system(size: 21, weight: .semibold))
                    }
                    .buttonStyle(CablePillButtonStyle(active: isFav))

                    if spotlights.count > 1 {
                        Button {
                            cycleSpotlight(-1)
                        } label: {
                            Image(systemName: "chevron.left")
                                .font(.system(size: 20, weight: .bold))
                        }
                        .buttonStyle(CablePillButtonStyle(compact: true))

                        Button {
                            cycleSpotlight(1)
                        } label: {
                            Image(systemName: "chevron.right")
                                .font(.system(size: 20, weight: .bold))
                        }
                        .buttonStyle(CablePillButtonStyle(compact: true))
                    }
                }
                .padding(.top, 6)

                // Spotlight pagination dots (.hh-dots)
                if spotlights.count > 1 {
                    HStack(spacing: 8) {
                        ForEach(0..<spotlights.count, id: \.self) { idx in
                            let on = idx == (spotlightIdx % spotlights.count)
                            Capsule()
                                .fill(on ? Color.white : Color.white.opacity(0.25))
                                .frame(width: on ? 28 : 9, height: 9)
                                .animation(.easeOut(duration: 0.2), value: spotlightIdx)
                        }
                    }
                    .padding(.top, 4)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            // Right LIVE 16:9 Video Preview (.hh-pv — exact match to ref_home.png!)
            Button {
                onWatch(ch)
            } label: {
                LiveVideoSurface(isPreview: true, showBug: true)
                    .aspectRatio(16/9, contentMode: .fit)
                    .frame(width: 820)
                    .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 22, style: .continuous)
                            .stroke(CableTheme.ln2, lineWidth: 1.5)
                    )
                    .shadow(color: .black.opacity(0.6), radius: 28, y: 14)
            }
            .buttonStyle(CableCardButtonStyle())
        }
        .padding(.horizontal, 68)
    }

    private func cycleSpotlight(_ delta: Int) {
        guard !spotlights.isEmpty else { return }
        spotlightIdx = (spotlightIdx + delta + spotlights.count) % spotlights.count
        let nextCh = spotlights[spotlightIdx]
        let prog = service.currentProgram(for: nextCh, at: now)
        player.tune(to: nextCh, programTitle: prog.title)
    }

    // MARK: - My Channels Row

    private var myChannelsShelf: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text("My Channels")
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .foregroundColor(CableTheme.tx)
                if !service.favoriteChannels.isEmpty {
                    Text("\(service.favoriteChannels.count)")
                        .font(.system(size: 19, weight: .medium))
                        .foregroundColor(CableTheme.tx3)
                }
            }
            .padding(.horizontal, 68)

            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: 24) {
                    ForEach(service.favoriteChannels) { ch in
                        ChannelCardView(
                            channel: ch,
                            program: service.currentProgram(for: ch, at: now),
                            progress: service.currentProgram(for: ch, at: now).progress(at: now),
                            onSelect: { onWatch(ch) }
                        )
                    }

                    // "+ Add favorite channels" tile (exact match to ref_home.png!)
                    Button(action: onOpenGuide) {
                        VStack(alignment: .leading, spacing: 12) {
                            VStack(spacing: 12) {
                                Image(systemName: "plus")
                                    .font(.system(size: 36, weight: .medium))
                                    .foregroundColor(CableTheme.tx2)
                                Text("Add favorite channels")
                                    .font(.system(size: 20, weight: .semibold))
                                    .foregroundColor(CableTheme.tx2)
                            }
                            .frame(width: 340, height: 191)
                            .background(CableTheme.s2)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 16, style: .continuous)
                                    .stroke(CableTheme.ln, lineWidth: 1)
                            )

                            VStack(alignment: .leading, spacing: 3) {
                                Text("My Channels")
                                    .font(.system(size: 20, weight: .semibold))
                                    .foregroundColor(CableTheme.tx)
                                Text("Pick the channels you love")
                                    .font(.system(size: 17))
                                    .foregroundColor(CableTheme.tx3)
                            }
                        }
                        .frame(width: 340)
                    }
                    .buttonStyle(CableCardButtonStyle())
                }
                .padding(.horizontal, 68)
                .padding(.vertical, 14)
            }
        }
    }

    // MARK: - Category Shelf (.row .rail)

    private func channelShelf(title: String, channels: [Channel]) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(title)
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .foregroundColor(CableTheme.tx)
                Text("\(channels.count) channels")
                    .font(.system(size: 19, weight: .medium))
                    .foregroundColor(CableTheme.tx3)
            }
            .padding(.horizontal, 68)

            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: 24) {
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
                .padding(.horizontal, 68)
                .padding(.vertical, 14)
            }
        }
    }
}

/// Cable's signature 16:9 dark gradient channel card (.card) with cut-out centered logo, LIVE pill, channel number, and red progress bar.
struct ChannelCardView: View {
    let channel: Channel
    let program: EPGProgram
    var progress: Double = 0.5
    let onSelect: () -> Void

    @Environment(\.isFocused) private var isFocused

    var body: some View {
        Button(action: onSelect) {
            ChannelCardContent(channel: channel, program: program, progress: progress)
        }
        .buttonStyle(CableCardButtonStyle())
    }
}

private struct ChannelCardContent: View {
    let channel: Channel
    let program: EPGProgram
    let progress: Double

    @Environment(\.isFocused) private var isFocused

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ZStack {
                LinearGradient(
                    colors: [CableTheme.s3, CableTheme.s1],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )

                // Large centered cut-out channel logo (.card .art .big)
                ChannelLogoView(channel: channel, maxWidth: 210, maxHeight: 86)

                // Bottom subtle shade
                LinearGradient(
                    colors: [.clear, .clear, Color.black.opacity(0.7)],
                    startPoint: .top,
                    endPoint: .bottom
                )

                // Top-left LIVE pill & Bottom-right channel number
                VStack {
                    HStack {
                        CableLivePill(text: "LIVE", showDot: true)
                        Spacer()
                    }
                    .padding(12)
                    Spacer()
                    HStack {
                        Spacer()
                        Text("\(channel.n)")
                            .font(.system(size: 20, weight: .bold, design: .rounded))
                            .foregroundColor(.white.opacity(0.9))
                    }
                    .padding(.horizontal, 14)
                    .padding(.bottom, 12)
                }

                // Bottom red live progress line (.card .prog)
                VStack {
                    Spacer()
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Rectangle().fill(Color.white.opacity(0.15))
                            Rectangle()
                                .fill(CableTheme.red2)
                                .frame(width: geo.size.width * max(0.06, progress))
                        }
                    }
                    .frame(height: 4)
                }
            }
            .frame(width: 340, height: 191)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(isFocused ? Color.white : CableTheme.ln, lineWidth: isFocused ? 4 : 1)
            )
            .shadow(color: isFocused ? .black.opacity(0.65) : .clear, radius: 22, y: 12)

            VStack(alignment: .leading, spacing: 4) {
                Text(program.title)
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundColor(CableTheme.tx)
                    .lineLimit(1)
                Text("\(channel.n) · \(channel.name)")
                    .font(.system(size: 17))
                    .foregroundColor(CableTheme.tx3)
                    .lineLimit(1)
            }
        }
        .frame(width: 340)
    }
}
