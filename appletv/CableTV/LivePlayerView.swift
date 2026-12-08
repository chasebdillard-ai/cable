import SwiftUI

/// Exact Cable Full-Screen Live TV experience matching ref_live_hud.png:
/// - Edge-to-edge live AVPlayerLayer with Siri Remote CH +/- (swipe ▲/▼ & hardware pageUp/pageDown)
/// - Floating square-rounded Action Tile Row (#remote) directly above the Info Banner (#banner)
/// - Translucent left-edge Mini-Guide Drawer (#mini) on swipe ◀
struct LivePlayerView: View {
    @EnvironmentObject private var service: CableService
    @EnvironmentObject private var player: PlayerManager
    @EnvironmentObject private var remote: PhoneRemoteManager

    let onOpenHome: () -> Void
    let onOpenGuide: () -> Void
    let onOpenSettings: () -> Void
    let onOpenMultiview: () -> Void
    let onOpenDetails: (Channel) -> Void
    let onOpenPairing: () -> Void
    let onExit: () -> Void

    @State private var showHUD = true
    @State private var showMiniGuide = false
    @State private var bannerHideTask: Task<Void, Never>?
    @State private var now = Date()
    @FocusState private var hudFocus: HUDFocus?

    enum HUDFocus: Hashable {
        case canvas
        case tile(String)
        case miniChannel(String)
    }

    private let clockTimer = Timer.publish(every: 15, on: .main, in: .common).autoconnect()

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()

            LiveVideoSurface(
                isPreview: false,
                showBug: !showHUD && !showMiniGuide,
                onChannelStep: { delta in stepChannel(delta) }
            )
            .ignoresSafeArea()

            // Hidden focus target for Siri Remote gestures while watching cleanly full screen
            if !showHUD && !showMiniGuide {
                Button(action: { revealHUD(autoHide: true, focusDefault: true) }) {
                    Color.clear
                }
                .buttonStyle(.plain)
                .focused($hudFocus, equals: .canvas)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }

            // Full-screen stream error dialog (#snow)
            if let err = player.streamError {
                streamErrorOverlay(message: err)
            }

            // Exact Cable Action Tile Row (#remote) + Info Banner (#banner) matching ref_live_hud.png
            if showHUD && !showMiniGuide, let ch = player.currentChannel {
                liveHUDOverlay(for: ch)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }

            // Exact Cable Translucent Mini-Guide Drawer (#mini)
            if showMiniGuide {
                miniGuideDrawer
                    .transition(.move(edge: .leading).combined(with: .opacity))
            }
        }
        .animation(.easeOut(duration: 0.2), value: showHUD)
        .animation(.easeOut(duration: 0.2), value: showMiniGuide)
        .onAppear {
            revealHUD(autoHide: true, focusDefault: true)
        }
        .onDisappear {
            bannerHideTask?.cancel()
        }
        .onReceive(clockTimer) { tick in
            now = tick
        }
        .onMoveCommand { direction in
            if showMiniGuide { return }
            if !showHUD {
                switch direction {
                case .up:
                    stepChannel(1)
                case .down:
                    stepChannel(-1)
                case .left:
                    openMiniGuide()
                case .right:
                    revealHUD(autoHide: true, focusDefault: true)
                @unknown default:
                    break
                }
            }
        }
        .onPlayPauseCommand {
            if showMiniGuide {
                showMiniGuide = false
                hudFocus = .canvas
            } else {
                player.togglePlayPause()
                revealHUD(autoHide: true, focusDefault: false)
            }
        }
        .onExitCommand {
            if showMiniGuide {
                showMiniGuide = false
                hudFocus = .canvas
            } else if showHUD {
                showHUD = false
                hudFocus = .canvas
            } else {
                onExit()
            }
        }
    }

    // MARK: - Live TV HUD (#remote + #banner matching ref_live_hud.png)

    private func liveHUDOverlay(for ch: Channel) -> some View {
        let prog = service.currentProgram(for: ch, at: now)
        let next = service.nextProgram(for: ch, at: now)
        let isFav = service.isFavorite(ch)
        let clockFmt: DateFormatter = {
            let f = DateFormatter()
            f.dateFormat = "h:mm a"
            return f
        }()

        return VStack(spacing: 18) {
            Spacer()

            // Floating Square-Rounded Action Tile Row (#remote)
            HStack(spacing: 12) {
                actionTile(id: "home", icon: "house.fill", label: "Home") {
                    onOpenHome()
                }
                actionTile(id: "guide", icon: "list.bullet.rectangle", label: "Guide") {
                    onOpenGuide()
                }
                actionTile(id: "mini", icon: "list.bullet", label: "Channels") {
                    openMiniGuide()
                }
                actionTile(id: "last", icon: "arrow.uturn.backward", label: "Last") {
                    if let prev = player.previousChannel { tune(prev) }
                }
                actionTile(id: "details", icon: "info.circle", label: "Details") {
                    onOpenDetails(ch)
                }
                actionTile(id: "fav", icon: isFav ? "star.fill" : "star", label: isFav ? "Favorited" : "Favorite", active: isFav, activeFill: CableTheme.s3) {
                    service.toggleFavorite(ch)
                    revealHUD(autoHide: true, focusDefault: false)
                }
                actionTile(id: "cc", icon: "captions.bubble", label: player.captionsEnabled ? "CC ON" : "CC OFF", active: player.captionsEnabled, activeFill: .white) {
                    player.toggleCaptions()
                    revealHUD(autoHide: true, focusDefault: false)
                }
                actionTile(id: "mv", icon: "square.grid.2x2.fill", label: "Multiview") {
                    onOpenMultiview()
                }
                actionTile(id: "settings", icon: "gearshape.fill", label: "Settings") {
                    onOpenSettings()
                }
                actionTile(id: "pair", icon: "iphone", label: "Phone Remote") {
                    onOpenPairing()
                }
            }
            .padding(.horizontal, 52)

            // Bottom Frosted Info Banner (#banner — exact match to ref_live_hud.png)
            HStack(spacing: 28) {
                // Left Channel Column (.bn-ch)
                VStack(spacing: 10) {
                    ChannelLogoView(channel: ch, maxWidth: 146, maxHeight: 56)
                    Text("\(ch.n)")
                        .font(.system(size: 30, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .foregroundColor(CableTheme.tx2)
                }
                .frame(width: 170)

                Rectangle()
                    .fill(CableTheme.ln)
                    .frame(width: 1, height: 112)

                // Main Program Info (.bn-main)
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 14) {
                        CableLivePill(text: "LIVE")
                        Text(prog.title)
                            .font(.system(size: 32, weight: .bold, design: .rounded))
                            .foregroundColor(CableTheme.tx)
                            .lineLimit(1)
                        Spacer()
                        Text(clockFmt.string(from: now))
                            .font(.system(size: 21, weight: .semibold))
                            .monospacedDigit()
                            .foregroundColor(CableTheme.tx2)
                    }

                    Text(prog.description.isEmpty ? (ch.tag ?? "LIVE network feed") : prog.description)
                        .font(.system(size: 21))
                        .foregroundColor(CableTheme.tx2)
                        .lineLimit(1)

                    // Progress bar (.bn-bar)
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color.white.opacity(0.14))
                            Capsule()
                                .fill(CableTheme.gold)
                                .frame(width: max(18, geo.size.width * prog.progress(at: now)))
                        }
                    }
                    .frame(height: 6)
                    .padding(.vertical, 4)

                    if let next {
                        HStack(spacing: 6) {
                            Text("Up next \(next.startTimeShort)")
                                .font(.system(size: 19, weight: .semibold))
                                .foregroundColor(CableTheme.tx2)
                            Text("· \(next.title)")
                                .font(.system(size: 19))
                                .foregroundColor(CableTheme.tx3)
                                .lineLimit(1)
                        }
                    } else {
                        Text("LIVE network feed · \(ch.name)")
                            .font(.system(size: 19, weight: .medium))
                            .foregroundColor(CableTheme.tx3)
                    }
                }
            }
            .padding(.horizontal, 34)
            .padding(.vertical, 24)
            .background(
                LinearGradient(
                    colors: [CableTheme.s1.opacity(0.90), CableTheme.darkInk.opacity(0.96)],
                    startPoint: .top,
                    endPoint: .bottom
                )
            )
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 22, style: .continuous)
                    .stroke(CableTheme.ln, lineWidth: 1)
            )
            .shadow(color: .black.opacity(0.65), radius: 34, y: 16)
            .padding(.horizontal, 58)
            .padding(.bottom, 44)
        }
        .background(
            LinearGradient(
                colors: [.clear, .clear, Color.black.opacity(0.72)],
                startPoint: .top,
                endPoint: .bottom
            )
            .ignoresSafeArea()
        )
    }

    private func actionTile(
        id: String,
        icon: String,
        label: String,
        active: Bool = false,
        activeFill: Color = .white,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            VStack(spacing: 8) {
                Image(systemName: icon)
                    .font(.system(size: 24, weight: .semibold))
                Text(label)
                    .font(.system(size: 16, weight: .semibold))
                    .lineLimit(1)
            }
        }
        .buttonStyle(CableTileButtonStyle(active: active, activeFill: activeFill))
        .focused($hudFocus, equals: .tile(id))
    }

    // MARK: - Translucent Mini-Guide Drawer (#mini)

    private var miniGuideDrawer: some View {
        HStack {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .firstTextBaseline) {
                    Text("Channels")
                        .font(.system(size: 30, weight: .bold, design: .rounded))
                        .foregroundColor(.white)
                    Spacer()
                    Text("▲▼ browse · OK tune")
                        .font(.system(size: 16, weight: .medium))
                        .foregroundColor(CableTheme.tx3)
                }
                .padding(.horizontal, 26)
                .padding(.top, 26)

                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(spacing: 8) {
                            ForEach(service.channels) { ch in
                                let prog = service.currentProgram(for: ch, at: now)
                                let isCurrent = player.currentChannel?.id == ch.id
                                MiniGuideRowButton(
                                    channel: ch,
                                    program: prog,
                                    progress: prog.progress(at: now),
                                    isCurrent: isCurrent,
                                    onSelect: {
                                        tune(ch)
                                        showMiniGuide = false
                                    }
                                )
                                .id(ch.id)
                                .focused($hudFocus, equals: .miniChannel(ch.id))
                            }
                        }
                        .padding(.horizontal, 18)
                        .padding(.bottom, 26)
                    }
                    .onAppear {
                        if let cur = player.currentChannel {
                            proxy.scrollTo(cur.id, anchor: .center)
                            hudFocus = .miniChannel(cur.id)
                        }
                    }
                }
            }
            .frame(width: 660)
            .background(
                LinearGradient(
                    colors: [CableTheme.bg2.opacity(0.95), CableTheme.bg.opacity(0.98)],
                    startPoint: .top,
                    endPoint: .bottom
                )
            )
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 24, style: .continuous)
                    .stroke(CableTheme.ln, lineWidth: 1)
            )
            .shadow(color: .black.opacity(0.7), radius: 30, y: 12)
            .padding(.leading, 44)
            .padding(.vertical, 36)

            Spacer()
        }
        .ignoresSafeArea()
    }

    private func streamErrorOverlay(message: String) -> some View {
        VStack(spacing: 22) {
            Text("Technical difficulties")
                .font(.system(size: 38, weight: .heavy, design: .rounded))
                .foregroundColor(.white)
            Text(message)
                .font(.system(size: 22))
                .foregroundColor(CableTheme.tx2)
                .multilineTextAlignment(.center)
                .frame(maxWidth: 740)
            HStack(spacing: 18) {
                Button("Retry") { player.retryCurrent() }
                    .buttonStyle(CablePillButtonStyle(primary: true))
                Button("Next channel") { stepChannel(1) }
                    .buttonStyle(CablePillButtonStyle())
                Button("Guide") { onOpenGuide() }
                    .buttonStyle(CablePillButtonStyle())
            }
        }
        .padding(48)
        .background(CableTheme.s1.opacity(0.95))
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .stroke(CableTheme.ln2, lineWidth: 1.5)
        )
    }

    // MARK: - Helpers

    private func stepChannel(_ delta: Int) {
        guard let cur = player.currentChannel,
              let next = service.adjacentChannel(from: cur, offset: delta) else { return }
        tune(next)
    }

    private func tune(_ ch: Channel) {
        let prog = service.currentProgram(for: ch, at: now)
        service.recordWatch(ch)
        player.tune(to: ch, programTitle: prog.title)
        revealHUD(autoHide: true, focusDefault: false)
        Task { await remote.publishState() }
    }

    private func openMiniGuide() {
        bannerHideTask?.cancel()
        showHUD = false
        showMiniGuide = true
    }

    private func revealHUD(autoHide: Bool, focusDefault: Bool) {
        showHUD = true
        if focusDefault {
            hudFocus = .tile("guide")
        }
        bannerHideTask?.cancel()
        if autoHide {
            bannerHideTask = Task {
                try? await Task.sleep(nanoseconds: 8_000_000_000)
                if !Task.isCancelled && !showMiniGuide {
                    showHUD = false
                    hudFocus = .canvas
                }
            }
        }
    }
}

private struct MiniGuideRowButton: View {
    let channel: Channel
    let program: EPGProgram
    let progress: Double
    let isCurrent: Bool
    let onSelect: () -> Void

    @Environment(\.isFocused) private var isFocused

    var body: some View {
        Button(action: onSelect) {
            MiniGuideRowInner(channel: channel, program: program, progress: progress, isCurrent: isCurrent)
        }
        .buttonStyle(.plain)
    }
}

private struct MiniGuideRowInner: View {
    let channel: Channel
    let program: EPGProgram
    let progress: Double
    let isCurrent: Bool

    @Environment(\.isFocused) private var isFocused

    var body: some View {
        HStack(spacing: 16) {
            Text("\(channel.n)")
                .font(.system(size: 22, weight: .bold, design: .rounded))
                .monospacedDigit()
                .foregroundColor(isCurrent ? CableTheme.red2 : CableTheme.tx2)
                .frame(width: 60, alignment: .trailing)

            ChannelLogoView(channel: channel, maxWidth: 96, maxHeight: 42)
                .frame(width: 100)

            VStack(alignment: .leading, spacing: 4) {
                Text(program.title)
                    .font(.system(size: 21, weight: .semibold))
                    .foregroundColor(.white)
                    .lineLimit(1)
                Text(channel.name)
                    .font(.system(size: 17))
                    .foregroundColor(CableTheme.tx3)
                    .lineLimit(1)
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.white.opacity(0.12))
                        Capsule().fill(CableTheme.red2).frame(width: geo.size.width * max(0.06, progress))
                    }
                }
                .frame(height: 4)
                .padding(.top, 2)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .background(isFocused ? Color.white.opacity(0.14) : Color.clear)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(isFocused ? Color.white : Color.clear, lineWidth: 2.5)
        )
        .opacity(isFocused || isCurrent ? 1.0 : 0.74)
    }
}
