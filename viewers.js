/* Live viewer counts per channel (2026-11-30, Chase). Supabase Realtime presence on the shared project, publishable key only, no table.
   Each open, visible Cable screen tracks the channel it is on; counts show small in the info banner and the guide's channel column.
   2026-12-14 telemetry v2 (for the private Cable Viewership dashboard): presence also carries channel number/name, device class + platform
   (from the user agent only), browser, installed-app flag, player state, what's on, session/channel start, timezone and app version.
   Playback problems (snow fallback, HLS/video/YouTube errors, stalls, tune timeouts) and recoveries go out as "cv" broadcasts on the same
   channel. No personal data: no IP lookups, no account info; the device id is a random string kept in localStorage.
   Everything here only READS the player (DOM, CABLE.S, CABLE_LOG); it never changes playback. */
(function () {
  var W = window, SB = "https://cubbuiahnhgfpdeubldu.supabase.co", SBK = "sb_publishable_Sj8SNl5Zi0AwjxsIrNGNtQ_B--yHhYi";
  var id = "v" + Math.random().toString(36).slice(2, 10), cli = null, chan = null, ready = false, sent = null, N = {};
  var libP = null, libFail = 0, libNext = 0;
  function lib() {
    if (W.supabase && W.supabase.createClient) return Promise.resolve();
    if (libP) return libP;
    if (libFail >= 3 || Date.now() < libNext) return Promise.reject();
    libP = new Promise(function (res, rej) { var s = document.createElement("script"); s.src = "supabase.min.js?v=1";
      s.onload = function () { libP = null; if (W.supabase && W.supabase.createClient) res(); else { libFail++; libNext = Date.now() + 60000; rej(); } };
      s.onerror = function () { libP = null; libFail++; libNext = Date.now() + 60000; if (s.parentNode) s.parentNode.removeChild(s); rej(); }; document.head.appendChild(s); });
    return libP;
  }

  /* ---------- device (user agent only) ---------- */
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
    if (d === "computer" && W.CABLE_TVMODE) d = "tv";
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
  if (DEV.d === "computer" && document.documentElement.classList.contains("tv")) { DEV.d = "tv"; if (DEV.p === "Computer" || DEV.p === "Linux") DEV.p = "TV (other)"; }
  function installed() { try { return !!(navigator.standalone || W.matchMedia && (W.matchMedia("(display-mode: standalone)").matches || W.matchMedia("(display-mode: fullscreen)").matches)); } catch (e) { return false; } }
  var DV = (function () { try { var k = localStorage.getItem("cable_dv"); if (!k) { k = "d" + Math.random().toString(36).slice(2, 10); localStorage.setItem("cable_dv", k); } return k; } catch (e) { return id; } })();
  var TZ = ""; try { TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
  var VER = (function () { var s = document.querySelector('script[src*="app.js?v="]'); return s ? (s.getAttribute("src").match(/v=([0-9a-z]+)/) || [])[1] || "" : ""; })(), SWV = "";
  try { if (W.caches && caches.keys) caches.keys().then(function (ks) { ks.forEach(function (k) { if (/^cable-plus-v/.test(k)) SWV = k.replace("cable-plus-", ""); }); }).catch(function () {}); } catch (e) {}
  var SS = Date.now();

  /* ---------- player state (read-only) ---------- */
  function vis(sel) { var e = document.querySelector(sel); return !!(e && !e.hidden); }
  var hv = null, hvWait = 0, hvErr = null;
  function hookVideo() {
    if (hv) return; hv = document.getElementById("hls"); if (!hv) return;
    hv.addEventListener("waiting", function () { hvWait = Date.now(); });
    hv.addEventListener("playing", function () { hvWait = 0; hvErr = null; });
    hv.addEventListener("error", function () { var e = hv.error; if (!e || e.code === 1 || !hv.getAttribute("src") && !hv.currentSrc) return; hvErr = { code: e.code, at: Date.now() };
      report("video-" + (["", "aborted", "network", "decode", "unsupported"][e.code] || "error"), "MediaError " + e.code + (e.code === 4 ? " (format not supported or blocked by CORS)" : "")); });
  }
  function pstate() { // returns [state, kind]
    var C = W.CABLE, S = C.S, pl = S.playing || "", k = "yt";
    if (vis("#snow")) return ["snow", ""];
    if (/^lock:/.test(pl)) return ["locked", ""];
    if (/^bump:/.test(pl)) return ["intermission", ""];
    if (vis("#ovslate")) return ["slate", ""];
    if (vis("#cover")) return ["tuning", ""];
    if (/^web:/.test(pl) || vis("#web")) return ["playing", "web"];
    if (vis(".rmbp") || vis(".rmbi")) return [S.picOK ? "playing" : "tuning", "rumble"];
    var ra = document.getElementById("radio-audio"), v = ra && !ra.hidden ? ra : hv && !hv.hidden ? hv : null;
    if (v) { k = v === ra ? "radio" : "hls";
      if (v.error && hvErr) return ["error", k]; if (v.paused) return [v.readyState ? "paused" : "tuning", k];
      if (v.readyState < 3 || hvWait) return ["buffering", k]; return [v === ra || v.style.opacity === "1" ? "playing" : "tuning", k]; }
    var P = C.YTP && C.YTP(), st = -9; try { st = P && P.getPlayerState ? P.getPlayerState() : -9; } catch (e) {}
    if (st === 1) return [S.picOK ? "playing" : "tuning", k]; if (st === 3) return ["buffering", k]; if (st === 2) return ["paused", k];
    return [S.picOK ? "playing" : "tuning", k];
  }
  function want() { // channel id this screen is watching, or "" when not watching a channel
    var C = W.CABLE; if (!C || !C.S || !C.S.started || document.hidden || C.S.vod || C.S.asleep || W.__cxTS) return "";
    var c = C.CH[C.S.ch]; return c ? c.id : "";
  }
  function odTitle() { var C = W.CABLE, v = C && C.S && C.S.vod; if (!v || document.hidden) return ""; try { if (v.lr) return "Recording: " + (v.lr.name || v.lr.id || ""); if (v.i >= 0 && C.V) return String(C.V(v.i).t || "On Demand").slice(0, 80); } catch (e) {} return "On Demand"; }
  /* 2026-12-22 (Chase): On Demand ratings. While an On Demand title plays (same rules as live: page visible, Cable started,
     not asleep), the same 150 s heartbeat reports c:"od" with s = series (the title itself for a movie), t = episode/movie
     title, se/ep = season/episode, y = movie|episode|dvr|other. After Dark titles (catalog links ending "#ad") are sent only
     as "After Dark" (a:1), never by name. Going back to live TV / stopping returns to normal channel reporting. */
  function odNow() {
    var C = W.CABLE; if (!C || !C.S || !C.S.started || document.hidden || C.S.asleep || W.__cxTS) return null;
    var v = C.S.vod; if (!v) return null;
    try {
      if (v.lr) { var lr = v.lr, lt = String(lr.t || lr.name || "Recording"); return { s: lt.slice(0, 120), t: lt.slice(0, 160), se: 0, ep: 0, y: "dvr", a: 0, k: "lr:" + (lr.id || lt) }; }
      if (!(v.i >= 0) || !C.V) return null;
      var r = C.V(v.i) || {}, id = String(r.id || v.id || "");
      if (/#ad$/.test(id) || /#ad$/.test(String(v.id || ""))) return { s: "After Dark", t: "After Dark", se: 0, ep: 0, y: "other", a: 1, k: "ad:" + v.i };
      var sh = r.sh >= 0 && C.shows ? C.shows()[r.sh] : null, sn = sh && sh.n ? String(sh.n) : "", tt = String(r.t || "");
      var mv = r.ty === "M";
      return { s: (mv || !sn ? tt || sn || "On Demand" : sn).slice(0, 120), t: (tt || sn || "On Demand").slice(0, 160), se: mv ? 0 : +r.s || 0, ep: mv ? 0 : +r.e || 0,
        y: mv ? "movie" : sn ? "episode" : "other", a: 0, k: "i:" + v.i };
    } catch (e) { return null; }
  }
  function odKey() { if (want()) return ""; var o = odNow(); return o ? o.k : ""; }
  function prog(cid) { try { var r = W.__cableProgAt && W.__cableProgAt(cid, (W.__cableNow ? W.__cableNow() : Date.now()) / 1e3); return r && r.t ? String(r.t).slice(0, 90) : ""; } catch (e) { return ""; } }

  /* ---------- telemetry state ---------- */
  var T = { c: "", cs: 0, st: "", sa: 0, kind: "", e: "", et: 0, ec: 0, errSince: 0, played: false, buf0: 0, tune0: 0, stallSent: 0, toSent: 0, pg: "", pgAt: 0 };
  var q = [], sentAt = {}, minute = [], logIdx = 0;
  function base() { var C = W.CABLE, c = C && C.CH[C.S.ch]; return { c: T.c, n: c ? String(c.n) : "", nm: c ? c.name : "", d: DEV.d, p: DEV.p, b: DEV.b, dv: DV, sid: id }; }
  function bcast(k, extra) {
    var m = base(); m.k = k; m.t = Date.now(); for (var x in extra) m[x] = extra[x];
    if (ready && chan) { try { chan.send({ type: "broadcast", event: "cv", payload: m }); } catch (e) {} } else { q.push(m); if (q.length > 10) q.shift(); }
  }
  function report(ty, det) { // an error on the current channel, throttled: same channel+type once per 20 s, at most 12 a minute
    if (!T.c || document.hidden) return; var now = Date.now(), key = T.c + "|" + ty;
    T.e = ty; T.et = now; T.ec++; if (!T.errSince) T.errSince = now; T.dirty = 1;
    if (sentAt[key] && now - sentAt[key] < 20000) return;
    minute = minute.filter(function (t) { return now - t < 60000; }); if (minute.length >= 12) return;
    sentAt[key] = now; minute.push(now); bcast("err", { ty: ty, det: String(det || "").slice(0, 120), s: T.st });
  }
  function readLog() { // new CABLE_LOG entries since last tick (read by index; the array is never modified)
    var L = W.CABLE_LOG; if (!L) return; if (logIdx > L.length) logIdx = 0;
    for (; logIdx < L.length; logIdx++) { var e = L[logIdx]; if (!e) continue;
      if (e[0] === "hlserr") report(/manifest|level/i.test(e[2]) ? "hls-manifest" : /frag/i.test(e[2]) ? "hls-segment" : /media|codec|buffer/i.test(e[2]) ? "hls-decode" : "hls-error", e[2] + (e[3] ? " " + e[3] : e[3] === 0 ? " (no response: CORS/network)" : "") + (e[4] ? " fatal" : ""));
      else if (e[0] === "error") report("youtube-" + e[1], "YouTube error " + e[1]);
      else if (e[0] === "bad" && e[2]) report("bad-" + e[2], "video marked bad: " + e[2]);
      else if (e[0] === "lrec-master-fail") {}
    }
  }
  function tick() {
    var C = W.CABLE, now = Date.now(); hookVideo(); readLog();
    var w = want(), od = w ? "" : odTitle();
    if (w !== T.c) { // channel change (or stopped watching)
      if (T.c && T.errSince && !T.played) bcast("leave-bad", { ty: T.e, dn: now - T.errSince });
      T.c = w; T.cs = w ? now : 0; T.e = ""; T.et = 0; T.ec = 0; T.errSince = 0; T.played = false; T.buf0 = 0; T.tune0 = now; T.stallSent = 0; T.toSent = 0; T.pg = ""; T.pgAt = 0; T.st = ""; T.dirty = 1;
    }
    if (!w) { T.st = od ? "on-demand" : ""; T.od = od; return; }
    var ps = pstate(), st = ps[0];
    if (st !== T.st) { var was = T.st; T.st = st; T.sa = now; T.kind = ps[1]; T.dirty = 1;
      if (st === "snow") report("snow", "Technical difficulties screen (all sources failed)");
      if (st === "buffering") T.buf0 = now; else T.buf0 = 0;
      if (st === "tuning") T.tune0 = now;
      if (st !== "tuning" && st !== "buffering") T.stallSent = T.toSent = 0;
      void was;
    }
    if (st === "buffering" && T.buf0 && now - T.buf0 > 20000 && !T.stallSent) { T.stallSent = 1; report("stall", "buffering for 20 s+"); }
    if (st === "tuning" && now - T.tune0 > 45000 && !T.toSent) { T.toSent = 1; report("timeout", "no picture after 45 s"); }
    if (st === "playing" && now - T.sa >= 3000) {
      if (T.errSince) { bcast("rec", { ty: T.e, dn: now - T.errSince, ec: T.ec }); T.errSince = 0; T.e = ""; T.dirty = 1; }
      if (!T.played) { T.played = true; bcast("play", { ttff: T.sa - T.cs }); }
    }
    if (now - T.pgAt > 60000) { T.pgAt = now; var pg = prog(w); if (pg !== T.pg) { T.pg = pg; T.dirty = 1; } }
  }
  function payload() {
    var C = W.CABLE, c = C && C.CH[C.S.ch], m;
    if (T.c) m = { c: T.c, n: c ? String(c.n) : "", nm: c ? String(c.name).slice(0, 60) : "", pg: T.pg, s: T.st || "tuning", sa: T.sa, k: T.kind, cs: T.cs, e: T.e, et: T.et, ec: T.ec };
    else if (T.od) m = { c: "", od: T.od, s: "on-demand", sa: T.sa };
    else return null;
    m.pv = 2; m.d = DEV.d; m.p = DEV.p; m.md = DEV.md; m.b = DEV.b; m.pwa = installed() ? 1 : 0; m.ss = SS; m.tz = TZ; m.v = VER; m.sw = SWV; m.dv = DV;
    try { m.m = C.S.mode || ""; } catch (e) {}
    return m;
  }

  /* 2026-12-16 (Chase): stay on the free plan and stop showing viewer counts to viewers. Screens no longer open a Realtime
     websocket or join presence (that fanned every screen's update out to every other screen: 21M messages in 2 days, 200+
     connections). Each screen now POSTs its status to Realtime's HTTP broadcast endpoint: on channel change (at most every
     20 s), other changes at most once a minute, and a heartbeat every 5 min. Only the private Viewership dashboard listens. */
  var BURL = SB + "/realtime/v1/api/broadcast", lastTrack = 0, lastKey = null, lastHB = 0, failN = 0, nextTry = 0;
  function post(ev, p) {
    if (Date.now() < nextTry) return;
    try { fetch(BURL, { method: "POST", keepalive: true, headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ messages: [{ topic: "cable-viewers", event: ev, payload: p, private: false }] }) })
      .then(function (r) { if (r.ok) failN = 0; else if (++failN >= 3) { failN = 0; nextTry = Date.now() + 300000; } })
      .catch(function () { if (++failN >= 3) { failN = 0; nextTry = Date.now() + 300000; } }); } catch (e) {}
  }
  ready = true;
  chan = { send: function (o) { post(o.event, o.payload); } };
  function push() {
    var m = payload(), now = Date.now();
    if (q.length) while (q.length) post("cv", q.shift());
    if (!m) { if (sent !== "" && sent !== null) post("bye", { sid: id }); sent = ""; lastKey = null; return; }
    var key = JSON.stringify([m.c, m.od, m.s, m.e, m.ec, m.pg, m.pwa, m.sw, m.m]);
    var chChange = sent !== m.c + "|" + (m.od || "");
    var due = now - lastHB > 300000;
    if (!due) { if (key === lastKey) return; if (now - lastTrack < (chChange ? 2000 : 60000)) return; }
    lastKey = key; lastTrack = lastHB = now; sent = m.c + "|" + (m.od || ""); T.dirty = 0;
    m.sid = id; post("hb", m);
  }

  /* ---------- live viewer counts (2026-12-19, Chase: "If there are 37 people watching Cable Wrestling, I wanna know
     that. Always. The second I open the app and go to the guide. Every channel.")
     One aggregate in Postgres (supabase/migrations/20261219_viewer_counts.sql). Every screen calls ONE RPC,
     cable_hb(d, c, f): every 45 s while visible, at once on channel change, at start, when the guide/Home opens, and
     d + c='' on hide/leave. The reply is the counts object for all channels ({at, now, n:{id:screens}}), recomputed
     server-side at most every 5 s; a screen counts while its last heartbeat is < 90 s old. Nothing is pushed to
     anyone, so cost grows linearly with screens. Full-screen players ask for just their own channel (f=false).
     The last full counts are cached in localStorage (30 min) so the guide has numbers the instant it opens.
     Until the backend has answered (or after 3 min without an answer) counts are hidden, never guessed. ---------- */
  var RPC = "https://cable-counts.cable-tv.workers.dev/", HBMS = 150000, CKEY = "cable_vw";
  var TAB = (function () { try { var k = sessionStorage.getItem("cable_vtab"); if (!k) { k = Math.random().toString(36).slice(2, 8); sessionStorage.setItem("cable_vtab", k); } return k; } catch (e) { return id.slice(1, 7); } })();
  var SCR = (DV + "." + TAB).replace(/[^A-Za-z0-9._-]/g, "").slice(0, 64);
  var raw = {}, AT = 0, okAt = 0, LIVE = false, reg = "", prevReg = "", moveSrv = 0, lastHb = 0, lastFull = 0, inflight = false, cFail = 0, cNext = 0;
  function adjust() { // the aggregate may predate this screen's own last move: correct for it (exact for self)
    var n = {}, k; for (k in raw) n[k] = raw[k];
    if (AT < moveSrv) { if (prevReg && n[prevReg] > 0) n[prevReg]--; if (reg) n[reg] = (n[reg] || 0) + 1; }
    return n;
  }
  try { var cc = JSON.parse(localStorage.getItem(CKEY) || "null");
    if (cc && cc.n && typeof cc.n === "object" && Date.now() - cc.t < 1800000) { raw = cc.n; AT = cc.at || 0; okAt = cc.t; LIVE = true; N = adjust(); } } catch (e) {}
  function mode() { var t = document.getElementById("tv"); return t ? t.getAttribute("data-mode") || "" : ""; }
  function needFull() { var md = mode(); return md === "guide" || md === "home" || !md || Date.now() - lastFull > 120000; }
  function hb(leave) {
    var now = Date.now(), c = leave ? "" : want(), full = leave ? false : needFull(), od = leave || c ? null : odNow();
    if (!leave && (inflight || now < cNext)) return;
    lastHb = now; if (!leave) inflight = true;
    var bo = { d: SCR, c: c, f: full, p: c ? prog(c) : "" };
    if (c) { try { var ch = W.CABLE.CH[W.CABLE.S.ch]; if (ch && ch.id === c) { bo.cn = String(ch.name || "").slice(0, 60); bo.cnum = String(ch.n || ""); } } catch (e) {} }
    if (od) { bo.c = "od"; bo.s = od.s; bo.t = od.t; bo.y = od.y; if (od.se) bo.se = od.se; if (od.ep) bo.ep = od.ep; if (od.a) bo.a = 1;
      /* 2026-12-23 (Chase, On Demand Studio): signed-in viewers also send their Cable account id (u; never for After Dark), and every On Demand
         heartbeat sends how far into the title it is (ps) and its length (du), in whole seconds. Nothing else. */
      if (!od.a) try { var ss = JSON.parse(localStorage.getItem("hvplus_session") || "null"), uid = ss && ss.user && ss.user.id;
        if (uid && /^cas_/.test(String(ss.access_token || "")) && /^[0-9a-f-]{36}$/i.test(uid)) bo.u = String(uid).toLowerCase(); } catch (e) {}
      try { var vs = document.getElementsByTagName("video"), bv = null;
        for (var vi = 0; vi < vs.length; vi++) { var vv = vs[vi]; if (isFinite(vv.duration) && vv.duration > 0 && vv.currentTime > 0 && (!bv || !vv.paused)) bv = vv; }
        if (bv) { bo.ps = Math.floor(bv.currentTime); bo.du = Math.floor(bv.duration); } } catch (e) {} }
    var body = JSON.stringify(bo), odk = od ? od.k : "";
    if (leave) { prevReg = reg; reg = ""; moveSrv = 0; odReg = ""; }
    try { var pr = fetch(RPC, { method: "POST", keepalive: !!leave, cache: "no-store", headers: { "Content-Type": "text/plain" }, body: body }); } catch (e) { inflight = false; return; }
    if (leave) { pr.catch(function () {}); return; }
    pr.then(function (r) { if (!r.ok) throw r.status; return r.json(); }).then(function (j) {
      inflight = false; if (!j || typeof j.n !== "object" || !j.n) throw 0;
      var t = Date.now(); cFail = 0; cNext = 0; okAt = t; LIVE = true;
      if (c !== reg) { prevReg = t - lastOk < 320000 ? reg : ""; reg = c; moveSrv = +j.now || 0; }
      odReg = odk;
      lastOk = t;
      if (full) { raw = j.n; lastFull = t; } else for (var k in j.n) raw[k] = j.n[k];
      AT = +j.at || 0; N = adjust();
      if (full) try { var cn = {}; for (var x in N) cn[x] = N[x]; if (reg && cn[reg] > 0) cn[reg]--; localStorage.setItem(CKEY, JSON.stringify({ n: cn, at: 0, t: t })); } catch (e) {} // cached without this screen: it re-adds itself on load
      try { paint(); } catch (e) {}
    }).catch(function () { inflight = false; cFail++; cNext = Date.now() + Math.min(300000, 10000 * Math.pow(2, cFail - 1)); });
  }
  var lastOk = 0, lastMode = "", odReg = "";
  function count(cid) { // exact count for one channel, this screen included at once on a channel change
    var v = N[cid] || 0, w = want();
    if (w !== reg) { if (cid === w) v++; if (cid === reg && v > 0) v--; }
    return v;
  }
  function vtick() {
    if (document.hidden) return;
    var now = Date.now();
    if (LIVE && now - okAt > 420000) { LIVE = false; try { paint(); } catch (e) {} } // stale: hide rather than mislead
    var md = mode(), opened = md !== lastMode && (md === "guide" || md === "home"); lastMode = md;
    if (opened && now - lastFull > 10000) lastHb = 0; // guide / Home just opened: fresh numbers now (cached ones show meanwhile)
    if (now - lastHb >= HBMS || (want() !== reg || odKey() !== odReg) && now - lastHb > 1500) hb();
  }

  function start() {}
  W.__cableViewers = function () { var o = {}; if (!LIVE) return o; for (var k in N) if (N[k] > 0) o[k] = N[k]; return o; }; // Home "Popular now"
  W.__cableViewerCount = function (cid) { return LIVE ? count(cid) : null; };
  W.__cableTelemetry = function () { return { dev: DEV, payload: payload(), state: T, counts: { live: LIVE, at: AT, reg: reg, scr: SCR, n: N } }; }; // debugging
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); } // exact: 37 -> "37", 12345 -> "12,345"
  function paint() {
    var C = W.CABLE; if (!C || !C.CH || !C.S) return;
    var bt = document.querySelector("#banner .bn-top");
    if (bt) {
      var b = bt.querySelector(".bn-vw"); if (!b) { b = document.createElement("span"); b.className = "bn-vw"; bt.insertBefore(b, bt.querySelector(".bn-clock")); }
      var c = C.CH[C.S.ch], k = c ? count(c.id) : 0, on = LIVE && !!c;
      var bh = on ? '<i></i>' + fmt(k) + " watching" : ""; if (b.hidden !== !on) b.hidden = !on; if (b.__h !== bh) { b.__h = bh; b.innerHTML = bh; }
    }
    var rows = document.querySelectorAll("#grows .g-row[data-c]");
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], ch = C.CH[+r.getAttribute("data-c")], g = r.querySelector(".g-ch"); if (!g) continue;
      var s = g.querySelector(".g-vw");
      if (!LIVE || !ch) { if (s) s.parentNode.removeChild(s); continue; }
      var cnt = count(ch.id);
      if (!s) { s = document.createElement("span"); s.className = "g-vw"; g.appendChild(s); }
      var t = fmt(cnt); if (s.textContent !== t) { s.textContent = t; s.title = t + " watching now"; s.className = cnt ? "g-vw" : "g-vw z"; }
    }
  }
  var css = document.createElement("style");
  css.textContent = ".bn-vw{flex:none;margin-left:auto;font-size:.85rem;font-weight:600;color:#aab1c3;white-space:nowrap}.bn-vw[hidden]{display:none}.bn-vw i,.g-vw:before{content:'';display:inline-block;width:.5em;height:.5em;border-radius:50%;background:#ff3355;margin-right:.35em;vertical-align:.08em}"
    + "#grows .g-ch .g-vw{display:inline-block;margin-left:auto;flex:none;font-size:.7rem;font-weight:700;color:#aab1c3;white-space:nowrap;font-variant-numeric:tabular-nums}#grows .g-ch .g-vw.z:before{background:#59607a}"
    + "@media (orientation:portrait) and (max-width:820px){#grows .g-ch{position:relative}#grows .g-ch .g-vw{position:absolute;right:.22rem;bottom:.12rem;margin:0;font-size:.6rem;line-height:1;padding:.08em .25em;border-radius:.4em;background:rgba(0,0,0,.55)}}";
  document.head.appendChild(css);
  setInterval(function () { try { vtick(); } catch (e) {} try { paint(); } catch (e) {}
    if (!W.CABLE || !W.CABLE.S || !W.CABLE.S.started) return;
    start(); try { tick(); } catch (e) {} push(); }, 1000);
  document.addEventListener("visibilitychange", function () { try { tick(); } catch (e) {} push();
    if (document.hidden) { if (reg || odReg) hb(true); } else { lastHb = 0; vtick(); } });
  W.addEventListener("pagehide", function () { if (sent) post("bye", { sid: id }); sent = ""; if (reg || odReg) hb(true); });
  hb(); // counts at once, before the guide first opens
  W.__cvDevice = device; // tests
  W.__cvOd = odNow; // tests: what an On Demand heartbeat would report right now
  // Cable Geeks "Report problem": a viewer-sent error on the current channel (shows in the dashboard's error feed / Health tab)
  W.__cvReport = function (det, ty) {
    var C = W.CABLE, c = C && C.CH && C.S && C.CH[C.S.ch];
    bcast("err", { c: T.c || (c ? c.id : ""), ty: ty || "user-report", det: String(det || "").slice(0, 240), s: T.st || "", rep: 1 });
    return true;
  };
})();
