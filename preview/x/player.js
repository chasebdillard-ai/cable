/* Cable Prism player features, shared part (2026-12-31). Ports from the old app (source of truth: app.js, a11y.js,
   datasaver.js) into the Prism player, with the old storage keys so settings carry over:
   - X.px: Cable+ check (same as themes.js perksOn / CABLE_PERKS.on) + the Cable+ nag, the player's quick buttons
     (top-right of the player, before Guide) and the player's "More" sheet that every feature module adds rows to.
   - Closed captions (cable_cc "1"/"0", device-wide like the old app) + caption size / background (cable_a11y {cs, cb},
     the old "Easier to See & Use" keys; the other a11y fields are left untouched).
   - Sleep timer (Off / 15 / 30 / 45 / 60 / 90 / 120 min, this session only like the old app; 60 s warning with
     Keep watching, then the picture is turned off with a Wake up button). Free.
   - Data Saver (cable_ds JSON "auto" | "on" | "off", device-wide; Auto = cellular / Save-Data / 2g-3g / < 3 Mbps):
     hls.js capped to <= 480p, MP4s use lite.json lighter copies when listed. Free.
   ES5 for older TV browsers. */
(function () {
  var W = window, D = document, H = D.documentElement, X = W.P5; if (!X) return;
  var $ = X.$, $$ = X.$$, esc = X.esc;
  function ls() { return X.LS || W.localStorage; }
  function rd(k, d) { try { var v = JSON.parse(ls().getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function wr(k, v) { try { ls().setItem(k, JSON.stringify(v)); } catch (e) {} }

  /* ---------- Cable+ ---------- */
  function plus() {
    try { if (W.CABLE_PERKS && W.CABLE_PERKS.on) return !!W.CABLE_PERKS.on(); } catch (e) {}
    try { if (X.themes && X.themes.perksOn) return !!X.themes.perksOn(); } catch (e) {}
    var st = rd("cable_perks", null); return !!(st && st.h && st.until > Date.now());
  }
  function nag(feature) {
    try { if (W.CABLE_PERKS && W.CABLE_PERKS.nag) return W.CABLE_PERKS.nag(feature); } catch (e) {}
    if (X.plusNag) return X.plusNag(feature);
    var join = X.routes.cableplus ? "#/cableplus" : X.U5("../join.html");
    var L = X.layer("px-nag", '<div class="px-box"><div class="px-plus">CABLE<b>+</b></div><h2>' + esc(feature) + '</h2><p>' + esc(feature) + ' is part of Cable+. Members also get 6-picture Multiview, Catch Up TV, Start Over, Pause &amp; Rewind Live and member themes.</p>' +
      '<div class="btns"><a class="btn pri" href="' + esc(join) + '" data-first' + (X.routes.cableplus ? "" : ' target="_blank" rel="noopener"') + '>Get Cable+</a><button type="button" class="btn sec" data-x>Not now</button></div></div>', { back: function () { L.close(); } });
    L.el.addEventListener("click", function (e) { if (e.target.closest("[data-x]") || e.target === L.el) L.close(); else if (e.target.closest("a")) setTimeout(function () { L.close(); }, 50); });
    var a = $("a", L.el); a.addEventListener("keydown", function (e) { if (e.keyCode === 13) { e.preventDefault(); a.click(); } });
    X.focusFirst(L.el);
  }

  /* ---------- quick buttons + More sheet ---------- */
  var QUICK = [], ACTS = [];
  var SVG = {
    cc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.5 10.2a2.4 2.4 0 1 0 0 3.6M17 10.2a2.4 2.4 0 1 0 0 3.6" stroke-linecap="round"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>'
  };
  function addQuick(q) { QUICK.push(q); QUICK.sort(function (a, b) { return (a.order || 50) - (b.order || 50); }); }
  function addAct(a) { ACTS.push(a); ACTS.sort(function (x, y) { return (x.order || 50) - (y.order || 50); }); }
  function paintQuick() {
    var P = X.player(); if (!P) return;
    var box = $("#pxb", P.el); if (!box) return;
    var keep = D.activeElement && box.contains(D.activeElement) ? D.activeElement.getAttribute("data-pxq") : null;
    box.innerHTML = QUICK.filter(function (q) { return !q.show || q.show(P); }).map(function (q) {
      var on = q.on ? !!q.on(P) : false;
      return '<button type="button" class="iconbtn px-q' + (on ? " on" : "") + '" data-pxq="' + q.id + '" aria-label="' + esc(q.label) + '" aria-pressed="' + on + '" title="' + esc(q.label) + '">' + q.svg + "</button>";
    }).join("");
    if (keep) { var b = $('[data-pxq="' + keep + '"]', box); if (b) try { b.focus({ preventScroll: true }); } catch (e) {} }
  }
  D.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-pxq]"); if (!b) return;
    e.stopPropagation(); var P = X.player(); if (!P) return;
    var id = b.getAttribute("data-pxq");
    QUICK.forEach(function (q) { if (q.id === id) q.run(P, b); });
    X.wake(); paintQuick();
  }, true);
  /* More sheet: rows { id, label (text, or function(P) for a label that changes, e.g. x/favs.js), order, show(P), value(P), plus (Cable+ badge when not a member), run(P) } */
  function sheet() {
    var P = X.player(); if (!P) return;
    var rows = ACTS.filter(function (a) { return !a.show || a.show(P); });
    var L = X.layer("px-sheet", '<div class="px-sbox" role="menu"><div class="px-sh"><b>' + esc(P.live ? "Live TV options" : "Playback options") + '</b><button type="button" class="px-x" data-x aria-label="Close">\u2715</button></div><div class="px-list">' +
      rows.map(function (a, i) {
        var v = a.value ? a.value(P) : "", lock = a.plus && !plus();
        return '<button type="button" class="px-row" role="menuitem" data-i="' + i + '"' + (i === 0 ? " data-first" : "") + '><span class="px-l">' + esc(typeof a.label === "function" ? a.label(P) : a.label) + (lock ? ' <i class="px-pb">Cable+</i>' : "") + (a.sub ? "<small>" + esc(a.sub) + "</small>" : "") + "</span>" + (v ? '<span class="px-v">' + esc(v) + "</span>" : "") + "</button>";
      }).join("") + "</div></div>", { back: function () { L.close(); } });
    L.el.addEventListener("click", function (e) {
      if (e.target === L.el || e.target.closest("[data-x]")) return L.close();
      var b = e.target.closest("[data-i]"); if (!b) return;
      var a = rows[+b.getAttribute("data-i")]; if (!a) return;
      var keepOpen = a.stay;
      if (!keepOpen) L.close();
      var P2 = X.player(); if (P2) a.run(P2, L);
      if (keepOpen) { var v = $(".px-v", b); if (v && a.value) v.textContent = a.value(P2); }
      paintQuick();
    });
    X.focusFirst(L.el);
    return L;
  }
  addQuick({ id: "cc", label: "Closed captions", order: 10, svg: SVG.cc, on: function () { return CC.on; }, run: function () { ccToggle(); } });
  addQuick({ id: "more", label: "More options", order: 90, svg: SVG.more, run: function () { sheet(); } });
  W.addEventListener("p5:play", function () { setTimeout(paintQuick, 0); });
  W.addEventListener("p5:prog", function () { setTimeout(paintQuick, 0); });

  /* ---------- closed captions + caption style ---------- */
  var CC = { on: ls().getItem("cable_cc") === "1", h: null };
  var CSL = ["Small", "Medium", "Large", "Extra large"], CBL = ["None (outlined text)", "See-through", "Solid black"];
  function a11y() { var o = rd("cable_a11y", {}) || {}; if (typeof o !== "object") o = {}; o.cs = o.cs == null ? 1 : Math.max(0, Math.min(3, o.cs | 0)); o.cb = o.cb == null ? 1 : Math.max(0, Math.min(2, o.cb | 0)); return o; }
  function capStyle() { var o = a11y(), i; for (i = 0; i < 4; i++) H.classList.toggle("px-cs" + i, o.cs === i); for (i = 0; i < 3; i++) H.classList.toggle("px-cb" + i, o.cb === i); }
  function ccApply() {
    var P = X.player(); var v = P && P.v;
    if (v) { try { for (var i = 0; i < v.textTracks.length; i++) { var t = v.textTracks[i]; if (!t.kind || /captions|subtitles/.test(t.kind)) t.mode = CC.on ? "showing" : "hidden"; } } catch (e) {} }
    var h = P && P.hls; if (h) { try { h.subtitleDisplay = !!CC.on; if (CC.on && h.subtitleTracks && h.subtitleTracks.length && h.subtitleTrack < 0) h.subtitleTrack = 0; if (!CC.on) h.subtitleTrack = -1; } catch (e) {} }
  }
  function ccToggle() { CC.on = !CC.on; try { ls().setItem("cable_cc", CC.on ? "1" : "0"); } catch (e) {} ccApply(); X.toast("Closed Captions " + (CC.on ? "ON" : "OFF")); paintQuick(); }
  W.addEventListener("p5:hls", function (e) { var h = e.detail && e.detail.h; if (!h || !W.Hls) return; try { h.on(W.Hls.Events.SUBTITLE_TRACKS_UPDATED, ccApply); h.on(W.Hls.Events.MANIFEST_PARSED, ccApply); } catch (x) {} setTimeout(ccApply, 0); });
  W.addEventListener("p5:play", function () { var P = X.player(); if (!P || P.v.__pxcc) return; P.v.__pxcc = 1; try { P.v.textTracks.addEventListener("addtrack", ccApply); } catch (e) {} P.v.addEventListener("loadedmetadata", ccApply); });
  capStyle();
  W.addEventListener("p5:profile", capStyle); W.addEventListener("storage", capStyle);
  function cycA(k, n, msg, labels) { var o = a11y(); o[k] = (o[k] + 1) % n; wr("cable_a11y", o); capStyle(); X.toast(msg + ": " + labels[o[k]] + (CC.on ? "" : " (turn on Closed captions to see it)")); }

  /* ---------- sleep timer ---------- */
  var SL = { mn: 0, at: 0, asleep: false, el: null }, SLO = [0, 15, 30, 45, 60, 90, 120];
  function slLabel() { if (SL.asleep) return "Asleep"; if (!SL.mn) return "Off"; var left = Math.max(0, Math.ceil((SL.at - X.now()) / 60)); return SL.mn + " min (" + left + " left)"; }
  function slSet(mn) { SL.mn = mn; SL.at = mn ? X.now() + 60 * mn : 0; slHide(); X.toast(mn ? "Sleep timer: " + mn + " min" : "Sleep timer off"); }
  function slCycle(d) { var i = SLO.indexOf(SL.mn); slSet(SLO[(i + (d || 1) + SLO.length) % SLO.length]); }
  function slHide() { if (SL.el) { SL.el.remove(); SL.el = null; } }
  function slShow(title, text, btn) {
    if (!SL.el) {
      SL.el = D.createElement("div"); SL.el.className = "px-sleep"; SL.el.setAttribute("role", "alertdialog");
      SL.el.innerHTML = '<div class="px-sbx"><b></b><p></p><button type="button" class="btn pri" data-sl>Keep watching</button></div>';
      D.body.appendChild(SL.el);
      $("[data-sl]", SL.el).addEventListener("click", slWake);
    }
    $("b", SL.el).textContent = title; $("p", SL.el).textContent = text; var b = $("[data-sl]", SL.el); b.textContent = btn;
    if (D.activeElement !== b) try { b.focus({ preventScroll: true }); } catch (e) {}
  }
  function slWake() {
    slHide();
    if (SL.asleep) {
      SL.asleep = false; X.toast("Welcome back");
      var P = X.player(); if (P) { P.user = false; if (P.live) X.tune(true); else { try { P.v.play(); } catch (e) {} } }
    } else if (SL.mn) { SL.at = X.now() + 60 * SL.mn; X.toast("Sleep timer restarted: " + SL.mn + " min"); }
  }
  setInterval(function () {
    if (!SL.at) return;
    var left = SL.at - X.now();
    if (left <= 0) {
      SL.at = 0; SL.asleep = true;
      var P = X.player(); if (P) { P.user = true; try { P.v.pause(); } catch (e) {} if (P.hls) { try { P.hls.stopLoad(); } catch (e) {} } X.setPP(); }
      try { if (W.CableMixerP5) W.CableMixerP5.stop(true); } catch (e) {}
      X.emit("p5:sleep", {});
      return slShow("Good night", "Cable turned the picture off. Press OK to wake up.", "Wake up");
    }
    if (left <= 60) slShow("Sleep timer", "Turning off in " + Math.ceil(left) + " s", "Keep watching");
  }, 1000);
  D.addEventListener("keydown", function (e) { if (!SL.el) return; var k = e.keyCode; if (k === 13 || k === 32 || k === 27 || k === 8 || k === 10009 || k === 461) { e.preventDefault(); e.stopPropagation(); slWake(); } }, true);

  /* ---------- Data Saver ---------- */
  var DS = { map: null, loading: false, MAXH: 480, MAXBR: 1600000 };
  function dsMode() { var m = rd("cable_ds", "auto"); return m === "on" || m === "off" ? m : "auto"; }
  function conn() { var n = W.navigator || {}; return n.connection || n.mozConnection || n.webkitConnection || null; }
  function dsWhy() { var c = conn(); if (!c) return ""; try { if (c.saveData) return "Save-Data"; if (c.type === "cellular") return "cellular"; var et = String(c.effectiveType || ""); if (/^(slow-2g|2g|3g)$/.test(et)) return et; if (typeof c.downlink === "number" && c.downlink > 0 && c.downlink < 3) return c.downlink + " Mbps"; } catch (e) {} return ""; }
  function dsActive() { var m = dsMode(); return m === "on" ? true : m === "off" ? false : !!dsWhy(); }
  function dsCap(levels) { var best = -1, bh = -1, bb = -1, i, L, anyH = false; for (i = 0; i < levels.length; i++) if (levels[i] && levels[i].height) { anyH = true; break; }
    for (i = 0; i < levels.length; i++) { L = levels[i] || {}; if (anyH) { if (!L.height || L.height > DS.MAXH) continue; if (L.height > bh || (L.height === bh && (L.bitrate || 0) > bb)) { best = i; bh = L.height; bb = L.bitrate || 0; } } else if (L.bitrate && L.bitrate <= DS.MAXBR && L.bitrate > bb) { best = i; bb = L.bitrate; } }
    return best; }
  function dsApply(h) { if (!h) return; try { var lv = h.levels || []; if (!lv.length) return; if (dsActive()) { var i = dsCap(lv); if (i < 0) return; if (!h.__dsOn) { h.__dsPrev = h.autoLevelCapping; h.__dsOn = 1; } var prev = h.__dsPrev, cap = prev != null && prev >= 0 && prev < i ? prev : i; if (h.autoLevelCapping !== cap) h.autoLevelCapping = cap; } else if (h.__dsOn) { h.__dsOn = 0; h.autoLevelCapping = h.__dsPrev == null ? -1 : h.__dsPrev; } } catch (e) {} }
  W.addEventListener("p5:hls", function (e) { var h = e.detail && e.detail.h; if (!h || !W.Hls) return; try { h.on(W.Hls.Events.MANIFEST_PARSED, function () { dsApply(h); }); if (W.Hls.Events.LEVELS_UPDATED) h.on(W.Hls.Events.LEVELS_UPDATED, function () { dsApply(h); }); } catch (x) {} });
  function dsLoad() { if (DS.map || DS.loading) return; DS.loading = true; fetch(X.U5("../lite.json"), { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (j) { DS.map = (j && j.alt) || {}; })["catch"](function () { DS.map = {}; }).then(function () { DS.loading = false; }); }
  function orig(u) { return String(u || "").replace(/^https:\/\/watch\.cable-tv\.workers\.dev\/mx\//, "https://"); }
  X.srcHook = (function (prev) { return function (u, st) { if (prev) u = prev(u, st) || u; if (!dsActive()) return u; dsLoad(); if (!DS.map) return u; var o = orig(u), k = o.indexOf("#"), base = k < 0 ? o : o.slice(0, k); var a = DS.map[base]; return a ? a + (k < 0 ? "" : o.slice(k)) : u; }; })(X.srcHook);
  setInterval(function () { var P = X.player(); if (P && P.hls) dsApply(P.hls); }, 5000);
  try { var cn = conn(); if (cn && cn.addEventListener) cn.addEventListener("change", function () { var P = X.player(); if (P && P.hls) dsApply(P.hls); }); } catch (e) {}
  function dsLabel() { var m = dsMode(); return m === "on" ? "On" : m === "off" ? "Off" : "Auto" + (dsWhy() ? " (on: " + dsWhy() + ")" : " (off)"); }
  function dsCycle() { var m = dsMode(), n = m === "auto" ? "on" : m === "on" ? "off" : "auto"; wr("cable_ds", n); var P = X.player(); if (P && P.hls) dsApply(P.hls); if (dsActive()) dsLoad(); X.toast("Data Saver: " + (n === "auto" ? "Auto" : n === "on" ? "On" : "Off")); }

  /* ---------- More sheet rows owned here ---------- */
  addAct({ id: "cc", order: 60, label: "Closed captions", stay: true, value: function () { return CC.on ? "On" : "Off"; }, run: function () { ccToggle(); } });
  addAct({ id: "sleep", order: 70, label: "Sleep timer", stay: true, value: slLabel, run: function () { slCycle(1); } });
  addAct({ id: "ds", order: 80, label: "Data Saver", sub: "Lighter video on slow or metered connections", stay: true, value: dsLabel, run: function () { dsCycle(); } });

  /* ---------- Settings ---------- */
  X.settings.push({ id: "playback", title: "Playback", order: 30, rows: function () {
    var o = a11y();
    return [
      { label: "Closed captions", value: CC.on ? "On" : "Off", id: "set-cc", act: function () { ccToggle(); X.renderSettings(); } },
      /* caption size / background live in Accessibility when x/a11y.js is loaded (same cable_a11y keys); otherwise here */
      X.a11y ? null : { label: "Caption size", value: CSL[o.cs], id: "set-cs", act: function () { cycA("cs", 4, "Caption size", CSL); X.renderSettings(); } },
      X.a11y ? null : { label: "Caption background", value: CBL[o.cb], id: "set-cb", act: function () { cycA("cb", 3, "Caption background", CBL); X.renderSettings(); } },
      { label: "Sleep timer", sub: "Turns the picture off after a while. This session only.", value: slLabel(), id: "set-sleep", act: function () { slCycle(1); X.renderSettings(); } },
      { label: "Data Saver", sub: "Auto turns on for cellular, Save-Data or slow connections: live TV up to 480p and lighter copies of big files.", value: dsLabel(), id: "set-ds", act: function () { dsCycle(); X.renderSettings(); } }
    ];
  } });
  /* keep the focused Settings row after a re-render (TV remotes) */
  (function () { var orig2 = X.renderSettings; X.renderSettings = function () { var id = D.activeElement && D.activeElement.id; orig2(); if (id) { var b = D.getElementById(id); if (b) try { b.focus({ preventScroll: true }); } catch (e) {} } }; })();

  /* ---------- player Settings (gear) + Full screen (2026-12-31) ----------
     The old app's player bar had Settings and Full screen buttons; Prism's player only had CC and More, so viewers read it as
     "no settings in the player". The gear opens the player's settings: Quality (hls.js levels, Auto by default), captions and
     caption style, Sleep timer, Data Saver, Full screen where the browser has it, and "All settings" (the Settings page).
     Full screen is the whole player (#player-root, like x/bug.js dblclick / F) so the controls, sheets and toasts stay on screen. */
  var SVG2 = {
    set: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    fs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    fsx: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>'
  };
  function fsEl() { return D.fullscreenElement || D.webkitFullscreenElement || D.mozFullScreenElement || null; }
  function fsRoot() { return D.getElementById("player-root"); }
  function fsAble() { var r = fsRoot(); return !X.IS_TV && !!(r && (r.requestFullscreen || r.webkitRequestFullscreen || r.mozRequestFullScreen)) && D.fullscreenEnabled !== false; }
  function fsToggle() {
    var r = fsRoot(); if (!r) return;
    try {
      if (fsEl()) { var x = D.exitFullscreen || D.webkitExitFullscreen || D.mozCancelFullScreen; if (x) { var q = x.call(D); if (q && q["catch"]) q["catch"](function () {}); } }
      else { var f = r.requestFullscreen || r.webkitRequestFullscreen || r.mozRequestFullScreen; var p = f.call(r); if (p && p["catch"]) p["catch"](function () { X.toast("Full screen isn\u2019t available here"); }); }
    } catch (e) { X.toast("Full screen isn\u2019t available here"); }
  }
  ["fullscreenchange", "webkitfullscreenchange", "mozfullscreenchange"].forEach(function (n) { D.addEventListener(n, function () { setTimeout(paintQuick, 0); }); });
  function hlsOf(P) { return P && P.hls && P.hls.levels && P.hls.levels.length > 1 ? P.hls : null; }
  function qName(L) { return L.height ? L.height + "p" : L.bitrate ? Math.round(L.bitrate / 1000) + " kbps" : "?"; }
  function qLabel(P) {
    var h = hlsOf(P); if (!h) return "Auto";
    if (h.manualLevel == null || h.manualLevel < 0) { var c = h.levels[h.currentLevel]; return "Auto" + (c ? " (" + qName(c) + ")" : ""); }
    var m = h.levels[h.manualLevel]; return m ? qName(m) : "Auto";
  }
  function qCycle(P) {
    var h = hlsOf(P); if (!h) return;
    /* Auto, then highest to lowest (duplicate heights skipped) */
    var seen = {}, opts = [-1];
    h.levels.map(function (L, i) { return { i: i, h: L.height || 0, b: L.bitrate || 0 }; }).sort(function (a, b) { return b.h - a.h || b.b - a.b; })
      .forEach(function (o) { var k = o.h || ("b" + o.b); if (!seen[k]) { seen[k] = 1; opts.push(o.i); } });
    var cur = h.manualLevel == null ? -1 : h.manualLevel, i = opts.indexOf(cur), nx = opts[(i + 1) % opts.length];
    try { if (nx < 0) { h.currentLevel = -1; h.nextLevel = -1; } else { h.currentLevel = nx; } } catch (e) {}
    X.toast("Quality: " + (nx < 0 ? "Auto" : qName(h.levels[nx])));
  }
  function setSheet() {
    var P = X.player(); if (!P) return;
    var o = a11y();
    var rows = [
      hlsOf(P) ? { label: "Quality", value: function () { return qLabel(X.player()); }, run: function () { qCycle(X.player()); } } : null,
      { label: "Closed captions", value: function () { return CC.on ? "On" : "Off"; }, run: function () { ccToggle(); } },
      { label: "Caption size", value: function () { return CSL[a11y().cs]; }, run: function () { cycA("cs", 4, "Caption size", CSL); } },
      { label: "Caption background", value: function () { return CBL[a11y().cb]; }, run: function () { cycA("cb", 3, "Caption background", CBL); } },
      { label: "Sleep timer", value: slLabel, run: function () { slCycle(1); } },
      { label: "Data Saver", value: dsLabel, run: function () { dsCycle(); } },
      fsAble() ? { label: "Full screen", value: function () { return fsEl() ? "On" : "Off"; }, run: function () { fsToggle(); } } : null,
      { label: "All settings", sub: "Themes, profiles, Cable+, account, accessibility, parental controls", go: true, run: function () { if (fsEl()) fsToggle(); location.hash = "#/settings"; } }
    ].filter(Boolean);
    void o;
    var L = X.layer("px-sheet px-set", '<div class="px-sbox" role="menu" aria-label="Settings"><div class="px-sh"><b>Settings</b><button type="button" class="px-x" data-x aria-label="Close">\u2715</button></div><div class="px-list">' +
      rows.map(function (a, i) {
        return '<button type="button" class="px-row" role="menuitem" data-i="' + i + '"' + (i === 0 ? " data-first" : "") + '><span class="px-l">' + esc(a.label) + (a.sub ? "<small>" + esc(a.sub) + "</small>" : "") + "</span>" +
          (a.value ? '<span class="px-v">' + esc(a.value()) + "</span>" : '<span class="px-v" aria-hidden="true">\u203a</span>') + "</button>";
      }).join("") + "</div></div>", { back: function () { L.close(); } });
    L.el.addEventListener("click", function (e) {
      if (e.target === L.el || e.target.closest("[data-x]")) return L.close();
      var b = e.target.closest("[data-i]"); if (!b) return;
      var a = rows[+b.getAttribute("data-i")]; if (!a) return;
      if (a.go) { L.close(); a.run(); return; }
      a.run();
      X.$$("[data-i]", L.el).forEach(function (bb) { var r = rows[+bb.getAttribute("data-i")], v = $(".px-v", bb); if (r && r.value && v) v.textContent = r.value(); });
      paintQuick();
    });
    X.focusFirst(L.el);
    return L;
  }
  addQuick({ id: "set", label: "Settings", order: 80, svg: SVG2.set, run: function () { setSheet(); } });
  addQuick({ id: "fs", label: "Full screen", order: 95, svg: SVG2.fs, show: function () { return fsAble(); }, on: function () { return !!fsEl(); }, run: function () { fsToggle(); } });
  /* the full-screen button's icon follows the state */
  (function () { var p0 = paintQuick; paintQuick = function () { p0(); var b = D.querySelector('#pl [data-pxq="fs"]'); if (b) { var on = !!fsEl(); b.innerHTML = on ? SVG2.fsx : SVG2.fs; b.setAttribute("aria-label", on ? "Exit full screen" : "Full screen"); b.title = on ? "Exit full screen" : "Full screen"; } }; })();

  X.px = { plus: plus, nag: nag, addQuick: addQuick, addAct: addAct, paint: function () { paintQuick(); }, sheet: sheet, settings: setSheet, fs: { toggle: fsToggle, able: fsAble, on: function () { return !!fsEl(); } }, rd: rd, wr: wr, cc: function () { return CC.on; }, ccApply: ccApply,
    sleep: { set: slSet, label: slLabel, state: function () { return SL; } }, ds: { active: dsActive, mode: dsMode, why: dsWhy, cycle: dsCycle } };
  W.CABLE_DS = W.CABLE_DS || { active: dsActive };
})();
