/* WBAL off-air slate (2026-12-10, Chase): WBAL-TV 11's live feed only runs during newscasts; between them its uplynk
   variants answer 403 and the player shows "Technical difficulties". While WBAL (ch 1056) is tuned and the feed is dark,
   cover the picture with the WBAL logo centred, "Next live broadcast" time, and Christmas lounge music (SomaFM Christmas Lounge).
   Checks the real feed every 45 s; the moment it answers again the slate drops and the channel is retuned. */
(function () {
  var W = window, D = document, CH = "wbal";
  var MASTER = "https://content.uplynk.com/channel/f9fd500c186f416fa4a5edeec26b52ae.m3u8";
  var MUSIC = ["https://ice6.somafm.com/christmas-128-aac", "https://ice4.somafm.com/christmas-128-aac", "https://ice2.somafm.com/christmas-128-aac", "https://ice6.somafm.com/christmas-128-mp3", "https://ice1.somafm.com/christmas-128-mp3"];
  // WBAL-TV 11 News live newscasts, Eastern time [hour, minute]
  var WEEKDAY = [[4, 30], [5, 0], [6, 0], [12, 0], [17, 0], [18, 0], [22, 0], [23, 0]];
  var WEEKEND = [[5, 0], [9, 0], [18, 0], [22, 0], [23, 0]];
  var css = "#wbslate{position:absolute;inset:0;z-index:6;display:none;flex-direction:column;align-items:center;justify-content:center;gap:1.1em;"
    + "background:radial-gradient(ellipse at 50% 42%,#1c3566 0%,#0c1830 55%,#060b16 100%);color:#fff;text-align:center;font-size:14px;pointer-events:auto}"
    + "#wbslate.on{display:flex}"
    + "#wbslate img{width:38%;max-width:30em;height:auto;filter:drop-shadow(0 .2em .6em rgba(0,0,0,.6))}"
    + "#wbslate .k{font:700 .95em/1.2 var(--disp,system-ui),sans-serif;letter-spacing:.22em;text-transform:uppercase;color:#9fb6e6}"
    + "#wbslate .t{font:800 2.1em/1.1 var(--disp,system-ui),sans-serif;letter-spacing:.02em}"
    + "#wbslate .m{font:600 .9em/1.3 system-ui,sans-serif;color:#c9d6f2;opacity:.85}"
    + "#wbslate .m:before{content:'\\266B  '}"
    + "html.wbs #toast{visibility:hidden}";
  var st = D.createElement("style"); st.textContent = css; D.head.appendChild(st);
  var el = null, on = false, dark = false, lastCheck = 0, checking = false, au = null, mi = 0, wasHere = false;

  function etOffset(d) { // ms to add to a UTC instant to get Eastern wall time
    var p = {}; new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" })
      .formatToParts(d).forEach(function (x) { p[x.type] = +x.value; });
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d.getTime() / 1000) * 1000;
  }
  function nextLive() {
    var now = new Date(), off = etOffset(now), et = new Date(now.getTime() + off);
    for (var k = 0; k < 3; k++) {
      var day = new Date(Date.UTC(et.getUTCFullYear(), et.getUTCMonth(), et.getUTCDate() + k));
      var wd = day.getUTCDay(), list = (wd === 0 || wd === 6) ? WEEKEND : WEEKDAY;
      for (var i = 0; i < list.length; i++) {
        var t = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), list[i][0], list[i][1]) - off;
        if (t > now.getTime() + 60000) return new Date(t);
      }
    }
    return null;
  }
  function label(d) {
    if (!d) return "Later today";
    var s = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s/g, "\u202f");
    var today = new Date(), tm = new Date(today.getTime() + 864e5);
    if (d.toDateString() === today.toDateString()) return s;
    if (d.toDateString() === tm.toDateString()) return (d.getHours() < 12 && today.getHours() >= 18 ? "Tomorrow " : "") + s;
    return d.toLocaleDateString([], { weekday: "long" }) + " " + s;
  }
  function build() {
    var sc = D.getElementById("screen"); if (!sc) return null;
    el = D.createElement("div"); el.id = "wbslate";
    el.innerHTML = '<img src="logos/wbal.png" alt="WBAL-TV 11" decoding="async"><div class="k">Next live broadcast</div><div class="t"></div><div class="m">Holiday music while you wait</div>';
    sc.appendChild(el); size(); return el;
  }
  function size() {
    var sc = D.getElementById("screen"); if (!sc || !el) return;
    var w = sc.clientWidth, h = sc.clientHeight, vw = Math.min(w, h * 16 / 9);
    el.style.fontSize = Math.max(8, Math.min(26, vw * 0.022)).toFixed(2) + "px";
  }
  function vid() { return D.querySelector("#screen video"); }
  function music(v) {
    if (v) {
      if (!au) { au = new Audio(); au.preload = "none"; au.onerror = function () { if (on && ++mi < MUSIC.length) { au.src = MUSIC[mi]; au.play().catch(function () {}); } }; }
      if (!au.src) { mi = 0; au.src = MUSIC[0]; }
      var vv = vid(); au.muted = !!(vv && vv.muted && !W.__cableUnmuted);
      au.volume = 0.6; au.play().catch(function () {});
    } else if (au) { au.pause(); au.removeAttribute("src"); try { au.load(); } catch (e) {} }
  }
  function unlock() { // first tap/click anywhere unmutes the music (iOS needs a gesture)
    W.__cableUnmuted = true; if (on && au) { au.muted = false; au.play().catch(function () {}); }
  }
  D.addEventListener("click", unlock, true); D.addEventListener("touchend", unlock, true); D.addEventListener("keydown", unlock, true);

  function here() {
    var C = W.CABLE; if (!C || !C.S || !C.S.started || C.S.vod) return false;
    if (C.S.mode && C.S.mode !== "tv") return false;
    var c = C.CH && C.CH[C.S.ch]; return !!(c && c.id === CH);
  }
  function check() {
    if (checking) return; checking = true; lastCheck = Date.now();
    fetch(MASTER + "?_=" + Date.now(), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw 0; return r.text();
    }).then(function (txt) {
      var v = (txt.split("\n").filter(function (l) { return l && l[0] !== "#"; })[0] || "").trim();
      if (!v) throw 0;
      return fetch(v, { cache: "no-store" }).then(function (r) { return r.ok; }, function () { return false; });
    }).then(function (live) { set(!live); }, function () { set(true); })
      .then(function () { checking = false; }, function () { checking = false; });
  }
  function set(isDark) {
    var was = dark; dark = isDark; apply();
    if (was && !isDark && here()) { // feed came back: retune so the newscast starts right away
      try { var C = W.CABLE; if (C && C.tune) C.tune(C.S.ch); else if (C && C.go) C.go(C.S.ch); } catch (e) {}
    }
  }
  function apply() {
    var v = dark && here() && !D.hidden;
    if (v === on) { if (v && el) el.querySelector(".t").textContent = label(nextLive()); return; }
    if (v && !el && !build()) return; on = v;
    D.documentElement.classList.toggle("wbs", v);
    if (el) { if (v) { size(); el.querySelector(".t").textContent = label(nextLive()); } el.classList.toggle("on", v); }
    music(v);
  }
  function tick() {
    var h = here();
    if (h && (!wasHere || Date.now() - lastCheck > 45000)) check();
    if (!h) dark = false;
    wasHere = h; apply();
  }
  setInterval(tick, 1000); tick();
  W.addEventListener("resize", size);
  W.__wbslate = { check: check, next: nextLive, label: label };
})();
