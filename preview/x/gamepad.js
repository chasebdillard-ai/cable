/* Cable Prism: game controllers (2026-12-31; port of gamepad.js). Xbox, PlayStation and Bluetooth pads (W3C Gamepad API):
   D-pad / left stick: move   A (Cross): OK          B (Circle): Back
   X (Square): Live TV guide  Y (Triangle): Home      LB/RB (L1/R1): CH - / CH + (page up / down off the player)
   LT/RT (L2/R2): rewind / fast-forward (CH -/+ on live)   View/Share: show the player info   Menu/Options: Live TV guide
   L3: captions (when available)  R3: last channel        right stick up / down: CH + / CH -
   Keys go through the same paths as the TV remote (P5.rc), with key repeat on held arrows / channel buttons.
   Exposes P5.gamepad. Plain ES5. */
(function () {
  var W = window, D = document, X = W.P5; if (!X || !X.dev || !navigator.getGamepads) return;
  var DEAD = 0.55, DELAY = 360, RATE = 115;
  var REP = { up: 1, down: 1, left: 1, right: 1, chup: 1, chdn: 1, rw: 1, ff: 1 };
  var MAP = ["ok", "back", "guide", "home", "chdn", "chup", "rw", "ff", "info", "guide", "cc", "last", "up", "down", "left", "right"];
  var raf = 0, active = {}, announced = false, pads = 0;
  function fire(a) {
    if (a === "home") { location.hash = "#/"; return; }   /* the router closes the player */
    if (a === "guide") { location.hash = "#/live"; return; }
    if (a === "cc") { if (!X.dev.cmd("cc")) X.toast("Captions aren\u2019t on this program"); return; }
    if (X.rc) X.rc(a);
  }
  function hint(pad) {
    if (announced) return; announced = true;
    var ps = /dualshock|dualsense|playstation|054c/i.test((pad && pad.id) || "");
    X.toast(ps ? "Controller connected \u00b7 \u00d7 OK \u00b7 \u25cb Back \u00b7 \u25a1 Guide \u00b7 \u25b3 Home \u00b7 L1/R1 CH" : "Controller connected \u00b7 A OK \u00b7 B Back \u00b7 X Guide \u00b7 Y Home \u00b7 LB/RB CH");
  }
  function poll(now) {
    var list = navigator.getGamepads ? navigator.getGamepads() : [], has = false, down = {};
    for (var p = 0; p < list.length; p++) {
      var g = list[p]; if (!g || !g.connected) continue; has = true;
      var b = g.buttons || [];
      for (var i = 0; i < MAP.length && i < b.length; i++) { var x = b[i], on = typeof x === "object" ? (x.pressed || x.value > 0.5) : x > 0.5; if (on) down[MAP[i]] = 1; }
      var ax = g.axes || [];
      if (ax.length >= 2) { if (ax[1] < -DEAD) down.up = 1; else if (ax[1] > DEAD) down.down = 1; if (ax[0] < -DEAD) down.left = 1; else if (ax[0] > DEAD) down.right = 1; }
      if (ax.length >= 4) { if (ax[3] < -0.75) down.chup = 1; else if (ax[3] > 0.75) down.chdn = 1; }
    }
    for (var k in down) {
      if (!(k in active)) { fire(k); active[k] = REP[k] ? now + DELAY : Infinity; }
      else if (now >= active[k]) { fire(k); active[k] = now + RATE; }
    }
    for (var a in active) if (!(a in down)) delete active[a];
    raf = has ? W.requestAnimationFrame(poll) : 0;
  }
  function start(pad) { if (pad) hint(pad); if (!raf) raf = W.requestAnimationFrame(poll); }
  W.addEventListener("gamepadconnected", function (e) { pads++; start(e.gamepad); });
  W.addEventListener("gamepaddisconnected", function () {
    var l = navigator.getGamepads ? navigator.getGamepads() : []; for (var i = 0; i < l.length; i++) if (l[i] && l[i].connected) return;
    if (raf) { W.cancelAnimationFrame(raf); raf = 0; } active = {};
  });
  /* controllers already connected before the page loaded (Xbox Edge) */
  setTimeout(function () { var l = navigator.getGamepads ? navigator.getGamepads() : []; for (var i = 0; i < l.length; i++) if (l[i] && l[i].connected) { start(l[i]); break; } }, 800);
  /* 2026-12-31 (Xbox): Edge on Xbox can also send the controller as key presses (GamepadA 195 ... GamepadLeftThumbstickLeft 214, which
     app.js KEYS now understands). While this module reads the same controller through the Gamepad API, drop those key presses so one
     press is never handled twice. */
  W.addEventListener("keydown", function (e) { var k = e.keyCode; if (raf && e.isTrusted && k >= 195 && k <= 218) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  X.gamepad = { fire: fire, map: MAP.slice() };
})();
