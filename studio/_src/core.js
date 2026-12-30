/* Cable Studio core (2026-12-23): owner sign-in through cable-accounts, API calls to cable-counts with the session. */
var ACC = "https://cable-accounts.cable-tv.workers.dev", API = "https://cable-counts.cable-tv.workers.dev", TK = "cable_studio";
var $ = function (s, r) { return (r || document).querySelector(s); };
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function fmt(n, d) { if (n == null || n === "") return "–"; n = +n; return n.toLocaleString("en-US", { maximumFractionDigits: d == null ? (Math.abs(n) < 10 && n % 1 ? 1 : 0) : d, minimumFractionDigits: 0 }); }
function hm(min) { min = Math.round(+min || 0); if (min < 60) return min + " min"; var h = Math.floor(min / 60), m = min % 60; return fmt(h) + " h" + (m ? " " + m + " m" : ""); }
var ETF = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
function etDay(ms) { return ETF.format(new Date(ms == null ? Date.now() : ms)); }
function dayAdd(d, n) { var p = d.split("-"); return new Date(Date.UTC(+p[0], p[1] - 1, +p[2] + n, 12)).toISOString().slice(0, 10); }
function dayLabel(d) { var p = d.split("-"); return new Date(Date.UTC(+p[0], p[1] - 1, +p[2], 12)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }); }
function tET(ms) { return ms ? new Date(ms).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) : ""; }
var S = { tok: "", me: null };
function tokLoad() {
  try { var t = localStorage.getItem(TK); if (t) return t; } catch (e) {}
  try { if (localStorage.getItem(TK + "_out")) return ""; var s = JSON.parse(localStorage.getItem("hvplus_session") || "null"); if (s && /^cas_/.test(s.access_token || "")) return s.access_token; } catch (e) {} // already signed in to Cable here
  return "";
}
function api(path) {
  return fetch(API + path, { headers: { Authorization: "Bearer " + S.tok }, cache: "no-store" }).then(function (r) {
    if (r.status === 403) { gate("private"); throw "private"; }
    if (r.status === 401) { signOut(true); throw "signin"; }
    if (!r.ok) throw "HTTP " + r.status;
    return r.json();
  });
}
function signOut(soft) {
  var t = S.tok; S.tok = ""; S.me = null; try { localStorage.removeItem(TK); } catch (e) {}
  if (!soft) { try { localStorage.setItem(TK + "_out", "1"); } catch (e) {} }
  if (!soft && t) { var main = ""; try { main = (JSON.parse(localStorage.getItem("hvplus_session") || "{}") || {}).access_token || ""; } catch (e) {}
    if (t !== main) fetch(ACC + "/logout", { method: "POST", headers: { Authorization: "Bearer " + t } }).catch(function () {}); } // never signs this device out of Cable itself
  gate("signin");
}
function gate(kind, msg) {
  document.body.className = "gated";
  var ic = APP.icon, h = APP.title;
  if (kind === "private") {
    document.body.innerHTML = '<div class="gate"><img src="' + ic + '" alt=""><h1>Private</h1><p>This app is only for Cable\u2019s owner.' + (S.me ? "<br>Signed in as " + esc(S.me.email) : "") + '</p><button class="btn" id="so">Sign out</button></div>';
    $("#so").onclick = function () { signOut(); };
    return;
  }
  document.body.innerHTML = '<div class="gate"><img src="' + ic + '" alt=""><h1>' + esc(h) + '</h1><p>Sign in with your Cable account.</p>'
    + '<form id="f"><input type="email" id="em" autocomplete="username" placeholder="Email" required><input type="password" id="pw" autocomplete="current-password" placeholder="Password" required>'
    + '<div class="err" id="er">' + esc(msg || "") + '</div><button class="btn pri" id="go">Sign in</button></form></div>';
  $("#f").onsubmit = function (e) {
    e.preventDefault(); var b = $("#go"); b.disabled = true; b.innerHTML = '<span class="spin"></span>'; $("#er").textContent = "";
    fetch(ACC + "/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: $("#em").value.trim(), password: $("#pw").value }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok || !x.j.access_token) throw (x.j && x.j.msg) || "Sign-in failed.";
        S.tok = x.j.access_token; try { localStorage.setItem(TK, S.tok); localStorage.removeItem(TK + "_out"); } catch (e) {} check();
      }).catch(function (m) { b.disabled = false; b.textContent = "Sign in"; $("#er").textContent = typeof m === "string" ? m : "Couldn\u2019t reach Cable. Try again."; });
  };
}
function check() {
  if (!S.tok) return gate("signin");
  fetch(ACC + "/owner/me", { headers: { Authorization: "Bearer " + S.tok }, cache: "no-store" }).then(function (r) {
    if (r.status === 401) { S.tok = ""; try { localStorage.removeItem(TK); } catch (e) {} return gate("signin"); }
    return r.json().then(function (j) {
      S.me = j; if (!j.owner) return gate("private");
      try { localStorage.setItem(TK, S.tok); } catch (e) {}
      shell();
    });
  }).catch(function () { gate("signin", "Couldn\u2019t reach Cable. Check your connection."); });
}
var CUR = "", TIMER = 0;
function shell() {
  document.body.className = "";
  var tabs = APP.tabs.map(function (t) { return '<button data-t="' + t[0] + '">' + esc(t[1]) + "</button>"; }).join("");
  document.body.innerHTML = '<header class="top"><div class="bar"><img class="ic" src="' + APP.icon + '" alt=""><h1>' + esc(APP.title) + '<small id="sub">' + esc(APP.sub) + '</small></h1><span class="sp"></span>'
    + '<div class="who hide-sm">' + esc(S.me.email) + '<br><button id="so">Sign out</button></div><div class="who" style="display:none" id="who2"><button id="so2">Sign out</button></div></div><div class="tabs">' + tabs + '</div></header><main id="main"></main>';
  $("#so").onclick = $("#so2").onclick = function () { signOut(); };
  if (matchMedia("(max-width:640px)").matches) $("#who2").style.display = "";
  document.querySelectorAll(".tabs button").forEach(function (b) { b.onclick = function () { go(b.getAttribute("data-t")); }; });
  var h = (location.hash || "").replace("#", "").split("/")[0];
  go(APP.tabs.some(function (t) { return t[0] === h; }) ? h : APP.tabs[0][0], true);
}
function go(t, keepHash, arg) {
  CUR = t; clearInterval(TIMER); TIMER = 0;
  document.querySelectorAll(".tabs button").forEach(function (b) { b.className = b.getAttribute("data-t") === t ? "on" : ""; });
  if (!keepHash) try { history.replaceState(null, "", "#" + t); } catch (e) {}
  var m = $("#main"); m.innerHTML = '<div class="empty"><span class="spin"></span></div>';
  APP.views[t](m, arg);
}
function labelTables(root) { // phones: each stat cell carries its column name, tables become stacked rows (core.css .rt)
  root.querySelectorAll("table").forEach(function (t) {
    var hs = Array.prototype.map.call(t.querySelectorAll("thead th"), function (th) { return th.textContent; }); if (!hs.length || t.__lab === t.tBodies[0]) return;
    t.__lab = t.tBodies[0]; t.className = "rt" + (t.querySelector("td.rk") ? "" : " nr");
    Array.prototype.forEach.call(t.querySelectorAll("tbody tr"), function (tr) { Array.prototype.forEach.call(tr.children, function (td, i) { if (hs[i] && !td.classList.contains("l")) td.setAttribute("data-l", hs[i]); }); });
  });
}
new MutationObserver(function () { var m = document.getElementById("main"); if (m) labelTables(m); }).observe(document.documentElement, { childList: true, subtree: true });
function every(ms, fn) { clearInterval(TIMER); TIMER = setInterval(function () { if (!document.hidden) fn(); }, ms); }
document.addEventListener("visibilitychange", function () { if (!document.hidden && APP.onShow && S.me && S.me.owner) APP.onShow(CUR); });
function fail(m, e) { if (e === "private" || e === "signin") return; m.innerHTML = '<div class="card empty">Couldn\u2019t load this (' + esc(e) + '). <button class="btn sm" id="rt">Retry</button></div>'; $("#rt").onclick = function () { go(CUR, true); }; }
function spark(vals, w, h, col) {
  w = w || 120; h = h || 28; var mx = Math.max.apply(null, vals.concat([1])), n = vals.length, bw = w / Math.max(n, 1);
  return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true">' + vals.map(function (v, i) {
    var bh = v ? Math.max(1.5, v / mx * (h - 2)) : 0; return '<rect x="' + (i * bw + .5).toFixed(1) + '" y="' + (h - bh).toFixed(1) + '" width="' + Math.max(1, bw - 1).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="1" fill="' + (col || "var(--ac)") + '"/>';
  }).join("") + "</svg>";
}
