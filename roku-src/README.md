# Cable for Roku 5.0.0 (source)

5.0.3 (2026-12-31, sideload / Chase packages for beta 906008): themes re-skin the 5.0 screens. `p5ThemeSet()` (UI.brs) builds
`m.P` for the current theme from `data/p5themes.json` (palettes from the web's preview/tools/build_themes.py, written by
`tools/make_p5themes.py`) and publishes it to the P5Item cards as `m.global.p5th`; Prism.brs, Nav.brs and UpNext.brs draw
from `m.P`. Prism keeps its own art (tools/make_prism.py); other themes use white art tinted with blendColor
(`images/p5/w_*`) and their own button gradients (`images/p5/t/<id>_pri(f).png`); Make Your Own and Wizarding Week (house
colour) tint white pills. Same theme list as 4.3 plus "prism" (default) first; "modern" is now Cable Porcelain (the web's
navy palette, generated). The Prism bar is used in every theme (5.0.0-5.0.2 fell back to the 4.3 bar) and gains On Demand.
The logo never changes (logoUri() is always the Prism logo; Settings > Logo removed; old theme logos dropped from the package).
The pick is saved in a NEW per-profile key `set.th5` (default "prism"), so the 4.x / 5.0.2 pick (`set.theme`) is not
carried over; gating and lapse are 4.3's (member themes need perksOn(); perksLapse() puts th5 back to "prism").
Tests: tools/test_themes.sh (brs, every theme), plus test_route.sh, test_p5.sh, check.py, bsc, SCA. Zip roku-app/cable-roku-5.0.3.zip.

5.0.0 (2026-12-31, "Prism", sideload / Chase packages): the new Cable design. Home, Movies, TV Shows, Hubs, hub pages and
genre/decade grids are new native screens (`Prism.brs`, `P5Item`, `P5Task`, `P5Parse.brs`) driven by `roku/v5` feeds that
`scripts/build_roku_v5.py` builds in CI (roku-v2 workflow) from the same `preview/config` as the web, so rails, hubs, hero
picks, labels and live events change with no channel update. Billboard with auto-advance, ON THE AIR live-event takeover,
Featured / Top 10 / On Now / Hubs / genre rails, Up Next with a 30 s countdown (`UpNext.brs`), up to 8 profiles with avatar
packs and an optional per-profile PIN (SHA-256 hex of "cable-pin:"+id+":"+pin, same as the web), Prism theme for every 4.3
screen (`themePrism()` in UI.brs). Title pages, playback, Live TV, Guide, My Stuff, Search, Settings, Cable+, Points and the
phone remote are the 4.3.0 code. Performance notes: PERF-5.0.md. Device test: TESTING-5.0.md. Feed tests: tools/test_p5.sh.
Assets: tools/make_prism.py. Rollback: roku-app/cable-roku-4.3.0.zip.


4.3.0 (2026-12-30, beta channel 906008): What's New pop-up (`WhatsNew.brs`). After the intro (and the Sorting, if it asks) and when
no other dialog is open, the app reads whats_new.json at the site root (same file as the web's version.js pop-up; offline it uses
the copy bundled at data/whats_new.json, refreshed by tools/build.sh) and shows its notes once per "version" with a "Got it"
button; OK or Back saves the version in registry cable3/wnseen. A new version in whats_new.json shows again without an app update.
This build never shows the guide.json "whatsnew" corner card (that is the Roku 4.2.x path from scripts/build_roku.py). Also packages
b15e785 (Vod.brs On Demand resume) and cb5d7b9 (Live.brs/Guide.brs: no YouTube app hand-off). Zip: roku-app/cable-roku-4.3.0.zip.

4.2.6 rebuild (2026-12-28, Chase: channel renumbering): typing an old channel number that now belongs to another channel still
tunes the channel on that number, then shows a toast like "MTV moved to 850" (`chMovedMsg()` in Data.brs, after `tune()` in
Live.brs `numCommitRun`). The map is guide.json `moved` (old number -> id) + `moved_until` (1801112399 = 2027-01-27 23:59:59 ET),
written by build_roku.py from live.json; after that date, or with no map, nothing shows. Never names After Dark, and in a Kids
profile only names kid channels. Numbers themselves need no rebuild (guide.json `n` / `renum`); older builds just skip the hint.
The zip is roku-app/cable-roku-4.2.6.zip; cable-roku.zip is unchanged until Chase confirms it on his Roku.

4.2.1 rebuild (2026-12-26, Chase): "Still watching?" (Points.brs) is now an idle check about once every 6 hours of continuous live
viewing, not every 30 minutes. Live TV earns every 30 minutes by itself (cable-play `/watch` answers `got` and `auto:1`; the daily
cap still applies); the worker answers `ask:true` after 6 h without a confirmation and banks up to 2 blocks until OK. With an older
worker (no `auto`) the app taps `/earn/live` for the viewer until its own 6 h clock runs out. Not now / no answer = ask again in
30 minutes. The sleep-timer "Still watching?" (Features.brs sleepCheck) is the viewer's own timer and is unchanged.

4.2.0 rebuild (2026-12-26, Wizarding Week, Chase): until Sat 2027-01-02 11:59 PM ET (`wizOn()`, 1798952340 UTC seconds) the
default look ("modern") is a wizarding night like the web's wiz/: `themeWizard()` in UI.brs (generated Make-Your-Own shapes:
near-black slate, smoked surfaces, parchment type, Inter + Cinzel titles, night background images/wiz/bg.jpg, the wizarding
Cable logo images/wiz/logo.png) with the profile's house colour on focus rings, progress, the live line and primary buttons.
The Sorting (Settings.brs `wizSortMaybe`) asks once per profile after the intro; Settings > "Wizarding Week: House" changes
it (pset.wizh: g/s/r/h, "u" = not now). Intro: `introWand()` (Intro.brs) waves the wand (images/wiz/wand.png) with a spark
trail, flicks, and the logo materializes in a burst. Reduce motion On = plain fade. After the end date it is Marble again
with no update needed; the Roku channel icon and splash stay Marble (manifest assets cannot be date-gated). Roku themes are
built into the app, so this could not be switched from roku/v2 data. Picked themes are untouched.

4.2.0 (2026-12-25, beta, branch points-shop): Cable Points & Shop for signed-in accounts (`Points.brs`). Daily check-in (cable-play
`POST /checkin`, once per Eastern day), live TV pings `POST /watch {m:5}` every 5 playing minutes and the "Still watching?" dialog
when the worker answers `ask:true` (OK -> `POST /earn/live {tap:1}`), On Demand `POST /earn/od/start` then `/earn/od/done` at 90%,
and a D-pad Points & Shop panel (balance, today's progress bar, streak, Shop of `tv:true` items with confirm-to-buy `POST /shop/buy`,
How to earn rates, My rewards) from Settings > Cable Points & Shop and from the Cable account menu. Signed out it offers sign-in.
The zip is roku-app/cable-roku-4.2.0.zip; cable-roku.zip and the 4.1.0 zip are unchanged until Chase confirms it on his Roku.

4.1.0 (2026-12-24, beta): Cable accounts on Roku. Settings > Cable account (and the Cable+ panel) signs in with a link code:
the Roku shows a 6-character code, watch.cable-tv.workers.dev/link and a QR (`Acct.brs`, `AcctTask`); the viewer signs in or
confirms on a phone/computer at link/ and the Roku gets its own session from cable-accounts (`/tv/start`, `/tv/poll`; the page uses
`/tv/check`, `/tv/approve`), kept in registry cable3/acct. Cable+ from the account comes from cable-play `GET /plus` (card
subscription by account email, Cable Points days, gifts such as the Roku Beta Project's 2 months, owner accounts) and is checked at
launch, every 30 minutes, after sign-in and when the Cable+ panel opens; `perksOn()` = a valid code OR the account's Cable+, shown as
"Cable+ active until <date>". Codes work as before. No payment on the Roku: "Get Cable+" shows a QR to /join. Sign out = `/logout`.
The zip is roku-app/cable-roku-4.1.0.zip; roku-app/cable-roku.zip stays on the stable build until Chase confirms 4.1.0.

4.0.4 (2026-12-23): Fixed bottom-left (`bl`) and top-right (`tr`) corner bug placement in `Live.brs` (`bugDraw`) and `scripts/build_roku.py`, so WBtv (ch. 50), WWE TV (ch. 63), and Cable Perks Movie Night (ch. 398) render in the bottom-left corner matching the web app.

4.0.3 (2026-12-22): Marble default look like the web (white marble page, white cards, charcoal type, graphite focus with a cobalt ring), the marble Cable logo, new icons and splash (tools/make_marble.py); Christmas logo removed.

4.0 (2026-12-22) ports the web redesign: bouncing logo intro (Intro.brs), Porcelain look (theme "modern": tools/make_porcelain.py,
Inter + Sora), per-profile accent / greeting / history rows (Home.brs, Store.brs histAdd), favorites first in the guide,
the new On Demand (Odx.brs) and typo-tolerant search (Search.brs + SearchTask over roku/v2/odx, built by
scripts/build_roku_v4.py from search/odx.json). The 3.0 notes below still describe everything else.


A SceneGraph copy of the Cable web app's TV experience (Fire TV / Google TV / phone): the logo intro,
"Who's watching?" profiles, the top bar, Home (hero + live preview + rows), the Guide (chips, half-hour grid,
Catch Up), Live TV (banner, bug, number entry, OK remote panel, Channels list), On Demand (the web's menu tree)
with typed search across the whole catalog, My Stuff, Settings, Donors / Cable Perks and every theme.

Every screen is drawn in code at 1920x1080 from measurements of the web app (positions, sizes, font sizes,
colors). Theme surfaces are 9-patches captured from the web app (images/np/<theme>_<surface>.9.png);
theme colors and fonts are in data/themes.json. Make Your Own tints the generic g_*.9.png shapes
(tools/make_g9.py).

Feeds: roku/v2 (guide.json, ch/<id>.json) and roku/v2/od3 (menus, catalog chunks, search text, Home rows,
Starting Soon), built by scripts/build_roku.py + scripts/build_roku_v3.py. 2.1 reads the same feeds.

Build: `BSC="npx bsc" sh tools/build.sh` (static checks + BrighterScript compile + zip to roku-app/).

| file | what |
|---|---|
| components/MainScene.* | boot, screens, the one Video, key routing, toasts, fetch helpers |
| UI.brs | drawing kit: fonts, theme colors, 9-patch surfaces, buttons, bars |
| Util.brs / Util3.brs | schedule math (port of app.js), Eastern time, formatting, Perks hash, PIN hash |
| Store.brs | registry: profiles, per-profile settings / favorites / DVR / reminders / Wrapped, 2.1 import |
| Data.brs | lineup, channel feeds cache, catalog chunks, meta, menus |
| Modal.brs | dialogs, option sheets, on-screen keyboard, PIN pad, custom panels |
| Intro.brs | logo intro, Who's watching?, Manage / Edit profile, Kids PIN, Welcome back |
| Nav.brs | top bar |
| Home.brs, Guide.brs, Live.brs, Vod.brs, OnDemand.brs, Search.brs, Mine.brs, Settings.brs | screens |
| Perks.brs | Cable Perks codes, Donors panel, own channels, voting, theme picker, Make Your Own |
| Features.brs | reminders, DVR, series recordings, Catch Up, sleep timer, ticker, captions, Geeks, Wrapped, parental controls, Smart Dial, sync |
| SearchTask.* | catalog search off the render thread |
| FeedTask / LaunchTask / RemoteTask / SyncTask | fetcher, YouTube hand-off, phone remote, profile sync |
