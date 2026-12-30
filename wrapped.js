/* Cable+: Cable Wrapped (2026-12-14). A recap of what each profile watches, kept only on this device.
   Logging starts now for every profile (free and members alike, so a new member already has history): every 15 s of
   real watching (live, Pause/Catch Up, or On Demand, page visible) adds to that profile's totals in localStorage
   "cable_wr_<profile id>": channels, shows, hours by hour of day / weekday, days watched, and the longest binge
   (continuous watching with gaps under 3 minutes). Nothing leaves the device.
   Viewing it is a Cable+ feature: "Wrapped so far" in Settings or the Cable+ screen opens a swipeable story
   (swipe / tap the sides / arrow keys / D-pad) ending in a shareable image. It fills in as people watch. */
(function (W, D) {
  "use strict";
  var CX = W.CX; if (!CX || W.CABLE_WRAPPED) return;
  var TICK = 15, GAP = 180, MAXSH = 400;
  function C() { return W.CABLE; }
  function pid() { var p = W.CABLE_PROFILES && W.CABLE_PROFILES.cur(); return p ? p.id : "p1"; }
  function key() { return "cable_wr_" + pid(); }
  function blank() { return { v: 1, since: Date.now(), tot: 0, ch: {}, sh: {}, hr: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], dow: [0, 0, 0, 0, 0, 0, 0], days: {}, best: null, run: null }; }
  function load() { var d = CX.read(key(), null); return d && d.v === 1 ? d : blank(); }
  function nowS() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1e3; }
  function showOf(ch, T) {
    var c = C();
    try {
      if (ch.seq && ch.pre && !(ch.hls && ch.hls.length)) {
        var ov = c.Q ? c.Q(ch, T) : null;
        if (ov) return ov.slate ? "" : String(ov.title || "").split(" | ")[0];
        var p = c.at(ch, T), v = c.G(p.i); if (!v) return "";
        var sh = v[4] >= 0 && c.shows ? c.shows()[v[4]] : null; return sh ? sh.n : String(v[1] || "").split(" | ")[0];
      }
      var r = W.__cableProgAt && W.__cableProgAt(ch.id, T); return r && r.t ? String(r.t).split(" - ")[0].split(": ")[0] : "";
    } catch (e) { return ""; }
  }
  // what is being watched right now, or null
  function watching() {
    var c = C(); if (!c || !c.S || !c.S.started || D.hidden) return null;
    var S = c.S, ts = W.CABLE_TS && W.CABLE_TS.state();
    if (ts) return { ch: ts.ch.id, sh: (ts.item && ts.item.t ? String(ts.item.t).split(" \u2013 ")[0].split(" | ")[0] : "") };
    if (S.vod) {
      if (S.vod.lr) return { ch: S.vod.lr.ch || "", sh: String(S.vod.lr.t || "Recording").slice(0, 60) };
      try { var v = c.G(S.vod.i), sh = v && v[4] >= 0 ? c.shows()[v[4]] : null; return { ch: "", sh: sh ? sh.n : String(v[1] || "").split(" | ")[0], od: 1 }; } catch (e) { return null; }
    }
    if (!S.playing || S.asleep || /^lock:/.test(S.playing) || S.mode === "settings") return null;
    var ch = c.CH[S.ch]; if (!ch) return null;
    return { ch: ch.id, sh: showOf(ch, nowS()) };
  }
  function tick() {
    var w = watching(); if (!w) return;
    var d = load(), t = Date.now(), dt = new Date(t), dk = dt.getFullYear() + "-" + (dt.getMonth() + 1) + "-" + dt.getDate();
    d.tot += TICK; d.hr[dt.getHours()] += TICK; d.dow[dt.getDay()] += TICK; d.days[dk] = (d.days[dk] || 0) + TICK;
    if (w.ch) d.ch[w.ch] = (d.ch[w.ch] || 0) + TICK;
    if (w.sh) { var s = String(w.sh).slice(0, 70); d.sh[s] = (d.sh[s] || 0) + TICK; }
    if (d.run && t - d.run.last < GAP * 1000) { d.run.last = t; d.run.sec += TICK; if (w.sh) d.run.w[w.sh] = (d.run.w[w.sh] || 0) + TICK; }
    else d.run = { start: t, last: t, sec: TICK, w: {} };
    if (!d.best || d.run.sec > d.best.sec) d.best = { start: d.run.start, sec: d.run.sec, top: topOf(d.run.w, 1)[0] ? topOf(d.run.w, 1)[0][0] : (w.sh || "") };
    var ks = Object.keys(d.sh); if (ks.length > MAXSH) { ks.sort(function (a, b) { return d.sh[a] - d.sh[b]; }).slice(0, ks.length - MAXSH).forEach(function (k) { delete d.sh[k]; }); }
    var dk2 = Object.keys(d.days); if (dk2.length > 400) dk2.slice(0, dk2.length - 400).forEach(function (k) { delete d.days[k]; });
    CX.write(key(), d);
  }
  setInterval(tick, TICK * 1000);

  /* ---------- recap ---------- */
  function topOf(o, n) { return Object.keys(o || {}).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n); }
  function hrs(s) { var h = s / 3600; return h >= 10 ? Math.round(h) + " hours" : h >= 1 ? (Math.round(h * 10) / 10) + " hours" : (Math.round(s / 60) === 1 ? "1 minute" : Math.round(s / 60) + " minutes"); }
  function chName(id) { var c = C(); if (!c) return id; for (var i = 0; i < c.CH.length; i++) if (c.CH[i].id === id) return c.CH[i].n + " " + c.CH[i].name; return id; }
  function part(h) { return h >= 5 && h < 12 ? ["Morning", "\u2600\ufe0f"] : h >= 12 && h < 17 ? ["Afternoon", "\ud83c\udf24"] : h >= 17 && h < 22 ? ["Prime time", "\ud83d\udcfa"] : ["Late night", "\ud83c\udf19"]; }
  var DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function recap() {
    var d = load(), r = { d: d, tot: d.tot, days: Object.keys(d.days).length, ch: topOf(d.ch, 5), sh: topOf(d.sh, 5), best: d.best };
    var buckets = {}; d.hr.forEach(function (s, h) { var p = part(h)[0]; buckets[p] = (buckets[p] || 0) + s; });
    r.part = topOf(buckets, 1)[0]; var ph = 0; d.hr.forEach(function (s, h) { if (s > d.hr[ph]) ph = h; }); r.peakH = ph;
    var pd = 0; d.dow.forEach(function (s, i) { if (s > d.dow[pd]) pd = i; }); r.peakD = DOW[pd];
    return r;
  }
  function hh(h) { return ((h + 11) % 12 + 1) + (h < 12 ? " AM" : " PM"); }
  function slides(r) {
    var p = W.CABLE_PROFILES ? W.CABLE_PROFILES.cur() : { name: "", av: "" }, since = new Date(r.d.since).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    var L = [];
    L.push('<div class="wr-k">CABLE WRAPPED \u00b7 SO FAR</div><div class="wr-big">' + CX.esc(p.av || "") + "</div><div class=\"wr-h\">" + CX.esc(p.name || "You") + '</div><div class="wr-s">Since ' + since + ". It keeps filling in as you watch.</div>");
    if (r.tot < 600) { L.push('<div class="wr-h">Just getting started</div><div class="wr-s">Wrapped fills in as you watch. Come back after a few shows and your top channels, shows and binges will be here.</div><div class="wr-s">' + hrs(r.tot) + " logged so far.</div>"); return L; }
    L.push('<div class="wr-k">YOU WATCHED</div><div class="wr-big">' + hrs(r.tot) + '</div><div class="wr-s">across ' + r.days + " day" + (r.days === 1 ? "" : "s") + " of Cable.</div>");
    if (r.ch.length) L.push('<div class="wr-k">YOUR TOP CHANNELS</div><ol class="wr-ol">' + r.ch.map(function (x) { return "<li><b>" + CX.esc(chName(x[0])) + "</b><span>" + hrs(x[1]) + "</span></li>"; }).join("") + "</ol>");
    if (r.sh.length) L.push('<div class="wr-k">YOUR TOP SHOWS</div><ol class="wr-ol">' + r.sh.map(function (x) { return "<li><b>" + CX.esc(x[0]) + "</b><span>" + hrs(x[1]) + "</span></li>"; }).join("") + "</ol>");
    if (r.best) L.push('<div class="wr-k">LONGEST BINGE</div><div class="wr-big">' + hrs(r.best.sec) + '</div><div class="wr-s">straight' + (r.best.top ? ", mostly <b>" + CX.esc(r.best.top) + "</b>" : "") + ", on " + new Date(r.best.start).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }) + ".</div>");
    if (r.part) L.push('<div class="wr-k">FAVORITE TIME TO WATCH</div><div class="wr-big">' + part(r.peakH)[1] + '</div><div class="wr-h">' + r.part[0] + '</div><div class="wr-s">Your busiest hour is ' + hh(r.peakH) + ", and " + r.peakD + "s are your biggest day.</div>");
    L.push('<div class="wr-k">SHARE YOUR WRAPPED</div><div class="wr-img"></div><div class="cx-row" style="justify-content:center">' + (CX.isTV() ? "" : '<button type="button" class="cx-f cx-b pri" data-w="share">\ud83d\udce4 Share image</button><button type="button" class="cx-f cx-b" data-w="save">\u2b07 Save</button>') + "</div>");
    return L;
  }
  function card(r, cb) {
    var cv = D.createElement("canvas"); cv.width = 1080; cv.height = 1920;
    var x = cv.getContext && cv.getContext("2d"); if (!x) return cb(null);
    var g = x.createLinearGradient(0, 0, 1080, 1920); g.addColorStop(0, "#1d2a55"); g.addColorStop(.55, "#0a0f22"); g.addColorStop(1, "#3a0a18"); x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
    var p = W.CABLE_PROFILES ? W.CABLE_PROFILES.cur() : { name: "" };
    function t(s, y, sz, col, wt) { x.fillStyle = col || "#fff"; x.font = (wt || "800") + " " + sz + "px Lato, Inter, sans-serif"; x.textAlign = "center"; x.fillText(String(s).slice(0, 34), 540, y); }
    t("CABLE WRAPPED", 230, 64, "#f5b841"); t((p.name || "") + " \u00b7 so far", 310, 46, "#cfd5e4", "400");
    t(hrs(r.tot), 520, 120); t("watched", 590, 44, "#aab1c3", "400");
    var y = 760; t("TOP CHANNELS", y, 40, "#7cc4ff"); r.ch.slice(0, 3).forEach(function (c, i) { t((i + 1) + ". " + chName(c[0]), y + 80 + i * 70, 50); });
    y = 1120; t("TOP SHOWS", y, 40, "#7cc4ff"); r.sh.slice(0, 3).forEach(function (c, i) { t((i + 1) + ". " + c[0], y + 80 + i * 70, 50); });
    if (r.best) t("Longest binge: " + hrs(r.best.sec), 1520, 50, "#fff", "700");
    if (r.part) t("Favorite time: " + r.part[0], 1600, 50, "#fff", "700");
    var img = new Image(); img.onload = function () { try { var w = 420, h = w * img.height / img.width; x.drawImage(img, 540 - w / 2, 1680, w, h); } catch (e) {} done(); }; img.onerror = done; img.src = "cable-logo.png";
    var fin = false; function done() { if (fin) return; fin = true; try { cv.toBlob(function (b) { cb(b, cv); }, "image/png"); } catch (e) { cb(null, cv); } }
    setTimeout(done, 2500);
  }
  function open() {
    if (!CX.perk()) return CX.nag("Cable Wrapped");
    tick();
    var r = recap(), L = slides(r), k = 0, m, blob = null;
    function paint() {
      m.render('<button type="button" class="cx-x cx-f" data-w="x" aria-label="Close">\u2715</button><div class="wr-bars">' + L.map(function (_, i) { return '<i class="' + (i <= k ? "on" : "") + '"></i>'; }).join("") + '</div><div class="wr-slide">' + L[k] + '</div><div class="cx-row wr-nav"><button type="button" class="cx-f cx-b" data-w="prev"' + (k ? "" : " disabled") + '>\u25c0</button><button type="button" class="cx-f cx-b pri cx-auto" data-w="next">' + (k < L.length - 1 ? "Next \u25b6" : "Done") + "</button></div>");
      var im = m.box.querySelector(".wr-img");
      if (im) card(r, function (b, cv) { blob = b; try { im.innerHTML = '<img alt="Your Cable Wrapped" src="' + (b && W.URL && URL.createObjectURL ? URL.createObjectURL(b) : cv.toDataURL("image/png")) + '">'; } catch (e) {} });
    }
    function go(d) { var n = k + d; if (n < 0) return; if (n >= L.length) return m.close(); k = n; paint(); }
    m = CX.modal({ cls: "cx-wr", label: "Cable Wrapped", onKey: function (kk) { if (kk === "left") { go(-1); return true; } if (kk === "right") { go(1); return true; } return false; } });
    paint();
    m.box.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-w]");
      if (!b) { var rc = m.box.getBoundingClientRect(); if (ev.clientX && ev.target.closest(".wr-slide")) go(ev.clientX < rc.left + rc.width / 3 ? -1 : 1); return; }
      var a = b.dataset.w;
      if (a === "x") return m.close(); if (a === "next") return go(1); if (a === "prev") return go(-1);
      if (a === "share" || a === "save") {
        if (!blob) return CX.toast("Making your image\u2026");
        var f = null; try { f = new File([blob], "cable-wrapped.png", { type: "image/png" }); } catch (e) {}
        if (a === "share" && f && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: "My Cable Wrapped" }).catch(function () {}); return; }
        var u = URL.createObjectURL(blob), l = D.createElement("a"); l.href = u; l.download = "cable-wrapped.png"; D.body.appendChild(l); l.click(); setTimeout(function () { D.body.removeChild(l); URL.revokeObjectURL(u); }, 1000);
      }
    });
    var sx = null;
    m.box.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
    m.box.addEventListener("touchend", function (e) { if (sx == null) return; var dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 45) go(dx < 0 ? 1 : -1); }, { passive: true });
  }

  CX.row(function () { return ["wrapped", "Cable Wrapped \u00b7 so far", CX.perk() ? hrs(load().tot) + " logged" : "\ud83d\udd12 Cable+"]; });
  CX.act("wrapped", open);
  W.CABLE_WRAPPED = { open: open, tick: tick, recap: recap, data: load };
})(window, document);
