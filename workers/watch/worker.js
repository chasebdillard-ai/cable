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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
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
