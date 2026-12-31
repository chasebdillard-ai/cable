# Cable v5 — private preview (Phase 1)

URL: `/preview/` on both hosts (GitHub Pages `chasebdillard-ai.github.io/cable/preview/` and
`watch.cable-tv.workers.dev/preview/`). Linked from nowhere, `noindex`. Nothing in the live app changed.

## What it reads (no new data pipeline)
| Need | Source |
|---|---|
| On Demand library (series, movies, genres, networks, featured) | `roku/v2/odx/idx.json` (never YouTube, never After Dark) |
| Series episodes + synopsis | `roku/v2/odx/s/<k>.json` |
| Movie cast | `roku/v2/odx/mc/<ci % 32>.json` |
| Play URL of an episode/movie | `roku/v2/od3/i/<ci / 1000>.json` |
| Live lineup + logos | `roku/v2/guide.json` (locked channels and web/radio channels left out) |
| Live schedule (what plays now, offset, next) | `roku/v2/ch/<id>.json` (same rules as Roku `cbWhatsOn`) |
| Guide Now/Next | `roku/v2/od3/soon/<hour>.json` (Cable channels) + `data/epg/<6h block>.json` (live partner channels) |
| Posters, backdrops, ratings | `preview/art.json`, built by `scripts/preview_art.py` (TVmaze + Wikipedia; incremental, re-run after the catalog grows) |
| Clean genres | `preview/config/taxonomy.json` |
| Brand hubs | `preview/config/hubs.json` (add a hub = add an entry) |

## Brand slot (logo + palette)
`preview/brand/brand.css` is the only place colors and the logo live. `app.css` never hard-codes a brand color.
Logos: `brand/logos/<n>/logo.svg|png, icon.svg|png` (0 = placeholder wordmark, 1–4 = concepts; 3 = default).
Preview picker: `?palette=1..4`, `?logo=0..4`, `?dev=1` (or tap the logo 5×). Choices stick per device.
To ship the chosen look: make that palette the `:root` block, point `.logo` at the chosen file, delete the rest.

## Playback (unchanged rules)
- On Demand + live archive files: `/mx/` Worker proxy first, direct URL second (`localStorage cbmx=0` turns the proxy off).
- 1 s stall watchdog: 3 s nudge, 6 s reload at the live position, 2 reloads in 2 min → next URL, all URLs failed → retry 3/6/9 s (max 30 s).
- Live is schedule-locked: position = now − program start (+ source offset); retunes exactly at the program boundary; never reloads the page.
- Loop ad gaps play the channel's ad (`ad.url`) at the right offset; anything that is not an http source (YouTube ids) shows the "Up next" slate instead — never YouTube on live.
- HLS: native on Safari/iOS, hls.js 1.6.19 elsewhere (same build the live app loads).

## Rollout plan (after Chase approves) — reaches every viewer, no reinstall
1. Copy the approved `preview/` build into the root app (new `index.html` shell + `v5/` assets with `?v=<md5[:8]>` hashes, the same hashing the current build uses).
2. Map preview keys onto the existing per-profile keys: resume → `cable_resume_<acct><profile>` (so `cwsync.js` keeps syncing with Roku), My List → `watchlater.js`, favorites `cable_fav_*`, profiles `cable_profiles`, Cable+/Points via `perks.js`/`plus.js`.
3. Bump `whats_new.json` (`version` 5.0) so `version.js` shows the What's New pop-up once on first open.
4. Push. `livesync.js` already sees the new `?v=` files: phones/desktops apply it on the next visibility change, TVs at the next program boundary, and **never** while something is playing (no `location.reload` mid-show). PWA installs update the same way (the page, not the icon, carries the app).
5. Keep the old shell reachable at `/classic/` for a week as a fallback.

## Roku (Phase 2 — notes only, nothing built)
One channel upload with a server-driven layout: Roku reads a `roku/v2/layout.json` (rails, hubs, hero items, palette, logo URL)
generated from the same `taxonomy.json` + `hubs.json` + `art.json`, so later layout/brand changes need no new Roku build.
Needs: hub tiles + hub pages, poster rails with `art.json` posters/backdrops, the new guide rows (now/next + progress), the
palette/logo from layout.json, and the 1 s watchdog / in-place source swap that the web player already has.
