/* Cable Gamepad / Console Controller Support (Xbox, PlayStation, Bluetooth controllers)
   Maps standard W3C Gamepad buttons & sticks directly to Cable's TV remote keyboard actions:
   D-Pad / Left Stick: Navigate  |  A (Cross): OK / Play  |  B (Circle): Back
   X (Square): Guide             |  Y (Triangle): Home    |  LB/RB (L1/R1): CH -/+
   LT/RT (L2/R2): RW/FF or CH    |  View/Share: Info      |  Menu/Options: Channels
   L3: Captions                  |  R3: Last channel      |  Right Stick Y: CH +/- */
(function () {
  "use strict";
  if (typeof navigator === "undefined" || !navigator.getGamepads) return;

  var D = document, W = window;
  var DEAD = 0.55;
  var REPEAT_DELAY = 360;
  var REPEAT_RATE = 115;
  var REPEATABLE = {
    ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1,
    ChannelUp: 1, ChannelDown: 1, MediaRewind: 1, MediaFastForward: 1
  };
  var BTN_MAP = [
    ["Enter", 13],            // 0: A / Cross -> OK
    ["Escape", 27],           // 1: B / Circle -> Back
    ["g", 71],                // 2: X / Square -> Program Guide
    ["h", 72],                // 3: Y / Triangle -> Home
    ["ChannelDown", 428],     // 4: LB / L1 -> CH - / Page Down
    ["ChannelUp", 427],       // 5: RB / R1 -> CH + / Page Up
    ["MediaRewind", 412],     // 6: LT / L2 -> RW 30s / CH -
    ["MediaFastForward", 417],// 7: RT / R2 -> FF 30s / CH +
    ["i", 73],                // 8: View / Select -> Info banner
    ["m", 77],                // 9: Menu / Start -> Channel list (Mini Guide)
    ["c", 67],                // 10: L3 -> Closed Captions
    ["l", 76],                // 11: R3 -> Last channel
    ["ArrowUp", 38],          // 12: D-pad Up
    ["ArrowDown", 40],        // 13: D-pad Down
    ["ArrowLeft", 37],        // 14: D-pad Left
    ["ArrowRight", 39]        // 15: D-pad Right
  ];

  var raf = 0;
  var active = Object.create(null); // key -> nextFireTimestamp
  var announced = false;

  function fireKey(key, code) {
    // If on the splash screen and A / Enter is pressed, click #pwbtn directly for reliable media activation
    var pw = D.getElementById("power");
    if (pw && !pw.hidden && (key === "Enter" || key === " ")) {
      var btn = D.getElementById("pwbtn");
      if (btn && !btn.disabled) { btn.click(); return; }
    }
    var ev;
    try {
      ev = new KeyboardEvent("keydown", { key: key, keyCode: code, which: code, bubbles: true, cancelable: true });
    } catch (e) {
      ev = D.createEvent("Event");
      ev.initEvent("keydown", true, true);
      ev.key = key;
    }
    try { Object.defineProperty(ev, "keyCode", { get: function () { return code; } }); } catch (e) {}
    try { Object.defineProperty(ev, "which", { get: function () { return code; } }); } catch (e) {}
    D.dispatchEvent(ev);
  }

  function showHint(pad) {
    if (announced) return;
    announced = true;
    var isPS = /dualshock|dualsense|playstation|054c/i.test((pad && pad.id) || "");
    var msg = isPS
      ? "Controller connected · × OK · ○ Back · □ Guide · △ Home · L1/R1 CH"
      : "Xbox / Controller connected · A OK · B Back · X Guide · Y Home · LB/RB CH";
    var t = D.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(t._gpTimer);
    t._gpTimer = setTimeout(function () { if (t.textContent === msg) t.hidden = true; }, 4200);
  }

  function poll(now) {
    var pads = navigator.getGamepads ? navigator.getGamepads() : [];
    var hasPad = false;
    var down = Object.create(null); // key -> code

    for (var p = 0; p < pads.length; p++) {
      var g = pads[p];
      if (!g || !g.connected) continue;
      hasPad = true;

      var btns = g.buttons || [];
      for (var i = 0; i < BTN_MAP.length && i < btns.length; i++) {
        var b = btns[i];
        var pressed = typeof b === "object" ? (b.pressed || b.value > 0.5) : b > 0.5;
        if (pressed) down[BTN_MAP[i][0]] = BTN_MAP[i][1];
      }

      var ax = g.axes || [];
      if (ax.length >= 2) {
        if (ax[1] < -DEAD) down.ArrowUp = 38;
        else if (ax[1] > DEAD) down.ArrowDown = 40;
        if (ax[0] < -DEAD) down.ArrowLeft = 37;
        else if (ax[0] > DEAD) down.ArrowRight = 39;
      }
      if (ax.length >= 4) {
        if (ax[3] < -0.75) down.ChannelUp = 427;
        else if (ax[3] > 0.75) down.ChannelDown = 428;
      }
    }

    for (var k in down) {
      if (!(k in active)) {
        fireKey(k, down[k]);
        active[k] = REPEATABLE[k] ? (now + REPEAT_DELAY) : Infinity;
      } else if (now >= active[k]) {
        fireKey(k, down[k]);
        active[k] = now + REPEAT_RATE;
      }
    }
    for (var ak in active) {
      if (!(ak in down)) delete active[ak];
    }

    if (hasPad) {
      raf = W.requestAnimationFrame(poll);
    } else {
      raf = 0;
    }
  }

  function start(pad) {
    if (pad) showHint(pad);
    if (!raf) raf = W.requestAnimationFrame(poll);
  }

  W.addEventListener("gamepadconnected", function (e) { start(e.gamepad); });
  W.addEventListener("gamepaddisconnected", function () {
    var pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (var i = 0; i < pads.length; i++) { if (pads[i] && pads[i].connected) return; }
    if (raf) { W.cancelAnimationFrame(raf); raf = 0; }
    active = Object.create(null);
  });

  // Also detect controllers already connected before page load (common on Xbox Edge)
  setTimeout(function () {
    var pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (var i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) { start(pads[i]); break; }
    }
  }, 800);
})();
