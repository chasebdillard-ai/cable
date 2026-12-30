// Fantasy Network (Cable+ exclusive fantasy game), a module of the cable-play Durable Object (2026-12-25, Chase asked).
// Members draft a weekly roster of Cable channels + On Demand shows. Points come from REAL Cable audiences, read
// server-side from cable-counts (service binding COUNTS, key = Worker secret COUNTS_KEY = cable-counts RKEY):
//   channels: GET /live/daily?from=D&to=D (per network screen-minutes, unique screens, airings)
//   shows:    GET /od/viewers?from=D&to=D (per viewer, per show minutes and completion; account id when signed in)
// Rules and every number are tunable in fantasy.json on the Cable site (re-read every 5 minutes; defaults in FDEF).
// Scoring is done here only (the app never sends points): per finished ET day, once; leagues finalize once per week.
// Anti-gaming: sub-linear (square-root) scoring, a daily cap per item, per-viewer caps for On Demand (minutes capped per
// viewer per show; signed-out devices count at a lower weight), a spike guard (a day far above the item's own recent
// median is capped at a multiple of it until the owner clears it), and a member's own viewing never scores for them
// (own On Demand account is removed; own live minutes reported by the app on rostered channels are subtracted).
// After Dark / adult titles are never in the pool. Touch points in worker.js: import, fantasyInit(this) in the
// constructor, one route line in fetch(). Everything else lives in this file (tables are all prefixed fn_).

import { useItem } from "./points.js"; // Points Shop: extra free-agent swaps
const SITE = "https://watch.cable-tv.workers.dev";
const DAY = 86400000;
export const FDEF = {
  season: { name: "Season 1", start: "2026-12-28", weeks: 12 },
  roster: { channels: 5, shows: 3, cap: 100, captain_mult: 1.5, swaps_per_week: 2 },
  salary: { min: 4, max: 30, window_days: 7 }, // salary = min + (max - min) x (item's 7-day average / best average in the pool)
  pool: { channels: 150, shows: 150 },
  live: { watch_mult: 1.5, reach_mult: 0.5, reach_cap: 1000, rank_bonus: [10, 6, 6, 3, 3, 3, 3, 3, 3, 3], rank_bonus_to25: 1,
    prime_start: 20, prime_end: 23, prime_bonus: 5, premiere_bonus: 15, premiere_min_reach: 10,
    premiere_auto: "\\b(premiere|season finale|series finale)\\b", day_cap: 60 },
  od: { watch_mult: 4, viewer_mult: 3, min_cap: 120, anon_weight: 0.5, complete_bonus: 1, complete_cap: 10, rank_bonus: [8, 4, 4, 4, 4], day_cap: 60 },
  guard: { spike_x: 3, spike_min_extra: 600, history_days: 4 },
  rewards: { lineup: 10, win: 40, tie: 15, league_high: 25, global_top10: 100, global_1: 250, champion: 500, week_cap: 400 },
  draft: { clocks: [90, 3600, 28800], max_league: 12 },
  exclude: { channels: ["afterdark"], shows: ["After Dark"] },
  premieres: [], // owner-listed premiere airings: {ch, from (ms), to (ms), label}
};

// ---------- small helpers (kept local so worker.js needs no exports) ----------
const etF = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const etHF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" });
export const etDay = (ms) => etF.format(new Date(ms));
const etHour = (ms) => +etHF.format(new Date(ms)) % 24;
export function dayAdd(d, n) { const p = d.split("-"); return new Date(Date.UTC(+p[0], p[1] - 1, +p[2] + n, 12)).toISOString().slice(0, 10); }
export function dow(d) { const p = d.split("-"); return new Date(Date.UTC(+p[0], p[1] - 1, +p[2], 12)).getUTCDay(); }
export const weekOf = (d) => dayAdd(d, -((dow(d) + 6) % 7));
export function etMidnight(d) { const p = d.split("-"); for (const off of [5, 4]) { const t = Date.UTC(+p[0], p[1] - 1, +p[2], off); if (etDay(t) === d && etDay(t - 60000) !== d) return t; } return Date.UTC(+p[0], p[1] - 1, +p[2], 5); }
const daysBetween = (a, b) => Math.round((Date.UTC(...b.split("-").map((x, i) => i === 1 ? x - 1 : +x)) - Date.UTC(...a.split("-").map((x, i) => i === 1 ? x - 1 : +x))) / DAY);
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const r1 = (x) => Math.round(x * 10) / 10;
const cors = (origin) => (origin && (origin === SITE || origin === "https://chasebdillard-ai.github.io" || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)))
  ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : { "Vary": "Origin" };
const J = (o, st, origin, cache) => new Response(JSON.stringify(o), { status: st || 200, headers: { "Content-Type": "application/json", "Cache-Control": cache || "no-store", ...cors(origin) } });
const E = (st, code, msg, origin) => J({ code: st, error_code: code, msg }, st, origin);
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
function rcode() { const b = crypto.getRandomValues(new Uint8Array(6)); let s = ""; for (let i = 0; i < 6; i++) s += LETTERS[b[i] % LETTERS.length]; return s; }
function shuffle(a) { const b = crypto.getRandomValues(new Uint32Array(a.length)); for (let i = a.length - 1; i > 0; i--) { const j = b[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// public name: a display name, or (when the account never set one) a masked email local part. Never an email.
export function pubName(name, email) {
  const loc = String(email || "").split("@")[0];
  if (name && name !== loc.slice(0, 40) && !/@/.test(name)) return clean(name, 30);
  return (loc.slice(0, 2) || "Vi") + "\u2022\u2022\u2022";
}

// ---------- pure scoring (unit-tested in scripts/test_fantasy.mjs) ----------
// raw live: {m (screen-minutes, guarded), r (unique screens, guarded), rank, prime (1 = prime-time winner), prem (label|"")}
export function scoreLive(raw, L) {
  const m = Math.max(0, +raw.m || 0), r = Math.max(0, Math.min(+raw.r || 0, L.reach_cap));
  const b = { watch: r1(L.watch_mult * Math.sqrt(m / 60)), reach: r1(L.reach_mult * Math.sqrt(r)), rank: 0, prime: 0, premiere: 0 };
  if (m > 0 && raw.rank >= 1) b.rank = raw.rank <= L.rank_bonus.length ? +L.rank_bonus[raw.rank - 1] || 0 : raw.rank <= 25 ? L.rank_bonus_to25 : 0;
  if (raw.prime) b.prime = L.prime_bonus;
  if (raw.prem) b.premiere = L.premiere_bonus;
  const tot = b.watch + b.reach + b.rank + b.prime + b.premiere;
  return { pts: r1(Math.min(L.day_cap, tot)), b, capped: tot > L.day_cap };
}
// raw od: {m (capped weighted viewer-minutes, guarded), v (weighted unique viewers), c (weighted completions), rank}
export function scoreOd(raw, O) {
  const m = Math.max(0, +raw.m || 0), v = Math.max(0, +raw.v || 0), c = Math.max(0, +raw.c || 0);
  const b = { watch: r1(O.watch_mult * Math.sqrt(m / 60)), viewers: r1(O.viewer_mult * Math.sqrt(v)), complete: r1(Math.min(O.complete_cap, O.complete_bonus * c)), rank: 0 };
  if (m > 0 && raw.rank >= 1 && raw.rank <= O.rank_bonus.length) b.rank = +O.rank_bonus[raw.rank - 1] || 0;
  const tot = b.watch + b.viewers + b.complete + b.rank;
  return { pts: r1(Math.min(O.day_cap, tot)), b, capped: tot > O.day_cap };
}
// spike guard: value vs the item's own recent history (needs `need` days); returns [value to score, flagged]
export function guard(val, hist, G) {
  if (!hist || hist.length < G.history_days) return [val, false];
  const md = median(hist), lim = G.spike_x * md;
  if (val > lim && val > md + G.spike_min_extra) return [Math.round(lim), true];
  return [val, false];
}
export function salaryOf(avg, S, top) { return Math.max(S.min, Math.min(S.max, Math.round(S.min + (S.max - S.min) * (top > 0 ? Math.max(0, +avg || 0) / top : 0)))); }
// On Demand titles group by show: "Chappelle's Show S1 E2: ..." -> "Chappelle's Show"
export function showKey(name) { return clean(String(name || "").replace(/\s+S\d{1,2}\s*E\d{1,3}\b.*$/i, "").replace(/\s+-\s+S\d{1,2}\s*E?\d{1,3}\b.*$/i, ""), 120); }
// round-robin pairs (circle method) for a list of uids in week index r; odd -> one bye (paired with null)
export function pairs(list, r) {
  const a = [...list]; if (a.length < 2) return a.length ? [[a[0], null]] : [];
  if (a.length % 2) a.push(null);
  const n = a.length, fixed = a[0], rest = a.slice(1), k = ((r % (n - 1)) + (n - 1)) % (n - 1);
  const rot = rest.slice(rest.length - k).concat(rest.slice(0, rest.length - k)), row = [fixed].concat(rot), out = [];
  for (let i = 0; i < n / 2; i++) out.push([row[i], row[n - 1 - i]]);
  return out.map((p) => (p[0] == null ? [p[1], null] : p));
}
// snake draft: whose turn is pick #i (0-based) for an order of n
export function snakeTurn(order, i) { const n = order.length, rd = Math.floor(i / n), j = i % n; return order[rd % 2 ? n - 1 - j : j]; }
// does a lineup fit the roster rules? items [{k:'c'|'s', id}], pool map key->{sal}
export function checkLineup(items, R, poolMap, capOn) {
  const nc = items.filter((x) => x.k === "c").length, ns = items.filter((x) => x.k === "s").length;
  if (nc !== R.channels || ns !== R.shows) return "Pick " + R.channels + " channels and " + R.shows + " shows.";
  const keys = new Set(items.map((x) => x.k + ":" + x.id)); if (keys.size !== items.length) return "Each pick can only be on your roster once.";
  let sal = 0;
  for (const x of items) { const p = poolMap[x.k + ":" + x.id]; if (!p) return "\u201c" + x.id + "\u201d isn\u2019t in this week\u2019s pool."; sal += p.sal; }
  if (capOn && sal > R.cap) return "That lineup costs " + sal + ", over the " + R.cap + " salary cap.";
  return "";
}

// ---------- tables ----------
export function fantasyInit(P) {
  const x = (q) => P.sql.exec(q);
  x(`CREATE TABLE IF NOT EXISTS fn_raw (day TEXT, k TEXT, id TEXT, name TEXT, data TEXT, pts REAL, brk TEXT, PRIMARY KEY (day, k, id))`);
  x(`CREATE TABLE IF NOT EXISTS fn_days (day TEXT PRIMARY KEY, at INTEGER, live INTEGER, od INTEGER, note TEXT)`);
  x(`CREATE TABLE IF NOT EXISTS fn_members (uid TEXT PRIMARY KEY, name TEXT, t INTEGER, test INTEGER DEFAULT 0)`);
  x(`CREATE TABLE IF NOT EXISTS fn_lineup (uid TEXT, week TEXT, items TEXT, cap TEXT, sal INTEGER, from_day TEXT, saved INTEGER, PRIMARY KEY (uid, week))`);
  x(`CREATE TABLE IF NOT EXISTS fn_own (uid TEXT, day TEXT, ch TEXT, min INTEGER, last INTEGER, PRIMARY KEY (uid, day, ch))`);
  x(`CREATE TABLE IF NOT EXISTS fn_leagues (code TEXT PRIMARY KEY, name TEXT, owner TEXT, mode TEXT, size INTEGER, first_week TEXT, draft TEXT, created INTEGER)`);
  x(`CREATE TABLE IF NOT EXISTS fn_lmembers (code TEXT, uid TEXT, t INTEGER, PRIMARY KEY (code, uid))`);
  x(`CREATE TABLE IF NOT EXISTS fn_droster (code TEXT, uid TEXT, k TEXT, id TEXT, name TEXT, from_day TEXT, to_day TEXT DEFAULT '', t INTEGER)`);
  x(`CREATE INDEX IF NOT EXISTS fn_droster_c ON fn_droster(code, uid)`);
  x(`CREATE TABLE IF NOT EXISTS fn_dcap (code TEXT, uid TEXT, week TEXT, item TEXT, PRIMARY KEY (code, uid, week))`);
  x(`CREATE TABLE IF NOT EXISTS fn_res (code TEXT, week TEXT, uid TEXT, pts REAL, opp TEXT, opp_pts REAL, res TEXT, PRIMARY KEY (code, week, uid))`);
  x(`CREATE TABLE IF NOT EXISTS fn_trophies (uid TEXT, kind TEXT, ref TEXT, label TEXT, t INTEGER, PRIMARY KEY (uid, kind, ref))`);
  x(`CREATE TABLE IF NOT EXISTS fn_flags (day TEXT, k TEXT, id TEXT, cleared INTEGER DEFAULT 0, PRIMARY KEY (day, k, id))`);
}

// ---------- the module (one instance per Play object) ----------
class Fantasy {
  constructor(P) { this.P = P; this.cfgC = null; this.busy = new Map(); this.todayC = null; }
  get env() { return this.P.env; }
  one(q, ...a) { return this.P.one(q, ...a); }
  all(q, ...a) { return this.P.all(q, ...a); }
  run(q, ...a) { return this.P.sql.exec(q, ...a); }
  now(req) { // QA worker only: a test clock (header, or ?_now= for the app under test)
    if (this.env.FANTASY_QA === "1" && req) { const t = +req.headers.get("X-Fantasy-Now") || +new URL(req.url).searchParams.get("_now"); if (t > 1.7e12) return t; }
    return Date.now();
  }

  async cfg() {
    const now = Date.now();
    if (this.cfgC && now - this.cfgC.t < 300000) return this.cfgC.v;
    let j = null;
    try { const r = await fetch(SITE + "/fantasy.json?" + Math.floor(now / 300000), { cf: { cacheTtl: 60 } }); if (r.ok) j = await r.json(); } catch (e) {}
    const v = JSON.parse(JSON.stringify(FDEF));
    if (j && typeof j === "object") {
      for (const sec of ["season", "roster", "salary", "pool", "live", "od", "guard", "rewards", "draft"]) {
        if (!j[sec] || typeof j[sec] !== "object") continue;
        for (const k in v[sec]) {
          const nv = j[sec][k]; if (nv == null) continue;
          if (Array.isArray(v[sec][k])) { if (Array.isArray(nv)) v[sec][k] = nv.map(Number).filter((n) => Number.isFinite(n) && n >= 0).slice(0, 25); }
          else if (typeof v[sec][k] === "number") { if (Number.isFinite(+nv) && +nv >= 0) v[sec][k] = +nv; }
          else v[sec][k] = clean(nv, 200);
        }
      }
      if (j.exclude) { for (const k of ["channels", "shows"]) if (Array.isArray(j.exclude[k])) v.exclude[k] = [...new Set(FDEF.exclude[k].concat(j.exclude[k].map((s) => clean(s, 120))))]; }
      if (Array.isArray(j.premieres)) v.premieres = j.premieres.filter((p) => p && p.ch && +p.from && +p.to).slice(0, 200).map((p) => ({ ch: clean(p.ch, 40), from: +p.from, to: +p.to, label: clean(p.label || "Premiere", 80) }));
    }
    v.roster.channels = Math.max(1, Math.min(8, Math.round(v.roster.channels))); v.roster.shows = Math.max(0, Math.min(6, Math.round(v.roster.shows)));
    v.rewards.week_cap = Math.min(v.rewards.week_cap, 1000); // Cable Points: 1,000 = 7 days of Cable+; never more than that a week
    this.cfgC = { t: now, v }; return v;
  }
  excl(c, k, id, name) {
    if (k === "c") return c.exclude.channels.includes(id) || /after\s*dark/i.test(name || "");
    return c.exclude.shows.some((s) => s.toLowerCase() === String(id).toLowerCase()) || /after\s*dark/i.test(id);
  }

  // ---------- reading cable-counts ----------
  async counts(path) {
    if (!this.env.COUNTS || !this.env.COUNTS_KEY) throw new Error("counts_unbound");
    const r = await this.env.COUNTS.fetch("https://cable-counts" + path + (path.includes("?") ? "&" : "?") + "k=" + encodeURIComponent(this.env.COUNTS_KEY));
    if (!r.ok) throw new Error("counts_" + r.status);
    return r.json();
  }
  // a finished ET day -> raw metrics + scores for every channel and show (once; owner can redo)
  async scoreDay(day, force) {
    if (!force && this.one("SELECT day FROM fn_days WHERE day=?", day)) return true;
    if (this.busy.has(day)) return this.busy.get(day);
    const p = this._scoreDay(day, force).finally(() => this.busy.delete(day));
    this.busy.set(day, p); return p;
  }
  async _scoreDay(day, force) {
    const c = await this.cfg();
    let live = null, od = null;
    const qa = this.env.FANTASY_QA === "1" ? this.P.kvGet("fnqa:" + day, null) : null;
    if (qa) { live = qa.live || null; od = qa.od || null; }
    else {
      const rk = "fn:retry:" + day, rt = this.P.kvGet(rk, 0);
      if (!force && rt > Date.now()) return false;
      try { const j = await this.counts("/live/daily?from=" + day + "&to=" + day); live = (j.days || [])[0] || null; } catch (e) { live = null; }
      try { od = await this.counts("/od/viewers?from=" + day + "&to=" + day + "&limit=2000"); } catch (e) { od = null; }
      if (!live || !od) { this.P.kvSet(rk, Date.now() + 600000); return false; } // both or neither (retried in 10 min)
    }
    const rows = this.compute(day, c, live, od);
    // write in one go (no awaits below): replace the day
    this.run("DELETE FROM fn_raw WHERE day=?", day);
    for (const r of rows) this.run("INSERT INTO fn_raw (day,k,id,name,data,pts,brk) VALUES (?,?,?,?,?,?,?)", day, r.k, r.id, r.name, JSON.stringify(r.raw), r.s.pts, JSON.stringify(r.s.b));
    for (const r of rows) if (r.raw.flag) this.run("INSERT OR IGNORE INTO fn_flags (day,k,id) VALUES (?,?,?)", day, r.k, r.id);
    this.run("INSERT INTO fn_days (day,at,live,od,note) VALUES (?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET at=excluded.at, live=excluded.live, od=excluded.od, note=excluded.note",
      day, Date.now(), live ? 1 : 0, od ? 1 : 0, od && od.viewers_total > (od.viewers || []).length ? "od_truncated" : "");
    this.run("DELETE FROM fn_raw WHERE day < ?", dayAdd(day, -150));
    return true;
  }
  hist(k, id, day, field, n) {
    return this.all("SELECT data FROM fn_raw WHERE k=? AND id=? AND day<? AND day>=? ORDER BY day DESC", k, id, day, dayAdd(day, -n)).map((r) => { try { return +JSON.parse(r.data)[field] || 0; } catch (e) { return 0; } });
  }
  compute(day, c, live, od) {
    const out = [], L = c.live, O = c.od, G = c.guard, cleared = new Set(this.all("SELECT k||':'||id AS x FROM fn_flags WHERE day=? AND cleared=1", day).map((r) => r.x));
    const members = new Set(this.all("SELECT uid FROM fn_members").map((r) => r.uid));
    // channels
    if (live) {
      const prime = {}, prem = {}, re = (() => { try { return L.premiere_auto ? new RegExp(L.premiere_auto, "i") : null; } catch (e) { return null; } })();
      for (const a of live.airings || []) {
        if (!a || !a.ch) continue;
        const h = etHour(+a.air_start || 0);
        if (h >= L.prime_start && h < L.prime_end) prime[a.ch] = (prime[a.ch] || 0) + (+a.minutes || 0);
        const owner = c.premieres.find((p) => p.ch === a.ch && +a.air_start >= p.from && +a.air_start < p.to);
        if ((owner || (re && re.test(a.program || ""))) && (+a.reach || 0) >= L.premiere_min_reach && !prem[a.ch]) prem[a.ch] = owner ? owner.label : clean(a.program, 80);
      }
      const ch = [];
      for (const n of live.networks || []) {
        if (!n || !n.ch || this.excl(c, "c", n.ch, n.network)) continue;
        const free = cleared.has("c:" + n.ch);
        const [m, f1] = free ? [+n.minutes || 0, false] : guard(+n.minutes || 0, this.hist("c", n.ch, day, "m0", 7), G);
        const [r, f2] = free ? [+n.reach || 0, false] : guard(+n.reach || 0, this.hist("c", n.ch, day, "r0", 7), { ...G, spike_min_extra: 50 });
        ch.push({ id: n.ch, name: clean(n.network, 60), num: clean(n.num, 6), raw: { m0: +n.minutes || 0, r0: +n.reach || 0, m, r, flag: f1 || f2 ? 1 : 0, pm: prime[n.ch] || 0, prem: prem[n.ch] || "" } });
      }
      ch.sort((x, y) => y.raw.m - x.raw.m).forEach((x, i) => { x.raw.rank = i + 1; });
      const pw = ch.filter((x) => !x.raw.flag).sort((x, y) => y.raw.pm - x.raw.pm)[0];
      if (pw && pw.raw.pm > 0) pw.raw.prime = 1;
      for (const x of ch) out.push({ k: "c", id: x.id, name: x.name + (x.num ? " \u00b7 " + x.num : ""), raw: x.raw, s: scoreLive(x.raw, L) });
    }
    // shows (On Demand): per viewer caps; own accounts kept aside so members never score their own viewing
    if (od) {
      const S = {};
      for (const v of od.viewers || []) {
        const w = v.signed_in && v.account_id ? 1 : O.anon_weight, uid = v.account_id ? String(v.account_id).toLowerCase() : "";
        const rep = this.env.FANTASY_QA === "1" ? Math.max(1, Math.min(500, Math.round(+v.x || 1))) : 1; // QA mock days: one row = x viewers
        const per = {}; // this viewer, per show (episodes of one show grouped)
        for (const s of v.shows || []) {
          const name = showKey(s.show); if (!name || this.excl(c, "s", name) || this.excl(c, "s", clean(s.show, 120))) continue;
          const x = per[name] || (per[name] = { m: 0, comp: 0 });
          x.m += +s.min || 0; if ((s.episodes || []).some((e) => +e.completion >= 0.9)) x.comp = 1;
        }
        for (const name in per) {
          const m = Math.min(per[name].m, O.min_cap) * w, comp = per[name].comp * w; // capped per viewer per show per day
          const a = S[name] || (S[name] = { m: 0, v: 0, c: 0, own: {} });
          a.m += m * rep; a.v += w * rep; a.c += comp * rep;
          if (uid && members.has(uid)) { const o = a.own[uid] || (a.own[uid] = [0, 0, 0]); o[0] += m; o[1] += w; o[2] += comp; }
        }
      }
      const sh = Object.keys(S).map((name) => {
        const a = S[name], free = cleared.has("s:" + name);
        const [m, f] = free ? [a.m, false] : guard(a.m, this.hist("s", name, day, "m0", 7), { ...G, spike_min_extra: 240 });
        return { id: name, raw: { m0: r1(a.m), m: r1(m), v: r1(a.v), c: r1(a.c), flag: f ? 1 : 0, own: a.own } };
      });
      sh.sort((x, y) => y.raw.m - x.raw.m).forEach((x, i) => { x.raw.rank = i + 1; });
      for (const x of sh) out.push({ k: "s", id: x.id, name: x.id, raw: x.raw, s: scoreOd(x.raw, O) });
    }
    return out;
  }
  // a member's own viewing removed from one item-day -> points for that member
  ownPts(row, uid, c) {
    if (!row) return { pts: 0, b: null };
    let raw; try { raw = JSON.parse(row.data); } catch (e) { return { pts: +row.pts || 0, b: null }; }
    if (row.k === "s") {
      const o = raw.own && raw.own[uid]; if (!o) return { pts: +row.pts, b: JSON.parse(row.brk || "{}") };
      return scoreOd({ ...raw, m: Math.max(0, raw.m - o[0]), v: Math.max(0, raw.v - o[1]), c: Math.max(0, raw.c - o[2]) }, c.od);
    }
    const own = this.one("SELECT min FROM fn_own WHERE uid=? AND day=? AND ch=?", uid, row.day, row.id);
    if (!own || !own.min) return { pts: +row.pts, b: JSON.parse(row.brk || "{}") };
    return scoreLive({ ...raw, m: Math.max(0, raw.m - own.min), r: Math.max(0, raw.r - 1) }, c.live);
  }
  // make sure every finished day in [from, to] is scored (bounded work per request)
  async ensure(from, to, max) {
    let n = 0;
    for (let d = from; d <= to && n < (max || 9); d = dayAdd(d, 1)) {
      if (this.one("SELECT day FROM fn_days WHERE day=?", d)) continue;
      n++; await this.scoreDay(d);
    }
  }

  // ---------- weeks / pool ----------
  // the week a lineup saved now goes to: the current week if the member has none yet (late entry, scores from tomorrow),
  // else the next week. Before the season starts: the first week.
  weeks(c, now) {
    const today = etDay(now), cur = weekOf(today), start = weekOf(c.season.start);
    const first = cur < start ? start : cur;
    const idx = Math.floor(daysBetween(start, first) / 7);
    return { today, cur, first, start, idx, season: Math.floor(Math.max(0, idx) / Math.max(1, c.season.weeks)) + 1, wk: (Math.max(0, idx) % Math.max(1, c.season.weeks)) + 1, preseason: cur < start };
  }
  async pool(now) {
    const c = await this.cfg(), today = etDay(now), key = "fn:pool:" + today, P = this.P.kvGet(key, null);
    if (P && P.v === 2) return P;
    const W = c.salary.window_days, from = dayAdd(today, -W), to = dayAdd(today, -1);
    await this.ensure(from, to, W + 1);
    const rows = this.all("SELECT k, id, name, day, pts FROM fn_raw WHERE day>=? AND day<=?", from, to), M = {};
    for (const r of rows) { const a = M[r.k + ":" + r.id] || (M[r.k + ":" + r.id] = { k: r.k, id: r.id, name: r.name, sum: 0, days: 0, last: 0, lastDay: "" }); a.sum += r.pts; a.days++; if (r.day > a.lastDay) { a.lastDay = r.day; a.last = r.pts; a.name = r.name; } }
    const keep = Object.values(M).filter((a) => !this.excl(c, a.k, a.id, a.name)), top = Math.max(0, ...keep.map((a) => a.sum / W));
    const list = keep.map((a) => ({ k: a.k, id: a.id, name: a.name, avg: r1(a.sum / W), last: r1(a.last), sal: salaryOf(a.sum / W, c.salary, top) }));
    const ch = list.filter((x) => x.k === "c").sort((x, y) => y.avg - x.avg).slice(0, c.pool.channels);
    const sh = list.filter((x) => x.k === "s" && x.avg > 0).sort((x, y) => y.avg - x.avg).slice(0, c.pool.shows);
    const scored = this.one("SELECT COUNT(*) n FROM fn_days WHERE day>=? AND day<=?", from, to).n;
    const out = { v: 2, day: today, from, to, scored_days: scored, channels: ch, shows: sh, cap: c.roster.cap };
    if (scored >= W) { this.P.kvSet(key, out); this.run("DELETE FROM kv WHERE k LIKE 'fn:pool:%' AND k < ?", "fn:pool:" + dayAdd(today, -3)); }
    return out;
  }
  poolMap(pool) { const m = {}; for (const x of pool.channels.concat(pool.shows)) m[x.k + ":" + x.id] = x; return m; }

  // ---------- member scores ----------
  // the items a member fields on `day` in a league context (code '' = salary lineup / global)
  fielded(uid, day, lg) {
    if (lg && lg.mode === "draft") {
      const rs = this.all("SELECT k, id, name FROM fn_droster WHERE code=? AND uid=? AND from_day<=? AND (to_day='' OR to_day>?)", lg.code, uid, day, day);
      const cp = this.one("SELECT item FROM fn_dcap WHERE code=? AND uid=? AND week=?", lg.code, uid, weekOf(day));
      return { items: rs, cap: cp ? cp.item : "" };
    }
    const l = this.one("SELECT items, cap, from_day FROM fn_lineup WHERE uid=? AND week=?", uid, weekOf(day));
    if (!l || l.from_day > day) return { items: [], cap: "" };
    let items = []; try { items = JSON.parse(l.items); } catch (e) {}
    return { items, cap: l.cap || "" };
  }
  // week total for a member (finished days only), with per-item breakdown
  weekScore(uid, week, lg, c, upto) {
    const last = upto < dayAdd(week, 6) ? upto : dayAdd(week, 6), per = {}; let tot = 0;
    for (let d = week; d <= last; d = dayAdd(d, 1)) {
      const f = this.fielded(uid, d, lg);
      for (const it of f.items) {
        const key = it.k + ":" + it.id, row = this.one("SELECT * FROM fn_raw WHERE day=? AND k=? AND id=?", d, it.k, it.id);
        const sc = this.ownPts(row, uid, c), mult = f.cap === key ? c.roster.captain_mult : 1, pts = r1((sc.pts || 0) * mult);
        const a = per[key] || (per[key] = { k: it.k, id: it.id, name: it.name || (row && row.name) || it.id, pts: 0, days: [] });
        a.pts = r1(a.pts + pts); a.days.push({ d, pts, cap: mult > 1 ? 1 : 0, flag: row && /"flag":1/.test(row.data) ? 1 : 0 });
        tot += pts;
      }
    }
    return { pts: r1(tot), items: Object.values(per) };
  }
  async today(c, now) { // provisional points for today so far (refreshed at most every 15 minutes, not final)
    const d = etDay(now);
    if (this.todayC && this.todayC.d === d && now - this.todayC.t < 900000) return this.todayC;
    if (this.todayB) return this.todayC || { d, t: now, m: {} };
    this.todayB = 1;
    try {
      let live = null, od = null;
      const qa = this.env.FANTASY_QA === "1" ? this.P.kvGet("fnqa:" + d, null) : null;
      if (qa) { live = qa.live; od = qa.od; }
      else {
        try { const j = await this.counts("/live/daily?from=" + d + "&to=" + d); live = (j.days || [])[0] || null; } catch (e) {}
        try { od = await this.counts("/od/viewers?from=" + d + "&to=" + d + "&limit=2000"); } catch (e) {}
      }
      const m = {}; for (const r of this.compute(d, c, live, od)) m[r.k + ":" + r.id] = r.s.pts;
      this.todayC = { d, t: now, m };
    } finally { this.todayB = 0; }
    return this.todayC;
  }
  member(u) { this.run("INSERT INTO fn_members (uid,name,t,test) VALUES (?,?,?,?) ON CONFLICT(uid) DO UPDATE SET name=excluded.name", u.id, pubName(u.name, u.email), Date.now(), /^test-/.test(u.email || "") ? 1 : 0); }
  nameOf(uid) { const r = this.one("SELECT name FROM fn_members WHERE uid=?", uid); return r ? r.name : "Viewer"; }
  league(code) { return this.one("SELECT * FROM fn_leagues WHERE code=?", code); }
  members(code, before) { return this.all("SELECT uid, t FROM fn_lmembers WHERE code=? AND t<? ORDER BY t, uid", code, before || 9e15).map((r) => r.uid); }

  // ---------- weekly finalize (Cable Points + trophies; once per week) ----------
  async finalize(week, now, force) {
    const c = await this.cfg(), end = dayAdd(week, 6);
    if (etDay(now) <= end) return { ok: false, why: "week_open" };
    if (this.P.kvGet("fn:final:" + week, null) && !force) return { ok: true, already: true };
    await this.ensure(week, end, 7);
    const scored = this.one("SELECT COUNT(*) n FROM fn_days WHERE day>=? AND day<=?", week, end).n;
    if (scored < 7) return { ok: false, why: "days_missing", scored };
    const rw = c.rewards, give = [], troph = [], startMs = etMidnight(week);
    // global (salary lineups)
    const lus = this.all("SELECT uid FROM fn_lineup WHERE week=? AND from_day<=?", week, end).map((r) => r.uid);
    const glob = lus.map((uid) => ({ uid, pts: this.weekScore(uid, week, null, c, end).pts })).sort((a, b) => b.pts - a.pts);
    glob.forEach((g, i) => {
      give.push([g.uid, rw.lineup, "fn:" + week + ":lineup", "Fantasy Network \u00b7 played week of " + week]);
      if (i === 0 && g.pts > 0) { give.push([g.uid, rw.global_1, "fn:" + week + ":g1", "Fantasy Network \u00b7 #1 in the Global League"]); troph.push([g.uid, "global1", week, "#1 Global \u00b7 week of " + week]); }
      else if (i < 10 && g.pts > 0) { give.push([g.uid, rw.global_top10, "fn:" + week + ":g10", "Fantasy Network \u00b7 Global top 10"]); troph.push([g.uid, "top10", week, "Global top 10 \u00b7 week of " + week]); }
    });
    this.run("DELETE FROM fn_res WHERE code='GLOBAL' AND week=?", week);
    glob.forEach((g, i) => this.run("INSERT INTO fn_res (code,week,uid,pts,opp,opp_pts,res) VALUES ('GLOBAL',?,?,?,?,0,?)", week, g.uid, g.pts, String(i + 1), ""));
    // private leagues: head-to-head
    for (const lg of this.all("SELECT * FROM fn_leagues WHERE first_week<=?", week)) {
      if (lg.mode === "draft" && !this.draftDone(lg)) continue;
      const ms = this.members(lg.code, startMs); if (ms.length < 2) continue;
      const r = Math.floor(daysBetween(lg.first_week, week) / 7), sc = {};
      for (const uid of ms) sc[uid] = this.weekScore(uid, week, lg, c, end).pts;
      this.run("DELETE FROM fn_res WHERE code=? AND week=?", lg.code, week);
      for (const [a, b] of pairs(ms, r)) {
        if (!b) { this.run("INSERT INTO fn_res (code,week,uid,pts,opp,opp_pts,res) VALUES (?,?,?,?,'',0,'bye')", lg.code, week, a, sc[a]); continue; }
        const ra = sc[a] > sc[b] ? "W" : sc[a] < sc[b] ? "L" : "T", rb = ra === "W" ? "L" : ra === "L" ? "W" : "T";
        this.run("INSERT INTO fn_res (code,week,uid,pts,opp,opp_pts,res) VALUES (?,?,?,?,?,?,?)", lg.code, week, a, sc[a], b, sc[b], ra);
        this.run("INSERT INTO fn_res (code,week,uid,pts,opp,opp_pts,res) VALUES (?,?,?,?,?,?,?)", lg.code, week, b, sc[b], a, sc[a], rb);
        for (const [uid, res] of [[a, ra], [b, rb]]) {
          if (res === "W") { give.push([uid, rw.win, "fn:" + week + ":w:" + lg.code, "Fantasy Network \u00b7 won your matchup in " + lg.name]); troph.push([uid, "win", week + ":" + lg.code, "Matchup win \u00b7 " + lg.name]); }
          if (res === "T") give.push([uid, rw.tie, "fn:" + week + ":t:" + lg.code, "Fantasy Network \u00b7 tied in " + lg.name]);
        }
      }
      const hi = ms.slice().sort((x, y) => sc[y] - sc[x])[0];
      if (hi && sc[hi] > 0) give.push([hi, rw.league_high, "fn:" + week + ":hi:" + lg.code, "Fantasy Network \u00b7 high score in " + lg.name]);
      // last week of a season: champion = best record (wins, then ties, then points for) over the season's weeks
      const wk = this.weeks(c, startMs);
      if (!wk.preseason && wk.wk === c.season.weeks) {
        const sFrom = dayAdd(week, -7 * (c.season.weeks - 1)), st = this.standings(lg.code, sFrom, week);
        if (st.length && st[0].w + st[0].t > 0) { give.push([st[0].uid, rw.champion, "fn:" + week + ":champ:" + lg.code, "Fantasy Network \u00b7 " + lg.name + " champion"]); troph.push([st[0].uid, "champ", week + ":" + lg.code, "Champion \u00b7 " + lg.name]); }
      }
    }
    // Cable Points: each award once (ledger ref), capped per account per week
    const got = {};
    for (const [uid, d, ref, note] of give) {
      if (!d) continue;
      const champ = ref.includes(":champ:"); // the season title is outside the weekly cap
      const already = this.one("SELECT COALESCE(SUM(d),0) s FROM ledger WHERE uid=? AND k='fantasy' AND ref LIKE ? AND ref NOT LIKE '%:champ:%'", uid, "fn:" + week + ":%").s + (got[uid] || 0);
      const room = Math.max(0, c.rewards.week_cap - already), add = champ ? d : Math.min(d, room);
      if (!add) continue;
      if (!this.one("SELECT uid FROM users WHERE uid=?", uid)) this.run("INSERT OR IGNORE INTO users (uid,name,email,created) VALUES (?,?,?,?)", uid, this.nameOf(uid), "", Date.now());
      if (this.P.give(uid, add, "fantasy", ref, note) && !champ) got[uid] = (got[uid] || 0) + add;
    }
    for (const [uid, kind, ref, label] of troph) this.run("INSERT OR IGNORE INTO fn_trophies (uid,kind,ref,label,t) VALUES (?,?,?,?,?)", uid, kind, ref, label, Date.now());
    const sum = { week, players: glob.length, at: Date.now(), points_given: Object.values(got).reduce((a, x) => a + x, 0), top: glob.slice(0, 3).map((g) => ({ name: this.nameOf(g.uid), pts: g.pts })) };
    this.P.kvSet("fn:final:" + week, sum);
    return { ok: true, ...sum };
  }
  async finalizeDue(now) { // every finished week since the season started (lazy, bounded)
    const c = await this.cfg(), last = dayAdd(weekOf(etDay(now)), -7);
    let w = weekOf(c.season.start), n = 0;
    for (; w <= last && n < 2; w = dayAdd(w, 7)) { if (this.P.kvGet("fn:final:" + w, null)) continue; if (!this.one("SELECT uid FROM fn_lineup WHERE week=? LIMIT 1", w) && !this.one("SELECT code FROM fn_leagues WHERE first_week<=? LIMIT 1", w)) { continue; } n++; await this.finalize(w, now); }
  }
  standings(code, from, to) {
    const rows = this.all("SELECT uid, res, pts FROM fn_res WHERE code=? AND week>=? AND week<=?", code, from, to), S = {};
    for (const r of rows) { const a = S[r.uid] || (S[r.uid] = { uid: r.uid, w: 0, l: 0, t: 0, pf: 0 }); if (r.res === "W") a.w++; else if (r.res === "L") a.l++; else if (r.res === "T") a.t++; a.pf = r1(a.pf + r.pts); }
    for (const uid of this.members(code)) if (!S[uid]) S[uid] = { uid, w: 0, l: 0, t: 0, pf: 0 };
    return Object.values(S).sort((a, b) => b.w - a.w || b.t - a.t || b.pf - a.pf).map((a, i) => ({ ...a, rank: i + 1, name: this.nameOf(a.uid) }));
  }

  // ---------- snake draft ----------
  draftOf(lg) { try { return lg.draft ? JSON.parse(lg.draft) : null; } catch (e) { return null; } }
  draftDone(lg) { const d = this.draftOf(lg); return !!(d && d.done); }
  async draftTick(lg, now) { // auto-pick for every expired clock, then return the fresh draft
    let d = this.draftOf(lg); if (!d || d.done || !d.order) return d;
    const c = await this.cfg(), pool = await this.pool(now), R = c.roster, total = d.order.length * (R.channels + R.shows);
    let guard = 0;
    while (!d.done && d.deadline && now >= d.deadline && guard++ < 200) {
      const who = snakeTurn(d.order, d.picks.length), pick = this.autoPick(d, who, pool, R);
      if (!pick) { d.done = 1; break; }
      d.picks.push({ uid: who, k: pick.k, id: pick.id, name: pick.name, auto: 1, t: d.deadline });
      d.deadline = d.picks.length >= total ? 0 : d.deadline + d.clock * 1000;
      if (d.picks.length >= total) d.done = 1;
    }
    if (d.done) this.draftFinish(lg, d, now);
    this.run("UPDATE fn_leagues SET draft=? WHERE code=?", JSON.stringify(d), lg.code); lg.draft = JSON.stringify(d);
    return d;
  }
  autoPick(d, who, pool, R) {
    const taken = new Set(d.picks.map((p) => p.k + ":" + p.id)), mine = d.picks.filter((p) => p.uid === who);
    const needC = R.channels - mine.filter((p) => p.k === "c").length, needS = R.shows - mine.filter((p) => p.k === "s").length;
    const L = pool.channels.filter(() => needC > 0).concat(pool.shows.filter(() => needS > 0)).filter((x) => !taken.has(x.k + ":" + x.id)).sort((a, b) => b.avg - a.avg);
    return L[0] || null;
  }
  draftFinish(lg, d, now) {
    if (d.fin) return; d.fin = 1;
    const from = dayAdd(etDay(now), 1);
    this.run("DELETE FROM fn_droster WHERE code=?", lg.code);
    for (const p of d.picks) this.run("INSERT INTO fn_droster (code,uid,k,id,name,from_day,to_day,t) VALUES (?,?,?,?,?,?,'',?)", lg.code, p.uid, p.k, p.id, p.name || p.id, from, now);
    if (!lg.first_week || lg.first_week < weekOf(from)) this.run("UPDATE fn_leagues SET first_week=? WHERE code=?", weekOf(from), lg.code);
  }

  // ---------- outputs ----------
  // the week a save goes to: the current week while the member has no lineup there yet or their late-entry lineup has not
  // started (from tomorrow), else next week. Preseason: the first week.
  editWeek(uid, W) {
    if (W.preseason) return { week: W.first, late: false };
    const r = this.one("SELECT from_day FROM fn_lineup WHERE uid=? AND week=?", uid, W.cur);
    if (!r || r.from_day > W.today) return { week: W.cur, late: true };
    return { week: dayAdd(W.cur, 7), late: false };
  }
  carry(W) { // at each lock: last week's lineups roll into the new week for members who did not set one
    if (W.preseason || W.cur <= W.start) return;
    const k = "fn:carry:" + W.cur; if (this.P.kvGet(k, 0)) return;
    this.run("INSERT INTO fn_lineup (uid,week,items,cap,sal,from_day,saved) SELECT uid, ?, items, cap, sal, ?, saved FROM fn_lineup l WHERE week=? AND NOT EXISTS (SELECT 1 FROM fn_lineup x WHERE x.uid=l.uid AND x.week=?)",
      W.cur, W.cur, dayAdd(W.cur, -7), W.cur);
    this.P.kvSet(k, 1);
  }
  lineupOut(uid, week, c) {
    const l = this.one("SELECT * FROM fn_lineup WHERE uid=? AND week=?", uid, week); if (!l) return null;
    let items = []; try { items = JSON.parse(l.items); } catch (e) {}
    return { week, items, cap: l.cap, sal: l.sal, from_day: l.from_day, saved: l.saved, max: c.roster.cap };
  }
  leaguesOf(uid) {
    return this.all("SELECT l.code, l.name, l.mode, l.owner=? AS mine, l.draft, (SELECT COUNT(*) FROM fn_lmembers m2 WHERE m2.code=l.code) AS n FROM fn_leagues l JOIN fn_lmembers m ON m.code=l.code WHERE m.uid=? ORDER BY m.t", uid, uid)
      .map((r) => { const d = this.draftOf(r); return { code: r.code, name: r.name, mode: r.mode, mine: !!r.mine, n: r.n, draft: r.mode === "draft" ? (d && d.done ? "done" : d && d.order ? "live" : "waiting") : "" }; });
  }
}

const INST = new WeakMap();
function F(P) { let f = INST.get(P); if (!f) { f = new Fantasy(P); INST.set(P, f); } return f; }

// ---------- routes ----------
export async function fantasyRoute(P, req, p, b, url, origin, ip) {
  const f = F(P), now = f.now(req), c = await f.cfg(), q = (k) => url.searchParams.get(k) || "";
  const hit = (key, max, win) => { // per key rate limit in the shared rl table
    const k = "fn:" + key, t = Date.now(), r = P.one("SELECT n, reset FROM rl WHERE k=?", k);
    if (!r || r.reset <= t) { P.sql.exec("INSERT INTO rl (k,n,reset) VALUES (?,1,?) ON CONFLICT(k) DO UPDATE SET n=1, reset=excluded.reset", k, t + win); return false; }
    if (r.n >= max) return true; P.sql.exec("UPDATE rl SET n=n+1 WHERE k=?", k); return false;
  };
  if (hit("ip:" + ip, 900, 600000)) return E(429, "slow_down", "Too many requests. Try again in a few minutes.", origin);
  const W = f.weeks(c, now);
  f.carry(W);

  // ---- public ----
  if (req.method === "GET" && p === "/fantasy/pool") {
    const pool = await f.pool(now);
    return J({ ...pool, today: (await f.today(c, now)).m }, 200, origin, "public, max-age=120");
  }
  if (req.method === "GET" && p === "/fantasy/item") {
    const k = q("k") === "s" ? "s" : "c", id = clean(q("id"), 120);
    const rows = P.all("SELECT day, pts, brk, data FROM fn_raw WHERE k=? AND id=? AND day>=? ORDER BY day DESC", k, id, dayAdd(W.today, -14))
      .map((r) => { let raw = {}; try { raw = JSON.parse(r.data); } catch (e) {} return { day: r.day, pts: r.pts, b: JSON.parse(r.brk || "{}"), rank: raw.rank || 0, flag: raw.flag || 0, prem: raw.prem || "" }; });
    const name = (P.one("SELECT name FROM fn_raw WHERE k=? AND id=? ORDER BY day DESC LIMIT 1", k, id) || {}).name || id;
    return J({ k, id, name, days: rows, today: (await f.today(c, now)).m[k + ":" + id] || 0 }, 200, origin, "public, max-age=120");
  }
  if (req.method === "GET" && p === "/fantasy/global") {
    const week = /^\d{4}-\d{2}-\d{2}$/.test(q("w")) ? weekOf(q("w")) : W.cur < W.start ? W.start : W.cur;
    await f.ensure(week, dayAdd(W.today, -1) < dayAdd(week, 6) ? dayAdd(W.today, -1) : dayAdd(week, 6), 3);
    const upto = dayAdd(W.today, -1), fin = P.kvGet("fn:final:" + week, null), ck = week + "|" + upto;
    if (!f.glC || f.glC.k !== ck || Date.now() - f.glC.t > 60000) // the ranking is the same for everyone: computed at most once a minute
      f.glC = { k: ck, t: Date.now(), rows: P.all("SELECT uid FROM fn_lineup WHERE week=?", week).map((r) => ({ uid: r.uid, name: f.nameOf(r.uid), pts: f.weekScore(r.uid, week, null, c, upto).pts })).sort((a, b) => b.pts - a.pts) };
    const rows = f.glC.rows.slice(0, 100).map((r, i) => ({ rank: i + 1, name: r.name, pts: r.pts, me: 0, _u: r.uid }));
    const u = await P.user(req); if (u) rows.forEach((r) => { if (r._u === u.id) r.me = 1; });
    rows.forEach((r) => delete r._u);
    return J({ week, final: !!fin, players: P.one("SELECT COUNT(*) n FROM fn_lineup WHERE week=?", week).n, rows }, 200, origin);
  }

  // ---- signed in ----
  const u = await P.user(req);
  if (p === "/fantasy/state" && req.method === "GET" && !u) {
    return J({ signed: false, rules: rulesOut(c), week: weekOut(W, c, now) }, 200, origin);
  }
  if (!u) return E(401, "signin", "Sign in to your Cable account first.", origin);
  if (req.method === "POST" && hit("u:" + u.id, 120, 600000)) return E(429, "slow_down", "Too many changes. Try again in a few minutes.", origin);
  const ph = b.ph || q("ph"), plus = await P.plus(u, ph);
  const needPlus = () => (plus.on ? null : E(403, "plus", "Fantasy Network is a Cable+ exclusive. Join Cable+ to play.", origin));

  if (p === "/fantasy/state" && req.method === "GET") {
    try { await f.finalizeDue(now); } catch (e) {}
    const upto = dayAdd(W.today, -1);
    if (!W.preseason) await f.ensure(W.cur, upto < dayAdd(W.cur, 6) ? upto : dayAdd(W.cur, 6), 3);
    const curL = W.preseason ? null : f.lineupOut(u.id, W.cur, c), ew = f.editWeek(u.id, W), nextW = ew.week;
    const nextL = f.lineupOut(u.id, nextW, c);
    const score = curL && !W.preseason ? f.weekScore(u.id, W.cur, null, c, upto) : null;
    let todayPts = 0;
    if (curL && !W.preseason && curL.from_day <= W.today) { const T = await f.today(c, now); for (const it of curL.items) todayPts += (T.m[it.k + ":" + it.id] || 0) * (curL.cap === it.k + ":" + it.id ? c.roster.captain_mult : 1); }
    const tro = P.all("SELECT kind, ref, label, t FROM fn_trophies WHERE uid=? ORDER BY t DESC LIMIT 30", u.id);
    return J({ signed: true, plus: plus.on, name: pubName(u.name, u.email), rules: rulesOut(c), week: weekOut(W, c, now),
      lineup: curL, score, today: r1(todayPts), edit_week: nextW, edit: nextL, edit_late: ew.late, edit_from: ew.late ? dayAdd(W.today, 1) : nextW,
      leagues: f.leaguesOf(u.id), trophies: tro, owner: !!u.owner }, 200, origin);
  }
  if (p === "/fantasy/tune" && req.method === "POST") { // own live viewing on a rostered channel (never scores for this member)
    const ch = clean(b.ch, 40); if (!ch) return J({ ok: true }, 200, origin);
    const d = etDay(now), r = P.one("SELECT min, last FROM fn_own WHERE uid=? AND day=? AND ch=?", u.id, d, ch);
    const el = r && r.last ? Math.floor((now - r.last) / 60000) : 5, m = Math.max(0, Math.min(5, el, Math.round(+b.m || 0)));
    P.sql.exec("INSERT INTO fn_own (uid,day,ch,min,last) VALUES (?,?,?,?,?) ON CONFLICT(uid,day,ch) DO UPDATE SET min=min+excluded.min, last=excluded.last", u.id, d, ch, m, now);
    return J({ ok: true }, 200, origin);
  }
  if (p === "/fantasy/lineup" && req.method === "POST") {
    const np = needPlus(); if (np) return np;
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 20).map((x) => ({ k: x && x.k === "s" ? "s" : "c", id: clean(x && x.id, 120) })).filter((x) => x.id);
    const pool = await f.pool(now), pm = f.poolMap(pool);
    if (pool.scored_days < 1) return E(503, "no_data", "This week\u2019s pool isn\u2019t ready yet. Try again in a few minutes.", origin);
    const err = checkLineup(items, c.roster, pm, true); if (err) return E(400, "bad_lineup", err, origin);
    const cap = clean(b.cap, 130), capOk = items.some((x) => x.k + ":" + x.id === cap);
    const { week, late } = f.editWeek(u.id, W);
    const full = items.map((x) => ({ k: x.k, id: x.id, name: pm[x.k + ":" + x.id].name, sal: pm[x.k + ":" + x.id].sal }));
    const sal = full.reduce((a, x) => a + x.sal, 0), from = late ? dayAdd(W.today, 1) : week;
    f.member(u);
    P.sql.exec("INSERT INTO fn_lineup (uid,week,items,cap,sal,from_day,saved) VALUES (?,?,?,?,?,?,?) ON CONFLICT(uid,week) DO UPDATE SET items=excluded.items, cap=excluded.cap, sal=excluded.sal, saved=excluded.saved",
      u.id, week, JSON.stringify(full), capOk ? cap : "", sal, from, now);
    return J({ ok: true, week, late, from_day: from, lineup: f.lineupOut(u.id, week, c) }, 200, origin);
  }
  if (p === "/fantasy/week" && req.method === "GET") { // my week (global lineup or a league), with matchup and breakdown
    const week = /^\d{4}-\d{2}-\d{2}$/.test(q("w")) ? weekOf(q("w")) : W.preseason ? W.first : W.cur, code = clean(q("code"), 6).toUpperCase();
    const upto = dayAdd(W.today, -1), lg = code ? f.league(code) : null;
    if (code && (!lg || !P.one("SELECT uid FROM fn_lmembers WHERE code=? AND uid=?", code, u.id))) return E(404, "none", "That league isn\u2019t yours.", origin);
    await f.ensure(week, upto < dayAdd(week, 6) ? upto : dayAdd(week, 6), 3);
    const me = f.weekScore(u.id, week, lg, c, upto);
    let opp = null;
    if (lg) {
      const res = P.one("SELECT opp FROM fn_res WHERE code=? AND week=? AND uid=?", code, week, u.id);
      let oid = res ? res.opp : null;
      if (!res) { const ms = f.members(code, etMidnight(week)), pr = pairs(ms, Math.floor(daysBetween(lg.first_week || week, week) / 7)).find((x) => x[0] === u.id || x[1] === u.id); oid = pr ? (pr[0] === u.id ? pr[1] : pr[0]) : null; }
      if (oid) opp = { name: f.nameOf(oid), ...f.weekScore(oid, week, lg, c, upto) };
    }
    return J({ week, code, final: !!P.kvGet("fn:final:" + week, null), me, opp, captain_mult: c.roster.captain_mult }, 200, origin);
  }
  if (p === "/fantasy/league" && req.method === "GET") {
    const code = clean(q("code"), 6).toUpperCase(), lg = f.league(code);
    if (!lg || !P.one("SELECT uid FROM fn_lmembers WHERE code=? AND uid=?", code, u.id)) return E(404, "none", "No league with that code.", origin);
    const d = lg.mode === "draft" ? await f.draftTick(lg, now) : null;
    const wk = W.preseason ? W.first : W.cur, upto = dayAdd(W.today, -1);
    const ms = f.members(code), sFrom = dayAdd(W.start, 7 * c.season.weeks * (W.season - 1));
    const stand = f.standings(code, sFrom, dayAdd(sFrom, 7 * c.season.weeks - 1)).map((s) => ({ ...s, me: s.uid === u.id ? 1 : 0, uid: undefined }));
    let match = [];
    if (lg.first_week && lg.first_week <= wk && (lg.mode !== "draft" || (d && d.done))) {
      const r = Math.floor(daysBetween(lg.first_week, wk) / 7), live = f.members(code, etMidnight(wk));
      match = pairs(live, r).map(([a, bb]) => ({ a: f.nameOf(a), ap: f.weekScore(a, wk, lg, c, upto).pts, b: bb ? f.nameOf(bb) : "", bp: bb ? f.weekScore(bb, wk, lg, c, upto).pts : 0, me: a === u.id || bb === u.id ? 1 : 0 }));
    }
    const out = { code, name: lg.name, mode: lg.mode, mine: lg.owner === u.id, size: lg.size, n: ms.length, first_week: lg.first_week, week: wk, standings: stand, matchups: match,
      members: ms.map((m) => ({ name: f.nameOf(m), me: m === u.id ? 1 : 0 })) };
    if (lg.mode === "draft") {
      const pool = await f.pool(now);
      out.draft = d ? { done: !!d.done, clock: d.clock, deadline: d.deadline, now, turn: d.done ? "" : f.nameOf(snakeTurn(d.order, d.picks.length)), my_turn: !d.done && snakeTurn(d.order, d.picks.length) === u.id,
        order: d.order.map((x) => f.nameOf(x)), picks: d.picks.map((x) => ({ name: f.nameOf(x.uid), k: x.k, id: x.id, label: x.name, auto: x.auto || 0, me: x.uid === u.id ? 1 : 0 })),
        rounds: c.roster.channels + c.roster.shows } : { done: false, waiting: true };
      out.roster = P.all("SELECT k, id, name FROM fn_droster WHERE code=? AND uid=? AND to_day=''", code, u.id);
      out.captain = (P.one("SELECT item FROM fn_dcap WHERE code=? AND uid=? AND week=?", code, u.id, W.preseason ? W.first : W.cur) || {}).item || "";
      out.swaps_left = Math.max(0, c.roster.swaps_per_week - P.one("SELECT COUNT(*) n FROM fn_droster WHERE code=? AND uid=? AND to_day<>'' AND to_day>?", code, u.id, W.cur).n);
      if (d && !d.done) { const taken = new Set(d.picks.map((x) => x.k + ":" + x.id)); out.available = { channels: pool.channels.filter((x) => !taken.has("c:" + x.id)).slice(0, 80), shows: pool.shows.filter((x) => !taken.has("s:" + x.id)).slice(0, 60) }; }
      else if (d && d.done) { const taken = new Set(P.all("SELECT k||':'||id AS x FROM fn_droster WHERE code=? AND to_day=''", code).map((r) => r.x)); out.available = { channels: pool.channels.filter((x) => !taken.has("c:" + x.id)).slice(0, 80), shows: pool.shows.filter((x) => !taken.has("s:" + x.id)).slice(0, 60) }; }
    }
    return J(out, 200, origin);
  }
  if (p === "/fantasy/league/create" && req.method === "POST") {
    const np = needPlus(); if (np) return np;
    if (P.one("SELECT COUNT(*) n FROM fn_leagues WHERE owner=?", u.id).n >= 5) return E(400, "too_many", "You can run up to 5 Fantasy Network leagues.", origin);
    const mode = b.mode === "draft" ? "draft" : "salary", size = Math.max(2, Math.min(c.draft.max_league, Math.round(+b.size || (mode === "draft" ? 8 : c.draft.max_league))));
    const name = clean(b.name, 40) || (pubName(u.name, u.email) + "\u2019s league");
    let code = ""; for (let i = 0; i < 8 && !code; i++) { const x = rcode(); if (!P.one("SELECT code FROM fn_leagues WHERE code=?", x) && !P.one("SELECT code FROM leagues WHERE code=?", x)) code = x; }
    f.member(u);
    const first = mode === "draft" ? "" : W.preseason ? W.first : dayAdd(W.cur, 7);
    P.sql.exec("INSERT INTO fn_leagues (code,name,owner,mode,size,first_week,draft,created) VALUES (?,?,?,?,?,?,?,?)", code, name, u.id, mode, size, first, "", now);
    P.sql.exec("INSERT INTO fn_lmembers (code,uid,t) VALUES (?,?,?)", code, u.id, now);
    return J({ ok: true, code, leagues: f.leaguesOf(u.id) }, 200, origin);
  }
  if (p === "/fantasy/league/join" && req.method === "POST") {
    const np = needPlus(); if (np) return np;
    const code = clean(b.code, 6).toUpperCase(); if (!/^[A-Z]{6}$/.test(code)) return E(400, "bad_code", "League codes are 6 letters.", origin);
    if (hit("join:" + u.id, 20, 3600000)) return E(429, "slow_down", "Too many tries. Try again later.", origin);
    const lg = f.league(code); if (!lg) return E(404, "none", "No Fantasy Network league with that code.", origin);
    if (P.one("SELECT uid FROM fn_lmembers WHERE code=? AND uid=?", code, u.id)) return J({ ok: true, code, leagues: f.leaguesOf(u.id) }, 200, origin);
    if (P.one("SELECT COUNT(*) n FROM fn_lmembers WHERE code=?", code).n >= lg.size) return E(400, "full", "That league is full.", origin);
    if (lg.mode === "draft" && f.draftOf(lg) && f.draftOf(lg).order) return E(400, "drafted", "That league has already drafted.", origin);
    if (P.one("SELECT COUNT(*) n FROM fn_lmembers WHERE uid=?", u.id).n >= 10) return E(400, "too_many", "You\u2019re in 10 leagues already.", origin);
    f.member(u);
    P.sql.exec("INSERT INTO fn_lmembers (code,uid,t) VALUES (?,?,?)", code, u.id, now);
    return J({ ok: true, code, leagues: f.leaguesOf(u.id) }, 200, origin);
  }
  if (p === "/fantasy/league/leave" && req.method === "POST") {
    const code = clean(b.code, 6).toUpperCase(), lg = f.league(code);
    if (lg && lg.mode === "draft" && f.draftOf(lg) && f.draftOf(lg).order && !f.draftDone(lg)) return E(400, "drafting", "You can\u2019t leave during the draft.", origin);
    P.sql.exec("DELETE FROM fn_lmembers WHERE code=? AND uid=?", code, u.id);
    if (lg && !P.one("SELECT uid FROM fn_lmembers WHERE code=? LIMIT 1", code)) { P.sql.exec("DELETE FROM fn_leagues WHERE code=?", code); P.sql.exec("DELETE FROM fn_droster WHERE code=?", code); }
    else if (lg && lg.owner === u.id) { const nx = P.one("SELECT uid FROM fn_lmembers WHERE code=? ORDER BY t LIMIT 1", code); if (nx) P.sql.exec("UPDATE fn_leagues SET owner=? WHERE code=?", nx.uid, code); }
    return J({ ok: true, leagues: f.leaguesOf(u.id) }, 200, origin);
  }
  if (p === "/fantasy/league/draft/start" && req.method === "POST") {
    const code = clean(b.code, 6).toUpperCase(), lg = f.league(code);
    if (!lg || lg.owner !== u.id) return E(403, "not_owner", "Only the league\u2019s owner can start the draft.", origin);
    if (lg.mode !== "draft") return E(400, "not_draft", "This league uses the salary cap, no draft needed.", origin);
    if (f.draftOf(lg) && f.draftOf(lg).order) return E(400, "started", "The draft already started.", origin);
    const ms = f.members(code); if (ms.length < 2) return E(400, "few", "Invite at least one more member first.", origin);
    const pool = await f.pool(now); if (pool.scored_days < 1) return E(503, "no_data", "The player pool isn\u2019t ready yet. Try again in a few minutes.", origin);
    const clock = c.draft.clocks.includes(+b.clock) ? +b.clock : c.draft.clocks[0];
    const d = { order: shuffle(ms.slice()), picks: [], clock, deadline: now + clock * 1000, started: now };
    P.sql.exec("UPDATE fn_leagues SET draft=? WHERE code=?", JSON.stringify(d), code);
    return J({ ok: true }, 200, origin);
  }
  if (p === "/fantasy/league/draft/pick" && req.method === "POST") {
    const code = clean(b.code, 6).toUpperCase(), lg = f.league(code);
    if (!lg || !P.one("SELECT uid FROM fn_lmembers WHERE code=? AND uid=?", code, u.id)) return E(404, "none", "No league with that code.", origin);
    const d = await f.draftTick(lg, now); if (!d || !d.order || d.done) return E(400, "closed", "The draft isn\u2019t open.", origin);
    if (snakeTurn(d.order, d.picks.length) !== u.id) return E(409, "not_turn", "It\u2019s not your pick yet.", origin);
    const k = b.k === "s" ? "s" : "c", id = clean(b.id, 120), pool = await f.pool(now), it = f.poolMap(pool)[k + ":" + id];
    if (!it) return E(400, "bad_pick", "That pick isn\u2019t in the pool.", origin);
    if (d.picks.some((x) => x.k === k && x.id === id)) return E(409, "taken", "Someone already drafted that.", origin);
    const mine = d.picks.filter((x) => x.uid === u.id && x.k === k).length;
    if (mine >= (k === "c" ? c.roster.channels : c.roster.shows)) return E(400, "full", "Your " + (k === "c" ? "channel" : "show") + " slots are full.", origin);
    const total = d.order.length * (c.roster.channels + c.roster.shows);
    d.picks.push({ uid: u.id, k, id, name: it.name, t: now }); d.deadline = d.picks.length >= total ? 0 : now + d.clock * 1000;
    if (d.picks.length >= total) { d.done = 1; f.draftFinish(lg, d, now); }
    P.sql.exec("UPDATE fn_leagues SET draft=? WHERE code=?", JSON.stringify(d), code);
    return J({ ok: true, done: !!d.done }, 200, origin);
  }
  if (p === "/fantasy/league/swap" && req.method === "POST") { // draft leagues: drop one, add a free agent of the same kind (next ET day)
    const code = clean(b.code, 6).toUpperCase(), lg = f.league(code);
    if (!lg || lg.mode !== "draft" || !f.draftDone(lg) || !P.one("SELECT uid FROM fn_lmembers WHERE code=? AND uid=?", code, u.id)) return E(400, "no", "Swaps open after your league\u2019s draft.", origin);
    const drop = String(b.drop || ""), add = String(b.add || ""), dk = drop.slice(0, 1), ak = add.slice(0, 1);
    if (dk !== ak || !/^[cs]:/.test(drop)) return E(400, "kind", "Swap a channel for a channel, or a show for a show.", origin);
    const left = c.roster.swaps_per_week - P.one("SELECT COUNT(*) n FROM fn_droster WHERE code=? AND uid=? AND to_day<>'' AND to_day>?", code, u.id, W.cur).n;
    const useFa = left <= 0; // out of weekly swaps: a Points Shop free-agent swap covers one more
    if (useFa && !P.one("SELECT n FROM pinv WHERE uid=? AND item='faswap' AND n>0", u.id)) return E(400, "no_swaps", "No swaps left this week. A free-agent swap from the Points Shop gives you one more.", origin);
    const cur = P.one("SELECT rowid AS r FROM fn_droster WHERE code=? AND uid=? AND k=? AND id=? AND to_day=''", code, u.id, dk, drop.slice(2));
    if (!cur) return E(400, "not_yours", "That isn\u2019t on your roster.", origin);
    if (P.one("SELECT uid FROM fn_droster WHERE code=? AND k=? AND id=? AND to_day=''", code, ak, add.slice(2))) return E(409, "taken", "Someone in your league has that one.", origin);
    const it = f.poolMap(await f.pool(now))[add]; if (!it) return E(400, "bad_pick", "That pick isn\u2019t in the pool.", origin);
    const from = dayAdd(W.today, 1);
    if (useFa && !useItem(P, u.id, "faswap", "Fantasy free-agent swap \u00b7 " + lg.name)) return E(400, "no_swaps", "No swaps left this week.", origin);
    P.sql.exec("UPDATE fn_droster SET to_day=? WHERE rowid=?", from, cur.r);
    P.sql.exec("INSERT INTO fn_droster (code,uid,k,id,name,from_day,to_day,t) VALUES (?,?,?,?,?,?,'',?)", code, u.id, ak, it.id, it.name, from, now);
    return J({ ok: true, from_day: from, swaps_left: Math.max(0, left - 1), used_faswap: useFa }, 200, origin);
  }
  if (p === "/fantasy/league/captain" && req.method === "POST") {
    const code = clean(b.code, 6).toUpperCase(), item = clean(b.item, 130), wk = W.preseason ? W.first : dayAdd(W.cur, 7);
    if (!P.one("SELECT rowid FROM fn_droster WHERE code=? AND uid=? AND k||':'||id=? AND to_day=''", code, u.id, item)) return E(400, "not_yours", "Pick a captain from your roster.", origin);
    P.sql.exec("INSERT INTO fn_dcap (code,uid,week,item) VALUES (?,?,?,?) ON CONFLICT(code,uid,week) DO UPDATE SET item=excluded.item", code, u.id, wk, item);
    return J({ ok: true, week: wk }, 200, origin);
  }

  // ---- owner ----
  if (p.startsWith("/fantasy/owner/")) {
    if (!u.owner) return E(403, "private", "Private.", origin);
    if (p === "/fantasy/owner/overview") {
      return J({ week: weekOut(W, c, now), members: P.one("SELECT COUNT(*) n FROM fn_members WHERE test=0").n, lineups: P.one("SELECT COUNT(*) n FROM fn_lineup WHERE week=?", W.cur).n,
        leagues: P.one("SELECT COUNT(*) n FROM fn_leagues").n, days: P.all("SELECT day, at, live, od, note FROM fn_days ORDER BY day DESC LIMIT 14"),
        flags: P.all("SELECT f.day, f.k, f.id, f.cleared, r.pts FROM fn_flags f LEFT JOIN fn_raw r ON r.day=f.day AND r.k=f.k AND r.id=f.id ORDER BY f.day DESC LIMIT 50"),
        finals: P.all("SELECT k, v FROM kv WHERE k LIKE 'fn:final:%' ORDER BY k DESC LIMIT 8").map((r) => JSON.parse(r.v)) }, 200, origin);
    }
    if (p === "/fantasy/owner/score") { const day = clean(b.day, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= W.today) return E(400, "bad_day", "A finished day, YYYY-MM-DD.", origin); const ok = await f.scoreDay(day, true); return J({ ok }, 200, origin); }
    if (p === "/fantasy/owner/clear") { // a spike flag was a real event: score that item-day without the guard
      const day = clean(b.day, 10), k = b.k === "s" ? "s" : "c", id = clean(b.id, 120);
      P.sql.exec("UPDATE fn_flags SET cleared=1 WHERE day=? AND k=? AND id=?", day, k, id); const ok = await f.scoreDay(day, true); return J({ ok }, 200, origin);
    }
    if (p === "/fantasy/owner/finalize") { const w = weekOf(clean(b.week, 10)); return J(await f.finalize(w, now, !!b.force), 200, origin); }
    if (p === "/fantasy/owner/purge-test") { // QA cleanup: everything test- accounts left (lineups, leagues, trophies, points)
      const ids = P.all("SELECT uid FROM fn_members WHERE test=1").map((r) => r.uid);
      for (const id of ids) {
        for (const t of ["fn_lineup", "fn_own", "fn_lmembers", "fn_trophies", "fn_members"]) P.sql.exec("DELETE FROM " + t + " WHERE uid=?", id);
        P.sql.exec("DELETE FROM fn_res WHERE uid=?", id); P.sql.exec("DELETE FROM fn_droster WHERE uid=?", id);
        const s = P.one("SELECT COALESCE(SUM(d),0) s FROM ledger WHERE uid=? AND k='fantasy'", id).s;
        P.sql.exec("DELETE FROM ledger WHERE uid=? AND k='fantasy'", id); P.sql.exec("UPDATE users SET pts=pts-?, earned=MAX(0,earned-?) WHERE uid=?", s, s, id);
      }
      for (const lg of P.all("SELECT code FROM fn_leagues")) if (!P.one("SELECT uid FROM fn_lmembers WHERE code=? LIMIT 1", lg.code)) { P.sql.exec("DELETE FROM fn_leagues WHERE code=?", lg.code); P.sql.exec("DELETE FROM fn_dcap WHERE code=?", lg.code); }
      return J({ ok: true, test_members: ids.length }, 200, origin);
    }
    return E(404, "not_found", "Not found.", origin);
  }
  // ---- QA worker only (env FANTASY_QA=1): inject a day's raw cable-counts payloads ----
  if (p.startsWith("/fantasy/qa/")) {
    if (P.env.FANTASY_QA !== "1" || !u.owner) return E(404, "not_found", "Not found.", origin);
    if (p === "/fantasy/qa/day") { const day = clean(b.day, 10); P.kvSet("fnqa:" + day, { live: b.live || null, od: b.od || null }); f.todayC = null; if (day < W.today) await f.scoreDay(day, true); P.sql.exec("DELETE FROM kv WHERE k LIKE 'fn:pool:%'"); return J({ ok: true }, 200, origin); }
    if (p === "/fantasy/qa/reset") { for (const t of ["fn_raw", "fn_days", "fn_members", "fn_lineup", "fn_own", "fn_leagues", "fn_lmembers", "fn_droster", "fn_dcap", "fn_res", "fn_trophies", "fn_flags"]) P.sql.exec("DELETE FROM " + t); P.sql.exec("DELETE FROM kv WHERE k LIKE 'fn%'"); P.sql.exec("DELETE FROM ledger WHERE k='fantasy'"); P.sql.exec("DELETE FROM rl WHERE k LIKE 'fn:%'"); f.todayC = null; return J({ ok: true }, 200, origin); }
  }
  return E(404, "not_found", "Not found.", origin);
}
function weekOut(W, c, now) {
  const lockW = W.preseason ? W.first : dayAdd(W.cur, 7);
  return { today: W.today, current: W.preseason ? null : W.cur, next: lockW, locks: etMidnight(lockW), now, preseason: W.preseason, season: W.season, wk: W.wk, weeks: c.season.weeks, season_name: c.season.name, ends: etMidnight(dayAdd(W.cur, 7)) };
}
function rulesOut(c) { return { roster: c.roster, live: c.live, od: c.od, rewards: c.rewards, salary: c.salary, guard: c.guard, season: c.season }; }
