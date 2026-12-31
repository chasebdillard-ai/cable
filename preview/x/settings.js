/* Cable Prism Settings (2026-12-31). #/settings lists the sections feature modules register on window.P5.settings:
   { id, title, order, rows: function () { return [{ label, value, href | act: function () {}, id }] } }.
   Every row is a real button/link, so touch, mouse, keyboard and TV remotes all work with the app's own focus. */
(function () {
  var W = window, X = W.P5; if (!X) return;
  function render() {
    var $ = X.$, esc = X.esc;
    var secs = X.settings.slice().sort(function (a, b) { return (a.order || 50) - (b.order || 50); });
    var acts = {}, n = 0;
    var html = '<div class="page set5"><div class="page-h"><div><h1>Settings</h1><p>Your look, Cable+, account and devices. Settings are kept per profile on this device.</p></div></div>' +
      secs.map(function (s) {
        var rows = (s.rows ? s.rows() : []).filter(Boolean);
        if (!rows.length) return "";
        return '<section class="set5-s" id="set-' + esc(s.id) + '"><h2>' + esc(s.title) + '</h2><div class="set5-l">' + rows.map(function (r) {
          var k = "r" + (n++); if (r.act) acts[k] = r.act;
          var inner = '<span class="set5-t"><b>' + esc(r.label) + '</b>' + (r.sub ? '<small>' + esc(r.sub) + '</small>' : "") + '</span>' + (r.value != null ? '<span class="set5-v">' + esc(r.value) + '</span>' : "") + '<span class="set5-c" aria-hidden="true">\u203a</span>';
          return r.href ? '<a class="set5-r" href="' + esc(r.href) + '"' + (r.id ? ' id="' + esc(r.id) + '"' : "") + '>' + inner + '</a>' : '<button type="button" class="set5-r" data-sk="' + k + '"' + (r.id ? ' id="' + esc(r.id) + '"' : "") + '>' + inner + '</button>';
        }).join("") + '</div></section>';
      }).join("") + '</div>';
    X.setView(html, "settings");
    X.$$(".set5-r[data-sk]").forEach(function (b) { b.addEventListener("click", function () { var f = acts[b.getAttribute("data-sk")]; if (f) f(b); }); });
  }
  X.routes.settings = render;
  X.renderSettings = function () { if (/^#\/settings/.test(location.hash)) render(); };
})();
