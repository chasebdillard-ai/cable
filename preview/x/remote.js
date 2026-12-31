/* Cable Prism: phone remote, TV side (2026-12-31; port of remote-tv.js).
   Same pairing and protocol as the old app, so phones already paired with this device keep working and new pairings work
   with the same phone remote (watch.cable-tv.workers.dev/remote/), which also pairs Roku:
   - this device's secret K in localStorage "cable_rk" (id "cable_rid"); transport = ../rlink.js unchanged (MQTT on two public
     brokers + ntfy fallback, HMAC-signed with K); pairing code on ntfy topic cable-pair-<CODE>, reply {t:"key", p, k, n, tr:"mn"};
     QR = remote URL with K in the #fragment.
   - Does nothing until this device has been paired once (or the pairing screen is opened).
   - Commands {c:[...]} run through P5.rc() (num:N, ch:id, up/down/left/right/ok/back, chup/chdn, pp/ff/rw, guide/od/menu,
     exit/last/info, mute/vol+/vol-, power, cc/rec/dvr); state {st} and lineup {ln} go back in the old shapes.
   Pairing screen: Settings > Devices > Phone Remote, the Me page on TVs, or ?pair=1. Plain ES5. */
(function () {
  var W = window, D = document, X = W.P5; if (!X || !X.dev) return;
  var KEY = "cable_rk", IDK = "cable_rid", L = null, link = null, pairN = null, code = "", codeT = 0, ov = null, phones = {}, lastPub = "", pubT = 0, lastVia = "mqtt", watchT = 0;
  var LS = X.LS, dev = X.dev;
  function lib() { return dev.script("../rlink.js?v=31ff7ca7", function () { return !!W.CableLink; }).then(function () { L = W.CableLink; return L; }); }
  function key() { var k = LS.getItem(KEY); if (!k || k.length < 20) { k = L.newKey(); LS.setItem(KEY, k); } return k; }
  function myId() { var i = LS.getItem(IDK); if (!i) { i = "tv" + L.rnd(10); LS.setItem(IDK, i); } return i; }

  /* ---------- commands (same words as the old window.CABLE.rc) ---------- */
  function layerOpen() { var ls = X.$$(".pfl").filter(function (l) { return !l.classList.contains("out") && l !== ov; }); return ls.length > 0; }
  function inPlayer() { return X.player && X.player(); }
  function rc(c) {
    c = String(c || "");
    var m = /^(num|ch):(.+)$/.exec(c), P = inPlayer();
    if (m) {
      var ch = m[1] === "num" ? dev.chByNum(m[2]) : dev.chById(m[2]);
      if (!ch) { X.toast((m[1] === "num" ? "Channel " + parseInt(m[2], 10) : "That channel") + " is not available"); return false; }
      if (layerOpen()) { X.toast("Finish what’s on screen first"); return false; }
      return dev.tune(ch);
    }
    if (c === "mute") { dev.setMute(!dev.muted()); return true; }
    if (c === "vol+" || c === "vol-") { dev.setVol(dev.vol() + (c === "vol+" ? 10 : -10)); return true; }
    if (c === "power") return true;
    if (c === "up") { dev.key(38, "ArrowUp"); return true; }
    if (c === "down") { dev.key(40, "ArrowDown"); return true; }
    if (c === "left") { dev.key(37, "ArrowLeft"); return true; }
    if (c === "right") { dev.key(39, "ArrowRight"); return true; }
    if (c === "ok") { dev.key(13, "Enter"); return true; }
    if (c === "back") { dev.key(27, "Escape"); return true; }
    if (c === "ff" || c === "rw") { if (P && !P.live && !layerOpen()) { dev.key(c === "ff" ? 417 : 412); return true; } c = c === "ff" ? "chup" : "chdn"; }
    if (c === "chup" || c === "chdn") {
      if (P && P.live && !layerOpen()) { dev.key(c === "chup" ? 427 : 428); return true; }
      W.scrollBy(0, (c === "chup" ? -0.8 : 0.8) * W.innerHeight); return true;   /* guide / On Demand: page up / down */
    }
    if (c === "pp") { if (P) dev.key(179, "MediaPlayPause"); else X.toast("Play/Pause works while something is playing"); return true; }
    if (c === "guide") { location.hash = "#/live"; return true; }
    if (c === "od" || c === "menu") { location.hash = "#/"; return true; }
    if (c === "search") { location.hash = "#/search"; return true; }
    if (c === "info") { if (P && P.el) { try { P.el.dispatchEvent(new Event("mousemove")); } catch (e) {} } return true; }
    if (c === "last") { var id = dev.lastCh(), lc = id && dev.chById(id); if (lc) dev.tune(lc); else X.toast("No last channel yet"); return true; }
    if (c === "exit") { if (layerOpen()) { dev.key(27, "Escape"); return true; } if (!P) { var lc2 = dev.chById(LS.getItem("cable_chid")) || (X.S && X.S.ch[0]); if (lc2) dev.tune(lc2); } return true; }
    if (dev.cmd(c)) return true;
    X.toast(c === "cc" ? "Captions aren’t on this program" : c === "rec" || c === "dvr" ? "Recording isn’t available here" : "That button isn’t used here", 1800);
    return false;
  }
  /* what the TV shows (old rcState shape) */
  function chInfo(c) { return { id: c.id, n: c.n, name: c.name, call: c.call || c.name, live: c.k === "hls", logo: "logos/" + c.id + ".png", plate: /-d\.png/.test(c.logo || "") ? "d" : "" }; }
  function progNow(c, t) { var p = X.progAt && X.progAt(c.id, t); return p ? [p.ti, p.sub || (c.k === "hls" ? "LIVE" : ""), p.s || 0, p.e || 0] : [c.k === "hls" ? c.name + " - Live" : c.name, (c.tag || "").replace(/^Live:\s*/, "").slice(0, 120), 0, 0]; }
  function rcState() {
    var P = inPlayer(), t = X.now(), S = X.S || { ch: [] }, md = dev.mode();
    var r = { on: true, mode: md === "dlg" ? "home" : md, mute: dev.muted(), vol: dev.vol(), dlg: md === "dlg" || layerOpen(), gate: false, n: S.ch.length, tv: X.IS_TV };
    var id = P && P.live ? P.chId : LS.getItem("cable_chid"), c = id && dev.chById(id);
    if (c) { var i = progNow(c, t); if (P && P.live && P.prog && P.prog.s) { var tt = (D.getElementById("pt") || {}).textContent; i = [tt || i[0], i[1], P.prog.s, P.prog.e]; } r.ch = chInfo(c); r.title = i[0]; r.sub = i[1]; r.start = i[2]; r.end = i[3]; }
    if (P && !P.live) { var v = P.v; r.vod = { title: ((D.getElementById("pt") || {}).textContent || "") + (((D.getElementById("ps") || {}).textContent) ? " \u00b7 " + D.getElementById("ps").textContent : ""), src: "On Demand", pos: Math.round(v.currentTime || 0), dur: Math.round(isFinite(v.duration) ? v.duration : (P.dur || 0)), playing: !v.paused }; }
    return r;
  }
  function rcLineup() {
    var t = X.now(), S = X.S || { ch: [] };
    return (X.guideData ? X.guideData(t) : Promise.resolve())["catch"](function () {}).then(function () { return S.ch.map(function (c) { var i = progNow(c, t); return [c.id, i[0], i[1], i[2], i[3]]; }); });
  }
  X.rc = rc; X.rcState = rcState; X.rcLineup = rcLineup;

  /* ---------- link (commands in, state out) ---------- */
  function start() {
    if (link) return Promise.resolve(link);
    return lib().then(function () {
      if (link) return link;
      link = new L.Link(key(), "tv", { id: myId(), onMsg: onCmd, onStatus: function () { if (ov) ovStatus(); } });
      clearInterval(watchT); watchT = setInterval(watch, 3000);
      return link;
    });
  }
  function stop() { if (link) link.close(); link = null; clearInterval(watchT); }
  function active() { var t = Date.now(), k; for (k in phones) if (t - phones[k].t < 15 * 60000) return true; return false; }
  function onCmd(d, meta) {
    if (!d || !X.ready) return;
    var p = phones[meta.f], fresh = !p; phones[meta.f] = { t: Date.now(), via: meta.via, n: (p && p.n) || d.n || "" }; lastVia = meta.via;
    if (fresh && d.n) X.toast("\u260E Phone remote connected \u00b7 " + String(d.n).slice(0, 30));
    if (ov && !pairOnly) closeOv();
    var cs = d.c || [], want = false, ln = false;
    for (var i = 0; i < cs.length && i < 30; i++) {
      var c = String(cs[i]);
      if (c === "hello") { want = "now"; continue; }
      if (c === "lineup") { ln = true; continue; }
      try { rc(c); } catch (e) {}
      want = want || "soon";
    }
    if (ln) sendLineup();
    if (want === "now") pub(true); else if (want) { clearTimeout(pubT); pubT = setTimeout(function () { pub(false); }, meta.via === "mqtt" ? 450 : 1500); }
  }
  var pairOnly = false;
  function stateSig(s) { return [s.on, s.mode, s.ch && s.ch.id, s.title, s.mute, s.vol, s.vod && s.vod.title, s.vod && s.vod.playing, s.dlg].join("|"); }
  function pub(force) {
    if (!link || !X.ready) return; var s = rcState(); s.dev = dev.tvName(); s.app = "web"; s.caps = "web";
    var sig = stateSig(s); if (!force && sig === lastPub) return; lastPub = sig;
    /* ntfy has a daily message cap per home network: state goes there only when the phone is on ntfy and something changed */
    link.send({ st: s }, lastVia === "mqtt" ? "mqtt" : "auto")["catch"](function () { if (lastVia === "mqtt" && link) link.send({ st: s }, "ntfy")["catch"](function () {}); });
  }
  function watch() { if (active() && link && link.status().mqtt) pub(false); }
  function sendLineup() { rcLineup().then(function (ln) { if (link) link.send({ ln: ln, t: Math.round(Date.now() / 1000) }, "mqtt")["catch"](function () {}); }); }   /* too big for ntfy: MQTT only */
  ["p5:play", "p5:prog", "p5:close", "hashchange"].forEach(function (n) { W.addEventListener(n, function () { if (link && active()) { clearTimeout(pubT); pubT = setTimeout(function () { pub(false); }, 600); } }); });

  /* ---------- pairing screen ---------- */
  function remoteUrl() { return L.REMOTE_URL + "#k=" + key() + "&n=" + encodeURIComponent(dev.tvName()); }
  var LY = null;
  function open() {
    if (ov) return;
    pairOnly = true;
    LY = X.layer("rm5", '<div class="dv5-box rm5-box"><div class="dv5-qr rm5-qr" aria-label="QR code: open the Cable Remote on your phone"></div><div class="dv5-tx">' +
      '<h2>Phone Remote</h2><p class="dv5-sub">Use your phone as a remote for this ' + X.esc(dev.tvName() === "Cable in a browser" ? "screen" : dev.tvName()) + '.</p>' +
      '<ol class="dv5-steps"><li>Point your phone\u2019s camera at the code and tap the link.</li><li>Or open <b>watch.cable-tv.workers.dev/remote</b> and enter:</li></ol>' +
      '<div class="dv5-code rm5-code" aria-live="polite"></div><div class="dv5-st rm5-st">Connecting\u2026</div>' +
      '<div class="dv5-btns"><button type="button" class="btn pri" data-rm="done" data-first>Done</button><button type="button" class="btn sec" data-rm="reset">Unpair all phones</button></div></div></div>', { back: closeOv });
    ov = LY.el;
    ov.addEventListener("click", function (e) { var b = e.target.closest("[data-rm]"); if (b) act(b.getAttribute("data-rm")); else if (e.target === ov) closeOv(); });
    X.focusFirst(ov);
    lib().then(function () { if (!ov) return; start().then(function () { if (!ov) return; newCode(); renderQr(); ovStatus(); }); })["catch"](function () { st("The remote relay couldn\u2019t load. Check your connection.", false); });
  }
  function act(a) {
    if (a === "done") return closeOv();
    if (a === "reset") { /* new key: every phone paired before stops working; the QR and code change too */
      stop(); LS.removeItem(KEY); phones = {}; start().then(function () { renderQr(); newCode(); st("All phones unpaired. Pair again with the new code.", false); });
    }
  }
  function renderQr() { if (ov) dev.qr(ov.querySelector(".rm5-qr"), remoteUrl()); }
  function newCode() {
    if (pairN) pairN.close(); code = L.code(); codeT = Date.now();
    var c = ov && ov.querySelector(".rm5-code"); if (c) c.innerHTML = code.split("").map(function (x) { return "<span>" + x + "</span>"; }).join("");
    pairN = L.Pair ? new L.Pair(code, onPair, function () { ovStatus(); }) : new L.Ntfy(L.pairTopic(code), onPair, function () { ovStatus(); });   /* 2026-12-31: MQTT + ntfy (rlink.js Pair) */
    clearTimeout(newCode.t); newCode.t = setTimeout(function () { if (ov) newCode(); }, 10 * 60000);
  }
  function onPair(s) {
    var m; try { m = JSON.parse(s); } catch (e) { return; }
    if (!m || m.t !== "pair" || !m.p || Date.now() - codeT > 11 * 60000) return;
    var reply = JSON.stringify({ t: "key", p: m.p, k: key(), n: dev.tvName(), tr: "mn" });
    (pairN && pairN.send ? pairN.send(reply, true) : L.ntfyPost(L.pairTopic(code), reply, true)).then(function () { st("\u2714 Paired with " + String(m.n || "your phone").slice(0, 40) + ". Your phone remote is ready.", true); setTimeout(function () { if (ov) closeOv(); }, 4000); })
      ["catch"](function () { st("Couldn\u2019t answer the phone (relay busy). Enter the code again.", false); });
  }
  function st(t, ok) { var e = ov && ov.querySelector(".rm5-st"); if (!e) return; e.textContent = t; e.className = "dv5-st rm5-st" + (ok ? " ok" : ""); }
  function ovStatus() { if (!ov) return; var e = ov.querySelector(".rm5-st"); if (e && e.className.indexOf("ok") >= 0) return; var s = link ? link.status() : { mqtt: 0, ntfy: false }; st(s.mqtt || s.ntfy ? "Ready \u2014 waiting for your phone\u2026" : "Connecting to the remote relay\u2026", false); }
  function closeOv() { if (!ov) return; pairOnly = false; var l = LY; ov = null; LY = null; if (l) l.close(); if (pairN) { pairN.close(); pairN = null; } clearTimeout(newCode.t); }
  /* TV app Back button (native -> window.__cableBack): close the pairing screen first */
  function hookBack() { var cb = W.__cableBack; if (cb && !cb.__rm5) { W.__cableBack = function () { if (ov) { closeOv(); return "handled"; } return cb.apply(this, arguments); }; W.__cableBack.__rm5 = 1; } }
  setInterval(hookBack, 1000);

  W.CableRemoteTV = { open: open, close: closeOv, isOpen: function () { return !!ov; }, link: function () { return link; }, code: function () { return code; }, url: function () { return L ? remoteUrl() : ""; }, pub: pub, phones: function () { return phones; } };
  X.remote = W.CableRemoteTV;
  X.dev.rows.push(function () { return { label: "Phone Remote", sub: "Control Cable on this screen from your phone. Scan a code to pair.", value: LS.getItem(KEY) ? "Paired" : "Set up", act: open, id: "set-remote" }; });
  if (X.IS_TV) X.meButtons.push({ label: "Phone Remote", href: "#/pair" });
  X.routes.pair = function () { if (X.routes.settings) X.routes.settings(["settings"]); setTimeout(open, 80); };   /* #/pair: Settings with the pairing screen on top */
  function boot() {
    if (LS.getItem(KEY)) start();                                  /* already paired on this device: listen for the phone from the start */
    if (/[?&]pair=1/.test(location.search)) setTimeout(open, 300);   /* ?pair=1 opens the pairing screen */
  }
  if (X.ready) boot(); else W.addEventListener("p5:ready", boot);
})();
