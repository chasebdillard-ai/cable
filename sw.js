/* Cable service worker (2026-12-01 redesign): instant repeat launches.
   - the page itself: network first (3 s), cached copy when offline/slow
   - versioned files (?v=<hash>: app.js, app.css, live.json, catalog.json ...), logos, fonts, icons: cache first
   - epg.json: network first, cached fallback
   - everything else (YouTube, video streams, guide APIs, Supabase, relays): not touched */
var V = "cable-arcade-themes-v1";
self.addEventListener("install", function (e) { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf("cable-") === 0 && k !== V; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
function netFirst(req, ms) {
  return caches.open(V).then(function (c) {
    return new Promise(function (res) {
      var done = false, t = setTimeout(function () { c.match(req, { ignoreSearch: true }).then(function (r) { if (r && !done) { done = true; res(r); } }); }, ms);
      fetch(req).then(function (r) { if (r && r.ok) c.put(req, r.clone()); if (!done) { done = true; clearTimeout(t); res(r); } })
        .catch(function () { c.match(req, { ignoreSearch: true }).then(function (r) { if (!done) { done = true; clearTimeout(t); res(r || Response.error()); } }); });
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
  if (r.mode === "navigate" || rel === "" || rel === "index.html") return e.respondWith(netFirst(r, 3000));
  if (/^epg\.json/.test(rel)) return e.respondWith(netFirst(r, 4000));
  if (/[?&]v=[0-9a-f]{6,}/.test(u.search) || /^(logos|fonts|splash|mem|promo)\//.test(rel) || /\.(png|webp|svg|woff2|jpg)$/.test(rel)) return e.respondWith(cacheFirst(r));
});
