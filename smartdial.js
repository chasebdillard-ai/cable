/* Cable Local Smart Dial (2026-12-08):
   Auto-detects or lets you pick your hometown market / 5-digit US ZIP code,
   surfaces your real local CBS / NBC / ABC / FOX / CW / PBS / Weather stations
   into a dedicated "My Locals" Guide filter + Home row, and fetches live local
   weather (NWS Weather.gov + Open-Meteo fallback) for the Home header and
   BottomLine Ticker. Exposes window.CABLE_LOCAL. */
(function (W, D) {
  "use strict";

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

  function resolveChannels(mkt) {
    mkt = mkt || activeMarket;
    var chs = (W.CABLE && W.CABLE.CH) || [];
    if (!chs.length) return [];
    var byKey = {};
    for (var i = 0; i < chs.length; i++) byKey[chs[i].id] = chs[i];
    var out = [];
    for (var j = 0; j < mkt.chs.length; j++) {
      var c = byKey[mkt.chs[j]];
      if (c) out.push(c);
    }
    return out;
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

  function notifyWeather() {
    try { W.dispatchEvent(new CustomEvent("cable-local-change", { detail: { market: activeMarket, weather: wxData } })); } catch (e) {}
    var el = D.querySelector("#local-picker .lp-wx");
    if (el && wxData) el.textContent = wxText();
    var hp = D.querySelector("[data-local-wx]");
    if (hp && wxData) hp.textContent = activeMarket.city + " · " + wxText();
  }

  function wxText() {
    if (!wxData) return "";
    var s = wxData.temp + "\u00b0F " + wxData.desc;
    if (wxData.hi != null && wxData.lo != null) s += " (H " + wxData.hi + "\u00b0 / L " + wxData.lo + "\u00b0)";
    return s;
  }

  function toast(msg, ms) {
    var el = D.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, ms || 2500);
  }

  function setMarket(id, save, quiet) {
    var m = byId(id);
    if (!m) return activeMarket;
    activeMarket = m;
    wxData = null;
    if (save !== false) {
      try { localStorage.setItem(KEY_MKT, m.id); } catch (e) {}
    }
    fetchWeather(false);
    try { W.dispatchEvent(new CustomEvent("cable-local-change", { detail: { market: m, weather: wxData } })); } catch (e) {}
    if (!quiet) toast("Local Smart Dial: " + m.city + ", " + m.state, 2400);
    // Refresh current screen if Home, Guide (My Locals), or Settings
    try {
      if (W.CABLE && W.CABLE.S) {
        var md = W.CABLE.S.mode;
        if (md === "settings" && W.CABLE.openSettings) W.CABLE.openSettings();
        else if (md === "home" && W.CABLE.openHome) W.CABLE.openHome();
        else if (md === "guide" && W.CABLE.openGuide) W.CABLE.openGuide();
      }
    } catch (e) {}
    return m;
  }

  // ---------- Visual Local Smart Dial Picker Modal ----------
  var modal = null;
  var focusIdx = 0;

  function updateFocus() {
    if (!modal) return;
    var cards = modal.querySelectorAll(".lp-card");
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.toggle("focus", i === focusIdx);
    }
    if (cards[focusIdx]) {
      try { cards[focusIdx].scrollIntoView({ block: "nearest" }); } catch (e) {}
    }
  }

  function openPicker() {
    if (modal) return;
    focusIdx = 0;
    for (var i = 0; i < MARKETS.length; i++) {
      if (MARKETS[i].id === activeMarket.id) { focusIdx = i; break; }
    }
    var chMap = {};
    var allCh = (W.CABLE && W.CABLE.CH) || [];
    for (var k = 0; k < allCh.length; k++) chMap[allCh[k].id] = allCh[k];

    var cardsHtml = MARKETS.map(function (m, idx) {
      var names = [];
      for (var j = 0; j < m.chs.length; j++) {
        var c = chMap[m.chs[j]];
        if (c && names.length < 4) names.push(c.call || c.name);
      }
      var cur = m.id === activeMarket.id ? " cur" : "";
      return '<button type="button" class="lp-card' + cur + '" data-lp="' + m.id + '" data-li="' + idx + '">' +
        '<div class="lp-ct"><span class="lp-city">' + m.city + '</span><span class="lp-st">' + m.state + '</span></div>' +
        '<div class="lp-chs">' + (names.length ? names.join(" · ") : m.chs.length + " local channels") + '</div>' +
      '</button>';
    }).join("");

    modal = D.createElement("div");
    modal.id = "local-picker";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", "Local Smart Dial");
    modal.innerHTML =
      '<div class="lp-box">' +
        '<div class="lp-hd">' +
          '<div><h2>Local Smart Dial</h2><p>Pick your city or enter a 5-digit US ZIP code to pin your local CBS, NBC, ABC, FOX, PBS &amp; Weather stations.</p></div>' +
          '<button type="button" class="lp-close" data-lp-close="1">Done</button>' +
        '</div>' +
        '<div class="lp-bar">' +
          '<input type="text" class="lp-zip" inputmode="numeric" maxlength="5" placeholder="Enter 5-digit ZIP (e.g. 46204, 60601, 10001)" value="' + savedZip + '">' +
          '<button type="button" class="lp-zip-btn" data-lp-zip="1">Match ZIP</button>' +
          '<button type="button" class="lp-auto" data-lp-auto="1">Auto-Detect</button>' +
          '<span class="lp-wx">' + (wxData ? wxText() : "Live local weather ready") + '</span>' +
        '</div>' +
        '<div class="lp-grid">' + cardsHtml + '</div>' +
        '<div class="lp-foot"><span>\u25c0\u25b2\u25bc\u25b6 Pick city &middot; OK Apply &middot; Back Close</span><span>Shortcut: press L anytime</span></div>' +
      '</div>';

    D.body.appendChild(modal);
    updateFocus();

    var zipInput = modal.querySelector(".lp-zip");
    var applyZip = function () {
      var val = (zipInput.value || "").replace(/\D/g, "").slice(0, 5);
      if (val.length < 3) {
        toast("Enter a 5-digit US ZIP code", 2000);
        return;
      }
      var m = marketForZip(val);
      if (m) {
        savedZip = val;
        try { localStorage.setItem(KEY_ZIP, savedZip); } catch (e) {}
        closePicker();
        setMarket(m.id, true, false);
      }
    };

    modal.addEventListener("click", function (ev) {
      if (ev.target === modal || ev.target.closest("[data-lp-close]")) {
        closePicker();
        return;
      }
      if (ev.target.closest("[data-lp-zip]")) {
        applyZip();
        return;
      }
      if (ev.target.closest("[data-lp-auto]")) {
        savedZip = "";
        try { localStorage.removeItem(KEY_ZIP); } catch (e) {}
        var auto = detectByTimezone();
        closePicker();
        setMarket(auto.id, true, false);
        return;
      }
      var card = ev.target.closest("[data-lp]");
      if (card) {
        savedZip = "";
        try { localStorage.removeItem(KEY_ZIP); } catch (e) {}
        var id = card.dataset.lp;
        closePicker();
        setMarket(id, true, false);
      }
    });

    zipInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") {
        ev.preventDefault();
        ev.stopPropagation();
        applyZip();
      }
    });

    W.addEventListener("keydown", onModalKey, true);
  }

  function closePicker() {
    if (!modal) return;
    W.removeEventListener("keydown", onModalKey, true);
    if (modal.parentNode) modal.parentNode.removeChild(modal);
    modal = null;
  }

  function onModalKey(ev) {
    if (!modal) return;
    var active = D.activeElement;
    var inInput = active && active.tagName === "INPUT";
    var k = ev.key || "";
    var kc = ev.keyCode || 0;
    if (k === "Escape" || k === "GoBack" || kc === 27 || kc === 4 || (k === "Backspace" && !inInput)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      closePicker();
      return;
    }
    if (inInput) return;
    var cols = W.innerWidth <= 460 ? 1 : (W.innerWidth <= 760 ? 2 : 3);
    if (k === "ArrowRight" || kc === 39) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      focusIdx = (focusIdx + 1) % MARKETS.length;
      updateFocus();
    } else if (k === "ArrowLeft" || kc === 37) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      focusIdx = (focusIdx - 1 + MARKETS.length) % MARKETS.length;
      updateFocus();
    } else if (k === "ArrowDown" || kc === 40) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      focusIdx = Math.min(MARKETS.length - 1, focusIdx + cols);
      updateFocus();
    } else if (k === "ArrowUp" || kc === 38) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      focusIdx = Math.max(0, focusIdx - cols);
      updateFocus();
    } else if (k === "Enter" || kc === 13 || kc === 23) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      var chosen = MARKETS[focusIdx];
      closePicker();
      if (chosen) setMarket(chosen.id, true, false);
    }
  }

  // Global 'L' shortcut to open Local Smart Dial
  W.addEventListener("keydown", function (ev) {
    if (modal || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var tag = (ev.target && ev.target.tagName) || "";
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (ev.key === "l" || ev.key === "L") {
      if (W.CABLE_THEME && W.CABLE_THEME.isOpen && W.CABLE_THEME.isOpen()) return;
      if (W.CABLE && W.CABLE.S && W.CABLE.S.started) {
        ev.preventDefault();
        openPicker();
      }
    }
  });

  // Hook Android/Fire TV back button
  var prevBack = W.__cableBack;
  W.__cableBack = function () {
    if (modal) { closePicker(); return "handled"; }
    return typeof prevBack === "function" ? prevBack() : null;
  };

  loadInitial();
  setTimeout(function () { fetchWeather(false); }, 1200);
  setInterval(function () { fetchWeather(true); }, 1200000);

  W.CABLE_LOCAL = {
    MARKETS: MARKETS,
    get: function () { return activeMarket; },
    channelIds: function () { return activeMarket ? activeMarket.chs.slice() : []; },
    channels: function () { return resolveChannels(activeMarket); },
    shortLabel: function () { return activeMarket.city + ", " + activeMarket.state; },
    label: function () {
      var n = resolveChannels(activeMarket).length || activeMarket.chs.length;
      return activeMarket.city + ", " + activeMarket.state + " · " + n + " stations";
    },
    weather: function () { return wxData; },
    weatherText: wxText,
    setMarket: setMarket,
    setZip: function (z) {
      var m = marketForZip(z);
      if (m) {
        savedZip = String(z).replace(/\D/g, "").slice(0, 5);
        try { localStorage.setItem(KEY_ZIP, savedZip); } catch (e) {}
        return setMarket(m.id, true, false);
      }
      return null;
    },
    open: openPicker,
    close: closePicker,
    isOpen: function () { return !!modal; }
  };
})(window, document);
