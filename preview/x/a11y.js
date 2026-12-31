/* Cable Prism "Easier to See & Use" (2026-12-31). Native port of the old app's a11y.js settings, same key and format:
   localStorage "cable_a11y" = {ts, hc, cs, cb, rm} (per profile: Prism snapshots it with the other profile keys).
     Text size (Normal / Large / Extra large = 1 / 1.15 / 1.3): Prism is laid out in px, so the screens (pages,
       dialogs, banners and the player controls; the top bar and tab bar keep their size so they never spill) are zoomed instead
       of the root font; a browser without CSS zoom keeps Normal.
     High contrast: secondary text at full strength, stronger lines/borders, thick yellow focus ring, solid dialog backgrounds.
     Caption size + Caption background: styles the player's captions (video::cue) when a stream carries them.
     Reduce motion: Follow device (default; Prism already honors prefers-reduced-motion) / On (stops animations, transitions,
       hero auto-advance motion, the radio meter).
   Screen readers: toasts are announced through a polite live region. Settings section "Accessibility". */
(function () {
  var W = window, D = document, H = D.documentElement, X = W.P5; if (!X) return;
  var KEY = "cable_a11y", DEF = { ts: 0, hc: 0, cs: 1, cb: 1, rm: 0 };
  var TS = [1, 1.15, 1.3], TSL = ["Normal", "Large", "Extra large"], CSL = ["Small", "Medium", "Large", "Extra large"], CBL = ["None (outlined text)", "See-through", "Solid black"];
  function load() {
    var o = X.jget(KEY, {}) || {}, k; if (typeof o !== "object") o = {};
    for (k in DEF) if (typeof o[k] !== "number" || isNaN(o[k])) o[k] = DEF[k];
    o.ts = Math.max(0, Math.min(2, o.ts | 0)); o.cs = Math.max(0, Math.min(3, o.cs | 0)); o.cb = Math.max(0, Math.min(2, o.cb | 0)); o.hc = o.hc ? 1 : 0; o.rm = o.rm ? 1 : 0;
    return o;
  }
  var st = load();
  function cls(n, on) { H.classList.toggle(n, !!on); }
  function apply() {
    cls("a5-hc", st.hc); cls("a5-rm", st.rm);
    cls("a5-ts1", st.ts === 1); cls("a5-ts2", st.ts === 2); H.style.setProperty("--a5-z", TS[st.ts]);
    /* px-* are x/player.js's caption classes (more specific .player rules): keep them in step so a change here shows at once */
    for (var i = 0; i < 4; i++) { cls("a5-cs" + i, st.cs === i); cls("px-cs" + i, st.cs === i); }
    for (var j = 0; j < 3; j++) { cls("a5-cb" + j, st.cb === j); cls("px-cb" + j, st.cb === j); }
    try { W.dispatchEvent(new Event("resize")); } catch (e) {}
  }
  apply();
  function save() { X.jset(KEY, st); apply(); X.renderSettings && X.renderSettings(); }
  function cyc(v, n) { return (v + 1) % n; }
  /* polite live region for toasts */
  var live = D.createElement("div"); live.className = "a5-sr"; live.setAttribute("aria-live", "polite"); live.setAttribute("role", "status"); D.body.appendChild(live);
  try { new MutationObserver(function (ms) { ms.forEach(function (m) { [].forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1 && n.classList.contains("toast")) { live.textContent = ""; setTimeout(function () { live.textContent = n.textContent; }, 30); } }); }); }).observe(D.body, { childList: true }); } catch (e) {}
  X.settings.push({ id: "a11y", title: "Accessibility", order: 20, rows: function () {
    return [
      { id: "set-a11yts", label: "Text size", value: TSL[st.ts], act: function () { st.ts = cyc(st.ts, 3); save(); X.toast("Text size: " + TSL[st.ts]); } },
      { id: "set-a11yhc", label: "High contrast", value: st.hc ? "On" : "Off", act: function () { st.hc = st.hc ? 0 : 1; save(); X.toast("High contrast " + (st.hc ? "on" : "off")); } },
      { id: "set-a11ycs", label: "Caption size", value: CSL[st.cs], act: function () { st.cs = cyc(st.cs, 4); save(); X.toast("Caption size: " + CSL[st.cs]); } },
      { id: "set-a11ycb", label: "Caption background", value: CBL[st.cb], act: function () { st.cb = cyc(st.cb, 3); save(); X.toast("Caption background: " + CBL[st.cb]); } },
      { id: "set-a11yrm", label: "Reduce motion", value: st.rm ? "On" : "Follow device", act: function () { st.rm = st.rm ? 0 : 1; save(); X.toast(st.rm ? "Reduce motion on" : "Reduce motion follows your device"); } }
    ];
  } });
  /* keep the focused Settings row in place after a re-render (TV remotes) */
  var lastId = "";
  D.addEventListener("click", function (e) { var r = e.target.closest && e.target.closest(".set5-r[id]"); if (r) lastId = r.id; }, true);
  var rs = X.renderSettings;
  /* only when focus is in the Settings page itself: a re-render while a sheet/dialog is open (Phone Remote pairing, PIN pad ...) must not pull focus out of it */
  function layerOpen() { return !!D.querySelector('.pfl:not(.out)[role="dialog"]'); }
  if (rs) X.renderSettings = function () {
    var ae = D.activeElement, inView = !ae || ae === D.body || !!(ae.closest && ae.closest(".view")), a = inView && ae && ae.id, y = W.scrollY;
    rs(); if (y) W.scrollTo(0, y);
    if (!inView || layerOpen()) return;
    var el = D.getElementById(a || lastId); if (el && (a || lastId)) try { el.focus({ preventScroll: true }); } catch (x) { el.focus(); }
  };
  X.a11y = { state: function () { return st; } };
})();
