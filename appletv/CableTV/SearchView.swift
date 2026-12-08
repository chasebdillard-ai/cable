import SwiftUI

/// Cable Search screen (#search) with Siri dictation, direct channel number jump, quick filter chips, and 16:9 dark gradient channel cards.
struct SearchView: View {
    @EnvironmentObject private var service: CableService

    let onWatch: (Channel) -> Void
    @State private var query = ""
    @State private var now = Date()

    private let columns = [
        GridItem(.adaptive(minimum: 340, maximum: 360), spacing: 28)
    ]

    private let quickQueries = ["Vevo", "News", "Movies", "Sports", "Monsters", "80s", "BBC", "LEGO"]

    private var results: [Channel] {
        service.search(query)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                Text("Search")
                    .font(.system(size: 46, weight: .heavy, design: .rounded))
                    .foregroundColor(CableTheme.tx)

                // Search bar (supports Siri Dictation on Siri Remote)
                HStack(spacing: 16) {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 24, weight: .semibold))
                        .foregroundColor(CableTheme.tx2)
                    TextField("Search channels, numbers (e.g. 900), or live shows…", text: $query)
                        .font(.system(size: 26, weight: .medium))
                        .foregroundColor(.white)
                    if !query.isEmpty {
                        Button("Clear") { query = "" }
                            .buttonStyle(CablePillButtonStyle(compact: true))
                    }
                }
                .padding(.horizontal, 26)
                .padding(.vertical, 18)
                .background(CableTheme.s1)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                        .stroke(CableTheme.ln2, lineWidth: 1.5)
                )

                // Quick search chips
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 12) {
                        ForEach(quickQueries, id: \.self) { term in
                            Button(term) { query = term }
                                .font(.system(size: 19, weight: .semibold))
                                .buttonStyle(CablePillButtonStyle(active: query.caseInsensitiveCompare(term) == .orderedSame, compact: true))
                        }
                    }
                    .padding(.vertical, 6)
                }

                // Direct channel number jump
                if let exactNum = Int(query.trimmingCharacters(in: .whitespaces)),
                   let exactCh = service.channel(byNumber: exactNum) {
                    Button {
                        onWatch(exactCh)
                    } label: {
                        Label("Tune straight to CH \(exactCh.n) · \(exactCh.name)", systemImage: "play.fill")
                            .font(.system(size: 23, weight: .bold))
                    }
                    .buttonStyle(CablePillButtonStyle(primary: true))
                }

                Text(query.isEmpty ? "All \(results.count) live channels" : "\(results.count) results")
                    .font(.system(size: 24, weight: .bold, design: .rounded))
                    .foregroundColor(CableTheme.tx2)

                LazyVGrid(columns: columns, alignment: .leading, spacing: 34) {
                    ForEach(results) { ch in
                        let prog = service.currentProgram(for: ch, at: now)
                        ChannelCardView(
                            channel: ch,
                            program: prog,
                            progress: prog.progress(at: now),
                            onSelect: { onWatch(ch) }
                        )
                    }
                }
            }
            .padding(.horizontal, 68)
            .padding(.top, 18)
            .padding(.bottom, 84)
        }
        .onAppear { now = Date() }
    }
}
