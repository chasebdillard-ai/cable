# cable-counts (Cloudflare Worker + Durable Object)

Live viewer counts for the guide, live ratings, and On Demand ratings. https://cable-counts.cable-tv.workers.dev/
Account 6b4b77a1384887b1f8d9639169296604, one SQLite-backed Durable Object (class `Counter`, name "all").
Not part of the static site (`workers` is in .assetsignore).

- Heartbeats (no key): `POST /` from web `viewers.js` and Roku `ViewersTask` every 150 s, on channel / title change, and `c:""` on hide/leave.
  Live: `{d, c, f, p, cn, cnum}`. On Demand: `{d, c:"od", s, t, se, ep, y, a}` (After Dark is sent as s=t="After Dark", a=1).
- Ratings (GET, `?k=<RKEY>`, CORS `*`): `/ratings`, `/minutes`, `/history`, `/live/now`, `/live/daily?from&to`,
  `/od/now`, `/od/daily?day`, `/od/range?from&to`. Add `&test=1` to see synthetic "test-" devices instead (never mixed in).
- Owner auth (2026-12-23): every ratings endpoint also accepts `Authorization: Bearer <owner Cable session>`, checked with
  cable-accounts `/owner/me` through the service binding `ACCOUNTS` (see ENDPOINTS.md). New: `/live/onair`, `/live/top`, `/live/records`,
  `/ledger`, `/od/viewers`, `/od/show`. Studio apps: watch.cable-tv.workers.dev/studio/live/ and /studio/od/ (repo studio/, sources studio/_src).
- Admin (`?k=`): `POST /admin/chnames` `{id:[num,name]}` seeds channel names; `DELETE /admin/test` wipes test data.
- Storage: `m:<minute>` live snapshots, `h:<half-hour>` peaks, `r:<day>` live reach, `ld:<day>` cached past live days,
  `od:<day>` / `odr:<day>` On Demand aggregates + reach lists, `o:<minute>` On Demand snapshots, `ods` open On Demand sessions,
  `chn` channel names, `ar:<day>` per-airing reach, `odv:<day>:<viewer>` / `odvt:` per-viewer On Demand history, `rec` records
  + milestones (forever). 400 days kept for day/minute data.
- Deploy: `./deploy.sh` (Cloudflare API, keeps the RKEY secret) or `npx wrangler deploy`. Secret: `wrangler secret put RKEY`.
- Budget: Workers Free = 100k requests/day for the whole account; heartbeats are the bulk of it.
