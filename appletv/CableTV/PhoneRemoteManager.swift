import Foundation
import CryptoKit
import CoreImage
import CoreImage.CIFilterBuiltins
import UIKit

/// Native Apple TV implementation of Cable's zero-account Phone Remote protocol (rlink.js / remote-tv.js).
/// Pairs via QR code or 6-character code at https://chasebdillard-ai.github.io/cable/remote/ over ntfy.sh
/// with HMAC-SHA256 command authentication.
@MainActor
final class PhoneRemoteManager: ObservableObject {
    static let remoteBaseURL = "https://chasebdillard-ai.github.io/cable/remote/"
    private static let keyChars = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")
    private static let codeChars = Array("ACDEFGHJKMNPQRTUVWXY34679")

    @Published private(set) var pairingCode: String = ""
    @Published private(set) var statusText: String = "Ready — scan QR or enter code"
    @Published private(set) var isPaired: Bool = false
    @Published private(set) var connectedPhoneName: String?

    var onCommand: ((String) -> Void)?
    var stateProvider: (() -> [String: Any])?

    private let defaults = UserDefaults.standard
    private let keyStorage = "cable_tvos_rk"
    private let idStorage = "cable_tvos_rid"

    private var secretKey: String
    private var deviceID: String
    private var commandTask: Task<Void, Never>?
    private var pairingTask: Task<Void, Never>?
    private var seenSeq: [String: Double] = [:]
    private var outSeq: Double = 0

    init() {
        if let saved = defaults.string(forKey: keyStorage), saved.count >= 20 {
            self.secretKey = saved
            self.isPaired = true
        } else {
            self.secretKey = Self.randomString(length: 22, alphabet: Self.keyChars)
            self.isPaired = false
        }
        if let savedID = defaults.string(forKey: idStorage), !savedID.isEmpty {
            self.deviceID = savedID
        } else {
            let newID = "atv" + Self.randomString(length: 8, alphabet: Self.keyChars)
            self.deviceID = newID
            defaults.set(newID, forKey: idStorage)
        }
        if isPaired {
            startCommandListener()
        }
    }

    deinit {
        commandTask?.cancel()
        pairingTask?.cancel()
    }

    // MARK: - Pairing URL & QR Code

    var remoteURLString: String {
        let encodedName = "Apple TV".addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "Apple%20TV"
        return "\(Self.remoteBaseURL)#k=\(secretKey)&n=\(encodedName)&tr=n"
    }

    func generateQRCodeImage() -> UIImage? {
        let context = CIContext()
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(remoteURLString.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage else { return nil }
        let scaled = output.transformed(by: CGAffineTransform(scaleX: 12, y: 12))
        guard let cgImage = context.createCGImage(scaled, from: scaled.extent) else { return nil }
        return UIImage(cgImage: cgImage)
    }

    func beginPairingSession() {
        defaults.set(secretKey, forKey: keyStorage)
        pairingCode = Self.randomString(length: 6, alphabet: Self.codeChars)
        statusText = "Waiting for your phone…"
        startCommandListener()
        startPairingListener(code: pairingCode)
    }

    func endPairingSession() {
        pairingTask?.cancel()
        pairingTask = nil
    }

    func unpairAllPhones() {
        commandTask?.cancel()
        pairingTask?.cancel()
        seenSeq.removeAll()
        secretKey = Self.randomString(length: 22, alphabet: Self.keyChars)
        defaults.set(secretKey, forKey: keyStorage)
        isPaired = false
        connectedPhoneName = nil
        pairingCode = Self.randomString(length: 6, alphabet: Self.codeChars)
        statusText = "All phones unpaired. Scan the new QR code."
        startCommandListener()
        startPairingListener(code: pairingCode)
    }

    // MARK: - ntfy.sh Topic Derivation & HMAC (Matches rlink.js)

    private var commandTopic: String {
        "cbl" + Self.sha256Hex("ntfy:\(secretKey)").prefix(32) + "c"
    }

    private var stateTopic: String {
        "cbl" + Self.sha256Hex("ntfy:\(secretKey)").prefix(32) + "s"
    }

    private func startPairingListener(code: String) {
        pairingTask?.cancel()
        let topic = "cable-pair-\(code)"
        pairingTask = Task { [weak self] in
            guard let url = URL(string: "https://ntfy.sh/\(topic)/json") else { return }
            while !Task.isCancelled {
                do {
                    let (bytes, _) = try await URLSession.shared.bytes(from: url)
                    for try await line in bytes.lines {
                        if Task.isCancelled { break }
                        await self?.handlePairingLine(line, topic: topic)
                    }
                } catch {
                    try? await Task.sleep(nanoseconds: 2_000_000_000)
                }
            }
        }
    }

    private func handlePairingLine(_ line: String, topic: String) async {
        guard let data = line.data(using: .utf8),
              let env = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              (env["event"] as? String) == "message",
              let msgStr = env["message"] as? String,
              let msgData = msgStr.data(using: .utf8),
              let msg = try? JSONSerialization.jsonObject(with: msgData) as? [String: Any],
              (msg["t"] as? String) == "pair",
              let phoneID = msg["p"] as? String else { return }

        let phoneName = (msg["n"] as? String) ?? "Phone"
        let replyObj: [String: Any] = [
            "t": "key",
            "p": phoneID,
            "k": secretKey,
            "n": "Apple TV",
            "tr": "n"
        ]
        if let replyData = try? JSONSerialization.data(withJSONObject: replyObj),
           let replyStr = String(data: replyData, encoding: .utf8) {
            await postNtfy(topic: topic, body: replyStr, noCache: true)
            isPaired = true
            connectedPhoneName = phoneName
            statusText = "Paired with \(phoneName)!"
        }
    }

    private func startCommandListener() {
        commandTask?.cancel()
        let topic = commandTopic
        commandTask = Task { [weak self] in
            guard let url = URL(string: "https://ntfy.sh/\(topic)/json") else { return }
            while !Task.isCancelled {
                do {
                    let (bytes, _) = try await URLSession.shared.bytes(from: url)
                    for try await line in bytes.lines {
                        if Task.isCancelled { break }
                        await self?.handleCommandLine(line)
                    }
                } catch {
                    try? await Task.sleep(nanoseconds: 3_000_000_000)
                }
            }
        }
    }

    private func handleCommandLine(_ line: String) async {
        guard let data = line.data(using: .utf8),
              let env = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              (env["event"] as? String) == "message",
              let msgStr = env["message"] as? String,
              let msgData = msgStr.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: msgData) as? [String: Any],
              let v = obj["v"] as? Int, v == 1,
              let fromID = obj["f"] as? String, fromID != deviceID,
              let seq = obj["s"] as? Double,
              let ts = obj["ts"] as? Double,
              let sig = obj["h"] as? String,
              let d = obj["d"] as? [String: Any] else { return }

        // Extract raw JSON substring of "d" to match JS JSON.stringify(o.d) byte-for-byte
        guard let rawD = Self.extractRawJSONField(named: "d", from: msgStr) else { return }
        let expected = Self.hmacHex(key: secretKey, message: "\(fromID)|\(Self.jsNumber(seq))|\(Self.jsNumber(ts))|\(rawD)")
        guard sig == expected else { return }

        if let prev = seenSeq[fromID], seq <= prev { return }
        seenSeq[fromID] = seq

        isPaired = true
        if let n = d["n"] as? String, !n.isEmpty {
            connectedPhoneName = n
        }

        if let cmds = d["c"] as? [String] {
            var shouldPublishState = false
            for cmd in cmds.prefix(20) {
                if cmd == "hello" {
                    shouldPublishState = true
                } else if cmd == "lineup" {
                    continue
                } else {
                    onCommand?(cmd)
                    shouldPublishState = true
                }
            }
            if shouldPublishState {
                await publishState()
            }
        }
    }

    func publishState() async {
        guard isPaired, let st = stateProvider?() else { return }
        let nowMs = Double(Int64(Date().timeIntervalSince1970 * 1000))
        outSeq = max(outSeq + 1, nowMs)
        let dObj: [String: Any] = ["st": st]
        guard let dData = try? JSONSerialization.data(withJSONObject: dObj),
              let dStr = String(data: dData, encoding: .utf8) else { return }

        let sig = Self.hmacHex(key: secretKey, message: "\(deviceID)|\(Self.jsNumber(outSeq))|\(Self.jsNumber(nowMs))|\(dStr)")
        let payload = "{\"v\":1,\"f\":\"\(deviceID)\",\"s\":\(Self.jsNumber(outSeq)),\"ts\":\(Self.jsNumber(nowMs)),\"d\":\(dStr),\"h\":\"\(sig)\"}"
        await postNtfy(topic: stateTopic, body: payload, noCache: false)
    }

    private func postNtfy(topic: String, body: String, noCache: Bool) async {
        let suffix = noCache ? "?cache=no" : ""
        guard let url = URL(string: "https://ntfy.sh/\(topic)\(suffix)") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.httpBody = body.data(using: .utf8)
        _ = try? await URLSession.shared.data(for: req)
    }

    // MARK: - Crypto & JSON Helpers

    private static func sha256Hex(_ string: String) -> String {
        let digest = SHA256.hash(data: Data(string.utf8))
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    private static func hmacHex(key: String, message: String) -> String {
        let symKey = SymmetricKey(data: Data(key.utf8))
        let mac = HMAC<SHA256>.authenticationCode(for: Data(message.utf8), using: symKey)
        return mac.map { String(format: "%02x", $0) }.joined()
    }

    private static func jsNumber(_ value: Double) -> String {
        if value.rounded() == value {
            return String(Int64(value))
        }
        return String(value)
    }

    private static func randomString(length: Int, alphabet: [Character]) -> String {
        var result = ""
        result.reserveCapacity(length)
        for _ in 0..<length {
            let idx = Int.random(in: 0..<alphabet.count)
            result.append(alphabet[idx])
        }
        return result
    }

    /// Extracts the exact raw JSON object value for `"d": {...}` from a serialized envelope.
    private static func extractRawJSONField(named field: String, from json: String) -> String? {
        guard let range = json.range(of: "\"\(field)\":") else { return nil }
        var idx = range.upperBound
        while idx < json.endIndex && json[idx].isWhitespace {
            idx = json.index(after: idx)
        }
        guard idx < json.endIndex, json[idx] == "{" else { return nil }
        var depth = 0
        var inString = false
        var escaped = false
        var cur = idx
        while cur < json.endIndex {
            let ch = json[cur]
            if inString {
                if escaped {
                    escaped = false
                } else if ch == "\\" {
                    escaped = true
                } else if ch == "\"" {
                    inString = false
                }
            } else {
                if ch == "\"" {
                    inString = true
                } else if ch == "{" {
                    depth += 1
                } else if ch == "}" {
                    depth -= 1
                    if depth == 0 {
                        let end = json.index(after: cur)
                        return String(json[idx..<end])
                    }
                }
            }
            cur = json.index(after: cur)
        }
        return nil
    }
}
