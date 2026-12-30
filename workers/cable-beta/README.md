# cable-beta — Cable Roku Beta Project sign-ups (paid)

Cloudflare Worker + SQLite Durable Object behind the Cable Roku Beta Project (2026-12-24, Chase).
**$10 one-time per spot, card only (Square checkout), 20 spots, first come first served, open to everyone.**

- Public page: https://watch.cable-tv.workers.dev/roku-beta/ (repo `roku-beta/index.html`, standalone)
- Owner list: https://watch.cable-tv.workers.dev/roku-beta/list/ (repo `roku-beta/list/index.html`, Cable owner sign-in):
  status per sign-up (paid / pending / expired / needs refund), amount, Square payment id, Payments to review,
  Copy Roku emails (paid only), CSV, Mark paid, Refunded, Remove, Set spots.
- Worker: https://cable-beta.cable-tv.workers.dev (account 6b4b77a1384887b1f8d9639169296604)

## How a spot is bought
1. The form calls `POST /signup` → a **pending hold** (30 min to pay; it keeps counting toward the cap for 12 more minutes
   so a last-minute payment is matched before the spot is released). The response carries the hold's own Square payment
   link and a token the page keeps in localStorage (`cable_rokubeta`).
2. Hold links come from a **pool** of pre-made order-based Square payment links ($10, item "Cable Roku Beta Project — 1 spot").
   Each one's order `reference_id`, payment note and redirect (`/roku-beta/?paid=1&r=RB-XXXXXXXX`) carry the hold's ref, so a
   payment matches its hold exactly. Pool empty → the general link https://square.link/u/yNqKBTlc, matched by checkout email.
   All links: Cash App Pay, Afterpay and bank account off (Apple Pay / Google Pay card wallets on); no tipping, no coupons.
3. **Sync** (`POST /square-sync`, header `X-Square-Token`): the GitHub Action `perks-square.yml` (every 5 min, dispatched by
   cable-cron) sends its repo secret `SQUARE_ACCESS_TOKEN`. The Worker uses it only during that request (never stored):
   checks it opens location LS259Q4EWA3ER, lists the last 8 days of $10 payments, reads their orders to keep the Roku Beta
   ones, matches (ref → order id → checkout email), tops the pool up to 8 links and deletes links of paid/expired holds.
4. Matched → **paid**, lowest free spot number. Expired hold paid late → paid if a spot is free, else **needs refund**.
   Paid twice / unmatched Roku Beta payment → flagged in "Payments to review". Nothing is auto-refunded; Chase refunds in
   the Square dashboard and presses Refunded. More than `cap` spots are never confirmed.
Typical confirmation delay: up to ~5 min (one Action cycle; longer only if GitHub Actions is delayed).

## Cable+ gift (2026-12-24, Chase)
Every **paid** spot gets **2 months (60 days) of Cable+ free** on the member's Cable account; the $10 price is unchanged.
- After every sync, owner confirm and test payment, paid spots whose gift isn't on an account yet are pushed to cable-play
  `POST /svc/grant` (service binding `PLAY`, header `X-Grant-Key` = secret `GRANT_KEY`, shared with cable-play) as grant
  `rokubeta:<ref>` with the sign-up's Cable email, Roku email and Square checkout email (Cable's owner emails are ignored).
- cable-play puts it on the Cable account with one of those emails: `plus_until = max(now, plus_until, card subscription end)
  + days left`, so Cable+ the member already has is extended, not overlapped. No account seen yet = **pending**; it goes on
  the first time an account with one of those emails is signed in to Cable (web app / Fire TV / Android TV).
- The 60 days run from payment confirmation (`grant_start`); spots paid before the gift existed start 2026-12-24 ~1:43 PM ET.
- `needs_refund`, pending, expired and removed spots never get it. Each grant applies once (idempotent on every sync).
- Owner list shows "Cable+ 2 months: granted until <date>" or "pending account"; CSV column `cable_plus`.
- Not on Roku: the Roku channel has no Cable accounts (Cable+ there is code-only).

## Roku Cable+ code (2026-12-24, Chase)
- Every paid spot gets one Roku Cable+ code `RBP-XXXX-XXXX` (40 random bits), made once when the spot becomes paid (spots
  paid earlier were backfilled), valid until `grant_start + 60 days` (same 60 days as the account gift). Columns
  `roku_code`, `roku_hash` (cyrb53 like perks.js), `roku_until`, `roku_live` (seen in the published perks.json).
- `/square-sync` answers with `roku_codes` [{h, until}] (paid, non-test spots, hashes only). The Action perks-square.yml runs
  `scripts/rokubeta_codes.py`, which keeps them in perks.json `codes90` + `rokubeta` {hash: until} and drops each code once
  its date passes or its spot is no longer paid. Roku (Perks.brs) / web clear a stored code whose hash is in no list the next
  time they load perks.json. Roku can't hold a per-code end date and codes aren't single-use (checked offline); the Roku
  counter shows up to 92 days, but the code stops on its end date.
- Member view (code, Cable+ gift, install code when on): `GET /me?t=<token>` or `POST /retrieve {email, ref}` (Roku, checkout
  or Cable email + the RB- reference; 12 tries/IP/10 min). Private link `/roku-beta/?k=<token>` (on the paid page and the
  owner list). `/me?r=` and `/lookup` never return the code; `/lookup` no longer returns the ref.
- Roku beta install code (KN6LMT5, https://my.roku.com/account/add/KN6LMT5): on the paid page only while the owner switch is
  on (`POST /owner/install {on}`, owner list "Show it / Hide it"); off by default.

## No paying once the spots are gone (2026-12-24, Chase)
- Full (paid + live holds >= cap): `/signup` answers 409 full; the page shows only "All N spots are taken" with no pay link.
- Every sync while full: unused pool links are taken out of the pool (at plan time) and deleted at Square, and the general
  fallback link (kv `general_link`, first one square.link/u/yNqKBTlc id GRBZW2FEKMF3COY7) is deleted. Once a spot is free
  again, the next sync makes a new general link (new URL in kv; the owner list shows "general checkout link on/off") and
  refills the pool. With no pool link and no live general link, `/signup` answers 503 "try again in a few minutes".
- A live hold keeps its spot and its own link until `hold_until`; the first sync after that deletes the link (payments made
  before the end are still matched during GRACE_MS).
- `needs_refund:full` payments (paid when every spot was taken) are refunded by `/square-sync` via Square `POST /v2/refunds`
  (idempotency key `rbr-<payment id>`, up to 3 tries) when the sync token has PAYMENTS_WRITE (checked every run with
  `/oauth2/token/status`, reported as `auto_refund.payments_write`); the spot row becomes expired "auto-refunded" and the page
  tells the buyer it was refunded. Without the scope the owner flag stays. Paid-twice / unmatched / removed-spot payments stay
  owner-flagged. QA: `/owner/refund-test` runs the bookkeeping on test payments without Square.

## Endpoints
See the header of `worker.js`. Public: `/status`, `/signup`, `/me?t=|?r=`, `/lookup`, `/retrieve`, `/square-sync`.
Owner (Cable owner session or `X-Admin-Key`): `/list[?format=csv]`, `/owner/confirm`, `/owner/test-payment` (QA),
`/owner/refunded`, `/owner/remove`, `/owner/pool-add`, `/owner/cap`, `/owner/reset`, `/owner/clear-limits`,
`/owner/purge-test` (QA, @example.com; also purges cable-play test grants), `/owner/grant-run`, `/owner/test-age` (QA), `/owner/pool-take`,
`/owner/install`, `/owner/roku-codes` (QA: code hashes incl. test spots).

Rules kept from v1: CORS only https://watch.cable-tv.workers.dev; honeypot `website`; 6 sign-ups per IP per 10 min;
one live sign-up per Roku email (retry allowed once a hold expired unpaid).

## Deploy
`./deploy.sh` (Cloudflare API script upload, keeps the ADMIN_KEY secret). Admin key: `npx wrangler secret put ADMIN_KEY`.
Seeding the pool by hand: create order-based links like `linkBody()` and `POST /owner/pool-add`.
