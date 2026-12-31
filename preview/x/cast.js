/* Cable Prism: casting (2026-12-31; port of cast.js). Off on TV devices (html.tv), like the old app.
   - Safari (iPhone, iPad, Mac): AirPlay 2 through the player's own <video> (webkitShowPlaybackTargetPicker), so Apple TV and
     AirPlay TVs get the stream itself at full quality.
   - Chrome / Edge / Android: Google Cast sender SDK. Default Media Receiver CC1AD845, or a custom app id (?castapp=XXXX or
     window.CABLE_CAST_APP_ID) pointing at cast/receiver.html, which gets the old rich TUNE message for live HLS channels.
     What is cast = exactly what the Prism player plays: live HLS (LIVE stream), Cable-programmed channels (the program file
     at its live position, re-sent at every program change) and On Demand (at the current position). Channel changes follow.
   - Fallback: W3C Remote Playback API (video.remote.prompt()).
   While casting, the phone's video is paused and muted; a cast bar (device, channel, program, CH -/+, Guide, Mute, Stop)
   shows when the player is closed, and a "Casting to ..." badge in the player. Exposes P5.cast and window.CABLE_CAST. ES5. */
(function () {
  var W = window, D = document, X = W.P5; if (!X || !X.dev) return;
  var H = D.documentElement, dev = X.dev, esc = X.esc;
  var DEFAULT_APP = "CC1AD845", NS = "urn:x-cast:com.chasebdillard.cable";
  var ua = navigator.userAgent || "";
  var isSafari = (/iP(hone|ad|od)/.test(ua) || (/Safari\//.test(ua) && /Apple/.test(navigator.vendor || ""))) && !/Chrome|Chromium|CriOS|Edg|FxiOS|Android/i.test(ua);
  var st = { mode: null, available: false, active: false, deviceName: "", muted: false, key: "", appId: DEFAULT_APP, sdk: false, pos: 0 };
  (function () { var m = /[?&]castapp=([A-Z0-9]{6,12})/i.exec(location.search); if (m) st.appId = m[1].toUpperCase(); else if (W.CABLE_CAST_APP_ID) st.appId = String(W.CABLE_CAST_APP_ID); })();
  var ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17.5a3.5 3.5 0 0 1 3.5 3.5M3 13.5A7.5 7.5 0 0 1 10.5 21M3 9.6A11.4 11.4 0 0 1 14.4 21"/><path d="M6 5h13a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2.5"/></svg>';
  var ICO_AIR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 17H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-2"/><path d="m12 15 5 6H7z"/></svg>';
  function P() { return X.player && X.player(); }
  function vid() { var p = P(); return p && p.v; }
  function abs(u) { try { return new URL(u, location.href).href; } catch (e) { return u; } }

  /* what the player is showing right now, as something a TV can play */
  function media() {
    var p = P(); if (!p || p.slate || !p.srcs || !p.srcs.length) return null;
    var u = abs(p.srcs[p.si] || p.srcs[0]), hls = /\.m3u8(\?|$)/i.test(u), c = p.live ? dev.chById(p.chId) : null;
    var title = ((D.getElementById("pnow") || {}).textContent || (D.getElementById("pt") || {}).textContent || "")
      .replace(/[\s._-]+(EAC3|E?AC-?3|DDP?\s?\d|AAC\d?|x\.?26[45]|H\.?26[45]|HEVC|10bit|\d{3,4}p|WEB[- .]?(DL|Rip)?|BluRay|BRRip|DVDRip|HDTV|XviD|AMZN|NF)\b.*$/i, "").trim();   /* same tag clean-up as the app's ctitle() */
    var sub = c ? "CH " + c.n + " \u00b7 " + c.name : (D.getElementById("ps") || {}).textContent || "On Demand";
    var pos = 0; try { pos = p.live ? (hls ? 0 : Math.max(0, p.pos ? p.pos() : 0)) : (p.v.currentTime || 0); } catch (e) {}
    return { url: u, hls: hls, live: !!p.live, liveStream: !!(p.live && hls), pos: pos, title: title || (c ? c.name : "Cable"), sub: sub, c: c,
      logo: c ? abs(X.U5("../logos/" + c.id + ".png")) : "", key: (p.live ? "ch:" + p.chId + ":" : "v:") + u, srcs: p.srcs.map(abs) };
  }
  function info(m) { var c = m.c; return c ? { id: c.id, n: c.n, name: c.name, call: c.call || "", title: m.title, sub: m.sub, logo: m.logo, hls: m.liveStream ? m.srcs.filter(function (u) { return /\.m3u8/i.test(u); }) : null } : null; }

  /* ---------- UI: player button + badge, cast bar ---------- */
  function sync() {
    var show = st.available && !H.classList.contains("tv"), air = st.mode === "airplay";
    X.$$(".cs5-b").forEach(function (b) { b.hidden = !show; b.classList.toggle("on", !!st.active); b.setAttribute("aria-pressed", st.active ? "true" : "false"); b.setAttribute("aria-label", air ? "AirPlay to TV" : "Cast to TV"); b.innerHTML = air ? ICO_AIR : ICO; });
    var bd = D.getElementById("cs5-badge"), pl = X.$("#pl");
    if (pl) { if (st.active && st.mode === "cast") { if (!bd) { bd = D.createElement("div"); bd.id = "cs5-badge"; bd.className = "cs5-badge"; pl.appendChild(bd); } bd.textContent = "Casting to " + (st.deviceName || "TV"); } else if (bd) bd.remove(); }
    bar();
  }
  function bar() {
    var b = D.getElementById("cs5-bar"), on = st.active && st.mode === "cast" && !P();
    if (!on) { if (b) b.remove(); return; }
    if (!b) {
      b = D.createElement("div"); b.id = "cs5-bar"; b.className = "cs5-bar"; b.setAttribute("role", "region"); b.setAttribute("aria-label", "Casting");
      b.innerHTML = '<img class="cs5-logo" alt="" hidden><div class="cs5-t"><small class="cs5-dev"></small><b class="cs5-ttl"></b><small class="cs5-ch"></small></div>' +
        '<div class="cs5-btns"><button type="button" class="iconbtn" data-cb="down" aria-label="Channel down">' + X.ICON.down + '</button><button type="button" class="iconbtn" data-cb="up" aria-label="Channel up">' + X.ICON.up + "</button>" +
        '<button type="button" class="iconbtn" data-cb="open" aria-label="Open player">' + X.ICON.play + '</button><button type="button" class="btn sec" data-cb="mute">Mute</button><button type="button" class="btn sec" data-cb="stop">Stop</button></div>';
      b.addEventListener("click", function (e) { var t = e.target.closest("[data-cb]"); if (!t) return; var a = t.getAttribute("data-cb"); if (a === "stop") stopCast(); else if (a === "mute") toggleMute(); else if (a === "open") reopen(); else stepCh(a === "up" ? 1 : -1); });
      D.body.appendChild(b);
    }
    var m = st.last || {}, lg = b.querySelector(".cs5-logo");
    b.querySelector(".cs5-dev").textContent = "Casting to " + (st.deviceName || "TV");
    b.querySelector(".cs5-ttl").textContent = m.title || "";
    b.querySelector(".cs5-ch").textContent = m.sub || "";
    if (m.logo) { if (lg.getAttribute("src") !== m.logo) lg.src = m.logo; lg.hidden = false; } else lg.hidden = true;
    var live = !!(m.live && m.c); X.$$('[data-cb="up"],[data-cb="down"]', b).forEach(function (x) { x.hidden = !live; });
    b.querySelector('[data-cb="mute"]').textContent = st.muted ? "Unmute" : "Mute";
  }
  function reopen() { var m = st.last; if (m && m.c) location.hash = "#/play/ch/" + m.c.id; else if (st.lastHash) location.hash = st.lastHash; }
  function stepCh(d) {
    var m = st.last, S = X.S; if (!m || !m.c || !S) return;
    var i = S.ch.map(function (c) { return c.id; }).indexOf(m.c.id); if (i < 0) return;
    var c = S.ch[(i + d + S.ch.length) % S.ch.length]; location.hash = "#/play/ch/" + c.id;   /* the player opens, the cast follows */
  }

  /* ---------- AirPlay (Safari) ---------- */
  function hookAir(v) {
    if (!v || v.__cs5) return; v.__cs5 = 1;
    v.setAttribute("x-webkit-airplay", "allow"); try { v.disableRemotePlayback = false; } catch (e) {}
    v.addEventListener("webkitplaybacktargetavailabilitychanged", function (ev) { st.mode = "airplay"; st.available = ev.availability === "available"; sync(); });
    v.addEventListener("webkitcurrentplaybacktargetiswirelesschanged", function () { var w = !!v.webkitCurrentPlaybackTargetIsWireless; st.active = w; st.deviceName = w ? "TV" : ""; sync(); if (w) X.toast("AirPlay connected"); });
  }
  function airplay() {
    var v = vid(); if (!v || typeof v.webkitShowPlaybackTargetPicker !== "function") return X.toast("AirPlay needs Safari on iPhone, iPad or Mac");
    if (/^blob:/i.test(v.currentSrc || "")) X.toast("Start the AirPlay picker again once the stream is playing");
    try { v.webkitShowPlaybackTargetPicker(); } catch (e) { X.toast("Couldn\u2019t open AirPlay \u2014 try Control Center \u203a AirPlay"); }
  }

  /* ---------- Google Cast ---------- */
  function ctx() { return W.cast && W.cast.framework ? W.cast.framework.CastContext.getInstance() : null; }
  function sess() { var c = ctx(); return c ? c.getCurrentSession() : null; }
  function holdLocal(on) {
    var p = P(); if (!p) return;
    p.castMute = !!on;
    try { if (on) { p.user = true; p.v.muted = true; if (!p.v.paused) p.v.pause(); } else { p.user = false; p.v.muted = dev.muted(); if (p.v.paused) { if (p.live) X.act("pp"); else { if (st.pos && !p.live) p.v.currentTime = st.pos; p.v.play()["catch"](function () {}); } } } } catch (e) {}
  }
  function load(force) {
    var s = sess(); if (!s) return;
    var m = media(); if (!m) { if (P() && P().slate) X.toast("Nothing to cast during this break"); return; }
    if (!force && m.key === st.key) return;
    st.key = m.key; st.last = m; st.lastHash = location.hash; holdLocal(true); sync();
    if (st.appId !== DEFAULT_APP && m.liveStream && typeof s.sendMessage === "function") { try { s.sendMessage(NS, { type: "TUNE", ch: info(m) })["catch"](function () {}); return; } catch (e) {} }
    var cm = W.chrome && W.chrome.cast && W.chrome.cast.media; if (!cm) return;
    try {
      var mi = new cm.MediaInfo(m.url, m.hls ? "application/x-mpegurl" : "video/mp4");
      mi.streamType = cm.StreamType ? (m.liveStream ? cm.StreamType.LIVE : cm.StreamType.BUFFERED) : (m.liveStream ? "LIVE" : "BUFFERED");
      if (m.hls && cm.HlsSegmentFormat) mi.hlsSegmentFormat = cm.HlsSegmentFormat.TS;
      var meta = new cm.GenericMediaMetadata(); meta.title = m.title; meta.subtitle = m.sub;
      if (m.logo && W.chrome.cast.Image) meta.images = [new W.chrome.cast.Image(m.logo)];
      mi.metadata = meta; mi.customData = { cable: info(m) };
      var req = new cm.LoadRequest(mi); req.autoplay = true; if (!m.liveStream && m.pos > 1) req.currentTime = m.pos;
      s.loadMedia(req).then(function () { holdLocal(true); }, function () {
        var p = P(); if (p && p.srcs && p.si + 1 < p.srcs.length && st.key === m.key) { st.key = ""; p.si++; load(true); return; }   /* next source, like the player's own fallback */
        X.toast("The TV couldn\u2019t play this \u2014 try another channel");
      });
    } catch (e) {}
  }
  function onSession(s) {
    if (s) {
      st.mode = "cast"; st.available = true; st.active = true; st.muted = false;
      try { var d = s.getCastDevice && s.getCastDevice(); st.deviceName = (d && d.friendlyName) || "TV"; } catch (e) { st.deviceName = "TV"; }
      X.toast("Casting to " + st.deviceName); st.key = ""; load(true); sync();
    } else {
      var was = st.active && st.mode === "cast";
      try { var ms = st.ms; if (ms && ms.getEstimatedTime) st.pos = ms.getEstimatedTime(); } catch (e) {}
      st.active = false; st.deviceName = ""; st.key = ""; holdLocal(false); sync();
      if (was) X.toast("Stopped casting");
    }
  }
  function setup() {
    var c = ctx(); if (!c || st.sdk) return; st.sdk = true;
    try { c.setOptions({ receiverApplicationId: st.appId, autoJoinPolicy: W.chrome && W.chrome.cast && W.chrome.cast.AutoJoinPolicy ? W.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED : "origin_scoped" }); } catch (e) {}
    var E = W.cast.framework.CastContextEventType, CS = W.cast.framework.CastState, SS = W.cast.framework.SessionState;
    function avail(cs) { if (st.mode === "airplay") return; st.mode = "cast"; st.available = cs !== CS.NO_DEVICES_AVAILABLE; sync(); }
    try { avail(c.getCastState()); } catch (e) {}
    c.addEventListener(E.CAST_STATE_CHANGED, function (ev) { if (ev) avail(ev.castState); });
    c.addEventListener(E.SESSION_STATE_CHANGED, function (ev) { if (!ev) return; if (ev.sessionState === SS.SESSION_STARTED || ev.sessionState === SS.SESSION_RESUMED) onSession(c.getCurrentSession()); else if (ev.sessionState === SS.SESSION_ENDED) onSession(null); });
    if (c.getCurrentSession()) onSession(c.getCurrentSession());
  }
  function initCast() {
    if (isSafari) return;
    if (W.cast && W.cast.framework) return setup();
    var prev = W.__onGCastApiAvailable;
    W.__onGCastApiAvailable = function (ok) { if (typeof prev === "function") try { prev(ok); } catch (e) {} if (ok) setup(); };
    if (W.chrome || /Chrome|Edg|Android/i.test(ua)) { var s = D.createElement("script"); s.src = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1"; s.async = true; D.head.appendChild(s); }
  }
  function castPick() { var c = ctx(); if (!c) return; try { c.requestSession().then(function () { onSession(c.getCurrentSession()); }, function (err) { if (err && err !== "cancel") X.toast("Couldn\u2019t connect to the Cast device"); }); } catch (e) {} }
  function stopCast() {
    var c = ctx(); try { var s = sess(); st.ms = s && s.getMediaSession && s.getMediaSession(); } catch (e) {}
    if (c && c.endCurrentSession) { try { c.endCurrentSession(true); } catch (e) {} } else { var s2 = sess(); if (s2 && s2.endSession) try { s2.endSession(true); } catch (e) {} }
    onSession(null);
  }
  function toggleMute() { var s = sess(); if (!s || !s.setMute) return; st.muted = !st.muted; try { s.setMute(st.muted)["catch"](function () {}); } catch (e) {} bar(); }

  /* ---------- Remote Playback API fallback ---------- */
  function hookRemote(v) {
    if (!v || !v.remote || v.__cs5r || st.mode === "cast" || st.mode === "airplay") return; v.__cs5r = 1;
    try { v.remote.watchAvailability(function (a) { if (st.mode && st.mode !== "remote") return; st.mode = "remote"; st.available = !!a; sync(); })["catch"](function () {}); } catch (e) {}
    v.remote.addEventListener("connect", function () { if (st.mode !== "remote") return; st.active = true; st.deviceName = "TV"; sync(); });
    v.remote.addEventListener("disconnect", function () { if (st.mode !== "remote") return; st.active = false; st.deviceName = ""; sync(); });
  }

  function openPicker() {
    if (st.mode === "airplay") return airplay();
    if (st.mode === "cast") return st.active ? stopAsk() : castPick();
    if (st.mode === "remote") { var v = vid(); if (v && v.remote) v.remote.prompt()["catch"](function () {}); return; }
    X.toast("No AirPlay or Google Cast device found on this Wi-Fi");
  }
  function stopAsk() {
    var L = X.layer("cs5-l", '<div class="dv5-box cs5-box"><div class="dv5-tx"><h2>Casting to ' + esc(st.deviceName || "TV") + '</h2><p class="dv5-sub">' + esc((st.last || {}).title || "") + '</p><div class="dv5-btns"><button type="button" class="btn pri" data-c="stop" data-first>Stop casting</button><button type="button" class="btn sec" data-c="mute">' + (st.muted ? "Unmute TV" : "Mute TV") + '</button><button type="button" class="btn sec" data-c="x">Keep casting</button></div></div></div>', { back: function () { L.close(); } });
    L.el.addEventListener("click", function (e) { var b = e.target.closest("[data-c]"); if (!b) { if (e.target === L.el) L.close(); return; } var a = b.getAttribute("data-c"); L.close(); if (a === "stop") stopCast(); else if (a === "mute") toggleMute(); });
    X.focusFirst(L.el);
  }

  /* player hooks: button, AirPlay/Remote Playback on each new <video>, follow channel / program / title changes */
  function onPlayer() {
    setTimeout(function () {
      var top = X.$("#pl .p-top"); if (!top) return;
      if (!X.$(".cs5-b", top)) { var b = D.createElement("button"); b.type = "button"; b.className = "iconbtn cs5-b"; b.hidden = true; b.addEventListener("click", function (e) { e.stopPropagation(); openPicker(); }); var g = X.$('[data-pa="guide"]', top); top.insertBefore(b, g || null); }
      var v = vid(); if (st.mode === "airplay" || isSafari) { if (initAir(v)) {} } else hookRemote(v);
      sync();
      if (st.active && st.mode === "cast") { st.key = ""; setTimeout(function () { load(false); }, 600); }
    }, 0);
  }
  function initAir(v) {
    if (!v) return false;
    if (typeof v.webkitShowPlaybackTargetPicker !== "function" && !("WebKitPlaybackTargetAvailabilityEvent" in W)) return false;
    hookAir(v); st.mode = "airplay"; if (typeof v.webkitShowPlaybackTargetPicker === "function") st.available = true; return true;
  }
  if (!H.classList.contains("tv")) {
    W.addEventListener("p5:play", onPlayer);
    W.addEventListener("p5:prog", function () { if (st.active && st.mode === "cast") setTimeout(function () { load(false); }, 400); });
    W.addEventListener("p5:close", function () { setTimeout(sync, 0); });
    setInterval(function () { var p = P(); if (st.active && st.mode === "cast" && p && p.v && !p.v.paused) holdLocal(true); }, 1000);
    if (!isSafari) initCast();
  }
  X.cast = W.CABLE_CAST = { open: openPicker, stop: stopCast, status: function () { var o = {}, k; for (k in st) if (k !== "last" && k !== "ms") o[k] = st[k]; return o; }, available: function () { return !!st.available; }, _sync: sync, _media: media };
})();
