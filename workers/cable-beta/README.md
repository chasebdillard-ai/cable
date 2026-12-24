# cable-beta — Roku Beta sign-ups

Cloudflare Worker + SQLite Durable Object behind Cable's Roku Beta Testing sign-up (2026-12-24, Chase).

- Public page: https://watch.cable-tv.workers.dev/roku-beta/ (repo `roku-beta/index.html`, standalone, not linked from the app)
- Owner list: https://watch.cable-tv.workers.dev/roku-beta/list/ (repo `roku-beta/list/index.html`, noindex). Sign in with a
  Cable owner account (OWNERS in `workers/cable-accounts`: chasebdillard@icloud.com, officialcable@protonmail.com).
  Shows every sign-up, Download CSV, Copy Roku emails, Remove one, Set the number of spots.
- Worker: https://cable-beta.cable-tv.workers.dev (account 6b4b77a1384887b1f8d9639169296604)

## Rules
- First come, first served. Default 20 spots (`DEFAULT_CAP`), changeable live with `POST /owner/cap`.
- One Durable Object instance ("main") does every sign-up one at a time, so spots can never be double-booked or go past the cap.
- Spot numbers: the lowest free number (removing a sign-up frees its number).
- Duplicate Roku emails (trimmed, case-insensitive) are refused with a friendly message (409 `duplicate`).
- Honeypot field `website`: if filled, the sign-up is refused (400 `rejected`).
- Rate limit: 6 sign-up attempts per IP per 10 minutes (429). `POST /owner/clear-limits` clears it.
- When full, `/status` says `open:false` and the page shows only "All 20 Roku Beta spots are taken. Thanks for the interest — watch for the next round."
- CORS: only https://watch.cable-tv.workers.dev. Sign-up POSTs from any other browser origin get 403.

## Endpoints
| Method | Path | Who | Result |
|---|---|---|---|
| GET | `/status` | anyone | `{taken, cap, open, left}` |
| POST | `/signup` | anyone | `{name, roku_email, device, device_other?, freq, cable_email?, notes? (≤500), agree:true, website:""}` → `{ok, spot, cap, email}` |
| GET | `/list` | owner | `{taken, cap, open, left, entries:[{spot,name,roku_email,device,device_other,freq,cable_email,notes,created_at}]}`; `?format=csv` for CSV |
| POST | `/owner/remove` | owner | `{email}` → removes that sign-up |
| POST | `/owner/cap` | owner | `{cap}` (1-1000) |
| POST | `/owner/reset` | owner | `{confirm:"RESET"}` → removes every sign-up |
| POST | `/owner/clear-limits` | owner | clears the per-IP rate limit |

Owner = `Authorization: Bearer cas_…` (a Cable session; checked with cable-accounts `/owner/me` through the `ACCOUNTS`
service binding, cached 5 min) or the admin key (`X-Admin-Key: …` header or `?k=`). The admin key is the Worker secret
`ADMIN_KEY`, never committed.

Device list: Roku Express, Roku Express 4K+, Roku Streaming Stick, Roku Streaming Stick 4K, Roku Ultra, Roku TV (built-in), Other.
Watch frequency: Every day, A few times a week, About once a week, Now and then, I'm new to Cable.

## Deploy
`./deploy.sh` (Cloudflare API script upload, keeps secrets). First deploy only: `MIGRATE=1 ./deploy.sh`.
Or `npx wrangler deploy` with `wrangler.jsonc`. Admin key: `npx wrangler secret put ADMIN_KEY`.
