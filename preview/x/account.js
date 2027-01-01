/* Cable Prism: Cable account (2026-12-31, parity port of the old app's Settings > My Account / Sign In, app.js Pi()).
   Same accounts worker and the same storage as the old app, so a viewer already signed in stays signed in:
   - https://cable-accounts.cable-tv.workers.dev  POST /login, /signup, /recover (the worker adds the reset.html redirect), /logout, /password,
     GET /session (daily check: a 401 signs this device out, "legacy_session" asks to sign in again).
   - localStorage "hvplus_session" {access_token, refresh_token, user:{id, email, user_metadata:{display_name}}} (shared with
     perks.js account-linked Cable+, play.js Cable Points, WrestleWorld+ TV sign-in), "cable_acc_chk" (last session check).
   - Phone-number accounts: 10/11 digits -> "p1XXXXXXXXXX@phone.blockbuster-plus.app" (same mapping; they can't get reset mail).
   - TVs: "Sign in with your phone" (tvlogin.js QR + code relay, the same module the old app mounts). Fields are plain inputs,
     every control is a focusable button, Enter in a field moves on (email -> password -> Sign In) like cbAccWire().
   Route #/account (Settings > Account, Profile page button). After sign in / out the page reloads so every per-account key
   (favorites, resume points, Cable+ account link, points) is read again. ES5. */
(function () {
  var W = window, D = document, X = W.P5; if (!X) return;
  var API = "https://cable-accounts.cable-tv.workers.dev", SKEY = "hvplus_session", CHK = "cable_acc_chk", PH = "phone.blockbuster-plus.app";
  var HELP = "OfficialCable@protonmail.com";
  function LS() { return X.LS || W.localStorage; }
  function sess() { try { var s = JSON.parse(LS().getItem(SKEY) || "null"); return s && s.user ? s : null; } catch (e) { return null; } }
  function nameOf(s) { return (s && s.user && (s.user.user_metadata || {}).display_name) || "Member"; }
  function idOf(v) { v = String(v || "").trim(); if (v.indexOf("@") > 0) return v.toLowerCase(); var d = v.replace(/\D/g, ""); if (d.length === 10) d = "1" + d; return d.length >= 11 ? "p" + d + "@" + PH : v; }
  function post(path, body, tok) {
    var h = { "Content-Type": "application/json" }; if (tok) h.Authorization = "Bearer " + tok;
    return fetch(API + "/" + path, { method: "POST", headers: h, body: JSON.stringify(body || {}) }).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, st: r.status, j: j || {} }; }, function () { return { ok: r.ok, st: r.status, j: {} }; });
    });
  }
  function save(j) {
    LS().setItem(SKEY, JSON.stringify({ access_token: j.access_token, refresh_token: j.refresh_token, user: { id: j.user.id, email: j.user.email, user_metadata: { display_name: (j.user.user_metadata || {}).display_name } } }));
    LS().setItem(CHK, String(Date.now()));
  }
  function reload(ms) { setTimeout(function () { location.reload(); }, ms || 700); }
  function errOf(r, d) { return (r.j && (r.j.msg || r.j.error_description || r.j.message)) || d; }

  /* daily session check (old app cbAccChk, 6 s after start) */
  setTimeout(function () {
    var s = sess(), t = s && s.access_token; if (!t) return;
    if (Date.now() - (+(LS().getItem(CHK) || 0)) < 864e5) return;
    fetch(API + "/session", { headers: { Authorization: "Bearer " + t } }).then(function (r) { return r.json().then(function (j) { return { st: r.status, j: j || {} }; }, function () { return { st: r.status, j: {} }; }); }).then(function (r) {
      var now = sess(); if (!now || now.access_token !== t) return;
      LS().setItem(CHK, String(Date.now()));
      if (r.st !== 401) return;
      if (r.j.error_code === "legacy_session" && !r.j.migrated) return;
      LS().removeItem(SKEY); LS().removeItem(CHK);
      X.toast(r.j.error_code === "legacy_session" ? "Cable accounts got an upgrade. Please sign in again." : "Please sign in again.");
    })["catch"](function () {});
  }, 6000);

  var ICO = {
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
    kbd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>'
  };

  function page(inner, cls) {
    X.setView('<div class="page acc5' + (cls ? " " + cls : "") + '"><div class="page-h"><div><h1>' + inner.h + '</h1>' + (inner.p ? "<p>" + inner.p + "</p>" : "") + '</div></div><div class="acc5-b">' + inner.b + "</div></div>", "account");
  }
  function field(name, label, type, ac, val) {
    return '<label class="acc5-f"><span>' + label + '</span><input name="' + name + '" type="' + (type || "text") + '"' + (ac ? ' autocomplete="' + ac + '"' : "") +
      (name === "id" ? ' inputmode="email" autocapitalize="none" spellcheck="false"' : "") + (val ? ' value="' + X.esc(val) + '"' : "") + "></label>";
  }
  function viewSignedIn(s) {
    var nm = nameOf(s), em = s.user.email || "", phone = em.indexOf("@" + PH) > 0;
    page({ h: "My Account", p: "Signed in as " + X.esc(nm) + ". Same Cable account on every device and on your other Cable sites.",
      b: '<div class="acc5-card"><div class="acc5-av">' + ICO.user + '</div><div class="acc5-who"><b>' + X.esc(nm) + "</b><small>" + X.esc(phone ? "Phone account" : em) + "</small></div></div>" +
        '<div class="btns acc5-btns"><a class="btn sec" href="#/account/password" id="acc-pw" data-first>Change password</a><a class="btn sec" href="#/plus" id="acc-plus">Cable+</a><button type="button" class="btn sec" id="acc-out">Sign Out</button></div>' +
        '<p class="acc5-note">Your favorites, My List, Continue Watching and Cable+ follow this account on this device.</p>' });
    X.$("#acc-out").onclick = function () {
      var t = s.access_token;
      fetch(API + "/logout", { method: "POST", headers: { Authorization: "Bearer " + t } })["catch"](function () {});
      LS().removeItem(SKEY); LS().removeItem(CHK); X.toast("Signed out"); reload();
    };
    focus();
  }
  function viewSignIn() {
    var tv = X.IS_TV;
    page({ h: "Sign In", p: "One Cable account for every device. New here? Create an account below.",
      b: (tv ? '<div class="btns acc5-btns"><a class="btn pri" href="#/account/phone" id="acc-phone" data-first>' + ICO.phone + 'Sign in with your phone (no typing)</a></div><p class="acc5-or">or type it with the remote</p>' : "") +
        '<form class="acc5-form" id="acc-form" autocomplete="on" onsubmit="return false">' +
        field("id", "Email or phone", "text", "username") + field("pw", "Password", "password", "current-password") +
        '<div class="btns"><button type="button" class="btn pri" data-a="in"' + (tv ? "" : " data-first") + '>Sign In</button><button type="button" class="btn sec" data-a="fp">Forgot password?</button></div>' +
        '<h2 class="acc5-h2">New to Cable?</h2>' + field("nm", "Display name (optional)", "text", "nickname") +
        '<div class="btns"><button type="button" class="btn sec" data-a="up">Create Account</button></div>' +
        '<p class="acc5-msg" aria-live="polite"></p></form>' +
        (tv ? "" : '<div class="btns acc5-btns"><a class="btn sec" href="#/account/phone" id="acc-phone">' + ICO.phone + "Sign in a TV with this phone</a></div>") });
    wireForm(X.$("#acc-form"));
    focus();
  }
  /* Sign In / Forgot password / Create Account on a form made with field() (Sign In page and the TV phone sign-in page) */
  function wireForm(f) {
    var m = X.$(".acc5-msg", f), busy = 0;
    function say(t) { m.textContent = t; }
    function run(a) {
      if (busy) return;
      var raw = (f.id.value || "").trim(), id = idOf(raw), pw = f.pw.value;
      if (a === "fp") {
        if (!raw) { say("Type your email above, then choose Forgot password."); f.id.focus(); return; }
        if (id.indexOf("@" + PH) > 0 || (raw.replace(/\D/g, "").length >= 10 && raw.indexOf("@") < 0)) { say("Accounts made with a phone number can\u2019t get a reset email. Sign in on any device you\u2019re already signed in on and change it in Settings \u203a Account \u203a Change password. Otherwise, email " + HELP + " from any address with your phone number and we\u2019ll reset it."); return; }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(id)) { say("Enter the email you signed up with."); return; }
        busy = 1; say("Please wait\u2026");
        post("recover", { email: id }).then(function (r) {
          busy = 0; say(r.ok ? "If that email has an account, a reset link is on its way. Check spam." : "Forgot your password? Sign in on any device you\u2019re already signed in on and change it in Settings \u203a Account \u203a Change password. Otherwise, email " + HELP + " from your account email and we\u2019ll reset it.");
        })["catch"](function () { busy = 0; say("Network error - try again."); });
        return;
      }
      if (!raw || pw.length < 6) { say("Enter your email/phone and a password (6+ characters)."); return; }
      busy = 1; say("Please wait\u2026");
      (a === "in" ? post("login", { email: id, password: pw }) : post("signup", { email: id, password: pw, data: { display_name: (f.nm && f.nm.value) || raw.split("@")[0], signup_site: "cable" } })).then(function (r) {
        busy = 0;
        if (r.ok && r.j.access_token && r.j.user) { save(r.j); say("\u2714 Welcome!"); X.toast("Welcome!"); reload(); return; }
        say(errOf(r, "Sign in didn't work. Check your details."));
      })["catch"](function () { busy = 0; say("Network error - try again."); });
    }
    f.addEventListener("click", function (e) { var b = e.target.closest("[data-a]"); if (b) { e.preventDefault(); run(b.getAttribute("data-a")); } });
    /* Enter / remote OK inside a field: email -> password -> Sign In; display name -> Create Account (old cbAccWire) */
    f.addEventListener("keydown", function (e) {
      var x = e.target; if (!x || x.tagName !== "INPUT" || !(e.keyCode === 13 || e.key === "Enter")) return;
      e.preventDefault(); e.stopPropagation();
      if (x.name === "id") return f.pw.focus();
      try { x.blur(); } catch (er) {}
      var a = x.name === "nm" ? "up" : "in", b = X.$('[data-a="' + a + '"]', f); if (b) b.focus(); run(a);
    });
  }
  function viewPassword() {
    var s = sess(); if (!s) { location.replace("#/account"); return; }
    page({ h: "Change Password", p: "Set a new password with the one you use now. Your other devices are signed out and use the new password next time.",
      b: '<form class="acc5-form" id="acc-cpw" autocomplete="on" onsubmit="return false"><input type="text" name="un" autocomplete="username" value="' + X.esc(s.user.email || "") + '" hidden tabindex="-1" aria-hidden="true">' +
        field("cp", "Current password", "password", "current-password") + field("np", "New password (6+ characters)", "password", "new-password") + field("np2", "New password again", "password", "new-password") +
        '<div class="btns"><button type="button" class="btn pri" data-a="cpw">Save new password</button></div><p class="acc5-msg" aria-live="polite"></p></form>' });
    var f = X.$("#acc-cpw"), m = X.$(".acc5-msg", f), busy = 0;
    function run() {
      if (busy) return;
      var ss = sess(), c = f.cp.value, a = f.np.value, b = f.np2.value;
      if (!ss || !ss.access_token) { m.textContent = "You\u2019re signed out. Sign in again first."; return; }
      if (!c) { m.textContent = "Type your current password."; f.cp.focus(); return; }
      if (a.length < 6) { m.textContent = "The new password needs 6 or more characters."; f.np.focus(); return; }
      if (a !== b) { m.textContent = "The new passwords don\u2019t match."; f.np2.focus(); return; }
      if (a === c) { m.textContent = "Pick a password that\u2019s different from the one you have now."; return; }
      busy = 1; m.textContent = "Please wait\u2026";
      post("password", { password: a, current_password: c }, ss.access_token).then(function (r) {
        busy = 0;
        if (r.ok && r.j && r.j.ok) { f.cp.value = f.np.value = f.np2.value = ""; m.textContent = "\u2714 Password changed. Your other devices were signed out; sign in there with the new password."; X.toast("Password changed"); return; }
        m.textContent = r.st === 401 ? "Your session ended. Sign in again, then change your password." : errOf(r, "That didn\u2019t work. Try again.");
      })["catch"](function () { busy = 0; m.textContent = "Network error - try again."; });
    }
    f.addEventListener("click", function (e) { if (e.target.closest('[data-a="cpw"]')) { e.preventDefault(); run(); } });
    f.addEventListener("keydown", function (e) {
      var x = e.target; if (!x || x.tagName !== "INPUT" || !(e.keyCode === 13 || e.key === "Enter")) return;
      e.preventDefault(); e.stopPropagation();
      if (x.name === "cp") return f.np.focus(); if (x.name === "np") return f.np2.focus();
      try { x.blur(); } catch (er) {} run();
    });
    focus();
  }
  /* TV: QR + 6-character code (tvlogin.js). Phone/computer: open the link page to sign a TV in. */
  function lib(src, test) {
    return new Promise(function (res, rej) { if (test()) return res(); var s = D.createElement("script"); s.src = X.U5(src); s.onload = function () { test() ? res() : rej(); }; s.onerror = rej; D.head.appendChild(s); });
  }
  function viewPhone() {
    if (!X.IS_TV) {
      page({ h: "Sign in a TV", p: "On the TV, open Cable \u203a Settings \u203a Account \u203a Sign in with your phone. Then open the link page here and type the code the TV shows.",
        b: '<div class="btns acc5-btns"><a class="btn pri" href="https://watch.cable-tv.workers.dev/link/" target="_blank" rel="noopener" data-first>Open the TV link page</a><a class="btn sec" href="#/account">Back to Account</a></div>' });
      return focus();
    }
    /* TV (2027-01-01 fix): the QR, the code, the buttons and a way to type email + password all fit on the first screen at any TV size or
       text zoom (Android TV WebViews scale text with the system font size). The buttons sit beside the code inside the panel; fitPhone()
       steps the panel down (.pf1..pf5) until the last button is on screen; the email/password form follows right below and D-pad DOWN or
       "Type email & password" reaches it. Before, the panel had a fixed 330-px QR + 70-px code boxes, so on a 960x540 WebView with
       larger text the steps were squeezed into a narrow right column and the page scrolled the QR and code off the top. */
    var BTN = '<div class="btns acc5-btns acc5-phb"><button type="button" class="btn sec" data-ph="new" data-first>Get a new code</button>' +
      '<button type="button" class="btn sec" data-ph="type">' + ICO.kbd + 'Type email &amp; password</button><a class="btn sec" href="#/account" data-ph="back">Back</a></div>';
    page({ h: "Sign in with your phone", p: "",
      b: '<div class="acc5-tvl" id="acc-tvl"><div class="dv5-box tvl5"><div class="dv5-tx"><p class="acc5-note">Loading\u2026</p>' + BTN + '</div></div></div>' +
        '<form class="acc5-form acc5-man" id="acc-form" autocomplete="on" onsubmit="return false"><h2 class="acc5-h2">Or type it with the remote</h2>' +
        field("id", "Email or phone", "text", "username") + field("pw", "Password", "password", "current-password") +
        '<div class="btns"><button type="button" class="btn pri" data-a="in">Sign In</button><button type="button" class="btn sec" data-a="fp">Forgot password?</button><a class="btn sec" href="#/account">Create an account</a></div>' +
        '<p class="acc5-msg" aria-live="polite"></p></form>' }, "acc5-ph");
    var pg = X.$(".view .acc5-ph"), box = X.$("#acc-tvl"), form = X.$("#acc-form");
    pg.setAttribute("data-fscroll", "near");
    wireForm(form);
    pg.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ph]"); if (!b) return; var a = b.getAttribute("data-ph");
      if (a === "new") { e.preventDefault(); if (W.CableTVLogin && W.CableTVLogin.newCode) W.CableTVLogin.newCode(); }
      else if (a === "type") { e.preventDefault(); var i = form.id; try { i.focus({ preventScroll: true }); } catch (er) { i.focus(); } nearScroll(i); }
    });
    var fit = function () { fitPhone(pg); };
    lib("../tvlogin.js", function () { return !!W.CableTVLogin; }).then(function () {
      if (!D.body.contains(box)) return;
      W.CableTVLogin.mount(box, { app: "cable", title: false, buttons: BTN, qr: X.U5("../qrcode.js"), onDraw: fit,
        onDone: function (n) { X.toast("Welcome, " + n + "!"); LS().setItem(CHK, String(Date.now())); reload(900); } });
    })["catch"](function () { var n = X.$(".acc5-note", box); if (n) n.textContent = "Couldn\u2019t load phone sign-in. Type your email and password below instead."; fit(); });
    fit(); focus();
    var onR = function () { if (!D.body.contains(pg)) return W.removeEventListener("resize", onR); fit(); };
    W.addEventListener("resize", onR);
  }
  /* scroll only as far as needed to show el below the fixed top bar; back to the very top when el fits on the first screen */
  function nearScroll(el) {
    var r = el.getBoundingClientRect(), vh = W.innerHeight, t = X.$("#top"), tb = t ? t.getBoundingClientRect().bottom : 0;
    if (W.scrollY + r.bottom <= vh - 12) W.scrollTo(0, 0);
    else if (r.top < tb + 8) W.scrollTo(0, W.scrollY + r.top - tb - 16);
    else if (r.bottom > vh - 12) W.scrollTo(0, W.scrollY + r.bottom - vh + 28);
  }
  X.nearScroll = nearScroll;
  function fitPhone(pg) {
    if (!pg || !D.body.contains(pg)) return;
    var L = ["pf1", "pf2", "pf3", "pf4", "pf5"], y0 = W.scrollY;
    L.forEach(function (c) { pg.classList.remove(c); });
    var a = D.activeElement, keep = a && pg.contains(a) ? a : null;
    W.scrollTo(0, 0);
    function over() { var bs = X.$$(".acc5-phb .btn", pg), last = bs[bs.length - 1], q = X.$(".dv5-qr", pg); if (!last) return false;
      var b = Math.max(last.getBoundingClientRect().bottom, q ? q.getBoundingClientRect().bottom : 0); return b > W.innerHeight - 10; }
    for (var i = 0; i < L.length && over(); i++) pg.classList.add(L[i]);
    if (keep && D.body.contains(keep)) nearScroll(keep); else if (y0) W.scrollTo(0, 0);
  }
  function focus() { var f = X.$(".view [data-first]") || X.$(".view .btn"); if (f && (X.IS_TV || f.tagName !== "INPUT")) try { f.focus({ preventScroll: true }); } catch (e) {} }
  function route(seg) {
    var s = sess();
    if (seg[1] === "password") return viewPassword();
    if (seg[1] === "phone") return viewPhone();
    if (s) viewSignedIn(s); else viewSignIn();
  }
  X.routes.account = route;
  X.account = { session: sess, name: function () { var s = sess(); return s ? nameOf(s) : ""; }, signedIn: function () { return !!sess(); } };
  X.settings.push({ id: "account", title: "Account", order: 5, rows: function () {
    var s = sess();
    return s ? [{ label: "My Account", sub: "Signed in as " + nameOf(s), value: "", href: "#/account", id: "set-acc" }, { label: "Change password", href: "#/account/password" }]
      : [{ label: "Sign In or Create Account", sub: "Keep your favorites and Cable+ on every device", href: "#/account", id: "set-acc" }].concat(X.IS_TV ? [{ label: "Sign in with your phone", sub: "Scan a QR code, no typing", href: "#/account/phone" }] : []);
  } });
  X.meButtons.push({ label: "Account", href: "#/account" });
})();
