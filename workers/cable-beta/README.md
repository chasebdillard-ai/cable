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

## Endpoints
See the header of `worker.js`. Public: `/status`, `/signup`, `/me?t=|?r=`, `/lookup`, `/square-sync`.
Owner (Cable owner session or `X-Admin-Key`): `/list[?format=csv]`, `/owner/confirm`, `/owner/test-payment` (QA),
`/owner/refunded`, `/owner/remove`, `/owner/pool-add`, `/owner/cap`, `/owner/reset`, `/owner/clear-limits`,
`/owner/purge-test` (QA, @example.com; also purges cable-play test grants), `/owner/grant-run`, `/owner/test-age` (QA), `/owner/pool-take`.

Rules kept from v1: CORS only https://watch.cable-tv.workers.dev; honeypot `website`; 6 sign-ups per IP per 10 min;
one live sign-up per Roku email (retry allowed once a hold expired unpaid).

## Deploy
`./deploy.sh` (Cloudflare API script upload, keeps the ADMIN_KEY secret). Admin key: `npx wrangler secret put ADMIN_KEY`.
Seeding the pool by hand: create order-based links like `linkBody()` and `POST /owner/pool-add`.
