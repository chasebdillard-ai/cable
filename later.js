/* Cable faster start (Dec 18 2026, Chase: "better performance on every device").
   index.html now loads only what the first picture needs (app.js, TV search, game pads, themes, Data Saver, the
   self-healing lineup, Background Audio, Cable Guide 404, kids/profiles/intro ...). Everything else is listed as
   <script type="text/x-cable-later" data-src="file.js?v=hash"> and loaded here, in the same order, once the first
   picture is on screen (or 3 s after Cable started, whichever comes first; 15 s after the page loaded if Cable never
   starts; at once with ?later=0). Scripts load in parallel but run in list order (async=false), exactly as the old
   deferred tags did. Every one of them already waits for window.CABLE / checks document.readyState, so running after
   start is safe; their Settings rows and remote buttons appear as soon as they load.
   The service worker and the auto-update check still see these files (they match src="...?v=").
   Plain ES5 (old Fire TV / TV WebViews). */
(function (W, D) {
  "use strict";
  if (W.CABLE_LATER) return;
  var L = W.CABLE_LATER = { list: [], loaded: false, at: 0, why: "", load: go };
  var tags = [].slice.call(D.querySelectorAll('script[type="text/x-cable-later"][data-src]'));
  L.list = tags.map(function (t) { return t.getAttribute("data-src"); });

  function go(why) {
    if (L.loaded) return; L.loaded = true; L.at = Date.now(); L.why = why || "";
    var head = D.head || D.documentElement;
    L.list.forEach(function (src) {
      try {
        var s = D.createElement("script");
        s.src = src; s.async = false; s.setAttribute("data-later", "1");
        head.appendChild(s);
      } catch (e) {}
    });
  }
  if (!L.list.length) { L.loaded = true; return; }
  if (/[?&]later=0/.test(location.search)) { go("param"); return; }

  var t0 = Date.now(), startAt = 0, picAt = 0;
  function idle(fn) { if (W.requestIdleCallback) W.requestIdleCallback(fn, { timeout: 1200 }); else setTimeout(fn, 1); }
  function picture(S) {
    if (S.picOK) return true;
    var v = D.getElementById("hls");
    if (v && !v.hidden && !v.paused && v.readyState >= 2) return true;
    return false;
  }
  var iv = setInterval(function () {
    if (L.loaded) { clearInterval(iv); return; }
    var C = W.CABLE, S = C && C.S, n = Date.now();
    if (S && S.started) {
      if (!startAt) startAt = n;
      if (!picAt && picture(S)) picAt = n;
      if (picAt && n - picAt >= 500) { clearInterval(iv); idle(function () { go("picture"); }); return; }
      if (n - startAt >= 3000) { clearInterval(iv); idle(function () { go("started+3s"); }); return; }
    } else if (n - t0 >= 15000) { clearInterval(iv); go("timeout"); }
  }, 250);
})(window, document);
