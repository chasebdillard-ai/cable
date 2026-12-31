/* Cable Prism: Watch Party (2026-12-31; port of party.js, same protocol so old-app and Prism viewers share one party).
   A Cable+ member starts a party on what they're watching and gets a 6-letter code + link (and a QR). Anyone can join for free.
   Sync: the host's live channel is broadcast every 5 s and on every change; guests are tuned to it (Cable channels run on one
   wall-clock schedule, so everyone sees the same moment). Prism addition: when a Prism host watches On Demand, Prism guests open
   the same title (old-app guests keep the last channel, as before). Live chat + emoji reactions float over the video.
   Moderation as before: name required (1-20), messages max 200 chars, no links, plain text; senders rate-limited
   (1 / 1.5 s, 8 / 20 s; 5 reactions / 3 s) and every receiver drops anyone above that; the host can remove a guest.
   Transport: Supabase Realtime broadcast + presence (same project + publishable key as the old app), channel "cable-party-<CODE>".
   Keys: localStorage cable_party_name, sessionStorage cable_party (a party survives a reload in the same tab). Link: ?party=CODE.
   Entry points: the player's party button, the Me page, Settings > Devices, #/party. Plain ES5. */
(function () {
  var W = window, D = document, X = W.P5; if (!X || !X.dev || X.party) return;
  var dev = X.dev, esc = X.esc;
  var SB = "https://cubbuiahnhgfpdeubldu.supabase.co", SBK = "sb_publishable_Sj8SNl5Zi0AwjxsIrNGNtQ_B--yHhYi";
  var ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", REACT = ["\ud83d\ude02", "\ud83d\udd25", "\ud83d\ude2e", "\ud83d\udc4f", "\u2764\ufe0f", "\ud83d\ude31"];
  var QUICK = ["\ud83d\ude02 LOL", "\ud83d\udd25 Let's go!", "\ud83d\ude2e No way", "\ud83d\udc4f Nice", "\ud83d\ude4c GG", "\ud83c\udf7f Good one"];
  var sid = "s" + Math.random().toString(36).slice(2, 10), P = null, cli = null, LY = null, ov = null;
  var sendLog = [], rxLog = {}, kicked = {}, reactLog = [];
  var ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="17" cy="9" r="2.4"/><path d="M15.6 14.2c2.6-.2 4.4 1.3 4.9 4.3"/></svg>';

  function lib() { return dev.script("../supabase.min.js?v=1", function () { return !!(W.supabase && W.supabase.createClient); }); }
  function code() { var s = ""; for (var i = 0; i < 6; i++) s += ALPHA.charAt(Math.floor(Math.random() * ALPHA.length)); return s; }
  function normCode(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6); }
  function link(c) { return location.origin + location.pathname.replace(/index\.html$/, "") + "?party=" + c; }
  function clean(s, n) { return String(s || "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n); }
  function read(k) { try { return JSON.parse(X.LS.getItem(k) || "null"); } catch (e) { return null; } }
  function defName() { var p = X.pfCur && X.pfCur(); return clean(read("cable_party_name") || read("cable_perks_name") || (p && p.name && p.name !== "Main" ? p.name : "") || "", 20); }
  function player() { return X.player && X.player(); }
  function chNow() { var p = player(); var id = p && p.live ? p.chId : null; return id ? dev.chById(id) : null; }
  function vodNow() { var p = player(); if (!p || p.live) return null; var h = location.hash; return /^#\/play\//.test(h) ? { h: h, ti: (D.getElementById("pt") || {}).textContent || "" } : null; }

  /* ---------- connection ---------- */
  function connect(c, host, name) {
    leave(true);
    P = { code: c, host: host, nm: name, chan: null, ready: false, people: {}, msgs: [], hostSid: host ? sid : null, lastSt: 0, joinedAt: Date.now() };
    try { W.sessionStorage.setItem("cable_party", JSON.stringify({ code: c, host: host, nm: name })); } catch (e) {}
    try { X.LS.setItem("cable_party_name", JSON.stringify(name)); } catch (e) {}
    overlay();
    return lib().then(function () {
      if (!P || P.code !== c) return;
      if (!cli) cli = W.supabase.createClient(SB, SBK, { auth: { persistSession: false, autoRefreshToken: false } });
      var ch = P.chan = cli.channel("cable-party-" + c, { config: { presence: { key: sid }, broadcast: { self: false } } });
      ch.on("broadcast", { event: "m" }, function (x) { rx(x.payload || {}); });
      ch.on("presence", { event: "sync" }, function () {
        if (!P) return; var st = ch.presenceState(), ppl = {};
        Object.keys(st).forEach(function (k) { var m = st[k] && st[k][0]; if (m && !kicked[k]) ppl[k] = { nm: clean(m.nm, 20), host: !!m.host }; if (m && m.host) P.hostSid = k; });
        P.people = ppl; paint();
      });
      ch.subscribe(function (s) {
        if (!P || P.chan !== ch) return;
        if (s === "SUBSCRIBED") {
          P.ready = true; ch.track({ nm: name, host: host });
          if (host) sendState(); else send({ k: "hi" });
          sys(host ? "Party started. Share code " + c + "." : "You joined the party.");
          paint();
        }
      });
    })["catch"](function () { X.toast("Couldn\u2019t connect to the party. Check your connection."); leave(true); });
  }
  function send(m) { if (!P || !P.chan || !P.ready) return false; m.s = sid; m.nm = P.nm; m.t = Date.now(); try { P.chan.send({ type: "broadcast", event: "m", payload: m }); } catch (e) { return false; } return true; }
  function sendState() {
    if (!P || !P.host) return; var c = chNow(), v = vodNow();
    if (!c && !v) return;
    P.lastSt = Date.now();
    var m = { k: "st" };
    if (c) { m.ch = c.id; m.n = c.n; m.nmch = c.name; P.lastCh = c; }
    else { var lc = P.lastCh; if (lc) { m.ch = lc.id; m.n = lc.n; m.nmch = lc.name; } m.v5 = v; }   /* old-app guests stay on the last channel */
    send(m);
  }
  function okRate(s, kind) { /* receiver-side flood guard */
    var now = Date.now(), L = rxLog[s + kind] = (rxLog[s + kind] || []).filter(function (t) { return now - t < (kind === "r" ? 3000 : 20000); });
    if (L.length >= (kind === "r" ? 6 : 10)) return false; L.push(now); return true;
  }
  function rx(m) {
    if (!P || !m || !m.s || kicked[m.s]) return;
    if (m.k === "st") { if (P.host) return; P.hostSid = m.s; follow(m); return; }
    if (m.k === "hi") { if (P.host) sendState(); return; }
    if (m.k === "end") { if (!P.host) { X.toast("The watch party ended."); leave(true); } return; }
    if (m.k === "kick") { if (m.s !== P.hostSid) return; if (m.who === sid) { X.toast("The host removed you from the party."); leave(true); } else kicked[m.who] = 1; return; }
    if (m.k === "c") { if (!okRate(m.s, "c")) return; var tx = clean(m.tx, 200); if (!tx || /https?:\/\/|www\./i.test(tx)) return; msg(clean(m.nm, 20) || "Guest", tx, m.s === P.hostSid); return; }
    if (m.k === "r") { if (!okRate(m.s, "r")) return; if (REACT.indexOf(m.e) >= 0) float(m.e); }
  }
  function follow(m) {
    var v = m.v5 && typeof m.v5.h === "string" && /^#\/play\/(m|s|r)\/[0-9\/]+$/.test(m.v5.h) ? m.v5 : null;
    P.hostCh = m.ch; P.hostV = v; paint();
    if (v) { if (location.hash !== v.h) { location.hash = v.h; X.toast("\ud83c\udf89 Party: now watching " + clean(v.ti, 60)); } return; }
    var tgt = m.ch && dev.chById(m.ch); if (!tgt) return;
    var p = player(); if (p && p.live && p.chId === tgt.id) return;
    if (X.$(".pfl.pf-pick, .pfl.pf-pin")) return;   /* never under a profile / PIN screen */
    dev.tune(tgt);
    X.toast("\ud83c\udf89 Party: now on " + tgt.n + " " + tgt.name);
  }
  function leave(silent) {
    if (!P) return; var p = P; P = null;
    try { if (p.host && !silent && p.chan) p.chan.send({ type: "broadcast", event: "m", payload: { k: "end", s: sid, t: Date.now() } }); } catch (e) {}
    try { if (p.chan) { if (p.chan.untrack) p.chan.untrack(); cli.removeChannel(p.chan); } } catch (e) {}
    try { W.sessionStorage.removeItem("cable_party"); } catch (e) {}
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov); ov = null;
    if (LY) closePanel();
    syncBtn();
  }

  /* ---------- chat / reactions ---------- */
  function rateOK() {
    var now = Date.now(); sendLog = sendLog.filter(function (t) { return now - t < 20000; });
    if (sendLog.length && now - sendLog[sendLog.length - 1] < 1500) return "Slow down a little.";
    if (sendLog.length >= 8) return "That\u2019s a lot of messages \u2013 wait a few seconds.";
    sendLog.push(now); return "";
  }
  function say(tx) {
    if (!P) return; tx = clean(tx, 200); if (!tx) return;
    if (/https?:\/\/|www\./i.test(tx)) return X.toast("Links can\u2019t be shared in party chat.");
    var r = rateOK(); if (r) return X.toast(r);
    if (send({ k: "c", tx: tx })) msg(P.nm + " (you)", tx, P.host);
  }
  function react(e) {
    if (!P) return; var now = Date.now(); reactLog = reactLog.filter(function (t) { return now - t < 3000; });
    if (reactLog.length >= 5) return; reactLog.push(now);
    send({ k: "r", e: e }); float(e);
  }
  function sys(tx) { msg("", tx, false, true); }
  function msg(nm, tx, host, isSys) {
    if (!P) return;
    P.msgs.push({ nm: nm, tx: tx, host: host, sys: isSys, t: Date.now() }); if (P.msgs.length > 60) P.msgs.shift();
    var f = ov && ov.querySelector(".pt5-feed"); if (f) {
      var d = D.createElement("div"); d.className = "pt5-m" + (isSys ? " sys" : "");
      d.innerHTML = (nm ? "<b" + (host ? ' class="h"' : "") + ">" + esc(nm) + "</b> " : "") + esc(tx);
      f.appendChild(d); while (f.childNodes.length > 6) f.removeChild(f.firstChild);
      setTimeout(function () { d.classList.add("old"); }, 12000);
    }
    if (LY) paintPanel(true);
  }
  function float(e) {
    if (!ov) return; var l = ov.querySelector(".pt5-fx"), s = D.createElement("span");
    s.textContent = e; s.style.left = (10 + Math.random() * 70) + "%"; s.style.animationDuration = (2.4 + Math.random()) + "s";
    l.appendChild(s); setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 3800);
  }

  /* ---------- overlay on top of everything (feed, reactions, the party pill) ---------- */
  function overlay() {
    if (ov) return;
    ov = D.createElement("div"); ov.id = "pt5-ov";
    ov.innerHTML = '<div class="pt5-fx"></div><div class="pt5-feed" aria-live="polite"></div><button type="button" class="pt5-pill">' + ICO + "<span></span></button>";
    ov.querySelector(".pt5-pill").addEventListener("click", function () { open(); });
    D.body.appendChild(ov); paint(); syncBtn();
  }
  function paint() {
    if (!ov || !P) return;
    var n = Object.keys(P.people).length || 1;
    ov.querySelector(".pt5-pill span").textContent = "Party " + P.code + " \u00b7 " + n + " watching";
    if (LY) paintPanel(true);
  }

  /* ---------- party panel (a Prism layer; D-pad, touch and mouse) ---------- */
  function open(codeIn) {
    if (LY) return;
    LY = X.layer("pt5", '<div class="pt5-box" role="document"></div>', { back: closePanel });
    LY.el.addEventListener("click", onClick);
    LY.el.addEventListener("submit", function (ev) {
      ev.preventDefault(); var f = ev.target;
      if (f.id === "pt5-chat") { var i = f.querySelector("input"); say(i.value); i.value = ""; }
      else if (f.id === "pt5-join") doJoin();
    });
    if (!P) startView(codeIn); else paintPanel();
  }
  function closePanel() { if (!LY) return; var l = LY; LY = null; l.close(); }
  function box() { return LY && LY.el.querySelector(".pt5-box"); }
  function doJoin() {
    var b = box(); if (!b) return;
    var cd = normCode((b.querySelector("#pt5-code") || {}).value), nm2 = clean((b.querySelector("#pt5-nm") || {}).value || defName(), 20);
    if (cd.length !== 6) return X.toast("Party codes are 6 letters and numbers.");
    if (!nm2) return X.toast("Add your name first.");
    connect(cd, false, nm2); paintPanel();
  }
  function onClick(ev) {
    var b = ev.target.closest("[data-pt]"); if (!b) { if (ev.target === LY.el) closePanel(); return; }
    var a = b.getAttribute("data-pt"), v = b.getAttribute("data-v");
    if (a === "x") return closePanel();
    if (a === "start") {
      if (!dev.perk()) return dev.nag("Starting a Watch Party");
      if (!chNow() && !vodNow()) return X.toast("Start something on Cable first, then start the party.");
      var nm = clean((box().querySelector("#pt5-nm") || {}).value || defName(), 20); if (!nm) return X.toast("Add your name first.");
      connect(code(), true, nm); return paintPanel();
    }
    if (a === "join") return doJoin();
    if (a === "send") { var i = box().querySelector("#pt5-in"); if (i) { say(i.value); i.value = ""; } return; }
    if (a === "q") return say(v);
    if (a === "r") return react(v);
    if (a === "share") return share();
    if (a === "kick") { if (P && P.host && send({ k: "kick", who: v })) { kicked[v] = 1; delete P.people[v]; sys("Removed a guest."); paint(); } return; }
    if (a === "leave") { var wasHost = P && P.host; leave(false); X.toast(wasHost ? "Party ended" : "You left the party"); }
  }
  function startView(codeIn) {
    var b = box(); if (!b) return; var c = chNow(), v = vodNow(), on = c ? c.name : v ? v.ti : "";
    b.innerHTML = '<div class="pt5-h"><h2>Watch Party</h2><button type="button" class="iconbtn pt5-x" data-pt="x" aria-label="Close">\u2715</button></div>' +
      '<p class="dv5-sub">Watch together from different places, with live chat and reactions. Starting one is a Cable+ feature; joining is free.</p>' +
      '<label class="dv5-lbl" for="pt5-nm">Your name</label><input class="dv5-in" id="pt5-nm" maxlength="20" placeholder="Name shown in chat" autocomplete="off" value="' + esc(defName()) + '">' +
      '<div class="dv5-btns"><button type="button" class="btn pri" data-pt="start"' + (codeIn ? "" : " data-first") + ">" + (dev.perk() ? "" : '<span class="dv5-lock">Cable+</span>') + "Start a party" + (on ? " on " + esc(on) : "") + "</button></div>" +
      '<form id="pt5-join" class="pt5-joinf" autocomplete="off"><label class="dv5-lbl" for="pt5-code">Join a friend\u2019s party</label><div class="dv5-row"><input class="dv5-in pt5-code" id="pt5-code" maxlength="6" placeholder="6-letter code" autocapitalize="characters" value="' + esc(codeIn || "") + '">' +
      '<button type="submit" class="btn sec"' + (codeIn ? " data-first" : "") + ">Join</button></div></form>" +
      (X.IS_TV ? '<p class="dv5-sub">On a TV remote: open the party link on your phone instead, or type the code with the on-screen keyboard.</p>' : "");
    X.focusFirst(LY.el);
  }
  function paintPanel(soft) {
    var b = box(); if (!b || !P) return;
    if (soft && b.querySelector(".pt5-chat")) { /* refresh only the live parts so typing and focus survive */
      b.querySelector(".pt5-chat").innerHTML = chatHTML(); b.querySelector(".pt5-ppl").innerHTML = pplHTML();
      var hc = b.querySelector(".pt5-hostch"); if (hc) hc.textContent = hostChTxt();
      var cl = b.querySelector(".pt5-chat"); cl.scrollTop = cl.scrollHeight; return;
    }
    var h = '<div class="pt5-h"><h2>Watch Party \u00b7 <span class="pt5-cd">' + P.code + '</span></h2><button type="button" class="iconbtn pt5-x" data-pt="x" aria-label="Close">\u2715</button></div>';
    h += '<p class="dv5-sub pt5-hostch">' + esc(hostChTxt()) + "</p>";
    if (P.host) h += '<div class="pt5-share"><div class="dv5-qr pt5-qr"></div><div><div class="dv5-sub">Friends join at</div><div class="pt5-link">' + esc(link(P.code)) + '</div><div class="dv5-sub">or open Cable \u203a Watch Party and enter <b>' + P.code + "</b>.</div>" + (X.IS_TV ? "" : '<button type="button" class="btn sec" data-pt="share">Share link</button>') + "</div></div>";
    h += '<div class="pt5-cols"><div class="pt5-chat" aria-live="polite">' + chatHTML() + '</div><div class="pt5-ppl">' + pplHTML() + "</div></div>";
    h += '<div class="pt5-react">' + REACT.map(function (e, i) { return '<button type="button" class="pt5-chip pt5-r" data-pt="r" data-v="' + e + '"' + (X.IS_TV && !i ? " data-first" : "") + ">" + e + "</button>"; }).join("") + "</div>";
    if (!X.IS_TV) h += '<form id="pt5-chat" class="dv5-row" autocomplete="off"><input class="dv5-in" id="pt5-in" maxlength="200" placeholder="Say something\u2026" autocomplete="off" data-first><button type="submit" class="btn pri">Send</button></form>';
    h += '<div class="pt5-quick">' + QUICK.map(function (q) { return '<button type="button" class="pt5-chip" data-pt="q" data-v="' + esc(q) + '">' + esc(q) + "</button>"; }).join("") + "</div>";
    h += '<div class="dv5-btns"><button type="button" class="btn sec dv5-warn" data-pt="leave">' + (P.host ? "End party" : "Leave party") + "</button></div>";
    b.innerHTML = h; X.focusFirst(LY.el);
    var cl = b.querySelector(".pt5-chat"); cl.scrollTop = cl.scrollHeight;
    if (P.host) dev.qr(b.querySelector(".pt5-qr"), link(P.code));
  }
  function hostChTxt() {
    if (!P) return ""; var c = chNow(), v = vodNow();
    if (P.host) return "You\u2019re the host. Everyone follows what you watch: " + (c ? c.n + " " + c.name : v ? v.ti : "pick a channel") + ".";
    if (!P.ready) return "Connecting\u2026";
    if (P.hostV) return "Watching with the host: " + clean(P.hostV.ti, 60) + ".";
    var hc = P.hostCh && dev.chById(P.hostCh);
    return hc ? "Watching with the host on " + hc.n + " " + hc.name + "." : "Waiting for the host\u2026";
  }
  function chatHTML() { return P.msgs.length ? P.msgs.slice(-30).map(function (x) { return '<div class="pt5-m' + (x.sys ? " sys" : "") + '">' + (x.nm ? "<b" + (x.host ? ' class="h"' : "") + ">" + esc(x.nm) + "</b> " : "") + esc(x.tx) + "</div>"; }).join("") : '<div class="pt5-m sys">No messages yet. Say hi!</div>'; }
  function pplHTML() {
    var ks = Object.keys(P.people); if (!ks.length) return '<div class="pt5-m sys">Just you so far.</div>';
    return "<b>" + ks.length + " watching</b>" + ks.map(function (k) { var p = P.people[k]; return '<div class="pt5-p">' + (p.host ? "\u2b50 " : "") + esc(p.nm || "Guest") + (k === sid ? " (you)" : "") + (P.host && k !== sid ? ' <button type="button" class="pt5-kick" data-pt="kick" data-v="' + esc(k) + '" aria-label="Remove ' + esc(p.nm) + '">\u2715</button>' : "") + "</div>"; }).join("");
  }
  function share() {
    var url = link(P.code), txt = "Join my Cable watch party \u2013 code " + P.code;
    if (navigator.share) { navigator.share({ title: "Cable Watch Party", text: txt, url: url })["catch"](function () {}); return; }
    try { navigator.clipboard.writeText(url).then(function () { X.toast("Link copied"); }); } catch (e) { X.toast(url); }
  }

  /* host: re-announce on every change + every 5 s */
  setInterval(function () {
    if (!P || !P.host || !P.ready) return; var c = chNow(), v = vodNow(), k = c ? c.id : v ? v.h : "";
    if (!k) return; if (k !== P.sentK || Date.now() - P.lastSt > 5000) { P.sentK = k; sendState(); if (LY) paintPanel(true); }
  }, 1000);
  /* host lost Cable+: end the party */
  setInterval(function () { if (P && P.host && !dev.perk()) { X.toast("Your Cable+ membership ended, so the party ended."); leave(false); } }, 15000);

  /* player button (shows on every live channel and program) */
  function syncBtn() { var b = D.getElementById("pt5-pb"); if (b) b.classList.toggle("on", !!P); }
  W.addEventListener("p5:play", function () {
    setTimeout(function () {
      var top = X.$("#pl .p-top"); if (!top || X.$("#pt5-pb", top)) return;
      var b = D.createElement("button"); b.type = "button"; b.className = "iconbtn"; b.id = "pt5-pb"; b.setAttribute("aria-label", "Watch Party"); b.innerHTML = ICO;
      b.addEventListener("click", function (e) { e.stopPropagation(); open(); });
      var g = X.$('[data-pa="guide"]', top); top.insertBefore(b, g || null); syncBtn();
    }, 0);
  });
  X.meButtons.push({ label: "Watch Party", href: "#/party" });
  X.dev.rows.push(function () { return { label: "Watch Party", sub: "Watch with friends in other places, with chat and reactions. Hosting needs Cable+; joining is free.", value: P ? "In party " + P.code : "", act: function () { open(); }, id: "set-party" }; });
  X.routes.party = function () { if (X.routes.settings) X.routes.settings(["settings"]); setTimeout(function () { open(); }, 80); };

  /* link: ?party=CODE (or the party this tab was in before a reload) */
  function boot() {
    var m = /[?&]party=([A-Za-z0-9]{6})/.exec(location.search), saved = null;
    try { saved = JSON.parse(W.sessionStorage.getItem("cable_party") || "null"); } catch (e) {}
    if (saved && saved.code && saved.nm) { connect(saved.code, !!saved.host && dev.perk(), saved.nm); return; }
    if (m) setTimeout(function () { open(normCode(m[1])); }, 400);
  }
  if (X.ready) boot(); else W.addEventListener("p5:ready", boot);

  X.party = W.CABLE_PARTY = { open: open, leave: leave, state: function () { return P; }, say: say, react: react, _sid: function () { return sid; } };
})();
