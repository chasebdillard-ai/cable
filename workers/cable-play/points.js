// Cable Points v2 + Rewards Shop, a module of the cable-play Durable Object (2026-12-25, Chase approved the spec; no merch).
// Scale: whole points, 500 = 1 free week of Cable+, 1,800 = 1 free month. Free viewers earn about half of what Cable+ members earn.
// Earn (Cable+ / free): daily login 10/5, full On Demand episode (90%+ watched) 15/8, full On Demand movie (90%+) 25/13,
//   30 minutes of live TV (after a "Still watching?" tap) 5/3, 7-day login streak bonus 50/25, right Pick 'Em pick 10/5,
//   Bingo line or Trivia win 10/5.
// Rules (all enforced here, never in the app): daily cap 60 (Cable+) / 30 (free) per ET day (the 7-day streak bonus is outside
//   the cap); the same On Demand title earns once per ET day; points expire after 90 days without a login; at most one Cable+
//   time redemption (week or month) per account per ET calendar month.
// Migration: the first time this module runs it halves every balance (old scale 1,000 = 7 days, new 500 = 7 days), rounding up
//   in the viewer's favour, and records it per account (table pconv + one ledger row "convert", ref "conv:v2") and as a whole
//   (kv "pts_v2"). It runs once (kv flag + unique ledger ref). GET /owner/points/migration shows the record.
// Shop: see ITEMS. Purchases are one DO turn (balance check, debit, effect). On-air items wait for the owner's Approve/Decline
//   on /studio/play/ (Points Shop tab); a decline refunds the points. A points Shoutout is a normal On-Air Shoutout (shoutouts.js)
//   linked to its order: rejected / cancelled / expired / pulled before it aired = refund. A priority Request Line request is a
//   normal request with prio=1: declined = refund. After Dark is never sold, never a channel for anything here, never automated.
// Tunables: play.json "points2" {rates:{key:[plus,free]}, cap:[plus,free], expire_days, costs:{item:cost}, off:[item ids]}.
import { soBad, soLinky } from "./shoutouts.js";
import { CARDS } from "./collect.js";

const DAY = 86400000, MIN = 60000;
export const PDEF = {
  rates: { login: [10, 5], od_ep: [15, 8], od_movie: [25, 13], live30: [5, 3], streak7: [50, 25], pick: [10, 5], bingo: [10, 5], trivia: [10, 5] },
  cap: [60, 30], expire_days: 90, live_block_min: 30, still_min: 360, od_min_frac: 0.9, movie_min_sec: 2700,
};
// themes a points unlock can open (Cable+ themes in themes.js; Time Machine '95 has its own day pass, Make Your Own stays Cable+)
export const THEMES = ["productred", "cableflix", "cableubi", "citysix", "ps2", "gbc", "hogwarts"];
export const COLORS = ["#ff5a5f", "#ffb400", "#3ddc84", "#4fc3f7", "#b388ff", "#ff80ab", "#ffd54f", "#80cbc4"];
export const MOVIE_CHANNELS = { // movie channels a member can program "movie of the night" on (ids in live.json; never After Dark)
  usa: "USA", amc: "AMC", tcm: "TCM", hbo: "HBO", foxfamily: "FOX Family", lifetime: "Lifetime", dc: "DC", marvel: "Marvel",
};
// who: all | plus | free ; cat: look | games | collect | onair | early | plus ; tv: shown in the Roku shop ; kids: allowed on Kids profiles
// kind: unlock (permanent, once) | stack (count, max) | use (consumable, max held) | order (owner approval) | pass (hours) | plustime | collect
export const ITEMS = [
  { id: "theme", cat: "look", label: "Theme unlock", desc: "Keep one Cable+ theme for good.", cost: 150, who: "all", kind: "unlock", need: "theme", tv: false, kids: true },
  { id: "frame", cat: "look", label: "Animated avatar & profile frame", desc: "Animated avatars and a glowing frame on your profile.", cost: 150, who: "all", kind: "unlock", tv: false, kids: true },
  { id: "namecolor", cat: "look", label: "Lounge name color", desc: "Your name in color when you post in the Members Lounge.", cost: 100, who: "all", kind: "unlock", need: "color", tv: false, kids: false },
  { id: "showcase", cat: "look", label: "Extra badge showcase slot", desc: "Show one more badge next to your name (up to 3 extra).", cost: 100, who: "all", kind: "stack", max: 3, tv: true, kids: true },
  { id: "bugpack", cat: "look", label: "Retro channel bug pack", desc: "Six retro corner bugs for your own channels.", cost: 200, who: "all", kind: "unlock", tv: false, kids: true },
  { id: "mulligan", cat: "games", label: "Pick \u2019Em mulligan", desc: "Change one pick after picks lock (before that match has a result).", cost: 75, who: "all", kind: "use", max: 5, tv: true, kids: true },
  { id: "bingofree", cat: "games", label: "Bingo free square", desc: "Mark any one square on a Cable Bingo card.", cost: 50, who: "all", kind: "use", max: 5, tv: true, kids: false },
  { id: "lifeline", cat: "games", label: "Trivia lifeline", desc: "Clear two wrong answers on a Trivia Break question.", cost: 50, who: "all", kind: "use", max: 5, tv: true, kids: true },
  { id: "faswap", cat: "games", label: "Fantasy free-agent swap", desc: "One extra mid-week swap in a Fantasy Network draft league.", cost: 100, who: "all", kind: "use", max: 3, tv: true, kids: false },
  { id: "streaksaver", cat: "games", label: "Streak saver", desc: "Miss one day without losing your login streak. Used automatically.", cost: 100, who: "all", kind: "use", max: 2, tv: true, kids: true },
  { id: "pack", cat: "collect", label: "Collectibles card pack", desc: "A fresh 5-card pack, ready to open.", cost: 200, who: "plus", kind: "collect", tv: true, kids: true },
  { id: "pickcard", cat: "collect", label: "Pick a card", desc: "Choose any one card from Series 1.", cost: 400, who: "plus", kind: "collect", need: "card", tv: false, kids: true },
  { id: "trade", cat: "collect", label: "Trade token", desc: "Swap one duplicate card for one you\u2019re missing.", cost: 150, who: "plus", kind: "collect", need: "trade", tv: false, kids: true },
  { id: "guidename", cat: "onair", label: "Your name in the guide", desc: "\u201cTonight\u2019s movie picked by\u201d and your name, on a movie night in the guide.", cost: 600, who: "plus", kind: "order", need: "movie", tv: false, kids: false },
  { id: "shoutout", cat: "onair", label: "On-Air Shoutout", desc: "A shoutout on screen, outside your monthly shoutouts.", cost: 300, who: "plus", kind: "order", need: "shoutout", tv: false, kids: false },
  { id: "reqprio", cat: "onair", label: "Request Line priority", desc: "Your request goes to the top of the Request Line.", cost: 250, who: "all", kind: "order", need: "request", tv: false, kids: false },
  { id: "movienight", cat: "onair", label: "Movie of the night", desc: "Pick tonight\u2019s movie on a Cable movie channel (one per channel a week).", cost: 1500, who: "plus", kind: "order", need: "movienight", tv: false, kids: false },
  { id: "nbcprime", cat: "onair", label: "NBC 8 PM prime-time pick", desc: "Pick the movie NBC airs at 8 PM ET.", cost: 3000, who: "plus", kind: "order", need: "movie", tv: false, kids: false },
  { id: "partyhost", cat: "onair", label: "Promoted Watch Party host", desc: "Your Watch Party promoted to everyone watching.", cost: 800, who: "plus", kind: "order", need: "party", tv: false, kids: false },
  { id: "trophyname", cat: "onair", label: "Name a Fantasy league trophy", desc: "Name a Fantasy Network trophy for the season.", cost: 1000, who: "plus", kind: "order", need: "trophy", tv: false, kids: false },
  { id: "flpass", cat: "early", label: "First Look pass", desc: "30 days of First Look: new channels and features before everyone.", cost: 300, who: "all", kind: "pass", hours: 720, tv: true, kids: true },
  { id: "premseat", cat: "early", label: "Premiere Night seat + badge", desc: "A reserved seat with your name on a Premiere Night, plus the VIP badge.", cost: 250, who: "all", kind: "order", need: "premiere", auto: true, tv: false, kids: true },
  { id: "tmpass", cat: "early", label: "Time Machine \u201995 day pass", desc: "24 hours of 1995 cable mode.", cost: 200, who: "free", kind: "pass", hours: 24, tv: false, kids: true },
  { id: "plus7", cat: "plus", label: "1 week of Cable+", desc: "7 days of Cable+ on your account.", cost: 500, who: "all", kind: "plustime", days: 7, tv: true, kids: true },
  { id: "plus30", cat: "plus", label: "1 month of Cable+", desc: "30 days of Cable+ on your account.", cost: 1800, who: "all", kind: "plustime", days: 30, tv: true, kids: true },
];

const etF = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
export const etDay = (ms) => etF.format(new Date(ms == null ? Date.now() : ms));
export const etMonth = (ms) => etDay(ms).slice(0, 7);
export function etWeek(ms) { // Monday of the ET week, YYYY-MM-DD
  const d = etDay(ms), p = d.split("-"), dt = new Date(Date.UTC(+p[0], p[1] - 1, +p[2], 12)), wd = (dt.getUTCDay() + 6) % 7;
  return new Date(dt.getTime() - wd * DAY).toISOString().slice(0, 10);
}
const prevDay = (d) => { const p = d.split("-"); return new Date(Date.UTC(+p[0], p[1] - 1, +p[2] - 1, 12)).toISOString().slice(0, 10); };
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
function rid(n) { const a = "abcdefghijkmnpqrstuvwxyz23456789", b = crypto.getRandomValues(new Uint8Array(n)); let s = ""; for (let i = 0; i < n; i++) s += a[b[i] % a.length]; return s; }
const fmtN = (n) => String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

// ---------- pure rules (unit-tested in scripts/test_points.mjs) ----------
export const halve = (pts) => Math.ceil(Math.max(0, Math.round(+pts || 0)) / 2);
export function liveCredit(P, uid, plusOn, dl, c, now) { // every whole 30-minute block of live TV in dl -> live30 (daily cap applies)
  let got = 0, capped = false, i = 0;
  while (dl >= c.live_block_min) { dl -= c.live_block_min; const e = earn(P, uid, plusOn, "live30", "lv:" + etDay() + ":" + now + ":" + i++, "30 minutes of live TV"); got += e.got || 0; capped = capped || !!e.capped; }
  return { dl, got, capped };
}
export function capRoom(cap, today, amt) { return Math.max(0, Math.min(amt, cap - today)); }
export function odQualifies(o) { // {pos, dur, startPos, startedAt, now, frac} -> true when 90%+ was really watched
  const dur = +o.dur || 0, pos = +o.pos || 0, sp = Math.max(0, +o.startPos || 0), frac = o.frac || 0.9;
  if (!(dur >= 60) || pos < dur * frac || pos > dur + 30) return false;
  const need = Math.max(0, (dur * frac - sp) * 0.5) * 1000; // allow up to 2x speed / small skips from where this play started
  return (o.now - o.startedAt) >= need;
}
export function expired(lastLogin, now, days) { return !!(lastLogin && now - lastLogin > days * DAY); }
export function streakNext(sday, today, streak, hasSaver) { // -> {s, saver}
  if (sday === today) return { s: streak, saver: false, same: true };
  if (sday === prevDay(today)) return { s: streak + 1, saver: false };
  if (hasSaver && sday && sday === prevDay(prevDay(today)) && streak > 0) return { s: streak + 1, saver: true };
  return { s: 1, saver: false };
}

export function pointsInit(P) {
  const x = (q) => P.sql.exec(q), add = (t, c) => { try { P.sql.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`); } catch (e) {} };
  add("users", "dearn INTEGER DEFAULT 0"); add("users", "dlive INTEGER DEFAULT 0"); add("users", "last_login INTEGER DEFAULT 0"); add("users", "liveask INTEGER DEFAULT 0"); add("users", "lastok INTEGER DEFAULT 0");
  add("requests", "prio INTEGER DEFAULT 0");
  x(`CREATE TABLE IF NOT EXISTS pinv (uid TEXT, item TEXT, n INTEGER DEFAULT 0, PRIMARY KEY (uid, item))`);
  x(`CREATE TABLE IF NOT EXISTS punlock (uid TEXT, k TEXT, v TEXT DEFAULT '', until INTEGER DEFAULT 0, t INTEGER, PRIMARY KEY (uid, k))`);
  x(`CREATE TABLE IF NOT EXISTS porders (id TEXT PRIMARY KEY, uid TEXT, name TEXT, email TEXT, item TEXT, label TEXT, cost INTEGER, status TEXT, data TEXT DEFAULT '{}',
    link TEXT DEFAULT '', month TEXT DEFAULT '', week TEXT DEFAULT '', ch TEXT DEFAULT '', created INTEGER, decided INTEGER DEFAULT 0, decided_by TEXT DEFAULT '', note TEXT DEFAULT '',
    refunded INTEGER DEFAULT 0, test INTEGER DEFAULT 0)`);
  x(`CREATE INDEX IF NOT EXISTS porders_st ON porders(status, created)`);
  x(`CREATE INDEX IF NOT EXISTS porders_u ON porders(uid, created)`);
  x(`CREATE TABLE IF NOT EXISTS podplay (uid TEXT, tid TEXT, kind TEXT, dur INTEGER, spos INTEGER, t INTEGER, PRIMARY KEY (uid, tid))`);
  x(`CREATE TABLE IF NOT EXISTS pconv (uid TEXT PRIMARY KEY, before INTEGER, after INTEGER, t INTEGER)`);
  x(`CREATE TABLE IF NOT EXISTS pseats (pid TEXT, uid TEXT, name TEXT, t INTEGER, PRIMARY KEY (pid, uid))`);
  if (!P.kvGet("pts_v2", null)) migrate(P);
}
function migrate(P) { // one time: old scale 1,000 = 7 days -> new 500 = 7 days (halve, round up), recorded per account
  const now = Date.now(), rows = P.all("SELECT uid, pts FROM users"); let before = 0, after = 0, n = 0;
  for (const r of rows) {
    const b = Math.max(0, +r.pts || 0), a = halve(b);
    P.sql.exec("UPDATE users SET last_login=CASE WHEN last_login>0 THEN last_login ELSE ? END WHERE uid=?", now, r.uid); // 90-day clock starts at the switch
    if (!b) continue;
    try { P.sql.exec("INSERT INTO ledger (uid,t,d,k,ref,note) VALUES (?,?,?,?,?,?)", r.uid, now, a - b, "convert", "conv:v2",
      "New points scale: " + fmtN(b) + " \u2192 " + fmtN(a) + " (500 now = 1 week of Cable+)"); } catch (e) { continue; } // already converted
    P.sql.exec("UPDATE users SET pts=? WHERE uid=?", a, r.uid);
    P.sql.exec("INSERT OR REPLACE INTO pconv (uid,before,after,t) VALUES (?,?,?,?)", r.uid, b, a, now);
    before += b; after += a; n++;
  }
  P.kvSet("pts_v2", { at: now, accounts: n, before, after, rule: "halve, round up (1,000 = 7 days became 500 = 7 days)" });
}

// ---------- config ----------
export async function pconf(P) {
  const c = await P.cfg(), j = (c && c.points2) || {}, v = JSON.parse(JSON.stringify(PDEF));
  if (j.rates && typeof j.rates === "object") for (const k in v.rates) { const a = j.rates[k]; if (Array.isArray(a) && a.length === 2 && a.every((n) => Number.isFinite(+n) && +n >= 0 && +n <= 1000)) v.rates[k] = [Math.round(+a[0]), Math.round(+a[1])]; }
  if (Array.isArray(j.cap) && j.cap.length === 2 && j.cap.every((n) => +n >= 0 && +n <= 10000)) v.cap = [Math.round(+j.cap[0]), Math.round(+j.cap[1])];
  if (+j.still_min >= 30 && +j.still_min <= 1440) v.still_min = Math.round(+j.still_min); // "Still watching?" idle check, live minutes
  if (+j.expire_days >= 7 && +j.expire_days <= 3650) v.expire_days = Math.round(+j.expire_days);
  const costs = j.costs && typeof j.costs === "object" ? j.costs : {}, off = new Set(Array.isArray(j.off) ? j.off : []);
  v.items = ITEMS.filter((it) => !off.has(it.id)).map((it) => Object.assign({}, it, +costs[it.id] >= 1 && +costs[it.id] <= 100000 ? { cost: Math.round(+costs[it.id]) } : {}));
  return v;
}

// ---------- ledger helpers ----------
function urow(P, uid) {
  let r = P.row(uid); if (!r) return null;
  const d = etDay();
  if (r.day !== d) { P.sql.exec("UPDATE users SET day=?, dwatch=0, dwpts=0, dtriv=0, dearn=0, dlive=0, liveask=0 WHERE uid=?", d, uid); r = P.row(uid); } // same reset as worker.js dayRoll
  return r;
}
const tier = (plusOn) => (plusOn ? 0 : 1);
// add points for one earning event (capped per ET day unless uncapped), once per ref -> {got, capped}
export function earn(P, uid, plusOn, key, ref, note, mult, k2) {
  const c = P._pc || { rates: PDEF.rates, cap: PDEF.cap }, r = urow(P, uid); if (!r) return { got: 0 };
  const base = (c.rates[key] || [0, 0])[tier(plusOn)] * (mult || 1), uncapped = key === "streak7";
  const cap = c.cap[tier(plusOn)], amt = uncapped ? base : capRoom(cap, r.dearn || 0, base);
  if (amt <= 0) return { got: 0, capped: base > 0 };
  if (!P.give(uid, amt, k2 || key, ref, note)) return { got: 0, dup: true };
  if (!uncapped) P.sql.exec("UPDATE users SET dearn=dearn+? WHERE uid=?", amt, uid);
  return { got: amt, capped: amt < base };
}
function expireCheck(P, uid, c) { // 90 days without a login: the balance goes (one ledger row)
  const r = P.row(uid), now = Date.now(); if (!r || !(r.pts > 0)) return 0;
  const last = r.last_login || 0; if (!expired(last, now, c.expire_days)) return 0;
  if (P.give(uid, -r.pts, "expire", "ex:" + etDay(), "Points expired (" + c.expire_days + " days without signing in)")) return r.pts;
  return 0;
}
function inv(P, uid) { const o = {}; for (const r of P.all("SELECT item, n FROM pinv WHERE uid=? AND n>0", uid)) o[r.item] = r.n; return o; }
function unlocks(P, uid) {
  const o = {}, now = Date.now();
  for (const r of P.all("SELECT k, v, until FROM punlock WHERE uid=?", uid)) if (!r.until || r.until > now) o[r.k] = r.until ? { v: r.v, until: r.until } : (r.v || true);
  return o;
}
export function hasItem(P, uid, item) { const r = P.one("SELECT n FROM pinv WHERE uid=? AND item=?", uid, item); return !!(r && r.n > 0); }
export function useItem(P, uid, item, note) { // consume one; true when there was one
  const r = P.one("SELECT n FROM pinv WHERE uid=? AND item=?", uid, item); if (!r || r.n <= 0) return false;
  P.sql.exec("UPDATE pinv SET n=n-1 WHERE uid=? AND item=?", uid, item);
  try { P.sql.exec("INSERT INTO ledger (uid,t,d,k,ref,note) VALUES (?,?,?,?,?,?)", uid, Date.now(), 0, "use", "use:" + item + ":" + Date.now() + ":" + rid(3), clean(note || ("Used " + item), 120)); } catch (e) {}
  return true;
}
export function passOn(P, uid, k) { const r = P.one("SELECT until FROM punlock WHERE uid=? AND k=?", uid, k); return !!(r && r.until > Date.now()); }

// ---------- reconcile linked orders (shoutouts / requests decided elsewhere) ----------
function refund(P, o, why) {
  if (o.refunded) return;
  P.give(o.uid, o.cost, "refund", "rf:" + o.id, "Refund: " + o.label + (why ? " (" + why + ")" : ""));
  P.sql.exec("UPDATE porders SET refunded=?, status=CASE WHEN status IN ('pending','approved') THEN 'declined' ELSE status END WHERE id=?", Date.now(), o.id);
  if (o.item === "plus7" || o.item === "plus30") return;
}
export function reconcile(P, uid) {
  const L = uid ? P.all("SELECT * FROM porders WHERE uid=? AND link<>'' AND refunded=0 AND status IN ('pending','approved')", uid)
    : P.all("SELECT * FROM porders WHERE link<>'' AND refunded=0 AND status IN ('pending','approved') LIMIT 500");
  const now = Date.now();
  for (const o of L) {
    const [kind, id] = o.link.split(":");
    if (kind === "so") {
      let s = null; try { s = P.one("SELECT status, start, end, note FROM shoutouts WHERE id=?", id); } catch (e) {}
      if (!s) continue;
      if (s.status === "pending" && s.end <= now) { refund(P, o, "not reviewed in time"); continue; }
      if (["rejected", "cancelled", "expired"].includes(s.status) || (s.status === "pulled")) { refund(P, o, s.status === "cancelled" ? "you cancelled it" : "declined"); P.sql.exec("UPDATE porders SET note=? WHERE id=?", clean(s.note, 300), o.id); continue; }
      if (s.status === "approved" && o.status === "pending") P.sql.exec("UPDATE porders SET status='approved', decided=? WHERE id=?", now, o.id);
    } else if (kind === "req") {
      const q = P.one("SELECT status, note FROM requests WHERE id=?", id); if (!q) continue;
      if (q.status === "declined") { refund(P, o, "declined"); P.sql.exec("UPDATE porders SET note=? WHERE id=?", clean(q.note, 300), o.id); }
      else if (q.status === "approved" && o.status === "pending") P.sql.exec("UPDATE porders SET status='approved', decided=?, note=? WHERE id=?", now, clean(q.note, 300), o.id);
    }
  }
}

// ---------- what the app shows ----------
function ordOut(o, owner) {
  let d = {}; try { d = JSON.parse(o.data || "{}"); } catch (e) {}
  const x = { id: o.id, item: o.item, label: o.label, cost: o.cost, status: o.refunded ? "refunded" : o.status, data: d, created: o.created, decided: o.decided, note: o.note || "" };
  if (owner) Object.assign(x, { uid: o.uid, name: o.name, email: o.email, link: o.link, refunded: o.refunded, decided_by: o.decided_by, test: o.test });
  return x;
}
export function dropOf(P, month) { const d = P.kvGet("drop:" + (month || etMonth()), null); return d && d.label ? d : null; }
function shopOut(c, plusOn, P) {
  const drop = dropOf(P), items = c.items.map((it) => ({ id: it.id, cat: it.cat, label: it.label, desc: it.desc, cost: it.cost, who: it.who, kind: it.kind, need: it.need || "", max: it.max || 0, tv: !!it.tv, kids: !!it.kids }));
  if (drop) items.push({ id: "drop", cat: "drop", label: drop.label, desc: drop.desc || "", cost: drop.cost, who: drop.who || "all", kind: "drop", need: drop.need || "", tv: !!drop.tv, kids: false, stock: drop.stock || 0, sold: drop.sold || 0, month: etMonth() });
  return { items, themes: THEMES, colors: COLORS, movie_channels: MOVIE_CHANNELS, plus: !!plusOn };
}
export async function ptsMe(P, u, ph) { // the extra fields /me returns (called after its async parts)
  const c = await pconf(P), pl = await P.plus(u, ph); P._pc = c;
  expireCheck(P, u.id, c); reconcile(P, u.id);
  const r = urow(P, u.id), now = Date.now(), t = tier(pl.on), mo = etMonth();
  const used = P.one("SELECT id, item FROM porders WHERE uid=? AND item IN ('plus7','plus30') AND month=? AND refunded=0 LIMIT 1", u.id, mo);
  return {
    v: 2, tier: pl.on ? "plus" : "free", rates: Object.fromEntries(Object.entries(c.rates).map(([k, a]) => [k, a[t]])), rates_both: c.rates,
    cap: c.cap[t], cap_both: c.cap, today: r.dearn || 0, live_min: r.dlive || 0, live_block: c.live_block_min, live_ask: !!r.liveask, live_still: c.still_min,
    expires: r.pts > 0 && r.last_login ? r.last_login + c.expire_days * DAY : 0, expire_days: c.expire_days,
    inv: inv(P, u.id), unlocks: unlocks(P, u.id), plus_month_used: used ? used.item : "", month: mo,
    orders: P.all("SELECT * FROM porders WHERE uid=? ORDER BY created DESC LIMIT 20", u.id).map((o) => ordOut(o)),
    conv: P.one("SELECT before, after, t FROM pconv WHERE uid=?", u.id) || null,
    shop: shopOut(c, pl.on, P),
  };
}

// ---------- routes ----------
export async function pointsRoute(P, req, p, b, url, origin, u, H) {
  const { J, E } = H;
  if (p === "/shop/items" && req.method === "GET") { const c = await pconf(P); return J(shopOut(c, false, P), 200, origin, "public, max-age=60"); }
  if (!u) return null;
  if (p === "/shop/buy" && req.method === "POST") return await buy(P, u, b, origin, H);
  if (p === "/shop/set" && req.method === "POST") { // re-pick a Lounge name color you own
    const col = String(b.color || ""); if (!COLORS.includes(col)) return E(400, "color", "Pick one of the colors.", origin);
    const r = P.one("SELECT k FROM punlock WHERE uid=? AND k='namecolor'", u.id); if (!r) return E(403, "locked", "Unlock Lounge name color in the shop first.", origin);
    P.sql.exec("UPDATE punlock SET v=? WHERE uid=? AND k='namecolor'", col, u.id); return J({ ok: true, unlocks: unlocks(P, u.id) }, 200, origin);
  }
  if (p === "/shop/cancel" && req.method === "POST") {
    const o = P.one("SELECT * FROM porders WHERE id=? AND uid=?", clean(b.id, 14), u.id);
    if (!o) return E(404, "none", "That order is gone.", origin);
    if (o.status !== "pending" || o.refunded) return E(400, "late", "Only orders still waiting for approval can be cancelled.", origin);
    if (o.link.startsWith("so:")) { try { P.sql.exec("UPDATE shoutouts SET status='cancelled', decided=? WHERE id=? AND status='pending'", Date.now(), o.link.slice(3)); } catch (e) {} }
    if (o.link.startsWith("req:")) P.sql.exec("UPDATE requests SET prio=0 WHERE id=?", o.link.slice(4));
    refund(P, o, "you cancelled it"); P.sql.exec("UPDATE porders SET status='cancelled' WHERE id=?", o.id);
    return J({ ok: true, pts: P.row(u.id).pts }, 200, origin);
  }
  if (p === "/earn/od/start" && req.method === "POST") {
    const tid = clean(b.tid, 120), dur = Math.round(+b.dur || 0), spos = Math.max(0, Math.round(+b.pos || 0));
    if (!tid || /#ad$/.test(tid) || /after\s*dark/i.test(String(b.title || ""))) return E(400, "bad", "Not this one.", origin);
    if (!(dur >= 60 && dur <= 6 * 3600)) return E(400, "dur", "Bad length.", origin);
    P.sql.exec("INSERT INTO podplay (uid,tid,kind,dur,spos,t) VALUES (?,?,?,?,?,?) ON CONFLICT(uid,tid) DO UPDATE SET kind=excluded.kind, dur=excluded.dur, spos=excluded.spos, t=excluded.t",
      u.id, tid, b.kind === "movie" ? "movie" : "ep", dur, spos, Date.now());
    return J({ ok: true, done_today: !!P.one("SELECT id FROM ledger WHERE uid=? AND ref=?", u.id, "od:" + etDay() + ":" + tid) }, 200, origin);
  }
  if (p === "/earn/od/done" && req.method === "POST") {
    const c = await pconf(P), pl = await P.plus(u, b.ph); P._pc = c;
    const tid = clean(b.tid, 120), s = P.one("SELECT * FROM podplay WHERE uid=? AND tid=?", u.id, tid);
    if (!s) return E(400, "nostart", "Watch it from the app to earn.", origin);
    const ok = odQualifies({ pos: +b.pos, dur: s.dur, startPos: s.spos, startedAt: s.t, now: Date.now(), frac: c.od_min_frac });
    if (!ok) return J({ ok: true, got: 0, why: "not_enough" }, 200, origin);
    const movie = s.kind === "movie" && s.dur >= c.movie_min_sec, title = clean(b.title, 80) || (movie ? "a movie" : "an episode");
    const e = earn(P, u.id, pl.on, movie ? "od_movie" : "od_ep", "od:" + etDay() + ":" + tid, (movie ? "Watched " : "Watched ") + title, 1, "od");
    P.sql.exec("DELETE FROM podplay WHERE uid=? AND tid=?", u.id, tid);
    return J({ ok: true, got: e.got, capped: !!e.capped, dup: !!e.dup, pts: P.row(u.id).pts, today: P.row(u.id).dearn, cap: c.cap[tier(pl.on)] }, 200, origin);
  }
  if (p === "/earn/live" && req.method === "POST") { // "Still watching?" tap (every 6 h of live TV): confirms someone is watching and credits banked blocks
    const c = await pconf(P), pl = await P.plus(u, b.ph); P._pc = c;
    const r = urow(P, u.id), now = Date.now();
    if (!b.tap) return J({ ok: true, got: 0 }, 200, origin);
    if (!r.lastw || now - r.lastw > 12 * MIN) return J({ ok: true, got: 0, live_min: r.dlive || 0 }, 200, origin);
    const x = liveCredit(P, u.id, pl.on, r.dlive || 0, c, now);
    P.sql.exec("UPDATE users SET dlive=?, liveask=0, lastok=? WHERE uid=?", x.dl, now, u.id);
    return J({ ok: true, got: x.got, capped: x.capped, pts: P.row(u.id).pts, today: P.row(u.id).dearn, cap: c.cap[tier(pl.on)], live_min: x.dl }, 200, origin);
  }
  if (p === "/trivia/lifeline" && req.method === "POST") return null; // handled in worker.js (needs the bank)
  // ---- owner ----
  if (p.startsWith("/owner/shop") || p === "/owner/points/migration") {
    if (!u.owner) return E(403, "private", "Private.", origin);
    return await owner(P, u, req, p, b, url, origin, H);
  }
  return null;
}

async function buy(P, u, b, origin, H) {
  const { J, E } = H;
  const c = await pconf(P), pl = await P.plus(u, b.ph), card = await P.cardUntil(u); P._pc = c; // async first; one DO turn below
  const L = b.item === "shoutout" && P._soLineup ? await P._soLineup() : null;
  const id = String(b.item || ""), drop = id === "drop" ? dropOf(P) : null;
  const it = drop ? { id: "drop", label: drop.label, cost: drop.cost, who: drop.who || "all", kind: "drop", approval: drop.approval !== false } : c.items.find((x) => x.id === id);
  if (!it) return E(400, "bad_item", "That isn\u2019t in the shop.", origin);
  if (b.kids) { const base = ITEMS.find((x) => x.id === id); if (!base || !base.kids || it.kind === "drop") return E(403, "kids", "That isn\u2019t available on Kids profiles.", origin); }
  if (it.who === "plus" && !pl.on) return E(403, "plus", it.label + " is for Cable+ members.", origin);
  if (it.who === "free" && pl.on) return E(400, "have", "You already have this with Cable+.", origin);
  expireCheck(P, u.id, c); reconcile(P, u.id);
  const r = urow(P, u.id), now = Date.now(), mo = etMonth(), wk = etWeek();
  if (r.pts < it.cost) return E(400, "not_enough", "You need " + fmtN(it.cost) + " points for that. You have " + fmtN(r.pts) + ".", origin);
  const oid = "o" + rid(10), test = /^test-/.test(u.email) ? 1 : 0;
  const debit = (note) => P.give(u.id, -it.cost, "shop", "sh:" + oid, note || ("Shop: " + it.label));
  const order = (status, data, link, ch, label) => P.sql.exec("INSERT INTO porders (id,uid,name,email,item,label,cost,status,data,link,month,week,ch,created,test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    oid, u.id, u.name, u.email, it.id, clean(label || it.label, 120), it.cost, status, JSON.stringify(data || {}), link || "", mo, wk, ch || "", now, test);
  const done = (extra) => J(Object.assign({ ok: true, id: oid, pts: P.row(u.id).pts, inv: inv(P, u.id), unlocks: unlocks(P, u.id) }, extra || {}), 200, origin);
  const textOk = (v, f, max, min) => { v = clean(v, max); if (v.length < (min || 1)) return [null, E(400, f, "Fill in " + f + ".", origin, { field: f })];
    if (soLinky(v)) return [null, E(400, f, "Links, emails, @handles and phone numbers can\u2019t go on screen.", origin, { field: f })];
    if (soBad(v)) return [null, E(400, f, "Let\u2019s keep it friendly for everyone watching. Try different wording.", origin, { field: f })]; return [v, null]; };

  switch (it.kind) {
    case "plustime": {
      const used = P.one("SELECT item FROM porders WHERE uid=? AND item IN ('plus7','plus30') AND month=? AND refunded=0 LIMIT 1", u.id, mo);
      if (used) return E(400, "month", "You\u2019ve already redeemed Cable+ time this month. You can again on the 1st.", origin);
      if (pl.life) return E(400, "life", "You already have lifetime Cable+.", origin);
      const base = Math.max(now, +r.plus_until || 0, card), until = base + it.days * DAY;
      if (until - now > 93 * DAY) return E(400, "too_far", "You already have plenty of Cable+ days banked. Redeem again closer to the end.", origin);
      if (!debit("Redeemed " + it.label)) return E(409, "busy", "Try again.", origin);
      P.sql.exec("UPDATE users SET plus_until=? WHERE uid=?", until, u.id);
      order("done", { days: it.days, base, until });
      return done({ plus_until: until });
    }
    case "unlock": {
      let k = it.id, v = "";
      if (it.need === "theme") { const t = String(b.theme || ""); if (!THEMES.includes(t)) return E(400, "theme", "Pick a theme to unlock.", origin); k = "theme:" + t; }
      if (it.need === "color") { v = String(b.color || ""); if (!COLORS.includes(v)) return E(400, "color", "Pick a color.", origin); }
      if (P.one("SELECT k FROM punlock WHERE uid=? AND k=?", u.id, k)) return E(400, "have", "You already have that.", origin);
      if (!debit("Shop: " + it.label + (it.need === "theme" ? " (" + k.slice(6) + ")" : ""))) return E(409, "busy", "Try again.", origin);
      P.sql.exec("INSERT INTO punlock (uid,k,v,until,t) VALUES (?,?,?,0,?)", u.id, k, v, now);
      order("done", { k, v }); return done();
    }
    case "stack": case "use": {
      const have = (P.one("SELECT n FROM pinv WHERE uid=? AND item=?", u.id, it.id) || { n: 0 }).n;
      if (have >= it.max) return E(400, "max", "You can hold up to " + it.max + ".", origin);
      if (!debit()) return E(409, "busy", "Try again.", origin);
      P.sql.exec("INSERT INTO pinv (uid,item,n) VALUES (?,?,1) ON CONFLICT(uid,item) DO UPDATE SET n=n+1", u.id, it.id);
      order("done", {}); return done();
    }
    case "pass": {
      const k = "pass:" + it.id, cur = P.one("SELECT until FROM punlock WHERE uid=? AND k=?", u.id, k), from = Math.max(now, cur ? +cur.until : 0), until = from + it.hours * 3600000;
      if (until - now > 62 * DAY) return E(400, "too_far", "You already have this pass for a while.", origin);
      if (it.id === "flpass" && pl.on) return E(400, "have", "First Look is already yours with Cable+.", origin);
      if (!debit()) return E(409, "busy", "Try again.", origin);
      P.sql.exec("INSERT INTO punlock (uid,k,v,until,t) VALUES (?,?,'',?,?) ON CONFLICT(uid,k) DO UPDATE SET until=excluded.until", u.id, k, until, now);
      order("done", { until }); return done({ until });
    }
    case "collect": {
      if (it.id === "pack") {
        if (!debit()) return E(409, "busy", "Try again.", origin);
        const pid = "p" + rid(10);
        P.sql.exec("INSERT OR IGNORE INTO cuser (uid,created) VALUES (?,?)", u.id, now);
        P.sql.exec("INSERT INTO cpacks (id,uid,state,src,offered,expires,force_golden) VALUES (?,?,?,?,?,?,0)", pid, u.id, "offered", "shop", now, now + 365 * DAY);
        order("done", { pack: pid }); return done({ pack: pid });
      }
      if (it.id === "pickcard") {
        const cid = String(b.card || ""); if (!CARDS[cid]) return E(400, "card", "Pick a card from the set.", origin);
        if (!debit("Shop: picked card " + cid)) return E(409, "busy", "Try again.", origin);
        P.sql.exec("INSERT INTO ccards (uid,cid,n,first) VALUES (?,?,1,?) ON CONFLICT(uid,cid) DO UPDATE SET n=n+1", u.id, cid, now);
        order("done", { card: cid }); return done({ card: cid });
      }
      if (it.id === "trade") {
        const give = String(b.give || ""), want = String(b.want || "");
        if (!CARDS[give] || !CARDS[want] || give === want) return E(400, "trade", "Pick a duplicate to give and a card you\u2019re missing.", origin);
        const g = P.one("SELECT n FROM ccards WHERE uid=? AND cid=?", u.id, give), w = P.one("SELECT n FROM ccards WHERE uid=? AND cid=?", u.id, want);
        if (!g || g.n < 2) return E(400, "dupe", "You can only trade a card you have two or more of.", origin);
        if (w && w.n > 0) return E(400, "have", "You already have that card.", origin);
        if (CARDS[want] === "epic" && CARDS[give] !== "epic") return E(400, "rarity", "Trade an epic for an epic, or pick a rare or common.", origin);
        if (!debit("Shop: traded " + give + " for " + want)) return E(409, "busy", "Try again.", origin);
        P.sql.exec("UPDATE ccards SET n=n-1 WHERE uid=? AND cid=?", u.id, give);
        P.sql.exec("INSERT INTO ccards (uid,cid,n,first) VALUES (?,?,1,?) ON CONFLICT(uid,cid) DO UPDATE SET n=n+1", u.id, want, now);
        order("done", { give, want }); return done({ give, want });
      }
      return E(400, "bad_item", "That isn\u2019t in the shop.", origin);
    }
    case "drop": {
      if (drop.stock && (drop.sold || 0) >= drop.stock) return E(410, "sold_out", "This month\u2019s drop is sold out.", origin);
      if (P.one("SELECT id FROM porders WHERE uid=? AND item='drop' AND month=? AND refunded=0", u.id, mo)) return E(400, "have", "One drop per account each month.", origin);
      let note = ""; if (drop.need === "text") { const [v, err] = textOk(b.text, "text", 120, 1); if (err) return err; note = v; }
      if (!debit("Shop: monthly drop \u00b7 " + drop.label)) return E(409, "busy", "Try again.", origin);
      drop.sold = (drop.sold || 0) + 1; P.kvSet("drop:" + mo, drop);
      order(it.approval ? "pending" : "done", { text: note }, "", "", "Monthly drop: " + drop.label); return done();
    }
    case "order": break;
    default: return E(400, "bad_item", "That isn\u2019t in the shop.", origin);
  }
  // ---------- on air / approval orders ----------
  if (it.id === "premseat") {
    const pid = clean(b.premiere, 10), pm = P.one("SELECT id, title, start, gone FROM premieres WHERE id=?", pid);
    if (!pm || pm.gone || pm.start < now) return E(400, "premiere", "Pick a Premiere Night that hasn\u2019t started.", origin);
    if (P.one("SELECT uid FROM pseats WHERE pid=? AND uid=?", pid, u.id)) return E(400, "have", "You already have a seat at this premiere.", origin);
    if (P.one("SELECT COUNT(*) n FROM pseats WHERE pid=?", pid).n >= 50) return E(400, "full", "Reserved seats for this premiere are full.", origin);
    if (!debit("Shop: Premiere Night seat \u00b7 " + pm.title)) return E(409, "busy", "Try again.", origin);
    P.sql.exec("INSERT INTO pseats (pid,uid,name,t) VALUES (?,?,?,?)", pid, u.id, u.name, now);
    P.sql.exec("INSERT OR IGNORE INTO punlock (uid,k,v,until,t) VALUES (?,?,'',0,?)", u.id, "badge:premseat", now);
    order("done", { premiere: pid, title: pm.title }); return done();
  }
  if (it.id === "shoutout") {
    if (!P._soNew) return E(503, "off", "Shoutouts are paused right now.", origin);
    const so = await P._soNew(u, b.so || {}, L); // validates like /so/new, skips the monthly quota (points pay for it)
    if (so.err) return E(so.st || 400, so.code || "bad", so.msg, origin, so.field ? { field: so.field } : null);
    if ((P.row(u.id) || { pts: 0 }).pts < it.cost || !debit("Shop: On-Air Shoutout")) { P.sql.exec("DELETE FROM shoutouts WHERE id=?", so.id); return E(409, "busy", "Try again.", origin); }
    order("pending", { so: so.id, ch: so.ch, start: so.start }, "so:" + so.id, so.ch);
    return done({ so: so.id });
  }
  if (it.id === "reqprio") {
    const [text, err] = textOk(b.text, "text", 400, 2); if (err) return err;
    const kind = b.kind === "channel" ? "channel" : "show", qid = rid(8);
    if (P.one("SELECT COUNT(*) n FROM porders WHERE uid=? AND item='reqprio' AND status='pending' AND refunded=0", u.id).n >= 3) return E(429, "pending", "You have 3 priority requests waiting already.", origin);
    if (!debit("Shop: Request Line priority")) return E(409, "busy", "Try again.", origin);
    P.sql.exec("INSERT INTO requests (id,uid,name,email,kind,text,status,note,t,ut,prio) VALUES (?,?,?,?,?,?,?,?,?,?,1)", qid, u.id, u.name, u.email, kind, text, "received", "", now, now);
    order("pending", { kind, text, req: qid }, "req:" + qid); return done({ req: qid });
  }
  // free-form on-air orders the owner fulfils by hand after approving (guide name, movie night, NBC prime, party, trophy)
  const data = {};
  if (it.need === "movie" || it.need === "movienight") {
    const [t, err] = textOk(b.title, "title", 120, 1); if (err) return err; data.title = t;
    const dt = String(b.date || ""); if (!/^\d{4}-\d{2}-\d{2}$/.test(dt) || dt < etDay(now + DAY) || dt > etDay(now + 60 * DAY)) return E(400, "date", "Pick a date from tomorrow up to 60 days out.", origin, { field: "date" });
    data.date = dt; if (b.i != null && Number.isFinite(+b.i)) data.i = Math.floor(+b.i);
  }
  let ch = "";
  if (it.need === "movienight") {
    ch = String(b.ch || ""); if (!MOVIE_CHANNELS[ch]) return E(400, "ch", "Pick a movie channel.", origin, { field: "ch" });
    const w = etWeek(Date.parse(data.date + "T17:00:00Z"));
    if (P.one("SELECT id FROM porders WHERE item='movienight' AND ch=? AND week=? AND refunded=0 AND status IN ('pending','approved','done')", ch, w))
      return E(409, "week", MOVIE_CHANNELS[ch] + " already has a member\u2019s movie that week. Pick another week or channel.", origin);
    data.ch = ch; data.chname = MOVIE_CHANNELS[ch];
    if (!debit("Shop: movie of the night on " + data.chname)) return E(409, "busy", "Try again.", origin);
    P.sql.exec("INSERT INTO porders (id,uid,name,email,item,label,cost,status,data,link,month,week,ch,created,test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      oid, u.id, u.name, u.email, it.id, it.label, it.cost, "pending", JSON.stringify(data), "", mo, w, ch, now, test);
    return done();
  }
  if (it.need === "party") { const [t, err] = textOk(b.title, "title", 80, 2); if (err) return err; data.title = t; const w = Math.floor(+b.when || 0); if (!(w > now + 30 * MIN && w < now + 30 * DAY)) return E(400, "when", "Pick a time from 30 minutes to 30 days out.", origin, { field: "when" }); data.when = w; }
  if (it.need === "trophy") { const [t, err] = textOk(b.title, "title", 40, 2); if (err) return err; data.title = t; }
  if (it.id === "guidename") data.credit = "Tonight\u2019s movie picked by " + clean(u.name, 40);
  if (P.one("SELECT COUNT(*) n FROM porders WHERE uid=? AND item=? AND status='pending' AND refunded=0", u.id, it.id).n >= 2) return E(429, "pending", "You have that waiting for approval already.", origin);
  if (!debit()) return E(409, "busy", "Try again.", origin);
  order("pending", data); return done();
}

async function owner(P, u, req, p, b, url, origin, H) {
  const { J, E } = H, now = Date.now();
  if (p === "/owner/points/migration") return J({ v2: P.kvGet("pts_v2", null), top: P.all("SELECT c.uid, u.name, c.before, c.after FROM pconv c LEFT JOIN users u ON u.uid=c.uid ORDER BY c.before DESC LIMIT 50") }, 200, origin);
  if (p === "/owner/shop" && req.method === "GET") {
    reconcile(P);
    const pend = P.all("SELECT * FROM porders WHERE status='pending' AND refunded=0 ORDER BY created LIMIT 200").map((o) => ordOut(o, true));
    const log = P.all("SELECT * FROM porders ORDER BY created DESC LIMIT 300").map((o) => ordOut(o, true));
    const mo = etMonth(), next = etMonth(now + 32 * DAY);
    return J({ pending: pend, log, drop: dropOf(P, mo), drop_next: dropOf(P, next), month: mo, next_month: next,
      stats: { spent30: P.one("SELECT COALESCE(-SUM(d),0) n FROM ledger WHERE k='shop' AND t>?", now - 30 * DAY).n, earned30: P.one("SELECT COALESCE(SUM(d),0) n FROM ledger WHERE d>0 AND k NOT IN ('refund','convert') AND t>?", now - 30 * DAY).n,
        balance: P.one("SELECT COALESCE(SUM(pts),0) n FROM users").n, holders: P.one("SELECT COUNT(*) n FROM users WHERE pts>0").n },
      migration: P.kvGet("pts_v2", null), items: ITEMS.map((x) => ({ id: x.id, label: x.label, cost: x.cost })) }, 200, origin);
  }
  if (req.method !== "POST") return E(405, "method", "Not allowed.", origin);
  if (p === "/owner/shop/decide") {
    const o = P.one("SELECT * FROM porders WHERE id=?", clean(b.id, 14)); if (!o) return E(404, "none", "No such order.", origin);
    const note = clean(b.note, 300), d = b.decision;
    if (o.status !== "pending" || o.refunded) return E(400, "state", "That order isn\u2019t waiting.", origin);
    if (d === "approve") {
      if (o.link.startsWith("so:")) { try { P.sql.exec("UPDATE shoutouts SET status='approved', note=?, decided=?, decided_by=? WHERE id=? AND status='pending'", note, now, u.email, o.link.slice(3)); } catch (e) {} }
      if (o.link.startsWith("req:")) P.sql.exec("UPDATE requests SET status='approved', note=?, ut=? WHERE id=?", note, now, o.link.slice(4));
      P.sql.exec("UPDATE porders SET status='approved', decided=?, decided_by=?, note=? WHERE id=?", now, u.email, note, o.id);
    } else if (d === "decline") {
      if (o.link.startsWith("so:")) { try { P.sql.exec("UPDATE shoutouts SET status='rejected', note=?, decided=?, decided_by=? WHERE id=? AND status='pending'", note, now, u.email, o.link.slice(3)); } catch (e) {} }
      if (o.link.startsWith("req:")) P.sql.exec("UPDATE requests SET status='declined', note=?, ut=? WHERE id=?", note, now, o.link.slice(4));
      P.sql.exec("UPDATE porders SET note=?, decided=?, decided_by=? WHERE id=?", note, now, u.email, o.id);
      refund(P, P.one("SELECT * FROM porders WHERE id=?", o.id), "declined");
    } else return E(400, "decision", "Approve or decline.", origin);
    return J({ ok: true, order: ordOut(P.one("SELECT * FROM porders WHERE id=?", o.id), true) }, 200, origin);
  }
  if (p === "/owner/shop/done") { P.sql.exec("UPDATE porders SET status='done', decided=CASE WHEN decided>0 THEN decided ELSE ? END WHERE id=? AND status='approved' AND refunded=0", now, clean(b.id, 14)); return J({ ok: true }, 200, origin); }
  if (p === "/owner/shop/drop") { // one owner-set item slot per month (never After Dark or anything adult)
    const mo = /^\d{4}-\d{2}$/.test(String(b.month || "")) ? b.month : etMonth();
    if (b.clear) { P.sql.exec("DELETE FROM kv WHERE k=?", "drop:" + mo); return J({ ok: true, drop: null }, 200, origin); }
    const label = clean(b.label, 60), cost = Math.round(+b.cost || 0);
    if (label.length < 2) return E(400, "label", "Name the drop.", origin);
    if (/after\s*dark|adult|xxx|18\+/i.test(label + " " + (b.desc || ""))) return E(400, "adult", "After Dark and adult items can\u2019t be in the shop.", origin);
    if (!(cost >= 10 && cost <= 100000)) return E(400, "cost", "Cost between 10 and 100,000 points.", origin);
    const old = P.kvGet("drop:" + mo, null) || {};
    const d = { label, desc: clean(b.desc, 200), cost, stock: Math.max(0, Math.round(+b.stock || 0)), who: ["all", "plus"].includes(b.who) ? b.who : "all",
      need: b.need === "text" ? "text" : "", approval: b.approval !== false, tv: !!b.tv, sold: old.sold || 0, set: now, by: u.email };
    P.kvSet("drop:" + mo, d); return J({ ok: true, drop: d, month: mo }, 200, origin);
  }
  if (p === "/owner/shop/qa-give") { // QA copies only (env PTS_QA): points for a test- account
    if (!P.env || !P.env.PTS_QA) return E(404, "not_found", "Not found.", origin);
    const r = P.one("SELECT uid, email FROM users WHERE uid=?", String(b.uid || "")); if (!r || !/^test-/.test(String(r.email))) return E(400, "who", "Test accounts only.", origin);
    P.give(r.uid, Math.round(+b.pts || 0), "qa", "qa:" + Date.now(), "QA points"); if (b.plus) P.sql.exec("UPDATE users SET plus_until=? WHERE uid=?", Date.now() + 30 * DAY, r.uid);
    return J({ ok: true, pts: P.row(r.uid).pts }, 200, origin);
  }
  if (p === "/owner/shop/purge-test") {
    const ids = P.all("SELECT uid FROM users WHERE email LIKE 'test-%'").map((r) => r.uid); let n = 0;
    for (const id of ids) { n += P.one("SELECT COUNT(*) n FROM porders WHERE uid=?", id).n; for (const t of ["porders", "pinv", "punlock", "podplay", "pconv", "pseats"]) P.sql.exec(`DELETE FROM ${t} WHERE uid=?`, id); P.sql.exec("DELETE FROM requests WHERE uid=?", id); }
    return J({ ok: true, accounts: ids.length, orders: n }, 200, origin);
  }
  return E(404, "not_found", "Not found.", origin);
}
