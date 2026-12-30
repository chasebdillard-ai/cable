/* Cable "Wizarding Week" (2026-12-26 to Sat 2027-01-02 11:59 PM ET = 1798952340000, Chase). Plain ES5, loaded (deferred) only
   while index.html's boot snippet found the week on (window.__wiz). Everything here acts only on the default look
   (no data-theme); a viewer on another theme keeps it untouched. At END the look switches itself off on open screens too,
   unless the viewer picked the "Wizarding Week" Cable+ theme (themes.js), which keeps it on after the week. The files stay;
   .github/workflows/retire-wizweek.yml only puts the app icons back to Marble on 2027-01-03.
   - The Sorting: the first time each profile opens Cable this week it is asked to pick a house (or let the Hat decide).
     The house tints focus rings, progress bars and accents app-wide. Settings > "Wizarding Week: House" changes it.
   - Lumos / Nox: Settings > "Wizarding Week: Light" (Nox = darker room mode: dimmer panels, no embers).
     House + light are kept per profile in localStorage cable_wiz {h:{pid:house}, n:{pid:1}}.
   - Spell-flick sparkles on D-pad moves / OK / taps and on channel changes; a map ink-reveal when the Guide or On Demand
     opens; drifting embers on phones/computers (never on TVs or Lite). prefers-reduced-motion turns the motion off. */
(function (W, D) {
  "use strict";
  var Z = W.__wiz; if (!Z || W.CABLE_WIZ) return;
  /* 2026-12-26: after END the look lives on as the "Wizarding Week" Cable+ member theme (themes.js id "wizarding", kept as
     localStorage cable_theme=wizarding with no data-theme attribute). themes.js calls CABLE_WIZ.enable()/off() when it is picked or left. */
  function picked() { if (Z.force) return true; try { return localStorage.getItem("cable_theme") === "wizarding"; } catch (e) { return false; } } /* Z.force: themes.js picker preview */
  function week() { return Date.now() < (Z.end || 1798952340000) || /[?&]wiz=1/.test(location.search); }
  var END = Z.end || 1798952340000, R = D.documentElement, LS = "cable_wiz";
  var HOUSES = [
    { k: "g", n: "Gryffindor", e: "\ud83e\udd81", c: "200,44,56", t: "Brave, daring, a little reckless" },
    { k: "s", n: "Slytherin", e: "\ud83d\udc0d", c: "38,150,98", t: "Ambitious, cunning, resourceful" },
    { k: "r", n: "Ravenclaw", e: "\ud83e\udd85", c: "62,108,214", t: "Clever, curious, original" },
    { k: "h", n: "Hufflepuff", e: "\ud83e\udda1", c: "226,170,36", t: "Loyal, patient, kind" }
  ];
  var TV = R.classList.contains("tv") || /SMART-TV|SmartTV|Tizen|Web0S|webOS|AFT[A-Z]|CrKey|BRAVIA|Android TV|GoogleTV|HbbTV|NetCast|Roku|Silk\/.*TV|Large Screen|Xbox|CableApp/i.test(navigator.userAgent) || /[?&]tv=1/.test(location.search);
  var RM = false; try { RM = !!(W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
  function on() { return R.classList.contains("hpw"); }
  function dflt() { return on() && !R.hasAttribute("data-theme"); }
  function rd() { try { return JSON.parse(localStorage.getItem(LS) || "{}") || {}; } catch (e) { return {}; } }
  function wr(o) { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {} }
  function pid() { try { var P = W.CABLE_PROFILES; if (P && P.cur) return P.cur().id; var s = JSON.parse(localStorage.getItem("cable_profiles") || "null"); return (s && s.act) || "p1"; } catch (e) { return "p1"; } }
  function hOf(k) { for (var i = 0; i < HOUSES.length; i++) if (HOUSES[i].k === k) return HOUSES[i]; return null; }
  function house() { var o = rd(); return (o.h && o.h[pid()]) || ""; }
  function setHouse(k) {
    var o = rd(); o.h = o.h || {}; o.h[pid()] = k; wr(o);
    HOUSES.forEach(function (h) { R.classList.remove("wz-" + h.k); });
    if (hOf(k)) R.classList.add("wz-" + k);
    rowsRe("wizhouse");
  }
  function nox() { var o = rd(); return !!(o.n && o.n[pid()]); }
  function setNox(b) { var o = rd(); o.n = o.n || {}; if (b) o.n[pid()] = 1; else delete o.n[pid()]; wr(o); R.classList.toggle("wz-nox", !!b); amb(); rowsRe("wiznox"); }
  function toast(m, ms) { try { if (W.CX) return W.CX.toast(m, ms || 3200); } catch (e) {} }
  function rowsRe(k) { try { if (W.CX && W.CX.settingsRe) W.CX.settingsRe(k); } catch (e) {} }

  /* ---------- end of the week: switch off live (also on screens left open) ---------- */
  function off() {
    ["hpw", "wz-nox"].concat(HOUSES.map(function (h) { return "wz-" + h.k; })).forEach(function (c) { R.classList.remove(c); });
    var l = D.getElementById("wz-css"); if (l && l.parentNode) l.parentNode.removeChild(l);
    ["wz-amb", "wz-ink", "wz-flash"].forEach(function (id) { var e = D.getElementById(id); if (e && e.parentNode) e.parentNode.removeChild(e); });
    icons(false);
  }
  function enable() {
    if (!R.classList.contains("hpw")) { R.classList.add("hpw"); var hk = house(); if (hOf(hk)) R.classList.add("wz-" + hk); if (nox()) R.classList.add("wz-nox"); }
    if (!D.getElementById("wz-css")) { var l = D.createElement("link"); l.id = "wz-css"; l.rel = "stylesheet"; l.href = Z.c; D.head.appendChild(l); }
    icons(true); amb(); maybeSort();
  }
  var left = END - Date.now(); if (left > 0 && left < 2147483647) setTimeout(function () { if (!picked()) off(); }, left + 500);

  /* ---------- favicon / touch icon ---------- */
  var ICO = [];
  function icons(o) {
    var L = D.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"]');
    for (var i = 0; i < L.length; i++) {
      var l = L[i];
      if (o) { if (!l.getAttribute("data-wz0")) l.setAttribute("data-wz0", l.getAttribute("href") || ""); var big = /apple|180|192|512/.test(l.getAttribute("sizes") + l.rel + l.href); l.href = "wiz/" + (/apple/.test(l.rel) ? "icon-180.png" : big ? "icon-192.png" : "favicon-32.png"); }
      else if (l.getAttribute("data-wz0") != null) l.href = l.getAttribute("data-wz0");
    }
  }

  /* ---------- sparkles ---------- */
  var lastSp = 0;
  function burst(x, y, n, spread, stars) {
    if (RM || !dflt()) return;
    var b = D.body; if (!b) return;
    for (var i = 0; i < n; i++) {
      var s = D.createElement("i"), a = Math.random() * Math.PI * 2, d = spread * (0.45 + Math.random() * 0.7);
      s.className = "wz-sp" + (stars && i % 3 === 0 ? " st" : "");
      s.style.left = x + "px"; s.style.top = y + "px";
      s.style.setProperty("--dx", (Math.cos(a) * d).toFixed(1) + "px"); s.style.setProperty("--dy", (Math.sin(a) * d - spread * 0.25).toFixed(1) + "px");
      s.style.animationDelay = (Math.random() * 0.08).toFixed(2) + "s";
      b.appendChild(s);
      (function (s) { setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 800); })(s);
    }
  }
  function focused() {
    var a = D.activeElement;
    if (a && a !== D.body && a !== R && a.getBoundingClientRect) { var r = a.getBoundingClientRect(); if (r.width > 4 && r.height > 4) return a; }
    var c = D.querySelectorAll(".cx-on,.focus,.g-cell.sel");
    for (var i = c.length - 1; i >= 0; i--) { var q = c[i].getBoundingClientRect(); if (q.width > 4 && q.height > 4 && q.bottom > 0 && q.top < innerHeight) return c[i]; }
    return null;
  }
  function sparkleFocus(big) {
    var t = Date.now(); if (!big && t - lastSp < 110) return; lastSp = t;
    setTimeout(function () {
      var el = focused(); if (!el) return;
      var r = el.getBoundingClientRect(), n = big ? (TV ? 7 : 12) : (TV ? 3 : 6);
      // sparks along the edge nearest the travel direction feel like a wand flick; centre on OK
      burst(r.left + r.width * (big ? 0.5 : 0.15 + Math.random() * 0.7), r.top + (big ? r.height / 2 : (Math.random() < .5 ? 2 : r.height - 2)), n, big ? Math.min(90, r.width * .6) : 34, big);
    }, 40);
  }
  W.addEventListener("keydown", function (ev) {
    if (!dflt()) return;
    var k = ev.key, c = ev.keyCode;
    if (/^Arrow/.test(k || "") || (c >= 37 && c <= 40)) sparkleFocus(false);
    else if (k === "Enter" || c === 13 || c === 23) sparkleFocus(true);
  }, false);
  if (!TV) D.addEventListener("click", function (ev) {
    if (!dflt() || !ev.target || !ev.target.closest) return;
    if (ev.target.closest("button,a,.card,.li,.g-cell,.nv,[role=button]")) burst(ev.clientX, ev.clientY, 8, 46, true);
  }, true);

  /* ---------- channel change: a flick of light ---------- */
  var flash = null;
  function chFlash() {
    if (RM || !dflt()) return;
    if (!flash) { flash = D.createElement("div"); flash.id = "wz-flash"; D.body.appendChild(flash); }
    flash.classList.remove("go"); void flash.offsetWidth; flash.classList.add("go");
    var bn = D.querySelector("#banner:not([hidden]) .bn-num") || D.querySelector("#banner:not([hidden])");
    if (bn) { var r = bn.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, TV ? 6 : 12, 70, true); }
  }

  /* ---------- map ink-reveal for Guide / On Demand ---------- */
  var ink = null, inkT = 0;
  function inkReveal(label) {
    if (RM || !dflt()) return;
    if (!ink) { ink = D.createElement("div"); ink.id = "wz-ink"; ink.setAttribute("aria-hidden", "true"); ink.innerHTML = '<div class="h"></div><div class="t"></div>'; D.body.appendChild(ink); }
    ink.lastChild.textContent = label;
    ink.classList.remove("go"); void ink.offsetWidth; ink.classList.add("go");
    clearTimeout(inkT); inkT = setTimeout(function () { ink.classList.remove("go"); }, 1000);
  }

  /* ---------- drifting embers (not on TVs / Lite / Nox / reduced motion / while watching full screen) ---------- */
  var ambEl = null;
  function amb() {
    var want = dflt() && !TV && !RM && !R.classList.contains("lite") && !nox() && mode !== "tv";
    if (!want) { if (ambEl) ambEl.style.display = "none"; return; }
    if (!ambEl) {
      ambEl = D.createElement("div"); ambEl.id = "wz-amb"; ambEl.setAttribute("aria-hidden", "true");
      var h = "";
      for (var i = 0; i < 14; i++) {
        var dur = 11 + Math.random() * 9;
        h += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;animation-duration:' + dur.toFixed(1) + 's;animation-delay:-' + (Math.random() * dur).toFixed(1) + 's;--dx:' + ((Math.random() - .5) * 14).toFixed(1) + 'vw;transform:scale(' + (0.5 + Math.random() * .8).toFixed(2) + ')"></i>';
      }
      ambEl.innerHTML = h; D.body.appendChild(ambEl);
    }
    ambEl.style.display = "";
  }

  /* ---------- watch the screen mode (#tv[data-mode]) and the banner's channel number ---------- */
  var mode = "";
  function watch() {
    var tv = D.getElementById("tv");
    if (tv && W.MutationObserver) {
      mode = tv.getAttribute("data-mode") || "";
      new MutationObserver(function () {
        var m = tv.getAttribute("data-mode") || "";
        if (m === mode) return;
        var was = mode; mode = m;
        if (m === "guide" && was !== "guide") inkReveal("THE GUIDE");
        else if (m === "od" && was !== "od") inkReveal("ON DEMAND");
        amb();
      }).observe(tv, { attributes: true, attributeFilter: ["data-mode"] });
    }
    var num = D.querySelector("#banner .bn-num"), lastN = num ? num.textContent : "";
    if (num && W.MutationObserver) new MutationObserver(function () {
      var v = num.textContent; if (v && v !== lastN) { lastN = v; chFlash(); }
    }).observe(num, { childList: true, characterData: true, subtree: true });
  }

  /* ---------- the Sorting ---------- */
  var sortM = null;
  function openSort(fromSettings) {
    if (!W.CX || sortM || !dflt()) return;
    var cur = house(), esc = W.CX.esc;
    var html = '<div class="wz-k">Wizarding Week \u00b7 until Jan 2</div><div class="wz-hat" aria-hidden="true">\ud83c\udfa9</div><div class="cx-h">' + (cur && hOf(cur) ? "Change your house" : "The Sorting") + '</div>' +
      '<div class="wz-s">Pick your house and Cable lights up in its colours for the week, on every screen of this profile. Or let the Hat decide.</div><div class="wz-hs">' +
      HOUSES.map(function (h) { return '<button type="button" class="cx-f wz-hb' + (h.k === cur ? " cur cx-auto" : "") + '" data-h="' + h.k + '" style="--c:' + h.c + '"><span class="e" aria-hidden="true">' + h.e + '</span><b>' + esc(h.n) + '</b><small>' + esc(h.t) + '</small></button>'; }).join("") +
      '</div><div class="wz-pick" aria-live="polite"></div><div class="wz-row"><button type="button" class="cx-f wz-b' + (cur ? "" : " cx-auto") + '" data-h="?">\ud83c\udfa9 Let the Hat decide</button>' +
      '<button type="button" class="cx-f wz-b" data-h="-">' + (fromSettings ? "Close" : "Not now") + '</button></div>';
    sortM = W.CX.modal({ cls: "wz-sort", label: "The Sorting", html: html, onClose: function () { sortM = null; } });
    sortM.box.addEventListener("click", function (ev) {
      var b = ev.target.closest && ev.target.closest("[data-h]"); if (!b || sortM.root.classList.contains("wz-dec")) return;
      var k = b.getAttribute("data-h");
      if (k === "-") { if (!house()) { var o = rd(); o.h = o.h || {}; o.h[pid()] = "u"; wr(o); toast("You can be sorted any time in Settings."); } sortM.close(); return; }
      if (k === "?") {   // the Hat thinks for a moment
        var pick = HOUSES[Math.floor(Math.random() * 4)];
        sortM.root.classList.add("wz-dec");
        var p = sortM.box.querySelector(".wz-pick"); p.textContent = "Hmm\u2026 difficult. Very difficult\u2026";
        setTimeout(function () { if (!sortM) return; p.textContent = pick.e + " " + pick.n.toUpperCase() + "!"; choose(pick, true); }, 1500);
        return;
      }
      choose(hOf(k), false);
    });
    function choose(h, hat) {
      if (!h) return;
      setHouse(h.k);
      var r = sortM.box.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, TV ? 10 : 22, 160, true);
      setTimeout(function () { if (sortM) sortM.close(); toast(h.e + " Welcome to " + h.n + "!", 3200); }, hat ? 1300 : 450);
    }
  }
  function maybeSort() {
    if (!dflt() || house()) return;
    var t = 0, iv = setInterval(function () {
      if (++t > 120 || !dflt() || house()) { clearInterval(iv); return; }
      var C = W.CABLE, busy = D.getElementById("cbi") || (W.CX && W.CX.top && W.CX.top()) || (W.CABLE_GATE && W.CABLE_GATE.locked) || (W.CABLE_THEME && W.CABLE_THEME.isOpen && W.CABLE_THEME.isOpen());
      if (C && C.S && C.S.started && !busy) { clearInterval(iv); setTimeout(function () { if (!house() && dflt() && !(W.CX.top && W.CX.top())) openSort(false); }, 900); }
    }, 500);
  }

  /* ---------- Settings rows ---------- */
  if (W.CX) {
    W.CX.row(function () {
      if (!dflt()) return null;
      var h = hOf(house());
      return [["wizhouse", "Wizarding Week: House", h ? h.e + " " + h.n : "Not sorted yet"], ["wiznox", "Wizarding Week: Light", nox() ? "Nox (dim)" : "Lumos"]];
    });
    W.CX.act("wizhouse", function () { openSort(true); });
    W.CX.act("wiznox", function () { setNox(!nox()); toast(nox() ? "Nox \u2014 lights down" : "Lumos \u2014 lights up", 2000); });
  }

  W.CABLE_WIZ = { on: on, end: END, week: week, picked: picked, enable: enable, houses: HOUSES, house: house, setHouse: setHouse, nox: nox, setNox: setNox, sort: openSort, burst: burst, ink: inkReveal, off: off };
  function label() { if (!week()) return; try { var T = W.CABLE_THEME && W.CABLE_THEME.THEMES; if (T && T[0] && T[0].id === "modern" && !/Wizarding/.test(T[0].label)) { T[0].label = "Wizarding Week (Cable default)"; T[0].desc = "Cable's default look this week: a moody wizarding night in your house colours. Back to Cable Marble after Jan 2."; } } catch (e) {} }
  function init() { watch(); if (!week() && !picked()) { off(); return; } icons(true); label(); setTimeout(label, 1500); amb(); maybeSort(); }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", init); else init();
})(window, document);
