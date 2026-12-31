/* Cable Prism: Local Smart Dial (2026-12-31; port of smartdial.js, same markets, ZIP map, weather sources and storage keys
   cable_local_market / cable_local_zip, sessionStorage cable_wx_<market> 20-min weather cache, ?zip= / ?city= links).
   Picks your hometown market (auto from the time zone, a city, or a 5-digit US ZIP) and pins its local stations:
   a "Local Smart Dial" row on Home (city + live weather, Change City), a "My Locals" chip in the Live TV guide,
   Settings > Devices > Local Smart Dial, and the L key. Weather: NWS weather.gov, Open-Meteo fallback.
   Stations not in the Prism lineup (web-only channels such as Local on the 8s and PBS) are skipped, like the old resolveChannels().
   Exposes P5.local and window.CABLE_LOCAL (same API as before). Plain ES5. */
(function (W, D) {
  "use strict";
  var X = W.P5; if (!X || !X.dev || X.local) return;
  var KEY_MKT = "cable_local_market";
  var KEY_ZIP = "cable_local_zip";
  var MARKETS = [
    { id: "nyc", city: "New York", state: "NY", lat: 40.7128, lon: -74.0060, tz: ["America/New_York"], chs: ["local8s", "wcbs", "wnbc", "wnyw", "news12ny", "msgsportszone", "pbs", "weatherchannel", "foxweather"] },
    { id: "la", city: "Los Angeles", state: "CA", lat: 34.0522, lon: -118.2437, tz: ["America/Los_Angeles"], chs: ["local8s", "kcbs", "knbc", "kttv", "pbs", "weatherchannel", "foxweather"] },
    { id: "chi", city: "Chicago", state: "IL", lat: 41.8781, lon: -87.6298, tz: ["America/Chicago"], chs: ["local8s", "wbbm", "mntwfld", "chgo", "pbs", "weatherchannel", "foxweather"] },
    { id: "sf", city: "San Francisco", state: "CA", lat: 37.7749, lon: -122.4194, tz: [], chs: ["local8s", "ktvu", "kpix", "kgo", "kntv", "pbs", "weatherchannel", "foxweather"] },
    { id: "orl", city: "Orlando", state: "FL", lat: 28.5383, lon: -81.3792, tz: [], chs: ["local8s", "wesh", "wkmg", "wftv", "wofl", "pbs", "weatherchannel", "foxweather"] },
    { id: "sea", city: "Seattle", state: "WA", lat: 47.6062, lon: -122.3321, tz: [], chs: ["local8s", "komo", "king", "kiro", "seattlechannel", "pbs", "weatherchannel", "foxweather"] },
    { id: "det", city: "Detroit", state: "MI", lat: 42.3314, lon: -83.0458, tz: ["America/Detroit"], chs: ["local8s", "wdiv", "wxyz", "wwj", "pbs", "weatherchannel", "foxweather"] },
    { id: "ind", city: "Indianapolis", state: "IN", lat: 39.7684, lon: -86.1581, tz: ["America/Indiana/Indianapolis"], chs: ["local8s", "wrtv", "wishtv", "wthr", "pbs", "weatherchannel", "foxweather"] },
    { id: "bal", city: "Baltimore", state: "MD", lat: 39.2904, lon: -76.6122, tz: [], chs: ["local8s", "wmar", "wjz", "wbff", "charmtv", "wttg", "wusa", "wjla", "wrc", "pbs", "weatherchannel"] },
    { id: "dc", city: "Washington, D.C.", state: "DC", lat: 38.9072, lon: -77.0369, tz: [], chs: ["local8s", "wrc", "wttg", "wjla", "wusa", "dcnetwork", "pgctv", "pgctvgov", "pbs", "weatherchannel"] },
    { id: "bhm", city: "Birmingham", state: "AL", lat: 33.5186, lon: -86.8104, tz: [], chs: ["local8s", "alabamaweather", "wrcb", "pbs", "weatherchannel", "foxweather"] },
    { id: "cin", city: "Cincinnati", state: "OH", lat: 39.1031, lon: -84.5120, tz: [], chs: ["local8s", "wcpo", "wkrc", "wxix", "whio", "pbs", "weatherchannel"] },
    { id: "day", city: "Dayton", state: "OH", lat: 39.7589, lon: -84.1916, tz: [], chs: ["local8s", "whio", "wkef", "wcpo", "wkrc", "pbs", "weatherchannel"] },
    { id: "cle", city: "Cleveland", state: "OH", lat: 41.4993, lon: -81.6944, tz: [], chs: ["local8s", "wkyc", "pbs", "weatherchannel", "foxweather"] },
    { id: "dfw", city: "Dallas-Fort Worth", state: "TX", lat: 32.7767, lon: -96.7970, tz: [], chs: ["local8s", "kdfw", "pbs", "weatherchannel", "foxweather"] },
    { id: "phi", city: "Philadelphia", state: "PA", lat: 39.9526, lon: -75.1652, tz: [], chs: ["local8s", "kyw", "pbs", "weatherchannel", "foxweather"] },
    { id: "phx", city: "Phoenix", state: "AZ", lat: 33.4484, lon: -112.0740, tz: ["America/Phoenix"], chs: ["local8s", "ksaz", "pbs", "weatherchannel", "foxweather"] },
    { id: "las", city: "Las Vegas", state: "NV", lat: 36.1699, lon: -115.1398, tz: [], chs: ["local8s", "ktnv", "pbs", "weatherchannel", "foxweather"] },
    { id: "sac", city: "Sacramento", state: "CA", lat: 38.5816, lon: -121.4944, tz: [], chs: ["local8s", "kovr", "ktvu", "kpix", "pbs", "weatherchannel"] },
    { id: "syr", city: "Syracuse", state: "NY", lat: 43.0481, lon: -76.1474, tz: [], chs: ["local8s", "wstm", "wtvh", "wcbs", "wnbc", "pbs", "weatherchannel"] },
    { id: "fwa", city: "Fort Wayne", state: "IN", lat: 41.0793, lon: -85.1394, tz: [], chs: ["local8s", "wpta", "wthr", "wrtv", "pbs", "weatherchannel"] },
    { id: "evv", city: "Evansville", state: "IN", lat: 37.9716, lon: -87.5711, tz: [], chs: ["local8s", "wfie", "wthr", "wrtv", "pbs", "weatherchannel"] },
    { id: "cha", city: "Chattanooga", state: "TN", lat: 35.0456, lon: -85.3097, tz: [], chs: ["local8s", "wrcb", "alabamaweather", "pbs", "weatherchannel", "foxweather"] },
    { id: "tor", city: "Toronto", state: "ON", lat: 43.6532, lon: -79.3832, tz: ["America/Toronto"], chs: ["local8s", "citynewstoronto", "cbsnews247", "nbcnewsnow", "weatherchannel"] },
    { id: "nat", city: "National", state: "US", lat: 39.8283, lon: -98.5795, tz: [], chs: ["local8s", "cbsnews247", "nbcnewsnow", "abcnewslive", "livenow", "pbs", "weatherchannel", "foxweather"] }
  ];

  function byId(id) {
    for (var i = 0; i < MARKETS.length; i++) if (MARKETS[i].id === id) return MARKETS[i];
    return null;
  }

  // Map any 5-digit US ZIP code prefix (000-999) to the nearest Cable market
  function marketForZip(raw) {
    var z = String(raw || "").replace(/\D/g, "");
    if (z.length < 3) return null;
    var p = parseInt(z.slice(0, 3), 10);
    if (p >= 130 && p <= 139) return byId("syr");
    if (p >= 100 && p <= 149) return byId("nyc");
    if (p >= 70 && p <= 89) return byId("nyc");
    if (p >= 10 && p <= 69) return byId("nyc");
    if (p >= 150 && p <= 199) return byId("phi");
    if (p >= 200 && p <= 205) return byId("dc");
    if (p >= 206 && p <= 209) return byId("dc");
    if (p >= 210 && p <= 219) return byId("bal");
    if (p >= 220 && p <= 246) return byId("dc");
    if (p >= 247 && p <= 299) return byId("cha");
    if (p >= 300 && p <= 319) return byId("cha");
    if (p >= 320 && p <= 349) return byId("orl");
    if (p >= 350 && p <= 369) return byId("bhm");
    if (p >= 370 && p <= 399) return byId("cha");
    if (p >= 430 && p <= 449) return byId("cle");
    if (p >= 450 && p <= 452) return byId("cin");
    if (p >= 453 && p <= 455) return byId("day");
    if (p >= 456 && p <= 459) return byId("cin");
    if (p >= 460 && p <= 462) return byId("ind");
    if (p >= 463 && p <= 466) return byId("chi");
    if (p >= 467 && p <= 468) return byId("fwa");
    if (p >= 469 && p <= 474) return byId("ind");
    if (p >= 475 && p <= 477) return byId("evv");
    if (p >= 478 && p <= 479) return byId("ind");
    if (p >= 480 && p <= 499) return byId("det");
    if (p >= 400 && p <= 429) return byId("cin");
    if (p >= 500 && p <= 629) return byId("chi");
    if (p >= 630 && p <= 699) return byId("chi");
    if (p >= 700 && p <= 799) return byId("dfw");
    if (p >= 850 && p <= 865) return byId("phx");
    if (p >= 889 && p <= 898) return byId("las");
    if (p >= 800 && p <= 888) return byId("phx");
    if (p >= 900 && p <= 935) return byId("la");
    if (p >= 936 && p <= 955) return byId("sf");
    if (p >= 956 && p <= 961) return byId("sac");
    if (p >= 962 && p <= 999) return byId("sea");
    return byId("nat");
  }

  function detectByTimezone() {
    try {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      for (var i = 0; i < MARKETS.length; i++) {
        if (MARKETS[i].tz && MARKETS[i].tz.indexOf(tz) >= 0) return MARKETS[i];
      }
      if (/Indiana|Indianapolis/i.test(tz)) return byId("ind");
      if (/Detroit/i.test(tz)) return byId("det");
      if (/Chicago/i.test(tz)) return byId("chi");
      if (/Phoenix/i.test(tz)) return byId("phx");
      if (/Los_Angeles|Pacific/i.test(tz)) return byId("la");
      if (/Toronto/i.test(tz)) return byId("tor");
      if (/New_York|Eastern/i.test(tz)) return byId("nyc");
    } catch (e) {}
    return byId("nat");
  }

  var activeMarket = null;
  var savedZip = "";
  var wxData = null;
  var wxFetching = false;

  function loadInitial() {
    var m = null;
    try {
      var sp = new URLSearchParams(location.search);
      var qZip = sp.get("zip");
      var qCity = sp.get("city");
      if (qZip) {
        m = marketForZip(qZip);
        if (m) {
          savedZip = String(qZip).replace(/\D/g, "").slice(0, 5);
          localStorage.setItem(KEY_MKT, m.id);
          localStorage.setItem(KEY_ZIP, savedZip);
        }
      } else if (qCity) {
        var norm = qCity.toLowerCase().trim();
        for (var i = 0; i < MARKETS.length; i++) {
          if (MARKETS[i].id === norm || MARKETS[i].city.toLowerCase().indexOf(norm) >= 0) {
            m = MARKETS[i];
            break;
          }
        }
        if (m) localStorage.setItem(KEY_MKT, m.id);
      }
      if (!m) {
        var saved = localStorage.getItem(KEY_MKT);
        if (saved) m = byId(saved);
        savedZip = localStorage.getItem(KEY_ZIP) || "";
      }
    } catch (e) {}
    activeMarket = m || detectByTimezone();
  }

  function wmoText(code) {
    var c = +code;
    if (c === 0) return "Clear";
    if (c <= 2) return "Partly Cloudy";
    if (c === 3) return "Cloudy";
    if (c === 45 || c === 48) return "Fog";
    if (c >= 51 && c <= 57) return "Drizzle";
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return "Rain";
    if ((c >= 71 && c <= 77) || (c >= 85 && c <= 86)) return "Snow";
    if (c >= 95) return "Storms";
    return "Fair";
  }

  function fetchWeather(force) {
    if (!activeMarket || wxFetching) return;
    var cacheKey = "cable_wx_" + activeMarket.id;
    if (!force) {
      try {
        var cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
        if (cached && Date.now() - cached.at < 1200000) {
          wxData = cached;
          notifyWeather();
          return;
        }
      } catch (e) {}
    }
    wxFetching = true;
    var m = activeMarket;
    var saveWx = function (temp, desc, hi, lo) {
      if (activeMarket.id !== m.id) return;
      wxData = {
        at: Date.now(),
        city: m.city,
        state: m.state,
        temp: Math.round(temp),
        desc: String(desc || "Clear").slice(0, 22),
        hi: hi != null ? Math.round(hi) : null,
        lo: lo != null ? Math.round(lo) : null
      };
      try { sessionStorage.setItem(cacheKey, JSON.stringify(wxData)); } catch (e) {}
      notifyWeather();
    };
    var tryOpenMeteo = function () {
      var u = "https://api.open-meteo.com/v1/forecast?latitude=" + m.lat + "&longitude=" + m.lon +
        "&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=auto&forecast_days=1";
      fetch(u).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (j && j.current && j.current.temperature_2m != null) {
          var hi = j.daily && j.daily.temperature_2m_max ? j.daily.temperature_2m_max[0] : null;
          var lo = j.daily && j.daily.temperature_2m_min ? j.daily.temperature_2m_min[0] : null;
          saveWx(j.current.temperature_2m, wmoText(j.current.weather_code), hi, lo);
        }
      }).then(function () { wxFetching = false; }, function () { wxFetching = false; });
    };
    // Prefer NWS Weather.gov for US cities (zero rate limits, CORS *), fallback to Open-Meteo
    if (m.state !== "ON") {
      fetch("https://api.weather.gov/points/" + m.lat.toFixed(4) + "," + m.lon.toFixed(4))
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          var fUrl = j && j.properties && j.properties.forecast;
          if (!fUrl) throw new Error("no-nws");
          return fetch(fUrl).then(function (r2) { return r2.ok ? r2.json() : null; });
        })
        .then(function (f) {
          var ps = f && f.properties && f.properties.periods;
          if (!ps || !ps.length) throw new Error("no-periods");
          var p0 = ps[0], p1 = ps[1] || p0;
          var hi = Math.max(p0.temperature, p1.temperature);
          var lo = Math.min(p0.temperature, p1.temperature);
          saveWx(p0.temperature, p0.shortForecast || "Fair", hi, lo);
          wxFetching = false;
        })
        .catch(function () { tryOpenMeteo(); });
    } else {
      tryOpenMeteo();
    }
  }


  function resolveChannels(mkt) {
    mkt = mkt || activeMarket; var S = X.S; if (!S || !mkt) return [];
    return mkt.chs.map(function (id) { return S.chById[id]; }).filter(Boolean);
  }
  function notifyWeather() {
    X.emit("cable-local-change", { market: activeMarket, weather: wxData });
    var t = activeMarket ? activeMarket.city + (wxData ? " \u00b7 " + wxText() : ", " + activeMarket.state) : "";
    X.$$("[data-local-wx]").forEach(function (e) { e.textContent = t; });
    var w = X.$(".sd5 .sd5-wx"); if (w && wxData) w.textContent = wxText();
  }
  function wxText() {
    if (!wxData) return "";
    var s = wxData.temp + "\u00b0F " + wxData.desc;
    if (wxData.hi != null && wxData.lo != null) s += " (H " + wxData.hi + "\u00b0 / L " + wxData.lo + "\u00b0)";
    return s;
  }
  function setMarket(id, save, quiet) {
    var m = byId(id); if (!m) return activeMarket;
    activeMarket = m; wxData = null;
    if (save !== false) { try { localStorage.setItem(KEY_MKT, m.id); } catch (e) {} }
    fetchWeather(false);
    X.emit("cable-local-change", { market: m, weather: wxData });
    if (!quiet) X.toast("Local Smart Dial: " + m.city + ", " + m.state);
    refresh();
    return m;
  }
  /* re-draw what shows the market (Home row, the guide when it is on My Locals, Settings) */
  function refresh() {
    var h = location.hash;
    if (/^#\/?$|^#\/home/.test(h) || !h) homeRow(true);
    else if (/^#\/live\?.*cat=local/.test(h)) location.replace("#/live?cat=local&m=" + (activeMarket ? activeMarket.id : ""));
    else if (X.renderSettings) X.renderSettings();
  }

  /* ---------- picker (a Prism layer: touch, mouse, keyboard and D-pad) ---------- */
  var LY = null;
  function openPicker() {
    if (LY) return;
    var S = X.S || { chById: {} };
    var cards = MARKETS.map(function (m) {
      var names = m.chs.map(function (id) { var c = S.chById[id]; return c ? (c.call || c.name) : null; }).filter(Boolean).slice(0, 4);
      var cur = m.id === activeMarket.id;
      return '<button type="button" class="sd5-card' + (cur ? " on" : "") + '" data-lp="' + m.id + '"' + (cur ? " data-first" : "") + '><b>' + X.esc(m.city) + '<i>' + X.esc(m.state) + "</i></b><small>" +
        (names.length ? X.esc(names.join(" \u00b7 ")) : m.chs.length + " local channels") + "</small>" + (cur ? '<em>Current</em>' : "") + "</button>";
    }).join("");
    LY = X.layer("sd5", '<div class="sd5-box"><div class="sd5-hd"><div><h2>Local Smart Dial</h2><p class="dv5-sub">Pick your city or enter a 5-digit US ZIP code to pin your local CBS, NBC, ABC, FOX &amp; weather stations.</p></div>' +
      '<button type="button" class="btn sec" data-lp-close="1">Done</button></div>' +
      '<form class="sd5-bar" autocomplete="off"><input class="dv5-in sd5-zip" inputmode="numeric" maxlength="5" placeholder="ZIP code (e.g. 46204)" aria-label="ZIP code" value="' + X.esc(savedZip) + '">' +
      '<button type="submit" class="btn sec">Match ZIP</button><button type="button" class="btn sec" data-lp-auto="1">Auto-Detect</button><span class="sd5-wx">' + X.esc(wxData ? wxText() : "Live local weather") + "</span></form>" +
      '<div class="sd5-grid">' + cards + "</div>" + (X.IS_TV ? "" : '<p class="sd5-foot">Shortcut: press L anytime.</p>') + "</div>", { back: closePicker });
    var el = LY.el;
    el.addEventListener("submit", function (ev) { ev.preventDefault(); applyZip(); });
    el.addEventListener("click", function (ev) {
      if (ev.target === el || ev.target.closest("[data-lp-close]")) return closePicker();
      if (ev.target.closest("[data-lp-auto]")) { savedZip = ""; try { localStorage.removeItem(KEY_ZIP); } catch (e) {} var a = detectByTimezone(); closePicker(); setMarket(a.id, true, false); return; }
      var card = ev.target.closest("[data-lp]");
      if (card) { savedZip = ""; try { localStorage.removeItem(KEY_ZIP); } catch (e) {} var id = card.getAttribute("data-lp"); closePicker(); setMarket(id, true, false); }
    });
    X.focusFirst(el);
    var f = X.$(".sd5-card.on", el); if (f && f.scrollIntoView) f.scrollIntoView({ block: "center" });
  }
  function applyZip() {
    var i = LY && X.$(".sd5-zip", LY.el), val = ((i && i.value) || "").replace(/\D/g, "").slice(0, 5);
    if (val.length < 3) return X.toast("Enter a 5-digit US ZIP code");
    var m = marketForZip(val); if (!m) return;
    savedZip = val; try { localStorage.setItem(KEY_ZIP, savedZip); } catch (e) {}
    closePicker(); setMarket(m.id, true, false);
  }
  function closePicker() { if (!LY) return; var l = LY; LY = null; l.close(); }

  /* ---------- Home row ---------- */
  function homeRow(again) {
    var anchor = X.$(".v-home #live-rail") || X.$(".v-home .rails > .rail:nth-of-type(3)");
    var old = X.$("#sd5-rail"); if (old && !again) return; if (old) old.remove();
    if (!anchor) return;
    var list = resolveChannels(); if (!list.length) return;
    var sec = D.createElement("section"); sec.className = "rail in"; sec.id = "sd5-rail";
    var t = X.now();
    sec.innerHTML = '<div class="rail-h"><h2>Local Smart Dial <small class="sd5-city" data-local-wx="1">' + X.esc(activeMarket.city + (wxData ? " \u00b7 " + wxText() : ", " + activeMarket.state)) + '</small></h2><button type="button" class="chip sd5-change" data-sd="pick">Change City</button></div><div class="row">' +
      list.map(function (c) { return card(c, t); }).join("") + "</div>";
    anchor.parentNode.insertBefore(sec, anchor.nextSibling);
    sec.querySelector("[data-sd]").addEventListener("click", function () { openPicker(); });
    if (X.guideData) X.guideData(t).then(function () { var r = X.$("#sd5-rail .row"); if (r) r.innerHTML = list.map(function (c) { return card(c, X.now()); }).join(""); })["catch"](function () {});
  }
  function card(c, t) {
    var p = X.progAt ? X.progAt(c.id, t) : null, pct = p && p.s ? Math.min(100, (t - p.s) / (p.e - p.s) * 100) : 0;
    return '<button class="lcard" data-ch="' + c.id + '" aria-label="Watch ' + X.esc(c.name) + ' live"><div class="lt"><span class="live">LIVE</span>' + (c.logo ? '<img alt="" loading="lazy" src="' + X.esc(c.logo) + '">' : "<b>" + X.esc(c.name) + "</b>") +
      '</div><div class="lb"><b>' + X.esc(p ? p.ti : c.name) + "</b><small>" + c.n + " \u00b7 " + X.esc(c.name) + (p && p.e ? " \u00b7 until " + X.clock(p.e) : "") + "</small>" + (p && p.s ? '<div class="bar"><i style="width:' + pct.toFixed(1) + '%"></i></div>' : "") + "</div></button>";
  }
  function onRoute() { setTimeout(function () { if (X.$(".v-home") && !X.$("#sd5-rail")) homeRow(false); }, 30); }
  W.addEventListener("hashchange", onRoute);
  W.addEventListener("p5:ready", onRoute);
  W.addEventListener("p5:close", onRoute);

  /* ---------- Live TV chip, Settings row, L key ---------- */
  X.guideCats.push({ id: "local", label: "\ud83d\udccd My Locals", ids: function () { return activeMarket ? activeMarket.chs.slice() : []; } });
  X.dev.rows.push(function () { return { label: "Local Smart Dial", sub: "Your city\u2019s local stations and weather, on Home and in the guide (My Locals).", value: api.label(), act: openPicker, id: "set-local" }; });
  W.addEventListener("keydown", function (ev) {
    if (LY || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var tag = (ev.target && ev.target.tagName) || "";
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || X.$(".pfl") || (X.player && X.player())) return;
    if ((ev.key === "l" || ev.key === "L") && X.ready) { ev.preventDefault(); openPicker(); }
  });
  /* Android / Fire TV back button */
  var prevBack = W.__cableBack;
  W.__cableBack = function () { if (LY) { closePicker(); return "handled"; } return typeof prevBack === "function" ? prevBack() : null; };

  loadInitial();
  setTimeout(function () { fetchWeather(false); }, 1200);
  setInterval(function () { fetchWeather(true); }, 1200000);
  var api = {
    MARKETS: MARKETS,
    get: function () { return activeMarket; },
    channelIds: function () { return activeMarket ? activeMarket.chs.slice() : []; },
    channels: function () { return resolveChannels(activeMarket); },
    shortLabel: function () { return activeMarket.city + ", " + activeMarket.state; },
    label: function () { var n = resolveChannels(activeMarket).length || activeMarket.chs.length; return activeMarket.city + ", " + activeMarket.state + " \u00b7 " + n + " stations"; },
    weather: function () { return wxData; },
    weatherText: wxText,
    setMarket: setMarket,
    setZip: function (z) { var m = marketForZip(z); if (m) { savedZip = String(z).replace(/\D/g, "").slice(0, 5); try { localStorage.setItem(KEY_ZIP, savedZip); } catch (e) {} return setMarket(m.id, true, false); } return null; },
    open: openPicker, close: closePicker, isOpen: function () { return !!LY; }
  };
  X.local = W.CABLE_LOCAL = api;
})(window, document);
