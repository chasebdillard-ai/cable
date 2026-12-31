/* Cable show viewership reporter (2026-12-31, Chase: every screen that watches a show, even for 5 seconds, counts toward that
   show's viewership). Loaded by the web app (/), Prism (/preview/) and so by every TV wrapper that loads them (Fire TV, Tizen, webOS,
   Google TV, Xbox). Reports to the watch Worker (/vw/e, workers/watch/vw.js), never to the counts shown in the app.
   - the moment a screen starts watching something (tune, next program on the same channel, On Demand play) it reports once:
     live {c, n, cn, pt, ps, pe} (the server maps it to the scheduled airing), On Demand {c:"od", s, t, se, ep, y, a}
   - while it keeps watching, the same report every 5 min (keeps it in the live counts; the server dedupes per device per airing)
   - {c:""} when it stops (hidden, asleep, closed, left the player); pagehide uses sendBeacon
   - the server answers nx = seconds until the airing ends, so the next program is reported even if this screen's guide is late
   - CableVW.tel(ev, payload) carries the Viewership dashboard telemetry (viewers.js / Prism telemetry: hb, bye, cv) the same way
   Device id = localStorage cable_dv (the id viewers.js already uses). No personal data. Read-only: never touches playback. */
(function () {
  var W = window, D = document; if (W.CableVW) return;
  var URL_ = "https://watch.cable-tv.workers.dev/vw/e", KEEP = 300000;
  var DV = (function () { try { var k = localStorage.getItem("cable_dv"); if (!k) { k = "d" + Math.random().toString(36).slice(2, 10); localStorage.setItem("cable_dv", k); } return k; } catch (e) { return "d" + Math.random().toString(36).slice(2, 10); } })();
  var UA = navigator.userAgent || "";
  function dev() { // [class, platform] from the user agent (same buckets as viewers.js)
    var tv = D.documentElement.classList.contains("tv") || !!W.CABLE_TVMODE || !!(W.P5 && W.P5.IS_TV);
    if (/\bAFT[A-Z0-9]+/.test(UA)) return ["tv", "Fire TV"];
    if (/Tizen|SMART-TV.*Samsung|SamsungBrowser.*TV/i.test(UA)) return ["tv", "Samsung TV"];
    if (/Web0S|webOS|NetCast/i.test(UA)) return ["tv", "LG TV"];
    if (/Roku/i.test(UA)) return ["tv", "Roku"];
    if (/AppleTV|tvOS/i.test(UA)) return ["tv", "Apple TV"];
    if (/VIZIO|SmartCast/i.test(UA)) return ["tv", "Vizio TV"];
    if (/VIDAA|Hisense/i.test(UA)) return ["tv", "Hisense TV"];
    if (/Xbox/i.test(UA)) return ["tv", "Xbox"];
    if (/PlayStation/i.test(UA)) return ["tv", "PlayStation"];
    if (/CrKey/i.test(UA)) return ["tv", "Chromecast"];
    if (/GoogleTV|Android TV|BRAVIA|AndroidTV|\bonn\b|; ?(SHIELD|MiBOX|Chromecast)/i.test(UA) || /Android/.test(UA) && /\bTV\b|Large Screen|CableApp/i.test(UA)) return ["tv", "Google TV / Android TV"];
    if (/iPhone|iPod/.test(UA)) return ["phone", "iPhone"];
    if (/iPad/.test(UA) || /Macintosh/.test(UA) && navigator.maxTouchPoints > 1) return ["tablet", "iPad"];
    if (/Android/.test(UA)) return /Mobile/.test(UA) ? ["phone", "Android phone"] : ["tablet", "Android tablet"];
    var p = /CrOS/.test(UA) ? "Chromebook" : /Macintosh|Mac OS X/.test(UA) ? "Mac" : /Windows/.test(UA) ? "Windows" : /Linux/.test(UA) ? "Linux" : "Computer";
    return [tv ? "tv" : "computer", tv && (p === "Linux" || p === "Computer") ? "TV (other)" : p];
  }
  var DK = dev(), APP = W.P5 ? "p5" : "web";

  /* ---------- transport (batched, never blocks, backs off when the server is unreachable) ---------- */
  var q = [], tmr = 0, fails = 0, pauseTill = 0;
  function flush() {
    tmr = 0; if (!q.length) return;
    if (Date.now() < pauseTill) { q = q.filter(function (e) { return e.e === "v"; }).slice(-2); return; }
    var b = q.splice(0, 12), body = JSON.stringify(b.length === 1 ? b[0] : { b: b });
    try {
      fetch(URL_, { method: "POST", keepalive: body.length < 60000, cache: "no-store", headers: { "Content-Type": "text/plain" }, body: body })
        .then(function (r) { if (!r.ok) throw r.status; fails = 0; return r.json(); })
        .then(function (j) { if (j && j.nx > 0 && cur) { nxAt = Date.now() + Math.min(j.nx, 86400) * 1000 + 1500; nxKey = cur.ck; } })
        ["catch"](function () { if (++fails >= 3) { fails = 0; pauseTill = Date.now() + 300000; } });
    } catch (e) {}
    if (q.length) tmr = setTimeout(flush, 300);
  }
  function send(ev) { q.push(ev); if (q.length > 40) q.splice(0, q.length - 40); if (!tmr) tmr = setTimeout(flush, 250); }
  function beacon(ev) { try { if (navigator.sendBeacon && navigator.sendBeacon(URL_, new Blob([JSON.stringify(ev)], { type: "text/plain" }))) return; } catch (e) {} send(ev); flush(); }

  /* ---------- what this screen is watching ---------- */
  var cur = null, lastAt = 0, nxAt = 0, nxKey = "";
  function report(st) { // st = {ck (channel or od key), key (airing key), ev} or null
    var now = Date.now();
    if (!st) { if (cur) { cur = null; send({ e: "v", d: DV, c: "" }); } return; }
    var force = nxAt && now >= nxAt && nxKey === st.ck;
    if (cur && cur.key === st.key && !force && now - lastAt < KEEP) return;
    if (force) nxAt = 0;
    if (!cur || cur.ck !== st.ck) nxAt = 0;
    cur = st; lastAt = now;
    var ev = st.ev; ev.e = "v"; ev.d = DV; ev.k = DK[0]; ev.p = DK[1]; ev.app = APP; send(ev);
  }
  /* old web app (window.CABLE + viewers.js helpers) */
  function oldState() {
    var C = W.CABLE; if (!C || !C.S || !C.S.started || D.hidden || C.S.asleep || W.__cxTS) return null;
    if (!C.S.vod) {
      var c = C.CH && C.CH[C.S.ch]; if (!c || !c.id) return null;
      var ev = { c: String(c.id), n: String(c.n || ""), cn: String(c.name || "").slice(0, 60) }, pk = "";
      try { var r = W.__cableProgAt && W.__cableProgAt(c.id, (W.__cableNow ? W.__cableNow() : Date.now()) / 1e3);
        if (r && r.start) { ev.pt = String(r.t || "").slice(0, 120); ev.ps = Math.round(r.start); ev.pe = Math.round(r.end || 0); pk = ev.ps; } } catch (e) {}
      return { ck: ev.c, key: ev.c + "|" + pk, ev: ev };
    }
    var o = null; try { o = W.__cvOd && W.__cvOd(); } catch (e) {}
    if (!o) return null;
    var k = "od|" + o.s + "|" + o.se + "|" + o.ep + "|" + o.t;
    return { ck: k, key: k, ev: { c: "od", s: o.s, t: o.t, se: o.se || 0, ep: o.ep || 0, y: o.y, a: o.a ? 1 : 0 } };
  }
  /* Prism (window.P5 player events) */
  var P5C = { kind: "", chId: "", vod: null };
  if (W.P5) {
    W.addEventListener("p5:play", function (e) { var d = e.detail || {};
      if (d.kind === "live") { P5C.kind = "live"; P5C.chId = d.chId; P5C.n = d.n; P5C.name = d.title; P5C.vod = null; }
      else if (d.kind === "vod") { P5C.kind = "vod"; P5C.chId = ""; P5C.vod = d; }
      setTimeout(step, 0); });
    W.addEventListener("p5:close", function () { P5C.kind = ""; P5C.chId = ""; P5C.vod = null; setTimeout(step, 0); });
  }
  function p5State() {
    var X = W.P5, p = null; try { p = X.player && X.player(); } catch (e) {}
    if (D.hidden || !p || W.__p5asleep) return null;
    if (P5C.kind === "live" && p.live && P5C.chId) {
      var c = (X.S && (X.S.chById || {})[P5C.chId]) || {}, ev = { c: String(P5C.chId), n: String(c.n || P5C.n || ""), cn: String(c.name || P5C.name || "").slice(0, 60) }, pk = "";
      try { var r = X.progAt(P5C.chId, X.now()); if (r && r.s) { ev.pt = String(r.ti || "").slice(0, 120); ev.ps = Math.round(r.s); ev.pe = Math.round(r.e || 0); pk = ev.ps; } } catch (e) {}
      return { ck: ev.c, key: ev.c + "|" + pk, ev: ev };
    }
    if (P5C.kind === "vod" && !p.live && P5C.vod) {
      var v = P5C.vod, mv = v.k !== "s", name = String(v.title || "On Demand"), m = String(v.su || "").match(/^(?:S(\d+)\s*)?(?:E(\d+))?(?::\s*(.*))?$/) || [];
      var o = mv ? { s: name, t: name, se: 0, ep: 0, y: "movie" } : { s: name, t: m[3] || name, se: +m[1] || 0, ep: +m[2] || 0, y: "episode" };
      if (/#ad$/.test(String(v.src || ""))) o = { s: "After Dark", t: "After Dark", se: 0, ep: 0, y: "other", a: 1 };
      var k = "od|" + o.s + "|" + o.se + "|" + o.ep + "|" + o.t;
      return { ck: k, key: k, ev: { c: "od", s: o.s.slice(0, 120), t: o.t.slice(0, 160), se: o.se, ep: o.ep, y: o.y, a: o.a ? 1 : 0 } };
    }
    return null;
  }
  function step() { try { report(W.P5 ? p5State() : oldState()); } catch (e) {} }
  setInterval(step, 1000);
  D.addEventListener("visibilitychange", function () { if (D.hidden) { if (cur) { cur = null; beacon({ e: "v", d: DV, c: "" }); } } else step(); });
  W.addEventListener("pagehide", function () { if (cur) { cur = null; beacon({ e: "v", d: DV, c: "" }); } });

  W.CableVW = {
    tel: function (ev, payload) { if (ev === "hb" || ev === "bye" || ev === "cv") send({ e: ev, m: payload }); },
    state: function () { return { dv: DV, dev: DK, cur: cur && cur.ev, lastAt: lastAt, nxAt: nxAt, fails: fails, paused: Date.now() < pauseTill }; }, // debugging / tests
    step: step
  };
})();
