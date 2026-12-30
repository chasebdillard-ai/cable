/* Live viewer counts per channel (2026-11-30, Chase). Supabase Realtime presence on the shared project, publishable key only, no table.
   Each open, visible Cable screen tracks the channel it is on; counts show small in the info banner and the guide's channel column. */
(function () {
  var W = window, SB = "https://cubbuiahnhgfpdeubldu.supabase.co", SBK = "sb_publishable_Sj8SNl5Zi0AwjxsIrNGNtQ_B--yHhYi";
  var id = "v" + Math.random().toString(36).slice(2, 10), cli = null, chan = null, ready = false, sent = null, N = {};
  // 2026-12-05 perf: start() runs every second; the old lib() appended a NEW <script> each call while the first was still loading (slow TVs)
  // and forever when it failed (blocked, offline, or an old WebView that can't parse it): one 100 KB+ script parse per second = lag + leak.
  // Now one load at a time, and after a failure it waits 60 s, 3 tries at most.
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
  function want() { // channel id this screen is watching, or "" when not watching a channel
    var C = W.CABLE; if (!C || !C.S || !C.S.started || document.hidden || C.S.vod) return "";
    var c = C.CH[C.S.ch]; return c ? c.id : "";
  }
  function sync() {
    var st = chan.presenceState(), n = {};
    Object.keys(st).forEach(function (k) { var m = st[k] && st[k][0]; if (m && m.c) n[m.c] = (n[m.c] || 0) + 1; });
    N = n; paint();
  }
  function push() {
    if (!ready) return; var w = want(); if (w === sent) return; sent = w;
    if (w) chan.track({ c: w }); else chan.untrack();
  }
  function start() {
    if (chan) return;
    lib().then(function () {
      if (chan) return;
      try { cli = W.supabase.createClient(SB, SBK, { auth: { persistSession: false, autoRefreshToken: false } }); } catch (e) { libFail = 3; return; }
      chan = cli.channel("cable-viewers", { config: { presence: { key: id } } });
      chan.on("presence", { event: "sync" }, sync).subscribe(function (s, err) { if (s === "SUBSCRIBED") { ready = true; sent = null; push(); } else if (s === "CLOSED" || s === "CHANNEL_ERROR") ready = false; });
    }).catch(function () {});
  }
  W.__cableViewers = function () { return N; }; // 2026-12-01: Home "Popular now"
  function fmt(n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "") + "K" : String(n); }
  function paint() {
    var C = W.CABLE; if (!C) return;
    var bt = document.querySelector("#banner .bn-top");
    if (bt) {
      var b = bt.querySelector(".bn-vw"); if (!b) { b = document.createElement("span"); b.className = "bn-vw"; bt.insertBefore(b, bt.querySelector(".bn-clock")); }
      var c = C.CH[C.S.ch], k = c && N[c.id] || 0;
      var bh = k ? '<i></i>' + fmt(k) + " watching" : ""; if (b.hidden !== !k) b.hidden = !k; if (b.__h !== bh) { b.__h = bh; b.innerHTML = bh; } // 2026-12-05: no DOM write when unchanged
    }
    var rows = document.querySelectorAll("#grows .g-row[data-c]");
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], ch = C.CH[+r.getAttribute("data-c")], cnt = ch && N[ch.id] || 0, g = r.querySelector(".g-ch"); if (!g) continue;
      var s = g.querySelector(".g-vw");
      if (!cnt) { if (s) s.remove(); continue; }
      if (!s) { s = document.createElement("span"); s.className = "g-vw"; g.appendChild(s); }
      var t = fmt(cnt); if (s.textContent !== t) { s.textContent = t; s.title = cnt + " watching"; }
    }
  }
  var css = document.createElement("style");
  css.textContent = ".bn-vw{flex:none;margin-left:auto;font-size:.85rem;font-weight:600;color:#aab1c3;white-space:nowrap}.bn-vw[hidden]{display:none}.bn-vw i,.g-vw:before{content:'';display:inline-block;width:.5em;height:.5em;border-radius:50%;background:#ff3355;margin-right:.35em;vertical-align:.08em}"
    + ".g-ch .g-vw{margin-left:auto;flex:none;font-size:.7rem;font-weight:700;color:#aab1c3;white-space:nowrap}";
  document.head.appendChild(css);
  setInterval(function () { if (!W.CABLE || !W.CABLE.S || !W.CABLE.S.started) return; start(); push(); paint(); }, 1000);
  document.addEventListener("visibilitychange", push);
  W.addEventListener("pagehide", function () { try { if (chan) chan.untrack(); } catch (e) {} });
})();
