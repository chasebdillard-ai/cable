// Cable Collectibles (2026-12-25, Chase): Cable+ members earn digital packs of trading cards while they watch.
// Lives inside the cable-play Durable Object (same SQLite, same sessions); worker.js only calls in through
//   collectInit(sql)                       once, in the constructor (tables)
//   collectRoute(play, req, p, b, url, origin, u)   before the signed-in routes; returns a Response or null
// Everything that decides anything (when a pack is offered, what is in it, the Golden Cable Card, its Cable+ month)
// happens here, never in the app. Tunables: play.json "collect" (re-read every 5 min with the rest of play.json).
//
// Packs: the app sends POST /cards/tick {m} once per 5 minutes of real watching (live channel or On Demand, page visible,
// never After Dark). Credit = minutes since the last tick (max 5), so faster ticks earn nothing. Only Cable+ accounts earn.
// When the account's watch minutes since its last pack reach its target (a fresh random number of hours between
// min_hours and max_hours each time), and it has had fewer than daily_cap packs this ET day and holds no unopened pack,
// a pack is offered (the app pops it up). "Later" keeps it in My Collection until offer_ttl_hours.
// POST /cards/open {id}: rolls pack_size cards (weights by rarity, at least one rare or better), and with odds
// 1 in golden_odds the GOLDEN CABLE CARD: 31 days of Cable+ on the account (users.plus_until, stacked after any running
// Cable+ exactly like the Roku Beta gift: max(now, plus_until, card sub end) + 31 days) and a Golden ticket.
// Golden ticket: the winner picks any On Demand movie (POST /cards/golden/pick); Chase approves it on /studio/play/
// (POST /owner/cards/golden/decide); the GitHub Action golden-nbc.yml (scripts/golden_nbc.py) reads approved picks from
// GET /svc/cards/approved (X-Sched-Key = Worker secret SCHED_KEY), puts the movie in the next open NBC 8 PM ET slot in
// live.json, rebuilds data/, pushes, and reports back with POST /svc/cards/scheduled {gid,start,end,commit} (or
// /svc/cards/repick {gid,reason} when the movie can't air). If the Worker secret GH_TOKEN is set, approving also
// dispatches that workflow at once; otherwise its 15-minute schedule picks it up.
// After Dark and adult content are never part of this (cards are On Demand titles only; picks are checked again in the Action).

const DAY = 86400000, HOUR = 3600000;
export const CARDS = { // id -> rarity (Series 1, 50 cards). Must match collect/cards.json on the site.
  e01: "epic", e02: "epic", e03: "epic", e04: "epic", e05: "epic", e06: "epic", e07: "epic", e08: "epic", e09: "epic", e10: "epic",
  r01: "rare", r02: "rare", r03: "rare", r04: "rare", r05: "rare", r06: "rare", r07: "rare", r08: "rare", r09: "rare", r10: "rare",
  r11: "rare", r12: "rare", r13: "rare", r14: "rare", r15: "rare",
  c01: "common", c02: "common", c03: "common", c04: "common", c05: "common", c06: "common", c07: "common", c08: "common", c09: "common",
  c10: "common", c11: "common", c12: "common", c13: "common", c14: "common", c15: "common", c16: "common", c17: "common", c18: "common",
  c19: "common", c20: "common", c21: "common", c22: "common", c23: "common", c24: "common", c25: "common",
};
const IDS = Object.keys(CARDS), TOTAL = IDS.length, BY = { common: [], rare: [], epic: [] };
IDS.forEach((k) => BY[CARDS[k]].push(k));
export const CDEF = { on: true, min_hours: 2, max_hours: 5, daily_cap: 1, offer_ttl_hours: 72, pack_size: 5, golden_odds: 50,
  golden_plus_days: 31, weights: { common: 72, rare: 22, epic: 6 } };

const J = (play, o, st, origin) => new Response(JSON.stringify(o), { status: st || 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...play.cors(origin) } });
const E = (play, st, code, msg, origin) => J(play, { code: st, error_code: code, msg }, st, origin);
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
function rnd() { const a = crypto.getRandomValues(new Uint32Array(2)); return (a[0] * 2 ** 21 + (a[1] >>> 11)) / 2 ** 53; } // [0,1)
function rid(n) { const a = "abcdefghijkmnpqrstuvwxyz23456789", b = crypto.getRandomValues(new Uint8Array(n)); let s = ""; for (let i = 0; i < n; i++) s += a[b[i] % a.length]; return s; }
const etF = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const etDay = (ms) => etF.format(new Date(ms == null ? Date.now() : ms));
function keq(a, b) { a = String(a || ""); b = String(b || ""); if (!a || a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }

export function collectInit(sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS cuser (uid TEXT PRIMARY KEY, wmin REAL DEFAULT 0, need REAL DEFAULT 0, lastt INTEGER DEFAULT 0, day TEXT DEFAULT '',
    dpacks INTEGER DEFAULT 0, packs INTEGER DEFAULT 0, opened INTEGER DEFAULT 0, goldens INTEGER DEFAULT 0, created INTEGER)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS cpacks (id TEXT PRIMARY KEY, uid TEXT, state TEXT, src TEXT, offered INTEGER, expires INTEGER, opened INTEGER DEFAULT 0,
    cards TEXT DEFAULT '', golden INTEGER DEFAULT 0, force_golden INTEGER DEFAULT 0)`);
  sql.exec(`CREATE INDEX IF NOT EXISTS cpacks_u ON cpacks(uid, state)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS ccards (uid TEXT, cid TEXT, n INTEGER DEFAULT 0, first INTEGER, PRIMARY KEY (uid, cid))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS cgolden (id TEXT PRIMARY KEY, uid TEXT, name TEXT, email TEXT, pack TEXT, won INTEGER, plus_base INTEGER DEFAULT 0, plus_until INTEGER DEFAULT 0,
    state TEXT DEFAULT 'pick', od_i INTEGER DEFAULT -1, od_title TEXT DEFAULT '', od_year INTEGER DEFAULT 0, od_dur INTEGER DEFAULT 0, picked INTEGER DEFAULT 0,
    decided INTEGER DEFAULT 0, note TEXT DEFAULT '', slot_start INTEGER DEFAULT 0, slot_end INTEGER DEFAULT 0, commit_sha TEXT DEFAULT '', test INTEGER DEFAULT 0)`);
}

function conf(c, env) { // play.json "collect" over the defaults, clamped (Chase's 1-in-50 stays the default). QA copies may set COLLECT_JSON.
  const v = JSON.parse(JSON.stringify(CDEF)); let j = c && c.collect && typeof c.collect === "object" ? c.collect : {};
  if (env && env.COLLECT_JSON) { try { j = Object.assign({}, j, JSON.parse(env.COLLECT_JSON)); } catch (e) {} }
  if (j.on === false) v.on = false;
  const num = (k, lo, hi) => { if (Number.isFinite(+j[k]) && +j[k] >= lo && +j[k] <= hi) v[k] = +j[k]; };
  num("min_hours", 0.05, 48); num("max_hours", 0.05, 72); num("daily_cap", 0, 10); num("offer_ttl_hours", 1, 720); num("pack_size", 3, 8);
  num("golden_odds", 2, 100000); num("golden_plus_days", 1, 31);
  if (v.max_hours < v.min_hours) v.max_hours = v.min_hours;
  if (j.weights && typeof j.weights === "object") for (const k of ["common", "rare", "epic"]) if (Number.isFinite(+j.weights[k]) && +j.weights[k] >= 0) v.weights[k] = +j.weights[k];
  if (!(v.weights.common + v.weights.rare + v.weights.epic > 0)) v.weights = CDEF.weights;
  return v;
}
function crow(play, uid) {
  let r = play.one("SELECT * FROM cuser WHERE uid=?", uid);
  if (!r) { play.sql.exec("INSERT OR IGNORE INTO cuser (uid,created) VALUES (?,?)", uid, Date.now()); r = play.one("SELECT * FROM cuser WHERE uid=?", uid); }
  const d = etDay(); if (r.day !== d) { play.sql.exec("UPDATE cuser SET day=?, dpacks=0 WHERE uid=?", d, uid); r.day = d; r.dpacks = 0; }
  return r;
}
const newNeed = (k) => Math.round((k.min_hours + rnd() * (k.max_hours - k.min_hours)) * 60 * 10) / 10; // minutes
function openPack(play, uid) { // the account's unopened, unexpired pack (oldest first), expiring the stale ones
  const now = Date.now();
  play.sql.exec("UPDATE cpacks SET state='expired' WHERE uid=? AND state='offered' AND expires<=?", uid, now);
  return play.one("SELECT id, offered, expires, src FROM cpacks WHERE uid=? AND state='offered' ORDER BY offered LIMIT 1", uid);
}
function offer(play, uid, k, src, forceGolden) {
  const now = Date.now(), id = "p" + rid(10);
  play.sql.exec("INSERT INTO cpacks (id,uid,state,src,offered,expires,force_golden) VALUES (?,?,?,?,?,?,?)", id, uid, "offered", src, now, now + k.offer_ttl_hours * HOUR, forceGolden ? 1 : 0);
  play.sql.exec("UPDATE cuser SET packs=packs+1, dpacks=dpacks+1 WHERE uid=?", uid);
  return { id, offered: now, expires: now + k.offer_ttl_hours * HOUR, src };
}
function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }
function rollRarity(w) { const t = w.common + w.rare + w.epic; let x = rnd() * t; if ((x -= w.epic) < 0) return "epic"; if ((x -= w.rare) < 0) return "rare"; return "common"; }
export function rollPack(k, forceGolden) { // pure: what one pack holds (rarest last, so the reveal builds up)
  const golden = forceGolden ? true : rnd() < 1 / k.golden_odds, n = k.pack_size - (golden ? 1 : 0), out = [];
  for (let i = 0; i < n; i++) out.push(rollRarity(k.weights));
  if (n && !out.some((x) => x !== "common")) out[n - 1] = rnd() < k.weights.epic / ((k.weights.epic + k.weights.rare) || 1) ? "epic" : "rare"; // at least one rare or better
  const ord = { common: 0, rare: 1, epic: 2 }; out.sort((a, c) => ord[a] - ord[c]);
  const ids = out.map((r) => pick(BY[r])); if (golden) ids.push("golden");
  return { golden, ids };
}
function owned(play, uid) { const o = {}; for (const r of play.all("SELECT cid, n FROM ccards WHERE uid=?", uid)) o[r.cid] = r.n; return o; }
function goldOut(g) {
  if (!g) return null;
  const now = Date.now(); let st = g.state; if (st === "scheduled" && g.slot_end && now > g.slot_end * 1000) st = "aired";
  return { id: g.id, state: st, won: g.won, plus_until: g.plus_until, od: g.od_i >= 0 ? { i: g.od_i, title: g.od_title, year: g.od_year } : null, picked: g.picked,
    decided: g.decided, note: g.note, start: g.slot_start || 0, end: g.slot_end || 0 };
}
function mine(play, u, k) {
  const r = crow(play, u.id), o = owned(play, u.id), have = Object.keys(o).filter((x) => CARDS[x]).length;
  const by = { common: 0, rare: 0, epic: 0 }; Object.keys(o).forEach((x) => { if (CARDS[x]) by[CARDS[x]]++; });
  return { owned: o, have, total: TOTAL, by, totals: { common: BY.common.length, rare: BY.rare.length, epic: BY.epic.length },
    golden: play.all("SELECT * FROM cgolden WHERE uid=? ORDER BY won DESC", u.id).map(goldOut), goldens: r.goldens,
    opened: r.opened, pack: openPack(play, u.id), progress: r.need ? Math.min(1, r.wmin / r.need) : 0, cfg: { pack_size: k.pack_size, golden_odds: k.golden_odds, on: k.on } };
}

async function tick(play, u, b, origin, k) {
  if (!k.on) return J(play, { ok: true, off: true }, 200, origin);
  const p = await play.plus(u, b.ph); // async first, then one synchronous DO turn
  if (!p.on) return J(play, { ok: true, plus: false }, 200, origin);
  const now = Date.now(), r = crow(play, u.id);
  const el = r.lastt ? (now - r.lastt) / 60000 : 5, mins = Math.max(0, Math.min(5, el, +b.m || 0));
  if (el < 0.9) { const pk = openPack(play, u.id); return J(play, { ok: true, plus: true, pack: pk, got: 0 }, 200, origin); } // too soon: no credit, no reset of the clock
  let need = r.need || newNeed(k), wmin = r.wmin + mins, pk = openPack(play, u.id), fresh = null;
  if (!pk && wmin >= need && r.dpacks < k.daily_cap) { fresh = pk = offer(play, u.id, k, "watch"); wmin = 0; need = newNeed(k); }
  else if (wmin > need) wmin = need; // waiting on the daily cap or an unopened pack: don't bank more than one pack's worth
  play.sql.exec("UPDATE cuser SET wmin=?, need=?, lastt=? WHERE uid=?", wmin, need, now, u.id);
  return J(play, { ok: true, plus: true, got: Math.round(mins * 10) / 10, pack: pk, fresh: !!fresh }, 200, origin);
}

async function open(play, u, b, origin, k) {
  const id = clean(b.id, 20);
  const card = await play.cardUntil(u), p = await play.plus(u, b.ph); // async first
  const pk = play.one("SELECT * FROM cpacks WHERE id=? AND uid=?", id, u.id);
  if (!pk) return E(play, 404, "none", "That pack isn't yours.", origin);
  if (pk.state === "opened") { let c = []; try { c = JSON.parse(pk.cards); } catch (e) {} return J(play, { ...mine(play, u, k), ok: true, again: true, cards: c, golden: pk.golden ? goldOut(play.one("SELECT * FROM cgolden WHERE pack=?", pk.id)) : null }, 200, origin); }
  if (pk.state !== "offered" || pk.expires <= Date.now()) return E(play, 410, "expired", "That pack expired.", origin);
  if (!p.on && pk.src === "watch") return E(play, 403, "plus", "Card packs are a Cable+ feature.", origin);
  const now = Date.now(), have = owned(play, u.id), roll = rollPack(k, !!pk.force_golden), golden = roll.golden;
  const cards = roll.ids.map((cid) => { const isNew = cid === "golden" || !have[cid]; if (cid !== "golden") have[cid] = (have[cid] || 0) + 1; return { id: cid, r: cid === "golden" ? "golden" : CARDS[cid], new: isNew }; });
  for (const c of cards) if (c.id !== "golden") play.sql.exec("INSERT INTO ccards (uid,cid,n,first) VALUES (?,?,1,?) ON CONFLICT(uid,cid) DO UPDATE SET n=n+1", u.id, c.id, now);
  play.sql.exec("UPDATE cpacks SET state='opened', opened=?, cards=?, golden=? WHERE id=?", now, JSON.stringify(cards), golden ? 1 : 0, pk.id);
  play.sql.exec("UPDATE cuser SET opened=opened+1 WHERE uid=?", u.id);
  let g = null;
  if (golden) {
    const gid = "g" + rid(9), row = play.row(u.id) || { plus_until: 0 }, base = Math.max(now, +row.plus_until || 0, card), until = base + k.golden_plus_days * DAY;
    play.sql.exec("INSERT INTO cgolden (id,uid,name,email,pack,won,plus_base,plus_until,test) VALUES (?,?,?,?,?,?,?,?,?)", gid, u.id, u.name, u.email, pk.id, now, base, until, /^test-/.test(u.email) ? 1 : 0);
    if (!u.owner) {
      try { play.sql.exec("INSERT INTO ledger (uid,t,d,k,ref,note) VALUES (?,?,?,?,?,?)", u.id, now, 0, "gift", "golden:" + gid, "Golden Cable Card: " + k.golden_plus_days + " days of Cable+"); } catch (e) {}
      play.sql.exec("UPDATE users SET plus_until=? WHERE uid=?", until, u.id);
    }
    play.sql.exec("UPDATE cuser SET goldens=goldens+1 WHERE uid=?", u.id);
    g = goldOut(play.one("SELECT * FROM cgolden WHERE id=?", gid));
  }
  return J(play, { ...mine(play, u, k), ok: true, cards, golden: g, plus_until: (play.row(u.id) || {}).plus_until || 0 }, 200, origin);
}

async function goldenPick(play, u, b, origin) {
  const g = play.one("SELECT * FROM cgolden WHERE id=? AND uid=?", clean(b.gid, 20), u.id);
  if (!g) return E(play, 404, "none", "That Golden Cable Card isn't yours.", origin);
  if (!["pick", "pending"].includes(g.state)) return E(play, 409, "decided", g.state === "declined" ? "That pick was declined. Pick another movie." : "Your movie is already approved.", origin);
  const i = Math.floor(+b.i), title = clean(b.title, 140), year = Math.floor(+b.year || 0), dur = Math.floor(+b.dur || 0);
  if (!(i >= 0 && i < 1e7) || title.length < 1) return E(play, 400, "pick", "Pick a movie from On Demand.", origin);
  if (/after\s*dark/i.test(title)) return E(play, 400, "pick", "That one can't air on NBC.", origin);
  play.sql.exec("UPDATE cgolden SET state='pending', od_i=?, od_title=?, od_year=?, od_dur=?, picked=?, note='' WHERE id=?", i, title, year, dur, Date.now(), g.id);
  return J(play, { ok: true, golden: goldOut(play.one("SELECT * FROM cgolden WHERE id=?", g.id)) }, 200, origin);
}

async function dispatch(play) { // optional: run golden-nbc.yml now (Worker secret GH_TOKEN, a fine-grained token with Actions: write)
  const t = play.env && play.env.GH_TOKEN; if (!t) return false;
  try {
    const r = await fetch("https://api.github.com/repos/chasebdillard-ai/cable/actions/workflows/golden-nbc.yml/dispatches", { method: "POST",
      headers: { Authorization: "Bearer " + t, Accept: "application/vnd.github+json", "User-Agent": "cable-play", "Content-Type": "application/json" }, body: JSON.stringify({ ref: "main" }) });
    return r.status === 204;
  } catch (e) { return false; }
}
function ownerGold(play) {
  return play.all("SELECT * FROM cgolden ORDER BY (state='pending') DESC, won DESC LIMIT 200").map((g) => Object.assign(goldOut(g), { name: g.name, email: g.email, uid: g.uid, test: !!g.test, od_dur: g.od_dur }));
}

export async function collectRoute(play, req, p, b, url, origin, getUser) {
  if (!(p.startsWith("/cards") || p.startsWith("/owner/cards") || p.startsWith("/svc/cards"))) return null;
  const k = conf(await play.cfg(), play.env);
  // ---------- the scheduling Action (secret SCHED_KEY) ----------
  if (p.startsWith("/svc/cards/")) {
    if (!play.env.SCHED_KEY || !keq(req.headers.get("X-Sched-Key"), play.env.SCHED_KEY)) return E(play, 401, "unauthorized", "Unauthorized.", origin);
    if (p === "/svc/cards/approved") return J(play, { now: Date.now(), approved: play.all("SELECT * FROM cgolden WHERE state='approved' ORDER BY decided").map((g) => ({ id: g.id, i: g.od_i, title: g.od_title, year: g.od_year, dur: g.od_dur, test: !!g.test })),
      booked: play.all("SELECT id, slot_start, slot_end FROM cgolden WHERE state='scheduled' AND slot_end>?", Math.floor(Date.now() / 1000)) }, 200, origin);
    if (req.method !== "POST") return E(play, 405, "method", "Not allowed.", origin);
    const g = play.one("SELECT * FROM cgolden WHERE id=?", clean(b.gid, 20)); if (!g) return E(play, 404, "none", "No such ticket.", origin);
    if (p === "/svc/cards/scheduled") {
      const s = Math.floor(+b.start), e = Math.floor(+b.end);
      if (!(s > 1.7e9 && e > s)) return E(play, 400, "slot", "Bad slot.", origin);
      play.sql.exec("UPDATE cgolden SET state='scheduled', slot_start=?, slot_end=?, commit_sha=? WHERE id=? AND state IN ('approved','scheduled')", s, e, clean(b.commit, 64), g.id);
      return J(play, { ok: true, golden: goldOut(play.one("SELECT * FROM cgolden WHERE id=?", g.id)) }, 200, origin);
    }
    if (p === "/svc/cards/repick") {
      play.sql.exec("UPDATE cgolden SET state='pick', note=? WHERE id=? AND state='approved'", clean(b.reason, 200) || "That movie can't air right now. Pick another one.", g.id);
      return J(play, { ok: true }, 200, origin);
    }
    return E(play, 404, "not_found", "Not found.", origin);
  }
  const u = await getUser();
  if (!u) return E(play, 401, "signin", "Sign in to your Cable account first.", origin);
  // ---------- owner (/studio/play/) ----------
  if (p.startsWith("/owner/cards")) {
    if (!u.owner) return E(play, 403, "private", "Private.", origin);
    if (p === "/owner/cards" && req.method === "GET") {
      const now = Date.now();
      return J(play, { golden: ownerGold(play), cfg: k, stats: { collectors: play.one("SELECT COUNT(*) n FROM cuser WHERE packs>0").n, offered7: play.one("SELECT COUNT(*) n FROM cpacks WHERE offered>?", now - 7 * DAY).n,
        opened7: play.one("SELECT COUNT(*) n FROM cpacks WHERE opened>?", now - 7 * DAY).n, opened: play.one("SELECT COUNT(*) n FROM cpacks WHERE state='opened'").n,
        goldens: play.one("SELECT COUNT(*) n FROM cgolden").n, complete: play.one(`SELECT COUNT(*) n FROM (SELECT uid FROM ccards GROUP BY uid HAVING COUNT(*)>=${TOTAL})`).n } }, 200, origin);
    }
    if (req.method !== "POST") return E(play, 405, "method", "Not allowed.", origin);
    if (p === "/owner/cards/golden/decide") {
      const g = play.one("SELECT * FROM cgolden WHERE id=?", clean(b.gid, 20)); if (!g) return E(play, 404, "none", "No such ticket.", origin);
      if (g.state !== "pending") return E(play, 409, "state", "Only a pending pick can be approved or declined.", origin);
      if (b.ok) play.sql.exec("UPDATE cgolden SET state='approved', decided=?, note='' WHERE id=?", Date.now(), g.id);
      else play.sql.exec("UPDATE cgolden SET state='pick', decided=?, note=? WHERE id=?", Date.now(), clean(b.note, 200) || "Chase asked for a different movie. Pick another one.", g.id);
      const sent = b.ok ? await dispatch(play) : false;
      return J(play, { ok: true, dispatched: sent, golden: ownerGold(play) }, 200, origin);
    }
    if (p === "/owner/cards/give") { // a pack for one account (promos, QA). golden:true only for test- accounts or Cable's own
      const who = String(b.who || "").trim().toLowerCase(), r = play.one("SELECT uid, email FROM users WHERE email=? OR uid=?", who, who);
      if (!r) return E(play, 404, "none", "That account hasn't used Cable Play yet.", origin);
      if (b.golden && !(/^test-/.test(r.email) || r.email === u.email)) return E(play, 400, "golden", "A forced Golden Cable Card is for test accounts only.", origin);
      crow(play, r.uid);
      const pk = offer(play, r.uid, k, "gift", !!b.golden);
      return J(play, { ok: true, pack: pk }, 200, origin);
    }
    if (p === "/owner/cards/purge-test") {
      const ids = play.all("SELECT uid FROM users WHERE email LIKE 'test-%'").map((x) => x.uid); let n = 0;
      for (const id of ids) {
        for (const g of play.all("SELECT * FROM cgolden WHERE uid=?", id)) { play.sql.exec("DELETE FROM ledger WHERE uid=? AND ref=?", id, "golden:" + g.id); n++; }
        if (n) play.sql.exec("UPDATE users SET plus_until=0 WHERE uid=?", id); // test accounts only: take back the Golden months
        ["cgolden", "cpacks", "ccards", "cuser"].forEach((t) => play.sql.exec(`DELETE FROM ${t} WHERE uid=?`, id));
      }
      return J(play, { ok: true, accounts: ids.length, goldens: n }, 200, origin);
    }
    return E(play, 404, "not_found", "Not found.", origin);
  }
  // ---------- viewers ----------
  if (p === "/cards/me") return J(play, mine(play, u, k), 200, origin);
  if (req.method !== "POST") return E(play, 405, "method", "Not allowed.", origin);
  if (play.hit("userWrite", u.id)) return E(play, 429, "slow_down", "Too many requests. Try again in a few minutes.", origin);
  if (p === "/cards/tick") return await tick(play, u, b, origin, k);
  if (p === "/cards/open") return await open(play, u, b, origin, k);
  if (p === "/cards/golden/pick") return await goldenPick(play, u, b, origin);
  return E(play, 404, "not_found", "Not found.", origin);
}
