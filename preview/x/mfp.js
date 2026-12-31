/* Cable Prism: Members-First Premieres (2026-12-31). Port of perks.js mf(): a special in live.json "ov" with "mfp" (unix time)
   airs early for Cable+ members, from mfp until min(mfp + its length, the public start), titled "MEMBERS-FIRST: <title>", and the
   public countdown is dropped for members. Prism never loads live.json, so scripts/build_data.py writes the few mfp specials to
   data/mfp.json ({p: [{ch, s, e, m, t}]}); this file copies the public airing's own entry from the channel feed
   (roku/v2/ch/<id>.json ov row: [start, end, kind, url, title, offset, meta...]) to the early slot, so it plays exactly the same
   source. Hooks: P5.chFix (live schedule: player, Catch Up, DVR), P5.guideFix (guide rows). Members only; non-members see no change.
   Exposes P5.mfp {list, on, early(chId, t)}. ES5. */
(function () {
  var W = window, X = W.P5; if (!X || !X.chFix) return;
  var L = [];
  function on() { try { return !!(W.CABLE_PERKS && W.CABLE_PERKS.on && W.CABLE_PERKS.on()); } catch (e) { return false; } }
  function ok(p) { return p && p.ch && +p.m > 0 && +p.s > +p.m && +p.e > +p.s; }
  function endOf(p) { return Math.min(+p.m + (+p.e - +p.s), +p.s); }
  function title(t) { t = String(t || ""); return /^MEMBERS-FIRST: /.test(t) ? t : "MEMBERS-FIRST: " + t; }
  function mine(id) { return L.filter(function (p) { return p.ch === id; }); }

  X.chFix.push(function (id, j) {
    if (!on() || !j || !j.ov || !j.ov.length) return null;
    var ps = mine(id); if (!ps.length) return null;
    var ov = j.ov.slice(), early = [];
    ps.forEach(function (p) {
      var src = null;
      for (var i = 0; i < j.ov.length; i++) { var o = j.ov[i]; if (o && o.length >= 5 && o[2] !== "slate" && Math.abs(+o[0] - p.s) < 2) { src = o; break; } }
      if (!src) return;
      var c = src.slice(); c[0] = +p.m; c[1] = endOf(p); c[4] = title(src[4]);
      if (c[6] && c[6].slice) { c[6] = c[6].slice(); c[6][0] = title(c[6][0] || src[4]); }
      early.push(c);
      /* members already saw it: no countdown slate up to the public airing */
      ov = ov.filter(function (o) { return !(o && o[2] === "slate" && Math.abs(+o[1] - p.s) < 2); });
    });
    if (!early.length) return null;
    var r = {}; for (var k in j) r[k] = j[k];
    r.ov = early.concat(ov);
    return r;
  });

  X.guideFix.push(function (G) {
    if (!on() || !L.length) return;
    L.forEach(function (p) {
      var l = G[p.ch]; if (!l) return;
      var s = +p.m, e = endOf(p); if (e <= s) return;
      var out = [];
      l.forEach(function (q) {
        if (q.mf) return;
        if (q.e <= s || q.s >= e) return out.push(q);   /* no overlap */
        if (q.s < s) out.push({ s: q.s, e: s, ti: q.ti, sub: q.sub });   /* keep the part before the early airing */
        if (q.e > e) out.push({ s: e, e: q.e, ti: q.ti, sub: q.sub });   /* and the part after */
      });
      out.push({ s: s, e: e, ti: title(X.ctitle ? X.ctitle(p.t) : p.t), sub: "Cable+ members first", mf: 1 });
      out.sort(function (a, b) { return a.s - b.s; });
      G[p.ch] = out;
    });
  });

  function load() {
    var u = X.U5("../data/mfp.json");
    return fetch(u, { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : { p: [] }; }).then(function (j) {
      L = ((j && j.p) || []).filter(ok).map(function (p) { return { ch: p.ch, s: +p.s, e: +p.e, m: +p.m, t: p.t || "" }; });
    })["catch"](function () {});
  }
  var ready = load();
  if (X.schedWait) X.schedWait.push(Promise.race([ready, new Promise(function (r) { setTimeout(r, 2000); })]));
  setInterval(load, 30 * 60000);
  X.mfp = { list: function () { return L.slice(); }, on: on, ready: ready, load: load, set: function (l) { L = (l || []).filter(ok); },
    early: function (id, t) { if (!on()) return null; var r = null; mine(id).forEach(function (p) { if (p.m <= t && t < endOf(p)) r = p; }); return r; } };
})();
