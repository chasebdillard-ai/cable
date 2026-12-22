/* Cable Downloads: watch On Demand offline (2026-12-21, Chase). Plain ES5.
   - Every On Demand program hosted on the Internet Archive (archive.org/download/...) gets a "Download" button in its
     On Demand info panel (and "Downloaded" / progress once it's saved).
   - The file comes through archive.org's CORS endpoint (archive.org/cors/<item>/<file>) and is stored in the browser's
     Cache Storage "offline-downloads-v1" under the program's own URL. sw.js answers the player from that copy (with byte
     ranges, so seeking works), online or offline. Updates to Cable never delete downloads.
   - On Demand home gets a "Downloads" entry right under My DVR: everything saved on this device, per profile, with play
     and delete. The list stays on this device; the files are too big to follow the account between devices.
   - YouTube-hosted programs can't be downloaded (YouTube doesn't allow it), so they get no button.
   window.CABLE_DL = { list(), start(i), remove(url), has(url), usage(), queue([i]), state(url), onChange(fn), play(url) } */
(function (W, D) {
  "use strict";
  var CACHE = "offline-downloads-v1", busy = {}, prog = {};
  var ok = !!(W.caches && W.fetch && W.Response && W.Promise);
  function C() { return W.CABLE; }
  function CXr(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function CXw(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function sfx() { try { return W.CABLE_PROFILES ? W.CABLE_PROFILES.sfx() : ""; } catch (e) { return ""; } }
  function key() { return "cable_dl" + sfx(); }
  function list() { return CXr(key(), []); }
  function save(L) { CXw(key(), L); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function toast(m, ms) { try { if (W.CX) return W.CX.toast(m, ms); } catch (e) {} }
  function row(i) { try { return C().G(i); } catch (e) { return null; } }
  function idxOf(url) { try { var v = C().VIDX; var n = v && v[url]; return typeof n === "number" ? n : -1; } catch (e) { return -1; } }
  function canDL(url) { return ok && /^https:\/\/archive\.org\/download\/[^\/]+\/.+\.(mp4|m4v|mov|webm|mkv|mpeg4)(\?|$)/i.test(String(url || "")); }
  function corsURL(url) { return String(url).replace(/^https:\/\/archive\.org\/download\//, "https://archive.org/cors/"); }
  function has(url) { var L = list(); for (var i = 0; i < L.length; i++) if (L[i].u === url && L[i].done) return true; return false; }
  function mb(n) { return n >= 1e9 ? (n / 1e9).toFixed(2) + " GB" : Math.round(n / 1e6) + " MB"; }
  function tellSW() { try { var c = navigator.serviceWorker && navigator.serviceWorker.controller; if (c) c.postMessage({ cableDL: 1 }); } catch (e) {} }
  function usage() {
    try { if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate(); } catch (e) {}
    return Promise.resolve({});
  }
  function title(i) { var r = row(i); return r ? String(r[1] || "") : ""; }

  function res0(v) { return W.Promise ? Promise.resolve(v) : { then: function () {} }; }
  function start(i, quiet) {
    var r = row(i); if (!r) return res0(false);
    var url = r[0];
    if (!canDL(url)) { toast("This program can't be downloaded (it isn't hosted on the Internet Archive).", 4000); return res0(false); }
    if (busy[url]) { if (!quiet) toast("Already downloading."); return res0(false); }
    if (has(url)) { if (!quiet) toast("Already downloaded. Find it in On Demand > Downloads."); return res0(true); }
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    busy[url] = 1; prog[url] = 0; refresh();
    var L = list().filter(function (x) { return x.u !== url; });
    L.unshift({ u: url, t: title(i), d: r[2] || 0, at: Date.now(), done: 0, sz: 0 });
    save(L);
    if (!quiet) toast("Downloading \u201c" + title(i) + "\u201d. Keep Cable open until it finishes.", 4500);
    return fetch(corsURL(url), { mode: "cors" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      var total = +(res.headers.get("content-length") || 0), got = 0, type = res.headers.get("content-type") || "video/mp4";
      if (!/^video\//.test(type)) type = "video/mp4";
      var body = res.body;
      if (body && W.TransformStream && body.pipeThrough) {
        body = body.pipeThrough(new TransformStream({ transform: function (chunk, ctl) { got += chunk.byteLength; if (total) prog[url] = got / total; ctl.enqueue(chunk); } }));
        var t = setInterval(function () { if (!busy[url]) return clearInterval(t); refresh(); }, 1500);
        return caches.open(CACHE).then(function (c) {
          return c.put(url, new Response(body, { headers: { "Content-Type": type, "Content-Length": String(total || "") } })).then(function () { clearInterval(t); return total || got; });
        });
      }
      return res.blob().then(function (b) {
        return caches.open(CACHE).then(function (c) { return c.put(url, new Response(b, { headers: { "Content-Type": type, "Content-Length": String(b.size) } })); }).then(function () { return b.size; });
      });
    }).then(function (size) {
      delete busy[url]; delete prog[url];
      var L2 = list(); L2.forEach(function (x) { if (x.u === url) { x.done = 1; x.sz = size; } }); save(L2);
      tellSW(); refresh();
      if (!quiet) toast("Downloaded \u201c" + title(i) + "\u201d. It plays offline from On Demand > Downloads.", 5000);
      return true;
    }).catch(function (err) {
      delete busy[url]; delete prog[url];
      save(list().filter(function (x) { return x.u !== url; }));
      caches.open(CACHE).then(function (c) { return c.delete(url); }).catch(function () {});
      refresh();
      var m = String(err && (err.name || err.message) || "");
      toast(/Quota/i.test(m) ? "Not enough space on this device for that download." : "Download didn't finish. Check your connection and try again.", 5000);
      return false;
    });
  }
  /* 2026-12-22: several at once (a whole season from the new On Demand), one file at a time so the connection and the
     device's storage aren't swamped. Stops at the first failure (no space / no connection). */
  var Q = [], qOn = false;
  function queue(ids) {
    var n = 0;
    (ids || []).forEach(function (i) { var r = row(i); if (r && canDL(r[0]) && !has(r[0]) && !busy[r[0]] && Q.indexOf(i) < 0) { Q.push(i); n++; } });
    if (n) toast("Downloading " + n + (n === 1 ? " episode" : " episodes") + ", one after another. Keep Cable open until they finish.", 5000);
    refresh();
    if (!qOn) next();
    return n;
    function next() {
      if (!Q.length) { qOn = false; refresh(); return; }
      qOn = true;
      var i = Q.shift();
      start(i, true).then(function (ok) { if (ok === false) { var r = row(i); if (r && !has(r[0])) { Q = []; qOn = false; refresh(); return; } } next(); });
    }
  }
  function queued(i) { return Q.indexOf(i) >= 0; }
  function state(url) { return { busy: !!busy[url], p: prog[url] || 0, done: has(url) }; }
  var subs = [];
  function onChange(f) { subs.push(f); }
  function remove(url) {
    save(list().filter(function (x) { return x.u !== url; }));
    return caches.open(CACHE).then(function (c) { return c.delete(url); }).then(function () { tellSW(); refresh(); toast("Download deleted. Space freed on this device."); });
  }

  /* ---------- On Demand: button in the info panel + Downloads screen ---------- */
  function btn(i) {
    var r = row(i); if (!r || !canDL(r[0])) return "";
    var u = r[0], lab = busy[u] ? "&#8595; Downloading " + Math.round((prog[u] || 0) * 100) + "%" : has(u) ? "&#10003; Downloaded" : "&#8595; Download";
    return ' <button type="button" class="fbtn cx-dl' + (has(u) ? " on" : "") + '" data-dl="' + i + '">' + lab + "</button>";
  }
  function downloadsScreen() {
    var L = list(), items = [];
    if (!L.length) items.push({ hd: 1, label: "Nothing downloaded yet. Open any Internet Archive program in On Demand and press Download." });
    L.forEach(function (x) {
      var i = idxOf(x.u), live = !!busy[x.u];
      if (!x.done && !live) return;
      items.push({
        label: x.t || "Program", count: live ? Math.round((prog[x.u] || 0) * 100) + "%" : mb(x.sz || 0),
        ic: live ? "&#8595;" : "&#9654;",
        info: "<h3>" + esc(x.t) + "</h3><div class=\"m\">" + (live ? "Downloading\u2026" : "Saved on this device \u00b7 " + mb(x.sz || 0) + " \u00b7 plays offline") + "</div>" +
          '<p class="od-acts">' + (live ? "" : '<button type="button" class="fbtn" data-dlplay="' + esc(x.u) + '">&#9654; Play</button> ') +
          '<button type="button" class="fbtn" data-dldel="' + esc(x.u) + '">Delete download</button></p>',
        go: function () { play(x.u); }
      });
    });
    return { title: "Downloads", items: items };
  }
  function play(url) {
    var i = idxOf(url);
    if (i < 0) return toast("This program is no longer in On Demand.", 4000);
    try { C().Vi(i); } catch (e) {}
  }
  function hook() {
    if (!W.CX || !W.CX.on) return false;
    W.CX.on("odItems", function (items) {
      if (!items || !items.length) return;
      lastItems = items; setTimeout(rowBtns, 0);
      var out = null;
      for (var k = 0; k < items.length; k++) {
        var it = items[k];
        if (it && typeof it.vi === "number" && it.info && it.info.indexOf("cx-dl") < 0) {
          var b = btn(it.vi);
          if (b) { out = out || items.slice(); var c = {}; for (var p in it) c[p] = it[p]; c.info = it.info.replace(/<\/p>(?![\s\S]*<\/p>)/, b + "</p>"); out[k] = c; }
        }
      }
      var L = out || items;
      for (var j = 0; j < L.length; j++) {
        if (L[j] && L[j].label === "My DVR / Recordings" && !(L[j + 1] && L[j + 1].cxdl)) {
          out = out || L.slice();
          var n = list().filter(function (x) { return x.done; }).length;
          out.splice(j + 1, 0, { cxdl: 1, label: "Downloads (watch offline)", ic: "&#8595;", count: n, screen: downloadsScreen });
          break;
        }
      }
      return out;
    });
    return true;
  }
  if (!hook()) { var hn = 0, ht = setInterval(function () { if (hook() || ++hn > 40) clearInterval(ht); }, 250); }
  /* Phones/tablets/computers (2026-12-21): a Download icon right on each On Demand row, since the info panel's button is
     out of reach on phones (tapping a row plays it). TVs keep the info-panel button and the D key. */
  var lastItems = null, obs = null;
  function rowLab(u) { return busy[u] ? "&#8595; " + Math.round((prog[u] || 0) * 100) + "%" : has(u) ? "&#10003;" : "&#8595;"; }
  function rowBtns() {
    try {
      if (D.documentElement.classList.contains("tv")) return;
      var box = D.getElementById("odlist"); if (!box) return;
      if (!obs && W.MutationObserver) { obs = new MutationObserver(function () { setTimeout(rowBtns, 0); }); obs.observe(box, { childList: true }); }
      if (!lastItems) return;
      var byLab = {};
      for (var k = 0; k < lastItems.length; k++) { var it = lastItems[k]; if (it && typeof it.vi === "number" && it.label) byLab[it.label] = it.vi; }
      var rows = box.querySelectorAll(".od-item");
      for (var j = 0; j < rows.length; j++) {
        var el = rows[j]; if (el.querySelector(".cx-dlrow")) continue;
        var t = el.querySelector(".t"), tx = t ? t.textContent : "";
        var n = +el.getAttribute("data-n"), cand = lastItems[n], vi = cand && typeof cand.vi === "number" && cand.label === tx ? cand.vi : byLab[tx];
        if (typeof vi !== "number") continue;
        var r = row(vi); if (!r || !canDL(r[0])) continue;
        var s2 = D.createElement("span");
        s2.className = "cx-dlrow" + (has(r[0]) ? " on" : ""); s2.setAttribute("role", "button"); s2.setAttribute("data-dl", String(vi));
        s2.setAttribute("aria-label", has(r[0]) ? "Downloaded" : "Download for offline"); s2.title = s2.getAttribute("aria-label");
        s2.innerHTML = rowLab(r[0]);
        el.appendChild(s2);
      }
    } catch (e) {}
  }
  (function css() {
    var st = D.createElement("style");
    st.textContent = ".cx-dlrow{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:2.2em;height:2.2em;margin:-.4em -.5em -.4em .2em;padding:0 .5em;border-radius:999px;background:rgba(255,255,255,.1);color:var(--tx,#fff);font-weight:700;font-size:.9rem;cursor:pointer}" +
      ".cx-dlrow:active{background:rgba(255,255,255,.25)}.cx-dlrow.on{color:#3ddc84}html.tv .cx-dlrow{display:none}";
    (D.head || D.documentElement).appendChild(st);
  })();
  function refresh() {
    for (var si = 0; si < subs.length; si++) { try { subs[si](); } catch (e) {} }
    try { var bs = D.querySelectorAll("[data-dl]"); for (var k = 0; k < bs.length; k++) { var i = +bs[k].getAttribute("data-dl"), r = row(i); if (!r) continue; var u = r[0]; if (bs[k].className.indexOf("cx-dlrow") >= 0) { bs[k].innerHTML = rowLab(u); bs[k].className = "cx-dlrow" + (has(u) ? " on" : ""); continue; } bs[k].innerHTML = busy[u] ? "&#8595; Downloading " + Math.round((prog[u] || 0) * 100) + "%" : has(u) ? "&#10003; Downloaded" : "&#8595; Download"; } } catch (e) {}
  }
  D.addEventListener("click", function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest("[data-dl],[data-dlplay],[data-dldel]") : null;
    if (!t) return;
    ev.preventDefault(); ev.stopPropagation();
    if (t.hasAttribute("data-dl")) {
      var i = +t.getAttribute("data-dl"), r = row(i);
      if (r && has(r[0])) return play(r[0]);
      return start(i);
    }
    if (t.hasAttribute("data-dlplay")) return play(t.getAttribute("data-dlplay"));
    if (t.hasAttribute("data-dldel")) {
      var u = t.getAttribute("data-dldel");
      if (W.confirm && !W.confirm("Delete this download from this device?")) return;
      remove(u).then(function () { try { var o = D.querySelector(".od-crumb"); if (o && /Downloads/.test(o.textContent) && C().openOD) C().openOD(downloadsScreen()); } catch (e) {} });
    }
  }, true);
  /* TV remote: "D" (or the yellow key) downloads the selected On Demand program */
  D.addEventListener("keydown", function (ev) {
    if (!(ev.key === "d" || ev.key === "D" || ev.keyCode === 405)) return;
    var a = ev.target && ev.target.tagName; if (a === "INPUT" || a === "TEXTAREA") return;
    var b = D.querySelector("#odlist .od-item.sel"), p = D.querySelector(".od-info [data-dl]");
    if (b && p) { ev.preventDefault(); p.click(); }
  });
  W.CABLE_DL = { list: list, start: start, remove: remove, has: has, usage: usage, can: canDL,
    /* 2026-12-22, for the new On Demand / Home (beta/od.js, beta/beta.js): */
    queue: queue, queued: queued, state: state, onChange: onChange, play: play, idx: idxOf, mb: mb, screen: downloadsScreen };
})(window, document);
