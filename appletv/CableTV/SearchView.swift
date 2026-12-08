import SwiftUI

struct SearchView: View {
    @EnvironmentObject private var service: CableService

    let onWatch: (Channel) -> Void
    @State private var query = ""
    @State private var now = Date()

    private let columns = [
        GridItem(.adaptive(minimum: 310, maximum: 340), spacing: 32)
    ]

    private var results: [Channel] {
        service.search(query)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 28) {
                    if let exactNum = Int(query.trimmingCharacters(in: .whitespaces)),
                       let exactCh = service.channel(byNumber: exactNum) {
                        HStack {
                            Button {
                                onWatch(exactCh)
                            } label: {
                                Label("Jump to CH \(exactCh.n) · \(exactCh.name)", systemImage: "play.fill")
                                    .font(.system(size: 24, weight: .bold))
                                    .padding(.horizontal, 26)
                                    .padding(.vertical, 14)
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(Color(hex: "#ffcc00") ?? .yellow)
                            .foregroundColor(.black)
                            Spacer()
                        }
                    }

                    Text(query.isEmpty ? "All \(results.count) Live Channels" : "\(results.count) Matching Channels")
                        .font(.system(size: 28, weight: .bold, design: .rounded))
                        .foregroundColor(.white.opacity(0.8))

                    LazyVGrid(columns: columns, alignment: .leading, spacing: 34) {
                        ForEach(results) { ch in
                            ChannelCardView(
                                channel: ch,
                                program: service.currentProgram(for: ch, at: now),
                                isFavorite: service.isFavorite(ch),
                                onSelect: { onWatch(ch) }
                            )
                        }
                    }
                }
                .padding(.horizontal, 68)
                .padding(.top, 20)
                .padding(.bottom, 80)
            }
            .searchable(text: $query, prompt: "Search channel name, number (e.g. 900), or show")
        }
        .onAppear { now = Date() }
    }
}
