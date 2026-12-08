import SwiftUI

enum AppTab: Hashable {
    case home
    case guide
    case favorites
    case search
    case settings
}

struct ContentView: View {
    @EnvironmentObject private var service: CableService
    @EnvironmentObject private var player: PlayerManager
    @EnvironmentObject private var remote: PhoneRemoteManager

    @State private var selectedTab: AppTab = .home
    @State private var isWatchingLive = false
    @State private var showPairingSheet = false
    @State private var didInitialLaunch = false

    var body: some View {
        ZStack {
            Color(red: 0.04, green: 0.055, blue: 0.10)
                .ignoresSafeArea()

            if service.isLoading && service.channels.isEmpty {
                loadingSplash
            } else if let err = service.errorMessage, service.channels.isEmpty {
                errorSplash(message: err)
            } else {
                TabView(selection: $selectedTab) {
                    HomeView(onWatch: watchChannel)
                        .tabItem { Label("Home", systemImage: "house.fill") }
                        .tag(AppTab.home)

                    GuideView(onWatch: watchChannel)
                        .tabItem { Label("Guide", systemImage: "list.bullet.rectangle.portrait.fill") }
                        .tag(AppTab.guide)

                    FavoritesView(onWatch: watchChannel)
                        .tabItem { Label("Favorites", systemImage: "star.fill") }
                        .tag(AppTab.favorites)

                    SearchView(onWatch: watchChannel)
                        .tabItem { Label("Search", systemImage: "magnifyingglass") }
                        .tag(AppTab.search)

                    SettingsView(onOpenPairing: { showPairingSheet = true })
                        .tabItem { Label("Settings", systemImage: "gearshape.fill") }
                        .tag(AppTab.settings)
                }
            }
        }
        .fullScreenCover(isPresented: $isWatchingLive) {
            LivePlayerView(
                onOpenGuide: {
                    isWatchingLive = false
                    selectedTab = .guide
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
        }
        .sheet(isPresented: $showPairingSheet) {
            PhoneRemotePairingView()
                .environmentObject(remote)
        }
        .task {
            wirePhoneRemote()
            await service.loadAll()
            if !didInitialLaunch, !service.channels.isEmpty {
                didInitialLaunch = true
                let startCh = service.channel(byID: service.lastChannelID) ?? service.channels.first
                if let startCh, service.autoPlayOnLaunch {
                    watchChannel(startCh)
                }
            }
        }
    }

    // MARK: - Splash States

    private var loadingSplash: some View {
        VStack(spacing: 28) {
            CableWordmark(fontSize: 64)
            Text("FREE LIVE TV · APPLE TV")
                .font(.system(size: 22, weight: .bold, design: .rounded))
                .tracking(6)
                .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
            ProgressView()
                .tint(Color(hex: "#ffcc00") ?? .yellow)
                .scaleEffect(1.5)
            Text("Loading 308 live channels & program guide…")
                .font(.system(size: 24))
                .foregroundColor(.white.opacity(0.72))
        }
    }

    private func errorSplash(message: String) -> some View {
        VStack(spacing: 24) {
            CableWordmark(fontSize: 52)
            Text(message)
                .font(.system(size: 26))
                .foregroundColor(.white.opacity(0.85))
                .multilineTextAlignment(.center)
                .frame(maxWidth: 780)
            Button("Try Again") {
                Task { await service.loadAll(force: true) }
            }
            .buttonStyle(.borderedProminent)
        }
    }

    // MARK: - Channel Tuning & Phone Remote Commands

    private func watchChannel(_ channel: Channel) {
        let prog = service.currentProgram(for: channel)
        service.recordWatch(channel)
        player.tune(to: channel, programTitle: prog.title)
        isWatchingLive = true
        Task { await remote.publishState() }
    }

    private func wirePhoneRemote() {
        remote.stateProvider = { [weak service, weak player] in
            guard let service, let player else { return [:] }
            var dict: [String: Any] = [
                "on": true,
                "mode": isWatchingLive ? "tv" : "guide",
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
                if let prev = player.previousChannel {
                    watchChannel(prev)
                }
            } else if cmd == "guide" {
                isWatchingLive = false
                selectedTab = .guide
            } else if cmd == "home" {
                isWatchingLive = false
                selectedTab = .home
            } else if cmd == "live" || cmd == "tv" {
                if let cur = player.currentChannel ?? service.channels.first {
                    watchChannel(cur)
                }
            } else if cmd == "mute" {
                player.toggleMute()
            } else if cmd == "cc" {
                player.toggleCaptions()
            } else if cmd == "back" {
                isWatchingLive = false
            }
        }
    }
}
