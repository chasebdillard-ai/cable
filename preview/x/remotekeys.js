/* Cable Prism: remote number keys + the old app's remote shortcuts (2026-12-31, parity with /classic/). ES5.
   - Number keys (0-9 on TV remotes, number pads, keyboards; the Android app's bridge sends them as "0".."9"): type a channel
     number, a box shows "10 · This TV"; it tunes after 1.6 s, or at once when no longer number starts with what was typed.
     Works while watching and while browsing. Unknown number -> "Channel N isn't available".
   - L / Last (MediaLast, the app's LAST button) while watching: back to the previous channel.
   - G / Guide (the app's GUIDE button): Live TV guide.
   - I / Info while watching: shows the player's info (program + controls).
   - C / Subtitle / ClosedCaptionToggle while watching: closed captions on/off.
   Keys already used elsewhere are left alone: L outside the player = Local Smart Dial, V = Voice Remote, X = Mixer, P = PiP,
   I in the guide = program details. Nothing runs while typing in a field or while a dialog (.pfl) is open. */
(function (W, D) {
  "use strict";
  var X = W.P5; if (!X || X.remoteKeys) return;
  var buf = "", timer = 0, box = null, prev = null, cur = null;
  function inField() { var a = D.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); }
  function dialog() { var l = D.querySelectorAll(".pfl"); for (var i = 0; i < l.length; i++) if (!/\bout\b/.test(l[i].className)) return true; return false; }
  function chans() { return (X.S && X.S.ch) || []; }
  function byNum(n) { var c = chans(); for (var i = 0; i < c.length; i++) if (String(c[i].n) === n) return c[i]; return null; }
  function longer(n) { var c = chans(); for (var i = 0; i < c.length; i++) { var s = String(c[i].n); if (s.length > n.length && s.indexOf(n) === 0) return true; } return false; }
  function show(txt, sub) {
    if (!box) {
      box = D.createElement("div"); box.className = "rk5"; box.setAttribute("aria-live", "polite");
      var st = D.createElement("style");
      st.textContent = ".rk5{position:fixed;top:calc(18px + env(safe-area-inset-top,0px));right:22px;z-index:2147483000;min-width:120px;padding:10px 18px 12px;border-radius:14px;background:var(--bg,#0B0912);color:var(--text,#F7F5FA);border:2px solid var(--accent,#FF2E7E);font:800 44px/1.05 Inter,system-ui,sans-serif;letter-spacing:.04em;text-align:right;pointer-events:none}" +
        ".rk5 small{display:block;margin-top:4px;font:600 16px/1.2 Inter,system-ui,sans-serif;letter-spacing:0;color:var(--text2,#B4ADC4);max-width:320px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
        "html.tv .rk5{top:40px;right:56px;font-size:64px;padding:14px 26px 16px}html.tv .rk5 small{font-size:22px}";
      (D.head || D.documentElement).appendChild(st); D.body.appendChild(box);
    }
    box.innerHTML = X.esc(txt) + (sub ? "<small>" + X.esc(sub) + "</small>" : ""); box.hidden = false;
  }
  function hide() { if (box) box.hidden = true; }
  function commit() {
    clearTimeout(timer); var n = buf; buf = "";
    if (!n) return hide();
    var c = byNum(n.replace(/^0+(?=\d)/, "")) || byNum(n);
    if (!c) { show(n, "Channel " + n + " isn\u2019t available"); timer = setTimeout(hide, 1800); return; }
    setTimeout(hide, 700);
    X.playChannel(c.id);
  }
  function digit(d) {
    clearTimeout(timer);
    buf = (buf + d).slice(-4);
    var n = buf.replace(/^0+(?=\d)/, ""), c = byNum(n) || byNum(buf);
    show(buf, c ? c.name : "");
    if (c && !longer(n)) { timer = setTimeout(commit, 350); return; }
    timer = setTimeout(commit, 1600);
  }
  W.addEventListener("p5:play", function (e) {
    var d = e.detail || {}; if (d.kind !== "live" || !d.chId) return;
    if (cur && cur !== d.chId) prev = cur;
    cur = d.chId;
  });
  function keyDigit(e) {
    var k = e.keyCode;
    if (k >= 48 && k <= 57 && !e.shiftKey) return String(k - 48);
    if (k >= 96 && k <= 105) return String(k - 96);
    if (/^[0-9]$/.test(e.key || "")) return e.key;
    return null;
  }
  D.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || inField() || dialog() || !X.ready) return;
    var P = X.player && X.player(), key = e.key || "", kc = e.keyCode;
    var d = keyDigit(e);
    if (d != null) { e.preventDefault(); digit(d); return; }
    if (key === "Guide" || kc === 458 || ((key === "g" || key === "G") && !e.shiftKey)) { e.preventDefault(); location.hash = "#/live"; return; }
    if (!P) return;
    if (key === "MediaLast" || key === "l" || key === "L") {
      e.preventDefault();
      if (prev && P.live) X.playChannel(prev); else X.toast("No previous channel yet");
      return;
    }
    if (key === "Info" || kc === 457 || key === "i" || key === "I") { e.preventDefault(); if (X.wake) X.wake(); return; }
    if (key === "c" || key === "C" || key === "Subtitle" || key === "ClosedCaptionToggle") {
      var b = D.querySelector('#pl [data-pxq="cc"]'); if (b) { e.preventDefault(); b.click(); }
    }
  }, false);
  X.remoteKeys = { digit: digit, last: function () { return prev; } };
})(window, document);
