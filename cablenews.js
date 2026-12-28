/* Cable News (ch 40 since the 2026-12-28 renumbering, was 411; id cablenews, Dec 18 2026, Chase): "updated news in a live feed similar to how Cable Guide works,
   pulling top news articles from around the country each day."
   Whenever Cable News is the picture (full screen, and the Home / Guide / On Demand preview slots, on every device that loads
   the site: iPhone Home Screen app, phone/desktop web, Fire TV, Google TV/onn, Xbox, Samsung Tizen, LG webOS), the screen
   becomes a broadcast-news board:
     landscape: the archive.org newscast loop plays in a 16:9 window (upper left); beside it the Cable News panel (logo,
                clock, date, what's on 40, when the headlines were updated); below, the headline board scrolls through
                Top Stories / National / Around the Country (by region) / Business / Sports / Weather / Entertainment,
                each story with its newsroom, place ("Indianapolis, IN") and how long ago; a headline crawl runs along the bottom.
     portrait (phone held upright): the picture on top full width, a slim logo/clock strip, the board, the crawl.
   - Headlines come from news.json (built hourly by scripts/build_news.py in GitHub Actions). Re-read every 10 minutes
     without touching playback; the last good copy is kept in localStorage and used when the network fails.
   - Light on purpose (same as Cable Guide): a fixed pool of recycled rows, one CSS transform per row step (no per-frame
     JS); the crawl is one Web Animations/CSS translate. Cable Lite: the board steps without sliding; the crawl still moves.
   - Hidden (and idle) on every other channel/screen. Plain ES5. Never changes programming or playback. */
(function (W, D) {
  "use strict";
  if (W.CABLE_NEWSCH) return;
  var CH = "cablenews", STEP = 3400, POOL = 12, REFRESH = 600000, LS = "cable_news_v1";
  var V = "#screen.cn-on #hls,#screen.cn-on #ytwrap";
  var css = ""
    + V + "{left:var(--cnx,0)!important;top:var(--cny,0)!important;width:var(--cnw,100%)!important;height:var(--cnh,56%)!important;"
    + "right:auto!important;bottom:auto!important;transform:none!important;z-index:2!important}"
    + "#screen.cn-on #bug,#screen.cn-on #bugcap{display:none!important}"
    + "html.cn-tvon #cable-ticker{display:none!important}"
    + "#cnews{position:absolute;left:0;top:0;width:100%;height:100%;z-index:1;display:none;overflow:hidden;"
    + "background:radial-gradient(120% 90% at 85% 0%,#1d2f6e 0%,#0b1538 45%,#050a1e 100%);color:#fff;font:600 14px/1.15 Arial,Helvetica,sans-serif;"
    + "pointer-events:none;contain:strict}"
    + "#screen.cn-on #cnews{display:block}"
    + "#cnews .cn-fr{position:absolute;background:#000;border:.18em solid #c8ced8;border-radius:.2em;box-shadow:0 .3em 1em rgba(0,0,0,.65);box-sizing:border-box}"
    + "#cnews .cn-fr:after{content:'LIVE';position:absolute;right:.5em;top:.45em;background:#d71920;color:#fff;font-weight:800;font-size:.8em;letter-spacing:.08em;padding:.12em .45em;border-radius:.2em}"
    // info panel
    + "#cnews .cn-in{position:absolute;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;overflow:hidden;box-sizing:border-box;"
    + "background:linear-gradient(#14245a,#0a1336);border:.12em solid #3b5bb5;border-radius:.3em;box-shadow:inset 0 0 1.2em rgba(0,0,0,.5)}"
    + "#cnews .cn-in img{display:block;height:4.2em;max-width:90%;width:auto;object-fit:contain;filter:drop-shadow(0 .12em .25em rgba(0,0,0,.7))}"
    + "#cnews .cn-tm{font-weight:800;font-size:2.4em;line-height:1.05;color:#fff;text-shadow:0 .06em 0 rgba(0,0,0,.6);margin-top:.15em;white-space:nowrap}"
    + "#cnews .cn-tm small{font-size:.45em;margin-left:.2em;color:#ffcf3f}"
    + "#cnews .cn-dt{font-size:1em;font-weight:700;color:#c9d6ff;margin-top:.12em;white-space:nowrap}"
    + "#cnews .cn-on{margin-top:.6em;width:92%;background:rgba(0,0,0,.3);border-left:.25em solid #d71920;border-radius:.25em;padding:.32em .45em;box-sizing:border-box;text-align:left}"
    + "#cnews .cn-on small{display:block;font-size:.74em;font-weight:800;color:#ff6b6b;letter-spacing:.06em}"
    + "#cnews .cn-on b{display:block;font-size:1em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:.1em}"
    + "#cnews .cn-up{margin-top:.4em;font-size:.78em;color:#8fa6e6;white-space:nowrap}"
    // board
    + "#cnews .cn-ls{position:absolute;left:0;right:0;display:flex;flex-direction:column;overflow:hidden}"
    + "#cnews .cn-hd{flex:0 0 auto;height:1.9em;display:flex;align-items:center;gap:.6em;padding:0 .7em;background:linear-gradient(#e0262e,#a5121a);"
    + "border-top:.12em solid #f2f4f8;box-shadow:0 .1em .3em rgba(0,0,0,.5);z-index:2}"
    + "#cnews .cn-hd b{font-weight:800;letter-spacing:.06em;text-transform:uppercase;font-size:.95em;text-shadow:0 .08em 0 rgba(0,0,0,.45);white-space:nowrap}"
    + "#cnews .cn-hd span{flex:1;text-align:right;font-size:.8em;opacity:.95;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + "#cnews .cn-vp{position:relative;flex:1 1 auto;overflow:hidden;background:#07102e}"
    + "#cnews .cn-tr{position:absolute;left:0;right:0;top:0;will-change:transform}"
    + "#cnews .cn-r{display:flex;align-items:stretch;height:var(--rh,3.3em);border-bottom:.1em solid #030923;box-sizing:border-box;background:linear-gradient(#10215e,#0b1849)}"
    + "#cnews .cn-k{flex:0 0 6.6em;display:flex;align-items:center;justify-content:center;padding:0 .3em;background:linear-gradient(#22398f,#152a72);"
    + "border-right:.1em solid #030923;font-weight:800;font-size:.78em;letter-spacing:.05em;text-transform:uppercase;color:#ffcf3f;text-align:center;line-height:1.1;overflow:hidden;box-sizing:border-box}"
    + "#cnews .cn-b{flex:1 1 auto;display:flex;flex-direction:column;justify-content:center;padding:0 .7em;min-width:0}"
    + "#cnews .cn-b b{display:block;font-weight:700;font-size:1em;line-height:1.18;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;max-height:2.36em}"
    + "#cnews .cn-b small{display:block;font-size:.74em;font-weight:600;color:#9fb6ff;margin-top:.2em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + "#cnews .cn-b small i{font-style:normal;color:#fff;font-weight:800}"
    + "#cnews .cn-b small em{font-style:normal;color:#ffcf3f}"
    + "#cnews .cn-r.cn-h{background:linear-gradient(90deg,#c41820,#7d0d13 70%,#3a0a12)}"
    + "#cnews .cn-r.cn-h .cn-k{background:rgba(0,0,0,.25);color:#fff}"
    + "#cnews .cn-r.cn-h .cn-b b{font-size:1.35em;font-weight:800;letter-spacing:.05em;text-transform:uppercase;text-shadow:0 .08em 0 rgba(0,0,0,.5)}"
    + "#cnews .cn-r.cn-h .cn-b small{color:#ffd9d9}"
    // crawl
    + "#cnews .cn-cr{position:absolute;left:0;right:0;display:flex;align-items:stretch;background:#f2f4f8;color:#0b1538;border-top:.15em solid #d71920;overflow:hidden;z-index:3}"
    + "#cnews .cn-lb{flex:0 0 auto;display:flex;align-items:center;padding:0 .7em;background:#d71920;color:#fff;font-weight:800;letter-spacing:.06em;font-size:.95em;white-space:nowrap}"
    + "#cnews .cn-cv{position:relative;flex:1 1 auto;overflow:hidden}"
    + "#cnews .cn-ct{position:absolute;left:0;top:0;bottom:0;display:flex;align-items:center;white-space:nowrap;font-weight:700;font-size:1.05em;will-change:transform}"
    + "#cnews .cn-ct span{margin-right:2.2em}"
    + "#cnews .cn-ct span em{font-style:normal;color:#d71920;font-weight:800;margin-right:.45em}"
    + "@keyframes cnCrawl{from{transform:translateX(var(--cs,100%))}to{transform:translateX(var(--ce,-100%))}}"
    // portrait phone
    + "#cnews.cn-pt .cn-in{flex-direction:row;justify-content:space-between;padding:0 .6em}"
    + "#cnews.cn-pt .cn-in img{height:84%;max-width:34%}"
    + "#cnews.cn-pt .cn-on{margin:0 .5em;flex:1;min-width:0;width:auto}"
    + "#cnews.cn-pt .cn-tm{font-size:1.5em;margin:0}"
    + "#cnews.cn-pt .cn-dt,#cnews.cn-pt .cn-up{display:none}"
    + "#cnews.cn-pt .cn-k{flex-basis:4.8em;font-size:.7em}"
    + "#cnews.cn-pt .cn-hd b{font-size:.85em}"
    + "#cnews.cn-pt .cn-fr:after{font-size:.7em}";
  var st = D.createElement("style"); st.textContent = css; D.head.appendChild(st);

  // ---------- data ----------
  var news = null, loadedAt = 0, fetching = false, seq = [], seqK = 0;
  var SHORT = { top: "Top", nat: "U.S.", biz: "Business", sports: "Sports", wx: "Weather", ent: "Showbiz" };
  function lsGet() { try { var s = localStorage.getItem(LS); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function lsSet(d) { try { localStorage.setItem(LS, JSON.stringify(d)); } catch (e) {} }
  function valid(d) { return !!(d && d.cats && d.cats.length && d.cats[0].items); }
  function base() { var p = location.pathname; return p.slice(0, p.lastIndexOf("/") + 1); }
  function setNews(d) { news = d; loadedAt = Date.now(); buildSeq(); crawlDirty = true; }
  function load(force) {
    if (fetching) return; if (!force && news && Date.now() - loadedAt < REFRESH) return;
    fetching = true;
    var u = "news.json?t=" + Math.floor(Date.now() / 300000), done = false;
    function fin(d) {
      if (done) return; done = true; fetching = false;
      if (valid(d)) { if (!news || d.updated !== news.updated) { lsSet(d); setNews(d); if (on) { header(now()); crawl(); } } else loadedAt = Date.now(); }
      else { if (!news) { var c = lsGet(); if (valid(c)) { setNews(c); if (on) { header(now()); crawl(); } } } loadedAt = Date.now() - REFRESH + 60000; } // retry in a minute
    }
    try {
      if (W.fetch) {
        W.fetch(u, { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(fin, function () { fin(null); });
      } else {
        var x = new XMLHttpRequest(); x.open("GET", u, true); x.timeout = 15000;
        x.onload = function () { var d = null; try { d = x.status === 200 ? JSON.parse(x.responseText) : null; } catch (e) {} fin(d); };
        x.onerror = x.ontimeout = function () { fin(null); }; x.send();
      }
    } catch (e) { fin(null); }
    setTimeout(function () { fin(null); }, 20000);
  }
  // board order: section header, its stories; Around the Country gets a header per region
  function buildSeq() {
    seq = []; if (!valid(news)) return;
    for (var i = 0; i < news.cats.length; i++) {
      var c = news.cats[i], lastRg = null;
      if (c.id !== "loc") seq.push({ hd: c.name, sec: c.name, sub: c.items.length + (c.items.length === 1 ? " story" : " stories") });
      for (var j = 0; j < c.items.length; j++) {
        var it = c.items[j], sec = c.name;
        if (c.id === "loc") { sec = c.name + (it.rg ? " \u00b7 " + it.rg : ""); if (it.rg !== lastRg) { lastRg = it.rg; seq.push({ hd: c.name, sec: sec, sub: it.rg || "" }); } }
        seq.push({ it: it, sec: sec, k: c.id === "loc" ? (it.rg || "U.S.") : (SHORT[c.id] || c.name) });
      }
    }
    if (seqK >= seq.length) seqK = 0;
  }
  function nextEntry() { if (!seq.length) return null; var e = seq[seqK % seq.length]; seqK = (seqK + 1) % seq.length; return e; }

  // ---------- time helpers ----------
  var TF = null, DF = null;
  try {
    TF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", hour12: true });
    DF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "short", day: "numeric" });
  } catch (e) {}
  // clock in Eastern time, like the app's listings and the Roku clock
  function now() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1000; }
  function hm(t) {
    var d = new Date(t * 1000), s = null;
    if (TF) { try { s = TF.format(d); } catch (e) {} }
    if (!s) { var h = d.getHours(), m = d.getMinutes(); return (h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m + (h < 12 ? " AM" : " PM"); }
    return s.replace(/\u202f/g, " ");
  }
  function dateTxt(t) { if (DF) { try { return DF.format(new Date(t * 1000)); } catch (e) {} } return ""; }
  function ago(t, n) {
    if (!t) return ""; var s = Math.max(0, n - t);
    if (s < 90) return "just now"; if (s < 3600) return Math.round(s / 60) + "m ago";
    if (s < 86400) return Math.round(s / 3600) + "h ago"; return s < 172800 ? "yesterday" : Math.round(s / 86400) + "d ago";
  }
  function txt(el, s) { if (el && el.textContent !== s) el.textContent = s; }

  // ---------- view ----------
  var root = null, fr = null, inf = null, ls = null, vp = null, tr = null, tmB = null, tmS = null, dt = null, onT = null, onS = null, up = null;
  var hdB = null, hdS = null, cr = null, cv = null, ct = null, anim = null, crawlDirty = true, crawlK = "";
  var rows = [], rowH = 0, portrait = false, on = false, stepT = 0, minT = 0, clkT = 0, lastWH = "";

  function here() {
    var C = W.CABLE; if (!C || !C.S || !C.S.started || C.S.vod) return false;
    var md = C.S.mode;
    if (md && md !== "tv" && md !== "home" && md !== "guide" && md !== "od") return false;
    if (C.S.mvOn) return false;
    var c = C.CH && C.CH[C.S.ch]; if (!(c && c.id === CH)) return false;
    return !!D.getElementById("screen");
  }
  // app.js portrait phone layout asks this (same hook as Cable Guide): taller Live TV player on Cable News
  function tall() {
    var C = W.CABLE; if (!C || !C.S || !C.S.started || C.S.vod || C.S.mvOn || C.S.mode !== "tv") return false;
    var c = C.CH && C.CH[C.S.ch]; return !!(c && c.id === CH);
  }
  var tallWas = false;
  function relayout() {
    try { W.dispatchEvent(new Event("resize")); }
    catch (e) { try { var ev = D.createEvent("Event"); ev.initEvent("resize", true, true); W.dispatchEvent(ev); } catch (x) {} }
  }
  function mkRow() {
    var el = D.createElement("div"); el.className = "cn-r";
    el.innerHTML = '<div class="cn-k"></div><div class="cn-b"><b></b><small></small></div>';
    return { el: el, k: el.querySelector(".cn-k"), h: el.querySelector("b"), m: el.querySelector("small"), e: null };
  }
  function fill(r, e, t) {
    r.e = e;
    if (!e) { r.el.className = "cn-r"; txt(r.k, ""); txt(r.h, ""); txt(r.m, ""); return; }
    if (e.hd) {
      r.el.className = "cn-r cn-h"; txt(r.k, "Cable News"); txt(r.h, e.hd); txt(r.m, e.sub || ""); return;
    }
    r.el.className = "cn-r"; txt(r.k, e.k); txt(r.h, e.it.h);
    var key = e.it.s + "|" + e.it.loc + "|" + ago(e.it.t, t);
    if (r.mk === key) return; r.mk = key;
    r.m.textContent = "";
    var a = D.createElement("i"); a.textContent = e.it.s; r.m.appendChild(a);
    r.m.appendChild(D.createTextNode("  \u00b7  "));
    var b = D.createElement("em"); b.textContent = e.it.loc || "U.S."; r.m.appendChild(b);
    var g = ago(e.it.t, t); if (g) r.m.appendChild(D.createTextNode("  \u00b7  " + g));
  }
  function build() {
    var scr = D.getElementById("screen"); if (!scr) return false;
    root = D.createElement("div"); root.id = "cnews"; root.setAttribute("aria-hidden", "true");
    root.innerHTML = '<div class="cn-fr"></div>'
      + '<div class="cn-in"><img src="logos/cablenews.webp" alt="Cable News"><div class="cn-tm"><span></span><small></small></div>'
      + '<div class="cn-dt"></div><div class="cn-on"><small>NOW ON 40</small><b></b></div><div class="cn-up"></div></div>'
      + '<div class="cn-ls"><div class="cn-hd"><b>Cable News Headlines</b><span></span></div><div class="cn-vp"><div class="cn-tr"></div></div></div>'
      + '<div class="cn-cr"><div class="cn-lb">HEADLINES</div><div class="cn-cv"><div class="cn-ct tk-rail"></div></div></div>';
    scr.insertBefore(root, scr.firstChild);
    fr = root.querySelector(".cn-fr"); inf = root.querySelector(".cn-in"); ls = root.querySelector(".cn-ls");
    vp = root.querySelector(".cn-vp"); tr = root.querySelector(".cn-tr");
    tmB = root.querySelector(".cn-tm span"); tmS = root.querySelector(".cn-tm small"); dt = root.querySelector(".cn-dt");
    onT = root.querySelector(".cn-on b"); onS = root.querySelector(".cn-on small"); up = root.querySelector(".cn-up");
    hdB = root.querySelector(".cn-hd b"); hdS = root.querySelector(".cn-hd span");
    cr = root.querySelector(".cn-cr"); cv = root.querySelector(".cn-cv"); ct = root.querySelector(".cn-ct");
    for (var i = 0; i < POOL; i++) { var r = mkRow(); rows.push(r); tr.appendChild(r.el); }
    return true;
  }
  function px(v) { return Math.round(v) + "px"; }
  function place(el, x, y, w, h) { el.style.left = px(x); el.style.top = px(y); el.style.width = px(w); el.style.height = px(h); }
  function size() {
    if (!root) return;
    var scr = D.getElementById("screen"), h = scr ? scr.clientHeight : 0, w = scr ? scr.clientWidth : 0;
    if (!h || !w) return;
    lastWH = w + "x" + h;
    portrait = w / h < 1.15;
    root.classList.toggle("cn-pt", portrait);
    var fs, vx, vy, vw, vh, ix, iy, iw, ih, gy, crH;
    if (!portrait) {
      fs = Math.max(5, Math.min(h * 0.03, w * 0.0185));
      var pad = Math.max(3, Math.min(w, h) * 0.022);
      crH = fs * 2.1;
      var topH = h * 0.47;
      vw = Math.min(w * 0.5, (topH - pad * 1.4) * 16 / 9); vh = vw * 9 / 16;
      vx = pad; vy = pad;
      ix = vx + vw + pad; iy = vy; iw = w - ix - pad; ih = vh;
      gy = vy + vh + pad * 0.9;
      inf.style.fontSize = (Math.min(ih / 14.8, iw / 14) / fs).toFixed(3) + "em";
    } else {
      fs = Math.max(5, Math.min(w * 0.034, h * 0.02));
      crH = fs * 2.2;
      vx = 0; vy = 0; vw = w; vh = w * 9 / 16;
      ix = fs * 0.4; iy = vy + vh + fs * 0.4; iw = w - fs * 0.8; ih = fs * 3.6;
      gy = iy + ih + fs * 0.4;
      inf.style.fontSize = "";
    }
    root.style.fontSize = fs.toFixed(1) + "px";
    scr.style.setProperty("--cnx", px(vx)); scr.style.setProperty("--cny", px(vy));
    scr.style.setProperty("--cnw", px(vw)); scr.style.setProperty("--cnh", px(vh));
    var b = fs * 0.18; place(fr, vx - b, vy - b, vw + 2 * b, vh + 2 * b);
    if (portrait) { fr.style.borderLeftWidth = fr.style.borderRightWidth = fr.style.borderTopWidth = "0"; } else { fr.style.borderLeftWidth = fr.style.borderRightWidth = fr.style.borderTopWidth = ""; }
    place(inf, ix, iy, iw, ih);
    ls.style.top = px(gy); ls.style.bottom = px(crH);
    cr.style.height = px(crH); cr.style.bottom = "0";
    var gh = h - crH - gy - fs * 1.9;
    var vis = Math.max(2, Math.min(portrait ? 9 : 7, Math.floor(gh / (fs * (portrait ? 3.7 : 3.2)))));
    rowH = Math.max(fs * 2.9, gh / vis);
    root.style.setProperty("--rh", rowH.toFixed(1) + "px");
    crawlDirty = true; crawl();
  }
  function header(t) {
    var s = hm(t), m = /^(\d+:\d+)\s*([AP]M)$/i.exec(s);
    txt(tmB, m ? m[1] : s); txt(tmS, m ? m[2].toUpperCase() : "");
    txt(dt, dateTxt(t));
    var me = null, C = W.CABLE;
    try { for (var i = 0; i < C.CH.length; i++) if (C.CH[i] && C.CH[i].id === CH) { me = C.CH[i]; break; } } catch (e) {}
    if (me) {
      txt(onS, "NOW ON " + me.n);
      var L = null; try { L = W.__cableProgs ? W.__cableProgs(me.id, t - 60, t + 3600) : null; } catch (x) {}
      var cur = null; if (L) for (var j = 0; j < L.length; j++) if (L[j].end > t && L[j].start <= t + 1) { cur = L[j]; break; }
      txt(onT, cur && cur.t ? cur.t : me.name);
    }
    if (valid(news)) {
      txt(up, "Headlines updated " + hm(news.updated));
      txt(hdS, (news.count || "") + " stories from " + ((news.sources || []).length || "") + " newsrooms \u00b7 updated " + ago(news.updated, t));
    } else { txt(up, "Headlines loading\u2026"); txt(hdS, ""); }
  }
  // which section is on screen: the one the top row belongs to
  function section() { var e = rows[0] && rows[0].e; return e && e.sec ? e.sec : "Cable News Headlines"; }
  function step() {
    if (!on) return;
    var t = now();
    if (!seq.length) { stepT = setTimeout(step, 2000); return; }
    tr.style.transition = "none"; tr.style.transform = "translateY(0)";
    var r = rows.shift();
    tr.appendChild(r.el); rows.push(r);
    fill(r, nextEntry(), t);
    void tr.offsetHeight;
    if (W.__clite) { tr.style.transform = "translateY(0)"; }
    else { tr.style.transition = "transform " + (STEP > 900 ? 820 : STEP - 40) + "ms ease-in-out"; tr.style.transform = "translateY(-" + rowH.toFixed(1) + "px)"; }
    var e1 = rows[1] && rows[1].e; txt(hdB, e1 && e1.sec ? e1.sec : section());
    stepT = setTimeout(step, STEP);
  }
  // crawl: top headlines across every section, one long line moving right to left
  function crawlItems() {
    var out = []; if (!valid(news)) return out;
    for (var i = 0; i < news.cats.length; i++) {
      var c = news.cats[i], n = c.id === "top" ? 8 : c.id === "loc" ? 6 : 2;
      for (var j = 0; j < c.items.length && j < n; j++) out.push(c.items[j]);
    }
    return out;
  }
  function crawl() {
    if (!on || !ct || !cv) return;
    var L = crawlItems(), k = L.length ? (news.updated + "|" + cv.clientWidth) : "none|" + cv.clientWidth;
    if (!crawlDirty && k === crawlK) return;
    crawlDirty = false; crawlK = k;
    ct.textContent = "";
    if (!L.length) { var s0 = D.createElement("span"); s0.textContent = "Cable News \u2014 headlines from newsrooms across the country, updated every hour."; ct.appendChild(s0); }
    for (var i = 0; i < L.length; i++) {
      var s = D.createElement("span"), em = D.createElement("em");
      em.textContent = (L[i].loc && L[i].loc !== "U.S." ? L[i].loc.toUpperCase() : (L[i].s || "").toUpperCase());
      s.appendChild(em); s.appendChild(D.createTextNode(L[i].h)); ct.appendChild(s);
    }
    var cw = cv.clientWidth || 300, tw = ct.scrollWidth || ct.offsetWidth || 2000;
    var speed = Math.max(40, (parseFloat(root.style.fontSize) || 14) * 5.5); // px per second
    var dur = Math.round((cw + tw) / speed * 1000);
    if (anim) { try { anim.cancel(); } catch (e) {} anim = null; }
    ct.style.animation = "none";
    if (ct.animate) {
      try {
        anim = ct.animate([{ transform: "translateX(" + cw + "px)" }, { transform: "translateX(-" + tw + "px)" }], { duration: dur, iterations: Infinity, easing: "linear" });
        return;
      } catch (e) { anim = null; }
    }
    ct.style.setProperty("--cs", cw + "px"); ct.style.setProperty("--ce", "-" + tw + "px");
    void ct.offsetWidth;
    ct.style.animation = "cnCrawl " + dur + "ms linear infinite";
  }
  function refresh() {
    if (!on) return;
    load(false);
    var t = now(); header(t);
    for (var i = 0; i < rows.length; i++) if (rows[i].e && !rows[i].e.hd) { rows[i].mk = ""; fill(rows[i], rows[i].e, t); }
    crawl();
  }
  function start() {
    if (!root && !build()) return;
    on = true;
    var scr = D.getElementById("screen"); scr.classList.add("cn-on"); D.documentElement.classList.add("cn-tvon");
    if (!news) { var c = lsGet(); if (valid(c)) { news = c; buildSeq(); } }
    load(!loadedAt || Date.now() - loadedAt > REFRESH);
    size(); var t = now(); header(t);
    for (var i = 0; i < rows.length; i++) fill(rows[i], nextEntry(), t);
    txt(hdB, section());
    crawlDirty = true; crawl();
    clearTimeout(stepT); stepT = setTimeout(step, 1500);
    clearInterval(minT); minT = setInterval(refresh, 60000);
    clearInterval(clkT); clkT = setInterval(function () { if (on) { header(now()); if (crawlDirty) crawl(); if (!rows[0].e && seq.length) { for (var i = 0; i < rows.length; i++) fill(rows[i], nextEntry(), now()); } } }, 10000);
  }
  function stop() {
    on = false; clearTimeout(stepT); clearInterval(minT); clearInterval(clkT);
    var scr = D.getElementById("screen"); if (scr) scr.classList.remove("cn-on");
    D.documentElement.classList.remove("cn-tvon");
    if (tr) { tr.style.transition = "none"; tr.style.transform = "translateY(0)"; }
    if (anim) { try { anim.cancel(); } catch (e) {} anim = null; }
    if (ct) ct.style.animation = "none"; crawlDirty = true;
  }
  function tick() {
    var tl = tall();
    if (tl !== tallWas) { tallWas = tl; var pm = false; try { pm = W.matchMedia && W.matchMedia("(orientation:portrait) and (max-width:820px)").matches; } catch (e) {} if (pm) relayout(); }
    var h = here();
    if (h && !on) start(); else if (!h && on) stop();
    else if (on) {
      var scr = D.getElementById("screen");
      if (scr && scr.clientWidth + "x" + scr.clientHeight !== lastWH) size();
    }
  }
  setInterval(tick, 1000); tick();
  W.addEventListener("resize", function () { if (on) size(); });
  W.addEventListener("orientationchange", function () { if (on) setTimeout(size, 300); });
  // test hooks
  W.CABLE_NEWSCH = { here: here, tall: tall, start: start, stop: stop, step: step, refresh: refresh, size: size, load: load,
    rows: function () { return rows; }, seq: function () { return seq; }, data: function () { return news; }, setNews: setNews };
})(window, document);
