/* Cable Kids profiles (2026-12-14, free). Any profile can be marked Kids when it's created or edited (parent PIN needed).
   In a Kids profile:
   - the guide and channel up/down only show kid-friendly channels (rule below);
   - On Demand hides programs that aren't kid-friendly, and playing one needs the PIN;
   - leaving the profile, managing profiles, opening Settings, or tuning a channel outside the Kids lineup (typing its
     number, Last, search...) needs the 4-digit parent PIN. The PIN is set by the parent the first time a Kids profile is made
     and is kept per device (hashed) in cable_profiles.pin.
   Kids channel rule (live.json "g" tags): a channel can force it with kids:1 / kids:0. Otherwise it's in when it has a Kids,
   Children or Cartoons tag, or a Family tag without Reality/Comedy/Drama/Talk Show; never with Horror, True Crime, Crime,
   MMA, Combat, Wrestling, Boxing, PPV, Cult or Adult. Animation or Anime alone doesn't count (Adult Swim, Toonami...).
   On Demand rule (catalog genres): Kids, Family or Animation genre, or from a network that airs on a kids channel; never with
   Horror, Crime, True Crime, Thriller, War, MMA, Combat or Wrestling.
   Loaded BEFORE app.js, after profiles.js. Hooks: cbH("tune"|"kidL"|"odItems"|"vod"|"gate"|"pf-*"). */
(function (W, D) {
  "use strict";
  var CX = W.CX, PF = W.CABLE_PROFILES;
  if (!CX || !PF || W.CABLE_KIDS) return;
  var IN = ["Kids", "Children", "Cartoons", "Cartoon"], FAM_NO = ["Reality", "Comedy", "Drama", "Talk Show", "Talk"];
  var BAD = ["Horror", "True Crime", "Crime", "MMA", "Combat", "Wrestling", "Boxing", "PPV", "Cult", "Adult"];
  var VBAD = ["Horror", "Crime", "True Crime", "Thriller", "War", "MMA", "Combat", "Wrestling", "Adult"], VIN = ["Kids", "Family", "Animation"];
  var okCh = {}, setUntil = 0, chMemo = {}, vMemo = {}, kidSrc = null;

  function kids() { return PF.isKids(); }
  function has(g, L) { for (var i = 0; i < L.length; i++) if (g.indexOf(L[i]) >= 0) return true; return false; }
  function kidCh(c) {
    if (!c) return false;
    if (c.kids === 1 || c.kids === true) return true;
    if (c.kids === 0 || c.kids === false) return false;
    if (chMemo[c.id] != null) return chMemo[c.id];
    var g = c.g || [], r = !has(g, BAD) && (has(g, IN) || (g.indexOf("Family") >= 0 && !has(g, FAM_NO)));
    return (chMemo[c.id] = r);
  }
  function srcOK(src) {
    if (!kidSrc) {
      kidSrc = {};
      try { var C = W.CABLE, X = W.CABLE_IDX && W.CABLE_IDX.chSrc; if (X && C) for (var s in X) for (var ci in X[s]) if (kidCh(C.CH[ci])) { kidSrc[s] = 1; break; } } catch (e) {}
    }
    return !!kidSrc[src];
  }
  function kidVod(i) {
    if (vMemo[i] != null) return vMemo[i];
    var C = W.CABLE, v = C && C.G && C.G(i), G = C && C.genres && C.genres();
    if (!v || !G) return true;
    var g = (v[10] || []).map(function (k) { return G[k]; });
    var r = !has(g, VBAD) && (has(g, VIN) || srcOK(v[3]));
    return (vMemo[i] = r);
  }
  function lineup() { var C = W.CABLE; return C ? C.CH.filter(kidCh) : []; }

  /* ---------- PIN ---------- */
  function st() { return PF.state(); }
  function hasPin() { return !!st().pin; }
  function check(p) { return CX.hpin(p) === st().pin; }
  function askPin(sub, ok, cancel) {
    if (!hasPin()) return setPin(ok);
    CX.pin({ title: "Parent PIN", sub: sub, check: check, done: function (r) { if (r === true) ok(); else if (cancel) cancel(); } });
  }
  function setPin(then) {
    CX.pin({ title: "Choose a parent PIN", sub: "4 digits. You'll need it to leave a Kids profile, open Settings there, or watch channels outside the Kids lineup.", set: true,
      done: function (p) { if (!p) return; st().pin = CX.hpin(p); PF.save(); CX.toast("Parent PIN set"); if (then) then(); } });
  }

  /* ---------- profile editor + switching ---------- */
  CX.on("pf-editor-extra", function (d) {
    return '<button type="button" class="cx-f pf-tog' + (d.kids ? " on" : "") + '" data-x="kids"><span>\ud83e\uddf8 Kids profile<small>Only kid-friendly channels and On Demand. Leaving it needs the parent PIN.</small></span><b>' + (d.kids ? "ON" : "OFF") + "</b></button>" +
      (hasPin() ? '<button type="button" class="cx-f cx-b" data-x="pin" style="margin-top:.2rem">\ud83d\udd11 Change parent PIN</button>' : "");
  });
  CX.on("pf-editor-act", function (x, d, isNew, re) {
    if (x === "kids") { askPin(d.kids ? "Turn off Kids for this profile" : "Make this a Kids profile", function () { d.kids = !d.kids; re('[data-x="kids"]'); }); return true; }
    if (x === "pin") { askPin("Enter the current PIN first", function () { setPin(function () { re('[data-x="pin"]'); }); }); return true; }
  });
  CX.on("pf-leave", function (from, to, go) {
    if (!from || !from.kids) return;
    askPin("Enter the parent PIN to leave " + from.name + "'s Kids profile", go);
    return true;
  });
  CX.on("pf-guard", function (cur, p, fn) {
    if (!(cur && cur.kids)) return;
    askPin("Enter the parent PIN to manage profiles", fn);
    return true;
  });

  /* ---------- app hooks ---------- */
  // guide + channel surfing list
  CX.on("kidL", function (L, b) {
    if (!kids()) return;
    var f = L.filter(function (x) { return kidCh(b[x]); });
    if (!f.length) f = b.filter(kidCh).map(function (c) { return c.idx; });
    return f.length ? f : null;
  });
  // every tune goes through kt(): outside-the-lineup channels need the PIN (startup just moves to a kids channel)
  CX.on("tune", function (e, t, b, M, kt) {
    if (!kids() || !b || !b.length) return;
    var c = b[((e % b.length) + b.length) % b.length];
    if (kidCh(c) || okCh[c.id]) return;
    if (!M.started || !M.playing) {
      var k = b.filter(kidCh)[0]; if (!k || k === c) return;
      kt(k.idx, t); return true;
    }
    if (t && t.quiet) return true; // home spotlight previews etc.: just skip channels outside the lineup
    askPin("Channel " + c.n + " (" + c.name + ") isn't in the Kids lineup", function () { okCh[c.id] = 1; kt(e, t); });
    return true;
  });
  CX.on("hideCh", function (c) { return kids() && !kidCh(c) && !okCh[c.id]; });
  // On Demand lists: hide what isn't kid-friendly
  CX.on("odItems", function (items) {
    if (!kids() || !items) return;
    var C = W.CABLE, shows = C && C.shows && C.shows();
    var out = items.filter(function (it) {
      if (!it || it.hd) return true;
      if (it.vi != null) return kidVod(it.vi);
      if (it.showN != null && shows && shows[it.showN]) { var vs = shows[it.showN].vids || []; return !vs.length || kidVod(vs[0]); }
      if (it.ch && it.ch.id) return kidCh(it.ch);
      return true;
    });
    // drop headers left with nothing under them
    return out.filter(function (it, i) { if (!it.hd) return true; var nx = out[i + 1]; return nx && !nx.hd; });
  });
  CX.on("vod", function (e, ctx, r) {
    if (!kids() || kidVod(e) || okCh["v" + e]) return;
    askPin("This program isn't in the Kids On Demand library", function () { okCh["v" + e] = 1; try { W.CABLE.Vi(e, ctx, r); } catch (x) {} });
    return true;
  });
  CX.on("gate", function (what) {
    if (what !== "settings" || !kids() || Date.now() < setUntil) return;
    askPin("Enter the parent PIN to open Settings", function () { setUntil = Date.now() + 10 * 60000; try { W.CABLE.openSettings(); } catch (x) {} });
    return true;
  });

  W.CABLE_KIDS = { on: kids, kidCh: kidCh, kidVod: kidVod, lineup: lineup, hasPin: hasPin };
})(window, document);
