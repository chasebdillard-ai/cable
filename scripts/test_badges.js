// node scripts/test_badges.js — pure-logic tests for badges.js (streaks, awards, sync merge). ES5.
var B = require("../badges.js"), assert = require("assert");
var today = "2026-12-19";
assert.strictEqual(B.prevKey("2026-12-01"), "2026-11-30");
assert.strictEqual(B.prevKey("2026-01-01"), "2025-12-31");
assert.strictEqual(B.prevKey("2027-03-01"), "2027-02-28");
var b = B.blank();
["2026-12-19", "2026-12-18", "2026-12-17"].forEach(function (k) { b.days[k] = 600; });
assert.strictEqual(B.streak(b.days, today), 3);
b.days["2026-12-16"] = 100; // too short to count
assert.strictEqual(B.streak(b.days, today), 3);
// streak still alive if today has nothing yet
assert.strictEqual(B.streak(b.days, "2026-12-20"), 3);
assert.strictEqual(B.streak(b.days, "2026-12-21"), 0);
// non-members earn nothing, but best streak is kept
var got = B.award(b, { today: today, member: false }, 1);
assert.deepStrictEqual(got, []); assert.strictEqual(b.best, 3);
got = B.award(b, { today: today, member: true }, 2);
assert.deepStrictEqual(got.sort(), ["member", "streak3"]);
assert.deepStrictEqual(B.award(b, { today: today, member: true }, 3), []); // no double awards
b.nite[today] = 1800; b.sp["hbo:1"] = 300; b.fin["Six Feet Under"] = 1; b.lg[today] = 1; b.od[today] = { 12: 4 };
got = B.award(b, { today: today, member: true, hosting: true, life: true }, 4);
assert.deepStrictEqual(got.sort(), ["binge", "finisher", "firstword", "founder", "frontrow", "host", "nightowl"]);
for (var i = 0; i < 5; i++) b.sp["x:" + i] = 400;
for (var j = 0; j < 30; j++) { var d = new Date(2026, 11, 19 - j, 12); b.days[B.dkey(d.getTime())] = 900; }
b.surf = { d: today, ids: Array.apply(null, Array(25)).map(function (_, k) { return "c" + k; }) };
b.lg["2026-12-10"] = 1; b.lg["2026-12-11"] = 1; b.morn[today] = 2000;
got = B.award(b, { today: today, member: true }, 5);
assert.deepStrictEqual(got.sort(), ["earlybird", "eventjunkie", "regular", "streak30", "streak7", "surfer"]);
assert.strictEqual(B.ranked(b.e)[0], "founder");
// merge: union, earliest date wins, longest streak wins, nothing lost
var a = B.blank(), c = B.blank();
a.e = { streak3: 50, member: 10 }; a.days = { "2026-12-01": 100 }; a.best = 4;
c.e = { streak3: 20, host: 30 }; c.days = { "2026-12-01": 700, "2026-12-02": 300 }; c.best = 9; c.lg = { "2026-12-02": 1 }; c.hosted = 1;
var m = B.merge(a, c);
assert.deepStrictEqual(m.e, { streak3: 20, member: 10, host: 30 });
assert.strictEqual(m.days["2026-12-01"], 700); assert.strictEqual(m.days["2026-12-02"], 300);
assert.strictEqual(m.best, 9); assert.strictEqual(m.lg["2026-12-02"], 1); assert.strictEqual(m.hosted, 1);
assert.deepStrictEqual(B.merge(c, a).e, m.e); // symmetric for badges
// garbage in is safe
assert.deepStrictEqual(B.norm("x").e, {}); assert.deepStrictEqual(B.merge(null, { e: "bad" }).e, {});
// prune caps
for (var z = 0; z < 100; z++) b.days["2025-01-" + (z < 10 ? "0" : "") + z] = 1;
B.prune(b); assert.ok(Object.keys(b.days).length <= 60);
// Fantasy Network trophies (2026-12-25)
var fb = B.blank(); fb.fn["top10:2026-12-28"] = 1;
assert.deepStrictEqual(B.award(fb, { today: today, member: true }, 9).filter(function (x) { return /^fantasy/.test(x); }), []);
fb.fn["win:2026-12-28:ABCDEF"] = 1; assert.deepStrictEqual(B.award(fb, { today: today, member: true }, 10).filter(function (x) { return /^fantasy/.test(x); }), ["fantasywin"]);
fb.fn["global1:2027-01-04"] = 1; assert.deepStrictEqual(B.award(fb, { today: today, member: true }, 11).filter(function (x) { return /^fantasy/.test(x); }), ["fantasychamp"]);
assert.ok(B.merge(B.blank(), fb).fn["win:2026-12-28:ABCDEF"]);
console.log("badges.js: all tests passed");
