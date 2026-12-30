/* Cable Viewership: channel health engine (2026-12-14). Pure logic, no DOM, so it runs in the dashboard and in node tests.
   Inputs: error reports and successful plays per channel per device. Output: per-channel status + alert open/close changes.
   Rules (W = 5 min window):
   - a device is FAILING on a channel when it reported an error in the window and has not played that channel since its last error
   - DOWN    : 2+ failing devices, or 1 failing device with 3+ errors in the window, and no device has played the channel since the first of those errors
   - PARTIAL : the same failure test passes but some other device IS playing the channel (device/platform-specific problem)
   - WARN    : exactly 1 failing device with 1-2 errors (not an alert yet)
   - an open alert closes as "recovered" when a device plays the channel again, or as "quiet" after 15 min with no new errors and no plays */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(); else root.CVEngine = factory();
})(this, function () {
  var W = 5 * 60e3, QUIET = 15 * 60e3, KEEP = 30 * 60e3;
  function Engine(o) {
    o = o || {}; this.W = o.window || W; this.QUIET = o.quiet || QUIET;
    this.errs = {};   // ch -> [{t, dv, p, d, ty}]
    this.plays = {};  // ch -> {dv: t}
    this.alerts = {}; // ch -> open alert
    this.status = {}; // ch -> last computed status object
  }
  Engine.prototype.addError = function (e) {
    if (!e || !e.c) return; var a = this.errs[e.c] || (this.errs[e.c] = []);
    for (var i = 0; i < a.length; i++) if (a[i].dv === e.dv && a[i].ty === e.ty && Math.abs(a[i].t - e.t) < 1500) return; // same report twice (broadcast + presence)
    a.push({ t: e.t || Date.now(), dv: e.dv || "?", p: e.p || "Unknown", d: e.d || "", ty: e.ty || "error" });
  };
  Engine.prototype.addPlay = function (e) {
    if (!e || !e.c) return; var m = this.plays[e.c] || (this.plays[e.c] = {}), t = e.t || Date.now();
    if (!m[e.dv] || m[e.dv] < t) m[e.dv] = t;
  };
  Engine.prototype.evalChannel = function (c, now) {
    var w = this.W, all = (this.errs[c] || []).filter(function (e) { return now - e.t <= w; }), pl = this.plays[c] || {};
    var byDev = {}, i, dv;
    for (i = 0; i < all.length; i++) { var e = all[i]; (byDev[e.dv] = byDev[e.dv] || []).push(e); }
    var failing = [], first = Infinity, nErr = 0, plats = {}, types = {};
    for (dv in byDev) {
      var es = byDev[dv], last = 0; for (i = 0; i < es.length; i++) if (es[i].t > last) last = es[i].t;
      if (pl[dv] && pl[dv] > last) continue; // this device played after its last error: not failing
      failing.push(dv); nErr += es.length;
      for (i = 0; i < es.length; i++) { if (es[i].t < first) first = es[i].t; plats[es[i].p] = 1; types[es[i].ty] = (types[es[i].ty] || 0) + 1; }
    }
    var repeat = failing.length === 1 && byDev[failing[0]].length >= 3, bad = failing.length >= 2 || repeat;
    var playingOthers = false, lastPlay = 0;
    for (dv in pl) { if (pl[dv] > lastPlay) lastPlay = pl[dv]; if (failing.indexOf(dv) < 0 && pl[dv] >= first && now - pl[dv] <= w) playingOthers = true; }
    var level = bad ? (playingOthers ? "partial" : "down") : failing.length ? "warn" : "ok";
    return { c: c, level: level, failing: failing.length, errors: nErr, first: first === Infinity ? 0 : first, platforms: Object.keys(plats), types: types, lastPlay: lastPlay };
  };
  Engine.prototype.evaluate = function (now) {
    now = now || Date.now(); var out = {}, changes = [], self = this, chs = {}, c;
    for (c in this.errs) chs[c] = 1; for (c in this.alerts) chs[c] = 1;
    for (c in chs) {
      var s = this.evalChannel(c, now), a = this.alerts[c]; out[c] = s;
      if (s.level === "down" || s.level === "partial") {
        if (!a) { a = this.alerts[c] = { id: c + ":" + s.first, c: c, start: s.first, level: s.level, peak: s.level, platforms: s.platforms.slice(), devices: s.failing, errors: s.errors, types: s.types, end: 0 }; changes.push({ kind: "open", alert: a }); }
        else {
          if (a.level !== s.level) { changes.push({ kind: s.level === "down" ? "worse" : "better", alert: a, from: a.level }); a.level = s.level; if (s.level === "down") a.peak = "down"; }
          s.platforms.forEach(function (p) { if (a.platforms.indexOf(p) < 0) a.platforms.push(p); });
          a.devices = Math.max(a.devices, s.failing); a.errors = Math.max(a.errors, s.errors); a.types = s.types;
        }
      } else if (a) {
        var lastErr = 0; (this.errs[c] || []).forEach(function (e) { if (e.t > lastErr) lastErr = e.t; });
        if (s.lastPlay > a.start && s.failing === 0) { a.end = s.lastPlay; a.how = "recovered"; changes.push({ kind: "close", alert: a }); delete this.alerts[c]; }
        else if (now - lastErr >= this.QUIET) { a.end = now; a.how = "quiet"; changes.push({ kind: "close", alert: a }); delete this.alerts[c]; }
        else out[c].level = a.level; // still inside the alert, keep showing it
      }
    }
    // forget old reports
    for (c in this.errs) { this.errs[c] = this.errs[c].filter(function (e) { return now - e.t <= KEEP; }); if (!this.errs[c].length && !this.alerts[c]) delete this.errs[c]; }
    for (c in this.plays) { var m = this.plays[c]; for (var d in m) if (now - m[d] > KEEP) delete m[d]; }
    this.status = out; return { status: out, changes: changes };
  };
  return { Engine: Engine };
});
