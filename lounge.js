/* Cable+: Cable+ Lounge (2026-12-19, Chase). A live chat + emoji reactions bar for what's on, one room per Cable channel.
   Specials are highlighted: while one airs (Euphoria on HBO Sundays 9 PM ET, SmackDown on MyNetworkTV / UPN,
   Chase's Channel specials, countdown events, premieres...) a "Cable+ Lounge · LIVE SPECIAL" chip shows on the
   player for a few seconds after tuning in. The Lounge opens on ANY channel from the remote menu (Lounge) or the Cable+
   screen, and it follows you when you change channels.
   Only Cable+ members can post (chat, quick phrases, reactions). Everyone else can read along, with a join prompt that goes
   to the Cable+ join screen. Kids profiles don't see the Lounge.
   The number of people in the room shows big in the Lounge and on the on-video pill.
   Moderation is the same as Watch Party (party.js): a name is required (1-20 chars), messages max 200 chars, plain text, no
   links; senders are rate-limited (1 message / 1.5 s, 8 per 20 s; 5 reactions / 3 s) and every receiver drops anyone above
   that (10 messages / 20 s, 6 reactions / 3 s). There is no host, so anyone can Mute a person for themselves.
   Members' posts carry pm:1 and receivers drop posts without it (honor system, like every Cable+ lock on a static site).
   Transport: Supabase Realtime broadcast + presence on the shared project with the publishable key (same as party.js),
   channel "cable-lounge-<channel id>". A screen only connects after the viewer opens the Lounge (never automatically), and it
   disconnects when they leave, go to On Demand, or the page is hidden for 2 minutes. Nothing is stored server-side.
   Exposes window.CABLE_LOUNGE { open, leave, state, special }. special() is also used by badges.js (Front Row). ES5. */
(function (W, D) {
  "use strict";
  var CX = W.CX; if (!CX || W.CABLE_LOUNGE) return;
  var SB = "https://cubbuiahnhgfpdeubldu.supabase.co", SBK = "sb_publishable_Sj8SNl5Zi0AwjxsIrNGNtQ_B--yHhYi";
  var REACT = ["\ud83d\ude02", "\ud83d\udd25", "\ud83d\ude2e", "\ud83d\udc4f", "\u2764\ufe0f", "\ud83d\ude31"];
  var QUICK = ["\ud83d\ude02 LOL", "\ud83d\udd25 Let's go!", "\ud83d\ude2e No way", "\ud83d\udc4f Nice", "\ud83d\ude31 OMG", "\ud83c\udf7f Good one"];
  var RX = /\b(premiere|special|euphoria|smackdown|finale|members-first|live event|movie night)\b/i;
  var sid = "l" + Math.random().toString(36).slice(2, 10), L = null, cli = null, libP = null, panel = null, ov = null, chip = null;
  var sendLog = [], reactLog = [], rxLog = {}, muted = {}, hiddenAt = 0;

  function C() { return W.CABLE; }
  function lib() {
    if (W.supabase && W.supabase.createClient) return Promise.resolve();
    if (libP) return libP;
    libP = new Promise(function (res, rej) { var s = D.createElement("script"); s.src = "supabase.min.js?v=1"; s.onload = function () { libP = null; W.supabase && W.supabase.createClient ? res() : rej(); }; s.onerror = function () { libP = null; rej(); }; D.head.appendChild(s); });
    return libP;
  }
  function clean(s, n) { return String(s || "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n); }
  function hasLink(s) { return /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|gg|tv|ly|me|co)\b/i.test(s); }
  function defName() { var p = W.CABLE_PROFILES && W.CABLE_PROFILES.cur(); return clean(CX.read("cable_party_name", "") || CX.read("cable_perks_name", "") || (p && p.name !== "Main" ? p.name : "") || "", 20); }
  function kids() { return !!(W.CABLE_KIDS && W.CABLE_KIDS.on && W.CABLE_KIDS.on()); }
  function nowS() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1e3; }
  function chNow() { var c = C(); if (!c || !c.S || !c.S.started || c.S.vod) return null; return c.CH[c.S.ch] || null; }
  function myBadge() { var B = W.CABLE_BADGES; var t = B && B.top ? B.top(1) : []; return t[0] || ""; }
  function badgeIc(id) { var B = W.CABLE_BADGES; return B && B.BY && B.BY[id] ? B.BY[id][1] + " " : ""; }

  /* ---------- what counts as a special ---------- */

  // {key, title} when a special is airing on channel ch at unix time T, else null
  function special(ch, T) {
    if (!ch) return null; var c = C(), i;
    var o = null; try { o = c && c.Q ? c.Q(ch, T) : null; } catch (e) {}
    if (o && !o.slate && (o.countdown_from || o.cd_label || o.spbug || o.early || o.mfp || o.mf || RX.test(String(o.title || "") + " " + String(o.ep || ""))))
      return { key: ch.id + ":" + o.start, title: String(o.title || "").split(" | ")[0] };
    var r = null; try { r = W.__cableProgAt ? W.__cableProgAt(ch.id, T) : null; } catch (e) {}
    if (r && r.t && RX.test(r.t)) return { key: ch.id + ":" + (r.start || Math.floor(T / 3600)), title: String(r.t).split(" - ")[0] };
    return null;
  }

  /* ---------- connection ---------- */
  function connect(ch) {
    leave(true);
    if (!ch) return;
    var nm = defName() || (CX.perk() ? "Member" : "Viewer");
    L = { ch: ch.id, chn: ch.n + " " + ch.name, nm: nm, chan: null, ready: false, people: {}, msgs: [] };
    overlay();
    return lib().then(function () {
      if (!L || L.ch !== ch.id) return;
      if (!cli) cli = W.supabase.createClient(SB, SBK, { auth: { persistSession: false, autoRefreshToken: false } });
      var chan = L.chan = cli.channel("cable-lounge-" + ch.id, { config: { presence: { key: sid }, broadcast: { self: false } } });
      chan.on("broadcast", { event: "m" }, function (x) { rx(x.payload || {}); });
      chan.on("presence", { event: "sync" }, function () {
        if (!L || L.chan !== chan) return; var st = chan.presenceState(), ppl = {};
        Object.keys(st).forEach(function (k) { var m = st[k] && st[k][0]; if (m) ppl[k] = { nm: clean(m.nm, 20), pm: !!m.pm, b: clean(m.b, 20) }; });
        L.people = ppl; paint();
      });
      chan.subscribe(function (s) {
        if (!L || L.chan !== chan) return;
        if (s === "SUBSCRIBED") { L.ready = true; track(); sys("You're in the " + ch.name + " Lounge."); }
      });
    }).catch(function () { CX.toast("Couldn't open the Cable+ Lounge. Check your connection.", 3500); leave(true); });
  }
  function track() { if (L && L.chan && L.ready) try { L.chan.track({ nm: L.nm, pm: CX.perk() ? 1 : 0, b: myBadge() }); } catch (e) {} }
  function playOwns(k) { try { if (W.CABLE_PLAY && W.CABLE_PLAY.owns) return W.CABLE_PLAY.owns(k); var e = JSON.parse(localStorage.getItem("cable_play_ent") || "null"), s = JSON.parse(localStorage.getItem("hvplus_session") || "null"), u = e && e.unlocks && e.unlocks[k]; if (!u || !s || !s.user || String(s.user.id).toLowerCase() !== e.uid) return false; return typeof u !== "object" || !u.until || u.until > Date.now(); } catch (x) { return false; } } // Points Shop unlocks (play.js)
  var NC = ["#ff5a5f", "#ffb400", "#3ddc84", "#4fc3f7", "#b388ff", "#ff80ab", "#ffd54f", "#80cbc4"]; // Points Shop name colors (points.js COLORS)
  function myColor() { try { var P = W.CABLE_PLAY, c = P && P.me && P.me() && P.me().unlocks ? P.me().unlocks.namecolor : null; if (!c) { var e = JSON.parse(localStorage.getItem("cable_play_ent") || "null"); c = playOwns("namecolor") && e && e.unlocks ? e.unlocks.namecolor : null; } return NC.indexOf(c) >= 0 ? c : ""; } catch (x) { return ""; } }
  function ncStyle(c) { return NC.indexOf(c) >= 0 ? ' style="color:' + c + '"' : ""; }
  function send(m) { if (!L || !L.chan || !L.ready) return false; m.s = sid; m.nm = L.nm; m.t = Date.now(); m.pm = 1; m.b = myBadge(); var nc = myColor(); if (nc) m.nc = nc; try { L.chan.send({ type: "broadcast", event: "m", payload: m }); } catch (e) { return false; } return true; }
  function okRate(s, kind) {
    var now = Date.now(), Q = rxLog[s + kind] = (rxLog[s + kind] || []).filter(function (t) { return now - t < (kind === "r" ? 3000 : 20000); });
    if (Q.length >= (kind === "r" ? 6 : 10)) return false; Q.push(now); return true;
  }
  function rx(m) {
    if (!L || !m || !m.s || muted[m.s] || m.pm !== 1) return;
    var B = W.CABLE_BADGES, b = B && B.BY && B.BY[m.b] ? m.b : "";
    if (m.k === "c") { if (!okRate(m.s, "c")) return; var tx = clean(m.tx, 200); if (!tx || hasLink(tx)) return; msg(clean(m.nm, 20) || "Member", tx, b, m.s, false, m.nc); return; }
    if (m.k === "r") { if (!okRate(m.s, "r")) return; if (REACT.indexOf(m.e) >= 0) float(m.e); }
  }
  function leave(silent) {
    if (!L) return; var p = L; L = null;
    try { if (p.chan) { p.chan.untrack && p.chan.untrack(); cli.removeChannel(p.chan); } } catch (e) {}
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov); ov = null;
    if (panel && !silent) { panel.close(); panel = null; }
  }

  /* ---------- chat / reactions (same limits as party.js) ---------- */
  function rateOK() {
    var now = Date.now(); sendLog = sendLog.filter(function (t) { return now - t < 20000; });
    if (sendLog.length && now - sendLog[sendLog.length - 1] < 1500) return "Slow down a little.";
    if (sendLog.length >= 8) return "That's a lot of messages \u2013 wait a few seconds.";
    sendLog.push(now); return "";
  }
  function say(tx) {
    if (!L) return; if (!CX.perk()) return CX.nag("Posting in the Cable+ Lounge");
    tx = clean(tx, 200); if (!tx) return;
    if (hasLink(tx)) return CX.toast("Links can't be shared in the Lounge.");
    var r = rateOK(); if (r) return CX.toast(r);
    if (send({ k: "c", tx: tx })) { msg(L.nm + " (you)", tx, myBadge(), sid, false, myColor()); try { W.CABLE_BADGES && W.CABLE_BADGES.note("lounge"); } catch (e) {} }
  }
  function react(e) {
    if (!L) return; if (!CX.perk()) return CX.nag("Reacting in the Cable+ Lounge");
    var now = Date.now(); reactLog = reactLog.filter(function (t) { return now - t < 3000; });
    if (reactLog.length >= 5) return; reactLog.push(now);
    send({ k: "r", e: e }); float(e);
  }
  function sys(tx) { msg("", tx, "", "", true); }
  function msg(nm, tx, b, s, isSys, nc) {
    if (!L) return;
    L.msgs.push({ nm: nm, tx: tx, b: b, s: s, sys: isSys, nc: nc }); if (L.msgs.length > 80) L.msgs.shift();
    var f = ov && ov.querySelector(".lg-feed"); if (f && !(panel && panel.m.open)) {
      var d = D.createElement("div"); d.className = "pt-m" + (isSys ? " sys" : "");
      d.innerHTML = (nm ? "<b" + ncStyle(nc) + ">" + badgeIc(b) + CX.esc(nm) + "</b> " : "") + CX.esc(tx);
      f.appendChild(d); while (f.childNodes.length > 5) f.removeChild(f.firstChild);
      setTimeout(function () { d.classList.add("old"); }, 10000);
    }
    if (panel) paintPanel(true);
  }
  function float(e) {
    var host = (panel && panel.m.open && panel.m.box.querySelector(".lg-fx")) || (ov && ov.querySelector(".lg-fx")); if (!host) return;
    if (D.documentElement.classList.contains("lite") && host.childNodes.length > 6) return;
    var s = D.createElement("span"); s.textContent = e; s.style.left = (10 + Math.random() * 70) + "%"; s.style.animationDuration = (2.4 + Math.random()) + "s";
    host.appendChild(s); setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 3800);
  }
  function count() { return L ? Math.max(1, Object.keys(L.people).length) : 0; }

  /* ---------- on-video overlay while connected ---------- */
  function overlay() {
    if (ov) return;
    ov = D.createElement("div"); ov.id = "cx-lounge";
    ov.innerHTML = '<div class="lg-fx"></div><div class="lg-feed" aria-live="polite"></div><button type="button" class="lg-pill"></button>';
    ov.querySelector(".lg-pill").addEventListener("click", function () { open(); });
    D.body.appendChild(ov); paint();
  }
  function paint() {
    if (ov && L) ov.querySelector(".lg-pill").innerHTML = "\ud83d\udcac Lounge \u00b7 <b>" + count() + "</b> here";
    if (panel) paintPanel(true);
  }

  /* ---------- "special is airing" chip (no connection until opened) ---------- */
  var chipKey = "", chipT = 0;
  function chipTick() {
    if (kids() || L) { hideChip(); return; }
    var ch = chNow(), sp = ch ? special(ch, nowS()) : null, k = sp ? ch.id + "|" + sp.key : "";
    if (k === chipKey) return; chipKey = k; hideChip();
    if (!sp) return;
    chip = D.createElement("button"); chip.type = "button"; chip.id = "cx-lgchip";
    chip.innerHTML = '<span class="lg-live">LIVE SPECIAL</span> \ud83d\udcac Cable+ Lounge' + (CX.isTV() ? '<small>Menu \u203a Lounge</small>' : '<small>' + CX.esc(sp.title).slice(0, 48) + '</small>');
    chip.addEventListener("click", function () { hideChip(); open(); });
    D.body.appendChild(chip); clearTimeout(chipT); chipT = setTimeout(hideChip, 9000);
  }
  function hideChip() { if (chip && chip.parentNode) chip.parentNode.removeChild(chip); chip = null; }

  /* ---------- Lounge panel (works with the D-pad) ---------- */
  function open() {
    if (kids()) return CX.toast("The Cable+ Lounge isn't available on Kids profiles.");
    var ch = chNow(); if (!ch && !L) return CX.toast("Tune to a channel to open its Cable+ Lounge.");
    if (ch && (!L || L.ch !== ch.id)) connect(ch);
    if (panel && panel.m.open) return paintPanel();
    var m = CX.modal({ cls: "cx-wide lg-panel", label: "Cable+ Lounge", onClose: function () { panel = null; } });
    panel = { m: m }; paintPanel();
    m.box.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-l]"); if (!b) return; var a = b.dataset.l;
      if (a === "x") return m.close();
      if (a === "send") { var i = m.box.querySelector("#lg-in"); if (i) { say(i.value); i.value = ""; } return; }
      if (a === "q") return say(b.dataset.v);
      if (a === "r") return react(b.dataset.v);
      if (a === "nm") { var n = clean((m.box.querySelector("#lg-nm") || {}).value, 20); if (!n) return CX.toast("Add your name first."); CX.write("cable_party_name", n); if (L) { L.nm = n; track(); } return paintPanel(); }
      if (a === "mute") { muted[b.dataset.v] = 1; if (L) delete L.people[b.dataset.v]; sys("Muted. You won't see their messages."); return paintPanel(true); }
      if (a === "join") { m.close(); var P = W.CABLE_PERKS; if (P) P.open("join"); else CX.nag("The Cable+ Lounge"); return; }
      if (a === "code") { m.close(); var P2 = W.CABLE_PERKS; if (P2) P2.open("unlock"); return; }
      if (a === "leave") { leave(false); m.close(); CX.toast("You left the Lounge"); }
    });
    m.box.addEventListener("keydown", function (ev) { if (ev.target.id === "lg-in" && (ev.key === "Enter" || ev.keyCode === 13)) { ev.preventDefault(); ev.stopPropagation(); say(ev.target.value); ev.target.value = ""; } });
  }
  function headTxt() {
    if (!L) return ""; var c = C(), ch = null; if (c) for (var i = 0; i < c.CH.length; i++) if (c.CH[i].id === L.ch) ch = c.CH[i];
    var sp = ch ? special(ch, nowS()) : null;
    return { sp: sp, ch: L.chn };
  }
  function paintPanel(soft) {
    if (!panel || !L) return; var m = panel.m, mem = CX.perk();
    if (soft && m.box.querySelector(".lg-chat")) {
      m.box.querySelector(".lg-chat").innerHTML = chatHTML(); m.box.querySelector(".lg-ppl").innerHTML = pplHTML();
      var cn = m.box.querySelector(".lg-count b"); if (cn) cn.textContent = count();
      var cl = m.box.querySelector(".lg-chat"); cl.scrollTop = cl.scrollHeight; return;
    }
    var hd = headTxt();
    var h = '<button type="button" class="cx-x cx-f" data-l="x" aria-label="Close">\u2715</button>' +
      '<div class="lg-hd"><div><div class="cx-h">\ud83d\udcac Cable+ Lounge</div><div class="cx-sub">' + (hd.sp ? '<span class="lg-live">LIVE SPECIAL</span> ' + CX.esc(hd.sp.title) + " \u00b7 " : "") + CX.esc(hd.ch) + '</div></div>' +
      '<div class="lg-count"><b>' + count() + '</b><span>in the lounge</span></div></div>' +
      '<div class="lg-fx"></div>' +
      '<div class="pt-cols"><div class="pt-chat lg-chat">' + chatHTML() + '</div><div class="pt-ppl lg-ppl">' + pplHTML() + "</div></div>";
    if (mem) {
      if (!defName() && !CX.isTV()) h += '<div class="cx-row" style="flex-wrap:nowrap"><input class="cx-in cx-f" id="lg-nm" maxlength="20" placeholder="Your name in the Lounge"><button type="button" class="cx-f cx-b" data-l="nm">Save</button></div>';
      h += '<div class="cx-row pt-react">' + REACT.map(function (e) { return '<button type="button" class="cx-f cx-b" data-l="r" data-v="' + e + '">' + e + "</button>"; }).join("") + "</div>";
      if (!CX.isTV()) h += '<div class="cx-row" style="flex-wrap:nowrap"><input class="cx-in cx-f" id="lg-in" maxlength="200" placeholder="Say something\u2026" autocomplete="off"><button type="button" class="cx-f cx-b pri" data-l="send">Send</button></div>';
      h += '<div class="cx-row">' + QUICK.map(function (q) { return '<button type="button" class="cx-f cx-b" data-l="q" data-v="' + CX.esc(q) + '">' + CX.esc(q) + "</button>"; }).join("") + "</div>";
    } else {
      h += '<div class="lg-join"><b>\ud83d\udd12 Read-only</b> Only Cable+ members can chat and react in the Lounge.' +
        '<div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-l="join">\ud83d\udcb3 Join Cable+</button><button type="button" class="cx-f cx-b" data-l="code">\ud83d\udd11 I have a code</button></div></div>';
    }
    h += '<div class="cx-row"><button type="button" class="cx-f cx-b warn" data-l="leave">Leave the Lounge</button></div>';
    m.render(h, mem ? (CX.isTV() ? '[data-l="r"]' : "#lg-in") : '[data-l="join"]');
    var cl = m.box.querySelector(".lg-chat"); cl.scrollTop = cl.scrollHeight;
  }
  function chatHTML() {
    var a = L.msgs.filter(function (x) { return !muted[x.s]; });
    return a.length ? a.slice(-40).map(function (x) { return '<div class="pt-m' + (x.sys ? " sys" : "") + '">' + (x.nm ? "<b" + ncStyle(x.nc) + ">" + badgeIc(x.b) + CX.esc(x.nm) + "</b> " : "") + CX.esc(x.tx) + "</div>"; }).join("") : '<div class="pt-m sys">' + (L.ready ? "It's quiet in here. Say hi!" : "Connecting\u2026") + "</div>";
  }
  function pplHTML() {
    var ks = Object.keys(L.people).filter(function (k) { return !muted[k]; }); if (!ks.length) return '<div class="pt-m sys">Just you so far.</div>';
    ks.sort(function (a, b) { return (L.people[b].pm ? 1 : 0) - (L.people[a].pm ? 1 : 0); });
    return "<b>" + ks.length + " here</b>" + ks.slice(0, 60).map(function (k) { var p = L.people[k];
      return '<div class="pt-p">' + (p.pm ? badgeIc(p.b) || "\u2b50 " : "") + CX.esc(p.nm || "Viewer") + (k === sid ? " (you)" : ' <button type="button" class="cx-f lg-mute" data-l="mute" data-v="' + k + '" aria-label="Mute ' + CX.esc(p.nm) + '">Mute</button>') + "</div>"; }).join("") +
      (ks.length > 60 ? '<div class="pt-m sys">+' + (ks.length - 60) + " more</div>" : "");
  }

  // follow channel changes; drop the connection when not watching a channel or hidden for 2 minutes
  setInterval(function () {
    try { chipTick(); } catch (e) {}
    if (!L) return;
    if (kids()) return leave(false);
    if (D.hidden) { if (!hiddenAt) hiddenAt = Date.now(); else if (Date.now() - hiddenAt > 120000) leave(false); return; } hiddenAt = 0;
    var ch = chNow();
    if (!ch) { var c = C(); if (c && c.S && c.S.vod) { leave(false); } return; }
    if (ch.id !== L.ch) { connect(ch); if (panel) paintPanel(); }
  }, 1500);
  // membership changed (code entered / expired): re-announce presence so the member star shows
  W.addEventListener("cable-perks", function () { track(); if (panel) paintPanel(); });

  var css = D.createElement("style");
  css.textContent = "#cx-lounge{position:fixed;inset:0;z-index:2147480001;pointer-events:none}"
    + ".lg-fx{position:absolute;right:0;bottom:0;width:min(320px,45vw);height:70vh;overflow:hidden;pointer-events:none}.lg-fx span{position:absolute;bottom:-3rem;font-size:2.4rem;animation:ptUp 3s ease-out forwards;filter:drop-shadow(0 2px 6px rgba(0,0,0,.5))}"
    + ".lg-panel .lg-fx{position:fixed;height:60vh}"
    + ".lg-feed{position:absolute;right:max(1rem,env(safe-area-inset-right,0px));bottom:4.6rem;width:min(380px,62vw);display:flex;flex-direction:column;gap:.3rem;align-items:flex-end}"
    + ".lg-feed .pt-m{background:rgba(0,0,0,.62);border-radius:12px;padding:.35em .7em;font-size:.95rem;line-height:1.3;transition:opacity 1s;max-width:100%;word-wrap:break-word}.lg-feed .pt-m.old{opacity:0}"
    + ".lg-pill{pointer-events:auto;position:absolute;right:max(1rem,env(safe-area-inset-right,0px));bottom:max(1rem,env(safe-area-inset-bottom,0px));background:rgba(92,60,220,.94);color:#fff;border:0;border-radius:999px;padding:.5em 1em;font:inherit;font-weight:700;font-size:.9rem;cursor:pointer}.lg-pill b{font-size:1.15em;color:#f5b841}"
    + "#cx-lgchip{position:fixed;z-index:2147480002;right:max(1rem,env(safe-area-inset-right,0px));top:max(4.2rem,env(safe-area-inset-top,0px));display:flex;flex-direction:column;align-items:flex-start;gap:.15rem;background:rgba(10,15,34,.92);border:1px solid #d4af5a;color:#fff;border-radius:14px;padding:.55em .9em;font:inherit;font-weight:800;font-size:.95rem;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.5);animation:lgIn .4s ease-out}"
    + "#cx-lgchip small{font-weight:400;color:#aab1c3;font-size:.78rem}@keyframes lgIn{from{transform:translateY(-12px);opacity:0}to{transform:none;opacity:1}}"
    + ".lg-live{display:inline-block;background:#e8173f;color:#fff;font-size:.66rem;font-weight:800;letter-spacing:.12em;border-radius:5px;padding:.15em .45em;vertical-align:.12em}"
    + ".lg-hd{display:flex;justify-content:space-between;align-items:center;gap:1rem;padding-right:2.4rem}.lg-count{display:flex;flex-direction:column;align-items:center;background:#0c0f17;border-radius:12px;padding:.4rem .9rem;flex:none}.lg-count b{font-size:2.2rem;line-height:1;color:#f5b841}.lg-count span{font-size:.75rem;color:#aab1c3}"
    + ".lg-join{background:#0c0f17;border:1px dashed #d4af5a;border-radius:12px;padding:.7rem;margin:.6rem 0;color:#cfd5e4}.lg-join b{color:#f5b841;margin-right:.35em}"
    + ".lg-mute{margin-left:auto;background:#2a3149;border:0;border-radius:8px;color:#cfd5e4;font-size:.72rem;padding:.2em .5em}"
    + "html.lite #cx-lgchip{animation:none}html.lite .lg-fx span{filter:none}html.tv .lg-feed{width:34vw}html.tv #cx-lgchip{font-size:1.1rem}";
  (D.head || D.documentElement).appendChild(css);

  CX.remote("lounge", "Lounge", "\ud83d\udcac", open);

  W.CABLE_LOUNGE = { open: open, leave: leave, special: special, state: function () { return L; }, say: say, react: react, _sid: function () { return sid; } };
})(window, document);
