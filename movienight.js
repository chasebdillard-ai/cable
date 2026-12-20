/* Cable Perks: Members-Only Movie Night, channel 398 (id "movienight", 2026-12-14). The channel itself is a web channel in
   live.json that loads movienight.html (countdown slate before each event, the movie while it's on, a locked slate for
   non-members). This file puts the schedule in the guide (from perks.json "movienight", same list the page reads) and
   tells non-members it's a Perks channel when they tune in. Schedule edits need only perks.json (no version bump). */
(function (W, D) {
  "use strict";
  var CX = W.CX; if (!CX || W.CABLE_MN) return;
  var ID = "movienight", L = [];
  function t0(e) { return typeof e.start === "number" ? e.start : Date.parse(e.start) / 1e3; }
  function load() {
    fetch("perks.json?" + Math.floor(Date.now() / 6e4), { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
      L = ((j && j.movienight) || []).map(function (e) { return { s: t0(e), d: +e.dur || 7200, t: String(e.title || "Movie Night"), desc: String(e.desc || "") }; }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return a.s - b.s; });
      try { W.CABLE && W.CABLE.epgBump && W.CABLE.epgBump(); } catch (e) {}
    }).catch(function () {});
  }
  CX.on("epg", function (c) {
    if (!c || c.id !== ID || !L.length) return;
    var lock = !CX.perk(), out = [], lastEnd = 0;
    L.forEach(function (x) {
      var cs = x.s - 3600; // countdown hour before each movie
      if (cs > lastEnd) out.push([cs, x.s, (lock ? "\ud83d\udd12 " : "") + "Countdown: " + x.t, "Cable Perks Movie Night", "The countdown to tonight's members-only movie."]);
      out.push([x.s, x.s + x.d, (lock ? "\ud83d\udd12 " : "") + x.t, lock ? "Cable Perks members only" : "Cable Perks Movie Night", x.desc]);
      lastEnd = x.s + x.d;
    });
    return out;
  });
  CX.on("tune", function (e, t, b) {
    var c = b && b[((e % b.length) + b.length) % b.length];
    if (c && c.id === ID && !CX.perk() && !(t && t.quiet)) setTimeout(function () { CX.toast("\ud83d\udd12 Movie Night is for Cable Perks members", 3500); }, 400);
  });
  addEventListener("cable-perks", function () { try { W.CABLE && W.CABLE.epgBump && W.CABLE.epgBump(); } catch (e) {} });
  load(); setInterval(load, 15 * 60000);
  W.CABLE_MN = { list: function () { return L.slice(); }, reload: load };
})(window, document);
