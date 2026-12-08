# Cable for Apple TV (tvOS)

A **native SwiftUI + AVPlayer Apple TV app** for Cable — **zero IPTV apps required**.

## Features
- **308 Live HLS Channels** loaded straight from [`live.json`](https://chasebdillard-ai.github.io/cable/live.json) with automatic multi-URL failover and native Apple hardware decoding (1080p/4K).
- **Real Program Guide** powered by [`epg.json`](https://chasebdillard-ai.github.io/cable/epg.json) with On Now, Up Next, live progress bars, and category filters (including **Vevo Music Videos · 900s**, Movies, News, Sports, Sci-Fi & Horror, Kids, Documentary, Lifestyle).
- **Siri Remote Channel Surfing:**
  - **Swipe Up / Down** (or **Channel + / −** buttons on Siri Remote 2nd/3rd gen): Flip channels instantly.
  - **Click / Select:** Toggle Cable Info Banner & Quick Actions (Guide, Channels, Last, Favorite, CC, Phone Remote).
  - **Swipe Left:** Open the translucent Mini-Guide Channel Drawer right over live video.
  - **Play / Pause:** Pause or resume stream.
  - **Menu / Back:** Close overlay or return to Guide/Home.
- **Cable Phone Remote Built In:** Pair your iPhone or Android via QR code or 6-character code at `chasebdillard-ai.github.io/cable/remote` (works over `ntfy.sh` with HMAC-SHA256 — type channel numbers like `900` directly from your phone!).
- **Siri Search & Favorites:** Search by channel name, channel number, category, or currently airing show title.

> **Note on YouTube-scheduled channels:** Apple's tvOS does not include `WKWebView`, so this native app streams Cable's **308 live HLS networks**. For all 368 channels + On Demand, use **AirPlay 2** from iPhone, iPad, or Mac.

---

## Install on Your Apple TV (Free — Wireless via Xcode)

You only need a Mac with free **Xcode 15 or 16** (from the Mac App Store) and a free Apple ID:

1. **Pair your Apple TV with Xcode (wireless — no cable needed):**
   - On Apple TV, open **Settings → Remotes and Devices → Remote App and Devices**.
   - On your Mac, open **Xcode → Window → Devices and Simulators**, select your Apple TV, and enter the 6-digit PIN shown on your TV.
2. **Open the project:**
   - Double-click `CableTV.xcodeproj` in this folder.
3. **Select your Apple ID team:**
   - Click **CableTV** in the left sidebar → **Signing & Capabilities** → pick your **Team** (Personal Team works with a free Apple ID).
   - If Xcode says the bundle identifier is taken, change `com.chasebdillard.cabletv` to something unique (e.g. `com.yourname.cabletv`).
4. **Run on Apple TV:**
   - Choose your **Apple TV** in the top device picker and press **▶ Run (`Cmd + R`)**.
   - Cable installs directly onto your Apple TV Home Screen!

### Want to Share With Friends/Family Without Xcode?
With an Apple Developer account, choose **Product → Archive → Distribute App → TestFlight**, then share your TestFlight invite link so anyone can install Cable on their Apple TV straight from Apple's official **TestFlight** app in 10 seconds.
