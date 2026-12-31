/* Cable Prism: Time Machine '95 (2026-12-31). Port of timemachine.js. Cable+ only (or a Points Shop tmpass), like the old
   app. The look is the "timemachine" theme (x/themes.js + brand/themes.css; the Prism logo never changes). This file adds,
   only while that theme is on:
   - over the picture: scanlines, CRT vignette, optional old 4:3 TV frame, and on every channel change a static burst +
     tracking roll + green channel OSD ("CH 12  NBC");
   - the channel-change sound: hiss + the clunk of an old cable box, synthesized with Web Audio (no files);
   - Cable Guide '95 auto-scroll: Live TV scrolls slowly by itself after 7 s untouched;
   - a one-time "Time Machine '95 is on" card when you turn it on; Settings rows. Same keys as the old app:
     cable_tm_fx (auto|full|light|off), cable_tm_43 ("1"), cable_tm_snd ("0" = off), cable_tm_scroll ("0" = off),
     cable_tm_prev (the theme to go back to). Effects "Auto" = Light under Data Saver / reduced motion / TV browsers.
   When Cable+ ends, themes.js already falls back to Prism (the pick is kept); the effects follow the theme. */
(function () {
  var W = window, D = document, H = D.documentElement, X = W.P5; if (!X || !X.px) return;
  var $ = X.$, ID = "timemachine", K_FX = "cable_tm_fx", K_43 = "cable_tm_43", K_SND = "cable_tm_snd", K_SCR = "cable_tm_scroll", K_PREV = "cable_tm_prev";
  var on = false, layer = null, cv = null, c2 = null, frames = null, fi = 0, raf = 0, osdT = 0, burstT = 0, rollT = 0, ac = null, noise = null, idle = Date.now(), scrRaf = 0, scrLast = 0, scrAcc = 0;
  function g(k) { try { return X.LS.getItem(k); } catch (e) { return null; } }
  function s(k, v) { try { v == null ? X.LS.removeItem(k) : X.LS.setItem(k, v); } catch (e) {} }
  function fxPref() { var v = g(K_FX); return v === "full" || v === "light" || v === "off" ? v : "auto"; }
  function autoWhy() { if (X.IS_TV) return "this TV"; try { if (X.px.ds.active()) return "Data Saver"; } catch (e) {} try { if (matchMedia("(prefers-reduced-motion: reduce)").matches) return "reduced motion"; } catch (e) {} return ""; }
  function fx() { var p = fxPref(); return p === "auto" ? (autoWhy() ? "light" : "full") : p; }
  function p43() { return g(K_43) === "1"; } function pSnd() { return g(K_SND) !== "0"; } function pScr() { return g(K_SCR) !== "0"; }
  function perk() { return X.themes && X.themes.ok ? X.themes.ok({ id: ID, member: true }) : X.px.plus(); }
  function classes() { var f = fx(); H.classList.toggle("tm5", on); H.classList.toggle("tm5-light", on && f === "light"); H.classList.toggle("tm5-off", on && f === "off"); H.classList.toggle("tm5-43", on && p43()); }
  function snowURL() { try { var c = D.createElement("canvas"); c.width = 192; c.height = 108; var x = c.getContext("2d"), im = x.createImageData(192, 108), d = im.data; for (var i = 0; i < d.length; i += 4) { var v = Math.random() * 255 | 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } x.putImageData(im, 0, 0); return c.toDataURL("image/png"); } catch (e) { return ""; } }
  function ensure() {
    var P = X.player(); if (!on || !P || fx() === "off") { drop(); return null; }
    var light = fx() === "light";
    if (layer && layer.parentNode === P.el && layer.getAttribute("data-fx") === (light ? "l" : "f")) return layer;
    drop();
    layer = D.createElement("div"); layer.className = "tm5-l"; layer.setAttribute("aria-hidden", "true"); layer.setAttribute("data-fx", light ? "l" : "f");
    layer.innerHTML = '<i class="tm5-scan"></i><i class="tm5-vig"></i><i class="tm5-frame"></i>' + (light ? '<div class="tm5-snow"></div>' : '<canvas class="tm5-static" width="320" height="180"></canvas>') + '<i class="tm5-track"></i><div class="tm5-osd"><b></b><span></span></div>';
    var ui = $(".p-ui", P.el); P.el.insertBefore(layer, ui || null);
    if (light) { var sn = $(".tm5-snow", layer), u = snowURL(); if (u) sn.style.backgroundImage = "url(" + u + ")"; }
    else { cv = $("canvas", layer); try { c2 = cv.getContext("2d"); } catch (e) { c2 = null; } }
    return layer;
  }
  function drop() { if (raf) { (W.cancelAnimationFrame || clearTimeout)(raf); raf = 0; } if (layer && layer.parentNode) layer.parentNode.removeChild(layer); layer = null; cv = null; c2 = null; }
  function draw() { if (!c2) return; try { if (!frames) { frames = []; for (var f = 0; f < 3; f++) { var im = c2.createImageData(320, 180), u = W.Uint32Array ? new Uint32Array(im.data.buffer) : null, n, v; if (u) for (n = 0; n < u.length; n++) { v = Math.random() * 256 | 0; u[n] = 0xff000000 | (v << 16) | (v << 8) | v; } frames.push(im); } } fi = (fi + 1) % frames.length; c2.putImageData(frames[fi], 0, 0); } catch (e) {} }
  function osd(info) { if (!layer || !info) return; var o = $(".tm5-osd", layer); $("b", o).textContent = info.n; $("span", o).textContent = info.t; o.classList.add("on"); clearTimeout(osdT); osdT = setTimeout(function () { o.classList.remove("on"); }, 2600); }
  function burst(info, silent) {
    if (!on) return; if (!silent) sound();
    var L = ensure(); if (!L) return; var f = fx(), rq = W.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    L.classList.remove("roll"); L.classList.add("burst"); rq(function () { if (L.parentNode) L.classList.add("roll"); });
    clearTimeout(burstT); clearTimeout(rollT);
    burstT = setTimeout(function () { if (layer) layer.classList.remove("burst"); if (raf) { (W.cancelAnimationFrame || clearTimeout)(raf); raf = 0; } }, f === "light" ? 260 : 420);
    rollT = setTimeout(function () { if (layer) layer.classList.remove("roll"); }, 540);
    if (f === "full" && c2) { var t0 = Date.now(), step = function () { draw(); raf = Date.now() - t0 < 410 ? rq(step) : 0; }; if (raf) (W.cancelAnimationFrame || clearTimeout)(raf); raf = rq(step); }
    setTimeout(function () { osd(info); }, 120);
  }
  function audio() { if (ac) return ac; var A = W.AudioContext || W.webkitAudioContext; if (!A) return null; try { ac = new A(); } catch (e) { ac = null; } return ac; }
  function sound() {
    var P = X.player(); if (!on || !pSnd() || D.hidden || (P && P.v.muted)) return;
    var a = audio(); if (!a) return;
    try {
      if (a.state === "suspended" && a.resume) a.resume();
      var t = a.currentTime + .01, sr = a.sampleRate;
      if (!noise) { noise = a.createBuffer(1, Math.floor(sr * .3), sr); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      var src = a.createBufferSource(); src.buffer = noise; var bp = a.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 3200; bp.Q.value = .6;
      var gn = a.createGain(); gn.gain.setValueAtTime(.0001, t); gn.gain.exponentialRampToValueAtTime(.09, t + .015); gn.gain.exponentialRampToValueAtTime(.0001, t + .26);
      src.connect(bp); bp.connect(gn); gn.connect(a.destination); src.start(t); src.stop(t + .3);
      var o = a.createOscillator(), og = a.createGain(); o.type = "sine"; o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(55, t + .09);
      og.gain.setValueAtTime(.0001, t); og.gain.exponentialRampToValueAtTime(.22, t + .006); og.gain.exponentialRampToValueAtTime(.0001, t + .12); o.connect(og); og.connect(a.destination); o.start(t); o.stop(t + .14);
      var k = a.createOscillator(), kg = a.createGain(); k.type = "square"; k.frequency.value = 2200; kg.gain.setValueAtTime(.05, t); kg.gain.exponentialRampToValueAtTime(.0001, t + .012); k.connect(kg); kg.connect(a.destination); k.start(t); k.stop(t + .02);
    } catch (e) {}
  }
  function unlock() { if (!on || !pSnd()) return; var a = audio(); try { if (a && a.state === "suspended" && a.resume) a.resume(); } catch (e) {} }
  W.addEventListener("pointerdown", unlock, true); W.addEventListener("keydown", unlock, true);
  W.addEventListener("p5:play", function (e) {
    var d = e.detail || {}; if (!on) return;
    var c = d.kind === "live" && X.S.chById[d.chId];
    setTimeout(function () { burst(c ? { n: "CH " + c.n, t: c.call || c.name } : { n: "PLAY", t: "" }); }, 0);
  });
  W.addEventListener("p5:close", drop);
  /* Cable Guide '95 auto-scroll (Live TV) */
  function poke() { idle = Date.now(); if (scrRaf) { (W.cancelAnimationFrame || clearTimeout)(scrRaf); scrRaf = 0; } }
  ["keydown", "pointerdown", "wheel", "touchstart", "mousemove"].forEach(function (ev) { W.addEventListener(ev, poke, { capture: true, passive: true }); });
  setInterval(function () {
    if (!on || !pScr() || D.hidden || X.player() || !/^#\/live/.test(location.hash) || Date.now() - idle < 7000 || scrRaf) return;
    var light = fx() !== "full", rq = W.requestAnimationFrame || function (fn) { return setTimeout(fn, 50); }, se = D.scrollingElement || D.documentElement;
    if (light) { if (Date.now() - scrLast < 2500) return; scrLast = Date.now(); se.scrollTop = se.scrollTop + se.clientHeight >= se.scrollHeight - 2 ? 0 : se.scrollTop + 64; return; }
    scrLast = 0; scrAcc = 0;
    var step = function (ts) { if (!on || X.player() || !/^#\/live/.test(location.hash)) { scrRaf = 0; return; } var n = ts || Date.now(); if (!scrLast) scrLast = n; var dt = Math.min(100, n - scrLast); scrLast = n; scrAcc += dt * .028; if (scrAcc >= 1) { var px = Math.floor(scrAcc); scrAcc -= px; if (se.scrollTop + se.clientHeight >= se.scrollHeight - 2) se.scrollTop = 0; else se.scrollTop += px; } scrRaf = rq(step); };
    scrRaf = rq(step);
  }, 1000);
  function ident() {
    if ($(".tm5-id")) return;
    var el = D.createElement("div"); el.className = "tm5-id"; el.setAttribute("role", "status");
    el.innerHTML = '<div class="tm5-idb"><b>YOU\u2019RE WATCHING CABLE</b><span>TIME MACHINE \u201995 IS ON</span></div>';
    var done = function () { if (!el.parentNode) return; el.classList.add("out"); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 380); };
    el.addEventListener("click", done); D.body.appendChild(el); setTimeout(done, 2600);
  }
  function sync(how) {
    var now2 = H.getAttribute("data-theme") === ID;
    if (now2 === on) { classes(); return; }
    on = now2; classes();
    if (on) { idle = Date.now(); ensure(); if (how === "commit") ident(); } else drop();
    X.renderSettings && /^#\/settings/.test(location.hash) && X.renderSettings();
  }
  var lastSaved = g("cable_v5_theme");
  if (W.MutationObserver) new MutationObserver(function () { var sv = g("cable_v5_theme"), commit = sv === ID && lastSaved !== ID; if (commit) s(K_PREV, lastSaved || "prism"); lastSaved = sv; sync(commit ? "commit" : ""); }).observe(H, { attributes: true, attributeFilter: ["data-theme"] });
  function turnOn() { if (!perk()) { X.px.nag("Time Machine \u201995"); return false; } if (!X.themes) return false; X.themes.apply(ID, true); return true; }
  function turnOff() { var p = g(K_PREV) || "prism"; if (p === ID) p = "prism"; var ok = X.themes && X.themes.list().some(function (t) { return t.id === p && X.themes.ok(t); }); X.themes.apply(ok ? p : "prism", true); X.toast("Time Machine \u201995 off"); }
  var FXL = { auto: "Auto", full: "Full", light: "Light", off: "Off (look only)" };
  function fxLabel() { var p = fxPref(), w = autoWhy(); return p === "auto" ? "Auto \u00b7 " + (w ? "Light on " + w : "Full") : FXL[p]; }
  X.settings.push({ id: "timemachine", title: "Time Machine \u201995", order: 12, rows: function () {
    var isOn = on && g("cable_v5_theme") === ID, r = [{ label: "Time Machine \u201995", sub: "Flip Cable back to 1995 cable TV. Cable+.", value: isOn ? "On" : perk() ? "Off" : "Cable+", id: "set-tm", act: function () { if (isOn) turnOff(); else turnOn(); setTimeout(X.renderSettings, 50); } }];
    if (on) r.push(
      { label: "Picture effects", value: fxLabel(), id: "set-tmfx", act: function () { var o = ["auto", "full", "light", "off"], n = o[(o.indexOf(fxPref()) + 1) % 4]; s(K_FX, n === "auto" ? null : n); classes(); X.toast("Picture effects: " + fxLabel()); X.renderSettings(); } },
      { label: "Old 4:3 TV frame", value: p43() ? "On" : "Off", id: "set-tm43", act: function () { s(K_43, p43() ? null : "1"); classes(); X.toast("Old 4:3 TV frame " + (p43() ? "on" : "off")); X.renderSettings(); } },
      { label: "Channel-change sound", value: pSnd() ? "On" : "Off", id: "set-tmsnd", act: function () { s(K_SND, pSnd() ? "0" : null); if (pSnd()) { unlock(); sound(); } X.toast("Channel-change sound " + (pSnd() ? "on" : "off")); X.renderSettings(); } },
      { label: "Cable Guide \u201995 auto-scroll", value: pScr() ? "On" : "Off", id: "set-tmscr", act: function () { s(K_SCR, pScr() ? "0" : null); X.toast("Cable Guide \u201995 auto-scroll " + (pScr() ? "on" : "off")); X.renderSettings(); } });
    return r;
  } });
  sync("boot");
  W.addEventListener("p5:ready", function () { sync(""); });
  X.TM = { on: function () { return on; }, turnOn: turnOn, turnOff: turnOff, burst: burst, fx: fx };
})();
