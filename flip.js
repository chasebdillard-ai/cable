/* Cable instant channel flips (2026-12-15).
   While you watch live TV, Cable quietly gets the channels directly above and below ready, so CH+ / CH- switches fast:
   - HLS channels: connects to their servers early, fetches the master playlist and the starting (lowest) quality playlist,
     plus the init + starting segment once (each neighbour capped at ~1.5 MB). hls.js is given those playlists from memory
     (one use each, only while they are still current), so a flip skips 2 network round trips; segments come from the
     browser's own cache when the server allows caching. hls.js itself is loaded early if a neighbour needs it.
   - YouTube channels: connects early and loads the programme's thumbnail (the players themselves are already loaded).
   - archive.org / MP4: connects early and resolves the file's download server (a few bytes, then stopped).
   Never plays anything, never touches the playing channel. Waits 3 s after you land on a channel (no warming while you
   flip quickly), cancels everything the moment the channel changes. Off with Data Saver, on cellular / 2G, when the page
   is hidden, and outside the full-screen live TV view. Settings > "Instant channel flips" (On / Off). ?flip=0 turns it off.
   Measuring: CABLE_FLIP.stats() -> tunes with/without warm-up and the time to picture for each.
   Data Saver (datasaver.js, window.CABLE_DS) active also pauses it; so do Cable Lite (clite.js), a metered connection
   and devices reporting 2 GB of memory or less (Dec 18 2026).
   Plain ES5 (old Fire TV / TV WebViews). */
(function (W, D) {
  "use strict";
  if (W.CABLE_FLIP || !W.fetch || !W.Promise) return;
  var LS = "cable_flip", CAP = 1.5e6, MP4_BYTES = 262144, DELAY = 3000, REFRESH = 20000, REFRESH_FOR = 5 * 6e4, MASTER_TTL = 5 * 6e4;
  var mem = {}, links = [], ctl = [], tmr = [], st = { cur: -1, mode: "", land: 0, nb: [], warm: {} }, S = { tunes: [], hits: 0, bytes: 0, warmed: 0 };
  var off = /[?&]flip=0/.test(location.search);
  function C() { return W.CABLE; }
  function setOn() { /* TV / low-power (html.lite): off unless turned on in Settings (Dec 15 2026: Google TV/onn lag) */ try { var v = localStorage.getItem(LS); if (v === "on") return true; if (v === "off") return false; } catch (e) {} return !document.documentElement.classList.contains("lite"); }
  function now() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1e3; }
  function conn() { return navigator.connection || navigator.mozConnection || navigator.webkitConnection || null; }
  function why() {
    if (off || !setOn()) return "off";
    if (W.__clite) return "lite";   /* Cable Lite (clite.js): never warm neighbours */
    if (navigator.deviceMemory && navigator.deviceMemory <= 2) return "lowmem";
    var c = conn();
    if (c && (c.saveData || c.metered === true || c.type === "cellular" || /(^|-)2g$/.test(c.effectiveType || ""))) return "saver";
    /* Cable Data Saver (datasaver.js): Auto/On follows its own rules (cellular, Save-Data, slow links) */
    var ds = W.CABLE_DS || W.CABLE_DATASAVER;
    try { if (ds && typeof ds.active === "function" && ds.active()) return "saver"; } catch (e) {}
    if (D.hidden) return "hidden";
    var A = C(), M = A && A.S;
    if (!M || !M.started || M.mode !== "tv" || M.vod || M.mvOn || M.asleep) return "view";
    if (/^(lock|bump):/.test(M.playing || "")) return "view";
    return "";
  }

  /* ---------- neighbours (same list and order CH+/CH- use) ---------- */
  function near(L, t, e) { var k; if (e > 0) { for (k = 0; k < L.length; k++) if (L[k] > t) return k - 1; return L.length - 1; } for (k = L.length - 1; k >= 0; k--) if (L[k] < t) return k + 1; return 0; }
  function neighbours(cur) {
    var A = C(), L; try { L = A.guideList(); } catch (e) { return []; }
    if (!L || L.length < 2) return [];
    var out = [], d, r, i;
    for (d = 1; d >= -1; d -= 2) {
      r = L.indexOf(cur); if (r < 0) r = near(L, cur, d);
      i = L[(r + d + L.length) % L.length];
      if (i !== cur && out.indexOf(i) < 0) out.push(i);
    }
    return out;
  }
  /* what would play on channel index i right now */
  function target(i) {
    var A = C(), ch = A.CH[i]; if (!ch) return null;
    if (ch.web) return null;
    if (ch.hls) return { k: "hls", ch: ch, urls: ch.hls };
    var o = null; try { o = A.Q(ch, now()); } catch (e) {}
    if (o) {
      if (o.slate || o.rb != null || o.dm) return null;
      if (o.hls) return { k: "hls", ch: ch, urls: o.hls };
      if (o.vid && /^https?:/.test(o.vid)) return { k: "mp4", url: o.vid };
      if (o.vid && /^[\w-]{11}$/.test(o.vid)) return { k: "yt", id: o.vid };
      return null;
    }
    if (!ch.seq || !ch.seq.length) return null;
    try { var a = A.at(ch, now()), v = A.G(a.i), id = v && v[0]; } catch (e2) { return null; }
    if (!id) return null;
    if (/^https?:/.test(id)) return { k: "mp4", url: id };
    if (/^[\w-]{11}$/.test(id)) return { k: "yt", id: id };
    return null;
  }

  /* ---------- helpers ---------- */
  function origin(u) { try { return new URL(u, location.href).origin; } catch (e) { return ""; } }
  function preconnect(u, cors) {
    var o = origin(u); if (!o || o === location.origin) return;
    for (var i = 0; i < links.length; i++) if (links[i].o === o) return;
    try {
      var a = D.createElement("link"); a.rel = "preconnect"; a.href = o; if (cors) a.crossOrigin = "anonymous";
      var b = D.createElement("link"); b.rel = "dns-prefetch"; b.href = o;
      D.head.appendChild(a); D.head.appendChild(b); links.push({ o: o, a: a, b: b });
      while (links.length > 8) { var x = links.shift(); try { x.a.parentNode.removeChild(x.a); x.b.parentNode.removeChild(x.b); } catch (e) {} }
    } catch (e) {}
  }
  function abs(u, base) { try { return new URL(u, base).href; } catch (e) { return ""; } }
  function get(url, opt) {
    var c = W.AbortController ? new AbortController() : null; if (c) ctl.push(c);
    var o = { credentials: "omit", mode: (opt && opt.mode) || "cors" }; if (c) o.signal = c.signal;
    if (opt && opt.headers) o.headers = opt.headers;
    var t0 = Date.now();
    return fetch(url, o).then(function (r) { r._t0 = t0; r._c = c; return r; });
  }
  function text(url) {
    return get(url).then(function (r) {
      if (!r.ok) throw new Error("http " + r.status);
      var t0 = r._t0, t1 = Date.now();
      return r.text().then(function (s) { S.bytes += s.length; return { url: r.url || url, data: s, t0: t0, t1: t1, t2: Date.now(), at: Date.now() }; });
    });
  }
  function later(fn, ms) { tmr.push(setTimeout(fn, ms)); }
  function cancel() {
    ctl.forEach(function (c) { try { c.abort(); } catch (e) {} }); ctl = [];
    tmr.forEach(clearTimeout); tmr = [];
  }

  /* ---------- HLS ---------- */
  function hlsUrl(t) {
    var l = (t.urls || []).slice(), v = D.getElementById("hls");
    if (l.length > 1 && v && v.canPlayType && v.canPlayType("application/vnd.apple.mpegurl")) l.sort(function (x, y) { return (/tubi\.io\//.test(y) ? 1 : 0) - (/tubi\.io\//.test(x) ? 1 : 0); });
    var u = l[0]; return /^https?:\/\//.test(u || "") ? u : "";
  }
  function lowestVariant(m) {
    var lines = m.data.split(/\r?\n/), best = null, bw;
    for (var i = 0; i < lines.length; i++) {
      var s = lines[i];
      if (s.indexOf("#EXT-X-STREAM-INF") === 0) {
        var b = /BANDWIDTH=(\d+)/.exec(s); bw = b ? +b[1] : 1e12;
        for (var j = i + 1; j < lines.length; j++) { var n = lines[j].trim(); if (!n) continue; if (n.charAt(0) === "#") continue; if (!best || bw < best.bw) best = { bw: bw, url: abs(n, m.url) }; break; }
      }
    }
    return best && best.url;
  }
  function media(p) {
    var lines = p.data.split(/\r?\n/), td = 6, segs = [], map = "";
    for (var i = 0; i < lines.length; i++) {
      var s = lines[i].trim();
      if (s.indexOf("#EXT-X-TARGETDURATION:") === 0) td = parseFloat(s.split(":")[1]) || 6;
      else if (s.indexOf("#EXT-X-MAP:") === 0) { var u = /URI="([^"]+)"/.exec(s); if (u && !/BYTERANGE/.test(s)) map = abs(u[1], p.url); }
      else if (s && s.charAt(0) !== "#") segs.push(abs(s, p.url));
    }
    return { td: td, segs: segs, map: map, live: !/#EXT-X-ENDLIST/.test(p.data) };
  }
  /* fetch a segment into the browser cache, never more than CAP bytes */
  function seg(url, bud) {
    if (!url) return Promise.resolve();
    preconnect(url, true);
    return get(url).then(function (r) {
      var n = +(r.headers.get("content-length") || 0);
      if (!r.ok || !n || n > CAP - bud.n) { try { r._c && r._c.abort(); } catch (e) {} return; }
      bud.n += n;
      return r.arrayBuffer().then(function (b) { S.bytes += b.byteLength; });
    }).catch(function () {});
  }
  function store(key, e, ttl, type) { e.ttl = ttl; e.type = type; mem[key] = e; }
  function warmHls(t, first) {
    var u = hlsUrl(t); if (!u) return Promise.resolve();
    preconnect(u, true);
    /* Plex / jmp2 feeds share one public token and answer 429 when asked too often: connect only, never fetch */
    if (/jmp2\.uk|plex\.tv/i.test(u)) return Promise.resolve();
    preloadHlsJs(t.ch);
    var m0 = mem[u];
    var mp = m0 && m0.type === "m" && Date.now() - m0.at < MASTER_TTL ? Promise.resolve(m0) : text(u).then(function (m) {
      if (m.data.indexOf("#EXTM3U") !== 0) throw new Error("not m3u8");
      if (m.data.indexOf("#EXT-X-STREAM-INF") < 0) { store(u, m, 0, "p"); return m; }
      store(u, m, MASTER_TTL, "m"); return m;
    });
    return mp.then(function (m) {
      var lv = m.type === "m" ? lowestVariant(m) : null, pp;
      if (lv) { preconnect(lv, true); pp = text(lv).then(function (p) { if (p.data.indexOf("#EXTM3U") !== 0) throw 0; store(lv, p, 0, "p"); return p; }); }
      else pp = Promise.resolve(m);
      return pp.then(function (p) {
        var md = media(p); p.ttl = Math.min(12000, Math.max(2000, md.td * 2000)); if (!md.live) p.ttl = MASTER_TTL;
        if (!md.segs.length) return;
        preconnect(md.segs[0], true);
        if (!first) return;
        var k = md.live ? Math.max(0, md.segs.length - 3) : 0;   /* hls.js starts 3 target durations behind live */
        var bud = { n: 0 };   /* ~1.5 MB per neighbour in total (init + first segment) */
        return seg(md.map, bud).then(function () { return seg(md.segs[k], bud); });
      });
    }).catch(function () {});
  }
  function preloadHlsJs(ch) {
    if (W.Hls || (ch && (ch.hevc || ch.radio))) return;
    var ua = navigator.userAgent;   /* iPhone/iPad/Safari play HLS natively in Cable: no hls.js needed */
    if (/iP(hone|ad|od)/.test(ua) || /Safari\//.test(ua) && /Apple/.test(navigator.vendor || "") && !/Chrome|Chromium|CriOS|Android/.test(ua)) return;
    if (D.getElementById("hlsjs")) return;
    /* same script tag app.js would add (id hlsjs), so app.js just waits for it; removed again if it fails so app.js retries */
    try { var s = D.createElement("script"); s.id = "hlsjs"; s.async = true; s.src = "https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js";
      s.onerror = function () { if (s.parentNode) s.parentNode.removeChild(s); }; D.head.appendChild(s); } catch (e) {}
  }

  /* ---------- hand prefetched playlists to hls.js (one use each, only while current) ---------- */
  function take(url) {
    var e = mem[url]; if (!e) return null;
    var age = Date.now() - e.at;
    if (e.type === "m" && age < MASTER_TTL) { delete mem[url]; return e; }
    if (e.type === "p" && e.ttl && age < e.ttl) { delete mem[url]; return e; }
    return null;
  }
  function wrapLoader() {
    var orig = W.__mkcfl; if (typeof orig !== "function" || orig._flip || !W.Reflect || !Reflect.construct || !Object.setPrototypeOf) return;
    var made = null;
    function mk(B) {
      function F(cfg) { return Reflect.construct(B, [cfg], F); }
      F.prototype = Object.create(B.prototype); F.prototype.constructor = F; Object.setPrototypeOf(F, B);
      F.prototype.load = function (ctx, cfg, cb) {
        var hit = null;
        try { if (ctx && ctx.url && !ctx.rangeStart && !ctx.rangeEnd && (ctx.type === "manifest" || ctx.type === "level") && cb && cb.onSuccess) hit = take(ctx.url); } catch (e) { hit = null; }
        if (!hit) { this._fa = 0; return B.prototype.load.call(this, ctx, cfg, cb); }
        var self = this, d = hit.data, n = performance.now(), dur = Math.max(1, hit.t2 - hit.t0), ttfb = Math.max(0, hit.t1 - hit.t0);
        try { if (/avc1\.64[1-9a-f][0-9a-f]/i.test(d)) d = d.replace(/avc1\.64[0-9a-f]{2}([0-9a-f]{2})/gi, "avc1.6400$1"); } catch (e) {}
        var stats = { aborted: false, loaded: d.length, retry: 0, total: d.length, chunkCount: 0, bwEstimate: 0, loading: { start: n - dur, first: n - dur + ttfb, end: n }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 } };
        self.context = ctx; self.stats = stats; self._fa = (Date.now() - hit.at) / 1e3; self._fdone = false;
        S.hits++;
        setTimeout(function () {
          if (self._fdone) return; self._fdone = true;
          try { cb.onSuccess({ url: hit.url, data: d, code: 200 }, stats, ctx, null); } catch (e) { try { console.warn("flip", e); } catch (x) {} }
        }, 0);
      };
      F.prototype.abort = function () { this._fdone = true; try { return B.prototype.abort.apply(this, arguments); } catch (e) {} };
      F.prototype.getCacheAge = function () { if (this._fa) return this._fa; try { return B.prototype.getCacheAge ? B.prototype.getCacheAge.call(this) : null; } catch (e) { return null; } };
      F._flipB = B;
      return F;
    }
    var w = function () {
      var B = orig.apply(this, arguments);
      if (!B || !setOn() || off) return B;
      try { if (!made || made._flipB !== B) made = mk(B); return made; } catch (e) { return B; }
    };
    w._flip = 1; W.__mkcfl = w;
  }

  /* ---------- YouTube / MP4 ---------- */
  function warmYt(t) {
    preconnect("https://i.ytimg.com"); preconnect("https://www.youtube.com");
    try { var im = new Image(); im.decoding = "async"; im.src = "https://i.ytimg.com/vi/" + t.id + "/mqdefault.jpg"; } catch (e) {}
    return Promise.resolve();
  }
  function warmMp4(t) {
    preconnect(t.url);
    if (st.warm[t.url]) return Promise.resolve(); st.warm[t.url] = 1;
    /* resolve the redirect to the file server, open the connection and read the first 256 KB (file header / moov
       when it sits at the front); falls back to a header-only request where the server refuses CORS ranges */
    return get(t.url, { headers: { Range: "bytes=0-" + (MP4_BYTES - 1) } }).then(function (r) {
      var n = +(r.headers.get("content-length") || 0);
      if (!r.ok || r.status !== 206 || !n || n > MP4_BYTES) { try { r._c && r._c.abort(); } catch (e) {} return; }
      return r.arrayBuffer().then(function (b) { S.bytes += b.byteLength; });
    }).catch(function () {
      if (why()) return;
      return get(t.url, { mode: "no-cors" }).then(function (r) { try { r._c && r._c.abort(); } catch (e) {} }).catch(function () {});
    });
  }

  /* ---------- driver ---------- */
  function warm(first) {
    if (why()) return;
    var A = C(), cur = A.S.ch;
    if (cur !== st.cur) return;
    st.nb.forEach(function (i) {
      var t = target(i); if (!t) return;
      if (first) S.warmed++;
      (t.k === "hls" ? warmHls(t, first) : t.k === "yt" ? (first ? warmYt(t) : null) : t.k === "mp4" ? (first ? warmMp4(t) : null) : null);
    });
  }
  function land(cur) {
    cancel();
    st.cur = cur; st.land = Date.now(); st.nb = neighbours(cur); st.warm = {};
    /* playlists for channels that are no longer neighbours are dropped */
    var keep = {}; st.nb.forEach(function (i) { var t = target(i); if (t && t.k === "hls") keep[origin(hlsUrl(t))] = 1; });
    for (var k in mem) if (!keep[origin(k)]) delete mem[k];
    later(function () { warm(true); }, DELAY);
    for (var x = DELAY + REFRESH; x < DELAY + REFRESH_FOR; x += REFRESH) later(function () { warm(false); }, x);
  }
  /* measure: time from tune to picture, with or without a warm neighbour */
  function measure(cur, prev) {
    var A = C(), warmFor = st.nb.indexOf(cur) >= 0 && st.cur === prev && Date.now() - st.land > DELAY ? 1 : 0, t0 = Date.now(), h0 = S.hits;
    var ch = A.CH[cur], rec = { ch: ch && ch.n, type: ch ? (ch.hls ? "hls" : ch.web ? "web" : "seq") : "", warm: warmFor, ms: null };
    S.tunes.push(rec); if (S.tunes.length > 60) S.tunes.shift();
    var n = 0, iv = setInterval(function () {
      var M = A.S, v = D.getElementById("hls");
      var pic = M.ch !== cur ? null : (rec.type === "hls" ? (v && !v.hidden && v.style.opacity === "1" && !v.paused) : !!M.picOK);
      if (pic) { rec.ms = Date.now() - t0; rec.memHits = S.hits - h0; clearInterval(iv); }
      else if (pic === null || ++n > 300) clearInterval(iv);
    }, 100);
  }
  function tick() {
    var A = C(); if (!A || !A.S || !A.S.started) return;
    var M = A.S, w = why();
    if (M.ch !== st.cur) {
      var prev = st.cur;
      if (prev >= 0 && M.mode === "tv") measure(M.ch, prev);
      if (w) { cancel(); st.cur = M.ch; st.nb = []; return; }
      land(M.ch); return;
    }
    if (w && (ctl.length || tmr.length)) { cancel(); st.cur = -2; }   /* left live TV / data saver: stop; re-arm on return */
    else if (!w && st.cur === -2) land(M.ch);
  }
  function stats() {
    var a = [], b = []; S.tunes.forEach(function (t) { if (t.ms != null) (t.warm ? a : b).push(t.ms); });
    function avg(x) { if (!x.length) return null; var s = 0; x.forEach(function (v) { s += v; }); return Math.round(s / x.length); }
    return { on: !why() || why() === "view" || why() === "hidden", state: why() || "warming", neighbours: st.nb.map(function (i) { var c = C().CH[i]; return c && c.n; }),
      warmedTunes: a.length, coldTunes: b.length, avgMsWarm: avg(a), avgMsCold: avg(b), playlistHits: S.hits, bytes: S.bytes, tunes: S.tunes.slice(-20) };
  }

  /* ---------- settings row ---------- */
  if (W.CX && CX.row) {
    CX.row(function () {
      var s = setOn() && !off, r = why();
      return ["flip", "Instant channel flips", !s ? "Off" : r === "saver" ? "On \u00b7 paused (Data Saver)" : r === "lite" ? "On \u00b7 paused (Cable Lite)" : r === "lowmem" ? "On \u00b7 paused (low memory)" : "On"];
    });
    CX.act("flip", function () {
      var s = !setOn();
      try { localStorage.setItem(LS, s ? "on" : "off"); } catch (e) {}
      if (!s) { cancel(); mem = {}; st.cur = -2; }
      CX.toast(s ? "Instant channel flips on: the channels above and below get ready while you watch." : "Instant channel flips off.");
      CX.settingsRe && CX.settingsRe("flip");
    });
  }

  wrapLoader();
  function start() {
    wrapLoader();   /* app.js (deferred) defines window.__mkcfl; wrap it once it exists */
    if (!W.__mkcfl || !W.__mkcfl._flip) { var wt = 0, wi = setInterval(function () { wrapLoader(); if ((W.__mkcfl && W.__mkcfl._flip) || ++wt > 60) clearInterval(wi); }, 500); }
    if (W.CX && CX.on) CX.on("tune", function () { setTimeout(tick, 50); return false; });
    setInterval(tick, 1000);
    D.addEventListener("visibilitychange", tick);
    setTimeout(tick, 0);
  }
  W.CABLE_FLIP = { stats: stats, _mem: function () { return mem; }, _take: take, _nb: neighbours, _target: target, _tick: tick };
  if (C()) start(); else { var tries = 0, iv = setInterval(function () { if (C() || ++tries > 120) { clearInterval(iv); if (C()) start(); } }, 500); }
})(window, document);
