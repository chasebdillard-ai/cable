import SwiftUI

struct GuideView: View {
    @EnvironmentObject private var service: CableService
    @EnvironmentObject private var player: PlayerManager

    let onWatch: (Channel) -> Void

    @State private var selectedCategory: ChannelCategory = .all
    @State private var focusedChannel: Channel?
    @State private var now = Date()
    @FocusState private var focusedID: String?

    private let timer = Timer.publish(every: 30, on: .main, in: .common).autoconnect()

    private var filteredChannels: [Channel] {
        service.channels(in: selectedCategory)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 22) {
            // Top Preview Header
            if let ch = focusedChannel ?? player.currentChannel ?? filteredChannels.first {
                guidePreviewCard(for: ch)
            }

            // Category Filter Chips
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 14) {
                    ForEach(ChannelCategory.allCases) { cat in
                        let isSelected = selectedCategory == cat
                        Button {
                            selectedCategory = cat
                        } label: {
                            HStack(spacing: 8) {
                                Image(systemName: cat.icon)
                                Text(cat.rawValue)
                                    .font(.system(size: 20, weight: .bold))
                            }
                            .padding(.horizontal, 20)
                            .padding(.vertical, 10)
                            .background(isSelected ? (Color(hex: "#ffcc00") ?? .yellow) : Color.white.opacity(0.10))
                            .foregroundColor(isSelected ? .black : .white)
                            .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.vertical, 6)
            }

            // Program Guide Rows
            if filteredChannels.isEmpty {
                Spacer()
                HStack {
                    Spacer()
                    Text("No channels in \(selectedCategory.rawValue) yet.")
                        .font(.system(size: 26, weight: .medium))
                        .foregroundColor(.white.opacity(0.65))
                    Spacer()
                }
                Spacer()
            } else {
                ScrollView {
                    LazyVStack(spacing: 14) {
                        ForEach(filteredChannels) { ch in
                            guideRow(for: ch)
                        }
                    }
                    .padding(.vertical, 10)
                    .padding(.bottom, 60)
                }
            }
        }
        .padding(.horizontal, 60)
        .padding(.top, 26)
        .onAppear {
            now = Date()
            if focusedChannel == nil {
                focusedChannel = player.currentChannel ?? service.channels.first
            }
        }
        .onReceive(timer) { tick in
            now = tick
        }
        .onChange(of: focusedID) { newID in
            if let newID, let hit = service.channel(byID: newID) {
                focusedChannel = hit
            }
        }
    }

    private func guidePreviewCard(for ch: Channel) -> some View {
        let prog = service.currentProgram(for: ch, at: now)
        let next = service.nextProgram(for: ch, at: now)

        return HStack(spacing: 28) {
            ChannelLogoView(channel: ch, width: 170, height: 102, cornerRadius: 16)

            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 12) {
                    Text("CH \(ch.n)")
                        .font(.system(size: 22, weight: .black, design: .rounded))
                        .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                    Text(ch.name)
                        .font(.system(size: 22, weight: .bold))
                        .foregroundColor(.white.opacity(0.85))
                    Spacer()
                    Text(prog.timeRangeText)
                        .font(.system(size: 20, weight: .semibold))
                        .foregroundColor(.white.opacity(0.7))
                }

                Text(prog.title)
                    .font(.system(size: 34, weight: .heavy, design: .rounded))
                    .foregroundColor(.white)
                    .lineLimit(1)

                if !prog.description.isEmpty {
                    Text(prog.description)
                        .font(.system(size: 20))
                        .foregroundColor(.white.opacity(0.75))
                        .lineLimit(2)
                }

                HStack(spacing: 18) {
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color.white.opacity(0.18))
                            Capsule()
                                .fill(Color(hex: "#ffcc00") ?? .yellow)
                                .frame(width: geo.size.width * prog.progress(at: now))
                        }
                    }
                    .frame(width: 260, height: 6)

                    if let next {
                        Text("Next: \(next.title)")
                            .font(.system(size: 18, weight: .medium))
                            .foregroundColor(.white.opacity(0.62))
                            .lineLimit(1)
                    }
                }
                .padding(.top, 4)
            }
        }
        .padding(24)
        .background(Color(red: 0.08, green: 0.11, blue: 0.21))
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .stroke(Color.white.opacity(0.14), lineWidth: 1)
        )
    }

    private func guideRow(for ch: Channel) -> some View {
        let progs = service.programs(for: ch, from: now, hours: 3)
        let onNow = progs.first ?? service.currentProgram(for: ch, at: now)
        let upNext = progs.count > 1 ? progs[1] : nil
        let later = progs.count > 2 ? progs[2] : nil
        let isPlaying = player.currentChannel?.id == ch.id

        return Button {
            onWatch(ch)
        } label: {
            HStack(spacing: 18) {
                // Channel column
                HStack(spacing: 14) {
                    Text("\(ch.n)")
                        .font(.system(size: 24, weight: .black, design: .rounded))
                        .foregroundColor(isPlaying ? (Color(hex: "#ffcc00") ?? .yellow) : .white.opacity(0.75))
                        .frame(width: 66, alignment: .trailing)

                    ChannelLogoView(channel: ch, width: 92, height: 56, cornerRadius: 10)

                    Text(ch.name)
                        .font(.system(size: 21, weight: .bold))
                        .foregroundColor(.white)
                        .lineLimit(1)
                        .frame(width: 240, alignment: .leading)
                }

                // Current Program Slot
                programCell(title: onNow.title, time: onNow.timeRangeText, isLive: true, progress: onNow.progress(at: now))
                    .frame(maxWidth: .infinity)

                // Up Next Slot
                if let upNext {
                    programCell(title: upNext.title, time: upNext.timeRangeText, isLive: false, progress: nil)
                        .frame(width: 340)
                }

                // Later Slot
                if let later {
                    programCell(title: later.title, time: later.timeRangeText, isLive: false, progress: nil)
                        .frame(width: 280)
                }
            }
            .padding(.horizontal, 18)
            .padding(.vertical, 14)
        }
        .focused($focusedID, equals: ch.id)
    }

    private func programCell(title: String, time: String, isLive: Bool, progress: Double?) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                if isLive {
                    Circle()
                        .fill(Color(hex: "#ff2d55") ?? .red)
                        .frame(width: 8, height: 8)
                }
                Text(title)
                    .font(.system(size: 20, weight: isLive ? .bold : .medium))
                    .foregroundColor(isLive ? .white : .white.opacity(0.75))
                    .lineLimit(1)
            }
            Text(time)
                .font(.system(size: 16))
                .foregroundColor(.white.opacity(0.55))
                .lineLimit(1)

            if let progress {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.white.opacity(0.15))
                        Capsule()
                            .fill(Color(hex: "#ffcc00") ?? .yellow)
                            .frame(width: geo.size.width * progress)
                    }
                }
                .frame(height: 4)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(isLive ? Color.white.opacity(0.10) : Color.white.opacity(0.04))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}
