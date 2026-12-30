/* Cable+: Badges & Streaks (2026-12-19, Chase). Members earn badges for how they watch: days in a row (watch streaks),
   finishing a series in On Demand, catching a premiere / special live, hosting a Watch Party, Night Owl, Early Bird,
   Channel Surfer, Lounge regular and more.
   Progress is logged for everyone every 15 s of real watching (like Cable Wrapped), so a new member already has a streak;
   badges are only AWARDED (and toasted) while Cable+ is on.
   Storage: localStorage "cable_badges" (one per device, like Cable+ membership itself, not per profile). It rides the
   existing sync.js payload (6-character code / Backup JSON) and is MERGED on import (union of badges, earliest date wins,
   longest streak wins) instead of overwritten. Nothing leaves the device otherwise.
   Shows: a Badges panel (Cable+ screen > Badges, the remote menu, or CABLE_BADGES.open()), the member's top badges next to
   their name on the Donors tab (perks.js calls CABLE_BADGES.top()), their top badge beside their name in the Cable+ Lounge,
   and a toast when one is earned.
   The core (day keys, streaks, merge, award rules) is pure and unit tested in node: node scripts/test_badges.js. ES5. */
(function (root) {
  "use strict";
  var KEY = "cable_badges", TICK = 15, DAYMIN = 300, SPMIN = 300;

  // id, icon, name, how to earn, rarity rank (higher shows first)
  var DEFS = [
    ["founder", "\ud83d\udc51", "Founder", "Lifetime Cable+ member", 100],
    ["streak30", "\ud83c\udfc6", "Cable Lifer", "Watch 30 days in a row", 90],
    ["fantasychamp", "\ud83c\udfc6", "Fantasy Champion", "Win a Fantasy Network league, or finish #1 in its Global League for a week", 88],
    ["premseat", "\ud83c\udf9f", "Premiere Night VIP", "Reserve a Premiere Night seat in the Points Shop", 60],
    ["pickem", "\ud83e\udd47", "Pick \u2019Em Champ", "Win a Pick \u2019Em event in Cable Play (Pick \u2019Em Pro)", 85],
    ["fantasywin", "\ud83e\udd4a", "Fantasy Winner", "Win a weekly matchup in Fantasy Network", 65],
    ["finisher", "\ud83c\udfc1", "Series Finisher", "Watch the last episode of a series in On Demand", 80],
    ["eventjunkie", "\ud83c\udf9f", "Event Junkie", "Catch 5 different specials or premieres live", 75],
    ["streak7", "\ud83d\udd25", "Week Warrior", "Watch 7 days in a row", 70],
    ["host", "\ud83c\udf89", "Party Host", "Host a Watch Party", 60],
    ["regular", "\ud83d\udcac", "Lounge Regular", "Post in the Cable+ Lounge on 3 different days", 55],
    ["frontrow", "\ud83d\udce3", "Front Row", "Catch a special or premiere live (5 minutes or more)", 50],
    ["binge", "\ud83c\udf7f", "Binge Mode", "Watch 4 On Demand episodes of one show in a day", 45],
    ["nightowl", "\ud83e\udd89", "Night Owl", "Watch 30 minutes between 1 and 5 AM", 40],
    ["earlybird", "\ud83c\udf05", "Early Bird", "Watch 30 minutes between 5 and 8 AM", 38],
    ["surfer", "\ud83c\udfc4", "Channel Surfer", "Visit 25 different channels in one day", 35],
    ["streak3", "\u26a1", "On a Roll", "Watch 3 days in a row", 30],
    ["firstword", "\ud83d\udde8", "First Word", "Post your first message in the Cable+ Lounge", 20],
    ["member", "\u2b50", "Supporter", "Join Cable+", 10]
  ];
  var BY = {}; DEFS.forEach(function (d) { BY[d[0]] = d; });

  /* ---------------- pure core ---------------- */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function dkey(t) { var d = new Date(t); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function prevKey(k) { var p = k.split("-"), d = new Date(+p[0], +p[1] - 1, +p[2], 12); d.setDate(d.getDate() - 1); return dkey(d.getTime()); }
  function blank() { return { v: 1, e: {}, days: {}, nite: {}, morn: {}, sp: {}, od: {}, fin: {}, lg: {}, pk: {}, fn: {}, surf: { d: "", ids: [] }, best: 0, hosted: 0 }; }
  function norm(b) {
    var o = blank(); if (!b || typeof b !== "object") return o;
    for (var k in o) if (b[k] != null && typeof b[k] === typeof o[k]) o[k] = b[k];
    if (!o.surf || !o.surf.ids) o.surf = { d: "", ids: [] };
    return o;
  }
  // days in a row with >= DAYMIN seconds, ending today (or yesterday, so the streak is still alive until tonight)
  function streak(days, today) {
    var k = today, n = 0;
    if (!((days[k] || 0) >= DAYMIN)) k = prevKey(k);
    while ((days[k] || 0) >= DAYMIN) { n++; k = prevKey(k); }
    return n;
  }
  function count(o, min) { var n = 0; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k) && (min == null || o[k] >= min)) n++; return n; }
  function maxIn(o) { var m = 0; for (var k in o) if (o[k] > m) m = o[k]; return m; }
  // which badges the data qualifies for (whether or not already earned). ctx: {today, member, life, hosting}
  function qualifies(b, ctx) {
    var q = [], s = Math.max(b.best || 0, streak(b.days, ctx.today));
    if (ctx.member) q.push("member");
    if (ctx.life) q.push("founder");
    if (s >= 3) q.push("streak3"); if (s >= 7) q.push("streak7"); if (s >= 30) q.push("streak30");
    if (count(b.fin)) q.push("finisher");
    if (count(b.sp, SPMIN) >= 1) q.push("frontrow");
    if (count(b.sp, SPMIN) >= 5) q.push("eventjunkie");
    if (ctx.hosting || b.hosted) q.push("host");
    if (maxIn(b.nite) >= 1800) q.push("nightowl");
    if (maxIn(b.morn) >= 1800) q.push("earlybird");
    if (b.surf && b.surf.ids && b.surf.ids.length >= 25) q.push("surfer");
    var bingeHit = false; for (var d in b.od) if (maxIn(b.od[d]) >= 4) bingeHit = true;
    if (bingeHit) q.push("binge");
    if (count(b.lg) >= 1) q.push("firstword");
    if (count(b.lg) >= 3) q.push("regular");
    if (count(b.pk)) q.push("pickem");
    for (var f in b.fn) { if (/^(champ|global1):/.test(f)) q.push("fantasychamp"); if (/^win:/.test(f)) q.push("fantasywin"); }
    return q;
  }
  // awards new badges into b.e (members only). Returns the list of newly earned ids.
  function award(b, ctx, now) {
    var out = [];
    b.best = Math.max(b.best || 0, streak(b.days, ctx.today));
    if (!ctx.member) return out;
    qualifies(b, ctx).forEach(function (id) { if (!b.e[id] && BY[id]) { b.e[id] = now; out.push(id); } });
    return out;
  }
  function trim(o, n) { var ks = Object.keys(o).sort(); if (ks.length > n) ks.slice(0, ks.length - n).forEach(function (k) { delete o[k]; }); }
  function prune(b) { trim(b.days, 60); trim(b.nite, 30); trim(b.morn, 30); trim(b.od, 14); trim(b.lg, 60); trim(b.fin, 200); trim(b.sp, 120); return b; }
  // merge two saves (sync import): nothing earned is ever lost
  function merge(a, b) {
    a = norm(a); b = norm(b); var o = norm(JSON.parse(JSON.stringify(a))), k;
    for (k in b.e) if (!o.e[k] || b.e[k] < o.e[k]) o.e[k] = b.e[k];
    ["days", "nite", "morn", "sp"].forEach(function (f) { for (var x in b[f]) o[f][x] = Math.max(o[f][x] || 0, b[f][x] || 0); });
    ["fin", "lg", "pk", "fn"].forEach(function (f) { for (var x in b[f]) o[f][x] = 1; });
    for (k in b.od) { o.od[k] = o.od[k] || {}; for (var s in b.od[k]) o.od[k][s] = Math.max(o.od[k][s] || 0, b.od[k][s]); }
    o.best = Math.max(a.best || 0, b.best || 0); if (b.hosted) o.hosted = 1;
    if (b.surf.d > o.surf.d) o.surf = b.surf;
    return prune(o);
  }
  function ranked(e) { return Object.keys(e || {}).filter(function (id) { return BY[id]; }).sort(function (x, y) { return BY[y][4] - BY[x][4] || e[x] - e[y]; }); }

  var CORE = { DEFS: DEFS, BY: BY, dkey: dkey, prevKey: prevKey, blank: blank, norm: norm, streak: streak, qualifies: qualifies, award: award, merge: merge, ranked: ranked, prune: prune, DAYMIN: DAYMIN, SPMIN: SPMIN };
  if (typeof module !== "undefined" && module.exports) { module.exports = CORE; return; }

  /* ---------------- browser ---------------- */
  var W = root, D = W.document, CX = W.CX; if (!CX || W.CABLE_BADGES) return;
  function C() { return W.CABLE; }
  function load() { return norm(CX.read(KEY, null)); }
  function save(b) { CX.write(KEY, prune(b)); }
  function member() { return CX.perk(); }
  function life() { var p = W.CABLE_PERKS; return !!(p && p.on() && p.daysLeft && p.daysLeft() > 3650); }
  function kids() { return !!(W.CABLE_KIDS && W.CABLE_KIDS.on && W.CABLE_KIDS.on()); }
  function hosting() { var P = W.CABLE_PARTY && W.CABLE_PARTY.state(); return !!(P && P.host && P.ready); }
  function nowS() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1e3; }

  // what is on screen right now: {ch, od:{gid, show, i}} or null
  function watching() {
    var c = C(); if (!c || !c.S || !c.S.started || D.hidden) return null;
    var S = c.S;
    if (S.vod) { if (S.vod.lr || !(S.vod.i >= 0)) return { od: null }; return { od: { i: S.vod.i } }; }
    if (!S.playing || S.asleep || /^lock:/.test(S.playing) || S.mode === "settings") return null;
    var ch = c.CH[S.ch]; return ch ? { ch: ch } : null;
  }
  // last episode of a show in the catalog (cached per show index)
  var lastEp = {};
  function isLast(sh, s, e) {
    var c = C(); if (!c || !c.G || sh < 0) return false;
    if (!lastEp[sh]) {
      var best = [0, 0], i = 0, g;
      while ((g = c.G(i)) && i < 400000) { if (g[4] === sh) { var gs = +g[5] || 0, ge = +g[6] || 0; if (gs > best[0] || gs === best[0] && ge > best[1]) best = [gs, ge]; } i++; }
      lastEp[sh] = best;
    }
    var L = lastEp[sh]; return (L[0] || L[1]) ? (+s || 0) === L[0] && (+e || 0) === L[1] : false;
  }
  var doneEp = {};
  function tick() {
    var w = watching(); if (!w) return;
    var b = load(), t = Date.now(), dk = dkey(t), h = new Date(t).getHours(), c = C();
    b.days[dk] = (b.days[dk] || 0) + TICK;
    if (h >= 1 && h < 5) b.nite[dk] = (b.nite[dk] || 0) + TICK;
    if (h >= 5 && h < 8) b.morn[dk] = (b.morn[dk] || 0) + TICK;
    if (w.ch) {
      if (b.surf.d !== dk) b.surf = { d: dk, ids: [] };
      if (b.surf.ids.indexOf(w.ch.id) < 0 && b.surf.ids.length < 60) b.surf.ids.push(w.ch.id);
      var L = W.CABLE_LOUNGE, sp = L && L.special ? L.special(w.ch, nowS()) : null;
      if (sp && sp.key) b.sp[sp.key] = (b.sp[sp.key] || 0) + TICK;
    }
    if (w.od && c && c.G) {
      try {
        var g = c.G(w.od.i), v = D.getElementById("hls");
        if (g && v && v.duration > 300 && isFinite(v.duration) && v.currentTime / v.duration >= 0.9 && !doneEp[g[0]]) {
          doneEp[g[0]] = 1; var sh = g[4];
          if (sh >= 0) {
            b.od[dk] = b.od[dk] || {}; b.od[dk][sh] = (b.od[dk][sh] || 0) + 1;
            if (isLast(sh, g[5], g[6])) { var nm = c.shows && c.shows()[sh] ? String(c.shows()[sh].n).slice(0, 60) : "s" + sh; b.fin[nm] = 1; }
          }
        }
      } catch (e) {}
    }
    if (hosting()) b.hosted = 1;
    var got = award(b, { today: dk, member: member(), life: life(), hosting: hosting() }, t);
    save(b); got.forEach(function (id) { pop(id); });
  }
  // called by other features: note("lounge") when the member posts in the Cable+ Lounge
  function note(what) {
    var b = load(), t = Date.now();
    if (what === "lounge") b.lg[dkey(t)] = 1;
    var got = award(b, { today: dkey(t), member: member(), life: life(), hosting: hosting() }, t);
    save(b); got.forEach(function (id) { pop(id); });
  }

  /* ---------- earned toast ---------- */
  var popQ = [], popOn = false;
  function pop(id) { popQ.push(id); if (!popOn) nextPop(); }
  function nextPop() {
    var id = popQ.shift(); if (!id) { popOn = false; return; } popOn = true;
    var d = BY[id], el = D.createElement("div"); el.className = "bd-pop"; el.setAttribute("role", "status");
    el.innerHTML = '<i>' + d[1] + '</i><span><small>Badge earned</small><b>' + CX.esc(d[2]) + '</b><em>' + CX.esc(d[3]) + '</em></span>';
    el.addEventListener("click", function () { open(); });
    (D.body || D.documentElement).appendChild(el);
    setTimeout(function () { el.classList.add("on"); }, 30);
    setTimeout(function () { el.classList.remove("on"); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); nextPop(); }, 450); }, 5000);
  }

  /* ---------- public helpers ---------- */
  function playOwns(k) { try { if (W.CABLE_PLAY && W.CABLE_PLAY.owns) return W.CABLE_PLAY.owns(k); var e = JSON.parse(localStorage.getItem("cable_play_ent") || "null"), s = JSON.parse(localStorage.getItem("hvplus_session") || "null"), u = e && e.unlocks && e.unlocks[k]; if (!u || !s || !s.user || String(s.user.id).toLowerCase() !== e.uid) return false; return typeof u !== "object" || !u.until || u.until > Date.now(); } catch (x) { return false; } } // Points Shop unlocks (play.js)
  function slots() { var x = 0; try { x = W.CABLE_PLAY && W.CABLE_PLAY.invN ? W.CABLE_PLAY.invN("showcase") : (JSON.parse(localStorage.getItem("cable_play_ent") || "{}").inv || {}).showcase || 0; } catch (e) {} return Math.min(3, +x || 0); } // Points Shop: extra showcase slots
  function top(n) { var b = load(), e = {}, k; for (k in b.e) e[k] = b.e[k]; if (playOwns("badge:premseat") && !e.premseat) e.premseat = 1; var L = ranked(e), m = member(), x = slots(); // badges you earned while a member show if you're a member or bought showcase slots
    if (!m) L = x ? L : (e.premseat ? ["premseat"] : []); return L.slice(0, (n || 3) + x); }
  function icons(ids) { return (ids || []).filter(function (id) { return BY[id]; }).map(function (id) { return '<i class="bd-ic" title="' + CX.esc(BY[id][2]) + '">' + BY[id][1] + "</i>"; }).join(""); }
  function topHTML(n) { return icons(top(n)); }
  // 2026-12-24 Pick 'Em Pro: play.js reports each Pick 'Em event this account won (the cable-play worker decides); the
  // trophy badge is awarded while Cable+ is on, like every badge
  function trophy(eid) {
    eid = String(eid || "").slice(0, 20); if (!eid) return;
    var b = load(); if (!b.pk[eid]) { b.pk[eid] = 1; save(b); }
    if (member() && !b.e.pickem) { b.e.pickem = Date.now(); save(b); try { pop("pickem"); } catch (e) {} }
  }
  // 2026-12-25 Fantasy Network: fantasy.js reports trophies the cable-play worker gave this account (kind: win, champ,
  // global1, top10). Badges are awarded while Cable+ is on, like every badge
  function fantasy(kind, ref) {
    var key = String(kind || "").slice(0, 10) + ":" + String(ref || "").slice(0, 30); if (!/^[a-z0-9]+:/.test(key)) return;
    var b = load(); if (!b.fn[key]) { b.fn[key] = 1; save(b); }
    if (!member()) return;
    var got = award(b, { today: dkey(Date.now()), member: true }, Date.now()); if (got.length) { save(b); try { pop(got[0]); } catch (e) {} }
  }
  function mergeRaw(raw) { try { var r = typeof raw === "string" ? JSON.parse(raw) : raw; save(merge(load(), r)); return true; } catch (e) { return false; } }

  /* ---------- panel ---------- */
  function progress(id, b, s) {
    var sp = 0; for (var k in b.sp) if (b.sp[k] >= SPMIN) sp++;
    var mx = function (o) { var m = 0; for (var k2 in o) if (o[k2] > m) m = o[k2]; return m; };
    switch (id) {
      case "streak3": return Math.min(s, 3) + "/3 days"; case "streak7": return Math.min(s, 7) + "/7 days"; case "streak30": return Math.min(s, 30) + "/30 days";
      case "eventjunkie": return Math.min(sp, 5) + "/5 specials"; case "frontrow": return sp ? "" : "Watch a special while it airs";
      case "regular": return Math.min(Object.keys(b.lg).length, 3) + "/3 days";
      case "surfer": return (b.surf.d === dkey(Date.now()) ? b.surf.ids.length : 0) + "/25 today";
      case "nightowl": return Math.round(Math.min(mx(b.nite), 1800) / 60) + "/30 min"; case "earlybird": return Math.round(Math.min(mx(b.morn), 1800) / 60) + "/30 min";
    }
    return "";
  }
  var panel = null;
  function open() {
    if (panel && panel.open) return;
    var b = load(), s = streak(b.days, dkey(Date.now())), mem = member(), earned = ranked(b.e);
    panel = CX.modal({ cls: "cx-wide bd-panel", label: "Badges", onClose: function () { panel = null; } });
    var h = '<button type="button" class="cx-x cx-f" data-b="x" aria-label="Close">\u2715</button><div class="cx-h">\ud83c\udfc5 Badges &amp; Streaks</div>' +
      '<div class="bd-streak"><b>' + s + '</b><span>day' + (s === 1 ? "" : "s") + ' in a row<small>Best: ' + Math.max(b.best || 0, s) + ' \u00b7 ' + earned.length + ' of ' + DEFS.length + ' badges</small></span></div>' +
      (mem ? "" : '<div class="cx-sub">\ud83d\udd12 Badges are a Cable+ feature. Your streak is already counting: join and the badges you\u2019ve qualified for unlock right away.</div>') +
      '<div class="bd-grid">' + DEFS.map(function (d) {
        var on = !!b.e[d[0]] && mem, pg = on ? "Earned " + new Date(b.e[d[0]]).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : progress(d[0], b, s);
        return '<div class="bd-card cx-f' + (on ? " on" : "") + '" tabindex="0"><i>' + d[1] + '</i><b>' + CX.esc(d[2]) + '</b><small>' + CX.esc(d[3]) + '</small>' + (pg ? '<em>' + CX.esc(pg) + '</em>' : "") + "</div>";
      }).join("") + "</div>" +
      '<div class="cx-row">' + (mem ? "" : '<button type="button" class="cx-f cx-b pri" data-b="join">\ud83d\udd11 Join Cable+</button>') + '<button type="button" class="cx-f cx-b" data-b="x">Done</button></div>';
    panel.render(h, mem ? ".bd-card.on" : '[data-b="join"]');
    panel.box.addEventListener("click", function (ev) {
      var t = ev.target.closest("[data-b]"); if (!t) return;
      if (t.dataset.b === "x") return panel.close();
      if (t.dataset.b === "join") { panel.close(); CX.nag("Badges"); }
    });
  }

  var css = D.createElement("style");
  css.textContent = ".bd-pop{position:fixed;left:50%;top:max(1rem,env(safe-area-inset-top,0px));transform:translate(-50%,-140%);z-index:2147482000;display:flex;gap:.8rem;align-items:center;background:linear-gradient(135deg,#1d2a55,#0a0f22);border:1px solid #d4af5a;color:#fff;border-radius:16px;padding:.7rem 1.1rem;box-shadow:0 10px 30px rgba(0,0,0,.55);transition:transform .45s ease;max-width:92vw;cursor:pointer;font-family:inherit}"
    + ".bd-pop.on{transform:translate(-50%,0)}.bd-pop i{font-style:normal;font-size:2.2rem}.bd-pop span{display:flex;flex-direction:column;line-height:1.25}.bd-pop small{color:#d4af5a;font-weight:800;letter-spacing:.12em;text-transform:uppercase;font-size:.7rem}.bd-pop b{font-size:1.1rem}.bd-pop em{font-style:normal;color:#aab1c3;font-size:.82rem}"
    + ".bd-streak{display:flex;align-items:center;gap:.8rem;background:#0c0f17;border-radius:12px;padding:.7rem 1rem;margin:.4rem 0 .8rem}.bd-streak b{font-size:2.6rem;color:#ff8a3d;line-height:1}.bd-streak span{display:flex;flex-direction:column;font-weight:700}.bd-streak small{font-weight:400;color:#aab1c3}"
    + ".bd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:.55rem;max-height:52vh;overflow:auto;padding:.15rem}"
    + ".bd-card{background:#0c0f17;border-radius:12px;padding:.6rem;display:flex;flex-direction:column;gap:.15rem;opacity:.5;filter:grayscale(1);outline:none}.bd-card.on{opacity:1;filter:none;border:1px solid #d4af5a}.bd-card.cx-on{box-shadow:0 0 0 3px #7cc4ff}"
    + ".bd-card i{font-style:normal;font-size:1.8rem}.bd-card b{font-size:.95rem}.bd-card small{color:#aab1c3;font-size:.76rem;line-height:1.3}.bd-card em{font-style:normal;color:#f5b841;font-size:.75rem;margin-top:.15rem}"
    + ".bd-ic{font-style:normal;margin-left:.25em}html.lite .bd-pop{transition:none}html.tv .bd-grid{max-height:48vh}";
  (D.head || D.documentElement).appendChild(css);

  setInterval(function () { try { if (!kids()) tick(); } catch (e) {} }, TICK * 1000);
  CX.remote("badges", "Badges", "\ud83c\udfc5", open);

  W.CABLE_BADGES = { trophy: trophy, fantasy: fantasy, open: open, top: top, topHTML: topHTML, icons: icons, note: note, merge: merge, mergeRaw: mergeRaw, load: load, DEFS: DEFS, BY: BY, streak: function () { return streak(load().days, dkey(Date.now())); } };
})(typeof window !== "undefined" ? window : this);
