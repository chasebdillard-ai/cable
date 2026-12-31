#!/usr/bin/env python3
"""Web vs Roku schedule parity check (Chase, 2026-12-28: "Every single device should be
running the exact same schedule and shows. ALWAYS.").

Runs the real web engine (app.js + heal.js, which loads dead.json/mirrors.json) headless
in Chromium against a local copy of the site, and compares what it plays on every
scheduled channel with what the Roku player (port of roku-src Util3.brs cbProgs /
cbLoopProg / cbRowProg) plays from the roku/v2/ch/<id>.json feeds, sampled every
--step minutes from now to now + --days.

A sample matches when both sides play the same source (catalog URL / YouTube id /
override stream) with the same start time (within 2 s), or both are in an ad break /
an "Up Next" gap. A channel's station bumpers (live.json "bumps", MTV) that the web plays
inside a leftover gap count as that gap: the Roku shows its Up Next card for the same window. Samples within 3 s of a program boundary on either side are skipped.

Allowed (reported, never fail): YouTube sources (Roku can't play YouTube; the schedule
must still be identical) and channels Roku leaves out on purpose (adult, radio).

Usage: python3 scripts/check_parity.py [--days 7] [--step 20] [--now UNIX] [--json out.json]
Exit 1 when any channel differs.  Needs: pip install playwright && playwright install chromium
"""
import argparse, bisect, functools, http.server, json, os, re, socketserver, sys, threading, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://watch.cable-tv.workers.dev/"
YT_RE = re.compile(r"^[\w-]{11}$")
EDGE = 3.0


def serve(root):
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def translate_path(self, path):
            # same as the watch Worker since the launch (2026-12-31): /classic/<path> that is not a file there = root <path>
            f = super().translate_path(path)
            if path.startswith("/classic/") and not os.path.isfile(f) and not os.path.isdir(f):
                f = super().translate_path(path[len("/classic"):])
            return f
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    s = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Q, directory=root))
    s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s.server_address[1]


def norm(u):
    u = (u or "").split("?v=")[0]
    if u.startswith(SITE + "mx/archive.org/download/"):
        u = "https://" + u[len(SITE + "mx/"):]  # Roku feeds play archive.org through the watch media proxy (2026-12-30): same file
    if u.startswith(SITE):
        u = u[len(SITE):]
    return u


def norm_p(l):
    return "P:" + norm(l[2:]) if l.startswith("P:") else l


# ------------------------------------------------------------------ Roku player
class Roku:
    def __init__(self, j):
        self.j = j
        self.ov = j.get("ov") or []
        self.ovs = [float(r[0]) for r in self.ov]
        self.loop = j.get("loop")
        self.ad = j.get("ad") or {}

    def at(self, t):
        """(label, start, end) the Roku plays at t."""
        k = bisect.bisect_right(self.ovs, t) - 1
        if k >= 0 and float(self.ov[k][1]) > t:
            r = self.ov[k]
            s, e, kind, src = float(r[0]), float(r[1]), r[2], r[3]
            pe = float(r[7]) if len(r) >= 8 and r[7] else 0
            if kind == "slate":
                return ("GAP", s, e)
            if pe and t >= pe:
                return ("AD", pe, e)
            so = float(r[5] or 0) if len(r) >= 6 else 0
            return ("P:" + norm(src), s, pe or e, so)
        cap = self.ovs[k + 1] if k + 1 < len(self.ov) else 9e12
        return self.loop_at(t, cap)

    def loop_at(self, t, cap):
        lp = self.loop
        if not lp or not lp.get("items"):
            return ("NONE", t, t + 1)
        T = float(lp["T"])
        if len(lp["items"]) == 1 and float(lp["items"][0][2] or 0) <= 0 or T <= 0:
            return ("GAP", t, cap)
        n = (t - float(lp["ep"])) % T
        st = lp["st"]
        i = max(0, bisect.bisect_right(st, n) - 1)
        it = lp["items"][i]
        s = t - (n - float(st[i]))
        dur = float(it[2] or 0)
        adS = 0.0
        if self.ad.get("url") and float(self.ad.get("secs") or 0) > 0:
            slt = (float(st[i + 1]) if i + 1 < len(st) else T) - float(st[i])
            adS = slt - dur
            if adS < 0.5:
                adS = 0
        end = min(s + dur + adS, cap)
        if t >= s + dur + adS:
            ns = (float(st[i + 1]) - n + t) if i + 1 < len(st) else (T - n + t + float(st[0]))
            return ("GAP", t, min(ns, cap))
        pe = min(s + dur, end) if adS > 0 else 0
        if pe and t >= pe:
            return ("AD", pe, end)
        so = float(it[3] or 0) if len(it) >= 4 else 0
        return ("P:" + norm(it[0]), s, pe or end, so)


# ------------------------------------------------------------------ web engine
JS = r"""
(function(A){var T=A.T,ids=A.ids,out={};
function lab(c,t){var q=null;try{q=CABLE.Q(c,t)}catch(e){return ['ERR:'+e,t,t+1]}
 if(q){if(q.cbad)return ['AD',q.start,q.end];if(q.slate)return ['GAP',q.start,q.end];
  if(q.nosub&&c.bumps&&c.bumps.some(function(b){return b[0]===q.vid}))return ['GAP',q.start,q.end];
  var so=+q.so||0;
  if(/^ia:/.test(q.vid))return ['P:'+(q.hls&&q.hls[0]||''),q.start,q.end,so];
  return ['P:'+((q.hls&&q.hls.length?q.hls[0]:'')||q.src&&/^https?:/.test(q.src)&&q.src||q.vid),q.start,q.end,so]}
 var u;try{u=CABLE.at(c,t)}catch(e){return ['ERR:'+e,t,t+1]}
 if(!u)return ['NONE',t,t+1];
 var v=CABLE.V(u.i);if(t<u.end)return ['P:'+(v&&v.id||''),u.start,u.end,(v&&CABLE.vso(v.id))||0];
 return ['GAP',u.end,u.sl]}
ids.forEach(function(id){var c=CABLE.CH.filter(function(x){return x.id===id})[0];if(!c)return;out[id]=T.map(function(t){return lab(c,t)})});
return out})(%s)
"""


def web_eval(root, ids, T, chunk=40):
    from playwright.sync_api import sync_playwright
    port = serve(root)
    base = "http://127.0.0.1:%d/" % port
    res = {}
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(service_workers="block")
        # nothing leaves the machine: no media, no third-party scripts (so nothing gets marked bad at runtime)
        ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base) and r.request.resource_type != "media" else r.abort())
        ctx.add_init_script("try{localStorage.setItem('cable_home_seen','1');localStorage.setItem('cable_intro_seen','1');localStorage.removeItem('cable_bad')}catch(e){}")
        pg = ctx.new_page()
        # the old app (the web engine) lives at /classic/ since the launch (2026-12-31); / is Prism
        pg.goto(base + "classic/?x=1&nointro=1", wait_until="domcontentloaded", timeout=120000)
        pg.wait_for_function("!!(window.CABLE&&CABLE.S&&CABLE.CH&&CABLE.CH.length>50&&typeof CABLE.at==='function'&&window.CABLE_DEAD!==undefined)", timeout=120000, polling=500)
        pg.wait_for_timeout(1500)
        # only the published dead list counts (heal.js), never what this headless run failed to load
        pg.evaluate("""fetch('dead.json').then(r=>r.json()).then(j=>{var b=CABLE.S.bad;Object.keys(b).forEach(k=>delete b[k]);(j.dead||[]).forEach(k=>b[k]=1)})""")
        pg.wait_for_timeout(500)
        meta = pg.evaluate("CABLE.CH.map(function(c){return [c.id,!!c.seq,!!(c.hls&&c.hls.length),!!c.web,!!c.adult,!!c.radio]})")
        for k in range(0, len(ids), chunk):
            res.update(pg.evaluate(JS % json.dumps({"T": T, "ids": ids[k:k + chunk]})))
        br.close()
    return res, meta


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=float, default=7)
    ap.add_argument("--step", type=float, default=20, help="minutes between samples")
    ap.add_argument("--now", type=float, default=None)
    ap.add_argument("--root", default=ROOT)
    ap.add_argument("--json", default=None)
    ap.add_argument("--only", default=None, help="comma-separated channel ids")
    a = ap.parse_args()
    now = a.now or time.time()
    T = []
    t = now + 7.0
    while t < now + a.days * 86400:
        T.append(round(t, 3))
        t += a.step * 60
    live = json.load(open(os.path.join(a.root, "live.json")))
    chans = [c for c in live["ch"] if c.get("seq") and not c.get("hls") and not c.get("web")]
    if a.only:
        want = set(a.only.split(","))
        chans = [c for c in chans if c["id"] in want]
    skipped, ids = [], []
    for c in chans:
        f = os.path.join(a.root, "roku", "v2", "ch", c["id"] + ".json")
        if c.get("adult") or c.get("radio"):
            skipped.append((c["n"], c["id"], "adult/radio: not on Roku by design"))
        elif not os.path.exists(f):
            skipped.append((c["n"], c["id"], "MISSING roku feed"))
        else:
            ids.append(c["id"])
    t0 = time.time()
    web, _ = web_eval(a.root, ids, T)
    tot = cmp_n = ok = yt = 0
    bad = {}
    for cid in ids:
        rk = Roku(json.load(open(os.path.join(a.root, "roku", "v2", "ch", cid + ".json"))))
        W = web.get(cid)
        if W is None:
            bad[cid] = {"n": 0, "first": "web engine has no such channel"}
            continue
        for t, w in zip(T, W):
            tot += 1
            r = rk.at(t)
            if any(abs(t - float(x)) < EDGE for x in (w[1], w[2], r[1], r[2]) if x is not None):
                continue
            cmp_n += 1
            # an ad break and the Up Next card are both "no program" (the Roku's ad window runs to the next start)
            wl, rl = ("BREAK" if w[0] in ("AD", "GAP") else norm_p(w[0])), ("BREAK" if r[0] in ("AD", "GAP") else r[0])
            ws = float(w[1]) - float((w[3] if len(w) > 3 else 0) or 0)
            rs = float(r[1]) - float((r[3] if len(r) > 3 else 0) or 0)
            same = wl == rl and (wl == "BREAK" or abs(ws - rs) < 2)  # same file at the same position
            if same:
                ok += 1
                if wl.startswith("P:") and YT_RE.match(wl[2:]):
                    yt += 1
                continue
            d = bad.setdefault(cid, {"n": 0, "first": None, "ex": []})
            d["n"] += 1
            if len(d["ex"]) < 3:
                d["ex"].append({"t": t, "et": time.strftime("%a %m-%d %H:%M", time.gmtime(t - 5 * 3600)) + " ET~", "web": w, "roku": list(r)})
    n_bad = sum(d["n"] for d in bad.values())
    print("parity: %d channels x %d samples (%.1f days, every %g min) in %.0f s" % (len(ids), len(T), a.days, a.step, time.time() - t0))
    print("  compared %d samples (%d skipped at program edges): %d identical, %d differ; %d identical samples are YouTube (Roku can't play YouTube)" % (cmp_n, tot - cmp_n, ok, n_bad, yt))
    for n, cid, why in skipped:
        print("  skipped %s (%s): %s" % (n, cid, why))
    for cid, d in sorted(bad.items(), key=lambda x: -x[1]["n"]):
        print("  DIFF %-22s %4d samples, e.g. %s" % (cid, d["n"], json.dumps(d.get("ex", [d.get("first")])[:1])[:400]))
    if a.json:
        json.dump({"now": now, "channels": len(ids), "samples": tot, "compared": cmp_n, "identical": ok, "differ": n_bad, "youtube": yt, "bad": bad, "skipped": skipped}, open(a.json, "w"), indent=1)
    missing = [s for s in skipped if s[2].startswith("MISSING")]
    sys.exit(1 if bad or missing else 0)


if __name__ == "__main__":
    main()
