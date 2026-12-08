import SwiftUI
import AVFoundation
import UIKit

/// Native AVPlayerLayer host with Siri Remote hardware Channel +/- (pageUp/pageDown) and Picture Size support.
struct NativeVideoLayerView: UIViewControllerRepresentable {
    let player: AVPlayer
    var pictureSize: PictureSize = .normal
    var onChannelStep: ((Int) -> Void)? = nil

    func makeUIViewController(context: Context) -> PlayerLayerViewController {
        let vc = PlayerLayerViewController()
        vc.player = player
        vc.pictureSize = pictureSize
        vc.onChannelStep = onChannelStep
        return vc
    }

    func updateUIViewController(_ uiViewController: PlayerLayerViewController, context: Context) {
        uiViewController.player = player
        uiViewController.pictureSize = pictureSize
        uiViewController.onChannelStep = onChannelStep
    }
}

final class PlayerLayerViewController: UIViewController {
    var player: AVPlayer? {
        didSet { playerLayer.player = player }
    }
    var pictureSize: PictureSize = .normal {
        didSet { applyPictureSize() }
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
        applyPictureSize()
    }

    private func applyPictureSize() {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        switch pictureSize {
        case .normal:
            playerLayer.videoGravity = .resizeAspect
            playerLayer.setAffineTransform(.identity)
        case .zoom:
            playerLayer.videoGravity = .resizeAspect
            playerLayer.setAffineTransform(CGAffineTransform(scaleX: 1.12, y: 1.12))
        case .fill:
            playerLayer.videoGravity = .resizeAspectFill
            playerLayer.setAffineTransform(.identity)
        case .stretch:
            playerLayer.videoGravity = .resize
            playerLayer.setAffineTransform(.identity)
        }
        CATransaction.commit()
    }

    override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        if let onChannelStep {
            for press in presses {
                if press.type == .pageUp {
                    onChannelStep(1)
                    return
                } else if press.type == .pageDown {
                    onChannelStep(-1)
                    return
                }
            }
        }
        super.pressesBegan(presses, with: event)
    }
}

/// The One Live Picture (#screen): renders live playing video seamlessly inside Home hero, Guide preview, or Full-Screen Live TV.
struct LiveVideoSurface: View {
    @EnvironmentObject private var service: CableService
    @EnvironmentObject private var player: PlayerManager

    var isPreview: Bool = false
    var showBug: Bool = true
    var onChannelStep: ((Int) -> Void)? = nil

    var body: some View {
        ZStack {
            Color.black

            NativeVideoLayerView(
                player: player.player,
                pictureSize: isPreview ? .normal : service.pictureSize,
                onChannelStep: onChannelStep
            )

            // Native Live Radio Broadcast Studio Stage (Full Screen, Guide preview & Home hero)
            if player.isPlaying && player.streamError == nil,
               let ch = player.currentChannel,
               ch.isRadio {
                RadioStageView(channel: ch, isPreview: isPreview, isPlaying: player.isPlaying && !player.isMuted)
                    .allowsHitTesting(false)
            }

            // Cable's iconic #cover tuning screen: Channel Number + Cut-out Logo + TUNING... + Red Spinner
            if (player.isBuffering || !player.isPlaying) && player.streamError == nil, let ch = player.currentChannel {
                ZStack {
                    Color.black
                    VStack(spacing: isPreview ? 12 : 20) {
                        Text("\(ch.n)")
                            .font(.system(size: isPreview ? 44 : 74, weight: .bold, design: .rounded))
                            .foregroundColor(.white.opacity(0.94))
                        ChannelLogoView(
                            channel: ch,
                            maxWidth: isPreview ? 140 : 240,
                            maxHeight: isPreview ? 58 : 94
                        )
                        Text(ch.isRadio ? "TUNING RADIO…" : "TUNING…")
                            .font(.system(size: isPreview ? 15 : 22, weight: .semibold))
                            .tracking(2.2)
                            .foregroundColor(CableTheme.tx2)
                        CableTuningSpinner()
                            .scaleEffect(isPreview ? 0.82 : 1.1)
                            .padding(.top, 2)
                    }
                }
            }

            // #snow Technical difficulties screen
            if let err = player.streamError, isPreview {
                ZStack {
                    RadialGradient(
                        colors: [Color(red: 27/255, green: 33/255, blue: 51/255), Color(red: 5/255, green: 6/255, blue: 10/255)],
                        center: .center,
                        startRadius: 10,
                        endRadius: 340
                    )
                    VStack(spacing: 8) {
                        Text("Technical difficulties")
                            .font(.system(size: 22, weight: .bold, design: .rounded))
                            .foregroundColor(.white)
                        Text(err)
                            .font(.system(size: 16))
                            .foregroundColor(CableTheme.tx2)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 24)
                    }
                }
            }

            // Subtle translucent corner channel bug (#bug) — hidden on Radio since studio logo is centered
            if showBug && service.showCornerBug && player.isPlaying,
               let ch = player.currentChannel,
               !ch.isRadio {
                VStack {
                    Spacer()
                    HStack {
                        Spacer()
                        ChannelLogoView(
                            channel: ch,
                            maxWidth: isPreview ? 72 : 150,
                            maxHeight: isPreview ? 32 : 60,
                            useWhiteVariant: true
                        )
                        .opacity(0.45)
                        .padding(.trailing, isPreview ? 16 : 64)
                        .padding(.bottom, isPreview ? 14 : 46)
                    }
                }
                .allowsHitTesting(false)
            }
        }
        .clipped()
    }
}

/// Broadcast-grade tvOS Live Radio Stage with ambient accent lighting, ON AIR pill & animated equalizer.
struct RadioStageView: View {
    let channel: Channel
    var isPreview: Bool = false
    var isPlaying: Bool = true

    private let barCount = 24

    var body: some View {
        ZStack {
            channel.backgroundColor

            RadialGradient(
                colors: [
                    channel.accentColor.opacity(0.36),
                    channel.backgroundColor.opacity(0.85),
                    Color.black.opacity(0.95)
                ],
                center: .center,
                startRadius: isPreview ? 20 : 60,
                endRadius: isPreview ? 280 : 760
            )

            VStack(spacing: isPreview ? 10 : 24) {
                HStack(spacing: isPreview ? 8 : 14) {
                    HStack(spacing: 6) {
                        Circle()
                            .fill(Color.red)
                            .frame(width: isPreview ? 7 : 10, height: isPreview ? 7 : 10)
                        Text("ON AIR · LIVE RADIO")
                            .font(.system(size: isPreview ? 11 : 17, weight: .heavy))
                            .tracking(1.6)
                    }
                    .foregroundColor(Color(red: 1.0, green: 0.80, blue: 0.80))
                    .padding(.horizontal, isPreview ? 10 : 18)
                    .padding(.vertical, isPreview ? 4 : 8)
                    .background(Color.red.opacity(0.24))
                    .overlay(
                        Capsule().stroke(Color.red.opacity(0.55), lineWidth: 1)
                    )
                    .clipShape(Capsule())

                    Text("CH \(channel.n) · \(channel.displayCall)")
                        .font(.system(size: isPreview ? 11 : 17, weight: .bold))
                        .tracking(1.1)
                        .foregroundColor(.white.opacity(0.92))
                        .padding(.horizontal, isPreview ? 10 : 18)
                        .padding(.vertical, isPreview ? 4 : 8)
                        .background(Color.white.opacity(0.10))
                        .overlay(
                            Capsule().stroke(Color.white.opacity(0.22), lineWidth: 1)
                        )
                        .clipShape(Capsule())
                }

                ChannelLogoView(
                    channel: channel,
                    maxWidth: isPreview ? 180 : 460,
                    maxHeight: isPreview ? 62 : 165
                )
                .padding(.horizontal, isPreview ? 18 : 48)
                .padding(.vertical, isPreview ? 12 : 30)
                .background(Color.black.opacity(0.52))
                .overlay(
                    RoundedRectangle(cornerRadius: isPreview ? 14 : 26, style: .continuous)
                        .stroke(channel.accentColor.opacity(0.45), lineWidth: 1.5)
                )
                .clipShape(RoundedRectangle(cornerRadius: isPreview ? 14 : 26, style: .continuous))
                .shadow(color: channel.accentColor.opacity(0.28), radius: isPreview ? 14 : 36, y: 12)

                TimelineView(.animation(minimumInterval: 0.08, paused: !isPlaying)) { timeline in
                    let t = timeline.date.timeIntervalSinceReferenceDate
                    HStack(alignment: .bottom, spacing: isPreview ? 4 : 8) {
                        ForEach(0..<barCount, id: \.self) { i in
                            let phase = Double(i) * 0.62
                            let env = sin(Double(i + 1) / Double(barCount + 1) * .pi)
                            let wave = isPlaying ? (0.24 + 0.76 * abs(sin(t * (2.6 + Double(i % 5) * 0.45) + phase)) * env) : 0.14
                            Capsule()
                                .fill(
                                    LinearGradient(
                                        colors: [.white, channel.accentColor],
                                        startPoint: .top,
                                        endPoint: .bottom
                                    )
                                )
                                .frame(
                                    width: isPreview ? 4 : 8,
                                    height: max(6, CGFloat(wave) * (isPreview ? 28 : 74))
                                )
                        }
                    }
                    .frame(height: isPreview ? 30 : 76, alignment: .bottom)
                }

                VStack(spacing: isPreview ? 2 : 6) {
                    Text(channel.name)
                        .font(.system(size: isPreview ? 17 : 38, weight: .bold, design: .rounded))
                        .foregroundColor(.white)
                    if let freq = channel.freq, !freq.isEmpty {
                        Text(freq.uppercased())
                            .font(.system(size: isPreview ? 11 : 20, weight: .bold))
                            .tracking(1.4)
                            .foregroundColor(channel.accentColor)
                    }
                    if !isPreview, let tag = channel.tag, !tag.isEmpty {
                        Text(tag.replacingOccurrences(of: "Live Radio: ", with: ""))
                            .font(.system(size: 20))
                            .foregroundColor(Color.white.opacity(0.74))
                            .multilineTextAlignment(.center)
                            .lineLimit(2)
                            .frame(maxWidth: 880)
                    }
                }
            }
            .padding(isPreview ? 14 : 40)
        }
    }
}
