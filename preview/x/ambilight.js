/* Cable Prism: Cinema Ambilight (2026-12-31). Port of ambilight.js: a 4-zone glow around the picture that follows the
   picture's edge colors (sampled 9x a second on a 16x9 canvas, smoothed), falling back to the channel's brand colors
   (guide sty) when the picture can't be read (cross-origin video). On screens wider than 760 px the picture is inset
   with rounded corners so the glow shows around it. cable_ambi = "1" | "0" (same key as the old app). Free.
   Shortcut: A (keyboard). */
(function () {
  var W = window, D = document, H = D.documentElement, X = W.P5; if (!X || !X.px) return;
  var KEY = "cable_ambi", on = false, layer = null, cv = null, ctx = null, loop = 0, tainted = null, phase = 0;
  var cur = [[220, 48, 68], [48, 128, 240], [180, 48, 220], [40, 180, 210]];
  try { on = X.LS.getItem(KEY) === "1"; } catch (e) {}
  function hex(h) { if (!h || typeof h !== "string") return [229, 57, 53]; h = h.replace("#", "").trim(); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; if (h.length !== 6) return [229, 57, 53]; var n = parseInt(h, 16); return isNaN(n) ? [229, 57, 53] : [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function boost(r, g, b) { var mx = Math.max(r, g, b); if (mx < 28) return [28, 36, 62]; var avg = (r + g + b) / 3, s = 1.45; r = Math.min(255, Math.max(0, avg + (r - avg) * s)); g = Math.min(255, Math.max(0, avg + (g - avg) * s)); b = Math.min(255, Math.max(0, avg + (b - avg) * s)); var l = mx < 110 ? 110 / Math.max(1, mx) : 1; return [Math.min(255, Math.round(r * l)), Math.min(255, Math.round(g * l)), Math.min(255, Math.round(b * l))]; }
  function brand() {
    var P = X.player(), c = P && P.live && X.S.chById[P.chId];
    var c1 = hex(c && c.sty && c.sty[1] ? c.sty[1] : "#FF2E7E"), c0 = hex(c && c.sty && c.sty[0] ? c.sty[0] : "#7B4DFF");
    var b1 = boost(c1[0], c1[1], c1[2]), b2 = boost(Math.round(c0[0] * .55 + c1[2] * .45), Math.round(c0[1] * .55 + c1[0] * .35 + 40), Math.round(c0[2] * .55 + c1[1] * .45 + 75));
    phase += .08; var s = .85 + .15 * Math.sin(phase), s2 = .85 + .15 * Math.cos(phase * .7);
    function m(a, k) { return [Math.round(a[0] * k), Math.round(a[1] * k), Math.round(a[2] * k)]; }
    return [m(b1, s), m(b2, s2), m(b2, s), m(b1, s2)];
  }
  function sample(v) {
    if (!v || v.paused || v.readyState < 2 || !v.videoWidth || !ctx) return null;
    if (H.classList.contains("p5-flatvid")) return null;   /* Android TV hardware video: reading frames back is black at best; use the channel colors */
    var k = v.currentSrc || v.src || "mse"; if (tainted === k) return null;
    try {
      ctx.drawImage(v, 0, 0, 16, 9); var d = ctx.getImageData(0, 0, 16, 9).data, z = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
      for (var y = 0; y < 9; y++) for (var x = 0; x < 16; x++) { if (!(x < 3 || x >= 13 || y < 2 || y >= 7)) continue; var q = (y < 5 ? 0 : 2) + (x < 8 ? 0 : 1), i = (y * 16 + x) * 4; z[q][0] += d[i]; z[q][1] += d[i + 1]; z[q][2] += d[i + 2]; z[q][3]++; }
      return z.map(function (a) { var n = Math.max(1, a[3]); return boost(a[0] / n, a[1] / n, a[2] / n); });
    } catch (e) { tainted = k; return null; }
  }
  function ensure() {
    var P = X.player(); if (!P) return null;
    if (layer && layer.parentNode === P.el) return layer;
    layer = D.createElement("div"); layer.className = "ambi5"; layer.setAttribute("aria-hidden", "true");
    P.el.insertBefore(layer, P.el.firstChild);
    if (!cv) { cv = D.createElement("canvas"); cv.width = 16; cv.height = 9; try { ctx = cv.getContext("2d", { willReadFrequently: true }); } catch (e) { ctx = null; } }
    return layer;
  }
  function step() {
    if (!on || D.visibilityState === "hidden") return;
    var P = X.player(); if (!P) return; var el = ensure(); if (!el) return;
    var t = sample(P.v) || brand();
    for (var i = 0; i < 4; i++) for (var c = 0; c < 3; c++) cur[i][c] = Math.round(cur[i][c] + (t[i][c] - cur[i][c]) * .16);
    var n = ["tl", "tr", "bl", "br"]; for (var j = 0; j < 4; j++) el.style.setProperty("--ambi-" + n[j], "rgb(" + cur[j].join(",") + ")");
  }
  function set(v, quiet) {
    on = !!v; try { X.LS.setItem(KEY, on ? "1" : "0"); } catch (e) {}
    H.classList.toggle("ambi5-on", on);
    if (on) { tainted = null; step(); if (!loop) loop = setInterval(step, 110); } else if (loop) { clearInterval(loop); loop = 0; }
    X.px.paint(); if (!quiet) X.toast(on ? "Cinema Ambilight ON" : "Cinema Ambilight OFF");
  }
  W.addEventListener("p5:play", function () { tainted = null; if (on) setTimeout(step, 0); });
  W.addEventListener("p5:prog", function () { tainted = null; });
  D.addEventListener("keydown", function (e) { if (e.keyCode !== 65 || e.ctrlKey || e.metaKey || e.altKey || !X.player()) return; var a = D.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return; set(!on); });
  set(on, true);
  X.px.addAct({ id: "ambi", order: 58, label: "Cinema Ambilight", sub: "Glow around the picture in its own colors", stay: true, value: function () { return on ? "On" : "Off"; }, run: function () { set(!on); } });
  X.settings.push({ id: "ambi", title: "Picture", order: 31, rows: function () { return [{ label: "Cinema Ambilight", sub: "A glow around the picture that follows its colors.", value: on ? "On" : "Off", id: "set-ambi", act: function () { set(!on); X.renderSettings(); } }]; } });
  X.AMBI = { set: set, on: function () { return on; } };
})();
