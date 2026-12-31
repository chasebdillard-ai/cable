#!/usr/bin/env python3
"""Cable v5 preview artwork: preview/art.json (2026-12-31).

Adds the artwork the On Demand index (roku/v2/odx/idx.json) doesn't carry:
  s: {series name: [tvmaze id, rating, backdrop, original poster]}  (TVmaze API; paths relative to
     https://static.tvmaze.com/uploads/images/)
  m: {"title|year": [poster url, wikipedia page title]}   (Wikipedia pageimages, any licence = the film's poster;
     the page title lets the app fetch a synopsis from the Wikipedia summary API)
  x: replacement artwork index written by scripts/preview_posters/mkindex.py (kept as-is here; see its README)
Incremental: titles already in preview/art.json are kept, only new ones are looked up, so it is cheap to re-run after
the catalog grows. Titles with no match stay out (the app draws a title card instead). Never touches data/.

  python3 scripts/preview_art.py                # look up new titles
  python3 scripts/preview_art.py --tvm-cache a.json b.json   # also merge earlier raw TVmaze lookups
"""
import json, os, re, sys, time, urllib.parse, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "preview", "art.json")
TVM = "https://static.tvmaze.com/uploads/images/"
UA = {"User-Agent": "CablePreview/1.0 (github.com/chasebdillard-ai/cable)"}


def get(url, tries=4):
    for _ in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            time.sleep(3 if e.code == 429 else 1)
        except Exception:
            time.sleep(1)
    return None


def short(u):
    return u[len(TVM):] if u and u.startswith(TVM) else (u or "")


def tvm_record(raw):
    """raw TVmaze cache record -> [id, rating, bg, po]"""
    if not raw or not raw.get("id"):
        return None
    return [raw["id"], raw.get("r") or 0, short(raw.get("bg") or ""), short(raw.get("po") or raw.get("p") or "")]


def tvm_lookup(name, year, known_id):
    tid = known_id
    if not tid:
        j = get("https://api.tvmaze.com/singlesearch/shows?q=" + urllib.parse.quote(name))
        time.sleep(0.6)
        if j and (not year or not j.get("premiered") or abs(int(j["premiered"][:4]) - year) <= 2):
            tid = j["id"]
    if not tid:
        return None
    j = get("https://api.tvmaze.com/shows/%d?embed=images" % tid)
    time.sleep(0.6)
    if not j:
        return None
    imgs = (j.get("_embedded") or {}).get("images") or []
    bg = [i for i in imgs if i.get("type") == "background"]
    bg.sort(key=lambda i: (-(i.get("main") or 0), -((i["resolutions"].get("original") or {}).get("width") or 0)))
    rec = {"id": tid, "r": (j.get("rating") or {}).get("average") or 0}
    if bg:
        r = bg[0]["resolutions"]
        rec["bg"] = (r.get("medium") or r.get("original"))["url"]
    if j.get("image"):
        rec["po"] = j["image"].get("original") or j["image"].get("medium")
    return tvm_record(rec)


def wiki_batch(titles):
    q = urllib.parse.urlencode({"action": "query", "format": "json", "prop": "pageimages|pageprops|description",
                                "piprop": "thumbnail|name", "pithumbsize": 500, "pilicense": "any", "redirects": 1,
                                "titles": "|".join(titles)})
    j = (get("https://en.wikipedia.org/w/api.php?" + q) or {}).get("query", {})
    norm = {x["from"]: x["to"] for x in j.get("normalized", [])}
    red = {x["from"]: x["to"] for x in j.get("redirects", [])}
    pages = {p.get("title"): p for p in j.get("pages", {}).values()}
    res = {}
    for t in titles:
        t3 = red.get(norm.get(t, t), norm.get(t, t))
        p = pages.get(t3)
        if p and "missing" not in p:
            res[t] = ((p.get("thumbnail") or {}).get("source"), p.get("description", ""), "disambiguation" in (p.get("pageprops") or {}), t3)
    time.sleep(0.3)
    return res


def save(art):
    art["built"] = int(time.time())
    with open(OUT + ".tmp", "w") as f:
        json.dump(art, f, separators=(",", ":"), ensure_ascii=False, sort_keys=True)
    os.replace(OUT + ".tmp", OUT)


def main():
    idx = json.load(open(os.path.join(ROOT, "roku/v2/odx/idx.json")))
    meta = json.load(open(os.path.join(ROOT, "data/cat-meta.json")))
    art = json.load(open(OUT)) if os.path.exists(OUT) else {"v": 1, "s": {}, "m": {}}
    cache = {}
    if "--tvm-cache" in sys.argv:
        for f in sys.argv[sys.argv.index("--tvm-cache") + 1:]:
            cache.update(json.load(open(f)))
    known = {}
    for s in meta.get("shows", []):
        if s.get("tvm"):
            known.setdefault(s["n"].lower(), s["tvm"])
    n = 0
    for s in idx["sh"]:
        name = s[0]
        if name in art["s"]:
            continue
        rec = tvm_record(cache[name]) if name in cache else tvm_lookup(name, s[3], known.get(name.lower()))
        if rec:
            art["s"][name] = rec
        n += 1
        if n % 50 == 0:
            print("tvmaze", n, flush=True)
    save(art)
    todo = [m for m in idx["mv"] if "%s|%s" % (m[1], m[2]) not in art["m"]]
    for stage in range(3):
        todo = [m for m in todo if "%s|%s" % (m[1], m[2]) not in art["m"]]
        if not todo:
            break
        cand = {}
        for m in todo:
            t = re.sub(r"\s+", " ", m[1]).strip()
            cand[m[0]] = ["%s (%s film)" % (t, m[2]), "%s (film)" % t, t][stage]
        titles = sorted(set(cand.values()))
        res = {}
        for i in range(0, len(titles), 50):
            res.update(wiki_batch(titles[i:i + 50]))
        for m in todo:
            r = res.get(cand[m[0]])
            if r and r[0] and not r[2] and (stage < 2 or "film" in (r[1] or "").lower() or str(m[2]) in (r[1] or "")):
                art["m"]["%s|%s" % (m[1], m[2])] = [r[0], r[3]]
        print("wikipedia stage", stage, len(art["m"]), flush=True)
        save(art)
    save(art)
    print("art.json: %d series, %d movies" % (len(art["s"]), len(art["m"])))


if __name__ == "__main__":
    main()
