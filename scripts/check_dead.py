#!/usr/bin/env python3
"""Self-healing lineup checker for Cable.

Finds every on-demand style source (YouTube id, archive.org / direct video file)
that airs in live.json during the next N hours (seq channels, "ov" specials and
weekly "wk" rotation pools) plus a rotating slice of the On Demand catalog, checks
each one is still alive, and writes dead.json for heal.js to read.

  YouTube  -> https://www.youtube.com/oembed  (400/401/403/404 = dead)
  files    -> GET with Range: bytes=0-1 following redirects (403/404/410/451 = dead,
              non-.mp4 files must also send Access-Control-Allow-Origin, since they
              are played through hls.js)

Only definite answers mark a source dead. Timeouts, 429s and 5xx are "unsure" and
never change dead.json. Sources found dead earlier stay listed until a later run
sees them alive again, or until they have not been re-checked for 30 days.

Usage: python3 scripts/check_dead.py [--hours 48] [--catalog-slice 1500] [--out dead.json]
Standard library only.
"""
import argparse, json, os, re, sys, time, threading
import urllib.request, urllib.error, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
YT_RE = re.compile(r"^[\w-]{11}$")
FILE_RE = re.compile(r"\.(mp4|m4v|webm|mkv|mov|ogv|mp3|m4a)(\?|#|$)", re.I)
UA = "Mozilla/5.0 (X11; Linux x86_64) CableLineupCheck/1.0 (+https://github.com/chasebdillard-ai/cable)"
ORIGIN = "https://watch.cable-tv.workers.dev"
DEAD_YT = {400, 401, 403, 404}
DEAD_FILE = {401, 403, 404, 410, 451}


# ---------- what airs in the window ----------
def sl(d):  # cbSl in app.js: slot length rounded up to the 30-min grid
    return max(1, -(-(d - 5) // 1800)) * 1800


def pre_of(seq, V):  # cbPre in app.js
    p, G, c = [0], 0, 0
    for k, i in enumerate(seq):
        d = max(1, (V[i][2] if i < len(V) else 0) or 0)
        if k == 0:
            c = d
        elif c + d <= sl(c) + 5:
            p.append(G + c); c += d; continue
        else:
            G += sl(c); c = d
        p.append(G)
    p.append(G + sl(c))
    return p


def seq_window(ch, V, epoch, t0, t1):
    seq = ch["seq"]
    if not seq:
        return []
    pre = pre_of(seq, V)
    T = pre[-1]
    n = ((t0 - (ch.get("ep") or epoch)) % T + T) % T
    lo, hi = 0, len(seq) - 1
    while lo < hi:
        m = (lo + hi + 1) >> 1
        if pre[m] <= n: lo = m
        else: hi = m - 1
    k, start = lo, t0 - (n - pre[lo])
    out, guard = [], 0
    while start < t1 and guard < len(seq):  # one full loop at most
        out.append(seq[k])
        start += pre[k + 1] - pre[k]
        k = (k + 1) % len(seq)
        guard += 1
    return out


def collect(live, cat, hours, slice_n, now):
    V = cat["v"]
    t0, t1 = now, now + hours * 3600
    srcs = {}  # key -> set of reasons

    def add(key, why):
        if not key or not isinstance(key, str):
            return
        if YT_RE.match(key) or key.startswith("http"):
            srcs.setdefault(key, set()).add(why)

    for ch in live["ch"]:
        if ch.get("seq") and not ch.get("hls") and not ch.get("web"):
            for i in set(seq_window(ch, V, live["epoch"], t0, t1)):
                if 0 <= i < len(V) and V[i][0]:
                    add(V[i][0], "live:" + ch["id"])
    for o in live.get("ov", []):
        if o.get("end", 0) <= t0 or o.get("start", 0) >= t1:
            continue
        if o.get("slate") or o.get("rb") is not None or o.get("dm") or o.get("live"):
            continue
        if o.get("hls"):
            for u in o["hls"]:
                if isinstance(u, str) and (FILE_RE.search(u) or "archive.org/" in u):
                    add(u, "ov:" + o["ch"])
        elif YT_RE.match(o.get("vid") or ""):
            add(o["vid"], "ov:" + o["ch"])
    for w in live.get("wk", []):
        for r in w.get("rot", []) or []:
            for v in (r.get("pool") or []) + (r.get("pad") or []):
                if isinstance(v, int):  # catalog index
                    v = V[v][0] if 0 <= v < len(V) and V[v] else ""
                if v:
                    add(v, "wk:" + w.get("ch", ""))
    if slice_n:
        n = len(V)
        day = int(now // 86400)
        start = (day * slice_n) % n
        for j in range(slice_n):
            e = V[(start + j) % n]
            if e and e[0]:
                add(e[0], "od")
    return srcs


# ---------- probes ----------
class NoRedirect(urllib.request.HTTPRedirectHandler):
    pass


_locks = {"yt": threading.Semaphore(6), "file": threading.Semaphore(6)}


def fetch(url, headers, timeout, method="GET"):
    req = urllib.request.Request(url, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            try:
                r.read(256)
            except Exception:
                pass
            return r.status, {k.lower(): v for k, v in r.headers.items()}
    except urllib.error.HTTPError as e:
        return e.code, {k.lower(): v for k, v in (e.headers or {}).items()}


def probe(key, timeout):
    """Returns (state, detail): state is 'ok', 'dead' or 'unsure'."""
    for attempt in range(2):
        try:
            if YT_RE.match(key):
                with _locks["yt"]:
                    st, _ = fetch("https://www.youtube.com/oembed?format=json&url=" +
                                  urllib.parse.quote("https://www.youtube.com/watch?v=" + key, safe=""),
                                  {"User-Agent": UA}, timeout)
                if st == 200:
                    return "ok", "200"
                if st in DEAD_YT:
                    return "dead", "yt %d" % st
            else:
                with _locks["file"]:
                    st, h = fetch(key, {"User-Agent": UA, "Range": "bytes=0-1", "Origin": ORIGIN}, timeout)
                if st in (200, 206):
                    # .mp4 plays in a plain <video> (no CORS needed); other files go through
                    # hls.js/XHR and need Access-Control-Allow-Origin
                    if not re.search(r"\.mp4(\?|#|$)", key, re.I) and not h.get("access-control-allow-origin"):
                        return "dead", "no CORS"
                    ct = h.get("content-type", "")
                    if ct.startswith("text/html"):
                        return "dead", "html page, not video"
                    return "ok", str(st)
                if st in DEAD_FILE:
                    return "dead", "http %d" % st
            detail = "http %d" % st
        except Exception as e:  # timeout, DNS, reset
            detail = type(e).__name__
        time.sleep(1.5 * (attempt + 1))
    return "unsure", detail


def promote_mirrors(dead, cat, mirrors_path, timeout):
    """For each definitely dead catalog URL with backups in mirrors.json, probe backups in order.
    If one is alive, promote it into catalog.json, rotate remaining backups, and return promoted keys."""
    if not dead or not mirrors_path or not os.path.exists(mirrors_path):
        return [], 0
    try:
        mdata = json.load(open(mirrors_path))
    except Exception:
        return [], 0
    mmap = mdata.get("m") if isinstance(mdata, dict) else None
    if not isinstance(mmap, dict) or not mmap:
        return [], 0

    promoted = []
    rows_changed = 0
    mirrors_changed = False
    for k in sorted(list(dead)):
        alts = mmap.get(k)
        if not alts or not isinstance(alts, list):
            continue
        chosen = None
        remaining = []
        for idx, alt in enumerate(alts):
            if not isinstance(alt, str) or not alt or alt == k:
                continue
            st, _ = probe(alt, timeout)
            if st == "ok":
                chosen = alt
                remaining = [u for u in alts[idx + 1:] if isinstance(u, str) and u and u != alt]
                break
            if st == "unsure":
                remaining.append(alt)
        if chosen:
            for row in cat.get("v", []):
                if row and row[0] == k:
                    row[0] = chosen
                    rows_changed += 1
            del mmap[k]
            if remaining:
                mmap[chosen] = remaining
            promoted.append((k, chosen))
            mirrors_changed = True
            print("  PROMOTED mirror: %s -> %s (%d remaining)" % (k, chosen, len(remaining)), flush=True)
        elif len(remaining) != len(alts):
            if remaining:
                mmap[k] = remaining
            else:
                del mmap[k]
            mirrors_changed = True

    if promoted:
        cat_path = os.path.join(ROOT, "catalog.json")
        with open(cat_path, "w") as f:
            json.dump(cat, f, separators=(",", ":"), ensure_ascii=False)
        print("updated catalog.json: %d row(s) healed across %d promoted mirror(s)" % (rows_changed, len(promoted)), flush=True)
    if mirrors_changed:
        mdata["v"] = 1
        mdata["m"] = mmap
        with open(mirrors_path, "w") as f:
            json.dump(mdata, f, indent=2, ensure_ascii=False)
            f.write("\n")
    return [p[0] for p in promoted], rows_changed


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--hours", type=float, default=48)
    ap.add_argument("--catalog-slice", type=int, default=1500, help="On Demand titles checked per night (rotates daily); 0 = none")
    ap.add_argument("--workers", type=int, default=12)
    ap.add_argument("--timeout", type=float, default=15)
    ap.add_argument("--out", default=os.path.join(ROOT, "dead.json"))
    ap.add_argument("--mirrors", default=os.path.join(ROOT, "mirrors.json"))
    ap.add_argument("--no-promote", action="store_true", help="do not promote backup mirrors into catalog.json")
    ap.add_argument("--max-dead-share", type=float, default=0.25, help="abort without writing if more than this share looks dead")
    a = ap.parse_args()

    now = int(time.time())
    live = json.load(open(os.path.join(ROOT, "live.json")))
    cat = json.load(open(os.path.join(ROOT, "catalog.json")))
    srcs = collect(live, cat, a.hours, a.catalog_slice, now)
    keys = sorted(srcs)
    nyt = sum(1 for k in keys if YT_RE.match(k))
    print("checking %d sources (%d YouTube, %d files) for the next %gh + %d On Demand" %
          (len(keys), nyt, len(keys) - nyt, a.hours, a.catalog_slice), flush=True)

    res, t_start = {}, time.time()
    with ThreadPoolExecutor(a.workers) as ex:
        for i, (k, r) in enumerate(zip(keys, ex.map(lambda k: probe(k, a.timeout), keys))):
            res[k] = r
            if (i + 1) % 500 == 0:
                print("  %d/%d  %.0fs" % (i + 1, len(keys), time.time() - t_start), flush=True)

    dead = {k: v[1] for k, v in res.items() if v[0] == "dead"}
    unsure = {k: v[1] for k, v in res.items() if v[0] == "unsure"}
    ok = len(res) - len(dead) - len(unsure)
    print("ok %d, dead %d, unsure %d in %.0fs" % (ok, len(dead), len(unsure), time.time() - t_start))
    if res and (len(dead) > a.max_dead_share * len(res) or len(unsure) > 0.5 * len(res)):
        print("Too many failures - looks like a network/rate-limit problem, not dead videos. dead.json left unchanged.")
        return 2

    if dead and not a.no_promote:
        healed_keys, _ = promote_mirrors(dead, cat, a.mirrors, a.timeout)
        for hk in healed_keys:
            dead.pop(hk, None)

    old = {}
    try:
        old = json.load(open(a.out))
    except Exception:
        pass
    prev = old.get("src") or {}
    merged = {}
    for k, v in prev.items():  # keep earlier finds that were not re-checked (or were unsure) this run
        if k in res and res[k][0] == "ok":
            continue
        if k not in res or res[k][0] == "unsure":
            if now - int(v.get("t", 0)) < 30 * 86400:
                merged[k] = v
    for k, why in dead.items():
        merged[k] = {"t": prev.get(k, {}).get("t", now) if k in prev else now, "why": why,
                     "on": sorted(srcs[k])[:3]}
    for k in dead:  # last confirmed time
        merged[k]["seen"] = now

    def core(m):
        return {k: v.get("why") for k, v in m.items()}

    if core(merged) == core(prev) and old.get("v") == 1:
        print("dead.json unchanged (%d dead)" % len(merged))
        return 0
    out = {
        "v": 1,
        "checked": datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "window_h": a.hours,
        "stats": {"checked": len(res), "ok": ok, "dead": len(dead), "unsure": len(unsure)},
        "dead": sorted(merged),
        "src": dict(sorted(merged.items())),
    }
    with open(a.out, "w") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
        f.write("\n")
    print("wrote %s with %d dead sources" % (a.out, len(merged)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
