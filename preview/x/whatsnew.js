/* Cable Prism What's New (2026-12-31). Native port of the old app's version.js.
   Notes: preview/config/whats_new.json { version, date, title, hero{img,k,t,d}, items:[{t,d,list?}], ok } (Prism 5.0 card on top).
   Same behavior as version.js: opens by itself once per "version" on each device (localStorage "cable_wn_seen" = the version the
   viewer pressed OK on, same key), only after 3 quiet seconds with no intro, profile picker or other dialog on screen; gives up
   after 15 min and tries again next open. Settings row "Cable version" opens it any time. TV: OK / Back close, up/down scroll.
   window.CABLE_VERSION / CABLE_WHATSNEW() / CABLE_WN kept for parity + debugging. */
(function () {
  var W = window, D = document, X = W.P5; if (!X) return;
  var KEY = "cable_wn_seen", st = { data: null, shown: 0, err: null };
  W.CABLE_VERSION = "5.0"; W.CABLE_WN = st;
  function seen() { try { return X.LS.getItem(KEY) || ""; } catch (e) { return ""; } }
  function markSeen(v) { try { X.LS.setItem(KEY, v); } catch (e) {} }
  var loadP = null;
  function load() {
    if (st.data) return Promise.resolve(st.data);
    if (!loadP) loadP = X.J("config/whats_new.json?t=" + Math.floor(Date.now() / 6e4)).then(function (d) {
      if (!(d && d.version && d.items && d.items.length)) throw new Error("bad");
      st.data = d; W.CABLE_VERSION = String(d.version); X.renderSettings && X.renderSettings(); return d;
    })["catch"](function (e) { loadP = null; st.err = String(e && e.message || e); return null; });
    return loadP;
  }
  var cur = null;
  function show(d) {
    if (!d) return load().then(function (r) { if (r) show(r); });
    if (cur) return;
    var esc = X.esc, ver = String(d.version), h = d.hero;
    var html = '<div class="wn5-box" role="document"><div class="wn5-sc" id="wn5-sc">' +
      (h ? '<div class="wn5-hero">' + (h.img ? '<img class="wn5-lock" alt="Cable is Able" src="' + esc(X.U5(h.img)) + '">' : "") + '<span class="wn5-k">' + esc(h.k || "UPDATE " + ver) + '</span><h2>' + esc(h.t || d.title) + '</h2><p>' + esc(h.d || "") + "</p></div>" : "") +
      '<div class="wn5-b"><span class="wn5-pill">UPDATE ' + esc(ver) + '</span><h3>' + esc(d.title || "What\u2019s new on Cable") + '</h3><ul class="wn5-l">' +
      d.items.map(function (it) {
        var extra = it.list && d[it.list] && d[it.list].length ? '<div class="wn5-x">' + esc(d[it.list].join(" \u00b7 ")) + "</div>" : "";
        return "<li><b>" + esc(it.t) + "</b><span>" + esc(it.d) + "</span>" + extra + "</li>";
      }).join("") + "</ul></div></div>" +
      '<div class="wn5-f"><button type="button" class="btn pri" id="wn5-ok" data-first>' + esc(d.ok || "OK") + "</button></div></div>";
    var L = X.layer("wn5", html, {
      back: close,
      keys: function (e) {
        var k = e.keyCode, sc = D.getElementById("wn5-sc");
        if (k === 38 || k === 40) { if (sc) sc.scrollTop += (k === 40 ? 1 : -1) * Math.max(60, sc.clientHeight * 0.4); return true; }
        if (k === 13 && !(D.activeElement && L.el.contains(D.activeElement) && D.activeElement.id !== "wn5-ok")) { close(); return true; }
        return false;
      }
    });
    L.el.setAttribute("aria-label", "What's new in Cable " + ver);
    cur = L; st.shown++;
    function close() { markSeen(ver); if (cur) { cur.close(); cur = null; } }
    L.el.addEventListener("click", function (e) { if (e.target.id === "wn5-ok" || e.target === L.el) close(); });
    X.focusFirst(L.el);
  }
  W.CABLE_WHATSNEW = function () { show(st.data); };
  X.whatsNew = { open: function () { show(st.data); }, data: function () { return st.data; } };
  function blocked() {
    if (D.getElementById("cbid")) return true;               /* intro (intro.js) */
    var l = D.querySelectorAll(".pfl");                        /* any Prism dialog: profile picker, PIN, menus */
    for (var i = 0; i < l.length; i++) if (!l[i].classList.contains("wn5") && !l[i].classList.contains("out")) return true;
    return !X.ready;
  }
  function auto() {
    load().then(function (d) {
      if (!d || seen() === String(d.version)) return;
      var n = 0, ok = 0, t = setInterval(function () {
        if (cur || seen() === String(d.version)) { clearInterval(t); return; }
        ok = blocked() ? 0 : ok + 1;
        if (ok >= 3) { clearInterval(t); show(d); }
        else if (++n > 900) clearInterval(t);
      }, 1000);
    });
  }
  X.settings.push({ id: "about", title: "About", order: 90, rows: function () {
    return [{ id: "set-cablever", label: "Cable version", sub: "What\u2019s new in this update", value: W.CABLE_VERSION, act: function () { show(st.data); } }];
  } });
  if (/[?&]nown=1/.test(location.search) || /[?&]nopf=1/.test(location.search) && !/[?&]svc=1/.test(location.search)) return;   /* test runs (other suites) */
  setTimeout(auto, 2000);
})();
