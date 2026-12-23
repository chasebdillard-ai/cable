# Startup data (data/) — how the web app loads the lineup fast

Added Dec 18 2026. The web app (phone/PWA, web, Fire TV / Google TV APK, Samsung, LG, Xbox browser) used to
download all of `catalog.json` (10 MB), `live.json` (1.6 MB) and `epg.json` (2.3 MB) before or right after the
first picture. It now loads split files from `data/`, built by `scripts/build_data.py`.

## You still edit the same three files

`catalog.json`, `live.json`, `epg.json` stay the source of truth (Roku builders, Apple TV, the cast receiver's
schedule code, `live.json?rb=` refresh and every editing script keep using them). After editing any of them run

    python3 scripts/sync_lineup.py      # validates, runs build_data.py, rewrites cable.m3u, stamps every ?v= hash

(or `python3 scripts/build_data.py` alone). Never edit `data/` or the `<!--cable-data-->` block in index.html by hand.
CI: `validate-lineup.yml` runs `sync_lineup.py --check` (which runs `build_data.py --check`); `roku-v2.yml`
(nightly + on data pushes) rebuilds data/ and commits it if anyone forgot, and moves the live-core cut forward daily.

## Files

| file | holds | loaded |
|---|---|---|
| `data/cat-meta.json` | catalog shows, people, genres, src, th, trim, built, chunk layout | startup |
| `data/cat-<k>.json` | `catalog.v[k*8192 … ]`, only videos live TV needs (channel `seq` lists + any id named anywhere in live.json); `0` = On Demand-only slot | startup (fixed index ranges: appending videos only changes the last chunk, TVs keep the rest cached) |
| `data/cat-od.json` | the On Demand-only videos `{i:[index…], v:[entry…]}` | when On Demand, Search, My DVR, Mine or an OD title opens, or idle ~6 s after startup |
| `data/cat-od0.json` | (2026-12-22) the small first part of `cat-od.json` (same format + `bid`, `n`): every movie in `search/odx.json` and, per series, its first videos up to 3 playable ones + its last video, On Demand-only rows only. The new On Demand main page opens from it (beta/od.js `fastOK` checks every row it needs is in, else it waits for `cat-od.json` as before); `cat-od.json` still loads right after and is unchanged | On Demand open (service worker keeps it ready) |
| `data/live-core.json` | live.json minus fields no web code reads (ov: manual, dstfix, sd, df, rumble_page, dur_s, me, early, show, pt; ch: sched), with only the ov specials that start before `cut` (build day + 30 days). Adds `cut`, `lid`, `ovn` | startup |
| `data/live-later.json` | the remaining ov specials (same order: live.json ov is sorted by start, so core + later = live.json ov) | ~2.5 s after startup |
| `data/epg-meta.json` | epg.json without programs + `cs` (channel → src) + `b` = 6 h blocks `[start, hash, maxEnd]` | 400 ms after startup |
| `data/epg/<start>.json` | programs whose start is in that 6 h block, per channel, in source order | blocks on air from now−30 min to now+6 h first, the rest after ~8 s |

Stale pages: if a page's live-core is within 9 days of its `cut`, the later specials load before startup instead.
Every part carries an id (`lid`, `bid`, block hash) so a mismatched mix falls back safely.

## Guarantees

* `build_data.py` reassembles every split file and asserts it equals the source (catalog exact; live with the
  stripped fields removed; epg exact) on every run.
* Schedule identity was checked with a jsdom harness (old build vs new build, fixed clock, all 633 channels,
  on-now / next / Z() at 22 timestamps from −7 d to +300 d): 0 differences after the background parts load,
  and 0 differences for now … +7 d using only the startup files. Catalog, indexes (CABLE_IDX, VIDX, show vids),
  ov list and the guide object end up identical.
* Before stripping another field, grep every web consumer (app.js, *.js, remote/, cast/, ops-*/) for it.
* app.js gates `ai` (On Demand), `ir` (My DVR), `Oo` (Search), `Co` (Mine) and `Vi` (play OD title) on the
  On Demand file (toast "Loading On Demand…", opens when loaded, 12 s fallback); `Fi` (search) kicks the load.

## Live network listings (epg.json `ch`, 2026-12-23)

COMET, CHARGE!, The Nest, REELZ, ION, Stadium, get. and Scripps Sports Network get real listings from
`scripts/update_live_epg.py` (Sinclair sites, reelz.com, Samsung TV Plus / Roku guides via i.mjh.nz, Plex grid),
run every 6 h by `.github/workflows/live-epg.yml`, which writes `epg.json ch[<id>]`, runs `build_data.py` and commits.
Sources per channel and the verification notes are at the top of the script. A failed source keeps the old
listings; past those the guide shows the channel's own text. `build_xmltv.py` also puts these into `epg.xml`.
