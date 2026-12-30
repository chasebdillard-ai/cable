/* Cable+: Pause & Rewind Live (2026-12-14). Members only (CABLE_PERKS.on()).
   Works on Cable-programmed channels (the scheduled "seq" lineup: YouTube and archive.org MP4 programs, plus scheduled
   on-demand specials). Cable knows exactly what aired at every second, so "rewinding" means playing the same program at an
   earlier point in our own player: Pause, back 30 s, forward 30 s (never past live), Back to Live. When a program ends the
   player rolls into whatever aired next, so you stay N minutes behind live like a DVR buffer.
   Not on live network feeds (hls) or web channels: those players have no seekable history worth trusting.
   While it runs, the live picture is put to sleep (same as the Sleep timer) and is retuned on Back to Live.
   Entry: remote menu "Pause" button, or the remote's Play/Pause key while watching live TV. */
(function (W, D) {
  "use strict";
  var CX = W.CX; if (!CX || W.CABLE_TS) return;
  var DAY = 86400, ts = null;

  function C() { return W.CABLE; }
  function now() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1e3; }
  function chan() { var c = C(); return c && c.CH[c.S.ch]; }
  function able(c) { return !!(c && c.seq && c.seq.length && c.pre && !(c.hls && c.hls.length) && !c.web); }
  function fmt(s) { s = Math.max(0, Math.round(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (x < 10 ? "0" : "") + x; }
  function clock(t) { var d = new Date(t * 1e3), h = d.getHours(), m = d.getMinutes(); return ((h + 11) % 12 + 1) + ":" + (m < 10 ? "0" : "") + m + (h < 12 ? " AM" : " PM"); }
  function title(i) {
    var c = C(), v = c.G(i); if (!v) return "";
    var sh = v[4] >= 0 && c.shows ? c.shows()[v[4]] : null;
    return sh ? sh.n + (v[1] && v[1] !== sh.n ? " \u2013 " + v[1] : "") : v[1];
  }
  // What aired on channel ch at air time T, as something our player can play.
  function resolve(ch, T) {
    var c = C(), ov = null;
    try { ov = c.Q ? c.Q(ch, T) : null; } catch (e) {}
    if (ov) {
      if (ov.slate) return { gap: 1, until: ov.end };
      if (ov.vod && ov.hls && ov.hls.length && (/^https:/.test(ov.hls[0]) || ov.cbad)) return { k: "mp4", url: ov.hls[0], t0: ov.start - (ov.so || 0), end: ov.end, sl: ov.end, t: ov.title || "" };
      if (ov.vod && /^[\w-]{11}$/.test(ov.vid || "")) return { k: "yt", id: ov.vid, t0: ov.start - (ov.so || 0), end: ov.end, sl: ov.end, t: ov.title || "" };
      return { no: 1, until: ov.end, t: ov.title || "Live event" };
    }
    var p = c.at(ch, T), v = c.G(p.i); if (!v) return { no: 1, until: p.sl || p.end };
    if (T >= p.end) return { gap: 1, until: p.sl || p.end };
    if (/^https:/.test(v[0])) return { k: "mp4", url: v[0], t0: p.start - ((c.vso && c.vso(v[0])) || 0), end: p.end, sl: p.sl || p.end, t: title(p.i) };
    return { k: "yt", id: v[0], t0: p.start, end: p.end, sl: p.sl || p.end, t: title(p.i) };
  }

  /* ---------- player ---------- */
  function open(opt) {
    var c = C(); if (!c || !c.S || !c.S.started) return;
    if (!CX.perk()) return CX.nag(opt && opt.catchup ? "Catch Up TV" : "Pause & Rewind Live");
    var ch = opt && opt.ch || chan();
    if (!able(ch)) return CX.toast(opt && opt.catchup ? "Catch Up works on Cable-programmed channels, not live network feeds." : "Pause & Rewind works on Cable-programmed channels, not live network feeds.", 3800);
    if (ts) close(true);
    var T = opt && opt.at != null ? opt.at : now();
    T = Math.max(now() - DAY, Math.min(now(), T));
    if (ch.idx !== c.S.ch) { try { c.tune(ch.idx, { quiet: true }); } catch (e) {} }
    try { c.sleepPic(); } catch (e) {}
    W.__cxTS = true;
    var m = CX.modal({ cls: "cx-ts", label: "Pause and rewind", sticky: true, all: false,
      back: function () { close(); },
      onKey: function (k) {
        show();
        if (k === "pp") { toggle(); return true; }
        if (k === "rw") { jump(-30); return true; }
        if (k === "ff") { jump(30); return true; }
        return false;
      } });
    ts = { m: m, ch: ch, T: T, catchup: !!(opt && opt.catchup), playing: !(opt && opt.paused), item: null, wall: Date.now(), yt: null, v: null, hideT: 0, tick: 0, gen: 0 };
    m.render('<div class="ts-stage"><div class="ts-yt"><div id="ts-ytp"></div></div><video class="ts-v" playsinline webkit-playsinline preload="auto" hidden></video><div class="ts-msg" hidden></div></div>' +
      '<div class="ts-bar"><div class="ts-top"><span class="ts-badge"></span><span class="ts-t"></span><span class="ts-d"></span></div>' +
      '<div class="ts-prog"><i class="ts-fill"></i><i class="ts-live"></i></div><div class="ts-times"><span class="ts-a"></span><span class="ts-b"></span></div>' +
      '<div class="ts-btns"><button type="button" class="cx-f cx-b" data-t="rw">\u23ea 30s</button><button type="button" class="cx-f cx-b pri cx-auto ts-pp" data-t="pp">\u23f8 Pause</button>' +
      '<button type="button" class="cx-f cx-b" data-t="ff">30s \u23e9</button><button type="button" class="cx-f cx-b ts-golive" data-t="live">\u25cf Back to Live</button>' +
      (W.CABLE_TS_EXTRA ? W.CABLE_TS_EXTRA() : "") + "</div></div>");
    m.box.addEventListener("click", function (ev) {
      show(); var b = ev.target.closest("[data-t]"); if (!b) { if (ev.target.closest(".ts-stage")) toggle(); return; }
      var a = b.dataset.t;
      if (a === "pp") toggle(); else if (a === "rw") jump(-30); else if (a === "ff") jump(30); else if (a === "live") close();
      else if (W.CABLE_TS_ACT) W.CABLE_TS_ACT(a);
    });
    m.root.addEventListener("mousemove", show); m.root.addEventListener("touchstart", show, { passive: true });
    load(T); paint();
    ts.tick = setInterval(paint, 500);
    show();
    if (!ts.playing) CX.toast("Paused \u00b7 press Play to resume", 2200);
  }
  function cur() { // current air time being watched
    if (!ts) return now();
    if (!ts.item || ts.item.gap || ts.item.no) return ts.T + (ts.playing ? (Date.now() - ts.wall) / 1e3 : 0);
    var p = pos(); return p == null ? ts.T : ts.item.t0 + p;
  }
  function pos() {
    var p = null;
    try { if (ts.item.k === "yt" && ts.yt && ts.yt.getCurrentTime) p = ts.yt.getCurrentTime(); else if (ts.item.k === "mp4" && ts.v && ts.v.readyState >= 1) p = ts.v.currentTime; } catch (e) {}
    if (p == null || isNaN(p)) return null;
    if (ts.want != null) { // a load/seek is still settling: trust our own clock until the player gets there
      if (Math.abs(p - ts.want) < 4 || Date.now() - ts.wantAt > 10000) ts.want = null; else return null;
    }
    return p;
  }
  function want(off) { ts.want = off; ts.wantAt = Date.now(); }
  function stopMedia() {
    if (!ts) return;
    try { if (ts.yt) { ts.yt.stopVideo && ts.yt.stopVideo(); } } catch (e) {}
    try { if (ts.v) { ts.v.pause(); ts.v.hidden = true; } } catch (e) {}
  }
  function msg(t) { var e = ts.m.box.querySelector(".ts-msg"); if (!t) { e.hidden = true; return; } e.textContent = t; e.hidden = false; }
  function load(T) {
    if (!ts) return; var g = ++ts.gen;
    T = Math.max(now() - DAY, Math.min(now() - 1, T));
    var it = resolve(ts.ch, T); ts.item = it; ts.T = T; ts.wall = Date.now();
    stopMedia(); msg("");
    var yb = ts.m.box.querySelector(".ts-yt");
    if (it.gap || it.no) {
      yb.style.visibility = "hidden";
      msg(it.no ? (it.t ? it.t + " \u2013 " : "") + "this part can't be replayed. It picks up after it ends." : "Up next\u2026");
      return;
    }
    var off = Math.max(0, T - it.t0); want(off);
    if (it.k === "mp4") {
      yb.style.visibility = "hidden";
      var v = ts.v = ts.m.box.querySelector(".ts-v"); v.hidden = false;
      v.onended = function () { if (ts && g === ts.gen) load(it.sl + 0.5); };
      v.onerror = function () { if (ts && g === ts.gen) msg("This program won't play here right now."); };
      v.onloadedmetadata = function () { try { v.currentTime = off; } catch (e) {} if (ts && ts.playing) v.play().catch(function () {}); };
      if (v.getAttribute("src") !== it.url) { v.src = it.url; try { v.load(); } catch (e) {} } else { try { v.currentTime = off; } catch (e) {} if (ts.playing) v.play().catch(function () {}); }
      return;
    }
    yb.style.visibility = "visible";
    ytLoad(it.id, off, g);
  }
  function ytLoad(id, off, g) {
    if (!W.YT || !W.YT.Player) { msg("Loading player\u2026"); setTimeout(function () { if (ts && g === ts.gen) ytLoad(id, off, g); }, 600); return; }
    var start = Math.floor(off);
    if (ts.yt && ts.yt.loadVideoById) {
      try { ts.playing ? ts.yt.loadVideoById({ videoId: id, startSeconds: start }) : ts.yt.cueVideoById({ videoId: id, startSeconds: start }); } catch (e) {}
      return;
    }
    ts.yt = new W.YT.Player("ts-ytp", { videoId: id, width: "100%", height: "100%",
      playerVars: { start: start, autoplay: ts.playing ? 1 : 0, controls: 0, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, disablekb: 1, fs: 0, origin: location.origin },
      events: {
        onReady: function (e) { try { if (ts && ts.playing) e.target.playVideo(); } catch (x) {} },
        onStateChange: function (e) { if (!ts) return; if (e.data === 0) load(ts.item.sl + 0.5); },
        onError: function () { if (ts) msg("This program won't play here right now."); }
      } });
  }
  function toggle() {
    if (!ts) return; var T = cur();
    ts.playing = !ts.playing; ts.T = T; ts.wall = Date.now();
    try {
      if (ts.item.k === "yt" && ts.yt) ts.playing ? ts.yt.playVideo() : ts.yt.pauseVideo();
      else if (ts.item.k === "mp4" && ts.v) ts.playing ? ts.v.play().catch(function () {}) : ts.v.pause();
    } catch (e) {}
    paint();
  }
  function jump(d) {
    if (!ts) return; var T = cur() + d, N = now();
    if (T >= N - 2) { CX.toast("You're caught up \u00b7 back to live", 1800); return close(); }
    if (T < N - DAY) { T = N - DAY; CX.toast("That's as far back as it goes (24 hours)", 2200); }
    var it = ts.item;
    if (it && !it.gap && !it.no && T >= it.t0 && T < it.end - 0.5) {
      var off = T - it.t0; ts.T = T; ts.wall = Date.now(); want(off);
      try { if (it.k === "yt" && ts.yt) ts.yt.seekTo(off, true); else if (it.k === "mp4" && ts.v) ts.v.currentTime = off; } catch (e) {}
    } else load(T);
    paint();
  }
  function paint() {
    if (!ts) return;
    var b = ts.m.box, T = cur(), N = now(), it = ts.item || {}, behind = Math.max(0, N - T);
    // gaps / unplayable stretches advance on the wall clock
    if (it.gap || it.no) { if (ts.playing && T >= it.until) return load(it.until + 0.5); }
    b.querySelector(".ts-badge").textContent = ts.catchup ? "CATCH UP" : (ts.playing ? "BEHIND LIVE" : "PAUSED");
    b.querySelector(".ts-t").textContent = (ts.ch.n + " " + ts.ch.name) + (it.t ? " \u00b7 " + it.t : "");
    b.querySelector(".ts-d").textContent = fmt(behind) + " behind live";
    var s = it.t0 != null ? Math.max(it.t0, it.t0) : T - 1800, e = it.sl || it.until || T + 1;
    if (it.t0 == null) s = T - 60;
    var pct = Math.max(0, Math.min(100, (T - s) / Math.max(1, e - s) * 100)), lp = Math.max(0, Math.min(100, (N - s) / Math.max(1, e - s) * 100));
    b.querySelector(".ts-fill").style.width = pct + "%"; b.querySelector(".ts-live").style.left = lp + "%";
    b.querySelector(".ts-a").textContent = "Aired " + clock(T); b.querySelector(".ts-b").textContent = "Live now " + clock(N);
    var pp = b.querySelector(".ts-pp"); var lbl = ts.playing ? "\u23f8 Pause" : "\u25b6 Play"; if (pp.textContent !== lbl) pp.textContent = lbl;
  }
  function show() {
    if (!ts) return; ts.m.root.classList.remove("ts-hide"); clearTimeout(ts.hideT);
    ts.hideT = setTimeout(function () { if (ts && ts.playing) ts.m.root.classList.add("ts-hide"); }, 5000);
  }
  function close(silent) {
    if (!ts) return; var t = ts; ts = null;
    clearInterval(t.tick); clearTimeout(t.hideT);
    try { if (t.yt && t.yt.destroy) t.yt.destroy(); } catch (e) {}
    try { if (t.v) { t.v.pause(); t.v.removeAttribute("src"); t.v.load(); } } catch (e) {}
    t.m.onClose = null; t.m.close(); W.__cxTS = false;
    if (!silent) { try { C().wake(); } catch (e) {} CX.toast("Back to live", 1400); }
  }

  CX.remote("ts", "Pause", "\u23f8", function () { open({ paused: true }); });
  // Play/Pause key on the remote while watching live TV pauses it
  W.addEventListener("keydown", function (ev) {
    if (ts || CX.top()) return;
    var c = C(); if (!c || !c.S || !c.S.started || c.S.mode !== "tv" || c.S.mvOn || (c.dlg && c.dlg())) return;
    if (CX.keyOf(ev) !== "pp") return;
    var ch = chan(); if (!able(ch)) return;
    ev.preventDefault(); ev.stopImmediatePropagation(); open({ paused: true });
  }, true);

  W.CABLE_TS = { open: open, close: close, active: function () { return !!ts; }, resolve: resolve, able: able, state: function () { return ts; } };
})(window, document);
