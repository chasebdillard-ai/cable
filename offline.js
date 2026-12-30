/* Cable offline / bad Wi-Fi mode (2026-12-21, Chase). Plain ES5.
   The service worker (sw.js) already keeps the app, the lineup (data/*.json, versioned) and logos cached, so the Guide,
   On Demand listings and Home open with no connection. This file handles the moment the connection drops or comes back:
   - "offline" (or 3 failed connection probes while a channel shows snow): a slim banner says you're offline, the Guide
     still works, and live TV comes back on its own.
   - "online" again (or the probe succeeds): the banner goes and the channel you were on is retuned (CABLE.wake()) if its
     picture isn't playing, so nobody has to press anything.
   - Weak connection (navigator.connection effectiveType 2g/slow-2g or downlink < 1 Mbps): a one-time hint that Data Saver
     can help, shown at most once a day. */
(function (W, D) {
  "use strict";
  var bar = null, off = false, fails = 0, probeT = null;
  function el() {
    if (bar) return bar;
    bar = D.createElement("div");
    bar.id = "cx-offline";
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-live", "polite");
    bar.style.cssText = "position:fixed;left:50%;top:1.2rem;transform:translateX(-50%);-webkit-transform:translateX(-50%);z-index:2147483000;" +
      "background:rgba(14,18,40,.96);color:#fff;border:1px solid rgba(120,130,255,.55);border-radius:999px;padding:.55em 1.2em;" +
      "font:600 15px/1.3 Nunito,Helvetica,Arial,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45);max-width:90%;text-align:center;display:none";
    (D.body || D.documentElement).appendChild(bar);
    return bar;
  }
  function show(msg) { var b = el(); b.textContent = msg; b.style.display = "block"; }
  function hide() { if (bar) bar.style.display = "none"; }
  function picOK() {
    var v = D.getElementById("hls");
    if (v && !v.hidden && !v.paused && v.readyState >= 2) return true;
    var s = D.getElementById("snow");
    return !(s && !s.hidden);
  }
  function goOffline() {
    if (off) return;
    off = true;
    show("You're offline. The Guide still works, and live TV comes back on its own.");
    probe();
  }
  function goOnline() {
    clearTimeout(probeT);
    fails = 0;
    if (!off) return;
    off = false;
    show("Back online. Reconnecting\u2026");
    setTimeout(function () {
      try { if (W.CABLE && W.CABLE.wake && !picOK()) W.CABLE.wake(); } catch (e) {}
      setTimeout(hide, 2500);
    }, 800);
  }
  /* a tiny same-origin request that the service worker never answers from cache (unversioned, no-store) */
  function probe() {
    clearTimeout(probeT);
    var x;
    try {
      x = new XMLHttpRequest();
      x.open("GET", "ping.txt?p=" + Date.now(), true);
      x.timeout = 6000;
      x.onload = function () { if (x.status > 0 && x.status < 500) goOnline(); else again(); };
      x.onerror = x.ontimeout = again;
      x.send();
    } catch (e) { again(); }
  }
  function again() {
    fails++;
    if (fails >= 3) goOffline();
    probeT = setTimeout(probe, off ? 8000 : 5000);
  }
  W.addEventListener("offline", goOffline);
  W.addEventListener("online", goOnline);
  if (navigator.onLine === false) goOffline();
  /* snow on screen for 20 s: check whether the connection itself is gone */
  setInterval(function () {
    if (off) return;
    var s = D.getElementById("snow");
    if (s && !s.hidden && W.CABLE) { fails = 0; probe(); }
  }, 20000);
  /* weak-connection hint, once a day */
  try {
    var c = navigator.connection, day = new Date().toISOString().slice(0, 10);
    if (c && (/(^|-)2g$/.test(c.effectiveType || "") || (c.downlink && c.downlink < 1)) && localStorage.getItem("cable_weakhint") !== day) {
      localStorage.setItem("cable_weakhint", day);
      setTimeout(function () {
        show("Slow connection. Turn on Data Saver in Settings for smoother live TV.");
        setTimeout(function () { if (!off) hide(); }, 8000);
      }, 6000);
    }
  } catch (e) {}
})(window, document);
