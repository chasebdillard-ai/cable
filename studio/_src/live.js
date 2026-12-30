/* Cable Live Ratings (owner only). Views: On air now, Final ratings, Top shows, Records, Report. */
var L = { day: etDay(), minLen: 5, q: "", topDays: 7, topSort: "avg", rep: null, recs: null };
function chip(r) { return '<span class="net">' + esc((r.num ? r.num + " " : "") + (r.network || r.ch)) + "</span>"; }
function thinNote(d) {
  if (!d) return "";
  var full = d.day === etDay() ? Math.round((Date.now() - Date.parse(d.day + "T05:00:00Z")) / 60000) : 1440;
  if (d.minutes_logged >= Math.min(full, 1440) * 0.93) return "";
  return '<div class="note">Measured ' + fmt(d.minutes_logged) + " of " + fmt(Math.min(full, 1440)) + " minutes " + (d.day === etDay() ? "so far today" : "this day")
    + ". Gaps are times the counter was down (Dec 20\u201323 it hit the free-plan limit), so totals here are lower than what really aired.</div>";
}
var APP = {
  title: "Cable Live Ratings", sub: "Owner only \u00b7 live TV audience", icon: "icon-192.png",
  tabs: [["onair", "On air now"], ["finals", "Final ratings"], ["top", "Top shows"], ["records", "Records"], ["report", "Report"]],
  onShow: function (t) { if (t === "onair") go("onair", true); },
  views: {
    onair: function (m) {
      function draw(j) {
        if (CUR !== "onair") return;
        var on = j.programs.filter(function (r) { return r.screens > 0; }), off = j.programs.length - on.length;
        var h = '<div class="kpis"><div class="kpi"><span><i class="live" style="display:inline-block"></i>Watching live</span><b>' + fmt(j.total) + '</b><i>screens right now</i></div>'
          + '<div class="kpi"><span>Programs on air</span><b>' + fmt(on.length) + '</b><i>with at least 1 screen</i></div>'
          + '<div class="kpi"><span>On Demand</span><b>' + fmt(j.on_demand_screens) + '</b><i>screens (not in live totals)</i></div>'
          + '<div class="kpi"><span>Updated</span><b style="font-size:1.1rem">' + esc(tET(j.updated || j.now)) + '</b><i>refreshes every 30 s</i></div></div>';
        h += '<div class="card"><h2>On air now <span class="sub">running audience of each program since it started (ET)</span></h2>';
        if (!on.length) h += '<div class="empty">Nobody is watching live right now.</div>';
        else h += '<div class="scroll"><table><thead><tr><th class="l">#</th><th class="l">Program</th><th>Now</th><th>Running avg</th><th>Peak so far</th><th>Reach so far</th><th class="hide-sm">Minutes</th></tr></thead><tbody>'
          + on.map(function (r, i) {
            return '<tr><td class="l rk">' + (i + 1) + '</td><td class="l">' + chip(r) + '<div class="t">' + esc(r.program) + '</div><div class="m">' + (r.started_et ? "Since " + esc(r.started_et) + " \u00b7 " + fmt(r.on_air_min) + " min on air" : "Just started") + '</div></td>'
              + '<td><b>' + fmt(r.screens) + '</b></td><td>' + fmt(r.running_avg, 1) + '</td><td>' + fmt(r.peak) + '<div class="m">' + esc(r.peak_at_et) + '</div></td><td>' + fmt(r.reach) + '</td><td class="hide-sm">' + fmt(r.minutes) + '</td></tr>';
          }).join("") + "</tbody></table></div>";
        if (off) h += '<p class="muted">' + off + " more program" + (off > 1 ? "s" : "") + " had viewers in the last 10 minutes and none now.</p>";
        h += '<p class="muted">Running avg = screen-minutes so far \u00f7 minutes measured on air. Reach = different devices that tuned in to this airing. Numbers become final in <a href="#finals">Final ratings</a> once the program ends.</p></div>';
        m.innerHTML = h;
      }
      var load = function () { api("/live/onair").then(draw).catch(function (e) { fail(m, e); }); };
      load(); every(30000, load);
    },
    finals: function (m) {
      function load() {
        api("/live/daily?from=" + L.day + "&to=" + L.day).then(function (j) {
          if (CUR !== "finals") return; var d = j.days[0], all = (d.airings || []).filter(function (a) { return a.final; });
          var rows = all.filter(function (a) { return a.measured_min >= L.minLen || L.minLen === 0; });
          if (L.q) { var q = L.q.toLowerCase(); rows = rows.filter(function (a) { return (a.program + " " + a.network + " " + a.num).toLowerCase().indexOf(q) >= 0; }); }
          var T = d.total, today = L.day === etDay();
          var h = '<div class="row"><button class="btn sm" id="pv">\u2039</button><input type="date" id="dy" value="' + L.day + '" max="' + etDay() + '"><button class="btn sm" id="nx"' + (today ? " disabled" : "") + '>\u203a</button>'
            + '<select id="ml"><option value="5">Airings 5+ min</option><option value="15">15+ min</option><option value="1">All airings</option></select><input type="search" id="q" placeholder="Search show or channel" value="' + esc(L.q) + '"></div>';
          h += thinNote(d);
          h += '<div class="kpis"><div class="kpi"><span>Avg audience</span><b>' + fmt(T.ama, 1) + '</b><i>screens per minute, all live TV</i></div><div class="kpi"><span>Peak</span><b>' + fmt(T.peak) + '</b><i>at ' + esc(T.peak_at_et || "–") + '</i></div>'
            + '<div class="kpi"><span>Reach</span><b>' + fmt(T.reach) + '</b><i>unique screens that day</i></div><div class="kpi"><span>Minutes watched</span><b>' + fmt(T.minutes) + '</b><i>' + hm(T.minutes) + ' of viewing</i></div></div>';
          h += '<div class="card"><h2>Final ratings \u00b7 ' + esc(dayLabel(L.day)) + ' <span class="sub">' + fmt(rows.length) + " airings" + (today ? " that have ended" : "") + ', ranked by average audience</span> <button class="btn sm" id="dr" style="margin-left:auto">Day report</button></h2>';
          if (!rows.length) h += '<div class="empty">No finished airings with viewers' + (L.q ? " match" : "") + ' for this day.</div>';
          else h += '<div class="scroll"><table><thead><tr><th class="l">#</th><th class="l">Program</th><th>Avg</th><th>Peak</th><th>Reach</th><th>Minutes</th></tr></thead><tbody>'
            + rows.slice(0, 300).map(function (a, i) {
              return '<tr class="click" data-i="' + all.indexOf(a) + '"><td class="l rk">' + (i + 1) + '</td><td class="l">' + chip(a) + '<div class="t">' + esc(a.program) + '</div><div class="m">' + esc(a.air_start_et.replace(" ET", "")) + "\u2013" + esc(a.end_et) + " \u00b7 " + fmt(a.aired_min) + ' min</div></td>'
                + '<td><b>' + fmt(a.ama, 1) + '</b></td><td>' + fmt(a.peak) + '<div class="m">' + esc(a.peak_at_et) + '</div></td><td>' + fmt(a.reach) + (a.reach_kind === "airing" ? "" : '<div class="m" title="Before per-airing reach (Dec 23) this is the day or peak figure">' + (a.reach_kind === "day" ? "day" : "\u2265 peak") + "</div>") + '</td><td>' + fmt(a.minutes) + "</td></tr>";
            }).join("") + "</tbody></table></div>" + (rows.length > 300 ? '<p class="muted">Showing the top 300.</p>' : "");
          h += '<p class="muted">Avg = screen-minutes \u00f7 minutes measured on air. Reach = different devices that watched this airing. Tap a row for a shareable report.</p></div>';
          h += '<div class="card"><h2>Networks \u00b7 ' + esc(dayLabel(L.day)) + '</h2><div class="scroll"><table><thead><tr><th class="l">#</th><th class="l">Network</th><th>Avg</th><th>Peak</th><th>Reach</th><th class="hide-sm">Share</th></tr></thead><tbody>'
            + d.networks.slice(0, 25).map(function (n) { return '<tr><td class="l rk">' + n.rank + '</td><td class="l">' + chip(n) + '</td><td>' + fmt(n.ama, 1) + '</td><td>' + fmt(n.peak) + '</td><td>' + fmt(n.reach) + '</td><td class="hide-sm">' + fmt(n.share, 1) + '%</td></tr>'; }).join("") + "</tbody></table></div></div>";
          m.innerHTML = h;
          $("#ml").value = String(L.minLen === 0 ? 1 : L.minLen);
          $("#dy").onchange = function () { if (this.value) { L.day = this.value > etDay() ? etDay() : this.value; load(); } };
          $("#pv").onclick = function () { L.day = dayAdd(L.day, -1); load(); };
          $("#nx").onclick = function () { if (!today) { L.day = dayAdd(L.day, 1); load(); } };
          $("#ml").onchange = function () { L.minLen = +this.value; load(); };
          $("#q").oninput = function () { L.q = this.value; clearTimeout(L.qt); L.qt = setTimeout(load, 350); };
          $("#dr").onclick = function () { L.rep = { kind: "day", day: L.day, d: d }; go("report"); };
          m.querySelectorAll("tr.click").forEach(function (tr) { tr.onclick = function () { L.rep = { kind: "prog", day: L.day, a: all[+tr.getAttribute("data-i")] }; go("report"); }; });
          if (L.q) { var qi = $("#q"); qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); }
        }).catch(function (e) { fail(m, e); });
      }
      load(); every(300000, function () { if (L.day === etDay() && !document.activeElement.matches("input")) load(); });
    },
    top: function (m) {
      function load() {
        var to = etDay(), from = dayAdd(to, -(L.topDays - 1));
        api("/live/top?from=" + from + "&to=" + to).then(function (j) {
          if (CUR !== "top") return;
          var key = L.topSort === "reach" ? "reach" : L.topSort === "min" ? "minutes" : L.topSort === "peak" ? "peak" : "avg";
          var rows = j.shows.filter(function (x) { return x.aired_min >= 15; }).sort(function (a, b) { return b[key] - a[key]; }).slice(0, 100);
          var h = '<div class="row"><select id="rg"><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select>'
            + '<select id="so"><option value="avg">Rank by average audience</option><option value="reach">Rank by reach</option><option value="min">Rank by minutes watched</option><option value="peak">Rank by peak</option></select></div>';
          h += '<div class="card"><h2>Top shows <span class="sub">' + esc(dayLabel(j.from)) + (j.from !== j.to ? " \u2013 " + esc(dayLabel(j.to)) : "") + ' \u00b7 shows with 15+ minutes on air</span></h2>';
          if (!rows.length) h += '<div class="empty">No data yet for this range.</div>';
          else h += '<div class="scroll"><table><thead><tr><th class="l">#</th><th class="l">Show</th><th>Avg</th><th>Reach</th><th>Peak</th><th>Minutes</th><th class="hide-sm">Airings</th></tr></thead><tbody>'
            + rows.map(function (x, i) {
              return '<tr><td class="l rk">' + (i + 1) + '</td><td class="l"><div class="t">' + esc(x.show) + '</div><div class="m">' + x.networks.map(esc).join(", ") + " \u00b7 " + hm(x.aired_min) + ' on air</div></td><td><b>' + fmt(x.avg, 1) + '</b></td><td>' + fmt(x.reach)
                + '</td><td>' + fmt(x.peak) + '<div class="m">' + esc(x.peak_at_et) + '</div></td><td>' + fmt(x.minutes) + '</td><td class="hide-sm">' + fmt(x.airings) + "</td></tr>";
            }).join("") + "</tbody></table></div>";
          h += '<p class="muted">Episodes are grouped under their show name. Avg = screen-minutes \u00f7 minutes on air across all airings. Reach adds up each airing\u2019s devices, so one device watching two airings counts twice.</p></div>';
          m.innerHTML = h; $("#rg").value = String(L.topDays); $("#so").value = L.topSort;
          $("#rg").onchange = function () { L.topDays = +this.value; load(); }; $("#so").onchange = function () { L.topSort = this.value; load(); };
        }).catch(function (e) { fail(m, e); });
      }
      load();
    },
    records: function (m) {
      api("/live/records").then(function (r) {
        if (CUR !== "records") return; L.recs = r;
        function tile(lbl, v, sub) { return '<div class="kpi"><span>' + esc(lbl) + '</span><b>' + v + '</b><i>' + sub + '</i></div>'; }
        var pt = r.peak_total, pc = r.peak_channel, rd = r.reach_day, rp = r.reach_program, ap = r.ama_program;
        var h = '<div class="kpis">'
          + tile("Most screens at once", pt ? fmt(pt.v) : "–", pt ? esc(pt.at_et) : "")
          + tile("Biggest day reach", rd ? fmt(rd.v) : "–", rd ? esc(dayLabel(rd.day)) : "")
          + tile("Biggest program reach", rp ? fmt(rp.reach) : "–", rp ? esc(rp.program) + " \u00b7 " + esc(rp.network) + ", " + esc(dayLabel(rp.day)) : "")
          + tile("Highest channel peak", pc ? fmt(pc.v) : "–", pc ? esc(pc.network) + " \u00b7 " + esc(pc.program || "") + ", " + esc(pc.at_et) : "")
          + tile("Best average (15+ min)", ap ? fmt(ap.ama, 1) : "–", ap ? esc(ap.program) + " \u00b7 " + esc(ap.network) + ", " + esc(dayLabel(ap.day)) : "")
          + tile("Best day average", r.ama_day ? fmt(r.ama_day.v, 1) : "–", r.ama_day ? esc(dayLabel(r.ama_day.day)) : "") + "</div>";
        h += '<div class="note">Records cover what Cable has measured since ' + esc(r.first_day ? dayLabel(r.first_day) : "tracking began") + '. Counter outages Dec 20\u201323 mean those days are undercounted. Today is included live.</div>';
        function list(title, arr, key, lbl) {
          return '<div class="card"><h2>' + title + '</h2><div class="scroll"><table><thead><tr><th class="l">#</th><th class="l">Program</th><th>' + lbl + '</th><th>Avg</th><th>Peak</th></tr></thead><tbody>'
            + arr.map(function (a, i) { return '<tr><td class="l rk">' + (i + 1) + '</td><td class="l">' + chip(a) + '<div class="t">' + esc(a.program) + '</div><div class="m">' + esc(dayLabel(a.day)) + ", " + esc(a.air_start_et) + '</div></td><td><b>' + fmt(a[key], key === "ama" ? 1 : 0) + '</b></td><td>' + fmt(a.ama, 1) + '</td><td>' + fmt(a.peak) + "</td></tr>"; }).join("")
            + "</tbody></table></div></div>";
        }
        h += list("Top programs all-time \u00b7 reach", r.top_reach.slice(0, 15), "reach", "Reach");
        h += list("Top programs all-time \u00b7 average audience (15+ min)", r.top_avg.slice(0, 15), "ama", "Avg");
        h += '<div class="card"><h2>Milestones <span class="sub">newest first</span></h2>' + (r.milestones.length ? '<div class="scroll"><table><tbody>' + r.milestones.map(function (x) {
          return '<tr><td class="l"><div class="t">' + esc(x.label) + '</div><div class="m">' + esc(x.at_et || dayLabel(x.day)) + (x.network ? " \u00b7 " + esc(x.network) : "") + (x.program ? " \u00b7 " + esc(x.program) : "") + '</div></td><td><b>' + fmt(x.value) + "</b></td></tr>";
        }).join("") + "</tbody></table></div>" : '<div class="empty">No milestones yet.</div>') + "</div>";
        h += '<div class="card"><h2>Overload moments <span class="sub">one channel at 3\u00d7+ its normal level (and 15+ screens)</span></h2>' + (r.overloads.length ? '<div class="scroll"><table><thead><tr><th class="l">When</th><th class="l">Channel \u00b7 program</th><th>Screens</th><th>Normal</th><th>\u00d7</th></tr></thead><tbody>' + r.overloads.slice(0, 50).map(function (o) {
          return '<tr><td class="l">' + esc(o.at_et) + '</td><td class="l">' + chip(o) + '<div class="m">' + esc(o.program) + '</div></td><td><b>' + fmt(o.screens) + '</b></td><td>' + fmt(o.baseline, 1) + '</td><td>' + fmt(o.x, 1) + "</td></tr>";
        }).join("") + "</tbody></table></div>" : '<div class="empty">No overloads yet.</div>') + "</div>";
        m.innerHTML = h;
      }).catch(function (e) { fail(m, e); });
    },
    report: function (m) {
      var R = L.rep;
      if (!R) {
        m.innerHTML = '<div class="card"><h2>Report</h2><p class="muted">Pick a day, or open <a href="#finals" id="gf">Final ratings</a> and tap a program, to make a clean report you can screenshot or share with a partner.</p><div class="row"><input type="date" id="rd" value="' + dayAdd(etDay(), -1) + '" max="' + etDay() + '"><button class="btn pri" id="rg">Day report</button></div></div>';
        $("#gf").onclick = function (e) { e.preventDefault(); go("finals"); };
        $("#rg").onclick = function () { var d = $("#rd").value || etDay(); api("/live/daily?from=" + d + "&to=" + d).then(function (j) { L.rep = { kind: "day", day: d, d: j.days[0] }; go("report"); }).catch(function (e) { fail(m, e); }); };
        return;
      }
      var stats, title, sub, extra = "";
      if (R.kind === "prog") {
        var a = R.a; title = a.program; sub = (a.num ? "Channel " + a.num + " \u00b7 " : "") + a.network + " \u00b7 " + dayLabel(R.day) + " \u00b7 " + a.air_start_et.replace(" ET", "") + "\u2013" + a.end_et;
        stats = [["Average audience", fmt(a.ama, 1), "screens per minute"], ["Peak audience", fmt(a.peak), "at " + a.peak_at_et], ["Total reach", fmt(a.reach), a.reach_kind === "airing" ? "unique screens" : "unique screens (at least)"], ["Minutes watched", fmt(a.minutes), hm(a.minutes)]];
        extra = fmt(a.share, 1) + "% share of live Cable viewing during the airing";
      } else {
        var T = R.d.total, n1 = R.d.number_one; title = "Cable \u00b7 " + dayLabel(R.day); sub = "All live channels \u00b7 full day, Eastern Time";
        stats = [["Average audience", fmt(T.ama, 1), "screens per minute"], ["Peak audience", fmt(T.peak), "at " + (T.peak_at_et || "–")], ["Total reach", fmt(T.reach), "unique screens"], ["Minutes watched", fmt(T.minutes), hm(T.minutes)]];
        extra = n1 ? "#1 program: " + n1.program + " (" + n1.network + "), " + fmt(n1.ama, 1) + " avg" : "";
      }
      var txt = title + "\n" + sub + "\n" + stats.map(function (s) { return s[0] + ": " + s[1] + " (" + s[2] + ")"; }).join("\n") + (extra ? "\n" + extra : "") + "\nMeasured by Cable \u00b7 watch.cable-tv.workers.dev";
      m.innerHTML = '<div class="row"><button class="btn sm" id="bk">\u2039 Back</button><span class="sp" style="flex:1"></span><button class="btn sm" id="cp">Copy text</button>' + (navigator.share ? '<button class="btn sm pri" id="sh">Share</button>' : "") + '</div>'
        + '<div class="rep" id="rep"><div class="rh"><img src="/cable-logo.png" alt="Cable" class="lg"><span>Ratings Report</span></div><h3>' + esc(title) + '</h3><p class="rs">' + esc(sub) + '</p><div class="rg">'
        + stats.map(function (s) { return '<div><span>' + esc(s[0]) + '</span><b>' + esc(s[1]) + '</b><i>' + esc(s[2]) + "</i></div>"; }).join("") + '</div>' + (extra ? '<p class="rx">' + esc(extra) + "</p>" : "")
        + '<p class="rf">Measured by Cable from live viewer heartbeats. A screen is one device watching; reach counts each device once.' + (R.kind === "day" && R.d.minutes_logged < 1380 ? " " + fmt(R.d.minutes_logged) + " of 1,440 minutes were measured this day." : "") + '</p></div>';
      $("#bk").onclick = function () { L.rep = null; go(R.kind === "prog" ? "finals" : "report"); };
      $("#cp").onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { $("#cp").textContent = "Copied"; }, function () { prompt("Copy:", txt); }); };
      if ($("#sh")) $("#sh").onclick = function () { navigator.share({ title: title, text: txt }).catch(function () {}); };
    }
  }
};
