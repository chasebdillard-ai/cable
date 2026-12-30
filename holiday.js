/* Cable seasonal logo (2026-12-21, Chase). Plain ES5, loaded first in <head>.
   Until Christmas night 11:59 PM ET (2026-12-26 00:00 ET = 1798261200), every Cable logo in the app (header, guide,
   splash, intro, Perks, gate, Wrapped ...) shows the Christmas logo (cable-logo-xmas.png). After that the style is
   removed (also live, for screens left open) and the regular logo / the viewer's own logo pick comes back.
   To run a new season: change IMG and END. */
(function (W, D) {
  "use strict";
  var CS = D.currentScript, BASE = CS && CS.src ? CS.src.replace(/holiday\.js.*$/, "") : "";
  var IMG = BASE + "wiz/cable-logo-wiz-480.png", END = 1798952340000 /* 2026-12-26 Wizarding Week logo until Sat 2027-01-02 11:59 PM ET (pages that load this file: tv.html, link/, remote/; the main app uses wiz/). Christmas look retired 2026-12-22. */, ID = "cable-season-logo";
  var SEL = "html body img.nv-logo,html body img.brand,html body img[src$='cable-logo.png'],html body img[src$='cable-logo-modern.png'],html body img[src$='cable-logo-rust.png']";
  function on() { return Date.now() < END && !/[?&](season=off|wiz=0)/.test(location.search); }
  function apply() {
    var st = D.getElementById(ID);
    if (!on()) { if (st && st.parentNode) st.parentNode.removeChild(st); return; }
    if (!st) { st = D.createElement("style"); st.id = ID; (D.head || D.documentElement).appendChild(st); }
    st.textContent = SEL + "{content:url(" + IMG + ")!important;object-fit:contain!important}";
  }
  apply();
  if (on()) {
    try { var pre = new Image(); pre.src = IMG; } catch (e) {}
    var left = END - Date.now();
    if (left < 2147483647) setTimeout(apply, left + 1000);
    /* keep it last in <head> so theme / logo-picker styles added later can't override it */
    D.addEventListener("DOMContentLoaded", function () { var st = D.getElementById(ID); if (st && st.parentNode) st.parentNode.appendChild(st); });
  }
  W.CABLE_SEASON = { on: on, img: IMG, end: END, apply: apply };
})(window, document);
