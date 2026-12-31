/* Cable Prism: Wizarding Sorting (2026-12-31, parity port of wiz/wiz.js "The Sorting" + House / Light rows).
   In Prism there is no Wizarding Week default look (Prism is the default and old picks don't carry over), so the Sorting runs
   for profiles on the "Wizarding Week" Cable+ theme (html[data-theme="wizarding"], x/themes.js). Same storage as the old app:
   localStorage cable_wiz {h: {profileId: house}, n: {profileId: 1}} (house g/s/r/h, "u" = "Not now"; n = Nox, dim room light).
   The house tints the theme's accents and focus ring; Nox dims panels. The logo never changes. ES5. */
(function () {
  var W = window, D = document, H = D.documentElement, X = W.P5; if (!X) return;
  var KEY = "cable_wiz", M = null;
  var HOUSES = [
    { k: "g", n: "Gryffindor", e: "\ud83e\udd81", c: "200,44,56", t: "Brave, daring, a little reckless" },
    { k: "s", n: "Slytherin", e: "\ud83d\udc0d", c: "38,150,98", t: "Ambitious, cunning, resourceful" },
    { k: "r", n: "Ravenclaw", e: "\ud83e\udd85", c: "62,108,214", t: "Clever, curious, original" },
    { k: "h", n: "Hufflepuff", e: "\ud83e\udda1", c: "226,170,36", t: "Loyal, patient, kind" }
  ];
  function LS() { return X.LS || W.localStorage; }
  function rd() { try { return JSON.parse(LS().getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  function wr(o) { try { LS().setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  function pid() { var c = X.pfCur && X.pfCur(); return (c && c.id) || "p1"; }
  function hOf(k) { for (var i = 0; i < HOUSES.length; i++) if (HOUSES[i].k === k) return HOUSES[i]; return null; }
  function house() { var o = rd(); return (o.h && o.h[pid()]) || ""; }
  function nox() { var o = rd(); return !!(o.n && o.n[pid()]); }
  function active() { return H.getAttribute("data-theme") === "wizarding"; }
  function paint() {
    HOUSES.forEach(function (h) { H.classList.remove("wz5-" + h.k); });
    H.classList.remove("wz5-nox");
    if (!active()) return;
    var h = hOf(house()); if (h) H.classList.add("wz5-" + h.k);
    if (nox()) H.classList.add("wz5-nox");
  }
  function setHouse(k) { var o = rd(); o.h = o.h || {}; o.h[pid()] = k; wr(o); paint(); if (X.renderSettings) X.renderSettings(); }
  function setNox(b) { var o = rd(); o.n = o.n || {}; if (b) o.n[pid()] = 1; else delete o.n[pid()]; wr(o); paint(); if (X.renderSettings) X.renderSettings(); }
  function sort(fromSettings) {
    if (M || !active()) return;
    var cur = house();
    M = X.layer("wz5", '<div class="wz5-box"><div class="wz5-hat" aria-hidden="true">\ud83c\udfa9</div><h2>' + (hOf(cur) ? "Change your house" : "The Sorting") + "</h2>" +
      "<p>Pick your house and Cable lights up in its colours on every screen of this profile. Or let the Hat decide.</p><div class=\"wz5-hs\">" +
      HOUSES.map(function (h) { return '<button type="button" class="wz5-hb' + (h.k === cur ? " cur" : "") + '" data-h="' + h.k + '" style="--hc:' + h.c + '"' + (h.k === cur ? " data-first" : "") + '><span aria-hidden="true">' + h.e + "</span><b>" + h.n + "</b><small>" + h.t + "</small></button>"; }).join("") +
      '</div><p class="wz5-pick" aria-live="polite"></p><div class="btns"><button type="button" class="btn pri" data-h="?"' + (cur ? "" : " data-first") + '>\ud83c\udfa9 Let the Hat decide</button><button type="button" class="btn sec" data-h="-">' + (fromSettings ? "Close" : "Not now") + "</button></div></div>",
      { back: function () { done(); } });
    function done() { if (M) { M.close(); M = null; } }
    var busy = false;
    M.el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-h]"); if (!b || busy) return;
      var k = b.getAttribute("data-h");
      if (k === "-") { if (!house()) { var o = rd(); o.h = o.h || {}; o.h[pid()] = "u"; wr(o); X.toast("You can be sorted any time in Settings."); } return done(); }
      if (k === "?") { busy = true; var p = HOUSES[Math.floor(Math.random() * 4)], t = X.$(".wz5-pick", M.el); t.textContent = "Hmm\u2026 difficult. Very difficult\u2026"; setTimeout(function () { if (!M) return; t.textContent = p.e + " " + p.n.toUpperCase() + "!"; setHouse(p.k); setTimeout(function () { done(); X.toast(p.e + " Welcome to " + p.n + "!"); }, 1300); }, 1500); return; }
      var h = hOf(k); if (!h) return; setHouse(h.k); setTimeout(function () { done(); X.toast(h.e + " Welcome to " + h.n + "!"); }, 450);
    });
    X.focusFirst(M.el);
  }
  /* first time a profile opens Cable on the Wizarding theme: the Sorting (after the profile picker / intro are gone) */
  function maybe() {
    if (!active() || house()) return;
    var n = 0, iv = setInterval(function () {
      if (++n > 60 || !active() || house()) return clearInterval(iv);
      if (X.ready && !D.querySelector(".pfl, .cx-ov, #cable-perks, #intro") && !(X.player && X.player())) { clearInterval(iv); sort(false); }
    }, 1000);
  }
  if (W.MutationObserver) new MutationObserver(function () { paint(); maybe(); }).observe(H, { attributes: true, attributeFilter: ["data-theme"] });
  paint();
  W.addEventListener("p5:ready", function () { paint(); maybe(); });
  X.settings.push({ id: "wiz", title: "Wizarding Week", order: 31, rows: function () {
    if (!active()) return [];
    var h = hOf(house());
    return [{ label: "House", value: h ? h.e + " " + h.n : "Not sorted yet", act: function () { sort(true); } },
      { label: "Light", sub: "Nox dims the room", value: nox() ? "Nox (dim)" : "Lumos", act: function () { setNox(!nox()); X.toast(nox() ? "Nox \u2014 lights down" : "Lumos \u2014 lights up"); } }];
  } });
  W.P5WIZ = { active: active, house: house, setHouse: setHouse, nox: nox, setNox: setNox, sort: sort, houses: HOUSES, label: function () { var h = hOf(house()); return h ? h.e + " " + h.n : "Not sorted yet"; } };
})();
