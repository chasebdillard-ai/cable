/* Cable Prism: Start Over, Pause & Rewind Live, Catch Up TV (2026-12-31). Ports of the old app's remote "Start Over",
   timeshift.js and catchup.js. Cable+ only, same as the old app (Start Over nags "Start Over", the rest "Pause & Rewind
   Live" / "Catch Up TV").
   Works on Cable-programmed channels (guide k:"seq": the loop + specials in roku/v2/ch/<id>.json), never on live network
   feeds (hls) or web channels - same rule as old able(). Cable knows what aired at every second, so watching behind live
   is the normal schedule-locked live player running on an earlier clock: P.shift = seconds behind live (app.js tunes
   whatsOn(now - shift)); program boundaries roll into whatever aired next, so you stay N minutes behind like a DVR buffer.
   Up to 24 hours back. Back 30 s / forward 30 s (never past live), Back to Live, Start Over (current program from its
   start), Catch Up list (everything that aired here in the last 24 h, newest first; pick one to watch it from the start).
   Pause on a Cable-programmed channel holds your place (members); resuming continues from there. Non-members keep the
   free Prism pause, which resumes at live. Remote: Play/Pause, Rewind / Fast-forward keys = -30 / +30 s. */
(function () {
  var W = window, D = document, X = W.P5; if (!X || !X.px) return;
  var $ = X.$, esc = X.esc, DAY = 86400, pend = null, tick = 0;
  var IC = {
    so: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 5v14"/><path d="M19 5.5v13a1 1 0 0 1-1.5.86L9 13.9a1 1 0 0 1 0-1.72l8.5-5.54A1 1 0 0 1 19 5.5z"/></svg>',
    rw: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><text x="12.5" y="15.5" font-size="7" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">30</text></svg>',
    ff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/><text x="11.5" y="15.5" font-size="7" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">30</text></svg>',
    cu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
  };
  function now() { return X.now(); }
  function chOf(P) { return P && P.live && X.S.chById[P.chId]; }
  function able(P) { var c = chOf(P); return !!(c && c.k === "seq"); }
  function behind(P) { if (!P) return 0; var s = P.shift || 0; if (P.tsPaused) s += now() - P.tsPaused; return Math.max(0, s); }
  function airT(P) { return now() - behind(P); }
  function fmt(s) { return X.hm(s); }
  function canTS(P, feature) {
    if (!able(P)) { X.toast((feature === "Catch Up TV" ? "Catch Up" : feature === "Start Over" ? "Start over" : "Pause & Rewind") + " works on Cable-programmed channels, not live network feeds."); return false; }
    if (!X.px.plus()) { X.px.nag(feature); return false; }
    return true;
  }
  function go(P, shift, quiet) {
    shift = Math.max(0, Math.min(DAY - 5, shift));
    if (shift < 2) shift = 0;
    P.tsPaused = 0; P.user = false; P.shift = shift;
    X.tune(true); paint(P);
    if (!shift && !quiet) X.toast("Back to live");
  }
  function jump(P, d) {
    if (!canTS(P, "Pause & Rewind Live")) return;
    var T = airT(P) + d, N = now();
    if (T >= N - 2) { X.toast("You\u2019re caught up \u00b7 back to live"); return go(P, 0, true); }
    if (T < N - DAY + 5) { T = N - DAY + 5; X.toast("That\u2019s as far back as it goes (24 hours)"); }
    go(P, N - T, true);
  }
  function startOver(P) {
    if (!P || !P.live) return;
    if (!canTS(P, "Start Over")) return;
    var pr = P.prog; if (!pr || !pr.s) return X.toast("Start over isn\u2019t available right now");
    if (P.slate) return X.toast("Start over isn\u2019t available during this break");
    var sh = now() - pr.s;
    if (sh > DAY - 5) return X.toast("That started more than 24 hours ago");
    go(P, sh, true); X.toast("Starting over from " + X.clock(pr.s));
  }
  function toLive(P) { if (P && (P.shift || P.tsPaused)) go(P, 0); }
  /* Pause on live: members on Cable-programmed channels hold their place */
  X.livePause = function (P) {
    if (!able(P) || !X.px.plus()) {
      if (able(P) && P.v.paused && P.user) setTimeout(function () { X.toast("Back to live \u00b7 Pause & Rewind Live is part of Cable+"); }, 50);
      return false;
    }
    if (P.tsPaused || (P.v.paused && P.user)) {
      var sh = behind(P); P.tsPaused = 0;
      go(P, sh, true); return true;
    }
    P.tsPaused = now(); P.user = true;
    P.timers.forEach(clearTimeout); P.timers = [];   /* no program-boundary retune while paused */
    try { P.v.pause(); } catch (e) {}
    paint(P); X.toast("Paused \u00b7 press Play to resume"); return true;
  };
  /* keys: Rewind / Fast-forward = -/+30 s; left / right too while behind live (and not on a button) */
  X.pkeys.push(function (k, e) {
    var P = X.player(); if (!P || !P.live || !able(P)) return false;
    var onUI = D.activeElement && D.activeElement.closest && D.activeElement.closest(".p-ui");
    if (k === "rw" || (k === "left" && !onUI && behind(P) > 0)) { jump(P, -30); return true; }
    if (k === "ff" || (k === "right" && !onUI && behind(P) > 0)) { jump(P, 30); return true; }
    return false;
  });

  /* ---------- the time-shift row in the live bar ---------- */
  function ensureRow(P) {
    var bot = $(".p-live", P.el); if (!bot) return null;
    var r = $(".ts5", P.el);
    if (!able(P)) { if (r) r.remove(); return null; }
    if (!r) {
      r = D.createElement("div"); r.className = "ts5";
      r.innerHTML = '<button type="button" class="iconbtn ts5-b" data-ts="so" aria-label="Start over" title="Start over">' + IC.so + '</button>' +
        '<button type="button" class="iconbtn ts5-b" data-ts="rw" aria-label="Back 30 seconds" title="Back 30 seconds">' + IC.rw + '</button>' +
        '<button type="button" class="iconbtn ts5-b" data-ts="ff" aria-label="Forward 30 seconds" title="Forward 30 seconds">' + IC.ff + '</button>' +
        '<button type="button" class="ts5-live" data-ts="live" aria-label="Back to live"><i></i>LIVE</button>';
      bot.appendChild(r);
      r.addEventListener("click", function (e) {
        var b = e.target.closest("[data-ts]"); if (!b) return; e.stopPropagation(); X.wake();
        var P2 = X.player(); if (!P2) return; var a = b.getAttribute("data-ts");
        if (a === "so") startOver(P2); else if (a === "rw") jump(P2, -30); else if (a === "ff") jump(P2, 30); else if (a === "live") { if (behind(P2) > 0) toLive(P2); else X.toast("You\u2019re watching live"); }
      });
    }
    return r;
  }
  function paint(P) {
    P = P || X.player(); if (!P || !P.live) return;
    var r = ensureRow(P), b = behind(P), badge = $(".p-live .nowt .live", P.el);
    if (badge) {
      var txt = P.tsPaused ? "PAUSED" : b > 0 ? (P.tsCU ? "CATCH UP" : "BEHIND LIVE") : "LIVE";
      if (badge.textContent !== txt) badge.textContent = txt;
      badge.classList.toggle("ts5-behind", b > 0 || !!P.tsPaused);
    }
    if (r) {
      var lv = $(".ts5-live", r); lv.classList.toggle("on", b <= 0); lv.lastChild.nodeValue = b > 0 ? "-" + fmt(b) + "  \u00b7  Live" : "LIVE";
      var ff = $('[data-ts="ff"]', r); ff.disabled = b <= 0;
    }
    if (b <= 0) P.tsCU = false;
    /* program progress at the watched time */
    var pb = $("#pbar", P.el), pr = P.prog;
    if (pb && pr && pr.s && pr.e > pr.s && b > 0) { var T = airT(P); pb.style.width = Math.max(0, Math.min(100, (T - pr.s) / (pr.e - pr.s) * 100)) + "%"; }
  }
  W.addEventListener("p5:play", function (e) {
    var d = e.detail || {}; if (d.kind !== "live") return;
    var P = X.player(); if (!P) return;
    if (pend && pend.ch === d.chId && Date.now() - pend.at < 15000) { P.shift = pend.shift; P.tsCU = pend.cu; pend = null; }
    else if (P.tsCh !== d.chId) { P.shift = 0; P.tsCU = false; }
    P.tsPaused = 0; P.tsCh = d.chId;
    setTimeout(function () { paint(P); }, 0);
  });
  W.addEventListener("p5:prog", function () { setTimeout(function () { paint(); }, 0); });
  setInterval(function () { var P = X.player(); if (P && P.live) paint(P); }, 1000);

  /* ---------- Catch Up TV ---------- */
  function past(j) {
    var N = now(), T = N - DAY, out = [], guard = 0;
    while (T < N && guard++ < 1500) {
      var w = X.whatsOn(j, T);
      if (w.mode === "play") { var s = T - (w.off || 0); if (w.kind !== "slate") out.push({ s: s, e: w.endAt, t: w.title || "Program" }); T = Math.max(w.endAt, T + 30); }
      else if (w.mode === "gap" || w.mode === "slate") T = Math.max(w.endAt, T + 30);
      else break;
    }
    var seen = {};
    return out.filter(function (x) { if (x.e <= N - DAY || seen[x.s]) return false; seen[x.s] = 1; return true; }).reverse();
  }
  function dayLbl(t) {
    try { var f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric" }), a = f.format(new Date(t * 1000)), n = f.format(new Date(now() * 1000)), y = f.format(new Date((now() - DAY) * 1000));
      return a === n ? "Today" : a === y ? "Yesterday" : a; } catch (e) { return ""; }
  }
  function catchUp(chId) {
    var P = X.player(), c = X.S.chById[chId || (P && P.chId)];
    if (!c) return;
    if (c.k !== "seq") return X.toast("Catch Up works on Cable-programmed channels, not live network feeds.");
    if (!X.px.plus()) return X.px.nag("Catch Up TV");
    X.chJson(c.id).then(function (j) {
      var L = past(j), N = now(), last = "", h = '<div class="px-sbox cu5"><div class="px-sh"><b>Catch Up \u00b7 ' + esc(c.n + " " + c.name) + '</b><button type="button" class="px-x" data-x aria-label="Close">\u2715</button></div><p class="cu5-sub">Everything that aired here in the last 24 hours. Pick one to watch it from the start.</p><div class="px-list">';
      L.forEach(function (x, k) {
        var dl = dayLbl(x.s); if (dl !== last) { h += '<div class="cu5-day">' + esc(dl) + "</div>"; last = dl; }
        var live = x.s <= N && N < x.e;
        h += '<button type="button" class="px-row cu5-it" data-k="' + k + '"' + (k === 0 ? " data-first" : "") + '><span class="cu5-tm">' + X.clock(Math.max(x.s, N - DAY)) + '</span><span class="px-l">' + esc(x.t) + '</span><span class="px-v">' + (live ? "ON NOW" : Math.max(1, Math.round((x.e - x.s) / 60)) + " min") + "</span></button>";
      });
      if (!L.length) h += '<p class="cu5-sub">Nothing to replay yet.</p>';
      h += "</div></div>";
      var Ly = X.layer("px-sheet", h, { back: function () { Ly.close(); } });
      Ly.el.addEventListener("click", function (e) {
        if (e.target === Ly.el || e.target.closest("[data-x]")) return Ly.close();
        var b = e.target.closest("[data-k]"); if (!b) return;
        var x = L[+b.getAttribute("data-k")]; if (!x) return; Ly.close();
        var sh = now() - Math.max(x.s, now() - DAY + 5), P2 = X.player();
        if (P2 && P2.live && P2.chId === c.id) { P2.tsCU = true; go(P2, sh, true); }
        else { pend = { ch: c.id, shift: sh, cu: true, at: Date.now() }; X.playChannel(c.id); }
        X.toast("Catch Up \u00b7 " + x.t);
      });
      X.focusFirst(Ly.el);
    })["catch"](function () { X.toast("Couldn\u2019t load this channel\u2019s schedule"); });
  }

  /* ---------- More sheet ---------- */
  X.px.addAct({ id: "startover", order: 10, label: "Start Over", sub: "Watch this program from the beginning", plus: true, show: able, run: startOver });
  X.px.addAct({ id: "catchup", order: 12, label: "Catch Up TV", sub: "Replay what aired here in the last 24 hours", plus: true, show: able, run: function (P) { catchUp(P.chId); } });
  X.px.addAct({ id: "golive", order: 14, label: "Back to Live", show: function (P) { return able(P) && behind(P) > 0; }, value: function (P) { return fmt(behind(P)) + " behind"; }, run: toLive });
  X.TS = { able: able, startOver: startOver, jump: jump, toLive: toLive, catchUp: catchUp, behind: behind, past: past, open: function (chId, at) { if (!X.px.plus()) return X.px.nag("Catch Up TV"); pend = { ch: chId, shift: now() - at, cu: true, at: Date.now() }; X.playChannel(chId); } };
})();
