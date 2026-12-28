# Cable — Handoff & Current Status (for Hark AI)

Last updated: **2026-12-25 UTC** (2026-12-24 evening ET)  
Branch: `main` (HEAD prior to this file: `6c0a279a`)

All items below are **committed, pushed, and verified live** on `https://watch.cable-tv.workers.dev` unless marked **Pending / Needs Owner Action**.

---

## 0. Channel renumbering (2026-12-28, Chase)

- New lineup in live.json `ch[].n` (the only place numbers live; `ch[]` is kept sorted by number because the guide and channel
  up/down follow the array order): Broadcast 1–8 (NBC 1, FOX 2, CBS 3, ABC 4), Diginets 10–28, **Cable Originals 30–45**,
  News 101–127, Entertainment 150–176, Sports 203–288, Comedy 352–377, Drama & Crime 402–439, Reality 501–562, Docs 600–616,
  Women 650–658, Movies 700–738, Kids 800–835, Music 850–855, Family 870–875, Cozy Ambient 899, **After Dark 900** (unchanged,
  still gated), Spanish 1000–1012, Radio 1100–1132, Locals 1200–1339. Personal "My Channels" 9997–9999 untouched.
- `renum` = old numbers no channel uses any more -> the channel that had them (plus older redirects that still don't collide).
  Rule: when a new channel takes a number that has a `renum` key, delete that key.
- `moved` (old number -> id) + `moved_until` (1801112399 = 2027-01-27 23:59:59 ET): typing an old number still tunes whatever is
  on that number now, then toasts "MTV moved to 850". Web app.js `cbMv()` (typed numbers + `num:` remote/cast commands), phone
  remote keypad (remote.js `kmoved`), Roku 4.2.6 (`chMovedMsg`). Never names After Dark; Kids profiles only see kid channels
  named. After the date the keys can be deleted from live.json (code then does nothing).
- Favorites, last channel, recents, ov specials, EPG, ratings are id-keyed, so nothing migrated. Promos/links should use
  `ch:<id>`, not `num:`. Ratings history keeps the old numbers on rows logged before the switch.
- Roku: numbers reach every installed build through roku/v2/guide.json; the "moved" toast needs roku-app/cable-roku-4.2.6.zip
  (cable-roku.zip not promoted until Chase confirms it).

---

## 0b. Cable+ prices (2026-12-26, Chase)

- **$8/month, $20 every 3 months, $55/year** (was $10/$25/$65). 3 months saves $4 vs paying monthly; yearly is $55 vs $96.
- Square (plan `AHMA5H45MNRSLRCAOHVMCDFP`): new variations Monthly `VHP6TX5PTTTPMARJB3LIOJLU`, Every 3 Months `RULSDNKPC3EOTOVVCM5WEHFD`, Yearly `LUWQ2NY3LMEKSGROJWHFAPCW`; links `HWH26FEMNYX2YHOM` (square.link/u/oIbQvuI7), `74XJR6SLTZ4G2RJZ` (u/tmuVOmij), `RXLLVX3UUBBNGRUT` (u/NFL52GOl). perks.json is updated with `scripts/cableplus_prices.py`; the old $10/$25/$65 variations stay in `card.extra` so members still billed on them stay unlocked until Square's scheduled SWAP_PLAN moves them at their next billing date. Christmas-sale buyers continue on the $8 Monthly (`card.extra[].then`).
- Do **not** delete a used Square subscription link while a subscription still bills on it: its DRAFT order is that subscription's order template and deleting the link cancels the order.
- PayPal plans keep their IDs; their pricing was updated in place (update-pricing-schemes), live and sandbox.
- Roku source prices updated in roku-src (Perks.brs, Acct.brs); reaches Roku with the next Roku build.

---

## 1. Completed & Live

### A. Cable+ Square Checkout — False "Payment received" + Sync Ping-Pong (`c37de054`)
- **Problem:** Landing on `/join?done=1&sq=...` (or using **Already subscribed?**) unconditionally showed *"Payment received. You’re in!"* before verifying `perks.json` `"subs"`. Separately, `scripts/perks_square.py` and `scripts/rokubeta_codes.py` kept reordering `codes90` and comparing ordered lists instead of sets, causing `perks-square.yml` to push empty sync commits every 5 minutes.
- **Fixed:**
  - `join.html` now shows *"Cable+ is on"* only when `subsOf(hash)` matches in `perks.json`. Otherwise shows amber *"Checking for your payment / Waiting for payment confirmation"* (signed in) or *"Verify your payment"* (signed out), states unpaid/declined cards were **not** charged, adds **Try checkout again** + 20-min timeout with **Check again**, and handles offline fetch errors safely.
  - `perks.js` pending-card banner updated to match (*"No confirmed card payment yet..."*).
  - `scripts/perks_square.py` & `scripts/rokubeta_codes.py` compare list membership as sets and skip redundant rewrites.
  - Regression test `test_no_ping_pong_with_rokubeta_codes` added in `scripts/test_perks_square.py`.
- **Verified:** All unit tests pass; `perks-square.yml` runs cleanly every 5 min with no ping-pong commits. Owner confirmed no unintended charge appeared on Square.

### B. Cable+ Square Payment Links Replaced (`ed7ae7b0`, `ee05903f`, `260ee3fe`)
- **Problem:** After 1 completed subscription each on Monthly ($10) and Every 3 months ($25), Square bounced subsequent visitors straight back to `/join?done=1&sq=m|q` instead of opening the payment form, while Yearly ($65, 0 paid) worked normally.
- **Diagnostic (`fix-square-links.yml`, run `51702719186`):** All 3 old links (`TW5PGOEHVV2BLJJR`, `N3BQTP62IMQQGPL4`, `AW36QMJRXAKWOLFO`) had `order_state: "DRAFT"`, `tenders_count: 0`, `fulfillments: ["PROPOSED"]`, valid `subscription_plan_id`/`redirect_url`, and `accepted_payment_methods: null`.
- **Fixed & Verified Live on `perks.json`:** Created 3 brand-new `quick_pay` subscription links with explicit card / Apple Pay / Google Pay enabled (Cash App Pay, Afterpay, bank account disabled). Existing subscribers are unaffected (sync matches by `variation` ID, unchanged):
  - **Monthly ($10/mo):** `https://square.link/u/ejrtO8vk` (id `TAXPAE2K523LEINV`, var `6S2QSSUUTC75SNYJFYSVGAJM`) — replaced `n5933Z7z`
  - **Every 3 months ($25/3 mo):** `https://square.link/u/6CNefCz8` (id `22KAAOXUBM2E5VZY`, var `FRLJW7ZFXTAAIHYZJR3OCLHJ`) — replaced `17eb7OWt`
  - **Yearly ($65/yr):** `https://square.link/u/EV8pT9jr` (id `435GHBFNC6BTWMVH`, var `WG22CI32ZML4CJG4FA6GTPLZ`) — replaced `o8JxfF48`
- **Owner confirmed:** All 3 links now open Square checkout properly.
- **Tooling kept:** `scripts/square_links.py` + `.github/workflows/fix-square-links.yml` (`mode`: `diagnose` | `fix` | `force`, `plans`: e.g. `m,q`). `PROPOSED` fulfillments no longer trigger false-positive `used=True` (`260ee3fe`).
- **Watch for:** If Monthly/Quarterly/Yearly ever starts bouncing back to `?done=1` again right after **one** new sale, Square is treating subscription links as single-use behind the scenes even while `DRAFT` — next step would be per-buyer link rotation via a Worker (same pattern as `cable-beta`).

### C. Resend Email Integration — Code Complete, Awaiting Secrets (`02a4fde6`)
Wired up across all 3 flows (currently **safe no-ops** until `RESEND_API_KEY` + `MAIL_FROM` are set; default `MAIL_REPLY_TO` = `OfficialCable@protonmail.com`):
1. **Roku Beta (`workers/cable-beta/worker.js` & `roku-beta/list/index.html`):**
   - Auto-emails paid spots after `/square-sync` and `/owner/confirm` with spot #, `RB-` ref, private link (`/roku-beta/?k=...`), 60-day `RBP-XXXX-XXXX` Roku Cable+ code, 2-month web/TV Cable+ gift info, and `KN6LMT5` install instructions (when `install_on` is enabled).
   - Tracks `email_sent_at`, `email_to`, `email_err` in DO `signups`.
   - Adds `POST /owner/email {ref}`, `POST /owner/email-run`, `email_configured` on `GET /list`, **Auto-email (Resend): On/Off** indicator, **Send/Resend email** button per paid row, and **Email X unsent** button.
2. **Cable+ Square Welcome (`scripts/perks_square.py` & `.github/workflows/perks-square.yml`):**
   - Sends one-time welcome email with `CPS-XXXX-XXXX-XXXX` member code for Roku/TV.
   - Stores only opaque `cyrb53` hashes in `perks.json` `mail_sent` (zero PII). Supports `--mark-welcomed` to baseline existing subscribers without emailing them.
3. **Password Resets (`workers/cable-accounts/worker.js`):**
   - Replaces `sendResetEmail()` stub with Resend HTTP call (keeps `501 reset_unavailable` fallback when unconfigured; avoids user enumeration).
- **Verified:** `test_perks_square.py` (11 OK), `test_rokubeta_codes.py` (4 OK), ES module syntax checks on both Workers, JS syntax check on `roku-beta/list/index.html`.
- **NOT yet deployed to Cloudflare Workers:** Needs `cable-beta` and `cable-accounts` redeployed (`./deploy.sh`) plus secrets `RESEND_API_KEY` and `MAIL_FROM` (and same secrets added to GitHub Actions). Note: `OfficialCable@protonmail.com` cannot be DNS-verified in Resend; owner needs a custom domain verified in Resend + Cloudflare DNS.

### D. TV Account Login Fix — `ntfy.sh` `40399` → Dual-Broker MQTT-over-WSS (`62d177fa`)
- **Problem:** A Google TV user could not sign in. Live Playwright testing exposed that **`ntfy.sh` now blocks every browser `POST`/`PUT`/`GET /publish` that sends an `Origin:` header** with `HTTP 403 {"code":40399,"http":403,"error":"blocked","origin":"ntlb"}` (no CORS headers). Also, `app.js`'s TV regex was missing `CableApp` (the Google TV / Fire TV APK `4793854`). Direct login API `https://cable-accounts.cable-tv.workers.dev/login` was healthy (`HTTP 400 invalid_credentials` + valid CORS for `watch.cable-tv.workers.dev` and `chasebdillard-ai.github.io`).
- **Fixed & Verified Live:**
  - `tvlogin.js` (`?v=75f1b7e7`) & `link/index.html`: Replaced `ntfy.sh` with dual-broker **MQTT-over-WSS** (`wss://broker.hivemq.com:8884/mqtt` + `wss://broker.emqx.io:8084/mqtt`, QoS 0, `retain=false`) on `cable-tvl/<sha256>`. Keeps full ephemeral **ECDH P-256 + AES-256-GCM** encryption, message deduplication, and `hi` retry.
  - `perks.js` (`?v=79961ee6`) & `link/type.html` (served at `/link/type`): Switched TV phone-typing relay to the same dual-broker MQTT-over-WSS on `cable-typ/<hash>`.
  - `app.js`: Added `CableApp|` to TV detection regex.
  - `data/live-core.json`, `data/live-later.json`, `index.html`: Synced via `scripts/sync_lineup.py`.
- **Verified:** Full two-browser Playwright E2E handshake (Google TV UA ↔ `/link/` over live HiveMQ + EMQX, encrypt/decrypt, `hvplus_session` saved, 0 errors). CI `Validate Lineup & Assets` (`51706627391`) passed. Live deploy confirmed on Cloudflare.

### E. Firestick / TV On Demand D-pad Down/Up Bug (`6c0a279a`)
- **Problem:** On Firestick (`AFTMM`), pressing **Down** inside On Demand rows jumped sideways back and forth inside the same row instead of moving to the row beneath.
- **Root cause:** Focused poster cards scale up (`transform: scale()`), shifting their vertical center ~4 px relative to unfocused horizontal neighbors — slipping past `Oa()`'s old `2 px` check (`d <= s + 2`) so the neighbor scored better (`222`) than the card in the row beneath (`358`).
- **Fixed & Verified Live (`app.js?v=e96ca22e`):** Updated `Oa()` in `app.js` to skip same-container siblings inside `.rail,.bx-tabs,.bx-seasons` and require a vertical center delta `>= max(12 px, 25% of element height)` for **Up**/**Down** across all rows and grids.
- **Verified:** Playwright Firestick trace stepped cleanly `TABS → HERO → Recently Added → Comedy → Action → Drama → Reality → Networks` (and back up row by row, plus Movies tab and `See all` grid). CI `Validate Lineup & Assets` (`51708206071`) passed. Live `app.js?v=e96ca22e` confirmed on Cloudflare.

### F. Roku Beta Status Check
- **Backend & feeds are live and healthy:**
  - `https://cable-beta.cable-tv.workers.dev/status`: **4 paid, 0 holds, 16 left of 20**, open, syncing cleanly (`auto_refund.payments_write: true`, `pool: 8`, `general: "live"`).
  - All **4** paid spots' `RBP-XXXX-XXXX` hashes are live in `https://watch.cable-tv.workers.dev/perks.json` (`rokubeta` + `codes90`), compatible with `roku-src/components/Perks.brs` + `Util.brs`.
  - Latest build: `roku-app/cable-roku-4.0.4.zip` (`3.28 MB`, `roku-src/tools/check.py` OK, `https://watch.cable-tv.workers.dev/roku/v2/guide.json` HTTP `200`).
  - **Owner confirmed `4.0.4` works on his Roku TV.**
- **Current blocker (owner-side):** Owner opened the Roku Developer Web UI **`Packager (no dev key)`** tab — no signing key is loaded on that Roku yet. Needs either:
  - **Rekey** using the previous signed `.pkg` + password (required to update existing beta channel `KN6LMT5`), **or**
  - **`genkey`** via `telnet <ROKU_IP> 8080` (or `nc`) if creating a new channel / no prior `.pkg`, then refresh and package the `.pkg`.

---

## 2. Pending / Open Items for Hark AI or Owner

1. **Roku Beta launch (owner action):**
   - Rekey (or `genkey`) the Roku box → **Packager** → download signed `.pkg` → upload to beta channel `KN6LMT5` on `developer.roku.com`.
   - In `https://watch.cable-tv.workers.dev/roku-beta/list/`: click **Show it** on the **`KN6LMT5`** switch (off by default).
   - Add the **4 paid Roku emails** in Roku Developer Dashboard if invite-only, and send each buyer their **private link** (until Resend is live).
   - *Optional:* Rebrand Roku UI labels from `"Cable Perks"` → `"Cable+"` and bump to `4.0.5`.
2. **Finish Resend email deployment (needs owner keys + domain):**
   - Owner creates Resend account, verifies a custom sending domain in Cloudflare DNS, provides `RESEND_API_KEY`, `MAIL_FROM`, and `CLOUDFLARE_API_TOKEN` (Workers Scripts Edit + DNS Edit).
   - Redeploy `workers/cable-beta` and `workers/cable-accounts` via `./deploy.sh`, set `RESEND_API_KEY` + `MAIL_FROM` secrets on both Workers and in GitHub Actions, then send emails to the 4 unsent Roku Beta members.
   - Note: `perks.json` has a `sale` (`$5` vs `$10` through Christmas Eve) that only applies to Cash App/Venmo copy in `perks.js`, while Square Monthly is `$10` (kept intentionally aligned).
3. **Other browser features still using `ntfy.sh`:**
   - `sync.js` and `odviews.js` still publish from browsers to `ntfy.sh` and likely hit the same `40399` block — consider migrating them to MQTT-over-WSS (`HiveMQ` + `EMQX`). Native Roku/Apple TV calls send no `Origin:` header and are unaffected.
4. **Housekeeping:**
   - Delete the 3 old unused Square payment links (`TW5PGOEHVV2BLJJR`, `N3BQTP62IMQQGPL4`, `AW36QMJRXAKWOLFO`) in Square Dashboard once satisfied with the new ones.
   - Minor unrelated console error on `watch.cable-tv.workers.dev`: OneSignal SDK logs `Can only be used on: https://chasebdillard-ai.github.io`.
   - Note: `roku-beta/` and `workers/cable-beta` currently do **not** email buyers automatically until Resend secrets are deployed (see #2).
   - Note: Keep checking `perks-square.yml` / Square link behavior if a new subscriber triggers `?done=1` bounce-back again (see §1B).

---

## 3. Useful Commit Timeline (Newest First)
- `6c0a279a` — Fix Fire TV / TV D-pad Down/Up bouncing sideways in On Demand and Home rows
- `62d177fa` — Fix TV phone sign-in & phone typing across all TVs (`ntfy.sh` → MQTT-WSS) + detect `CableApp` as TV
- `260ee3fe` — Ignore `PROPOSED` fulfillments in `scripts/square_links.py`
- `ee05903f` — Cable+: replace all 3 Square subscription payment links in `perks.json`
- `ed7ae7b0` — Add `scripts/square_links.py` and `.github/workflows/fix-square-links.yml`
- `02a4fde6` — Add Resend email delivery code (`cable-beta`, `roku-beta/list/`, `cable-accounts`, `perks_square.py`)
- `c37de054` — Fix false *"Payment received"* screen in `join.html` & stop `codes90` sync ping-pong
