import { vwHandle, VwStore } from "./vw.js";
// "watch" Worker script (2026-12-28, Chase). The site is static assets (wrangler.jsonc "assets"); assets are served first and
// this script only runs for paths no file matches. Its one job: /fb/<videoId>(.mp4) -> 302 to the CURRENT progressive MP4 of a
// public Facebook video, so Roku can play Facebook Watch On Demand rows (Ball in the Family) with its normal mp4 player.
//  - reads Facebook's public, signed-out embed page (plugins/video.php), no login, no cookies sent or kept
//  - redirect only: no video bytes are stored or proxied
//  - resolved URL kept in memory at most CACHE_MS (fbcdn links are signed and expire)
//  - 404 when it can't be resolved; every other path falls through to the static assets (unchanged 404s)
//  - HD when Facebook's HD file is H.264 (its tag says so), else the SD file (H.264); VP9/AV1 files are never used
// Web/app keep Facebook's official embedded player (app.js cbFbPlay); only Roku data points here (scripts/build_roku.py fbRoku).
const CACHE_MS = 4 * 60 * 1000;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const memo = new Map(); // id -> {u, q, at}

function unesc(s) {
  try { return JSON.parse('"' + s + '"'); } catch (e) { return ""; }
}

// Roku needs H.264: Facebook's HD file is sometimes VP9 or AV1 ("compressed_source", "av1_..."); its tag says h264 when it is.
function tagOf(u) {
  try {
    const q = new URL(u).searchParams;
    let t = q.get("tag") || "";
    try { t += " " + (JSON.parse(atob((q.get("efg") || "").replace(/-/g, "+").replace(/_/g, "/"))).vencode_tag || ""); } catch (e) {}
    return t.toLowerCase();
  } catch (e) { return ""; }
}
function h264ok(u, q) {
  const t = tagOf(u);
  if (/vp9|vp09|av1|hevc|h265/.test(t)) return false;
  return q === "hd" ? /h264/.test(t) : !/compressed_source/.test(t);
}

function pick(html, id) {
  // the player's own videoData block for this id first, then anywhere on the page
  let at = html.indexOf('"video_id":"' + id + '","is_live_stream"');
  const zones = at >= 0 ? [html.slice(at, at + 20000), html] : [html];
  for (const z of zones) {
    for (const [k, q] of [["hd_src", "hd"], ["browser_native_hd_url", "hd"], ["sd_src", "sd"], ["browser_native_sd_url", "sd"]]) {
      const m = z.match(new RegExp('"' + k + '":"(https:[^"]+)"'));
      if (m) {
        const u = unesc(m[1]);
        if (/^https:\/\/[^/]+\.fbcdn\.net\//.test(u) && !/\.mpd(\?|$)/.test(u) && h264ok(u, q)) return { u, q };
      }
    }
  }
  return null;
}

async function resolve(id) {
  const hit = memo.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit;
  const tries = [
    "https://www.facebook.com/plugins/video.php?href=" + encodeURIComponent("https://www.facebook.com/video.php?v=" + id) + "&show_text=false&width=1280",
    "https://www.facebook.com/plugins/video.php?href=" + encodeURIComponent("https://www.facebook.com/watch/?v=" + id) + "&show_text=false&width=1280",
  ];
  for (const url of tries) {
    try {
      const r = await fetch(url, {
        headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml", "Accept-Language": "en-US,en;q=0.9", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "iframe" },
        redirect: "manual",
      });
      if (r.status !== 200) continue;
      const p = pick(await r.text(), id);
      if (p) {
        const v = { u: p.u, q: p.q, at: Date.now() };
        memo.set(id, v);
        if (memo.size > 500) memo.delete(memo.keys().next().value);
        return v;
      }
    } catch (e) {}
  }
  memo.delete(id);
  return null;
}

// /ads/* (unlisted commercials played by <video> on iPhone/Safari, TVs and Roku): static assets ignore Range and answer 200,
// but iOS Safari only plays media from servers that answer byte ranges (206). wrangler.jsonc run_worker_first ["/ads/*"]
// sends these paths here first; the file still comes from the static assets, sliced to the requested range.
async function adsRange(request, env) {
  const rg = request.headers.get("Range");
  const plain = new Request(request.url, { method: request.method === "HEAD" ? "HEAD" : "GET" });
  const r = await env.ASSETS.fetch(plain);
  if (r.status !== 200) return r;
  const h = new Headers(r.headers);
  h.set("Accept-Ranges", "bytes");
  h.set("Access-Control-Allow-Origin", "*");
  const m = rg && /^bytes=(\d*)-(\d*)$/.exec(rg.trim());
  if (!m || request.method === "HEAD") return new Response(r.body, { status: 200, headers: h });
  const buf = await r.arrayBuffer();
  const n = buf.byteLength;
  let a, b;
  if (m[1] === "") { const k = parseInt(m[2] || "0", 10); a = Math.max(0, n - k); b = n - 1; }
  else { a = parseInt(m[1], 10); b = m[2] === "" ? n - 1 : Math.min(parseInt(m[2], 10), n - 1); }
  if (!(a <= b) || a >= n) { h.set("Content-Range", "bytes */" + n); h.delete("Content-Length"); return new Response(null, { status: 416, headers: h }); }
  h.set("Content-Range", "bytes " + a + "-" + b + "/" + n);
  h.set("Content-Length", String(b - a + 1));
  return new Response(buf.slice(a, b + 1), { status: 206, headers: h });
}


// /od/<slug>/<name>.ts (2026-12-30): long On Demand titles too big for static assets (25 MiB/file) and git keep their HLS
// playlist here as a static file (od/<slug>/index.m3u8, relative segment names) and their .ts segments on the GitHub
// release "od-media-<slug>" (made by .github/workflows/od-media-release.yml). A segment path that matches no static file
// lands here: fetched from the release with CORS (web hls.js) and kept in the edge cache, so Roku/web read one fast host.
// 2026-12-30 hardening (Roku On Demand dropped back to the menu mid-movie and on resume): a GitHub hiccup used to become
// a 404, which Roku's HLS player skips and then reports as the end of the title ("finished" -> back to On Demand).
// Now: each origin fetch is retried (3 tries, 8 s for headers), a failure answers 503 + Retry-After (retried, never "end
// of stream"), byte ranges work on a miss too, and every request keeps the next 3 segments warm in this edge's cache
// (read-ahead, 2 since 2026-12-30 evening), so a slow or failed origin fetch is retried long before the player needs it.
// Read-ahead bodies stream into the cache; the one segment a player is waiting on is read whole and length-checked first.
const OD_CV = "v3"; // cache-key version: bump to drop every cached segment at every edge
const OD_AHEAD = 2; // segments kept warm ahead of the one being played
function odHdr(len) {
  const h = new Headers();
  h.set("Content-Type", "video/mp2t");
  h.set("Cache-Control", "public, max-age=31536000, immutable");
  h.set("Access-Control-Allow-Origin", "*");
  h.set("Accept-Ranges", "bytes");
  h.set("Content-Length", String(len));
  return h;
}
function odKey(origin, slug, name, cv) { return new Request(origin + "/od/" + slug + "/" + name + "?cv=" + (cv || OD_CV), { method: "GET" }); }
let odLastErr = "";
// Packed titles (2026-12-30, .github/workflows/od-hls-batch.yml): a title's segments are concatenated into 1-3 big .ts files
// on a release (hundreds of tiny assets per title don't scale: 1000 assets per release + upload rate limits). The static
// od/<slug>/idx.json says where each segment is: {t: release tag, f: [pack file names], s: [[pack, offset, length], ...]};
// sNNNN.ts = s[NNNN]. The origin fetch is then a byte range of the pack (206, exact length), cached as that segment
// like any other, so players still see ordinary one-file-per-segment HLS. Slugs with no idx.json are the old layout
// (one asset per segment on release od-media-<slug>), unchanged.
const odIdx = new Map(); // slug -> {v: idx or null, at}
async function odIdxGet(env, origin, slug) {
  const c = odIdx.get(slug);
  if (c && (c.v || Date.now() - c.at < 60000)) return c.v;
  let v = null;
  try {
    const r = await env.ASSETS.fetch(new Request(origin + "/od/" + slug + "/idx.json"));
    if (r.status === 200) { const j = await r.json(); if (j && j.t && j.f && j.s) v = j; } else { try { await r.body?.cancel(); } catch (e) {} }
  } catch (e) {}
  odIdx.set(slug, { v, at: Date.now() });
  return v;
}
async function odOrigin(slug, name) { // the release's 200 (or exact 206 for a packed title) response, body not read yet; null after 3 tries
  let u = "https://github.com/chasebdillard-ai/cable/releases/download/od-media-" + slug + "/" + name, want = 0;
  const hd = { "User-Agent": "cable-watch-worker" }, ix = (odIdx.get(slug) || {}).v;
  if (ix) {
    const m = name.match(/^s(\d{4,5})\.ts$/), e = m && ix.s[+m[1]];
    if (!e) { odLastErr = "no such segment"; return null; }
    u = "https://github.com/chasebdillard-ai/cable/releases/download/" + ix.t + "/" + ix.f[e[0]];
    hd.Range = "bytes=" + e[1] + "-" + (e[1] + e[2] - 1);
    want = e[2];
  }
  for (let i = 0; i < 3; i++) {
    try {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 8000); // headers within 8 s
      const r = await fetch(u, { redirect: "follow", signal: ac.signal, headers: hd });
      clearTimeout(t);
      const cl = +(r.headers.get("Content-Length") || 0);
      if (r.body && (want ? r.status === 206 && cl === want : r.status === 200 && cl > 0)) return r;
      odLastErr = "status " + r.status;
      try { await r.body?.cancel(); } catch (e) {}
      if (r.status === 404) return null; // not on the release: no point retrying
    } catch (e) { odLastErr = "exc " + String(e && e.message || e).slice(0, 120); }
    await new Promise((res) => setTimeout(res, 300 * (i + 1)));
  }
  return null;
}
// a segment from the release, streamed (no buffering: many viewers on one isolate must not run it out of memory);
// the cache copy is a tee of the same stream, and the cache drops it if the body arrives short of its Content-Length
async function odFill(ctx, origin, slug, name, wantBody, cv) {
  const cache = caches.default, key = odKey(origin, slug, name, cv);
  const hit = await cache.match(key);
  if (hit) { if (!wantBody) { try { await hit.body?.cancel(); } catch (e) {} } return hit; }
  if (!wantBody) {
    const r = await odOrigin(slug, name);
    if (!r) return null;
    const len = +r.headers.get("Content-Length");
    await cache.put(key, new Response(r.body, { status: 200, headers: odHdr(len) })); // cache drops a short body
    return true;
  }
  // the segment a player is waiting for (one ~4-8 MB file): read it whole and check its length BEFORE answering, so a GitHub
  // body cut mid-way is retried here instead of reaching the Roku as a short 200 (2026-12-30 evening; one viewer = one
  // segment in memory at a time, the read-ahead above stays streamed)
  for (let i = 0; i < 3; i++) {
    const r = await odOrigin(slug, name);
    if (!r) return null;
    const len = +r.headers.get("Content-Length");
    try {
      const buf = await r.arrayBuffer();
      if (buf.byteLength === len) {
        ctx.waitUntil(cache.put(key, new Response(buf.slice(0), { status: 200, headers: odHdr(len) })).catch(() => {}));
        return new Response(buf, { status: 200, headers: odHdr(len) });
      }
      odLastErr = "short body " + buf.byteLength + "/" + len;
    } catch (e) { odLastErr = "body " + String(e && e.message || e).slice(0, 100); }
  }
  return null;
}
function odNext(name, k) { // cf007.ts -> cf008.ts (same digit width)
  const m = name.match(/^(.*?)(\d+)\.ts$/);
  if (!m) return null;
  const n = String(+m[2] + k);
  return m[1] + (n.length < m[2].length ? "0".repeat(m[2].length - n.length) + n : n) + ".ts";
}
async function odAhead(ctx, origin, slug, name, cv) {
  for (let k = 1; k <= OD_AHEAD; k++) {
    const nx = odNext(name, k);
    if (!nx) return;
    try { const r = await odFill(ctx, origin, slug, nx, false, cv); if (!r) return; } catch (e) { return; }
  }
}
function odRange(buf, range, h) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range || "");
  const n = buf.byteLength;
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let a, b;
  if (m[1] === "") { a = Math.max(0, n - +m[2]); b = n - 1; } else { a = +m[1]; b = m[2] === "" ? n - 1 : Math.min(+m[2], n - 1); }
  if (a > b || a >= n) { h.set("Content-Range", "bytes */" + n); h.delete("Content-Length"); return new Response(null, { status: 416, headers: h }); }
  h.set("Content-Range", "bytes " + a + "-" + b + "/" + n);
  h.set("Content-Length", String(b - a + 1));
  return new Response(buf.slice(a, b + 1), { status: 206, headers: h });
}
async function odSeg(request, ctx, slug, name) {
  const u = new URL(request.url), origin = u.origin;
  if (odEnv) await odIdxGet(odEnv, origin, slug); // packed title? (cached per isolate)
  // ?cold=<tag> (tests only): a separate cache key, to exercise the cold GitHub path at any edge without touching viewers' copies
  const ct = u.searchParams.get("cold"), cv = ct && /^[a-z0-9]{1,16}$/.test(ct) ? OD_CV + "-t" + ct : OD_CV;
  const cache = caches.default, key = odKey(origin, slug, name, cv);
  ctx.waitUntil(odAhead(ctx, origin, slug, name, cv).catch(() => {}));
  const range = request.headers.get("Range");
  let hit = await cache.match(key);
  if (hit && range) {
    const ranged = await cache.match(new Request(key.url, { headers: { Range: range } }));
    if (ranged && ranged.status === 206) return ranged;
  }
  if (!hit) {
    hit = await odFill(ctx, origin, slug, name, true, cv);
    if (!hit) return new Response("segment temporarily unavailable", { status: 503, headers: { "X-OD-Err": odLastErr, "Retry-After": "1", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } });
  }
  if (request.method === "HEAD") return new Response(null, { status: 200, headers: hit.headers });
  if (range) {
    const buf = await hit.arrayBuffer();
    const r = odRange(buf, range, new Headers(hit.headers));
    if (r) return r;
    return new Response(buf, { status: 200, headers: odHdr(buf.byteLength) });
  }
  return hit;
}


// 2026-12-30 debug (temporary): every /od/ request (playlist + segments) is logged with UA, range, status, bytes actually
// delivered (or "abort" when the player hung up early), ms and colo, kept in the OdLog Durable Object (last 3000 lines),
// readable at /od-dbg/f74a00ccec1b. Remove when On Demand is settled.
let odEnv = null;
function odLog(ctx, line) { // one line to the OdLog Durable Object (global, so the Roku's colo doesn't matter)
  try {
    if (!odEnv || !odEnv.ODLOG) return;
    const st = odEnv.ODLOG.get(odEnv.ODLOG.idFromName("od"));
    ctx.waitUntil(st.fetch("https://odlog/add", { method: "POST", body: line }).catch(() => {}));
  } catch (e) {}
}
export class OdLog {
  constructor(state) { this.state = state; this.lines = null; this.vw = null; }
  async fetch(req) {
    // 2026-12-31: the instance named "vw" is the show-viewership store (vw.js); requests to it use the host "vw"
    if (new URL(req.url).hostname === "vw") { if (!this.vw) this.vw = new VwStore(this.state); return this.vw.fetch(req); }
    if (!this.lines) this.lines = (await this.state.storage.get("l")) || [];
    if (req.method === "POST" && req.headers.get("X-Clear") === "1") {
      this.lines = [];
      this.state.storage.put("l", this.lines);
      return new Response("cleared", { headers: { "Cache-Control": "no-store" } });
    }
    if (req.method === "POST" && req.headers.get("X-Batch") === "1") {
      for (const l of (await req.text()).split("\n")) this.lines.push(l);
      if (this.lines.length > 3000) this.lines.splice(0, this.lines.length - 3000);
      this.state.storage.put("l", this.lines);
      return new Response("ok");
    }
    if (req.method === "POST") {
      this.lines.push(await req.text());
      if (this.lines.length > 3000) this.lines.splice(0, this.lines.length - 3000);
      this.state.storage.put("l", this.lines); // write-coalesced
      return new Response("ok");
    }
    return new Response(this.lines.join("\n") + "\n", { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  // only the "vw" instance ever sets an alarm (its once-a-minute screen-minute count + save)
  async alarm() { if (!this.vw) this.vw = new VwStore(this.state); return this.vw.alarm(); }
}
function odTrack(ctx, request, resp, t0, tag) {
  const cf = request.cf || {}, u = new URL(request.url);
  const ua = (request.headers.get("User-Agent") || "").slice(0, 60), rg = request.headers.get("Range") || "-";
  const ip = (request.headers.get("CF-Connecting-IP") || "").replace(/[.:][^.:]*$/, ".x");
  const head = new Date().toISOString().slice(11, 23) + " " + (cf.colo || "?") + " " + ip + " " + u.pathname.replace(/^\/od\//, "") +
    " " + request.method + " rg=" + rg + " st=" + resp.status + " cl=" + (resp.headers.get("Content-Length") || "-") + " hdr=" + (Date.now() - t0) + "ms" + (tag ? " " + tag : "");
  if (!resp.body || request.method === "HEAD") { odLog(ctx, head + " ua=" + ua); return resp; }
  // the copy keeps the exact Content-Length on the wire (FixedLengthStream): a plain ReadableStream made the reply chunked
  // with no length (seen 2026-12-30 evening), so the Roku could not tell a cut segment from a whole one
  const cl = +(resp.headers.get("Content-Length") || 0);
  const ts = cl > 0 ? new FixedLengthStream(cl) : new TransformStream();
  const rd = resp.body.getReader(), wr = ts.writable.getWriter();
  let n = 0;
  const pump = (async () => {
    try {
      for (;;) {
        const x = await rd.read();
        if (x.done) break;
        try { await wr.write(x.value); } catch (e) { odLog(ctx, head + " ABORT sent=" + n + " tot=" + (Date.now() - t0) + "ms ua=" + ua); try { await rd.cancel(); } catch (e2) {} return; }
        n += x.value.byteLength;
      }
      await wr.close();
      odLog(ctx, head + " sent=" + n + " tot=" + (Date.now() - t0) + "ms ua=" + ua);
    } catch (e) {
      odLog(ctx, head + " ERR=" + String(e && e.message || e).slice(0, 80) + " sent=" + n + " ua=" + ua);
      try { await wr.abort(e); } catch (e2) {}
    }
  })();
  ctx.waitUntil(pump);
  return new Response(ts.readable, { status: resp.status, statusText: resp.statusText, headers: resp.headers });
}

// 2026-12-30: Tubi FAST channels send no CORS headers on their segments, so hls.js (Android/desktop/TV browsers) can't play them.
// /tubi/<channel uuid>.m3u8 and /tubip?u=<url> pass Tubi playlists, AES keys and segments through with CORS, rewriting every URI.
// Only https *.tubi.io / *.tubi.video targets are allowed. Roku and iPhone can keep using Tubi directly.
const TUBI_HOST = /(^|\.)(tubi\.io|tubi\.video)$/;
function tubiPx(origin, u) { return origin + "/tubip?u=" + encodeURIComponent(u); }
function tubiRewrite(text, base, origin) {
  return text.split("\n").map(function (line) {
    const l = line.trim();
    if (!l) return line;
    if (l.charAt(0) === "#") return line.replace(/URI="([^"]+)"/g, function (m, u) { return 'URI="' + tubiPx(origin, new URL(u, base).href) + '"'; });
    return tubiPx(origin, new URL(l, base).href);
  }).join("\n");
}
async function tubiProxy(request, target, origin) {
  const h = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "Content-Length, Content-Type" };
  let t;
  try { t = new URL(target); } catch (e) { return new Response("bad url", { status: 400, headers: h }); }
  if (t.protocol !== "https:" || !TUBI_HOST.test(t.hostname)) return new Response("forbidden", { status: 403, headers: h });
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("method not allowed", { status: 405, headers: h });
  const r = await fetch(t.href, { headers: { "User-Agent": request.headers.get("User-Agent") || "Mozilla/5.0" }, redirect: "follow" });
  const ct = r.headers.get("content-type") || "";
  if (/mpegurl/i.test(ct) || /\.m3u8$/i.test(new URL(r.url).pathname)) {
    const body = r.ok ? tubiRewrite(await r.text(), r.url, origin) : await r.text();
    return new Response(body, { status: r.status, headers: { ...h, "Content-Type": "application/vnd.apple.mpegurl", "Cache-Control": "no-store" } });
  }
  const oh = { ...h, "Content-Type": ct || "video/mp2t", "Cache-Control": r.headers.get("cache-control") || "public, max-age=60" };
  const cl = r.headers.get("content-length"); if (cl) oh["Content-Length"] = cl;
  return new Response(request.method === "HEAD" ? null : r.body, { status: r.status, headers: oh });
}

// 2026-12-31: Pluto TV channels (NCIS: Los Angeles 400). jmp2.uk/plu-<id> 302s to Pluto's stitcher, whose playlists only allow
// the pluto.tv origin (and the 302 has no CORS header), so hls.js in browsers can't open them. /pluto/<channel id>.m3u8 resolves
// jmp2.uk (UA okhttp/4.9.0) and serves the master with CORS; every playlist URI goes through /plutop?u=<url> (Pluto hosts only).
// Segments and AES keys on *.plutotv.net already send CORS *, so they stay direct (the Worker only relays small playlists).
const PLUTO_HOST = /(^|\.)(pluto\.tv|plutotv\.net)$/;
function plutoPx(origin, u) { return origin + "/plutop?u=" + encodeURIComponent(u); }
function plutoUri(u, base, origin, pl) {
  const a = new URL(u, base);
  return (pl || /\.m3u8$/i.test(a.pathname)) && PLUTO_HOST.test(a.hostname) ? plutoPx(origin, a.href) : a.href;
}
function plutoRewrite(text, base, origin) {
  return text.split("\n").map(function (line) {
    const l = line.trim();
    if (!l) return line;
    if (l.charAt(0) === "#") {
      const pl = /^#EXT-X-(MEDIA|I-FRAME-STREAM-INF)/i.test(l);
      return line.replace(/URI="([^"]+)"/g, function (m, u) { return 'URI="' + plutoUri(u, base, origin, pl) + '"'; });
    }
    return plutoUri(l, base, origin, false);
  }).join("\n");
}
async function plutoProxy(request, target, origin) {
  const h = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "Content-Length, Content-Type" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...h, "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS", "Access-Control-Allow-Headers": "*" } });
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("method not allowed", { status: 405, headers: h });
  let t;
  try { t = new URL(target); } catch (e) { return new Response("bad url", { status: 400, headers: h }); }
  const jmp = t.hostname === "jmp2.uk" && /^\/plu-[0-9a-f]{24}\.m3u8$/.test(t.pathname);
  if (t.protocol !== "https:" || !(jmp || PLUTO_HOST.test(t.hostname))) return new Response("forbidden", { status: 403, headers: h });
  let r;
  try { r = await fetch(t.href, { headers: { "User-Agent": "okhttp/4.9.0" }, redirect: "follow", cache: "no-store" }); }
  catch (e) { return new Response("pluto: " + String(e && e.message || e).slice(0, 80), { status: 502, headers: h }); }
  const ct = r.headers.get("content-type") || "";
  if (/mpegurl/i.test(ct) || /\.m3u8$/i.test(new URL(r.url).pathname)) {
    const body = r.ok ? plutoRewrite(await r.text(), r.url, origin) : await r.text();
    return new Response(request.method === "HEAD" ? null : body, { status: r.status, headers: { ...h, "Content-Type": "application/vnd.apple.mpegurl", "Cache-Control": "no-store" } });
  }
  const oh = { ...h, "Content-Type": ct || "application/octet-stream", "Cache-Control": "no-store" };
  const cl = r.headers.get("content-length"); if (cl) oh["Content-Length"] = cl;
  return new Response(request.method === "HEAD" ? null : r.body, { status: r.status, headers: oh });
}

// /mx/archive.org/download/<item>/<file> (2026-12-30 evening, Chase: archive.org loops buffered on Roku + iPhone while outside
// FAST channels played fine). archive.org caps ONE connection at roughly 3.5-6.5 Mbps, and our loop programs are single-connection
// progressive MP4 downloads, so on a home connection they stalled. This path serves the same file, byte for byte, by fetching each
// client byte range from archive.org as several parallel sub-ranges (MX_W pieces of MX_CS bytes in flight) and streaming them back
// in order: one client connection gets several archive.org connections' worth of speed.
//  - only archive.org: the path IS the archive.org URL minus "https://" (so Roku cbArt / app.js still see archive.org/download/)
//  - correct 200/206/416, Content-Range, Content-Length, Accept-Ranges, Content-Type; HEAD; open-ended and suffix ranges
//  - archive.org's redirect to the storage node is followed once and remembered per file for MX_TTL (re-resolved on failure)
//  - each piece is retried (3 tries, resuming where it stopped, re-resolving the node on the 2nd failure)
//  - whole aligned pieces go to the edge cache (viewers of one channel in one city ask for the same bytes at the same time)
//  - read-ahead is bounded (MX_W pieces) and paced by the client: a paused player costs at most MX_W*MX_CS of memory
// Workers Paid plan: 10,000 subrequests per request (1 MB pieces = ~10 GB per response), CPU limit default.
const MX_CS = 1 << 20, MX_W = 6, MX_IDLE = 5000, MX_TTL = 10 * 60 * 1000, MX_CV = "m1";
const MX_HOST = /^([a-z0-9-]+\.)*archive\.org$/;
const mxMemo = new Map(); // rest -> {u, n, ct, at}
const mxLog = []; // last 200 failures in this isolate (?mxlog=1 on any /mx/ URL)
function mxNote(s) { mxLog.push(new Date().toISOString().slice(11, 19) + " " + s); if (mxLog.length > 200) mxLog.shift(); }
function mxOk(u) { try { const x = new URL(u); return x.protocol === "https:" && MX_HOST.test(x.hostname); } catch (e) { return false; } }
function mxCors(h) {
  h.set("Access-Control-Allow-Origin", "*");
  h.set("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges, Content-Type");
  return h;
}
async function mxResolve(rest, force) {
  const c = mxMemo.get(rest);
  if (c && !force && Date.now() - c.at < MX_TTL) return c;
  let u = "https://archive.org/download/" + rest;
  for (let hop = 0; hop < 4; hop++) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 10000);
    let r;
    try { r = await fetch(u, { redirect: "manual", cache: "no-store", signal: ac.signal, headers: { Range: "bytes=0-0", "User-Agent": "cable-watch-worker" } }); }
    finally { clearTimeout(t); }
    if (r.status >= 300 && r.status < 400 && r.headers.get("Location")) {
      try { await r.body?.cancel(); } catch (e) {}
      const nu = new URL(r.headers.get("Location"), u).href;
      if (!mxOk(nu)) throw { st: 502, m: "redirect off archive.org" };
      u = nu; continue;
    }
    let n = 0;
    const cr = r.headers.get("Content-Range");
    if (r.status === 206 && cr) n = +(cr.split("/")[1] || 0);
    else if (r.status === 200) n = +(r.headers.get("Content-Length") || 0);
    const ct = r.headers.get("Content-Type") || "video/mp4";
    try { await r.body?.cancel(); } catch (e) {}
    if (r.status === 404 || r.status === 403 || r.status === 410) throw { st: r.status, m: "origin " + r.status };
    if (!n) throw { st: 502, m: "origin status " + r.status };
    const v = { u, n, ct: /^text\//.test(ct) ? "video/mp4" : ct, at: Date.now() };
    mxMemo.set(rest, v);
    if (mxMemo.size > 500) mxMemo.delete(mxMemo.keys().next().value);
    return v;
  }
  throw { st: 502, m: "too many redirects" };
}
function mxKey(origin, rest, k) { return new Request(origin + "/mx-c/" + MX_CV + "/" + k + "/" + rest, { method: "GET" }); }
// one piece [a, b]: fetched in the background, its bytes kept in arrival order; the writer reads them as they come
function mxPiece(ctx, st, rest, origin, a, b, ac) {
  const p = { a, b, parts: [], got: 0, done: false, err: null, w: null }, keep = [];
  const wake = () => { const f = p.w; p.w = null; if (f) f(); };
  const full = a % MX_CS === 0 && (b + 1) % MX_CS === 0, k = a / MX_CS;
  p.run = (async () => {
    if (full) {
      try {
        const hit = await Promise.race([caches.default.match(mxKey(origin, rest, k)), new Promise((s) => setTimeout(() => s(null), 1500))]); // a slow cache never holds the player up
        if (hit) {
          const buf = new Uint8Array(await hit.arrayBuffer());
          if (buf.byteLength === b - a + 1) { p.parts.push(buf); p.got = buf.byteLength; p.done = true; p.hit = 1; wake(); return; }
        }
      } catch (e) {}
    }
    let last = "";
    for (let i = 0; i < 6 && !ac.signal.aborted; i++) {
      try {
        if (i === 2) { const s2 = await mxResolve(rest, true); st.u = s2.u; }
        const from = a + p.got;
        // per-attempt watchdog: 8 s for headers, then at most MX_IDLE ms without a byte; a stalled archive.org connection is
        // dropped and the piece resumes from where it stopped on a new one (it never hangs the player)
        const at = new AbortController(), kill = () => at.abort();
        ac.signal.addEventListener("abort", kill);
        let tm = setTimeout(() => { last = "headers timeout"; at.abort(); }, 8000);
        const pet = () => { clearTimeout(tm); tm = setTimeout(() => { last = "stalled"; mxNote("stall " + a + "+" + p.got + " " + rest.slice(0, 50)); at.abort(); }, MX_IDLE); };
        try {
        // cache: "no-store": through Cloudflare's own cache a ranged miss on an .mp4 waits for Cloudflare to pull the WHOLE file from
        // archive.org over one connection (a far offset stalled for minutes); straight to archive.org every piece starts at once
        const r = await fetch(st.u, { signal: at.signal, cache: "no-store", redirect: "manual", headers: { Range: "bytes=" + from + "-" + b, "User-Agent": "cable-watch-worker" } });
        if (r.status !== 206) { last = "status " + r.status; try { await r.body?.cancel(); } catch (e) {} await new Promise((s) => setTimeout(s, 250 * (i + 1))); continue; }
        pet();
        const rd = r.body.getReader();
        for (;;) {
          const { done, value } = await rd.read();
          pet();
          if (done) break;
          if (value && value.byteLength) {
            const room = b - a + 1 - p.got;
            const v = value.byteLength > room ? value.subarray(0, room) : value;
            p.parts.push(v); if (full) keep.push(v); p.got += v.byteLength; wake();
            if (p.got >= b - a + 1) { try { rd.cancel(); } catch (e) {} break; }
          }
        }
        if (p.got >= b - a + 1) {
          p.done = true; wake();
          if (full) ctx.waitUntil(caches.default.put(mxKey(origin, rest, k), new Response(new Blob(keep), { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "public, max-age=21600" } })).catch(() => {}));
          return;
        }
        last = "short " + p.got + "/" + (b - a + 1);
        } finally { clearTimeout(tm); ac.signal.removeEventListener("abort", kill); }
      } catch (e) { if (!/timeout|stalled/.test(last)) last = String(e && e.message || e).slice(0, 80); }
    }
    p.err = last || "aborted"; if (!ac.signal.aborted) mxNote("piece fail " + a + "-" + b + " " + p.err + " " + rest.slice(0, 60)); wake();
  })();
  return p;
}
async function luraResolve(vid, ack) {
  const h = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
  try {
    const r = await fetch("https://tkx.mp.lura.live/rest/v2/mcp/video/" + vid + "?anvack=" + ack, { cache: "no-store", headers: { "User-Agent": "Mozilla/5.0" } });
    const t = await r.text();
    const j = JSON.parse(t.slice(t.indexOf("(") + 1, t.lastIndexOf(")")));
    const u = ((j.published_urls || []).find((p) => p && p.embed_url) || {}).embed_url;
    if (!u || !/^https:\/\/[a-z0-9.-]+\.lura\.live\//.test(u)) return new Response("lura: no stream", { status: 502, headers: h });
    return new Response(null, { status: 302, headers: { ...h, Location: u } });
  } catch (e) {
    return new Response("lura: " + String(e && e.message || e).slice(0, 80), { status: 502, headers: h });
  }
}
async function mxServe(request, ctx, url) {
  const h0 = mxCors(new Headers());
  if (request.method === "OPTIONS") { h0.set("Access-Control-Allow-Headers", "Range"); h0.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS"); return new Response(null, { status: 204, headers: h0 }); }
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("method not allowed", { status: 405, headers: h0 });
  const rest = url.pathname.slice("/mx/archive.org/download/".length);
  // 2026-12-31 health audit: only a real dot segment ("." / "..", also %2e-encoded) is refused. The old rest.includes("..")
  // refused every archive.org file or item with ".." in its NAME ("In Search Of...", "The Glory That Was...", "Romeo + Juliet"
  // on Cable Millennials): 764 live loop slots on 48 channels + 462 On Demand rows got a 400 (Roku plays the proxy URL only).
  if (!/^[^/]+\/.+/.test(rest) || rest.split("/").some((sg) => { let d = sg; try { d = decodeURIComponent(sg); } catch (e) {} return d === "." || d === ".."; })) return new Response("bad path", { status: 400, headers: h0 });
  let st;
  try { st = await mxResolve(rest, false); }
  catch (e) {
    mxNote("resolve " + (e && (e.m || e.message) || e) + " " + rest.slice(0, 60));
    // anything we can't resolve goes straight to archive.org (the player follows the redirect: as before the proxy)
    if (e && e.st >= 500 || !(e && e.st)) return new Response(null, { status: 302, headers: mxCors(new Headers({ Location: "https://archive.org/download/" + rest + url.search, "Cache-Control": "no-store" })) });
    return new Response("not found", { status: e.st, headers: h0 });
  }
  const n = st.n, h = mxCors(new Headers());
  h.set("Content-Type", st.ct); h.set("Accept-Ranges", "bytes"); h.set("Cache-Control", "public, max-age=3600, no-transform");
  if (url.searchParams.get("mxlog") === "1") return Response.json({ log: mxLog, memo: mxMemo.size }, { headers: h0 });
  if (url.searchParams.get("mxinfo") === "1") return Response.json({ node: new URL(st.u).hostname, n, ct: st.ct, age: Math.round((Date.now() - st.at) / 1000) }, { headers: h0 });
  const rg = (request.headers.get("Range") || "").trim(), m = /^bytes=(\d*)-(\d*)$/.exec(rg);
  let A = 0, B = n - 1, part = false;
  if (m && !(m[1] === "" && m[2] === "")) {
    if (m[1] === "") { A = Math.max(0, n - +m[2]); } else { A = +m[1]; if (m[2] !== "") B = Math.min(+m[2], n - 1); }
    if (A >= n || A > B) { h.set("Content-Range", "bytes */" + n); return new Response(null, { status: 416, headers: h }); }
    part = true;
  }
  h.set("Content-Length", String(B - A + 1));
  if (part) h.set("Content-Range", "bytes " + A + "-" + B + "/" + n);
  const status = part ? 206 : 200;
  if (request.method === "HEAD") return new Response(null, { status, headers: h });
  const W = Math.min(16, Math.max(1, +(url.searchParams.get("mxw") || MX_W))), origin = url.origin;
  // FixedLengthStream (not TransformStream): Cloudflare keeps our Content-Length on the reply (Roku and Safari want it); a body cut short
  // by a failed piece is an error for the player, which re-requests from where it stopped
  const ac = new AbortController(), ts = new FixedLengthStream(B - A + 1), wr = ts.writable.getWriter();
  // piece edges: to the next MX_CS boundary first, then whole aligned pieces (cacheable), then the tail
  const edges = [];
  for (let a = A; a <= B;) { const e = Math.min(B, (Math.floor(a / MX_CS) + 1) * MX_CS - 1); edges.push([a, e]); a = e + 1; }
  const pump = (async () => {
    const live = [];
    let next = 0;
    const fill = () => { while (next < edges.length && live.length < W) { live.push(mxPiece(ctx, st, rest, origin, edges[next][0], edges[next][1], ac)); next++; } };
    try {
      fill();
      while (live.length) {
        const p = live[0];
        let i = 0;
        for (;;) {
          while (i < p.parts.length) { const v = p.parts[i]; p.parts[i++] = null; await wr.write(v); }
          if (p.err) throw new Error("piece " + p.a + ": " + p.err);
          if (p.done && i >= p.parts.length) break;
          await new Promise((s) => { p.w = s; if (p.parts.length > i || p.done || p.err) { p.w = null; s(); } });
        }
        live.shift(); fill();
      }
      await wr.close();
    } catch (e) {
      if (!/disconnect|cancel|abort|closed/i.test(String(e && e.message || e))) mxNote("pump " + String(e && e.message || e).slice(0, 120));
      ac.abort();
      try { await wr.abort(e); } catch (e2) {}
    }
  })();
  ctx.waitUntil(pump);
  return new Response(ts.readable, { status, headers: h });
}

export default {
  async fetch(request, env, ctx) {
    odEnv = env;
    let url = new URL(request.url);
    // 2026-12-31 launch: the old app lives at /classic/ (classic/index.html, a copy of the old root page with its relative
    // paths unchanged). Every other /classic/<path> is the root's <path> (app.js, data/, logos/, perks.json, sw.js ...), so
    // the old app runs as before from one folder down. Assets are served first, so this only runs for paths that are not files.
    if (url.pathname.startsWith("/classic/")) {
      const u2 = new URL(url.toString()); u2.pathname = url.pathname.slice(8) || "/";
      request = new Request(u2.toString(), request); url = u2;
    }
    if (url.pathname.startsWith("/mx/archive.org/download/")) return mxServe(request, ctx, url);
    // 2026-12-31 show viewership + Viewership dashboard telemetry (vw.js): POST /vw/e from every screen, owner-only reads
    if (url.pathname.startsWith("/vw/")) return vwHandle(request, env, ctx, url);
    if (url.pathname === "/od-dbg/f74a00ccec1b") return env.ODLOG.get(env.ODLOG.idFromName("od")).fetch("https://odlog/read");
    // 2026-12-31 Roku 5.0.2 device diagnostics (roku-src/components/Dbg.brs): the sideloaded channel POSTs batches of
    // text lines (keys, real focus chain, OK targets, errors); GET reads the last 3000 lines, ?clear=1 empties it.
    // Same OdLog Durable Object class as /od-dbg, its own instance ("rk"); no new binding or migration.
    if (url.pathname === "/rk-dbg/1ddf4e8e7f7a") {
      const st = env.ODLOG.get(env.ODLOG.idFromName("rk"));
      if (request.method === "POST") {
        const body = (await request.text()).slice(0, 32000);
        const ip = (request.headers.get("CF-Connecting-IP") || "").replace(/[.:][^.:]*$/, ".x");
        const lines = body.split("\n").filter((l) => l.trim()).map((l) => l.slice(0, 400));
        if (lines.length) await st.fetch("https://odlog/add", { method: "POST", headers: { "X-Batch": "1" }, body: lines.join("\n") });
        return new Response("ok " + lines.length + " " + ip, { headers: { "Cache-Control": "no-store" } });
      }
      if (url.searchParams.get("clear") === "1") return st.fetch("https://odlog/clear", { method: "POST", headers: { "X-Clear": "1" } });
      return st.fetch("https://odlog/read");
    }
    // 2026-12-31 ntfy relay for the phone remote / TV pairing (rlink.js): ntfy.sh answers 403 to any POST that carries a web
    // page's Origin, so browsers post here and the Worker forwards the same text body without one. Only Cable's own topics
    // (pairing codes and the HMAC-signed remote links), small bodies, cache=no passed through. No storage here.
    if (url.pathname.startsWith("/nr/")) {
      const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "no-store" };
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      const tp = url.pathname.slice(4);
      if (request.method !== "POST" || !/^(cable-pair-[A-Z0-9]{6}|cbl[0-9a-f]{32}[cs])$/.test(tp)) return new Response("bad request", { status: 400, headers: cors });
      const body = await request.text();
      if (!body || body.length > 4096) return new Response("bad body", { status: 413, headers: cors });
      const r = await fetch("https://ntfy.sh/" + tp + (url.searchParams.get("cache") === "no" ? "?cache=no" : ""), { method: "POST", body, headers: { "Content-Type": "text/plain" } });
      return new Response(await r.text(), { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
    }
    const os = url.pathname.match(/^\/od\/([a-z0-9-]{2,40})\/([a-z0-9_-]{1,40}\.ts)$/);
    if (os && (request.method === "GET" || request.method === "HEAD")) {
      const t0 = Date.now();
      const a = await env.ASSETS.fetch(request);
      if (a.status !== 404) return odTrack(ctx, request, a, t0, "asset");
      let r;
      try { r = await odSeg(request, ctx, os[1], os[2]); } catch (e) { odLog(ctx, "EXC " + url.pathname + " " + String(e && e.message || e).slice(0, 120)); throw e; }
      return odTrack(ctx, request, r, t0, "");
    }
    if (url.pathname.startsWith("/roku/v2/od3/i/")) { // which item chunk the Roku read (temporary, with the On Demand log)
      const t0 = Date.now();
      return odTrack(ctx, request, await env.ASSETS.fetch(request), t0, "item");
    }
    if (url.pathname.startsWith("/od/") && url.pathname.endsWith(".m3u8")) {
      const t0 = Date.now();
      // playlists get CORS too (2026-12-30): the segments always had it, but a page on another origin (TV app shells,
      // test pages) running hls.js could not read the playlist itself
      const a = await env.ASSETS.fetch(request), pr = new Response(a.body, a);
      pr.headers.set("Access-Control-Allow-Origin", "*");
      return odTrack(ctx, request, pr, t0, "pl");
    }
    // 2026-12-31 health audit: /lura/<video id>/<anvack>.m3u8 = a Lura (Anvato) live channel (WGN 9, CW39, KXAN). The old app
    // resolved "lura:<id>:<ack>" in the browser; Prism and Roku play plain URLs, so those channels never started there. The
    // Worker asks Lura for a fresh tokenized master playlist (its token lives ~90 s, so never cached) and redirects to it;
    // Lura's playlists and segments already send CORS. The player keeps using this URL, so every tune gets a new token.
    const lu = url.pathname.match(/^\/lura\/([A-Za-z0-9]{8,40})\/([A-Za-z0-9]{8,64})\.m3u8$/);
    if (lu) return luraResolve(lu[1], lu[2]);
    const tb = url.pathname.match(/^\/tubi\/([0-9a-f-]{36})\.m3u8$/);
    if (tb) return tubiProxy(request, "https://live-manifest.production-public.tubi.io/live/" + tb[1] + "/playlist.m3u8", url.origin);
    if (url.pathname === "/tubip") return tubiProxy(request, url.searchParams.get("u") || "", url.origin);
    const pl = url.pathname.match(/^\/pluto\/([0-9a-f]{24})\.m3u8$/);
    if (pl) return plutoProxy(request, "https://jmp2.uk/plu-" + pl[1] + ".m3u8", url.origin);
    if (url.pathname === "/plutop") return plutoProxy(request, url.searchParams.get("u") || "", url.origin);
    if (url.pathname.startsWith("/ads/") && (request.method === "GET" || request.method === "HEAD")) return adsRange(request, env);
    const m = url.pathname.match(/^\/fb\/(\d{5,25})(?:\.mp4)?\/?$/);
    if (!m) return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("method not allowed", { status: 405 });
    const v = await resolve(m[1]);
    const h = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };
    if (!v) return new Response("not found", { status: 404, headers: { ...h, "Content-Type": "text/plain" } });
    if (url.searchParams.get("info") === "1") return Response.json({ id: m[1], q: v.q, age: Math.round((Date.now() - v.at) / 1000) }, { headers: h });
    return new Response(null, { status: 302, headers: { ...h, Location: v.u, "X-Cable-Q": v.q } });
  },
};
