/* Cable Prism viewer telemetry (2026-12-31). Native port of the old app's viewers.js so the private Viewership dashboard
   (/ops-ca0e959243f4/, via ../vw.js CableVW.tel -> watch Worker /vw/e since 7e376cba; was Supabase Realtime "cable-viewers") and the cable-counts ratings worker (Studio Live/OD ratings,
   live viewer counts) count Prism screens exactly like old-app screens. Same endpoints, same payloads, same cadence, same keys:
   - dashboard messages (CableVW.tel): "hb" status (pv:2 payload) on channel change (at most every 2 s), other changes at most
     once a minute, a heartbeat every 5 min; "cv" events err / rec / play / leave-bad; "bye" on hide/leave.
   - cable-counts RPC: {d: <cable_dv>.<tab>, c, f, p, cn, cnum} every 150 s while visible, at once on channel change; On Demand
     {c:"od", s, t, y, se, ep, u, ps, du}; c:"" on hide/leave. Counts come back and are shown in the guide + player.
   - device id localStorage "cable_dv", tab id sessionStorage "cable_vtab", counts cache "cable_vw" (shared with the old app).
   No personal data: no IP lookups, no account info except the Cable account id on signed-in On Demand heartbeats (old behavior).
   Reads the Prism player through window.P5 (p5:play / p5:prog / p5:close + X.player()); never changes playback. */
(function () {
  var W = window, D = document, X = W.P5; if (!X || W.__cableTelemetry) return;
  var id = "v" + Math.random().toString(36).slice(2, 10);
  var LS = X.LS;

  /* ---------- device (user agent only; identical to viewers.js) ---------- */
  var UA = navigator.userAgent || "";
  function device(ua) {
    var d = "computer", p = "Computer", md = "", b = "Browser", m;
    var FT = { AFTMM: "Fire TV Stick 4K", AFTKA: "Fire TV Stick 4K Max", AFTKM: "Fire TV Stick 4K (2023)", AFTKRT: "Fire TV Stick 4K Max (2023)", AFTSSS: "Fire TV Stick (3rd gen)", AFTSS: "Fire TV Stick Lite", AFTT: "Fire TV Stick (2nd gen)", AFTMA: "Fire TV Cube", AFTGAZL: "Fire TV Cube (3rd gen)", AFTR: "Fire TV Cube (2nd gen)", AFTN: "Fire TV (3rd gen)" };
    if ((m = ua.match(/\b(AFT[A-Z0-9]+)/))) { d = "tv"; p = "Fire TV"; md = FT[m[1]] || m[1]; }
    else if (/AppleTV|tvOS/i.test(ua)) { d = "tv"; p = "Apple TV"; }
    else if (/Roku/i.test(ua)) { d = "tv"; p = "Roku"; }
    else if (/Tizen|SMART-TV.*Samsung|SamsungBrowser.*TV/i.test(ua)) { d = "tv"; p = "Samsung TV"; }
    else if (/Web0S|webOS|NetCast/i.test(ua)) { d = "tv"; p = "LG TV"; }
    else if (/VIZIO|SmartCast/i.test(ua)) { d = "tv"; p = "Vizio TV"; }
    else if (/VIDAA|Hisense/i.test(ua)) { d = "tv"; p = "Hisense TV"; }
    else if (/Xbox/i.test(ua)) { d = "tv"; p = "Xbox"; }
    else if (/PlayStation/i.test(ua)) { d = "tv"; p = "PlayStation"; md = (ua.match(/PlayStation ?\d/i) || [""])[0]; }
    else if (/CrKey/i.test(ua)) { d = "tv"; p = "Chromecast"; }
    else if (/GoogleTV|Android TV|BRAVIA|AndroidTV|\bonn\b|; ?(SHIELD|MiBOX|Chromecast)/i.test(ua) || /Android/.test(ua) && /\bTV\b|Large Screen|CableApp/i.test(ua)) { d = "tv"; p = "Google TV / Android TV"; md = ((ua.match(/Android [\d.]+; ?([^;)]+)/) || [])[1] || "").replace(/ Build.*/, "").slice(0, 30); }
    else if (/iPhone|iPod/.test(ua)) { d = "phone"; p = "iPhone"; }
    else if (/iPad/.test(ua) || /Macintosh/.test(ua) && navigator.maxTouchPoints > 1) { d = "tablet"; p = "iPad"; }
    else if (/Android/.test(ua)) { d = /Mobile/.test(ua) ? "phone" : "tablet"; p = d === "phone" ? "Android phone" : "Android tablet"; }
    else if (/CrOS/.test(ua)) p = "Chromebook";
    else if (/Macintosh|Mac OS X/.test(ua)) p = "Mac";
    else if (/Windows/.test(ua)) p = "Windows";
    else if (/Linux/.test(ua)) p = "Linux";
    if (/CableApp/.test(ua)) b = "Cable app";
    else if (/Silk/.test(ua)) b = "Silk";
    else if (/SamsungBrowser/.test(ua)) b = "Samsung Internet";
    else if (/Edg\//.test(ua)) b = "Edge";
    else if (/OPR\/|Opera/.test(ua)) b = "Opera";
    else if (/Firefox|FxiOS/.test(ua)) b = "Firefox";
    else if (/; wv\)/.test(ua)) b = "WebView";
    else if (/Chrome|CriOS|Chromium/.test(ua)) b = "Chrome";
    else if (/Safari/.test(ua)) b = "Safari";
    return { d: d, p: p, md: md, b: b };
  }
  var DEV = device(UA);
  if (DEV.d === "computer" && X.IS_TV) { DEV.d = "tv"; if (DEV.p === "Computer" || DEV.p === "Linux") DEV.p = "TV (other)"; }
  function installed() { try { return !!(navigator.standalone || W.matchMedia && (W.matchMedia("(display-mode: standalone)").matches || W.matchMedia("(display-mode: fullscreen)").matches)); } catch (e) { return false; } }
  var DV = (function () { try { var k = LS.getItem("cable_dv"); if (!k) { k = "d" + Math.random().toString(36).slice(2, 10); LS.setItem("cable_dv", k); } return k; } catch (e) { return id; } })();
  var TZ = ""; try { TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
  /* app version as the dashboard shows it: "p5" + the What's New version (Prism builds have no ?v= on app.js) */
  var VER = "p5", SWV = "";
  try { if (W.caches && caches.keys) caches.keys().then(function (ks) { ks.forEach(function (k) { if (/^cable-plus-v/.test(k)) SWV = k.replace("cable-plus-", ""); }); })["catch"](function () {}); } catch (e) {}
  var SS = Date.now();

  /* ---------- what this screen is watching (from the Prism player events) ---------- */
  var CUR = { kind: "", chId: "", ch: null, pg: "", vod: null };
  W.addEventListener("p5:play", function (e) {
    var d = e.detail || {};
    if (d.kind === "live") { CUR.kind = "live"; CUR.chId = d.chId; CUR.ch = X.S.chById[d.chId] || (X.S.chAll || {})[d.chId] || { id: d.chId, n: d.n, name: d.title }; CUR.pg = ""; CUR.vod = null; }
    else if (d.kind === "vod") { CUR.kind = "vod"; CUR.chId = ""; CUR.ch = null; CUR.pg = ""; CUR.vod = d; }
    try { tick(); } catch (x) {} push(); vtick();
  });
  W.addEventListener("p5:prog", function (e) { var d = e.detail || {}; if (d.chId === CUR.chId) CUR.pg = String(d.title || "").slice(0, 90); });
  W.addEventListener("p5:close", function () { CUR.kind = ""; CUR.chId = ""; CUR.ch = null; CUR.vod = null; try { tick(); } catch (x) {} push(); vtick(); });
  function P() { return X.player && X.player(); }
  function want() { // channel id this screen is watching, or "" (same rules: page visible, live player open)
    var p = P(); if (D.hidden || !p || !p.live || CUR.kind !== "live" || W.__p5asleep) return "";
    return CUR.chId || "";
  }
  function prog(cid) { if (cid === CUR.chId && CUR.pg) return CUR.pg; try { var r = X.progAt(cid, X.now()); return r && r.ti ? String(r.ti).slice(0, 90) : ""; } catch (e) { return ""; } }
  function parseSu(su) { var m = String(su || "").match(/^(?:S(\d+)\s*)?(?:E(\d+))?(?::\s*(.*))?$/); return m ? { se: +m[1] || 0, ep: +m[2] || 0, t: m[3] || "" } : { se: 0, ep: 0, t: "" }; }
  /* On Demand: same shape as viewers.js odNow(): s = series (the title itself for a movie), t = episode/movie title */
  function odNow() {
    var p = P(); if (D.hidden || !p || p.live || CUR.kind !== "vod" || !CUR.vod) return null;
    var v = CUR.vod, mv = v.k !== "s", name = String(v.title || "On Demand"), e = parseSu(v.su);
    if (mv) return { s: name.slice(0, 120), t: name.slice(0, 160), se: 0, ep: 0, y: "movie", a: 0, k: "i:" + v.ci };
    return { s: name.slice(0, 120), t: (e.t || name).slice(0, 160), se: e.se, ep: e.ep, y: "episode", a: 0, k: "i:" + v.ci };
  }
  function odTitle() { var o = odNow(); if (!o) return ""; return o.y === "movie" ? o.t.slice(0, 80) : (o.t || o.s).slice(0, 80); }
  function odKey() { if (want()) return ""; var o = odNow(); return o ? o.k : ""; }

  /* ---------- player state (read-only) ---------- */
  var hv = null, hvWait = 0, hvErr = null, hh = null;
  function hookVideo() {
    var p = P(), v = p && p.v;
    if (v && v !== hv) {
      hv = v; hvWait = 0; hvErr = null;
      v.addEventListener("waiting", function () { hvWait = Date.now(); });
      v.addEventListener("playing", function () { hvWait = 0; hvErr = null; });
      v.addEventListener("error", function () { var e = v.error; if (!e || e.code === 1 || !v.getAttribute("src") && !v.currentSrc) return; hvErr = { code: e.code, at: Date.now() };
        report("video-" + (["", "aborted", "network", "decode", "unsupported"][e.code] || "error"), "MediaError " + e.code + (e.code === 4 ? " (format not supported or blocked by CORS)" : "")); });
    }
    var h = p && p.hls;
    if (h && h !== hh && h.on && W.Hls) {
      hh = h;
      try { h.on(W.Hls.Events.ERROR, function (_, d) { if (!d || !d.fatal) return; var det = String(d.details || d.type || ""), code = d.response && d.response.code;
        report(/manifest|level/i.test(det) ? "hls-manifest" : /frag/i.test(det) ? "hls-segment" : /media|codec|buffer/i.test(det) ? "hls-decode" : "hls-error", det + (code ? " " + code : code === 0 ? " (no response: CORS/network)" : "") + " fatal"); }); } catch (e) {}
    }
  }
  function vis(el) { return !!(el && !el.hidden && el.offsetParent !== null); }
  function pstate() { // [state, kind]
    var p = P(); if (!p) return ["tuning", ""];
    if (p.locked) return ["locked", ""];
    if (p.webCh) return ["playing", "web"];
    if (p.slate || vis(p.el.querySelector("#pslate"))) return ["slate", ""];
    var v = p.v, k = CUR.ch && CUR.ch.radio ? "radio" : "hls";
    if (!v.getAttribute("src") && !p.hls || v.readyState === 0 && !v.paused) return ["tuning", ""];
    if (p.fails > 0 && (v.paused || v.readyState < 2)) return ["snow", ""];
    if (v.error && hvErr) return ["error", k];
    if (v.paused) return [v.readyState ? "paused" : "tuning", k];
    if (v.readyState < 3 || hvWait) return ["buffering", k];
    return ["playing", k];
  }

  /* ---------- telemetry state + "cv" events (as viewers.js) ---------- */
  var T = { c: "", cs: 0, st: "", sa: 0, kind: "", e: "", et: 0, ec: 0, errSince: 0, played: false, buf0: 0, tune0: 0, stallSent: 0, toSent: 0, pg: "", pgAt: 0 };
  var q = [], sentAt = {}, minute = [];
  function base() { var c = CUR.ch; return { c: T.c, n: c ? String(c.n) : "", nm: c ? c.name : "", d: DEV.d, p: DEV.p, b: DEV.b, dv: DV, sid: id }; }
  function bcast(k, extra) { var m = base(); m.k = k; m.t = Date.now(); for (var x in extra) m[x] = extra[x]; post("cv", m); }
  function report(ty, det) { // an error on the current channel, throttled: same channel+type once per 20 s, at most 12 a minute
    if (!T.c || D.hidden) return; var now = Date.now(), key = T.c + "|" + ty;
    T.e = ty; T.et = now; T.ec++; if (!T.errSince) T.errSince = now;
    if (sentAt[key] && now - sentAt[key] < 20000) return;
    minute = minute.filter(function (t) { return now - t < 60000; }); if (minute.length >= 12) return;
    sentAt[key] = now; minute.push(now); bcast("err", { ty: ty, det: String(det || "").slice(0, 120), s: T.st });
  }
  function tick() {
    var now = Date.now(); hookVideo();
    var w = want(), od = w ? "" : odTitle();
    if (w !== T.c) {
      if (T.c && T.errSince && !T.played) bcast("leave-bad", { ty: T.e, dn: now - T.errSince });
      T.c = w; T.cs = w ? now : 0; T.e = ""; T.et = 0; T.ec = 0; T.errSince = 0; T.played = false; T.buf0 = 0; T.tune0 = now; T.stallSent = 0; T.toSent = 0; T.pg = ""; T.pgAt = 0; T.st = "";
    }
    if (!w) { T.st = od ? "on-demand" : ""; T.od = od; return; }
    T.od = "";
    var ps = pstate(), st = ps[0];
    if (st !== T.st) { T.st = st; T.sa = now; T.kind = ps[1];
      if (st === "snow") report("snow", "Technical difficulties screen (all sources failed)");
      if (st === "buffering") T.buf0 = now; else T.buf0 = 0;
      if (st === "tuning") T.tune0 = now;
      if (st !== "tuning" && st !== "buffering") T.stallSent = T.toSent = 0;
    }
    if (st === "buffering" && T.buf0 && now - T.buf0 > 20000 && !T.stallSent) { T.stallSent = 1; report("stall", "buffering for 20 s+"); }
    if (st === "tuning" && now - T.tune0 > 45000 && !T.toSent) { T.toSent = 1; report("timeout", "no picture after 45 s"); }
    if (st === "playing" && now - T.sa >= 3000) {
      if (T.errSince) { bcast("rec", { ty: T.e, dn: now - T.errSince, ec: T.ec }); T.errSince = 0; T.e = ""; }
      if (!T.played) { T.played = true; bcast("play", { ttff: T.sa - T.cs }); }
    }
    if (now - T.pgAt > 60000 || !T.pg) { T.pgAt = now; var pg = prog(w); if (pg !== T.pg) T.pg = pg; }
  }
  function screenMode() { var p = P(); if (p) return p.live ? "tv" : "od"; var h = (location.hash.replace(/^#\/?/, "").split(/[\/?]/)[0]) || "home"; return h === "live" ? "guide" : h; }
  function payload() {
    var c = CUR.ch, m;
    if (T.c) m = { c: T.c, n: c ? String(c.n) : "", nm: c ? String(c.name).slice(0, 60) : "", pg: T.pg, s: T.st || "tuning", sa: T.sa, k: T.kind, cs: T.cs, e: T.e, et: T.et, ec: T.ec };
    else if (T.od) m = { c: "", od: T.od, s: "on-demand", sa: T.sa };
    else return null;
    m.pv = 2; m.d = DEV.d; m.p = DEV.p; m.md = DEV.md; m.b = DEV.b; m.pwa = installed() ? 1 : 0; m.ss = SS; m.tz = TZ; m.v = VER; m.sw = SWV; m.dv = DV;
    m.m = screenMode();
    return m;
  }

  /* Dashboard telemetry (hb / bye / cv). 2026-12-31 (7e376cba): Supabase Realtime broadcast answers 402, so like the old viewers.js
     the same messages go to Cable's watch Worker through ../vw.js (CableVW.tel -> POST /vw/e), which the Viewership dashboard reads.
     Same payloads, same cadence; queued (last 10) until vw.js is there. */
  var sent = null, lastTrack = 0, lastKey = null, lastHB = 0, nextTry = 0;
  function post(ev, p) {
    var V = W.CableVW;
    if (V && V.tel) { while (q.length) { var x = q.shift(); try { V.tel(x[0], x[1]); } catch (e) {} } try { V.tel(ev, p); } catch (e) {} }
    else { q.push([ev, p]); if (q.length > 10) q.shift(); }
  }
  function push() {
    var m = payload(), now = Date.now();
    if (!m) { if (sent !== "" && sent !== null) post("bye", { sid: id }); sent = ""; lastKey = null; return; }
    var key = JSON.stringify([m.c, m.od, m.s, m.e, m.ec, m.pg, m.pwa, m.sw, m.m]);
    var chChange = sent !== m.c + "|" + (m.od || "");
    if (chChange && m.c && !m.pg && now - T.cs < 4000) return;   /* give the player a moment to name the program (old app sends it with the change) */
    var due = now - lastHB > 300000;
    if (!due) { if (key === lastKey) return; if (now - lastTrack < (chChange ? 2000 : 60000)) return; }
    lastKey = key; lastTrack = lastHB = now; sent = m.c + "|" + (m.od || "");
    m.sid = id; post("hb", m);
  }

  /* ---------- live viewer counts + ratings (cable-counts worker, same contract as viewers.js) ---------- */
  var RPC = "https://cable-counts.cable-tv.workers.dev/", HBMS = 150000, CKEY = "cable_vw";
  var TAB = (function () { try { var k = W.sessionStorage.getItem("cable_vtab"); if (!k) { k = Math.random().toString(36).slice(2, 8); W.sessionStorage.setItem("cable_vtab", k); } return k; } catch (e) { return id.slice(1, 7); } })();
  var SCR = (DV + "." + TAB).replace(/[^A-Za-z0-9._-]/g, "").slice(0, 64);
  var raw = {}, AT = 0, okAt = 0, LIVE = false, reg = "", prevReg = "", moveSrv = 0, lastHb = 0, lastFull = 0, inflight = false, cFail = 0, cNext = 0, N = {}, lastOk = 0, lastMode = "", odReg = "";
  function adjust() { var n = {}, k; for (k in raw) n[k] = raw[k]; if (AT < moveSrv) { if (prevReg && n[prevReg] > 0) n[prevReg]--; if (reg) n[reg] = (n[reg] || 0) + 1; } return n; }
  try { var cc = JSON.parse(LS.getItem(CKEY) || "null");
    if (cc && cc.n && typeof cc.n === "object" && Date.now() - cc.t < 1800000) { raw = cc.n; AT = cc.at || 0; okAt = cc.t; LIVE = true; N = adjust(); } } catch (e) {}
  function mode() { var m = screenMode(); return m === "guide" ? "guide" : m === "home" ? "home" : m; }
  function needFull() { var md = mode(); return md === "guide" || md === "home" || Date.now() - lastFull > 120000; }
  function hb(leave) {
    var now = Date.now(), c = leave ? "" : want(), full = leave ? false : needFull(), od = leave || c ? null : odNow();
    if (!leave && (inflight || now < cNext)) return;
    if (!leave && c && c !== reg && !prog(c) && T.c === c && now - T.cs < 4000) return;
    lastHb = now; if (!leave) inflight = true;
    var bo = { d: SCR, c: c, f: full, p: c ? prog(c) : "" };
    if (c && CUR.ch && CUR.ch.id === c) { bo.cn = String(CUR.ch.name || "").slice(0, 60); bo.cnum = String(CUR.ch.n || ""); }
    if (od) { bo.c = "od"; bo.s = od.s; bo.t = od.t; bo.y = od.y; if (od.se) bo.se = od.se; if (od.ep) bo.ep = od.ep; if (od.a) bo.a = 1;
      if (!od.a) try { var ss = JSON.parse(LS.getItem("hvplus_session") || "null"), uid = ss && ss.user && ss.user.id;
        if (uid && /^cas_/.test(String(ss.access_token || "")) && /^[0-9a-f-]{36}$/i.test(uid)) bo.u = String(uid).toLowerCase(); } catch (e) {}
      try { var p = P(), bv = p && p.v; if (bv && isFinite(bv.duration) && bv.duration > 0 && bv.currentTime > 0) { bo.ps = Math.floor(bv.currentTime); bo.du = Math.floor(bv.duration); } } catch (e) {} }
    var body = JSON.stringify(bo), odk = od ? od.k : "";
    if (leave) { prevReg = reg; reg = ""; moveSrv = 0; odReg = ""; }
    var pr; try { pr = fetch(RPC, { method: "POST", keepalive: !!leave, cache: "no-store", headers: { "Content-Type": "text/plain" }, body: body }); } catch (e) { inflight = false; return; }
    if (leave) { pr["catch"](function () {}); return; }
    pr.then(function (r) { if (!r.ok) throw r.status; return r.json(); }).then(function (j) {
      inflight = false; if (!j || typeof j.n !== "object" || !j.n) throw 0;
      var t = Date.now(); cFail = 0; cNext = 0; okAt = t; LIVE = true;
      if (c !== reg) { prevReg = t - lastOk < 320000 ? reg : ""; reg = c; moveSrv = +j.now || 0; }
      odReg = odk; lastOk = t;
      if (full) { raw = j.n; lastFull = t; } else for (var k in j.n) raw[k] = j.n[k];
      AT = +j.at || 0; N = adjust();
      if (full) try { var cn = {}; for (var x in N) cn[x] = N[x]; if (reg && cn[reg] > 0) cn[reg]--; LS.setItem(CKEY, JSON.stringify({ n: cn, at: 0, t: t })); } catch (e) {}
      try { paint(); } catch (e) {}
    })["catch"](function () { inflight = false; cFail++; cNext = Date.now() + Math.min(300000, 10000 * Math.pow(2, cFail - 1)); });
  }
  function count(cid) { var v = N[cid] || 0, w = want(); if (w !== reg) { if (cid === w) v++; if (cid === reg && v > 0) v--; } return v; }
  function vtick() {
    if (D.hidden) return;
    var now = Date.now();
    if (LIVE && now - okAt > 420000) { LIVE = false; try { paint(); } catch (e) {} }
    var md = mode(), opened = md !== lastMode && (md === "guide" || md === "home"); lastMode = md;
    if (opened && now - lastFull > 10000) lastHb = 0;
    if (now - lastHb >= HBMS || (want() !== reg || odKey() !== odReg) && now - lastHb > 1500) hb();
  }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  /* counts in the Prism guide (channel column) and the live player's subtitle */
  function paint() {
    var rows = D.querySelectorAll("#grows .grow[data-ch]");
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], cid = r.getAttribute("data-ch"), g = r.querySelector(".gch"); if (!g) continue;
      var s = g.querySelector(".vw5");
      if (!LIVE) { if (s) s.parentNode.removeChild(s); continue; }
      var n = count(cid), t = fmt(n);
      if (!s) { s = D.createElement("span"); s.className = "vw5"; g.appendChild(s); }
      if (s.textContent !== t) { s.textContent = t; s.title = t + " watching now"; s.className = n ? "vw5" : "vw5 z"; }
    }
    var p = P(), ps = p && p.live && p.el.querySelector(".p-top .t");
    if (ps) {
      var b = ps.querySelector(".vw5p"), on = LIVE && !!want(), h = on ? fmt(count(want())) + " watching" : "";
      if (!b) { b = D.createElement("small"); b.className = "vw5p"; ps.appendChild(b); }
      b.hidden = !on; if (b.textContent !== h) b.textContent = h;
    }
  }

  setInterval(function () { try { vtick(); } catch (e) {} try { paint(); } catch (e) {} try { tick(); } catch (e) {} push(); }, 1000);
  D.addEventListener("visibilitychange", function () { try { tick(); } catch (e) {} push();
    if (D.hidden) { if (reg || odReg) hb(true); } else { lastHb = 0; vtick(); } });
  W.addEventListener("pagehide", function () { if (sent) post("bye", { sid: id }); sent = ""; if (reg || odReg) hb(true); });
  hb();

  W.__cableViewers = function () { var o = {}; if (!LIVE) return o; for (var k in N) if (N[k] > 0) o[k] = N[k]; return o; };
  W.__cableViewerCount = function (cid) { return LIVE ? count(cid) : null; };
  W.__cableTelemetry = function () { return { dev: DEV, payload: payload(), state: T, counts: { live: LIVE, at: AT, reg: reg, scr: SCR, n: N }, sid: id }; };
  W.__cvDevice = device; W.__cvOd = odNow;
  /* Cable Geeks "Report problem": a viewer-sent error on the current channel (dashboard error feed / Health tab) */
  W.__cvReport = function (det, ty, cid) {
    var c = CUR.ch;
    bcast("err", { c: T.c || cid || (c ? c.id : ""), ty: ty || "user-report", det: String(det || "").slice(0, 240), s: T.st || "", rep: 1 });
    return true;
  };
  X.telemetry = { device: DEV, sid: id, scr: SCR, count: function (c) { return LIVE ? count(c) : null; } };
})();
