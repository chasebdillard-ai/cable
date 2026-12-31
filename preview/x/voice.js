/* Cable Prism: Voice Remote + voice search (2026-12-31; port of voice.js and the old search screen's mic).
   Speak (or type) a command: tune any channel by name or number ("Channel 288", "Monster Jam"), open a guide category
   ("open sports", "open my locals"), switch themes ("switch to Retro 90s"), mute / volume / channel up / last channel,
   open guide / home / settings / movies / TV shows, "search <title>" or a show / movie name (opens its page).
   Trigger: the mic button in the header, the player's mic button, or V anywhere (not while typing). The search page gets a
   mic button that dictates into the search box (Web Speech API, en-US). Where the browser has no speech recognition the
   Voice Remote still takes typed commands. Other modules can add commands: P5.voice.add(function (q, raw) { return true if handled }).
   Exposes P5.voice and window.CableVoice. Plain ES5. */
(function () {
  var W = window, D = document, X = W.P5; if (!X || !X.dev || X.voice) return;
  var dev = X.dev, esc = X.esc;
  var SR = W.SpeechRecognition || W.webkitSpeechRecognition || null;
  var recog = null, LY = null, listening = false, extra = [];
  var MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
  var EXAMPLES = ["Channel 2", "Tune to Cartoon Network", "Open sports", "Switch to Retro 90s", "Open my locals", "Volume up", "Search Seinfeld"];
  var NUM_WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

  function norm(s) {
    return String(s || "").toLowerCase().replace(/eights/g, "8s").replace(/eighties/g, "80s").replace(/nineties/g, "90s").replace(/two thousands/g, "2000s")
      .replace(/[^a-z0-9.\s]/g, " ").replace(/\s+/g, " ").trim();
  }
  function nk(s) { return String(s || "").toLowerCase().replace(/&/g, "and").replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, ""); }
  /* channel by number, number word or name (same scoring as the old voice remote) */
  function findChannel(raw) {
    var S = X.S; if (!S || !S.ch.length) return null;
    var q = norm(raw).replace(/^(tune to|tune|play|watch|listen to|put on|go to|switch to|open|channel|ch)\s+/g, "").replace(/^(channel|ch)\s+/, "").trim();
    if (!q) return null;
    if (/^\d{1,4}$/.test(q)) return dev.chByNum(q);
    if (NUM_WORDS[q] != null) return dev.chByNum(NUM_WORDS[q]);
    var toks = q.split(" ").filter(Boolean), best = null, bs = 0;
    S.ch.forEach(function (c) {
      var name = norm(c.name), call = norm(c.call || ""), id = norm(c.id), sc = 0;
      if (name === q || call === q || id === q) sc = 100;
      else if (name.indexOf(q) === 0) sc = 88;
      else if (name.indexOf(q) >= 0) sc = 78;
      else if (q.indexOf(name) >= 0 && name.length >= 3) sc = 72;
      else { var hay = name + " " + call, hits = 0; toks.forEach(function (t) { if (t.length >= 2 && hay.indexOf(t) >= 0) hits++; }); if (hits) sc = Math.round(hits / toks.length * 68); }
      if (sc > bs) { bs = sc; best = c; }
    });
    return bs >= 45 ? best : null;
  }
  function findTitle(raw) {
    var S = X.S; if (!S) return null; var q = nk(raw.replace(/^(play|watch|open|show me|find|search for|search)\s+/i, "")); if (q.length < 3) return null;
    var hit = null; S.shows.concat(S.movies).some(function (it) { if (nk(it.n) === q) { hit = it; return true; } return false; });
    return hit;
  }
  function theme(q) {
    var T = X.themes; if (!T || !T.list) return false;
    var map = [[/(70s|seventies|woodgrain|wood|console tv)/, "wood70s"], [/(cyberpunk|2099|holo)/, "cyber2099"], [/(hotel|hospitality|motel|1998)/, "hotel98"]], id = null, i;
    for (i = 0; i < map.length; i++) if (map[i][0].test(q)) { id = map[i][1]; break; }
    var themeWord = /(theme|retro|look|mode|style|switch)/.test(q);
    if (!id && themeWord) {
      if (/(80s)/.test(q)) id = "retro80s"; else if (/(90s)/.test(q)) id = "retro90s"; else if (/(2000s|y2k)/.test(q)) id = "retro2000s";
      else if (/(prism|default)/.test(q)) id = "prism"; else if (/modern/.test(q)) id = "modern";
      else T.list().some(function (t) { var l = norm(t.label); if (l && q.indexOf(l) >= 0) { id = t.id; return true; } return false; });
    }
    if (!id) return false;
    var t = T.list().filter(function (x) { return x.id === id; })[0]; if (!t) return false;
    if (!T.ok(t)) { dev.nag("The " + t.label + " theme"); return true; }
    T.apply(id, true); X.toast("Theme: " + t.label); return true;
  }
  var CATS = [["sports", "sports"], ["news", "news"], ["movies", "movies"], ["kids", "kids"], ["music", "music"], ["wrestling", "wrestling"], ["comedy", "comedy"], ["reality", "reality"], ["crime", "crime"], ["classic tv", "classic"], ["docs", "docs"], ["documentaries", "docs"], ["spanish", "spanish"], ["favorites", "fav"], ["locals", "local"], ["my locals", "local"], ["local", "local"]];
  function run(raw) {
    var q = norm(raw); if (!q) return false;
    for (var x = 0; x < extra.length; x++) { try { if (extra[x](q, raw)) return true; } catch (e) {} }
    if (theme(q)) return true;
    if (/change city|my locals? dial|local dial|smart dial|weather city/.test(q)) { if (X.local) { X.local.open(); return true; } }
    if (/^(watch )?party|watch party/.test(q) && X.party) { X.party.open(); return true; }
    if (/phone remote|pair (my )?phone/.test(q) && X.remote) { X.remote.open(); return true; }
    if (/^(unmute|sound on)/.test(q)) { dev.setMute(false); return true; }
    if (/^(mute|silence)/.test(q)) { dev.setMute(true); return true; }
    if (/volume up|louder/.test(q)) { dev.setVol(dev.vol() + 10); return true; }
    if (/volume down|quieter|softer/.test(q)) { dev.setVol(dev.vol() - 10); return true; }
    if (/channel up|next channel/.test(q)) { if (X.rc) X.rc("chup"); return true; }
    if (/channel down|previous channel/.test(q)) { if (X.rc) X.rc("chdn"); return true; }
    if (/last channel|go back/.test(q)) { if (X.rc) X.rc(/go back/.test(q) ? "back" : "last"); return true; }
    if (/captions|subtitles/.test(q)) { if (!dev.cmd("cc")) X.toast("Captions aren\u2019t on this program"); return true; }
    if (/^(open )?(the )?guide$|live tv$/.test(q)) { location.hash = "#/live"; return true; }
    if (/^(open |go )?home$/.test(q)) { location.hash = "#/"; return true; }
    if (/^(open )?settings$/.test(q)) { location.hash = "#/settings"; return true; }
    if (/^(open |show )?(the )?themes?$/.test(q)) { location.hash = "#/themes"; return true; }
    if (/^(open |show )?tv shows?$/.test(q)) { location.hash = "#/tv"; return true; }
    if (/^(open |show )?(all )?movies$/.test(q) && !/^(open|show|browse) movies$/.test(q)) { location.hash = "#/movies"; return true; }
    if (/^(open |show )?hubs$/.test(q)) { location.hash = "#/hubs"; return true; }
    var m = q.match(/^(open|show|browse)\s+(.+)$/);
    if (m) for (var i = 0; i < CATS.length; i++) if (m[2] === CATS[i][0] || m[2] === CATS[i][0] + " channels") { location.hash = "#/live?cat=" + CATS[i][1]; X.toast("Opened " + CATS[i][0] + " in the guide"); return true; }
    var sm = String(raw).match(/^\s*(search( for)?|find)\s+(.+)$/i);
    if (sm) { search(sm[3]); return true; }
    var it = /^(play|watch|open|show me)\s/.test(q) || !findChannel(q) ? findTitle(raw) : null;
    if (it) { location.hash = "#/title/" + it.t + "/" + (it.t === "s" ? it.k : it.ci); return true; }
    var ch = findChannel(q);
    if (ch) { if (X.$(".pfl.pf-pin, .pfl.pf-pick")) { X.toast("Finish what\u2019s on screen first"); return false; } dev.tune(ch); X.toast("Tuned to CH " + ch.n + " \u00b7 " + ch.name); return true; }
    var it2 = findTitle(raw); if (it2) { location.hash = "#/title/" + it2.t + "/" + (it2.t === "s" ? it2.k : it2.ci); return true; }
    X.toast("Didn\u2019t find \u201c" + String(raw).slice(0, 40) + "\u201d \u2014 try a channel, a title or a theme");
    return false;
  }
  function search(text) {
    location.hash = "#/search";
    setTimeout(function () { var i = D.getElementById("q"); if (!i) return; i.value = text; try { i.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {} }, 120);
  }

  /* ---------- speech ---------- */
  function stopListening() { listening = false; if (recog) { try { recog.abort(); } catch (e) {} recog = null; } if (LY) LY.el.classList.remove("listening"); X.$$(".vr5-smic").forEach(function (b) { b.classList.remove("on"); }); }
  function listen(onText, onState) {
    if (!SR) return false; stopListening();
    try {
      recog = new SR(); recog.lang = "en-US"; recog.interimResults = true; recog.maxAlternatives = 1; listening = true;
      recog.onresult = function (ev) { var t = "", fin = false; for (var i = ev.resultIndex; i < ev.results.length; i++) { t += ev.results[i][0].transcript; if (ev.results[i].isFinal) fin = true; } onText(t.trim(), fin); };
      recog.onerror = function (ev) { listening = false; onState(ev.error === "not-allowed" ? "blocked" : "error"); };
      recog.onend = function () { listening = false; onState("end"); };
      recog.start(); onState("on"); return true;
    } catch (e) { listening = false; return false; }
  }
  function status(t) { var s = LY && X.$(".vr5-status", LY.el); if (s) s.textContent = t; }
  function startSpeech() {
    if (!LY) return;
    LY.el.classList.add("listening"); status("Listening\u2026 say a channel, title, theme or command");
    var tr = X.$(".vr5-tr", LY.el); if (tr) tr.textContent = "";
    listen(function (t, fin) { if (tr) tr.textContent = "\u201c" + t + "\u201d"; if (fin && t) { closeModal(); run(t); } },
      function (s) { if (!LY) return; if (s !== "on") LY.el.classList.remove("listening"); if (s === "blocked") status("Microphone blocked \u2014 type a command below instead"); else if (s === "error") status("Tap the mic to try again, or type a command below"); else if (s === "end" && !listening) status("Tap the mic to talk, or type a command below"); });
  }
  function openModal() {
    if (LY) return closeModal();
    LY = X.layer("vr5", '<div class="vr5-card"><button type="button" class="iconbtn vr5-x" data-v="x" aria-label="Close">\u2715</button>' +
      '<button type="button" class="vr5-mic" data-v="mic" aria-label="' + (SR ? "Start listening" : "Voice input unavailable") + '"' + (SR ? " data-first" : " disabled") + ">" + MIC + '<span class="vr5-ring"></span></button>' +
      '<h2>Voice Remote</h2><p class="vr5-status dv5-sub">' + (SR ? "Starting the microphone\u2026" : "Voice input isn\u2019t available in this browser \u2014 type a command below") + '</p><p class="vr5-tr" aria-live="polite"></p>' +
      '<form class="dv5-row vr5-form" autocomplete="off"><input class="dv5-in vr5-in" placeholder="Or type: Channel 8, Monster Jam, Retro 90s\u2026" aria-label="Command"' + (SR ? "" : " data-first") + '><button type="submit" class="btn pri">Go</button></form>' +
      '<div class="vr5-chips">' + EXAMPLES.map(function (x) { return '<button type="button" class="pt5-chip" data-cmd="' + esc(x) + '">\u201c' + esc(x) + "\u201d</button>"; }).join("") + "</div></div>", { back: closeModal });
    LY.el.addEventListener("click", function (ev) {
      if (ev.target === LY.el || ev.target.closest('[data-v="x"]')) return closeModal();
      if (ev.target.closest('[data-v="mic"]')) { if (listening) { stopListening(); status("Tap the mic to talk, or type a command below"); } else startSpeech(); return; }
      var c = ev.target.closest("[data-cmd]"); if (c) { var cmd = c.getAttribute("data-cmd"); closeModal(); run(cmd); }
    });
    LY.el.addEventListener("submit", function (ev) { ev.preventDefault(); var v = X.$(".vr5-in", LY.el).value.trim(); if (!v) return; closeModal(); run(v); });
    X.focusFirst(LY.el);
    if (SR && !X.IS_TV) startSpeech(); else if (SR) status("Press OK on the mic and speak, or type a command below");
  }
  function closeModal() { stopListening(); if (!LY) return; var l = LY; LY = null; l.close(); }

  /* ---------- buttons: header, player, search box ---------- */
  function headerBtn() {
    var top = D.getElementById("top"); if (!SR || !top || D.getElementById("vr5-hb")) return;   /* typed commands stay on the V key */
    var s = X.$('#top a[href="#/search"]'); if (!s) return;
    var b = D.createElement("button"); b.type = "button"; b.className = "iconbtn"; b.id = "vr5-hb"; b.setAttribute("aria-label", "Voice Remote"); b.setAttribute("data-f", ""); b.innerHTML = MIC;
    b.addEventListener("click", function () { openModal(); });
    top.insertBefore(b, s);
  }
  function playerBtn() {
    setTimeout(function () {
      var top = X.$("#pl .p-top"); if (!SR || !top || X.$(".vr5-pb", top)) return;
      var b = D.createElement("button"); b.type = "button"; b.className = "iconbtn vr5-pb"; b.setAttribute("aria-label", "Voice Remote"); b.innerHTML = MIC;
      b.addEventListener("click", function (e) { e.stopPropagation(); openModal(); });
      var g = X.$('[data-pa="guide"]', top); top.insertBefore(b, g || null);
    }, 0);
  }
  /* the Search page: a mic that dictates into the box (old search screen's data-s="mic") */
  function searchMic() {
    if (!SR) return;
    setTimeout(function () {
      var box = X.$(".v-search .sbox"), q = D.getElementById("q"); if (!box || !q || X.$(".vr5-smic", box)) return;
      var b = D.createElement("button"); b.type = "button"; b.className = "vr5-smic"; b.setAttribute("aria-label", "Voice search"); b.innerHTML = MIC;
      b.addEventListener("click", function (e) {
        e.preventDefault();
        if (listening) return stopListening();
        b.classList.add("on");
        var ok = listen(function (t, fin) { q.value = t; if (fin) { try { q.dispatchEvent(new Event("input", { bubbles: true })); } catch (x) {} stopListening(); } }, function (s) { if (s !== "on") b.classList.remove("on"); if (s === "blocked") X.toast("Microphone blocked for this site"); });
        if (!ok) b.classList.remove("on");
      });
      box.appendChild(b);
    }, 0);
  }
  function onRoute() { headerBtn(); if (/^#\/search/.test(location.hash)) searchMic(); }
  W.addEventListener("hashchange", onRoute); W.addEventListener("p5:ready", onRoute); onRoute();
  W.addEventListener("p5:play", playerBtn);
  W.addEventListener("keydown", function (ev) {
    if (LY || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var tag = (ev.target && ev.target.tagName) || "";
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || X.$(".pfl")) return;
    if ((ev.key === "v" || ev.key === "V") && X.ready) { ev.preventDefault(); ev.stopPropagation(); openModal(); }
  }, true);
  X.voice = W.CableVoice = { open: openModal, close: closeModal, run: run, isOpen: function () { return !!LY; }, add: function (f) { if (typeof f === "function") extra.push(f); }, supported: !!SR };
})();
