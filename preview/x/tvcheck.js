/* Cable Prism: remote refresh signal + TV picture check (2026-12-31, after the Fire TV / Google TV black picture fix 6ebf16cf). ES5.

   1) REMOTE REFRESH SIGNAL. Builds before this file only updated when idle (index.html's 15-min check waits until no player is
      open), so a fix could not reach a TV in the middle of a show. Every screen running this build now reads the small static
      file /tvsignal.json every 5 min (+ random 0-60 s) while visible, playing or not. When it holds an active signal for this
      screen it reloads once, even during playback, and the TV goes straight back to the same channel (preview/x/tvresume.js:
      fresh cable_hb + cable_chid, no #route). tvsignal.json:
        { "id": "2027-01-02a",                 // any new string = a new signal; each screen obeys an id at most once
          "devices": ["androidtv"],            // androidtv (= firetv + googletv + androidapp) | firetv | googletv | androidapp | all
          "build_below": 202612311400,         // optional: only screens whose <meta name="cable-build"> is lower;
                                               //   left out = only screens whose ?v= files differ from the live page (outdated)
          "until": "2027-01-02T12:00:00-05:00" // optional: ignored after this time
        }
      "id": "" (or no file / bad JSON) = off. Loop guards: an id is remembered in localStorage (cable_v5_sig) before the reload,
      at most one forced reload per 20 min per screen whatever the id, nothing at all without localStorage, a screen opened in
      the last 2 min waits. Viewers see only a small "Updating…" toast for ~1.5 s.

   2) TV PICTURE CHECK. Android TV class screens (Fire TV, Google TV / Android TV, the Cable Android app) send one anonymous
      event per live channel after it has played ~10 s (at most 8 per page): device class, build, player engine (hls.js /
      native / file), videoWidth x videoHeight, decoded and dropped frames (getVideoPlaybackQuality), whether frames and audio
      moved during those 10 s, and the verdict picture | sound (audio moving, no frames / no size) | none (nothing moving).
      POST https://watch.cable-tv.workers.dev/vw/e {e:"pc", ...}; the Viewership dashboard shows it as "TV picture check".
      Device id = cable_dv (the id vw.js already sends). Never touches playback. ?pcheck=1 also checks other devices (testing). */
(function () {
  "use strict";
  var W = window, D = document, X = W.P5 || (W.P5 = {}), LS = null;
  try { LS = W.localStorage; LS.getItem("x"); } catch (e) { LS = null; }
  var UA = navigator.userAgent || "", Q = location.search, T0 = Date.now();
  function get(k) { try { return LS ? LS.getItem(k) : null; } catch (e) { return null; } }
  function set(k, v) { try { if (LS) LS.setItem(k, v); } catch (e) {} }
  function meta(n) { var m = D.querySelector('meta[name="' + n + '"]'); return m ? m.getAttribute("content") || "" : ""; }
  var BUILD = +meta("cable-build") || 0;
  var APPV = (function () { var s = D.querySelector('script[src*="preview/app.js?v="]'), m = s && /\?v=([0-9a-f]+)/.exec(s.getAttribute("src") || ""); return m ? m[1] : ""; })();
  /* device class: firetv | googletv | androidapp (the three make "androidtv") | other */
  var CLS = (function () {
    var s = UA + " " + Q;
    if (/\bAFT[A-Z0-9]|Silk\/.*TV|AmazonWebAppPlatform/i.test(s)) return "firetv";
    if (/GoogleTV|Google TV|Android ?TV|BRAVIA|SHIELD|Chromecast|MiBOX|\bonn\b/i.test(s)) return "googletv";
    if (/CableApp|[?&]app=android/i.test(s) || W.CableNative) return "androidapp";
    return "other";
  })();
  var ATV = CLS !== "other";
  X.tvClass = CLS; X.build = BUILD;

  /* ------------------------------ 1) remote refresh signal ------------------------------ */
  var SK = "cable_v5_sig", SAT = "cable_v5_sigat", busy = false, lastPoll = 0;
  function devOk(list) {
    if (!list || !list.length) return false;
    for (var i = 0; i < list.length; i++) { var x = String(list[i]).toLowerCase();
      if (x === "all" || x === CLS || (x === "androidtv" && ATV)) return true; }
    return false;
  }
  var RE = /(?:src|href|content)="([\w.\/-]+\?v=[0-9a-f]{6,})"/g;
  function refs(t) { var m, o = []; RE.lastIndex = 0; while ((m = RE.exec(t))) if (!/^sw\.js/.test(m[1])) o.push(m[1]); return o; }
  var HAVE = {}; refs(D.documentElement.outerHTML).forEach(function (u) { HAVE[u] = 1; });
  /* fetches the live page (the service worker stores it, so the reload opens the new build) -> true when ours is outdated */
  function freshPage() {
    return fetch("./?u=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) {
      if (!t || !/name="cable-app" content="prism"/.test(t)) return false;
      return refs(t).filter(function (u) { return !HAVE[u]; }).length > 0;
    });
  }
  function go(sig) {
    set(SK, sig.id); set(SAT, String(Date.now()));
    if (get(SK) !== sig.id) return;   /* storage refused the write: never reload without the loop guard */
    try { X.toast && X.toast("Updating\u2026"); } catch (e) {}
    try {   /* tvresume.js: back to this channel on start (same keys + 3-min rule as the old app) */
      var P = X.player && X.player();
      if (P && P.live && P.chId) { set("cable_chid", P.chId); set("cable_hb", String(Date.now())); }
    } catch (e) {}
    setTimeout(function () {
      try {
        var tv = D.documentElement.classList.contains("tv");
        /* TVs: drop the #route so tvresume.js decides (Who's watching? rules); other screens keep their route */
        if (tv && location.hash && W.history && history.replaceState) history.replaceState(history.state, "", location.pathname + location.search);
      } catch (e) {}
      location.reload();
    }, 1500);
  }
  function apply(sig) {
    if (busy || !sig || typeof sig !== "object" || !sig.id || typeof sig.id !== "string") return;
    if (!LS || get(SK) === sig.id) return;
    if (sig.until && Date.parse(sig.until) < Date.now()) return;
    if (!devOk(sig.devices)) return;
    if (Date.now() - (+get(SAT) || 0) < 1200000) return;          /* at most one forced reload per 20 min */
    if (Date.now() - T0 < 120000) return;                            /* just opened: the next poll decides */
    var below = +sig.build_below || 0;
    busy = true;
    var dec = below ? Promise.resolve(BUILD < below) : freshPage();
    dec.then(function (yes) {
      if (!yes) { busy = false; if (below) return; set(SK, sig.id); return; }   /* already current: remember the id, never ask again */
      return (below ? freshPage()["catch"](function () {}) : Promise.resolve()).then(function () { go(sig); });
    })["catch"](function () { busy = false; });
  }
  function poll() {
    if (D.hidden || !LS || busy || Date.now() - lastPoll < 60000) return; lastPoll = Date.now();
    try { fetch("tvsignal.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(apply)["catch"](function () {}); } catch (e) {}
  }
  function sched() { setTimeout(function () { poll(); sched(); }, 300000 + Math.floor(Math.random() * 60000)); }
  sched();
  setTimeout(poll, 125000 + Math.floor(Math.random() * 30000));   /* first look ~2 min after start */
  D.addEventListener("visibilitychange", function () { if (!D.hidden) setTimeout(poll, 3000); });
  X.tvSignal = { poll: function () { lastPoll = 0; T0 = 0; poll(); }, apply: function (s) { T0 = 0; apply(s); }, cls: CLS, build: BUILD };   /* tests / debugging */

  /* ------------------------------ 2) TV picture check ------------------------------ */
  var PC = ATV || /[?&]pcheck=1/.test(Q);
  if (!PC) return;
  var URL_ = "https://watch.cable-tv.workers.dev/vw/e", sent = 0, done = {}, run = 0;
  var DV = (function () { var k = get("cable_dv"); if (!k) { k = "d" + Math.random().toString(36).slice(2, 10); set("cable_dv", k); } return k; })();
  var PLAT = CLS === "firetv" ? "Fire TV" : CLS === "googletv" ? "Google TV / Android TV" : CLS === "androidapp" ? "Cable Android app" : "other";
  function snap(v) {
    var q = null, o = { ct: v.currentTime || 0, w: v.videoWidth || 0, h: v.videoHeight || 0, fr: null, dr: null, ab: null };
    try { q = v.getVideoPlaybackQuality && v.getVideoPlaybackQuality(); } catch (e) {}
    if (q) { o.fr = q.totalVideoFrames; o.dr = q.droppedVideoFrames; }
    else if (typeof v.webkitDecodedFrameCount === "number") { o.fr = v.webkitDecodedFrameCount; o.dr = v.webkitDroppedFrameCount || 0; }
    if (typeof v.webkitAudioDecodedByteCount === "number") o.ab = v.webkitAudioDecodedByteCount;
    return o;
  }
  function engine(P, v) {
    if (P.hls) return "hls.js";
    var s = String(v.currentSrc || v.src || "");
    return /\.m3u8(\?|$)/i.test(s) ? "native" : /^blob:/.test(s) ? "mse" : s ? "file" : "none";
  }
  function check(chId) {
    if (sent >= 8 || done[chId]) return;   /* 8 (was 3): the Fire TV decoder fault showed from the 3rd-4th channel on */
    var my = ++run, t0 = Date.now(), a = null, aAt = 0;
    function alive() { var P = X.player && X.player(); return my === run && P && P.live && P.chId === chId && P.v ? P : null; }
    var iv = setInterval(function () {
      var P = alive(); if (!P) { clearInterval(iv); return; }
      if (D.hidden || W.__p5asleep) { a = null; return; }
      var v = P.v;
      if (!a) {   /* start the 10 s window once the clock moves (audio or video is playing) */
        if (!v.paused && v.currentTime > 0 && v.readyState >= 2) { a = snap(v); aAt = Date.now(); }
        else if (Date.now() - t0 > 90000) clearInterval(iv);
        return;
      }
      if (Date.now() - aAt < 10000) return;
      clearInterval(iv);
      var b = snap(v), dct = b.ct - a.ct;
      var aud = dct > 5 && !v.paused && !v.muted && v.volume > 0 && (b.ab == null || b.ab > a.ab) ? 1 : 0;
      var fd = b.fr == null || a.fr == null ? null : b.fr - a.fr;
      var pic = b.w > 0 && b.h > 0 && (fd == null ? (b.fr == null || b.fr > 0) : fd > 0);
      var r = pic ? "picture" : aud ? "sound" : "none";
      done[chId] = 1; sent++;
      var ev = { e: "pc", d: DV, cls: CLS, p: PLAT, b: BUILD, av: APPV, eng: engine(P, v), w: b.w, h: b.h, fr: b.fr, dr: b.dr, fd: fd, dct: Math.round(dct * 10) / 10,
        aud: aud, r: r, c: String(chId).slice(0, 48), flat: D.documentElement.classList.contains("p5-flatvid") ? 1 : 0 };
      X.lastPictureCheck = ev;
      try { fetch(URL_, { method: "POST", cache: "no-store", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(ev) })["catch"](function () {}); } catch (e) {}
    }, 1000);
  }
  W.addEventListener("p5:play", function (e) { var d = e && e.detail; if (d && d.kind === "live" && d.chId) setTimeout(function () { check(d.chId); }, 0); });
})();
