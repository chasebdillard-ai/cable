/* Cable Perks Program (2026-12-12, Chase). $10 donation tier, unlocked with a code Chase hands out after proof of donation.
   Perks: member themes, 6-picture Multiview, Start Over, one Build-Your-Own 24/7 channel (ch 9999), voting, program requests,
   priority support, a free Cable Perks Exclusive T-Shirt, and the viewer's name / X username on the Donors tab.
   Codes: only cyrb53 hashes live in perks.json (public repo). scripts/perks_codes.py makes new codes. A code unlocks one device
   for 31 days from when it's entered. Static site = honor-system locking (a determined user could bypass it).
   Exposes window.CABLE_PERKS { on, nag, open, close, isOpen, addOwn, own }. Loaded BEFORE app.js (addOwn hooks the lineup). */
(function (W, D) {
  "use strict";
  if (W.CABLE_PERKS) return;
  var LS = "cable_perks", LS_OWN = "cable_perks_own", LS_VOTE = "cable_perks_votes", DAY = 864e5, TERM = 31 * DAY;
  var cfg = { codes: [], revoked: [], donors: [], polls: [], contact: {}, price: "$10", cashtag: "$cableOfficial", venmo: "@OfficialCable" };
  var st = read(LS) || {}, box = null, fi = 0, view = "home";

  function read(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function write(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(c) { return String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function cyrb53(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }
  function hashOf(code) { return cyrb53("cableperks:" + norm(code)); }
  function on() { return !!(st && st.h && st.until > Date.now()); }
  function daysLeft() { return on() ? Math.ceil((st.until - Date.now()) / DAY) : 0; }
  function toast(msg, ms) {
    var t = D.getElementById("toast"); if (!t) return;
    t.textContent = msg; t.hidden = false; clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, ms || 2800);
  }
  function isTV() { return D.documentElement.classList.contains("tv"); }

  // ---- config (perks.json) ----
  function loadCfg() {
    return fetch("perks.json?" + Math.floor(Date.now() / 6e4), { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j) return;
      for (var k in j) cfg[k] = j[k];
      if (st && st.h && (cfg.codes.indexOf(st.h) < 0 || cfg.revoked.indexOf(st.h) >= 0)) { st = {}; write(LS, null); }
      if (box) render();
    }).catch(function () {});
  }

  function unlock(code) {
    var h = hashOf(code);
    if (!norm(code)) return "Type your code first.";
    if (cfg.revoked.indexOf(h) >= 0) return "That code has been turned off.";
    if (cfg.codes.indexOf(h) < 0) return "That code didn't work. Check it and try again.";
    var keep = st && st.h === h && st.until > Date.now() ? st.until : Date.now() + TERM;
    st = { h: h, until: keep, at: Date.now() }; write(LS, st);
    try { W.dispatchEvent(new CustomEvent("cable-perks", { detail: { on: true } })); } catch (e) {}
    return "";
  }

  // ---- Build Your Own Channel ----
  function parseSrc(s) {
    s = String(s || "").trim(); var m;
    if (/\.m3u8(\?|$)/i.test(s) && /^https:\/\//i.test(s)) return { hls: [s] };
    if ((m = /[?&]list=([A-Za-z0-9_-]{10,})/.exec(s)) || (m = /^((?:PL|UU|OL|FL|LL)[A-Za-z0-9_-]{10,})$/.exec(s)))
      return { web: "https://www.youtube.com/embed/videoseries?list=" + m[1] + "&autoplay=1&loop=1" };
    if ((m = /(?:channel\/)?(UC[A-Za-z0-9_-]{22})/.exec(s)))
      return { web: "https://www.youtube.com/embed/videoseries?list=UU" + m[1].slice(2) + "&autoplay=1&loop=1" };
    return null;
  }
  function own() { return read(LS_OWN); }
  function addOwn(list) {
    try {
      var o = own(); if (!on() || !o || !list || !list.push) return;
      var p = parseSrc(o.src); if (!p) return;
      for (var i = 0; i < list.length; i++) if (list[i].id === "mychannel") return;
      var nm = String(o.name || "My Channel").slice(0, 28);
      list.push({ n: 9999, id: "mychannel", name: nm, call: "MINE", tag: "Your own 24/7 channel (Cable Perks)",
        g: ["My Channel"], sty: ["#fff", "#c8102e", "sans"], hls: p.hls || [], web: p.web || undefined, sched: "" });
    } catch (e) {}
  }

  // ---- messages to Chase (votes, requests, support, shirt, donor wall) ----
  function contactUrl(subject, body) {
    var c = cfg.contact || {};
    if (c.email) return "mailto:" + c.email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    if (c.url) return c.url;
    return "";
  }
  function memberTag() { return on() ? "Member code #" + st.h.slice(-6) : "Not a member yet"; }
  function send(subject, body, done) {
    var full = body + "\n\n(" + memberTag() + ")";
    var u = contactUrl("[Cable Perks] " + subject, full);
    if (!u) { toast("Messages to Cable open soon."); return; }
    if (isTV()) return showQR(u, subject);
    try { W.open(u, "_blank"); } catch (e) { location.href = u; }
    if (done) toast(done);
  }
  function qrLib(cb) {
    if (W.qrcode) return cb();
    var s = D.createElement("script"); s.src = "qrcode.js?v=1"; s.onload = cb; s.onerror = function () { toast("Couldn't load the QR code."); };
    D.head.appendChild(s);
  }
  function showQR(u, subject) {
    qrLib(function () {
      var q = W.qrcode(0, "L"); q.addData(u); q.make();
      view = "qr"; render('<h2>' + esc(subject) + '</h2><p>Scan with your phone to send it.</p><div class="pk-qr">' + q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }) + '</div>' + backBtn());
    });
  }

  // ---- UI ----
  function backBtn() { return '<div class="pk-row"><button type="button" class="pk-b pk-f" data-pk="home">\u25c0 Back</button></div>'; }
  var PERKS = [
    ["\ud83c\udfa8", "Member themes", "Liquid Glass, iRed XR, Cableflix, Cable-ubi and Home for the Holidays"],
    ["\ud83d\udcfa", "6 at once", "Multiview with six pictures"],
    ["\u23ee", "Start Over", "Restart a show that's already on"],
    ["\u2b50", "Your own 24/7 channel", "One channel, built from your playlist"],
    ["\ud83d\uddf3", "Vote", "Pick the next ideas and channels"],
    ["\ud83c\udfac", "Request a program", "Ask for something to air this month"],
    ["\ud83d\ude80", "Front-of-the-line support", ""],
    ["\ud83d\udc55", "Free Cable Perks Exclusive T-Shirt", ""],
    ["\ud83d\ude4c", "Your name on the Donors tab", "Name and/or X username"]
  ];
  function homeHTML() {
    var d = cfg.donors || [];
    var wall = d.length ? d.map(function (x) {
      var nm = typeof x === "string" ? x : (x.name || "");
      var xu = typeof x === "string" ? "" : (x.x || "");
      if (xu && xu.charAt(0) !== "@") xu = "@" + xu;
      return '<div class="pk-donor"><b>' + esc(nm || xu) + '</b>' + (nm && xu ? '<span>' + esc(xu) + '</span>' : '') + '</div>';
    }).join("") : '<div class="pk-empty">Be the first name on the wall.</div>';
    var status = on()
      ? '<div class="pk-status on">\u2714 Cable Perks member \u00b7 ' + daysLeft() + ' day' + (daysLeft() === 1 ? "" : "s") + ' left</div>'
      : '<div class="pk-status">' + esc(cfg.price) + ' a month unlocks everything below</div>';
    var acts = on()
      ? '<div class="pk-row">' +
          '<button type="button" class="pk-b pk-f pri" data-pk="mych">\u2b50 My Channel</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="vote">\ud83d\uddf3 Vote</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="req">\ud83c\udfac Request</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="sup">\ud83d\ude80 Support</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="shirt">\ud83d\udc55 T-Shirt</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="wall">\ud83d\ude4c Add my name</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="unlock">\ud83d\udd11 Code</button>' +
        '</div>'
      : '<div class="pk-row">' +
          '<button type="button" class="pk-b pk-f pri" data-pk="unlock">\ud83d\udd11 Enter code</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="join">\ud83d\udcb5 How to join</button>' +
        '</div>';
    return '<div class="pk-hd"><div><h2>Donors</h2><p>Thank you to everyone keeping Cable on the air.</p></div>' +
      '<button type="button" class="pk-b pk-f" data-pk="close">Done</button></div>' +
      '<div class="pk-cols"><div class="pk-wall">' + wall + '</div>' +
      '<div class="pk-side"><h3>Cable Perks Program</h3>' + status +
      '<ul class="pk-list">' + PERKS.map(function (p) { return '<li><i>' + p[0] + '</i><span><b>' + p[1] + '</b>' + (p[2] ? '<small>' + p[2] + '</small>' : '') + '</span></li>'; }).join("") + '</ul>' +
      acts + '</div></div>';
  }
  function joinHTML() {
    return '<h2>Join Cable Perks</h2><ol class="pk-steps">' +
      '<li>Donate <b>' + esc(cfg.price) + '</b> on Cash App to <b>' + esc(cfg.cashtag) + '</b>' + (cfg.venmo ? ' or Venmo to <b>' + esc(cfg.venmo) + '</b>' : '') + '.</li>' +
      '<li>Send a screenshot of the payment with the button below.</li>' +
      '<li>You get a code back. Enter it here to unlock everything for 31 days.</li></ol>' +
      '<div class="pk-row"><button type="button" class="pk-b pk-f pri" data-pk="cash">\ud83d\udcb5 Donate</button>' +
      '<button type="button" class="pk-b pk-f" data-pk="proof">\ud83d\udcf8 Send proof</button>' +
      '<button type="button" class="pk-b pk-f" data-pk="unlock">\ud83d\udd11 I have a code</button></div>' + backBtn();
  }
  function formHTML(title, sub, fields, act, label) {
    return '<h2>' + title + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') +
      fields.map(function (f) {
        return '<label class="pk-l">' + f[1] + (f[2] === "area"
          ? '<textarea class="pk-in pk-f" rows="3" data-fld="' + f[0] + '" placeholder="' + esc(f[3] || "") + '">' + esc(f[4] || "") + '</textarea>'
          : '<input class="pk-in pk-f" data-fld="' + f[0] + '" placeholder="' + esc(f[3] || "") + '" value="' + esc(f[4] || "") + '" autocomplete="off" autocapitalize="' + (f[0] === "code" ? "characters" : "words") + '">') + '</label>';
      }).join("") + '<div class="pk-msg" aria-live="polite"></div>' +
      '<div class="pk-row"><button type="button" class="pk-b pk-f pri" data-pk="' + act + '">' + label + '</button>' +
      '<button type="button" class="pk-b pk-f" data-pk="home">\u25c0 Back</button></div>';
  }
  function voteHTML() {
    var p = cfg.polls || [], mine = read(LS_VOTE) || {};
    if (!p.length) return '<h2>Vote</h2><p>No votes open right now. Check back soon.</p>' + backBtn();
    return '<h2>Vote</h2>' + p.map(function (q, qi) {
      return '<div class="pk-poll"><h3>' + esc(q.q) + '</h3><div class="pk-row">' + (q.opts || []).map(function (o, oi) {
        var sel = mine[q.id] === o ? " on" : "";
        return '<button type="button" class="pk-b pk-f' + sel + '" data-pk="pick" data-q="' + qi + '" data-o="' + oi + '">' + esc(o) + '</button>';
      }).join("") + '</div></div>';
    }).join("") + backBtn();
  }
  function lockedHTML(what) {
    return '<h2>' + esc(what) + '</h2><p>This is part of Cable Perks.</p>' +
      '<div class="pk-row"><button type="button" class="pk-b pk-f pri" data-pk="unlock">\ud83d\udd11 Enter code</button>' +
      '<button type="button" class="pk-b pk-f" data-pk="join">\ud83d\udcb5 How to join</button></div>' + backBtn();
  }
  function viewHTML(v) {
    var o = own() || {};
    var memberOnly = { mych: 1, vote: 1, req: 1, sup: 1, shirt: 1, wall: 1 };
    if (memberOnly[v] && !on()) return lockedHTML("Cable Perks");
    switch (v) {
      case "join": return joinHTML();
      case "unlock": return formHTML("Enter your Cable Perks code", "", [["code", "Code", "", "CP-XXXX-XXXX"]], "dounlock", "Unlock");
      case "mych": return formHTML("My Channel", "Paste a YouTube playlist link, a YouTube channel link (youtube.com/channel/UC\u2026), or an .m3u8 stream. It plays 24/7 on channel 9999.",
        [["name", "Channel name", "", "My Channel", o.name || ""], ["src", "Playlist, channel or stream link", "", "https://www.youtube.com/playlist?list=\u2026", o.src || ""]], "saveown", "Save channel") +
        (o.src ? '<div class="pk-row"><button type="button" class="pk-b pk-f" data-pk="delown">Remove my channel</button></div>' : "");
      case "vote": return voteHTML();
      case "req": return formHTML("Request a program", "Tell us what you want to see on Cable this month.", [["show", "Program", "", "Show, movie, event or match"], ["when", "When you'd like it (optional)", "", "Any night this month"]], "sendreq", "Send request");
      case "sup": return formHTML("Front-of-the-line support", "Members go to the top of the list.", [["issue", "What's going on?", "area", "Channel number, device, and what you see"]], "sendsup", "Send");
      case "shirt": return formHTML("Your free T-Shirt", "Your Cable Perks Exclusive T-Shirt ships free.", [["nm", "Name", "", "Full name"], ["size", "Size", "", "S, M, L, XL, 2XL, 3XL"], ["addr", "Shipping address", "area", "Street, city, state, ZIP"]], "sendshirt", "Claim shirt");
      case "wall": return formHTML("Add your name to the Donors tab", "Use your name, your X username, or both.", [["nm", "Name", "", "Your name"], ["xu", "X username", "", "@username"]], "sendwall", "Send");
    }
    return homeHTML();
  }

  function render(html) {
    if (!box) return;
    box.querySelector(".pk-box").innerHTML = html || viewHTML(view);
    box.querySelector(".pk-box").className = "pk-box v-" + view;
    fi = 0; focus();
  }
  function items() { return box ? [].slice.call(box.querySelectorAll(".pk-f")) : []; }
  function focus() {
    var a = items(); if (!a.length) return;
    fi = Math.max(0, Math.min(fi, a.length - 1));
    a.forEach(function (el, i) { el.classList.toggle("focus", i === fi); });
    var el = a[fi];
    if (!/INPUT|TEXTAREA/.test(el.tagName) || !isTV()) { try { el.focus({ preventScroll: false }); } catch (e) { el.focus(); } }
    try { el.scrollIntoView({ block: "nearest" }); } catch (e) {}
  }
  function msg(t) { var m = box && box.querySelector(".pk-msg"); if (m) m.textContent = t; }
  function val(k) { var el = box && box.querySelector('[data-fld="' + k + '"]'); return el ? el.value.trim() : ""; }
  function go(v) { view = v; render(); }

  function act(a, el) {
    switch (a) {
      case "close": return close();
      case "home": case "join": case "unlock": case "mych": case "vote": case "req": case "sup": case "shirt": case "wall": return go(a);
      case "cash": if (W.HKDonate) { if (isTV()) W.HKDonate.open(); else W.HKDonate.go(); } return;
      case "proof": return send("Proof of donation", "Hi! I donated " + cfg.price + " to " + cfg.cashtag + (cfg.venmo ? " / " + cfg.venmo : "") + " for Cable Perks. My payment screenshot is attached.\n\nCash App or Venmo name on the payment: ", "Attach your screenshot and send.");
      case "dounlock": var e = unlock(val("code")); if (e) return msg(e); toast("\u2714 Cable Perks unlocked. Thank you!", 3500); return go("home");
      case "saveown":
        var src = val("src"), nm = val("name") || "My Channel";
        if (!parseSrc(src)) return msg("That link won't work. Use a YouTube playlist, a youtube.com/channel/UC\u2026 link, or an https .m3u8 stream.");
        write(LS_OWN, { name: nm.slice(0, 28), src: src, at: Date.now() });
        toast("Saved. Channel 9999 is loading\u2026", 2500); return setTimeout(function () { location.reload(); }, 900);
      case "delown": write(LS_OWN, null); toast("Your channel was removed."); return setTimeout(function () { location.reload(); }, 900);
      case "pick":
        var q = cfg.polls[+el.dataset.q], o = q && q.opts[+el.dataset.o]; if (!q) return;
        var mine = read(LS_VOTE) || {}; mine[q.id] = o; write(LS_VOTE, mine);
        return send("Vote: " + q.q, "My vote: " + o, "Vote sent. Thanks!");
      case "sendreq": if (!val("show")) return msg("Tell us the program first.");
        return send("Program request", "Please air: " + val("show") + (val("when") ? "\nWhen: " + val("when") : ""), "Request sent.");
      case "sendsup": if (!val("issue")) return msg("Tell us what's going on first.");
        return send("PRIORITY support", val("issue") + "\n\nDevice: " + navigator.userAgent, "Sent. You're at the front of the line.");
      case "sendshirt": if (!val("nm") || !val("size") || !val("addr")) return msg("Fill in your name, size and address.");
        return send("Free T-Shirt claim", "Name: " + val("nm") + "\nSize: " + val("size") + "\nShip to: " + val("addr"), "Shirt claim sent.");
      case "sendwall": if (!val("nm") && !val("xu")) return msg("Add a name or an X username.");
        return send("Donors tab", "Name: " + (val("nm") || "-") + "\nX: " + (val("xu") || "-"), "Sent. You'll be on the wall soon.");
    }
  }

  function open(v) {
    if (!box) {
      box = D.createElement("div"); box.id = "cable-perks"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
      box.innerHTML = '<div class="pk-box"></div>';
      box.addEventListener("click", function (ev) {
        if (ev.target === box) return close();
        var b = ev.target.closest("[data-pk]"); if (!b) return;
        ev.preventDefault(); fi = items().indexOf(b); act(b.dataset.pk, b);
      });
      D.body.appendChild(box);
      loadCfg();
    }
    view = v || "home"; render();
  }
  function close() { if (box && box.parentNode) box.parentNode.removeChild(box); box = null; }
  function nag(what) {
    toast((what || "That") + " is a Cable Perks feature.", 3000);
    open(on() ? "home" : "join");
    return false;
  }

  W.addEventListener("keydown", function (ev) {
    if (!box) return;
    var k = ev.key, kc = ev.keyCode, a = items(), cur = a[fi], typing = cur && /INPUT|TEXTAREA/.test(cur.tagName) && D.activeElement === cur;
    var back = k === "Escape" || k === "GoBack" || k === "BrowserBack" || kc === 4 || kc === 461 || kc === 10009 || kc === 27 || (k === "Backspace" && !typing);
    if (typing && !/^(ArrowUp|ArrowDown|Enter|Escape)$/.test(k) && !back) { ev.stopImmediatePropagation(); return; }
    if (typing && k === "Enter" && cur.tagName === "TEXTAREA") { ev.stopImmediatePropagation(); return; }
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (back) { if (view === "home") close(); else go("home"); return; }
    if (k === "ArrowDown" || k === "ArrowRight") { fi = (fi + 1) % a.length; focus(); }
    else if (k === "ArrowUp" || k === "ArrowLeft") { fi = (fi - 1 + a.length) % a.length; focus(); }
    else if (k === "Enter" || k === " " || kc === 13 || kc === 23) {
      if (!cur) return;
      if (/INPUT|TEXTAREA/.test(cur.tagName)) { if (typing) { fi++; focus(); } else cur.focus(); return; }
      act(cur.dataset.pk, cur);
    }
  }, true);

  function hookBack() {
    var cb = W.__cableBack;
    if (cb && !cb.__pk) { W.__cableBack = function () { if (box) { if (view === "home") close(); else go("home"); return "handled"; } return cb.apply(this, arguments); }; W.__cableBack.__pk = 1; }
    var C = W.CABLE;
    if (C && C.backTop && !C.backTop.__pk) { var bt = C.backTop; C.backTop = function () { if (box) { if (view === "home") close(); else go("home"); return "handled"; } return bt.apply(this, arguments); }; C.backTop.__pk = 1; }
  }
  setInterval(hookBack, 700);
  loadCfg();

  W.CABLE_PERKS = { on: on, nag: nag, open: open, close: close, isOpen: function () { return !!box; }, addOwn: addOwn, own: own, daysLeft: daysLeft, _hash: hashOf };
})(window, document);
