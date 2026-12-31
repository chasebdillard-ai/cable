/* Cable Prism radio + web channels (2026-12-31). Native port of the old app's radio stage (radio.js) and web channels.
   - Radio channels (guide.json radio:1, ch 1100+): Prism plays their stream from roku/v2/ch/<id>.json like any live feed (the
     audio plays in the player's own <video>). This draws the "on air" stage over it: station logo, name, frequency, tagline and
     an animated level meter (still when paused or with Reduce motion). Guide category "Radio".
   - Web channels (guide.json web:<url>: PBS, Local on the 8s, Cozy Ambient): the channel's page runs full screen inside the
     player (same iframe permissions as the old app), with the normal top bar (Back, Guide, channel up/down). Never a YouTube page.
   Hooks: p5:play / p5:close and window.P5.gate (chained; parental + Kids checks in x/kids.js run first). */
(function () {
  var W = window, D = document, X = W.P5; if (!X) return;
  var BARS = 28;
  function chOf(id) { return X.S.chById[id] || (X.S.chAll || {})[id] || null; }
  function clean(p) { if (!p) return; var s = p.el.querySelector(".rs5"); if (s) s.remove(); var f = p.el.querySelector(".web5"); if (f) { f.src = "about:blank"; f.remove(); } p.el.classList.remove("radio5", "web5on"); p.webCh = false; }
  function stage(p, c) {
    var bars = ""; for (var i = 0; i < BARS; i++) { var dur = (0.48 + ((i * 37) % 13) * 0.055).toFixed(2), del = (-((i * 19) % 17) * 0.08).toFixed(2), pk = (0.38 + Math.sin((i + 1) / (BARS + 1) * Math.PI) * 0.62).toFixed(2); bars += '<i style="--d:' + dur + "s;--dl:" + del + "s;--pk:" + pk + '"></i>'; }
    var el = D.createElement("div"); el.className = "rs5"; el.setAttribute("aria-live", "polite");
    el.innerHTML = '<div class="rs5-in"><span class="rs5-air"><i></i>ON AIR \u00b7 LIVE RADIO</span>' + (c.logo ? '<img class="rs5-logo" alt="" src="' + X.esc(c.logo) + '">' : "") +
      '<div class="rs5-eq" aria-hidden="true">' + bars + '</div><b class="rs5-name">' + X.esc(c.name) + '</b><span class="rs5-freq">' + X.esc(c.freq || ("Channel " + c.n)) + '</span><span class="rs5-tag">' + X.esc(String(c.tag || "").replace(/^Live Radio:\s*/, "")) + "</span></div>";
    var ui = p.el.querySelector(".p-ui"); p.el.insertBefore(el, ui);
    p.el.classList.add("radio5");
    var v = p.v; function st() { el.classList.toggle("paused", v.paused || v.readyState < 3); }
    ["play", "playing", "pause", "waiting", "stalled"].forEach(function (ev) { v.addEventListener(ev, st); }); st();
  }
  W.addEventListener("p5:play", function (e) {
    var d = e.detail || {}, p = X.player(); clean(p);
    if (d.kind !== "live" || !p) return;
    var c = chOf(d.chId); if (c && c.radio && !c.web) stage(p, c);
  });
  var prev = X.gate;
  X.gate = function (kind, o, st, go) {
    if (prev && prev(kind, o, st, go)) return true;
    if (kind !== "ch" || !o || !o.web) return false;
    var c = o, u = /^https?:/.test(c.web) ? c.web : X.U5("../" + c.web.replace(/^\/+/, ""));
    if (/youtube\.com|youtu\.be/i.test(u)) return false;
    st.webCh = true; st.slate = true;
    var f = D.createElement("iframe"); f.className = "web5"; f.title = c.name; f.setAttribute("allow", "autoplay; geolocation; fullscreen; encrypted-media; gamepad"); f.setAttribute("referrerpolicy", "no-referrer-when-downgrade");
    f.src = u; st.el.insertBefore(f, st.el.querySelector(".p-ui")); st.el.classList.add("web5on");
    var m = st.el.querySelector("#pmsg"); if (m) m.innerHTML = "";
    X.emit("p5:prog", { chId: c.id, title: c.name, s: 0, e: 0, mode: "web", src: u });
    var pn = st.el.querySelector("#pnow"); if (pn) pn.textContent = c.name;
    var nx = st.el.querySelector("#pnext"); if (nx) nx.textContent = String(c.tag || "").replace(/^Live:\s*/, "");
    return true;
  };
  W.addEventListener("p5:close", function () {});
})();
