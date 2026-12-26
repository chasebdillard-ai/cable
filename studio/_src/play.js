/* Cable Play Admin (owner only, 2026-12-24). Pick 'Em events + results, Request Line answers, First Look, stats.
   Talks to the cable-play worker with the owner's Cable session (the worker checks the owner emails itself). */
API = "https://cable-play.cable-tv.workers.dev";
var P = { ov: null, edit: null };
function post(path, body) {
  return fetch(API + path, { method: "POST", headers: { Authorization: "Bearer " + S.tok, "Content-Type": "application/json" }, body: JSON.stringify(body || {}), cache: "no-store" }).then(function (r) {
    if (r.status === 403) { gate("private"); throw "private"; }
    if (r.status === 401) { signOut(true); throw "signin"; }
    return r.json().then(function (j) { if (!r.ok) throw (j && j.msg) || ("HTTP " + r.status); return j; });
  });
}
function ov() { return api("/owner/overview").then(function (j) { P.ov = j; return j; }); }
function dt(ms) { return ms ? new Date(ms).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET" : ""; }
// <input type=datetime-local> works in the device's zone; the owner is told so
function toLocal(ms) { var d = new Date(ms - new Date(ms).getTimezoneOffset() * 6e4); return d.toISOString().slice(0, 16); }
function fromLocal(v) { var t = Date.parse(v); return isFinite(t) ? t : 0; }
function flash(m, txt, bad) { var e = $("#msg", m); if (e) { e.textContent = txt; e.className = bad ? "err" : "note"; } }
var APP = {
  title: "Cable Play Admin", sub: "Owner only \u00b7 Pick \u2019Em, Request Line, First Look, Golden Cards, Founders", icon: "icon-192.png",
  tabs: [["pickem", "Pick \u2019Em"], ["req", "Request Line"], ["fl", "First Look"], ["golden", "Golden Cards"], ["founders", "Founders"], ["stats", "Stats"]],
  onShow: function (t) { if (t !== "pickem" || !P.edit) go(t, true); },
  views: {
    pickem: function (m, arg) {
      if (arg) return editor(m, arg);
      ov().then(function (j) {
        if (CUR !== "pickem") return;
        var h = '<div class="row"><button class="btn pri" id="new">+ New event</button></div><div id="msg"></div>';
        h += '<div class="card"><h2>Events <span class="sub">picks lock at the start time; set winners as they happen, then Finalize to give points, the winner bonus and trophies</span></h2>';
        h += j.events.length ? '<div class="scroll"><table><thead><tr><th class="l">Event</th><th class="l">Starts</th><th>Status</th><th>Players</th><th>Results</th><th></th></tr></thead><tbody>' + j.events.map(function (e) {
          var done = e.matches.filter(function (x) { return x.w != null; }).length;
          return '<tr><td class="l"><div class="t">' + esc(e.title) + '</div><div class="m">' + esc(e.sub || "") + '</div></td><td class="l">' + esc(dt(e.starts)) + '</td><td><span class="badge' + (e.status === "open" ? " ac" : "") + '">' + esc(e.status) + "</span></td><td>" + fmt(e.n) + "</td><td>" + done + "/" + e.matches.length + '</td><td><button class="btn sm" data-ed="' + esc(e.id) + '">Open</button></td></tr>';
        }).join("") + "</tbody></table></div>" : '<div class="empty">No events yet. Make one for the next PPV or big game.</div>';
        m.innerHTML = h + "</div>";
        $("#new", m).onclick = function () { go("pickem", true, "new"); };
        m.querySelectorAll("[data-ed]").forEach(function (b) { b.onclick = function () { go("pickem", true, b.getAttribute("data-ed")); }; });
      }).catch(function (e) { fail(m, e); });
    },
    req: function (m) {
      ov().then(function (j) {
        if (CUR !== "req") return;
        var open = j.requests.filter(function (r) { return r.status === "received"; }).length;
        var h = '<div id="msg"></div><div class="card"><h2>Request Line <span class="sub">' + open + ' waiting \u00b7 members were promised an answer within 48 hours</span></h2>';
        h += j.requests.length ? j.requests.map(function (r) {
          var late = r.status === "received" && Date.now() - r.t > 36 * 36e5;
          return '<div class="rq" data-id="' + esc(r.id) + '"><div class="t">' + esc(r.text) + ' <span class="badge">' + esc(r.kind) + '</span>' + (r.prio ? ' <span class="badge late">\u2b50 priority \u00b7 points</span>' : "") + ' <span class="badge' + (r.status === "approved" ? " ac" : "") + '">' + esc(r.status) + "</span>" + (late ? ' <span class="badge late">answer soon</span>' : "") +
            '</div><div class="m">' + esc(r.name) + " \u00b7 " + esc(r.email) + " \u00b7 " + esc(dt(r.t)) + '</div><div class="row"><input class="nt" placeholder="Note to the member (optional)" value="' + esc(r.note || "") + '" maxlength="300"><button class="btn sm pri" data-st="approved">Approve</button><button class="btn sm" data-st="declined">Decline</button><button class="btn sm" data-st="received">Received</button></div></div>';
        }).join("") : '<div class="empty">No requests yet.</div>';
        m.innerHTML = h + "</div>";
        m.querySelectorAll("[data-st]").forEach(function (b) {
          b.onclick = function () {
            var box = b.closest(".rq"); b.disabled = true;
            post("/owner/req", { id: box.getAttribute("data-id"), status: b.getAttribute("data-st"), note: $(".nt", box).value }).then(function () { go("req", true); }).catch(function (e) { b.disabled = false; flash(m, String(e), 1); });
          };
        });
      }).catch(function (e) { fail(m, e); });
    },
    fl: function (m) {
      ov().then(function (j) {
        if (CUR !== "fl") return;
        var items = (j.firstlook || []).slice();
        function draw() {
          var h = '<div id="msg"></div><div class="card"><h2>First Look <span class="sub">Cable+ members get these right away; everyone else sees \u201cOpens to everyone &lt;date&gt;\u201d until then. Channel = the channel id from live.json. Never After Dark.</span></h2>';
          h += '<div class="scroll"><table><thead><tr><th class="l">Id</th><th class="l">Label</th><th class="l">Kind</th><th class="l">Opens to everyone (your time)</th><th></th></tr></thead><tbody>' + items.map(function (x, i) {
            return '<tr data-i="' + i + '"><td class="l"><input class="fi" value="' + esc(x.id) + '" placeholder="channel id"></td><td class="l"><input class="fl" value="' + esc(x.label) + '" placeholder="Name shown"></td><td class="l"><select class="fk"><option value="channel"' + (x.kind !== "feature" ? " selected" : "") + '>Channel</option><option value="feature"' + (x.kind === "feature" ? " selected" : "") + '>Feature</option></select></td><td class="l"><input type="datetime-local" class="fo" value="' + (x.opens ? toLocal(x.opens) : "") + '"></td><td><button class="btn sm" data-rm="' + i + '">Remove</button></td></tr>';
          }).join("") + '</tbody></table></div><div class="row"><button class="btn" id="add">+ Add</button><button class="btn pri" id="save">Save</button></div></div>';
          m.innerHTML = h;
          function read() { items = Array.prototype.map.call(m.querySelectorAll("tbody tr"), function (tr) { return { id: $(".fi", tr).value.trim(), label: $(".fl", tr).value.trim(), kind: $(".fk", tr).value, opens: fromLocal($(".fo", tr).value) }; }); }
          $("#add", m).onclick = function () { read(); items.push({ id: "", label: "", kind: "channel", opens: Date.now() + 7 * 864e5 }); draw(); };
          m.querySelectorAll("[data-rm]").forEach(function (b) { b.onclick = function () { read(); items.splice(+b.getAttribute("data-rm"), 1); draw(); }; });
          $("#save", m).onclick = function () {
            read(); if (items.some(function (x) { return x.id === "afterdark" || /after\s*dark/i.test(x.label); })) return flash(m, "After Dark can\u2019t be a First Look.", 1);
            post("/owner/firstlook", { items: items.filter(function (x) { return x.id; }) }).then(function (r) { items = r.items; draw(); flash(m, "Saved \u00b7 " + r.items.length + " item(s). Apps pick it up within a minute or two."); }).catch(function (e) { flash(m, String(e), 1); });
          };
        }
        draw();
      }).catch(function (e) { fail(m, e); });
    },
    golden: function (m) { // Cable Collectibles (2026-12-25): Golden Cable Card movie picks waiting for Chase's OK; approved ones are booked on NBC 8 PM ET by golden-nbc.yml
      api("/owner/cards").then(function (j) {
        if (CUR !== "golden") return;
        var L = j.golden || [], s = j.stats || {}, c = j.cfg || {}, LBL = { pick: "Winner is picking", pending: "Waiting for you", approved: "Approved \u00b7 booking on NBC", scheduled: "Booked on NBC", aired: "Aired" };
        function draw(list) {
          L = list || L;
          var pend = L.filter(function (g) { return g.state === "pending"; });
          var h = '<div id="msg"></div><div class="kpis"><div class="kpi"><span>Collectors</span><b>' + fmt(s.collectors) + '</b><i>accounts with a pack</i></div><div class="kpi"><span>Packs opened</span><b>' + fmt(s.opened) + '</b><i>' + fmt(s.opened7) + ' in 7 days</i></div><div class="kpi"><span>Golden cards</span><b>' + fmt(s.goldens) + '</b><i>1 in ' + fmt(c.golden_odds) + ' packs</i></div><div class="kpi"><span>Full sets</span><b>' + fmt(s.complete) + '</b><i>all 50 cards</i></div></div>';
          h += '<div class="card"><h2>Movie picks <span class="sub">' + pend.length + ' waiting. Approve and it airs on NBC at 8 PM ET in the next open night (booked automatically within 15 minutes); decline and the winner picks again.</span></h2>' + (L.length ? '<div class="scroll"><table><thead><tr><th class="l">Winner</th><th class="l">Movie</th><th class="l">Status</th><th class="l">Won</th><th></th></tr></thead><tbody>' + L.map(function (g) {
            var st = LBL[g.state] || g.state; if (g.start) st += " \u00b7 " + dt(g.start * 1000);
            return '<tr data-id="' + esc(g.id) + '"><td class="l">' + esc(g.name || "") + '<div class="sub">' + esc(g.email || "") + (g.test ? " \u00b7 test" : "") + '</div></td><td class="l">' + (g.od ? esc(g.od.title) + (g.od_dur ? '<div class="sub">' + hm(g.od_dur / 60) + '</div>' : "") : '<span class="sub">not picked yet</span>') + '</td><td class="l">' + esc(st) + (g.note ? '<div class="sub">' + esc(g.note) + '</div>' : "") + '</td><td class="l">' + esc(dt(g.won)) + '</td><td>' +
              (g.state === "pending" ? '<button class="btn pri sm" data-ok="1">Approve</button> <button class="btn sm" data-ok="0">Decline</button>' : "") + '</td></tr>';
          }).join("") + '</tbody></table></div>' : '<div class="empty">No Golden Cable Cards pulled yet.</div>') + '</div>';
          h += '<div class="card"><h2>Pack settings <span class="sub">play.json \u203a collect (change it there and push)</span></h2><pre class="cfg">' + esc(JSON.stringify(c, null, 2)) + '</pre></div>';
          m.innerHTML = h;
          m.querySelectorAll("[data-ok]").forEach(function (b) {
            b.onclick = function () {
              var ok = b.getAttribute("data-ok") === "1", id = b.closest("tr").getAttribute("data-id"), note = "";
              if (!ok) { note = prompt("Note for the winner (optional)", "Please pick a different movie.") ; if (note === null) return; }
              b.disabled = true;
              post("/owner/cards/golden/decide", { gid: id, ok: ok, note: note }).then(function (r) { draw(r.golden); flash(m, ok ? "Approved. It\u2019s booked in the next open NBC 8 PM ET night" + (r.dispatched ? " now." : " within 15 minutes.") : "Declined. The winner picks again."); })
                .catch(function (e) { b.disabled = false; flash(m, String(e), 1); });
            };
          });
        }
        draw();
      }).catch(function (e) { fail(m, e); });
    },
    founders: function (m) { // lifetime Cable+ (founder) grants on accounts, 2026-12-24. Cable+ only; After Dark stays by hand.
      api("/owner/founders").then(function (j) {
        if (CUR !== "founders") return;
        var L = j.founders || [];
        function draw(list) {
          L = list || L;
          var h = '<div id="msg"></div><div class="card"><h2>Founders <span class="sub">Lifetime Cable+ on a viewer\u2019s Cable account. It turns on the next time they sign in (any device running the Cable app or site), like the Roku Beta gift. Cable+ only: After Dark stays by hand.</span></h2>' +
            '<div class="form"><label>Viewer\u2019s Cable email or account id<input id="fw" placeholder="viewer@example.com" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="254"></label>' +
            '<label>Note (only you see it)<input id="fn" placeholder="Founder" maxlength="80"></label></div>' +
            '<div class="row"><button class="btn pri" id="fg">Grant lifetime Cable+</button></div></div>';
          h += '<div class="card"><h2>Founder accounts <span class="sub">' + L.filter(function (f) { return !f.revoked; }).length + ' active</span></h2>' + (L.length ? '<div class="scroll"><table><thead><tr><th class="l">Viewer</th><th class="l">Note</th><th class="l">Status</th><th class="l">Granted</th><th></th></tr></thead><tbody>' + L.map(function (f) {
            return '<tr><td class="l">' + esc(f.email || f.account) + (f.name ? '<div class="sub">' + esc(f.name) + '</div>' : '') + '</td><td class="l">' + esc(f.label) + '</td><td class="l">' +
              (f.state === "on" ? "\u2714 On (lifetime)" : f.state === "waiting" ? "Waiting for sign-in" : "Revoked " + esc(dt(f.revoked))) + '</td><td class="l">' + esc(dt(f.created)) + '</td><td>' +
              (f.revoked ? '' : '<button class="btn sm" data-rv="' + esc(f.id) + '">Revoke</button>') + '</td></tr>';
          }).join("") + '</tbody></table></div>' : '<div class="empty">No founder accounts yet.</div>') + '</div>';
          m.innerHTML = h;
          $("#fg", m).onclick = function () {
            var w = $("#fw", m).value.trim(); if (!w) return flash(m, "Enter the viewer\u2019s Cable email or account id.", 1);
            var b = this; b.disabled = true;
            post("/owner/founder", { who: w, label: $("#fn", m).value.trim() }).then(function (r) { draw(r.founders); flash(m, r.already ? "That account already has lifetime Cable+." : "Lifetime Cable+ granted to " + w + ". It turns on at their next sign-in."); })
              .catch(function (e) { b.disabled = false; flash(m, String(e), 1); });
          };
          m.querySelectorAll("[data-rv]").forEach(function (b) { b.onclick = function () {
            if (!confirm("Revoke lifetime Cable+ for this account? Their Cable+ turns off the next time their apps check in.")) return;
            post("/owner/founder/revoke", { id: b.getAttribute("data-rv") }).then(function (r) { draw(r.founders); flash(m, "Revoked."); }).catch(function (e) { flash(m, String(e), 1); });
          }; });
        }
        draw();
      }).catch(function (e) { fail(m, e); });
    },
    stats: function (m) {
      ov().then(function (j) {
        if (CUR !== "stats") return;
        var s = j.stats, c = j.cfg || {};
        m.innerHTML = '<div class="kpis"><div class="kpi"><span>Players</span><b>' + fmt(s.users) + '</b><i>accounts that opened Cable Play</i></div><div class="kpi"><span>Active 7 days</span><b>' + fmt(s.active7) + '</b><i>earned points</i></div><div class="kpi"><span>Points held</span><b>' + fmt(s.pts) + '</b><i>all players</i></div><div class="kpi"><span>Redemptions</span><b>' + fmt(s.redeemed) + '</b><i>Cable+ days from points</i></div><div class="kpi"><span>Bingo wins</span><b>' + fmt(s.bingo7) + '</b><i>last 7 days</i></div><div class="kpi"><span>Premieres</span><b>' + fmt(s.premieres) + '</b><i>scheduled</i></div></div>' +
          '<div class="card"><h2>Live settings <span class="sub">from play.json in the repo (change it there and push)</span></h2><pre class="cfg">' + esc(JSON.stringify({ points: c.points, redeem: c.redeem, season: c.season, reqline: c.reqline, bingo_channels: c.bingo && c.bingo.channels }, null, 2)) + "</pre></div>";
      }).catch(function (e) { fail(m, e); });
    }
  }
};
function editor(m, id) {
  var e = id === "new" ? { id: "", title: "", sub: "", starts: Date.now() + 3 * 864e5, status: "open", matches: [{ q: "", opts: ["", ""] }] } : null;
  if (!e && P.ov) P.ov.events.forEach(function (x) { if (x.id === id) e = JSON.parse(JSON.stringify(x)); });
  if (!e) return ov().then(function () { editor(m, id); }).catch(function (x) { fail(m, x); });
  P.edit = e;
  var locked = e.id && Date.now() >= e.starts, fin = e.status === "final";
  function draw() {
    var h = '<div class="row"><button class="btn" id="bk">\u2039 All events</button></div><div id="msg"></div><div class="card"><h2>' + (e.id ? esc(e.title) : "New event") + ' <span class="sub">' + (fin ? "Final \u00b7 points given" : locked ? "Started \u00b7 picks are locked" : "Open for picks") + "</span></h2>";
    h += '<div class="form"><label>Title<input id="t" value="' + esc(e.title) + '" placeholder="WrestleMania 43" maxlength="90"></label><label>Subtitle<input id="s" value="' + esc(e.sub || "") + '" placeholder="Live on Cable Wrestling" maxlength="140"></label>' +
      '<label>Starts (picks lock) \u00b7 your time<input id="st" type="datetime-local" value="' + toLocal(e.starts) + '"></label><label>Status<select id="ss"><option value="draft"' + (e.status === "draft" ? " selected" : "") + '>Draft (hidden)</option><option value="open"' + (e.status === "open" ? " selected" : "") + ">Open</option>" + (fin ? '<option value="final" selected>Final</option>' : "") + "</select></label></div>";
    h += "<h3>Matches</h3>" + e.matches.map(function (x, i) {
      return '<div class="mt" data-i="' + i + '"><div class="row"><input class="mq" value="' + esc(x.q) + '" placeholder="Match or question, e.g. Main event: Cena vs. Rock" maxlength="120"' + (locked ? " disabled" : "") + ">" + (locked ? "" : '<button class="btn sm" data-dm="' + i + '">Remove</button>') + '</div><div class="row">' + x.opts.map(function (o, k) {
        return '<span class="op"><input class="mo" value="' + esc(o) + '" placeholder="Choice ' + (k + 1) + '" maxlength="60"' + (locked ? " disabled" : "") + ">" + (e.id && x.id ? '<button class="btn sm' + (x.w === k ? " pri" : "") + '" data-w="' + i + ":" + k + '"' + (fin ? " disabled" : "") + ">" + (x.w === k ? "\u2714 Winner" : "Winner") + "</button>" : "") + "</span>";
      }).join("") + (locked ? "" : '<button class="btn sm" data-ao="' + i + '">+ Choice</button>') + (x.w != null && !fin ? '<button class="btn sm" data-w="' + i + ':-1">Clear result</button>' : "") + "</div></div>";
    }).join("") + (locked ? "" : '<button class="btn" id="am">+ Match</button>');
    h += '<div class="row" style="margin-top:1rem">' + (fin ? "" : '<button class="btn pri" id="sv">Save event</button>') + (e.id && !fin ? '<button class="btn" id="fz">Finalize &amp; give points</button>' : "") + (e.id ? '<button class="btn" id="del">' + (fin ? "Delete (keeps points given)" : "Delete") + "</button>" : "") + "</div></div>";
    m.innerHTML = h;
    $("#bk", m).onclick = function () { P.edit = null; go("pickem", true); };
    function read() {
      e.title = $("#t", m).value; e.sub = $("#s", m).value; e.starts = fromLocal($("#st", m).value) || e.starts; e.status = $("#ss", m).value;
      m.querySelectorAll(".mt").forEach(function (div) { var x = e.matches[+div.getAttribute("data-i")]; x.q = $(".mq", div).value; x.opts = Array.prototype.map.call(div.querySelectorAll(".mo"), function (i) { return i.value; }); });
    }
    m.querySelectorAll("[data-dm]").forEach(function (b) { b.onclick = function () { read(); e.matches.splice(+b.getAttribute("data-dm"), 1); draw(); }; });
    m.querySelectorAll("[data-ao]").forEach(function (b) { b.onclick = function () { read(); e.matches[+b.getAttribute("data-ao")].opts.push(""); draw(); }; });
    var am = $("#am", m); if (am) am.onclick = function () { read(); e.matches.push({ q: "", opts: ["", ""] }); draw(); };
    m.querySelectorAll("[data-w]").forEach(function (b) {
      b.onclick = function () {
        var a = b.getAttribute("data-w").split(":"), x = e.matches[+a[0]], w = +a[1] < 0 ? null : +a[1];
        post("/owner/event/result", { e: e.id, m: x.id, w: w }).then(function (r) { e.matches = r.event.matches; draw(); flash(m, "Result saved. The leaderboard updates right away."); }).catch(function (er) { flash(m, String(er), 1); });
      };
    });
    var sv = $("#sv", m); if (sv) sv.onclick = function () {
      read(); sv.disabled = true;
      post("/owner/event", { id: e.id, title: e.title, sub: e.sub, starts: e.starts, status: e.status, matches: e.matches.map(function (x) { return { id: x.id, q: x.q, opts: x.opts.filter(function (o) { return o.trim(); }), w: x.w }; }) })
        .then(function (r) { return ov().then(function () { P.edit = null; editor(m, r.id); flash(m, "Saved."); }); }).catch(function (er) { sv.disabled = false; flash(m, String(er), 1); });
    };
    var fz = $("#fz", m); if (fz) fz.onclick = function () {
      if (!confirm("Finalize " + e.title + "? Points, the winner bonus and trophies go out now and results can't change after.")) return;
      post("/owner/event/final", { e: e.id }).then(function (r) { return ov().then(function () { editor(m, e.id); flash(m, "Final. " + r.players + " players, " + r.champs + " winner(s) with " + r.best + " points."); }); }).catch(function (er) { flash(m, String(er), 1); });
    };
    var dl = $("#del", m); if (dl) dl.onclick = function () {
      if (!confirm("Delete " + e.title + "? Its picks are removed.")) return;
      post("/owner/event/delete", { e: e.id, force: fin ? 1 : 0 }).then(function () { P.edit = null; go("pickem", true); }).catch(function (er) { flash(m, String(er), 1); });
    };
  }
  draw();
}
