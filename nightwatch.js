/* Cable "fall asleep watching" (Dec 15 2026, Chase).
   - Keeps the screen awake while a channel or On Demand title is playing (Screen Wake Lock, where the browser has it).
   - If a scheduled channel sits on snow for 90 s (not asleep, not a live HLS feed), it re-tunes the same channel
     so it keeps playing overnight instead of stopping. At most once every 2 minutes.
   ES5 only. Never touches the sleep timer: if the viewer set one, it still turns the picture off. */
(function () {
  var W = window, D = document, wl = null, pend = false, snowSince = 0, lastFix = 0;
  function S() { return W.CABLE && W.CABLE.S; }
  function playing() { var s = S(); return !!(s && s.started && !s.asleep); }
  function want() { return playing() && D.visibilityState === "visible"; }
  function lock() {
    try {
      if (want()) {
        if (!wl && !pend && navigator.wakeLock) {
          pend = true;
          navigator.wakeLock.request("screen").then(function (l) { pend = false; wl = l; l.addEventListener("release", function () { wl = null; }); }, function () { pend = false; });
        }
      } else if (wl) { var l = wl; wl = null; l.release().catch(function () {}); }
    } catch (e) { pend = false; }
  }
  function snowCheck() {
    try {
      var s = S(), sn = D.getElementById("snow"), C = W.CABLE;
      if (!s || !playing() || s.vod || !sn || sn.hidden) { snowSince = 0; return; }
      var ch = C.CH && C.CH[s.ch]; if (ch && ch.hls && ch.hls.length) { snowSince = 0; return; }
      var t = Date.now(); if (!snowSince) { snowSince = t; return; }
      if (t - snowSince > 9e4 && t - lastFix > 12e4 && C.wake) { lastFix = t; snowSince = 0; s.override = null; C.wake(); }
    } catch (e) {}
  }
  D.addEventListener("visibilitychange", lock);
  setInterval(function () { lock(); snowCheck(); }, 5000);
})();
