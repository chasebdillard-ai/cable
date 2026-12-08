import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var service: CableService
    @EnvironmentObject private var player: PlayerManager
    @EnvironmentObject private var remote: PhoneRemoteManager

    let onOpenPairing: () -> Void
    @State private var refreshMessage: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 34) {
                HStack {
                    CableWordmark(fontSize: 42)
                    Spacer()
                    Text("Native Apple TV App · v1.0")
                        .font(.system(size: 22, weight: .semibold))
                        .foregroundColor(.white.opacity(0.65))
                }

                // Playback & Display
                settingsSection(title: "Playback & Display") {
                    Toggle(isOn: $player.captionsEnabled) {
                        settingLabel("Closed Captions (CC)", subtitle: "Show English closed captions when available in the HLS stream")
                    }

                    Toggle(isOn: Binding(
                        get: { service.autoPlayOnLaunch },
                        set: { service.setAutoPlay($0) }
                    )) {
                        settingLabel("Auto-Play Last Channel on Launch", subtitle: "Jump straight into Live TV when you open Cable")
                    }

                    Toggle(isOn: Binding(
                        get: { service.showCornerBug },
                        set: { service.setCornerBug($0) }
                    )) {
                        settingLabel("Channel Corner Bug", subtitle: "Show a subtle channel number & logo badge in the lower-right corner")
                    }
                }

                // Phone Remote
                settingsSection(title: "Cable Phone Remote") {
                    Button(action: onOpenPairing) {
                        HStack {
                            settingLabel(
                                "Pair Phone Remote (QR / 6-Char Code)",
                                subtitle: remote.isPaired
                                    ? "Paired\(remote.connectedPhoneName.map { " · Last connected: \($0)" } ?? "") — type channel numbers & surf from your phone"
                                    : "Control Apple TV from chasebdillard-ai.github.io/cable/remote — free, no account"
                            )
                            Spacer()
                            Image(systemName: "qrcode")
                                .font(.system(size: 28))
                                .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                        }
                    }
                }

                // Lineup & Maintenance
                settingsSection(title: "Lineup & Diagnostics") {
                    Button {
                        Task {
                            await service.loadAll(force: true)
                            refreshMessage = "Refreshed \(service.channels.count) live channels & program guide."
                        }
                    } label: {
                        HStack {
                            settingLabel(
                                "Refresh Lineup & Program Guide",
                                subtitle: refreshMessage ?? "\(service.channels.count) live HLS channels loaded from chasebdillard-ai.github.io/cable"
                            )
                            Spacer()
                            Image(systemName: "arrow.clockwise")
                                .font(.system(size: 24))
                        }
                    }

                    Button {
                        service.clearRecents()
                        refreshMessage = "Recently watched list cleared."
                    } label: {
                        HStack {
                            settingLabel("Clear Recently Watched", subtitle: "Remove all channels from your Recent list")
                            Spacer()
                            Image(systemName: "trash")
                                .font(.system(size: 24))
                        }
                    }

                    HStack {
                        settingLabel("Active Stream Host", subtitle: player.currentStreamHost)
                        Spacer()
                        Text(player.currentChannel.map { "CH \($0.n) · \($0.name)" } ?? "Idle")
                            .font(.system(size: 20, weight: .semibold))
                            .foregroundColor(.white.opacity(0.7))
                    }
                    .padding(.vertical, 8)
                }
            }
            .padding(.horizontal, 80)
            .padding(.top, 36)
            .padding(.bottom, 80)
        }
    }

    private func settingsSection<Content: View>(title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            Text(title)
                .font(.system(size: 28, weight: .heavy, design: .rounded))
                .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)

            VStack(spacing: 14) {
                content()
            }
            .padding(26)
            .background(Color.white.opacity(0.06))
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
    }

    private func settingLabel(_ title: String, subtitle: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.system(size: 24, weight: .bold))
                .foregroundColor(.white)
            Text(subtitle)
                .font(.system(size: 18))
                .foregroundColor(.white.opacity(0.68))
        }
    }
}

struct PhoneRemotePairingView: View {
    @EnvironmentObject private var remote: PhoneRemoteManager
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        HStack(spacing: 54) {
            // QR Code Card
            VStack(spacing: 16) {
                if let img = remote.generateQRCodeImage() {
                    Image(uiImage: img)
                        .interpolation(.none)
                        .resizable()
                        .scaledToFit()
                        .frame(width: 340, height: 340)
                        .padding(22)
                        .background(Color.white)
                        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                }
                Text("Point your phone's camera here")
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundColor(.white.opacity(0.75))
            }

            // Instructions & 6-Char Code
            VStack(alignment: .leading, spacing: 22) {
                HStack(spacing: 12) {
                    Image(systemName: "iphone.radiowaves.left.and.right")
                        .font(.system(size: 36))
                        .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                    Text("Cable Phone Remote")
                        .font(.system(size: 42, weight: .black, design: .rounded))
                }

                Text("1. Scan the QR code with your iPhone or Android camera.")
                    .font(.system(size: 24))
                    .foregroundColor(.white.opacity(0.9))

                Text("2. Or open chasebdillard-ai.github.io/cable/remote and enter this code:")
                    .font(.system(size: 24))
                    .foregroundColor(.white.opacity(0.9))

                HStack(spacing: 14) {
                    ForEach(Array(remote.pairingCode.enumerated()), id: \.offset) { _, char in
                        Text(String(char))
                            .font(.system(size: 48, weight: .black, design: .monospaced))
                            .foregroundColor(Color(hex: "#ffcc00") ?? .yellow)
                            .frame(width: 72, height: 84)
                            .background(Color.black.opacity(0.75))
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .stroke(Color(hex: "#ffcc00") ?? .yellow, lineWidth: 2.5)
                            )
                    }
                }
                .padding(.vertical, 6)

                Text(remote.statusText)
                    .font(.system(size: 22, weight: .bold))
                    .foregroundColor(remote.isPaired ? .green : Color(hex: "#9fd0ff") ?? .cyan)

                HStack(spacing: 20) {
                    Button("Done") {
                        dismiss()
                    }
                    .buttonStyle(.borderedProminent)

                    Button("Unpair All Phones") {
                        remote.unpairAllPhones()
                    }
                    .buttonStyle(.bordered)
                }
                .padding(.top, 8)
            }
        }
        .padding(64)
        .background(
            LinearGradient(
                colors: [Color(red: 0.08, green: 0.16, blue: 0.38), Color(red: 0.03, green: 0.06, blue: 0.16)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            .ignoresSafeArea()
        )
        .onAppear {
            remote.beginPairingSession()
        }
        .onDisappear {
            remote.endPairingSession()
        }
    }
}
