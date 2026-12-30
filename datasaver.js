/* Cable Data Saver (2026-12-15). Free for everyone.
   Settings row "Data Saver": Auto (default) / On / Off, saved per device in cable_ds.
   Auto = on when the browser reports a cellular / Save-Data / 2g-3g / under-3-Mbps connection.
   While active:
     - live HLS played through hls.js (CABLE.hlsI()) is capped to <=480p via autoLevelCapping
       (hls.js public API, set after the manifest is parsed; the app's own cap is restored when it turns off);
     - MP4 files use a lighter copy from lite.json {"alt":{originalURL: lighterURL}} when one is listed
       (instance-level src hook on the #hls video only, installed only if the map has entries).
   No app.js changes. Never blocks or delays playback: every step is try/catch and falls back to the normal source.
   Plain ES5 for old TV browsers. */
(function (W, D) {
  "use strict";
  if (W.CABLE_DS) return;
  var KEY = "cable_ds", MAXH = 480, MAXBR = 1600000;
  var map = null, mapLoading = false, lastH = null, hooked = false;

  function rd(k, d) { try { return W.CX ? CX.read(k, d) : (JSON.parse(localStorage.getItem(k) || "null") || d); } catch (e) { return d; } }
  function wr(k, v) { try { if (W.CX) CX.write(k, v); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function mode() { var m = rd(KEY, "auto"); return m === "on" || m === "off" ? m : "auto"; }
  function conn() { var n = W.navigator || {}; return n.connection || n.mozConnection || n.webkitConnection || null; }
  // Why Auto would switch on, or "" when the connection looks fine / unknown.
  function autoWhy() {
    var c = conn(); if (!c) return "";
    try {
      if (c.saveData) return "Save-Data";
      if (c.type === "cellular") return "cellular";
      var et = String(c.effectiveType || "");
      if (et === "slow-2g" || et === "2g" || et === "3g") return et;
      if (typeof c.downlink === "number" && c.downlink > 0 && c.downlink < 3) return c.downlink + " Mbps";
    } catch (e) {}
    return "";
  }
  function active() { var m = mode(); return m === "on" ? true : m === "off" ? false : !!autoWhy(); }

  /* ---------- HLS (hls.js) ---------- */
  function capIndex(levels) {
    var best = -1, bh = -1, bb = -1, i, L, anyH = false;
    for (i = 0; i < levels.length; i++) if (levels[i] && levels[i].height) { anyH = true; break; }
    for (i = 0; i < levels.length; i++) {
      L = levels[i] || {};
      if (anyH) {
        if (!L.height || L.height > MAXH) continue;
        if (L.height > bh || (L.height === bh && (L.bitrate || 0) > bb)) { best = i; bh = L.height; bb = L.bitrate || 0; }
      } else if (L.bitrate && L.bitrate <= MAXBR && L.bitrate > bb) { best = i; bb = L.bitrate; }
    }
    return best;
  }
  function applyTo(h) {
    if (!h) return;
    try {
      var lv = h.levels || [];
      if (!lv.length) return;
      if (active()) {
        var i = capIndex(lv);
        if (i < 0) return; // nothing at or under 480p: leave the stream alone
        if (!h.__dsOn) { h.__dsPrev = h.autoLevelCapping; h.__dsOn = 1; }
        var prev = h.__dsPrev, cap = (prev != null && prev >= 0 && prev < i) ? prev : i;
        if (h.autoLevelCapping !== cap) h.autoLevelCapping = cap;
      } else if (h.__dsOn) {
        h.__dsOn = 0;
        h.autoLevelCapping = h.__dsPrev == null ? -1 : h.__dsPrev;
      }
    } catch (e) {}
  }
  function watchH(h) {
    if (!h || h.__dsW) return;
    h.__dsW = 1;
    try {
      var E = W.Hls && W.Hls.Events;
      if (E && h.on) {
        // Registered after the app's own MANIFEST_PARSED handler, so our cap is applied last.
        h.on(E.MANIFEST_PARSED, function () { applyTo(h); });
        if (E.LEVELS_UPDATED) h.on(E.LEVELS_UPDATED, function () { applyTo(h); });
      }
    } catch (e) {}
    applyTo(h);
  }
  function curH() { try { var C = W.CABLE; return C && C.hlsI ? C.hlsI() : null; } catch (e) { return null; } }
  function tick() {
    var h = curH();
    if (h && h !== lastH) { lastH = h; watchH(h); }
    else if (h) applyTo(h);
    if (active()) loadMap();
  }

  /* ---------- MP4 lighter copies ---------- */
  function alt(u) {
    try {
      if (!u || !map || !active()) return u;
      var s = String(u), k = s.indexOf("#"), base = k < 0 ? s : s.slice(0, k), frag = k < 0 ? "" : s.slice(k);
      var a = map[base];
      return a ? a + frag : u;
    } catch (e) { return u; }
  }
  function hookVideo() {
    if (hooked) return;
    var v = D.getElementById("hls"); if (!v) return;
    try {
      var P = W.HTMLMediaElement && HTMLMediaElement.prototype, d = P && Object.getOwnPropertyDescriptor(P, "src");
      if (!d || !d.set || !d.get || !d.configurable) return;
      Object.defineProperty(v, "src", { configurable: true, enumerable: true,
        get: function () { return d.get.call(this); },
        set: function (u) { var a = u; try { if (/\.mp4(\?|#|$)/i.test(String(u))) a = alt(u); } catch (e) { a = u; } d.set.call(this, a); } });
      hooked = true;
    } catch (e) {}
  }
  function loadMap() {
    if (map || mapLoading || !W.fetch) return;
    mapLoading = true;
    fetch("lite.json?d=" + Math.floor(Date.now() / 864e5)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      var m = j && j.alt, n = 0, k;
      if (m) for (k in m) if (Object.prototype.hasOwnProperty.call(m, k)) n++;
      map = n ? m : {};
      if (n) hookVideo();
    }).catch(function () { mapLoading = false; });
  }

  /* ---------- Settings ---------- */
  function label() {
    var m = mode(), why = autoWhy();
    if (m === "on") return "On \u00b7 480p max";
    if (m === "off") return "Off";
    return why ? "Auto \u00b7 on now (" + why + ")" : "Auto \u00b7 off now";
  }
  function setMode(m) {
    wr(KEY, m === "auto" ? null : m);
    tick();
    try { W.dispatchEvent(new Event("cable-datasaver")); } catch (e) {}
  }
  if (W.CX) {
    CX.row(function () { return ["datasaver", "Data Saver", label()]; });
    CX.act("datasaver", function (dir) {
      var order = ["auto", "on", "off"], i = order.indexOf(mode());
      var n = order[(i + (dir < 0 ? order.length - 1 : 1)) % order.length];
      setMode(n);
      CX.toast(n === "on" ? "Data Saver on \u2013 video capped at 480p where the stream allows" :
        n === "off" ? "Data Saver off \u2013 full quality" :
        "Data Saver: Auto \u2013 " + (autoWhy() ? "on for this connection" : "off on this connection"), 3200);
      CX.settingsRe("datasaver");
    });
  }

  var c = conn();
  try { if (c && c.addEventListener) c.addEventListener("change", tick); } catch (e) {}
  setInterval(tick, 1000);
  tick();

  W.CABLE_DS = { active: active, mode: mode, set: setMode, alt: alt, why: autoWhy, cap: capIndex, apply: applyTo };
})(window, document);
