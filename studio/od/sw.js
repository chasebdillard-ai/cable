/* Cable On Demand Ratings (owner only): network only, nothing cached. Its own scope (/studio/od/) keeps Cable's main service worker out. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(function () { return new Response('<meta name=viewport content="width=device-width"><p style="font:16px system-ui;padding:2rem">You\u2019re offline.</p>', { headers: { 'Content-Type': 'text/html' } }); })); });
