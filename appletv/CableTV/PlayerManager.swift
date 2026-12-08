import Foundation
import AVFoundation
import AVKit
import Combine

@MainActor
final class PlayerManager: ObservableObject {
    let player = AVPlayer()

    @Published private(set) var currentChannel: Channel?
    @Published private(set) var previousChannel: Channel?
    @Published private(set) var isBuffering = false
    @Published private(set) var isPlaying = false
    @Published private(set) var streamError: String?
    @Published var captionsEnabled: Bool = false {
        didSet {
            UserDefaults.standard.set(captionsEnabled, forKey: "cable_tvos_cc")
            applyCaptionsSelection()
        }
    }
    @Published var isMuted: Bool = false {
        didSet { player.isMuted = isMuted }
    }

    private var streamIndex = 0
    private var statusObservation: NSKeyValueObservation?
    private var timeControlObservation: NSKeyValueObservation?
    private var failObserver: NSObjectProtocol?
    private var stallObserver: NSObjectProtocol?
    private var activeURL: URL?

    init() {
        captionsEnabled = UserDefaults.standard.bool(forKey: "cable_tvos_cc")
        player.automaticallyWaitsToMinimizeStalling = true
        observePlayerState()
    }

    deinit {
        statusObservation?.invalidate()
        timeControlObservation?.invalidate()
        if let failObserver { NotificationCenter.default.removeObserver(failObserver) }
        if let stallObserver { NotificationCenter.default.removeObserver(stallObserver) }
    }

    // MARK: - Tuning

    func tune(to channel: Channel, programTitle: String? = nil) {
        if let cur = currentChannel, cur.id != channel.id {
            previousChannel = cur
        }
        currentChannel = channel
        streamIndex = 0
        streamError = nil
        loadStream(for: channel, index: 0, programTitle: programTitle)
    }

    func tunePrevious() {
        guard let prev = previousChannel else { return }
        tune(to: prev)
    }

    func retryCurrent() {
        guard let ch = currentChannel else { return }
        streamIndex = 0
        streamError = nil
        loadStream(for: ch, index: 0)
    }

    func stop() {
        player.pause()
        player.replaceCurrentItem(with: nil)
        isBuffering = false
        isPlaying = false
    }

    func togglePlayPause() {
        if player.timeControlStatus == .playing {
            player.pause()
        } else {
            player.play()
        }
    }

    func toggleCaptions() {
        captionsEnabled.toggle()
    }

    func toggleMute() {
        isMuted.toggle()
    }

    // MARK: - Internal Stream Pipeline & Multi-URL Failover

    private func loadStream(for channel: Channel, index: Int, programTitle: String? = nil) {
        let urls = channel.playableStreams
        guard index < urls.count else {
            isBuffering = false
            streamError = "Stream temporarily unavailable for \(channel.name)."
            return
        }

        let url = urls[index]
        activeURL = url
        isBuffering = true
        streamError = nil

        let asset = AVURLAsset(url: url)
        let item = AVPlayerItem(asset: asset)
        item.preferredForwardBufferDuration = 6
        item.externalMetadata = makeExternalMetadata(channel: channel, programTitle: programTitle)

        observeItemStatus(item, channel: channel, index: index, programTitle: programTitle)
        player.replaceCurrentItem(with: item)
        player.isMuted = isMuted
        player.play()
    }

    private func observePlayerState() {
        timeControlObservation = player.observe(\.timeControlStatus, options: [.new]) { [weak self] player, _ in
            Task { @MainActor [weak self] in
                guard let self else { return }
                switch player.timeControlStatus {
                case .playing:
                    self.isPlaying = true
                    self.isBuffering = false
                    self.streamError = nil
                    self.applyCaptionsSelection()
                case .waitingToPlayAtSpecifiedRate:
                    self.isBuffering = true
                    self.isPlaying = false
                case .paused:
                    self.isPlaying = false
                    self.isBuffering = false
                @unknown default:
                    break
                }
            }
        }
    }

    private func observeItemStatus(_ item: AVPlayerItem, channel: Channel, index: Int, programTitle: String?) {
        statusObservation?.invalidate()
        if let failObserver { NotificationCenter.default.removeObserver(failObserver) }
        if let stallObserver { NotificationCenter.default.removeObserver(stallObserver) }

        statusObservation = item.observe(\.status, options: [.new]) { [weak self] observed, _ in
            Task { @MainActor [weak self] in
                guard let self, self.currentChannel?.id == channel.id else { return }
                switch observed.status {
                case .readyToPlay:
                    self.applyCaptionsSelection()
                case .failed:
                    self.tryFallback(for: channel, failedIndex: index, programTitle: programTitle)
                default:
                    break
                }
            }
        }

        failObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemFailedToPlayToEndTime,
            object: item,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.tryFallback(for: channel, failedIndex: index, programTitle: programTitle)
            }
        }

        stallObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemPlaybackStalled,
            object: item,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self, self.currentChannel?.id == channel.id else { return }
                self.player.play()
            }
        }
    }

    private func tryFallback(for channel: Channel, failedIndex: Int, programTitle: String?) {
        guard currentChannel?.id == channel.id else { return }
        let next = failedIndex + 1
        if next < channel.playableStreams.count {
            streamIndex = next
            loadStream(for: channel, index: next, programTitle: programTitle)
        } else {
            isBuffering = false
            streamError = "Unable to connect to \(channel.name). Press Select to retry or swipe to another channel."
        }
    }

    private func applyCaptionsSelection() {
        guard let item = player.currentItem else { return }
        Task {
            guard let group = try? await item.asset.loadMediaSelectionGroup(for: .legible) else { return }
            if captionsEnabled {
                let english = AVMediaSelectionGroup.mediaSelectionOptions(from: group.options, with: Locale(identifier: "en"))
                if let opt = english.first ?? group.options.first {
                    item.select(opt, in: group)
                }
            } else {
                item.select(nil, in: group)
            }
        }
    }

    private func makeExternalMetadata(channel: Channel, programTitle: String?) -> [AVMetadataItem] {
        var items: [AVMetadataItem] = []

        let titleItem = AVMutableMetadataItem()
        titleItem.identifier = .commonIdentifierTitle
        titleItem.value = (programTitle ?? channel.name) as NSString
        titleItem.extendedLanguageTag = "und"
        items.append(titleItem)

        let subtitleItem = AVMutableMetadataItem()
        subtitleItem.identifier = .commonIdentifierDescription
        subtitleItem.value = "CH \(channel.n) · \(channel.name)" as NSString
        subtitleItem.extendedLanguageTag = "und"
        items.append(subtitleItem)

        return items
    }

    var currentStreamHost: String {
        activeURL?.host ?? "—"
    }
}
