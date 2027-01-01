/* Cable Prism: leaving the app with Back on the TV apps (2026-12-31 launch). ES5.
   The old app's home was live TV, so the Android / Fire TV app's bridge (app/cable.apk assets/cablebridge.js, injected after
   every page load) decides "press BACK twice to exit" from window.CABLE.S.mode === "tv". In Prism the home is the Home tab,
   so that rule never fires and Back on Home did nothing: no way out of the app. This file:
   - Android / Fire TV / Google TV app: keeps window.__cableBack pointing at Prism's own Back. The bridge's function is kept
     only for text fields (it hides the keyboard); other modules that wrap __cableBack (remote.js, smartdial.js) still wrap
     the current one. Back = the same Escape the remote sends; if nothing in Prism used it (Home tab, nothing open) the
     first press shows "Press BACK again to exit Cable" and the second (within 2.5 s) returns "exit" (native finish()).
   - Samsung Tizen / LG webOS apps (Back 10009 / 461 reach the page): same two presses, then tizen ... exit() / webOS
     platformBack() / window.close().
   - Back on another top tab (Live, Movies, TV Shows, Hubs) opened directly goes to Home first.
   Plain browsers (phone, desktop, TV browsers) keep their own Back: nothing changes there. */
(function () {
  "use strict";
  var W = window, D = document, X = W.P5 || (W.P5 = {});
  var UA = navigator.userAgent, Q = location.search;
  var TIZEN = !!W.tizen || /[?&]tizen=1/.test(Q), WEBOS = !!W.webOS || /[?&]webos=1/.test(Q);
  var BACKS = { 27: 1, 10009: 1, 461: 1, 4: 1 };
  var ROOTS = { "": "home", "/": "home", "/home": "home", "/movies": "movies", "/tv": "tv", "/hubs": "hubs", "/live": "live" };
  function rootTab() { var p = String(location.hash || "").replace(/^#/, "").split("?")[0]; return ROOTS.hasOwnProperty(p) ? ROOTS[p] : null; }
  function inInput() { var a = D.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); }
  function overlayOpen() {
    /* anything modal still on screen that did not take the key itself (shared perks.js / play.js screens, What's New ...) */
    var els = D.querySelectorAll('[role="dialog"], [aria-modal="true"], #cable-perks, .cx-ov');
    for (var i = 0; i < els.length; i++) { var e = els[i]; if (e.hidden || /\bout\b/.test(e.className || "")) continue; var r = e.getBoundingClientRect(); if (r.width > 40 && r.height > 40) return true; }
    return false;
  }
  function isApp() { return !!(W.CableNative || bridge || TIZEN || WEBOS || /CableApp/.test(UA)); }
  var backAt = 0, last = null, bridge = null;
  function toast(m) { try { if (X.toast) return X.toast(m); } catch (e) {} var t = D.getElementById("toast"); if (t) { t.textContent = m; t.hidden = false; setTimeout(function () { t.hidden = true; }, 2500); } }
  function exitNow() {
    if (TIZEN) { try { W.tizen.application.getCurrentApplication().exit(); return; } catch (e) {} }
    if (WEBOS) { try { if (W.webOS && W.webOS.platformBack) { W.webOS.platformBack(); return; } } catch (e) {} }
    try { W.close(); } catch (e) {}
  }
  /* runs after every other Back handler (window, bubble): only acts when nobody used the key */
  function decide(e) {
    if (e.defaultPrevented || inInput()) return "handled";
    if (X.player && X.player()) return "handled";
    if (overlayOpen()) return "handled";
    var rt = rootTab();
    if (rt && rt !== "home") { e.preventDefault(); backAt = 0; if (X.goBack) X.goBack(); else location.replace("#/"); return "handled"; }   /* replaces the entry (depth stays 0), so Back on Home is not sent back here */
    if (rt !== "home") return "handled";
    if (!isApp()) return "none";
    if (Date.now() - backAt < 2500) { backAt = 0; return "exit"; }
    backAt = Date.now(); toast("Press BACK again to exit Cable"); return "handled";
  }
  W.addEventListener("keydown", function (e) {
    if (!BACKS[e.keyCode] && e.key !== "Escape" && e.key !== "GoBack") return;
    last = decide(e);
    if (last === "exit" && !W.__p5BackAsk) { e.preventDefault(); exitNow(); }
  }, false);
  /* Android app: native calls __cableBack() and reads "handled" / "exit" / "nav" */
  function prismBack() {
    if (inInput() && bridge) { try { return bridge(); } catch (e) {} }
    var t = D.activeElement; if (!t || t.tagName === "IFRAME" || t === D.documentElement) t = D.body || D.documentElement;
    var o = { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true, composed: true };
    last = null; W.__p5BackAsk = 1;
    try { t.dispatchEvent(new KeyboardEvent("keydown", o)); t.dispatchEvent(new KeyboardEvent("keyup", o)); } catch (e) {}
    W.__p5BackAsk = 0;
    return last === "exit" ? "exit" : "handled";
  }
  prismBack.__p5 = 1;
  var cur = W.__cableBack && !/Press BACK again/.test(String(W.__cableBack)) ? W.__cableBack : prismBack;
  if (W.__cableBack && /Press BACK again/.test(String(W.__cableBack))) bridge = W.__cableBack;
  try {
    Object.defineProperty(W, "__cableBack", { configurable: true, enumerable: true,
      get: function () { return cur; },
      set: function (fn) {
        if (typeof fn !== "function") return;
        /* the app's bridge (re-)injected after a page load: keep it for text fields only, Prism stays in charge */
        if (/Press BACK again to exit Cable/.test(String(fn)) && !fn.__p5) { bridge = fn; return; }
        cur = fn;
      } });
  } catch (e) { W.__cableBack = prismBack; }
  /* 2026-12-31 (Shield / Fire TV / Google TV app): the Android app (app/cable.apk) takes every remote key natively and replays it
     with cablebridge.js as a SYNTHETIC keydown (isTrusted = false). A synthetic Enter never triggers the browser's own "press the
     focused button", so every control that relied on it did nothing in the app: all player buttons (Back, Channel up/down,
     rewind/forward, Closed captions, More options -> Start Over / Catch Up / Record / Multiview / PiP / Mixer / Sleep timer ...,
     Watch Party, Voice Remote, Next Episode) and anything else Prism leaves to the browser. Runs last (window, bubble): when the
     Enter is synthetic and nothing used it, press the focused control. Real key presses (TV browsers, Tizen, webOS, keyboards)
     keep the browser's own behavior, so nothing is pressed twice. */
  W.addEventListener("keydown", function (e) {
    if (e.isTrusted || e.defaultPrevented || (e.keyCode !== 13 && e.key !== "Enter")) return;
    var a = D.activeElement;
    if (!a || a === D.body || a === D.documentElement || inInput() || a.disabled || a.getAttribute("role") === "slider") return;   /* a slider (the seek bar) would read a click as "seek to 0" */
    if (!(a.matches ? a.matches('button, a[href], summary, [role="button"], [role="menuitem"], [role="tab"], [role="option"], [tabindex]') : /^(BUTTON|A)$/.test(a.tagName))) return;
    e.preventDefault();
    try { a.click(); } catch (er) {}
  }, false);

  X.tvBack = { decide: function () { return last; }, prismBack: prismBack };
})();
