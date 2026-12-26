/* Time Machine '95 (2026-12-25, Chase). Cable+ only. Flips Cable back to 1995 cable TV.
   The look (Cable Guide '95 guide skin, fonts, Cable '95 logo, see-through bug, VCR-style toasts) is the "timemachine"
   theme in themes.css / themes.js. This file adds, only while that theme is on:
     - #tm95 over the picture (inside #screen): scanlines, CRT vignette, optional 4:3 frame, static burst + tracking roll +
       green channel OSD on every channel change (watches #tunefx, which app.js shows on each tune);
     - the channel-change sound: a burst of hiss and the clunk of an old cable box, synthesized with Web Audio (no files);
     - Cable Guide '95 auto-scroll: when the guide sits untouched it scrolls slowly like a 1995 guide channel;
     - a one-time ident card when you switch it on;
     - Settings rows (Time Machine '95 on/off + effects, 4:3 frame, sound, guide auto-scroll).
   Turn on: Settings > Time Machine '95, Settings > Theme, or ?timemachine=1 (?timemachine=0 turns it off).
   Members only: checked when it turns on and every minute; when Cable+ lapses it switches itself off.
   Playback safety: nothing here touches the video or its source. Overlays are static CSS layers; the only motion is
   ~0.4 s after a tune. Effects "Auto" picks Light on low-power TVs (html.lite), flat-video WebViews (Fire TV),
   Data Saver and reduced-motion; "Off" removes the layer entirely. Plain ES5 for old TV WebViews. */
(function (W, D) {
  "use strict";
  if (W.CABLE_TM) return;
  var ID = "timemachine", HTML = D.documentElement;
  var K_FX = "cable_tm_fx", K_43 = "cable_tm_43", K_SND = "cable_tm_snd", K_SCR = "cable_tm_scroll", K_PREV = "cable_tm_prev";
  var on = false, layer = null, cv = null, ctx2 = null, snowURL = "", osdT = 0, burstT = 0, rollT = 0, wobT = 0, raf = 0;
  var lastSaved = lsGet("cable_theme"), ac = null, noiseBuf = null, perkT = 0, idle = 0, scrT = 0, scrRaf = 0, scrLast = 0, scrAcc = 0;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
  function C() { return W.CABLE; }
  function playOwns(k) { try { if (W.CABLE_PLAY && W.CABLE_PLAY.owns) return W.CABLE_PLAY.owns(k); var e = JSON.parse(localStorage.getItem("cable_play_ent") || "null"), s = JSON.parse(localStorage.getItem("hvplus_session") || "null"), u = e && e.unlocks && e.unlocks[k]; if (!u || !s || !s.user || String(s.user.id).toLowerCase() !== e.uid) return false; return typeof u !== "object" || !u.until || u.until > Date.now(); } catch (x) { return false; } } // Points Shop unlocks (play.js)
  function perk() { var p = W.CABLE_PERKS; return !!(p && p.on()) || playOwns("pass:tmpass"); } // Cable+ or a Points Shop 24-hour day pass
  function toast(m, ms) { if (W.CX) CX.toast(m, ms); }
  function isOnAttr() { return HTML.getAttribute("data-theme") === ID; }
  function mode() { var c = C(); return c && c.S ? c.S.mode : ""; }

  /* ---------- preferences ---------- */
  function fxPref() { var v = lsGet(K_FX); return v === "full" || v === "light" || v === "off" ? v : "auto"; }
  function autoLight() {
    var why = "";
    if (HTML.classList.contains("lite")) why = "this TV";
    else if (HTML.classList.contains("cx-flatvid")) why = "this TV";
    else { try { if (W.CABLE_DS && W.CABLE_DS.active()) why = "Data Saver"; } catch (e) {} }
    if (!why) { try { if (W.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) why = "reduced motion"; } catch (e) {} }
    return why;
  }
  function fx() { var p = fxPref(); return p === "auto" ? (autoLight() ? "light" : "full") : p; }
  function pref43() { return lsGet(K_43) === "1"; }
  function prefSnd() { return lsGet(K_SND) !== "0"; }
  function prefScroll() { return lsGet(K_SCR) !== "0"; }
  function paintClasses() {
    var f = fx(), cl = HTML.classList;
    cl.toggle("tm-fx-light", on && f === "light");
    cl.toggle("tm-fx-off", on && f === "off");
    cl.toggle("tm43", on && pref43() && f !== "off");
    if (on && f !== "off") makeLayer(); else dropLayer();
  }

  /* ---------- the layer over the picture ---------- */
  function makeSnowURL() {
    if (snowURL) return snowURL;
    try {
      var c = D.createElement("canvas"); c.width = 192; c.height = 108;
      var x = c.getContext("2d"), im = x.createImageData(192, 108), d = im.data;
      for (var i = 0; i < d.length; i += 4) { var v = Math.random() * 255 | 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
      x.putImageData(im, 0, 0); snowURL = c.toDataURL("image/png");
    } catch (e) { snowURL = ""; }
    return snowURL;
  }
  function makeLayer() {
    var scr = D.getElementById("screen"); if (!scr) return;
    var light = fx() === "light";
    if (layer && layer.parentNode === scr && layer.getAttribute("data-fx") === (light ? "l" : "f")) return;
    dropLayer();
    layer = D.createElement("div"); layer.id = "tm95"; layer.setAttribute("aria-hidden", "true"); layer.setAttribute("data-fx", light ? "l" : "f");
    layer.innerHTML = '<i class="tm-scan"></i><i class="tm-vig"></i><i class="tm-frame"></i>' +
      (light ? '<div class="tm-snow"></div>' : '<canvas class="tm-static" width="320" height="180"></canvas>') +
      '<i class="tm-track"></i><div class="tm-osd"><b></b><span></span></div>';
    var before = D.getElementById("lockv") || null; // above the picture, bug and tuning cover; below lock screen, unmute and cast buttons
    if (before && before.parentNode === scr) scr.insertBefore(layer, before); else scr.appendChild(layer);
    if (light) { var u = makeSnowURL(), s = layer.querySelector(".tm-snow"); if (u && s) s.style.backgroundImage = "url(" + u + ")"; }
    else { cv = layer.querySelector("canvas"); try { ctx2 = cv.getContext("2d"); } catch (e) { ctx2 = null; } }
  }
  function dropLayer() {
    if (raf) { (W.cancelAnimationFrame || clearTimeout)(raf); raf = 0; }
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    layer = null; cv = null; ctx2 = null;
    var scr = D.getElementById("screen"); if (scr) scr.classList.remove("tm-wob");
  }
  // three noise frames made once (in an animation frame, not during the tune), then cycled: per frame only putImageData
  var frames = null, fi = 0;
  function drawNoise() {
    if (!ctx2) return;
    try {
      if (!frames) {
        frames = [];
        for (var f = 0; f < 3; f++) {
          var im = ctx2.createImageData(320, 180), u = W.Uint32Array && im.data.buffer ? new Uint32Array(im.data.buffer) : null, n, v;
          if (u) { for (n = 0; n < u.length; n++) { v = Math.random() * 256 | 0; u[n] = 0xff000000 | (v << 16) | (v << 8) | v; } }
          else { var d = im.data; for (n = 0; n < d.length; n += 4) { v = Math.random() * 255 | 0; d[n] = d[n + 1] = d[n + 2] = v; d[n + 3] = 255; } }
          frames.push(im);
        }
      }
      fi = (fi + 1) % frames.length; ctx2.putImageData(frames[fi], 0, 0);
    } catch (e) {}
  }

  /* ---------- channel change ---------- */
  function chanInfo() {
    var c = C(); if (!c || !c.S) return null;
    if (c.S.vod) return { n: "PLAY", t: "" };
    var ch = c.CH && c.CH[c.S.ch]; if (!ch) return null;
    return { n: "CH " + (ch.n != null ? ch.n : ""), t: ch.call || ch.name || "" };
  }
  function osd() {
    if (!layer) return;
    var o = layer.querySelector(".tm-osd"), info = chanInfo(); if (!o || !info) return;
    o.querySelector("b").textContent = info.n; o.querySelector("span").textContent = info.t;
    o.classList.add("on"); clearTimeout(osdT);
    osdT = setTimeout(function () { o.classList.remove("on"); }, 2600);
  }
  function burst(silent) {
    if (!on) return;
    var f = fx();
    if (!silent) sound();
    if (f === "off" || !layer) return;
    var scr = D.getElementById("screen");
    // restart the roll/wobble on the next frame instead of forcing a layout here (keeps the tune itself fast)
    var rq0 = W.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); }, L = layer;
    L.classList.remove("roll"); if (scr) scr.classList.remove("tm-wob");
    L.classList.add("burst");
    rq0(function () { if (L.parentNode) L.classList.add("roll"); if (f === "full" && scr) scr.classList.add("tm-wob"); });
    clearTimeout(burstT); clearTimeout(rollT); clearTimeout(wobT);
    burstT = setTimeout(function () { if (layer) layer.classList.remove("burst"); if (raf) { (W.cancelAnimationFrame || clearTimeout)(raf); raf = 0; } }, f === "light" ? 260 : 420);
    rollT = setTimeout(function () { if (layer) layer.classList.remove("roll"); }, 540);
    if (f === "full" && scr) wobT = setTimeout(function () { scr.classList.remove("tm-wob"); }, 470);
    if (f === "full" && ctx2) {
      var t0 = Date.now(), rq = W.requestAnimationFrame || function (fn) { return setTimeout(fn, 33); };
      var step = function () { drawNoise(); raf = Date.now() - t0 < 410 ? rq(step) : 0; };
      if (raf) { (W.cancelAnimationFrame || clearTimeout)(raf); raf = 0; }
      raf = rq(step);
    }
    setTimeout(osd, 120);
  }
  // app.js shows #tunefx (hidden=false) on every tune; one observer, no polling.
  var tfxObs = null, lastTfx = 0;
  function watchTune() {
    var t = D.getElementById("tunefx"); if (!t || tfxObs || !W.MutationObserver) return;
    tfxObs = new MutationObserver(function () {
      if (!on || t.hidden) return;
      var n = Date.now(); if (n - lastTfx < 250) return; lastTfx = n;
      burst();
    });
    tfxObs.observe(t, { attributes: true, attributeFilter: ["hidden"] });
  }

  /* ---------- sound: hiss + cable-box clunk, synthesized (no downloads, fine under Data Saver) ---------- */
  function audio() {
    if (ac) return ac;
    var A = W.AudioContext || W.webkitAudioContext; if (!A) return null;
    try { ac = new A(); } catch (e) { ac = null; }
    return ac;
  }
  function muted() {
    try { var c = C(); if (c && c.S && c.S.soundOK === false) return true; var v = D.getElementById("hls"); if (v && !v.hidden && v.muted) return true; } catch (e) {}
    return false;
  }
  function sound() {
    if (!on || !prefSnd() || muted() || D.hidden) return;
    var a = audio(); if (!a) return;
    try {
      if (a.state === "suspended" && a.resume) a.resume();
      var t = a.currentTime + 0.01, sr = a.sampleRate;
      if (!noiseBuf) { noiseBuf = a.createBuffer(1, Math.floor(sr * 0.3), sr); var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      var src = a.createBufferSource(); src.buffer = noiseBuf;
      var bp = a.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 3200; bp.Q.value = 0.6;
      var g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      src.connect(bp); bp.connect(g); g.connect(a.destination); src.start(t); src.stop(t + 0.3);
      // the clunk: a short low thump with a click on top
      var o = a.createOscillator(), og = a.createGain(); o.type = "sine";
      o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.09);
      og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.22, t + 0.006); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(og); og.connect(a.destination); o.start(t); o.stop(t + 0.14);
      var k = a.createOscillator(), kg = a.createGain(); k.type = "square"; k.frequency.value = 2200;
      kg.gain.setValueAtTime(0.05, t); kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
      k.connect(kg); kg.connect(a.destination); k.start(t); k.stop(t + 0.02);
    } catch (e) {}
  }
  // Browsers only start Web Audio from a tap or key press: unlock it on the first one while Time Machine is on.
  function unlock() { if (!on || !prefSnd()) return; var a = audio(); try { if (a && a.state === "suspended" && a.resume) a.resume(); } catch (e) {} }
  W.addEventListener("pointerdown", unlock, true); W.addEventListener("keydown", unlock, true);

  /* ---------- Cable Guide '95 auto-scroll ---------- */
  function rows() { var g = D.getElementById("grows"); return g && g.offsetHeight ? g : null; }
  function poke() { idle = Date.now(); if (scrRaf) stopScroll(); }
  function stopScroll() { if (scrRaf) { (W.cancelAnimationFrame || clearTimeout)(scrRaf); scrRaf = 0; } }
  function scrollTick() {
    // runs every 1 s; starts the slow scroll after 7 s untouched in the guide
    if (!on || !prefScroll() || mode() !== "guide" || D.hidden) { stopScroll(); return; }
    if (Date.now() - idle < 7000 || scrRaf) return;
    var g = rows(); if (!g) return;
    var light = fx() !== "full", rq = W.requestAnimationFrame || function (fn) { return setTimeout(fn, 50); };
    if (light) { // step a row every 2.5 s: no per-frame work on low-power TVs
      if (Date.now() - scrLast < 2500) return; scrLast = Date.now();
      var rh = parseFloat(getComputedStyle(g).getPropertyValue("--rh")) || 48;
      g.scrollTop = g.scrollTop + rh >= g.scrollHeight - g.clientHeight - 2 ? 0 : g.scrollTop + rh;
      return;
    }
    scrLast = 0; scrAcc = 0;
    var step = function (ts) {
      var gg = rows(); if (!gg || !on || mode() !== "guide") { scrRaf = 0; return; }
      if (!scrLast) scrLast = ts || Date.now();
      var now = ts || Date.now(), dt = Math.min(100, now - scrLast); scrLast = now;
      scrAcc += dt * 0.028; // ~28 px a second
      if (scrAcc >= 1) { var px = Math.floor(scrAcc); scrAcc -= px;
        if (gg.scrollTop + gg.clientHeight >= gg.scrollHeight - 2) { gg.scrollTop = 0; } else gg.scrollTop += px; }
      scrRaf = rq(step);
    };
    scrRaf = rq(step);
  }
  ["keydown", "pointerdown", "wheel", "touchstart", "mousemove"].forEach(function (ev) { W.addEventListener(ev, poke, { capture: true, passive: true }); });

  /* ---------- ident ---------- */
  function ident() {
    if (D.getElementById("tm95-id")) return;
    var el = D.createElement("div"); el.id = "tm95-id"; el.setAttribute("role", "status");
    el.innerHTML = '<div class="tmi-box"><img src="cable-logo-95.png" alt="Cable \u201995"><b>YOU\u2019RE WATCHING CABLE</b><span>TIME MACHINE \u201995 IS ON</span></div><i></i>';
    var done = function () { if (!el.parentNode) return; el.classList.add("out"); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 380); W.removeEventListener("keydown", kd, true); };
    var kd = function () { done(); };
    el.addEventListener("click", done);
    D.body.appendChild(el);
    setTimeout(function () { W.addEventListener("keydown", kd, true); }, 300);
    setTimeout(done, 2600);
    setTimeout(function () { burst(); }, 60);
  }

  /* ---------- on / off ---------- */
  function setOn(v, how) {
    if (v === on) { paintClasses(); return; }
    on = v;
    HTML.classList.toggle("tm95", on);
    paintClasses();
    watchTune();
    if (on) { idle = Date.now(); if (how === "commit") ident(); }
    else { stopScroll(); clearTimeout(osdT); }
    if (W.CX) CX.settingsRe("timemachine");
  }
  function onThemeChange() {
    var nowOn = isOnAttr(), saved = lsGet("cable_theme");
    if (nowOn && saved === ID && lastSaved !== ID) { if (lastSaved) lsSet(K_PREV, lastSaved); else lsSet(K_PREV, "modern"); setOn(true, booted ? "commit" : "boot"); }
    else setOn(nowOn, "preview");
    lastSaved = saved;
  }
  var booted = false;
  if (W.MutationObserver) new MutationObserver(onThemeChange).observe(HTML, { attributes: true, attributeFilter: ["data-theme"] });

  function turnOn() {
    if (!perk()) { if (W.CX) CX.nag("Time Machine \u201995"); return false; }
    if (!W.CABLE_THEME) return false;
    var cur = W.CABLE_THEME.get(); if (cur !== ID) lsSet(K_PREV, cur);
    W.CABLE_THEME.set(ID);
    return true;
  }
  function turnOff(quiet) {
    var p = lsGet(K_PREV) || "modern"; if (p === ID) p = "modern";
    if (W.CABLE_THEME) {
      var t = null; (W.CABLE_THEME.THEMES || []).forEach(function (x) { if (x.id === p) t = x; });
      if (t && t.member && !(W.CABLE_PERKS && W.CABLE_PERKS.on()) && !playOwns("theme:" + t.id)) p = "modern";
      W.CABLE_THEME.set(p);
    } else { HTML.removeAttribute("data-theme"); lsSet("cable_theme", "modern"); }
    if (!quiet) toast("Time Machine \u201995 off \u00b7 back to " + (W.CABLE_THEME ? W.CABLE_THEME.label() : "Cable"), 2600);
  }
  function toggle() { if (on && lsGet("cable_theme") === ID) { turnOff(); return false; } return turnOn(); }

  // Cable+ lapses: switch off (checked every minute and when the tab comes back).
  function perkCheck() {
    if (!(on && lsGet("cable_theme") === ID) || perk()) return;
    turnOff(true);
    toast("Your Cable+ ended, so Time Machine \u201995 is off. Renew Cable+ to turn it back on.", 5000);
  }
  perkT = setInterval(perkCheck, 60000);
  D.addEventListener("visibilitychange", function () { if (!D.hidden) perkCheck(); });
  W.addEventListener("cable-datasaver", function () { if (on) paintClasses(); });

  /* ---------- Settings ---------- */
  var FXL = { auto: "Auto", full: "Full", light: "Light", off: "Off (look only)" };
  function fxLabel() { var p = fxPref(), w = autoLight(); return p === "auto" ? "Auto \u00b7 " + (w ? "Light on " + w : "Full") : FXL[p]; }
  if (W.CX) {
    CX.row(function () {
      var r = [["timemachine", "Time Machine \u201995", on && lsGet("cable_theme") === ID ? "On" : (perk() ? "Off" : "\ud83d\udd12 Cable+")]];
      if (on) {
        r.push(["tm_fx", "\u2003Picture effects", fxLabel()]);
        r.push(["tm_43", "\u2003Old 4:3 TV frame", pref43() ? "On" : "Off"]);
        r.push(["tm_snd", "\u2003Channel-change sound", prefSnd() ? "On" : "Off"]);
        r.push(["tm_scroll", "\u2003Cable Guide \u201995 auto-scroll", prefScroll() ? "On" : "Off"]);
      }
      return r;
    });
    CX.act("timemachine", function () { var was = on; toggle(); if (!was && on) CX.settingsRe("timemachine"); });
    CX.act("tm_fx", function (dir) {
      var o = ["auto", "full", "light", "off"], i = o.indexOf(fxPref()), n = o[(i + (dir < 0 ? o.length - 1 : 1)) % o.length];
      lsSet(K_FX, n === "auto" ? null : n); paintClasses(); if (n !== "off") burst(true);
      toast("Picture effects: " + fxLabel(), 2400); CX.settingsRe("tm_fx");
    });
    CX.act("tm_43", function () { lsSet(K_43, pref43() ? null : "1"); paintClasses(); toast("Old 4:3 TV frame " + (pref43() ? "on (full-screen TV)" : "off"), 2400); CX.settingsRe("tm_43"); });
    CX.act("tm_snd", function () { lsSet(K_SND, prefSnd() ? "0" : null); if (prefSnd()) { unlock(); sound(); } toast("Channel-change sound " + (prefSnd() ? "on" : "off"), 2200); CX.settingsRe("tm_snd"); });
    CX.act("tm_scroll", function () { lsSet(K_SCR, prefScroll() ? "0" : null); toast("Cable Guide \u201995 auto-scroll " + (prefScroll() ? "on" : "off"), 2200); CX.settingsRe("tm_scroll"); });
  }

  /* ---------- start ---------- */
  setInterval(scrollTick, 1000);
  setOn(isOnAttr(), "boot");
  booted = true;
  if (on && !perk()) perkCheck();
  if (/[?&]timemachine=1(&|$)/.test(location.search) && on) { var iw = 0, it = setInterval(function () { var c = C(); if ((c && c.S && c.S.started) || ++iw > 30) { clearInterval(it); if (on) ident(); } }, 500); }
  if (/[?&]timemachine=1(&|$)/.test(location.search) && !perk()) setTimeout(function () { if (W.CX) CX.nag("Time Machine \u201995"); }, 1500);
  // #screen may not exist yet on very slow boots; retry the layer a few times
  var tries = 0, ti = setInterval(function () { if (on) { paintClasses(); watchTune(); } if (++tries > 10 || layer || !on) clearInterval(ti); }, 1000);

  W.CABLE_TM = { on: function () { return on; }, toggle: toggle, turnOn: turnOn, turnOff: turnOff, burst: burst, fx: fx, ident: ident };
})(window, document);
