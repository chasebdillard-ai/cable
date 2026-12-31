# Cable v5 preview — replacement poster art (2026-12-31)

Rule (Chase): every tile must say exactly what it is. No random video frames, no title-less stills, no old porcelain
"EVENTS ON Cable" tiles.

Output (served from our domain):
- `preview/art/p/<slug>.webp` 400x600, `<slug>.jpg` 400x600 (JPEG fallback), `<slug>-s.jpg` 240x360 (Roku / HD / small)
- `preview/art/b/<slug>.webp` 1280x720 backdrop card, `<slug>-s.jpg` 640x360 (only when flags&1)
- Index: `preview/art.json` key `x`: `"s|<series name>"` or `"m|<title>|<year>"` -> `[slug, flags]`
  flags&1 = titled 16:9 card, flags&2 = the old TVmaze/Wikipedia match was the wrong title (drop its bg/rating/id/wiki page),
  flags&4 = clean art without type `b/<slug>-c.webp` 1280x720 + `-c-s.jpg` 640x360 (hero / detail / featured backgrounds),
  flags&8 = per-episode cards `preview/art/e/<slug>/<episode id>.jpg` 640x360 (logo + title + that episode's date or year,
  e.g. ECW / HEAT WAVE / 1999) for event series with <= 40 episodes whose titles carry dates.
  `x` wins over idx img / art.json s / m. `scripts/preview_art.py` keeps `x` when it rebuilds (it loads and re-saves the file).
- Web: `preview/app.js` `xart()` (WebP when the browser can encode it, else JPEG). Roku 5: `scripts/build_roku_v5.py` `xart()`
  uses `p/<slug>-s.jpg` (posters), `b/<slug>.webp` (wide cards via it['card']), `b/<slug>-c.webp` (hero), and sets
  it['xe'] = base URL of the per-episode cards; files under https://watch.cable-tv.workers.dev/preview/art/ are read from the repo.

Order per title: keep official key art (TVmaze poster, Wikipedia infobox poster, hand-made od/posters) -> official poster
found for the right title/year (TVmaze search, Wikipedia search) -> landscape official art letterboxed into 2:3 without
cropping its title -> designed Prism poster (promotion/network logo from Wikipedia/Wikimedia or repo logos/, title in
Archivo ExtraCondensed Black, year/range from episode titles, blurred still only behind the type).

Pipeline (run from a workspace with the caches; scripts reference /workspace/work/cable-art):
inv.py -> classify.py -> tvmsearch.py/pickoff.py (+ wikichk.py, wikisearch.py) -> logowiki.py/dlsvg.py -> run.py (resumable,
100 s budget per call) -> mkindex.py (writes art.json x) -> sheets.py (before/after contact sheets).
`manifest.json` = what happened to every catalog title (keep / official / letterbox / gen).
