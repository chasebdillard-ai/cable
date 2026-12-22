#!/usr/bin/env python3
"""On Demand index for the Cable beta (2026-12-21). Additive: only the beta (?beta=1) reads search/odx.json.

Builds from catalog.json (+ cached metadata, no network during builds):
  * series: catalog episodes grouped into real shows (catalog.shows, else the title before "S1 E2" / ":" when that
    prefix repeats on the same network)
  * clean genres: catalog's messy genre list mapped to one canonical set, improved with TVmaze (shows) and
    Wikidata (movies) metadata cached in scripts/cache/*.json
  * people: cast from the catalog + TVmaze + Wikidata, for actor search and "Movies & shows with ..." pages
Excluded on purpose: YouTube items, After Dark ('#ad' links), anything not an http(s) file.

  python3 scripts/build_odx.py                # write search/odx.json (build_data.py calls build_odx() too)
  python3 scripts/build_odx.py --fetch-tvm N  # look up N more series on TVmaze (show + cast), cache them
  python3 scripts/build_odx.py --fetch-wd N   # look up N more movies on Wikidata (genres + cast), cache them
"""
from __future__ import annotations
import json, re, sys, time, unicodedata, urllib.parse, urllib.request
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "scripts" / "cache"
OUT = "search/odx.json"
UA = "CableTV-index/1.0 (https://watch.cable-tv.workers.dev; chasebdillard-ai@users.noreply.github.com)"

CANON = ["Action", "Adventure", "Animation", "Comedy", "Crime", "Documentary", "Drama", "Family", "Fantasy", "Horror",
         "Music", "Mystery", "Reality", "Romance", "Sci-Fi", "Sports", "Talk & Variety", "Thriller", "War", "Western",
         "Kids", "News", "True Crime", "Game Shows", "Wrestling", "Combat Sports", "Nature", "Travel", "Lifestyle",
         "History", "Science", "Holiday", "Anime", "Tech & Gaming"]
RAW = {"Crime": "Crime", "Reality": "Reality", "Documentary": "Documentary", "Drama": "Drama", "Medical": "Drama",
       "Sports": "Sports", "Action": "Action", "Legal": "Drama", "Comedy": "Comedy", "Paranormal & Mysteries": "Mystery",
       "Anime": "Anime", "Mystery": "Mystery", "News": "News", "Science & Space": "Science", "History": "History",
       "True Crime": "True Crime", "Travel & Adventure": "Travel", "Food": "Lifestyle", "Music": "Music",
       "Society & People": "Documentary", "Nature & Wildlife": "Nature", "Health": "Lifestyle", "Thriller": "Thriller",
       "Travel": "Travel", "Adventure": "Adventure", "Nature": "Nature", "War": "War", "Family": "Family",
       "Sci-Fi": "Sci-Fi", "Romance": "Romance", "Kids": "Kids", "Game Show": "Game Shows", "Talk Show": "Talk & Variety",
       "Animation": "Animation", "Science": "Science", "Horror": "Horror", "Fantasy": "Fantasy", "Lifestyle": "Lifestyle",
       "Wrestling": "Wrestling", "Olympics": "Sports", "Tech": "Tech & Gaming", "MMA": "Combat Sports",
       "Combat": "Combat Sports", "Sitcom": "Comedy"}            # Movie / Classic / Adult carry no genre
TVM = {"Drama": "Drama", "Comedy": "Comedy", "Action": "Action", "Crime": "Crime", "Thriller": "Thriller",
       "Horror": "Horror", "Romance": "Romance", "Science-Fiction": "Sci-Fi", "Fantasy": "Fantasy", "Mystery": "Mystery",
       "Adventure": "Adventure", "Family": "Family", "Children": "Kids", "Anime": "Anime", "Music": "Music",
       "Sports": "Sports", "War": "War", "Western": "Western", "History": "History", "Supernatural": "Fantasy",
       "Medical": "Drama", "Legal": "Drama", "Food": "Lifestyle", "Travel": "Travel", "Nature": "Nature",
       "Espionage": "Thriller", "DIY": "Lifestyle", "Nature": "Nature"}
TVM_TYPE = {"Animation": "Animation", "Reality": "Reality", "Talk Show": "Talk & Variety", "Documentary": "Documentary",
            "Game Show": "Game Shows", "News": "News", "Sports": "Sports", "Variety": "Talk & Variety"}
WD = [("science fiction", "Sci-Fi"), ("animat", "Animation"), ("anime", "Anime"), ("horror", "Horror"), ("slasher", "Horror"),
      ("comedy", "Comedy"), ("parody", "Comedy"), ("drama", "Drama"), ("action", "Action"), ("martial arts", "Action"),
      ("adventure", "Adventure"), ("fantasy", "Fantasy"), ("thriller", "Thriller"), ("crime", "Crime"), ("gangster", "Crime"),
      ("heist", "Crime"), ("mystery", "Mystery"), ("detective", "Mystery"), ("romance", "Romance"), ("romantic", "Romance"),
      ("family", "Family"), ("children", "Kids"), ("musical", "Music"), ("music", "Music"), ("war film", "War"),
      ("western", "Western"), ("documentary", "Documentary"), ("sport", "Sports"), ("christmas", "Holiday"),
      ("superhero", "Action"), ("disaster", "Action"), ("biographical", "Drama"), ("historical", "History"),
      ("teen", "Comedy"), ("supernatural", "Fantasy"), ("psychological", "Thriller")]
CI = {g: i for i, g in enumerate(CANON)}


def ok_item(t) -> bool:
    u = t[0] if t else None
    return isinstance(u, str) and u[:4] == "http" and not re.search(r"youtube|youtu\.be", u, re.I) and not u.endswith("#ad")


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"&", " and ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


SE = re.compile(r"^(.*?)[\s:,-]+S(\d{1,2})\s*E(\d{1,3})\b", re.I)
YEAR = re.compile(r"\s*\((19|20)\d\d\)\s*$")
TAIL = re.compile(r"(,\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.? \d{1,2},? \d{4}|\s+#\d+|\s+E\d{1,3}|\s+Ep\.? ?\d{1,3}|\s+Part \d+|\s*\((\w{3,9}\.? \d{1,2}, )?\d{4}\)|\s+(19|20)\d\d)$", re.I)


def series_of(c):
    """Group On Demand episodes into series. Returns list of dicts and vid->series map."""
    v, shows = c["v"], c["shows"]
    pref = defaultdict(list)
    for i, t in enumerate(v):
        if not ok_item(t) or t[7] == "M":
            continue
        if t[4] >= 0:
            key = ("sh", t[4])
            pref[key].append(i)
            continue
        title = t[1]
        m = SE.match(title)
        if m and len(m.group(1).strip()) >= 2:
            name = m.group(1).strip(" -:,")
        elif ": " in title or " | " in title:
            name = re.split(r": | \| ", title, 1)[0].strip()
        else:
            name = YEAR.sub("", title).strip()
        name = TAIL.sub("", name).strip(" -:,") or name
        pref[("t", t[3], norm(name), name)].append(i)
    out = []
    for key, ids in pref.items():
        if key[0] == "sh":
            sh = shows[key[1]]
            out.append({"n": sh["n"], "src": sh["k"], "v": ids, "sh": key[1]})
        elif len(ids) >= 2 or SE.match(v[ids[0]][1]):
            out.append({"n": key[3], "src": key[1], "v": ids})
    # merge same-name series across networks? keep separate (different channel libraries), but name-merge identical names
    by = defaultdict(list)
    for s in out:
        by[norm(s["n"])].append(s)
    merged = []
    for k, ss in by.items():
        if len(ss) == 1:
            merged.append(ss[0]); continue
        ss.sort(key=lambda s: -len(s["v"]))
        base = dict(ss[0]); base["v"] = sorted(set(i for s in ss for i in s["v"]))
        merged.append(base)
    return merged


def load_cache(name):
    f = CACHE / name
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def save_cache(name, d):
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / name).write_text(json.dumps(d, ensure_ascii=False, sort_keys=True, separators=(",", ":")), encoding="utf-8")


def get(url, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 429:
                time.sleep(3 + 2 * k); continue
            time.sleep(1 + k)
        except Exception:
            time.sleep(1 + k)
    return False


def fetch_tvm(c, n, budget=100.0):
    """TVmaze show + cast per series, ~1.9 requests/s (their limit is 20 per 10 s). Stops after `budget` seconds."""
    import threading
    from concurrent.futures import ThreadPoolExecutor
    cache = load_cache("tvmaze.json")
    ser = series_of(c)
    ser.sort(key=lambda s: -len(s["v"]))
    todo = [s for s in ser if norm(s["n"]) not in cache][:n]
    t0 = time.time(); lock = threading.Lock(); nxt = [time.time()]

    def one(s):
        if time.time() - t0 > budget:
            return
        with lock:
            w = nxt[0] - time.time(); nxt[0] = max(nxt[0], time.time()) + 0.53
        if w > 0: time.sleep(w)
        q = s["n"]
        tvm = c["shows"][s["sh"]].get("tvm") if "sh" in s else None
        url = (f"https://api.tvmaze.com/shows/{tvm}?embed=cast" if tvm else
               "https://api.tvmaze.com/singlesearch/shows?embed=cast&q=" + urllib.parse.quote(q))
        d = get(url)
        if d is False:
            return
        if d:
            ok = norm(d.get("name", "")) == norm(q) or bool(tvm)
            cast = [x["person"]["name"] for x in (d.get("_embedded") or {}).get("cast", [])[:12] if x.get("person")]
            rec = {"id": d.get("id"), "name": d.get("name"), "ok": ok, "g": d.get("genres") or [],
                   "type": d.get("type") or "", "y": (d.get("premiered") or "")[:4],
                   "img": (d.get("image") or {}).get("medium") or "", "ih": (d.get("image") or {}).get("original") or "",
                   "cast": cast, "sum": re.sub(r"<[^>]+>", "", d.get("summary") or "")[:400],
                   "net": ((d.get("network") or d.get("webChannel") or {}) or {}).get("name", "")}
        else:
            rec = {"miss": 1}
        with lock:
            cache[norm(q)] = rec

    with ThreadPoolExecutor(4) as ex:
        list(ex.map(one, todo))
    save_cache("tvmaze.json", cache)
    left = len([s for s in ser if norm(s["n"]) not in cache])
    print(f"tvmaze: {len(cache)} cached in {time.time()-t0:.0f}s, {left} series left")


def movie_title(t):
    return YEAR.sub("", t[1]).strip()


def fetch_wd(c, n):
    cache = load_cache("wikidata_movies.json")
    mv = [(i, t) for i, t in enumerate(c["v"]) if ok_item(t) and t[7] == "M"]
    todo = []
    for i, t in mv:
        k = norm(movie_title(t)) + "|" + str(t[8] or "")
        if k not in cache and k not in [x[0] for x in todo]:
            todo.append((k, movie_title(t), t[8]))
    todo = todo[:n]
    t0 = time.time(); done = 0
    for j in range(0, len(todo), 25):
        batch = todo[j:j + 25]
        vals = " ".join('"%s"@en' % b[1].replace("\\", "").replace('"', '\\"') for b in batch)
        q = """SELECT ?lab ?film ?y (GROUP_CONCAT(DISTINCT ?gl;separator="|") AS ?g) (GROUP_CONCAT(DISTINCT ?cl;separator="|") AS ?c) WHERE {
  VALUES ?lab { %s }
  ?film rdfs:label ?lab . ?film wdt:P31/wdt:P279* wd:Q11424 .
  OPTIONAL { ?film wdt:P577 ?d . BIND(YEAR(?d) AS ?y) }
  OPTIONAL { ?film wdt:P136 ?gn . ?gn rdfs:label ?gl FILTER(LANG(?gl)="en") }
  OPTIONAL { ?film wdt:P161 ?cm . ?cm rdfs:label ?cl FILTER(LANG(?cl)="en") }
} GROUP BY ?lab ?film ?y""" % vals
        url = "https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(q)
        d = get(url)
        if not d:
            print("wikidata batch failed", j); time.sleep(5); continue
        found = defaultdict(list)
        for r in d["results"]["bindings"]:
            lab = r["lab"]["value"]; y = int(r["y"]["value"]) if "y" in r else 0
            found[norm(lab)].append((y, r.get("g", {}).get("value", ""), r.get("c", {}).get("value", ""), r["film"]["value"].rsplit("/", 1)[-1]))
        for k, title, yr in batch:
            cands = found.get(norm(title), [])
            best = None
            for y, g, cst, qid in cands:
                if yr and y and abs(y - yr) <= 1:
                    if not best or len(cst) > len(best[2]): best = (y, g, cst, qid)
            if not best and cands and not yr:
                best = max(cands, key=lambda x: len(x[2]))
            if best:
                cache[k] = {"q": best[3], "g": [x for x in best[1].split("|") if x][:8], "cast": [x for x in best[2].split("|") if x][:14]}
            else:
                cache[k] = {"miss": 1}
            done += 1
        save_cache("wikidata_movies.json", cache)
        time.sleep(1.0)
    left = len(set(norm(movie_title(t)) + "|" + str(t[8] or "") for i, t in mv) - set(cache))
    print(f"wikidata: +{done} in {time.time()-t0:.0f}s, {left} movies left")


def fetch_wd2(c, budget=80.0):
    """Movies via the Wikidata API: wbsearchentities (title, pick the '<year> film' hit) -> claims P136 genre / P161
    cast -> English labels. Cached in scripts/cache/wikidata_movies.json, keyed 'normalized title|year'."""
    import threading
    from concurrent.futures import ThreadPoolExecutor
    cache = load_cache("wikidata_movies.json")
    API = "https://www.wikidata.org/w/api.php?format=json&"
    mv = [(i, t) for i, t in enumerate(c["v"]) if ok_item(t) and t[7] == "M"]
    todo, seen = [], set()
    for i, t in mv:
        k = norm(movie_title(t)) + "|" + str(t[8] or "")
        if k not in seen and (k not in cache or (cache[k].get("miss") and not cache[k].get("v2"))):
            seen.add(k); todo.append((k, movie_title(t), t[8] or 0))
    t0 = time.time(); lock = threading.Lock(); nxt = [time.time()]; found = {}

    def pace():
        with lock:
            w = nxt[0] - time.time(); nxt[0] = max(nxt[0], time.time()) + 0.2
        if w > 0: time.sleep(w)

    def one(x):
        k, title, yr = x
        if time.time() - t0 > budget * 0.6: return
        pace()
        d = get(API + "action=wbsearchentities&language=en&type=item&limit=8&search=" + urllib.parse.quote(title))
        if not d: return
        best = None
        for r in d.get("search", []):
            ds = (r.get("description") or "").lower()
            if "film" not in ds and "movie" not in ds: continue
            ys = [int(y) for y in re.findall(r"(?:19|20)\d\d", ds)]
            if yr and ys and min(abs(y - yr) for y in ys) <= 1: best = r["id"]; break
            if not yr and best is None: best = r["id"]
            if not ys and best is None and norm(r.get("label", "")) == norm(title): best = r["id"]
        with lock:
            found[k] = best

    with ThreadPoolExecutor(4) as ex:
        list(ex.map(one, todo))
    ids = [q for q in found.values() if q]
    claims = {}
    for j in range(0, len(ids), 50):
        d = get(API + "action=wbgetentities&props=claims&ids=" + "|".join(ids[j:j + 50]))
        for q, e in ((d or {}).get("entities") or {}).items():
            cl = e.get("claims", {})
            def vals(p, n):
                out = []
                for s_ in cl.get(p, [])[:n]:
                    try: out.append(s_["mainsnak"]["datavalue"]["value"]["id"])
                    except Exception: pass
                return out
            claims[q] = (vals("P136", 8), vals("P161", 14))
    need = sorted(set(x for g, cst in claims.values() for x in g + cst))
    lab = {}
    for j in range(0, len(need), 50):
        d = get(API + "action=wbgetentities&props=labels&languages=en&ids=" + "|".join(need[j:j + 50]))
        for q, e in ((d or {}).get("entities") or {}).items():
            l = (e.get("labels") or {}).get("en", {}).get("value")
            if l: lab[q] = l
    for k, q in found.items():
        if q and q in claims:
            g, cst = claims[q]
            cache[k] = {"q": q, "g": [lab[x] for x in g if x in lab], "cast": [lab[x] for x in cst if x in lab], "v2": 1}
        else:
            cache[k] = {"miss": 1, "v2": 1}
    save_cache("wikidata_movies.json", cache)
    left = len([x for x in todo if x[0] not in found])
    print(f"wikidata: {len(found)} looked up in {time.time()-t0:.0f}s, {left} left; {sum(1 for v in cache.values() if not v.get('miss'))} matched total")


def wd_genres(gl):
    out = []
    for g in gl:
        g = g.lower()
        for kw, cg in WD:
            if kw in g and cg not in out:
                out.append(cg)
    return out


def build_odx(c) -> dict:
    """Return {path: bytes}. Pure function of catalog.json + scripts/cache (repeatable)."""
    tvm = load_cache("tvmaze.json"); wd = load_cache("wikidata_movies.json")
    v, G, src, people0 = c["v"], c["genres"], c["src"], c["people"]
    ppl, pidx = [], {}

    def pid(name):
        name = name.strip()
        k = norm(name)
        if not k: return None
        if k not in pidx:
            pidx[k] = len(ppl); ppl.append(name)
        return pidx[k]

    def raw_g(gs, srcj):
        out = []
        for g in gs:
            cg = RAW.get(G[g]) if 0 <= g < len(G) else None
            if cg and cg not in out: out.append(cg)
        sc = src[srcj][2] if 0 <= srcj < len(src) and len(src[srcj]) > 2 else ""
        if sc == "Kids" and "Kids" not in out: out.append("Kids")
        return out

    series = []
    for s in sorted(series_of(c), key=lambda s: (norm(s["n"]), s["src"])):
        vs = sorted(s["v"], key=lambda i: (v[i][5] or 999, v[i][6] or 999, v[i][9] or "", i))
        meta = tvm.get(norm(s["n"])) or {}
        good = meta.get("ok") and not meta.get("miss")
        gc = Counter()
        for i in vs:
            for g in raw_g(v[i][10], v[i][3]): gc[g] += 1
        g = [x for x, k in gc.most_common() if k >= max(1, len(vs) * 0.3)]
        if good:
            tg = [TVM[x] for x in meta.get("g", []) if x in TVM]
            ty = TVM_TYPE.get(meta.get("type", ""))
            g2 = ([ty] if ty else []) + tg
            if "Kids" in g and "Kids" not in g2: g2.append("Kids")
            for x in g:
                if x in ("Wrestling", "True Crime", "Combat Sports", "Game Shows", "Talk & Variety", "Reality", "Anime") and x not in g2:
                    g2.append(x)
            g = g2 or g
        sh = c["shows"][s["sh"]] if "sh" in s else None
        cast = []
        for x in (sh["cast"] if sh else []):
            if 0 <= x < len(people0): cast.append(pid(people0[x]))
        for nm in (meta.get("cast", []) if good else []):
            p = pid(nm)
            if p is not None and p not in cast: cast.append(p)
        yrs = [v[i][8] for i in vs if v[i][8]]
        img = (sh or {}).get("img") or (meta.get("img") if good else "") or ""
        e = {"n": s["n"], "s": s["src"], "v": vs, "g": [CI[x] for x in g if x in CI][:5]}
        y = int(meta["y"]) if good and meta.get("y", "").isdigit() else (min(yrs) if yrs else 0)
        if y: e["y"] = y
        if cast: e["c"] = cast[:14]
        if img: e["i"] = img
        sm = (sh or {}).get("sum") or (meta.get("sum") if good else "")
        if sm: e["d"] = sm[:300]
        series.append(e)

    movies = []
    for i, t in enumerate(v):
        if not ok_item(t) or t[7] != "M":
            continue
        k = norm(movie_title(t)) + "|" + str(t[8] or "")
        meta = wd.get(k) or {}
        g = wd_genres(meta.get("g", [])) if not meta.get("miss") else []
        for x in raw_g(t[10], t[3]):
            if x not in g: g.append(x)
        cast = [pid(nm) for nm in meta.get("cast", [])]
        for x in t[11]:
            if 0 <= x < len(people0):
                p = pid(people0[x])
                if p not in cast: cast.append(p)
        e = [i, [CI[x] for x in g if x in CI][:5]]
        cast = [p for p in cast if p is not None][:14]
        if cast: e.append(cast)
        movies.append(e)

    # specials / one-offs that are not series or movies (fights, events, documentaries)
    inser = set(i for s in series for i in s["v"]); inmv = set(m[0] for m in movies)
    other = [[i, [CI[x] for x in raw_g(t[10], t[3]) if x in CI][:4]] for i, t in enumerate(v)
             if ok_item(t) and i not in inser and i not in inmv]
    out = {"ver": 1, "built": c.get("built", ""), "n": len(v), "genres": CANON, "series": series, "movies": movies,
           "other": other, "people": ppl,
           "src": [x[1] if len(x) > 1 else "" for x in src]}
    return {OUT: json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode("utf-8")}


def main():
    c = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))
    a = sys.argv[1:]
    if a and a[0] == "--fetch-tvm":
        fetch_tvm(c, int(a[1]) if len(a) > 1 else 100); return 0
    if a and a[0] == "--fetch-wd":
        fetch_wd2(c); return 0
    for p, b in build_odx(c).items():
        f = ROOT / p; f.parent.mkdir(parents=True, exist_ok=True); f.write_bytes(b)
        print(p, len(b), "bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
