/* Cable On Demand Ratings (owner only). Views: Now, Titles (+ title detail), Viewers. */
var O = { days: 7, q: "", show: null, vq: "" };
function rng() { var to = etDay(); return { from: dayAdd(to, -(O.days - 1)), to: to }; }
function who(v) {
  if (v.signed_in) return '<div class="t">' + esc(v.name || v.email || "Cable account") + ' <span class="badge ac">Signed in</span></div><div class="m">' + esc(v.email || v.account_id) + "</div>";
  return '<div class="t">' + esc(v.label || "Device") + ' <span class="badge">Anonymous</span></div><div class="m">Not signed in</div>';
}
function comp(c) { return c == null ? "–" : Math.round(c * 100) + "%"; }
function epName(e) { return (e.season || e.episode ? "S" + e.season + " E" + e.episode + " \u00b7 " : "") + e.title; }
function rangeSel(id) { return '<select id="' + id + '"><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select>'; }
var NOTE = '<div class="note">Title totals start Dec 22, 2026; who-watched lists start Dec 23, 2026 (evening). Viewers are named only when signed in to Cable; everyone else is an anonymous device. Completion shows once the player reports how far a viewer got.</div>';
var APP = {
  title: "Cable On Demand Ratings", sub: "Owner only \u00b7 every title, every viewer", icon: "icon-192.png",
  tabs: [["now", "Watching now"], ["titles", "Titles"], ["viewers", "Viewers"]],
  onShow: function (t) { if (t === "now") go("now", true); },
  views: {
    now: function (m) {
      function load() {
        api("/od/now").then(function (j) {
          if (CUR !== "now") return;
          var h = '<div class="kpis"><div class="kpi"><span><i class="live" style="display:inline-block"></i>Watching On Demand</span><b>' + fmt(j.total) + '</b><i>screens right now</i></div><div class="kpi"><span>Titles playing</span><b>' + fmt(j.shows.length) + '</b><i>refreshes every minute</i></div></div>';
          h += '<div class="card"><h2>Watching now</h2>' + (j.shows.length ? '<div class="scroll"><table><thead><tr><th class="l">Title</th><th>Screens</th></tr></thead><tbody>' + j.shows.map(function (s) {
            return '<tr class="click" data-s="' + esc(s.show) + '"><td class="l"><div class="t">' + esc(s.show) + (s.adult ? ' <span class="badge">18+</span>' : "") + '</div><div class="m">' + s.episodes.slice(0, 4).map(function (e) { return esc(epName(e)) + (e.screens > 1 ? " (" + e.screens + ")" : ""); }).join(" \u00b7 ") + '</div></td><td><b>' + fmt(s.screens) + "</b></td></tr>";
          }).join("") + "</tbody></table></div>" : '<div class="empty">Nobody is watching On Demand right now.</div>') + "</div>";
          m.innerHTML = h; bindShows(m);
        }).catch(function (e) { fail(m, e); });
      }
      load(); every(60000, load);
    },
    titles: function (m, arg) {
      if (arg) return detail(m, arg);
      var r = rng();
      api("/od/range?from=" + r.from + "&to=" + r.to).then(function (j) {
        if (CUR !== "titles") return;
        function draw() {
          var rows = j.shows; if (O.q) { var q = O.q.toLowerCase(); rows = rows.filter(function (s) { return s.show.toLowerCase().indexOf(q) >= 0; }); }
          var t = j.daily_totals.reduce(function (a, d) { a.min += d.minutes; a.plays += d.plays; a.peak = Math.max(a.peak, d.peak); return a; }, { min: 0, plays: 0, peak: 0 });
          var h = '<div class="row">' + rangeSel("rg") + '<input type="search" id="q" placeholder="Search titles" value="' + esc(O.q) + '"></div>' + NOTE;
          h += '<div class="kpis"><div class="kpi"><span>Minutes watched</span><b>' + fmt(t.min) + '</b><i>' + hm(t.min) + '</i></div><div class="kpi"><span>Plays</span><b>' + fmt(t.plays) + '</b><i>title starts</i></div><div class="kpi"><span>Titles watched</span><b>' + fmt(j.shows.length) + '</b><i>' + esc(dayLabel(j.from)) + (j.from !== j.to ? " \u2013 " + esc(dayLabel(j.to)) : "") + '</i></div><div class="kpi"><span>Peak at once</span><b>' + fmt(t.peak) + '</b><i>On Demand screens</i></div></div>';
          h += '<div class="card"><h2>Daily minutes</h2>' + spark(j.daily_totals.map(function (d) { return d.minutes; }), Math.min(1100, 34 * j.daily_totals.length + 40), 70) + '<div class="m muted">' + j.daily_totals.map(function (d) { return dayLabel(d.day).replace(/^\w+, /, "") + ": " + fmt(d.minutes) + " min, " + fmt(d.reach) + " viewers"; }).slice(-7).join(" \u00b7 ") + "</div></div>";
          h += '<div class="card"><h2>All titles <span class="sub">' + fmt(rows.length) + ' \u00b7 ranked by minutes watched \u00b7 tap one for episodes and viewers</span></h2>' + (rows.length ? '<div class="scroll"><table><thead><tr><th class="l">#</th><th class="l">Title</th><th>Minutes</th><th>Plays</th><th>Viewer-days</th><th>Peak</th><th class="hide-sm">Trend</th></tr></thead><tbody>'
            + rows.slice(0, 400).map(function (s) {
              return '<tr class="click" data-s="' + esc(s.show) + '"><td class="l rk">' + s.rank + '</td><td class="l"><div class="t">' + esc(s.show) + (s.adult ? ' <span class="badge">18+</span>' : "") + '</div><div class="m">' + esc(s.type) + " \u00b7 " + fmt(s.avg_min_per_viewer_day, 1) + ' min per viewer-day</div></td><td><b>' + fmt(s.min) + '</b></td><td>' + fmt(s.plays) + '</td><td>' + fmt(s.viewer_days) + '</td><td>' + fmt(s.peak) + '</td><td class="hide-sm">' + spark(s.series.map(function (x) { return x.min; }), 90, 22) + "</td></tr>";
            }).join("") + "</tbody></table></div>" : '<div class="empty">No titles watched in this range.</div>') + "</div>";
          m.innerHTML = h; $("#rg").value = String(O.days);
          $("#rg").onchange = function () { O.days = +this.value; go("titles", true); };
          $("#q").oninput = function () { O.q = this.value; var p = this.selectionStart; draw(); var qi = $("#q"); qi.focus(); qi.setSelectionRange(p, p); };
          bindShows(m);
        }
        draw();
      }).catch(function (e) { fail(m, e); });
    },
    viewers: function (m) {
      var r = rng();
      api("/od/viewers?from=" + r.from + "&to=" + r.to + "&limit=1000").then(function (j) {
        if (CUR !== "viewers") return;
        function draw() {
          var rows = j.viewers; if (O.vq) { var q = O.vq.toLowerCase(); rows = rows.filter(function (v) { return ((v.name || "") + " " + (v.email || "") + " " + v.label + " " + v.shows.map(function (s) { return s.show; }).join(" ")).toLowerCase().indexOf(q) >= 0; }); }
          var h = '<div class="row">' + rangeSel("rg") + '<input type="search" id="q" placeholder="Search viewer or title" value="' + esc(O.vq) + '"></div>' + NOTE;
          h += '<div class="kpis"><div class="kpi"><span>Viewers tracked</span><b>' + fmt(j.viewers_total) + '</b><i>in this range</i></div><div class="kpi"><span>Signed in</span><b>' + fmt(j.signed_in) + '</b><i>named Cable accounts</i></div><div class="kpi"><span>Anonymous</span><b>' + fmt(j.viewers_total - j.signed_in) + '</b><i>devices</i></div></div>';
          h += '<div class="card"><h2>Viewers <span class="sub">most minutes first \u00b7 tap to see what they watched</span></h2>' + (rows.length ? rows.slice(0, 500).map(viewerBlock).join("") : '<div class="empty">No viewer history in this range yet.</div>') + "</div>";
          m.innerHTML = h; $("#rg").value = String(O.days);
          $("#rg").onchange = function () { O.days = +this.value; go("viewers", true); };
          $("#q").oninput = function () { O.vq = this.value; var p = this.selectionStart; draw(); var qi = $("#q"); qi.focus(); qi.setSelectionRange(p, p); };
          bindShows(m);
        }
        draw();
      }).catch(function (e) { fail(m, e); });
    }
  }
};
function viewerBlock(v) {
  return '<details class="vw"><summary><div class="vl">' + who(v) + '</div><div class="vn"><b>' + fmt(v.min) + ' min</b><span>' + fmt(v.titles) + " title" + (v.titles === 1 ? "" : "s") + " \u00b7 last " + esc(v.last_et) + "</span></div></summary><div class=\"vd\">"
    + v.shows.map(function (s) {
      return '<div class="vs"><a href="#" class="sl" data-s="' + esc(s.show) + '">' + esc(s.show) + '</a> <span class="m">' + fmt(s.min) + " min \u00b7 " + esc(s.first_et) + '</span><ul>' + s.episodes.map(function (e) {
        return "<li>" + esc(epName(e)) + ' <span class="m">' + fmt(e.min) + " min" + (e.completion != null ? " \u00b7 " + comp(e.completion) + " done" : "") + " \u00b7 " + esc(e.first_et) + "</span></li>";
      }).join("") + "</ul></div>";
    }).join("") + "</div></details>";
}
function bindShows(m) {
  m.querySelectorAll("[data-s]").forEach(function (el) { el.onclick = function (e) { e.preventDefault(); O.show = el.getAttribute("data-s"); go("titles", false, O.show); }; });
}
function detail(m, show) {
  var r = rng();
  api("/od/show?show=" + encodeURIComponent(show) + "&from=" + r.from + "&to=" + r.to).then(function (j) {
    if (CUR !== "titles") return; var T = j.total;
    var h = '<div class="row"><button class="btn sm" id="bk">\u2039 All titles</button>' + rangeSel("rg") + "</div>";
    h += '<div class="card"><h2 style="font-size:1.25rem">' + esc(show) + (T.adult ? ' <span class="badge">18+</span>' : "") + ' <span class="sub">' + esc(dayLabel(j.from)) + (j.from !== j.to ? " \u2013 " + esc(dayLabel(j.to)) : "") + "</span></h2>"
      + '<div class="kpis" style="margin:0"><div class="kpi"><span>Minutes</span><b>' + fmt(T.min) + '</b><i>' + hm(T.min) + '</i></div><div class="kpi"><span>Plays</span><b>' + fmt(T.plays) + '</b><i>starts</i></div><div class="kpi"><span>Unique viewers</span><b>' + fmt(T.unique_viewers_tracked) + '</b><i>' + fmt(T.signed_in_viewers) + ' signed in (since Dec 23)</i></div><div class="kpi"><span>Viewer-days</span><b>' + fmt(T.viewer_days) + '</b><i>peak ' + fmt(T.peak) + ' at once</i></div></div></div>';
    h += '<div class="card"><h2>Trend <span class="sub">minutes per day</span></h2>' + spark(j.trend.map(function (d) { return d.min; }), Math.min(1100, 34 * j.trend.length + 40), 70) + '<div class="m muted">' + j.trend.slice(-7).map(function (d) { return dayLabel(d.day).replace(/^\w+, /, "") + ": " + fmt(d.min) + " min"; }).join(" \u00b7 ") + "</div></div>";
    h += '<div class="card"><h2>Episodes <span class="sub">' + fmt(j.episodes.length) + "</span></h2>" + (j.episodes.length ? '<div class="scroll"><table><thead><tr><th class="l">Episode</th><th>Minutes</th><th>Plays</th><th>Viewer-days</th><th>Completion</th><th class="hide-sm">Finished</th></tr></thead><tbody>' + j.episodes.map(function (e) {
      return '<tr><td class="l"><div class="t">' + esc(epName(e)) + '</div></td><td><b>' + fmt(e.min) + '</b></td><td>' + fmt(e.plays) + '</td><td>' + fmt(e.viewer_days) + '</td><td>' + comp(e.avg_completion) + (e.completion_samples ? '<div class="m">' + e.completion_samples + " viewer" + (e.completion_samples > 1 ? "s" : "") + "</div>" : "") + '</td><td class="hide-sm">' + fmt(e.completed) + "</td></tr>";
    }).join("") + "</tbody></table></div>" : '<div class="empty">Not watched in this range.</div>') + "</div>";
    h += '<div class="card"><h2>Who watched <span class="sub">' + fmt(j.viewers.length) + " \u00b7 since Dec 23</span></h2>" + (j.viewers.length ? j.viewers.map(viewerBlock).join("") : '<div class="empty">No per-viewer history for this title yet (it starts Dec 23, 2026).</div>') + "</div>";
    m.innerHTML = h; $("#rg").value = String(O.days);
    $("#bk").onclick = function () { O.show = null; go("titles"); };
    $("#rg").onchange = function () { O.days = +this.value; detail(m, show); };
    m.querySelectorAll("details.vw .sl").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); }; });
  }).catch(function (e) { fail(m, e); });
}
