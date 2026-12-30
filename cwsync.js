/* Cable "Continue Watching everywhere" (2026-12-19, Chase): On Demand resume points follow a member between every
   linked device, web AND Roku, through one 6-character Cable Sync link code.
   - Link: Settings > Sync profiles (the sync.js window) > Continue Watching everywhere. Generating or entering a
     profile sync code links this profile too (the payload carries the sender's link code, data.cwl). Roku links under
     Settings > Link Cable Sync with the same code.
   - Relay: ntfy.sh, topic "cbl-cw-" + first 28 hex of SHA-256("cable-cw-topic:" + CODE). Every device pulls the last
     12 h of the topic (ntfy.sh's cache), merges, and republishes the merged list only when it added something.
   - Envelope "cw1" (Roku-friendly; Roku's roEVPCipher has AES-CBC but no GCM tag): {"f":"cw1","iv","ct","mac"}, all
     base64url. ct = AES-256-CBC/PKCS#7 with key SHA-256("cable-cw-enc:" + CODE) and a random 16-byte iv;
     mac = HMAC-SHA256(key SHA-256("cable-cw-mac:" + CODE), iv || ct) (encrypt-then-MAC, checked before decrypting).
     The older profile sync (sync.js, AES-GCM, topic cbl-sync-) is untouched.
   - Plaintext: {"v":1,"r":{id:[pos,dur,t]}}: id is the catalog id (v[0]; "https://archive.org/download/" sent as "~"),
     pos/dur in seconds, t = unix seconds of the change; a removed item is [-1,0,t] (tombstone, kept 30 days).
     Newest t wins per item. Kept under ~2.6 KB so it stays one ntfy message (no attachment, which expires in 3 h).
   - Local data is app.js's own resume map (cable_resume_<account><profile>); app.js needs no change. Removals are found
     by comparing with the last merged copy (cable_cwbase_<account><profile>).
   ES5. The merge core is pure and runs in node for tests. */
(function (root) {
  "use strict";

  var PFX = "https://archive.org/download/", BUDGET = 2600, TOMB = 30 * 86400, CAP = 40;
  var AL = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

  /* ---------------- pure core ---------------- */
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function pack(id) { return id.indexOf(PFX) === 0 ? "~" + id.slice(PFX.length) : id; }
  function unpack(id) { return id.charAt(0) === "~" ? PFX + id.slice(1) : id; }
  function okCode(c) { c = String(c || "").toUpperCase(); if (c.length !== 6) return ""; for (var i = 0; i < 6; i++) if (AL.indexOf(c.charAt(i)) < 0) return ""; return c; }
  function ent(v) {
    if (!v || typeof v !== "object" || typeof v.length !== "number" || v.length < 3) return null;
    var p = +v[0], d = +v[1], t = +v[2];
    if (!isFinite(p) || !isFinite(d) || !isFinite(t) || t <= 0) return null;
    return p < 0 ? [-1, 0, Math.round(t)] : [Math.round(p), Math.round(Math.max(d, 0)), Math.round(t)];
  }
  function better(a, b) {                                  // newest t wins; tie: a removal, then the further position
    if (!a) return b; if (!b) return a;
    if (a[2] !== b[2]) return a[2] > b[2] ? a : b;
    if ((a[0] < 0) !== (b[0] < 0)) return a[0] < 0 ? a : b;
    return a[0] >= b[0] ? a : b;
  }
  // docs: list of {id: entry} maps (local ids, unpacked). Old tombstones expire.
  function merge(docs, now) {
    var out = {}, i, k, e;
    for (i = 0; i < docs.length; i++) {
      var d = docs[i] || {};
      for (k in d) if (own(d, k) && (e = ent(d[k]))) out[k] = better(out[k], e);
    }
    for (k in out) if (own(out, k) && out[k][0] < 0 && out[k][2] < now - TOMB) delete out[k];
    return out;
  }
  // this device's side: its resume map plus removals since the last merge (base)
  function localDoc(L, B, now) {
    var out = {}, k, e, n = 0, oldest = Infinity;
    L = L || {}; B = B || {};
    for (k in L) if (own(L, k) && (e = ent(L[k]))) { out[k] = e; n++; if (e[2] < oldest) oldest = e[2]; }
    for (k in B) if (own(B, k) && !own(out, k) && (e = ent(B[k]))) {
      if (e[0] < 0) out[k] = e;                                    // removal we already knew about
      else if (!(n >= CAP && e[2] <= oldest)) out[k] = [-1, 0, now]; // removed here (not just trimmed off the 40 newest)
    }
    return out;
  }
  // merged list -> new resume map for this device. Returns {map, changed}
  function applyTo(L, M) {
    var out = {}, k, changed = false, e, m;
    L = L || {};
    for (k in L) if (own(L, k)) out[k] = L[k];
    for (k in M) if (own(M, k)) {
      m = M[k]; e = ent(out[k]);
      if (m[0] < 0) { if (own(out, k) && (!e || e[2] <= m[2])) { delete out[k]; changed = true; } }
      else if (!e || m[2] > e[2]) { out[k] = [m[0], m[1], m[2]]; changed = true; }
    }
    return { map: out, changed: changed };
  }
  // what goes on the wire: newest first until the size budget, ids packed
  function wire(M) {
    var ks = Object.keys(M).sort(function (a, b) { return (M[b][2] - M[a][2]) || (a < b ? -1 : a > b ? 1 : 0); });
    var r = {}, len = 14;
    for (var i = 0; i < ks.length; i++) {
      var s = JSON.stringify(pack(ks[i])) + ":" + JSON.stringify(M[ks[i]]) + ",";
      if (len + s.length > BUDGET) continue;
      len += s.length; r[pack(ks[i])] = M[ks[i]];
    }
    return { v: 1, r: r };
  }
  function fromWire(doc) {
    var out = {};
    if (!doc || typeof doc.r !== "object" || !doc.r) return out;
    for (var k in doc.r) if (own(doc.r, k) && typeof k === "string" && k.length < 600) { var e = ent(doc.r[k]); if (e) out[unpack(k)] = e; }
    return out;
  }
  function canon(w) { var ks = Object.keys(w.r).sort(); return ks.map(function (k) { return JSON.stringify(k) + ":" + w.r[k].join(","); }).join("|"); }
  // one round: local map L, base B, remote docs (already decoded, unpacked) -> {map, changed, base, publish, wire}
  function round(L, B, remotes, now) {
    var Ld = localDoc(L, B, now), M = merge([Ld].concat(remotes), now), R = merge(remotes, now);
    var ap = applyTo(L, M), w = wire(M);
    return { map: ap.map, changed: ap.changed, base: M, wire: w, publish: canon(w) !== canon(wire(R)) && Object.keys(w.r).length > 0 };
  }

  var core = { pack: pack, unpack: unpack, okCode: okCode, merge: merge, localDoc: localDoc, applyTo: applyTo, wire: wire, fromWire: fromWire, round: round, canon: canon };
  if (typeof module !== "undefined" && module.exports) module.exports = core;

  /* ---------------- crypto (WebCrypto; node 18+ has it too) ---------------- */
  var C = root.crypto && root.crypto.subtle ? root.crypto : null;
  function te(s) { return new TextEncoder().encode(s); }
  function hex(buf) { var a = new Uint8Array(buf), s = ""; for (var i = 0; i < a.length; i++) s += (a[i] < 16 ? "0" : "") + a[i].toString(16); return s; }
  function b64u(buf) { var a = new Uint8Array(buf), s = ""; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function ub64(s) { s = String(s || "").replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; var r = atob(s), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function cat(a, b) { var o = new Uint8Array(a.length + b.length); o.set(a, 0); o.set(b, a.length); return o; }
  function keys(code) {
    var S = C.subtle;
    return Promise.all([S.digest("SHA-256", te("cable-cw-enc:" + code)), S.digest("SHA-256", te("cable-cw-mac:" + code)), S.digest("SHA-256", te("cable-cw-topic:" + code))]).then(function (h) {
      return Promise.all([S.importKey("raw", h[0], { name: "AES-CBC" }, false, ["encrypt", "decrypt"]), S.importKey("raw", h[1], { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"])]).then(function (k) {
        return { enc: k[0], mac: k[1], topic: "cbl-cw-" + hex(h[2]).slice(0, 28) };
      });
    });
  }
  function seal(K, obj) {
    var iv = C.getRandomValues(new Uint8Array(16));
    return C.subtle.encrypt({ name: "AES-CBC", iv: iv }, K.enc, te(JSON.stringify(obj))).then(function (ct) {
      ct = new Uint8Array(ct);
      return C.subtle.sign("HMAC", K.mac, cat(iv, ct)).then(function (mac) { return JSON.stringify({ f: "cw1", iv: b64u(iv), ct: b64u(ct), mac: b64u(mac) }); });
    });
  }
  function open(K, s) {
    var p; try { p = JSON.parse(s); } catch (e) { return Promise.resolve(null); }
    if (!p || p.f !== "cw1" || !p.iv || !p.ct || !p.mac) return Promise.resolve(null);
    var iv = ub64(p.iv), ct = ub64(p.ct);
    if (iv.length !== 16 || !ct.length || ct.length % 16) return Promise.resolve(null);
    return C.subtle.verify("HMAC", K.mac, ub64(p.mac), cat(iv, ct)).then(function (ok) {
      if (!ok) return null;
      return C.subtle.decrypt({ name: "AES-CBC", iv: iv }, K.enc, ct).then(function (pt) { try { return JSON.parse(new TextDecoder().decode(pt)); } catch (e) { return null; } });
    }).catch(function () { return null; });
  }
  core.keys = keys; core.seal = seal; core.open = open;

  if (typeof window === "undefined" || !C) return;

  /* ======================= browser part ======================= */
  var W = window, D = document, NTFY = "https://ntfy.sh/", SESS = "hvplus_session";
  if (W.CableCW) return;
  try { var css = D.createElement("style"); css.textContent = ".csy-cw{margin-top:14px}.csy-cw[hidden],.csy-cw .csy-btn[hidden]{display:none}"; (D.head || D.documentElement).appendChild(css); } catch (e) {}
  var busy = null, lastRun = 0, lastRaw = null, st = { msg: "", at: 0 };
  function lsg(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lss(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
  function rj(k, d) { try { var v = JSON.parse(lsg(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  // same scoping as app.js Cn(): account id ("guest" signed out) + profile suffix
  function scope() {
    var u = "guest"; try { var s = JSON.parse(lsg(SESS) || "null"); if (s && s.user && s.user.id) u = s.user.id; } catch (e) {}
    var p = ""; try { if (W.CABLE_PROFILES) p = W.CABLE_PROFILES.sfx(); } catch (e) {}
    return u + p;
  }
  function kRes() { return "cable_resume_" + scope(); }
  function kLink() { return "cable_cwlink_" + scope(); }
  function kBase() { return "cable_cwbase_" + scope(); }
  function code() { var l = rj(kLink(), null); return l && okCode(l.c) || ""; }
  function toast(m, ms) { try { if (W.CX && W.CX.toast) return W.CX.toast(m, ms); } catch (e) {} var t = D.getElementById("toast"); if (!t) return; t.textContent = m; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, ms || 2800); }
  function newCode() { var b = new Uint8Array(6), s = ""; C.getRandomValues(b); for (var i = 0; i < 6; i++) s += AL.charAt(b[i] % AL.length); return s; }

  function pull(K) {
    return fetch(NTFY + K.topic + "/json?poll=1&since=12h", { mode: "cors", credentials: "omit", cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.text();
    }).then(function (txt) {
      var msgs = txt.split("\n").map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } }).filter(function (j) { return j && j.event === "message" && typeof j.message === "string"; });
      return Promise.all(msgs.slice(-12).map(function (j) { return open(K, j.message); })).then(function (docs) { return docs.filter(Boolean).map(fromWire); });
    });
  }
  function push(K, w, keep) {
    return seal(K, w).then(function (body) { return fetch(NTFY + K.topic, { method: "POST", body: body, mode: "cors", credentials: "omit", keepalive: !!keep }); })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); });
  }
  // pull + merge + (maybe) publish. Resolves {n: items changed here, pushed}
  function run(opts) {
    opts = opts || {};
    var c = code(); if (!c) return Promise.resolve(null);
    if (busy) return busy;
    var rk = kRes(), bk = kBase();
    busy = keys(c).then(function (K) {
      return pull(K).then(function (remotes) {
        var now = Math.round(Date.now() / 1000), L = rj(rk, {}), res = round(L, rj(bk, null), remotes, now);
        if (kRes() !== rk) return null;                    // profile switched meanwhile
        if (res.changed) lss(rk, JSON.stringify(res.map));
        lss(bk, JSON.stringify(res.base));
        lastRaw = lsg(rk); lastRun = Date.now();
        var n = 0; if (res.changed) for (var k in res.map) if (!L[k] || L[k][2] !== res.map[k][2]) n++;
        st = { msg: "Synced " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), at: Date.now() };
        if (n) { try { W.dispatchEvent(new CustomEvent("cable-cw-synced", { detail: { n: n } })); } catch (e) {} }
        return (res.publish ? push(K, res.wire, opts.keep) : Promise.resolve()).then(function () { return { n: n, pushed: res.publish }; });
      });
    }).catch(function (e) { st = { msg: "Couldn't reach the relay (" + (e && e.message || "offline") + ")", at: Date.now() }; return null; })
      .then(function (r) { busy = null; return r; });
    return busy;
  }
  function link(c, quiet) {
    c = okCode(c); if (!c) return Promise.resolve(false);
    var was = code();
    lss(kLink(), JSON.stringify({ c: c, at: Date.now() }));
    if (was !== c) lss(kBase(), null);                       // a new group: nothing here counts as removed there
    return run().then(function (r) { if (!quiet) toast(r ? "Continue Watching linked \u00b7 " + c + (r.n ? " \u00b7 " + r.n + " updated" : "") : "Linked " + c + " \u00b7 will sync when the relay answers", 3200); return true; });
  }
  function unlink() { lss(kLink(), null); lss(kBase(), null); st = { msg: "", at: 0 }; toast("Continue Watching unlinked on this device"); }

  // when: shortly after start, whenever Cable comes back to the front, every 5 min if this device's list changed,
  // and when Cable goes to the background (so the other device sees where you stopped)
  function changed() { return lsg(kRes()) !== lastRaw; }
  setTimeout(function () { run(); }, 5000);
  setInterval(function () { if (!D.hidden && code() && changed()) run(); }, 5 * 6e4);
  D.addEventListener("visibilitychange", function () {
    if (!code()) return;
    if (D.hidden) { if (changed()) run({ keep: true }); }
    else if (Date.now() - lastRun > 6e4) run();
  });
  W.addEventListener("pagehide", function () { if (code() && changed()) run({ keep: true }); });

  // Settings row (TV remote reachable) -> the sync window, which has the Continue Watching section
  try {
    if (W.CX) {
      W.CX.row(function () { var c = code(); return ["cwsync", "Continue Watching everywhere (Roku too)", c ? "Linked \u00b7 " + c : "Link with a code"]; });
      W.CX.act("cwsync", function () { if (W.CableSync && W.CableSync.open) W.CableSync.open("cw"); else toast("Sync is still loading, try again in a moment"); });
    }
  } catch (e) {}

  W.CableCW = { code: code, link: link, unlink: unlink, run: run, newCode: newCode, okCode: okCode, status: function () { return st; }, core: core };
})(typeof globalThis !== "undefined" ? globalThis : this);
