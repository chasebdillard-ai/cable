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
