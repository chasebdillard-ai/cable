# cable-accounts (Cloudflare Worker + SQLite Durable Object)

Cable viewer accounts (sign-in), moved off Supabase Auth on 2026-12-23 after the Supabase project was restricted.
https://cable-accounts.cable-tv.workers.dev/ · account 6b4b77a1384887b1f8d9639169296604 · DO class `Accounts` (name "all"), migration v1.
Not part of the static site (`workers` is in .assetsignore). Endpoints and storage are documented at the top of worker.js.

- Clients: app.js (account screen: sign up / in / out, forgot password), link/index.html (phone page that signs a TV in),
  reset.html (reset links, once mail exists). Session stays in localStorage `hvplus_session` with the same shape
  (`access_token`, `refresh_token`, `user.{id,email,user_metadata}`), so perks.js, join.html, pfsync.js, cwsync.js, beta/*, tvlogin.js
  need no change. Account ids stay the Supabase UUIDs, so perks codes derived from the id or email keep working.
- Old Supabase sessions: app.js asks `/session`; once that account is imported the viewer is signed out with
  "Cable accounts got an upgrade. Please sign in again." (old password works). Not-yet-imported sessions keep working locally.
- Passwords: bcrypt from Supabase verified as is, upgraded to PBKDF2-SHA256 (100k) on first sign-in. New accounts PBKDF2.
- Rate limits: login 60/10 min per IP and 8 failed/15 min per email; signup 20/h per IP; password change 8/15 min per account.
- Password-reset email: NOT available (no mail sender). Hook = `sendResetEmail()` in worker.js; `/recover` returns 501 with a
  "email OfficialCable@protonmail.com" message until then.
- Deploy: `MIGRATE=1 ./deploy.sh` the first time, then `./deploy.sh` (Cloudflare API script upload; keeps secrets) or `npx wrangler deploy`.
  Secret: `ADMIN_KEY` (`wrangler secret put ADMIN_KEY`), never committed.
- Import from Supabase: `python3 import.py users.json --profiles profiles.json --key-file <0600 file with ADMIN_KEY>`; the export
  SQL is in import.py's docstring. Re-running is safe.
- Budget: on Workers Free the 100k requests/day limit is per account, so sign-in calls share it with cable-counts.

## Owner tools (2026-12-23)
`GET /owner/me` and `POST /owner/users` (owner sessions only; OWNERS in worker.js = chasebdillard@icloud.com, officialcable@protonmail.com)
back Chase's private Studio apps (/studio/live/, /studio/od/) and cable-counts' owner check (service binding from cable-counts).
`POST /admin/qa-session {email}` (admin key) mints a 1-hour session for end-to-end checks; sign it out with /logout afterwards.

## Per-account app data (2026-12-24)
`GET /data/<name>` and `POST /data/<name> {v}` (viewer session) keep one small JSON value per name per account (table `udata`,
created automatically; up to 32 KB each, 20 names, 300 saves / 10 min). Used by watchlater.js: name `wl-<profile id>` holds that
profile's Watch Later list, so it follows a signed-in viewer between devices. The client merges (newest change per item wins,
removals kept 60 days) before saving. `DELETE /admin/test` also removes test accounts' data.
