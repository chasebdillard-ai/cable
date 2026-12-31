/* Cable Prism devices (2026-12-31): shared helpers for the phone remote, TV sign-in, Watch Party, casting, Smart Dial,
   voice and gamepad modules (x/remote.js, x/tvlogin.js, x/party.js, x/cast.js, x/smartdial.js, x/voice.js, x/gamepad.js)
   + the "Devices" section in Settings. Exposes window.P5.dev. Plain ES5 (old TV browsers). */
(function () {
  var W = window, D = document, X = W.P5; if (!X || X.dev) return;
  var loading = {};
  /* load a root-level script once (rlink.js, qrcode.js, supabase.min.js); same files the old app uses */
  function script(path, test) {
    if (test && test()) return Promise.resolve();
    if (loading[path]) return loading[path];
    loading[path] = new Promise(function (ok, no) {
      var s = D.createElement("script"); s.src = X.U5(path); s.async = true;
      s.onload = function () { ok(); }; s.onerror = function () { delete loading[path]; no(new Error("load " + path)); };
      D.head.appendChild(s);
    });
    return loading[path];
  }
  function qrLib() { return script("../qrcode.js?v=1", function () { return !!W.qrcode; }); }
  /* draws a QR (black on white) into el as SVG */
  function qr(el, text) {
    return qrLib().then(function () { if (!el || !W.qrcode) return; var q = W.qrcode(0, "M"); q.addData(text); q.make(); el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); })["catch"](function () {});
  }
  function tvName() {
    var ua = navigator.userAgent;
    if (/AFT[A-Z]/.test(ua)) return "Fire TV"; if (/GoogleTV|Chromecast|CrKey/i.test(ua)) return "Google TV"; if (/Android TV|BRAVIA|SHIELD/i.test(ua)) return "Android TV";
    if (/Tizen|Web0S|webOS|SMART-TV|SmartTV/i.test(ua)) return "Smart TV"; if (W.CableNative || /[?&]tv=1/.test(location.search)) return "TV";
    if (/iPhone|iPad|Android/.test(ua)) return "Cable on " + (/iPad/.test(ua) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : "Android"); return "Cable in a browser";
  }
  /* what is on screen, in the old app's mode words (the phone remote and Watch Party read these) */
  function mode() {
    var P = X.player && X.player(); if (P) return P.live ? "tv" : "vod";
    if (D.querySelector(".pfl")) return "dlg";
    var h = (location.hash.replace(/^#\/?/, "").split(/[\/?]/)[0]) || "home";
    return h === "live" ? "guide" : h === "search" ? "search" : h === "settings" || h === "themes" ? "settings" : h === "home" || h === "me" ? "home" : "od";
  }
  /* a key press as if it came from the TV remote (the app's own key handlers do the rest) */
  function key(code, k) {
    var t = D.activeElement && D.activeElement !== D.body ? D.activeElement : D, ev;
    try { ev = new KeyboardEvent("keydown", { key: k || "", bubbles: true, cancelable: true }); } catch (e) { ev = D.createEvent("Event"); ev.initEvent("keydown", true, true); }
    try { Object.defineProperty(ev, "keyCode", { get: function () { return code; } }); Object.defineProperty(ev, "which", { get: function () { return code; } }); } catch (e) {}
    t.dispatchEvent(ev);
  }
  /* channel by number (with renumbered / moved numbers from guide.json) or by id (with aliases) */
  var G = null;
  function guide() { if (!G) G = X.J(X.U5("../roku/v2/guide.json"))["catch"](function () { G = null; return {}; }); return G; }
  guide();
  var GJ = {}; guide().then(function (g) { GJ = g || {}; });
  function chByNum(n) {
    n = String(parseInt(n, 10)); var S = X.S; if (!S) return null;
    for (var i = 0; i < S.ch.length; i++) if (String(S.ch[i].n) === n) return S.ch[i];
    var id = (GJ.renum || {})[n] || ((GJ.moved || {})[n] && (!GJ.moved_until || Date.now() / 1000 < GJ.moved_until) ? GJ.moved[n] : null);
    return id ? chById(id) : null;
  }
  function chById(id) { var S = X.S; if (!S) return null; return S.chById[id] || S.chById[(GJ.alias || {})[id]] || null; }
  /* live channel history (for "last channel") */
  var hist = [];
  W.addEventListener("p5:play", function (e) { var d = e.detail || {}; if (d.kind === "live" && d.chId && hist[hist.length - 1] !== d.chId) { hist.push(d.chId); if (hist.length > 8) hist.shift(); } });
  function lastCh() { var cur = X.player && X.player(), id = cur && cur.live ? cur.chId : null; for (var i = hist.length - 1; i >= 0; i--) if (hist[i] !== id) return hist[i]; return X.LS.getItem("cable_chid"); }
  function tune(c) { if (!c) return false; location.hash = "#/play/ch/" + c.id; return true; }
  /* volume / mute for the player (phone remote, voice, gamepad); old key cable_vol (0-100) */
  var MUTE = false;
  function vol() { var v = parseInt(X.LS.getItem("cable_vol"), 10); return isNaN(v) ? 100 : Math.max(0, Math.min(100, v)); }
  function applyVol() { var P = X.player && X.player(); if (!P || !P.v) return; try { P.v.volume = vol() / 100; P.v.muted = MUTE || !!P.castMute; } catch (e) {} }
  function setVol(v) { X.LS.setItem("cable_vol", String(Math.max(0, Math.min(100, Math.round(v))))); MUTE = false; applyVol(); X.toast("Volume " + vol()); }
  function setMute(m) { MUTE = !!m; applyVol(); X.toast(MUTE ? "Muted" : "Sound on"); }
  W.addEventListener("p5:play", function () { setTimeout(applyVol, 0); });
  /* modules ask for features other agents' modules may provide (captions, DVR, PiP...): window "p5:cmd" with detail {c, handled} */
  function cmd(c) { var d = { c: c, handled: false }; X.emit("p5:cmd", d); return d.handled; }
  function nag(what) {
    if (X.plus && X.plus.nag) return X.plus.nag(what);
    if (W.CABLE_PERKS && W.CABLE_PERKS.nag) return W.CABLE_PERKS.nag(what);
    X.toast(what + " is a Cable+ feature."); return false;
  }
  function perk() { if (X.plus && X.plus.on) return !!X.plus.on(); if (W.CABLE_PERKS && W.CABLE_PERKS.on) return !!W.CABLE_PERKS.on(); return !!(X.themes && X.themes.perksOn && X.themes.perksOn()); }
  X.dev = { script: script, qr: qr, qrLib: qrLib, tvName: tvName, mode: mode, key: key, chByNum: chByNum, chById: chById, lastCh: lastCh, tune: tune, guide: guide,
    vol: vol, setVol: setVol, muted: function () { return MUTE; }, setMute: setMute, applyVol: applyVol, cmd: cmd, nag: nag, perk: perk, rows: [] };
  /* Settings > Devices: rows other device modules push onto X.dev.rows (order kept) */
  X.settings.push({ id: "devices", title: "Devices", order: 30, rows: function () { return X.dev.rows.map(function (r) { return typeof r === "function" ? r() : r; }); } });
})();
