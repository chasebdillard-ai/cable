// node scripts/test_points.mjs — Cable Points v2 + Rewards Shop tests (workers/cable-play/points.js + its hooks in worker.js,
// shoutouts.js, fantasy.js). Runs the real Durable Object class on a local SQLite (node:sqlite) with a mock clock, mock
// cable-accounts sessions and the repo's play.json / perks.json / shoutouts.json. No network. Covers: earn rates per tier,
// daily caps, same-title-once-a-day, 90% rule, live "Still watching?" blocks, streak + streak saver, expiry after 90 days,
// the one-time halving migration, Cable+ time once per month, shop items, owner approve/decline + refunds, monthly drop.
import assert from "assert";
import { readFileSync } from "fs";
import { DatabaseSync } from "node:sqlite";
import { halve, capRoom, odQualifies, expired, streakNext, etWeek, ITEMS } from "../workers/cable-play/points.js";

const ROOT = new URL("..", import.meta.url).pathname;
let NOW = Date.parse("2026-12-27T17:00:00Z"); // Sun Dec 27, noon ET
const realNow = Date.now; Date.now = () => NOW;
const H = 3600000, DAY = 86400000;
let n = 0; const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.error("FAIL:", name); throw e; } };

// ---------- pure rules ----------
await t("halve rounds up, never negative", () => { assert.strictEqual(halve(1000), 500); assert.strictEqual(halve(999), 500); assert.strictEqual(halve(1), 1); assert.strictEqual(halve(0), 0); assert.strictEqual(halve(-5), 0); });
await t("cap room", () => { assert.strictEqual(capRoom(60, 55, 15), 5); assert.strictEqual(capRoom(60, 60, 15), 0); assert.strictEqual(capRoom(30, 0, 8), 8); });
await t("90% rule", () => {
  const b = { dur: 1800, startPos: 0, startedAt: 0, frac: 0.9 };
  assert.ok(odQualifies({ ...b, pos: 1650, now: 1620 * 1000 })); // real time
  assert.ok(!odQualifies({ ...b, pos: 1500, now: 2000 * 1000 })); // under 90%
  assert.ok(!odQualifies({ ...b, pos: 1700, now: 60 * 1000 })); // seeked to the end
  assert.ok(odQualifies({ ...b, startPos: 1200, pos: 1700, now: 220 * 1000 })); // resumed from Continue Watching
  assert.ok(!odQualifies({ ...b, pos: 1700, dur: 30, now: 1e9 })); // too short to count
});
await t("expiry window", () => { assert.ok(!expired(NOW - 89 * DAY, NOW, 90)); assert.ok(expired(NOW - 91 * DAY, NOW, 90)); assert.ok(!expired(0, NOW, 90)); });
await t("streak + saver", () => {
  assert.deepStrictEqual(streakNext("2026-12-26", "2026-12-27", 6, false), { s: 7, saver: false });
  assert.deepStrictEqual(streakNext("2026-12-25", "2026-12-27", 6, true), { s: 7, saver: true });
  assert.deepStrictEqual(streakNext("2026-12-25", "2026-12-27", 6, false), { s: 1, saver: false });
  assert.deepStrictEqual(streakNext("2026-12-24", "2026-12-27", 6, true), { s: 1, saver: false }); // a saver covers one day only
});
await t("ET week", () => { assert.strictEqual(etWeek(Date.parse("2026-12-27T17:00:00Z")), "2026-12-21"); assert.strictEqual(etWeek(Date.parse("2026-12-28T17:00:00Z")), "2026-12-28"); });
await t("catalog matches the approved spec", () => {
  const c = Object.fromEntries(ITEMS.map((x) => [x.id, x]));
  const want = { theme: 150, frame: 150, namecolor: 100, showcase: 100, bugpack: 200, mulligan: 75, bingofree: 50, lifeline: 50, faswap: 100, streaksaver: 100,
    pack: 200, pickcard: 400, trade: 150, guidename: 600, shoutout: 300, reqprio: 250, movienight: 1500, nbcprime: 3000, partyhost: 800, trophyname: 1000,
    flpass: 300, premseat: 250, tmpass: 200, plus7: 500, plus30: 1800 };
  for (const k in want) assert.strictEqual(c[k] && c[k].cost, want[k], k);
  for (const k of ["pack", "pickcard", "trade", "guidename", "shoutout", "movienight", "nbcprime", "partyhost", "trophyname"]) assert.strictEqual(c[k].who, "plus", k);
  for (const k of ["reqprio", "flpass", "premseat", "plus7", "plus30", "theme", "mulligan"]) assert.strictEqual(c[k].who, "all", k);
  assert.strictEqual(c.tmpass.who, "free");
  for (const x of ITEMS) assert.ok(!/after\s*dark|adult/i.test(x.label + x.desc), x.id);
  for (const x of ITEMS.filter((i) => i.cat === "onair")) assert.strictEqual(x.kids, false, x.id + " not on Kids");
});

// ---------- the Durable Object on local SQLite ----------
const files = { "/play.json": readFileSync(ROOT + "play.json", "utf8"), "/perks.json": readFileSync(ROOT + "perks.json", "utf8"), "/shoutouts.json": readFileSync(ROOT + "shoutouts.json", "utf8"),
  "/roku/v2/guide.json": JSON.stringify({ ch: [{ id: "nbc", n: 1, name: "NBC" }, { id: "usa", n: 22, name: "USA" }, { id: "afterdark", n: 900, name: "After Dark", adult: 1 }] }) };
globalThis.fetch = async (u) => { const p = new URL(String(u)).pathname; if (files[p]) return new Response(files[p], { status: 200 }); return new Response("nope", { status: 404 }); };
const USERS = {}; // token -> {id,email,name}
const env = { ACCOUNTS: { fetch: async (u, o) => { const tk = String(((o || {}).headers || {}).Authorization || "").slice(7), x = USERS[tk]; return x ? new Response(JSON.stringify({ user: { id: x.id, email: x.email, user_metadata: { display_name: x.name } } })) : new Response("{}", { status: 401 }); } } };
function mkState(db) {
  return { storage: { sql: { exec: (q, ...a) => { const st = db.prepare(q); let rows = []; if (/^\s*(SELECT|WITH)|RETURNING/i.test(q)) rows = st.all(...a).map((r) => ({ ...r })); else st.run(...a); return { toArray: () => rows }; } } } };
}
const { Play } = await import("../workers/cable-play/worker.js");
const db = new DatabaseSync(":memory:");
// an "old" database (points v1): a few accounts with balances on the 1,000 = 7 days scale
db.exec(`CREATE TABLE users (uid TEXT PRIMARY KEY, name TEXT, email TEXT, pts INTEGER DEFAULT 0, earned INTEGER DEFAULT 0, day TEXT DEFAULT '', dwatch INTEGER DEFAULT 0, dwpts INTEGER DEFAULT 0, dtriv INTEGER DEFAULT 0, lastw INTEGER DEFAULT 0, streak INTEGER DEFAULT 0, sday TEXT DEFAULT '', plus_until INTEGER DEFAULT 0, plus_seen INTEGER DEFAULT 0, created INTEGER)`);
db.exec(`CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, t INTEGER, d INTEGER, k TEXT, ref TEXT, note TEXT)`);
db.exec(`CREATE UNIQUE INDEX ledger_ref ON ledger(uid, ref)`);
for (const [uid, pts] of [["old-a", 1235], ["old-b", 1000], ["old-c", 0], ["old-d", 7]]) db.prepare("INSERT INTO users (uid,name,email,pts,earned,created) VALUES (?,?,?,?,?,?)").run(uid, uid, uid + "@x.dev", pts, pts, NOW - 10 * DAY);
let P = new Play(mkState(db), env);
const call = async (method, path, body, tok) => { const h = { Origin: "https://watch.cable-tv.workers.dev", "X-Client-IP": "1.2.3.4" }; if (tok) h.Authorization = "Bearer " + tok;
  const r = await P.fetch(new Request("https://cable-play" + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined })); return [r.status, await r.json()]; };
let ti = 0;
function acct(name, plus) { const tk = "cas_" + "t".repeat(24) + (++ti), id = "u-" + name + "-" + ti, email = "test-" + name + ti + "@cable-qa.dev"; USERS[tk] = { id, email, name }; if (plus) db.prepare("INSERT OR IGNORE INTO users (uid,name,email,created) VALUES (?,?,?,?)").run(id, name, email, NOW), db.prepare("UPDATE users SET plus_until=? WHERE uid=?").run(NOW + 3000 * DAY, id); return { tk, id }; }
const pts = (id) => db.prepare("SELECT pts FROM users WHERE uid=?").get(id).pts;
const setPts = (id, v) => db.prepare("UPDATE users SET pts=? WHERE uid=?").run(v, id);

await t("migration halves old balances once and records it", async () => {
  assert.strictEqual(pts("old-a"), 618); assert.strictEqual(pts("old-b"), 500); assert.strictEqual(pts("old-c"), 0); assert.strictEqual(pts("old-d"), 4);
  const rec = JSON.parse(db.prepare("SELECT v FROM kv WHERE k='pts_v2'").get().v); assert.strictEqual(rec.accounts, 3); assert.strictEqual(rec.before, 2242); assert.strictEqual(rec.after, 1122);
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM ledger WHERE k='convert'").get().n, 3);
  assert.deepStrictEqual({ ...db.prepare("SELECT before, after FROM pconv WHERE uid='old-a'").get() }, { before: 1235, after: 618 });
  P = new Play(mkState(db), env); // a restart must not halve again
  assert.strictEqual(pts("old-a"), 618);
});

const F = acct("free"), M = acct("member", true);
await t("daily login: 10 member / 5 free, once a day", async () => {
  let [s, j] = await call("POST", "/checkin", {}, F.tk); assert.strictEqual(s, 200); assert.strictEqual(j.got, 5);
  [s, j] = await call("POST", "/checkin", {}, F.tk); assert.strictEqual(j.got, 0);
  [s, j] = await call("POST", "/checkin", {}, M.tk); assert.strictEqual(j.got, 10);
});
await t("/me shows tier, cap, progress, shop", async () => {
  const [s, j] = await call("POST", "/me", {}, F.tk); assert.strictEqual(s, 200);
  assert.strictEqual(j.tier, "free"); assert.strictEqual(j.cap, 30); assert.strictEqual(j.today, 5); assert.strictEqual(j.rates.od_ep, 8); assert.ok(j.shop.items.length >= 25); assert.ok(j.expires > NOW);
  const [, k] = await call("POST", "/me", {}, M.tk); assert.strictEqual(k.tier, "plus"); assert.strictEqual(k.cap, 60); assert.strictEqual(k.rates.od_movie, 25);
});
async function watchOd(tok, tid, kind, dur, pos, elapsed) {
  await call("POST", "/earn/od/start", { tid, kind, dur, pos: 0, title: tid }, tok); NOW += elapsed * 1000;
  return (await call("POST", "/earn/od/done", { tid, pos, title: tid }, tok))[1];
}
await t("OD episode/movie rates, 90% rule, same title once a day, cap", async () => {
  let j = await watchOd(M.tk, "ep1", "ep", 1500, 1400, 1300); assert.strictEqual(j.got, 15);
  j = await watchOd(M.tk, "ep1", "ep", 1500, 1400, 1300); assert.strictEqual(j.got, 0); assert.ok(j.dup); // same title, same day
  j = await watchOd(M.tk, "mv1", "movie", 6000, 5500, 5000); assert.strictEqual(j.got, 25);
  j = await watchOd(M.tk, "ep2", "ep", 1500, 1000, 1300); assert.strictEqual(j.got, 0); // 66% only
  j = await watchOd(M.tk, "ep3", "ep", 1500, 1450, 30); assert.strictEqual(j.got, 0); // skipped to the end
  j = await watchOd(M.tk, "short", "movie", 1500, 1400, 1300); assert.strictEqual(j.got, 10); assert.ok(j.capped); // a 25-minute "movie" earns as an episode (15), cut to the 10 left under the cap
  const [, me] = await call("POST", "/me", {}, M.tk); assert.strictEqual(me.today, 60);
  j = await watchOd(M.tk, "ep5", "ep", 1500, 1400, 1300); assert.strictEqual(j.got, 0); assert.ok(j.capped);
});
await t("free viewer cap 30 and half rates", async () => {
  let j = await watchOd(F.tk, "f1", "movie", 6000, 5500, 5000); assert.strictEqual(j.got, 13);
  j = await watchOd(F.tk, "f2", "movie", 6000, 5500, 5000); assert.strictEqual(j.got, 12); // 5 + 13 + 12 = 30
  j = await watchOd(F.tk, "f3", "ep", 1500, 1400, 1300); assert.strictEqual(j.got, 0);
});
await t("the next ET day resets the cap; same title earns again", async () => {
  NOW = Date.parse("2026-12-28T17:00:00Z");
  let [, c] = await call("POST", "/checkin", {}, M.tk); assert.strictEqual(c.got, 10); assert.strictEqual(c.streak, 2);
  const j = await watchOd(M.tk, "ep1", "ep", 1500, 1400, 1300); assert.strictEqual(j.got, 15);
});
await t("live TV: every 30 minutes earns 5 / 3 by itself; no Still watching? before 6 hours", async () => {
  const G = acct("live"); await call("POST", "/checkin", {}, G.tk);
  let j; for (let i = 0; i < 6; i++) { NOW += 5 * 60000; [, j] = await call("POST", "/watch", { m: 5 }, G.tk); }
  assert.ok(!j.ask); assert.strictEqual(j.got, 3); assert.strictEqual(j.live_min, 0); assert.strictEqual(j.auto, 1); assert.strictEqual(j.still, 360);
  let [, e] = await call("POST", "/earn/live", { tap: 0 }, G.tk); assert.strictEqual(e.got, 0);
  [, e] = await call("POST", "/earn/live", { tap: 1 }, G.tk); assert.strictEqual(e.got, 0); // nothing banked: an early tap earns nothing extra
  for (let i = 0; i < 6; i++) { [, j] = await call("POST", "/watch", { m: 5 }, G.tk); } // pinging fast earns no minutes
  assert.ok(!j.ask); assert.strictEqual(j.got, 0);
  NOW += 20 * 60000; [, e] = await call("POST", "/earn/live", { tap: 1 }, G.tk); assert.strictEqual(e.got, 0);
});
await t("live TV: Still watching? after 6 h of continuous viewing; tap credits banked blocks; the free cap still holds", async () => {
  const T0 = NOW; NOW = Date.parse("Tue 2026-12-29 6:00 AM EST (UTC-05:00)"); // one ET day for the whole test
  const L = acct("live6h"); // no checkin, so the whole free cap (30) is for live TV: 10 blocks x 3
  let j, got = 0, asked = -1;
  for (let i = 1; i <= 72; i++) { NOW += 5 * 60000; [, j] = await call("POST", "/watch", { m: 5 }, L.tk); got += j.got; if (j.ask && asked < 0) asked = i * 5; }
  assert.strictEqual(asked, 360); assert.strictEqual(got, 30); // 6 h: first ask exactly at 360 live minutes; earning stopped at the daily cap
  const L2 = acct("live6hb", true); // Cable+ (cap 60 = 12 blocks x 5)
  got = 0; asked = -1;
  for (let i = 1; i <= 71; i++) { NOW += 5 * 60000; [, j] = await call("POST", "/watch", { m: 5 }, L2.tk); got += j.got; if (j.ask && asked < 0) asked = i * 5; }
  assert.strictEqual(got, 55); assert.strictEqual(asked, -1); // 355 minutes: 11 blocks, no ask yet
  NOW += 5 * 60000; [, j] = await call("POST", "/watch", { m: 5 }, L2.tk); assert.ok(j.ask); assert.strictEqual(j.got, 0); assert.strictEqual(j.live_min, 30); // the 12th block waits for the tap
  for (let i = 0; i < 6; i++) { NOW += 5 * 60000; [, j] = await call("POST", "/watch", { m: 5 }, L2.tk); assert.ok(j.ask); assert.strictEqual(j.got, 0); }
  assert.strictEqual(j.live_min, 60); // banked while waiting for the tap (2 blocks max)
  let [, e] = await call("POST", "/earn/live", { tap: 1 }, L2.tk); assert.strictEqual(e.got, 5); assert.ok(e.capped); assert.strictEqual(e.live_min, 0); // 12th block hits cap 60, 13th is capped
  NOW += 5 * 60000; [, j] = await call("POST", "/watch", { m: 5 }, L2.tk); assert.ok(!j.ask); // the tap restarts the 6 h clock
  const L3 = acct("live6hc"); // a 12+ minute break starts a fresh session (and a fresh 6 h clock)
  for (let i = 1; i <= 60; i++) { NOW += 5 * 60000; [, j] = await call("POST", "/watch", { m: 5 }, L3.tk); }
  NOW += 30 * 60000;
  for (let i = 1; i <= 60; i++) { NOW += 5 * 60000; [, j] = await call("POST", "/watch", { m: 5 }, L3.tk); assert.ok(!j.ask); }
  const L4 = acct("live6hd"); // idle past the ask: banking stops at 2 blocks, so an idle TV can't stockpile
  for (let i = 1; i <= 72; i++) { NOW += 5 * 60000; [, j] = await call("POST", "/watch", { m: 5 }, L4.tk); }
  for (let i = 0; i < 40; i++) { NOW += 5 * 60000; [, j] = await call("POST", "/watch", { m: 5 }, L4.tk); }
  assert.ok(j.ask); assert.strictEqual(j.live_min, 60);
  NOW = T0;
});
await t("live TV: web pings a hair under 5:00 still credit 5 minutes each (leftover seconds carried)", async () => {
  const W = acct("live300"); await call("POST", "/checkin", {}, W.tk);
  let j; [, j] = await call("POST", "/watch", { m: 5 }, W.tk); // first ping
  for (let i = 0; i < 6; i++) { NOW += 299900; [, j] = await call("POST", "/watch", { m: 5 }, W.tk); } // 6 x 4:59.9 (whole-minute floor used to give 4 each = 29)
  assert.strictEqual(j.live_min, 4); assert.ok(!j.ask); assert.strictEqual(j.got, 3); // 34 minutes: one block credited by itself
  const X = acct("livegap"); await call("POST", "/checkin", {}, X.tk); await call("POST", "/watch", { m: 5 }, X.tk);
  NOW += 3 * 3600000; [, j] = await call("POST", "/watch", { m: 5 }, X.tk); assert.strictEqual(j.live_min, 10); // first ping 5 + a long gap credits only 5, no banking
  NOW += 60000; [, j] = await call("POST", "/watch", { m: 5 }, X.tk); assert.strictEqual(j.live_min, 11);
});
await t("7-day streak bonus 50/25 (outside the cap), streak saver", async () => {
  const S = acct("streak"), M2 = acct("streakm", true);
  NOW = Date.parse("2027-01-01T17:00:00Z");
  let got = [];
  for (let d = 0; d < 7; d++) { const [, a] = await call("POST", "/checkin", {}, S.tk); const [, b] = await call("POST", "/checkin", {}, M2.tk); got.push([a.got, b.got, a.streak]); NOW += DAY; }
  assert.deepStrictEqual(got[6], [5 + 25, 10 + 50, 7]);
  setPts(S.id, 500); let [s, j] = await call("POST", "/shop/buy", { item: "streaksaver" }, S.tk); assert.strictEqual(s, 200); assert.strictEqual(j.inv.streaksaver, 1);
  NOW += DAY; // skip a day
  [, j] = await call("POST", "/checkin", {}, S.tk); assert.strictEqual(j.streak, 8); assert.ok(j.saver);
  NOW += 2 * DAY; [, j] = await call("POST", "/checkin", {}, S.tk); assert.strictEqual(j.streak, 1);
});
await t("points expire after 90 days without a login", async () => {
  const X = acct("exp"); await call("POST", "/checkin", {}, X.tk); setPts(X.id, 400);
  NOW += 89 * DAY; let [, j] = await call("POST", "/me", {}, X.tk); assert.strictEqual(j.pts, 400);
  await call("POST", "/checkin", {}, X.tk); const after = pts(X.id); // a login resets the clock
  NOW += 91 * DAY; [, j] = await call("POST", "/me", {}, X.tk); assert.strictEqual(j.pts, 0); assert.ok(after > 0);
  assert.ok(db.prepare("SELECT COUNT(*) n FROM ledger WHERE uid=? AND k='expire'").get(X.id).n === 1);
});
await t("Cable+ time: week 500, month 1,800, one per month", async () => {
  const B = acct("buyer"); await call("POST", "/checkin", {}, B.tk); setPts(B.id, 3000);
  let [s, j] = await call("POST", "/shop/buy", { item: "plus7" }, B.tk); assert.strictEqual(s, 200); assert.strictEqual(j.pts, 2500); assert.ok(j.plus_until > NOW + 6.9 * DAY);
  [s, j] = await call("POST", "/shop/buy", { item: "plus30" }, B.tk); assert.strictEqual(s, 400); assert.strictEqual(j.error_code, "month");
  [s, j] = await call("POST", "/redeem", { id: "plus7" }, B.tk); assert.strictEqual(s, 400); // old app path, same rule
  const d = new Date(NOW), next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 2, 17); NOW = next;
  [s, j] = await call("POST", "/shop/buy", { item: "plus30" }, B.tk); assert.strictEqual(s, 200); assert.strictEqual(j.pts, 700);
  [s, j] = await call("POST", "/shop/buy", { item: "plus7" }, B.tk); assert.strictEqual(s, 400);
});
await t("not enough points / members-only / free-only / Kids", async () => {
  const L = acct("poor"); await call("POST", "/checkin", {}, L.tk);
  let [s, j] = await call("POST", "/shop/buy", { item: "plus7" }, L.tk); assert.strictEqual(j.error_code, "not_enough");
  setPts(L.id, 5000);
  [s, j] = await call("POST", "/shop/buy", { item: "pack" }, L.tk); assert.strictEqual(s, 403); assert.strictEqual(j.error_code, "plus");
  [s, j] = await call("POST", "/shop/buy", { item: "tmpass" }, M.tk); assert.strictEqual(j.error_code, "have");
  [s, j] = await call("POST", "/shop/buy", { item: "reqprio", text: "Martin", kids: 1 }, L.tk); assert.strictEqual(j.error_code, "kids");
  [s, j] = await call("POST", "/shop/buy", { item: "tmpass" }, L.tk); assert.strictEqual(s, 200); assert.ok(j.unlocks["pass:tmpass"].until > NOW + 23 * H);
  [s, j] = await call("POST", "/shop/buy", { item: "theme", theme: "ps2" }, L.tk); assert.strictEqual(s, 200); assert.ok(j.unlocks["theme:ps2"]);
  [s, j] = await call("POST", "/shop/buy", { item: "theme", theme: "ps2" }, L.tk); assert.strictEqual(j.error_code, "have");
  [s, j] = await call("POST", "/shop/buy", { item: "theme", theme: "timemachine" }, L.tk); assert.strictEqual(j.error_code, "theme");
  [s, j] = await call("POST", "/shop/buy", { item: "namecolor", color: "#3ddc84" }, L.tk); assert.strictEqual(s, 200);
  for (let i = 0; i < 5; i++) await call("POST", "/shop/buy", { item: "lifeline" }, L.tk);
  [s, j] = await call("POST", "/shop/buy", { item: "lifeline" }, L.tk); assert.strictEqual(j.error_code, "max");
});
await t("game boosts: trivia lifeline, bingo free square", async () => {
  const L = acct("boost"); await call("POST", "/checkin", {}, L.tk); setPts(L.id, 1000);
  await call("POST", "/shop/buy", { item: "lifeline" }, L.tk);
  const TR = (await import("../workers/cable-play/trivia.js")).default, q = TR[0];
  let [s, j] = await call("POST", "/trivia/lifeline", { id: q.id }, L.tk); assert.strictEqual(s, 200); assert.strictEqual(j.hide.length, 2); assert.ok(!j.hide.includes(q.c));
  [s, j] = await call("POST", "/trivia/lifeline", { id: q.id }, L.tk); assert.strictEqual(j.error_code, "none_left");
  [s, j] = await call("POST", "/trivia/a", { id: q.id, c: q.c }, L.tk); assert.strictEqual(j.got, 5); // free viewer trivia win
  const marks = [0, 1, 2, 3, 4];
  [s, j] = await call("POST", "/bingo/win", { ch: "wrestlingnet", start: Math.floor(NOW / 1000) - 60, title: "NOAH", dev: "devqa12345", marks, fs: 3 }, L.tk); assert.strictEqual(j.error_code, "no_free");
  await call("POST", "/shop/buy", { item: "bingofree" }, L.tk);
  [s, j] = await call("POST", "/bingo/win", { ch: "wrestlingnet", start: Math.floor(NOW / 1000) - 60, title: "NOAH", dev: "devqa12345", marks, fs: 3 }, L.tk); assert.strictEqual(s, 200); assert.strictEqual(j.got, 5);
  assert.strictEqual(db.prepare("SELECT n FROM pinv WHERE uid=? AND item='bingofree'").get(L.id).n, 0);
});
await t("Pick 'Em: 10/5 per right pick (double counts twice), mulligan after lock", async () => {
  const O = acct("owner"); USERS[O.tk].email = "officialcable@protonmail.com"; // owner (local only)
  const A = acct("pka", true), B = acct("pkb");
  await call("POST", "/checkin", {}, A.tk); await call("POST", "/checkin", {}, B.tk);
  let [s, j] = await call("POST", "/owner/event", { id: "ev1", title: "Big Show", starts: NOW + H, matches: [{ id: "m1", q: "A or B", opts: ["A", "B"] }, { id: "m2", q: "C or D", opts: ["C", "D"] }] }, O.tk); assert.strictEqual(s, 200, JSON.stringify(j));
  await call("POST", "/pickem/pick", { e: "ev1", m: { m1: 0, m2: 0 }, dbl: "m1" }, A.tk);
  await call("POST", "/pickem/pick", { e: "ev1", m: { m1: 0, m2: 0 } }, B.tk);
  NOW += 2 * H;
  [s, j] = await call("POST", "/pickem/pick", { e: "ev1", m: { m1: 0, m2: 1 }, mull: "m2" }, B.tk); assert.strictEqual(j.error_code, "none_left");
  setPts(B.id, 100); await call("POST", "/shop/buy", { item: "mulligan" }, B.tk);
  [s, j] = await call("POST", "/pickem/pick", { e: "ev1", m: { m2: 1 }, mull: "m2" }, B.tk); assert.strictEqual(s, 200); assert.strictEqual(j.mine.m.m2, 1); assert.strictEqual(j.mine.m.m1, 0);
  await call("POST", "/owner/event/result", { e: "ev1", m: "m1", w: 0 }, O.tk);
  [s, j] = await call("POST", "/pickem/pick", { e: "ev1", m: { m1: 1 }, mull: "m1" }, B.tk); assert.strictEqual(j.error_code, "decided");
  await call("POST", "/owner/event/result", { e: "ev1", m: "m2", w: 1 }, O.tk);
  const a0 = pts(A.id), b0 = pts(B.id);
  [s, j] = await call("POST", "/owner/event/final", { e: "ev1" }, O.tk); assert.strictEqual(s, 200);
  assert.strictEqual(pts(A.id) - a0, 20); // m1 right with double = 2 x 10
  assert.strictEqual(pts(B.id) - b0, 10); // 2 right x 5
});
await t("on-air order: decline refunds, approve keeps", async () => {
  const O = Object.keys(USERS).find((k) => USERS[k].email === "officialcable@protonmail.com");
  const A = acct("onair", true); await call("POST", "/checkin", {}, A.tk); setPts(A.id, 5000);
  let [s, j] = await call("POST", "/shop/buy", { item: "nbcprime", title: "Jaws (1975)", date: new Date(NOW + 20 * DAY).toISOString().slice(0, 10) }, A.tk); assert.strictEqual(s, 200, JSON.stringify(j)); assert.strictEqual(j.pts, 2000);
  const oid = j.id;
  [s, j] = await call("GET", "/owner/shop", null, O); assert.strictEqual(s, 200); assert.ok(j.pending.some((o) => o.id === oid));
  [s, j] = await call("GET", "/owner/shop", null, A.tk); assert.strictEqual(s, 403);
  [s, j] = await call("POST", "/owner/shop/decide", { id: oid, decision: "decline", note: "That date is taken" }, O); assert.strictEqual(s, 200);
  assert.strictEqual(pts(A.id), 5000); assert.strictEqual(j.order.status, "refunded");
  [s, j] = await call("POST", "/owner/shop/decide", { id: oid, decision: "decline" }, O); assert.strictEqual(s, 400); // no double refund
  assert.strictEqual(pts(A.id), 5000);
  [s, j] = await call("POST", "/shop/buy", { item: "trophyname", title: "The Remote Control Cup" }, A.tk); const o2 = j.id;
  [s, j] = await call("POST", "/owner/shop/decide", { id: o2, decision: "approve" }, O); assert.strictEqual(j.order.status, "approved"); assert.strictEqual(pts(A.id), 4000);
  [s, j] = await call("POST", "/shop/buy", { item: "trophyname", title: "visit www.spam.com" }, A.tk); assert.strictEqual(s, 400);
});
await t("movie of the night: max one per channel per week", async () => {
  const A = acct("mn1", true), B = acct("mn2", true); for (const x of [A, B]) { await call("POST", "/checkin", {}, x.tk); setPts(x.id, 4000); }
  const d = new Date(NOW + 10 * DAY).toISOString().slice(0, 10);
  let [s, j] = await call("POST", "/shop/buy", { item: "movienight", title: "Rocky", date: d, ch: "usa" }, A.tk); assert.strictEqual(s, 200, JSON.stringify(j));
  [s, j] = await call("POST", "/shop/buy", { item: "movienight", title: "Rocky II", date: d, ch: "usa" }, B.tk); assert.strictEqual(j.error_code, "week");
  [s, j] = await call("POST", "/shop/buy", { item: "movienight", title: "Rocky II", date: d, ch: "afterdark" }, B.tk); assert.strictEqual(j.error_code, "ch");
  [s, j] = await call("POST", "/shop/buy", { item: "movienight", title: "Rocky II", date: d, ch: "amc" }, B.tk); assert.strictEqual(s, 200);
});
await t("points Shoutout: owner reject in the Shoutouts queue refunds; outside the monthly quota", async () => {
  const O = Object.keys(USERS).find((k) => USERS[k].email === "officialcable@protonmail.com");
  const A = acct("so", true); await call("POST", "/checkin", {}, A.tk); setPts(A.id, 1000);
  const start = Math.ceil((NOW + 3 * H) / (15 * 60000)) * 15 * 60000;
  let [s, j] = await call("POST", "/shop/buy", { item: "shoutout", so: { occ: "birthday", to: "Grandma", msg: "Happy 90th!", sign: "", ch: "afterdark", start, dur: 30 } }, A.tk); assert.strictEqual(s, 400); assert.strictEqual(pts(A.id), 1000);
  [s, j] = await call("POST", "/shop/buy", { item: "shoutout", so: { occ: "birthday", to: "Grandma", msg: "Happy 90th!", sign: "", ch: "nbc", start, dur: 30 } }, A.tk); assert.strictEqual(s, 200, JSON.stringify(j)); assert.strictEqual(pts(A.id), 700);
  [s, j] = await call("POST", "/so/owner/decide", { id: j.so, action: "reject", note: "Try again" }, O); assert.strictEqual(s, 200, JSON.stringify(j));
  [, j] = await call("POST", "/me", {}, A.tk); assert.strictEqual(j.pts, 1000); assert.strictEqual(j.orders[0].status, "refunded");
});
await t("priority Request Line (open to all): declined = refund; member cancel = refund", async () => {
  const O = Object.keys(USERS).find((k) => USERS[k].email === "officialcable@protonmail.com");
  const A = acct("rq"); await call("POST", "/checkin", {}, A.tk); setPts(A.id, 600);
  let [s, j] = await call("POST", "/shop/buy", { item: "reqprio", text: "Martin (1992)", kind: "show" }, A.tk); assert.strictEqual(s, 200);
  const rq = j.req; assert.ok(db.prepare("SELECT prio FROM requests WHERE id=?").get(rq).prio === 1);
  [s, j] = await call("POST", "/owner/req", { id: rq, status: "declined", note: "Not on any free source" }, O); assert.strictEqual(s, 200);
  [, j] = await call("POST", "/me", {}, A.tk); assert.strictEqual(j.pts, 600);
  [s, j] = await call("POST", "/shop/buy", { item: "reqprio", text: "The Parkers", kind: "show" }, A.tk); const o = j.id;
  [s, j] = await call("POST", "/shop/cancel", { id: o }, A.tk); assert.strictEqual(s, 200); assert.strictEqual(j.pts, 600);
});
await t("collectibles: pack, pick a card, trade token", async () => {
  const A = acct("cc", true); await call("POST", "/checkin", {}, A.tk); setPts(A.id, 2000);
  let [s, j] = await call("POST", "/shop/buy", { item: "pack" }, A.tk); assert.strictEqual(s, 200); assert.ok(j.pack);
  [s, j] = await call("POST", "/cards/open", { id: j.pack }, A.tk); assert.strictEqual(s, 200, JSON.stringify(j)); assert.ok(j.cards.length >= 4);
  [s, j] = await call("POST", "/shop/buy", { item: "pickcard", card: "c01" }, A.tk); assert.strictEqual(s, 200);
  await call("POST", "/shop/buy", { item: "pickcard", card: "c01" }, A.tk); // a duplicate
  const missing = ["c25", "c24", "c23", "c22", "c21"].find((c) => !db.prepare("SELECT n FROM ccards WHERE uid=? AND cid=?").get(A.id, c));
  [s, j] = await call("POST", "/shop/buy", { item: "trade", give: "c01", want: missing }, A.tk); assert.strictEqual(s, 200, JSON.stringify(j));
  [s, j] = await call("POST", "/shop/buy", { item: "trade", give: "c01", want: missing }, A.tk); assert.ok(s === 400);
});
await t("First Look pass, Premiere seat + badge", async () => {
  const A = acct("fl"), H2 = acct("host", true); await call("POST", "/checkin", {}, A.tk); setPts(A.id, 1000);
  let [s, j] = await call("POST", "/shop/buy", { item: "flpass" }, A.tk); assert.strictEqual(s, 200); assert.ok(j.unlocks["pass:flpass"].until > NOW + 29 * DAY);
  [s, j] = await call("POST", "/premiere", { title: "Our movie", start: NOW + 2 * H, src: "https://example.com/a.mp4" }, H2.tk); assert.strictEqual(s, 200, JSON.stringify(j));
  const pid = j.id;
  [s, j] = await call("POST", "/shop/buy", { item: "premseat", premiere: pid }, A.tk); assert.strictEqual(s, 200, JSON.stringify(j)); assert.ok(j.unlocks["badge:premseat"]);
  [s, j] = await call("GET", "/premiere/" + pid); assert.deepStrictEqual(j.seats, ["fl"]);
});
await t("monthly drop: owner sets it, one per account, stock, no adult", async () => {
  const O = Object.keys(USERS).find((k) => USERS[k].email === "officialcable@protonmail.com");
  let [s, j] = await call("POST", "/owner/shop/drop", { label: "After Dark pass", cost: 100 }, O); assert.strictEqual(j.error_code, "adult");
  [s, j] = await call("POST", "/owner/shop/drop", { label: "Signed Cable poster (digital)", desc: "Wallpaper pack", cost: 300, stock: 1, approval: false }, O); assert.strictEqual(s, 200);
  const A = acct("dr1"), B = acct("dr2"); for (const x of [A, B]) { await call("POST", "/checkin", {}, x.tk); setPts(x.id, 1000); }
  [s, j] = await call("POST", "/shop/buy", { item: "drop" }, A.tk); assert.strictEqual(s, 200);
  [s, j] = await call("POST", "/shop/buy", { item: "drop" }, B.tk); assert.strictEqual(j.error_code, "sold_out");
  [s, j] = await call("GET", "/owner/shop", null, O); assert.ok(j.log.length > 5); assert.strictEqual(j.drop.sold, 1);
});
await t("old app redeem path still works at the new price", async () => {
  const A = acct("old"); await call("POST", "/checkin", {}, A.tk); setPts(A.id, 600);
  const [s, j] = await call("POST", "/redeem", { id: "plus7" }, A.tk); assert.strictEqual(s, 200); assert.strictEqual(j.pts, 100);
});
await t("migration report for the owner", async () => {
  const O = Object.keys(USERS).find((k) => USERS[k].email === "officialcable@protonmail.com");
  const [s, j] = await call("GET", "/owner/points/migration", null, O); assert.strictEqual(s, 200); assert.strictEqual(j.v2.accounts, 3); assert.strictEqual(j.top[0].before, 1235);
});
Date.now = realNow;
console.log("test_points: " + n + " passed");
