/* X media (video.twimg.com, *.pscp.tv) refuses requests that carry a foreign Referer.
   Media elements have no referrerpolicy attribute, so switch the document's policy
   to no-referrer while an X source is loaded, and back to the default otherwise. */
(function () {
  var X = /^https?:\/\/[^\/?#]*(twimg\.com|pscp\.tv)(?=[\/?#:]|$)/i, D = "strict-origin-when-cross-origin";
  var m = document.querySelector('meta[name="referrer"]');
  if (!m) { m = document.createElement("meta"); m.name = "referrer"; m.content = D; (document.head || document.documentElement).appendChild(m); }
  function pol(u) { var w = X.test(String(u || "")) ? "no-referrer" : D; if (m.content !== w) m.content = w; }
  function hook(proto) {
    var d = proto && Object.getOwnPropertyDescriptor(proto, "src");
    if (!d || !d.set) return;
    Object.defineProperty(proto, "src", { configurable: true, enumerable: d.enumerable, get: d.get,
      set: function (v) { if (v) pol(v); return d.set.call(this, v); } });
  }
  hook(window.HTMLMediaElement && HTMLMediaElement.prototype);
  hook(window.HTMLSourceElement && HTMLSourceElement.prototype);
  var sa = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (n, v) {
    if (v && String(n).toLowerCase() === "src" && /^(VIDEO|AUDIO|SOURCE)$/.test(this.tagName)) pol(v);
    return sa.apply(this, arguments);
  };
  window.cableXref = pol;
})();
