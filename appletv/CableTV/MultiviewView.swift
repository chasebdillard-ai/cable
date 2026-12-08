import SwiftUI
import AVFoundation

/// Native Apple TV 2-Picture / 4-Picture Multiview matching Cable's #mv mode.
/// Sound follows the focused picture; CH +/- swaps that tile's channel; OK expands full screen.
struct MultiviewView: View {
    @EnvironmentObject private var service: CableService
    let initialChannel: Channel?
    let onExpandChannel: (Channel) -> Void
    let onExit: () -> Void

    @State private var tiles: [MultiviewTile] = []
    @State private var activeIndex: Int = 0
    @FocusState private var focusedTile: Int?

    struct MultiviewTile: Identifiable {
        let id: Int
        var channel: Channel
        let player: AVPlayer
    }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()

            VStack(spacing: 14) {
                if tiles.count <= 2 {
                    HStack(spacing: 16) {
                        ForEach(Array(tiles.enumerated()), id: \.element.id) { idx, tile in
                            tileView(tile: tile, index: idx)
                        }
                    }
                } else {
                    VStack(spacing: 14) {
                        HStack(spacing: 16) {
                            ForEach(Array(tiles.prefix(2).enumerated()), id: \.element.id) { idx, tile in
                                tileView(tile: tile, index: idx)
                            }
                        }
                        HStack(spacing: 16) {
                            ForEach(Array(tiles.dropFirst(2).enumerated()), id: \.element.id) { offset, tile in
                                tileView(tile: tile, index: offset + 2)
                            }
                        }
                    }
                }

                // Bottom tip bar matching #mv .mv-tip
                Text("◀▲▼▶ pick a picture (sound follows)  ·  CH +/− swap channel  ·  OK watch full screen  ·  MENU exit")
                    .font(.system(size: 19, weight: .semibold))
                    .foregroundColor(CableTheme.tx2)
                    .padding(.vertical, 8)
            }
            .padding(24)
        }
        .onAppear {
            setupTiles()
        }
        .onDisappear {
            teardownTiles()
        }
        .onChange(of: focusedTile) { newIdx in
            if let newIdx {
                activeIndex = newIdx
                syncAudio()
            }
        }
        .onExitCommand {
            onExit()
        }
    }

    private func tileView(tile: MultiviewTile, index: Int) -> some View {
        let isOn = activeIndex == index
        return Button {
            onExpandChannel(tile.channel)
        } label: {
            ZStack {
                NativeVideoLayerView(player: tile.player, pictureSize: .normal) { delta in
                    swapChannel(at: index, delta: delta)
                }

                // Top-left channel badge + SOUND pill
                VStack {
                    HStack {
                        HStack(spacing: 10) {
                            ChannelLogoView(channel: tile.channel, maxWidth: 88, maxHeight: 34)
                            Text("\(tile.channel.n) · \(tile.channel.name)")
                                .font(.system(size: 18, weight: .bold))
                                .foregroundColor(.white)
                                .lineLimit(1)
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(Color.black.opacity(0.72))
                        .clipShape(Capsule())

                        Spacer()

                        if isOn {
                            HStack(spacing: 6) {
                                Image(systemName: "speaker.wave.2.fill")
                                Text("SOUND")
                            }
                            .font(.system(size: 14, weight: .heavy))
                            .tracking(1)
                            .foregroundColor(CableTheme.darkInk)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(Color.white)
                            .clipShape(Capsule())
                        }
                    }
                    .padding(16)
                    Spacer()
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(isOn ? Color.white : CableTheme.ln2, lineWidth: isOn ? 4 : 1.5)
            )
        }
        .buttonStyle(.plain)
        .focused($focusedTile, equals: index)
    }

    private func setupTiles() {
        let count = (service.multiviewCount == 4) ? 4 : 2
        var picks: [Channel] = []
        if let first = initialChannel { picks.append(first) }
        for ch in service.recentChannels + service.favoriteChannels + service.channels {
            if picks.count >= count { break }
            if !picks.contains(ch) { picks.append(ch) }
        }
        tiles = picks.enumerated().map { idx, ch in
            let p = AVPlayer()
            if let url = ch.playableStreams.first {
                p.replaceCurrentItem(with: AVPlayerItem(url: url))
            }
            p.isMuted = (idx != 0)
            p.play()
            return MultiviewTile(id: idx, channel: ch, player: p)
        }
        activeIndex = 0
        focusedTile = 0
    }

    private func teardownTiles() {
        for t in tiles {
            t.player.pause()
            t.player.replaceCurrentItem(with: nil)
        }
        tiles = []
    }

    private func syncAudio() {
        for (idx, t) in tiles.enumerated() {
            t.player.isMuted = (idx != activeIndex)
        }
    }

    private func swapChannel(at index: Int, delta: Int) {
        guard index < tiles.count else { return }
        let cur = tiles[index].channel
        guard let next = service.adjacentChannel(from: cur, offset: delta) else { return }
        tiles[index].channel = next
        if let url = next.playableStreams.first {
            tiles[index].player.replaceCurrentItem(with: AVPlayerItem(url: url))
            tiles[index].player.play()
        }
        syncAudio()
    }
}
