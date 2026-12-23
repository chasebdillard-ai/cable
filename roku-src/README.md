# Cable for Roku 4.0.4 (source)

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
