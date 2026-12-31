/* Cable Prism: Cable Wrapped (2026-12-31). Native port of the old app's wrapped.js (Cable+).
   Logging (every profile, free and members alike, kept only on this device; SAME key and format as the old app so history
   carries over): every 15 s of real watching (live or On Demand, page visible, picture playing) adds to "cable_wr_<profile id>":
   {v:1, since, tot, ch:{id:s}, sh:{show:s}, hr[24], dow[7], days:{Y-M-D:s}, best:{start,sec,top}, run} (binge = gaps < 3 min).
   Viewing is Cable+ (same check as themes / perks): Settings > Cable Wrapped, or Profile. A swipeable story (swipe, tap the
   sides, arrow keys / D-pad) ending in a shareable 1080x1920 image (Share / Save on phones and computers). */
(function () {
  var W = window, D = document, X = W.P5; if (!X) return;
  var TICK = 15, GAP = 180, MAXSH = 400;
  function pid() { var p = X.pfCur && X.pfCur(); return p ? p.id : "p1"; }
  function key() { return "cable_wr_" + pid(); }
  function blank() { return { v: 1, since: Date.now(), tot: 0, ch: {}, sh: {}, hr: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], dow: [0, 0, 0, 0, 0, 0, 0], days: {}, best: null, run: null }; }
  function load() { var d = X.jget(key(), null); return d && d.v === 1 ? d : blank(); }
  function perk() { return X.themes && X.themes.perksOn ? X.themes.perksOn() : !!(W.CABLE_PERKS && W.CABLE_PERKS.on && W.CABLE_PERKS.on()); }
  function nag(what) { if (W.CABLE_PERKS && W.CABLE_PERKS.nag) return W.CABLE_PERKS.nag(what); if (X.plusNag) return X.plusNag(what); X.toast(what + " is a Cable+ feature"); }
  var CUR = { kind: "", ch: "", pg: "", title: "" };
  W.addEventListener("p5:play", function (e) { var d = e.detail || {}; CUR.kind = d.kind; CUR.ch = d.kind === "live" ? d.chId : ""; CUR.pg = ""; CUR.title = d.kind === "vod" ? String(d.title || "") : ""; });
  W.addEventListener("p5:prog", function (e) { var d = e.detail || {}; if (d.chId === CUR.ch) CUR.pg = String(d.title || ""); });
  W.addEventListener("p5:close", function () { CUR.kind = ""; CUR.ch = ""; });
  function showName(t) { return String(t || "").split(" | ")[0].split(" \u2013 ")[0].split(" - ")[0].split(": ")[0].replace(/\s+S\d+\s*E\d+.*$/i, "").trim(); }
  function watching() {
    var p = X.player && X.player(); if (!p || D.hidden || !CUR.kind || p.locked) return null;
    if (!p.webCh && (p.v.paused || p.v.readyState < 2) && !(p.slate && !p.locked)) return null;
    if (CUR.kind === "vod") return { ch: "", sh: showName(CUR.title).slice(0, 60), od: 1 };
    var pg = CUR.pg; if (!pg) { var r = X.progAt(CUR.ch, X.now()); pg = r ? r.ti : ""; }
    return { ch: CUR.ch, sh: showName(pg) };
  }
  function topOf(o, n) { return Object.keys(o || {}).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n); }
  function tick() {
    var w = watching(); if (!w) return;
    var d = load(), t = Date.now(), dt = new Date(t), dk = dt.getFullYear() + "-" + (dt.getMonth() + 1) + "-" + dt.getDate();
    d.tot += TICK; d.hr[dt.getHours()] += TICK; d.dow[dt.getDay()] += TICK; d.days[dk] = (d.days[dk] || 0) + TICK;
    if (w.ch) d.ch[w.ch] = (d.ch[w.ch] || 0) + TICK;
    if (w.sh) { var s = String(w.sh).slice(0, 70); d.sh[s] = (d.sh[s] || 0) + TICK; }
    if (d.run && t - d.run.last < GAP * 1000) { d.run.last = t; d.run.sec += TICK; if (w.sh) d.run.w[w.sh] = (d.run.w[w.sh] || 0) + TICK; }
    else d.run = { start: t, last: t, sec: TICK, w: {} };
    if (!d.best || d.run.sec > d.best.sec) d.best = { start: d.run.start, sec: d.run.sec, top: topOf(d.run.w, 1)[0] ? topOf(d.run.w, 1)[0][0] : (w.sh || "") };
    var ks = Object.keys(d.sh); if (ks.length > MAXSH) ks.sort(function (a, b) { return d.sh[a] - d.sh[b]; }).slice(0, ks.length - MAXSH).forEach(function (k) { delete d.sh[k]; });
    var dk2 = Object.keys(d.days); if (dk2.length > 400) dk2.slice(0, dk2.length - 400).forEach(function (k) { delete d.days[k]; });
    X.jset(key(), d);
  }
  setInterval(tick, TICK * 1000);

  /* ---------- recap ---------- */
  function hrs(s) { var h = s / 3600; return h >= 10 ? Math.round(h) + " hours" : h >= 1 ? (Math.round(h * 10) / 10) + " hours" : (Math.round(s / 60) === 1 ? "1 minute" : Math.round(s / 60) + " minutes"); }
  function chName(id) { var c = X.S.chAll && X.S.chAll[id] || X.S.chById[id]; return c ? c.n + " " + c.name : id; }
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
    var esc = X.esc, p = X.pfCur ? X.pfCur() : { name: "" }, since = new Date(r.d.since).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    var L = [];
    L.push('<div class="wr5-k">CABLE WRAPPED \u00b7 SO FAR</div><div class="wr5-h">' + esc(p.name || "You") + '</div><div class="wr5-s">Since ' + esc(since) + ". It keeps filling in as you watch.</div>");
    if (r.tot < 600) { L.push('<div class="wr5-h">Just getting started</div><div class="wr5-s">Wrapped fills in as you watch. Come back after a few shows and your top channels, shows and binges will be here.</div><div class="wr5-s">' + hrs(r.tot) + " logged so far.</div>"); return L; }
    L.push('<div class="wr5-k">YOU WATCHED</div><div class="wr5-big">' + hrs(r.tot) + '</div><div class="wr5-s">across ' + r.days + " day" + (r.days === 1 ? "" : "s") + " of Cable.</div>");
    if (r.ch.length) L.push('<div class="wr5-k">YOUR TOP CHANNELS</div><ol class="wr5-ol">' + r.ch.map(function (x) { return "<li><b>" + esc(chName(x[0])) + "</b><span>" + hrs(x[1]) + "</span></li>"; }).join("") + "</ol>");
    if (r.sh.length) L.push('<div class="wr5-k">YOUR TOP SHOWS</div><ol class="wr5-ol">' + r.sh.map(function (x) { return "<li><b>" + esc(x[0]) + "</b><span>" + hrs(x[1]) + "</span></li>"; }).join("") + "</ol>");
    if (r.best) L.push('<div class="wr5-k">LONGEST BINGE</div><div class="wr5-big">' + hrs(r.best.sec) + '</div><div class="wr5-s">straight' + (r.best.top ? ", mostly <b>" + esc(r.best.top) + "</b>" : "") + ", on " + esc(new Date(r.best.start).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })) + ".</div>");
    if (r.part) L.push('<div class="wr5-k">FAVORITE TIME TO WATCH</div><div class="wr5-big">' + part(r.peakH)[1] + '</div><div class="wr5-h">' + r.part[0] + '</div><div class="wr5-s">Your busiest hour is ' + hh(r.peakH) + ", and " + r.peakD + "s are your biggest day.</div>");
    L.push('<div class="wr5-k">SHARE YOUR WRAPPED</div><div class="wr5-img"></div>' + (X.IS_TV ? "" : '<div class="btns wr5-sh"><button type="button" class="btn pri sm" data-w="share">Share image</button><button type="button" class="btn sec sm" data-w="save">Save</button></div>'));
    return L;
  }
  function card(r, cb) {
    var cv = D.createElement("canvas"); cv.width = 1080; cv.height = 1920;
    var x = cv.getContext && cv.getContext("2d"); if (!x) return cb(null);
    x.fillStyle = "#0B0912"; x.fillRect(0, 0, 1080, 1920);
    var g = x.createRadialGradient(200, 0, 0, 200, 0, 1500); g.addColorStop(0, "rgba(255,138,61,.55)"); g.addColorStop(.35, "rgba(255,46,126,.35)"); g.addColorStop(.7, "rgba(123,77,255,.18)"); g.addColorStop(1, "rgba(11,9,18,0)"); x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
    var bar = x.createLinearGradient(0, 0, 1080, 0); bar.addColorStop(0, "#FF8A3D"); bar.addColorStop(.5, "#FF2E7E"); bar.addColorStop(1, "#7B4DFF");
    var p = X.pfCur ? X.pfCur() : { name: "" };
    function t(s, y, sz, col, wt) { x.fillStyle = col || "#F7F5FA"; x.font = (wt || "800") + " " + sz + "px Inter, system-ui, sans-serif"; x.textAlign = "center"; x.fillText(String(s).slice(0, 34), 540, y); }
    t("CABLE WRAPPED", 300, 70, bar); t((p.name || "") + " \u00b7 so far", 380, 44, "#B4ADC4", "500");
    t(hrs(r.tot), 580, 120); t("watched", 650, 42, "#B4ADC4", "500");
    var y = 800; t("TOP CHANNELS", y, 38, "#FF2E7E"); r.ch.slice(0, 3).forEach(function (c, i) { t((i + 1) + ". " + chName(c[0]), y + 80 + i * 70, 50); });
    y = 1150; t("TOP SHOWS", y, 38, "#FF2E7E"); r.sh.slice(0, 3).forEach(function (c, i) { t((i + 1) + ". " + c[0], y + 80 + i * 70, 50); });
    if (r.best) t("Longest binge: " + hrs(r.best.sec), 1520, 48, "#F7F5FA", "700");
    if (r.part) t("Favorite time: " + r.part[0], 1595, 48, "#F7F5FA", "700");
    var img = new Image(); img.onload = function () { try { var w = 420, h = w * img.height / img.width; x.drawImage(img, 540 - w / 2, 1690, w, h); } catch (e) {} done(); }; img.onerror = done; img.src = X.U5("brand/logos/3/logo.png");
    var fin = false; function done() { if (fin) return; fin = true; try { cv.toBlob(function (b) { cb(b, cv); }, "image/png"); } catch (e) { cb(null, cv); } }
    setTimeout(done, 2500);
  }
  var L = null;
  function open() {
    if (!perk()) return nag("Cable Wrapped");
    tick();
    var r = recap(), S = slides(r), k = 0, blob = null;
    L = X.layer("wr5", '<div class="wr5-box"><button type="button" class="wr5-x" data-w="x" aria-label="Close">\u2715</button><div class="wr5-bars"></div><div class="wr5-slide"></div><div class="btns wr5-nav"><button type="button" class="btn sec" data-w="prev">\u25c0</button><button type="button" class="btn pri" data-w="next" data-first></button></div></div>',
      { back: close, keys: function (e) { if (e.keyCode === 37) { go(-1); return true; } if (e.keyCode === 39) { go(1); return true; } return false; } });
    L.el.setAttribute("aria-label", "Cable Wrapped");
    function paint() {
      L.el.querySelector(".wr5-bars").innerHTML = S.map(function (_, i) { return '<i class="' + (i <= k ? "on" : "") + '"></i>'; }).join("");
      L.el.querySelector(".wr5-slide").innerHTML = S[k];
      var pv = L.el.querySelector('[data-w="prev"]'); pv.disabled = !k;
      L.el.querySelector('[data-w="next"]').textContent = k < S.length - 1 ? "Next \u25b6" : "Done";
      var im = L.el.querySelector(".wr5-img");
      if (im) card(r, function (b, cv) { blob = b; try { im.innerHTML = '<img alt="Your Cable Wrapped" src="' + (b && W.URL && URL.createObjectURL ? URL.createObjectURL(b) : cv.toDataURL("image/png")) + '">'; } catch (e) {} });
    }
    function go(d) { var n = k + d; if (n < 0) return; if (n >= S.length) return close(); k = n; paint(); var nb = L.el.querySelector('[data-w="next"]'); try { nb.focus({ preventScroll: true }); } catch (e) {} }
    function close() { if (L) { L.close(); L = null; } }
    paint(); X.focusFirst(L.el);
    L.el.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-w]");
      if (!b) { var sl = ev.target.closest(".wr5-slide"); if (sl && ev.clientX) { var rc = sl.getBoundingClientRect(); go(ev.clientX < rc.left + rc.width / 3 ? -1 : 1); } return; }
      var a = b.getAttribute("data-w");
      if (a === "x") return close(); if (a === "next") return go(1); if (a === "prev") return go(-1);
      if (a === "share" || a === "save") {
        if (!blob) return X.toast("Making your image\u2026");
        var f = null; try { f = new File([blob], "cable-wrapped.png", { type: "image/png" }); } catch (e) {}
        if (a === "share" && f && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: "My Cable Wrapped" })["catch"](function () {}); return; }
        var u = URL.createObjectURL(blob), l = D.createElement("a"); l.href = u; l.download = "cable-wrapped.png"; D.body.appendChild(l); l.click(); setTimeout(function () { D.body.removeChild(l); URL.revokeObjectURL(u); }, 1000);
      }
    });
    var sx = null, box = L.el.querySelector(".wr5-box");
    box.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
    box.addEventListener("touchend", function (e) { if (sx == null) return; var dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 45) go(dx < 0 ? 1 : -1); }, { passive: true });
  }
  X.settings.push({ id: "wrapped", title: "Cable Wrapped", order: 30, rows: function () {
    return [{ id: "set-wrapped", label: "Cable Wrapped \u00b7 so far", sub: "Your top channels, shows and binges on this profile", value: perk() ? hrs(load().tot) + " logged" : "Cable+", act: open }];
  } });
  X.meButtons.push({ label: "Cable Wrapped", href: "#/wrapped" });
  X.routes.wrapped = function () { X.goBack(); setTimeout(open, 50); };
  X.wrapped = { open: open, tick: tick, recap: recap, data: load };
  W.CABLE_WRAPPED = X.wrapped;
})();
