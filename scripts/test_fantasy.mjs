// node scripts/test_fantasy.mjs — pure-logic tests for Fantasy Network scoring (workers/cable-play/fantasy.js).
import assert from "assert";
import { showKey, FDEF, scoreLive, scoreOd, guard, salaryOf, pairs, snakeTurn, checkLineup, weekOf, dayAdd, dow, etMidnight, etDay, pubName } from "../workers/cable-play/fantasy.js";
const L = FDEF.live, O = FDEF.od, G = FDEF.guard, S = FDEF.salary, R = FDEF.roster;
let n = 0; const t = (name, fn) => { fn(); n++; };
t("dates", () => {
  assert.strictEqual(dow("2026-12-28"), 1); assert.strictEqual(weekOf("2026-12-28"), "2026-12-28"); assert.strictEqual(weekOf("2027-01-03"), "2026-12-28");
  assert.strictEqual(weekOf("2026-12-25"), "2026-12-21"); assert.strictEqual(dayAdd("2026-12-31", 1), "2027-01-01"); assert.strictEqual(dayAdd("2027-03-01", -1), "2027-02-28");
  assert.strictEqual(etDay(etMidnight("2026-12-28")), "2026-12-28"); assert.strictEqual(etDay(etMidnight("2026-12-28") - 1), "2026-12-27");
  assert.strictEqual(etDay(etMidnight("2027-03-15")), "2027-03-15"); assert.strictEqual(etDay(etMidnight("2027-03-15") - 1), "2027-03-14"); // after DST starts
});
t("live scoring", () => {
  const top = scoreLive({ m: 20483, r: 1831, rank: 1, prime: 1, prem: "" }, L); // NBC on 2026-12-24
  assert.strictEqual(top.b.watch, 27.7); assert.strictEqual(top.b.reach, 15.8); assert.strictEqual(top.b.rank, 10); assert.strictEqual(top.b.prime, 5);
  assert.strictEqual(top.pts, 58.5);
  const big = scoreLive({ m: 20483, r: 1831, rank: 1, prime: 1, prem: "Premiere" }, L); assert.strictEqual(big.pts, 60); assert.ok(big.capped); // daily cap
  const mid = scoreLive({ m: 393, r: 30, rank: 300 }, L); assert.ok(mid.pts > 5 && mid.pts < 8, mid.pts); assert.strictEqual(mid.b.rank, 0);
  assert.strictEqual(scoreLive({ m: 0, r: 0, rank: 1 }, L).pts, 0); // no viewers, no rank bonus
  assert.strictEqual(scoreLive({ m: 600, r: 10, rank: 20 }, L).b.rank, 1);
  // sub-linear: 4x the screen-minutes is only 2x the watch points
  assert.ok(Math.abs(scoreLive({ m: 2400, r: 0 }, L).b.watch - 2 * scoreLive({ m: 600, r: 0 }, L).b.watch) <= 0.11);
});
t("od scoring", () => {
  const s = scoreOd({ m: 620, v: 65, c: 12, rank: 1 }, O);
  assert.strictEqual(s.b.complete, 10); assert.strictEqual(s.b.rank, 8); assert.ok(s.pts <= O.day_cap);
  assert.strictEqual(scoreOd({ m: 0, v: 0, c: 0, rank: 1 }, O).pts, 0);
});
t("guard", () => {
  assert.deepStrictEqual(guard(5000, [100, 100, 100], G), [5000, false]); // not enough history
  assert.deepStrictEqual(guard(5000, [100, 120, 90, 110], G), [315, true]); // 3x median 105
  assert.deepStrictEqual(guard(500, [100, 120, 90, 110], G), [500, false]); // 3x+ but under median + 600 extra
  assert.deepStrictEqual(guard(300, [100, 120, 90, 110], G), [300, false]);
});
t("salary", () => { assert.strictEqual(salaryOf(0, S, 26.6), 4); assert.strictEqual(salaryOf(26.6, S, 26.6), 30); assert.strictEqual(salaryOf(13.3, S, 26.6), 17); assert.strictEqual(salaryOf(99, S, 26.6), 30); assert.strictEqual(salaryOf(5, S, 0), 4); });
t("show key", () => { assert.strictEqual(showKey("Chappelle's Show S1 E2: Tyrone Biggums"), "Chappelle's Show"); assert.strictEqual(showKey("Friends - S4 21"), "Friends"); assert.strictEqual(showKey("Home Alone (1990)"), "Home Alone (1990)"); });
t("pairs", () => {
  const four = ["a", "b", "c", "d"], seen = new Set();
  for (let r = 0; r < 3; r++) { const p = pairs(four, r); assert.strictEqual(p.length, 2); const flat = p.flat(); assert.strictEqual(new Set(flat).size, 4); p.forEach(([x, y]) => seen.add([x, y].sort().join())); }
  assert.strictEqual(seen.size, 6); // everyone meets everyone in n-1 weeks
  const three = pairs(["a", "b", "c"], 0); assert.strictEqual(three.filter((p) => p[1] === null).length, 1);
  assert.deepStrictEqual(pairs(["a"], 0), [["a", null]]);
});
t("snake", () => { const o = ["a", "b", "c"]; assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 6].map((i) => snakeTurn(o, i)), ["a", "b", "c", "c", "b", "a", "a"]); });
t("lineup", () => {
  const pm = {}; ["c1", "c2", "c3", "c4", "c5", "c6"].forEach((id, i) => pm["c:" + id] = { sal: i < 2 ? 30 : 5 }); ["s1", "s2", "s3"].forEach((id) => pm["s:" + id] = { sal: 10 });
  const ok = ["c1", "c3", "c4", "c5", "c6"].map((id) => ({ k: "c", id })).concat(["s1", "s2", "s3"].map((id) => ({ k: "s", id })));
  assert.strictEqual(checkLineup(ok, R, pm, true), "");
  const over = ["c1", "c2", "c4", "c5", "c6"].map((id) => ({ k: "c", id })).concat(["s1", "s2", "s3"].map((id) => ({ k: "s", id })));
  assert.ok(/over the 100 salary cap/.test(checkLineup(over, R, pm, true)));
  assert.strictEqual(checkLineup(over, R, pm, false), "");
  assert.ok(/Pick 5 channels/.test(checkLineup(ok.slice(1), R, pm, true)));
  assert.ok(/once/.test(checkLineup(ok.slice(0, 4).concat([ok[0]], ok.slice(5)), R, pm, true)));
  assert.ok(/pool/.test(checkLineup(ok.slice(0, 7).concat([{ k: "s", id: "zz" }]), R, pm, true)));
});
t("names", () => { assert.strictEqual(pubName("Chase", "x@y.z"), "Chase"); assert.strictEqual(pubName("jsmith", "jsmith@mail.com"), "js\u2022\u2022\u2022"); assert.strictEqual(pubName("a@b.c", "a@b.c"), "a\u2022\u2022\u2022"); });
t("no adult defaults", () => { assert.ok(FDEF.exclude.channels.includes("afterdark")); assert.ok(FDEF.exclude.shows.includes("After Dark")); });
console.log("test_fantasy: " + n + " groups passed");
