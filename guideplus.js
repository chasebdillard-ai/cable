/* Cable Smarter Guide (2026-12-15). Deferred, after app.js.
   1) The guide's genre chips (All / My Channels / Sports / News / Movies / Kids / Classic TV / Wrestling / Music / ...; built by app.js
      from live.json tags via CABLE.CATS) are now remembered per profile: the chip you pick is restored the next time the guide opens.
      Only a chip the viewer picks (tap/click or OK on the remote) is saved, never the app's own fallback to All.
   2) "Starting Soon" row on Home: programs starting in the next hour across channels (favorites, popular and recent channels first).
      Card = tune to the channel now; the bell under it sets/cancels a reminder (same reminder list the guide uses).
   Plain ES5. Reads schedules through window.__cableProgs (app.js); never changes programming or playback. */
(function (W, D) {
  "use strict";
  if (W.CABLE_GPLUS) return;
  var CX = W.CX || null, GK = "cable_guidef", WIN = 3600, MAXN = 16;
  function $(s, r) { return (r || D).querySelector(s); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function rd(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function now() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1000; }
  function toast(m) { if (CX) CX.toast(m); else { var t = $("#toast"); if (t) { t.textContent = m; t.hidden = false; setTimeout(function () { t.hidden = true; }, 2600); } } }
  // same per-account/per-profile suffix app.js uses for its own keys (cable_rem_<suffix>, cable_fav_<suffix>, ...)
  function sfx() {
    var id = "guest";
    try { var s = JSON.parse(localStorage.getItem("hvplus_session") || "null"); if (s && s.user && s.user.id) id = s.user.id; } catch (e) {}
    var p = ""; try { p = W.CABLE_PROFILES ? W.CABLE_PROFILES.sfx() : ""; } catch (e) {}
    return id + p;
  }
  function ready() { var C = W.CABLE; return !!(C && C.CH && C.CH.length && C.S); }

  /* ================= 1) remembered guide genre chip ================= */
  function chipKey(f) { return f && f.indexOf("tj:") !== 0 && f.indexOf("ct:") !== 0; }
  function saveF(f) { if (chipKey(f)) wr(GK, f); }
  function hookChips() {
    var g = $("#gchips"); if (!g || g.__gp) return; g.__gp = 1;
    g.addEventListener("click", function (ev) { if (ev.__gpRestore) return; var c = ev.target.closest && ev.target.closest(".chip"); if (c) saveF(c.getAttribute("data-f")); }, true);
    // remote: OK while a chip has the remote focus
    W.addEventListener("keydown", function (ev) {
      var k = ev.keyCode; if (!(ev.key === "Enter" || k === 13 || k === 23)) return;
      var gd = $("#guide"); if (!gd || gd.hidden) return;
      var c = $("#gchips .chip.focus"); if (c) saveF(c.getAttribute("data-f"));
    }, true);
    var gd = $("#guide");
    if (gd && W.MutationObserver) new MutationObserver(function () { if (!gd.hidden) restore(); }).observe(gd, { attributes: true, attributeFilter: ["hidden"] });
  }
  function restore() {
    var f = rd(GK, null); if (!chipKey(f)) return;
    var on = $("#gchips .chip.on"), cur = on && on.getAttribute("data-f");
    if (cur === f) return;
    var L = D.querySelectorAll("#gchips .chip"), t = null;
    for (var i = 0; i < L.length; i++) if (L[i].getAttribute("data-f") === f) { t = L[i]; break; }
    if (!t) return;
    try { var ev = D.createEvent("MouseEvents"); ev.initMouseEvent("click", true, true, W, 1, 0, 0, 0, 0, false, false, false, false, 0, null); ev.__gpRestore = 1; t.dispatchEvent(ev); } catch (e) { t.click(); }
  }

  /* ================= 2) Starting Soon row on Home ================= */
  var S = { list: null, at: 0, busy: 0 };
  var BELL = '<svg aria-hidden="true" focusable="false"><use href="#i-bell"/></svg>';
  function remKey() { return "cable_rem_" + sfx(); }
  function rems() { var r = rd(remKey(), []); return Array.isArray(r) ? r : []; }
  function hasRem(ch, st) { return rems().some(function (r) { return r.ch === ch && r.st === st; }); }
  function toggleRem(it) {
    var r = rems(), k = -1;
    r.forEach(function (x, i) { if (x.ch === it.c.id && x.st === it.start) k = i; });
    if (k >= 0) { r.splice(k, 1); toast("Reminder cancelled"); }
    else {
      r.push({ ch: it.c.id, st: Math.round(it.start), en: Math.round(it.end), t: it.t, add: Math.round(now()) });
      toast("\u23f0 Reminder set: " + it.t + " \u00b7 " + hm(it.start));
    }
    wr(remKey(), r);
    return k < 0;
  }
  // app.js shows every time in Eastern (cable-style listings); match it
  var ETF = null; try { ETF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", hour12: true }); } catch (e) {}
  function hm(t) {
    var d = new Date(t * 1000), s;
    if (ETF) { try { s = ETF.format(d); } catch (e) { s = null; } }
    if (!s) { var h = d.getHours(), m = d.getMinutes(); return (h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m + (h < 12 ? "a" : "p"); }
    return s.replace(/\s*([AP])\.?M\.?$/i, function (x, a) { return a.toLowerCase(); }).replace(/\u202f/g, "");
  }
  function inMin(t) { var m = Math.max(1, Math.round((t - now()) / 60)); return m >= 60 ? "in 1 hr" : "in " + m + " min"; }
  function thumb(v) {
    if (!v) return "";
    if (/^(live:|slate:|dm:|rb:|hls:)/.test(v)) return "";
    if (/^https?:/.test(v)) { var a = W.__cth && W.__cth[v]; if (a) return a; var b = String(v).match(/archive\.org\/download\/([^\/]+)/); return b ? "https://archive.org/services/img/" + b[1] : ""; }
    if (!/^[A-Za-z0-9_-]{11}$/.test(v)) return "";
    return "https://i.ytimg.com/vi/" + v + "/mqdefault.jpg";
  }
  function okProg(c, p, t0) {
    if (p.start <= t0 + 60 || p.start > t0 + WIN) return false;
    if (!p.t || p.t === c.name || /^up next\b/i.test(p.t)) return false;
    if (p.ov) { if (!p.vid || /^(slate:|rb:$)/.test(p.vid)) return false; }
    else if (p.end - p.start < 600) return false;
    return true;
  }
  // exact upcoming program for one channel (app.js schedule incl. specials/weekly blocks)
  function exact(c, t0) {
    var L; try { L = W.__cableProgs(c.id, t0, t0 + WIN); } catch (e) { L = null; }
    if (!L) return null;
    for (var j = 0; j < L.length; j++) if (okProg(c, L[j], t0)) return L[j];
    return null;
  }
  // cheap guess for a rotation channel (no specials): walk its loop with CABLE.at / CABLE.nextOf
  function quick(C, c, t0) {
    try {
      var p = C.at(c, t0), g = 0;
      while (p && p.start <= t0 + 60 && g++ < 80) p = C.nextOf(c, p);
      if (!p || p.start > t0 + WIN) return null;
      var it = C.V(p.i), sh = it.sh >= 0 && C.shows ? C.shows()[it.sh] : null;
      return { t: sh ? sh.n + " - " + it.t : it.t, start: p.start, end: p.end, vid: it.id, ov: false };
    } catch (e) { return null; }
  }
  function gather(done) {
    if (!ready() || !W.__cableProgs) return done(null);
    var C = W.CABLE, CH = C.CH, t0 = now(), hid = rd("cable_hide_" + sfx(), []), fav = (rd("cable_fav_" + sfx(), {}) || {}).ch || [],
      rec = rd("cable_recent_" + sfx(), []), vw = {}, pool = [], out = [], seen = {}, i = 0, k = 0;
    try { vw = W.__cableViewers ? W.__cableViewers() || {} : {}; } catch (e) {}
    if (!Array.isArray(hid)) hid = []; if (!Array.isArray(rec)) rec = []; if (!Array.isArray(fav)) fav = [];
    function skip(c) {
      if (!c || c.web || hid.indexOf(c.id) >= 0) return true;
      if (!c.hls && !(c.seq && c.pre)) return true;
      try { if (C.isLocked && C.isLocked(c)) return true; } catch (e) {}
      try { if (W.cbH && W.cbH("hideCh", c)) return true; } catch (e) {}
      try { var cats = C.catsOf ? C.catsOf(c) : []; if (cats.indexOf("radio") >= 0 || cats.indexOf("music") >= 0) return true; } catch (e) {}
      return false;
    }
    function prio(c) { return fav.indexOf(c.id) >= 0 ? 0 : vw[c.id] ? 1 : rec.indexOf(c.id) >= 0 ? 2 : 3; }
    function push(arr, c, p, ok) { arr.push({ c: c, t: p.t, start: p.start, end: p.end, vid: p.vid, ov: !!p.ov, pr: p.ov ? Math.min(1, prio(c)) : prio(c), ok: ok }); }
    function pass1() {
      var end = Math.min(CH.length, i + 120);
      for (; i < end; i++) {
        var c = CH[i]; if (skip(c)) continue;
        if (c.hls) { var p = exact(c, t0); if (p) push(pool, c, p, 1); }
        else { var q = quick(C, c, t0); if (q && okProg(c, q, t0)) push(pool, c, q, 0); }
      }
      if (i < CH.length) return setTimeout(pass1, 0);
      pool.sort(function (a, b) { return a.pr - b.pr || a.start - b.start || (+a.c.n || 0) - (+b.c.n || 0); });
      pass2();
    }
    // confirm rotation-channel picks against the full schedule (a special or weekly block may replace the loop)
    function pass2() {
      var n = 0;
      while (k < pool.length && out.length < MAXN && n < 4) {
        var x = pool[k++];
        if (!x.ok) { n++; var p = exact(x.c, t0); if (!p) continue; var y = []; push(y, x.c, p, 1); x = y[0]; }
        var key = x.t.toLowerCase(); if (seen[key]) continue; seen[key] = 1;
        out.push(x);
      }
      if (k < pool.length && out.length < MAXN) return setTimeout(pass2, 0);
      out.sort(function (a, b) { return a.start - b.start || a.pr - b.pr || (+a.c.n || 0) - (+b.c.n || 0); });
      done(out);
    }
    pass1();
  }
  function cardHTML(it, k) {
    var c = it.c, img = thumb(it.vid), on = hasRem(c.id, it.start);
    var sp = it.t.indexOf(" - "), title = sp > 0 ? it.t.slice(0, sp) : it.t, ep = sp > 0 ? it.t.slice(sp + 3) : "";
    var art = img ? '<img class="th" loading="lazy" decoding="async" alt="" src="' + esc(img) + '" onerror="this.style.visibility=\'hidden\'"><div class="shade"></div><div class="cx-snch">' + esc(c.name) + "</div>"
      : '<div class="cx-snbig">' + esc(c.name) + "<small>" + esc(c.call || "") + "</small></div>";
    var lab = title + (ep ? ", " + ep : "") + ", starts " + inMin(it.start) + " at " + hm(it.start) + " on channel " + c.n + " " + c.name + ". Select to watch the channel now.";
    return '<div class="cx-sn" data-k="' + k + '"><button type="button" class="card f cx-snc" data-cxk="' + k + '" aria-label="' + esc(lab) + '"><div class="art">' + art +
      '<div class="ctop"><span class="pill ice">' + esc(inMin(it.start).toUpperCase()) + "</span>" + (it.ov ? '<span class="pill gold">SPECIAL</span>' : "") + '</div><span class="cnum">' + esc(c.n) + "</span></div>" +
      '<div class="ct">' + esc(title) + '</div><div class="cs">' + esc(hm(it.start) + " \u00b7 " + (ep || c.name)) + "</div></button>" +
      '<button type="button" class="cx-snb f' + (on ? " on" : "") + '" data-cxr="' + k + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + esc((on ? "Cancel reminder for " : "Remind me when it starts: ") + title) + '">' + BELL + (on ? "Reminder set" : "Remind me") + "</button></div>";
  }
  function rowHTML(L) {
    return '<h2>Starting Soon <small>next hour on every channel</small></h2><div class="rail">' + L.map(cardHTML).join("") + "</div>";
  }
  function homeOn() { var h = $("#home"); return !!(h && !h.hidden && W.CABLE && W.CABLE.S && W.CABLE.S.mode === "home"); }
  function focusIn(el) { var f = D.querySelector("#home .focus"); return !!(f && el.contains(f)); }
  function place(row) {
    var hr = $("#hrows"); if (!hr) return;
    var after = null, ch = hr.children;
    for (var i = 0; i < ch.length; i++) if (ch[i] !== row && /(^|\s)row(\s|$)/.test(ch[i].className)) { after = ch[i]; break; }
    if (!after) return;
    if (row.parentNode !== hr || row.previousElementSibling !== after) hr.insertBefore(row, after.nextSibling);
  }
  function renameOld() {
    var L = D.querySelectorAll("#hrows > .row:not(#cx-soon) > h2");
    for (var i = 0; i < L.length; i++) {
      var h = L[i], tn = h.firstChild;
      if (tn && tn.nodeType === 3 && /^Starting Soon\s*$/.test(tn.nodeValue)) tn.nodeValue = "Premieres & Live Events ";
    }
  }
  function render(force) {
    var hr = $("#hrows"); if (!hr || !homeOn()) return;
    renameOld();
    var row = $("#cx-soon");
    if (!S.list || !S.list.length) { if (row) row.parentNode.removeChild(row); return; }
    if (!row) { row = D.createElement("div"); row.className = "row cx-soonrow"; row.id = "cx-soon"; row.setAttribute("role", "region"); row.setAttribute("aria-label", "Starting soon"); force = true; }
    if (force || row.__at !== S.at) {
      if (row.parentNode && focusIn(row)) { place(row); return; } // don't yank the rail out from under the remote
      var sl = row.querySelector(".rail"), sx = sl ? sl.scrollLeft : 0;
      row.innerHTML = rowHTML(S.list); row.__at = S.at;
      var nl = row.querySelector(".rail"); if (nl && sx) nl.scrollLeft = sx;
    }
    place(row);
  }
  function refresh(force) {
    if (S.busy) return;
    if (!force && S.list && now() - S.at < 60) return render(false);
    S.busy = 1;
    gather(function (L) {
      S.busy = 0;
      if (L) { S.list = L; S.at = now(); }
      render(true);
    });
  }
  function onHomeClick(ev) {
    var b = ev.target.closest && ev.target.closest("[data-cxk],[data-cxr]"); if (!b || !S.list) return;
    var k = +(b.getAttribute("data-cxk") || b.getAttribute("data-cxr")), it = S.list[k]; if (!it) return;
    ev.stopPropagation();
    if (b.hasAttribute("data-cxr")) {
      var on = toggleRem(it);
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false");
      b.innerHTML = BELL + (on ? "Reminder set" : "Remind me");
      b.setAttribute("aria-label", (on ? "Cancel reminder for " : "Remind me when it starts: ") + it.t);
      return;
    }
    var C = W.CABLE; if (!C) return;
    try { if (C.isLocked && C.isLocked(it.c)) return toast("That channel is locked"); } catch (e) {}
    var cur = C.CH[C.S.ch];
    if (!cur || cur.id !== it.c.id) C.tune(it.c.idx);
    C.goLive();
  }
  function init() {
    if (!ready()) return setTimeout(init, 700);
    hookChips();
    var home = $("#home"), hr = $("#hrows");
    if (home) home.addEventListener("click", onHomeClick, true);
    if (hr && W.MutationObserver) {
      var pend = 0;
      new MutationObserver(function () {
        if (pend) return; pend = 1;
        setTimeout(function () { pend = 0; if (homeOn() && hr.querySelector(".row") && !$("#cx-soon")) refresh(false); else renameOld(); }, 30);
      }).observe(hr, { childList: true });
    }
    if (home && W.MutationObserver) new MutationObserver(function () { if (!home.hidden) refresh(false); }).observe(home, { attributes: true, attributeFilter: ["hidden"] });
    setInterval(function () { if (homeOn()) refresh(false); }, 30000);
    if (homeOn()) refresh(true);
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", init); else init();
  W.CABLE_GPLUS = { soon: function () { return S.list; }, refresh: function () { refresh(true); }, restoreChip: restore };
})(window, document);
