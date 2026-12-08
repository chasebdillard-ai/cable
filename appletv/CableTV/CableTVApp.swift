import SwiftUI
import AVFoundation

@main
struct CableTVApp: App {
    @StateObject private var service = CableService()
    @StateObject private var player = PlayerManager()
    @StateObject private var remote = PhoneRemoteManager()

    init() {
        configureAudioSession()
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(service)
                .environmentObject(player)
                .environmentObject(remote)
                .preferredColorScheme(.dark)
        }
    }

    private func configureAudioSession() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .moviePlayback, options: [])
        try? session.setActive(true)
    }
}
