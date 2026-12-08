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
                        Text("TUNING…")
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

            // Subtle translucent corner channel bug (#bug)
            if showBug && service.showCornerBug && player.isPlaying, let ch = player.currentChannel {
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
