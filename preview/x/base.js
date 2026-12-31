/* Cable Prism: path base for the shared modules (2026-12-31). Loaded before ../perks.js.
   The shared Cable+ modules (perks.js, play.js, lounge.js, tvlogin.js...) read their data files relative to the page
   (perks.json, play.json, collect/..., qrcode.js, supabase.min.js). At the site root (after the flip) that is already right and
   this file does nothing; while Prism runs at /preview/ it points those few names one folder up. ES5. */
(function () {
  var W = window;
  if (!/\/preview\//.test(location.pathname)) return;
  /* the shared modules read their data files relative to the page (perks.json, play.json, collect/...).
     At the site root (after the flip) they resolve by themselves; here they are pointed one folder up. */
    var REL = /^(perks\.json|play\.json|fantasy\.json|shoutouts\.json|collect\/|qrcode\.js|supabase\.min\.js)/;
    var fx = function (u) { return typeof u === "string" && REL.test(u) ? "../" + u : u; };
    var f0 = W.fetch; if (f0) W.fetch = function (u, o) { return f0.call(W, fx(u), o); };
    var xo = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u) { var a = [].slice.call(arguments); a[1] = fx(u); return xo.apply(this, a); };
    var sd = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src");
    if (sd && sd.set) Object.defineProperty(HTMLScriptElement.prototype, "src", { configurable: true, enumerable: sd.enumerable, get: sd.get, set: function (v) { sd.set.call(this, fx(v)); } });
})();
