/* Cable Cinema Ambilight Glow (Feature #10):
   Real-time 4-zone edge color sampler & theater backlight halo around the live TV stage.
   Samples live <video id="hls"> frames at 10fps on a tiny 16x9 canvas with smooth color interpolation,
   and falls back gracefully to channel brand palette lighting on CORS-tainted, YouTube, Radio & WeatherSTAR channels.
   Trigger: Ambilight button in remote bar, Settings, Voice ("Turn on Ambilight"), or press A. */
(function (W, D) {
  "use strict";

  var KEY = "cable_ambi";
  var enabled = false;
  try { enabled = localStorage.getItem(KEY) === "1"; } catch (e) {}

  var layer = null;
  var cv = null, ctx = null;
  var loopTimer = null;
  var taintedSrc = null;
  var phase = 0;

  var cur = [
    [220, 48, 68],
    [48, 128, 240],
    [180, 48, 220],
    [40, 180, 210]
  ];

  function toast(msg, ms) {
    var el = D.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, ms || 2200);
  }

  function hexToRgb(h) {
    if (!h || typeof h !== "string") return [229, 57, 53];
    h = h.replace("#", "").trim();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return [229, 57, 53];
    var n = parseInt(h, 16);
    if (isNaN(n)) return [229, 57, 53];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function boostRgb(r, g, b) {
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var avg = (r + g + b) / 3;
    if (max < 28) return [28, 36, 62];
    // Gentle saturation + luminance lift so dark scenes stay rich instead of muddy
    var sat = 1.45;
    r = Math.min(255, Math.max(0, avg + (r - avg) * sat));
    g = Math.min(255, Math.max(0, avg + (g - avg) * sat));
    b = Math.min(255, Math.max(0, avg + (b - avg) * sat));
    var lift = max < 110 ? 110 / Math.max(1, max) : 1;
    return [
      Math.min(255, Math.round(r * lift)),
      Math.min(255, Math.round(g * lift)),
      Math.min(255, Math.round(b * lift))
    ];
  }

  function ensureLayer() {
    if (layer) return layer;
    var tv = D.getElementById("tv");
    if (!tv) return null;
    var el = D.createElement("div");
    el.id = "cable-ambi";
    el.setAttribute("aria-hidden", "true");
    tv.insertBefore(el, tv.firstChild);
    layer = el;
    cv = D.createElement("canvas");
    cv.width = 16;
    cv.height = 9;
    ctx = cv.getContext("2d", { willReadFrequently: true });
    return el;
  }

  function brandTargets() {
    var C = W.CABLE;
    var ch = C && C.CH && C.S ? C.CH[C.S.ch] : null;
    var c1 = hexToRgb(ch && ch.sty && ch.sty[1] ? ch.sty[1] : "#e53935");
    var c0 = hexToRgb(ch && ch.sty && ch.sty[0] ? ch.sty[0] : "#1d4ed8");
    // Ensure secondary color has lively luminance
    var b1 = boostRgb(c1[0], c1[1], c1[2]);
    var b2 = boostRgb(
      Math.round(c0[0] * 0.55 + c1[2] * 0.45),
      Math.round(c0[1] * 0.55 + c1[0] * 0.35 + 40),
      Math.round(c0[2] * 0.55 + c1[1] * 0.45 + 75)
    );
    phase += 0.08;
    var s = 0.85 + 0.15 * Math.sin(phase);
    var s2 = 0.85 + 0.15 * Math.cos(phase * 0.7);
    return [
      [Math.round(b1[0] * s), Math.round(b1[1] * s), Math.round(b1[2] * s)],
      [Math.round(b2[0] * s2), Math.round(b2[1] * s2), Math.round(b2[2] * s2)],
      [Math.round(b2[0] * s), Math.round(b2[1] * s), Math.round(b2[2] * s)],
      [Math.round(b1[0] * s2), Math.round(b1[1] * s2), Math.round(b1[2] * s2)]
    ];
  }

  function sampleVideo() {
    var v = D.getElementById("hls");
    if (!v || v.hidden || v.paused || v.readyState < 2 || !v.videoWidth || !ctx) return null;
    var srcKey = v.currentSrc || v.src || "hls";
    if (taintedSrc === srcKey) return null;
    try {
      ctx.drawImage(v, 0, 0, 16, 9);
      var data = ctx.getImageData(0, 0, 16, 9).data;
      var zones = [
        [0, 0, 0, 0], // TL
        [0, 0, 0, 0], // TR
        [0, 0, 0, 0], // BL
        [0, 0, 0, 0]  // BR
      ];
      for (var y = 0; y < 9; y++) {
        for (var x = 0; x < 16; x++) {
          var isEdge = (x < 3 || x >= 13 || y < 2 || y >= 7);
          if (!isEdge) continue;
          var z = (y < 5 ? 0 : 2) + (x < 8 ? 0 : 1);
          var idx = (y * 16 + x) * 4;
          zones[z][0] += data[idx];
          zones[z][1] += data[idx + 1];
          zones[z][2] += data[idx + 2];
          zones[z][3] += 1;
        }
      }
      return zones.map(function (z) {
        var n = Math.max(1, z[3]);
        return boostRgb(z[0] / n, z[1] / n, z[2] / n);
      });
    } catch (e) {
      taintedSrc = srcKey;
      return null;
    }
  }

  function step() {
    if (!enabled || D.visibilityState === "hidden") return;
    var el = ensureLayer();
    if (!el) return;
    var targets = sampleVideo() || brandTargets();
    var alpha = 0.16;
    for (var i = 0; i < 4; i++) {
      for (var c = 0; c < 3; c++) {
        cur[i][c] = Math.round(cur[i][c] + (targets[i][c] - cur[i][c]) * alpha);
      }
    }
    el.style.setProperty("--ambi-tl", "rgb(" + cur[0].join(",") + ")");
    el.style.setProperty("--ambi-tr", "rgb(" + cur[1].join(",") + ")");
    el.style.setProperty("--ambi-bl", "rgb(" + cur[2].join(",") + ")");
    el.style.setProperty("--ambi-br", "rgb(" + cur[3].join(",") + ")");
  }

  function updateUI() {
    D.documentElement.classList.toggle("ambi-on", enabled);
    var btns = D.querySelectorAll('[data-r="ambi"]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("on", enabled);
      btns[i].setAttribute("aria-pressed", enabled ? "true" : "false");
      var sp = btns[i].querySelector("span");
      if (sp) sp.textContent = enabled ? "Ambilight ON" : "Ambilight";
    }
    var row = D.getElementById("cable-ambi-setting");
    if (row) {
      var sv = row.querySelector(".sv");
      if (sv) sv.textContent = enabled ? "ON" : "OFF";
    }
  }

  function set(on, quiet) {
    enabled = !!on;
    try { localStorage.setItem(KEY, enabled ? "1" : "0"); } catch (e) {}
    if (enabled) {
      ensureLayer();
      taintedSrc = null;
      step();
      if (!loopTimer) loopTimer = setInterval(step, 110);
    } else if (loopTimer) {
      clearInterval(loopTimer);
      loopTimer = null;
    }
    updateUI();
    if (!quiet) toast(enabled ? "Cinema Ambilight ON" : "Cinema Ambilight OFF", 2000);
  }

  function toggle() { set(!enabled, false); }

  function injectSettingsRow() {
    var sec = D.getElementById("settings");
    if (!sec || D.getElementById("cable-ambi-setting")) return;
    var target = D.getElementById("cable-bgaudio-setting") || sec.querySelector('[data-set="cc"]') || sec.querySelector("[data-set]");
    if (!target || !target.parentNode) return;
    var btn = D.createElement("button");
    btn.type = "button";
    btn.id = "cable-ambi-setting";
    btn.className = target.className || "srow";
    btn.innerHTML = '<span class="sk">Cinema Ambilight Glow</span><span class="sv">' + (enabled ? "ON" : "OFF") + '</span>';
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      toggle();
    });
    target.parentNode.insertBefore(btn, target.nextSibling);
  }

  function boot() {
    D.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest && ev.target.closest('[data-r="ambi"]');
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      toggle();
    }, true);

    W.addEventListener("keydown", function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var tag = (ev.target && ev.target.tagName) || "";
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      if (W.CableVoice && W.CableVoice.isOpen && W.CableVoice.isOpen()) return;
      if (ev.key === "a" || ev.key === "A") {
        if (W.CABLE && W.CABLE.S && W.CABLE.S.started) {
          ev.preventDefault();
          toggle();
        }
      }
    }, true);

    setInterval(injectSettingsRow, 2000);
    injectSettingsRow();
    if (enabled) set(true, true);
    else updateUI();
  }

  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot);
  else boot();

  W.CableAmbilight = {
    set: set,
    toggle: toggle,
    isOn: function () { return enabled; }
  };
})(window, document);
