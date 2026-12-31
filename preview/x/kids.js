/* Cable Prism parental controls + Kids PIN rules (2026-12-31). Native port of the old app's parental controls (app.js "pin" /
   "pcat:" settings, Sa()/La()) and the kids.js rules Prism did not have yet.
   Parental controls (device-wide, SAME key and hash as the old app, so a PIN and locks set there carry over):
     localStorage "cable_pc" = {pin, cats:[...], ch:[...]}; pin = FNV-1a("cable-pin:" + 4 digits) in base 36.
     A channel is locked when its id is in ch, it is an adult channel, or one of its categories (same 14 groups + "Live Networks"
     as the old guide) is in cats. Tuning a locked channel shows a lock screen in the player; the PIN unlocks every locked
     channel until Cable is closed (old M.pcOK). Settings: set / change PIN, lock categories, unlock all, turn off.
   Kids profiles (on top of what Prism already does: Kids lineup + library, PIN to leave / manage / add / edit profiles):
     - Settings needs the parent PIN in a Kids profile (then open for 10 minutes), as kids.js "gate".
     - Tuning a channel outside the Kids lineup (deep link, notice, reminder) asks the parent PIN, then that channel stays
       allowed this session (kids.js okCh). Playing a title outside the Kids library asks the PIN the same way.
     The parent PIN is the Kids parent PIN in cable_profiles.pin (Prism needParent), as in kids.js. */
(function () {
  var W = window, D = document, X = W.P5; if (!X) return;
  var PCK = "cable_pc";
  var GROUPS = [{ k: "sports", l: "Sports", g: ["Sports", "Soccer", "Motorsports", "Olympics"] }, { k: "news", l: "News", g: ["News", "Weather", "Local", "Government"] }, { k: "movies", l: "Movies", g: ["Movie", "Movies"] }, { k: "kids", l: "Kids", g: ["Kids", "Family", "Animation", "Anime"] }, { k: "classic", l: "Classic TV", g: ["Classic", "Western"] }, { k: "wrestling", l: "Wrestling", g: ["Wrestling"], rx: /wrestl|\baew\b|\bwwf\b|\btna\b|fite|power slap/i }, { k: "music", l: "Music", g: ["Music", "Concerts", "Music Videos"], rx: /stingray|\bmtv\b|\bvh1\b|music|veeps|karaoke/i }, { k: "radio", l: "Radio", g: ["Radio"] }, { k: "gaming", l: "Gaming", g: ["Gaming", "Interactive", "Arcade"], rx: /arcade|xbox|geforce|amazon luna/i }, { k: "reality", l: "Reality", g: ["Reality", "Celebrity", "Competition", "Game Show", "Lifestyle", "Food", "Shopping"] }, { k: "crime", l: "True Crime", g: ["True Crime", "Crime", "Mystery"] }, { k: "docs", l: "Docs & Science", g: ["Documentary", "History", "Science & Space", "Nature & Wildlife", "Nature", "Tech", "Travel", "Society & People", "Paranormal & Mysteries", "Outdoors", "Culture"] }, { k: "comedy", l: "Comedy & Drama", g: ["Comedy", "Drama", "Sitcom", "Talk Show", "Variety", "Entertainment", "Action", "Sci-Fi", "Horror", "Adventure"] }, { k: "spanish", l: "Spanish", g: ["Spanish", "Latino"] }, { k: "live", l: "Live Networks", feed: 1 }];
  var GBY = {}; GROUPS.forEach(function (g) { GBY[g.k] = g; });
  function inGroup(c, k) { var n = GBY[k]; if (!n) return false; if (n.feed) return isFeed(c); return !!(c.cat && c.cat.indexOf(k) >= 0) || (c.g || []).some(function (x) { return n.g.indexOf(x) >= 0; }) || !!(n.rx && n.rx.test(c.name || "")); }
  function isFeed(c) { return c.k === "hls" || !!(c.radio); }   /* old: e.hls (a live stream feed) */
  function groupsOf(c) { return GROUPS.filter(function (g) { return !g.feed && inGroup(c, g.k); }).map(function (g) { return g.k; }); }
  function pc() { var v = X.jget(PCK, null); if (!v || typeof v !== "object") v = {}; return { pin: v.pin || "", cats: Array.isArray(v.cats) ? v.cats : [], ch: Array.isArray(v.ch) ? v.ch : [] }; }
  function savePc(v) { X.jset(PCK, v); }
  function hpin(p) { var h = 2166136261, s = "cable-pin:" + p; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) | 0; } return (h >>> 0).toString(36); }
  var pcOK = false;                    /* unlocked until Cable is closed */
  function locked(c) {
    if (!c || pcOK) return false;
    var v = pc(); if (!v.pin) return false;
    return v.ch.indexOf(c.id) >= 0 || !!c.adult || groupsOf(c).concat(isFeed(c) ? ["live"] : []).some(function (k) { return v.cats.indexOf(k) >= 0; });
  }
  function askPc(sub, ok, cancel) {
    X.pinPad({ title: "Enter parental PIN", sub: sub || "This channel is locked on this device", check: function (p) { return hpin(p) === pc().pin; },
      done: function () { pcOK = true; X.toast("Unlocked until Cable is closed"); ok(); }, cancel: cancel });
  }
  function setPin(first) {
    X.pinPad({ title: first ? "Choose a parental PIN" : "Choose a new PIN", sub: first ? "4 digits \u2013 needed to watch locked channels on this device" : "4 digits", set: true,
      done: function (p) { if (!p) return; var v = pc(); v.pin = hpin(p); savePc(v); pcOK = false; X.toast(first ? "Parental PIN set \u2013 choose what to lock" : "PIN changed"); X.renderSettings(); } });
  }
  function guardPc(fn) { if (!pc().pin || pcOK) return fn(); askPc("Enter the parental PIN to change parental controls", fn); }

  /* ---------- Kids ---------- */
  function kidsOn() { var p = X.pfCur && X.pfCur(); return !!(p && p.kids); }
  var okCh = {}, setUntil = 0;
  function inKidsLineup(c) { return !!X.S.chById[c.id]; }       /* Prism's lineup is already the Kids lineup in a Kids profile */
  function kidVodOk(o) { var k = o.opts && o.opts.k === "s" ? "s" : "m", ref = o.opts && o.opts.ref != null ? o.opts.ref : o.ci; return !!X.S.all[k + ref]; }

  /* ---------- lock screen in the player ---------- */
  function lockScreen(st, c, go, why, unlock) {
    st.locked = true; st.slate = true;
    var sl = st.el.querySelector("#pslate"); if (!sl) return;
    sl.hidden = false; sl.classList.add("lk5");
    sl.innerHTML = '<div><span class="lk5-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="10.5" width="16" height="10.5" rx="2.4"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg></span><h3>' + X.esc(c.n + " " + c.name) + "</h3><p>" + X.esc(why) + '</p><button type="button" class="btn pri" id="lk5-go">Enter PIN</button></div>';
    var b = sl.querySelector("#lk5-go");
    b.addEventListener("click", function (e) { e.stopPropagation(); unlock(function () { clear(st); go(); }); });
    setTimeout(function () { try { b.focus({ preventScroll: true }); } catch (x) {} }, 60);
    unlock(function () { clear(st); go(); });
  }
  function clear(st) { st.locked = false; var sl = st.el.querySelector("#pslate"); if (sl) { sl.classList.remove("lk5"); sl.hidden = true; sl.innerHTML = ""; } }

  /* X.gate (called by the player before it tunes / plays). Web channels (x/radio.js) are chained after these checks. */
  var prevGate = X.gate;
  X.gate = function (kind, o, st, go) {
    if (kind === "ch") {
      var c = o, go0 = go;
      go = function () { if (prevGate && prevGate(kind, o, st, go0)) return; go0(); };   /* after the PIN: web channels etc. still get their turn */
      if (kidsOn() && !inKidsLineup(c) && !okCh[c.id]) {
        lockScreen(st, c, go, "This channel isn\u2019t in the Kids lineup.", function (ok) { X.needParent("Channel " + c.n + " (" + c.name + ") isn\u2019t in the Kids lineup", function () { okCh[c.id] = 1; ok(); }); });
        return true;
      }
      if (locked(c)) { lockScreen(st, c, go, "This channel is locked on this device.", function (ok) { askPc("This channel is locked on this device", ok); }); return true; }
    }
    if (kind === "vod" && kidsOn() && !kidVodOk(o) && !okCh["v" + o.ci]) {
      X.needParent("This program isn\u2019t in the Kids On Demand library", function () { okCh["v" + o.ci] = 1; go(); }, function () { X.goBack(); });
      return true;
    }
    return prevGate ? prevGate(kind, o, st, go) : false;
  };
  /* Settings in a Kids profile needs the parent PIN (10 min) */
  function wrapSettings() {
    var orig = X.routes.settings; if (!orig || orig.__k5) return;
    var w = function (seg) {
      if (!kidsOn() || Date.now() < setUntil || !X.pf().pin) return orig(seg);
      X.setView('<div class="page"><div class="page-h"><div><h1>Settings</h1><p>Settings need the parent PIN in a Kids profile.</p></div></div><div class="btns" style="padding:0 var(--pad)"><button type="button" class="btn pri" id="k5-pin" data-tvf>Enter parent PIN</button></div></div>', "settings");
      var ask = function () { X.needParent("Enter the parent PIN to open Settings", function () { setUntil = Date.now() + 10 * 60000; orig(seg); }); };
      D.getElementById("k5-pin").addEventListener("click", ask); ask();
    };
    w.__k5 = 1; X.routes.settings = w;
    var rs = X.renderSettings;   /* modules re-render Settings in place: never past the gate */
    if (rs && !rs.__k5) { X.renderSettings = function () { if (kidsOn() && Date.now() >= setUntil && X.pf().pin) return; return rs.apply(this, arguments); }; X.renderSettings.__k5 = 1; }
  }
  if (X.routes.settings) wrapSettings(); else W.addEventListener("p5:ready", wrapSettings);
  setTimeout(wrapSettings, 0);

  /* ---------- Settings rows ---------- */
  X.settings.push({ id: "parental", title: "Parental controls", order: 60, rows: function () {
    var v = pc();
    var rows = [{ id: "set-pc", label: "Parental controls", sub: v.pin ? "Locked channels need the PIN on this device" : "Lock channels or whole categories with a 4-digit PIN", value: v.pin ? "PIN set \u00b7 " + (v.cats.length + v.ch.length) + " locks" : "Off",
      act: function () { if (pc().pin) guardPc(function () { setPin(false); }); else setPin(true); } }];
    if (v.pin) {
      GROUPS.forEach(function (g) {
        rows.push({ id: "set-pcat-" + g.k, label: "Lock " + g.l, value: v.cats.indexOf(g.k) >= 0 ? "Locked" : "\u2013", act: function () {
          guardPc(function () { var x = pc(), i = x.cats.indexOf(g.k); if (i >= 0) x.cats.splice(i, 1); else x.cats.push(g.k); savePc(x); X.renderSettings(); }); } });
      });
      v.ch.forEach(function (id) { var c = X.S.chAll && X.S.chAll[id]; rows.push({ label: "Locked channel: " + (c ? c.n + " " + c.name : id), value: "Unlock", act: function () { guardPc(function () { var x = pc(); x.ch = x.ch.filter(function (y) { return y !== id; }); savePc(x); X.toast("Channel unlocked"); X.renderSettings(); }); } }); });
      rows.push({ id: "set-pcoff", label: "Turn parental controls off", value: "", act: function () { guardPc(function () { savePc({ pin: "", cats: [], ch: [] }); X.toast("Parental controls off"); X.renderSettings(); }); } });
    }
    return rows;
  } });
  /* lock / unlock the channel playing now (old guide details "Lock channel"): a lock button in the live player's top bar,
     shown only while parental controls are on */
  W.addEventListener("p5:play", function (e) {
    var d = e.detail || {}, p = X.player(); if (d.kind !== "live" || !p) return;
    var top = p.el.querySelector(".p-top"), b = top && top.querySelector(".lk5-b");
    if (!pc().pin) { if (b) b.remove(); return; }
    if (!b) { b = D.createElement("button"); b.type = "button"; b.className = "iconbtn lk5-b"; top.insertBefore(b, top.querySelector('[data-pa="guide"]'));
      b.addEventListener("click", function (ev) { ev.stopPropagation(); var id = b.getAttribute("data-ch"); X.parental.toggleChannel(id, function () { paintLock(b); }); }); }
    b.setAttribute("data-ch", d.chId); paintLock(b);
  });
  function paintLock(b) { var on = pc().ch.indexOf(b.getAttribute("data-ch")) >= 0; b.setAttribute("aria-label", on ? "Unlock this channel" : "Lock this channel"); b.setAttribute("aria-pressed", on);
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="10.5" width="16" height="10.5" rx="2.4"/><path d="' + (on ? "M8 10.5V7.5a4 4 0 0 1 8 0v3" : "M8 10.5V7.5a4 4 0 0 1 7.6-1.7") + '"/></svg>'; }
  X.parental = { locked: locked, groupsOf: groupsOf, hpin: hpin, state: pc, unlocked: function () { return pcOK; },
    toggleChannel: function (id, cb) { guardPc(function () { var x = pc(); var i = x.ch.indexOf(id); if (i >= 0) x.ch.splice(i, 1); else x.ch.push(id); savePc(x); X.toast(i >= 0 ? "Channel unlocked" : "Channel locked"); if (cb) cb(); }); } };
})();
