/* Cable Lite (Dec 18 2026, Chase): a switch in Settings ("Cable Lite"), off by default, remembered on this device
   (localStorage cable_clite = "1"). Never turns itself on.
   When on (html.clite + html.lite):
     - no animations or transitions (they jump straight to their end), no blur / backdrop blur, no drop shadows
       except on the highlighted item (TV remotes need it), the animated glow behind bumpers is hidden (clite.css);
     - the guide keeps fewer rows drawn off-screen (app.js reads window.__clite);
     - thumbnails use the smaller YouTube image (320x180 instead of 480x360);
     - no background channel warm-up (flip.js skips while Cable Lite is on);
     - next time Cable opens: the low-memory video settings the app uses on TVs (smaller buffers, start at the
       lowest quality and step up).
   The class is set before the first paint by the inline script at the top of index.html; this file adds the
   Settings row (works by touch, mouse and TV remote: it is a normal Settings row) and switches it live.
   Plain ES5 (old Fire TV / TV WebViews). */
(function (W, D) {
  "use strict";
  if (W.CABLE_LITE) return;
  var KEY = "cable_clite", de = D.documentElement;
  function on() { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; } }
  /* the same test app.js uses for its own low-power mode: those devices keep html.lite when Cable Lite is off */
  function nativeLite() {
    var i = navigator.userAgent || "", n = navigator, s = +((i.match(/Chrome\/(\d+)/) || [])[1] || 0), c = n.deviceMemory || 0, l = n.hardwareConcurrency || 0;
    if (/[?&]lite=0/.test(location.search)) return false;
    return /[?&]lite=1/.test(location.search) || /SMART-TV|SmartTV|Tizen|Web0S|webOS|AFT[A-Z]|CrKey|BRAVIA|Android TV|GoogleTV|AppleTV|HbbTV|NetCast|Roku|Silk\/.*TV|DTV|Large Screen|Xbox|PlayStation/i.test(i) ||
      !!W.TVNative || /[?&]tv=1/.test(location.search) || /CableApp/.test(i) || (c && c <= 2) || (/Android/.test(i) && l && l <= 4) || (s && s < 90);
  }
  function apply(v) {
    W.__clite = !!v;
    if (v) { de.classList.add("clite"); de.classList.add("lite"); }
    else { de.classList.remove("clite"); if (!nativeLite()) de.classList.remove("lite"); }
  }
  function set(v) {
    try { localStorage.setItem(KEY, v ? "1" : "0"); } catch (e) {}
    apply(v);
    try { if (v && W.CABLE_FLIP && W.CABLE_FLIP._tick) W.CABLE_FLIP._tick(); } catch (e) {}
    try { W.dispatchEvent(new Event("cable-lite")); } catch (e) {}
  }
  apply(on());
  W.CABLE_LITE = { on: on, set: set };

  if (W.CX && CX.row) {
    CX.row(function () { return ["clite", "Cable Lite (faster on older TVs & phones)", on() ? "On" : "Off"]; });
    CX.act("clite", function () {
      var v = !on(); set(v);
      CX.toast(v ? "Cable Lite on: no animations, blur or shadows, a lighter guide, no background channel warm-up. The smaller video buffers start next time Cable opens."
                 : "Cable Lite off. The full look is back now; the normal video buffers return next time Cable opens.", 5000);
      CX.settingsRe && CX.settingsRe("clite");
    });
  }
})(window, document);
