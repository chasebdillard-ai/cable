/* Cable "Easier to See & Use" (2026-12-15). Loaded right after ext.js, before app.js, so the look is set before the first paint.
   Settings rows (per profile; key cable_a11y is in profiles.js' snapshot list):
     Text size (Normal / Large / Extra large) - scales the whole UI by scaling the root font size (the UI is rem-based)
     High contrast (Off / On)                 - stronger text + borders, thick yellow focus ring
     Caption size (Small / Medium / Large / Extra large) and Caption background (None / See-through / Solid)
                                              - HLS + hls.js captions via video::cue; YouTube captions via the player's fontSize option
     Reduce motion (Follow device / On)       - device setting is honored by default
   Screen-reader pass: labels unlabeled icon buttons, hides decorative SVGs, adds a polite live region for toasts and channel changes.
   Plain ES5. Never touches playback. */
(function (W, D) {
  "use strict";
  if (!W.CX || W.CABLE_A11Y) return;
  var CX = W.CX, KEY = "cable_a11y", H = D.documentElement;
  var DEF = { ts: 0, hc: 0, cs: 1, cb: 1, rm: 0 };
  var TS = [1, 1.15, 1.3], TSL = ["Normal", "Large", "Extra large"];
  var CSL = ["Small", "Medium", "Large", "Extra large"], YTFS = [-1, 0, 1, 2];
  var CBL = ["None (outlined text)", "See-through", "Solid black"];
  var st = load();

  function load() {
    var o = CX.read(KEY, {}) || {}, k;
    if (typeof o !== "object") o = {};
    for (k in DEF) if (typeof o[k] !== "number" || isNaN(o[k])) o[k] = DEF[k];
    o.ts = Math.max(0, Math.min(2, o.ts | 0)); o.cs = Math.max(0, Math.min(3, o.cs | 0)); o.cb = Math.max(0, Math.min(2, o.cb | 0));
    o.hc = o.hc ? 1 : 0; o.rm = o.rm ? 1 : 0;
    return o;
  }
  function save() { CX.write(KEY, st); }
  function cls(name, on) { if (on) H.classList.add(name); else H.classList.remove(name); }

  /* ---------- text size: scale the root font size the stylesheet picked for this screen ---------- */
  var tsBusy = 0;
  function applyTS(kick) {
    if (tsBusy) return; tsBusy = 1;
    try {
      var before = H.style.fontSize;
      H.style.removeProperty("font-size");
      if (st.ts) {
        var base = parseFloat(W.getComputedStyle(H).fontSize) || 16;
        H.style.fontSize = (base * TS[st.ts]).toFixed(2) + "px";
      }
      cls("cx-ts", !!st.ts); cls("cx-ts2", st.ts === 2);
      if (kick && before !== H.style.fontSize) {
        // let the app re-measure (guide row height, home rails); its resize handler does that
        setTimeout(function () { tsBusy = 2; try { W.dispatchEvent(new Event("resize")); } catch (e) { try { var ev = D.createEvent("UIEvents"); ev.initUIEvent("resize", true, false, W, 0); W.dispatchEvent(ev); } catch (x) {} } tsBusy = 0; }, 0);
        return;
      }
    } catch (e) {}
    tsBusy = 0;
  }
  W.addEventListener("resize", function () { if (tsBusy === 2) return; if (st.ts) applyTS(false); });
  W.addEventListener("orientationchange", function () { setTimeout(function () { if (st.ts) applyTS(true); }, 250); });
  // app.js adds html.tv / html.lite (which change the base size) after we run: re-measure when the page's own classes change
  var hk = "";
  function hostKey() { return String(H.className || "").split(/\s+/).filter(function (c) { return c && c.indexOf("cx-") !== 0; }).sort().join(" "); }
  try { new MutationObserver(function () { var k = hostKey(); if (k !== hk) { hk = k; if (st.ts) applyTS(true); } }).observe(H, { attributes: true, attributeFilter: ["class", "data-theme"] }); hk = hostKey(); } catch (e) {}
  W.addEventListener("load", function () { if (st.ts) applyTS(true); });

  /* ---------- top nav at Large / Extra large: drop the clock, then the labels, instead of spilling off screen ---------- */
  function navOver(n) {
    var it = n.querySelector(".nv-items"), L = n.querySelectorAll(".nv"), r = n.getBoundingClientRect(), mx = 0, i;
    if (it && it.scrollWidth > it.clientWidth + 2) return true;
    for (i = 0; i < L.length; i++) mx = Math.max(mx, L[i].getBoundingClientRect().right);
    var ck = n.querySelector(".nv-clock"), cr = ck && ck.offsetWidth ? ck.getBoundingClientRect() : null;
    if (cr && mx > cr.left + 1) return true;
    return mx > Math.min(r.right, W.innerWidth) + 1;
  }
  function fitNav() {
    var n = D.getElementById("nav");
    if (!n || n.hidden || !n.offsetWidth) return;
    cls("cx-nt1", false); cls("cx-nt2", false);
    if (!st.ts) return;
    try { if (navOver(n)) { cls("cx-nt1", true); if (navOver(n)) cls("cx-nt2", true); } } catch (e) {}
  }
  W.addEventListener("resize", function () { setTimeout(fitNav, 60); });

  function applyAll(kick) {
    cls("cx-hc", !!st.hc);
    cls("cx-rm", !!st.rm);
    for (var i = 0; i < 4; i++) cls("cx-cs" + i, st.cs === i);
    for (var j = 0; j < 3; j++) cls("cx-cb" + j, st.cb === j);
    applyTS(kick);
    setTimeout(fitNav, 80);
    yt.k = null; ytTick();
  }

  /* ---------- YouTube captions size (the iframe can't be styled; the player has a fontSize option) ---------- */
  var yt = { k: null, n: 0 };
  function ytTick() {
    try {
      var C = W.CABLE; if (!C || !C.S || !C.S.cc || !C.YTP) return;
      var p = C.YTP(); if (!p || typeof p.setOption !== "function") return;
      var vid = ""; try { vid = (p.getVideoData && p.getVideoData() || {}).video_id || ""; } catch (e) {}
      var k = vid + "|" + st.cs;
      if (yt.p === p && yt.k === k && yt.n >= 2) return;
      if (yt.p !== p || yt.k !== k) { yt.p = p; yt.k = k; yt.n = 0; }
      if (st.cs === 1 && yt.n === 0 && !yt.touched) { yt.n = 2; return; } // default size: leave YouTube alone
      yt.touched = 1; yt.n++;
      try { p.setOption("captions", "fontSize", YTFS[st.cs]); } catch (e) {}
    } catch (e) {}
  }
  setInterval(ytTick, 3000);

  /* ---------- settings rows ---------- */
  function setRow(key, fn) { CX.act(key, function (dir) { fn(dir || 1); save(); applyAll(key === "a11yts"); CX.settingsRe(key); }); }
  function cyc(v, n, dir) { return (v + (dir < 0 ? -1 : 1) + n) % n; }
  CX.row(function () {
    return [
      ["a11yts", "Text size", TSL[st.ts]],
      ["a11yhc", "High contrast", st.hc ? "On" : "Off"],
      ["a11ycs", "Caption size", CSL[st.cs]],
      ["a11ycb", "Caption background", CBL[st.cb]],
      ["a11yrm", "Reduce motion", st.rm ? "On" : "Follow device"]
    ];
  });
  setRow("a11yts", function (d) { st.ts = cyc(st.ts, 3, d); CX.toast("Text size: " + TSL[st.ts]); });
  setRow("a11yhc", function () { st.hc = st.hc ? 0 : 1; CX.toast("High contrast " + (st.hc ? "on" : "off")); });
  setRow("a11ycs", function (d) { st.cs = cyc(st.cs, 4, d); CX.toast("Caption size: " + CSL[st.cs] + capHint()); });
  setRow("a11ycb", function (d) { st.cb = cyc(st.cb, 3, d); CX.toast("Caption background: " + CBL[st.cb]); });
  setRow("a11yrm", function () { st.rm = st.rm ? 0 : 1; CX.toast(st.rm ? "Reduce motion on" : "Reduce motion follows your device"); });
  function capHint() { try { return W.CABLE && W.CABLE.S && !W.CABLE.S.cc ? " (turn on Closed captions to see it)" : ""; } catch (e) { return ""; } }

  /* ---------- screen reader pass ---------- */
  var ICON = { "i-home": "Home", "i-live": "Live TV", "i-guide": "Guide", "i-od": "On Demand", "i-mine": "Favorite", "i-search": "Search", "i-set": "Settings",
    "i-play": "Play", "i-rec": "Record", "i-bell": "Reminder", "i-back": "Back", "i-info": "Details", "i-cc": "Closed captions", "i-list": "Channel list",
    "i-last": "Last channel", "i-restart": "Start over", "i-mv": "Multiview", "i-moon": "Sleep timer", "i-lock": "Locked", "i-phone": "Phone remote",
    "i-mic": "Voice remote", "i-fs": "Full screen", "i-plus": "Add", "i-eye": "Show", "i-airplay": "AirPlay", "i-cast": "Cast", "i-pip": "Picture in Picture",
    "i-ticker": "Ticker", "i-headphone": "Background audio", "i-ambi": "Ambilight", "i-mixer": "Mixer", "i-game": "Gaming", "i-cloud": "Sync", "i-zoom": "Zoom" };
  var GLYPH = { "\u2039": "Previous", "\u203a": "Next", "\u25c0": "Back", "\u25b6": "Forward", "\u2715": "Close", "\u00d7": "Close", "\u2716": "Close",
    "\u232b": "Delete", "\u25b2": "Up", "\u25bc": "Down", "\u2630": "Menu", "\u22ee": "More", "\u2026": "More", "\u2190": "Back", "\u2192": "Next",
    "\u23f0": "Reminder", "\u2605": "Favorite", "\u2606": "Favorite" };
  function setA(el, k, v) { if (el.getAttribute(k) !== v) el.setAttribute(k, v); }
  function nameOf(b) {
    var u = b.querySelector("use"), h = u && (u.getAttribute("href") || u.getAttribute("xlink:href") || "");
    if (h && ICON[h.slice(1)]) return ICON[h.slice(1)];
    var t = (b.textContent || "").replace(/\s+/g, "");
    if (t && GLYPH[t]) return GLYPH[t];
    var d = b.getAttribute("data-r") || b.getAttribute("data-b") || b.getAttribute("data-v") || b.getAttribute("data-a") || b.getAttribute("data-h") || "";
    if (d) return d.charAt(0).toUpperCase() + d.slice(1).replace(/[-_]/g, " ");
    return "";
  }
  function scan() {
    scan.t = 0;
    var i, L = D.querySelectorAll("button:not([aria-label]):not([data-cxa])");
    for (i = 0; i < L.length; i++) {
      var b = L[i], txt = (b.textContent || "").replace(/\s+/g, "");
      b.setAttribute("data-cxa", "1");
      if (b.getAttribute("title")) continue;
      if (!txt || txt.length <= 2 && !/[A-Za-z0-9]/.test(txt)) { var n = nameOf(b); if (n) b.setAttribute("aria-label", n); }
    }
    L = D.querySelectorAll("button svg:not([aria-hidden]), .card svg:not([aria-hidden]), .g-cell svg:not([aria-hidden])");
    for (i = 0; i < L.length; i++) { L[i].setAttribute("aria-hidden", "true"); L[i].setAttribute("focusable", "false"); }
    L = D.querySelectorAll("img:not([alt])");
    for (i = 0; i < L.length; i++) L[i].setAttribute("alt", "");
    L = D.querySelectorAll("#gchips .chip");
    for (i = 0; i < L.length; i++) setA(L[i], "aria-pressed", L[i].classList.contains("on") ? "true" : "false");
  }
  function soon() { if (!scan.t) scan.t = setTimeout(scan, 400); }
  function staticPass() {
    var M = [["#toast", "role", "status"], ["#toast", "aria-live", "polite"], ["#toast", "aria-atomic", "true"],
      ["#banner", "role", "region"], ["#banner", "aria-label", "Now playing"],
      ["#mini", "role", "region"], ["#mini", "aria-label", "Channel list"],
      ["#home", "aria-label", "Home"], ["#guide", "role", "region"], ["#guide", "aria-label", "TV guide"],
      ["#od", "role", "region"], ["#od", "aria-label", "On Demand"], ["#mine", "aria-label", "My Stuff"], ["#search", "aria-label", "Search"],
      ["#settings", "aria-label", "Settings"], ["#gchips", "role", "toolbar"], ["#gchips", "aria-label", "Filter channels by genre"],
      ["#remote", "role", "toolbar"], ["#remote", "aria-label", "Live TV controls"], ["#vodbar", "role", "toolbar"], ["#vodbar", "aria-label", "Playback controls"],
      ["#details", "aria-label", "Program details"], ["#dlg", "aria-label", "Dialog"]];
    M.forEach(function (m) { var el = D.querySelector(m[0]); if (el && !el.getAttribute(m[1])) el.setAttribute(m[1], m[2]); });
    var nc = D.querySelector(".nv-clock"); if (nc) nc.setAttribute("aria-hidden", "true");
    var NV = D.querySelectorAll("#nav .nv"), q;
    for (q = 0; q < NV.length; q++) if (!NV[q].getAttribute("aria-label")) { var tx = (NV[q].textContent || "").replace(/\s+/g, " ").trim(); if (tx) NV[q].setAttribute("aria-label", tx); }
    var nvEl = D.getElementById("nav");
    if (nvEl) try { new MutationObserver(function () { setTimeout(fitNav, 60); }).observe(nvEl, { attributes: true, attributeFilter: ["hidden"] }); } catch (e) {}
    setTimeout(fitNav, 300);
    if (!D.getElementById("cx-live")) {
      var lv = D.createElement("div"); lv.id = "cx-live"; lv.className = "cx-sr"; lv.setAttribute("aria-live", "polite"); lv.setAttribute("aria-atomic", "true");
      (D.body || H).appendChild(lv);
    }
    scan();
    try { new MutationObserver(soon).observe(D.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] }); } catch (e) {}
  }
  function say(msg) {
    var lv = D.getElementById("cx-live"); if (!lv || !msg) return;
    lv.textContent = ""; setTimeout(function () { lv.textContent = msg; }, 60);
  }
  // channel changes: "Channel 4, WGN America. Now: ..."
  var sayT = 0;
  CX.on("tune", function (idx, opt, CH) {
    try {
      if (opt && opt.quiet) return;
      var c = CH && CH[idx]; if (!c) return;
      clearTimeout(sayT);
      sayT = setTimeout(function () {
        var p = null; try { p = W.__cableProgAt ? W.__cableProgAt(c.id, Date.now() / 1000) : null; } catch (e) {}
        var t = p && p.t && p.t !== c.name ? ". Now: " + p.t : "";
        say("Channel " + c.n + ", " + c.name + t);
      }, 700);
    } catch (e) {}
  });
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", staticPass); else staticPass();

  applyAll(false);
  W.CABLE_A11Y = { get: function () { return JSON.parse(JSON.stringify(st)); }, say: say, apply: function () { st = load(); applyAll(true); } };
})(window, document);
