/* Cable Prism: a TV that was watching keeps watching after a reload (2026-12-31 launch fix). ES5.
   The old app (app.js aa()) wrote cable_hb every 15 s while it was in full-screen live TV and, when it started again within
   3 min of that (a new-build reload at a program boundary, the TV app's WebView being recreated, a crash), went straight
   back into live TV on the last channel (cable_chid) instead of its home screen. Prism opened on Home with nothing playing,
   so at the flip every TV that livesync.js reloaded into Prism at a program boundary stopped playing and dropped out of the
   viewer counts. Same keys and the same 3-minute rule as the old app, on TVs (html.tv: Fire TV, Google TV, Tizen, webOS,
   TV browsers) only:
   - while a live channel is open and the page is visible: cable_hb = now, every 15 s (removed when no live channel is open);
   - on start (p5:ready, before the first route): no #route in the URL (or ?start=tv) and cable_hb within 3 min ->
     tune cable_chid. A single profile without a PIN resumes without the "Who's watching?" picker (the old app never asked
     a single-profile screen); with more profiles or a PIN it resumes only when this session already picked (cable_pf_ok),
     otherwise the picker comes first and nothing plays under it. Kids / parental gates still apply (P5 tune -> X.gate). */
(function () {
  "use strict";
  var W = window, D = document, X = W.P5 || (W.P5 = {}), LS;
  try { LS = W.localStorage; } catch (e) { return; }
  if (!D.documentElement.classList.contains("tv")) return;
  var HB = "cable_hb", WIN = 180000, Q = location.search;
  function get(k) { try { return LS.getItem(k); } catch (e) { return null; } }
  var hbAtBoot = +get(HB) || 0;
  /* Launch-morning recovery (one time per screen, until Jan 1 2027 6 AM ET): before this file existed, TVs that livesync
     reloaded into Prism at a program boundary landed on Home / "Who's watching?" and stopped playing; the old app's last
     cable_hb is still there. When such a screen is reloaded by an auto-update (navigation type "reload", never a launch by
     the viewer) within 90 min of that last heartbeat, it goes back to the channel it was on, once. */
  var REC = "cable_v5_tvrec", recover = false;
  try {
    var nv = W.performance && performance.getEntriesByType ? performance.getEntriesByType("navigation")[0] : null;
    var isReload = nv ? nv.type === "reload" : !!(W.performance && performance.navigation && performance.navigation.type === 1);
    recover = isReload && !get(REC) && hbAtBoot > 0 && Date.now() - hbAtBoot < 5400000 && Date.now() < 1798801200000; /* 2027-01-01 06:00 ET */
  } catch (e) {}
  function liveId() { try { var P = X.player && X.player(); return P && P.live && P.chId ? P.chId : ""; } catch (e) { return ""; } }
  function beat() {
    if (!X.ready || D.hidden) return;
    try { if (liveId()) LS.setItem(HB, String(Date.now())); else LS.removeItem(HB); } catch (e) {}
  }
  setInterval(beat, 15000);
  W.addEventListener("p5:play", function (e) { if (e && e.detail && e.detail.kind === "live") setTimeout(beat, 500); });
  W.addEventListener("p5:ready", function () {
    try {
      var h = String(location.hash || "").replace(/^#\/?/, "");
      var forced = /[?&]start=tv\b/.test(Q);
      if (h && !forced) return;
      if (!forced && !(Date.now() - hbAtBoot < WIN) && !recover) return;
      var S = X.S || {}, id = get("cable_chid"), al = S.alias || {};
      id = id && (al[id] || id);
      var c = id && ((S.chById || {})[id] || (S.chAll || {})[id]);
      if (!c && S.ch && S.ch.length) { c = null; for (var i = 0; i < S.ch.length; i++) if (!S.ch[i].web && !S.ch[i].lock) { c = S.ch[i]; break; } }
      if (!c) return;
      var pf = X.pf ? X.pf() : null, cur = X.pfCur ? X.pfCur() : null;
      var ok = false; try { ok = W.sessionStorage.getItem("cable_pf_ok") === "1"; } catch (e) {}
      if (!ok && !/[?&]nopf=1/.test(Q)) {
        if (!(pf && pf.list && pf.list.length <= 1 && !(cur && cur.lock))) return;   /* "Who's watching?" comes first: no resume under it */
        try { W.sessionStorage.setItem("cable_pf_ok", "1"); } catch (e) {}
      }
      if (W.history && history.replaceState) history.replaceState(history.state, "", location.pathname + location.search + "#/play/ch/" + c.id);
      else location.hash = "#/play/ch/" + c.id;
      X.tvResumed = c.id;
      if (recover) try { LS.setItem(REC, "1"); } catch (e) {}
    } catch (e) {}
  });
})();
