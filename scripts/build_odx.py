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
  python3 scripts/build_odx.py --fetch-wd3 [secs]  # cast for every movie still without one (Wikipedia page -> Wikidata
                                              # item, year +-1, P161 cast + P725 voices), slow with 429 backoff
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
    def fold(ss):
        # the real series (catalog show) stays the base; a channel's loose copy of an episode the series already
        # lists (same "| M.D.YYYY" air date in the title) is left out, so the series never shows it twice
        ss.sort(key=lambda s: ("sh" not in s, -len(s["v"])))
        base = dict(ss[0]); ids = list(base["v"])
        seen = {odate(v[i][1]) for i in ids} - {None} if "sh" in base else set()
        for s in ss[1:]:
            for i in s["v"]:
                d = odate(v[i][1]) if "sh" not in s else None
                if d and d in seen:
                    continue
                ids.append(i)
        base["v"] = sorted(set(ids))
        return base
    by = defaultdict(list)
    for s in out:
        by[norm(s["n"])].append(s)
    merged = [ss[0] if len(ss) == 1 else fold(ss) for ss in by.values()]
    # WWF/WWE are one brand across eras (renamed May 2002): "WWF SmackDown!" copies belong with "WWE SmackDown".
    # Only folds loose title groups into at most one catalog show; two real shows are never merged.
    bb = defaultdict(list)
    for s in merged:
        bb[re.sub(r"^(wwf|wwe) ", "", norm(s["n"]))].append(s)
    final = []
    for ss in bb.values():
        if len(ss) == 1 or sum(1 for s in ss if "sh" in s) > 1:
            final.extend(ss)
        else:
            final.append(fold(ss))
    return final


ODATE = re.compile(r" \| (\d{1,2})\.(\d{1,2})\.(\d{4})")


def odate(t):
    m = ODATE.search(t or "")
    return m.groups() if m else None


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


def get_polite(url, tries=7):
    """GET JSON with backoff: honours Retry-After on 429/503 (Wikidata / Wikipedia rate limits), 5 s, 10 s, 20 s ..."""
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            ra = e.headers.get("Retry-After") if e.headers else None
            wait = int(ra) if ra and ra.isdigit() else min(120, 5 * 2 ** k)
            print(f"  http {e.code}, waiting {wait}s", flush=True)
            time.sleep(wait)
        except Exception as e:
            time.sleep(min(60, 3 * 2 ** k))
    return False


FILMISH = {"Q11424", "Q506240", "Q24869", "Q202866", "Q93204", "Q226730", "Q24862", "Q229390", "Q17517379", "Q1261214",
           "Q20667187", "Q336144", "Q2484376", "Q52207399", "Q1054574", "Q130232", "Q157394", "Q2321734", "Q19367312",
           "Q645928", "Q622548", "Q1146335", "Q3072049", "Q28968511", "Q29168811", "Q28968258", "Q959790", "Q2297927",
           "Q20650540", "Q1361932", "Q842256", "Q188473", "Q4984974", "Q590103", "Q1200678", "Q860626", "Q319221",
           "Q1257444", "Q7510990", "Q1935609", "Q201658", "Q1342372", "Q471839", "Q859369", "Q1033891", "Q248583",
           "Q12912091", "Q2165644", "Q2975633", "Q917408", "Q24866", "Q1339864", "Q21401869", "Q1047299", "Q13092"}
NOT_FILM = {"Q5398426", "Q7725634", "Q571", "Q47461344", "Q3464665", "Q21191270", "Q1259759", "Q7889", "Q482994",
            "Q134556", "Q105543609", "Q15416", "Q1667921", "Q4167410", "Q13406463", "Q5", "Q215380", "Q15632617"}


def fetch_wd3(c, budget=3600.0, every=False, retry=False):
    """2026-12-22 (Chase: 'searched Lindsay Lohan and it was basically nothing'): cast for every catalog movie that has
    none yet. Slow and polite (about 1 request a second, backoff on 429s). For each movie:
      1. Wikipedia page "<Title> (<year> film)", "<Title> (film)", "<Title>" (also '&' -> 'and', subtitle dropped),
         50 titles a request, -> its Wikidata item (pageprops.wikibase_item)
      2. Wikipedia full-text search "<Title> <year> film" for the ones still unmatched
      3. the item's claims via the Wikidata API: kept only when it is a film / TV film / special (P31), not a series,
         and its release year (P577) is the catalog year or one off; then P161 cast member + P725 voice actor + P136 genre
    Results go into scripts/cache/wikidata_movies.json (key 'normalized title|year', marked v3), so builds stay offline."""
    cache = load_cache("wikidata_movies.json")
    WP = "https://en.wikipedia.org/w/api.php?format=json&formatversion=2&"
    WDA = "https://www.wikidata.org/w/api.php?format=json&"
    mv = [(i, t) for i, t in enumerate(c["v"]) if ok_item(t) and t[7] == "M"]
    todo, seen = [], set()
    for i, t in mv:
        k = norm(movie_title(t)) + "|" + str(t[8] or "")
        if k in seen:
            continue
        seen.add(k)
        e = cache.get(k) or {}
        if (every or e.get("miss") or not e.get("cast") or k not in cache) and (not e.get("v3") or (retry and not e.get("cast") and not e.get("v3r"))):
            todo.append((k, movie_title(t), t[8] or 0))
    print(f"wd3: {len(todo)} movies to look up", flush=True)
    t0 = time.time(); last = [0.0]

    def pace(sec=1.0):
        w = last[0] + sec - time.time()
        if w > 0: time.sleep(w)
        last[0] = time.time()

    def variants(title):
        out = []
        t = re.sub(r"\s*\((19|20)\d\d\)\s*$", "", title).strip()
        t = re.sub(r":\s*\d+x\d+.*$", "", t).strip()
        for x in (t, t.replace("&", "and"), t.replace(" and ", " & ")):
            if x not in out: out.append(x)
        if ": " in t:
            out.append(t.split(": ", 1)[0])
        if " - " in t:
            out.append(t.split(" - ", 1)[0])
        m = re.match(r"^(?:Tyler Perry|LaVyrle Spencer|Stephen King|Dr\. Seuss|Disney)'s (.+)$", t)
        if m: out.append(m.group(1))
        x = re.sub(r"\s*\([^)]*\)\s*", " ", t).strip()
        if x and x != t: out.append(x)
        return [x for x in out if x]

    # 1. page titles -> items
    cand = defaultdict(list)          # key -> [qid, ...] in preference order
    reqs = []
    for k, title, yr in todo:
        vs = variants(title)
        for pri, fmt in enumerate(["{t} ({y} film)", "{t} (film)", "{t} ({y} TV film)", "{t}"]):
            if "{y}" in fmt and not yr: continue
            for vi, v in enumerate(vs):
                if vi and fmt == "{t}": continue
                reqs.append((k, pri * 10 + vi, fmt.format(t=v[:1].upper() + v[1:], y=yr)))
    titles = sorted(set(r[2] for r in reqs))
    page_q = {}
    for j in range(0, len(titles), 50):
        if time.time() - t0 > budget: break
        pace()
        d = get_polite(WP + "action=query&redirects=1&prop=pageprops&ppprop=wikibase_item&titles=" + urllib.parse.quote("|".join(titles[j:j + 50])))
        if not d: continue
        q = d.get("query", {})
        norm_map = {x["from"]: x["to"] for x in q.get("normalized", [])}
        redir = {x["from"]: x["to"] for x in q.get("redirects", [])}
        got = {p["title"]: (p.get("pageprops") or {}).get("wikibase_item") for p in q.get("pages", []) if not p.get("missing")}
        for tt in titles[j:j + 50]:
            x = norm_map.get(tt, tt); x = redir.get(x, x)
            if got.get(x): page_q[tt] = got[x]
    for k, pri, tt in sorted(reqs, key=lambda r: r[1]):
        qd = page_q.get(tt)
        if qd and qd not in cand[k]: cand[k].append(qd)
    print(f"wd3: page lookups done in {time.time()-t0:.0f}s, {len(cand)} movies have candidates", flush=True)

    claims, years, kinds = {}, {}, {}

    def load_claims(qs):
        qs = [q for q in qs if q not in claims]
        for j in range(0, len(qs), 50):
            pace()
            d = get_polite(WDA + "action=wbgetentities&props=claims&ids=" + "|".join(qs[j:j + 50]))
            for q, e in ((d or {}).get("entities") or {}).items():
                cl = e.get("claims", {}) or {}
                def vals(p, n=40):
                    out = []
                    for s_ in cl.get(p, [])[:n]:
                        try: out.append(s_["mainsnak"]["datavalue"]["value"]["id"])
                        except Exception: pass
                    return out
                ys = []
                for s_ in cl.get("P577", []):
                    try: ys.append(int(s_["mainsnak"]["datavalue"]["value"]["time"][1:5]))
                    except Exception: pass
                claims[q] = (vals("P136", 8), vals("P161", 24) + [x for x in vals("P725", 24) if x not in vals("P161", 24)])
                years[q] = ys; kinds[q] = set(vals("P31"))

    def pick(k, yr, qs):
        best = None
        for q in qs:
            if q not in claims: continue
            kd = kinds[q]
            if kd & NOT_FILM and not kd & FILMISH: continue
            if not (kd & FILMISH) and not claims[q][1]: continue
            ys = years[q]
            if yr and ys and min(abs(y - yr) for y in ys) > 1: continue
            if yr and not ys and not (kd & FILMISH): continue
            best = q; break
        return best

    load_claims(sorted(set(q for qs in cand.values() for q in qs)))
    found = {}
    for k, title, yr in todo:
        q = pick(k, yr, cand.get(k, []))
        if q: found[k] = q
    print(f"wd3: {len(found)} matched from page titles ({time.time()-t0:.0f}s)", flush=True)

    # 2. full-text search for the rest
    rest = [x for x in todo if x[0] not in found]
    for n_, (k, title, yr) in enumerate(rest):
        if time.time() - t0 > budget: print("wd3: budget reached during search"); break
        pace()
        srq = variants(title)[0] + (" %d" % yr if yr else "") + " film"
        d = get_polite(WP + "action=query&list=search&srlimit=5&srprop=&srsearch=" + urllib.parse.quote(srq))
        hits = [h["title"] for h in ((d or {}).get("query") or {}).get("search", [])]
        if not hits: continue
        pace()
        d2 = get_polite(WP + "action=query&redirects=1&prop=pageprops&ppprop=wikibase_item&titles=" + urllib.parse.quote("|".join(hits)))
        pages = ((d2 or {}).get("query") or {}).get("pages", [])
        order = {h: j for j, h in enumerate(hits)}
        qs = [(p.get("pageprops") or {}).get("wikibase_item") for p in sorted(pages, key=lambda p: order.get(p["title"], 99))]
        qs = [q for q in qs if q]
        # the hit's title must carry the movie's name (stops "a film by X" matching another film)
        nt = norm(variants(title)[0])
        okq = []
        for p in sorted(pages, key=lambda p: order.get(p["title"], 99)):
            q = (p.get("pageprops") or {}).get("wikibase_item")
            if q and nt and nt in norm(p["title"]): okq.append(q)
        load_claims(okq)
        q = pick(k, yr, okq)
        if q: found[k] = q
        if n_ % 50 == 49: print(f"  search {n_+1}/{len(rest)}, matched {len(found)}", flush=True)

    # 3. labels
    need = sorted(set(x for q in found.values() for g, cs in [claims[q]] for x in g + cs))
    lab = {}
    for j in range(0, len(need), 50):
        pace()
        d = get_polite(WDA + "action=wbgetentities&props=labels&languages=en&ids=" + "|".join(need[j:j + 50]))
        for q, e in ((d or {}).get("entities") or {}).items():
            l = (e.get("labels") or {}).get("en", {}).get("value")
            if l: lab[q] = l
    done = 0
    for k, title, yr in todo:
        old = cache.get(k) or {}
        q = found.get(k)
        if q:
            g, cs = claims[q]
            cast = [lab[x] for x in cs if x in lab]
            gs = [lab[x] for x in g if x in lab]
            rec = {"q": q, "g": gs or old.get("g", []), "cast": cast or old.get("cast", []), "v3": 1}
            cache[k] = rec; done += 1
        elif old and not old.get("miss"):
            old["v3"] = 1; cache[k] = old
        else:
            cache[k] = {"miss": 1, "v3": 1}
        if retry and not cache[k].get("cast"): cache[k]["v3r"] = 1
    save_cache("wikidata_movies.json", cache)
    have = sum(1 for v in cache.values() if v.get("cast"))
    print(f"wd3: matched {done} of {len(todo)} in {time.time()-t0:.0f}s; {have} movies with cast in the cache", flush=True)


def relabel_wd3(c):
    """Re-read cast / genre labels for every matched movie (a rate-limited label batch used to drop names, e.g.
    Denzel Washington from Training Day). Retries until every label is in."""
    cache = load_cache("wikidata_movies.json")
    WDA = "https://www.wikidata.org/w/api.php?format=json&"
    recs = {k: v for k, v in cache.items() if v.get("q")}
    qs = sorted(set(v["q"] for v in recs.values()))
    last = [0.0]

    def pace():
        w = last[0] + 1.0 - time.time()
        if w > 0: time.sleep(w)
        last[0] = time.time()

    claims = {}
    todo = list(qs)
    for attempt in range(6):
        miss = []
        for j in range(0, len(todo), 50):
            pace()
            d = get_polite(WDA + "action=wbgetentities&props=claims&ids=" + "|".join(todo[j:j + 50]))
            if not d: miss += todo[j:j + 50]; continue
            for q, e in (d.get("entities") or {}).items():
                cl = e.get("claims", {}) or {}
                def vals(p, n=40):
                    out = []
                    for s_ in cl.get(p, [])[:n]:
                        try: out.append(s_["mainsnak"]["datavalue"]["value"]["id"])
                        except Exception: pass
                    return out
                cast = vals("P161", 24); cast += [x for x in vals("P725", 24) if x not in cast]
                claims[q] = (vals("P136", 8), cast)
        todo = miss
        if not todo: break
    need = sorted(set(x for g, cs in claims.values() for x in g + cs))
    lab = {}
    todo = need
    for attempt in range(6):
        miss = []
        for j in range(0, len(todo), 50):
            pace()
            d = get_polite(WDA + "action=wbgetentities&props=labels&languages=en|mul&ids=" + "|".join(todo[j:j + 50]))
            if not d: miss += todo[j:j + 50]; continue
            for q, e in (d.get("entities") or {}).items():
                ls = e.get("labels") or {}
                l = (ls.get("en") or ls.get("mul") or {}).get("value")
                if l: lab[q] = l
        todo = miss
        if not todo: break
    print(f"relabel: {len(claims)}/{len(qs)} items, {len(lab)}/{len(need)} labels", flush=True)
    n = 0
    for k, v in recs.items():
        if v["q"] not in claims: continue
        g, cs = claims[v["q"]]
        cast = [lab[x] for x in cs if x in lab]; gs = [lab[x] for x in g if x in lab]
        if cast and cast != v.get("cast"): n += 1
        v["cast"] = cast or v.get("cast", []); v["g"] = gs or v.get("g", [])
        cache[k] = v
    save_cache("wikidata_movies.json", cache)
    print(f"relabel: {n} casts changed", flush=True)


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
        cast = [p for p in cast if p is not None][:20]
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
    if a and a[0] == "--relabel-wd3":
        relabel_wd3(c); return 0
    if a and a[0] == "--fetch-wd3":
        fetch_wd3(c, budget=float(a[1]) if len(a) > 1 else 3600.0, retry="retry" in a); return 0
    for p, b in build_odx(c).items():
        f = ROOT / p; f.parent.mkdir(parents=True, exist_ok=True); f.write_bytes(b)
        print(p, len(b), "bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
