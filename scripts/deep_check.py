#!/usr/bin/env python3
"""Deep health check: every channel, every source. For HLS: manifest + CORS + ffprobe for video/audio streams.
For seq channels: YouTube oEmbed of each video. For web: reachability."""
import json, re, ssl, subprocess, sys, urllib.request, urllib.error, concurrent.futures as cf, time
ORIGIN = "https://chasebdillard-ai.github.io"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
ctx = ssl.create_default_context()

def get(url, t=12, n=200000):
    r = urllib.request.Request(url, headers={"User-Agent": UA, "Origin": ORIGIN, "Referer": ORIGIN + "/"})
    with urllib.request.urlopen(r, timeout=t, context=ctx) as x:
        return x.status, dict(x.headers), x.read(n), x.geturl()

def resolve_lura(u):
    _, vid, ack = u.split(":")[:3]
    s, h, b, _ = get(f"https://tkx.mp.lura.live/rest/v2/mcp/video/{vid}?anvack={ack}")
    t = b.decode("utf8", "ignore"); j = json.loads(t[t.index("(") + 1:t.rindex(")")])
    for p in j.get("published_urls", []):
        if p.get("embed_url"): return p["embed_url"]
    raise Exception("lura no url")

def probe(u):
    if u.startswith("lura:"): u = resolve_lura(u)
    if not u.startswith("http"): return {"ok": None, "why": "scheme " + u.split(":")[0]}
    try:
        s, h, b, fu = get(u)
    except urllib.error.HTTPError as e:
        return {"ok": False, "why": f"HTTP {e.code}"}
    except Exception as e:
        return {"ok": False, "why": str(e)[:60]}
    acao = h.get("Access-Control-Allow-Origin") or h.get("access-control-allow-origin")
    txt = b[:4000].decode("utf8", "ignore")
    is_m3u = "#EXTM3U" in txt
    cmd = ["ffprobe", "-v", "error", "-extension_picky", "0", "-rw_timeout", "15000000", "-user_agent", UA,
           "-headers", f"Origin: {ORIGIN}\r\n", "-show_entries", "stream=codec_type", "-of", "csv=p=0", fu]
    try:
        o = subprocess.run(cmd, capture_output=True, text=True, timeout=40)
        types = set(o.stdout.split())
        err = o.stderr.strip().splitlines()[-1][:80] if o.stderr.strip() else ""
    except subprocess.TimeoutExpired:
        types, err = set(), "ffprobe timeout"
    return {"ok": bool(types), "video": "video" in types, "audio": "audio" in types,
            "cors": acao in ("*", ORIGIN), "m3u": is_m3u, "why": err if not types else ""}

def oembed(v):
    try:
        get(f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={v}&format=json", 10, 2000); return 200
    except urllib.error.HTTPError as e: return e.code
    except Exception: return 0

def check(ch):
    r = {"n": ch["n"], "id": ch["id"], "name": ch["name"]}
    if ch.get("hls"):
        res = []
        for u in ch["hls"]:
            p = probe(u); p["u"] = u; res.append(p)
            if p.get("ok") and (p.get("video") or ch.get("radio")) and p.get("audio"): break
        r["kind"] = "hls"; r["src"] = res
        good = [p for p in res if p.get("ok")]
        r["status"] = "ok" if any(p.get("audio") and (p.get("video") or "radio" in json.dumps(ch.get("g", "")).lower() or ch.get("radio")) for p in good) else ("partial" if good else "down")
    elif ch.get("web"):
        r["kind"] = "web"
        w = ch["web"]
        m = re.search(r"list=([\w-]+)", w)
        try:
            if m:
                s, h, b, _ = get(f"https://www.youtube.com/feeds/videos.xml?playlist_id={m.group(1)}", 12, 50000)
                r["status"] = "ok" if b"<entry>" in b else "down"
            else:
                get(w, 12, 5000); r["status"] = "ok"
        except urllib.error.HTTPError as e: r["status"] = "down"; r["why"] = f"HTTP {e.code}"
        except Exception as e: r["status"] = "down"; r["why"] = str(e)[:60]
    elif ch.get("seq"):
        r["kind"] = "seq"; r["seq"] = ch["seq"]; r["status"] = "seq"
    else:
        r["kind"] = "none"; r["status"] = "down"
    return r

if __name__ == "__main__":
    d = json.load(open("live.json"))
    chs = d["ch"]
    out = []
    with cf.ThreadPoolExecutor(32) as ex:
        for r in ex.map(check, chs): out.append(r); print(r["n"], r["id"], r["status"], flush=True)
    # seq: oembed every video id
    cat = json.load(open("catalog.json"))
    V = cat["v"]
    ids = {}
    for r in out:
        if r["kind"] == "seq":
            for i in r["seq"]:
                v = V[i][0] if isinstance(V[i], list) else V[i]
                ids.setdefault(v, []).append(r["id"])
    with cf.ThreadPoolExecutor(32) as ex:
        codes = dict(zip(ids, ex.map(oembed, ids)))
    for r in out:
        if r["kind"] == "seq":
            vs = [(V[i][0] if isinstance(V[i], list) else V[i]) for i in r["seq"]]
            bad = [v for v in vs if codes.get(v) != 200]
            r["bad"] = [(v, codes.get(v)) for v in bad]; r["total"] = len(vs)
            r["status"] = "ok" if not bad else ("down" if len(bad) == len(vs) else "partial")
    json.dump(out, open("/workspace/work/deep_check.json", "w"), indent=1)
    import collections
    print(collections.Counter(r["status"] for r in out))
