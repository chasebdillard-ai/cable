/* Cable Prism reminders + Starting Soon (2026-12-31). Native port of the old app's reminder bells.
   - Reminders live in the SAME per-account/profile key as the old app: "cable_rem_<account><~profile>" = [{ch, st, en, t, add}]
     (X.pkey("rem")), so bells set in the old app ring in Prism and the other way round. The alert lead time is the old
     Settings "Reminder alert" (cable_set.rlead: 0 = when it starts, 60 = 1 min before, 300 = 5 min before).
   - Every 5 s: reminders whose program ended are dropped; one that reaches its start (minus the lead) fires once: a banner
     "Starting now / Starting 8:00 PM", "<title> · <n> <channel>" with Watch (tunes the channel) for 30 s. TV: OK = Watch,
     Back = dismiss.
   - Starting Soon = premieres & live events (the scheduled specials, "manual" programs in roku/v2/od3/soon/<hour>.json, the same
     files the guide and live hero read), next 12 h on the Home rail and 48 h on #/soon (the old app's Home row covered 48 h).
     A weekly block that runs as several back-to-back parts shows once (first part), like the old row. Tap a card to set or
     cancel its bell. Settings > Reminders: lead time, list, Starting Soon. */
(function () {
  var W = window, D = document, X = W.P5; if (!X) return;
  var quiet = /[?&]nopf=1/.test(location.search) && !/[?&]svc=1/.test(location.search);
  var LEADS = [[0, "When it starts"], [60, "1 min before"], [300, "5 min before"]];
  function rems() { var r = X.jget(X.pkey("rem"), []); return Array.isArray(r) ? r : []; }
  function saveRems(r) { X.jset(X.pkey("rem"), r); }
  function setv() { return X.jget("cable_set", {}) || {}; }
  function lead() { return +(setv().rlead || 0); }
  function isSet(ch, st) { return rems().some(function (r) { return r.ch === ch && r.st === st; }); }
  function chOf(id) { return X.S.chById[id] || (X.S.chAll || {})[id] || null; }
  function dayLbl(t) {
    var f = function (x) { try { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(x * 1000)); } catch (e) { return new Date(x * 1000).toDateString(); } };
    var a = f(X.now()), b = f(t), c = f(X.now() + 86400);
    if (a === b) return "Today"; if (b === c) return "Tomorrow";
    try { return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(new Date(t * 1000)); } catch (e) { return ""; }
  }
  function toggle(p) {
    var r = rems(), i = -1;
    r.forEach(function (x, k) { if (x.ch === p.ch && x.st === Math.round(p.s)) i = k; });
    if (i >= 0) { r.splice(i, 1); X.toast("Reminder cancelled"); }
    else { r.push({ ch: p.ch, st: Math.round(p.s), en: Math.round(p.e), t: p.t, add: Math.round(X.now()) }); X.toast("Reminder set: " + p.t + " \u00b7 " + dayLbl(p.s) + " " + X.clock(p.s)); }
    saveRems(r); repaint();
  }

  /* ---------- Starting Soon data ---------- */
  var cache = {};
  function soon(hours) {
    var t = X.now(), h0 = Math.floor(t / 3600) * 3600, ps = [];
    for (var i = 0; i < hours; i++) ps.push(X.hourFile(h0 + i * 3600));
    return Promise.all(ps).then(function (files) {
      var out = [], seen = {}, last = {};
      files.forEach(function (c) {
        Object.keys(c || {}).forEach(function (id) {
          (c[id] || []).forEach(function (p) {
            if (p[4] !== 1 || !chOf(id)) return;
            var title = X.ctitle(p[2]); if (!title || /^up next$/i.test(title)) return;
            var k = id + ":" + p[0]; if (seen[k]) return; seen[k] = 1;
            /* the next part of a back-to-back run of the same show on the same channel is not a new start */
            var lk = last[id]; last[id] = { e: p[1], t: title };
            if (lk && lk.t === title && Math.abs(p[0] - lk.e) < 120) return;
            if (p[0] <= t || p[0] > t + hours * 3600) return;
            out.push({ ch: id, s: p[0], e: p[1], t: title, live: /\.m3u8|\/live|^live:/i.test(String(p[3] || "")) });
          });
        });
      });
      return out.sort(function (a, b) { return a.s - b.s; });
    });
  }
  function card(p) {
    var c = chOf(p.ch), on = isSet(p.ch, Math.round(p.s)), esc = X.esc;
    return '<button type="button" class="lcard rm5c' + (on ? " set" : "") + '" data-rm5="' + esc(p.ch) + "|" + p.s + "|" + p.e + '" data-t="' + esc(p.t) + '" aria-pressed="' + on + '" aria-label="' + esc(p.t + ", " + dayLbl(p.s) + " " + X.clock(p.s) + " on " + c.name + (on ? ", reminder set" : ", set a reminder")) + '">' +
      '<div class="lt"><span class="rm5-pill' + (p.live ? " live" : "") + '">' + (p.live ? "LIVE" : "PREMIERE") + "</span>" + (c.logo ? '<img alt="" loading="lazy" src="' + esc(c.logo) + '">' : "<b>" + esc(c.name) + "</b>") +
      '<span class="rm5-bell" aria-hidden="true">' + BELL + "</span></div>" +
      '<div class="lb"><b>' + esc(p.t) + "</b><small>" + dayLbl(p.s) + " " + X.clock(p.s) + " \u00b7 " + c.n + " " + esc(c.name) + "</small><small class=\"rm5-st\">" + (on ? "Reminder set" : "Set a reminder") + "</small></div></button>";
  }
  var BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
  function repaint() {
    X.$$("[data-rm5]").forEach(function (b) {
      var a = b.getAttribute("data-rm5").split("|"), on = isSet(a[0], Math.round(+a[1]));
      b.classList.toggle("set", on); b.setAttribute("aria-pressed", on);
      var s = b.querySelector(".rm5-st"); if (s) s.textContent = on ? "Reminder set" : "Set a reminder";
    });
    X.renderSettings && /^#\/settings/.test(location.hash) && X.renderSettings();
  }
  D.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-rm5]"); if (!b) return;
    e.preventDefault(); var a = b.getAttribute("data-rm5").split("|");
    toggle({ ch: a[0], s: +a[1], e: +a[2], t: b.getAttribute("data-t") });
  });
  /* Home rail (after On Now) */
  W.addEventListener("p5:view", function (e) {
    if ((e.detail || {}).cls !== "home" || X.pfCur && false) return;
    var v = D.querySelector(".view.v-home"); if (!v) return;
    var sec = D.createElement("section"); sec.className = "rail rm5-rail"; sec.id = "soon-rail"; sec.hidden = true;
    sec.innerHTML = '<div class="rail-h"><h2>Starting Soon</h2><a href="#/soon">See all <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg></a></div><div class="row"></div>';
    var lr = D.getElementById("live-rail"); if (lr && lr.parentNode) lr.parentNode.insertBefore(sec, lr.nextSibling); else v.appendChild(sec);
    soon(12).then(function (l) { if (!D.body.contains(sec) || !l.length) return; sec.querySelector(".row").innerHTML = l.slice(0, 14).map(card).join(""); sec.hidden = false; })["catch"](function () {});
  });
  /* #/soon */
  X.routes.soon = function () {
    X.setView('<div class="page rm5-page"><div class="page-h"><div><h1>Starting Soon</h1><p>Premieres and live events in the next 48 hours. Tap one to get a reminder when it starts.</p></div></div><div class="rm5-g" id="rm5-g"><div class="lcard sk" style="height:220px"></div><div class="lcard sk" style="height:220px"></div><div class="lcard sk" style="height:220px"></div></div></div>', "soon");
    soon(48).then(function (l) {
      var g = D.getElementById("rm5-g"); if (!g) return;
      g.innerHTML = l.length ? l.slice(0, 120).map(card).join("") : '<p class="rm5-none">Nothing special is scheduled in the next 48 hours.</p>';
      if (X.IS_TV) { var f = g.querySelector("button"); if (f) try { f.focus({ preventScroll: true }); } catch (x) { f.focus(); } }
    });
  };

  /* ---------- firing ---------- */
  var bar = null, barT = 0, fired = null;
  function hideBar() { clearTimeout(barT); if (bar) bar.classList.remove("on"); fired = null; }
  function fire(r) {
    var c = chOf(r.ch); if (!c) return;
    fired = r;
    if (!bar) {
      bar = D.createElement("div"); bar.className = "bn5 rm5-bar"; bar.setAttribute("role", "alert");
      bar.addEventListener("click", function (e) { var b = e.target.closest("[data-rb]"); if (!b) return; var w = b.getAttribute("data-rb") === "w", ch = fired && fired.ch; hideBar(); if (w && ch) X.playChannel(ch); });
      D.body.appendChild(bar);
    }
    var t = X.now(), esc = X.esc;
    bar.innerHTML = '<span class="bn5-ic">' + (c.logo ? '<img alt="" src="' + esc(c.logo) + '">' : BELL) + '</span><span class="bn5-tx"><small>' + (t < r.st ? "Starting " + X.clock(r.st) : "Starting now") + "</small><b>" + esc(r.t) + "</b><span>" + c.n + " " + esc(c.name) + "</span></span>" +
      '<button type="button" class="btn pri sm" data-rb="w">Watch</button><button type="button" class="bn5-x" data-rb="x" aria-label="Dismiss">\u2715</button>';
    requestAnimationFrame(function () { bar.classList.add("on"); });
    clearTimeout(barT); barT = setTimeout(hideBar, 30000);
  }
  D.addEventListener("keydown", function (e) {
    if (!fired || !bar || !bar.classList.contains("on") || D.querySelector(".pfl:not(.out)")) return;
    var k = e.keyCode;
    if (k === 13) { e.preventDefault(); e.stopPropagation(); var ch = fired.ch; hideBar(); X.playChannel(ch); }
    else if (k === 27 || k === 10009 || k === 461 || k === 166 || k === 4 || (k === 8 && !/^(INPUT|TEXTAREA)$/.test((D.activeElement || {}).tagName || ""))) { e.preventDefault(); e.stopPropagation(); hideBar(); }
  }, true);
  function check() {
    if (!X.ready) return;
    var t = X.now(), r = lead(), all = rems(), keep = [], hit = null;
    all.forEach(function (e) { if (e.en < t) return; if (!e.fired && t >= e.st - r && t < e.en) { e.fired = 1; if (!hit) hit = e; } keep.push(e); });
    if (keep.length !== all.length || hit) saveRems(keep);
    if (hit) fire(hit);
  }
  if (!quiet) setInterval(check, 5000);

  /* ---------- Settings ---------- */
  X.settings.push({ id: "reminders", title: "Reminders", order: 40, rows: function () {
    var L = rems().filter(function (r) { return r.en > X.now(); }).sort(function (a, b) { return a.st - b.st; }), l = lead();
    var rows = [
      { id: "set-soon", label: "Starting Soon", sub: "Premieres and live events in the next 48 hours", href: "#/soon" },
      { id: "set-rlead", label: "Reminder alert", value: (LEADS.filter(function (x) { return x[0] === l; })[0] || LEADS[0])[1], act: function () {
        var i = LEADS.map(function (x) { return x[0]; }).indexOf(l), n = LEADS[(i + 1) % LEADS.length], s = setv(); s.rlead = n[0]; X.jset("cable_set", s); X.toast("Reminder alert: " + n[1]); X.renderSettings(); } }
    ];
    L.slice(0, 12).forEach(function (r) {
      var c = chOf(r.ch);
      rows.push({ label: r.t, sub: dayLbl(r.st) + " " + X.clock(r.st) + (c ? " \u00b7 " + c.n + " " + c.name : ""), value: "Cancel", act: function () {
        saveRems(rems().filter(function (x) { return !(x.ch === r.ch && x.st === r.st); })); X.toast("Reminder cancelled"); X.renderSettings(); } });
    });
    return rows;
  } });
  X.meButtons.push({ label: "Starting Soon", href: "#/soon" });
  X.reminders = { list: rems, toggle: toggle, isSet: isSet, soon: soon, check: check, fire: fire };
})();
