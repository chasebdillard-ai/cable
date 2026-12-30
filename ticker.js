/* Cable BottomLine Ticker (2026-12-08):
   Authentic ESPN BottomLine / Cable News / Prevue live scrolling crawl at the
   bottom of Live TV:
   - Live Sports Scores (ESPN public JSON scoreboards: NFL, NBA, MLB, NHL)
   - Local Weather (from window.CABLE_LOCAL / Local Smart Dial)
   - On Cable Now & Up Next (live from window.CABLE.CH)
   - Breaking News Headlines (live news feeds on Cable)
   Fully era-styled across Modern, Retro '80s, Retro '90s, and Retro 2000s.
   Exposes window.CABLE_TICKER. Shortcut: press B anytime in Live TV. */
(function (W, D) {
  "use strict";

  var KEY = "cable_ticker_mode";
  var MODES = [
    ["all", "On · All"],
    ["sports", "Sports & Weather"],
    ["cable", "Guide & Weather"],
    ["off", "Off"]
  ];

  var ESPN_LEAGUES = [
    { tag: "NFL", url: "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard" },
    { tag: "NBA", url: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard" },
    { tag: "NHL", url: "https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard" },
    { tag: "MLB", url: "https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard" }
  ];

  var mode = "all";
  try {
    var saved = localStorage.getItem(KEY);
    if (saved && MODES.some(function (m) { return m[0] === saved; })) mode = saved;
  } catch (e) {}

  var bar = null;
  var sportsItems = [];
  var lastSportsFetch = 0;

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function toast(msg, ms) {
    var el = D.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, ms || 2200);
  }

  function clockNow() {
    var d = new Date();
    var h = d.getHours(), m = d.getMinutes();
    var ap = h >= 12 ? "P" : "A";
    h = h % 12 || 12;
    return h + ":" + (m < 10 ? "0" : "") + m + ap;
  }

  function fetchScores(force) {
    if (!force && Date.now() - lastSportsFetch < 180000) return;
    lastSportsFetch = Date.now();
    var acc = [];
    Promise.all(ESPN_LEAGUES.map(function (lg) {
      return fetch(lg.url).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (!j || !j.events || !j.events.length) return;
        j.events.slice(0, 5).forEach(function (ev) {
          var comp = ev.competitions && ev.competitions[0];
          if (!comp || !comp.competitors || comp.competitors.length < 2) return;
          var away = comp.competitors.filter(function (c) { return c.homeAway === "away"; })[0] || comp.competitors[1];
          var home = comp.competitors.filter(function (c) { return c.homeAway === "home"; })[0] || comp.competitors[0];
          var aAbbr = away.team && (away.team.abbreviation || away.team.shortDisplayName) || "";
          var hAbbr = home.team && (home.team.abbreviation || home.team.shortDisplayName) || "";
          var st = comp.status && comp.status.type;
          var detail = (st && (st.shortDetail || st.description)) || "";
          var state = (st && st.state) || "pre";
          var txt = state === "pre"
            ? (aAbbr + " @ " + hAbbr + " · " + detail)
            : (aAbbr + " " + (away.score || "0") + " - " + hAbbr + " " + (home.score || "0") + " (" + detail + ")");
          acc.push({ cls: "sc", tag: lg.tag, text: txt, pri: state === "in" ? 0 : (state === "post" ? 1 : 2) });
        });
      }).catch(function () {});
    })).then(function () {
      if (acc.length) {
        acc.sort(function (a, b) { return a.pri - b.pri; });
        sportsItems = acc.slice(0, 14);
        renderItems();
      }
    });
  }

  function buildCableItems() {
    var out = [];
    var chs = (W.CABLE && W.CABLE.CH) || [];
    if (!chs.length) return out;
    // Featured live sports, movies, and news channels on Cable
    var picks = ["foxsports", "cbssportshq", "nbcsportsnow", "golazo", "abcnewslive", "cbsnews247", "nbcnewsnow", "livenow", "weatherchannel", "moviesphere", "ion", "wwe"];
    var byId = {};
    for (var i = 0; i < chs.length; i++) byId[chs[i].id] = chs[i];
    // Include Local Smart Dial's top 2 stations!
    if (W.CABLE_LOCAL && W.CABLE_LOCAL.channelIds) {
      var locals = W.CABLE_LOCAL.channelIds().slice(0, 2);
      picks = locals.concat(picks);
    }
    var seen = {};
    for (var j = 0; j < picks.length; j++) {
      var c = byId[picks[j]];
      if (!c || seen[c.id]) continue;
      seen[c.id] = 1;
      var desc = c.tag ? c.tag.replace(/^Live:\s*/i, "").split(" - ")[0].slice(0, 56) : c.name;
      out.push({
        cls: /news|local|wthr|wcbs|wnbc|kcbs|knbc|wbbm|ktvu|kpix|kgo|wesh|king|wdiv|wmar|wttg|wcpo/i.test(c.id) ? "nw" : "on",
        tag: "CH " + c.n,
        text: c.name + (desc && desc !== c.name ? " · " + desc : ""),
        chIdx: c.idx
      });
      if (out.length >= 10) break;
    }
    return out;
  }

  function buildItems() {
    var items = [];
    // 1. Local Smart Dial weather
    if (W.CABLE_LOCAL) {
      var m = W.CABLE_LOCAL.get();
      var wt = W.CABLE_LOCAL.weatherText();
      if (m) {
        items.push({
          cls: "wx",
          tag: "LOCAL WX",
          text: m.city.toUpperCase() + ", " + m.state + (wt ? " · " + wt : " · Local Smart Dial Ready (Press L)")
        });
      }
    }
    // 2. Live Sports Scores
    if ((mode === "all" || mode === "sports") && sportsItems.length) {
      items = items.concat(sportsItems);
    }
    // 3. On Cable Now & Local Channels
    if (mode === "all" || mode === "cable") {
      items = items.concat(buildCableItems());
    }
    if (!items.length) {
      items.push({ cls: "on", tag: "CABLE", text: "Free Live TV · 368 Channels · Press G for Guide · Press P for PiP · Press T for Cable Era Themes" });
    }
    return items;
  }

  function ensureBar() {
    if (bar) return;
    bar = D.createElement("div");
    bar.id = "cable-ticker";
    bar.hidden = true;
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Cable BottomLine Ticker");
    bar.innerHTML =
      '<div class="tk-brand"><i class="tk-dot"></i><span>BOTTOMLINE</span><span class="tk-time">' + clockNow() + '</span></div>' +
      '<div class="tk-track"><div class="tk-rail"></div></div>' +
      '<button type="button" class="tk-x" title="Hide BottomLine Ticker (Press B)" aria-label="Hide ticker">\u2715</button>';
    D.body.appendChild(bar);

    bar.querySelector(".tk-x").addEventListener("click", function (ev) {
      ev.stopPropagation();
      setMode("off", false);
    });

    bar.addEventListener("click", function (ev) {
      var item = ev.target.closest("[data-tk-ch]");
      if (item && W.CABLE && W.CABLE.tune) {
        var idx = parseInt(item.dataset.tkCh, 10);
        if (!isNaN(idx)) {
          W.CABLE.tune(idx);
          toast("Tuned from BottomLine", 1600);
        }
      }
    });
  }

  function renderItems() {
    if (!bar) return;
    var items = buildItems();
    var html = items.map(function (it) {
      var tuneAttr = it.chIdx != null ? ' data-tk-ch="' + it.chIdx + '"' : "";
      var tuneCls = it.chIdx != null ? " tune" : "";
      return '<span class="tk-item' + tuneCls + '"' + tuneAttr + '>' +
        '<span class="tk-tag ' + it.cls + '">' + esc(it.tag) + '</span>' +
        '<span class="tk-txt">' + esc(it.text) + '</span>' +
        '<span class="tk-sep">\u2022</span>' +
      '</span>';
    }).join("");
    var rail = bar.querySelector(".tk-rail");
    if (!rail) return;
    // Duplicate seamlessly for infinite loop
    rail.innerHTML = html + html;
    // Scale duration cleanly to content length (~75 px/s)
    var totalChars = items.reduce(function (n, it) { return n + it.text.length + it.tag.length + 6; }, 0);
    var dur = Math.max(24, Math.min(140, Math.round(totalChars * 0.145)));
    rail.style.setProperty("--tk-dur", dur + "s");
  }

  function syncVisibility() {
    ensureBar();
    var tv = D.getElementById("tv");
    var isLive = !!(tv && tv.getAttribute("data-mode") === "tv");
    var show = isLive && mode !== "off";
    bar.hidden = !show;
    D.body.classList.toggle("has-ticker", show);
    if (show) {
      var clk = bar.querySelector(".tk-time");
      if (clk) clk.textContent = clockNow();
      fetchScores(false);
      renderItems();
    }
  }

  function labelFor(m) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i][0] === m) return MODES[i][1];
    return "On · All";
  }

  function setMode(m, quiet) {
    if (!MODES.some(function (x) { return x[0] === m; })) m = "all";
    mode = m;
    try { localStorage.setItem(KEY, mode); } catch (e) {}
    syncVisibility();
    if (!quiet) toast("BottomLine Ticker: " + labelFor(mode), 2000);
    try {
      if (W.CABLE && W.CABLE.S && W.CABLE.S.mode === "settings" && W.CABLE.openSettings) {
        W.CABLE.openSettings();
      }
    } catch (e) {}
  }

  function cycleMode(dir) {
    var idx = 0;
    for (var i = 0; i < MODES.length; i++) if (MODES[i][0] === mode) { idx = i; break; }
    var next = MODES[(idx + (dir || 1) + MODES.length) % MODES.length][0];
    setMode(next, false);
  }

  function toggleMode() {
    setMode(mode === "off" ? "all" : "off", false);
  }

  // Observe #tv[data-mode] so ticker only shows during Live TV
  function init() {
    ensureBar();
    var tv = D.getElementById("tv");
    if (tv && W.MutationObserver) {
      new MutationObserver(syncVisibility).observe(tv, { attributes: true, attributeFilter: ["data-mode"] });
    }
    syncVisibility();
    setInterval(function () {
      if (bar && !bar.hidden) {
        var clk = bar.querySelector(".tk-time");
        if (clk) clk.textContent = clockNow();
      }
    }, 15000);
    setInterval(function () {
      if (bar && !bar.hidden) fetchScores(true);
    }, 240000);
  }

  W.addEventListener("cable-local-change", function () {
    if (bar && !bar.hidden) renderItems();
  });

  // Global 'B' shortcut to toggle BottomLine Ticker
  W.addEventListener("keydown", function (ev) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var tag = (ev.target && ev.target.tagName) || "";
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (ev.key === "b" || ev.key === "B") {
      if (W.CABLE_THEME && W.CABLE_THEME.isOpen && W.CABLE_THEME.isOpen()) return;
      if (W.CABLE_LOCAL && W.CABLE_LOCAL.isOpen && W.CABLE_LOCAL.isOpen()) return;
      if (W.CABLE && W.CABLE.S && W.CABLE.S.started) {
        ev.preventDefault();
        toggleMode();
      }
    }
  });

  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", init);
  else init();

  W.CABLE_TICKER = {
    MODES: MODES,
    mode: function () { return mode; },
    label: function () { return labelFor(mode); },
    setMode: setMode,
    cycle: cycleMode,
    toggle: toggleMode,
    refresh: function () { fetchScores(true); renderItems(); }
  };
})(window, document);
