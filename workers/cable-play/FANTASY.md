# Fantasy Network — rules and backend (proposal, 2026-12-25)

A **Cable+ exclusive** fantasy game. Members field a weekly roster of Cable **channels** and **On Demand shows**. Points come
from **real Cable audiences** measured by cable-counts. All numbers below are the defaults; every one is tunable in
`fantasy.json` (repo root, re-read by the worker every 5 minutes; missing keys fall back to `FDEF` in `fantasy.js`).

## Roster and weeks
- **5 channels + 3 shows** under a **100 salary cap**. One **captain** scores **1.5×**.
- **Salary** = $4 + ($30 − $4) × (item's 7-day average daily points ÷ the best 7-day average in the pool), rounded,
  $4–$30. Recomputed daily from the last 7 finished days. A saved lineup stays valid if prices move later.
- **Pool**: the 150 best channels and 150 best shows of the last 7 days. After Dark / adult channels and titles are never
  in the pool (`exclude` can only add to that list). On Demand episodes group under their show
  ("Chappelle's Show S1 E2: …" → "Chappelle's Show").
- **Weeks** run Monday–Sunday ET. Lineups **lock Monday 12:00 AM ET**. A member with no lineup for the current week may
  **enter late**; it scores from the next ET day. No new lineup at the lock → last week's **carries over**.
- **Season** = 12 weeks from `season.start` (default Monday 2026-12-28), then a new season starts.

## Points per day (each finished ET day, computed once, server-side)
**Channel** (from cable-counts `/live/daily`):
| part | formula (default) |
|---|---|
| Watching | 1.5 × √(screen-hours on the channel that day) |
| Reach | 0.5 × √(unique screens, capped at 1,000) |
| Rank bonus | #1 +10 · #2–3 +6 · #4–10 +3 · #11–25 +1 (by screen-minutes after the guard) |
| Prime-time winner | +5 for the most-watched channel in airings starting 8–11 PM ET |
| Premiere night | +15 when an airing that is a premiere/finale (title match, or listed in `premieres`) reaches 10+ screens |
| Daily cap | 60 |

**Show** (On Demand, from cable-counts `/od/viewers`):
| part | formula (default) |
|---|---|
| Watching | 4 × √(viewer-hours), each viewer counted for at most **120 min per show per day** |
| Viewers | 3 × √(unique viewers); signed-out devices count **0.5×** |
| Finished episodes | +1 per viewer who finished an episode (≥ 90%), max +10 |
| Rank bonus | top OD show +8 · #2–5 +4 |
| Daily cap | 60 |

Calibration on real data (Dec 24): NBC (20,483 screen-min, 1,831 reach, #1) ≈ 58 pts; a median channel (≈ 390 min) ≈ 6;
WWE Monday Night RAW On Demand hit the 60 cap that day (7-day average 13, since per-viewer history only began Dec 23). A member's week score = the sum of their fielded items' daily points (captain
1.5×). "Today so far" is shown live but counts only once the day is finished.

## Leagues
- **Global League**: everyone with a lineup that week, ranked by weekly points.
- **Private leagues** (6-letter codes, up to 12 members, up to 5 owned / 10 joined per account), two formats:
  - **Salary cap**: members field their weekly lineup (the same one as the Global League).
  - **Snake draft**: the owner starts the draft (pick clock 90 s, 1 h or 8 h); each channel/show belongs to one member;
    an expired clock auto-picks the best player left; rosters score from the day after the draft; **2 free-agent swaps
    a week** (same kind, effective next day); captain set per week.
- Weekly **head-to-head** matchups (round robin, odd count = one bye), standings by wins, then ties, then points for.

## Rewards (Cable Points, via the existing Cable Points ledger) and trophies
| | default |
|---|---|
| Played the week (had a lineup) | +10 |
| Matchup win / tie | +40 / +15 |
| League weekly high score | +25 |
| Global top 10 / Global #1 | +100 / +250 + trophy |
| League champion (end of the 12-week season) | +500 + trophy (outside the weekly cap) |
| Weekly cap per account | 400 (hard ceiling 1,000; 1,000 Cable Points = 7 days of Cable+) |
Trophies (`win`, `top10`, `global1`, `champ`) show in the app and become badges in badges.js
(**Fantasy Winner** 🥊, **Fantasy Champion** 🏆). Weeks finalize lazily on the first visit after Monday 12:00 AM ET
(once; ledger refs `fn:<week>:…` make every award once-only).

## Fair play (anti-gaming)
1. **Server-side only.** The app never sends points; the worker reads cable-counts with its own key.
2. **Every screen counts once.** cable-counts counts distinct devices per minute (tabs on one device share an id).
3. **Sub-linear scoring + daily caps.** √ scaling: 4× the screens gives 2× the points; nothing scores over 60 a day.
4. **Per-viewer caps for On Demand.** 120 min per viewer per show per day; signed-out devices weigh 0.5× (a phone left
   playing all day is worth 30 viewer-minutes, not 1,300).
5. **Your own viewing never scores for you.** Your own On Demand account is removed from your shows' numbers; live
   minutes you watch on a channel you rostered are reported by the app (`/fantasy/tune`) and subtracted from your score.
6. **Spike guard.** A day above 3× the item's own 7-day median (and more than +600 screen-min / +50 reach / +240 OD
   viewer-min above it; needs 4 days of history) is capped at 3× and flagged. The owner can clear a real event
   (`/fantasy/owner/clear`), which re-scores that item-day without the cap.
7. **Rate limits**: 900 requests / 10 min per IP, 120 changes / 10 min per account, 20 league joins / hour.

**Known gap**: cable-counts trusts the device id each screen sends, so a script that fakes many device ids on one
channel is limited only by the √, the cap and the spike guard. Closing it needs a cable-counts change (a per-IP/ASN cap
on screens per channel in a separate "fantasy-grade" tally). Proposed as a follow-up, not built here.

## Endpoints (cable-play worker, all under /fantasy)
Public: `GET /fantasy/pool` · `GET /fantasy/item?k=c|s&id=` · `GET /fantasy/global[?w=YYYY-MM-DD]` · `GET /fantasy/state` (signed out: rules + week)
Signed in: `GET /fantasy/state[?ph=]` · `POST /fantasy/lineup {items:[{k,id}], cap, ph}` (Cable+) · `GET /fantasy/week[?w=&code=]` ·
`POST /fantasy/tune {ch, m}` · `GET /fantasy/league?code=` · `POST /fantasy/league/create {name, mode: salary|draft, ph}` (Cable+) ·
`POST /fantasy/league/join {code, ph}` (Cable+) · `POST /fantasy/league/leave {code}` · `POST /fantasy/league/draft/start {code, clock}` (owner) ·
`POST /fantasy/league/draft/pick {code, k, id}` · `POST /fantasy/league/swap {code, drop, add}` · `POST /fantasy/league/captain {code, item}`
Owner: `GET /fantasy/owner/overview` · `POST /fantasy/owner/score {day}` · `POST /fantasy/owner/clear {day,k,id}` ·
`POST /fantasy/owner/finalize {week, force}` · `POST /fantasy/owner/purge-test`
QA worker only (`FANTASY_QA=1`): `POST /fantasy/qa/day {day, live, od}`, `POST /fantasy/qa/reset`, clock via `X-Fantasy-Now` / `?_now=`.

## Wiring
- Module `workers/cable-play/fantasy.js` (tables prefixed `fn_`; reuses the DO's `users`, `ledger`, `kv`, `rl`).
  worker.js touch points: the import, `fantasyInit(this)` in the constructor, one route line in `fetch()`.
- New service binding **COUNTS → cable-counts** and secret **COUNTS_KEY** (= cable-counts `RKEY`), in wrangler.jsonc and deploy.sh.
- Client `fantasy.js` (ES5, both looks, phone/desktop/TV D-pad), entry points: Cable Play hub tile + Home-row card
  (2 lines in play.js), remote menu, Settings row, `/?fantasy=CODE` deep link. badges.js: 2 badges + `CABLE_BADGES.fantasy()`.
