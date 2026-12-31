#!/usr/bin/env python3
"""Cable v5 preview: program URL -> On Demand item index (preview/rx/<00..ff>.json).

The current app keys Continue Watching (cable_resume_<account><profile>) and Watch Later movies (cable_wl<profile>,
"m:<url>") by the program URL. The new app knows titles by catalog index (ci) and series index (k). This maps
FNV-1a-32(url) (same hash as app.js hash(), over UTF-16 code units) to [ci, k, "S1 E2: title"] so profiles carried
over from the current app show their Continue Watching / My List. Sharded 256 ways by the hash's low byte; the app
fetches only the shards it needs. Re-run after the On Demand catalog grows:  python3 preview/tools/build_rx.py
(items added later still resolve through the newest od3/i chunk the app scans as a fallback)."""
import json, glob, os, struct
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OD = os.path.join(ROOT, "roku", "v2")
OUT = os.path.join(ROOT, "preview", "rx")

def fnv(s):
    h = 2166136261
    b = s.encode("utf-16-le")
    for (u,) in struct.iter_unpack("<H", b):
        h ^= u
        h = (h * 16777619) & 0xFFFFFFFF
    return h

def b36(n):
    d = "0123456789abcdefghijklmnopqrstuvwxyz"; o = ""
    while True:
        n, r = divmod(n, 36); o = d[r] + o
        if not n: return o

rows = {}
for f in glob.glob(os.path.join(OD, "od3", "i", "*.json")):
    k = int(os.path.basename(f)[:-5])
    for i, r in enumerate(json.load(open(f))):
        if r: rows[k * 1000 + i] = r
idx = json.load(open(os.path.join(OD, "odx", "idx.json")))
ent = {}
for r in idx["mv"]:
    ci = r[0]; row = rows.get(ci)
    if row and str(row[0]).startswith("http"): ent[row[0]] = [ci, -1, ""]
for k in range(len(idx["sh"])):
    p = os.path.join(OD, "odx", "s", "%d.json" % k)
    if not os.path.exists(p): continue
    for e in json.load(open(p)).get("e", []):
        row = rows.get(e[0])
        if not row or not str(row[0]).startswith("http"): continue
        su = ((("S%d " % e[1]) if e[1] else "") + (("E%d" % e[2]) if e[2] else "") + ((": " + e[3]) if e[3] else "")).strip()
        ent[row[0]] = [e[0], k, su[:90]]
sh = [dict() for _ in range(256)]
for u, v in ent.items():
    h = fnv(u); sh[h & 255][b36(h)] = v
os.makedirs(OUT, exist_ok=True)
for i, d in enumerate(sh):
    json.dump(d, open(os.path.join(OUT, "%02x.json" % i), "w"), separators=(",", ":"), ensure_ascii=False)
json.dump({"n": len(ent), "max": max(rows) if rows else 0}, open(os.path.join(OUT, "meta.json"), "w"))
print(len(ent), "urls ->", OUT)
