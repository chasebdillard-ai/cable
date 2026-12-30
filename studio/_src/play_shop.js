/* Points Shop tab (2026-12-25, Chase approved Cable Points v2): approve or decline on-air redemptions (decline refunds the points),
   set the monthly limited drop, and read the redemption log. Points Shoutouts and priority requests also show in the Shoutouts and
   Request Line tabs; deciding them in either place is the same decision. Emails are masked here unless you tap one. */
var PS_FL = null;
APP.tabs.unshift(["shop", "Points Shop"]);
function maskEm(e) { e = String(e || ""); var i = e.indexOf("@"); return i > 1 ? e.charAt(0) + "\u2022\u2022\u2022" + e.slice(i - 1) : e; }
function shopTab(n) { var b = document.querySelector('.tabs button[data-t="shop"]'); if (b) b.innerHTML = "Points Shop" + (n ? ' <span class="sob">' + n + "</span>" : ""); }
var PS_ST = { pending: "Waiting", approved: "Approved", done: "Done", declined: "Declined", refunded: "Refunded", cancelled: "Cancelled by member" };
function psData(o) {
  var d = o.data || {}, L = [];
  if (d.title) L.push("\u201c" + d.title + "\u201d"); if (d.chname) L.push(d.chname); if (d.date) L.push("night of " + d.date);
  if (d.when) L.push(dt(d.when)); if (d.text) L.push(d.text); if (d.credit) L.push(d.credit); if (d.kind) L.push(d.kind === "channel" ? "channel request" : "show request");
  if (d.so) L.push("Shoutout " + d.so + " (also in the Shoutouts tab)"); if (d.req) L.push("Also in Request Line (priority)");
  return L.join(" \u00b7 ");
}
APP.views.shop = function (m) {
  function load() {
    api("/owner/shop").then(function (j) {
      if (CUR !== "shop") return;
      shopTab(j.pending.length);
      var s = j.stats || {}, mg = j.migration;
      var h = '<div id="msg"></div><div class="kpis"><div class="kpi"><span>Waiting</span><b>' + fmt(j.pending.length) + '</b><i>on-air redemptions</i></div><div class="kpi"><span>Points out there</span><b>' + fmt(s.balance) + '</b><i>' + fmt(s.holders) + ' viewers hold points</i></div><div class="kpi"><span>Earned (30 days)</span><b>' + fmt(s.earned30) + '</b><i>all viewers</i></div><div class="kpi"><span>Spent (30 days)</span><b>' + fmt(s.spent30) + "</b><i>in the shop</i></div></div>";
      h += '<div class="card"><h2>Waiting for approval <span class="sub">Approve = you\u2019ll schedule it (it stays in the log as Approved until you mark it Done). Decline = the viewer gets every point back and sees your note.</span></h2>';
      h += j.pending.length ? j.pending.map(function (o) {
        return '<div class="so" data-id="' + esc(o.id) + '"><div class="som2"><b>' + esc(o.label) + "</b> \u00b7 " + fmt(o.cost) + " pts<br>" + esc(psData(o)) + '<br><span class="sub">From ' + esc(o.name) + ' \u00b7 <a href="#" class="em" data-em="' + esc(o.email) + '">' + esc(maskEm(o.email)) + "</a> \u00b7 " + esc(dt(o.created)) + (o.test ? " \u00b7 QA test" : "") + '</span></div><div class="row"><button class="btn pri" data-a="approve">\u2714 Approve</button><button class="btn" data-a="decline">Decline &amp; refund</button><input class="nt" placeholder="Note to the viewer (optional)" maxlength="300"></div></div>';
      }).join("") : '<div class="empty">Nothing waiting. On-air redemptions show up here.</div>';
      h += "</div>";
      var d = j.drop, dn = j.drop_next;
      h += '<div class="card"><h2>Monthly limited drop <span class="sub">One owner-set item each month (ET). Never After Dark or anything adult. Viewers can buy it once.</span></h2>' +
        '<div class="sub">This month (' + esc(j.month) + "): " + (d ? "<b>" + esc(d.label) + "</b> \u00b7 " + fmt(d.cost) + " pts \u00b7 " + (d.stock ? fmt(d.sold || 0) + " of " + fmt(d.stock) + " sold" : fmt(d.sold || 0) + " sold") + (d.approval === false ? " \u00b7 instant" : " \u00b7 needs your approval") : "none set") + "<br>Next month (" + esc(j.next_month) + "): " + (dn ? "<b>" + esc(dn.label) + "</b>" : "none set") + "</div>" +
        '<div class="row" style="flex-wrap:wrap;margin-top:.6rem"><select id="dm"><option value="' + esc(j.month) + '">This month</option><option value="' + esc(j.next_month) + '">Next month</option></select><input id="dl" placeholder="Item name" maxlength="60"><input id="dd" placeholder="Short description" maxlength="200"><input id="dc" type="number" min="10" step="10" placeholder="Cost (pts)" style="width:8em"><input id="ds" type="number" min="0" placeholder="Stock (0 = no limit)" style="width:11em">' +
        '<select id="dw"><option value="all">Everyone</option><option value="plus">Cable+ only</option></select><select id="da"><option value="1">Needs approval</option><option value="0">Instant</option></select><select id="dt"><option value="">No details</option><option value="text">Viewer adds details</option></select><button class="btn pri" id="dsave">Save drop</button><button class="btn" id="dclear">Clear</button></div></div>';
      h += '<div class="card"><h2>Redemption log <span class="sub">newest first, last 300</span></h2>' + (j.log.length ? '<div class="scroll"><table><thead><tr><th class="l">When</th><th class="l">Viewer</th><th class="l">Item</th><th>Points</th><th class="l">Status</th><th></th></tr></thead><tbody>' + j.log.map(function (o) {
        return '<tr data-id="' + esc(o.id) + '"><td class="l">' + esc(dt(o.created)) + '</td><td class="l">' + esc(o.name) + '<div class="m"><a href="#" class="em" data-em="' + esc(o.email) + '">' + esc(maskEm(o.email)) + '</a></div></td><td class="l">' + esc(o.label) + '<div class="m">' + esc(psData(o)) + "</div></td><td>" + fmt(o.cost) + '</td><td class="l"><span class="badge' + (o.status === "approved" || o.status === "done" ? " ac" : "") + '">' + esc(PS_ST[o.status] || o.status) + "</span>" + (o.note ? '<div class="m">' + esc(o.note) + "</div>" : "") + "</td><td>" + (o.status === "approved" ? '<button class="btn sm" data-a="done">Mark done</button>' : "") + "</td></tr>";
      }).join("") + "</tbody></table></div>" : '<div class="empty">No redemptions yet.</div>') + "</div>";
      if (mg) h += '<div class="card"><h2>Points scale change <span class="sub">one time, when Points v2 went live</span></h2><div class="sub">' + esc(dt(mg.at)) + ": " + fmt(mg.accounts) + " balances halved (" + fmt(mg.before) + " \u2192 " + fmt(mg.after) + " points). Rule: " + esc(mg.rule) + ". Each viewer sees it in their points history.</div></div>";
      m.innerHTML = h;
      if (PS_FL && Date.now() - PS_FL[2] < 8000) flash(m, PS_FL[0], PS_FL[1]);
      m.querySelectorAll("a.em").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); a.textContent = a.getAttribute("data-em"); }; });
      m.querySelectorAll("[data-a]").forEach(function (b) {
        b.onclick = function () {
          var box = b.closest("[data-id]"), a = b.getAttribute("data-a"), nt = box.querySelector(".nt"); b.disabled = true;
          var p = a === "done" ? post("/owner/shop/done", { id: box.getAttribute("data-id") }) : post("/owner/shop/decide", { id: box.getAttribute("data-id"), decision: a, note: nt ? nt.value : "" });
          p.then(function () { PS_FL = [a === "approve" ? "Approved. Schedule it, then mark it Done in the log." : a === "decline" ? "Declined. The viewer got their points back." : "Marked done.", 0, Date.now()]; flash(m, PS_FL[0]); setTimeout(load, 400); })
            .catch(function (e) { b.disabled = false; flash(m, String(e), 1); });
        };
      });
      var sv = $("#dsave", m); if (sv) sv.onclick = function () {
        post("/owner/shop/drop", { month: $("#dm", m).value, label: $("#dl", m).value, desc: $("#dd", m).value, cost: +$("#dc", m).value, stock: +$("#ds", m).value || 0, who: $("#dw", m).value, approval: $("#da", m).value === "1", need: $("#dt", m).value })
          .then(function () { PS_FL = ["Drop saved.", 0, Date.now()]; load(); }).catch(function (e) { flash(m, String(e), 1); });
      };
      var cl = $("#dclear", m); if (cl) cl.onclick = function () { if (!confirm("Clear the drop for the selected month?")) return; post("/owner/shop/drop", { month: $("#dm", m).value, clear: 1 }).then(function () { PS_FL = ["Drop cleared.", 0, Date.now()]; load(); }).catch(function (e) { flash(m, String(e), 1); }); };
    }).catch(function (e) { fail(m, e); });
  }
  load(); every(60000, load);
};
setTimeout(function pollShop() { if (typeof S !== "undefined" && S.me && S.me.owner && CUR !== "shop") api("/owner/shop").then(function (j) { shopTab(j.pending.length); }).catch(function () {}); setTimeout(pollShop, 120000); }, 4000);
