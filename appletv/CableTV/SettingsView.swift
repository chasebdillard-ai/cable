import SwiftUI

/// Exact Cable Settings screen matching ref_settings.png:
/// Full-width dark surface rows (#10131c) with left label + right value that invert to pure crisp white (#fff) with black ink on focus.
struct SettingsView: View {
    @EnvironmentObject private var service: CableService
    @EnvironmentObject private var player: PlayerManager
    @EnvironmentObject private var remote: PhoneRemoteManager

    let onOpenPairing: () -> Void
    let onSleepTriggered: () -> Void

    @State private var statusNote: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("Settings")
                    .font(.system(size: 46, weight: .heavy, design: .rounded))
                    .foregroundColor(CableTheme.tx)
                    .padding(.bottom, 12)

                settingsRow(title: "Theme / Cable Era", value: "\(service.eraTheme.label) · \(service.eraTheme.subtitle)") {
                    service.cycleEraTheme()
                }

                settingsRow(
                    title: "Local Smart Dial",
                    value: "\(service.localMarket.cityState) · \(service.localChannels.count) stations"
                ) {
                    service.cycleLocalMarket()
                }

                settingsRow(title: "BottomLine Ticker", value: service.bottomLineMode.rawValue) {
                    service.cycleBottomLineMode()
                }

                settingsRow(title: "Start Cable on", value: service.startupScreen.rawValue) {
                    service.cycleStartupScreen()
                }

                settingsRow(title: "Closed captions", value: player.captionsEnabled ? "On" : "Off") {
                    player.toggleCaptions()
                }

                settingsRow(title: "Picture size", value: service.pictureSize.rawValue) {
                    service.cyclePictureSize()
                }

                settingsRow(title: "Sleep timer", value: service.sleepDuration.label) {
                    service.cycleSleepTimer(onSleep: onSleepTriggered)
                }

                settingsRow(title: "Channel corner bug", value: service.showCornerBug ? "On" : "Off") {
                    service.toggleCornerBug()
                }

                settingsRow(title: "Multiview layout", value: "\(service.multiviewCount) pictures") {
                    service.toggleMultiviewCount()
                }

                settingsRow(
                    title: "Phone remote",
                    value: remote.isPaired ? (remote.connectedPhoneName ?? "Paired") : "Pair"
                ) {
                    onOpenPairing()
                }

                settingsRow(
                    title: "Refresh lineup & guide",
                    value: statusNote ?? "\(service.channels.count) live channels"
                ) {
                    Task {
                        await service.loadAll(force: true)
                        statusNote = "Updated · \(service.channels.count) live channels"
                    }
                }

                settingsRow(title: "Clear recently watched", value: "\(service.recentChannels.count) channels") {
                    service.clearRecents()
                    statusNote = "Recently watched cleared"
                }

                settingsRow(
                    title: "About Cable",
                    value: "Apple TV v1.0 · \(player.currentStreamHost)"
                ) {
                    statusNote = "Cable · Free Live TV · \(service.channels.count) HLS channels"
                }
            }
            .padding(.horizontal, 68)
            .padding(.top, 18)
            .padding(.bottom, 84)
        }
    }

    private func settingsRow(title: String, value: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack {
                Text(title)
                    .font(.system(size: 24, weight: .bold))
                Spacer()
                Text(value)
                    .font(.system(size: 22, weight: .semibold))
                    .opacity(0.75)
            }
        }
        .buttonStyle(CableRowButtonStyle())
    }
}

/// Cable Phone Remote pairing modal matching remote-tv.js (#cable-pair).
struct PhoneRemotePairingView: View {
    @EnvironmentObject private var remote: PhoneRemoteManager
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack {
            CableBackdropView()

            HStack(spacing: 56) {
                VStack(spacing: 16) {
                    if let img = remote.generateQRCodeImage() {
                        Image(uiImage: img)
                            .interpolation(.none)
                            .resizable()
                            .scaledToFit()
                            .frame(width: 340, height: 340)
                            .padding(22)
                            .background(Color.white)
                            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                    }
                    Text("Scan with your phone's camera")
                        .font(.system(size: 20, weight: .semibold))
                        .foregroundColor(CableTheme.tx2)
                }

                VStack(alignment: .leading, spacing: 20) {
                    HStack(spacing: 14) {
                        CableWordmark(height: 44)
                        Text("Phone Remote")
                            .font(.system(size: 40, weight: .heavy, design: .rounded))
                            .foregroundColor(.white)
                    }

                    Text("1. Point your phone's camera at the QR code and tap the link.")
                        .font(.system(size: 23))
                        .foregroundColor(CableTheme.tx2)

                    Text("2. Or open chasebdillard-ai.github.io/cable/remote and enter:")
                        .font(.system(size: 23))
                        .foregroundColor(CableTheme.tx2)

                    HStack(spacing: 14) {
                        ForEach(Array(remote.pairingCode.enumerated()), id: \.offset) { _, char in
                            Text(String(char))
                                .font(.system(size: 48, weight: .black, design: .monospaced))
                                .foregroundColor(CableTheme.gold)
                                .frame(width: 72, height: 84)
                                .background(CableTheme.darkInk)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                                        .stroke(CableTheme.gold, lineWidth: 2.5)
                                )
                        }
                    }
                    .padding(.vertical, 4)

                    Text(remote.statusText)
                        .font(.system(size: 22, weight: .bold))
                        .foregroundColor(remote.isPaired ? CableTheme.ok : CableTheme.ice)

                    HStack(spacing: 18) {
                        Button("Done") {
                            dismiss()
                        }
                        .buttonStyle(CablePillButtonStyle(primary: true))

                        Button("Unpair all phones") {
                            remote.unpairAllPhones()
                        }
                        .buttonStyle(CablePillButtonStyle())
                    }
                    .padding(.top, 8)
                }
            }
            .padding(58)
            .background(CableTheme.s1.opacity(0.95))
            .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 28, style: .continuous)
                    .stroke(CableTheme.ln2, lineWidth: 1.5)
            )
            .padding(60)
        }
        .onAppear {
            remote.beginPairingSession()
        }
        .onDisappear {
            remote.endPairingSession()
        }
    }
}
