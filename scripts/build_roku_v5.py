#!/usr/bin/env python3
"""Cable Roku 5.0 server-driven layout (Prism design). Writes roku/v5/ from the SAME inputs the web preview reads,
so a layout / content / curation change reaches every Roku with no channel upload:

  inputs   roku/v2/odx/idx.json (+ odx/s/<k>.json synopsis, odx/mc cast), roku/v2/guide.json, roku/v2/ch/<id>.json (ov specials),
           roku/v2/od3/soon/<hour>.json (what airs when), preview/art.json, preview/config/{taxonomy,hubs,featured-live,roku}.json,
           preview/brand/hubs/*.png (hub wordmarks)
  outputs  roku/v5/home.json  movies.json  tv.json  hubs.json  hub/<id>.json  g/<id>.json   (pages: hero + rails, or a grid)
           roku/v5/now/<hour>.json      what is on the "On Now" channels during that hour (tiny; 48 h ahead like soon/)
           roku/v5/img/{p,b,h,t}/<hash>.jpg   pre-sized images: posters 200x300, wide cards 448x252, hero 1280x720, tiles 320x180
           roku/v5/whats_new.json       the Roku What's New notes (the web keeps /whats_new.json)

Images are fetched once and kept (incremental: a source url maps to one file name); files no page uses are removed.
Viewer text never names where files are hosted (archive.org, YouTube, Rumble, Drive): clean() drops such sentences and
check() fails the build if one slips into any output.
Usage: python3 scripts/build_roku_v5.py [--no-images]   (needs Pillow for images; without it, existing images are reused)
"""
import hashlib, io, json, math, os, re, sys, time, glob, urllib.request, urllib.error, concurrent.futures as cf

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
V2 = os.path.join(ROOT, "roku", "v2")
OUT = os.path.join(ROOT, "roku", "v5")
CFG = os.path.join(ROOT, "preview", "config")
TVM = "https://static.tvmaze.com/uploads/images/"
FONT = os.path.join(ROOT, "roku-src", "fonts", "inter-700.ttf")
UA = "CableRokuBuild/5.0 (https://watch.cable-tv.workers.dev; images resized once for TV)"
NOW = time.time()
DAY = int((NOW - 5 * 3600) // 86400)
NO_IMAGES = "--no-images" in sys.argv
BAD = re.compile(r"internet archive|archive\.org|youtube|rumble|google drive|drive\.google|streaming on cable on demand", re.I)

try:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
except Exception:  # pragma: no cover
    Image = None


def J(p, d=None):
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return d


def W(p, obj):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    if os.path.exists(p):
        with open(p, encoding="utf-8") as f:
            if f.read() == s:
                return
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)


# ---------- helpers (ports of preview/app.js) ----------
def norm(s):
    s = str(s or "").lower().replace("&", "and")
    s = re.sub(r"^the\s+", "", s)
    return re.sub(r"[^a-z0-9]+", "", s)


def jhash(s):
    """app.js hash(): FNV-1a over UTF-16 code units"""
    h = 2166136261
    b = str(s).encode("utf-16-le")
    for i in range(0, len(b), 2):
        h ^= b[i] | (b[i + 1] << 8)
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def seeded(arr, seed):
    a = list(arr)
    s = seed or 1
    for i in range(len(a) - 1, 0, -1):
        s = (s * 9301 + 49297) % 233280
        j = int(s / 233280 * (i + 1))
        a[i], a[j] = a[j], a[i]
    return a


def clean(s):
    s = re.sub(r"\s+", " ", str(s or "")).strip()
    if not s:
        return ""
    parts = re.findall(r"[^.!?]+[.!?]*", s) or [s]
    return "".join(x for x in parts if not BAD.search(x)).strip()


def ctitle(s):
    s = re.sub(r"[\s._-]+(EAC3|E?AC-?3|DDP?\s?\d|AAC\d?|x\.?26[45]|H\.?26[45]|HEVC|10bit|\d{3,4}p|WEB[- .]?(DL|Rip)?|BluRay|BRRip|DVDRip|HDTV|XviD|AMZN|NF)\b.*$", "", str(s or ""), flags=re.I)
    s = re.sub(r"\s+\d\s\d\s*-\w+$", "", s)
    s = re.sub(r"^(.{3,}?) - \1\b\s*", r"\1 ", s)
    return s.strip()


def dur(sec):
    m = round(sec / 60)
    return (str(m // 60) + "h" + (" %dm" % (m % 60) if m % 60 else "")) if m >= 60 else "%dm" % m


def tv(p):
    return "" if not p else (p if p.startswith("http") else TVM + p)


def short(s, n):
    s = str(s or "")
    return s if len(s) <= n else s[: n - 1].rstrip() + "\u2026"


# ---------- catalog model (port of app.js build()) ----------
def in_list(a, k):
    return bool(a) and k in set(a)


def tkey(it):
    return "m:%s:%s" % (norm(it["n"]), it["y"]) if it["t"] == "m" else "s:" + norm(it["n"])


def match_rule(r, it):
    k = tkey(it)
    if in_list(r.get("exc"), k):
        return False
    if in_list(r.get("inc"), k):
        return True
    if r.get("only"):
        return False
    g = it["g"]
    top = g[: r.get("top") or 2]
    if r.get("kidflag") == 1 and not it["kid"]:
        return False
    if r.get("kids") == 1 and not it.get("kidt"):
        return False
    if r.get("kids") == 0 and it.get("kidt"):
        return False
    if r.get("ymax") and not (it["y"] and r.get("ymin", 0) <= it["y"] <= r["ymax"]):
        return False
    has = not r.get("any") and not r.get("anyTop") and not r.get("nets")
    if r.get("any") and any(x in g for x in r["any"]):
        has = True
    if not has and r.get("anyTop") and any(x in top for x in r["anyTop"]):
        has = True
    if not has and r.get("nets") and it["net"] in r["nets"]:
        has = True
    if not has:
        return False
    if r.get("none") and any(x in g for x in r["none"]):
        return False
    if r.get("noneFirst") and g and g[0] in r["noneFirst"]:
        return False
    if r.get("notNets") and it["net"] in r["notNets"]:
        return False
    return True


class Cat:
    def __init__(self):
        self.idx = J(os.path.join(V2, "odx", "idx.json"))
        if not self.idx or not isinstance(self.idx.get("sh"), list):
            raise SystemExit("build_roku_v5: roku/v2/odx/idx.json missing or bad")
        self.tax = J(os.path.join(CFG, "taxonomy.json"))
        self.hubcfg = J(os.path.join(CFG, "hubs.json"))
        art = J(os.path.join(ROOT, "preview", "art.json"), {}) or {}
        self.art = {"s": art.get("s", {}), "m": art.get("m", {}), "x": art.get("x", {})}
        self.guide = J(os.path.join(V2, "guide.json"), {"ch": []})
        self.shows, self.movies, self.all = [], [], {}
        self.build()

    def art_url(self, s):
        if not s:
            return ""
        i = s.find("|")
        if i == 1:
            n = int(s[0])
            pre = self.idx.get("pre", [])
            if n < len(pre):
                return pre[n] + s[2:]
        return s if s.startswith("http") else ""

    def xart(self, it, k):
        """replacement artwork from art.json x (scripts/preview_posters): small 240x360 poster, 1280x720 / 640x360 backdrop"""
        x = self.art["x"].get(k)
        if not x:
            return
        it["poster"] = XART + "p/" + x[0] + "-s.jpg"
        if x[1] & 2:
            it["tvm"], it["r"], it["bg"], it["wt"] = 0, 0, "", ""
        if x[1] & 1:
            it["card"] = it["bg"] = XART + "b/" + x[0] + ".webp"  # titled 16:9 card (wide rails)
        if x[1] & 4:
            it["bg"] = XART + "b/" + x[0] + "-c.webp"  # same art without type (hero, where Roku draws the title)
        if x[1] & 8:
            it["xe"] = XART + "e/" + x[0] + "/"  # + <episode id>.jpg, 640x360 per-episode cards

    def build(self):
        idx = self.idx
        ft = {k: i + 1 for i, k in enumerate(idx.get("ft", []))}
        seen = set()
        for k, r in enumerate(idx["sh"]):
            key = "s:" + norm(r[0])
            if key in seen:
                continue
            seen.add(key)
            a = self.art["s"].get(r[0])
            it = {"t": "s", "k": k, "id": "s%d" % k, "n": r[0], "net": idx["net"][r[1]] if r[1] is not None and r[1] >= 0 else "",
                  "g": [idx["g"][i] for i in (r[2] or [])], "y": r[3] or 0, "img": self.art_url(r[4]), "eps": r[5] or 0,
                  "kid": r[6] == 1, "add": str(r[7] or ""), "ns": (r[8] if len(r) > 8 else 0) or 0, "ft": ft.get(k, 0), "r": 0, "bg": "", "po": ""}
            if a:
                it["tvm"] = a[0]
                it["r"] = a[1] or 0
                it["bg"] = tv(a[2])
                it["po"] = tv(a[3])
            if not it["eps"]:
                continue
            it["poster"] = it["img"] or it["po"] or ""
            self.xart(it, "s|" + r[0])
            it["pop"] = (it["r"] or 6.4) + math.log10(it["eps"] + 1) * .8 + ((3 - it["ft"] / 40) if it["ft"] else 0) + (.5 if it["poster"] else -2) + (.4 if it["bg"] else 0)
            self.shows.append(it)
            self.all[it["id"]] = it
        mseen = {}
        for r in idx["mv"]:
            a = self.art["m"].get("%s|%s" % (r[1], r[2]))
            it = {"t": "m", "ci": r[0], "id": "m%d" % r[0], "n": r[1], "y": r[2] or 0, "g": [idx["g"][i] for i in (r[3] or [])],
                  "net": idx["net"][r[4]] if r[4] is not None and r[4] >= 0 else "", "img": self.art_url(r[5]), "kid": r[6] == 1,
                  "len": r[7] or 0, "add": str(r[8] or ""), "poster": "", "wt": "", "bg": "", "r": 0}
            if a:
                it["poster"] = a[0]
                it["wt"] = a[1] if len(a) > 1 else ""
            self.xart(it, "m|%s|%s" % (r[1], r[2]))
            nk = norm(r[1])
            y = r[2] or 0
            prev = mseen.get(nk + "|%s" % y) or mseen.get(nk + "|%s" % (y - 1)) or mseen.get(nk + "|%s" % (y + 1)) or (mseen.get(nk + "|0") if y else None)
            if prev:
                if not prev["poster"] and it["poster"]:
                    prev["poster"] = it["poster"]
                    prev["wt"] = it["wt"]
                continue
            mseen[nk + "|%s" % y] = it
            it["pop"] = (7.5 if it["poster"] else 5) + (1 if 1980 <= it["y"] < 2016 else 0) + (.2 if len(it["g"]) > 2 else 0) + (jhash(it["n"] + str(DAY)) % 100) / 400
            self.movies.append(it)
            self.all[it["id"]] = it
        self.gen = {}
        for ty in ("tv", "movies"):
            lst = self.shows if ty == "tv" else self.movies
            kr = next((r for r in self.tax[ty] if r["id"] == "kids"), None)
            for it in lst:
                it["kidt"] = bool(kr and match_rule(kr, it))
            gens = []
            for r in self.tax[ty]:
                items = sorted([it for it in lst if match_rule(r, it)], key=lambda x: -x["pop"])
                if len(items) >= 4:
                    gens.append({"id": r["id"], "t": r["t"], "ty": ty, "items": items})
            self.gen[ty] = gens
            for it in lst:
                it["gen"] = []
            for g in gens:
                for it in g["items"]:
                    it["gen"].append(g)
        self.ch = [c for c in self.guide.get("ch", []) if not c.get("lock") and c.get("k") != "web"]
        self.chById = {c["id"]: c for c in self.ch}
        hubs = []
        for h in self.hubcfg["hubs"]:
            gl = h.get("genres") or []
            items = []
            for it in self.shows + self.movies:
                k = tkey(it)
                if in_list(h.get("exc"), k):
                    continue
                if in_list(h.get("inc"), k) or it["net"] in h["nets"] or any(x in it["g"] for x in gl):
                    items.append(it)
            items.sort(key=lambda x: -x["pop"])
            c = self.chById.get(h.get("ch") or "")
            if len(items) >= (self.hubcfg.get("min") or 8):
                hubs.append({"id": h["id"], "t": h["t"], "tag": h.get("tag", ""), "c": h.get("c") or ["#222222", "#444444"],
                             "ch": h["ch"] if c else "", "items": items, "nets": h["nets"]})
        self.hubs = hubs


def pop_sorted(lst):
    return sorted(lst, key=lambda x: -x["pop"])


def by_new(lst):
    return sorted(lst, key=lambda x: (x["add"], x["pop"]), reverse=True)


def with_posters(lst):
    return [x for x in lst if x.get("poster")]


def uniq(lst):
    s, out = set(), []
    for it in lst:
        if it["id"] not in s:
            s.add(it["id"])
            out.append(it)
    return out


def hero_pick(lst, n, seed):
    c = [it for it in lst if it.get("bg") and (it["t"] != "s" or it.get("ft") or it.get("r", 0) >= 7.4) and not it.get("kidt")][:30]
    if len(c) < n:
        c = (c + [it for it in lst if it.get("bg") and it not in c])[:30]
    pick = seeded(c, seed)[:n]
    return pick or with_posters(lst)[:n]


# ---------- images ----------
class Img:
    """Every image a page uses: source url -> roku/v5/img/<kind>/<hash>.jpg, fetched and resized once."""
    SIZES = {"p": (200, 300), "b": (448, 252), "h": (1280, 720)}

    def __init__(self):
        self.want = {}  # rel path -> (kind, src, extra)
        self.ok = set()

    def name(self, kind, src, extra=""):
        hsh = hashlib.sha1((kind + "|" + src + "|" + extra).encode()).hexdigest()[:14]
        rel = "img/%s/%s.jpg" % (kind, hsh)
        self.want[rel] = (kind, src, extra)
        return rel

    def poster(self, it):
        src = it.get("poster") or ""
        if not src:
            return ""
        # TVmaze: the 210x295 medium_portrait is plenty for a 200x300 card
        src = src.replace("/original_untouched/", "/medium_portrait/")
        return self.name("p", src)

    def wide(self, it):
        if it.get("card"):
            return self.name("b", it["card"])
        if it.get("bg"):
            return self.name("b", it["bg"])
        if it.get("poster"):
            return self.name("b", it["poster"].replace("/original_untouched/", "/medium_portrait/"), "poster")
        return ""

    def hero(self, it):
        if it.get("bg"):
            return self.name("h", it["bg"])
        if it.get("poster"):
            return self.name("h", it["poster"], "poster")
        return ""

    def tile(self, key, title, c1, c2, logo=""):
        return self.name("t", "tile:" + key, json.dumps([title, c1, c2, logo]))


import threading
_WM_LOCK = threading.Lock()
_WM_LAST = [0.0]
_DEADLINE = [0.0]  # set by run_images when a time budget is given; fetches past it give up at once


def wm_thumb(url):
    """Wikimedia original -> its 330px standard thumbnail (cached at Wikimedia, a fraction of the bytes)"""
    m = re.match(r"^(https://upload\.wikimedia\.org/wikipedia/(?:en|commons))/([0-9a-f])/([0-9a-f]{2})/([^?/]+)", url)
    if not m:
        return url
    name = m.group(4)
    tn = "330px-" + name + (".png" if name.lower().endswith(".svg") else "")
    return "%s/thumb/%s/%s/%s/%s" % (m.group(1), m.group(2), m.group(3), name, tn)


XART = "https://watch.cable-tv.workers.dev/preview/art/"


def fetch(url, tries=4):
    if url.startswith(XART):  # our own replacement artwork: read it from the repo (works before deploy)
        try:
            with open(os.path.join(ROOT, "preview", "art", url[len(XART):]), "rb") as f:
                return f.read()
        except OSError:
            pass
    wm = "wikimedia.org" in url
    urls = [wm_thumb(url), url] if wm and wm_thumb(url) != url else [url]
    err = None
    for u in urls:
        for i in range(tries):
            if _DEADLINE[0] and time.time() > _DEADLINE[0]:
                return None
            if wm:
                # Wikimedia rate-limits bursts (HTTP 429): one request at a time, ~3 per second
                with _WM_LOCK:
                    wait = _WM_LAST[0] + 0.34 - time.time()
                    if _DEADLINE[0] and time.time() + max(0, wait) > _DEADLINE[0]:
                        return None
                    if wait > 0:
                        time.sleep(wait)
                    _WM_LAST[0] = time.time()
            try:
                req = urllib.request.Request(u, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=12) as r:
                    return r.read()
            except urllib.error.HTTPError as e:
                err = e
                if e.code == 404:
                    break
                if e.code == 429:
                    ra = e.headers.get("Retry-After") if e.headers else None
                    try:
                        ra = min(10, float(ra))
                    except (TypeError, ValueError):
                        ra = 5 * (i + 1)
                    if wm:
                        with _WM_LOCK:
                            _WM_LAST[0] = time.time() + ra
                    else:
                        time.sleep(ra)
                    continue
                time.sleep(1.5 * (i + 1))
            except Exception as e:  # noqa
                err = e
                time.sleep(1.5 * (i + 1))
    print("  image fetch failed:", url[:120], err)
    return None


def hexc(s):
    s = s.lstrip("#")
    if len(s) == 3:
        s = "".join(ch * 2 for ch in s)
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


def grad(w, h, c1, c2):
    a, b = hexc(c1), hexc(c2)
    im = Image.new("RGB", (w, h))
    px = im.load()
    for x in range(w):
        for y in range(h):
            t = (x / w * .7 + y / h * .3)
            px[x, y] = tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
    return im


def cover(im, w, h):
    iw, ih = im.size
    sc = max(w / iw, h / ih)
    im = im.resize((max(w, int(iw * sc + .5)), max(h, int(ih * sc + .5))), Image.LANCZOS)
    x = (im.size[0] - w) // 2
    y = (im.size[1] - h) // 4 if h > w else (im.size[1] - h) // 2
    return im.crop((x, y, x + w, y + h))


def poster_scene(im, w, h):
    """a poster on a wide card / hero: blurred, darkened poster fill with the sharp poster at the right"""
    bg = cover(im, w // 8, h // 8).filter(ImageFilter.GaussianBlur(3)).resize((w, h), Image.BILINEAR)
    bg = Image.blend(bg, Image.new("RGB", (w, h), (11, 9, 18)), .45)
    ph = int(h * .86)
    pw = int(ph * 2 / 3)
    p = cover(im, pw, ph)
    bg.paste(p, (w - pw - int(w * .08), (h - ph) // 2))
    return bg


def make_image(rel, kind, src, extra):
    path = os.path.join(OUT, rel)
    if kind == "t":
        title, c1, c2, logo = json.loads(extra)
        im = grad(320, 180, c1, c2)
        dr = ImageDraw.Draw(im, "RGBA")
        # soft sheen, like the web tile
        for i in range(60):
            dr.line([(i * 6 - 60, 0), (i * 6 + 40, 180)], fill=(255, 255, 255, 3))
        if logo and os.path.exists(logo):
            lg = Image.open(logo).convert("RGBA")
            sc = min(210 / lg.size[0], 84 / lg.size[1])
            lg = lg.resize((max(1, int(lg.size[0] * sc)), max(1, int(lg.size[1] * sc))), Image.LANCZOS)
            im.paste(lg, ((320 - lg.size[0]) // 2, (180 - lg.size[1]) // 2), lg)
        else:
            size = 40 if len(title) < 12 else 32 if len(title) < 18 else 26
            f = ImageFont.truetype(FONT, size)
            lines = [title]
            if f.getlength(title) > 280 and " " in title:
                mid = len(title) // 2
                sp = min([i for i, ch in enumerate(title) if ch == " "], key=lambda i: abs(i - mid))
                lines = [title[:sp], title[sp + 1:]]
            lh = size + 6
            y = (180 - lh * len(lines)) // 2
            for ln in lines:
                dr.text(((320 - f.getlength(ln)) / 2, y), ln, font=f, fill=(255, 255, 255, 255))
                y += lh
        os.makedirs(os.path.dirname(path), exist_ok=True)
        im.save(path, "JPEG", quality=84, optimize=True)
        return True
    data = fetch(src)
    if not data:
        return False
    try:
        im = Image.open(io.BytesIO(data)).convert("RGB")
    except Exception as e:
        print("  image decode failed:", src[:100], e)
        return False
    w, h = Img.SIZES[kind]
    if kind == "p":
        out, q = cover(im, w, h), 78
    elif extra == "poster":
        out, q = poster_scene(im, w, h), 76
    else:
        out, q = cover(im, w, h), (74 if kind == "h" else 78)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    out.save(path, "JPEG", quality=q, optimize=True, progressive=False)
    return True


def run_images(img):
    have = set()
    for p in glob.glob(os.path.join(OUT, "img", "*", "*.jpg")):
        have.add(os.path.relpath(p, OUT).replace(os.sep, "/"))
    # Wikimedia is rate-limited to ~3 requests/s, so everything else is made first (and never waits behind it)
    todo = sorted([r for r in img.want if r not in have], key=lambda r: ("wikimedia.org" in img.want[r][1], img.want[r][0] not in ("h", "b", "t")))
    if Image is None or NO_IMAGES:
        print("images: skipped (%s), %d missing" % ("no Pillow" if Image is None else "--no-images", len(todo)))
    else:
        print("images: %d wanted, %d to make" % (len(img.want), len(todo)))
        budget = float(os.environ.get("V5_IMG_SECONDS", "0") or 0)  # 0 = no limit (CI); a budget lets a short shell finish in passes
        t0 = time.time()
        if budget:
            _DEADLINE[0] = t0 + budget
        ex = cf.ThreadPoolExecutor(10)
        futs = {ex.submit(make_image, r, *img.want[r]): r for r in todo}
        try:
            for f in cf.as_completed(futs, timeout=budget or None):
                try:
                    if f.result():
                        have.add(futs[f])
                except Exception as e:
                    print("  image failed:", futs[f], e)
        except cf.TimeoutError:
            print("images: time budget reached after %.0fs; run again to finish" % (time.time() - t0))
            for f in futs:
                if f.done() and not f.cancelled() and f.exception() is None and f.result():
                    have.add(futs[f])
        ex.shutdown(wait=True, cancel_futures=True)
    img.ok = {r for r in img.want if r in have}
    # drop images no page uses any more
    gone = 0
    for r in have - set(img.want):
        try:
            os.remove(os.path.join(OUT, r))
            gone += 1
        except OSError:
            pass
    print("images: %d ready, %d removed" % (len(img.ok), gone))


# ---------- pages ----------
class Pages:
    def __init__(self, cat):
        self.c = cat
        self.img = Img()
        self.syn = {}
        self.mc = {}

    def meta(self, it):
        m = []
        if it["y"]:
            m.append(str(it["y"]))
        if it["t"] == "s":
            m.append("%d Seasons" % it["ns"] if it["ns"] > 1 else "1 Episode" if it["eps"] == 1 else "%d Episodes" % it["eps"])
        elif it.get("len"):
            m.append(dur(it["len"]))
        g = it["gen"][0]["t"] if it.get("gen") else (it["g"][0] if it["g"] else "")
        if g:
            m.append(g)
        return " \u00b7 ".join(m)

    def synopsis(self, it):
        if it["id"] in self.syn:
            return self.syn[it["id"]]
        d = ""
        if it["t"] == "s":
            s = J(os.path.join(V2, "odx", "s", "%d.json" % it["k"]), {}) or {}
            d = clean(s.get("d", ""))
        else:
            ci = it["ci"]
            b = ci % 32
            if b not in self.mc:
                self.mc[b] = J(os.path.join(V2, "odx", "mc", "%d.json" % b), {}) or {}
            cast = self.mc[b].get(str(ci)) or []
            if cast:
                d = "Starring " + ", ".join(cast[:4]) + "."
        if d and (len(d) > 300 or not re.search(r"[.!?\"\u201d)]$", d)):
            cut = d[:300]
            k = max(cut.rfind(". "), cut.rfind("! "), cut.rfind("? "), cut.rfind(".") if cut.endswith(".") else -1)
            d = cut[: k + 1] if k > 100 else re.sub(r"\s+\S*$", "", cut).rstrip(" ,;:") + "\u2026"
        self.syn[it["id"]] = d
        return d

    def item(self, it, wide=False, hero=False):
        o = {"t": it["t"], "n": it["n"], "y": it["y"] or 0, "m": self.meta(it)}
        if it["t"] == "s":
            o["k"] = it["k"]
        else:
            o["ci"] = it["ci"]
        # Kids profiles see Kids & Family only (the strict allow-list in taxonomy.json), like the web's kids rule
        if it.get("kidt"):
            o["kid"] = 1
        p = self.img.poster(it)
        if p:
            o["p"] = p
        if it.get("net"):
            o["net"] = it["net"]
        if wide:
            w = self.img.wide(it)
            if w:
                o["w"] = w
        if hero:
            h = self.img.hero(it)
            if h:
                o["h"] = h
            o["d"] = self.synopsis(it)
            if it.get("r"):
                o["r"] = round(it["r"], 1)
            gs = [g["t"] for g in it.get("gen", [])][:2] or it["g"][:1]
            o["g"] = gs
            o["kind"] = "Series" if it["t"] == "s" else "Movie"
        return o

    def rail(self, title, items, typ="poster", more="", rid=""):
        items = [x for x in items if x]
        if not items:
            return None
        r = {"t": title, "type": typ, "items": items}
        if more:
            r["more"] = more
        if rid:
            r["id"] = rid
        return r

    def posters(self, lst, n=24):
        return [self.item(it) for it in lst[:n]]

    def gen_rail(self, ty, gid, title=None):
        g = next((x for x in self.c.gen[ty] if x["id"] == gid), None)
        if not g:
            return None
        lst = with_posters(g["items"]) + [x for x in g["items"] if not x.get("poster")]
        return self.rail(title or g["t"], self.posters(lst, 24), more="g/%s-%s" % (ty, gid))

    def hub_tiles(self, hubs):
        out = []
        for h in hubs:
            logo = os.path.join(ROOT, "preview", "brand", "hubs", h["id"] + ".png")
            kids = sum(1 for it in h["items"] if it.get("kidt"))
            o = {"hub": h["id"], "n": h["t"], "p": self.img.tile("hub-" + h["id"], h["t"], h["c"][0], h["c"][1], logo if os.path.exists(logo) else "")}
            if kids >= 8:
                o["kid"] = 1
            out.append(o)
        return out

    def genre_tiles(self, ty):
        cols = [["#3a1d5c", "#ff2e7e"], ["#1d2b5c", "#7b4dff"], ["#5c2a1d", "#ff8a3d"], ["#1d4a5c", "#2e9bff"], ["#4a1d5c", "#c04dff"], ["#5c1d33", "#ff4d6a"]]
        out = []
        for i, g in enumerate(self.c.gen[ty]):
            c = cols[i % len(cols)]
            o = {"g": "%s-%s" % (ty, g["id"]), "n": g["t"], "p": self.img.tile("g-%s-%s" % (ty, g["id"]), g["t"], c[0], c[1])}
            if g["id"] == "kids":
                o["kid"] = 1
            out.append(o)
        return out

    def decade_tiles(self, ty):
        out = []
        lst = self.c.shows if ty == "tv" else self.c.movies
        for d in self.c.tax.get("decades", []):
            n = sum(1 for it in lst if d <= it["y"] < d + 10)
            if n < 6:
                continue
            lab = str(d) + "s" if (d % 100 == 0 and d >= 2000) else "'" + str(d)[2:] + "s"
            out.append({"g": "%s-d%d" % (ty, d), "n": "The %ds" % d, "p": self.img.tile("d-%s-%d" % (ty, d), lab, "#201a2b", "#3a2550")})
        return out

    # -- pages --
    def home(self):
        c = self.c
        hero = uniq(hero_pick(pop_sorted(c.shows)[:60], 3, DAY) + hero_pick(with_posters(c.movies)[:40], 2, DAY + 7))
        heroIds = {it["id"] for it in hero}
        trend = sorted([it for it in c.shows if it["ft"]], key=lambda x: x["ft"])
        feat = seeded(pop_sorted([it for it in c.shows if it.get("bg") and not it.get("kidt") and it["id"] not in heroIds and (it["ft"] or it["r"] >= 7.6)])[:40], DAY + 3)[:12]
        pop_movies = seeded(with_posters(c.movies)[:120], DAY)[:24]
        new_on = by_new(with_posters(c.shows + c.movies))[:24]
        kids = pop_sorted(with_posters([it for it in c.shows + c.movies if it.get("kidt")]))
        classics = pop_sorted(with_posters([it for it in c.shows + c.movies if it["y"] and it["y"] < 1980]))
        rails = [
            {"t": "Continue Watching", "type": "cw", "items": [], "id": "cw"},
            self.rail("Featured on Cable", [self.item(it, wide=True) for it in feat], "wide"),
            self.rail("Top 10 Shows on Cable", [self.item(it) for it in trend[:10]], "top10"),
            {"t": "On Now", "type": "live", "items": [{"ch": x} for x in self.live_picks()], "id": "live"},
            self.rail("Hubs", self.hub_tiles(c.hubs[:16]), "hub", more="hubs"),
            self.rail("Popular Movies", self.posters(pop_movies), more="movies"),
            self.rail("New on Cable", self.posters(new_on)),
            self.rail("Trending Shows", self.posters(with_posters(trend[10:]) + with_posters(c.shows)[:10]), more="tv"),
            self.gen_rail("tv", "comedy", "Comedy Series"),
            self.gen_rail("movies", "action", "Action Movies"),
            self.gen_rail("tv", "crime", "Crime & Mystery"),
            self.rail("Kids & Family", self.posters(kids)),
            self.gen_rail("tv", "reality"),
            self.gen_rail("movies", "horror", "Horror Movies"),
            self.gen_rail("tv", "wrestling"),
            self.rail("Classics", self.posters(classics)),
            self.gen_rail("tv", "animation"),
            self.gen_rail("movies", "comedy", "Comedy Movies"),
        ]
        return {"page": "home", "hero": [self.item(it, hero=True) for it in hero], "heroKids": self.kids_hero(c.shows + c.movies), "rails": [r for r in rails if r]}

    def type_page(self, ty):
        c = self.c
        lst = c.shows if ty == "tv" else c.movies
        srt = pop_sorted(lst)
        hero = hero_pick(srt[:80], 5, DAY + 3) if ty == "tv" else hero_pick(with_posters(srt)[:60], 5, DAY + 5)
        rails = [self.rail("Genres", self.genre_tiles(ty), "tile")]
        if ty == "tv":
            trend = sorted([it for it in c.shows if it["ft"]], key=lambda x: x["ft"])
            rails += [self.rail("Top 10 Shows on Cable", [self.item(it) for it in trend[:10]], "top10"),
                      self.rail("Trending Now", self.posters(with_posters(trend[10:])))]
        else:
            rails.append(self.rail("Popular Movies", self.posters(seeded(with_posters(srt)[:120], DAY)[:24])))
        rails.append(self.rail("New on Cable", self.posters(by_new(with_posters(lst))[:24])))
        want = "s" if ty == "tv" else "m"
        rails.append(self.rail("Hubs", self.hub_tiles([h for h in c.hubs if any(it["t"] == want for it in h["items"])]), "hub", more="hubs"))
        for i, g in enumerate(c.gen[ty]):
            rails.append(self.gen_rail(ty, g["id"]))
            if i == 3:
                rails.append(self.rail("Browse by Decade", self.decade_tiles(ty), "tile"))
        return {"page": ty, "hero": [self.item(it, hero=True) for it in hero], "heroKids": self.kids_hero(lst), "rails": [r for r in rails if r]}

    def kids_hero(self, lst):
        """the billboard for Kids profiles: Kids & Family titles with a backdrop (else a poster)"""
        k = pop_sorted([it for it in lst if it.get("kidt")])
        pick = [it for it in k if it.get("bg")][:20]
        if len(pick) < 5:
            pick = (pick + with_posters([it for it in k if it not in pick]))[:20]
        return [self.item(it, hero=True) for it in seeded(pick, DAY + 11)[:5]]

    def hubs_page(self):
        return {"page": "hubs", "t": "Hubs", "sub": "Every network and brand on Cable, in one place.", "grid": "hub", "items": self.hub_tiles(self.c.hubs)}

    def hub_page(self, h):
        c = self.c
        bg = next((it for it in h["items"] if it.get("bg")), None) or next((it for it in h["items"] if it.get("poster")), None)
        sh = [it for it in h["items"] if it["t"] == "s"]
        mv = [it for it in h["items"] if it["t"] == "m"]
        cnt = " \u00b7 ".join(x for x in [("%d series" % len(sh)) if sh else "", ("%d movies" % len(mv)) if mv else ""] if x)
        logo = os.path.join(ROOT, "preview", "brand", "hubs", h["id"] + ".png")
        hub = {"id": h["id"], "n": h["t"], "tag": h["tag"], "cnt": cnt, "c": h["c"],
               "tile": self.img.tile("hub-" + h["id"], h["t"], h["c"][0], h["c"][1], logo if os.path.exists(logo) else "")}
        if os.path.exists(logo):
            hub["logo"] = "hubs/%s.png" % h["id"]
        if bg:
            hub["h"] = self.img.hero(bg)
        if h["ch"]:
            ch = c.chById[h["ch"]]
            hub["ch"] = h["ch"]
            hub["chn"] = ch.get("name", "")
        if h["items"]:
            hub["play"] = self.item(h["items"][0])
        rails = [self.rail("Popular on " + h["t"], self.posters(with_posters(h["items"]), 20))]
        if sh and mv:
            rails += [self.rail("Series", self.posters(sh, 40)), self.rail("Movies", self.posters(mv, 40))]
        if len(h["nets"]) > 1:
            for n in h["nets"]:
                l = [it for it in h["items"] if it["net"] == n]
                if len(l) >= 3:
                    rails.append(self.rail(n, self.posters(l, 40)))
        gs = {}
        for it in h["items"]:
            for g in it.get("gen", []):
                gs.setdefault(g["t"], []).append(it)
        for k in sorted(gs, key=lambda k: -len(gs[k]))[:6]:
            if 4 <= len(gs[k]) < len(h["items"]):
                rails.append(self.rail(k, self.posters(gs[k], 30)))
        rails.append(self.rail("New on " + h["t"], self.posters(by_new(h["items"]), 20)))
        rails.append(self.rail("All of %s (%d)" % (h["t"], len(h["items"])), self.posters(sorted(h["items"], key=lambda x: x["n"].lower()), 400)))
        return {"page": "hub", "hub": hub, "rails": [r for r in rails if r]}

    def grids(self):
        out = {}
        for ty in ("tv", "movies"):
            label = "TV Shows" if ty == "tv" else "Movies"
            for g in self.c.gen[ty]:
                out["%s-%s" % (ty, g["id"])] = {"page": "grid", "t": g["t"], "sub": label, "grid": "poster", "items": self.posters(with_posters(g["items"]) + [x for x in g["items"] if not x.get("poster")], 600)}
            lst = self.c.shows if ty == "tv" else self.c.movies
            for d in self.c.tax.get("decades", []):
                l = pop_sorted([it for it in lst if d <= it["y"] < d + 10])
                if len(l) >= 6:
                    out["%s-d%d" % (ty, d)] = {"page": "grid", "t": "The %ds" % d, "sub": label, "grid": "poster", "items": self.posters(with_posters(l) + [x for x in l if not x.get("poster")], 600)}
        return out

    def live_picks(self):
        cfg = J(os.path.join(CFG, "roku.json"), {}) or {}
        picks = cfg.get("livePicks") or ["nbc", "fox", "cbs", "abc", "hbo", "cn", "classicnick", "mtv", "comedycentral", "wwf", "fx", "tnt", "spike", "lifetime", "ae", "usa", "disneyxd", "cw"]
        return [x for x in picks if x in self.c.chById]

    # -- live: what is on, and live event windows --
    def soon(self):
        progs = {}
        for f in sorted(glob.glob(os.path.join(V2, "od3", "soon", "*.json"))):
            j = J(f, {}) or {}
            for cid, l in (j.get("c") or {}).items():
                for p in l or []:
                    if not isinstance(p, list) or len(p) < 3:
                        continue
                    progs.setdefault(cid, {})[p[0]] = p
        return {cid: [d[k] for k in sorted(d)] for cid, d in progs.items()}

    def soon_rail(self, soon):
        """Home "Starting Soon" (web preview/x/reminders.js soon()): premieres and live events (the manual / special
        programs, p[4] == 1 in od3/soon) starting in the next 48 h; the next part of a back-to-back run of the same title
        is not a new start. Roku 5.0.4+ shows the ones still ahead with Remind me; older apps skip the unknown rail type."""
        out = []
        for cid, l in soon.items():
            if cid not in self.c.chById:
                continue
            last = None
            for p in l:
                if len(p) < 5 or p[4] != 1:
                    continue
                ti = ctitle(p[2])
                if not ti or ti.lower() == "up next":
                    continue
                lk, last = last, (p[1], ti)
                if lk and lk[1] == ti and abs(p[0] - lk[0]) < 120:
                    continue
                if p[0] <= NOW or p[0] > NOW + 48 * 3600 or p[1] <= p[0] or BAD_NAME.search(ti):
                    continue
                live = 1 if re.search(r"\.m3u8|/live|^live:", str(p[3] if len(p) > 3 else ""), re.I) else 0
                out.append({"ch": cid, "s": int(p[0]), "e": int(p[1]), "t": short(ti, 80), "live": live})
        out.sort(key=lambda x: (x["s"], x["ch"]))
        return {"t": "Starting Soon", "type": "soon", "id": "soon", "items": out[:60]}

    def now_files(self, soon):
        picks = set(self.live_picks())
        hours = {}
        for f in glob.glob(os.path.join(V2, "od3", "soon", "*.json")):
            try:
                hours[int(os.path.basename(f)[:-5])] = 1
            except ValueError:
                pass
        out = {}
        for h in sorted(hours):
            c = {}
            for cid in picks:
                l = []
                for p in soon.get(cid, []):
                    s, e, ti = p[0], p[1], ctitle(p[2])
                    src = p[3] if len(p) > 3 else ""
                    if e <= s or e <= h or s >= h + 3600:
                        continue
                    if ti == "Up Next" or "/ads/" in str(src or ""):
                        continue
                    if BAD_NAME.search(ti):
                        ti = ""
                    l.append([s, e, short(ti, 80)])
                if l:
                    c[cid] = l
            out[h] = {"h": h, "c": c}
        return out

    def events(self, soon):
        cfg = J(os.path.join(CFG, "featured-live.json"), {}) or {}
        auto = cfg.get("auto") or {}
        min_s = (auto.get("minMinutes") or 75) * 60
        am = []
        for x in auto.get("match") or []:
            try:
                am.append(re.compile(x, re.I))
            except re.error:
                pass
        evs = cfg.get("events") or []

        def rx(s):
            try:
                return re.compile(s or "^$", re.I)
            except re.error:
                return None

        cands = {}
        # pinned channels: their own override specials (a long special is found for its whole run)
        pin_ch = {e["ch"] for e in evs if e.get("ch") and not e.get("hide") and e["ch"] in self.c.chById}
        for cid in pin_ch:
            j = J(os.path.join(V2, "ch", cid + ".json"), {}) or {}
            for r in j.get("ov") or []:
                if not isinstance(r, list) or len(r) < 5 or r[2] == "slate" or r[1] <= NOW:
                    continue
                m = r[6] if len(r) > 6 and isinstance(r[6], list) else []
                d = m[4].get("d", "") if len(m) > 4 and isinstance(m[4], dict) else ""
                cands[(cid, r[0])] = [r[0], r[1], r[4] or (m[0] if m else ""), r[3], 1, d]
        for cid, l in soon.items():
            if cid not in self.c.chById:
                continue
            for p in l:
                if p[1] <= NOW:
                    continue
                cands.setdefault((cid, p[0]), [p[0], p[1], p[2], p[3] if len(p) > 3 else "", p[4] if len(p) > 4 else 0, ""])
        out = []
        for (cid, s), p in cands.items():
            title = ctitle(p[2])
            ev = None
            for e in evs:
                r = rx(e.get("match"))
                if r and r.search(title) and (not e.get("ch") or e["ch"] == cid):
                    ev = e
                    break
            if ev and ev.get("hide"):
                continue
            if not ev:
                if auto.get("off") or p[1] - p[0] < min_s or (auto.get("manualOnly", True) is not False and p[4] != 1):
                    continue
                if not any(r.search(title) for r in am):
                    continue
                ev = {}
            m2 = re.match(r"^(.+?)\s+(?:\||\u00b7|\u2014|\u2013)\s+(.+)$", title)
            sp = [m2.group(1), m2.group(2)] if m2 else [title, ""]
            main = ev.get("title") or sp[0]
            sub = title if ev.get("title") else " \u00b7 ".join(x for x in [sp[1], ev.get("label", "")] if x)
            it = self.find_item([ev.get("ref"), title, sp[0], re.sub(r"\s*\(\d{4}\)$", "", sp[0]), re.sub(r"^WWE\s+", "", sp[0], flags=re.I)])
            ch = self.c.chById[cid]
            o = {"ch": cid, "s": p[0], "e": p[1], "t": short(main, 70), "sub": short(sub, 110), "pri": ev.get("priority") or (2 if ev.get("match") else 1)}
            d = clean(p[5])
            if d:
                o["d"] = short(d, 260)
            if it:
                h = self.img.hero(it)
                if h:
                    o["h"] = h
            o["chn"] = ch.get("name", "")
            o["n"] = ch.get("n", "")
            if BAD_NAME.search(o["t"] + " " + o["sub"]):
                continue
            out.append(o)
        out.sort(key=lambda x: (x["s"], -x["pri"]))
        return out

    def find_item(self, names):
        idx = {}
        for it in self.c.all.values():
            idx.setdefault(norm(it["n"]), it)
        for n in names:
            k = norm(n)
            if k and k in idx:
                return idx[k]
        return None


def strip_missing(obj, ok):
    """drop image paths whose file could not be made (the app shows its text card instead)"""
    if isinstance(obj, dict):
        for k in ("p", "w", "h", "tile"):
            v = obj.get(k)
            if isinstance(v, str) and v.startswith("img/") and v not in ok:
                del obj[k]
        for v in obj.values():
            strip_missing(v, ok)
    elif isinstance(obj, list):
        for v in obj:
            strip_missing(v, ok)


BAD_NAME = re.compile(r"internet archive|archive\.org|youtube|google drive|drive\.google", re.I)


def check_text(name, obj, key=""):
    """fail the build if a hosting name reaches viewer text. Catalog titles ("n") may legitimately contain "Rumble"
    (Rumble in the Bronx, Royal Rumble), so names are checked against the hosting names without that word."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            check_text(name, v, k)
    elif isinstance(obj, list):
        for v in obj:
            check_text(name, v, key)
    elif isinstance(obj, str) and not obj.startswith("img/") and key not in ("ch", "hub", "g", "logo", "tile"):
        # now/<hour>.json lists titles under each channel id ({"c": {"usa": [[s, e, title]]}}): titles, so checked
        # like "n"/"t" (Total Divas: Roadside Rumble stopped the build mid-way on 2026-12-31 and left stale hours)
        rx = BAD_NAME if key in ("n", "t", "sub") or name == "now" else BAD
        if rx.search(obj):
            raise SystemExit("build_roku_v5: hosting name in viewer text of %s (%s): %s" % (name, key, obj[:160]))


def main():
    cat = Cat()
    pg = Pages(cat)
    pages = {"home.json": pg.home(), "movies.json": pg.type_page("movies"), "tv.json": pg.type_page("tv"), "hubs.json": pg.hubs_page()}
    for h in cat.hubs:
        pages["hub/%s.json" % h["id"]] = pg.hub_page(h)
    for k, v in pg.grids().items():
        pages["g/%s.json" % k] = v
    soon = pg.soon()
    evs = pg.events(soon)
    pages["home.json"]["events"] = evs
    sr = pg.soon_rail(soon)
    if sr["items"]:
        hr = pages["home.json"]["rails"]
        at = next((i + 1 for i, r in enumerate(hr) if r.get("id") == "live"), len(hr))
        hr.insert(at, sr)
    nows = pg.now_files(soon)
    run_images(pg.img)
    stamp = int(NOW)
    for name, obj in pages.items():
        strip_missing(obj, pg.img.ok)
        obj["v"] = 1
        obj["built"] = stamp
        check_text(name, obj)
    # write; drop page files that no longer exist (a hub removed from hubs.json)
    keep = set()
    for name, obj in pages.items():
        W(os.path.join(OUT, name), obj)
        keep.add(name)
    for sub in ("hub", "g"):
        for p in glob.glob(os.path.join(OUT, sub, "*.json")):
            rel = sub + "/" + os.path.basename(p)
            if rel not in keep:
                os.remove(p)
    nk = set()
    for h, obj in nows.items():
        check_text("now", obj)
        W(os.path.join(OUT, "now", "%d.json" % h), obj)
        nk.add("%d.json" % h)
    for p in glob.glob(os.path.join(OUT, "now", "*.json")):
        if os.path.basename(p) not in nk:
            os.remove(p)
    # hub wordmarks for hub pages (white mono PNGs, already small)
    for h in cat.hubs:
        src = os.path.join(ROOT, "preview", "brand", "hubs", h["id"] + ".png")
        dst = os.path.join(OUT, "hubs", h["id"] + ".png")
        if os.path.exists(src):
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(src, "rb") as a:
                b = a.read()
            if not os.path.exists(dst) or open(dst, "rb").read() != b:
                with open(dst, "wb") as f:
                    f.write(b)
    wn = J(os.path.join(CFG, "roku-whats-new.json"))
    if wn:
        W(os.path.join(OUT, "whats_new.json"), wn)
    sz = sum(os.path.getsize(os.path.join(OUT, n)) for n in pages)
    print("roku/v5: %d pages (%d KB), home %d KB, %d hubs, %d grids, %d now files, %d live events ahead" % (
        len(pages), sz // 1024, os.path.getsize(os.path.join(OUT, "home.json")) // 1024, len(cat.hubs),
        sum(1 for n in pages if n.startswith("g/")), len(nows), len(evs)))


if __name__ == "__main__":
    main()
