// Cloudflare Worker "cable-play" (account 6b4b77a1384887b1f8d9639169296604, https://cable-play.cable-tv.workers.dev/).
// Cable's free games + Cable+ extras (2026-12-24, Chase: "Let's add all of those"). One SQLite-backed Durable Object
// (class Play, name "all") keeps:
//   Cable Points ledger (watch minutes, daily streak, Pick 'Em, Bingo, Trivia) and redemptions (1,000 pts = 7 Cable+ days),
//   Pick 'Em events / picks / leagues / trophies, Cable Bingo winners per airing, Trivia answers (the bank and its answers
//   live only here, in trivia.js), Request Line, First Look, Premiere Night.
// Who: the viewer's Cable session (Authorization: Bearer cas_...) is checked with cable-accounts /session over the
// service binding ACCOUNTS (cached 10 min). Owners = the same two emails as cable-accounts OWNERS.
// Cable+ check (members-only actions): a Points redemption still running here, OR the account's card subscription
// (perks.json subs, by the account email's member code, same derivation as perks.js emailCode), OR the device's Cable+ code
// hash sent as "ph" that perks.json lists (each hash binds to the first account that uses it).
// Cable+ gifts (2026-12-24, Chase: Roku Beta Project members get 2 months of Cable+ free): cable-beta pushes one grant per
// paid spot to POST /svc/grant (header X-Grant-Key = Worker secret GRANT_KEY, shared with cable-beta). A grant is
// {id, src, emails[], days, start}: it runs `days` from `start` (payment confirmation) and is put on the Cable account whose
// email is one of `emails` (the Cable email, Roku email and Square checkout email from the sign-up). Applied = the account's
// plus_until (the same field a Points redemption sets) goes to max(now, plus_until, card subscription end) + the days still
// left, so an active Cable+ is extended, never overlapped. An account Cable Play hasn't seen yet gets it the first time it
// signs in to Cable (any device running the web app). Cable's owner emails are dropped (a member who typed Cable's own
// address gets it on their Roku/checkout email instead). Each grant applies once (grants.applied + ledger ref "grant:<id>").
// Roku (2026-12-24, Cable for Roku 4.1.0): GET /plus (Bearer, the Roku's own Cable session from the link-code sign-in) ->
// {on, until_s, until_txt, days, src, life, card_until_s, plus_until_s, gift} = the account's whole Cable+ entitlement in one
// answer: plus_until (Points redemptions + Roku Beta / other gifts, which this call also claims for a new account) and the
// card subscription (perks.json subs by the account's email/id member code); owners = lifetime. Seconds, not ms (Roku Integer).
// Founder (lifetime Cable+) grants (2026-12-24, Chase): a "forever" grant, owner-only, beyond the 120-day /svc/grant cap.
// Set from /studio/play/ (POST /owner/founder {who: email or account id, label}, /owner/founder/revoke {id}, GET /owner/founders).
// It binds to the account on its next sign-in (user(), like the Roku Beta gift) and makes plus() answer {src:"founder", life:true};
// /me returns founder {since,label} and play.js turns Cable+ on as "Cable+ Founder · Lifetime". Cable+ only (After Dark stays
// by hand, AD- codes). It never touches plus_until, so revoking it just stops it. Existing founder codes (perks.json forever) still work.
// Tunables: play.json on the Cable site (points, redeem options, bingo channels...), re-read every 5 minutes.
// Endpoints: see README.md. Source of truth: workers/cable-play/ in the Cable repo. ES2020 (Workers runtime).
import TRIVIA from "./trivia.js";
import { collectInit, collectRoute } from "./collect.js"; // Cable Collectibles (card packs, Golden Cable Card): see collect.js
import { soRoute, soEdge, soCreate, soLineup } from "./shoutouts.js"; // On-Air Shoutouts (Cable+), see shoutouts.js
import { fantasyInit, fantasyRoute } from "./fantasy.js"; // Fantasy Network (Cable+), all of it in fantasy.js
import { pointsInit, pointsRoute, ptsMe, earn, useItem, pconf, streakNext, liveCredit } from "./points.js"; // Cable Points v2 + Rewards Shop, see points.js

const SITE = "https://watch.cable-tv.workers.dev";
const ORIGINS = new Set([SITE, "https://chasebdillard-ai.github.io"]);
const LOCAL_RE = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/; // local test servers only (no cookies are used; Bearer tokens)
const OWNERS = new Set(["chasebdillard@icloud.com", "officialcable@protonmail.com"]);
const DAY = 86400000;
const DEF = { // play.json overrides any of these
  points: { watch_per_10min: 5, watch_daily_cap: 60, streak_daily: 10, streak_week_bonus: 50, pick_correct: 25, pick_double_mult: 2,
    pick_event_winner: 100, bingo_win: 50, trivia_correct: 5, trivia_daily_cap: 25 },
  redeem: [{ id: "plus7", cost: 500, days: 7, label: "1 week of Cable+" }, { id: "plus30", cost: 1800, days: 30, label: "1 month of Cable+" }], // Points v2 (points.js) prices
  bingo: { channels: [{ ch: "wrestlingnet" }, { ch: "wwf" }, { ch: "mynetworktv", match: "SmackDown|WWE|Wrestl" }, { ch: "spike", match: "TNA|Impact|WWE|Wrestl|UFC" }, { ch: "upn", match: "WWE|Wrestl|SmackDown" }] },
  season: { name: "2027 Season", start: "2026-12-01" },
  reqline: { per_day: 3, open_max: 10 },
};
const LIMITS = { ipWin: [12, 3600000], ipTrivia: [120, 3600000], userWrite: [240, 600000], ipRead: [600, 600000] };

function cors(origin) {
  const h = { "Vary": "Origin" };
  if (origin && (ORIGINS.has(origin) || LOCAL_RE.test(origin))) Object.assign(h, { "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Max-Age": "86400" });
  return h;
}
const J = (o, st, origin, cache) => new Response(JSON.stringify(o), { status: st || 200, headers: { "Content-Type": "application/json", "Cache-Control": cache || "no-store", ...cors(origin) } });
const E = (st, code, msg, origin, extra) => J({ code: st, error_code: code, msg, ...(extra || {}) }, st, origin);
const etDayF = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const etDay = (ms) => etDayF.format(new Date(ms == null ? Date.now() : ms));
const prevDay = (d) => { const p = d.split("-"); return new Date(Date.UTC(+p[0], p[1] - 1, +p[2] - 1, 12)).toISOString().slice(0, 10); };
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const CODE_A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function keq(a, b) { a = String(a || ""); b = String(b || ""); if (!a || a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }
function rid(n, alpha) { const a = alpha || "abcdefghijkmnpqrstuvwxyz23456789", b = crypto.getRandomValues(new Uint8Array(n)); let s = ""; for (let i = 0; i < n; i++) s += a[b[i] % a.length]; return s; }
async function sha256hex(s) { const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))); return [...b].map((x) => x.toString(16).padStart(2, "0")).join(""); }
// perks.js: cyrb53("cableperks:" + normalized code), member codes "CPS-XXXX-XXXX-XXXX" from SHA-256 of a seed
function cyrb53(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}
const perksHash = (code) => cyrb53("cableperks:" + String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""));
async function memberCode(seed) {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed))); let x = "";
  for (let i = 0; i < 12; i++) x += CODE_A[b[i] % 32];
  return "CPS-" + x.slice(0, 4) + "-" + x.slice(4, 8) + "-" + x.slice(8);
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    if (req.method === "OPTIONS") return new Response(null, { status: (ORIGINS.has(origin) || LOCAL_RE.test(origin)) ? 204 : 403, headers: cors(origin) });
    const url = new URL(req.url);
    if (url.pathname === "/" && req.method === "GET") return J({ ok: true, service: "cable-play" }, 200, origin);
    const id = env.PLAY.idFromName("all"), h = new Headers(req.headers);
    h.set("X-Client-IP", req.headers.get("CF-Connecting-IP") || "0");
    if (url.pathname.replace(/\/+$/, "") === "/so/live") return soEdge(req, () => env.PLAY.get(id).fetch(new Request(req.url, { method: "GET", headers: h })));
    return env.PLAY.get(id).fetch(new Request(req.url, { method: req.method, headers: h, body: req.method === "POST" ? await req.text() : undefined }));
  },
};

export class Play {
  constructor(state, env) {
    this.state = state; this.env = env; this.sql = state.storage.sql; this.sess = new Map(); this.cfgC = null; this.perksC = null;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS users (uid TEXT PRIMARY KEY, name TEXT, email TEXT, pts INTEGER DEFAULT 0, earned INTEGER DEFAULT 0,
      day TEXT DEFAULT '', dwatch INTEGER DEFAULT 0, dwpts INTEGER DEFAULT 0, dtriv INTEGER DEFAULT 0, lastw INTEGER DEFAULT 0, streak INTEGER DEFAULT 0, sday TEXT DEFAULT '',
      plus_until INTEGER DEFAULT 0, plus_seen INTEGER DEFAULT 0, created INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, t INTEGER, d INTEGER, k TEXT, ref TEXT, note TEXT)`);
    this.sql.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ledger_ref ON ledger(uid, ref)`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS ledger_u ON ledger(uid, t)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, title TEXT, sub TEXT, starts INTEGER, status TEXT, data TEXT, created INTEGER, updated INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS picks (eid TEXT, uid TEXT, data TEXT, t INTEGER, PRIMARY KEY (eid, uid))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS leagues (code TEXT PRIMARY KEY, name TEXT, owner TEXT, created INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS lmembers (code TEXT, uid TEXT, t INTEGER, PRIMARY KEY (code, uid))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS trophies (uid TEXT, eid TEXT, t INTEGER, PRIMARY KEY (uid, eid))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS bingo (air TEXT, who TEXT, uid TEXT, name TEXT, ch TEXT, title TEXT, t INTEGER, PRIMARY KEY (air, who))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, uid TEXT, name TEXT, email TEXT, kind TEXT, text TEXT, status TEXT, note TEXT, t INTEGER, ut INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS premieres (id TEXT PRIMARY KEY, uid TEXT, name TEXT, title TEXT, start INTEGER, slot TEXT, chname TEXT, src TEXT, created INTEGER, gone INTEGER DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS plusbind (h TEXT PRIMARY KEY, uid TEXT, t INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER, reset INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS grants (id TEXT PRIMARY KEY, src TEXT, label TEXT, days INTEGER, start INTEGER, uid TEXT DEFAULT '',
      base INTEGER DEFAULT 0, until INTEGER DEFAULT 0, applied INTEGER DEFAULT 0, state TEXT DEFAULT 'pending', test INTEGER DEFAULT 0, created INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS forever (id TEXT PRIMARY KEY, email TEXT DEFAULT '', tuid TEXT DEFAULT '', uid TEXT DEFAULT '', label TEXT DEFAULT '',
      by TEXT DEFAULT '', created INTEGER, applied INTEGER DEFAULT 0, revoked INTEGER DEFAULT 0, test INTEGER DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS gemails (email TEXT, gid TEXT, pos INTEGER, PRIMARY KEY (email, gid))`);
    collectInit(this.sql);
    fantasyInit(this);
    pointsInit(this); // Points v2: new columns/tables + the one-time halving of old balances
    this._soNew = (u, b, L) => soCreate(this, u, b, { paid: true, lineup: L }); this._soLineup = () => soLineup(this);
  }
  cors(o) { return cors(o); }
  one(q, ...a) { const r = this.sql.exec(q, ...a).toArray(); return r.length ? r[0] : null; }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  kvGet(k, d) { const r = this.one("SELECT v FROM kv WHERE k=?", k); if (!r) return d; try { return JSON.parse(r.v); } catch (e) { return d; } }
  kvSet(k, v) { this.sql.exec("INSERT INTO kv (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, JSON.stringify(v)); }
  hit(kind, key) { // true = over the limit
    const [max, win] = LIMITS[kind], k = kind + ":" + key, now = Date.now(), r = this.one("SELECT n, reset FROM rl WHERE k=?", k);
    if (!r || r.reset <= now) { this.sql.exec("INSERT INTO rl (k,n,reset) VALUES (?,1,?) ON CONFLICT(k) DO UPDATE SET n=1, reset=excluded.reset", k, now + win); return false; }
    if (r.n >= max) return true;
    this.sql.exec("UPDATE rl SET n=n+1 WHERE k=?", k); return false;
  }
  async cfg() {
    const now = Date.now();
    if (this.cfgC && now - this.cfgC.t < 300000) return this.cfgC.v;
    let j = null;
    try { const r = await fetch(SITE + "/play.json?" + Math.floor(now / 300000), { cf: { cacheTtl: 60 } }); if (r.ok) j = await r.json(); } catch (e) {}
    const v = JSON.parse(JSON.stringify(DEF));
    if (j && typeof j === "object") {
      if (j.points && typeof j.points === "object") for (const k in v.points) if (Number.isFinite(+j.points[k]) && +j.points[k] >= 0) v.points[k] = +j.points[k];
      if (false && Array.isArray(j.redeem) && j.redeem.length) v.redeem = j.redeem.filter((x) => x && x.id && +x.cost > 0 && +x.days > 0 && +x.days <= 31).map((x) => ({ id: clean(x.id, 20), cost: Math.round(+x.cost), days: +x.days, label: clean(x.label || (x.days + " days of Cable+"), 60) }));
      if (j.bingo && Array.isArray(j.bingo.channels)) v.bingo.channels = j.bingo.channels.filter((x) => x && x.ch && x.ch !== "afterdark");
      if (j.season && j.season.start) v.season = { name: clean(j.season.name || "Season", 40), start: clean(j.season.start, 10) };
      if (j.reqline) for (const k in v.reqline) if (+j.reqline[k] > 0) v.reqline[k] = +j.reqline[k];
      if (j.collect && typeof j.collect === "object") v.collect = j.collect; // Cable Collectibles tunables (clamped in collect.js)
      if (j.points2 && typeof j.points2 === "object") v.points2 = j.points2; // Points v2 tunables (clamped in points.js)
    }
    this.cfgC = { t: now, v: v }; return v;
  }
  async perks() {
    const now = Date.now();
    if (this.perksC && now - this.perksC.t < 300000) return this.perksC.v;
    let j = null;
    try { const r = await fetch(SITE + "/perks.json?" + Math.floor(now / 300000)); if (r.ok) j = await r.json(); } catch (e) {}
    if (!j && this.perksC) return this.perksC.v;
    this.perksC = { t: now, v: j || {} }; return this.perksC.v;
  }

  // ---- who is asking ----
  async user(req) {
    const a = req.headers.get("Authorization") || "", t = a.startsWith("Bearer ") ? a.slice(7).trim() : "";
    if (!/^cas_[A-Za-z0-9_-]{20,80}$/.test(t)) return null;
    const now = Date.now(), c = this.sess.get(t);
    if (c && c.exp > now) return c.u;
    let u = null;
    try {
      const r = await this.env.ACCOUNTS.fetch("https://cable-accounts/session", { headers: { Authorization: "Bearer " + t } });
      if (r.ok) { const j = await r.json(); if (j && j.user && j.user.id) u = { id: String(j.user.id).toLowerCase(), email: String(j.user.email || "").toLowerCase(), name: clean((j.user.user_metadata || {}).display_name || String(j.user.email || "").split("@")[0], 40) || "Viewer" }; }
      else if (r.status !== 401) return c ? c.u : null; // accounts hiccup: don't sign anyone out for it
    } catch (e) { return c ? c.u : null; }
    if (this.sess.size > 5000) this.sess.clear();
    this.sess.set(t, { u, exp: now + (u ? 600000 : 60000) });
    if (u) {
      u.owner = OWNERS.has(u.email);
      this.sql.exec("INSERT INTO users (uid,name,email,created) VALUES (?,?,?,?) ON CONFLICT(uid) DO UPDATE SET name=excluded.name, email=excluded.email", u.id, u.name, u.email, now);
      try { await this.claim(u); } catch (e) {} // Cable+ gifts waiting for this email (Roku Beta)
      try { this.sql.exec("UPDATE forever SET uid=?, applied=? WHERE revoked=0 AND uid='' AND ((email<>'' AND email=?) OR tuid=?)", u.id, now, u.email, u.id); } catch (e) {} // founder grants
    }
    return u;
  }
  // ---- Cable+ gifts (Roku Beta) ----
  async cardUntil(u) { // the account's card subscription end (perks.json subs), 0 if none
    const now = Date.now(), P = await this.perks(), subs = P.subs && typeof P.subs === "object" ? P.subs : {}, rev = new Set(P.revoked || []);
    let best = 0;
    for (const seed of [u.email ? "cable-perks-email:" + u.email : "", "cable-perks-acct:" + u.id]) {
      if (!seed) continue; const h = perksHash(await memberCode(seed));
      if (+subs[h] > now && !rev.has(h) && +subs[h] > best) best = +subs[h];
    }
    return best;
  }
  async claim(u) { // apply every pending grant listed under this account's email
    if (!u || !u.email) return [];
    const gs = this.all("SELECT g.* FROM grants g JOIN gemails e ON e.gid=g.id WHERE e.email=? AND g.applied=0", u.email);
    const out = []; for (const g of gs) out.push(await this.applyGrant(g, u));
    return out;
  }
  async applyGrant(g, u) {
    const card = await this.cardUntil(u); // async first; the writes below run without awaiting (one DO turn, atomic)
    const cur = this.one("SELECT * FROM grants WHERE id=?", g.id);
    if (!cur || cur.applied) return this.grantOut(cur);
    const now = Date.now(), left = cur.start + cur.days * DAY - now;
    if (left <= 0) { this.sql.exec("UPDATE grants SET state='expired', applied=?, uid=? WHERE id=?", now, u.id, cur.id); return this.grantOut(this.one("SELECT * FROM grants WHERE id=?", cur.id)); }
    try { this.sql.exec("INSERT INTO ledger (uid,t,d,k,ref,note) VALUES (?,?,?,?,?,?)", u.id, now, 0, "gift", "grant:" + cur.id, clean(cur.label || "Cable+ gift", 120)); }
    catch (e) { this.sql.exec("UPDATE grants SET applied=?, uid=?, state='granted' WHERE id=?", now, u.id, cur.id); return this.grantOut(this.one("SELECT * FROM grants WHERE id=?", cur.id)); } // already given
    const r = this.row(u.id) || { plus_until: 0 }, base = Math.max(now, +r.plus_until || 0, card), until = base + left;
    this.sql.exec("UPDATE users SET plus_until=? WHERE uid=?", until, u.id);
    this.sql.exec("UPDATE grants SET applied=?, uid=?, base=?, until=?, state='granted' WHERE id=?", now, u.id, base, until, cur.id);
    return this.grantOut(this.one("SELECT * FROM grants WHERE id=?", cur.id));
  }
  grantOut(g) {
    if (!g) return { state: "none" };
    return { id: g.id, state: g.state, start: g.start, days: g.days, until: g.until || 0, base: g.base || 0, applied: g.applied || 0, ends_if_pending: g.start + g.days * DAY,
      extended: !!(g.base && g.applied && g.base > g.applied + 60000) };
  }
  async svc(req, p, b, origin) { // cable-beta only (secret GRANT_KEY)
    const k = req.headers.get("X-Grant-Key") || "";
    if (!this.env.GRANT_KEY || !keq(k, this.env.GRANT_KEY)) return E(401, "unauthorized", "Unauthorized.", origin);
    if (p === "/svc/grant") {
      const out = [], now = Date.now();
      for (const x of (Array.isArray(b.grants) ? b.grants : []).slice(0, 100)) {
        const id = clean(x.id, 60), days = Math.round(+x.days), start = Math.round(+x.start);
        const emails = [...new Set((Array.isArray(x.emails) ? x.emails : []).map((e) => String(e || "").trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 254 && !OWNERS.has(e)))].slice(0, 4); // never Cable's own accounts (always Cable+)
        if (!/^[a-z]+:[A-Za-z0-9-]{4,40}$/.test(id) || !(days >= 1 && days <= 120) || !(start > 1.7e12 && start <= now + 60000) || !emails.length) { out.push({ id, state: "invalid" }); continue; }
        this.sql.exec("INSERT OR IGNORE INTO grants (id,src,label,days,start,test,created) VALUES (?,?,?,?,?,?,?)", id, clean(x.src || id.split(":")[0], 20), clean(x.label, 120), days, start, x.test ? 1 : 0, now);
        emails.forEach((e, i) => this.sql.exec("INSERT OR IGNORE INTO gemails (email,gid,pos) VALUES (?,?,?)", e, id, i));
        let g = this.one("SELECT * FROM grants WHERE id=?", id);
        if (!g.applied) { // an account Cable Play already knows under one of the emails (first email wins)
          for (const e of emails) { const r = this.one("SELECT uid, name, email FROM users WHERE email=?", e); if (r) { g = null; out.push(await this.applyGrant({ id }, { id: r.uid, email: r.email, name: r.name })); break; } }
          if (g) out.push(this.grantOut(g));
        } else out.push(this.grantOut(g));
      }
      return J({ ok: true, grants: out }, 200, origin);
    }
    if (p === "/svc/purge-test") { // QA: test grants and whatever they gave
      const gs = this.all("SELECT * FROM grants WHERE test=1"); let n = 0;
      for (const g of gs) {
        if (g.uid && g.state === "granted") { this.sql.exec("UPDATE users SET plus_until=MAX(0, plus_until-(?)) WHERE uid=?", Math.max(0, g.until - Math.max(g.base, Date.now())), g.uid); this.sql.exec("DELETE FROM ledger WHERE uid=? AND ref=?", g.uid, "grant:" + g.id); }
        this.sql.exec("DELETE FROM gemails WHERE gid=?", g.id); this.sql.exec("DELETE FROM grants WHERE id=?", g.id); n++;
      }
      const tu = this.all("SELECT uid FROM users WHERE email LIKE 'test-%'").map((r) => r.uid);
      for (const id of tu) { this.sql.exec("DELETE FROM ledger WHERE uid=?", id); this.sql.exec("DELETE FROM users WHERE uid=?", id); }
      return J({ ok: true, grants: n, test_users: tu.length, left: this.one("SELECT COUNT(*) n FROM grants").n }, 200, origin);
    }
    if (p === "/svc/grants") return J({ grants: this.all("SELECT * FROM grants ORDER BY created").map((g) => this.grantOut(g)) }, 200, origin);
    return E(404, "not_found", "Not found.", origin);
  }
  row(uid) { return this.one("SELECT * FROM users WHERE uid=?", uid); }
  lifeOf(u) { // a running founder (forever) grant for this account, or null
    if (!u || !u.id) return null;
    return this.one("SELECT * FROM forever WHERE revoked=0 AND (uid=? OR tuid=? OR (email<>'' AND email=?)) ORDER BY created LIMIT 1", u.id, u.id, u.email || "\u0000");
  }
  foundersOut() {
    return this.all("SELECT f.*, u.name AS uname, u.email AS uemail FROM forever f LEFT JOIN users u ON u.uid=(CASE WHEN f.uid<>'' THEN f.uid ELSE f.tuid END) ORDER BY f.revoked>0, f.created DESC LIMIT 300")
      .map((f) => ({ id: f.id, email: f.email || f.uemail || "", account: f.uid || f.tuid || "", name: f.uname || "", label: f.label, created: f.created, applied: f.applied, revoked: f.revoked,
        state: f.revoked ? "revoked" : f.uid ? "on" : "waiting" }));
  }
  // Cable+ for this account right now? -> {on, src, until}
  async plus(u, ph) {
    const now = Date.now(), r = this.row(u.id);
    if (u.owner) return { on: true, src: "owner", until: 0 }; // Cable's owners (their founder codes are public hashes)
    if (this.lifeOf(u)) return { on: true, src: "founder", until: 0, life: true }; // founder grant: lifetime Cable+
    if (r && r.plus_until > now) return { on: true, src: "points", until: r.plus_until };
    const P = await this.perks(), subs = P.subs && typeof P.subs === "object" ? P.subs : {}, rev = new Set(P.revoked || []);
    if (u.email) { const h = perksHash(await memberCode("cable-perks-email:" + u.email)); if (+subs[h] > now && !rev.has(h)) return this.seen(u, { on: true, src: "card", until: +subs[h] }); }
    { const h = perksHash(await memberCode("cable-perks-acct:" + u.id)); if (+subs[h] > now && !rev.has(h)) return this.seen(u, { on: true, src: "card", until: +subs[h] }); }
    ph = String(ph || "");
    if (/^[0-9a-f]{6,16}$/.test(ph) && !rev.has(ph)) {
      const listed = (P.forever || []).includes(ph) || (P.codes || []).includes(ph) || (P.codes90 || []).includes(ph) || (P.codes365 || []).includes(ph) || +subs[ph] > now;
      if (listed) {
        const b = this.one("SELECT uid FROM plusbind WHERE h=?", ph);
        if (!b) this.sql.exec("INSERT INTO plusbind (h,uid,t) VALUES (?,?,?)", ph, u.id, now);
        if (!b || b.uid === u.id) return this.seen(u, { on: true, src: "code", until: 0 });
      }
    }
    if (r && r.plus_seen > now - 2 * DAY && !ph) return { on: true, src: "recent", until: 0 }; // seen as a member in the last 2 days
    return { on: false, src: "", until: 0 };
  }
  async rokuPlus(u) { // see the header: everything that turns Cable+ on for this account, as one expiry
    const now = Date.now(), r = this.row(u.id) || { plus_until: 0 }, card = await this.cardUntil(u), pu = +r.plus_until > now ? +r.plus_until : 0, gift = this.giftOf(u.id);
    const S = (ms) => Math.floor(ms / 1000), fmt = (ms) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" }).format(new Date(ms));
    const base = { card_until_s: S(card), plus_until_s: S(pu), gift: gift ? { src: gift.src, until_s: S(gift.until) } : null };
    if (u.owner) return Object.assign({ on: true, life: true, src: "owner", until_s: 0, until_txt: "", days: 0 }, base);
    if (this.lifeOf(u)) return Object.assign({ on: true, life: true, src: "founder", until_s: 0, until_txt: "", days: 0 }, base); // founder grants (autoperks) on Roku too
    const until = Math.max(pu, card);
    if (until <= now) return Object.assign({ on: false, life: false, src: "", until_s: 0, until_txt: "", days: 0 }, base);
    const src = card >= pu ? "card" : (gift && gift.until >= pu - 60000 ? gift.src : "points");
    return Object.assign({ on: true, life: false, src, until_s: S(until), until_txt: fmt(until), days: Math.ceil((until - now) / DAY) }, base);
  }
  seen(u, p) { this.sql.exec("UPDATE users SET plus_seen=? WHERE uid=?", Date.now(), u.id); return p; }

  // ---- points ledger ----
  dayRoll(r) { // reset the per-day counters on a new ET day
    const d = etDay(); if (r.day === d) return r;
    this.sql.exec("UPDATE users SET day=?, dwatch=0, dwpts=0, dtriv=0, dearn=0, dlive=0, liveask=0 WHERE uid=?", d, r.uid);
    return Object.assign(r, { day: d, dwatch: 0, dwpts: 0, dtriv: 0, dearn: 0, dlive: 0, liveask: 0 });
  }
  give(uid, d, k, ref, note) { // returns true when written (ref makes it once only)
    d = Math.round(d); if (!d) return false;
    try { this.sql.exec("INSERT INTO ledger (uid,t,d,k,ref,note) VALUES (?,?,?,?,?,?)", uid, Date.now(), d, k, ref || null, clean(note, 120)); }
    catch (e) { return false; } // duplicate ref
    this.sql.exec("UPDATE users SET pts=pts+?, earned=earned+? WHERE uid=?", d, d > 0 ? d : 0, uid);
    return true;
  }
  async me(u, ph) {
    const c = await this.cfg(), r = this.dayRoll(this.row(u.id)), p = await this.plus(u, ph);
    const recent = this.all("SELECT t, d, k, note FROM ledger WHERE uid=? ORDER BY id DESC LIMIT 12", u.id);
    const tro = this.all("SELECT t.eid, e.title, t.t FROM trophies t LEFT JOIN events e ON e.id=t.eid WHERE t.uid=? ORDER BY t.t DESC", u.id);
    const v2 = await ptsMe(this, u, ph), r2 = this.row(u.id) || r;
    return { ...v2, u: { id: u.id, name: u.name, owner: !!u.owner }, pts: r2.pts, earned: r.earned, streak: r.sday === etDay() || r.sday === prevDay(etDay()) ? r.streak : 0, checked: r.sday === etDay(),
      today_v1: { watch_pts: r.dwpts, watch_cap: c.points.watch_daily_cap, trivia: r.dtriv, trivia_cap: c.points.trivia_daily_cap },
      plus: p, plus_until: r2.plus_until, gift: this.giftOf(u.id), founder: this.founderOf(u), trophies: tro, recent: this.all("SELECT t, d, k, note FROM ledger WHERE uid=? ORDER BY id DESC LIMIT 12", u.id), redeem: c.redeem, rates_v1: c.points };
  }
  founderOf(u) { const f = this.lifeOf(u); return f ? { since: f.applied || f.created, label: f.label || "" } : null; }
  giftOf(uid) { // the latest Cable+ gift still running on this account (the app names it), or null
    const g = this.one("SELECT src, until FROM grants WHERE uid=? AND state='granted' AND until>? ORDER BY until DESC LIMIT 1", uid, Date.now());
    return g ? { src: g.src, until: g.until } : null;
  }

  async fetch(req) {
    const url = new URL(req.url), p = url.pathname.replace(/\/+$/, "") || "/", origin = req.headers.get("Origin") || "", ip = req.headers.get("X-Client-IP") || "0";
    let b = {};
    if (req.method === "POST") { try { const tx = await req.text(); if (tx.length > 20000) return E(413, "too_large", "Too much.", origin); b = tx ? JSON.parse(tx) : {}; } catch (e) { return E(400, "bad_json", "Bad request.", origin); } }
    if (!b || typeof b !== "object") b = {};
    try {
      if (p.startsWith("/so/")) return await soRoute(this, req, p, b, url, origin, ip, { J, E, clean }); // On-Air Shoutouts
      if (p === "/fantasy" || p.startsWith("/fantasy/")) return await fantasyRoute(this, req, p, b, url, origin, ip);
      // ---------- public ----------
      if (req.method === "GET") {
        if (this.hit("ipRead", ip)) return E(429, "slow_down", "Too many requests. Try again in a few minutes.", origin);
        if (p === "/firstlook") return J({ items: this.firstLook(), now: Date.now() }, 200, origin, "public, max-age=60");
        if (p === "/trivia/shows") return J({ shows: [...new Set(TRIVIA.map((q) => q.s))] }, 200, origin, "public, max-age=3600");
        if (p === "/trivia/q") return this.triviaQ(url, origin);
        if (p === "/bingo/winners") return this.bingoWinners(url.searchParams.get("air") || "", origin);
        if (p.startsWith("/premiere/")) return this.premiereGet(p.slice(10), origin);
      }
      if (req.method === "GET" && p === "/shop/items") return await pointsRoute(this, req, p, b, url, origin, null, { J, E, clean });
      if (req.method === "POST" && p === "/trivia/a") return await this.triviaA(req, b, ip, origin);
      if (req.method === "POST" && p === "/bingo/win") return await this.bingoWin(req, b, ip, origin);
      if (p === "/pickem" && req.method === "GET") return await this.pickem(req, url, origin);
      if (p === "/pickem/board" && req.method === "GET") return await this.board(req, url, origin);

      { const cr = await collectRoute(this, req, p, b, url, origin, () => this.user(req)); if (cr) return cr; } // /cards/*, /owner/cards/*, /svc/cards/*
      if (req.method === "POST" && p.startsWith("/svc/")) return await this.svc(req, p, b, origin);
      // ---------- signed in ----------
      const u = await this.user(req);
      if (!u) return E(401, "signin", "Sign in to your Cable account first.", origin);
      if (req.method === "POST" && this.hit("userWrite", u.id)) return E(429, "slow_down", "Too many requests. Try again in a few minutes.", origin);
      if (p === "/me") return J(await this.me(u, b.ph || url.searchParams.get("ph")), 200, origin);
      if (req.method === "POST" && p === "/trivia/lifeline") return await this.lifeline(u, b, origin);
      { const pr = await pointsRoute(this, req, p, b, url, origin, u, { J, E, clean }); if (pr) return pr; } // /shop/*, /earn/*, /owner/shop*
      if (p === "/plus") return J(await this.rokuPlus(u), 200, origin);
      if (req.method === "POST") {
        if (p === "/checkin") return await this.checkin(u, b, origin);
        if (p === "/watch") return await this.watch(u, b, origin);
        if (p === "/redeem") return await this.redeem(u, b, origin);
        if (p === "/pickem/pick") return await this.pick(u, b, origin);
        if (p === "/league/create") return await this.leagueCreate(u, b, origin);
        if (p === "/league/join") return this.leagueJoin(u, b, origin);
        if (p === "/league/leave") { this.sql.exec("DELETE FROM lmembers WHERE code=? AND uid=?", clean(b.code, 6).toUpperCase(), u.id); return J({ ok: true, leagues: this.myLeagues(u) }, 200, origin); }
        if (p === "/req") return await this.reqAdd(u, b, origin);
        if (p === "/premiere") return await this.premiereAdd(u, b, origin);
        if (p === "/premiere/cancel") { this.sql.exec("UPDATE premieres SET gone=1 WHERE id=? AND uid=?", clean(b.id, 10), u.id); return J({ ok: true, mine: this.myPremieres(u) }, 200, origin); }
      }
      if (req.method === "GET") {
        if (p === "/leagues") return J({ leagues: this.myLeagues(u) }, 200, origin);
        if (p === "/req") return J({ items: this.all("SELECT id, kind, text, status, note, t, ut FROM requests WHERE uid=? ORDER BY t DESC LIMIT 30", u.id) }, 200, origin);
        if (p === "/premieres") return J({ mine: this.myPremieres(u) }, 200, origin);
      }
      // ---------- owner ----------
      if (p.startsWith("/owner/")) {
        if (!u.owner) return E(403, "private", "Private.", origin);
        return await this.owner(u, req, p, b, url, origin);
      }
      return E(404, "not_found", "Not found.", origin);
    } catch (e) {
      return E(500, "server_error", "Something went wrong. Try again.", origin, { d: String(e && e.message || e).slice(0, 160) });
    }
  }

  // ---------- points: streak, watch minutes, redeem ----------
  async checkin(u, b, origin) { // Points v2: daily login (capped) + 7-day streak bonus (uncapped); a streak saver covers one missed day
    const c = await pconf(this), pl = await this.plus(u, b.ph); this._pc = c;
    await ptsMe(this, u, b.ph); // runs the 90-day expiry check before this login counts
    const r = this.row(u.id), d = etDay(), now = Date.now();
    this.sql.exec("UPDATE users SET last_login=? WHERE uid=?", now, u.id);
    if (r.sday === d) return J({ ok: true, streak: r.streak, got: 0, pts: r.pts }, 200, origin);
    const has = !!this.one("SELECT n FROM pinv WHERE uid=? AND item='streaksaver' AND n>0", u.id), nx = streakNext(r.sday, d, r.streak, has);
    if (nx.saver) useItem(this, u.id, "streaksaver", "Streak saver kept your " + r.streak + "-day streak");
    this.sql.exec("UPDATE users SET streak=?, sday=? WHERE uid=?", nx.s, d, u.id);
    let got = 0; const e1 = earn(this, u.id, pl.on, "login", "st:" + d, "Daily login \u00b7 day " + nx.s, 1, "streak"); got += e1.got;
    if (nx.s % 7 === 0) got += earn(this, u.id, pl.on, "streak7", "sw:" + d, nx.s + "-day streak bonus", 1, "streak").got;
    return J({ ok: true, streak: nx.s, got, saver: nx.saver, pts: this.row(u.id).pts, today: this.row(u.id).dearn }, 200, origin);
  }
  async watch(u, b, origin) {
    // Points v2: one ping per 5 minutes of real live watching (credit = minutes since the last ping, max 5). Every 30 live minutes
    // earn live30 automatically (daily cap applies). "Still watching?" is only the idle check now (Dec 26 2026, Chase): after
    // points2.still_min (default 360 = 6 h) of continuous live viewing without a confirmation, pings answer ask:true and stop
    // earning until the tap (POST /earn/live) confirms, which also credits the minutes banked meanwhile (max 2 blocks).
    // A new viewing session (no ping for 12+ minutes) starts the 6 h clock fresh. auto:1 tells new apps this worker credits by itself.
    const c = await pconf(this), now = Date.now(); this._pc = c;
    const r0 = this.row(u.id); if (!r0) return J({ ok: true, got: 0 }, 200, origin);
    const r = this.dayRoll(r0);
    const el = r.lastw ? Math.floor((now - r.lastw) / 60000) : 5, mins = Math.max(0, Math.min(5, el, Math.round(+b.m || 0)));
    if (b.od) { this.sql.exec("UPDATE users SET lastw=? WHERE uid=?", now, u.id); return J({ ok: true, got: 0, pts: r.pts, auto: 1 }, 200, origin); }
    if (mins < 1) { const x = this.row(u.id); return J({ ok: true, got: 0, pts: x.pts, live_min: x.dlive, ask: !!x.liveask, auto: 1, still: c.still_min }, 200, origin); }
    // Carry the leftover seconds when every whole minute since the last ping was credited, so a ping a few ms short of 5:00 (web, 300 s)
    // doesn't lose a minute; after a gap or a capped credit start fresh from now. Never credits more than real elapsed time.
    const lw = r.lastw && el === mins ? r.lastw + mins * 60000 : now;
    const fresh = !r.lastw || now - r.lastw > 12 * 60000, lok = fresh || !r.lastok ? now - mins * 60000 : r.lastok; // the first ping covers the 5 minutes before it
    let dl = Math.min((r.dlive || 0) + mins, c.live_block_min * 2), ask = now - lok >= c.still_min * 60000 ? 1 : 0, got = 0, capped = false;
    if (!ask && dl >= c.live_block_min) { const x = liveCredit(this, u.id, (await this.plus(u, b.ph)).on, dl, c, now); dl = x.dl; got = x.got; capped = x.capped; }
    this.sql.exec("UPDATE users SET dwatch=dwatch+?, dlive=?, liveask=?, lastw=?, lastok=? WHERE uid=?", mins, dl, ask, lw, lok, u.id);
    const x = this.row(u.id);
    return J({ ok: true, got, capped, pts: x.pts, today: x.dearn, live_min: dl, ask: !!ask, block: c.live_block_min, auto: 1, still: c.still_min }, 200, origin);
  }
  async redeem(u, b, origin) { // old app builds: "redeem" = buy Cable+ time in the Points Shop (same rules: once per month)
    const id = b.id === "plus30" ? "plus30" : "plus7", url = new URL("https://cable-play/shop/buy");
    return await pointsRoute(this, new Request(url, { method: "POST" }), "/shop/buy", { item: id, ph: b.ph }, url, origin, u, { J, E, clean });
  }
  async lifeline(u, b, origin) { // Trivia lifeline: two wrong answers to hide (uses one)
    const q = TRIVIA.find((x) => x.id === b.id); if (!q) return E(404, "none", "That question is gone.", origin);
    if (!useItem(this, u.id, "lifeline", "Trivia lifeline \u00b7 " + q.s)) return E(400, "none_left", "You don\u2019t have a Trivia lifeline. Get one in the Points Shop.", origin);
    const wrong = q.a.map((_, i) => i).filter((i) => i !== q.c); for (let i = wrong.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [wrong[i], wrong[j]] = [wrong[j], wrong[i]]; }
    return J({ ok: true, hide: wrong.slice(0, Math.min(2, wrong.length - 1 >= 1 ? 2 : wrong.length)), left: (this.one("SELECT n FROM pinv WHERE uid=? AND item='lifeline'", u.id) || { n: 0 }).n }, 200, origin);
  }

  // ---------- Trivia Break ----------
  triviaQ(url, origin) {
    const s = clean(url.searchParams.get("s"), 80).toLowerCase(), x = new Set(String(url.searchParams.get("x") || "").split(",").filter(Boolean));
    let L = TRIVIA.filter((q) => q.s.toLowerCase() === s); if (!L.length) return E(404, "none", "No questions for that show.", origin);
    const fresh = L.filter((q) => !x.has(q.id)); if (fresh.length) L = fresh;
    const q = L[Math.floor(Math.random() * L.length)];
    return J({ id: q.id, s: q.s, q: q.q, a: q.a }, 200, origin);
  }
  async triviaA(req, b, ip, origin) {
    if (this.hit("ipTrivia", ip)) return E(429, "slow_down", "Too many answers. Try again later.", origin);
    const q = TRIVIA.find((x) => x.id === b.id); if (!q) return E(404, "none", "That question is gone.", origin);
    const ok = +b.c === q.c; let got = 0, pts = null;
    const u = ok ? await this.user(req) : null;
    if (u) {
      const pc = await pconf(this), pl = await this.plus(u, b.ph); this._pc = pc; // Points v2: a right answer = a Trivia win (capped per day)
      got = earn(this, u.id, pl.on, "trivia", "tv:" + q.id + ":" + etDay(), "Trivia: " + q.s).got;
      pts = this.row(u.id).pts;
    }
    return J({ ok, c: q.c, got, pts }, 200, origin);
  }

  // ---------- Cable Bingo ----------
  async bingoWin(req, b, ip, origin) {
    const c = await this.cfg(), ch = clean(b.ch, 40), start = Math.floor(+b.start || 0), title = clean(b.title, 90), dev = clean(b.dev, 40), now = Date.now() / 1000;
    const rule = c.bingo.channels.find((x) => x.ch === ch);
    if (!rule || ch === "afterdark") return E(400, "not_bingo", "Bingo isn't on for this show.", origin);
    if (rule.match) { let re = null; try { re = new RegExp(rule.match, "i"); } catch (e) {} if (re && !re.test(title)) return E(400, "not_bingo", "Bingo isn't on for this show.", origin); }
    if (!(start > now - 6 * 3600 && start < now + 120)) return E(400, "not_live", "This airing isn't on right now.", origin);
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(dev)) return E(400, "bad_dev", "Bad request.", origin);
    const marks = Array.isArray(b.marks) ? b.marks.filter((x) => Number.isInteger(x) && x >= 0 && x < 25) : [];
    if (!hasLine(marks)) return E(400, "no_bingo", "That card doesn't have a BINGO yet.", origin);
    if (this.hit("ipWin", ip)) return E(429, "slow_down", "Too many wins from here. Try again later.", origin);
    const air = ch + ":" + start, u = await this.user(req), pc = await pconf(this), pl = u ? await this.plus(u, b.ph) : { on: false }; this._pc = pc;
    const fs = Number.isInteger(b.fs) && b.fs >= 0 && b.fs < 25 && b.fs !== 12 ? b.fs : -1; // a Bingo free square from the Points Shop
    if (fs >= 0 && (!u || !this.one("SELECT n FROM pinv WHERE uid=? AND item='bingofree' AND n>0", u.id))) return E(400, "no_free", "You don\u2019t have a Bingo free square.", origin);
    if (this.one("SELECT who FROM bingo WHERE air=? AND (who=? OR (uid IS NOT NULL AND uid=?))", air, "d:" + dev, u ? u.id : "-")) return J({ ok: true, dup: true, winners: this.winners(air) }, 200, origin);
    const name = u ? u.name : "Viewer " + (await sha256hex(dev)).slice(0, 4).toUpperCase();
    this.sql.exec("INSERT INTO bingo (air,who,uid,name,ch,title,t) VALUES (?,?,?,?,?,?,?)", air, "d:" + dev, u ? u.id : null, name, ch, title, Date.now());
    const place = this.one("SELECT COUNT(*) n FROM bingo WHERE air=?", air).n;
    let got = 0; if (u) { got = earn(this, u.id, pl.on, "bingo", "bg:" + air, "BINGO on " + (title || ch)).got; if (fs >= 0) useItem(this, u.id, "bingofree", "Bingo free square \u00b7 " + (title || ch)); }
    return J({ ok: true, place, got, pts: u ? this.row(u.id).pts : null, winners: this.winners(air) }, 200, origin);
  }
  winners(air) { return this.all("SELECT name, t FROM bingo WHERE air=? ORDER BY t LIMIT 50", air); }
  bingoWinners(air, origin) { return J({ air, winners: this.winners(clean(air, 80)) }, 200, origin, "public, max-age=10"); }

  // ---------- Pick 'Em ----------
  evOut(e, full) {
    let d = {}; try { d = JSON.parse(e.data || "{}"); } catch (x) {}
    return { id: e.id, title: e.title, sub: e.sub, starts: e.starts, status: e.status, locked: Date.now() >= e.starts, matches: (d.matches || []).map((m) => ({ id: m.id, q: m.q, opts: m.opts, w: m.w == null ? null : m.w })), img: d.img || "", n: full ? this.one("SELECT COUNT(*) n FROM picks WHERE eid=?", e.id).n : undefined };
  }
  async pickem(req, url, origin) {
    const u = await this.user(req), now = Date.now();
    const evs = this.all("SELECT * FROM events WHERE status<>'draft' AND (starts > ? OR updated > ? OR status<>'final') ORDER BY starts LIMIT 40", now - 120 * DAY, now - 30 * DAY).map((e) => this.evOut(e, true));
    const out = { events: evs, now, season: (await this.cfg()).season.name };
    if (u) {
      out.mine = {}; for (const r of this.all("SELECT eid, data FROM picks WHERE uid=?", u.id)) { try { out.mine[r.eid] = JSON.parse(r.data); } catch (e) {} }
      out.leagues = this.myLeagues(u); out.signed = true;
      out.plus = (await this.plus(u, url.searchParams.get("ph"))).on;
    }
    return J(out, 200, origin);
  }
  async pick(u, b, origin) {
    const e = this.one("SELECT * FROM events WHERE id=?", clean(b.e, 20)); if (!e || e.status === "draft") return E(404, "none", "That event is gone.", origin);
    const ev = this.evOut(e), m = {}, src = b.m && typeof b.m === "object" ? b.m : {};
    if (Date.now() >= e.starts || e.status === "final") { // locked: a Points Shop mulligan changes one pick (that match has no result yet)
      if (e.status === "final" || !b.mull) return E(400, "locked", "Picks are locked. This event has started.", origin);
      const old = this.one("SELECT data FROM picks WHERE eid=? AND uid=?", e.id, u.id); let od = { m: {}, dbl: "" }; try { if (old) od = JSON.parse(old.data); } catch (x) {}
      const mt = ev.matches.find((x) => x.id === b.mull), v = mt ? src[mt.id] : null;
      if (!mt || mt.w != null) return E(400, "decided", "That match already has a result.", origin);
      if (!(Number.isInteger(v) && v >= 0 && v < mt.opts.length) || (od.m || {})[mt.id] === v) return E(400, "same", "Pick a different winner for that match.", origin);
      if (!useItem(this, u.id, "mulligan", "Pick \u2019Em mulligan \u00b7 " + e.title)) return E(400, "none_left", "You don\u2019t have a mulligan. Get one in the Points Shop.", origin);
      od.m = od.m || {}; od.m[mt.id] = v;
      this.sql.exec("INSERT INTO picks (eid,uid,data,t) VALUES (?,?,?,?) ON CONFLICT(eid,uid) DO UPDATE SET data=excluded.data, t=excluded.t", e.id, u.id, JSON.stringify(od), Date.now());
      return J({ ok: true, mine: od, mulligan: true }, 200, origin);
    }
    for (const x of ev.matches) { const v = src[x.id]; if (Number.isInteger(v) && v >= 0 && v < x.opts.length) m[x.id] = v; }
    let dbl = "";
    if (b.dbl && ev.matches.some((x) => x.id === b.dbl) && m[b.dbl] != null) {
      if (!(await this.plus(u, b.ph)).on) return E(403, "plus", "Double-points picks are a Cable+ feature.", origin);
      dbl = b.dbl;
    }
    const d = { m, dbl };
    this.sql.exec("INSERT INTO picks (eid,uid,data,t) VALUES (?,?,?,?) ON CONFLICT(eid,uid) DO UPDATE SET data=excluded.data, t=excluded.t", e.id, u.id, JSON.stringify(d), Date.now());
    return J({ ok: true, mine: d }, 200, origin);
  }
  scoreOf(ev, pk, P) { // points a pick set earns with the results so far
    let s = 0, right = 0;
    for (const x of ev.matches) if (x.w != null && pk.m && pk.m[x.id] === x.w) { right++; s += P.pick_correct * (pk.dbl === x.id ? P.pick_double_mult : 1); }
    return { s, right };
  }
  async board(req, url, origin) {
    const u = await this.user(req), P = (await this.cfg()).points, eid = clean(url.searchParams.get("e") || "season", 20), lg = clean(url.searchParams.get("l"), 6).toUpperCase();
    let evs;
    if (eid === "season") { const st = Date.parse((await this.cfg()).season.start + "T00:00:00Z") || 0; evs = this.all("SELECT * FROM events WHERE status<>'draft' AND starts>=?", st); }
    else evs = this.all("SELECT * FROM events WHERE id=? AND status<>'draft'", eid);
    let members = null; if (lg) { members = new Set(this.all("SELECT uid FROM lmembers WHERE code=?", lg).map((r) => r.uid)); if (!members.size) return E(404, "none", "That league doesn't exist.", origin); }
    const tot = {};
    for (const e of evs) {
      const ev = this.evOut(e);
      for (const r of this.all("SELECT uid, data FROM picks WHERE eid=?", e.id)) {
        if (members && !members.has(r.uid)) continue;
        let pk = {}; try { pk = JSON.parse(r.data); } catch (x) {}
        const sc = this.scoreOf(ev, pk, P), o = tot[r.uid] || (tot[r.uid] = { s: 0, right: 0, ev: 0 }); o.s += sc.s; o.right += sc.right; o.ev++;
      }
    }
    const ids = Object.keys(tot), names = {};
    for (let i = 0; i < ids.length; i += 90) { const part = ids.slice(i, i + 90); for (const r of this.all(`SELECT uid, name FROM users WHERE uid IN (${part.map(() => "?").join(",")})`, ...part)) names[r.uid] = r.name; }
    const tro = new Set(this.all("SELECT DISTINCT uid FROM trophies").map((r) => r.uid));
    const rows = ids.map((id) => ({ id, n: names[id] || "Viewer", s: tot[id].s, right: tot[id].right, ev: tot[id].ev, tr: tro.has(id) ? 1 : 0 })).sort((a, c) => c.s - a.s || c.right - a.right || a.n.localeCompare(c.n));
    let rank = 0, prev = null; rows.forEach((r, i) => { if (prev === null || r.s !== prev) { rank = i + 1; prev = r.s; } r.r = rank; });
    const me = u ? rows.find((r) => r.id === u.id) || null : null;
    return J({ e: eid, l: lg || "", rows: rows.slice(0, 50).map((r) => ({ n: r.n, s: r.s, right: r.right, r: r.r, tr: r.tr, me: u && r.id === u.id ? 1 : 0 })), me: me ? { s: me.s, r: me.r, right: me.right } : null, total: rows.length }, 200, origin);
  }
  myLeagues(u) { return this.all("SELECT l.code, l.name, l.owner=? AS mine, (SELECT COUNT(*) FROM lmembers m2 WHERE m2.code=l.code) AS n FROM leagues l JOIN lmembers m ON m.code=l.code WHERE m.uid=? ORDER BY l.created", u.id, u.id); }
  async leagueCreate(u, b, origin) {
    if (!(await this.plus(u, b.ph)).on) return E(403, "plus", "Private leagues are a Cable+ feature.", origin);
    if (this.one("SELECT COUNT(*) n FROM leagues WHERE owner=?", u.id).n >= 5) return E(400, "too_many", "You can run up to 5 leagues.", origin);
    const name = clean(b.name, 40) || (u.name + "'s league");
    let code = ""; for (let i = 0; i < 6 && !code; i++) { const c = rid(6, "ABCDEFGHJKLMNPQRSTUVWXYZ"); if (!this.one("SELECT code FROM leagues WHERE code=?", c)) code = c; }
    this.sql.exec("INSERT INTO leagues (code,name,owner,created) VALUES (?,?,?,?)", code, name, u.id, Date.now());
    this.sql.exec("INSERT INTO lmembers (code,uid,t) VALUES (?,?,?)", code, u.id, Date.now());
    return J({ ok: true, code, leagues: this.myLeagues(u) }, 200, origin);
  }
  leagueJoin(u, b, origin) {
    const code = clean(b.code, 6).toUpperCase(); if (!/^[A-Z]{6}$/.test(code)) return E(400, "bad_code", "League codes are 6 letters.", origin);
    if (!this.one("SELECT code FROM leagues WHERE code=?", code)) return E(404, "none", "No league with that code.", origin);
    if (this.one("SELECT COUNT(*) n FROM lmembers WHERE code=?", code).n >= 200) return E(400, "full", "That league is full.", origin);
    if (this.one("SELECT COUNT(*) n FROM lmembers WHERE uid=?", u.id).n >= 20) return E(400, "too_many", "You're in a lot of leagues already.", origin);
    this.sql.exec("INSERT OR IGNORE INTO lmembers (code,uid,t) VALUES (?,?,?)", code, u.id, Date.now());
    return J({ ok: true, code, leagues: this.myLeagues(u) }, 200, origin);
  }

  // ---------- Request Line ----------
  async reqAdd(u, b, origin) {
    if (!(await this.plus(u, b.ph)).on) return E(403, "plus", "The Request Line is for Cable+ members.", origin);
    const c = await this.cfg(), text = clean(b.text, 400), kind = b.kind === "channel" ? "channel" : "show";
    if (text.length < 2) return E(400, "empty", "Tell us what you'd like to see.", origin);
    const now = Date.now();
    if (this.one("SELECT COUNT(*) n FROM requests WHERE uid=? AND t>?", u.id, now - DAY).n >= c.reqline.per_day) return E(429, "per_day", "That's today's requests. Send more tomorrow.", origin);
    if (this.one("SELECT COUNT(*) n FROM requests WHERE uid=? AND status='received'", u.id).n >= c.reqline.open_max) return E(429, "open_max", "You have a lot of requests waiting. We'll answer those first.", origin);
    const id = rid(8);
    this.sql.exec("INSERT INTO requests (id,uid,name,email,kind,text,status,note,t,ut) VALUES (?,?,?,?,?,?,?,?,?,?)", id, u.id, u.name, u.email, kind, text, "received", "", now, now);
    return J({ ok: true, id, items: this.all("SELECT id, kind, text, status, note, t, ut FROM requests WHERE uid=? ORDER BY t DESC LIMIT 30", u.id) }, 200, origin);
  }

  // ---------- First Look ----------
  firstLook() { return (this.kvGet("firstlook", []) || []).filter((x) => x && x.id && x.id !== "afterdark"); }

  // ---------- Premiere Night ----------
  myPremieres(u) { return this.all("SELECT id, title, start, slot, chname, src FROM premieres WHERE uid=? AND gone=0 AND start>? ORDER BY start", u.id, Date.now() - 6 * 3600000); }
  premiereGet(id, origin) {
    const r = this.one("SELECT id, name, title, start, slot, chname, src, gone FROM premieres WHERE id=?", clean(id, 10));
    if (!r || r.gone) return E(404, "none", "This premiere isn't on anymore.", origin);
    let seats = []; try { seats = this.all("SELECT name FROM pseats WHERE pid=? ORDER BY t LIMIT 50", r.id).map((x) => x.name); } catch (e) {}
    return J({ id: r.id, host: r.name, title: r.title, start: r.start, slot: r.slot, chname: r.chname, src: r.src, seats, now: Date.now() }, 200, origin, "public, max-age=15");
  }
  async premiereAdd(u, b, origin) {
    if (!(await this.plus(u, b.ph)).on) return E(403, "plus", "Premiere Night is a Cable+ feature.", origin);
    const title = clean(b.title, 80), start = Math.floor(+b.start || 0), now = Date.now(), src = String(b.src || "").trim().slice(0, 600), slot = /^999[789]$/.test(String(b.slot)) ? String(b.slot) : "";
    if (title.length < 2) return E(400, "title", "Give your premiere a title.", origin);
    if (!(start > now + 60000 && start < now + 31 * DAY)) return E(400, "time", "Pick a start time between a few minutes and a month from now.", origin);
    if (!/^https:\/\/[^\s<>"']+$/i.test(src)) return E(400, "src", "Your channel needs a video link that starts with https://.", origin);
    if (/#ad$/i.test(src)) return E(400, "src", "That can't premiere.", origin);
    if (this.one("SELECT COUNT(*) n FROM premieres WHERE uid=? AND gone=0 AND start>?", u.id, now).n >= 5) return E(400, "too_many", "You can have up to 5 premieres scheduled.", origin);
    const id = rid(8);
    this.sql.exec("INSERT INTO premieres (id,uid,name,title,start,slot,chname,src,created) VALUES (?,?,?,?,?,?,?,?,?)", id, u.id, u.name, title, start, slot, clean(b.chname, 40), src, now);
    return J({ ok: true, id, mine: this.myPremieres(u) }, 200, origin);
  }

  // ---------- owner tools (studio/play) ----------
  async owner(u, req, p, b, url, origin) {
    const now = Date.now();
    if (p === "/owner/overview") {
      const evs = this.all("SELECT * FROM events ORDER BY starts DESC LIMIT 60").map((e) => this.evOut(e, true));
      return J({ events: evs, requests: this.all("SELECT id, name, email, kind, text, status, note, t, ut, prio FROM requests ORDER BY (status='received') DESC, prio DESC, t DESC LIMIT 200"),
        firstlook: this.kvGet("firstlook", []), stats: { users: this.one("SELECT COUNT(*) n FROM users").n, active7: this.one("SELECT COUNT(DISTINCT uid) n FROM ledger WHERE t>?", now - 7 * DAY).n,
          pts: this.one("SELECT COALESCE(SUM(pts),0) n FROM users").n, redeemed: this.one("SELECT COUNT(*) n FROM ledger WHERE k='redeem'").n, premieres: this.one("SELECT COUNT(*) n FROM premieres WHERE gone=0 AND start>?", now).n,
          bingo7: this.one("SELECT COUNT(*) n FROM bingo WHERE t>?", now - 7 * DAY).n }, cfg: await this.cfg() }, 200, origin);
    }
    if (p === "/owner/founders") return J({ founders: this.foundersOut() }, 200, origin);
    if (req.method !== "POST") return E(405, "method", "Not allowed.", origin);
    if (p === "/owner/founder") { // lifetime Cable+ for one account (by email or account id); no day cap
      const who = String(b.who || "").trim().toLowerCase(), isEm = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(who) && who.length <= 254, isId = /^[0-9a-f][0-9a-f-]{7,63}$/.test(who);
      if (!isEm && !isId) return E(400, "who", "Enter the viewer's Cable email or account id.", origin);
      if (isEm && OWNERS.has(who)) return E(400, "owner", "Cable's own accounts already have everything.", origin);
      const known = isEm ? this.one("SELECT uid, email FROM users WHERE email=?", who) : this.one("SELECT uid, email FROM users WHERE uid=?", who);
      if (known && OWNERS.has(String(known.email || "").toLowerCase())) return E(400, "owner", "Cable's own accounts already have everything.", origin);
      const em = isEm ? who : String((known && known.email) || "").toLowerCase(), tuid = isId ? who : "";
      const cur = this.one("SELECT id FROM forever WHERE revoked=0 AND ((? <> '' AND email=?) OR (? <> '' AND (tuid=? OR uid=?)) OR (? <> '' AND uid=?))", em, em, tuid, tuid, tuid, known ? known.uid : "", known ? known.uid : "");
      if (cur) return J({ ok: true, already: true, founders: this.foundersOut() }, 200, origin);
      const id = "f" + rid(10);
      this.sql.exec("INSERT INTO forever (id,email,tuid,uid,label,by,created,applied,test) VALUES (?,?,?,?,?,?,?,?,?)", id, em, tuid, known ? known.uid : "", clean(b.label, 80) || "Founder",
        u.email, now, known ? now : 0, /^test-/.test(em) ? 1 : 0);
      return J({ ok: true, id, founders: this.foundersOut() }, 200, origin);
    }
    if (p === "/owner/founder/revoke") {
      this.sql.exec("UPDATE forever SET revoked=? WHERE id=? AND revoked=0", now, clean(b.id, 20));
      return J({ ok: true, founders: this.foundersOut() }, 200, origin);
    }
    if (p === "/owner/event") {
      const id = clean(b.id, 20) || rid(8), old = this.one("SELECT * FROM events WHERE id=?", id), starts = Math.floor(+b.starts || 0);
      if (!clean(b.title, 2)) return E(400, "title", "Give the event a title.", origin);
      if (!(starts > 1.7e12)) return E(400, "time", "Set the start time.", origin);
      let prev = {}; try { prev = old ? JSON.parse(old.data || "{}") : {}; } catch (x) {}
      const pw = {}; (prev.matches || []).forEach((m) => { pw[m.id] = m.w; });
      const ms = (Array.isArray(b.matches) ? b.matches : []).slice(0, 40).map((m) => {
        const opts = (Array.isArray(m.opts) ? m.opts : []).map((o) => clean(o, 60)).filter(Boolean).slice(0, 8);
        const mid = clean(m.id, 12) || rid(6); let w = m.w != null && m.w !== "" ? +m.w : (pw[mid] != null ? pw[mid] : null); if (!(w >= 0 && w < opts.length)) w = null;
        return { id: mid, q: clean(m.q, 120), opts, w };
      }).filter((m) => m.q && m.opts.length >= 2);
      if (!ms.length) return E(400, "matches", "Add at least one match with two or more choices.", origin);
      const status = ["draft", "open", "final"].includes(b.status) ? b.status : (old ? old.status : "open");
      const data = JSON.stringify({ matches: ms, img: /^https:\/\//.test(b.img || "") ? String(b.img).slice(0, 300) : "" });
      this.sql.exec("INSERT INTO events (id,title,sub,starts,status,data,created,updated) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, sub=excluded.sub, starts=excluded.starts, status=excluded.status, data=excluded.data, updated=excluded.updated",
        id, clean(b.title, 90), clean(b.sub, 140), starts, status === "final" && !(old && old.status === "final") ? "open" : status, data, old ? old.created : now, now);
      if (status === "final" && !(old && old.status === "final")) return this.finalize(id, origin);
      return J({ ok: true, id }, 200, origin);
    }
    if (p === "/owner/event/result") {
      const e = this.one("SELECT * FROM events WHERE id=?", clean(b.e, 20)); if (!e) return E(404, "none", "No such event.", origin);
      let d = {}; try { d = JSON.parse(e.data || "{}"); } catch (x) {}
      const m = (d.matches || []).find((x) => x.id === b.m); if (!m) return E(404, "none", "No such match.", origin);
      m.w = b.w === null || b.w === "" || b.w == null ? null : (+b.w >= 0 && +b.w < m.opts.length ? +b.w : null);
      this.sql.exec("UPDATE events SET data=?, updated=? WHERE id=?", JSON.stringify(d), now, e.id);
      return J({ ok: true, event: this.evOut(this.one("SELECT * FROM events WHERE id=?", e.id), true) }, 200, origin);
    }
    if (p === "/owner/event/final") return this.finalize(clean(b.e, 20), origin);
    if (p === "/owner/event/delete") { // a final event only with force (points already given stay given; its trophies go)
      const id = clean(b.e, 20); this.sql.exec("DELETE FROM events WHERE id=? AND (status<>'final' OR ?)", id, b.force ? 1 : 0);
      if (!this.one("SELECT id FROM events WHERE id=?", id)) { this.sql.exec("DELETE FROM picks WHERE eid=?", id); this.sql.exec("DELETE FROM trophies WHERE eid=?", id); }
      return J({ ok: true }, 200, origin);
    }
    if (p === "/owner/purge-test") { // QA cleanup: everything test- accounts (cable-accounts test users) left on public lists
      this.sql.exec("DELETE FROM forever WHERE test=1 OR email LIKE 'test-%' OR uid IN (SELECT uid FROM users WHERE email LIKE 'test-%') OR tuid IN (SELECT uid FROM users WHERE email LIKE 'test-%')");
      const ids = this.all("SELECT uid FROM users WHERE email LIKE 'test-%'").map((r) => r.uid); let n = 0;
      for (const id of ids) { n += this.one("SELECT COUNT(*) n FROM bingo WHERE uid=?", id).n; this.sql.exec("DELETE FROM bingo WHERE uid=?", id); this.sql.exec("DELETE FROM picks WHERE uid=?", id); this.sql.exec("DELETE FROM trophies WHERE uid=?", id); this.sql.exec("DELETE FROM lmembers WHERE uid=?", id); this.sql.exec("DELETE FROM leagues WHERE owner=?", id); this.sql.exec("DELETE FROM requests WHERE uid=?", id); this.sql.exec("UPDATE premieres SET gone=1 WHERE uid=?", id); this.sql.exec("DELETE FROM plusbind WHERE uid=?", id); }
      return J({ ok: true, accounts: ids.length, bingo: n }, 200, origin);
    }
    if (p === "/owner/req") {
      const id = clean(b.id, 10), st = ["received", "approved", "declined"].includes(b.status) ? b.status : "";
      if (!st) return E(400, "status", "Pick a status.", origin);
      this.sql.exec("UPDATE requests SET status=?, note=?, ut=? WHERE id=?", st, clean(b.note, 300), now, id);
      return J({ ok: true }, 200, origin);
    }
    if (p === "/owner/firstlook") {
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 50).map((x) => ({ id: clean(x.id, 40), kind: x.kind === "feature" ? "feature" : "channel", label: clean(x.label, 60), opens: Math.floor(+x.opens || 0) }))
        .filter((x) => x.id && x.id !== "afterdark" && !/after\s*dark/i.test(x.label) && x.opens > 1.7e12);
      this.kvSet("firstlook", items);
      return J({ ok: true, items }, 200, origin);
    }
    return E(404, "not_found", "Not found.", origin);
  }
  // final results: points for every right pick (once), event-winner bonus + trophy to the top score(s)
  async finalize(eid, origin) {
    const e = this.one("SELECT * FROM events WHERE id=?", eid); if (!e) return E(404, "none", "No such event.", origin);
    const ev = this.evOut(e); if (ev.matches.some((m) => m.w == null)) return E(400, "results", "Set a winner for every match first.", origin);
    const P = (await this.cfg()).points, rows = this.all("SELECT uid, data FROM picks WHERE eid=?", eid), pc = await pconf(this); this._pc = pc;
    const tierOf = {}; for (const r of rows) { const ur = this.one("SELECT uid, email, name FROM users WHERE uid=?", r.uid); tierOf[r.uid] = ur ? (await this.plus({ id: ur.uid, email: ur.email, owner: OWNERS.has(ur.email) }, "")).on : false; }
    let best = 0; const sc = {};
    for (const r of rows) {
      let pk = {}; try { pk = JSON.parse(r.data); } catch (x) {}
      const s = this.scoreOf(ev, pk, P); sc[r.uid] = s.s; if (s.s > best) best = s.s;
      const nr = ev.matches.reduce((n, x) => n + (x.w != null && pk.m && pk.m[x.id] === x.w ? (pk.dbl === x.id ? P.pick_double_mult : 1) : 0), 0); // right picks (double pick counts twice)
      if (nr) earn(this, r.uid, tierOf[r.uid], "pick", "pk:" + eid, "Pick 'Em: " + e.title + " (" + s.right + " right)", nr, "pickem");
    }
    let champs = 0;
    if (best > 0) for (const uid in sc) if (sc[uid] === best) {
      champs++; // Points v2: no event-winner points bonus (not in the approved earn list); the trophy stays
      this.sql.exec("INSERT OR IGNORE INTO trophies (uid,eid,t) VALUES (?,?,?)", uid, eid, Date.now());
    }
    this.sql.exec("UPDATE events SET status='final', updated=? WHERE id=?", Date.now(), eid);
    return J({ ok: true, id: eid, players: rows.length, champs, best }, 200, origin);
  }
}

// a BINGO = any full row, column or diagonal on the 5x5 card (square 12 is the free centre)
function hasLine(marks) {
  const s = new Set(marks); s.add(12);
  for (let i = 0; i < 5; i++) {
    let r = true, c = true; for (let j = 0; j < 5; j++) { if (!s.has(i * 5 + j)) r = false; if (!s.has(j * 5 + i)) c = false; }
    if (r || c) return true;
  }
  return [0, 6, 12, 18, 24].every((x) => s.has(x)) || [4, 8, 12, 16, 20].every((x) => s.has(x));
}
