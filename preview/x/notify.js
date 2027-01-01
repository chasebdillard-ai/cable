/* Cable Prism in-app notice banners (2026-12-31). Native port of the old app's notify.js. Same feed (/notify.json:
   {items:[{id, at, until, title, body, img, ch}]}), same "cable_notif_seen" key (a notice seen in the old app is not shown again),
   same rules: while Cable is open, the newest item whose window (at..until, default 1 h) is active drops in once per device as a
   banner for 12 s; older unseen items for the same channel are marked seen. Tap / OK opens the poster with "Watch Channel N"
   (tunes by channel number); Back / Esc dismisses. Feed re-read every 10 min, checked every 15 s. Phones, computers and TVs.
   Optional item fields (2027-01-01): tv:0 = phones/computers only (skipped on TV-class screens, never marked seen there);
   cid = channel id to tune (else ch number); act = label of a button on the banner itself that tunes at once (e.g. "Watch"). */
(function () {
  var W = window, D = document, X = W.P5; if (!X) return;
  var KEY = "cable_notif_seen", items = [], box = null, hideT = 0, cur = null, full = null;
  var quiet = /[?&]nopf=1/.test(location.search) && !/[?&]svc=1/.test(location.search);
  function seen() { return X.jget(KEY, {}) || {}; }
  function mark(id) { var s = seen(); s[id] = 1; X.jset(KEY, s); }
  function img(u) { return !u ? "" : /^(https?:|data:|\/)/.test(u) ? u : X.U5("../" + u); }
  function chByNum(n) { var L = X.S.ch || [], A = X.S.chAll || {}; for (var i = 0; i < L.length; i++) if (+L[i].n === +n) return L[i]; for (var k in A) if (+A[k].n === +n) return A[k]; return null; }
  function chById(id) { var L = X.S.ch || [], A = X.S.chAll || {}; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return A[id] || null; }
  function tune(n, cid) { var c = (cid && chById(cid)) || chByNum(n); if (c) X.playChannel(c.id); else X.toast("Channel " + n + " isn\u2019t available here"); }
  function okHere(it) { return !(X.IS_TV && (it.tv === 0 || it.tv === false)); }
  function topLayer() { var l = D.querySelectorAll(".pfl:not(.out)"); return l.length ? l[l.length - 1] : null; }
  function bk(e) {
    if (!box || !box.classList.contains("on") || topLayer()) return;
    var k = e.keyCode;
    if (k === 13) { e.preventDefault(); e.stopPropagation(); openFull(cur); }
    else if (k === 27 || k === 8 || k === 10009 || k === 461 || k === 166 || k === 4) { if (/^(INPUT|TEXTAREA)$/.test((D.activeElement || {}).tagName || "")) return; e.preventDefault(); e.stopPropagation(); hide(); }
  }
  D.addEventListener("keydown", bk, true);
  function hide() { clearTimeout(hideT); if (box) box.classList.remove("on"); }
  function openFull(it) {
    if (!it) return; hide();
    var esc = X.esc;
    full = X.layer("nf5f", '<div class="nf5-box">' + (it.img ? '<img alt="" src="' + esc(img(it.img)) + '">' : '<h2>' + esc(it.title) + "</h2><p>" + esc(it.body) + "</p>") +
      '<div class="btns">' + (it.ch ? '<button type="button" class="btn pri" data-nf="w" data-first>' + (it.act ? esc(it.act) + " \u00b7 Channel " : "Watch Channel ") + esc(it.ch) + "</button>" : "") + '<button type="button" class="btn sec" data-nf="x"' + (it.ch ? "" : " data-first") + ">Close</button></div></div>", { back: function () { closeFull(); } });
    full.el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-nf]");
      if (b && b.getAttribute("data-nf") === "w") { closeFull(); tune(it.ch, it.cid); }
      else if (b || e.target === full.el) closeFull();
    });
    X.focusFirst(full.el);
  }
  function closeFull() { if (full) { full.close(); full = null; } }
  function show(it) {
    mark(it.id); cur = it;
    if (!box) {
      box = D.createElement("div"); box.className = "nf5"; box.setAttribute("role", "status"); box.tabIndex = -1;
      box.addEventListener("click", function (e) { if (e.target.closest(".nf5-x")) { hide(); return; } if (e.target.closest(".nf5-go")) { hide(); if (cur) tune(cur.ch, cur.cid); return; } openFull(cur); });
      D.body.appendChild(box);
    }
    var esc = X.esc;
    box.innerHTML = (it.img ? '<img alt="" src="' + esc(img(it.img)) + '">' : "") + '<div class="nf5-t"><small>Cable \u00b7 now</small><b>' + esc(it.title) + "</b><span>" + esc(it.body) + "</span>" +
      (X.IS_TV ? '<em>OK to open \u00b7 Back to dismiss</em>' : "") + '</div>' + (it.act && (it.ch || it.cid) ? '<button type="button" class="btn pri sm nf5-go">' + esc(it.act) + '</button>' : "") + '<button type="button" class="nf5-x" aria-label="Dismiss">\u2715</button>';
    requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.add("on"); }); });
    clearTimeout(hideT); hideT = setTimeout(hide, 12000);
  }
  function tick() {
    if (full || (box && box.classList.contains("on"))) return;
    var t = X.now(), s = seen(), pick = null;
    items.forEach(function (it) { if (okHere(it) && it.at <= t && t < (it.until || it.at + 3600) && !s[it.id] && (!pick || it.at > pick.at)) pick = it; });
    if (pick) { items.forEach(function (it) { if (okHere(it) && it.at < pick.at && it.ch === pick.ch && !s[it.id]) mark(it.id); }); show(pick); }
  }
  function load() { X.J("../notify.json?t=" + Math.floor(Date.now() / 6e4)).then(function (j) { items = (j && j.items) || []; tick(); })["catch"](function () {}); }
  X.notify = { test: function (it) { show(it || items[0]); }, items: function () { return items; }, tick: tick, load: load };
  if (quiet) return;
  setTimeout(load, 4000); setInterval(tick, 15000); setInterval(load, 600000);
})();
