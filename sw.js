/* Cable service worker (2026-12-08 v6): instant updates on first reload + cached assets.
   - the page itself: fast network-first (2 s timeout) so updates take effect immediately on refresh
   - epg.json: stale-while-revalidate (instant guide + silent background refresh)
   - versioned files (?v=<hash>: app.js, app.css, live.json, catalog.json ...), logos, fonts, icons: cache first
   - everything else (YouTube, video streams, guide APIs, Supabase, relays): not touched */
var V = "cable-plus-v10";
self.addEventListener("install", function (e) { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf("cable-") === 0 && k !== V; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
function netFirst(req, ms) {
  return caches.open(V).then(function (c) {
    return new Promise(function (res) {
      var done = false, t = setTimeout(function () { c.match(req, { ignoreSearch: true }).then(function (r) { if (r && !done) { done = true; res(r); } }); }, ms);
      fetch(req, { cache: "no-cache" }).then(function (r) { if (r && r.ok) c.put(req, r.clone()); if (!done) { done = true; clearTimeout(t); res(r); } })
        .catch(function () { c.match(req, { ignoreSearch: true }).then(function (r) { if (!done) { done = true; clearTimeout(t); res(r || Response.error()); } }); });
    });
  });
}
function swr(req, e) {
  return caches.open(V).then(function (c) {
    return c.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(req).then(function (r) {
        if (r && r.ok) c.put(req, r.clone());
        return r;
      }).catch(function () { return hit || Response.error(); });
      if (hit) {
        if (e && e.waitUntil) e.waitUntil(net);
        return hit;
      }
      return net;
    });
  });
}
function cacheFirst(req) {
  return caches.open(V).then(function (c) { return c.match(req).then(function (hit) { return hit || fetch(req).then(function (r) { if (r && r.ok) c.put(req, r.clone()); return r; }); }); });
}
self.addEventListener("fetch", function (e) {
  var r = e.request; if (r.method !== "GET") return;
  var u = new URL(r.url); if (u.origin !== location.origin) return;
  var p = u.pathname, base = location.pathname.replace(/sw\.js$/, "");
  if (p.indexOf(base) !== 0) return; var rel = p.slice(base.length);
  if (/^(remote|link|roku|roku-app|webos|tizen|pi|cast|appletv)\//.test(rel) || /\.(apk|zip|ipk|wgt|sh)$/.test(rel)) return;
  if (r.mode === "navigate" || rel === "" || rel === "index.html") return e.respondWith(netFirst(r, 8000));
  if (/^epg\.json/.test(rel)) return e.respondWith(swr(r, e));
  if (/[?&]v=[0-9a-f]{6,}/.test(u.search) || /^(logos|fonts|splash|mem|promo)\//.test(rel) || /\.(png|webp|svg|woff2|jpg)$/.test(rel)) return e.respondWith(cacheFirst(r));
});
