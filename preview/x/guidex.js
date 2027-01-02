/* Cable Prism: guide program details (2026-12-31). Brings the old guide's program actions to the Prism Live TV guide:
   - every guide row gets a details button (i) on its right (TV: Right from the row, OK opens it; phone/desktop: tap it);
   - the details sheet shows the program on now (or at the picked time) and what's next, each with its actions:
       Watch now · Catch Up (watch from the start, Cable+ on Cable-programmed channels, = x/timeshift.js P5.TS.open) ·
       Catch Up TV list (last 24 h) · Record (= x/dvr.js P5.DVR.recordAt: one-time / series / cancel, same keys) ·
       Remind me (= x/reminders.js P5.reminders.toggle, same cable_rem_<acct><~pf> key, future programs only);
     and, for the channel, Add to / Remove from Favorites (= x/favs.js P5.fav, the old app's cable_fav_ key);
   - a red "recording" dot before a program title in the guide when it is set to record (one-time or series).
   Locked channels (After Dark, First Look, My Channels without Cable+) show no program actions. ES5. */
(function () {
  var W = window, D = document, X = W.P5; if (!X) return;
  var esc = X.esc;
  var ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></svg>';
  function now() { return X.now(); }
  function guideT() { var q = (location.hash.split("?")[1] || ""), at = +((q.match(/at=(\d+)/) || [])[1] || 0); return at || now(); }
  function ch(id) { return X.S.chById[id] || null; }
  function locked(c) { try { return !!(X.chLock && X.chLock(c)); } catch (e) { return false; } }
  function recOf(id, p) { try { return p && X.DVR && X.DVR.recState ? X.DVR.recState(id, p.s, p.ti) : ""; } catch (e) { return ""; } }
  function dot(st) { return st ? '<i class="gx-dot' + (st === "series" ? " ser" : "") + '" title="' + (st === "series" ? "Series recording" : "Recording") + '" aria-label="' + (st === "series" ? "Series recording" : "Set to record") + '"></i>' : ""; }

  /* ---------- rows: details button + recording dots ---------- */
  function decorate() {
    var box = D.getElementById("grows"); if (!box) return;
    var T = guideT();
    X.$$(".grow[data-ch]", box).forEach(function (row) {
      var id = row.getAttribute("data-ch"), c = ch(id);
      if (!row.parentNode.classList.contains("gx-w")) {
        var w = D.createElement("div"), had = D.activeElement === row; w.className = "gx-w";
        row.parentNode.insertBefore(w, row); w.appendChild(row);
        if (had) try { row.focus({ preventScroll: true }); } catch (e) { row.focus(); }   /* moving a node drops its focus (TV: first row) */
        var b = D.createElement("button"); b.type = "button"; b.className = "gx-i"; b.setAttribute("data-gx", id);
        b.setAttribute("aria-label", "Program details" + (c ? ", channel " + c.n + " " + c.name : "")); b.innerHTML = ICO;
        w.appendChild(b);
      }
      X.$$(".gx-dot", row).forEach(function (d) { d.remove(); });
      if (!c || locked(c)) return;
      var p = X.progAt(id, T), nx = p ? X.progAfter(id, p.e - 1) : X.progAfter(id, T);
      var bn = row.querySelector(".gnow b"), bx = row.querySelector(".gnext b");
      var a = recOf(id, p), n = recOf(id, nx);
      if (a && bn) bn.insertAdjacentHTML("afterbegin", dot(a));
      if (n && bx) bx.insertAdjacentHTML("afterbegin", dot(n));
    });
    if (OB) OB.takeRecords();   /* our own changes do not trigger another pass */
  }
  var pend = 0, OB = null;
  function soon() { clearTimeout(pend); pend = setTimeout(decorate, 30); }
  function watch() {
    var v = D.getElementById("view"); if (!v || !W.MutationObserver) return;
    OB = new MutationObserver(function () { if (D.getElementById("grows")) soon(); });
    OB.observe(v, { childList: true, subtree: true });
  }
  if (X.DVR && X.DVR.sub) X.DVR.sub(soon);

  /* ---------- details sheet ---------- */
  function progBlock(c, p, label) {
    var t = now(), on = p.s <= t && t < p.e, fut = p.s > t, seq = c.k === "seq", acts = [];
    if (on) acts.push({ k: "watch", l: "Watch now", s: "Tune to " + c.n + " " + c.name });
    if (on && seq) acts.push({ k: "cu", l: "Catch Up: watch from the start", s: "Starts this program from " + X.clock(p.s), plus: 1 });
    if (seq && p.s <= t) acts.push({ k: "culist", l: "Catch Up TV", s: "Replay what aired here in the last 24 hours", plus: 1 });
    if (X.DVR && X.DVR.recordable(c) && p.e > t) { var r = recOf(c.id, p); acts.push({ k: "rec", l: r ? (r === "series" ? "\u25cf\u25cf Series recording" : "\u25cf Set to record") : "\u25cf Record", s: r ? "Change or cancel the recording" : "One-time or series, kept in My DVR" }); }
    if (fut && X.reminders) { var rm = X.reminders.isSet(c.id, Math.round(p.s)); acts.push({ k: "rem", l: rm ? "Cancel reminder" : "Remind me", s: rm ? "Reminder set for " + X.clock(p.s) : "Get a reminder when it starts" }); }
    return { p: p, label: label, acts: acts };
  }
  function plusOn() { try { return !!(W.CABLE_PERKS && W.CABLE_PERKS.on && W.CABLE_PERKS.on()); } catch (e) { return false; } }
  function open(id, T) {
    var c = ch(id); if (!c) return;
    T = T || guideT();
    X.guideData(T).then(function () {
      var t = now(), p = X.progAt(id, T), nx = p ? X.progAfter(id, p.e - 1) : X.progAfter(id, T), blocks = [];
      if (locked(c)) { X.toast(c.name + " is locked"); return; }
      if (p) blocks.push(progBlock(c, p, p.s <= t && t < p.e ? "On now" : "At " + X.clock(T)));
      if (nx && (!p || nx.s >= p.e - 1)) blocks.push(progBlock(c, nx, "Next"));
      /* 2027-01-02: channel favorite (x/favs.js, same cable_fav_ key as the old app), right under the first program's actions */
      var fav = X.fav ? '<div class="px-list gx-fav"><button type="button" class="px-row" data-gk="fav"><span class="px-l">' + esc(X.fav.label(c.id, true)) + "<small>" + (X.fav.has(c.id) ? "Take it off your \u2605 Favorites list" : "It shows up under \u2605 Favorites in the guide") + "</small></span></button></div>" : "";
      var flat = [], h = '<div class="px-sbox gx-sh" role="dialog" aria-label="Program details"><div class="px-sh"><b>' + esc(c.n + " \u00b7 " + c.name) + '</b><button type="button" class="px-x" data-x aria-label="Close">\u2715</button></div>';
      if (!blocks.length) h += '<p class="cu5-sub">No guide listing for this channel right now.</p><div class="px-list"><button type="button" class="px-row" data-gk="watch0" data-first><span class="px-l">Watch ' + esc(c.name) + "</span></button></div>" + fav;
      blocks.forEach(function (bl, bi) {
        var p0 = bl.p;
        h += '<div class="gx-p"><div class="gx-k">' + esc(bl.label) + '</div><div class="gx-t">' + dot(recOf(c.id, p0)) + esc(p0.ti) + '</div><div class="gx-m">' + esc(X.clock(p0.s) + " \u2013 " + X.clock(p0.e)) + (p0.sub ? " \u00b7 " + esc(p0.sub) : "") + "</div>" + (p0.de ? '<p class="gx-d">' + esc(p0.de) + "</p>" : "") + "</div>";
        h += '<div class="px-list">' + bl.acts.map(function (a) {
          var i = flat.length; flat.push({ a: a, p: p0 });
          return '<button type="button" class="px-row" data-gk="' + i + '"' + (i === 0 ? " data-first" : "") + '><span class="px-l">' + esc(a.l) + (a.plus && !plusOn() ? ' <i class="px-pb">Cable+</i>' : "") + (a.s ? "<small>" + esc(a.s) + "</small>" : "") + "</span></button>";
        }).join("") + "</div>";
        if (bi === 0) h += fav;
      });
      if (blocks.length && !flat.length) h = h.replace('data-gk="fav"', 'data-gk="fav" data-first');   /* no program actions: start on it */
      h += "</div>";
      var L = X.layer("px-sheet gx-l", h, { back: function () { L.close(); } });
      L.el.addEventListener("click", function (e) {
        if (e.target === L.el || e.target.closest("[data-x]")) return L.close();
        var b = e.target.closest("[data-gk]"); if (!b) return;
        var k = b.getAttribute("data-gk");
        if (k === "watch0") { L.close(); return X.playChannel(c.id); }
        if (k === "fav") { L.close(); if (X.fav) X.fav.toggle(c.id); return; }
        var it = flat[+k]; if (!it) return; var a = it.a, pp = it.p;
        L.close();
        if (a.k === "watch") return X.playChannel(c.id);
        if (a.k === "cu") { if (X.TS) return X.TS.open(c.id, pp.s); return; }
        if (a.k === "culist") { if (X.TS) return X.TS.catchUp(c.id); return; }
        if (a.k === "rec") { if (X.DVR) return X.DVR.recordAt(c.id, Math.max(now(), pp.s + 1)); return; }
        if (a.k === "rem") { X.reminders.toggle({ ch: c.id, s: pp.s, e: pp.e, t: pp.ti }); soon(); return; }
      });
      X.focusFirst(L.el);
    });
  }
  D.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-gx]"); if (!b) return;
    e.preventDefault(); e.stopPropagation(); open(b.getAttribute("data-gx"));
  }, true);
  /* TV remotes: the Info key (and I) on a focused guide row opens its details */
  D.addEventListener("keydown", function (e) {
    if (X.player && X.player()) return;
    if (!(e.keyCode === 457 || e.key === "Info" || ((e.key === "i" || e.key === "I") && !/^(INPUT|TEXTAREA)$/.test((D.activeElement || {}).tagName || "")))) return;
    var r = D.activeElement && D.activeElement.closest && D.activeElement.closest(".gx-w"); if (!r) return;
    var g = r.querySelector("[data-gx]"); if (!g) return;
    e.preventDefault(); open(g.getAttribute("data-gx"));
  });
  X.guideX = { open: open, decorate: decorate };
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", watch); else watch();
  W.addEventListener("hashchange", soon);
})();
