/* On-Air Shoutouts queue (owner only, 2026-12-25). Every member shoutout waits here; one click approves it (it then airs by
   itself on its channel during its window) or rejects it (optional note the member sees). Approved ones can be pulled.
   Talks to cable-play /so/owner/* with the owner's Cable session. Added to Cable Play Admin as the first tab. */
var SO_OCC = { birthday: ["\ud83c\udf82", "Birthday", "Happy Birthday, {to}!", "#ff2f7e", "#ff9a1f"], anniversary: ["\ud83d\udc8d", "Anniversary", "Happy Anniversary, {to}!", "#8e0e3c", "#d8577e"],
  graduation: ["\ud83c\udf93", "Graduation", "Congratulations, {to}!", "#0f1f57", "#2d4fb3"], gameday: ["\ud83c\udfc8", "Game Day", "Game Day: Go {to}!", "#0b4d2c", "#178a4c"],
  congrats: ["\ud83c\udf89", "Congrats", "Congratulations, {to}!", "#5b21d6", "#11b5a4"], holiday: ["\u2744\ufe0f", "Holiday", "Happy Holidays, {to}!", "#0b5a37", "#b3122e"],
  memory: ["\ud83d\udd4a\ufe0f", "In Memory", "In Loving Memory of {to}", "#23262e", "#4a505c"], justbecause: ["\ud83d\udc9b", "Just Because", "A Shoutout for {to}!", "#ff6a4d", "#ffb21f"] };
var SO_ST = { pending: "Waiting", approved: "Approved", live: "On air now", aired: "Aired", rejected: "Rejected", cancelled: "Cancelled by member", pulled: "Pulled", expired: "Expired (not reviewed in time)" };
var SO_FL = null;
APP.tabs.unshift(["so", "Shoutouts"]);
APP.sub = APP.sub.replace("Owner only \u00b7 ", "Owner only \u00b7 Shoutouts, ");
function soCard(x) {
  var o = SO_OCC[x.occ] || SO_OCC.justbecause;
  return '<div class="soc" style="background:linear-gradient(120deg,' + o[3] + "," + o[4] + ')"><div class="soi">' + o[0] + '</div><div class="sot"><div class="sok">\ud83d\udce3 On-Air ' + esc(o[1]) + ' Shoutout</div><div class="soh">' + esc(o[2].replace("{to}", x.to)) + '</div><div class="som">' + esc(x.msg) + '</div><div class="sof"><b>' + (x.occ === "memory" ? "Shared by " : "Shoutout from ") + esc(x.from) + "</b>" + (x.sign ? " \u00b7 " + esc(x.sign) : "") + "</div></div></div>";
}
function soTab(n) { var b = document.querySelector('.tabs button[data-t="so"]'); if (b) b.innerHTML = "Shoutouts" + (n ? ' <span class="sob">' + n + "</span>" : ""); }
APP.views.so = function (m) {
  function load() {
    api("/so/owner/list").then(function (j) {
      if (CUR !== "so") return;
      soTab(j.counts.pending);
      var h = '<div id="msg"></div><div class="kpis"><div class="kpi"><span>Waiting</span><b>' + fmt(j.counts.pending) + '</b><i>need your click</i></div><div class="kpi"><span>Coming up</span><b>' + fmt(j.counts.upcoming) + '</b><i>approved, airing soon</i></div><div class="kpi"><span>Aired</span><b>' + fmt(j.counts.aired) + '</b><i>all time</i></div><div class="kpi"><span>Screens</span><b>' + fmt(j.counts.screens) + '</b><i>saw an approved shoutout</i></div></div>';
      h += '<div class="card"><h2>Waiting for approval <span class="sub">Approve = it airs by itself on that channel during its window. Reject = the member sees your note. Unreviewed ones expire when their window ends.</span></h2>';
      h += j.pending.length ? j.pending.map(function (x) {
        return '<div class="so" data-id="' + esc(x.id) + '">' + soCard(x) + '<div class="som2"><b>' + esc((x.chnum ? x.chnum + " \u00b7 " : "") + x.chname) + "</b> \u00b7 " + esc(x.when) + '<br><span class="sub">From ' + esc(x.name) + " \u00b7 " + esc(x.email) + " \u00b7 sent " + esc(dt(x.created)) + (x.test ? " \u00b7 QA test" : "") + '</span></div><div class="row"><button class="btn pri" data-a="approve">\u2714 Approve</button><button class="btn" data-a="reject">Reject</button><input class="nt" placeholder="Note to the member (optional, shown if you reject)" maxlength="200"></div></div>';
      }).join("") : '<div class="empty">Nothing waiting. New shoutouts show up here.</div>';
      h += "</div>";
      h += '<div class="card"><h2>Recent <span class="sub">approved, aired and decided</span></h2>' + (j.recent.length ? '<div class="scroll"><table><thead><tr><th class="l">Shoutout</th><th class="l">Channel &amp; time</th><th class="l">Status</th><th>Screens</th><th></th></tr></thead><tbody>' + j.recent.map(function (x) {
        var o = SO_OCC[x.occ] || SO_OCC.justbecause;
        return '<tr data-id="' + esc(x.id) + '"><td class="l"><div class="t">' + o[0] + " " + esc(o[2].replace("{to}", x.to)) + '</div><div class="m">' + esc(x.msg) + " \u2014 " + esc(x.from) + (x.sign ? ", " + esc(x.sign) : "") + " \u00b7 " + esc(x.email) + '</div></td><td class="l">' + esc((x.chnum ? x.chnum + " \u00b7 " : "") + x.chname) + '<div class="m">' + esc(x.when) + '</div></td><td class="l"><span class="badge' + (x.state === "approved" || x.state === "live" || x.state === "aired" ? " ac" : "") + '">' + esc(SO_ST[x.state] || x.state) + "</span>" + (x.note ? '<div class="m">' + esc(x.note) + "</div>" : "") + "</td><td>" + fmt(x.seen) + "</td><td>" +
          (x.state === "approved" || x.state === "live" ? '<button class="btn sm" data-a="pull">Pull</button>' : x.state === "pulled" || (x.state === "rejected" && x.end > Date.now()) ? '<button class="btn sm" data-a="approve">Approve</button>' : "") + "</td></tr>";
      }).join("") + "</tbody></table></div>" : '<div class="empty">No decisions yet.</div>') + "</div>";
      m.innerHTML = h;
      if (SO_FL && Date.now() - SO_FL[2] < 8000) flash(m, SO_FL[0], SO_FL[1]); // the last decision's message survives the refresh
      m.querySelectorAll("[data-a]").forEach(function (b) {
        b.onclick = function () {
          var box = b.closest("[data-id]"), a = b.getAttribute("data-a"), nt = box.querySelector(".nt");
          if (a === "pull" && !confirm("Take this shoutout off the air? Screens stop showing it within a few minutes.")) return;
          b.disabled = true;
          post("/so/owner/decide", { id: box.getAttribute("data-id"), action: a, note: nt ? nt.value : "" }).then(function (r) {
            SO_FL = [a === "approve" ? "Approved. It airs on " + r.item.chname + " " + r.item.when + "." : a === "reject" ? "Rejected. The member sees it in My Shoutouts." : "Pulled off the air.", 0, Date.now()];
            flash(m, SO_FL[0]); setTimeout(load, 400);
          }).catch(function (e) { b.disabled = false; flash(m, String(e), 1); });
        };
      });
    }).catch(function (e) { fail(m, e); });
  }
  load(); every(60000, load);
};
setTimeout(function poll() { if (typeof S !== "undefined" && S.me && S.me.owner && CUR !== "so") api("/so/owner/list").then(function (j) { soTab(j.counts.pending); }).catch(function () {}); setTimeout(poll, 120000); }, 3000);
