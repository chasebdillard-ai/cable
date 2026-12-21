/* Cable On Demand viewership counter (2026-12-21, Chase). Plain ES5. Counts every program in the On Demand library.
   - While an On Demand program plays (CABLE.S.vod), this device adds up the seconds actually watched (page visible, video
     not paused). After 60 s it counts one VIEW for that program (once per program per device every 6 h), and when the
     program changes / the page is hidden / every 10 min it reports the minutes watched.
   - Reports go to the private ntfy.sh topic below as tiny JSON lines {k:"v"|"m", i:catalog index, id, t:title, n:minutes,
     d:device class}. Nothing personal: no account, no IP lookups.
   - .github/workflows/od-stats.yml runs every hour: scripts/od_stats.py pulls the new lines from the topic and adds them to
     od-stats.json in the repo (running totals per program: views, minutes, last watched, devices). odstats.html is the
     private dashboard that reads od-stats.json. */
(function (W, D) {
  "use strict";
  var TOPIC = "cable-odv-3hn8w2qz6t", URL = "https://ntfy.sh/" + TOPIC;
  var cur = null, secs = 0, sentSecs = 0, viewed = false, lastTick = 0;
  function S() { try { return W.CABLE && W.CABLE.S; } catch (e) { return null; } }
  function dev() {
    var u = navigator.userAgent || "";
    return /Tizen|Web0S|webOS|AFT|CrKey|GoogleTV|Android TV|BRAVIA|Roku|SMART-TV|SmartTV/.test(u) || /\btv\b/.test(D.documentElement.className) ? "tv" :
      /iPhone|Android.*Mobile/.test(u) ? "phone" : /iPad|Android/.test(u) ? "tablet" : "computer";
  }
  function title(i) { try { var r = W.CABLE.G(i); return r && r[1] ? String(r[1]).slice(0, 140) : ""; } catch (e) { return ""; } }
  function send(o) {
    try {
      o.d = dev();
      var x = new XMLHttpRequest();
      x.open("POST", URL, true);
      x.send(JSON.stringify(o));
    } catch (e) {}
  }
  function beacon(o) {
    o.d = dev();
    try { if (navigator.sendBeacon && navigator.sendBeacon(URL, JSON.stringify(o))) return; } catch (e) {}
    send(o);
  }
  function seenKey(id) { return "cable_odv_" + String(id).slice(-60); }
  function flush(useBeacon) {
    if (!cur) return;
    var m = Math.round((secs - sentSecs) / 60 * 10) / 10;
    if (m >= 0.5) { (useBeacon ? beacon : send)({ k: "m", i: cur.i, id: cur.id, t: cur.t, n: m }); sentSecs = secs; }
  }
  function playing() {
    if (D.hidden) return false;
    var s = S(); if (!s || !s.vod || s.asleep) return false;
    var v = D.getElementById("hls");
    if (v && !v.hidden && v.src) return !v.paused && v.readyState >= 2;
    return true; /* YouTube / other player: the app is showing the program */
  }
  function tick() {
    var now = Date.now(), dt = lastTick ? Math.min(10, (now - lastTick) / 1000) : 0; lastTick = now;
    var s = S(), vod = s && s.vod;
    var id = vod && vod.id && typeof vod.i === "number" && vod.i >= 0 ? vod.id : null;
    if (!cur || !id || cur.id !== id) {
      flush(false);
      cur = id ? { id: id, i: vod.i, t: title(vod.i) } : null; secs = 0; sentSecs = 0; viewed = false;
    }
    if (!cur || !playing()) return;
    secs += dt;
    if (!viewed && secs >= 60) {
      viewed = true;
      var k = seenKey(cur.id), last = 0;
      try { last = +localStorage.getItem(k) || 0; } catch (e) {}
      if (Date.now() - last > 6 * 3600 * 1000) {
        try { localStorage.setItem(k, String(Date.now())); } catch (e) {}
        send({ k: "v", i: cur.i, id: cur.id, t: cur.t });
      }
    }
    if (secs - sentSecs >= 600) flush(false);
  }
  setInterval(tick, 5000);
  D.addEventListener("visibilitychange", function () { if (D.hidden) flush(true); });
  W.addEventListener("pagehide", function () { flush(true); });
})(window, document);
