/* Cable live sync (2026-12-28, Chase: "Every single device should be running the exact same schedule and shows. ALWAYS.").
   A web tab can stay open for days (desktop, iPhone home-screen app, TV browsers). The Roku re-downloads each channel's
   schedule every 30 min, so an open tab must pick up lineup and dead-list changes at least as fast, without a reload.
   Replaces the old inline auto-update checker in index.html.

   Every 5 min while visible (15 min while hidden), and right away when the tab comes back (visibilitychange, focus,
   pageshow, online), at most once every 30 s:
   - dead.json / mirrors.json: heal.js load() revalidates them by ETag (a 304 when nothing changed) and applies a change in place.
   - the page (./?u=...): every ?v=<hash> file it names is compared with the ones this tab runs.
       * only data/ files changed (live-core, live-later, the catalog, guide, On Demand): the tab's meta tags take the new
         hashes and CABLE.relive() swaps the new lineup into the running app. The guide is redrawn; the picture is only
         touched when what the channel should be playing right now (source + position) changed, and then it tunes straight
         to the right program at the right offset. A catalog change waits while On Demand / a recording is playing or an
         On Demand screen is open (lineup-only changes never wait).
       * any other file changed (app code, styles): the data part is still applied in place first, then the new build is
         loaded the old way (Dec 15 2026 rule, Chase: never reload in the middle of a show): when Cable is in the background,
         the sleep timer turned the picture off or nothing is playing; on TVs also at a program boundary.
   - the service worker: registration.update() each check (sw.js has skipWaiting + clients.claim, so a new worker takes
     over at once and the next load is served the new build).
   Debug: window.CABLE_SYNC (state, check(), last). ES5 only. */
(function (W, D) {
  "use strict";
  if (W.CABLE_SYNC) return;
  var VIS = 5 * 6e4, HID = 15 * 6e4, MINGAP = 3e4;
  var VRE = /(?:src|href|content|data-u)="([\w.\/-]+\?v=[0-9a-f]{6,})"/g;
  var HAVE = {}, st = { checks: 0, applied: 0, deferred: 0, fails: 0, last: null, lastAt: 0, pendCode: null, pendData: null, busy: 0 };
  W.CABLE_SYNC = st;
  function log(a, b) { try { (W.CABLE_LOG || []).push(["sync", a, b, Date.now()]); } catch (e) {} }
  function attr(el) { return el.getAttribute("src") || el.getAttribute("data-src") || el.getAttribute("href") || el.getAttribute("content") || el.getAttribute("data-u") || ""; }
  (function () {
    var l = D.querySelectorAll("script[src],script[data-src],link[href],meta[content],meta[data-u]"), i, a;
    for (i = 0; i < l.length; i++) { a = attr(l[i]); if (/\?v=[0-9a-f]{6,}$/.test(a)) HAVE[a] = 1; }
  })();
  function refs(t) { var m, o = []; VRE.lastIndex = 0; while ((m = VRE.exec(t))) if (!/^sw\.js/.test(m[1])) o.push(m[1]); return o; }
  function isData(u) { return /^data\//.test(u); }
  function C() { return W.CABLE && W.CABLE.S && W.CABLE.CH ? W.CABLE : null; }

  /* --- the data/ meta tags, as the new page has them --- */
  var NAMES = ["cable-cat", "cable-catc", "cable-live", "cable-livel", "cable-epg", "cable-od", "cable-od0"];
  function metasOf(t) {
    var o = {}, re = /<meta name="(cable-[\w]+)" (content|data-u)="([^"]+)"/g, m;
    while ((m = re.exec(t))) { if (NAMES.indexOf(m[1]) < 0) continue; (o[m[1]] = o[m[1]] || []).push([m[2], m[3]]); }
    return o;
  }
  function curMetas() {
    var o = {}, l = D.querySelectorAll("meta[name^='cable-']"), i, n, a;
    for (i = 0; i < l.length; i++) {
      n = l[i].getAttribute("name"); if (NAMES.indexOf(n) < 0) continue;
      a = l[i].hasAttribute("content") ? "content" : "data-u";
      (o[n] = o[n] || []).push([a, l[i].getAttribute(a)]);
    }
    return o;
  }
  function same(a, b) { return JSON.stringify(a || []) === JSON.stringify(b || []); }
  function setMetas(nm) {
    NAMES.forEach(function (n) {
      if (!nm[n]) return;
      var old = D.querySelectorAll('meta[name="' + n + '"]'), i, anchor = old.length ? old[old.length - 1].nextSibling : null, par = old.length ? old[0].parentNode : D.head;
      for (i = 0; i < old.length; i++) old[i].parentNode.removeChild(old[i]);
      nm[n].forEach(function (p) { var m = D.createElement("meta"); m.setAttribute("name", n); m.setAttribute(p[0], p[1]); par.insertBefore(m, anchor); });
    });
  }

  /* On Demand / a recording is playing, or an On Demand list is on screen (its buttons hold catalog row numbers) */
  function catBusy() {
    try {
      var c = C(); if (!c) return true;
      var S = c.S, md = c.mode ? c.mode() : S.mode;
      if (S.vod) return true;
      if (/^(od|vod|search|mine)$/.test(md || "")) return true;
      if (c.dlg && c.dlg()) return true;
      return false;
    } catch (e) { return true; }
  }

  function applyData() {
    var p = st.pendData, c = C();
    if (!p || st.busy || !c || !c.relive) return;
    if (p.cat && catBusy()) { st.deferred++; return; }
    st.busy = 1;
    var keep = curMetas(), H = W.CABLE_HEAL;
    setMetas(p.metas);
    /* the new dead list first (held, so it isn't applied to the old lineup), then the lineup; relive applies both */
    W.__cableHealHold = 1;
    var hp; try { hp = H && H.load ? H.load(true) : null; } catch (e) { hp = null; }
    Promise.resolve(hp)["catch"](function () {}).then(function () { W.__cableHealHold = 0; return c.relive({ cat: p.cat }); }).then(function (r) {
      st.busy = 0; st.applied++; st.lastAt = Date.now();
      p.refs.forEach(function (u) { HAVE[u] = 1; });
      if (st.pendData === p) st.pendData = null;
      log("applied", (p.cat ? "lineup+catalog " : "lineup ") + (r && r.ch));
    }, function (e) {
      W.__cableHealHold = 0; st.busy = 0; st.fails++; setMetas(keep);
      try { H && H.apply && H.apply(); } catch (x) {}
      log("apply-failed", String(e && e.message || e));
      if (st.fails >= 3 && !st.pendCode) st.pendCode = p.text; /* can't swap in place: load the new build at the next safe moment */
    });
  }

  /* --- whole new build (app code) --- */
  function watching() { try { var S = W.CABLE && W.CABLE.S; return !D.hidden && !!(S && S.started && !S.asleep && (S.playing || S.vod)); } catch (e) { return false; } }
  function swUpdate() { try { var sw = navigator.serviceWorker; sw && sw.getRegistration && sw.getRegistration().then(function (g) { g && g.update()["catch"](function () {}); })["catch"](function () {}); } catch (e) {} }
  /* fetch the new build's ?v= files into the service-worker cache first, so the reload opens instantly */
  function warm(t) {
    try {
      var sw = navigator.serviceWorker; if (!sw || !sw.controller || !W.Promise) return Promise.resolve();
      var l = [], sn = {}; refs(t).forEach(function (u) { if (!sn[u]) { sn[u] = 1; l.push(u); } });
      var i = 0; function nx() { if (i >= l.length) return Promise.resolve(); return fetch(l[i++]).then(function () {}, function () {}).then(nx); }
      return Promise.race([Promise.all([nx(), nx(), nx(), nx()]), new Promise(function (r) { setTimeout(r, 45000); })]);
    } catch (e) { return Promise.resolve(); }
  }
  var going = 0;
  function reloadNow() { swUpdate(); location.reload(); }
  function goCode() {
    if (!st.pendCode || going || watching()) return;
    going = 1; swUpdate();
    var t0 = Date.now();
    warm(st.pendCode).then(function () {
      if (watching()) { going = 0; return; }
      setTimeout(function () { if (watching()) { going = 0; return; } reloadNow(); }, Math.max(0, 1500 - (Date.now() - t0)));
    });
  }

  /* --- the check --- */
  var lastChk = 0, inflight = 0;
  function check(force) {
    var now = Date.now();
    if (inflight || (!force && now - lastChk < MINGAP)) return;
    lastChk = now; inflight = 1; st.checks++;
    swUpdate();
    var heal = function () { try { if (!st.pendData && W.CABLE_HEAL && W.CABLE_HEAL.load) W.CABLE_HEAL.load(); } catch (e) {} };
    var done = function () { inflight = 0; heal(); };
    try {
      fetch("./?u=" + now, { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) {
        try { scan(t); } catch (e) {}
        done();
      }, function () { done(); })["catch"](done);
    } catch (e) { done(); }
  }
  function scan(t) {
        if (!t || !/name="cable-live" content="/.test(t)) return;
        var nr = refs(t), dataNew = [], codeNew = [], i;
        for (i = 0; i < nr.length; i++) if (!HAVE[nr[i]]) (isData(nr[i]) ? dataNew : codeNew).push(nr[i]);
        st.last = { at: Date.now(), data: dataNew.length, code: codeNew.length };
        if (dataNew.length) {
          var nm = metasOf(t), cm = curMetas();
          var cat = !same(nm["cable-cat"], cm["cable-cat"]) || !same(nm["cable-catc"], cm["cable-catc"]) ||
                    !same(nm["cable-od"], cm["cable-od"]) || !same(nm["cable-od0"], cm["cable-od0"]);
          var lv = !same(nm["cable-live"], cm["cable-live"]) || !same(nm["cable-livel"], cm["cable-livel"]);
          if (cat || lv) { st.pendData = { metas: nm, cat: cat, refs: dataNew, text: t }; st.fails = 0; }
          else { /* guide-only files (epg): app.js refreshes the guide on its own; just take the new hashes */
            setMetas(nm); dataNew.forEach(function (u) { HAVE[u] = 1; });
          }
          applyData();
        }
        if (codeNew.length) { st.pendCode = t; log("new-build", codeNew.slice(0, 4).join(" ")); goCode(); }
  }
  st.check = function () { check(true); };
  st.apply = applyData;

  setTimeout(function () { check(true); }, 5000);
  var tk = 0;
  function tick() { clearTimeout(tk); tk = setTimeout(function () { check(false); tick(); }, D.hidden ? HID : VIS); }
  tick();
  setInterval(function () { if (st.pendData) applyData(); if (st.pendCode) goCode(); }, 15000);
  var hidAt = 0;
  D.addEventListener("visibilitychange", function () {
    if (D.hidden) { hidAt = Date.now(); goCode(); }
    else { hidAt = 0; check(false); }
    tick(); /* back to the 5 min rhythm while visible, 15 min while hidden */
  });
  W.addEventListener("focus", function () { check(false); });
  W.addEventListener("online", function () { check(true); });
  W.addEventListener("pageshow", function (e) { if (e && e.persisted) check(true); });
  try { navigator.serviceWorker && navigator.serviceWorker.addEventListener("controllerchange", function () { log("sw", "new worker"); goCode(); }); } catch (e) {}
  /* TVs: a new build loads at a program boundary (the picture changes there anyway) */
  var lastK = "", lastB = 0;
  setInterval(function () {
    try {
      var S = W.CABLE && W.CABLE.S; if (!S || !S.started || S.vod || D.hidden) return;
      var k = S.ch + "|" + (S.playing || ""), was = lastK; lastK = k;
      if (!was || was.split("|")[0] !== String(S.ch) || !D.documentElement.classList.contains("tv")) return;
      if (was !== k) { if (st.pendCode && !st.pendData) reloadNow(); else if (Date.now() - lastB > 120000) { lastB = Date.now(); check(false); } }
    } catch (e) {}
  }, 1000);
})(window, document);
