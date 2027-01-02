try { importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js"); } catch (e) {}
/* Cable service worker (2026-12-15 v7): fast opening + instant updates on first reload + cached assets.
   v7 (fast opening):
   - install precaches the core shell: the page plus every ?v=<hash> file it names (app.js, css, live.json, catalog.json ...)
     and the app icons, so the next open needs no network at all for them.
   - the page: served from cache instantly when it was checked in the last 10 min; otherwise the network gets 1.5 s
     (cached copy younger than 6 h) or 8 s (older: the schedule must be fresh) before the cached copy is used.
     Every open re-checks the page in the background; when a newer build is found its ?v= files are fetched into the
     cache right away, so the next open (or the update reload) starts with the newest schedule and no big downloads.
     The page is stored under one key (the old code kept a copy per ?u= check, and its fallback returned the oldest).
   - the update checker's request (./?u=...) always goes to the network and is stored before it answers.
   - perks.json / notify.json: cached copy instantly when < 5 min old (refreshed in the background), else 1.5 s network.
   v6:
   - the page itself: fast network-first (2 s timeout) so updates take effect immediately on refresh
   - epg.json: stale-while-revalidate (instant guide + silent background refresh)
   - versioned files (?v=<hash>: app.js, app.css, live.json, catalog.json ...), logos, fonts, icons: cache first
   - everything else (YouTube, video streams, guide APIs, Supabase, relays): not touched */
var V = "cable-plus-v118"; /* v118 (2027-01-02): live programs can carry a cross-channel "next on" promo card with a live countdown (ovpromo.js, live.json ov promo; first use: NBC WWE Royal Rumble 2007 -> WWE Monday Night RAW 1.29.2007 on DEFY 441 at 10:45 PM ET) in Prism and the classic app; fresh page caches so the next open gets it. v117 (2027-01-02): Cable After Dark (ch 900) sunset Mon 2027-02-01 12:00 AM ET (live.json ch sunset / guide.json sun; classic app.js, Prism app.js + x/plus.js, perks.js, phone remote drop it by themselves at that time). v116 (2027-01-02): Prism favorite channels: add / remove from the player's More options, the guide details (i), Menu key / held OK / long-press on a guide row (preview/x/favs.js, old cable_fav_ key). v115 (2027-01-01): Cable+ New Year sale wording: "$40 for your first year, then renews at $55/yr" on every sale screen, plus a note by the card checkout that Square may say the subscription "expires" but Cable+ continues at $55/yr unless cancelled (both vanish with the sale); fresh page caches so the next open gets it. v114 (2027-01-01): Cable+ 2027 Happy New Year Weekend Sale (Yearly $40 first year, was $55, until Mon 2027-01-04 12:01 AM ET; perks.json card.promo, perks.js/join.html/Prism plus.js sale line with the old price struck through, flips back by itself at the end); fresh page caches so the next open gets it. v113 (2027-01-01): WrestleWorld trailer (new Fri Jan 22 date) + new KeepOrSwap ad back in every Live TV ad break; Prism plays the break's pool/seq ads like Roku and the classic app. v112 (2027-01-01): DEFY corner bug moves to the upper right, and programs can swap the channel bug (live.json ov/wk bug:"<key>", e.g. the DEFY SPORTS bug during NXT UK on DEFY) in Prism and the classic app; fresh page caches so the next open gets it. v111 (2027-01-01): TV Edit Profile name (onn 4K Plus / Google TV, Fire TV, Shield app): the name opens an on-screen keyboard with Type on phone instead of a live text field whose Android keyboard never opened and bounced focus back to Back; dialogs resume D-pad focus where it was; fresh page caches so the next open gets it. v110 (2027-01-01): Prism Live TV guide shows the program already on the air when a channel rebuild happened after it started (X Network WWE New Year's Revolution 2006 showed the channel name), with the special's episode line and description; fresh page caches so the next open gets it. v109 (2027-01-01): Prism in-app notice banners take optional tv:0 (phones/computers only), cid (tune by channel id) and act (a Watch button on the banner itself); fresh page caches so the next open gets it. v108 (2027-01-01): TV sign-in with your phone fits every TV (QR + code + buttons on the first screen at 540p-4K and with Android TV text zoom; email/password form on the same page, every control reachable with the D-pad); avatar menu links My DVR and Downloads, Account & more; fresh page caches so the next open gets it. v107 (2026-12-31): TV title pages (Shield, Fire TV, Google TV, Xbox, Samsung; 1080p, 720p, 540p and overscan-trimmed screens): Play / My List / Record / Download always fully on screen above the fold (hero, title, poster and synopsis size to the screen height, then tighten step by step), D-pad DOWN from Play reaches the second button row before the recommendations, focused items scroll fully into view; fresh page caches so the next open gets it. v106 (2026-12-31): Settings gear in the top bar on every screen (phone, desktop, TV) + Settings > Profiles; player Settings gear (quality, captions, sleep, Data Saver, full screen, All settings) and a Full screen button, dialogs/toasts shown inside full screen (Firefox/Chrome); LEFT on live TV opens the guide again on TVs, Xbox and the Cable Android app (On Demand LEFT still seeks); Xbox controller key codes; fresh page caches so the next open gets it. v105 (2026-12-31): channel corner bug on every live channel in Prism (preview/x/bug.js: phones incl. iPhone landscape, tablets, desktop, TVs; partner channels too via build_roku.py), desktop double-click / F = full screen of the whole player; fresh page caches so the next open gets it. v104 (2026-12-31): Fire TV / Google TV / Shield picture after several channel changes: Prism keeps one video element on TV-class screens and fully releases the decoder on every switch, capped hls.js buffers; fresh page caches so the next open gets it. v103 (2026-12-31): Cable Android app (NVIDIA Shield, Fire TV, Google TV): OK on the remote presses player buttons again (More options, Start Over, Catch Up, Record, Multiview, captions, channel up/down, Back ...; the app sends synthetic keys), number keys tune channels, Last/Guide/Info/CC keys (preview/x/tvback.js, preview/x/remotekeys.js); Google TV WebViews get TV mode; fresh page caches so the next open gets it. v102 (2026-12-31): Prism Live TV guide header solid on every screen/theme (rows no longer show through the chips), selected chips readable in every theme, tablet top menu on one line, Cable Android app on phones gets the phone layout; fresh page caches so the next open gets it. v101 (2026-12-31): Prism Live TV guide shows full program details (compact channel column on phones incl. the Cable Android app, 2-line titles, episode, time range + time left, Next on its own line, descriptions on wide screens); fresh page caches so the next open gets it. v100 (2026-12-31): Fire TV / Google TV black picture fix in Prism (hls.js instead of Android native HLS, flat player on Android TV WebViews); fresh page caches so the next open gets it. v99 (2026-12-31): LAUNCH - the Prism app is the site root (index.html loads preview/*?v=<hash>), the old app moved to /classic/ (its own copy of this worker, scope /classic/, files served from the root by the watch Worker); fresh page caches so every installed screen opens Prism. v98 (2026-12-31): KeepOrSwap + WrestleWorld trailer removed from every ad break (ads now = Cable promo; TNT Nitro promo) and the KeepOrSwap pop-up config removed (Chase). v97 (2026-12-30): What's New pop-up reads whats_new.json (version.js, once per version per device); whats_new.json is served network-first so edits reach viewers at once. v96 (2026-12-29): WrestleWorld launch trailer (ads/ww-trailer.mp4) joins the unlisted ad breaks on every program-loop channel (live.json ad.pool/seq). v95 (2026-12-28): new channel logos + full-colour translucent corner bugs for Mountain Dew X-Sports (was Mountain Dew Sports), CZW Network, WWF Attitude (was WWF Attitude Era Network), ECW, WCW, WWE Network (was WWE TV), ESPN Classic, G4, A&E, FX (live.json logos, app.js Mt). v94 (2026-12-28): two HBO series pulled after their Internet Archive sources went dark (HBO Wednesdays 9 PM now Hung, Sunday HBO Original Movie back at 9 PM, their On Demand rows removed); Lounge/Cable+ copy updated; fresh caches for the new guide/On Demand data. v93 (2026-12-28): lineup restructure - modern prime time 8-11 PM ET on modern channels (2005+ shows back to back), no show on two non-Cable networks, weekly block options follow/until/show name (app.js, live.json); fresh caches for the new app code and guide data. v92 (2026-12-28): live sync - open tabs pick up lineup, catalog and dead-list changes in place within 5 min (livesync.js, app.js CABLE.relive, heal.js), so web always runs the Roku schedule; new app code loads at the next safe moment. v91 (2026-12-28): Orange Is the New Black pulled (its Internet Archive source went dark): CBS Mondays 7 PM back to the regular lineup, OITNB On Demand rows hidden; fresh caches for the new guide/On Demand data. v90 (2026-12-28): new channel logos + full-colour translucent corner bugs for USA Network, Syfy, WGN America, CBS, The CW, MyNetworkTV, Variety Television, Oxygen; WBtv renamed This TV and UPN renamed COZI TV with new logos (live.json logos, app.js Mt). v89 (2026-12-28): Ball in the Family (Facebook Watch rows) plays in Cable's own full-screen video player from the watch Worker's /fb/<id>.mp4 (iOS fullscreen of the Facebook iframe only filled ~70% of the screen); Facebook's embed stays as the fallback (app.js cbFbSrc/cbVF). v88 (2026-12-28): On Demand plays Facebook Watch rows (Ball in the Family) in Facebook's official embedded player (app.js cbFbPlay). v87 (2026-12-27): big program files (WWE TV / WWF channels) wait 90 s for the first picture, rejoin quietly on errors, keep waiting while still buffering. v86: v86 (2026-12-27): ad breaks v2 - random house-ad pool (KeepOrSwap + Cable creators ad) on all ad channels, Roseanne break = KeepOrSwap then Cable ad, TNT Nitro promo after every program and every scheduled show (app.js cbAL/ad.post). v85 (2026-12-27): On Demand and DVR recordings play with a clean screen (no channel corner bug); Start Over keeps its own channel's bug; live TV puts the right bug back (app.js). v84 (2026-12-27): after an ad ends, go straight to the next show instead of a few seconds of black (Roseanne Network every-3rd ads). v83 (2026-12-26): unlisted Cable ad on NBC/FOX/CBS/WGN America/Friends/BET/The CW/MyNetworkTV/UPN/AMC/TLC + Roseanne (ad.every:3), ad in the leftover gap after a scheduled show (app.js); KeepOrSwap pop-up off (live.json popup.off). v82 (2026-12-26): "Still watching?" every ~6 h of continuous live TV instead of every 30 min; live points every 30 min by themselves (play.js). v81 (2026-12-26): Wizarding Week app icons everywhere (manifest.json icons + maskable, apple-touch-icon -> wiz/, Marble back on 2027-01-03 via retire-wizweek.yml) and Wizarding Week becomes a Cable+ member theme (themes.js "wizarding"). v80 (2026-12-26): Wizarding Week default look until 2027-01-02 11:59 PM ET (wiz/: wiz-all.css, wiz.js, logo, wand intro in beta/intro.js); wiz/ files are precached like beta/. v79 (2026-12-26): Cable Points v2 + Points & Shop (play.js shop screen, OD 90% + live Still watching? earning, shop unlocks in themes/avatars/Time Machine/Lounge/badges/bugs/shoutouts). v78 (2026-12-26): Cable+ price cut, $8/month, $20 every 3 months, $55/year (new Square links; PayPal plans repriced). v77 (2026-12-26): Cable+ free T-Shirt perk removed (perks.js perk list, member button, claim form). v76 (2026-12-25): Cable+ PayPal checkout for buyers outside the US ("Pay with PayPal — works worldwide" on every subscribe screen, PayPal first outside the US; TV shows a QR to /join; perks.js/perks.css, join.html; worker cable-paypal). v75 (2026-12-25): Cable+ Christmas sale, Monthly $5.50 first month then $10/mo until 2026-12-26T05:00:00Z (perks.json card.promo; perks.js/perks.css, join.html, promo-cableplus.js). v74 (2026-12-25): Cable Collectibles (cards.js, collect/: card packs while watching, My Collection, Golden Cable Card); On-Air Shoutouts (shoutouts.js); Fantasy Network (fantasy.js, Cable+; badges.js fantasy trophies; play.js tile/card); Time Machine '95, Cable+ (timemachine.js, themes.css/themes.js, cable-logo-95.png, cable-guide-95.png, fonts/vt323-400.woff2 + barlowcond-700.woff2); Cable+ card only (no Cash App/Venmo code path; "try again later" when card checkout is down), founder (lifetime Cable+) grants on accounts from /studio/play/, Change password in Settings > My Account. v73 (2026-12-24): Roku Beta Project members get 2 months of Cable+ (play.js passes the gift to perks.js; toast + Points line name it). v72 (2026-12-24): Classic Western theme (themes.css/themes.js, cable-logo-western.png, fonts/rye-400.woff2). v71 (2026-12-24): Cable Play (play.js: Points, Pick 'Em, Bingo, Trivia, Share a Moment, Request Line, First Look, Premiere Night) + Profile Pack. v70 (2026-12-24): TV sign-in works with the remote; phone sign-in QR -> /link/. v69 (2026-12-24): desktop mouse can slide rows (railnav.js), On Demand pages laid out under era themes. v68 (2026-12-24): Watch Later (watchlater.js). v67 (2026-12-23): never touches /studio/ (owner-only apps with their own workers) */
/* S: long-lived cache for logos, fonts, images and ?v=<hash> files. It is NOT wiped when V changes,
   so a lineup push no longer forces every TV to re-download 600+ logos and the 1.7 MB catalog.
   Old ?v= copies of the same file are pruned when a new one is stored. */
var S = "cable-static-38";
var FRESH = 6 * 36e5, INSTANT = 10 * 6e4, RACE = 1500, SLOW = 8000;
function base() { return location.pathname.replace(/sw\.js$/, ""); }
function pageKey() { return location.origin + base(); }
function age(r) { return r ? Date.now() - (Date.parse(r.headers.get("date") || "") || 0) : 1e15; }
function liveOf(t) { var m = /name="cable-live" content="([^"]+)"/.exec(t || ""); return m ? m[1] : ""; }
/* every ?v=<hash> file the page names (scripts, styles, live.json / catalog.json meta + preload) */
function assetsOf(t) {
  var out = [], seen = {}, re = /(?:src|href|content)="([\w.\/-]+\?v=[0-9a-f]{6,})"/g, m;
  while ((m = re.exec(t || ""))) { if (/^sw\.js/.test(m[1]) || seen[m[1]]) continue; seen[m[1]] = 1; out.push(location.origin + base() + m[1]); }
  /* v60 (2026-12-22): also the redesign's own files, named inside index.html's window.__cbeta loader
     (beta/intro.js, beta.css, beta.js, od.js, search.js and the On Demand / Search index search/odx.json),
     so a returning viewer opens On Demand and Search without downloading them again after an update */
  var rb = /"((?:beta\/[\w.-]+|wiz\/[\w.-]+|search\/odx\.json)\?v=[0-9a-f]{6,})"/g;
  while ((m = rb.exec(t || ""))) { if (seen[m[1]]) continue; seen[m[1]] = 1; out.push(location.origin + base() + m[1]); }
  return out;
}
/* fetch the given versioned files into the static cache (skips the ones already there), a few at a time */
function warmAssets(list) {
  return caches.open(S).then(function (c) {
    var i = 0;
    function next() {
      if (i >= list.length) return Promise.resolve();
      var u = list[i++];
      return c.match(u).then(function (hit) { return hit || cacheFirst(new Request(u)); }).catch(function () {}).then(next);
    }
    return Promise.all([next(), next(), next(), next()]);
  });
}
function core() { return ["manifest.json", "icon-192.png", "icon-512.png", "favicon-32.png", "cable-logo.png"].map(function (f) { return location.origin + base() + f; }); }
function precache() {
  return fetch(pageKey(), { cache: "no-cache" }).then(function (r) {
    if (!r || !r.ok) return;
    return caches.open(V).then(function (c) { return c.put(pageKey(), r.clone()); }).then(function () { return r.text(); }).then(function (t) {
      return Promise.all([warmAssets(assetsOf(t)), caches.open(S).then(function (c) { return Promise.all(core().map(function (u) { return c.match(u).then(function (h) { return h || fetch(u).then(function (x) { if (x.ok) return c.put(u, x); }); }).catch(function () {}); })); })]);
    });
  }).catch(function () {});
}
self.addEventListener("install", function (e) {
  self.skipWaiting();
  /* never let a slow precache hold the new worker back for long */
  e.waitUntil(Promise.race([precache(), new Promise(function (r) { setTimeout(r, 25000); })]));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf("cable-") === 0 && k !== V && k !== S; }).map(function (k) { return caches.delete(k); })); })
    /* drop the per-check page copies (./?u=...) older workers stored */
    .then(function () { return caches.open(V).then(function (c) { return c.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { var u = new URL(k.url); return u.pathname === base() && u.search; }).map(function (k) { return c.delete(k); })); }); }); }).catch(function () {})
    /* Dec 18 2026: the page loads data/ (split lineup) now; drop the old whole-file catalog.json / live.json copies (10+ MB on TVs) */
    .then(function () { return caches.open(S).then(function (c) { return c.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { var u = new URL(k.url); return /\/(catalog|live)\.json$/.test(u.pathname) && /[?&]v=/.test(u.search); }).map(function (k) { return c.delete(k); })); }); }); }).catch(function () {})
    .then(function () { return self.clients.claim(); }));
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
/* the page (index.html) */
function page(req, e) {
  var key = pageKey(), check = /[?&]u=\d/.test(new URL(req.url).search);
  return caches.open(V).then(function (c) {
    return c.match(key).then(function (hit) {
      var oldLive = "";
      var net = fetch(key, { cache: check ? "no-store" : "no-cache", credentials: "same-origin" }).then(function (r) {
        if (!r || !r.ok) return r;
        var keep = r.clone();
        return c.put(key, r.clone()).then(function () {
          /* background check found a newer build: get its files now so the next open is fresh and instant */
          if (!check && hit) keep.text().then(function (t) { var nl = liveOf(t); if (nl && nl !== oldLive) return warmAssets(assetsOf(t)); }).catch(function () {});
          return r;
        }, function () { return r; });
      });
      if (!hit) return net.catch(function () { return Response.error(); });
      var a = age(hit);
      var bg = hit.clone().text().then(function (t) { oldLive = liveOf(t); }).catch(function () {}).then(function () { return net; }).catch(function () {});
      if (e && e.waitUntil) e.waitUntil(bg);
      if (check) return net.then(function (r) { return r && r.ok ? r : hit; }, function () { return hit; });
      if (a < INSTANT) return hit;
      return new Promise(function (res) {
        var done = false;
        var t = setTimeout(function () { if (!done) { done = true; res(hit); } }, a < FRESH ? RACE : SLOW);
        net.then(function (r) { if (!done) { done = true; clearTimeout(t); res(r && r.ok ? r : hit); } }, function () { if (!done) { done = true; clearTimeout(t); res(hit); } });
      });
    });
  });
}
/* small JSON configs (perks.json, notify.json): cached copy instantly when fresh, else a short network race */
function cfg(req, e) {
  var u = new URL(req.url), key = location.origin + u.pathname;
  return caches.open(V).then(function (c) {
    return c.match(key).then(function (hit) {
      var net = fetch(req).then(function (r) { if (r && r.ok) return c.put(key, r.clone()).then(function () { return r; }, function () { return r; }); return r; });
      if (!hit) return net.catch(function () { return Response.error(); });
      if (e && e.waitUntil) e.waitUntil(net.catch(function () {}));
      if (age(hit) < 5 * 6e4) return hit;
      return new Promise(function (res) {
        var done = false, t = setTimeout(function () { if (!done) { done = true; res(hit); } }, RACE);
        net.then(function (r) { if (!done) { done = true; clearTimeout(t); res(r && r.ok ? r : hit); } }, function () { if (!done) { done = true; clearTimeout(t); res(hit); } });
      });
    });
  });
}
function swr(req, e, cn) {
  return caches.open(cn || V).then(function (c) {
    return c.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = (hit && cn === S && Date.now() - (Date.parse(hit.headers.get("date") || "") || 0) < 864e5) ? null : fetch(req).then(function (r) {
        if (r && r.ok) c.put(req, r.clone());
        return r;
      }).catch(function () { return hit || Response.error(); });
      if (hit) {
        var age = Date.now() - (Date.parse(hit.headers.get("date") || "") || 0);
        if (cn === S && age < 864e5) return hit; /* logos/images: re-check at most once a day */
        if (e && e.waitUntil) e.waitUntil(net);
        return hit;
      }
      return net;
    });
  });
}
function cacheFirst(req) {
  return caches.open(S).then(function (c) {
    return c.match(req).then(function (hit) {
      return hit || fetch(req).then(function (r) {
        if (r && r.ok) {
          var cl = r.clone(), u = new URL(req.url);
          if (/[?&]v=/.test(u.search)) {
            c.keys().then(function (ks) { ks.forEach(function (k) { var ku = new URL(k.url); if (ku.pathname === u.pathname && ku.search !== u.search) c.delete(k); }); }).catch(function () {});
          }
          c.put(req, cl).catch(function () {});
        }
        return r;
      });
    });
  });
}
/* 2026-12-21 offline downloads: downloads.js stores On Demand files in the "offline-downloads-v1" cache (its name does not
   start with "cable-", so updates never wipe it), keyed by the program's own archive.org/download/... URL. When the player
   asks for that URL, it is answered from the cache, with byte ranges so seeking works, online or offline. */
var DL = "offline-downloads-v1", DLSET = {};
function dlLoad() { return caches.open(DL).then(function (c) { return c.keys(); }).then(function (ks) { var o = {}; ks.forEach(function (k) { o[k.url] = 1; }); DLSET = o; }).catch(function () {}); }
dlLoad();
self.addEventListener("message", function (e) { if (e.data && e.data.cableDL) e.waitUntil ? e.waitUntil(dlLoad()) : dlLoad(); });
function dlKey(u) { return String(u).split("#")[0]; }
function dlServe(req) {
  return caches.open(DL).then(function (c) { return c.match(dlKey(req.url)); }).then(function (hit) {
    if (!hit) return fetch(req);
    return hit.blob().then(function (b) {
      var range = req.headers.get("range"), type = hit.headers.get("content-type") || "video/mp4", m = range && /bytes=(\d*)-(\d*)/.exec(range);
      if (!m) return new Response(b, { status: 200, headers: { "Content-Type": type, "Content-Length": String(b.size), "Accept-Ranges": "bytes" } });
      var start = m[1] === "" ? Math.max(0, b.size - (+m[2] || 0)) : +m[1], end = m[1] !== "" && m[2] !== "" ? Math.min(+m[2], b.size - 1) : b.size - 1;
      if (start >= b.size) return new Response("", { status: 416, headers: { "Content-Range": "bytes */" + b.size } });
      var part = b.slice(start, end + 1);
      return new Response(part, { status: 206, headers: { "Content-Type": type, "Content-Length": String(part.size), "Content-Range": "bytes " + start + "-" + end + "/" + b.size, "Accept-Ranges": "bytes" } });
    });
  });
}
self.addEventListener("fetch", function (e) {
  var u = e.request.url;
  if (e.request.method !== "GET" || !/^https:\/\/archive\.org\/download\//.test(u)) return;
  if (DLSET[dlKey(u)] || (self.navigator && self.navigator.onLine === false)) e.respondWith(dlServe(e.request));
});

self.addEventListener("fetch", function (e) {
  var r = e.request; if (r.method !== "GET") return;
  var u = new URL(r.url); if (u.origin !== location.origin) return;
  var p = u.pathname, base = location.pathname.replace(/sw\.js$/, "");
  if (p.indexOf(base) !== 0) return; var rel = p.slice(base.length);
  if (/^(remote|link|roku|roku-app|webos|tizen|pi|cast|appletv|studio)\//.test(rel) || /\.(apk|zip|ipk|wgt|sh)$/.test(rel)) return;
  if (rel === "" || rel === "index.html") return e.respondWith(page(r, e));
  if (r.mode === "navigate") return e.respondWith(netFirst(r, 8000));
  if (rel === "whats_new.json") return e.respondWith(netFirst(r, 4000));
  if (/^(perks|notify)\.json$/.test(rel)) return e.respondWith(cfg(r, e));
  if (/^epg\.json/.test(rel)) return e.respondWith(swr(r, e));
  if (/[?&]v=[0-9a-f]{6,}/.test(u.search)) return e.respondWith(cacheFirst(r));
  if (/^(logos|fonts|splash|mem|promo)\//.test(rel) || /\.(png|webp|svg|woff2|jpg)$/.test(rel)) return e.respondWith(swr(r, e, S));
});
