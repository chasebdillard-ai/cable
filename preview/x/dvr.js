/* Cable Prism: My DVR / recordings + Downloads (2026-12-31). Native ports of the old app's DVR (app.js Pn/Bn/Kn/Jn/er/
   rr, the live recorder Mr/Hr/qr/$r/Zr) and downloads.js, on the SAME storage so recordings and downloads carry over:
   - cable_dvr_<account><profile> = { r: [one-time recordings {v, ch, st, en, add, [ov, t, src, yr, off]}],
       s: [series rules {key "sh:<show>" | "v:<source>", name, add, del: [source]}],
       lr: [live recordings {id, ch, st, en, from, t, sub, add, [ser]}], ls: [live series {k "<ch>|<title>", ch, t, add, del: [start]}] }
     New optional field (ignored by the old app): r[].ci = On Demand item, so a recording plays with Continue Watching.
   - cable_lrst = live recording state per id (device-wide); IndexedDB "cable_rec" (stores seg + idx, keys [id, track, n])
     holds the recorded HLS segments. Playback = hls.js reading https://lrec.cable/<id>/m.m3u8 from this device.
   - Downloads: cable_dl<profile> = [{u, t, d, at, done, sz}], files in Cache Storage "offline-downloads-v1" under the
     program's own URL (archive.org/cors fetch). Prism plays a download straight from that cache (blob), online or off.
   Recording Cable-programmed channels (and On Demand titles) just marks what aired: it becomes playable at airtime.
   Live network feeds are recorded segment by segment on this device while Cable is open (about 1 GB an hour). */
(function () {
  var W = window, D = document, X = W.P5; if (!X || !X.px) return;
  var $ = X.$, $$ = X.$$, esc = X.esc;
  function now() { return X.now(); }
  function rd(k, d) { return X.px.rd(k, d); }
  function wr(k, v) { X.px.wr(k, v); }
  function ch(id) { return X.S.chById[id] || null; }
  function orig(u) { return String(u || "").replace(/^https:\/\/watch\.cable-tv\.workers\.dev\/mx\//, "https://"); }
  function nameOf(u) { var m = String(u || "").match(/\/([^\/?#]+)$/); var n = m ? decodeURIComponent(m[1]).replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[._]+/g, " ") : "Recording"; return X.ctitle(n); }
  function dayL(t) { try { return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "numeric", day: "numeric" }).format(new Date(t * 1000)) + " " + X.clock(t); } catch (e) { return X.clock(t); } }
  function mins(s) { var m = Math.max(1, Math.round(s / 60)); return m >= 60 ? Math.floor(m / 60) + "h" + (m % 60 ? " " + m % 60 + "m" : "") : m + "m"; }
  function mb(n) { n = n || 0; return n >= 1e9 ? (n / 1e9).toFixed(2) + " GB" : n >= 1e6 ? Math.round(n / 1e6) + " MB" : n > 0 ? Math.max(1, Math.round(n / 1e3)) + " KB" : "0 MB"; }
  /* show name of a program title ("Show S1 E2: Ep", "Show: Ep") = the series key the old app used (sh:<show>) */
  function showOf(t) { t = String(t || ""); var m = t.match(/^(.+?)\s+S\d+\s*E\d+/i) || t.match(/^(.+?):\s/); return m ? m[1].trim() : ""; }

  /* ---------- DVR document ---------- */
  function key() { return "cable_dvr_" + X.acct() + X.pfSfx(); }
  function doc() { var e = rd(key(), null); return e && e.r ? e : { r: [], s: [] }; }
  function save(d) { wr(key(), d); changed(); }
  var subs = [];
  function changed() { subs.forEach(function (f) { try { f(); } catch (e) {} }); if (/^#\/dvr/.test(location.hash)) renderDVR(); X.px.paint(); }

  /* the program on a Cable-programmed channel at air time T: { src, title, s, e, ci, ov } */
  function seqAt(id, T) {
    return X.chJson(id).then(function (j) {
      var w = X.whatsOn(j, T); if (w.mode !== "play" || !w.src || w.kind === "slate") return null;
      var ci = null, it = null, lp = j.loop;
      if (!w.kind && lp && lp.items) for (var i = 0; i < lp.items.length; i++) if (lp.items[i][0] === w.src) { it = lp.items[i]; ci = it[6] >= 0 ? it[6] : null; break; }
      return { src: orig(w.src), title: w.title, s: T - (w.off || 0), e: w.endAt, ci: ci, ov: !!w.kind, ty: it ? it[4] : "" };
    });
  }
  function hasOne(d, chId, st) { return d.r.some(function (x) { return x.ch === chId && Math.abs(x.st - st) < 2; }); }
  function ruleKey(p) { var sh = showOf(p.title); return sh ? "sh:" + sh : "v:" + p.src; }
  function recOne(c, p) { var d = doc(); if (!hasOne(d, c.id, p.s)) { var o = { v: p.src, ch: c.id, st: Math.round(p.s), en: Math.round(p.e), add: Math.round(now()), t: p.title }; if (p.ci != null) o.ci = p.ci; if (p.ov) { o.ov = 1; o.src = ""; o.off = 0; } d.r.push(o); } save(d); }
  function unrecOne(c, p) { var d = doc(); d.r = d.r.filter(function (x) { return !(x.ch === c.id && Math.abs(x.st - p.s) < 2); }); save(d); }
  function recSeries(k, name) { var d = doc(); if (!d.s.some(function (x) { return x.key === k; })) d.s.push({ key: k, name: name, add: Math.round(now()), del: [] }); save(d); }
  function unrecSeries(k) { var d = doc(); d.s = d.s.filter(function (x) { return x.key !== k; }); save(d); }

  /* ---------- live recorder (network feeds) ---------- */
  var AR = { jobs: {}, st: null, dbp: null, wl: null, tick: 0, warned: {}, persist: false }, POST = 60, PRE = 30, MAXBW = 2.6e6, MAXH = 720, MINFREE = 2e8, VR = "https://lrec.cable/";
  var HLSI = {};
  function hlsOf(id) { if (!HLSI[id]) HLSI[id] = X.chJson(id).then(function (j) { return (j.hls || []).slice(); })["catch"](function () { delete HLSI[id]; return []; }); return HLSI[id]; }
  function recordable(c) { return !!(c && c.k === "hls"); }
  function stAll() { return AR.st || (AR.st = rd("cable_lrst", {}) || {}); }
  function vr(id) { var t = stAll(); return t[id] || (t[id] = {}); }
  function pr() { wr("cable_lrst", stAll()); }
  function lrs() { return doc().lr || []; }
  function lrAt(chId, st) { var L = lrs(); for (var i = 0; i < L.length; i++) if (L[i].ch === chId && Math.abs(L[i].st - st) < 2) return L[i]; return null; }
  function lsKey(chId, t) { return chId + "|" + String(t || "").toLowerCase(); }
  function lsAt(chId, t) { var k = lsKey(chId, t); return (doc().ls || []).filter(function (x) { return x.k === k; })[0] || null; }
  function newId() { return "lr" + Date.now().toString(36) + Math.floor(1e6 * Math.random()).toString(36); }
  function lrAdd(c, p, ser, noCheck) {
    var d = doc(); d.lr = d.lr || []; var n = now();
    if (d.lr.some(function (x) { return x.ch === c.id && Math.abs(x.st - p.s) < 2; })) return null;
    var o = { id: newId(), ch: c.id, st: Math.round(p.s), en: Math.round(p.e), from: Math.round(Math.max(p.s, n)), t: p.t || c.name, sub: p.sub || "", add: Math.round(n) };
    if (ser) o.ser = ser;
    d.lr.push(o); save(d);
    if (!AR.persist) { AR.persist = true; try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist()["catch"](function () {}); } catch (e) {} }
    if (!noCheck) space(o, true);
    setTimeout(tickRec, 50);
    return o;
  }
  function status(r) {
    var s = vr(r.id), n = now();
    return AR.jobs[r.id] ? "rec" : s.s === "fail" ? "fail" : s.s === "done" ? (s.gap ? "part" : "done") : s.s === "part" ? "part" : n < r.st - PRE && !s.n ? "sch" : n < r.en + POST ? (s.n ? "rec" : "sch") : s.n ? "part" : "fail";
  }
  var STL = { sch: "Scheduled", rec: "\u25cf Recording now", done: "Recorded", part: "Partial", fail: "Failed" };
  function db() {
    return AR.dbp || (AR.dbp = new Promise(function (res, rej) {
      if (!W.indexedDB) return rej(new Error("This browser has no IndexedDB storage"));
      var r; try { r = indexedDB.open("cable_rec", 1); } catch (e) { return rej(e); }
      r.onupgradeneeded = function () { var x = r.result; if (!x.objectStoreNames.contains("seg")) x.createObjectStore("seg"); if (!x.objectStoreNames.contains("idx")) x.createObjectStore("idx"); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error || new Error("IndexedDB open failed")); }; r.onblocked = function () { rej(new Error("IndexedDB blocked")); };
    }), AR.dbp["catch"](function () { AR.dbp = null; }), AR.dbp);
  }
  function putSeg(id, tr, n, idx, buf) { return db().then(function (x) { return new Promise(function (res, rej) { var t = x.transaction(["seg", "idx"], "readwrite"); t.objectStore("seg").put(buf, [id, tr, n]); if (idx) t.objectStore("idx").put(idx, [id, tr, n]); t.oncomplete = function () { res(); }; t.onerror = function () { rej(t.error); }; t.onabort = function () { rej(t.error || new Error("abort")); }; }); }); }
  function getIdx(id, tr) { return db().then(function (x) { return new Promise(function (res, rej) { var s = x.transaction("idx").objectStore("idx"), rg = IDBKeyRange.bound([id, tr, -1], [id, tr, 1e15]), out = []; if (s.getAll) { var q = s.getAll(rg); q.onsuccess = function () { res(q.result || []); }; q.onerror = function () { rej(q.error); }; return; } var c = s.openCursor(rg); c.onsuccess = function () { var e = c.result; if (!e) return res(out); out.push(e.value); e["continue"](); }; c.onerror = function () { rej(c.error); }; }); }); }
  function getSeg(id, tr, n) { return db().then(function (x) { return new Promise(function (res, rej) { var q = x.transaction("seg").objectStore("seg").get([id, tr, n]); q.onsuccess = function () { q.result ? res(q.result) : rej(new Error("segment missing")); }; q.onerror = function () { rej(q.error); }; }); }); }
  function delData(id) { return db().then(function (x) { return new Promise(function (res) { var t = x.transaction(["seg", "idx"], "readwrite"), rg = IDBKeyRange.bound([id], [id, []]); t.objectStore("seg")["delete"](rg); t.objectStore("idx")["delete"](rg); t.oncomplete = function () { res(true); }; t.onerror = t.onabort = function () { res(false); }; }); })["catch"](function () { return false; }); }
  function attrs(s) { var o = {}, m, re = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g; while ((m = re.exec(s))) o[m[1]] = m[2].replace(/^"|"$/g, ""); return o; }
  function absU(u, b) { try { return new URL(u, b).href; } catch (e) { return u; } }
  function brange(s, d) { if (!s) return null; var p = s.split("@"), n = +p[0], a = p.length > 1 ? +p[1] : d || 0; return { a: a, b: a + n - 1 }; }
  function get(u, bin, rg) {
    var ac = W.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ac) ac.abort(); }, 20000), o = { cache: "no-store" };
    if (ac) o.signal = ac.signal; if (rg) o.headers = { Range: "bytes=" + rg.a + "-" + rg.b };
    return fetch(u, o).then(function (r) { clearTimeout(to); if (!r.ok) throw new Error("HTTP " + r.status); return (bin ? r.arrayBuffer() : r.text()).then(function (b) { return { b: b, url: r.url || u }; }); }, function (e) { clearTimeout(to); throw e; });
  }
  function space(r, warn) {
    try { if (!navigator.storage || !navigator.storage.estimate) return Promise.resolve(true); } catch (e) { return Promise.resolve(true); }
    return navigator.storage.estimate().then(function (q) {
      var free = (q.quota || 0) - (q.usage || 0), bw = vr(r.id).bw || 2.5e6, need = Math.max(0, r.en + POST - Math.max(now(), r.st)) * bw / 8;
      if (q.quota && free < MINFREE) return false;
      if (q.quota && free < need + MINFREE && !AR.warned[r.id]) { AR.warned[r.id] = 1; X.toast("Heads up: this device may run out of space before " + r.t + " ends (needs about " + mb(need) + ", " + mb(free) + " free)"); }
      return true;
    }, function () { return true; });
  }
  function wakeLock() {
    var busy = Object.keys(AR.jobs).length > 0;
    try {
      if (busy && !AR.wl && navigator.wakeLock && D.visibilityState === "visible") { AR.wl = "pending"; navigator.wakeLock.request("screen").then(function (l) { AR.wl = l; l.addEventListener("release", function () { if (AR.wl === l) AR.wl = null; }); }, function () { AR.wl = null; }); }
      if (!busy && AR.wl && AR.wl !== "pending") { var l = AR.wl; AR.wl = null; l.release()["catch"](function () {}); }
    } catch (e) { AR.wl = null; }
  }
  function finish(J, err, failed) {
    if (J.done) return; J.done = true; clearTimeout(J.tmr); delete AR.jobs[J.r.id];
    if (!lrs().some(function (x) { return x.id === J.r.id; })) return wakeLock();
    var s = vr(J.r.id);
    if (failed && !s.n) { s.s = "fail"; s.err = err; }
    else { s.s = "done"; if (err) { s.gap = 1; s.err = err; } if (s.n && s.t0 && s.t0 > J.r.from + 90) s.gap = 1; if (s.n && s.t1 && s.t1 < J.r.en - 90) s.gap = 1; }
    pr(); wakeLock();
    if (err && !J.quiet) X.toast((failed && !s.n ? "Recording failed: " : "Recording stopped: ") + J.r.t + " - " + err);
    changed();
  }
  function stopJob(id, why) { var J = AR.jobs[id]; if (J) { J.quiet = true; finish(J, why || "", false); } }
  function master(J) {
    if (J.done) return;
    var u = J.srcs[J.ui];
    if (/^yql:/.test(u)) { fetch("https://video-api.yql.yahoo.com/v1/video/sapi/streams/" + u.slice(4) + "?protocol=http&format=m3u8&site=sports&region=US&lang=en-US").then(function (r) { return r.json(); }).then(function (j) { var s = j.query.results.mediaObj[0].streams[0]; J.srcs[J.ui] = s.host + s.path.split("?")[0]; master(J); })["catch"](function () { mfail(J, "feed address lookup failed"); }); return; }
    get(u, false).then(function (res) {
      if (J.done) return;
      var s = vr(J.r.id), txt = res.b;
      if (!/#EXTM3U/.test(txt)) throw new Error("not a playlist");
      if (/#EXT-X-STREAM-INF/.test(txt)) {
        var lines = txt.split(/\r?\n/), V = [], A = {}, enc = null;
        for (var i = 0; i < lines.length; i++) {
          var l = lines[i].trim();
          if (/^#EXT-X-SESSION-KEY:/.test(l)) { var k = attrs(l.slice(19)); if (k.METHOD && k.METHOD !== "NONE") enc = k.METHOD; }
          else if (/^#EXT-X-MEDIA:/.test(l)) { var m = attrs(l.slice(13)); if (m.TYPE === "AUDIO") (A[m["GROUP-ID"]] = A[m["GROUP-ID"]] || []).push(m); }
          else if (/^#EXT-X-STREAM-INF:/.test(l)) { var a = attrs(l.slice(18)), nx = ""; while (++i < lines.length && (!(nx = lines[i].trim()) || nx[0] === "#")); if (nx) V.push({ u: absU(nx, res.url), bw: +(a["AVERAGE-BANDWIDTH"] || a.BANDWIDTH) || 0, pbw: +a.BANDWIDTH || 0, h: +String(a.RESOLUTION || "").split("x")[1] || 0, res: a.RESOLUTION || "", cod: a.CODECS || "", aud: a.AUDIO || "" }); }
        }
        if (enc) return finish(J, "this channel's stream is encrypted (DRM), so it can't be recorded", true);
        var ok = V.filter(function (x) { return !x.cod || /avc|hvc|hev|vp0|av01/.test(x.cod); }); if (!ok.length) ok = V;
        var fit = ok.filter(function (x) { return x.bw && x.bw <= MAXBW && (!x.h || x.h <= MAXH); }).sort(function (a, b) { return b.bw - a.bw; });
        var pick = fit.length ? fit[0] : ok.slice().sort(function (a, b) { return (a.bw || 9e9) - (b.bw || 9e9); })[0];
        if (!pick) throw new Error("no renditions");
        var tr = { v: { u: pick.u, last: -1, map: null, mapN: null } }, grp = pick.aud && A[pick.aud], au = grp && (grp.filter(function (x) { return x.DEFAULT === "YES"; })[0] || grp[0]);
        if (au && au.URI) tr.a = { u: absU(au.URI, res.url), last: -1, map: null, mapN: null };
        s.bw = pick.pbw || pick.bw || s.bw; s.res = pick.res; s.cod = pick.cod; s.aud = tr.a ? 1 : 0; J.tr = tr;
      } else { J.tr = { v: { u: res.url, last: -1, map: null, mapN: null } }; s.aud = 0; }
      pr(); J.mfails = 0; poll(J);
    })["catch"](function (e) { mfail(J, String(e && e.message || e)); });
  }
  function mfail(J, why) {
    if (J.done) return;
    J.mfails++;
    if (J.mfails >= 2 && J.srcs.length > 1) { J.ui = (J.ui + 1) % J.srcs.length; J.mfails = 0; J.disc = true; }
    if (now() >= J.r.en + POST) return finish(J, "the channel's feed stopped responding", true);
    J.tmr = setTimeout(function () { master(J); }, 1000 * Math.min(30, 2 * Math.pow(2, Math.min(4, J.fails + J.mfails)))); J.fails++;
  }
  function parseMedia(txt, base) {
    var L = txt.split(/\r?\n/), seq = 0, td = 6, segs = [], cur = {}, map = null, enc = null, end = false;
    for (var i = 0; i < L.length; i++) {
      var l = L[i].trim(); if (!l) continue;
      if (l[0] !== "#") { segs.push({ u: absU(l, base), d: cur.d || td, x: cur.x || 0, seq: seq + segs.length, map: map, br: cur.br || "", enc: enc }); cur = {}; }
      else if (/^#EXT-X-MEDIA-SEQUENCE:/.test(l)) seq = parseInt(l.slice(22), 10) || 0;
      else if (/^#EXT-X-TARGETDURATION:/.test(l)) td = parseFloat(l.slice(22)) || 6;
      else if (/^#EXTINF:/.test(l)) cur.d = parseFloat(l.slice(8)) || 0;
      else if (l === "#EXT-X-DISCONTINUITY") cur.x = 1;
      else if (/^#EXT-X-KEY:/.test(l)) { var k = attrs(l.slice(11)); enc = k.METHOD && k.METHOD !== "NONE" ? k.METHOD : null; }
      else if (/^#EXT-X-MAP:/.test(l)) { var m = attrs(l.slice(11)); map = m.URI ? { u: absU(m.URI, base), br: m.BYTERANGE || "" } : null; }
      else if (/^#EXT-X-BYTERANGE:/.test(l)) cur.br = l.slice(17);
      else if (l === "#EXT-X-ENDLIST") end = true;
    }
    return { seq: seq, td: td, segs: segs, end: end, enc: segs.filter(function (s) { return s.enc; }).length ? segs.filter(function (s) { return s.enc; })[0].enc : null };
  }
  function grab(J, tk, T, sg) {
    var r = J.r, s = vr(r.id), p = Promise.resolve();
    if (sg.map && (!T.map || T.map.u !== sg.map.u || T.map.br !== sg.map.br)) {
      var mp = sg.map;
      p = get(mp.u, true, brange(mp.br, 0)).then(function (res) { var n = s.mi++; return putSeg(r.id, "i" + tk, n, null, res.b).then(function () { T.map = mp; T.mapN = n; s.b = (s.b || 0) + res.b.byteLength; }); });
    }
    return p.then(function () { return get(sg.u, true, brange(sg.br, 0)); }).then(function (res) {
      var n = tk === "a" ? s.na++ : s.nv++, x = !!(sg.x || (J.disc && tk === "v") || (J.adisc && tk === "a")), w = now();
      var idx = { n: n, d: sg.d, x: x ? 1 : 0, m: sg.map ? T.mapN : null, w: Math.round(w), z: res.b.byteLength };
      return putSeg(r.id, tk, n, idx, res.b).then(function () {
        if (tk === "v") { if (J.disc && J.tr.a) J.adisc = true; J.disc = false; } else J.adisc = false;
        s.b = (s.b || 0) + res.b.byteLength;
        if (tk === "v") { s.n = (s.n || 0) + 1; s.d = (s.d || 0) + sg.d; if (!s.t0) s.t0 = Math.round(w - sg.d); s.t1 = Math.round(w); }
        pr();
      });
    });
  }
  function pollTrack(J, tk) {
    var T = J.tr[tk], r = J.r;
    return get(T.u, false).then(function (res) {
      if (J.done) return 6;
      var pl = parseMedia(res.b, res.url), s = vr(r.id), todo;
      if (pl.enc) throw new Error("this channel's stream is encrypted (DRM), so it can't be recorded");
      if (!pl.segs.length) return pl.td;
      var lastSeq = pl.segs[pl.segs.length - 1].seq;
      if (T.last >= 0 && lastSeq < T.last - 2) { T.last = -1; J.disc = true; }
      if (T.last < 0) {
        var from = Math.max(r.from || r.st, r.st - PRE, s.t1 || 0) - 8, t = now(), ends = [];
        for (var i = pl.segs.length - 1; i >= 0; i--) { ends[i] = t; t -= pl.segs[i].d; }
        todo = pl.segs.filter(function (x, i) { return ends[i] > from; });
        if (!todo.length) { T.last = lastSeq; return pl.td; }
      } else { todo = pl.segs.filter(function (x) { return x.seq > T.last; }); if (todo.length && todo[0].seq > T.last + 1) { J.disc = true; s.gap = 1; } }
      var ch2 = Promise.resolve();
      todo.forEach(function (sg) { ch2 = ch2.then(function () { if (J.done || now() >= r.en + POST) return; return grab(J, tk, T, sg).then(function () { T.last = sg.seq; }); }); });
      return ch2.then(function () { return pl.td; });
    });
  }
  function poll(J) {
    if (J.done) return;
    var r = J.r;
    if (now() >= r.en + POST) return finish(J, "", false);
    if (!lrs().some(function (x) { return x.id === r.id; })) { J.quiet = true; return finish(J, "", false); }
    var wait = 6, p = Promise.resolve();
    Object.keys(J.tr).forEach(function (tk) { p = p.then(function () { return pollTrack(J, tk).then(function (td) { wait = Math.min(wait, td || 6); }); }); });
    p.then(function () {
      J.fails = 0; if (J.done) return;
      if (Date.now() - J.lastSpace > 60000) { J.lastSpace = Date.now(); space(r).then(function (ok) { if (!ok) finish(J, "this device is out of storage space", false); }); }
      J.tmr = setTimeout(function () { poll(J); }, 1000 * Math.max(2, Math.min(6, wait / 2)));
    }, function (e) {
      if (J.done) return;
      var m = String(e && (e.name === "QuotaExceededError" ? "this device is out of storage space" : e.message) || e);
      if (/storage|quota|encrypted/i.test(m)) return finish(J, m, /encrypted/.test(m));
      J.fails++;
      if (J.fails >= 3) { J.fails = 0; J.disc = true; vr(r.id).gap = 1; J.tmr = setTimeout(function () { master(J); }, 2000); return; }
      J.tmr = setTimeout(function () { poll(J); }, 1000 * Math.min(30, 2 * Math.pow(2, J.fails)));
    });
  }
  function startJob(r) {
    if (AR.jobs[r.id]) return;
    var c = ch(r.ch), s = vr(r.id);
    if (!recordable(c)) { s.s = "fail"; s.err = "This channel can't be recorded"; return pr(); }
    if (!W.fetch || !W.indexedDB) { s.s = "fail"; s.err = "This browser can't save recordings"; return pr(); }
    var J = { r: r, c: c, ui: 0, tr: null, fails: 0, mfails: 0, tmr: null, done: false, disc: !!s.n, srcs: [], lastSpace: 0 };
    if (s.n) s.gap = 1;
    s.s = "rec"; s.mi = s.mi || 0; s.nv = s.nv || 0; s.na = s.na || 0; pr();
    AR.jobs[r.id] = J; wakeLock(); changed();
    hlsOf(r.ch).then(function (h) { if (J.done) return; if (!h.length) return finish(J, "this channel has no live feed", true); J.srcs = h; master(J); });
  }
  /* live series: add upcoming airings (guide listings) of each rule */
  function seriesLive() {
    var d = doc(); if (!d.ls || !d.ls.length) return;
    X.guideData(now()).then(function (G) {
      var d2 = doc(), t = now(), n = 0; d2.lr = d2.lr || [];
      (d2.ls || []).forEach(function (rule) {
        var c = ch(rule.ch); if (!recordable(c)) return; var cnt = 0;
        (G[c.id] || []).forEach(function (p) {
          if (p.e <= t || String(p.ti || "").toLowerCase() !== String(rule.t || "").toLowerCase() || cnt >= 24) return; cnt++;
          if ((rule.del || []).indexOf(Math.round(p.s)) >= 0 || d2.lr.some(function (x) { return x.ch === c.id && Math.abs(x.st - p.s) < 2; })) return;
          d2.lr.push({ id: newId(), ch: c.id, st: Math.round(p.s), en: Math.round(p.e), from: Math.round(Math.max(p.s, t)), t: p.ti, sub: p.sub || "", add: Math.round(t), ser: rule.k }); n++;
        });
      });
      if (n) save(d2);
    })["catch"](function () {});
  }
  function tickRec() {
    if (!X.ready) return;
    var t = now(), L = lrs(), ch2 = false;
    if (AR.tick++ % 12 === 0) seriesLive();
    L.forEach(function (r) {
      var s = vr(r.id);
      if (AR.jobs[r.id] || s.s === "done" || s.s === "fail" || s.s === "part") return;
      if (t >= r.st - PRE && t < r.en + POST) startJob(r);
      else if (t >= r.en + POST) { if (s.n) { s.s = "done"; s.gap = 1; s.err = "Cable was closed during the recording - kept what was saved"; } else { s.s = "fail"; s.err = "Cable wasn't open while it aired"; } ch2 = true; }
    });
    if (ch2) { pr(); changed(); }
    else if (Object.keys(AR.jobs).length && /^#\/dvr/.test(location.hash) && AR.tick % 2 === 0) renderDVR();
  }
  setInterval(tickRec, 5000);
  D.addEventListener("visibilitychange", function () { if (D.visibilityState === "visible") { AR.wl = AR.wl === "pending" ? null : AR.wl; wakeLock(); tickRec(); } });
  W.addEventListener("p5:ready", function () { setTimeout(tickRec, 1500); });
  function lrDelete(r) {
    stopJob(r.id);
    var d = doc(); d.lr = (d.lr || []).filter(function (x) { return x.id !== r.id; });
    if (r.ser) (d.ls || []).forEach(function (x) { if (x.k === r.ser) { x.del = x.del || []; if (x.del.indexOf(r.st) < 0) x.del.push(r.st); } });
    save(d); delete stAll()[r.id]; pr();
    return delData(r.id);
  }
  function lsCancel(k) {
    var d = doc(), t = now();
    d.ls = (d.ls || []).filter(function (x) { return x.k !== k; });
    var drop = (d.lr || []).filter(function (x) { return x.ser === k && x.st - PRE > t && !vr(x.id).n; });
    d.lr = (d.lr || []).filter(function (x) { return drop.indexOf(x) < 0; }); save(d);
  }
  /* playback: hls.js loader that serves https://lrec.cable/<id>/... from IndexedDB */
  function serve(url) {
    var m = /^https:\/\/lrec\.cable\/([^\/]+)\/(.+)$/.exec(url); if (!m) return Promise.reject(new Error("not a recording url"));
    var id = decodeURIComponent(m[1]), path = m[2].replace(/\?.*$/, ""), s = vr(id), base = VR + encodeURIComponent(id) + "/", q;
    if (path === "m.m3u8") {
      var bw = Math.round(s.bw || 2e6), t = "#EXTM3U\n#EXT-X-VERSION:6\n";
      if (s.aud) t += '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Audio",DEFAULT=YES,AUTOSELECT=YES,URI="' + base + 'a.m3u8"\n';
      t += "#EXT-X-STREAM-INF:BANDWIDTH=" + bw + (s.cod ? ',CODECS="' + s.cod + '"' : "") + (s.res ? ",RESOLUTION=" + s.res : "") + (s.aud ? ',AUDIO="aud"' : "") + "\n" + base + "v.m3u8\n";
      return Promise.resolve(t);
    }
    if ((q = /^(v|a)\.m3u8$/.exec(path))) return getIdx(id, q[1]).then(function (rows) {
      rows = rows.slice().sort(function (a, b) { return a.n - b.n; });
      var td = 1, lm = null, out = [], fin = !AR.jobs[id];
      rows.forEach(function (e, i) { td = Math.max(td, Math.ceil(e.d || 0)); if (e.x && i > 0) { out.push("#EXT-X-DISCONTINUITY"); lm = null; } if (e.m != null && e.m !== lm) { out.push('#EXT-X-MAP:URI="' + base + "i" + q[1] + "/" + e.m + '.mp4"'); lm = e.m; } out.push("#EXTINF:" + (+e.d).toFixed(3) + ","); out.push(base + q[1] + "/" + e.n + ".seg"); });
      return "#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:" + td + "\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-PLAYLIST-TYPE:" + (fin ? "VOD" : "EVENT") + "\n" + (out.length ? out.join("\n") + "\n" : "") + (fin ? "#EXT-X-ENDLIST\n" : "");
    });
    if ((q = /^(v|a|iv|ia)\/(\d+)\.\w+$/.exec(path))) return getSeg(id, q[1], +q[2]).then(function (b) { return b.slice ? b.slice(0) : b; });
    return Promise.reject(new Error("unknown recording path"));
  }
  function Loader(cfg) { this.config = cfg; this.stats = { aborted: false, loaded: 0, retry: 0, total: 0, chunkCount: 0, bwEstimate: 0, loading: { start: 0, first: 0, end: 0 }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 } }; this.dead = false; this.context = null; }
  Loader.prototype.load = function (ctx, cfg, cb) {
    var me = this, st = me.stats, pn = W.performance ? function () { return performance.now(); } : Date.now;
    me.context = ctx; st.loading.start = pn();
    serve(ctx.url).then(function (data) { if (me.dead) return; var n = typeof data === "string" ? data.length : data.byteLength; st.loaded = st.total = n; st.loading.first = st.loading.end = pn(); cb.onSuccess({ url: ctx.url, data: data, code: 200 }, st, ctx, null); },
      function (e) { if (!me.dead) cb.onError({ code: 404, text: String(e && e.message || e) }, ctx, null, st); });
  };
  Loader.prototype.abort = function () { this.dead = true; this.stats.aborted = true; };
  Loader.prototype.destroy = function () { this.dead = true; };
  Loader.prototype.getCacheAge = function () { return null; };
  Loader.prototype.getResponseHeader = function () { return null; };
  X.hlsOpts = (function (prev) { return function (u) { if (/^https:\/\/lrec\.cable\//.test(u)) return { loader: Loader, startPosition: 0, liveSyncDurationCount: 3, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 2, fragLoadingMaxRetry: 2 }; return prev ? prev(u) : null; }; })(X.hlsOpts);
  function playLR(r) {
    if (!vr(r.id).n) return X.toast("Nothing saved yet - try again in a few seconds");
    X.hlsLib().then(function (Hls) {
      if (!Hls || !Hls.isSupported()) return X.toast("Live recordings can't play on this browser (it has no Media Source support). Try Chrome, a Fire TV / Google TV, or iOS 17.1+.");
      var c = ch(r.ch);
      X.playVod(-1, { src: VR + encodeURIComponent(r.id) + "/m.m3u8", ti: r.t + (r.sub ? " - " + r.sub : ""), su: (c ? c.name + " \u00b7 " : "") + dayL(r.st), from: 0, k: "r" });
    }, function () { X.toast("The video player couldn't load - check the connection"); });
  }

  /* ---------- recordings list (old er(): one-time + series on Cable channels) ---------- */
  var SER = { at: 0, sig: "", rec: [], sch: [], busy: null };
  function seqChans() { return X.S.ch.filter(function (c) { return c.k === "seq"; }); }
  /* series airings: scan every Cable-programmed channel's schedule (from the rule's start, at most 7 days back, and the
     next 24 h). Done once per DVR visit when there are series rules; channel files are read without caching them. */
  function scanSeries(rules) {
    var sig = JSON.stringify(rules.map(function (x) { return [x.key, x.add, (x.del || []).length]; }));
    if (SER.sig === sig && now() - SER.at < 1800) return Promise.resolve(SER);
    if (SER.busy && SER.busy.sig === sig) return SER.busy.p;
    var t = now(), rec = [], sch = [], seen = {}, chans = seqChans(), i = 0;
    function one(c) {
      return X.J(X.U5("../roku/v2/ch/" + c.id + ".json")).then(function (j) {
        rules.forEach(function (rule) {
          var from = Math.max(rule.add, t - 604800), T = from, g = 0, isSh = rule.key.slice(0, 3) === "sh:", want = rule.key.slice(isSh ? 3 : 2), del = rule.del || [];
          while (T < t + 86400 && g++ < 1200) {
            var w = X.whatsOn(j, T);
            if (w.mode === "play" && w.src && w.kind !== "slate") {
              var s = T - (w.off || 0), src = orig(w.src), ok = isSh ? showOf(w.title) === want : src === want;
              if (ok && w.endAt > from && del.indexOf(src) < 0) {
                var k2 = src + (s > t ? ":" + Math.round(s) : "");
                if (!seen[k2]) { seen[k2] = 1; var it = null; if (!w.kind && j.loop) for (var q = 0; q < j.loop.items.length; q++) if (j.loop.items[q][0] === w.src) { it = j.loop.items[q]; break; }
                  (s > t ? sch : rec).push({ v: src, ch: c.id, st: Math.round(s), en: Math.round(w.endAt), t: w.title, ci: it && it[6] >= 0 ? it[6] : null, ser: rule }); }
              }
              T = Math.max(w.endAt, T + 30);
            } else if (w.mode === "live" || w.mode === "none") break;
            else T = Math.max(w.endAt, T + 30);
          }
        });
      })["catch"](function () {});
    }
    var p = new Promise(function (res) {
      var running = 0;
      function next() {
        while (running < 3 && i < chans.length) { running++; one(chans[i++]).then(function () { running--; SER.prog = i; if (i >= chans.length && !running) done(); else next(); }); }
        if (!chans.length) done();
      }
      function done() { SER.rec = rec.filter(function (x) { return x.st <= t; }).slice(0, 200); SER.sch = sch.slice(0, 30); SER.at = now(); SER.sig = sig; SER.busy = null; res(SER); }
      next();
    });
    SER.busy = { sig: sig, p: p }; SER.prog = 0;
    return p;
  }
  function lists() {
    var d = doc(), t = now(), rec = [], sch = [], vids = {};
    d.r.forEach(function (e) { var o = { one: e, v: e.v, ch: e.ch, st: e.st, en: e.en, t: e.t || nameOf(e.v), ci: e.ci, off: e.ov && e.off || 0 }; if (e.st > t) sch.push(o); else { rec.push(o); vids[e.v] = 1; } });
    return { rec: rec, sch: sch, vids: vids, rules: d.s || [], lr: (d.lr || []).slice(), lrules: d.ls || [] };
  }
  function playRec(o) {
    if (o.ci != null) return X.playVod(o.ci, { k: "m", ref: o.ci, ti: o.t, from: o.off || 0 });
    if (!/^https?:/.test(o.v)) return X.toast("This recording can't play in this version of Cable.");
    X.playVod(-1, { src: o.v, ti: o.t, su: o.ch && ch(o.ch) ? ch(o.ch).name + " \u00b7 " + dayL(o.st) : "From On Demand", from: o.off || 0, k: "r" });
  }
  function delRec(o) {
    var d = doc();
    if (o.one) d.r = d.r.filter(function (x) { return !(x.v === o.one.v && x.st === o.one.st && x.ch === o.one.ch); });
    else if (o.ser) d.s.forEach(function (x) { if (x.key === o.ser.key) (x.del = x.del || []).push(o.v); });
    save(d); X.toast("Deleted");
  }
  function menu(title, sub, acts) {
    var L = X.layer("px-sheet", '<div class="px-sbox"><div class="px-sh"><b>' + esc(title) + '</b><button type="button" class="px-x" data-x aria-label="Close">\u2715</button></div>' + (sub ? '<p class="cu5-sub">' + esc(sub) + "</p>" : "") + '<div class="px-list">' +
      acts.map(function (a, i) { return '<button type="button" class="px-row' + (a.danger ? " px-danger" : "") + '" data-i="' + i + '"' + (i === 0 ? " data-first" : "") + '><span class="px-l">' + esc(a.l) + (a.s ? "<small>" + esc(a.s) + "</small>" : "") + "</span></button>"; }).join("") + "</div></div>", { back: function () { L.close(); } });
    L.el.addEventListener("click", function (e) { if (e.target === L.el || e.target.closest("[data-x]")) return L.close(); var b = e.target.closest("[data-i]"); if (!b) return; L.close(); var a = acts[+b.getAttribute("data-i")]; if (a && a.f) a.f(); });
    X.focusFirst(L.el);
  }

  /* ---------- #/dvr ---------- */
  var DV = { items: [] };
  function card(it, i) {
    return '<button type="button" class="dvr5-it" data-dv="' + i + '"><span class="dvr5-ic ' + (it.cls || "") + '" aria-hidden="true"></span><span class="dvr5-t"><b>' + esc(it.label) + "</b><small>" + esc(it.sub || "") + "</small></span>" + (it.badge ? '<span class="dvr5-b ' + (it.bcls || "") + '">' + esc(it.badge) + "</span>" : "") + "</button>";
  }
  function renderDVR() {
    if (!/^#\/dvr/.test(location.hash)) return;
    var keep = D.activeElement && D.activeElement.getAttribute && D.activeElement.getAttribute("data-dv");
    var Lx = lists(), t = now(), items = [], secs = [];
    function sec(title, arr, empty) { var s = '<section class="set5-s"><h2>' + esc(title) + '</h2><div class="dvr5-l">'; if (!arr.length) s += '<p class="dvr5-e">' + esc(empty) + "</p>"; arr.forEach(function (it) { items.push(it); s += card(it, items.length - 1); }); secs.push(s + "</div></section>"); }
    var recd = [], schd = [];
    Lx.lr.forEach(function (r) {
      var st = status(r), s = vr(r.id), c = ch(r.ch), sub = dayL(r.st) + (c ? " \u00b7 " + c.name : "") + (s.n ? " \u00b7 " + mins(s.d || 0) + " \u00b7 " + mb(s.b) : "") + (s.err ? " \u00b7 " + s.err : "");
      var it = { label: r.t + (r.sub ? " - " + r.sub : ""), sub: sub, badge: STL[st] + (r.ser ? " (series)" : ""), bcls: st, cls: st === "rec" ? "rec" : st === "sch" ? "sch" : "rd", st: r.st, go: function () { lrMenu(r); } };
      (st === "sch" ? schd : recd).push(it);
    });
    function seqItem(o, sched) { var c = o.ch ? ch(o.ch) : null; return { label: o.t, sub: (c ? (sched ? "Airs " : "Aired ") + dayL(o.st) + " on " + c.name : "From On Demand") + " \u00b7 " + mins(Math.max(60, o.en - o.st)), badge: sched ? "Scheduled" : "Recorded", bcls: sched ? "sch" : "done", cls: sched ? "sch" : "rd", st: o.st, go: function () { seqMenu(o, sched); } }; }
    Lx.rec.forEach(function (o) { recd.push(seqItem(o, false)); });
    Lx.sch.forEach(function (o) { schd.push(seqItem(o, true)); });
    var scanning = Lx.rules.length && !(SER.sig && now() - SER.at < 1800 && SER.sig === JSON.stringify(Lx.rules.map(function (x) { return [x.key, x.add, (x.del || []).length]; })));
    if (Lx.rules.length && !scanning) {
      SER.rec.forEach(function (o) { if (!Lx.vids[o.v]) { Lx.vids[o.v] = 1; var it = seqItem(o, false); it.badge = "Recorded (series)"; recd.push(it); } });
      SER.sch.forEach(function (o) { var it = seqItem(o, true); it.badge = "Scheduled (series)"; schd.push(it); });
    }
    recd.sort(function (a, b) { return b.st - a.st; }); schd.sort(function (a, b) { return a.st - b.st; });
    var rules = [];
    Lx.rules.forEach(function (rule) { rules.push({ label: "\u25cf\u25cf " + rule.name, sub: "Records every airing on every Cable channel \u00b7 set " + dayL(rule.add), cls: "ser", go: function () { menu("Series: " + rule.name, "", [{ l: "Cancel series recording", danger: true, f: function () { unrecSeries(rule.key); X.toast("Series recording cancelled"); } }, { l: "Keep" }]); } }); });
    Lx.lrules.forEach(function (rule) { var c = ch(rule.ch); rules.push({ label: "\u25cf\u25cf " + rule.t, sub: "Every airing on " + (c ? c.name : rule.ch) + " \u00b7 records on this device", cls: "ser", go: function () { menu("Series: " + rule.t, c ? c.name : "", [{ l: "Cancel series recording", danger: true, f: function () { lsCancel(rule.k); X.toast("Series recording cancelled"); } }, { l: "Keep" }]); } }); });
    sec("Recorded (" + recd.length + ")" + (scanning ? " \u00b7 finding series airings\u2026" : ""), recd, "Nothing recorded yet. Open the player's More menu on a channel and choose Record, or press Record on a title page.");
    sec("Scheduled (" + schd.length + ")", schd.slice(0, 60), "Nothing scheduled.");
    sec("Series Recordings (" + rules.length + ")", rules, "No series recordings.");
    X.setView('<div class="page set5 dvr5"><div class="page-h"><div><h1>My DVR</h1><p>Recordings for this profile. Cable channels: recordings play from On Demand any time. Live network channels record on this device while Cable is open.</p></div></div>' + secs.join("") + "</div>", "dvr");
    DV.items = items;
    if (keep != null) { var b = $('[data-dv="' + keep + '"]'); if (b) try { b.focus({ preventScroll: true }); } catch (e) {} }
    if (scanning) scanSeries(Lx.rules).then(function () { renderDVR(); });
  }
  D.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-dv]"); if (!b) return; var it = DV.items[+b.getAttribute("data-dv")]; if (it && it.go) it.go(); });
  function seqMenu(o, sched) {
    if (sched) return menu("Scheduled: " + o.t, dayL(o.st) + (o.ch && ch(o.ch) ? " on " + ch(o.ch).name : ""), [{ l: o.ser && !o.one ? "Skip this airing" : "Cancel this recording", danger: true, f: function () { delRec(o); } }, { l: "Keep" }]);
    menu(o.t, "Recorded " + (o.ch && ch(o.ch) ? dayL(o.st) + " \u00b7 " + ch(o.ch).name : "from On Demand"), [{ l: "\u25b6 Play from start", f: function () { playRec(o); } }, { l: "Delete recording", danger: true, f: function () { delRec(o); } }, { l: "Cancel" }]);
  }
  function lrMenu(r) {
    var st = status(r), acts = [];
    if (st === "sch") acts.push({ l: "Cancel this recording", danger: true, f: function () { lrDelete(r); X.toast("Recording cancelled"); } });
    else {
      if (st !== "fail" || vr(r.id).n) acts.push({ l: "\u25b6 Play from start" + (st === "rec" ? " (you can watch while it records)" : ""), f: function () { playLR(r); } });
      if (st === "rec") acts.push({ l: "Stop recording", f: function () { stopJob(r.id, "stopped early"); X.toast("Recording stopped - saved what aired so far"); changed(); } });
      acts.push({ l: "Delete recording", danger: true, f: function () { lrDelete(r).then(function () { X.toast("Recording deleted"); }); } });
    }
    acts.push({ l: "Cancel" });
    var c = ch(r.ch); menu(r.t + (r.sub ? " - " + r.sub : ""), STL[st] + " \u00b7 " + dayL(r.st) + " \u2013 " + X.clock(r.en) + (c ? " \u00b7 " + c.name : ""), acts);
  }
  X.routes.dvr = renderDVR;

  /* ---------- Record from the live player (old zn / Ur) ---------- */
  function recordLive(P) { var c = ch(P.chId); if (!c) return; recordAt(c.id, now() - (X.TS ? X.TS.behind(P) : 0)); }
  /* 2026-12-31: record the program airing on channel chId at air time T (now, or a later program picked in the guide) */
  function recordAt(chId, T) {
    var c = ch(chId); if (!c) return;
    if (c.k === "seq") {
      seqAt(c.id, T).then(function (p) {
        if (!p) return X.toast("This program can't be recorded");
        var d = doc(), one = hasOne(d, c.id, p.s), rk = ruleKey(p), ser = d.s.some(function (x) { return x.key === rk; }), sh = showOf(p.title), acts = [];
        acts.push(one ? { l: "Cancel this recording", f: function () { unrecOne(c, p); X.toast("Recording cancelled"); } } : { l: "\u25cf Record this " + (sh ? "episode" : "program"), f: function () { recOne(c, p); X.toast("Recording \u25cf " + p.title); } });
        if (!p.ov) acts.push(ser ? { l: "Cancel series recording", f: function () { unrecSeries(rk); X.toast("Series recording cancelled"); } } : { l: "\u25cf\u25cf Record series" + (sh ? " (all airings of " + sh + ")" : " (every airing)"), f: function () { recSeries(rk, sh || p.title); X.toast("Series recording set \u25cf\u25cf " + (sh || p.title)); } });
        acts.push({ l: "Cancel" });
        menu("Record: " + p.title, X.clock(p.s) + " \u2013 " + X.clock(p.e) + " \u00b7 " + c.n + " " + c.name, acts);
      })["catch"](function () { X.toast("Couldn't load this channel's schedule"); });
      return;
    }
    if (!recordable(c)) return X.toast("This channel can't be recorded");
    X.guideData(Math.max(now(), T || 0)).then(function () {
      var t = now(), g = X.progAt(c.id, Math.max(t, T || 0)), acts = [];
      if (!g || g.e <= t) {
        [[30, "30 minutes"], [60, "hour"], [120, "2 hours"]].forEach(function (x) { acts.push({ l: "\u25cf Record the next " + x[1], f: function () { lrAdd(c, { s: t, e: t + 60 * x[0], t: c.name + " (live)" }); X.toast("Recording \u25cf " + c.name + " for " + x[1] + " on this device"); } }); });
      } else {
        var one = lrAt(c.id, g.s), ser = lsAt(c.id, g.ti);
        acts.push(one ? { l: status(one) === "rec" ? "Stop this recording" : "Cancel this recording", f: function () { if (status(one) === "rec") { stopJob(one.id, "stopped early"); X.toast("Recording stopped - saved what aired so far"); } else { lrDelete(one); X.toast("Recording cancelled"); } } }
          : { l: "\u25cf Record this program", f: function () { lrAdd(c, { s: g.s, e: g.e, t: g.ti, sub: g.sub }); X.toast((g.s > t ? "Scheduled to record \u25cf " + X.clock(g.s) : "Recording \u25cf " + g.ti) + " on this device"); } });
        acts.push(ser ? { l: "Cancel series recording", f: function () { lsCancel(ser.k); X.toast("Series recording cancelled"); } }
          : { l: "\u25cf\u25cf Record series (every airing of " + g.ti + " on " + c.name + ")", f: function () { var d = doc(); d.ls = d.ls || []; var k = lsKey(c.id, g.ti); if (!d.ls.some(function (x) { return x.k === k; })) d.ls.push({ k: k, ch: c.id, t: g.ti, add: Math.round(t), del: [] }); save(d); lrAdd(c, { s: g.s, e: g.e, t: g.ti, sub: g.sub }, k, true); seriesLive(); X.toast("Series recording set \u25cf\u25cf " + g.ti + " (on this device)"); } });
      }
      acts.push({ l: "Cancel" });
      menu("Record: " + (g && g.e > t ? g.ti + (g.sub ? " - " + g.sub : "") : c.name + " (live)"), (g && g.e > t ? X.clock(g.s) + " - " + X.clock(g.e) : "No guide listing") + " \u00b7 " + c.n + " " + c.name + " \u00b7 Live recordings save on this device while Cable is open. About 1 GB an hour.", acts);
    });
  }
  function isRecLive(P) {
    var c = ch(P.chId); if (!c) return false; var t = now();
    if (c.k === "hls") { var L = lrs(); for (var i = 0; i < L.length; i++) if (L[i].ch === c.id && L[i].st - PRE <= t && t < L[i].en && status(L[i]) === "rec") return true; return false; }
    var pr0 = P.prog; return !!(pr0 && doc().r.some(function (x) { return x.ch === c.id && Math.abs(x.st - pr0.s) < 2; }));
  }
  /* 2026-12-31 guide dot: is the program on channel chId starting at s (title t) set to record? "one" | "series" | "" */
  function recState(chId, s, t) {
    var c = ch(chId); if (!c) return ""; var d = doc();
    if (c.k === "seq") {
      if (hasOne(d, chId, s)) return "one";
      var sh = showOf(t); if (sh && d.s.some(function (x) { return x.key === "sh:" + sh; })) return "series";
      return "";
    }
    if (lrAt(chId, s)) return "one";
    if (t && lsAt(chId, t)) return "series";
    return "";
  }
  X.px.addAct({ id: "rec", order: 20, label: "Record", sub: "One-time or series, kept in My DVR", show: function (P) { var c = P.live && ch(P.chId); return !!(c && (c.k === "seq" || recordable(c))); }, value: function (P) { return isRecLive(P) ? "\u25cf Recording" : ""; }, run: recordLive });
  X.px.addAct({ id: "dvr", order: 40, label: "My DVR", run: function () { X.closePlayer(); location.hash = "#/dvr"; } });
  X.px.addAct({ id: "dls", order: 42, label: "Downloads", run: function () { X.closePlayer(); location.hash = "#/downloads"; } });

  /* ---------- Downloads ---------- */
  var CACHE = "offline-downloads-v1", busy = {}, prog = {}, Q = [], qOn = false, DLOK = !!(W.caches && W.fetch && W.Response && W.Promise);
  function dlKey() { return "cable_dl" + X.pfSfx(); }
  function dlList() { var l = rd(dlKey(), []); return Array.isArray(l) ? l : []; }
  function dlSave(L) { wr(dlKey(), L); }
  function canDL(u) { return DLOK && /^https:\/\/archive\.org\/download\/[^\/]+\/.+\.(mp4|m4v|mov|webm|mkv|mpeg4)(\?|$)/i.test(String(u || "")); }
  function corsURL(u) { return String(u).replace(/^https:\/\/archive\.org\/download\//, "https://archive.org/cors/"); }
  function has(u) { return dlList().some(function (x) { return x.u === u && x.done; }); }
  function dlRefresh() { if (/^#\/downloads/.test(location.hash)) renderDL(); paintTitle(); }
  function tellSW() { try { var c = navigator.serviceWorker && navigator.serviceWorker.controller; if (c) c.postMessage({ cableDL: 1 }); } catch (e) {} }
  function dlStart(u, t, d, quiet) {
    if (!canDL(u)) { X.toast("This program can't be downloaded."); return Promise.resolve(false); }
    if (busy[u]) { if (!quiet) X.toast("Already downloading."); return Promise.resolve(false); }
    if (has(u)) { if (!quiet) X.toast("Already downloaded. Find it in Downloads."); return Promise.resolve(true); }
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    busy[u] = 1; prog[u] = 0;
    var L = dlList().filter(function (x) { return x.u !== u; }); L.unshift({ u: u, t: t, d: d || 0, at: Date.now(), done: 0, sz: 0 }); dlSave(L); dlRefresh();
    if (!quiet) X.toast("Downloading \u201c" + t + "\u201d. Keep Cable open until it finishes.");
    return fetch(corsURL(u), { mode: "cors" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      var total = +(res.headers.get("content-length") || 0), got = 0, type = res.headers.get("content-type") || "video/mp4";
      if (!/^video\//.test(type)) type = "video/mp4";
      var body = res.body;
      if (body && W.TransformStream && body.pipeThrough) {
        body = body.pipeThrough(new TransformStream({ transform: function (c, ctl) { got += c.byteLength; if (total) prog[u] = got / total; ctl.enqueue(c); } }));
        var tm = setInterval(function () { if (!busy[u]) return clearInterval(tm); dlRefresh(); }, 1500);
        return caches.open(CACHE).then(function (c) { return c.put(u, new Response(body, { headers: { "Content-Type": type, "Content-Length": String(total || "") } })).then(function () { clearInterval(tm); return total || got; }); });
      }
      return res.blob().then(function (b) { return caches.open(CACHE).then(function (c) { return c.put(u, new Response(b, { headers: { "Content-Type": type, "Content-Length": String(b.size) } })); }).then(function () { return b.size; }); });
    }).then(function (size) {
      delete busy[u]; delete prog[u];
      var L2 = dlList(); L2.forEach(function (x) { if (x.u === u) { x.done = 1; x.sz = size; } }); dlSave(L2); tellSW(); dlRefresh();
      if (!quiet) X.toast("Downloaded \u201c" + t + "\u201d. It plays offline from Downloads.");
      return true;
    })["catch"](function (err) {
      delete busy[u]; delete prog[u]; dlSave(dlList().filter(function (x) { return x.u !== u; }));
      caches.open(CACHE).then(function (c) { return c["delete"](u); })["catch"](function () {}); dlRefresh();
      var m = String(err && (err.name || err.message) || "");
      X.toast(/Quota/i.test(m) ? "Not enough space on this device for that download." : "Download didn't finish. Check your connection and try again.");
      return false;
    });
  }
  function dlQueue(items) {
    var n = 0;
    items.forEach(function (x) { if (canDL(x.u) && !has(x.u) && !busy[x.u] && !Q.some(function (q) { return q.u === x.u; })) { Q.push(x); n++; } });
    if (n) X.toast("Downloading " + n + (n === 1 ? " episode" : " episodes") + ", one after another. Keep Cable open until they finish."); else X.toast("Those are already downloaded.");
    dlRefresh(); if (!qOn) next(); return n;
    function next() { if (!Q.length) { qOn = false; dlRefresh(); return; } qOn = true; var x = Q.shift(); dlStart(x.u, x.t, x.d, true).then(function (ok) { if (ok === false && !has(x.u)) { Q = []; qOn = false; dlRefresh(); return; } next(); }); }
  }
  function dlRemove(u) { dlSave(dlList().filter(function (x) { return x.u !== u; })); return caches.open(CACHE).then(function (c) { return c["delete"](u); }).then(function () { tellSW(); dlRefresh(); X.toast("Download deleted. Space freed on this device."); }); }
  /* the player tries the downloaded copy first (blob from Cache Storage: seeks, plays offline) */
  var BLOB = { u: "", url: "" };
  X.vodSrc = (function (prev) { return function (u) {
    if (!DLOK || !has(u)) return prev ? prev(u) : null;
    if (BLOB.u === u && BLOB.url) return BLOB.url;
    return caches.open(CACHE).then(function (c) { return c.match(u); }).then(function (r) { return r ? r.blob() : null; }).then(function (b) {
      if (!b) return null; try { if (BLOB.url) URL.revokeObjectURL(BLOB.url); } catch (e) {} BLOB.u = u; BLOB.url = URL.createObjectURL(b); return BLOB.url; });
  }; })(X.vodSrc);
  var DLV = { items: [] };
  function renderDL() {
    if (!/^#\/downloads/.test(location.hash)) return;
    var keep = D.activeElement && D.activeElement.getAttribute && D.activeElement.getAttribute("data-dl");
    var L = dlList().filter(function (x) { return x.done || busy[x.u]; }), items = [];
    var html = '<div class="page set5 dvr5"><div class="page-h"><div><h1>Downloads</h1><p>Saved on this device for this profile. They play without a connection. The files are too big to follow your account to other devices.</p></div></div><section class="set5-s"><div class="dvr5-l" id="dl5-usage"></div><div class="dvr5-l">';
    if (!L.length) html += '<p class="dvr5-e">' + (DLOK ? "Nothing downloaded yet. Open a movie or show and press Download." : "This browser can't save downloads.") + "</p>";
    L.forEach(function (x) {
      var live = !!busy[x.u]; items.push(x);
      html += '<button type="button" class="dvr5-it" data-dl="' + (items.length - 1) + '"><span class="dvr5-ic ' + (live ? "dl" : "rd") + '" aria-hidden="true"></span><span class="dvr5-t"><b>' + esc(x.t || "Program") + "</b><small>" + (live ? "Downloading\u2026 " + Math.round((prog[x.u] || 0) * 100) + "%" : "Saved on this device \u00b7 " + mb(x.sz) + " \u00b7 plays offline") + '</small></span><span class="dvr5-b ' + (live ? "rec" : "done") + '">' + (live ? Math.round((prog[x.u] || 0) * 100) + "%" : mb(x.sz)) + "</span></button>";
    });
    html += "</div></section></div>";
    X.setView(html, "downloads"); DLV.items = items;
    if (keep != null) { var b = $('[data-dl="' + keep + '"]'); if (b) try { b.focus({ preventScroll: true }); } catch (e) {} }
    try { if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (q) { var e = $("#dl5-usage"); if (e && q.quota) e.innerHTML = '<p class="dvr5-e">Using ' + mb(q.usage) + " of " + mb(q.quota) + " available to Cable on this device.</p>"; }); } catch (e) {}
  }
  D.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-dl]"); if (!b) return;
    var x = DLV.items[+b.getAttribute("data-dl")]; if (!x) return;
    if (busy[x.u]) return menu(x.t, "Downloading\u2026", [{ l: "Keep downloading" }]);
    menu(x.t, "Saved on this device \u00b7 " + mb(x.sz), [{ l: "\u25b6 Play", f: function () { playDL(x); } }, { l: "Delete download", danger: true, f: function () { dlRemove(x.u); } }, { l: "Cancel" }]);
  });
  function playDL(x) { X.playVod(-1, { src: x.u, ti: x.t, su: "Downloaded", k: "d", dur: x.d }); }
  X.routes.downloads = renderDL;
  X.px.addAct({ id: "dl", order: 30, label: "Download", sub: "Watch offline on this device", show: function (P) { return !P.live && P.vodSrc0 && canDL(P.vodSrc0); }, value: function (P) { var u = P.vodSrc0; return busy[u] ? Math.round((prog[u] || 0) * 100) + "%" : has(u) ? "Downloaded" : ""; }, run: function (P) { var u = P.vodSrc0; if (has(u)) return X.toast("Already downloaded. Find it in Downloads."); dlStart(u, P.vodTi || nameOf(u), P.dur || 0); } });
  W.addEventListener("p5:play", function (e) { var d = e.detail || {}; if (d.kind !== "vod") return; var P = X.player(); if (P) { P.vodSrc0 = d.src; P.vodTi = d.title; } });

  /* ---------- title pages: Record + Download buttons ---------- */
  function curTitle() { var m = location.hash.match(/^#\/title\/(s|m)\/(\d+)/); if (!m) return null; return X.S.all[m[1] + m[2]] || null; }
  function paintTitle() {
    var it = curTitle(), btns = $(".btns #d-play") && $("#d-play").parentNode; if (!it || !btns) return;
    var r = $(".tt5-rec", btns), dl = $(".tt5-dl", btns), d = doc();
    if (!r) { r = D.createElement("button"); r.type = "button"; r.className = "btn sec tt5-rec"; btns.appendChild(r); }
    var on = it.t === "s" ? d.s.some(function (x) { return x.key === "sh:" + it.n; }) : !!lists().vids[RXu(it)];
    r.innerHTML = '<i class="tt5-dot' + (on ? " on" : "") + '"></i><span>' + (on ? (it.t === "s" ? "Series recording" : "In My DVR") : (it.t === "s" ? "Record series" : "Record")) + "</span>";
    r.setAttribute("aria-pressed", on ? "true" : "false");
    if (!DLOK) return;
    if (!dl) { dl = D.createElement("button"); dl.type = "button"; dl.className = "btn sec tt5-dl"; btns.appendChild(dl); }
    if (it.t === "m") { var u = RXu(it); if (u === null) { X.itemRow(it.ci).then(function (row) { TU[it.ci] = row && row[0] || ""; paintTitle(); }); dl.hidden = true; return; } dl.hidden = !canDL(u); dl.textContent = busy[u] ? "Downloading " + Math.round((prog[u] || 0) * 100) + "%" : has(u) ? "\u2713 Downloaded" : "\u2193 Download"; }
    else { var eps = $$(".ep[data-ep]"), n = Q.length + Object.keys(busy).length; dl.hidden = !eps.length; dl.textContent = n ? "\u2193 Downloading (" + n + " left)" : "\u2193 Download season"; }
  }
  var TU = {};
  function RXu(it) { return it.t === "m" ? (TU[it.ci] == null ? null : TU[it.ci]) : null; }
  D.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".tt5-rec, .tt5-dl"); if (!b) return;
    var it = curTitle(); if (!it) return;
    if (b.classList.contains("tt5-rec")) {
      if (it.t === "s") { var k = "sh:" + it.n; if (doc().s.some(function (x) { return x.key === k; })) { unrecSeries(k); X.toast("Series recording cancelled"); } else { recSeries(k, it.n); X.toast("Series recording set \u25cf\u25cf " + it.n); } }
      else X.itemRow(it.ci).then(function (row) {
        var u = row && row[0]; if (!u) return; var d = doc(), had = d.r.some(function (x) { return x.v === u; });
        if (had) { d.r = d.r.filter(function (x) { return x.v !== u; }); save(d); X.toast("Deleted from My DVR"); }
        else { var t = now(); d.r.push({ v: u, ch: "", st: Math.round(t), en: Math.round(t + (row[2] || 0)), add: Math.round(t), t: it.n, ci: it.ci }); save(d); X.toast("Recorded \u25cf " + it.n); }
      });
      return;
    }
    if (it.t === "m") { var u = RXu(it); if (!u) return; if (has(u)) return X.toast("Already downloaded. Find it in Downloads."); dlStart(u, it.n, 0); }
    else {
      var eps = $$(".ep[data-ep]"); if (!eps.length) return;
      Promise.all(eps.map(function (el) { var ci = +el.getAttribute("data-ep"); return X.itemRow(ci).then(function (row) { var tt = el.querySelector(".en, h3, b"); return row && { u: row[0], t: it.n + " " + (el.getAttribute("data-se") ? "S" + el.getAttribute("data-se").replace("x", " E") + ": " : "") + (row[1] || ""), d: row[2] || 0 }; })["catch"](function () { return null; }); }))
        .then(function (L) { var ok = L.filter(function (x) { return x && canDL(x.u); }); if (!ok.length) return X.toast("These episodes can't be downloaded."); dlQueue(ok); });
    }
  });
  var mo = null;
  function watchView() { var v = $("#view"); if (!v || mo || !W.MutationObserver) return; mo = new MutationObserver(function () { if (/^#\/title\//.test(location.hash) && !$(".tt5-rec")) paintTitle(); }); mo.observe(v, { childList: true, subtree: true }); }
  W.addEventListener("p5:ready", watchView); if (X.ready) watchView();
  subs.push(paintTitle);

  /* ---------- Me + Settings ---------- */
  X.meButtons.push({ label: "My DVR", href: "#/dvr" }, { label: "Downloads", href: "#/downloads" });
  X.settings.push({ id: "dvr", title: "Recordings & downloads", order: 35, rows: function () {
    var Lx = lists(), n = Lx.rec.length + Lx.lr.filter(function (r) { return status(r) !== "sch"; }).length, dn = dlList().filter(function (x) { return x.done; }).length;
    return [{ label: "My DVR", sub: "Recorded, scheduled and series recordings", value: n + " recorded", href: "#/dvr", id: "set-dvr" }, { label: "Downloads", sub: "Movies and episodes saved on this device", value: dn + " saved", href: "#/downloads", id: "set-dls" }];
  } });
  X.DVR = { doc: doc, lists: lists, status: status, recordAt: recordAt, recState: recState, menu: menu, sub: function (f) { subs.push(f); }, recordable: function (c) { return !!(c && (c.k === "seq" || recordable(c))); }, lrAdd: lrAdd, lrDelete: lrDelete, serve: serve, tick: tickRec, scan: scanSeries, showOf: showOf, dl: { list: dlList, start: dlStart, has: has, remove: dlRemove, queue: dlQueue, can: canDL } };
})();
