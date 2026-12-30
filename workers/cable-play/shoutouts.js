// On-Air Shoutouts (Cable+ exclusive, 2026-12-25, Chase). A member writes a short shoutout for an occasion (birthday,
// anniversary, graduation, game day, congrats, holiday, in memory, just because), picks the channel and an ET time window,
// and it shows as an animated lower-third on that channel for everyone watching then. Every shoutout waits in the owner's
// approval queue (/studio/play/, one click); nothing airs unapproved. A pending shoutout whose window ends unreviewed expires.
// Lives in the cable-play Durable Object (tables shoutouts + so_seen), kept in this module so worker.js only routes here:
//   worker.js top-level fetch: soEdge(req, fwd) for GET /so/live -> served from the isolate (30 s) / colo cache (60 s)
//   Play.fetch:                soRoute(this, req, p, b, url, origin, ip, H) for every /so/... path
// Tunables: shoutouts.json on the Cable site (read every 5 min; defaults below). After Dark / adult channels are refused.
// Endpoints (JSON, same CORS as the rest of cable-play):
//   public:  GET /so/live[?qa=1]            approved shoutouts on air now or in the next 12 h (test ones only with qa=1)
//            POST /so/seen {id, dev}         one count per device per shoutout ("seen on N screens")
//   member:  GET /so/mine                    my shoutouts with status + quota + limits + plus
//            POST /so/new {occ,to,msg,sign,ch,start,dur,ph}   (Cable+; filtered; rate-limited)
//            POST /so/cancel {id}             my pending/approved shoutout that hasn't started
//   owner:   GET /so/owner/list              queue (pending first) + recent decisions + counts
//            POST /so/owner/decide {id, action: approve|reject|pull, note}
//            POST /so/owner/purge-test        QA cleanup (shoutouts from test- accounts)
const SITE = "https://watch.cable-tv.workers.dev";
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
export const SO_OCC = ["birthday", "anniversary", "graduation", "gameday", "congrats", "holiday", "memory", "justbecause"];
const SO_DEF = { enabled: true, per_month: 3, max_pending: 2, max_to: 30, max_msg: 120, max_sign: 40, min_lead_min: 20, max_ahead_days: 60,
  durations: [30, 60, 120, 180], max_per_slot: 4, show_sec: 14, repeat_min: 20, max_shows: 3, extra_words: [] };

// ---- word filter (server only; the app never ships this list) ----
// tokens: whole words after normalising leetspeak and repeated letters. roots: also caught inside run-together letters
// ("f u c k", "fuuuck"), so only unambiguous roots go there.
const ROOTS = ["fuck", "fuk", "fck", "shit", "cunt", "nigger", "nigga", "faggot", "fagot", "motherf", "bitch", "whore", "slut", "wetback", "tranny", "porn", "dildo", "jizz", "blowjob", "handjob", "asshole", "dickhead", "kkk", "hitler"];
const TOKENS = new Set(["ass", "asses", "arse", "bastard", "bastards", "damn", "dammit", "goddamn", "hell", "crap", "dick", "dicks", "piss", "pissed", "prick", "twat", "wank", "wanker",
  "bollocks", "bugger", "fag", "fags", "dyke", "homo", "coon", "gook", "raghead", "beaner", "sex", "sexy", "nude", "nudes", "naked", "boobs", "tits", "titty", "penis", "vagina", "anal",
  "horny", "milf", "thot", "hoe", "hoes", "skank", "douche", "douchebag", "jackass", "dumbass", "smartass", "suicide", "terrorist", "isis", "drugs", "cocaine", "meth", "weed", "420", "onlyfans",
  "cum", "rape", "raped", "rapist", "retard", "retarded", "kike", "chink", "spic", "spick", "pedo", "pedophile", "cock", "cocks", "pussy", "nazi", "nazis", "niga", "nigs"]);
// Roots that sit inside ordinary words stay whole-word only: cock (peacock), spic (spicy), pedo (torpedo), rapist (therapist).
const LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", "$": "s", "!": "i", "|": "i", "+": "t" };
function norm(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[0134578@$!|+]/g, (c) => LEET[c] || c); }
export function soBad(text, extra) {
  const n = norm(text), words = n.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const raw = String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean); // "420" etc. before leet mapping
  const ex = new Set((extra || []).map((w) => norm(w).replace(/[^a-z0-9 ]/g, "")).filter(Boolean));
  for (const w of words.concat(raw)) { const d = w.replace(/(.)\1+/g, "$1"); if (TOKENS.has(w) || TOKENS.has(d) || ex.has(w) || ex.has(d)) return true; }
  const joined = n.replace(/[^a-z]/g, ""), dj = joined.replace(/(.)\1+/g, "$1");
  for (const r of ROOTS) if (joined.indexOf(r) >= 0 || dj.indexOf(r) >= 0) return true;
  for (const w of ex) if (w.length >= 4 && joined.indexOf(w.replace(/ /g, "")) >= 0) return true;
  return false;
}
// links, emails, @handles and phone numbers stay out of shoutouts (spam / personal info on everyone's screen)
export function soLinky(text) {
  const t = String(text || "");
  return /https?:|www\.|\.(com|net|org|io|tv|ly|gg|me|co|us|info|biz|xyz)\b/i.test(t) || /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(t) || /(^|\s)@[A-Za-z0-9_]{2,}/.test(t) || /(\d[\s().-]*){7,}/.test(t);
}

// ---- ET helpers ----
const etF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const etT = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const soEt = (ms) => etF.format(new Date(ms)) + " ET";

// ---- edge copy of the public live list (called from the worker's top-level fetch, before the Durable Object) ----
// Every screen polls GET /so/live every few minutes; each Worker isolate keeps the answer 30 s (and the colo cache 60 s
// where the Cache API works), so the Durable Object sees about one request per isolate per 30 s however many are watching.
let LIVE = null; // {t, body}
export async function soEdge(req, fwd) {
  const u = new URL(req.url), origin = req.headers.get("Origin") || "";
  if (req.method !== "GET" || u.searchParams.get("qa")) return fwd(req);
  const allow = /^https:\/\/(watch\.cable-tv\.workers\.dev|chasebdillard-ai\.github\.io)$/.test(origin) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin);
  const send = (body, how) => { const h = new Headers({ "Content-Type": "application/json", "Cache-Control": "public, max-age=60", "Vary": "Origin", "X-So-Edge": how }); if (allow) h.set("Access-Control-Allow-Origin", origin); return new Response(body, { status: 200, headers: h }); };
  const now = Date.now();
  if (LIVE && now - LIVE.t < 30000) return send(LIVE.body, "mem");
  const key = new Request("https://cable-play-so.cache/so/live", { method: "GET" });
  let c = null; try { c = caches.default; const hit = await c.match(key); if (hit) { const body = await hit.text(); LIVE = { t: now, body }; return send(body, "cache"); } } catch (e) {}
  const r = await fwd(req);
  if (r.status !== 200) return r;
  const body = await r.text(); LIVE = { t: now, body };
  try { if (c) await c.put(key, new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" } })); } catch (e) {}
  return send(body, "do");
}

// ---- schema + config (lazy: created on the first /so call) ----
function ensure(P) {
  if (P._soOk) return;
  P.sql.exec(`CREATE TABLE IF NOT EXISTS shoutouts (id TEXT PRIMARY KEY, uid TEXT, name TEXT, first TEXT, email TEXT, occ TEXT, to_name TEXT, msg TEXT, sign TEXT,
    ch TEXT, chname TEXT, chnum TEXT, start INTEGER, end INTEGER, status TEXT, note TEXT DEFAULT '', created INTEGER, decided INTEGER DEFAULT 0, decided_by TEXT DEFAULT '',
    seen INTEGER DEFAULT 0, test INTEGER DEFAULT 0)`);
  P.sql.exec(`CREATE INDEX IF NOT EXISTS so_u ON shoutouts(uid, created)`);
  P.sql.exec(`CREATE INDEX IF NOT EXISTS so_st ON shoutouts(status, end)`);
  P.sql.exec(`CREATE TABLE IF NOT EXISTS so_seen (sid TEXT, dev TEXT, t INTEGER, PRIMARY KEY (sid, dev))`);
  P._soOk = true;
}
async function soCfg(P) {
  const now = Date.now();
  if (P._soCfg && now - P._soCfg.t < 300000) return P._soCfg.v;
  let j = null;
  try { const r = await fetch(SITE + "/shoutouts.json?" + Math.floor(now / 300000), { cf: { cacheTtl: 60 } }); if (r.ok) j = await r.json(); } catch (e) {}
  const v = JSON.parse(JSON.stringify(SO_DEF));
  if (j && typeof j === "object") {
    if (typeof j.enabled === "boolean") v.enabled = j.enabled;
    const lim = { per_month: [0, 50], max_pending: [1, 20], max_to: [5, 40], max_msg: [20, 200], max_sign: [5, 60], min_lead_min: [0, 1440], max_ahead_days: [1, 120], max_per_slot: [1, 20], show_sec: [6, 60], repeat_min: [5, 240], max_shows: [1, 10] };
    for (const k in lim) if (Number.isFinite(+j[k]) && +j[k] >= lim[k][0] && +j[k] <= lim[k][1]) v[k] = Math.round(+j[k]);
    if (Array.isArray(j.durations)) { const d = j.durations.map((x) => Math.round(+x)).filter((x) => x >= 15 && x <= 360); if (d.length) v.durations = d.slice(0, 8); }
    if (Array.isArray(j.extra_words)) v.extra_words = j.extra_words.map((w) => String(w || "").slice(0, 40)).filter(Boolean).slice(0, 500);
  }
  P._soCfg = { t: now, v }; return v;
}
async function lineup(P) { // the channel list (roku/v2/guide.json: every channel with id/number/name; adult flagged), hourly
  const now = Date.now();
  if (P._soLu && now - P._soLu.t < HOUR) return P._soLu.v;
  let m = null;
  try { const r = await fetch(SITE + "/roku/v2/guide.json?" + Math.floor(now / HOUR), { cf: { cacheTtl: 300 } }); if (r.ok) { const j = await r.json(); m = {}; for (const c of (j.ch || [])) if (c && c.id) m[c.id] = { n: String(c.n), name: String(c.name || c.id), adult: !!(c.adult || c.id === "afterdark") }; } } catch (e) {}
  if (!m && P._soLu) return P._soLu.v;
  P._soLu = { t: now, v: m }; return m;
}
function soHit(P, key, max, win) { // own counters in the shared rl table
  const now = Date.now(), k = "so:" + key, r = P.one("SELECT n, reset FROM rl WHERE k=?", k);
  if (!r || r.reset <= now) { P.sql.exec("INSERT INTO rl (k,n,reset) VALUES (?,1,?) ON CONFLICT(k) DO UPDATE SET n=1, reset=excluded.reset", k, now + win); return false; }
  if (r.n >= max) return true;
  P.sql.exec("UPDATE rl SET n=n+1 WHERE k=?", k); return false;
}
const firstName = (n) => (String(n || "").trim().split(/\s+/)[0] || "A Cable member").slice(0, 20);
function expire(P) { P.sql.exec("UPDATE shoutouts SET status='expired' WHERE status='pending' AND end<=?", Date.now()); }
function stateOf(r, now) { // what the member sees
  if (r.status === "approved") return r.end <= now ? "aired" : r.start <= now ? "live" : "approved";
  return r.status; // pending | rejected | cancelled | pulled | expired
}
function out(r, now, owner) {
  const o = { id: r.id, occ: r.occ, to: r.to_name, msg: r.msg, sign: r.sign, from: r.first, ch: r.ch, chname: r.chname, chnum: r.chnum, start: r.start, end: r.end,
    status: r.status, state: stateOf(r, now), note: r.note || "", created: r.created, decided: r.decided || 0, seen: r.seen || 0 };
  if (owner) Object.assign(o, { name: r.name, email: r.email, uid: r.uid, test: r.test, by: r.decided_by || "", when: etF.format(new Date(r.start)) + " \u2013 " + etT.format(new Date(r.end)) + " ET" });
  return o;
}
function quota(P, u, c, now) {
  const L = P.all("SELECT created FROM shoutouts WHERE uid=? AND created>? AND status IN ('pending','approved') ORDER BY created", u.id, now - 30 * DAY);
  const pend = P.one("SELECT COUNT(*) n FROM shoutouts WHERE uid=? AND status='pending'", u.id).n;
  return { used: L.length, per_month: c.per_month, left: u.owner ? 99 : Math.max(0, c.per_month - L.length), resets: L.length ? L[0].created + 30 * DAY : 0, pending: pend, max_pending: c.max_pending };
}
function liveList(P, qa) {
  const now = Date.now();
  return P.all("SELECT * FROM shoutouts WHERE status='approved' AND end>? AND start<? AND (test=0 OR ?) ORDER BY start LIMIT 200", now, now + 12 * HOUR, qa ? 1 : 0)
    .map((r) => ({ id: r.id, occ: r.occ, to: r.to_name, msg: r.msg, sign: r.sign, from: r.first, ch: r.ch, start: r.start, end: r.end }));
}

// create one shoutout (validation shared by /so/new and the Points Shop, which passes o.paid = true: no monthly quota, still owner-approved)
const SE = (st, code, msg, extra) => ({ err: 1, st, code, msg, extra, field: extra && extra.field });
export async function soCreate(P, u, b, o) {
  ensure(P); o = o || {};
  const c = await soCfg(P), now = Date.now(), clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

    if (!c.enabled && !u.owner && !o.paid) return SE(403, "off", "Shoutouts are paused right now. Try again soon.");
    if (!o.paid && !(await P.plus(u, b.ph)).on) return SE(403, "plus", "On-Air Shoutouts are a Cable+ feature.");
    const occ = SO_OCC.includes(b.occ) ? b.occ : "";
    if (!occ) return SE(400, "occ", "Pick an occasion.");
    const to = clean(b.to, 80), msg = clean(b.msg, 400), sign = clean(b.sign, 80);
    if (to.length < 1) return SE(400, "to", "Who is the shoutout for?");
    if (to.length > c.max_to) return SE(400, "to", "Keep the name to " + c.max_to + " characters.");
    if (msg.length < 2) return SE(400, "msg", "Add a short message.");
    if (msg.length > c.max_msg) return SE(400, "msg", "Keep the message to " + c.max_msg + " characters.");
    if (sign.length > c.max_sign) return SE(400, "sign", "Keep the sign-off to " + c.max_sign + " characters.");
    for (const [f, v] of [["to", to], ["msg", msg], ["sign", sign]]) {
      if (soLinky(v)) return SE(400, f, "Links, emails, @handles and phone numbers can\u2019t go on screen.", { field: f });
      if (soBad(v, c.extra_words)) return SE(400, f, "Let\u2019s keep it friendly for everyone watching. Try different wording.", { field: f });
    }
    const L = o.lineup !== undefined ? o.lineup : await lineup(P), chid = clean(b.ch, 40);
    if (!/^[a-z0-9_-]{1,40}$/.test(chid) || chid === "afterdark") return SE(400, "ch", "Pick a channel.");
    let ch = L ? L[chid] : null;
    if (L && (!ch || ch.adult)) return SE(400, "ch", "That channel can\u2019t carry shoutouts.");
    if (!ch) ch = { n: clean(b.chnum, 6), name: clean(b.chname, 40) || chid }; // lineup unreachable: the app's name, owner reviews it anyway
    const start = Math.round(+b.start || 0), dur = Math.round(+b.dur || 0);
    if (!c.durations.includes(dur)) return SE(400, "dur", "Pick how long it runs.");
    if (start % (15 * MIN) !== 0) return SE(400, "time", "Start on the quarter hour.");
    if (start < now + c.min_lead_min * MIN && !u.owner) return SE(400, "time", "Pick a start at least " + c.min_lead_min + " minutes from now so it can be approved in time.");
    if (start < now - (u.owner ? 15 : 5) * MIN) return SE(400, "time", "That time has passed."); // owners may start in the current quarter hour (tests, last-minute)
    if (start > now + c.max_ahead_days * DAY) return SE(400, "time", "Pick a time within the next " + c.max_ahead_days + " days.");
    const end = start + dur * MIN;
    expire(P);
    if (!u.owner && !o.paid) { // a points Shoutout (shop) is outside the monthly quota
      const q = quota(P, u, c, now);
      if (q.left <= 0) return SE(429, "quota", "You\u2019ve used your " + c.per_month + " shoutouts for now. Your next one opens " + soEt(q.resets) + ".", { resets: q.resets });
      if (q.pending >= c.max_pending) return SE(429, "pending", "You have " + q.pending + " shoutouts waiting for approval. Send more once they\u2019re reviewed.");
    }
    const slot = P.one("SELECT COUNT(*) n FROM shoutouts WHERE ch=? AND status IN ('pending','approved') AND start<? AND end>?", chid, end, start).n;
    if (slot >= c.max_per_slot) return SE(409, "slot", "That time on " + ch.name + " is fully booked. Pick another time or channel.");
    let id = ""; for (let i = 0; i < 6 && !id; i++) { const x = "s" + Math.random().toString(36).slice(2, 10); if (!P.one("SELECT id FROM shoutouts WHERE id=?", x)) id = x; }
    P.sql.exec("INSERT INTO shoutouts (id,uid,name,first,email,occ,to_name,msg,sign,ch,chname,chnum,start,end,status,created,test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      id, u.id, u.name, firstName(u.name), u.email, occ, to, msg, sign, chid, ch.name, String(ch.n || ""), start, end, "pending", now, /^test-/.test(u.email) ? 1 : 0);
    return { id, ch: chid, start, end, item: out(P.one("SELECT * FROM shoutouts WHERE id=?", id), now), quota: quota(P, u, c, now) };
  }
export async function soLineup(P) { return await lineup(P); }

export async function soRoute(P, req, p, b, url, origin, ip, H) {
  const { J, E, clean } = H;
  ensure(P);
  const now = Date.now();
  // ---------- public ----------
  if (p === "/so/live" && req.method === "GET") {
    if (soHit(P, "read:" + ip, 300, 600000)) return E(429, "slow_down", "Too many requests.", origin);
    expire(P);
    const c = await soCfg(P), qa = !!url.searchParams.get("qa");
    const body = JSON.stringify({ now, items: c.enabled ? liveList(P, qa) : [], show_sec: c.show_sec, repeat_min: c.repeat_min, max_shows: c.max_shows });
    return J(JSON.parse(body), 200, origin, qa ? "no-store" : "public, max-age=60");
  }
  if (p === "/so/seen" && req.method === "POST") {
    const id = clean(b.id, 12), dev = clean(b.dev, 40);
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(dev) || !id) return E(400, "bad", "Bad request.", origin);
    if (soHit(P, "seen:" + ip, 60, 600000)) return J({ ok: true, n: 0 }, 200, origin);
    const r = P.one("SELECT id, status, start, end FROM shoutouts WHERE id=?", id);
    if (!r || r.status !== "approved" || r.start > now + 5 * MIN || r.end < now - 10 * MIN) return J({ ok: true, n: 0 }, 200, origin);
    P.sql.exec("INSERT OR IGNORE INTO so_seen (sid,dev,t) VALUES (?,?,?)", id, dev, now);
    const n = P.one("SELECT COUNT(*) n FROM so_seen WHERE sid=?", id).n; P.sql.exec("UPDATE shoutouts SET seen=? WHERE id=?", n, id);
    return J({ ok: true, n }, 200, origin);
  }
  // ---------- signed in ----------
  const u = await P.user(req);
  if (!u) return E(401, "signin", "Sign in to your Cable account first.", origin);
  const c = await soCfg(P);
  if (p === "/so/mine" && req.method === "GET") {
    expire(P);
    const pl = await P.plus(u, url.searchParams.get("ph"));
    return J({ items: P.all("SELECT * FROM shoutouts WHERE uid=? ORDER BY created DESC LIMIT 30", u.id).map((r) => out(r, now)), quota: quota(P, u, c, now), plus: !!pl.on, owner: !!u.owner, first: firstName(u.name),
      cfg: { enabled: c.enabled, max_to: c.max_to, max_msg: c.max_msg, max_sign: c.max_sign, min_lead_min: c.min_lead_min, max_ahead_days: c.max_ahead_days, durations: c.durations }, now }, 200, origin);
  }
  if (req.method === "POST" && P.hit("userWrite", u.id)) return E(429, "slow_down", "Too many requests. Try again in a few minutes.", origin);
  if (p === "/so/new" && req.method === "POST") {
    const r = await soCreate(P, u, b, {});
    if (r.err) return E(r.st, r.code, r.msg, origin, r.extra);
    return J({ ok: true, id: r.id, item: r.item, quota: r.quota }, 200, origin);
  }
  if (p === "/so/cancel" && req.method === "POST") {
    const r = P.one("SELECT * FROM shoutouts WHERE id=? AND uid=?", clean(b.id, 12), u.id);
    if (!r) return E(404, "none", "That shoutout is gone.", origin);
    if (!(r.status === "pending" || (r.status === "approved" && r.start > now))) return E(400, "late", "That shoutout can\u2019t be cancelled now.", origin);
    P.sql.exec("UPDATE shoutouts SET status='cancelled', decided=? WHERE id=?", now, r.id);
    return J({ ok: true, quota: quota(P, u, c, now) }, 200, origin);
  }
  // ---------- owner ----------
  if (p.startsWith("/so/owner/")) {
    if (!u.owner) return E(403, "private", "Private.", origin);
    expire(P);
    if (p === "/so/owner/list") {
      const pend = P.all("SELECT * FROM shoutouts WHERE status='pending' ORDER BY start LIMIT 200").map((r) => out(r, now, true));
      const rest = P.all("SELECT * FROM shoutouts WHERE status<>'pending' ORDER BY COALESCE(NULLIF(decided,0), created) DESC LIMIT 100").map((r) => out(r, now, true));
      const cnt = { pending: pend.length, upcoming: P.one("SELECT COUNT(*) n FROM shoutouts WHERE status='approved' AND end>?", now).n, aired: P.one("SELECT COUNT(*) n FROM shoutouts WHERE status='approved' AND end<=?", now).n,
        screens: P.one("SELECT COALESCE(SUM(seen),0) n FROM shoutouts WHERE status='approved'").n };
      return J({ pending: pend, recent: rest, counts: cnt, cfg: c, now }, 200, origin);
    }
    if (p === "/so/owner/decide" && req.method === "POST") {
      const r = P.one("SELECT * FROM shoutouts WHERE id=?", clean(b.id, 12)); if (!r) return E(404, "none", "No such shoutout.", origin);
      const a = b.action, note = clean(b.note, 200);
      if (a === "approve") {
        if (r.status !== "pending" && r.status !== "pulled" && r.status !== "rejected") return E(400, "state", "Only waiting, pulled or rejected shoutouts can be approved.", origin);
        if (r.end <= now) return E(400, "late", "Its time window has already ended.", origin);
        P.sql.exec("UPDATE shoutouts SET status='approved', note=?, decided=?, decided_by=? WHERE id=?", note, now, u.email, r.id);
      } else if (a === "reject") {
        if (r.status !== "pending") return E(400, "state", "Only waiting shoutouts can be rejected (pull an approved one).", origin);
        P.sql.exec("UPDATE shoutouts SET status='rejected', note=?, decided=?, decided_by=? WHERE id=?", note, now, u.email, r.id);
      } else if (a === "pull") {
        if (r.status !== "approved") return E(400, "state", "Only approved shoutouts can be pulled.", origin);
        P.sql.exec("UPDATE shoutouts SET status='pulled', note=?, decided=?, decided_by=? WHERE id=?", note, now, u.email, r.id);
      } else return E(400, "action", "Approve, reject or pull.", origin);
      return J({ ok: true, item: out(P.one("SELECT * FROM shoutouts WHERE id=?", r.id), now, true) }, 200, origin);
    }
    if (p === "/so/owner/purge-test" && req.method === "POST") {
      const ids = P.all("SELECT id FROM shoutouts WHERE test=1 OR email LIKE 'test-%'").map((r) => r.id);
      for (const id of ids) { P.sql.exec("DELETE FROM so_seen WHERE sid=?", id); P.sql.exec("DELETE FROM shoutouts WHERE id=?", id); }
      P.sql.exec("DELETE FROM rl WHERE k LIKE 'so:%'");
      return J({ ok: true, removed: ids.length }, 200, origin);
    }
  }
  return E(404, "not_found", "Not found.", origin);
}
