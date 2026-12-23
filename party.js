/* Cable+: Watch Party (2026-12-14).
   A Cable+ member starts a party on what they're watching and gets a 6-letter code + link (and a QR on TV).
   Anyone can JOIN for free (that's how members bring friends in; only the host needs Cable+).
   Sync: the host's channel is broadcast every few seconds and on every change; guests are tuned to it. Cable-programmed
   channels are already on one wall-clock schedule, so everyone sees the same moment; live feeds are as close as each
   device's stream delay allows. Live chat and emoji reactions float over the video.
   Moderation (kept simple): a name is required (1-20 chars), messages max 200 chars, no links, plain text only;
   senders are rate-limited (1 message / 1.5 s, 8 per 20 s; 5 reactions / 3 s) and every receiver drops anyone above that;
   the host can remove a guest.
   Transport: Supabase Realtime broadcast + presence on the shared project with the publishable key (same as viewers.js),
   one channel per party: "cable-party-<CODE>". Nothing is stored server-side. */
(function (W, D) {
  "use strict";
  var CX = W.CX; if (!CX || W.CABLE_PARTY) return;
  var SB = "https://cubbuiahnhgfpdeubldu.supabase.co", SBK = "sb_publishable_Sj8SNl5Zi0AwjxsIrNGNtQ_B--yHhYi";
  var ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", REACT = ["\ud83d\ude02", "\ud83d\udd25", "\ud83d\ude2e", "\ud83d\udc4f", "\u2764\ufe0f", "\ud83d\ude31"];
  var QUICK = ["\ud83d\ude02 LOL", "\ud83d\udd25 Let's go!", "\ud83d\ude2e No way", "\ud83d\udc4f Nice", "\ud83d\ude4c GG", "\ud83c\udf7f Good one"];
  var sid = "s" + Math.random().toString(36).slice(2, 10), P = null, cli = null, libP = null, panel = null, ov = null;
  var sendLog = [], rxLog = {}, kicked = {};

  function C() { return W.CABLE; }
  function lib() {
    if (W.supabase && W.supabase.createClient) return Promise.resolve();
    if (libP) return libP;
    libP = new Promise(function (res, rej) { var s = D.createElement("script"); s.src = "supabase.min.js?v=1"; s.onload = function () { libP = null; W.supabase && W.supabase.createClient ? res() : rej(); }; s.onerror = function () { libP = null; rej(); }; D.head.appendChild(s); });
    return libP;
  }
  function code() { var s = ""; for (var i = 0; i < 6; i++) s += ALPHA.charAt(Math.floor(Math.random() * ALPHA.length)); return s; }
  function normCode(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6); }
  function link(c) { return location.origin + location.pathname.replace(/index\.html$/, "") + "?party=" + c; }
  function clean(s, n) { return String(s || "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n); }
  function defName() { var p = W.CABLE_PROFILES && W.CABLE_PROFILES.cur(); return clean(CX.read("cable_party_name", "") || CX.read("cable_perks_name", "") || (p && p.name !== "Main" ? p.name : "") || "", 20); }
  function chNow() { var c = C(); return c && c.CH[c.S.ch]; }

  /* ---------- connection ---------- */
  function connect(c, host, name) {
    leave(true);
    P = { code: c, host: host, nm: name, chan: null, ready: false, people: {}, msgs: [], hostSid: host ? sid : null, lastSt: 0, joinedAt: Date.now() };
    try { sessionStorage.setItem("cable_party", JSON.stringify({ code: c, host: host, nm: name })); } catch (e) {}
    CX.write("cable_party_name", name);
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
        }
      });
    }).catch(function () { CX.toast("Couldn't connect to the party. Check your connection.", 3500); leave(true); });
  }
  function send(m) { if (!P || !P.chan || !P.ready) return false; m.s = sid; m.nm = P.nm; m.t = Date.now(); try { P.chan.send({ type: "broadcast", event: "m", payload: m }); } catch (e) { return false; } return true; }
  function sendState() {
    if (!P || !P.host) return; var c = chNow(); if (!c) return;
    P.lastSt = Date.now(); send({ k: "st", ch: c.id, n: c.n, nmch: c.name });
  }
  function okRate(s, kind) { // receiver-side flood guard
    var now = Date.now(), L = rxLog[s + kind] = (rxLog[s + kind] || []).filter(function (t) { return now - t < (kind === "r" ? 3000 : 20000); });
    if (L.length >= (kind === "r" ? 6 : 10)) return false; L.push(now); return true;
  }
  function rx(m) {
    if (!P || !m || !m.s || kicked[m.s]) return;
    if (m.k === "st") { if (P.host) return; P.hostSid = m.s; follow(m); return; }
    if (m.k === "hi") { if (P.host) sendState(); return; }
    if (m.k === "end") { if (!P.host) { sys("The host ended the party."); CX.toast("The watch party ended.", 3500); leave(true); } return; }
    if (m.k === "kick") { if (m.s !== P.hostSid) return; if (m.who === sid) { CX.toast("The host removed you from the party.", 3500); leave(true); } else kicked[m.who] = 1; return; }
    if (m.k === "c") { if (!okRate(m.s, "c")) return; var tx = clean(m.tx, 200); if (!tx || /https?:\/\/|www\./i.test(tx)) return; msg(clean(m.nm, 20) || "Guest", tx, m.s === P.hostSid); return; }
    if (m.k === "r") { if (!okRate(m.s, "r")) return; if (REACT.indexOf(m.e) >= 0) float(m.e); }
  }
  function follow(m) {
    var c = C(); if (!c || !c.CH) return;
    var tgt = null; for (var i = 0; i < c.CH.length; i++) if (c.CH[i].id === m.ch) { tgt = c.CH[i]; break; }
    P.hostCh = m.ch; paint();
    if (!tgt) return;
    if (!c.S.started) return;
    if (c.CH[c.S.ch] && c.CH[c.S.ch].id === m.ch && !c.S.vod) return;
    if (W.CABLE_TS && W.CABLE_TS.active()) W.CABLE_TS.close(true);
    try { c.tune(tgt.idx); c.goLive(); } catch (e) {}
    CX.toast("\ud83c\udf89 Party: now on " + tgt.n + " " + tgt.name, 2500);
  }
  function leave(silent) {
    if (!P) return; var p = P; P = null;
    try { if (p.host && !silent) p.chan && p.chan.send({ type: "broadcast", event: "m", payload: { k: "end", s: sid, t: Date.now() } }); } catch (e) {}
    try { if (p.chan) { p.chan.untrack && p.chan.untrack(); cli.removeChannel(p.chan); } } catch (e) {}
    try { sessionStorage.removeItem("cable_party"); } catch (e) {}
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov); ov = null;
    if (panel) { panel.close(); panel = null; }
  }

  /* ---------- chat / reactions ---------- */
  function rateOK() {
    var now = Date.now(); sendLog = sendLog.filter(function (t) { return now - t < 20000; });
    if (sendLog.length && now - sendLog[sendLog.length - 1] < 1500) return "Slow down a little.";
    if (sendLog.length >= 8) return "That's a lot of messages \u2013 wait a few seconds.";
    sendLog.push(now); return "";
  }
  function say(tx) {
    if (!P) return; tx = clean(tx, 200); if (!tx) return;
    if (/https?:\/\/|www\./i.test(tx)) return CX.toast("Links can't be shared in party chat.");
    var r = rateOK(); if (r) return CX.toast(r);
    if (send({ k: "c", tx: tx })) msg(P.nm + " (you)", tx, P.host);
  }
  var reactLog = [];
  function react(e) {
    if (!P) return; var now = Date.now(); reactLog = reactLog.filter(function (t) { return now - t < 3000; });
    if (reactLog.length >= 5) return; reactLog.push(now);
    send({ k: "r", e: e }); float(e);
  }
  function sys(tx) { msg("", tx, false, true); }
  function msg(nm, tx, host, isSys) {
    if (!P) return;
    P.msgs.push({ nm: nm, tx: tx, host: host, sys: isSys, t: Date.now() }); if (P.msgs.length > 60) P.msgs.shift();
    var f = ov && ov.querySelector(".pt-feed"); if (f) {
      var d = D.createElement("div"); d.className = "pt-m" + (isSys ? " sys" : "");
      d.innerHTML = (nm ? '<b' + (host ? ' class="h"' : "") + ">" + CX.esc(nm) + "</b> " : "") + CX.esc(tx);
      f.appendChild(d); while (f.childNodes.length > 6) f.removeChild(f.firstChild);
      setTimeout(function () { d.classList.add("old"); }, 12000);
    }
    if (panel) paintPanel(true);
  }
  function float(e) {
    if (!ov) return; var l = ov.querySelector(".pt-fx"), s = D.createElement("span");
    s.textContent = e; s.style.left = (10 + Math.random() * 70) + "%"; s.style.animationDuration = (2.4 + Math.random()) + "s";
    l.appendChild(s); setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 3800);
  }

  /* ---------- on-video overlay (passive; phones/computers can tap it) ---------- */
  function overlay() {
    if (ov) return;
    ov = D.createElement("div"); ov.id = "cx-party";
    ov.innerHTML = '<div class="pt-fx"></div><div class="pt-feed" aria-live="polite"></div><button type="button" class="pt-pill"></button>';
    ov.querySelector(".pt-pill").addEventListener("click", function () { open(); });
    D.body.appendChild(ov); paint();
  }
  function paint() {
    if (!ov || !P) return;
    var n = Object.keys(P.people).length || 1;
    ov.querySelector(".pt-pill").textContent = "\ud83c\udf89 Party " + P.code + " \u00b7 " + n + " watching";
    if (panel) paintPanel(true);
  }

  /* ---------- party panel (works with the D-pad) ---------- */
  function qrLib(cb) { if (W.qrcode) return cb(); var s = D.createElement("script"); s.src = "qrcode.js?v=1"; s.onload = cb; s.onerror = function () {}; D.head.appendChild(s); }
  function open() {
    if (panel && panel.m.open) return;
    var m = CX.modal({ cls: "cx-wide pt-panel", label: "Watch Party", onClose: function () { panel = null; } });
    panel = { m: m };
    if (!P) startView(m); else paintPanel();
    m.box.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-p]"); if (!b) return; var a = b.dataset.p;
      if (a === "x") return m.close();
      if (a === "start") {
        if (!CX.perk()) return CX.nag("Starting a Watch Party");
        var nm = clean((m.box.querySelector("#pt-nm") || {}).value || defName(), 20); if (!nm) return CX.toast("Add your name first.");
        connect(code(), true, nm); return paintPanel();
      }
      if (a === "join") {
        var cd = normCode((m.box.querySelector("#pt-code") || {}).value), nm2 = clean((m.box.querySelector("#pt-nm") || {}).value || defName(), 20);
        if (cd.length !== 6) return CX.toast("Party codes are 6 letters and numbers.");
        if (!nm2) return CX.toast("Add your name first.");
        connect(cd, false, nm2); startIfNeeded(); return paintPanel();
      }
      if (a === "send") { var i = m.box.querySelector("#pt-in"); if (i) { say(i.value); i.value = ""; } return; }
      if (a === "q") return say(b.dataset.v);
      if (a === "r") return react(b.dataset.v);
      if (a === "share") return share();
      if (a === "kick") { if (P && P.host && send({ k: "kick", who: b.dataset.v })) { kicked[b.dataset.v] = 1; delete P.people[b.dataset.v]; sys("Removed a guest."); } return; }
      if (a === "leave") { var wasHost = P && P.host; leave(false); m.close(); CX.toast(wasHost ? "Party ended" : "You left the party"); }
    });
    m.box.addEventListener("keydown", function (ev) { if (ev.target.id === "pt-in" && (ev.key === "Enter" || ev.keyCode === 13)) { ev.preventDefault(); ev.stopPropagation(); say(ev.target.value); ev.target.value = ""; } });
  }
  function startView(m, codeIn) {
    var tv = CX.isTV(), nm = defName();
    m.render('<button type="button" class="cx-x cx-f" data-p="x" aria-label="Close">\u2715</button><div class="cx-h">\ud83c\udf89 Watch Party</div>' +
      '<div class="cx-sub">Watch together from different places, with live chat and reactions. Starting one is a Cable+ feature; joining is free.</div>' +
      '<span class="cx-lbl">Your name</span><input class="cx-in cx-f" id="pt-nm" maxlength="20" placeholder="Name shown in chat" value="' + CX.esc(nm) + '">' +
      '<div class="cx-row"><button type="button" class="cx-f cx-b pri' + (codeIn ? "" : " cx-auto") + '" data-p="start">' + (CX.perk() ? "" : "\ud83d\udd12 ") + "Start a party on " + CX.esc((chNow() || {}).name || "this channel") + "</button></div>" +
      '<span class="cx-lbl">Join a friend\u2019s party</span><div class="cx-row" style="flex-wrap:nowrap"><input class="cx-in cx-f" id="pt-code" maxlength="6" placeholder="6-letter code" autocapitalize="characters" value="' + CX.esc(codeIn || "") + '" style="text-transform:uppercase;letter-spacing:.2em">' +
      '<button type="button" class="cx-f cx-b' + (codeIn ? " cx-auto" : "") + '" data-p="join">Join</button></div>' +
      (tv ? '<div class="cx-sub" style="margin-top:.6rem">On a TV remote: open the link from your phone instead, or type the code with the on-screen keyboard.</div>' : ""));
  }
  function paintPanel(soft) {
    if (!panel || !P) return; var m = panel.m;
    if (soft && m.box.querySelector(".pt-chat")) { // refresh only the live parts so typing/focus survive
      m.box.querySelector(".pt-chat").innerHTML = chatHTML(); m.box.querySelector(".pt-ppl").innerHTML = pplHTML();
      var hc = m.box.querySelector(".pt-hostch"); if (hc) hc.textContent = hostChTxt();
      var cl = m.box.querySelector(".pt-chat"); cl.scrollTop = cl.scrollHeight; return;
    }
    var h = '<button type="button" class="cx-x cx-f" data-p="x" aria-label="Close">\u2715</button><div class="cx-h">\ud83c\udf89 Watch Party \u00b7 <span class="pt-code">' + P.code + "</span></div>";
    h += '<div class="cx-sub pt-hostch">' + CX.esc(hostChTxt()) + "</div>";
    if (P.host) h += '<div class="pt-share"><div class="pt-qr"></div><div><div>Friends join at</div><div class="pt-link">' + CX.esc(link(P.code)) + '</div><div>or open Cable \u203a Watch Party and enter <b>' + P.code + "</b>.</div>" + (CX.isTV() ? "" : '<button type="button" class="cx-f cx-b" data-p="share">\ud83d\udd17 Share link</button>') + "</div></div>";
    h += '<div class="pt-cols"><div class="pt-chat">' + chatHTML() + '</div><div class="pt-ppl">' + pplHTML() + "</div></div>";
    h += '<div class="cx-row pt-react">' + REACT.map(function (e) { return '<button type="button" class="cx-f cx-b" data-p="r" data-v="' + e + '">' + e + "</button>"; }).join("") + "</div>";
    if (!CX.isTV()) h += '<div class="cx-row" style="flex-wrap:nowrap"><input class="cx-in cx-f" id="pt-in" maxlength="200" placeholder="Say something\u2026" autocomplete="off"><button type="button" class="cx-f cx-b pri" data-p="send">Send</button></div>';
    h += '<div class="cx-row">' + QUICK.map(function (q) { return '<button type="button" class="cx-f cx-b" data-p="q" data-v="' + CX.esc(q) + '">' + CX.esc(q) + "</button>"; }).join("") + "</div>";
    h += '<div class="cx-row"><button type="button" class="cx-f cx-b warn" data-p="leave">' + (P.host ? "End party" : "Leave party") + "</button></div>";
    m.render(h, CX.isTV() ? '[data-p="r"]' : "#pt-in");
    var cl = m.box.querySelector(".pt-chat"); cl.scrollTop = cl.scrollHeight;
    if (P.host) { var url = link(P.code); qrLib(function () { try { var q = W.qrcode(0, "M"); q.addData(url); q.make(); var el = m.box.querySelector(".pt-qr"); if (el) el.innerHTML = q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }); } catch (e) {} }); }
  }
  function hostChTxt() {
    if (!P) return ""; var c = chNow();
    if (P.host) return "You're the host. Everyone follows your channel: " + (c ? c.n + " " + c.name : "") + ".";
    if (!P.ready) return "Connecting\u2026";
    var hc = null, C0 = C(); if (P.hostCh && C0) for (var i = 0; i < C0.CH.length; i++) if (C0.CH[i].id === P.hostCh) hc = C0.CH[i];
    return hc ? "Watching with the host on " + hc.n + " " + hc.name + "." : "Waiting for the host\u2026";
  }
  function chatHTML() { return P.msgs.length ? P.msgs.slice(-30).map(function (x) { return '<div class="pt-m' + (x.sys ? " sys" : "") + '">' + (x.nm ? "<b" + (x.host ? ' class="h"' : "") + ">" + CX.esc(x.nm) + "</b> " : "") + CX.esc(x.tx) + "</div>"; }).join("") : '<div class="pt-m sys">No messages yet. Say hi!</div>'; }
  function pplHTML() {
    var ks = Object.keys(P.people); if (!ks.length) return '<div class="pt-m sys">Just you so far.</div>';
    return "<b>" + ks.length + " watching</b>" + ks.map(function (k) { var p = P.people[k]; return '<div class="pt-p">' + (p.host ? "\u2b50 " : "") + CX.esc(p.nm || "Guest") + (k === sid ? " (you)" : "") + (P.host && k !== sid ? ' <button type="button" class="cx-f pt-kick" data-p="kick" data-v="' + k + '" aria-label="Remove ' + CX.esc(p.nm) + '">\u2715</button>' : "") + "</div>"; }).join("");
  }
  function share() {
    var url = link(P.code), txt = "Join my Cable watch party \u2013 code " + P.code;
    if (navigator.share) { navigator.share({ title: "Cable Watch Party", text: txt, url: url }).catch(function () {}); return; }
    try { navigator.clipboard.writeText(url).then(function () { CX.toast("Link copied"); }); } catch (e) { CX.toast(url, 6000); }
  }
  function startIfNeeded() { var c = C(); try { if (c && c.S && !c.S.started) c.key("ok"); } catch (e) {} }

  // host: re-announce on channel change + every 5 s
  setInterval(function () {
    if (!P || !P.host || !P.ready) return; var c = chNow();
    if (!c) return; if (c.id !== P.sentCh || Date.now() - P.lastSt > 5000) { P.sentCh = c.id; sendState(); if (panel) paintPanel(true); }
  }, 1000);
  // host lost Cable+: end the party
  setInterval(function () { if (P && P.host && !CX.perk()) { sys("Your Cable+ membership ended, so the party ended."); leave(false); } }, 15000);

  CX.remote("party", "Watch Party", "\ud83c\udf89", open);
  // link: ?party=CODE (or a party in this tab before a reload)
  function boot() {
    var m = /[?&]party=([A-Za-z0-9]{6})/.exec(location.search), saved = null;
    try { saved = JSON.parse(sessionStorage.getItem("cable_party") || "null"); } catch (e) {}
    if (saved && saved.code && saved.nm) { connect(saved.code, !!saved.host && CX.perk(), saved.nm); return; }
    if (m) { open(); startView(panel.m, normCode(m[1])); }
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", function () { setTimeout(boot, 300); }); else setTimeout(boot, 300);

  W.CABLE_PARTY = { open: open, leave: leave, state: function () { return P; }, say: say, react: react, _sid: function () { return sid; } };
})(window, document);
