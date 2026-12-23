/* Cable intro (2026-12-15, Chase): Cable opens on the logo, the logo spins and brings up the profiles, you pick one,
   it says "Welcome back, <name>" and goes straight into Home. No "Press OK to start" screen any more.
   - Once per app session. Later reloads in the same session (auto-updates, profile reloads) start straight away.
   - Picking a different profile switches it (that reloads the page); after the reload the welcome shows and Home opens.
   - Kids profiles keep their parent PIN (profiles.js switchTo -> kids "pf-leave" hook).
   - Replaces the old Perks "Welcome back" screen and the launch "Who's watching?" pop-up.
   - Skipped when the launch gate is locked, or with ?autostart=1 / ?nointro=1.
   Loaded after ext.js and BEFORE profiles.js. Starts Cable by pressing the (hidden) power button once the lineup is ready. */
(function (W, D) {
  "use strict";
  if (W.CABLE_INTRO) return;
  var SS = W.sessionStorage, q = location.search;
  function sg(k) { try { return SS.getItem(k); } catch (e) { return null; } }
  function ss(k, v) { try { v == null ? SS.removeItem(k) : SS.setItem(k, v); } catch (e) {} }
  if (/[?&](autostart|nointro)=1/.test(q) || /diag\.html/.test(location.pathname)) { W.CABLE_INTRO = { skipped: 1 }; return; }

  var hide = D.createElement("style"); hide.id = "cbi-hide"; hide.textContent = "#power{opacity:0!important}";
  (D.head || D.documentElement).appendChild(hide);
  function unhide() { if (hide && hide.parentNode) hide.parentNode.removeChild(hide); }
  var wel = sg("cable_intro_wel"), done = sg("cable_intro_done") === "1";
  // Old launch screens are replaced by this one
  ss("cable_welcomed", "1"); ss("cable_pf_ok", "1");
  ss("cable_intro_wel", null);

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function tv() { return D.documentElement.classList.contains("tv") || (W.CX && W.CX.isTV && W.CX.isTV()); }
  function locked() { return W.CABLE_GATE && W.CABLE_GATE.locked; }

  var css = "" +
    "#cbi{position:fixed;inset:0;z-index:2147482000;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;color:#f4f6fb;" +
    "background:radial-gradient(60% 50% at 20% 10%,rgba(107,77,255,.38),rgba(107,77,255,0) 70%),radial-gradient(60% 50% at 85% 95%,rgba(47,123,255,.3),rgba(47,123,255,0) 70%),linear-gradient(180deg,#0b1336,#050a1f 60%,#03061a);" +
    "font-family:Nunito,Lato,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;transition:opacity .6s ease;-webkit-user-select:none;user-select:none;perspective:1200px}" +
    "#cbi.out{opacity:0;pointer-events:none}" +
    "#cbi .cbi-logo{width:min(64vw,560px);height:auto;transform:scale(.86);opacity:0;filter:drop-shadow(0 0 34px rgba(110,100,255,.55));transition:transform 1.1s cubic-bezier(.2,.8,.2,1),opacity .8s ease}" +
    "html.tv #cbi .cbi-logo{width:40vw}" +
    "#cbi.s1 .cbi-logo{transform:scale(1);opacity:1}" +
    "#cbi.s2 .cbi-logo{animation:cbiSpin 1.15s cubic-bezier(.55,.05,.25,1) forwards}" +
    "@keyframes cbiSpin{0%{transform:scale(1) rotateY(0)}55%{transform:scale(.8) rotateY(300deg);filter:drop-shadow(0 0 60px rgba(90,150,255,.9))}100%{transform:translateY(-24vh) scale(.5) rotateY(360deg)}}" +
    "#cbi.s3 .cbi-logo{animation:none;transform:translateY(-24vh) scale(.5)}" +
    "#cbi .cbi-who{position:absolute;left:0;right:0;top:40%;display:flex;flex-direction:column;align-items:center;opacity:0;transform:translateY(4vh);transition:opacity .6s ease,transform .7s cubic-bezier(.2,.8,.2,1);pointer-events:none}" +
    "#cbi.s3 .cbi-who{opacity:1;transform:none;pointer-events:auto}" +
    "#cbi .cbi-h{font-size:clamp(20px,3.2vw,40px);font-weight:800;margin:0 0 3.4vh;letter-spacing:.01em}" +
    "#cbi .cbi-g{display:flex;flex-wrap:wrap;justify-content:center;gap:clamp(14px,2.6vw,40px);padding:0 4vw;max-width:96vw}" +
    "#cbi .cbi-p{display:flex;flex-direction:column;align-items:center;gap:1.2vh;background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:6px;outline:none;-webkit-tap-highlight-color:transparent}" +
    "#cbi .cbi-av{position:relative;width:clamp(76px,11vw,150px);height:clamp(76px,11vw,150px);border-radius:22%;display:flex;align-items:center;justify-content:center;font-size:clamp(38px,5.6vw,80px);" +
    "box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 10px 28px rgba(0,0,30,.6);transition:transform .25s ease,box-shadow .25s ease}" +
    "#cbi .cbi-av i{position:absolute;bottom:-8px;left:50%;transform:translateX(-50%);font:900 clamp(9px,1vw,13px)/1 inherit;font-style:normal;letter-spacing:.12em;background:#fff;color:#16205a;padding:4px 8px;border-radius:99px}" +
    "#cbi .cbi-nm{font-size:clamp(14px,1.6vw,22px);font-weight:700;color:#c3cbe2;max-width:12em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    "#cbi .cbi-p:hover .cbi-av,#cbi .cbi-p.f .cbi-av,#cbi .cbi-p:focus-visible .cbi-av{transform:scale(1.08);box-shadow:0 0 0 4px #4f9bff,0 0 30px rgba(79,155,255,.6)}" +
    "#cbi .cbi-p:hover .cbi-nm,#cbi .cbi-p.f .cbi-nm{color:#fff}" +
    "#cbi .cbi-add .cbi-av{background:rgba(255,255,255,.08);border:2px dashed rgba(170,190,255,.45);box-shadow:none;color:#c3cbe2}" +
    "#cbi .cbi-m{margin-top:3.6vh;background:none;border:1px solid rgba(170,190,255,.35);color:#c3cbe2;font:700 clamp(12px,1.2vw,17px) inherit;padding:.6em 1.3em;border-radius:99px;cursor:pointer;outline:none}" +
    "#cbi .cbi-m.f,#cbi .cbi-m:hover{background:#fff;color:#0b1336}" +
    "#cbi .cbi-w{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;opacity:0;transition:opacity .5s ease;pointer-events:none}" +
    "#cbi.s4 .cbi-w{opacity:1}#cbi.s4 .cbi-who,#cbi.s4 .cbi-logo{opacity:0!important;transition:opacity .35s ease}" +
    "#cbi .cbi-w .a{width:clamp(90px,12vw,170px);height:clamp(90px,12vw,170px);border-radius:24%;display:flex;align-items:center;justify-content:center;font-size:clamp(46px,6.4vw,92px);margin-bottom:3vh;box-shadow:0 0 0 4px rgba(255,255,255,.12),0 0 50px rgba(90,120,255,.55);transform:scale(.8);transition:transform .8s cubic-bezier(.2,.8,.2,1)}" +
    "#cbi.s4 .cbi-w .a{transform:scale(1)}" +
    "#cbi .cbi-w .l1{font-size:clamp(20px,3vw,40px);font-weight:600;color:#c3cbe2}" +
    "#cbi .cbi-w .l2{font-size:clamp(40px,7vw,104px);font-weight:900;line-height:1.05;padding:0 5vw;text-shadow:0 0 30px rgba(110,150,255,.55)}" +
    "#cbi .cbi-w .l3{margin-top:1.8vh;font-size:clamp(11px,1.3vw,17px);font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#8fb4ff}" +
    "@media (prefers-reduced-motion:reduce){#cbi.s2 .cbi-logo{animation-duration:.01s}}";

  var ov = null, items = [], fi = 0, mode = "", started = false;

  function P() { return W.CABLE_PROFILES; }
  function profs() { var p = P(); return p ? p.list() : [{ id: "p1", name: "Viewer", av: "\ud83d\ude00", col: "#6b4dff" }]; }
  function prof(id) { var l = profs(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }

  function power() { return D.getElementById("pwbtn"); }
  // Press the power button as soon as the lineup has loaded; go to Home (or the user's chosen start screen)
  function start(cb, home) {
    if (started) return; started = true;
    var tries = 0;
    (function go() {
      var b = power();
      if (locked()) { unhide(); W.addEventListener("cable-unlock", function () { started = false; start(cb, home); }, { once: true }); cb && cb(false); return; }
      if (b && !b.disabled) {
        try {
          var set = {}; try { set = JSON.parse(localStorage.getItem("cable_set") || "{}") || {}; } catch (e) {}
          if (home && !/[?&]start=/.test(location.search) && W.history && history.replaceState) {
            var orig = location.href;
            history.replaceState(history.state, "", location.pathname + (location.search ? location.search + "&" : "?") + "start=" + (set.start || "home") + location.hash);
            setTimeout(function () { try { history.replaceState(history.state, "", orig); } catch (e) {} }, 0);
          }
        } catch (e) {}
        b.click(); setTimeout(unhide, 800); cb && cb(true); return;
      }
      // lineup failed to load: show the power screen with its message
      var pl = D.querySelector(".pw-load");
      if (pl && /Couldn't load/.test(pl.textContent)) { unhide(); cb && cb(false); return; }
      if (++tries < 600) setTimeout(go, 100); else { unhide(); cb && cb(false); }
    })();
  }

  function build() {
    if (!D.getElementById("cbi-css")) { var s = D.createElement("style"); s.id = "cbi-css"; s.textContent = css; (D.head || D.documentElement).appendChild(s); }
    ov = D.createElement("div"); ov.id = "cbi"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "Cable");
    ov.innerHTML = '<img class="cbi-logo brand" src="cable-logo.png" alt="Cable"><div class="cbi-who"></div><div class="cbi-w"></div>';
    D.body.appendChild(ov);
    W.addEventListener("keydown", key, true);
  }
  function finish(ok) {
    W.removeEventListener("keydown", key, true);
    ss("cable_intro_done", "1");
    if (!ov) return;
    ov.classList.add("out");
    setTimeout(function () { if (ov && ov.parentNode) ov.parentNode.removeChild(ov); ov = null; }, 700);
  }

  function whoHTML() {
    var l = profs(), h = '<div class="cbi-h">Who\u2019s watching?</div><div class="cbi-g">';
    l.forEach(function (p) {
      h += '<button type="button" class="cbi-p" data-p="' + esc(p.id) + '"><span class="cbi-av" style="background:' + esc(p.col || "#6b4dff") + '">' + (W.CABLE_PFFACE ? W.CABLE_PFFACE(p) : esc(p.av || "\ud83d\ude00")) + (p.kids ? "<i>KIDS</i>" : "") + '</span><span class="cbi-nm">' + esc(p.name) + "</span></button>";
    });
    if (l.length < 6 && P()) h += '<button type="button" class="cbi-p cbi-add" data-p="+"><span class="cbi-av">+</span><span class="cbi-nm">Add profile</span></button>';
    h += "</div>";
    if (P()) h += '<button type="button" class="cbi-m" data-m="1">\u270e Manage profiles</button>';
    return h;
  }
  function showWho() {
    var w = ov.querySelector(".cbi-who"); w.innerHTML = whoHTML();
    items = [].slice.call(ov.querySelectorAll(".cbi-p,.cbi-m"));
    var cur = P() && P().cur(); fi = 0;
    items.forEach(function (b, i) { if (cur && b.dataset.p === cur.id) fi = i; });
    focus(fi); mode = "who";
    w.onclick = function (ev) { var b = ev.target.closest(".cbi-p,.cbi-m"); if (b) choose(b); };
  }
  function focus(i) {
    if (!items.length) return;
    fi = (i + items.length) % items.length;
    items.forEach(function (b, j) { b.classList.toggle("f", j === fi); });
    try { items[fi].focus({ preventScroll: true }); } catch (e) {}
  }
  function choose(b) {
    if (mode !== "who") return;
    if (b.dataset.m || b.dataset.p === "+") {
      // Hand off to the full profile manager (add / edit / delete), then come back here
      mode = "mgr"; W.removeEventListener("keydown", key, true);
      P().open(true);
      var t = setInterval(function () {
        if (D.querySelector(".cx-ov")) return;
        clearInterval(t); if (!ov) return;
        W.addEventListener("keydown", key, true); showWho();
      }, 300);
      return;
    }
    var id = b.dataset.p, cur = P() ? P().cur() : null;
    if (P() && cur && id !== cur.id) {
      ss("cable_intro_wel", id);
      mode = "switch";
      W.removeEventListener("keydown", key, true);   // let the Kids PIN pad have the keys
      P().switchTo(id);
      // If the switch was cancelled (wrong / no PIN), return to the picker
      var t2 = setInterval(function () {
        if (D.querySelector(".cx-ov")) return;
        clearInterval(t2);
        setTimeout(function () { if (ov && mode === "switch") { ss("cable_intro_wel", null); W.addEventListener("keydown", key, true); mode = "who"; focus(fi); } }, 1200);
      }, 400);
      return;
    }
    welcome(cur || prof(id) || profs()[0]);
  }
  function welcome(p) {
    mode = "wel";
    var sub = "";
    try { var K = W.CABLE_PERKS; if (K && K.on && K.on()) { var d = K.daysLeft ? K.daysLeft() : 0; sub = d > 3650 ? "Cable+ Founder \u00b7 Lifetime" : "Cable+ Member"; } } catch (e) {}
    if (p && p.kids) sub = "Kids profile";
    ov.querySelector(".cbi-w").innerHTML = '<div class="a" style="position:relative;background:' + esc(p.col || "#6b4dff") + '">' + (W.CABLE_PFFACE ? W.CABLE_PFFACE(p) : esc(p.av || "\ud83d\ude00")) + '</div><div class="l1">Welcome back,</div><div class="l2">' + esc(p.name || "Viewer") + "</div>" + (sub ? '<div class="l3">' + esc(sub) + "</div>" : "");
    ov.classList.add("s4");
    ss("cable_intro_done", "1");
    var t0 = Date.now();
    start(function (ok) {
      var wait = Math.max(0, 1900 - (Date.now() - t0));
      setTimeout(function () { finish(ok); }, ok ? wait : 0);
    }, true);
  }
  function key(ev) {
    if (!ov) return;
    var k = ev.key, c = ev.keyCode;
    var nav = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[k] || { 37: -1, 38: -1, 39: 1, 40: 1 }[c];
    var ok = k === "Enter" || k === " " || c === 13 || c === 23 || c === 66;
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (mode !== "who") { if (mode === "logo" && (ok || nav)) skipLogo(); return; }
    if (nav) focus(fi + nav); else if (ok) choose(items[fi]);
  }
  var tA = 0, tB = 0;
  function skipLogo() { clearTimeout(tA); clearTimeout(tB); ov.className = "s1 s3"; showWho(); }

  function run() {
    if (locked()) { unhide(); W.addEventListener("cable-unlock", run, { once: true }); return; }
    if (done && !wel) { start(); return; }          // same session: start straight away
    build();
    if (wel) {                                       // just switched profile: say hi, then Home
      var p = (P() && P().cur()) || prof(wel) || profs()[0];
      ov.classList.add("s1"); welcome(p); return;
    }
    mode = "logo";
    requestAnimationFrame(function () { requestAnimationFrame(function () { ov.classList.add("s1"); }); });
    tA = setTimeout(function () { ov.classList.add("s2"); }, 1300);
    tB = setTimeout(function () { ov.classList.add("s3"); showWho(); }, 2450);
    ov.addEventListener("click", function () { if (mode === "logo") skipLogo(); });
  }

  // Profiles synced from another device (pfsync.js) show up in the picker straight away
  W.addEventListener("cable-profiles-synced", function () {
    if (!ov || mode !== "who") return;
    var was = items[fi] && items[fi].dataset.p;
    showWho();
    if (was) items.forEach(function (b, i) { if (b.dataset.p === was) focus(i); });
  });

  W.CABLE_INTRO = { run: run, start: start, refresh: function () { try { W.dispatchEvent(new CustomEvent("cable-profiles-synced")); } catch (e) {} } };
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", run); else run();
})(window, document);
