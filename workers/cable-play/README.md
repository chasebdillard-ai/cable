# cable-play (Cloudflare Worker + Durable Object)

Backend for **Cable Play** (2026-12-24): Cable Points, Pick 'Em (+ Pick 'Em Pro), Cable Bingo, Trivia Break,
Request Line, First Look and Premiere Night. Client: `play.js` (both looks, phones/computers/TVs). Owner page:
`/studio/play/` (sources `studio/_src/play.*`). Settings: `play.json` (repo root, read every 5 min).

- URL: https://cable-play.cable-tv.workers.dev  ·  account 6b4b77a1384887b1f8d9639169296604
- One SQLite DO (`Play`, name `all`). No secrets. Sessions are checked with cable-accounts `/session` over the
  `ACCOUNTS` service binding (cached 10 min). Owners: chasebdillard@icloud.com, officialcable@protonmail.com.
- Deploy: `./deploy.sh` (CLOUDFLARE_API_TOKEN or the auth gateway). First deploy used `MIGRATE=1`.
- Trivia answers live only in `trivia.js` (bundled into the worker, never served). Regenerate with
  `/workspace/work/features-qa/mktrivia.py` or edit by hand (keep ids stable).

## Endpoints (JSON, CORS: Cable origins)
Public: `GET /firstlook` · `GET /trivia/shows` · `GET /trivia/q?s=<show>&x=<ids>` · `POST /trivia/a {id,c}` ·
`GET /bingo/winners?air=` · `POST /bingo/win {ch,start,title,dev,marks}` · `GET /pickem[?ph=]` ·
`GET /pickem/board?e=<event|season>&l=<league>` · `GET /premiere/<id>`

Signed in (Bearer cas_…): `GET|POST /me {ph}` · `POST /checkin` · `POST /watch {m}` · `POST /redeem {id}` ·
`POST /pickem/pick {e,m,dbl,ph}` · `POST /league/create {name,ph}` · `POST /league/join {code}` · `POST /league/leave {code}` ·
`GET /leagues` · `POST /req {kind,text,ph}` · `GET /req` · `POST /premiere {title,start,slot,chname,src,ph}` ·
`POST /premiere/cancel {id}` · `GET /premieres`

Owner: `GET /owner/overview` · `POST /owner/event {id?,title,sub,starts,status,matches}` · `POST /owner/event/result {e,m,w}` ·
`POST /owner/event/final {e}` · `POST /owner/event/delete {e,force}` · `POST /owner/req {id,status,note}` ·
`POST /owner/firstlook {items}` · `GET /owner/founders` · `POST /owner/founder {who,label}` · `POST /owner/founder/revoke {id}`

## Founders: lifetime Cable+ (2026-12-24)
Owner-only "forever" grants (no 120-day cap, unlike `/svc/grant`), set on the Founders tab of `/studio/play/`. `who` = the
viewer's Cable email or account id. Table `forever`; it binds to the account at its next sign-in (`user()`), and `plus()` then
answers `{src:"founder", life:true}`. `/me` returns `founder {since,label}`; play.js calls `CABLE_PERKS._ptsSet(2100-01-01, uid,
"founder")`, which perks.js shows as "Cable+ Founder · Lifetime". It never changes `plus_until`, so a revoke just stops it.
Cable+ only (After Dark stays by hand with AD- codes). Founder codes in perks.json `forever` keep working.

## Cable+ gifts (2026-12-24)
`POST /svc/grant {grants:[{id, src, label, days, start, emails[], test}]}` and `/svc/grants`, `/svc/purge-test` — header
`X-Grant-Key` = Worker secret `GRANT_KEY` (shared with cable-beta; copy at /workspace/work/cfbeta/.grant_key, never committed).
Used by cable-beta for the Roku Beta Project's 2 months of Cable+. A grant goes on the account with one of its emails
(extends `plus_until` past any running Points/card Cable+), or waits until that email signs in (claimed in `user()`).
`/me` returns `gift {src, until}`; play.js passes it to `CABLE_PERKS._ptsSet(until, uid, src)`.

## Rules
- Points need a signed-in account. Watch credit = minutes since the last ping (max 5), daily cap; every 30 live minutes earn
  live30 by themselves (`/watch` answers `got`, `auto:1`); "Still watching?" (`ask:true`) only after `points2.still_min` (default 360 =
  6 h) of continuous live viewing without a confirmation (12+ min with no ping = new session); until the tap (`/earn/live`) nothing
  earns and at most 2 blocks bank, which the tap credits (Dec 26 2026); trivia once per
  question per ET day, daily cap; Bingo once per account and per device per airing, 12 wins/hour per IP.
- Redemption (default 1,000 pts = 7 days) sets `plus_until` on the account; the app turns Cable+ on through
  `CABLE_PERKS._ptsSet` on every device signed in to it, and members-only server actions accept it.
- Cable+ check for members-only actions: points unlock, card subscription by account email (perks.json `subs`), or the
  device's code hash `ph` listed in perks.json (bound to the first account that uses it; honor-level like Cable+ codes).
- After Dark (`afterdark`, `#ad`) is refused everywhere (Bingo, First Look, Premiere).

## On-Air Shoutouts (2026-12-25, Cable+) — `shoutouts.js`
Members write a shoutout (occasion birthday | anniversary | graduation | gameday | congrats | holiday | memory | justbecause,
recipient name, message, optional sign-off), pick a channel and an ET window (quarter-hour start, 30/60/120/180 min), and it waits
in the owner queue. Approved = it airs by itself as a lower-third on that channel during the window (client `shoutouts.js`);
unreviewed ones expire when the window ends. Kept in its own module; worker.js only routes `/so/*` to `soRoute` and serves
`GET /so/live` through `soEdge` (isolate memory 30 s + colo cache 60 s). Tables `shoutouts`, `so_seen` (created lazily).
Tunables: `shoutouts.json` on the site (per_month, max_pending, char limits, lead/ahead, durations, max_per_slot, show_sec,
repeat_min, max_shows, extra_words, enabled). Word filter (leetspeak/spacing aware) + no links/emails/@handles/phone numbers.
Channels are checked against roku/v2/guide.json (After Dark / adult refused). Test accounts (`test-…`) are flagged and only
listed with `/so/live?qa=1`.
Public: `GET /so/live[?qa=1]` · `POST /so/seen {id,dev}`. Signed in: `GET /so/mine` · `POST /so/new {occ,to,msg,sign,ch,start,dur,ph}` (Cable+) ·
`POST /so/cancel {id}`. Owner: `GET /so/owner/list` · `POST /so/owner/decide {id, action: approve|reject|pull, note}` · `POST /so/owner/purge-test`.

## Fantasy Network (2026-12-25, not deployed yet)
Cable+ fantasy game in `fantasy.js` (rules, endpoints, anti-gaming: `FANTASY.md`; settings: `fantasy.json` at the repo root).
Needs the `COUNTS` service binding (cable-counts) and the secret `COUNTS_KEY` (= cable-counts RKEY) before deploying.
QA: a throwaway copy with `FANTASY_QA=1` (mock days + test clock); tests in /workspace/work/fantasy/qa and `node scripts/test_fantasy.mjs`.
