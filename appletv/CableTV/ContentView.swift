import SwiftUI

struct ContentView: View {
    @EnvironmentObject private var service: CableService
    @EnvironmentObject private var player: PlayerManager
    @EnvironmentObject private var remote: PhoneRemoteManager

    @State private var activeScreen: CableScreen = .home
    @State private var isWatchingLive = false
    @State private var isMultiviewOpen = false
    @State private var showPairingSheet = false
    @State private var detailsChannel: Channel?
    @State private var didInitialLaunch = false

    var body: some View {
        ZStack {
            CableBackdropView()

            if service.isLoading && service.channels.isEmpty {
                bootSplash
            } else if let err = service.errorMessage, service.channels.isEmpty {
                errorSplash(message: err)
            } else {
                VStack(spacing: 0) {
                    CableTopNav(
                        activeScreen: $activeScreen,
                        onGoLive: { openLiveTV() }
                    )

                    ZStack {
                        switch activeScreen {
                        case .home:
                            HomeView(
                                onWatch: watchChannel,
                                onOpenGuide: { activeScreen = .guide },
                                onOpenMyStuff: { activeScreen = .myStuff }
                            )
                        case .guide:
                            GuideView(
                                onWatch: watchChannel,
                                onShowDetails: { detailsChannel = $0 }
                            )
                        case .myStuff:
                            FavoritesView(onWatch: watchChannel)
                        case .search:
                            SearchView(onWatch: watchChannel)
                        case .settings:
                            SettingsView(
                                onOpenPairing: { showPairingSheet = true },
                                onSleepTriggered: {
                                    player.stop()
                                    isWatchingLive = false
                                    isMultiviewOpen = false
                                }
                            )
                        case .liveTV:
                            HomeView(
                                onWatch: watchChannel,
                                onOpenGuide: { activeScreen = .guide },
                                onOpenMyStuff: { activeScreen = .myStuff }
                            )
                        }
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }

            // Sleep timer overlay (#sleepov)
            if let sleepMsg = service.sleepAlertMessage {
                ZStack {
                    Color.black.opacity(0.88).ignoresSafeArea()
                    VStack(spacing: 22) {
                        Image(systemName: "moon.fill")
                            .font(.system(size: 56))
                            .foregroundColor(CableTheme.gold)
                        Text("Sleep timer")
                            .font(.system(size: 40, weight: .heavy, design: .rounded))
                            .foregroundColor(.white)
                        Text(sleepMsg)
                            .font(.system(size: 24))
                            .foregroundColor(CableTheme.tx2)
                        Button("Keep watching") {
                            service.sleepAlertMessage = nil
                            if let ch = player.currentChannel ?? service.channels.first {
                                watchChannel(ch)
                            }
                        }
                        .buttonStyle(CablePillButtonStyle(primary: true))
                    }
                }
            }
        }
        .environment(\.cableEra, service.eraTheme)
        .fullScreenCover(isPresented: $isWatchingLive) {
            LivePlayerView(
                onOpenHome: {
                    isWatchingLive = false
                    activeScreen = .home
                },
                onOpenGuide: {
                    isWatchingLive = false
                    activeScreen = .guide
                },
                onOpenSettings: {
                    isWatchingLive = false
                    activeScreen = .settings
                },
                onOpenMultiview: {
                    isWatchingLive = false
                    player.stop()
                    isMultiviewOpen = true
                },
                onOpenDetails: { ch in
                    detailsChannel = ch
                },
                onOpenPairing: {
                    isWatchingLive = false
                    showPairingSheet = true
                },
                onExit: {
                    isWatchingLive = false
                }
            )
            .environmentObject(service)
            .environmentObject(player)
            .environmentObject(remote)
            .environment(\.cableEra, service.eraTheme)
            .sheet(item: $detailsChannel) { ch in
                ProgramDetailsSheet(channel: ch, onWatch: {
                    detailsChannel = nil
                    watchChannel(ch)
                })
                .environmentObject(service)
                .environment(\.cableEra, service.eraTheme)
            }
        }
        .fullScreenCover(isPresented: $isMultiviewOpen) {
            MultiviewView(
                initialChannel: player.currentChannel ?? service.channels.first,
                onExpandChannel: { ch in
                    isMultiviewOpen = false
                    watchChannel(ch)
                },
                onExit: {
                    isMultiviewOpen = false
                    if let ch = player.currentChannel ?? service.channels.first {
                        tuneInBackground(ch)
                    }
                }
            )
            .environmentObject(service)
            .environment(\.cableEra, service.eraTheme)
        }
        .sheet(isPresented: $showPairingSheet) {
            PhoneRemotePairingView()
                .environmentObject(remote)
                .environment(\.cableEra, service.eraTheme)
        }
        .sheet(item: $detailsChannel) { ch in
            ProgramDetailsSheet(channel: ch, onWatch: {
                detailsChannel = nil
                watchChannel(ch)
            })
            .environmentObject(service)
            .environment(\.cableEra, service.eraTheme)
        }
        .task {
            wirePhoneRemote()
            await service.loadAll()
            if !didInitialLaunch, !service.channels.isEmpty {
                didInitialLaunch = true
                let startCh = service.channel(byID: service.lastChannelID) ?? service.channels.first
                if let startCh {
                    // Start live stream immediately so Home Hero & Guide Live Preview play right away (just like Cable web/TV!)
                    tuneInBackground(startCh)
                }
                switch service.startupScreen {
                case .home:
                    activeScreen = .home
                case .guide:
                    activeScreen = .guide
                case .liveTV:
                    isWatchingLive = true
                }
            }
        }
    }

    // MARK: - Power-On Splash (#power)

    private var bootSplash: some View {
        VStack(spacing: 24) {
            CableWordmark(height: 112)
            Text("FREE LIVE TV · APPLE TV")
                .font(.system(size: 20, weight: .bold))
                .tracking(7)
                .foregroundColor(CableTheme.tx2)
            CableTuningSpinner()
                .padding(.top, 12)
            Text("Loading channel lineup…")
                .font(.system(size: 23, weight: .medium))
                .foregroundColor(CableTheme.tx3)
        }
    }

    private func errorSplash(message: String) -> some View {
        VStack(spacing: 24) {
            CableWordmark(height: 92)
            Text(message)
                .font(.system(size: 25))
                .foregroundColor(CableTheme.tx2)
                .multilineTextAlignment(.center)
                .frame(maxWidth: 780)
            Button("Try again") {
                Task { await service.loadAll(force: true) }
            }
            .buttonStyle(CablePillButtonStyle(primary: true))
        }
    }

    // MARK: - Tuning & Phone Remote Routing

    private func tuneInBackground(_ channel: Channel) {
        let prog = service.currentProgram(for: channel)
        service.recordWatch(channel)
        player.tune(to: channel, programTitle: prog.title)
        Task { await remote.publishState() }
    }

    private func openLiveTV() {
        if let cur = player.currentChannel {
            if !player.isPlaying && !player.isBuffering {
                tuneInBackground(cur)
            }
            isWatchingLive = true
        } else if let first = service.channels.first {
            watchChannel(first)
        }
    }

    private func watchChannel(_ channel: Channel) {
        let isSame = player.currentChannel?.id == channel.id && (player.isPlaying || player.isBuffering)
        if !isSame {
            tuneInBackground(channel)
        }
        isWatchingLive = true
    }

    private func wirePhoneRemote() {
        remote.stateProvider = { [weak service, weak player] in
            guard let service, let player else { return [:] }
            var dict: [String: Any] = [
                "on": true,
                "mode": isWatchingLive ? "tv" : activeScreen.rawValue.lowercased(),
                "mute": player.isMuted,
                "vol": 100,
                "dev": "Apple TV",
                "app": "tvos 1.0",
                "caps": "tvos",
                "n": service.channels.count
            ]
            if let ch = player.currentChannel {
                let prog = service.currentProgram(for: ch)
                dict["ch"] = [
                    "id": ch.id,
                    "n": ch.n,
                    "name": ch.name,
                    "call": ch.displayCall,
                    "live": true,
                    "logo": "logos/\(ch.id).png"
                ]
                dict["title"] = prog.title
                dict["sub"] = prog.description
                dict["start"] = Int(prog.start)
                dict["end"] = Int(prog.end)
            }
            return dict
        }

        remote.onCommand = { [weak service, weak player] cmd in
            guard let service, let player else { return }
            if cmd.hasPrefix("ch:") {
                let target = String(cmd.dropFirst(3))
                if let num = Int(target), let ch = service.channel(byNumber: num) {
                    watchChannel(ch)
                } else if let ch = service.channel(byID: target) {
                    watchChannel(ch)
                }
            } else if cmd == "chup" || cmd == "up" {
                if let cur = player.currentChannel, let next = service.adjacentChannel(from: cur, offset: 1) {
                    watchChannel(next)
                }
            } else if cmd == "chdn" || cmd == "down" {
                if let cur = player.currentChannel, let prev = service.adjacentChannel(from: cur, offset: -1) {
                    watchChannel(prev)
                }
            } else if cmd == "last" {
                if let prev = player.previousChannel { watchChannel(prev) }
            } else if cmd == "guide" {
                isWatchingLive = false
                isMultiviewOpen = false
                activeScreen = .guide
            } else if cmd == "home" {
                isWatchingLive = false
                isMultiviewOpen = false
                activeScreen = .home
            } else if cmd == "live" || cmd == "tv" {
                openLiveTV()
            } else if cmd == "mute" {
                player.toggleMute()
            } else if cmd == "cc" {
                player.toggleCaptions()
            } else if cmd == "back" {
                isWatchingLive = false
                isMultiviewOpen = false
            }
        }
    }
}

/// Program Details Modal (#details).
struct ProgramDetailsSheet: View {
    @EnvironmentObject private var service: CableService
    @Environment(\.dismiss) private var dismiss

    let channel: Channel
    let onWatch: () -> Void

    var body: some View {
        let now = Date()
        let prog = service.currentProgram(for: channel, at: now)
        let next = service.nextProgram(for: channel, at: now)
        let isFav = service.isFavorite(channel)

        ZStack {
            CableBackdropView()

            HStack(spacing: 48) {
                VStack(spacing: 16) {
                    ChannelLogoView(channel: channel, maxWidth: 260, maxHeight: 130)
                    Text("CH \(channel.n) · \(channel.displayCall)")
                        .font(.system(size: 24, weight: .bold, design: .rounded))
                        .foregroundColor(CableTheme.tx2)
                }
                .frame(width: 340, height: 340)
                .background(
                    LinearGradient(colors: [CableTheme.s3, CableTheme.s1], startPoint: .topLeading, endPoint: .bottomTrailing)
                )
                .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 24, style: .continuous)
                        .stroke(CableTheme.ln2, lineWidth: 1.5)
                )

                VStack(alignment: .leading, spacing: 18) {
                    HStack(spacing: 12) {
                        CableLivePill(text: "LIVE NOW", showDot: true)
                        Text("\(channel.n) \(channel.name) · \(prog.timeRangeText)")
                            .font(.system(size: 22, weight: .semibold))
                            .foregroundColor(CableTheme.tx2)
                    }

                    Text(prog.title)
                        .font(.system(size: 46, weight: .heavy, design: .rounded))
                        .foregroundColor(.white)
                        .lineLimit(2)

                    Text(prog.description.isEmpty ? (channel.tag ?? "Live broadcast on Cable.") : prog.description)
                        .font(.system(size: 23))
                        .foregroundColor(CableTheme.tx2)
                        .lineSpacing(5)
                        .lineLimit(4)

                    if let next {
                        Text("Up next \(next.startTimeShort) · \(next.title)")
                            .font(.system(size: 20, weight: .semibold))
                            .foregroundColor(CableTheme.tx3)
                    }

                    HStack(spacing: 18) {
                        Button(action: onWatch) {
                            Label("Watch now", systemImage: "play.fill")
                                .font(.system(size: 22, weight: .bold))
                        }
                        .buttonStyle(CablePillButtonStyle(primary: true))

                        Button {
                            service.toggleFavorite(channel)
                        } label: {
                            Label(isFav ? "Favorited" : "Favorite", systemImage: isFav ? "star.fill" : "star")
                                .font(.system(size: 22, weight: .semibold))
                        }
                        .buttonStyle(CablePillButtonStyle(active: isFav))

                        Button("Close") {
                            dismiss()
                        }
                        .buttonStyle(CablePillButtonStyle())
                    }
                    .padding(.top, 10)
                }
            }
            .padding(64)
        }
    }
}
