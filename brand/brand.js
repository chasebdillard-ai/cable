/* Cable Prism brand switch for the outward pages (2026-12-31). Plain ES5 so old TV browsers run it.
   LAUNCH FLIP: set LAUNCH below to true (one line) and push. Every page that loads this file switches to the Prism look
   (brand-v5.css + Prism logos). Until then nothing changes for viewers: with the switch off this file adds no class,
   no stylesheet and touches no element, so the pages draw exactly as before.
   Testing before launch (per browser, sticks across pages and payment redirects):
     ?brand=v5    turn the Prism look on in this browser (saves localStorage cable_brand_v5=1)
     ?brand=off   force the old look in this browser, even after launch (saves cable_brand_v5=0)
     ?brand=auto  forget the choice (follow LAUNCH again)
   Presentation only: this file never changes text, links, forms, IDs, classes the pages' own code uses, or payment flows.
   It only swaps logo image files, tags the yearly plan card for a "Best value" label, and loads the stylesheet.
   Each page loads it in <head>:  <script src="brand/brand.js" data-page="join"></script>  (path relative to the page). */
(function (W, D) {
  "use strict";
  var LAUNCH = true; // <- launch: true (flipped 2026-12-31 with the Prism app at the site root; rollback = false)
  var KEY = "cable_brand_v5", H = D.documentElement, CS = D.currentScript;
  var BASE = CS && CS.src ? CS.src.replace(/[^\/]*$/, "") : "/brand/";
  var PAGE = (CS && CS.getAttribute("data-page")) || "";
  var on = LAUNCH, m = /[?&]brand=([a-z0-9]+)/i.exec(location.search || "");
  try {
    if (m) {
      var v = m[1].toLowerCase();
      if (v === "v5" || v === "on" || v === "1") localStorage.setItem(KEY, "1");
      else if (v === "off" || v === "0" || v === "old") localStorage.setItem(KEY, "0");
      else if (v === "auto") localStorage.removeItem(KEY);
    }
    var s = localStorage.getItem(KEY);
    if (s === "1") on = true; else if (s === "0") on = false;
  } catch (e) { if (m) on = /^(v5|on|1)$/i.test(m[1]); }
  // WrestleWorld+ uses the same TV sign-in page (/link/?app=ww): it keeps its own look.
  if (/[?&]app=ww\b/.test(location.search || "")) on = false;
  W.CABLE_BRAND = { v5: on, launch: LAUNCH, page: PAGE, base: BASE };
  if (!on) return;

  H.className += (H.className ? " " : "") + "brand-v5" + (PAGE && PAGE !== "app" ? " v5-page" : "");
  if (PAGE) H.setAttribute("data-bp", PAGE);
  var css = BASE + "brand-v5.css?b=1";
  if (D.readyState === "loading" && !D.body) D.write('<link rel="stylesheet" id="brand-v5-css" href="' + css + '">');
  else { var l = D.createElement("link"); l.rel = "stylesheet"; l.id = "brand-v5-css"; l.href = css; (D.head || H).appendChild(l); }
  try { var tc = D.querySelector('meta[name="theme-color"]'); if (tc) tc.setAttribute("content", "#0B0912"); } catch (e) {}

  var LOGO = BASE + "cable-prism.svg", PLUS = BASE + "cableplus-prism.png";
  var RX_PLUS = /cableplus-logo[^\/]*\.(png|svg)(\?|$)/i;
  var RX_LOGO = /(cable-logo[^\/]*|cable-logo-wiz[^\/]*)\.(png|svg)(\?|$)/i;
  function swap(img) {
    var src = img.getAttribute("src") || "";
    if (!src || img.getAttribute("data-v5") === "1") return;
    if (RX_PLUS.test(src)) { img.setAttribute("data-v5", "1"); img.setAttribute("data-v5-old", src); img.setAttribute("src", PLUS); fit(img, 3.8); }
    else if (RX_LOGO.test(src)) { img.setAttribute("data-v5", "1"); img.setAttribute("data-v5-old", src); img.setAttribute("src", LOGO); fit(img, 3.183); }
  }
  // the new logos are wider than the old ones: keep the old height and let the width follow
  function fit(img, ar) { var w = img.getAttribute("width"), h = img.getAttribute("height"); if (w && h) img.setAttribute("height", String(Math.round(+w / ar))); }
  function best(root) { // Cable+ plan cards: the yearly plan gets a "Best value" label (CSS draws it)
    var pcs = root.querySelectorAll ? root.querySelectorAll(".pc,.tvp div,.pk-plans .pk-b") : [];
    for (var i = 0; i < pcs.length; i++) {
      var el = pcs[i];
      if (el.querySelector('[data-sq="y"],[data-pp="y"]') || el.getAttribute("data-plan") === "y" || /^\s*Yearly/i.test(el.textContent || "")) el.className += /\bv5-best\b/.test(el.className) ? "" : " v5-best";
    }
  }
  function scan(root) {
    root = root || D;
    // inside the current app only the Cable+ / Donors / Donate overlays change; its header and menus keep their logos
    var imgs = PAGE === "app" ? D.querySelectorAll("#cable-perks img,.hkd-box img") : root.getElementsByTagName ? root.getElementsByTagName("img") : [];
    for (var i = 0; i < imgs.length; i++) swap(imgs[i]);
    best(D);
  }
  var queued = 0;
  function later() { if (queued) return; queued = 1; setTimeout(function () { queued = 0; scan(D); }, 0); }
  function start() {
    scan(D);
    if (W.MutationObserver) try { new MutationObserver(later).observe(D.body || H, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] }); } catch (e) {}
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", start); else start();
})(window, document);
