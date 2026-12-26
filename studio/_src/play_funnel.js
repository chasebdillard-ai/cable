/* Cable+ checkout funnel by country (owner only, 2026-12-25, Chase): where international visitors drop off between the
   /join page, the checkout buttons (Square card or PayPal) and a finished subscription. Counts come from worker cable-paypal
   (/f events: event name + Cloudflare country only, nothing personal). Added to Cable Play Admin as the "Checkout" tab. */
var FN_API = "https://cable-paypal.cable-tv.workers.dev", FN_DAYS = 7;
var FN_COLS = [["view", "Join views"], ["click_sq", "Card clicks"], ["click_pp", "PayPal clicks"], ["pp_approved", "PayPal approved"], ["done_pp", "PayPal done"], ["done_sq", "Card return"],
  ["app_view", "App: subscribe screen"], ["app_click_sq", "App: card"], ["app_click_pp", "App: PayPal"], ["tv_qr", "TV QR shown"], ["pp_cancel", "PayPal closed"], ["pp_error", "PayPal error"], ["paid_pp", "PayPal paid (webhook)"]];
var FN_US = { US: 1, PR: 1, GU: 1, VI: 1, AS: 1, MP: 1, UM: 1 };
APP.tabs.push(["funnel", "Checkout"]);
APP.sub = APP.sub + ", Checkout funnel";
function fnFlag(cc) { if (!/^[A-Z]{2}$/.test(cc) || cc === "ZZ") return "\ud83c\udff3\ufe0f"; return String.fromCodePoint(0x1f1e6 + cc.charCodeAt(0) - 65, 0x1f1e6 + cc.charCodeAt(1) - 65); }
function fnName(cc) { try { return cc === "ZZ" ? "Unknown" : new Intl.DisplayNames(["en"], { type: "region" }).of(cc) || cc; } catch (e) { return cc; } }
function fnPct(a, b) { return b ? Math.round(a / b * 100) + "%" : "–"; }
APP.views.funnel = function (m) {
  function load() {
    fetch(FN_API + "/owner/funnel?days=" + FN_DAYS, { headers: { Authorization: "Bearer " + S.tok }, cache: "no-store" }).then(function (r) {
      if (r.status === 403) { gate("private"); throw "private"; }
      if (r.status === 401) { signOut(true); throw "signin"; }
      if (!r.ok) throw "HTTP " + r.status; return r.json();
    }).then(function (j) {
      if (CUR !== "funnel") return;
      var by = {}, tot = { us: {}, intl: {} };
      j.rows.forEach(function (x) {
        var c = by[x.cc] || (by[x.cc] = { cc: x.cc }); c[x.ev] = (c[x.ev] || 0) + x.n;
        var t = FN_US[x.cc] ? tot.us : tot.intl; t[x.ev] = (t[x.ev] || 0) + x.n;
      });
      var rows = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return ((b.view || 0) + (b.app_view || 0)) - ((a.view || 0) + (a.app_view || 0)); });
      var act = j.paypal.filter(function (s) { return s.active; });
      function kp(t, lab) {
        var v = (t.view || 0) + (t.app_view || 0), ck = (t.click_sq || 0) + (t.click_pp || 0) + (t.app_click_sq || 0) + (t.app_click_pp || 0), dn = (t.done_pp || 0) + (t.done_sq || 0);
        return '<div class="kpi"><span>' + lab + ' views</span><b>' + fmt(v) + '</b><i>join page + app subscribe screen</i></div><div class="kpi"><span>' + lab + ' checkout clicks</span><b>' + fmt(ck) + '</b><i>' + fnPct(ck, v) + ' of views · PayPal ' + fmt((t.click_pp || 0) + (t.app_click_pp || 0)) + '</i></div><div class="kpi"><span>' + lab + ' finished</span><b>' + fmt(dn) + '</b><i>' + fnPct(dn, ck) + ' of clicks (card return + PayPal active)</i></div>';
      }
      var h = '<div class="row"><span class="sub">Period:</span>' + [1, 7, 14, 30].map(function (d) { return '<button class="btn sm' + (d === FN_DAYS ? ' pri' : '') + '" data-d="' + d + '">' + (d === 1 ? "Today" : d + " days") + "</button>"; }).join("") + '</div>';
      h += '<div class="kpis">' + kp(tot.intl, "International") + kp(tot.us, "US") + '<div class="kpi"><span>PayPal members</span><b>' + fmt(act.length) + '</b><i>active now · ' + fmt(j.paypal.length) + ' ever</i></div></div>';
      h += '<div class="card"><h2>By country <span class="sub">since ' + esc(dayLabel(j.from)) + ' (ET days). “Card return” = back on /join after Square checkout (not proof of payment). Counts only, nothing personal.</span></h2>';
      h += rows.length ? '<div class="scroll"><table><thead><tr><th class="l">Country</th>' + FN_COLS.map(function (c) { return "<th>" + esc(c[1]) + "</th>"; }).join("") + '<th>Click rate</th></tr></thead><tbody>' + rows.map(function (r) {
        var v = (r.view || 0) + (r.app_view || 0), ck = (r.click_sq || 0) + (r.click_pp || 0) + (r.app_click_sq || 0) + (r.app_click_pp || 0);
        return '<tr><td class="l"><div class="t">' + fnFlag(r.cc) + " " + esc(fnName(r.cc)) + '</div><div class="m">' + esc(r.cc) + (FN_US[r.cc] ? "" : " · international") + "</div></td>" + FN_COLS.map(function (c) { return "<td>" + fmt(r[c[0]] || 0) + "</td>"; }).join("") + "<td>" + fnPct(ck, v) + "</td></tr>";
      }).join("") + "</tbody></table></div>" : '<div class="empty">No visits counted yet. Counting started with the PayPal launch.</div>';
      h += "</div>";
      if (j.paypal.length) {
        var pc = {}; j.paypal.forEach(function (s) { var k = (s.cc || "ZZ") + "|" + s.plan + "|" + (s.active ? "active" : s.status); pc[k] = (pc[k] || 0) + 1; });
        h += '<div class="card"><h2>PayPal subscriptions <span class="sub">by payer country, plan and state</span></h2><div class="scroll"><table><thead><tr><th class="l">Country</th><th class="l">Plan</th><th class="l">State</th><th>Count</th></tr></thead><tbody>' +
          Object.keys(pc).sort().map(function (k) { var p = k.split("|"); return '<tr><td class="l">' + fnFlag(p[0]) + " " + esc(fnName(p[0])) + '</td><td class="l">' + esc({ m: "Monthly $10", q: "3 months $25", y: "Yearly $65" }[p[1]] || p[1]) + '</td><td class="l">' + esc(p[2]) + "</td><td>" + pc[k] + "</td></tr>"; }).join("") + "</tbody></table></div></div>";
      }
      m.innerHTML = h;
      m.querySelectorAll("[data-d]").forEach(function (b) { b.onclick = function () { FN_DAYS = +b.getAttribute("data-d"); load(); }; });
    }).catch(function (e) { fail(m, e); });
  }
  load(); every(60000, load);
};
