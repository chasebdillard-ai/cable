import SwiftUI

/// Exact Cable Program Guide matching ref_guide.png:
/// - Top 31% info header + LIVE 16:9 playing video preview on the right
/// - Category filter pill row + remote tips
/// - Time header with red NOW pill + continuous glowing vertical red NOW needle
/// - Proportional time-scaled program cells that invert to pure white #fff on focus
struct GuideView: View {
    @EnvironmentObject private var service: CableService
    @EnvironmentObject private var player: PlayerManager

    let onWatch: (Channel) -> Void
    let onShowDetails: (Channel) -> Void

    @State private var selectedCategory: ChannelCategory = .all
    @State private var focusedChannel: Channel?
    @State private var focusedProgram: EPGProgram?
    @State private var windowOffsetMinutes: Int = 0
    @State private var now = Date()

    private let clockTimer = Timer.publish(every: 30, on: .main, in: .common).autoconnect()
    private let channelColWidth: CGFloat = 290
    private let windowHours: Double = 2.0 // 2-hour horizontal grid (e.g. 6:00a, 6:30a, 7:00a, 7:30a)

    private var filteredChannels: [Channel] {
        service.channels(in: selectedCategory)
    }

    /// Grid start timestamp rounded down to the current 30-minute boundary + user offset.
    private var windowStart: TimeInterval {
        let base = floor(now.timeIntervalSince1970 / 1800) * 1800
        return base + Double(windowOffsetMinutes * 60)
    }

    private var windowEnd: TimeInterval {
        windowStart + windowHours * 3600
    }

    private var nowFraction: Double? {
        let t = now.timeIntervalSince1970
        guard t >= windowStart && t <= windowEnd else { return nil }
        return (t - windowStart) / (windowEnd - windowStart)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            // 1. Top Strip (.g-top): Program Info on left + LIVE 16:9 Preview on right
            topHeaderStrip
                .frame(height: 248)

            // 2. Category Filter Chips (.g-filter)
            HStack(spacing: 16) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) {
                        ForEach(ChannelCategory.allCases) { cat in
                            Button(cat.rawValue) {
                                selectedCategory = cat
                            }
                            .font(.system(size: 19, weight: .semibold))
                            .buttonStyle(CablePillButtonStyle(active: selectedCategory == cat, compact: true))
                        }
                    }
                    .padding(.vertical, 6)
                }

                // Earlier / Now / Later time jump pills
                HStack(spacing: 8) {
                    Button("◀") { windowOffsetMinutes -= 30 }
                        .buttonStyle(CablePillButtonStyle(compact: true))
                    Button("Now") { windowOffsetMinutes = 0 }
                        .buttonStyle(CablePillButtonStyle(active: windowOffsetMinutes == 0, compact: true))
                    Button("▶") { windowOffsetMinutes += 30 }
                        .buttonStyle(CablePillButtonStyle(compact: true))
                }
            }

            // 3. Time Column Header + Glowing Red NOW Pill (.g-head)
            timeHeaderRow
                .frame(height: 44)

            // 4. Scrollable Proportional EPG Rows with Vertical Red NOW Line (.g-rows)
            if filteredChannels.isEmpty {
                Spacer()
                HStack {
                    Spacer()
                    Text(selectedCategory == .myChannels
                         ? "No favorite channels yet — open any channel and select Favorite."
                         : "No channels in \(selectedCategory.rawValue).")
                        .font(.system(size: 25, weight: .medium))
                        .foregroundColor(CableTheme.tx2)
                    Spacer()
                }
                Spacer()
            } else {
                GeometryReader { geo in
                    let gridWidth = max(400, geo.size.width - channelColWidth)
                    ZStack(alignment: .topLeading) {
                        ScrollView {
                            LazyVStack(spacing: 8) {
                                ForEach(filteredChannels) { ch in
                                    guideChannelRow(channel: ch, gridWidth: gridWidth)
                                }
                            }
                            .padding(.vertical, 6)
                            .padding(.bottom, 48)
                        }

                        // Continuous Glowing Vertical Red NOW Line (.g-now)
                        if let frac = nowFraction {
                            Rectangle()
                                .fill(CableTheme.red2)
                                .frame(width: 3)
                                .shadow(color: CableTheme.red2.opacity(0.7), radius: 8)
                                .offset(x: channelColWidth + gridWidth * frac)
                                .allowsHitTesting(false)
                        }
                    }
                }
            }
        }
        .padding(.horizontal, 68)
        .padding(.top, 8)
        .onAppear {
            now = Date()
            if focusedChannel == nil {
                focusedChannel = player.currentChannel ?? service.channels.first
            }
        }
        .onReceive(clockTimer) { tick in
            now = tick
        }
    }

    // MARK: - Top Preview Strip (.g-top)

    private var topHeaderStrip: some View {
        let ch = focusedChannel ?? player.currentChannel ?? filteredChannels.first
        let prog = ch.map { focusedProgram ?? service.currentProgram(for: $0, at: now) }

        return HStack(alignment: .top, spacing: 36) {
            if let ch, let prog {
                VStack(alignment: .leading, spacing: 10) {
                    Text(prog.title)
                        .font(.system(size: 38, weight: .heavy, design: .rounded))
                        .foregroundColor(CableTheme.tx)
                        .lineLimit(2)

                    HStack(spacing: 10) {
                        Text("\(ch.n) \(ch.displayCall)")
                            .font(.system(size: 21, weight: .bold))
                            .foregroundColor(CableTheme.tx)
                        Text("·")
                            .foregroundColor(CableTheme.tx3)
                        Text(prog.timeRangeText)
                            .font(.system(size: 21, weight: .semibold))
                            .foregroundColor(CableTheme.tx2)
                        Text("·")
                            .foregroundColor(CableTheme.tx3)
                        Text(ch.name)
                            .font(.system(size: 21, weight: .medium))
                            .foregroundColor(CableTheme.tx2)
                            .lineLimit(1)
                    }

                    Text(prog.description.isEmpty ? (ch.tag ?? "Live network broadcast on Cable.") : prog.description)
                        .font(.system(size: 21))
                        .foregroundColor(CableTheme.tx3)
                        .lineSpacing(4)
                        .lineLimit(3)

                    Spacer(minLength: 4)

                    HStack(spacing: 12) {
                        Text("▲▼◀▶ Browse   OK Tune   Play/Pause Live TV")
                            .font(.system(size: 17, weight: .medium))
                            .foregroundColor(CableTheme.tx3)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                Spacer()
            }

            // LIVE 16:9 Video Preview (.g-prev)
            Button {
                if let target = player.currentChannel ?? ch {
                    onWatch(target)
                }
            } label: {
                LiveVideoSurface(isPreview: true, showBug: true)
                    .aspectRatio(16/9, contentMode: .fit)
                    .frame(height: 242)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 18, style: .continuous)
                            .stroke(CableTheme.ln2, lineWidth: 1.5)
                    )
                    .shadow(color: .black.opacity(0.55), radius: 20, y: 10)
            }
            .buttonStyle(CableCardButtonStyle())
        }
    }

    // MARK: - Time Header (.g-head)

    private var timeHeaderRow: some View {
        let dateFmt: DateFormatter = {
            let f = DateFormatter()
            f.dateFormat = "EEE M/d"
            return f
        }()
        let nowFmt: DateFormatter = {
            let f = DateFormatter()
            f.dateFormat = "h:mma"
            return f
        }()

        return GeometryReader { geo in
            let gridWidth = max(400, geo.size.width - channelColWidth)
            let slots = 4 // four 30-min marks across 2 hours

            HStack(spacing: 0) {
                Text(dateFmt.string(from: Date(timeIntervalSince1970: windowStart)))
                    .font(.system(size: 20, weight: .bold))
                    .foregroundColor(.white)
                    .frame(width: channelColWidth, alignment: .leading)
                    .padding(.leading, 8)

                ZStack(alignment: .leading) {
                    ForEach(0..<slots, id: \.self) { idx in
                        let slotTs = windowStart + Double(idx * 1800)
                        let xPos = gridWidth * (Double(idx) / Double(slots))
                        HStack(spacing: 0) {
                            Rectangle()
                                .fill(CableTheme.ln)
                                .frame(width: 1, height: 32)
                            Text(EPGProgram.shortTime(slotTs))
                                .font(.system(size: 19, weight: .semibold))
                                .foregroundColor(CableTheme.tx2)
                                .padding(.leading, 10)
                        }
                        .offset(x: xPos)
                    }

                    // Exact Cable Red NOW Badge (.nowpin)
                    if let frac = nowFraction {
                        Text(nowFmt.string(from: now).uppercased())
                            .font(.system(size: 15, weight: .heavy))
                            .foregroundColor(.white)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background(CableTheme.red2)
                            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                            .offset(x: max(0, min(gridWidth - 86, gridWidth * frac - 42)))
                    }
                }
                .frame(width: gridWidth, height: 42, alignment: .leading)
            }
            .overlay(
                Rectangle().fill(CableTheme.ln).frame(height: 1),
                alignment: .bottom
            )
        }
    }

    // MARK: - Proportional Guide Row (.g-row)

    private func guideChannelRow(channel ch: Channel, gridWidth: CGFloat) -> some View {
        let isPlaying = player.currentChannel?.id == ch.id
        let progs = service.programs(for: ch, windowStart: windowStart, windowEnd: windowEnd)
        let span = max(1, windowEnd - windowStart)

        return HStack(spacing: 0) {
            // Left Channel Column (.g-ch): Number + Cut-Out Logo (red number when tuned!)
            HStack(spacing: 18) {
                Text("\(ch.n)")
                    .font(.system(size: 22, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundColor(isPlaying ? CableTheme.red2 : CableTheme.tx2)
                    .frame(width: 68, alignment: .trailing)

                ChannelLogoView(channel: ch, maxWidth: 150, maxHeight: 48)
                    .frame(width: 170, alignment: .center)

                Spacer(minLength: 0)
            }
            .frame(width: channelColWidth, height: 78)

            // Proportional Program Cells
            HStack(spacing: 6) {
                ForEach(progs) { prog in
                    let visStart = max(prog.start, windowStart)
                    let visEnd = min(prog.end, windowEnd)
                    let frac = max(0.08, (visEnd - visStart) / span)
                    let cellW = max(120, gridWidth * frac - 6)
                    let isLiveNow = prog.start <= now.timeIntervalSince1970 && prog.end > now.timeIntervalSince1970

                    GuideProgramCellButton(
                        channel: ch,
                        program: prog,
                        width: cellW,
                        isLiveNow: isLiveNow,
                        onFocus: {
                            focusedChannel = ch
                            focusedProgram = prog
                        },
                        onSelect: {
                            onWatch(ch)
                        }
                    )
                }
            }
            .frame(width: gridWidth, height: 78, alignment: .leading)
            .clipped()
        }
        .frame(height: 78)
    }
}

private struct GuideProgramCellButton: View {
    let channel: Channel
    let program: EPGProgram
    let width: CGFloat
    let isLiveNow: Bool
    let onFocus: () -> Void
    let onSelect: () -> Void

    @FocusState private var cellFocused: Bool

    var body: some View {
        Button(action: onSelect) {
            VStack(alignment: .leading, spacing: 4) {
                Text(program.title)
                    .font(.system(size: 21, weight: .bold))
                    .lineLimit(1)
                Text(program.subtitle.isEmpty ? (program.description.isEmpty ? channel.name : program.description) : program.subtitle)
                    .font(.system(size: 16, weight: .medium))
                    .opacity(0.68)
                    .lineLimit(1)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .frame(width: width, height: 74, alignment: .leading)
        }
        .buttonStyle(CableGuideCellButtonStyle(isCurrentAir: isLiveNow))
        .focused($cellFocused)
        .onChange(of: cellFocused) { isNow in
            if isNow { onFocus() }
        }
    }
}
