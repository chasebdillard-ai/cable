// Cable show viewership + live telemetry relay (2026-12-31, Chase: "I want to know exactly how many screens watch a show even
// if it was only for 5 seconds... it will count towards overall viewership for that show post-air").
//
// Runs inside the "watch" Worker (Workers Builds deploy on push; no new binding, secret or migration): the Durable Object is the
// existing OdLog class, its own instance named "vw" (same pattern as /rk-dbg). Storage = that instance's SQLite database.
//
// Clients (web app /, Prism /preview/, the TV wrappers that load them, Roku 5.0.4+) POST /vw/e at once when a screen starts
// watching something (tune, program change, On Demand play), every 5 min while it keeps watching, and {c:""} when it stops.
//   live:  {e:"v", d, k, p, c:<channel id>, n?, cn?, pt?, ps?, pe?}   (pt/ps/pe = the client's own program title/start/end, sec)
//   OD:    {e:"v", d, k, p, c:"od", s, t, se, ep, y, a}
//   leave: {e:"v", d, c:""}
//   telemetry relay for the private Viewership dashboard (replaces Supabase Realtime broadcast, which now answers 402):
//          {e:"hb"|"bye"|"cv", m:<the viewers.js pv:2 payload>}
//   Batches: {b:[ev, ev, ...]} (at most 12). Body is text/plain JSON (no CORS preflight).
// Live programs are resolved HERE from the same schedule the Roku plays (roku/v2/ch/<id>.json: ov / loop / epg / fb), so every
// device agrees on one airing (channel + scheduled start). The client's own program is only a fallback.
// Every (device, airing) pair is one row in `seen` (INSERT OR IGNORE): reach = unique screens, any amount of time counts.
// Avg minute audience / peak: once a minute every screen still on an airing adds one screen-minute to it.
// Devices whose id starts with "test-" are kept apart (test=1) and only shown with &test=1; DELETE /vw/test wipes them.
//
// Owner-only reads (Authorization: Bearer <Cable owner session>, checked with cable-accounts /owner/me):
//   GET /vw/feed?since=<seq>     dashboard relay: live telemetry states + new hb/bye/cv messages since seq
//   GET /vw/now                  shows on air / On Demand titles being watched now, devices by type and platform
//   GET /vw/shows?from&to[&kind=live|od|all][&q=]   per-show ranking (unique screens across all its airings)
//   GET /vw/airings?from&to[&show=][&kind=]         every airing with its final reach, AMA, peak
//   GET /vw/pc[?mins=60]         TV picture check (Android TV class): sessions with picture vs sound only, by device / build / engine
//   DELETE /vw/test              wipes synthetic test- devices
// TV picture check event (preview/x/tvcheck.js): {e:"pc", d, cls, p, b (cable-build), av (app.js ?v=), eng, w, h, fr, dr, fd, dct, aud, r, c, flat}
//   r = picture | sound (audio moving, no frames / no size) | none; kept 7 days in table pc.
const EXP = 400000;            // a screen counts as watching for 400 s after its last report (clients re-report every 300 s)
const KEEP_SEEN_DAYS = 100;    // per-device rows kept 100 days (weekly/monthly unique counts); airing totals are kept forever
const LOG_MAX = 4000;
const ID_RE = /^[A-Za-z0-9._:-]{4,64}$/, CH_RE = /^[A-Za-z0-9._:-]{1,48}$/, DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ACC = "https://cable-accounts.cable-tv.workers.dev";
export const VW_CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Max-Age": "86400" };
const J = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...VW_CORS } });
const ETF = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
export function etDay(ms) { return ETF.format(new Date(ms)); }
function dayAdd(day, n) { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n, 12)).toISOString().slice(0, 10); }
const str = (v, n) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const int = (v) => { const x = Math.floor(+v); return x > 0 && x < 100000 ? x : 0; };
const isTest = (d) => typeof d === "string" && d.slice(0, 5) === "test-";
const KINDS = { tv: 1, phone: 1, tablet: 1, computer: 1 };
// show name for grouping ("Friends - The One With... - S4 20" -> "Friends"); same rule as the cable-counts worker
export function showOf(t) {
  let x = String(t || "").trim(); if (!x) return "(unknown)";
  const dot = x.indexOf(" \u00b7 "); if (dot > 1) x = x.slice(0, dot);
  const cut = x.search(/ [-\u2014\u2013\u2022|] /); if (cut > 1) x = x.slice(0, cut);
  x = x.replace(/\s+(S\d{1,3}\s*[:.]?\s*E?\d{1,4}\b.*|Season\s+\d+.*|\d{1,2}x\d{1,3}\b.*|Ep(isode)?\.?\s*\d+.*)$/i, "").trim();
  return x || String(t).trim();
}

// ---------------- schedule (worker side, per isolate cache) ----------------
const SCH = new Map(); let GUIDE = null;
async function assetJson(env, path) {
  const r = await env.ASSETS.fetch(new Request("https://watch.cable-tv.workers.dev" + path));
  if (!r.ok) return null; return r.json();
}
async function guide(env) {
  if (GUIDE && Date.now() - GUIDE.at < 1800000) return GUIDE;
  const g = { at: Date.now(), ch: {}, alias: {} };
  try { const j = await assetJson(env, "/roku/v2/guide.json"); if (j) { for (const c of j.ch || []) g.ch[c.id] = [String(c.n || ""), String(c.name || c.id)]; g.alias = j.alias || {}; } } catch (e) {}
  GUIDE = g; return g;
}
async function sched(env, ch) {
  const c = SCH.get(ch); if (c && Date.now() - c.at < 900000) return c.d;
  let d = null;
  try {
    const j = await assetJson(env, "/roku/v2/ch/" + ch + ".json");
    if (j) {
      d = { ov: [], loop: null, epg: [], fb: Array.isArray(j.fb) && j.fb[0] ? String(j.fb[0]) : "" };
      for (const o of j.ov || []) { // [start, end, kind, url, title, off, [show, epTitle, src, id, meta]]
        if (!Array.isArray(o) || !(o[1] > o[0])) continue; const x = Array.isArray(o[6]) ? o[6] : [], mt = x[4] || {};
        d.ov.push([o[0], o[1], o[2] === "slate" ? 1 : 0, String(o[4] || ""), String(x[0] || ""), int(mt.S), int(mt.E)]);
      }
      d.ov.sort((a, b) => a[0] - b[0]);
      const L = j.loop;
      if (L && Array.isArray(L.items) && Array.isArray(L.st) && L.T > 0 && L.items.length === L.st.length)
        d.loop = { st: L.st, T: L.T, ep: L.ep || 0, it: L.items.map((i) => [String(i[1] || ""), int(i[9]), int(i[10]), typeof i[4] === "number" ? i[4] : -1]) };
      d.sn = Array.isArray(j.sn) ? j.sn.map(String) : []; // loop item [4] = index of its show name in sn
      for (const e of j.epg || []) if (Array.isArray(e) && e[1] > e[0]) d.epg.push([e[0], e[1], String(e[2] || "")]);
    }
  } catch (e) { d = null; }
  if (SCH.size > 120) SCH.clear();
  SCH.set(ch, { at: Date.now(), d }); return d;
}
function bfind(list, t) { let lo = 0, hi = list.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m][1] <= t) lo = m + 1; else if (list[m][0] > t) hi = m - 1; else return list[m]; } return null; }
function progAt(d, t) { // -> {title, show, se, ep, st, en, slate} (seconds) or null
  if (!d) return null;
  const o = bfind(d.ov, t);
  if (o) return { title: o[3], show: showOf(o[4] || o[3]), se: o[5], ep: o[6], st: o[0], en: o[1], slate: !!o[2] };
  if (d.loop) {
    const L = d.loop, x = ((t - L.ep) % L.T + L.T) % L.T; let lo = 0, hi = L.st.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (L.st[m] <= x) lo = m; else hi = m - 1; }
    const st = t - (x - L.st[lo]), en = st + ((lo + 1 < L.st.length ? L.st[lo + 1] : L.T) - L.st[lo]), it = L.it[lo];
    return { title: it[0], show: it[3] >= 0 && d.sn[it[3]] ? d.sn[it[3]] : showOf(it[0]), se: it[1], ep: it[2], st: Math.round(st), en: Math.round(en), slate: false };
  }
  const e = bfind(d.epg, t);
  if (e) return { title: e[2], show: showOf(e[2]), se: 0, ep: 0, st: e[0], en: e[1], slate: false };
  return null;
}
function dayStartSec(t) { // the ET midnight at or before t (seconds)
  const day = etDay(t * 1000); let lo = t - 86400; while (etDay(lo * 1000) !== day) lo += 600; while (etDay((lo - 60) * 1000) === day) lo -= 60; return lo;
}
// live event -> airing info {k:"L", ch, num, net, title, show, se, ep, st, en} (ms) or {slate:true, en}
async function resolveLive(env, ev, nowMs) {
  const g = await guide(env); let ch = ev.c; if (!g.ch[ch] && g.alias[ch]) ch = g.alias[ch];
  const now = Math.floor(nowMs / 1000), d = await sched(env, ch), nm = g.ch[ch] || [str(ev.n, 8), str(ev.cn, 60) || ch];
  let p = progAt(d, now);
  const cps = int(ev.ps) ? +ev.ps : 0; // the client already shows a later program (its clock runs ahead): count that one
  if (p && cps && cps >= p.en - 30 && cps <= now + 120) { const p2 = progAt(d, cps + 1); if (p2) p = p2; }
  if (p && p.slate) return { slate: true, en: p.en * 1000 };
  if (!p && cps && +ev.pe > cps && ev.pt) p = { title: str(ev.pt, 120), show: showOf(ev.pt), se: 0, ep: 0, st: cps, en: +ev.pe };
  if (!p) { // a 24/7 channel without a guide: one airing per ET day under the channel's own title
    const st = dayStartSec(now), title = (d && d.fb) || str(ev.pt, 120) || nm[1];
    p = { title, show: showOf(title), se: 0, ep: 0, st, en: st + 86400 };
  }
  return { k: "L", ch, num: nm[0], net: nm[1], title: p.title.slice(0, 160), show: p.show.slice(0, 120), se: p.se, ep: p.ep, st: p.st * 1000, en: p.en * 1000 };
}

// ---------------- owner check (cable-accounts /owner/me, cached 5 min per isolate) ----------------
const OWN = new Map();
async function ownerOk(req, env) {
  const t = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!/^cas_[A-Za-z0-9_-]{20,80}$/.test(t)) return 401;
  const c = OWN.get(t), now = Date.now(); if (c && c.exp > now) return c.st;
  let st = 401;
  try {
    // service binding ACCOUNTS (wrangler.jsonc, same as cable-counts): a Worker cannot fetch another workers.dev Worker of the
    // same account over the public URL
    const h = { headers: { Authorization: "Bearer " + t, Origin: "https://watch.cable-tv.workers.dev" } };
    const r = env.ACCOUNTS ? await env.ACCOUNTS.fetch("https://cable-accounts/owner/me", h) : await fetch(ACC + "/owner/me", h);
    if (r.ok) { const j = await r.json(); st = j && j.owner === true ? 200 : 403; } else if (r.status >= 500) return 503;
  } catch (e) { return 503; }
  if (OWN.size > 200) OWN.clear(); OWN.set(t, { st, exp: now + (st === 200 ? 300000 : 60000) }); return st;
}

// ---------------- worker entry: /vw/* ----------------
export async function vwHandle(request, env, ctx, url) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: VW_CORS });
  const stub = env.ODLOG.get(env.ODLOG.idFromName("vw")), p = url.pathname;
  if (p === "/vw/e" && request.method === "POST") {
    let b = null; try { const tx = await request.text(); if (tx.length <= 24000) b = JSON.parse(tx); } catch (e) {}
    if (!b || typeof b !== "object") return J({ error: "bad body" }, 400);
    const evs = (Array.isArray(b.b) ? b.b : [b]).slice(0, 12), now = Date.now(), out = [];
    for (const ev of evs) {
      if (!ev || typeof ev !== "object") continue;
      if (ev.e === "v") {
        const d = str(ev.d, 64); if (!ID_RE.test(d)) continue;
        const o = { e: "v", d, k: KINDS[ev.k] ? ev.k : "computer", p: str(ev.p, 40) || "Unknown", sid: str(ev.sid, 40), nt: ev.nt ? 1 : 0 };
        const c = str(ev.c, 48);
        if (!c) o.c = "";
        else if (c === "od") {
          const a = ev.a === 1 || ev.a === true;
          o.c = "od"; o.ai = { k: "O", s: a ? "After Dark" : str(ev.s, 120) || str(ev.t, 120) || "On Demand", t: a ? "After Dark" : str(ev.t, 160) || str(ev.s, 160) || "On Demand",
            se: a ? 0 : int(ev.se), ep: a ? 0 : int(ev.ep), y: ["movie", "episode", "dvr", "other"].includes(ev.y) ? ev.y : "other", a: a ? 1 : 0 };
        } else if (CH_RE.test(c)) {
          o.c = c; let ai = null; try { ai = await resolveLive(env, { c, n: ev.n, cn: ev.cn, pt: ev.pt, ps: ev.ps, pe: ev.pe }, now); } catch (e) {}
          if (ai && ai.slate) { o.nx = ai.en; o.ch = c; } else if (ai) o.ai = ai; else continue;
        } else continue;
        out.push(o);
      } else if (ev.e === "pc") { // 2026-12-31 TV picture check (preview/x/tvcheck.js): one per live channel after ~10 s, Android TV class
        const d = str(ev.d, 64); if (!ID_RE.test(d)) continue;
        const n = (x) => { const v = Math.floor(+x); return isFinite(v) && v >= 0 && v < 1e9 ? v : null; };
        out.push({ e: "pc", d, cls: ["firetv", "googletv", "androidapp", "other"].includes(ev.cls) ? ev.cls : "other", p: str(ev.p, 40), b: str(ev.b, 16), av: str(ev.av, 12),
          eng: ["hls.js", "native", "mse", "file", "none"].includes(ev.eng) ? ev.eng : "?", r: ["picture", "sound", "none"].includes(ev.r) ? ev.r : "none",
          w: n(ev.w), h: n(ev.h), fr: n(ev.fr), dr: n(ev.dr), fd: n(ev.fd), dct: Math.round((+ev.dct || 0) * 10) / 10, aud: ev.aud ? 1 : 0, c: str(ev.c, 48), flat: ev.flat ? 1 : 0 });
      } else if (ev.e === "hb" || ev.e === "bye" || ev.e === "cv") {
        if (!ev.m || typeof ev.m !== "object") continue; let m = ev.m; const s = JSON.stringify(m); if (s.length > 3000) continue;
        out.push({ e: ev.e, m });
      }
    }
    if (!out.length) return J({ ok: 1 });
    return stub.fetch("https://vw/ingest", { method: "POST", body: JSON.stringify(out) });
  }
  const st = await ownerOk(request, env);
  if (st !== 200) return J({ error: st === 403 ? "private" : st === 503 ? "sign-in check unavailable" : "unauthorized" }, st);
  if (request.method === "GET" && /^\/vw\/(feed|now|shows|airings|pc)$/.test(p)) return stub.fetch("https://vw" + p.slice(3) + url.search);
  if (request.method === "DELETE" && p === "/vw/test") return stub.fetch("https://vw/test", { method: "DELETE" });
  return J({ error: "not found" }, 404);
}

// ---------------- the store (lives in the OdLog Durable Object instance "vw") ----------------
export class VwStore {
  constructor(state) {
    this.state = state; this.sql = state.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS air(id INTEGER PRIMARY KEY, akey TEXT UNIQUE, k TEXT, ch TEXT, num TEXT, net TEXT, title TEXT, show TEXT,
      se INTEGER, ep INTEGER, y TEXT, a INTEGER, st INTEGER, en INTEGER, day TEXT, reach INTEGER DEFAULT 0, mins REAL DEFAULT 0, peak INTEGER DEFAULT 0,
      peak_at INTEGER DEFAULT 0, first INTEGER, last INTEGER, test INTEGER DEFAULT 0)`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS air_day ON air(test, day)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS air_show ON air(test, show, day)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS seen(aid INTEGER, dev TEXT, t INTEGER, dk TEXT, PRIMARY KEY(aid, dev)) WITHOUT ROWID");
    this.sql.exec("CREATE TABLE IF NOT EXISTS snap(k TEXT PRIMARY KEY, v TEXT)");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS pc(t INTEGER, dev TEXT, cls TEXT, p TEXT, b TEXT, av TEXT, eng TEXT, r TEXT, w INTEGER, h INTEGER, fr INTEGER, dr INTEGER,
      fd INTEGER, dct REAL, aud INTEGER, c TEXT, flat INTEGER, test INTEGER)`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS pc_t ON pc(t)");
    this.air = new Map();   // akey -> {id, reach, mins, peak, peak_at, last, devs:Set, row, dirty, touched}
    this.byId = new Map();  // id -> same object
    this.live = new Map();  // dev -> {aid, c, k, p, t, s0 (on this airing since), test, nt, sid}
    this.tel = new Map();   // sid -> {m, t, test}
    this.log = []; this.seq = 0; this.minAt = 0; this.snapAt = 0; this.restored = false; this.cleanDay = ""; this.rate = new Map(); this.alarmAt = 0;
  }
  restore(now) {
    if (this.restored) return; this.restored = true;
    try {
      const r = [...this.sql.exec("SELECT v FROM snap WHERE k='live'")][0];
      if (r) { const o = JSON.parse(r.v); this.seq = o.seq || 0;
        for (const [d, v] of o.live || []) if (now - v.t <= EXP) this.live.set(d, v);
        for (const [s, v] of o.tel || []) if (now - v.t <= EXP) this.tel.set(s, v); }
    } catch (e) {}
  }
  saveSnap(now) {
    this.snapAt = now;
    try { let v = JSON.stringify({ seq: this.seq, live: [...this.live], tel: [...this.tel] }); if (v.length > 1800000) v = JSON.stringify({ seq: this.seq, live: [...this.live], tel: [] });
      this.sql.exec("INSERT OR REPLACE INTO snap(k, v) VALUES ('live', ?)", v); } catch (e) {}
  }
  push(e, m, test, now) { this.seq++; this.log.push({ q: this.seq, e, m, t: now, test }); if (this.log.length > LOG_MAX) this.log.splice(0, this.log.length - LOG_MAX); }
  airing(ai, test, now) {
    const day = ai.k === "L" ? etDay(ai.st) : etDay(now);
    const key = (test ? "T|" : "") + (ai.k === "L" ? "L|" + ai.ch + "|" + ai.st : "O|" + day + "|" + ai.s + "\u0001" + ai.se + "\u0001" + ai.ep + "\u0001" + ai.t);
    let a = this.air.get(key); if (a) { a.touched = now; return a; }
    let row = [...this.sql.exec("SELECT id, reach, mins, peak, peak_at, last, show, title FROM air WHERE akey = ?", key)][0];
    if (row && ai.k === "L" && (row.show !== ai.show || row.title !== ai.title)) this.sql.exec("UPDATE air SET show = ?, title = ? WHERE id = ?", ai.show, ai.title, row.id); // schedule names corrected
    if (!row) {
      if (ai.k === "L") this.sql.exec("INSERT INTO air(akey,k,ch,num,net,title,show,se,ep,y,a,st,en,day,first,last,test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        key, "L", ai.ch, ai.num, ai.net, ai.title, ai.show, ai.se, ai.ep, "", 0, ai.st, ai.en, day, now, now, test ? 1 : 0);
      else this.sql.exec("INSERT INTO air(akey,k,ch,num,net,title,show,se,ep,y,a,st,en,day,first,last,test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        key, "O", "od", "", "On Demand", ai.t, ai.s, ai.se, ai.ep, ai.y, ai.a, now, 0, day, now, now, test ? 1 : 0);
      row = [...this.sql.exec("SELECT id, reach, mins, peak, peak_at, last FROM air WHERE akey = ?", key)][0];
    } else row.reach = [...this.sql.exec("SELECT COUNT(*) AS n FROM seen WHERE aid = ?", row.id)][0].n; // the source of truth after a restart
    a = { id: row.id, key, k: ai.k, reach: row.reach || 0, mins: row.mins || 0, peak: row.peak || 0, peak_at: row.peak_at || 0, last: row.last || now, devs: new Set(), dirty: false, touched: now,
      ch: ai.k === "L" ? ai.ch : "od", num: ai.num || "", net: ai.k === "L" ? ai.net : "On Demand", title: ai.k === "L" ? ai.title : ai.t, show: ai.k === "L" ? ai.show : ai.s,
      se: ai.se, ep: ai.ep, st: ai.k === "L" ? ai.st : 0, en: ai.k === "L" ? ai.en : 0, test: !!test };
    this.air.set(key, a); this.byId.set(a.id, a); return a;
  }
  see(a, dev, dk, now) {
    if (a.devs.has(dev)) return false;
    a.devs.add(dev);
    const w = this.sql.exec("INSERT OR IGNORE INTO seen(aid, dev, t, dk) VALUES (?,?,?,?)", a.id, dev, now, dk).rowsWritten;
    if (w > 0) { a.reach++; a.dirty = true; } a.last = now; return w > 0;
  }
  async ingest(evs, now) {
    this.restore(now); let nx = 0;
    for (const ev of evs) {
      if (ev.e === "pc") {
        const n = (this.rate.get("pc:" + ev.d) || 0) + 1; this.rate.set("pc:" + ev.d, n); if (n > 6) continue;
        this.sql.exec("INSERT INTO pc(t,dev,cls,p,b,av,eng,r,w,h,fr,dr,fd,dct,aud,c,flat,test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          now, ev.d, ev.cls, ev.p, ev.b, ev.av, ev.eng, ev.r, ev.w, ev.h, ev.fr, ev.dr, ev.fd, ev.dct, ev.aud, ev.c, ev.flat, isTest(ev.d) ? 1 : 0);
        continue;
      }
      if (ev.e === "v") {
        const d = ev.d, test = isTest(d), prev = this.live.get(d);
        const n = (this.rate.get(d) || 0) + 1; this.rate.set(d, n); if (n > 40) continue; // at most 40 reports a minute per screen
        if (!ev.c) { if (this.live.delete(d) && prev && prev.nt) { this.tel.delete("n:" + d); this.push("bye", { sid: "n:" + d }, test, now); } continue; }
        let aid = 0;
        if (ev.ai) { const a = this.airing(ev.ai, test, now); this.see(a, d, ev.k, now); aid = a.id;
          if (ev.ai.k === "L" && ev.ai.en > now) { const s = Math.ceil((ev.ai.en - now) / 1000); if (!nx || s < nx) nx = s; } }
        else if (ev.nx > now) { const s = Math.ceil((ev.nx - now) / 1000); if (!nx || s < nx) nx = s; }
        const same = prev && prev.aid === aid && prev.c === ev.c;
        const L = { aid, c: ev.c, k: ev.k, p: ev.p, t: now, s0: same ? prev.s0 : now, cs: prev && prev.c === ev.c ? prev.cs || prev.s0 : now, ss: prev ? prev.ss || prev.s0 : now, test, nt: ev.nt, sid: ev.sid };
        this.live.set(d, L);
        if (ev.nt) { // native apps (Roku) send no dashboard telemetry of their own: show them in the device list from these reports
          const a = aid && this.byId.get(aid), m = { sid: "n:" + d, dv: d, c: ev.c === "od" ? "" : ev.c, od: ev.c === "od" && a ? a.title : "", n: a ? a.num : "", nm: a ? a.net : "",
            pg: a && a.k === "L" ? a.title : "", s: ev.c === "od" ? "on-demand" : "playing", sa: L.s0, cs: L.cs, ss: L.ss, d: ev.k, p: ev.p, b: "App", pv: 2, nat: 1 };
          this.tel.set(m.sid, { m, t: now, test }); this.push("hb", m, test, now);
        }
      } else {
        const m = ev.m, sid = str(m.sid, 40), test = isTest(sid) || isTest(String(m.dv || ""));
        if (ev.e === "hb") { if (!sid) continue; this.tel.set(sid, { m, t: now, test }); const dv = String(m.dv || ""); const L = dv && this.live.get(dv); if (L) L.t = now; }
        else if (ev.e === "bye") { if (!sid || !this.tel.delete(sid)) continue; }
        this.push(ev.e, m, test, now);
      }
    }
    if (this.rate.size > 20000) this.rate.clear();
    await this.tick(now);
    return J({ ok: 1, nx });
  }
  async tick(now) {
    const m = Math.floor(now / 60000);
    if (m !== this.minAt) {
      const first = !this.minAt; this.minAt = m; this.rate.clear();
      for (const [d, v] of this.live) if (now - v.t > EXP) this.live.delete(d);
      for (const [s, v] of this.tel) if (now - v.t > EXP) { this.tel.delete(s); this.push("bye", { sid: s, exp: 1 }, v.test, now); }
      if (!first) { // one screen-minute per screen on each airing (live airings only while they are on air)
        const cnt = new Map();
        for (const v of this.live.values()) if (v.aid) cnt.set(v.aid, (cnt.get(v.aid) || 0) + 1);
        for (const [aid, n] of cnt) { const a = this.byId.get(aid); if (!a || a.k === "L" && now > a.en + 60000) continue;
          a.mins += n; if (n > a.peak) { a.peak = n; a.peak_at = now; } a.dirty = true; }
      }
      this.flush(now);
      if (now - this.snapAt > 30000) this.saveSnap(now);
      const day = etDay(now);
      if (day !== this.cleanDay) { this.cleanDay = day; this.clean(day); }
      for (const [k, a] of this.air) if (now - a.touched > 8 * 3600000 && !a.dirty) { this.air.delete(k); this.byId.delete(a.id); }
    }
    if ((this.live.size || this.tel.size) && (!this.alarmAt || this.alarmAt < now)) { this.alarmAt = now + 60000; try { await this.state.storage.setAlarm(this.alarmAt); } catch (e) {} }
  }
  flush(now) {
    for (const a of this.byId.values()) if (a.dirty) { a.dirty = false;
      this.sql.exec("UPDATE air SET reach = ?, mins = ?, peak = ?, peak_at = ?, last = ? WHERE id = ?", a.reach, Math.round(a.mins * 10) / 10, a.peak, a.peak_at, a.last, a.id); }
  }
  clean(day) { // per-device rows older than KEEP_SEEN_DAYS (their airings keep the final reach)
    try { this.sql.exec("DELETE FROM pc WHERE t < ?", Date.now() - 7 * 86400000); } catch (e) {}
    try { const cut = dayAdd(day, -KEEP_SEEN_DAYS);
      for (let i = 0; i < 20; i++) { const ids = [...this.sql.exec("SELECT id FROM air WHERE day < ? AND id IN (SELECT DISTINCT aid FROM seen) LIMIT 200", cut)].map((r) => r.id);
        if (!ids.length) break; this.sql.exec("DELETE FROM seen WHERE aid IN (" + ids.join(",") + ")"); } } catch (e) {}
  }
  async alarm() { this.alarmAt = 0; const now = Date.now(); this.restore(now); await this.tick(now); }

  // ---------- reads ----------
  feed(since, test) {
    const keep = (x) => !!x.test === test;
    if (!since || !this.log.length || since < this.log[0].q - 1 || since > this.seq) {
      const hb = []; for (const [sid, v] of this.tel) if (keep(v)) hb.push({ m: v.m, t: v.t });
      const cv = this.log.filter((x) => x.e === "cv" && keep(x)).slice(-300).map((x) => ({ m: x.m, t: x.t }));
      return { seq: this.seq, full: 1, now: Date.now(), hb, cv };
    }
    return { seq: this.seq, now: Date.now(), msgs: this.log.filter((x) => x.q > since && keep(x)).map((x) => ({ e: x.e, m: x.m, t: x.t })) };
  }
  nowView(test) {
    const now = Date.now(), per = new Map(), byK = {}, byP = {}; let total = 0, live = 0, od = 0, other = 0;
    for (const [d, v] of this.live) {
      if (!!v.test !== test || now - v.t > EXP) continue; total++;
      byK[v.k] = (byK[v.k] || 0) + 1; byP[v.p] = (byP[v.p] || 0) + 1;
      if (v.c === "od") od++; else live++;
      const a = v.aid && this.byId.get(v.aid); if (!a) { other++; continue; }
      if (a.k === "L" && now > a.en + 60000) { other++; continue; }
      let r = per.get(a.id); if (!r) per.set(a.id, r = { a, n: 0, k: {} }); r.n++; r.k[v.k] = (r.k[v.k] || 0) + 1;
    }
    const rows = [...per.values()].map(({ a, n, k }) => ({ id: a.id, kind: a.k === "L" ? "live" : "od", ch: a.ch, num: a.num, network: a.net, title: a.title, show: a.show,
      se: a.se, ep: a.ep, start: a.st, end: a.en, watching: n, devices: k, reach: a.reach, minutes: Math.round(a.mins), peak: Math.max(a.peak, n) }))
      .sort((x, y) => y.watching - x.watching || y.reach - x.reach);
    const shows = {}; for (const r of rows) { const s = shows[r.show + "|" + r.kind] || (shows[r.show + "|" + r.kind] = { show: r.show, kind: r.kind, watching: 0, airings: 0 }); s.watching += r.watching; s.airings++; }
    return { now, total, live, on_demand: od, between: other, by_type: byK, by_platform: byP, airings: rows,
      shows: Object.values(shows).sort((a, b) => b.watching - a.watching), note: "Screens that reported in the last ~6 min (web, Prism, TV apps, Roku 5.0.4+). Older Roku apps count only in cable-counts." };
  }
  range(u) {
    const today = etDay(Date.now()), q = (k) => u.searchParams.get(k) || "";
    let from = DAY_RE.test(q("from")) ? q("from") : today, to = DAY_RE.test(q("to")) ? q("to") : from;
    if (to < from) [from, to] = [to, from]; if (dayAdd(from, 92) < to) from = dayAdd(to, -92);
    const kind = q("kind") === "live" ? "L" : q("kind") === "od" ? "O" : "";
    return { from, to, kind, test: q("test") === "1" ? 1 : 0, show: q("show"), q: q("q").toLowerCase().slice(0, 80), limit: Math.min(5000, +q("limit") || 2000) };
  }
  shows(R) {
    this.flush(Date.now());
    const kw = R.kind ? " AND a.k = '" + R.kind + "'" : "", grp = R.kind ? "a.show" : "a.show";
    const u = new Map();
    for (const r of this.sql.exec("SELECT " + grp + " AS show, COUNT(DISTINCT s.dev) AS n FROM air a JOIN seen s ON s.aid = a.id WHERE a.test = ? AND a.day >= ? AND a.day <= ?" + kw + " GROUP BY " + grp, R.test, R.from, R.to)) u.set(r.show, r.n);
    const rows = [];
    for (const r of this.sql.exec("SELECT show, COUNT(*) AS airings, SUM(reach) AS sum_reach, MAX(reach) AS best, SUM(mins) AS mins, MAX(peak) AS peak, SUM(CASE WHEN k='L' THEN 1 ELSE 0 END) AS live_n, SUM(CASE WHEN k='O' THEN 1 ELSE 0 END) AS od_n, COUNT(DISTINCT ch) AS nets, GROUP_CONCAT(DISTINCT net) AS networks, MIN(day) AS d0, MAX(day) AS d1, SUM(CASE WHEN k='L' THEN (en - st) / 60000.0 ELSE 0 END) AS aired FROM air a WHERE test = ? AND day >= ? AND day <= ?" + kw + " GROUP BY show", R.test, R.from, R.to)) {
      if (R.q && String(r.show).toLowerCase().indexOf(R.q) < 0) continue;
      const reach = Math.max(u.get(r.show) || 0, r.best || 0);
      rows.push({ show: r.show, reach, airings: r.live_n, od_titles: r.od_n, sum_airing_reach: r.sum_reach || 0, best_airing_reach: r.best || 0, minutes: Math.round(r.mins || 0),
        avg: r.aired > 0 ? Math.round((r.mins || 0) / r.aired * 100) / 100 : null, peak: r.peak || 0, networks: String(r.networks || "").split(",").filter(Boolean).slice(0, 8), first_day: r.d0, last_day: r.d1 });
    }
    rows.sort((a, b) => b.reach - a.reach || b.minutes - a.minutes); rows.forEach((r, i) => r.rank = i + 1);
    return { from: R.from, to: R.to, kind: R.kind === "L" ? "live" : R.kind === "O" ? "od" : "all", shows: rows.slice(0, R.limit), total_shows: rows.length,
      note: "reach = unique screens that watched the show at all (any airing / episode, even a few seconds) in the range; sum_airing_reach counts a screen once per airing; avg = screen-minutes / minutes on air." };
  }
  airings(R) {
    const now = Date.now(); this.flush(now);
    let w = "test = ? AND day >= ? AND day <= ?"; const args = [R.test, R.from, R.to];
    if (R.kind) { w += " AND k = ?"; args.push(R.kind); } if (R.show) { w += " AND show = ?"; args.push(R.show); }
    const rows = [...this.sql.exec("SELECT id, k, ch, num, net, title, show, se, ep, y, st, en, day, reach, mins, peak, peak_at, first, last FROM air WHERE " + w + " ORDER BY reach DESC, mins DESC LIMIT " + R.limit, ...args)]
      .filter((r) => !R.q || (r.show + " " + r.title).toLowerCase().indexOf(R.q) >= 0)
      .map((r, i) => { const aired = r.k === "L" ? Math.max(1, (r.en - r.st) / 60000) : 0;
        return { rank: i + 1, id: r.id, kind: r.k === "L" ? "live" : "od", day: r.day, ch: r.ch, num: r.num, network: r.net, title: r.title, show: r.show, se: r.se, ep: r.ep,
          start: r.st || null, end: r.en || null, aired_min: r.k === "L" ? Math.round(aired) : null, reach: r.reach, minutes: Math.round(r.mins), ama: r.k === "L" ? Math.round(r.mins / aired * 100) / 100 : null,
          peak: r.peak, peak_at: r.peak_at || null, first_seen: r.first, last_seen: r.last, final: r.k === "L" ? now > r.en : r.day < etDay(now) }; });
    return { from: R.from, to: R.to, airings: rows, note: "reach = unique screens on that airing (any amount of time). Final once the airing has ended (On Demand: once its ET day is over)." };
  }
  // TV picture check: each screen's latest check in the window decides its session (picture / sound only / nothing moving)
  pcView(u) {
    const now = Date.now(), test = u.searchParams.get("test") === "1" ? 1 : 0, mins = Math.min(10080, Math.max(5, +u.searchParams.get("mins") || 60));
    const rows = [...this.sql.exec("SELECT t, dev, cls, p, b, av, eng, r, w, h, fr, dr, fd, dct, aud, c, flat FROM pc WHERE t >= ? AND test = ? ORDER BY t", now - mins * 60000, test)];
    const last = new Map(); for (const x of rows) last.set(x.dev, x);
    const z = () => ({ sessions: 0, picture: 0, sound: 0, none: 0 }), tot = z(), by = { firetv: z(), googletv: z(), androidapp: z(), other: z() }, builds = {}, eng = {};
    const add = (o, r) => { o.sessions++; o[r] = (o[r] || 0) + 1; };
    for (const x of last.values()) { add(tot, x.r); add(by[x.cls] || by.other, x.r); add(builds[x.av + (x.b ? " / " + x.b : "")] || (builds[x.av + (x.b ? " / " + x.b : "")] = z()), x.r); add(eng[x.eng] || (eng[x.eng] = z()), x.r); }
    const ev = z(); for (const x of rows) add(ev, x.r);
    return { now, mins, sessions: tot, by_class: by, by_build: builds, by_engine: eng, events: ev,
      sound_only: [...last.values()].filter((x) => x.r !== "picture").slice(-30).reverse(),
      recent: rows.slice(-20).reverse(),
      note: "One check per live channel after ~10 s of play on Fire TV / Google TV / Android TV / the Cable Android app (Prism builds from 2026-12-31 2 PM ET). A screen counts once: its latest check. picture = video size > 0 and frames decoded; sound = audio moving with no frames or no size; none = nothing moving. Decoded frames cannot see a picture hidden by the page's compositing." };
  }
  wipeTest() {
    const ids = [...this.sql.exec("SELECT id FROM air WHERE test = 1")].map((r) => r.id); let n = ids.length;
    if (ids.length) { this.sql.exec("DELETE FROM seen WHERE aid IN (SELECT id FROM air WHERE test = 1)"); this.sql.exec("DELETE FROM air WHERE test = 1"); }
    for (const [k, a] of this.air) if (a.test) { this.air.delete(k); this.byId.delete(a.id); }
    for (const [d, v] of this.live) if (v.test) { this.live.delete(d); n++; }
    for (const [s, v] of this.tel) if (v.test) { this.tel.delete(s); n++; }
    try { n += this.sql.exec("DELETE FROM pc WHERE test = 1").rowsWritten || 0; } catch (e) {}
    this.log = this.log.filter((x) => !x.test); this.saveSnap(Date.now());
    return { deleted: n, airings: ids.length };
  }
  async fetch(req) {
    const u = new URL(req.url), now = Date.now(); this.restore(now);
    if (u.pathname === "/ingest" && req.method === "POST") { let evs = []; try { evs = JSON.parse(await req.text()); } catch (e) {} return this.ingest(Array.isArray(evs) ? evs : [], now); }
    await this.tick(now);
    const test = u.searchParams.get("test") === "1";
    if (u.pathname === "/feed") return J(this.feed(+u.searchParams.get("since") || 0, test));
    if (u.pathname === "/now") return J(this.nowView(test));
    if (u.pathname === "/shows") return J(this.shows(this.range(u)));
    if (u.pathname === "/airings") return J(this.airings(this.range(u)));
    if (u.pathname === "/pc") return J(this.pcView(u));
    if (u.pathname === "/test" && req.method === "DELETE") return J(this.wipeTest());
    return J({ error: "not found" }, 404);
  }
}
