/* Cable self-healing lineup (Dec 15 2026).
   - Loads dead.json (written nightly by .github/workflows/dead-check.yml) and marks those
     sources bad in app.js's own skip list (CABLE.S.bad). app.js then fills a dead program's
     slot with the next good program in that channel's sequence (cbSub in U/se), so the guide
     and the player both skip it instead of showing "Technical difficulties".
   - Direct-file ov specials whose files are all dead are skipped the same way app.js skips
     a special that failed (S.ovDead), so regular programming plays.
   - Runtime: if snow stays up on a scheduled (non-HLS) channel for ~20 s (the player has
     already retried once), the program is treated as failed and the channel moves on.
   - On Demand: dead titles are hidden from lists, search and Home rows, and won't start.
   - 2026-12-28 live sync: livesync.js calls load() every few minutes (cheap: the browser revalidates dead.json /
     mirrors.json by ETag, and nothing runs unless the text changed). Files that leave dead.json are un-marked again and
     mirror swaps are undone, the same as the Roku build does, and the picture is retuned only when what this channel
     should be playing now changed (CABLE.nowKey / CABLE.syncNow), so a long-open tab stays on the Roku schedule.
   ES5 only. Never touches HLS live channels. */
(function () {
  var W = window, D = document, dead = {}, nDead = 0, mirrors = {}, nMir = 0, seeded = 0, mine = {}, swapped = {}, lastT = {};
  function C() { return W.CABLE && W.CABLE.S && W.CABLE.CH ? W.CABLE : null; }
  function now() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1e3; }
  function vidOf(i) { try { var a = W.CABLE.V(i); return a && a.id; } catch (e) { return null; } }
  function isDead(id) { return !!(id && dead[id]); }
  function altOf(id) {
    if (!id || !nMir) return null;
    var list = mirrors[id];
    if (!list || !list.length) return null;
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      if (u && typeof u === "string" && u !== id && !dead[u]) return u;
    }
    return null;
  }
  function swapRow(i) {
    try {
      var c = C(); if (!c || !c.G) return null;
      var row = c.G(i); if (!row || !row[0]) return null;
      var alt = altOf(row[0]);
      if (!alt) return null;
      var old = row[0];
      row[0] = alt;
      swapped[i] = [old, alt];
      if (c.S && c.S.bad) delete c.S.bad[alt];
      log("mirror-swap", old + " -> " + alt);
      return alt;
    } catch (e) { return null; }
  }
  function usable(id) { return !isDead(id) || !!altOf(id); }
  function key(o) { return o.ch + ":" + o.vid + ":" + o.start; }

  // ---- apply dead.json + mirrors.json to the running app ----
  function apply() {
    var c = C(); if (!c) return;
    var S = c.S, k, ch = c.CH[S.ch], q0 = null, q1 = null, sched = !S.vod && ch && !ch.hls && !ch.web && c.Q, nk = null, ch0 = 0;
    try { if (sched) q0 = c.Q(ch, now()); } catch (e) {}
    try { if (c.nowKey) nk = c.nowKey(); } catch (e) {}
    // files that left dead.json play again (and their mirror swap is undone), exactly like the Roku build
    for (k in mine) if (mine.hasOwnProperty(k) && !dead[k]) { delete S.bad[k]; delete mine[k]; ch0 = 1; }
    if (c.G) for (k in swapped) if (swapped.hasOwnProperty(k)) {
      var sw = swapped[k], rw = c.G(+k);
      if (!rw || rw[0] !== sw[1]) { delete swapped[k]; continue; } // catalog was replaced since
      if (!dead[sw[0]]) { rw[0] = sw[0]; delete swapped[k]; ch0 = 1; log("mirror-undo", sw[1] + " -> " + sw[0]); }
    }
    if (!nDead && !nMir && !ch0) return;
    // swap any known-dead catalog rows that have a live backup mirror before marking S.bad
    if (nDead && nMir && c.G) {
      try {
        for (var i = 0; ; i++) {
          var row = c.G(i);
          if (!row) break;
          if (row[0] && dead[row[0]]) swapRow(i);
        }
      } catch (e) {}
    }
    // app.js skips S.bad sources: seq slots get the next good program (cbSub), and ov specials
    // whose files are all bad are passed over (cbHD) so regular programming plays
    for (k in dead) if (dead.hasOwnProperty(k)) { if (!S.bad[k]) ch0 = 1; S.bad[k] = 1; mine[k] = 1; }
    seeded = 1;
    if (c.syncNow && nk) {
      // the guide is drawn from the same skip list; retune only if what should be on now is different
      try { if (ch0 && c.epgBump) c.epgBump(); } catch (e) {}
      try { if (c.syncNow(nk, "dead")) log("sync-dead", S.playing); } catch (e) {}
      return;
    }
    // if what's on screen right now is dead, move on (only then; good playback is never touched)
    try {
      if (sched && S.started) {
        q1 = c.Q(ch, now());
        var gone = q0 && q0.vid === S.playing && (!q1 || q1.vid !== q0.vid);
        if (gone || isDead(S.playing)) { log("skip-dead", S.playing); S.override = null; c.tune(S.ch, { quiet: true, keepLast: true }); }
      }
    } catch (e) {}
  }
  function log(a, b) { try { (W.CABLE_LOG || []).push(["heal", a, b, Date.now()]); } catch (e) {} }

  function take(j) {
    var L = j && j.v === 1 && j.dead, d = {}, n = 0;
    if (!L || typeof L.length !== "number" || L.length > 20000) return;
    for (var i = 0; i < L.length; i++) if (L[i] && typeof L[i] === "string") { d[L[i]] = 1; n++; }
    dead = d; nDead = n; W.CABLE_DEAD = { n: n, checked: j.checked, has: isDead };
    wait();
  }
  function takeMirrors(j) {
    var M = j && j.v === 1 && j.m, m = {}, n = 0;
    if (!M || typeof M !== "object") return;
    for (var k in M) if (M.hasOwnProperty(k) && M[k] && M[k].length) { m[k] = M[k]; n++; }
    mirrors = m; nMir = n; W.CABLE_MIRRORS = { n: n, get: altOf, swap: swapRow };
    wait();
  }
  function fetchJson(u, cb) {
    // revalidated with the server's ETag every time (a 304 when nothing changed); cb runs only when the text changed
    if (W.fetch) {
      return W.fetch(u, { cache: "no-cache" }).then(function (r) { return r.ok ? r.text() : null; }).then(function (t) {
        if (!t || lastT[u] === t) return;
        var j; try { j = JSON.parse(t); } catch (e) { return; }
        lastT[u] = t; cb(j);
      })["catch"](function () {});
    }
    var x;
    try { x = new XMLHttpRequest(); } catch (e) { return; }
    x.open("GET", u, true);
    x.onreadystatechange = function () {
      if (x.readyState !== 4 || x.status !== 200) return;
      try { cb(JSON.parse(x.responseText)); } catch (e) {}
    };
    try { x.send(); } catch (e) {}
  }
  var loadAt = 0;
  function load(force) {
    if (!force && Date.now() - loadAt < 20000) return W.Promise ? W.Promise.resolve() : null; loadAt = Date.now();
    if (W.fetch) return W.Promise.all([fetchJson("dead.json", take), fetchJson("mirrors.json", takeMirrors)]);
    var q = "?t=" + Math.floor(Date.now() / 6e5);
    fetchJson("dead.json" + q, take);
    fetchJson("mirrors.json" + q, takeMirrors);
  }
  function wait(n) {
    n = n || 0;
    if (W.__cableHealHold) return; // livesync.js is about to swap in a new lineup; it runs apply() right after
    if (C()) return apply();
    if (n < 240) setTimeout(function () { wait(n + 1); }, 500);
  }

  // ---- runtime: snow that won't clear on a scheduled channel ----
  var snowSince = 0, snowFor = null, healed = {}, recent = [];
  setInterval(function () {
    var c = C(), sn = D.getElementById("snow");
    if (!c || !sn) return;
    var S = c.S, ch = c.CH[S.ch];
    if (sn.hidden || S.vod || !ch || ch.hls || ch.web || !S.started || S.mode === "home" && !S.playing ||
        (W.navigator && W.navigator.onLine === false)) { snowSince = 0; return; }
    var id = S.ch + "|" + S.playing;
    if (snowFor !== id) { snowFor = id; snowSince = Date.now(); return; }
    if (Date.now() - snowSince < 20000) return;
    snowSince = Date.now();
    var t = Date.now();
    recent = recent.filter(function (r) { return t - r < 120000; });
    if (recent.length >= 4 || healed[id]) return; // don't loop: one heal per program, a few per 2 min
    recent.push(t); healed[id] = 1;
    try {
      var q = c.Q ? c.Q(ch, now()) : null;
      if (q && q.vid === S.playing) {
        S.ovDead[key(q)] = 1;
        if (q.hls && /^ia:/.test(q.vid)) for (var i = 0; i < q.hls.length; i++) S.bad[q.hls[i]] = 1;
      } else if (/^[\w-]{11}$/.test(S.playing || "")) S.bad[S.playing] = 1;
      else return; // bumpers, slates, placeholders: nothing to skip
      log("snow-skip", S.playing);
      S.override = null; S.picOK = false;
      c.tune(S.ch, { quiet: true, keepLast: true });
    } catch (e) {}
  }, 2000);

  // ---- On Demand: hide dead titles unless a live backup mirror exists ----
  function okItem(it) {
    if (!it || it.hd) return true;
    if (it.vi != null) return usable(vidOf(it.vi));
    if (it.showN != null) {
      try {
        var sh = W.CABLE.shows && W.CABLE.shows(), vs = sh && sh[it.showN] && sh[it.showN].vids;
        if (vs && vs.length) { for (var i = 0; i < vs.length; i++) if (usable(vidOf(vs[i]))) return true; return false; }
      } catch (e) {}
    }
    return true;
  }
  function filt(items) {
    if (!nDead || !items || !items.filter) return items;
    var out = items.filter(okItem);
    if (out.length === items.length) return items;
    return out.filter(function (it, i) { if (!it.hd) return true; var nx = out[i + 1]; return nx && !nx.hd; });
  }
  function hookCbH() {
    var orig = W.cbH;
    if (!orig || orig.__heal) return !!orig;
    var f = function (name, a) {
      if (name === "vod" && nDead && isDead(vidOf(a))) {
        if (swapRow(a)) {
          try { W.CX && W.CX.toast ? W.CX.toast("Switched to backup copy") : 0; } catch (e) {}
        } else {
          try { W.CX && W.CX.toast ? W.CX.toast("This program is unavailable") : 0; } catch (e) {}
          return true;
        }
      }
      var r = orig.apply(null, arguments);
      if (name === "odItems") { var base = r || a, o = filt(base); return o !== base ? o : r; }
      return r;
    };
    f.__heal = 1; W.cbH = f; return true;
  }
  if (!hookCbH()) { var hn = 0, ht = setInterval(function () { if (hookCbH() || ++hn > 60) clearInterval(ht); }, 500); }

  // Home rows: drop poster buttons for dead titles (unless backed up by a mirror)
  function sweep(root) {
    if (!nDead || !root || !root.querySelectorAll) return;
    var L = root.querySelectorAll('[data-a="vod"][data-i]');
    for (var i = 0; i < L.length; i++) if (!usable(vidOf(+L[i].getAttribute("data-i")))) {
      var el = L[i];
      if (el === D.activeElement || /\bfocus\b/.test(el.className)) continue;
      if (el.parentNode) el.parentNode.removeChild(el);
    }
  }
  function watchHome() {
    var h = D.getElementById("home");
    if (!h) return setTimeout(watchHome, 1000);
    if (W.MutationObserver) {
      var pend = 0;
      new MutationObserver(function () {
        if (pend) return; pend = 1;
        setTimeout(function () { pend = 0; sweep(h); }, 0);
      }).observe(h, { childList: true, subtree: true });
    }
    sweep(h);
  }

  load();
  setInterval(load, 30 * 6e4); /* livesync.js also calls load() every 5 min and when the tab comes back */
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", watchHome); else watchHome();
  W.CABLE_HEAL = { load: load, apply: apply, isDead: isDead, altOf: altOf, swapRow: swapRow, filt: filt, count: function () { return nDead; }, mirrors: function () { return nMir; } };
})();
