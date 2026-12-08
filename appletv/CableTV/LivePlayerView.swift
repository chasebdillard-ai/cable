import SwiftUI
import AVFoundation
import UIKit

/// Native AVPlayerLayer host with Siri Remote hardware Channel +/- (pageUp/pageDown) support.
struct NativeVideoLayerView: UIViewControllerRepresentable {
    let player: AVPlayer
    let onChannelStep: (Int) -> Void

    func makeUIViewController(context: Context) -> PlayerLayerViewController {
        let vc = PlayerLayerViewController()
        vc.player = player
        vc.onChannelStep = onChannelStep
        return vc
    }

    func updateUIViewController(_ uiViewController: PlayerLayerViewController, context: Context) {
        uiViewController.player = player
        uiViewController.onChannelStep = onChannelStep
    }
}

final class PlayerLayerViewController: UIViewController {
    var player: AVPlayer? {
        didSet { playerLayer.player = player }
    }
    var onChannelStep: ((Int) -> Void)?

    private let playerLayer = AVPlayerLayer()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        playerLayer.videoGravity = .resizeAspect
        playerLayer.player = player
        view.layer.addSublayer(playerLayer)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        playerLayer.frame = view.bounds
    }

    override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        for press in presses {
            if press.type == .pageUp {
                onChannelStep?(1)
                return
            } else if press.type == .pageDown {
                onChannelStep?(-1)
                return
            }
        }
        super.pressesBegan(presses, with: event)
    }
}

struct LivePlayerView: View {
    @EnvironmentObject private var service: CableService
    @EnvironmentObject private var player: PlayerManager
    @EnvironmentObject private var remote: PhoneRemoteManager

    let onOpenGuide: () -> Void
    let onOpenPairing: () -> Void
    let onExit: () -> Void

    @State private var showBanner = true
    @State private var showMiniGuide = false
    @State private var bannerHideTask: Task<Void, Never>?
    @State private var now = Date()
    @FocusState private var hudFocus: HUDFocus?

    enum HUDFocus: Hashable {
        case canvas
        case action(String)
        case miniChannel(String)
    }

    private let clockTimer = Timer.publish(every: 15, on: .main, in: .common).autoconnect()

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()

            NativeVideoLayerView(player: player.player) { delta in
                stepChannel(delta)
            }
            .ignoresSafeArea()

            // Hidden focus anchor for full-screen Siri Remote gestures when HUD is hidden
            if !showBanner && !showMiniGuide {
                Button(action: { revealBanner(autoHide: true) }) {
                    Color.clear
                }
                .buttonStyle(.plain)
                .focused($hudFocus, equals: .canvas)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }

            // Buffering / Stream Error state
            if player.isBuffering && player.streamError == nil {
                bufferingOverlay
            } else if let err = player.streamError {
                errorOverlay(message: err)
            }

            // Subtle corner channel bug when HUD is hidden
            if !showBanner && !showMiniGuide && service.showCornerBug, let ch = player.currentChannel {
                VStack {
                    Spacer()
                    HStack {
                        Spacer()
                        HStack(spacing: 10) {
                            ChannelLogoView(channel: ch, width: 62, height: 36, cornerRadius: 8)
                            Text("\(ch.n)")
                                .font(.system(size: 22, weight: .black, design: .rounded))
                                .foregroundColor(.white.opacity(0.9))
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(Color.black.opacity(0.45))
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .padding(.trailing, 54)
                        .padding(.bottom, 42)
                    }
                }
                .allowsHitTesting(false)
            }

            // Cable Info Banner + Quick Action Bar
            if showBanner && !showMiniGuide, let ch = player.currentChannel {
                infoBannerOverlay(for: ch)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }

            // Translucent Mini-Guide Drawer (left edge)
            if showMiniGuide {
                miniGuideDrawer
                    .transition(.move(edge: .leading).combined(with: .opacity))
            }
        }
        .animation(.easeOut(duration: 0.22), value: showBanner)
        .animation(.easeOut(duration: 0.22), value: showMiniGuide)
        .onAppear {
            revealBanner(autoHide: true)
            if !showBanner { hudFocus = .canvas }
        }
        .onDisappear {
            bannerHideTask?.cancel()
        }
        .onReceive(clockTimer) { tick in
            now = tick
        }
        .onMoveCommand { direction in
            if showMiniGuide { return }
            switch direction {
            case .up:
                stepChannel(1)
            case .down:
                stepChannel(-1)
            case .left:
                if !showBanner {
                    openMiniGuide()
                }
            case .right:
                if !showBanner {
                    revealBanner(autoHide: true)
                }
            @unknown default:
                break
            }
        }
        .onPlayPauseCommand {
            if showMiniGuide {
                showMiniGuide = false
                hudFocus = .canvas
            } else {
                player.togglePlayPause()
                revealBanner(autoHide: true)
            }
        }
        .onExitCommand {
            if showMiniGuide {
                showMiniGuide = false
                hudFocus = .canvas
            } else if showBanner {
                showBanner = false
                hudFocus = .canvas
            } else {
                onExit()
            }
        }
    }

    // MARK: - Subviews

    private var bufferingOverlay: some View {
        VStack(spacing: 18) {
            if let ch = player.currentChannel {
                ChannelLogoView(channel: ch, width: 150, height: 90, cornerRadius: 16)
                Text("CH \(ch.n) · \(ch.name)")
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .foregroundColor(.white)
            }
            ProgressView()
                .tint(Color(hex: "#ffcc00") ?? .yellow)
                .scaleEffect(1.4)
            Text("Tuning live stream…")
                .font(.system(size: 22, weight: .medium))
                .foregroundColor(.white.opacity(0.75))
        }
        .padding(44)
        .background(.ultraThinMaterial)
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    private func errorOverlay(message: String) -> some View {
        VStack(spacing: 22) {
            Image(systemName: "tv.slash")
                .font(.system(size: 56))
                .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
            Text("Technical Difficulties")
                .font(.system(size: 34, weight: .bold))
                .foregroundColor(.white)
            Text(message)
                .font(.system(size: 22))
                .foregroundColor(.white.opacity(0.8))
                .multilineTextAlignment(.center)
                .frame(maxWidth: 720)
            HStack(spacing: 20) {
                Button("Retry Stream") {
                    player.retryCurrent()
                }
                .buttonStyle(.borderedProminent)
                Button("Next Channel") {
                    stepChannel(1)
                }
                .buttonStyle(.bordered)
                Button("Open Guide") {
                    onOpenGuide()
                }
                .buttonStyle(.bordered)
            }
        }
        .padding(48)
        .background(Color(red: 0.05, green: 0.07, blue: 0.14).opacity(0.94))
        .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 26, style: .continuous)
                .stroke(Color.white.opacity(0.18), lineWidth: 1.5)
        )
    }

    private func infoBannerOverlay(for ch: Channel) -> some View {
        let prog = service.currentProgram(for: ch, at: now)
        let next = service.nextProgram(for: ch, at: now)
        let isFav = service.isFavorite(ch)

        return VStack {
            // Top hint pill
            HStack {
                CableWordmark(fontSize: 26)
                Spacer()
                Text("Swipe ▲▼ Change Channel  ·  Swipe ◀ Channel List  ·  Menu Back")
                    .font(.system(size: 20, weight: .medium))
                    .foregroundColor(.white.opacity(0.75))
                    .padding(.horizontal, 18)
                    .padding(.vertical, 8)
                    .background(Color.black.opacity(0.55))
                    .clipShape(Capsule())
            }
            .padding(.horizontal, 60)
            .padding(.top, 42)

            Spacer()

            VStack(alignment: .leading, spacing: 20) {
                // Quick Action Row
                HStack(spacing: 14) {
                    hudButton(id: "guide", icon: "list.bullet.rectangle", title: "Guide") {
                        onOpenGuide()
                    }
                    hudButton(id: "channels", icon: "tv", title: "Channels") {
                        openMiniGuide()
                    }
                    hudButton(id: "chdn", icon: "chevron.down", title: "CH −") {
                        stepChannel(-1)
                    }
                    hudButton(id: "chup", icon: "chevron.up", title: "CH +") {
                        stepChannel(1)
                    }
                    hudButton(id: "last", icon: "arrow.uturn.backward", title: "Last") {
                        if let prev = player.previousChannel {
                            tune(prev)
                        }
                    }
                    hudButton(id: "fav", icon: isFav ? "star.fill" : "star", title: isFav ? "Favorited" : "Favorite") {
                        service.toggleFavorite(ch)
                        revealBanner(autoHide: true)
                    }
                    hudButton(id: "cc", icon: "captions.bubble", title: player.captionsEnabled ? "CC ON" : "CC OFF") {
                        player.toggleCaptions()
                        revealBanner(autoHide: true)
                    }
                    hudButton(id: "phone", icon: "iphone.radiowaves.left.and.right", title: "Phone Remote") {
                        onOpenPairing()
                    }
                }

                // Channel & Program Card
                HStack(spacing: 26) {
                    VStack(spacing: 8) {
                        ChannelLogoView(channel: ch, width: 140, height: 84, cornerRadius: 14)
                        Text("CH \(ch.n)")
                            .font(.system(size: 22, weight: .black, design: .rounded))
                            .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        HStack(spacing: 12) {
                            Text("LIVE")
                                .font(.system(size: 16, weight: .black))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 4)
                                .background(Color(hex: "#ff2d55") ?? .red)
                                .foregroundColor(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))

                            Text(ch.name)
                                .font(.system(size: 22, weight: .bold))
                                .foregroundColor(.white.opacity(0.85))

                            Spacer()

                            Text(prog.timeRangeText)
                                .font(.system(size: 20, weight: .medium))
                                .foregroundColor(.white.opacity(0.7))
                        }

                        Text(prog.title)
                            .font(.system(size: 36, weight: .heavy, design: .rounded))
                            .foregroundColor(.white)
                            .lineLimit(1)

                        if !prog.description.isEmpty {
                            Text(prog.description)
                                .font(.system(size: 20))
                                .foregroundColor(.white.opacity(0.78))
                                .lineLimit(2)
                        }

                        // Live Progress Bar
                        GeometryReader { geo in
                            ZStack(alignment: .leading) {
                                Capsule().fill(Color.white.opacity(0.18))
                                Capsule()
                                    .fill(Color(hex: "#ffcc00") ?? .yellow)
                                    .frame(width: geo.size.width * prog.progress(at: now))
                            }
                        }
                        .frame(height: 6)
                        .padding(.top, 4)

                        if let next {
                            Text("Up Next: \(next.title) (\(next.timeRangeText))")
                                .font(.system(size: 18, weight: .medium))
                                .foregroundColor(.white.opacity(0.65))
                                .lineLimit(1)
                        }
                    }
                }
                .padding(28)
                .background(Color(red: 0.05, green: 0.07, blue: 0.14).opacity(0.92))
                .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 24, style: .continuous)
                        .stroke(Color.white.opacity(0.16), lineWidth: 1.5)
                )
            }
            .padding(.horizontal, 60)
            .padding(.bottom, 48)
        }
        .background(
            LinearGradient(
                colors: [.black.opacity(0.6), .clear, .clear, .black.opacity(0.85)],
                startPoint: .top,
                endPoint: .bottom
            )
            .ignoresSafeArea()
        )
    }

    private func hudButton(id: String, icon: String, title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                Image(systemName: icon)
                Text(title)
                    .font(.system(size: 20, weight: .bold))
            }
            .padding(.horizontal, 18)
            .padding(.vertical, 12)
        }
        .focused($hudFocus, equals: .action(id))
    }

    private var miniGuideDrawer: some View {
        HStack {
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Text("Channels")
                        .font(.system(size: 36, weight: .black, design: .rounded))
                    Spacer()
                    Text("\(service.channels.count) Live")
                        .font(.system(size: 20, weight: .bold))
                        .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                }

                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(spacing: 12) {
                            ForEach(service.channels) { ch in
                                let prog = service.currentProgram(for: ch, at: now)
                                let isCurrent = player.currentChannel?.id == ch.id
                                Button {
                                    tune(ch)
                                    showMiniGuide = false
                                } label: {
                                    HStack(spacing: 16) {
                                        Text("\(ch.n)")
                                            .font(.system(size: 22, weight: .black, design: .rounded))
                                            .foregroundColor(isCurrent ? (Color(hex: "#ffcc00") ?? .yellow) : .white.opacity(0.7))
                                            .frame(width: 58, alignment: .trailing)

                                        ChannelLogoView(channel: ch, width: 78, height: 48, cornerRadius: 8)

                                        VStack(alignment: .leading, spacing: 4) {
                                            Text(ch.name)
                                                .font(.system(size: 22, weight: .bold))
                                                .foregroundColor(.white)
                                                .lineLimit(1)
                                            Text(prog.title)
                                                .font(.system(size: 18))
                                                .foregroundColor(.white.opacity(0.7))
                                                .lineLimit(1)
                                        }
                                        Spacer()
                                        if isCurrent {
                                            Image(systemName: "speaker.wave.2.fill")
                                                .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                                        }
                                    }
                                    .padding(.horizontal, 16)
                                    .padding(.vertical, 12)
                                }
                                .id(ch.id)
                                .focused($hudFocus, equals: .miniChannel(ch.id))
                            }
                        }
                        .padding(.vertical, 8)
                    }
                    .onAppear {
                        if let cur = player.currentChannel {
                            proxy.scrollTo(cur.id, anchor: .center)
                            hudFocus = .miniChannel(cur.id)
                        }
                    }
                }
            }
            .padding(32)
            .frame(width: 660)
            .background(Color(red: 0.04, green: 0.06, blue: 0.13).opacity(0.95))
            .overlay(
                Rectangle()
                    .fill(Color.white.opacity(0.14))
                    .frame(width: 1),
                alignment: .trailing
            )

            Spacer()
        }
        .ignoresSafeArea()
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
        revealBanner(autoHide: true)
        Task { await remote.publishState() }
    }

    private func openMiniGuide() {
        bannerHideTask?.cancel()
        showBanner = false
        showMiniGuide = true
    }

    private func revealBanner(autoHide: Bool) {
        showBanner = true
        bannerHideTask?.cancel()
        if autoHide {
            bannerHideTask = Task {
                try? await Task.sleep(nanoseconds: 7_000_000_000)
                if !Task.isCancelled && !showMiniGuide {
                    showBanner = false
                    hudFocus = .canvas
                }
            }
        }
    }
}
