# Show viewership + Viewership dashboard feed (2026-12-31)

Code: `workers/watch/vw.js` (in the watch Worker, deployed by Workers Builds on every push; no new binding/secret/migration).
Store: the existing `OdLog` Durable Object class, instance `"vw"` (SQLite: tables `air`, `seen`, `snap`).

Clients: root `vw.js` (web app `/` and Prism `/preview/`, so Fire TV / Tizen / webOS / Google TV / Xbox wrappers too) and
Roku `roku-src/components/ViewersTask.brs` (5.0.4+). Older Roku builds keep counting only in cable-counts heartbeats.

- `POST /vw/e` (public, text/plain JSON): `{e:"v", d, k, p, c, ...}` at once on tune / program change / On Demand play,
  every 300 s while watching, `{c:""}` when it stops; `{e:"hb"|"bye"|"cv", m}` = the dashboard telemetry viewers.js used
  to broadcast on Supabase Realtime. Answers `{ok, nx}` (seconds until the current airing ends).
- Live airings are resolved server-side from `roku/v2/ch/<id>.json` (ov, then loop math, then epg; 24/7 channels without a
  guide = one airing per ET day). Airing id = channel + scheduled start. Slates are not counted as a show.
- Reach = rows in `seen` (one per device per airing, INSERT OR IGNORE): any amount of watching counts once.
  Per-show unique screens over a range = COUNT(DISTINCT device) over the show's airings. `seen` rows are kept 100 days;
  airing totals (reach, screen-minutes, peak) forever.
- Owner reads (Bearer Cable owner session, checked with cable-accounts /owner/me): `GET /vw/feed?since=`, `/vw/now`,
  `/vw/shows?from&to&kind=all|live|od&q=`, `/vw/airings?from&to&show=&kind=&limit=`, `DELETE /vw/test`. `&test=1` shows
  only synthetic `test-` devices (never mixed into real numbers).
- Dashboard: `/ops-ca0e959243f4/` (Cable owner sign-in), Shows tab = live now + rankings + CSV export.

## TV picture check + remote refresh signal (2026-12-31)
- Prism builds from 2026-12-31 ~2 PM ET (`<meta name="cable-build" content="202612311400">`) load `preview/x/tvcheck.js`.
- **TV picture check**: Fire TV / Google TV / Android TV / Cable Android app screens send one `{e:"pc"}` event per live channel after
  ~10 s of play to `POST /vw/e` (device class, cable-build, app.js ?v=, engine hls.js/native/file, videoWidth x videoHeight, decoded /
  dropped frames, frames moved, audio moved, verdict picture | sound | none). Stored 7 days in the `pc` table of the "vw" store.
  Owner read: `GET /vw/pc?mins=60` (each screen counts once, its latest check). Dashboard Overview card "TV picture check".
  Decoded frames cannot see a picture hidden by compositing (the flat-player part of 6ebf16cf); they do catch "no video decoded".
- **Remote refresh signal**: edit `/tvsignal.json` (repo root) and push. Every tvcheck.js screen reads it every ~5-6 min while
  visible (also while playing). Fields: `id` (new string = new signal, "" = off), `devices` (androidtv | firetv | googletv |
  androidapp | all), optional `build_below` (cable-build number; omitted/0 = only screens whose ?v= files differ from the live page),
  optional `until` (ISO). Matching screens show "Updating…" ~1.5 s, reload, and TVs resume the same channel (tvresume.js). Each screen
  obeys an id once, at most one forced reload per 20 min, never in the first 2 min after opening.
  Builds before 202612311400 do not read it (they still update only when idle).
