"""Cable Roku 3.0 data (mixed into build_roku.Gen).

Roku 3.0 copies the web app, so it needs the same data the web app has in memory:

  roku/v2/guide.json        + call, tag, g (genres), cat (guide chips), kids, sty, web url
  roku/v2/ch/<id>.json      loop items  [src, title, dur, so, sh, ty, yr, ci]  (sh -> "sn" show names)
                            ov rows     [start, end, kind, src, title, so, [gt, gs, cls, ci, extra]]
                            hls feeds   "epg": [[start, end, title, sub, desc]], "fb": [title, sub]
                            (rows go back 26 h for Catch Up TV)
  roku/v2/od3/meta.json     networks, genres, people, shows, markets, guide categories
  roku/v2/od3/i/<n>.json    catalog rows n*1000 .. n*1000+999 (the web's catalog "v" rows + art + kid flag)
  roku/v2/od3/m/<key>.json  every On Demand menu of the web app (same labels, order, counts, icons)
  roku/v2/od3/s/<n>.txt     search text, one line per program: "<normalized title + show>\t<ci>"
  roku/v2/od3/x/<hh>.json   Continue Watching everywhere: {catalog id: index}, bucketed by the first 2 hex of md5(id)
  roku/v2/od3/home.json     Premieres & Live Events (next 10 days), Recently Added On Demand
  roku/v2/od3/soon/<h>.json Starting Soon: per channel, the next programs starting in hour h .. h+2
2.1 ignores every new field, so both versions read the same feeds.
"""
import hashlib, json, math, os, re, time, datetime as dt, unicodedata
from fb_roku import roku_src, fb_unplayable

TYPES = {"E": "Episode", "M": "Movie", "D": "Documentary", "S": "Special", "K": "Marathon", "F": "Full Event", "W": "Full Match", "C": "Compilation"}
TYPES_PL = {"W": "Full Matches", "D": "Documentaries"}
YT_RE = re.compile(r"^[\w-]{11}$")
HEVC_RE = re.compile(r"hevc|x265|h\.?265", re.I)
# app.js "ma": guide chips / Live Now rows
CATS = [
    {"k": "sports", "l": "Sports", "g": ["Sports", "Soccer", "Motorsports", "Olympics"]},
    {"k": "news", "l": "News", "g": ["News", "Weather", "Local", "Government"]},
    {"k": "movies", "l": "Movies", "g": ["Movie", "Movies"]},
    {"k": "kids", "l": "Kids", "g": ["Kids", "Family", "Animation", "Anime"]},
    {"k": "classic", "l": "Classic TV", "g": ["Classic", "Western"]},
    {"k": "wrestling", "l": "Wrestling", "g": ["Wrestling"], "rx": r"wrestl|\baew\b|\bwwf\b|\btna\b|fite|power slap"},
    {"k": "music", "l": "Music", "g": ["Music", "Concerts", "Music Videos"], "rx": r"stingray|\bmtv\b|\bvh1\b|music|veeps|karaoke"},
    {"k": "radio", "l": "Radio", "g": ["Radio"]},
    {"k": "gaming", "l": "Gaming", "g": ["Gaming", "Interactive", "Arcade"], "rx": r"arcade|xbox|geforce|amazon luna"},
    {"k": "reality", "l": "Reality", "g": ["Reality", "Celebrity", "Competition", "Game Show", "Lifestyle", "Food", "Shopping"]},
    {"k": "crime", "l": "True Crime", "g": ["True Crime", "Crime", "Mystery"]},
    {"k": "docs", "l": "Docs & Science", "g": ["Documentary", "History", "Science & Space", "Nature & Wildlife", "Nature", "Tech", "Travel", "Society & People", "Paranormal & Mysteries", "Outdoors", "Culture"]},
    {"k": "comedy", "l": "Comedy & Drama", "g": ["Comedy", "Drama", "Sitcom", "Talk Show", "Variety", "Entertainment", "Action", "Sci-Fi", "Horror", "Adventure"]},
    {"k": "spanish", "l": "Spanish", "g": ["Spanish", "Latino"]},
    {"k": "live", "l": "Live Networks", "feed": 1},
]
K_IN = ["Kids", "Children", "Cartoons", "Cartoon"]
K_FAM_NO = ["Reality", "Comedy", "Drama", "Talk Show", "Talk"]
K_BAD = ["Horror", "True Crime", "Crime", "MMA", "Combat", "Wrestling", "Boxing", "PPV", "Cult", "Adult"]
V_BAD = ["Horror", "Crime", "True Crime", "Thriller", "War", "MMA", "Combat", "Wrestling"]
V_IN = ["Kids", "Family", "Animation"]
# app.js N: catalog network -> channel logo
NETLOGO = {"AnimalPlanet": "animalplanet", "COPSFE": "code3", "OPLive": "code3", "Crime360": "ae", "Revolver": "wrestlingnet", "Psychopathic": "wrestlingnet",
           "UWN": "wrestlingnet", "MapleLeafPro": "wrestlingnet", "DEFY": "wrestlingnet", "ROH": "wrestlingnet", "OVW": "wrestlingnet", 
           "AETV": "ae", "NCIS": "cbs", "CBS": "cbs", "FortyEight": "cbs", "SixtyMin": "cbs",
           "TwoHalfMen": "cbs", "History": "history", "PawnStars": "history", "Lifetime": "lifetime", "TLC": "tlc", "TLCAU": "tlc",
           "TLCUK": "tlc", "Discovery": "discovery", "NatGeo": "natgeo", "COPS": "realcops", "TruBlu": "trublu", "WWF": "wwf", "TheCW": "thecw",
           "CWSports": "thecw", "GSN": "gsn", "OWN": "own", "PBS": "pbs", "PBSDocs": "pbs", "Oxygen": "oxygen",
           "BET": "bet", "PokemonTV": "kidswb", "Pokemon": "kidswb", "RegularShow": "cn", "TotalDrama": "cn", "AquaTeen": "cn", "RickMorty": "cn",
           "PBSKids": "pbskids", "DC": "dc", "Crunchyroll": "anime", "CrunchyrollDubs": "anime",
           "AvatarLegends": "anime", "TCM": "tcmplus", "Friends": "friends", "TVGuide": "tvguide"}
SITE = "https://watch.cable-tv.workers.dev/"


def pbug_url(k):
    """Per-program corner bug (live.json ov/wk field bug:"<key>" -> logos/<key>@2x.png, transparent, content-hashed). Feed meta ex.b."""
    if not isinstance(k, str) or not re.match(r"^[a-z0-9-]+$", k):
        return ""
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    for f in (k + "@2x.png", k + ".png"):
        fp = os.path.join(root, "logos", f)
        if os.path.exists(fp):
            with open(fp, "rb") as fh:
                return SITE + "logos/" + f + "?v=" + hashlib.md5(fh.read()).hexdigest()[:8]
    return ""


def promo_meta(pm):
    """Cross-channel promo card (live.json ov field promo, e.g. NBC Royal Rumble 2007 -> countdown to RAW on DEFY 441).
    Feed meta ex.pm: same keys; logo / to_logo become absolute content-hashed URLs (PNG, so Roku can draw them).
    Web: ovpromo.js; Roku: Live.brs promoDraw (next Roku build)."""
    if not isinstance(pm, dict) or not pm.get("to") or not pm.get("at"):
        return None
    out = {}
    for k in ("to", "at", "start", "end", "style", "head", "pre", "now_pre", "now", "to_num", "to_name"):
        if pm.get(k) not in (None, ""):
            out[k] = pm[k]
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    for k in ("logo", "to_logo"):
        v = pm.get(k)
        if isinstance(v, str) and re.match(r"^[a-z0-9/_.@-]+\.png$", v) and os.path.exists(os.path.join(root, v)):
            with open(os.path.join(root, v), "rb") as fh:
                out[k] = SITE + v + "?v=" + hashlib.md5(fh.read()).hexdigest()[:8]
    return out


def _has(g, L):
    return any(x in g for x in L)


def norm(s):
    """app.js ji(): the search normalizer."""
    s = unicodedata.normalize("NFD", str(s).lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r"['\u2019.]", "", s)
    s = re.sub(r"[^a-z0-9& ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def dstr(sec):
    """app.js D(): '22 min' / '1h 5m' / '2h '."""
    t = int(round((sec or 0) / 60.0 + 1e-9)) if sec else 0
    t = int(math.floor((sec or 0) / 60.0 + 0.5))
    if t >= 60:
        return "%dh %s" % (t // 60, ("%dm" % (t % 60)) if t % 60 else "")
    return "%d min" % t


def _w(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, separators=(",", ":"), ensure_ascii=False)


class V3:
    # ------------------------------------------------------------ setup
    def v3_init(self):
        self.v3_feeds = {}
        self.v3_epgj = None
        try:
            with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "epg.json"), encoding="utf-8") as f:
                self.v3_epgj = json.load(f)
        except Exception:
            self.v3_epgj = None
        self.v3_src = self.cat["src"]
        self.v3_shows = self.cat["shows"]
        self.v3_genres = self.cat["genres"]
        self.v3_people = self.cat["people"]
        self.v3_ch = [c for c in self.live["ch"]]
        self.v3_chix = {c["id"]: i for i, c in enumerate(self.v3_ch)}

    # ------------------------------------------------------------ guide.json
    def v3_kidch(self, c):
        if c.get("kids") in (1, True):
            return True
        if c.get("kids") in (0, False):
            return False
        g = c.get("g") or []
        return (not _has(g, K_BAD)) and (_has(g, K_IN) or ("Family" in g and not _has(g, K_FAM_NO)))

    def v3_cats(self, c):
        out = []
        g = c.get("g") or []
        for n in CATS:
            if n.get("feed"):
                continue
            k = n["k"]
            if k in (c.get("cat") or []) or _has(g, n["g"]) or (n.get("rx") and re.search(n["rx"], c.get("name", ""), re.I)):
                out.append(k)
        return out

    def v3_guide(self, c):
        return {"call": c.get("call", ""), "tag": c.get("tag", ""), "g": c.get("g") or [], "cat": self.v3_cats(c),
                "kids": 1 if self.v3_kidch(c) else 0, "sty": c.get("sty") or [], "hls1": 1 if c.get("hls") else 0,
                "aka": c.get("aka", "")}

    # ------------------------------------------------------------ ch feeds
    def v3_epg(self, c, lo, hi):
        e = self.v3_epgj or {}
        cid = c["id"]
        rows = []
        for p in ((e.get("ch") or {}).get(cid) or {}).get("p") or []:
            if p[1] > lo and p[0] < hi:
                rows.append([int(p[0]), int(p[1]), p[2] or "", p[3] or "", (p[4] or "")[:400] if len(p) > 4 else ""])
        fb = (e.get("fb") or {}).get(cid)
        fb = [fb[0], fb[1]] if fb else [c.get("name", ""), re.sub(r"^Live:\s*", "", c.get("tag") or "", flags=re.I)]
        return {"epg": rows, "fb": fb}

    def v3_item(self, idx, sn):
        v = self.g[idx]
        sh = v[4] if isinstance(v[4], int) and v[4] >= 0 else -1
        k = -1
        if sh >= 0:
            nm = self.v3_shows[sh]["n"]
            if nm in sn:
                k = sn.index(nm)
            else:
                sn.append(nm)
                k = len(sn) - 1
        net = self.v3_src[v[3]][1] if isinstance(v[3], int) and 0 <= v[3] < len(self.v3_src) else ""
        if net not in sn:
            sn.append(net)
        return [k, v[7] or "", v[8] or 0, idx, sn.index(net), v[5] or 0, v[6] or 0]

    def v3_rowmeta(self, idx):
        v = self.g[idx]
        sh = v[4] if isinstance(v[4], int) and v[4] >= 0 else -1
        net = self.v3_src[v[3]][1] if isinstance(v[3], int) and 0 <= v[3] < len(self.v3_src) else ""
        ex = {"N": net, "t": v[1], "y": v[7] or ""}
        if v[5]:
            ex["S"] = v[5]
        if v[6]:
            ex["E"] = v[6]
        if v[8]:
            ex["Y"] = v[8]
        if sh >= 0:
            return [self.v3_shows[sh]["n"], v[1], "mv" if v[7] == "M" else "", idx, ex]
        return [v[1], TYPES.get(v[7], "") + ((" (%s)" % v[8]) if v[8] else ""), "mv" if v[7] == "M" else "", idx, ex]

    def v3_ovmeta(self, o, c, k):
        name = c.get("name", "")
        title = o.get("title") or ""
        if k[0] == "slate":
            return [title, "", "slate", -1]
        wk = "slot" in o
        vod = bool(o.get("vod"))
        if o.get("nosub"):
            gs = (o.get("ep") or "") if o.get("epsub") else ""
        elif o.get("lnr"):
            gs = "REPLAY · " + (o.get("ep") or o.get("src") or name)
        elif wk and vod:
            gs = o.get("ep") or ""
        else:
            gs = ("PREMIERE · " if vod else "LIVE · ") + (o.get("src") or name)
        ci = self.y.get(o.get("vid", ""), -1)
        if ci == -1 and o.get("hls"):
            ci = self.y.get(o["hls"][0], -1)
        ex = {}
        for a, b in (("desc", "d"), ("ep", "e"), ("src", "s"), ("ei", "i"), ("pl", "p")):
            if o.get(a) not in (None, ""):
                ex[b] = o[a]
        for a, b in (("nosub", "n"), ("lnr", "l"), ("vod", "v")):
            if o.get(a):
                ex[b] = 1
        if wk:
            ex["w"] = 1
        if o.get("bug"):  # per-program corner bug (DEFY SPORTS during NXT UK etc.): Prism bug.js + Roku bugDraw use ex.b
            bu = pbug_url(o["bug"])
            if bu:
                ex["b"] = bu
        if o.get("promo"):  # cross-channel promo card (countdown to a show on another channel): ovpromo.js + Roku promoDraw
            pm = promo_meta(o["promo"])
            if pm:
                ex["pm"] = pm
        return [title, gs, "ovv" if vod else "live", ci, ex]

    def v3_soon(self, cid, S, lo, hi):
        pass  # computed in v3_finish from the finished feeds

    # ------------------------------------------------------------ program walk (port of the Roku cbWhatsOn)
    @staticmethod
    def _progs(chf, t0, t1):
        """Programs on a seq channel between t0 and t1: [start, end, title, vid, isov]."""
        out = []
        ov = chf.get("ov") or []
        lp = chf.get("loop") or {}
        items, st, T = lp.get("items") or [], lp.get("st") or [], lp.get("T") or 0
        sn = chf.get("sn") or []
        import bisect
        t = t0
        starts = [r[0] for r in ov]
        guard = 0
        while t < t1 and guard < 400:
            guard += 1
            j = bisect.bisect_right(starts, t) - 1
            if j >= 0 and ov[j][0] <= t < ov[j][1]:
                r = ov[j]
                m = r[6] if len(r) > 6 else None
                isov = bool(m and m[2] in ("ovv", "live"))
                ttl = (m[0] + (" - " + m[1] if (m and not isov and m[1] and m[0] != r[4]) else "")) if m else r[4]
                if r[2] != "slate":
                    out.append([r[0], r[1], ttl if not isov else m[0], r[3], 1 if isov else 0])
                t = r[1]
                continue
            nxt = starts[j + 1] if j + 1 < len(starts) else float("inf")
            if T <= 0 or not items:
                t = nxt
                continue
            n = (t - lp["ep"]) % T
            i = bisect.bisect_right(st, n) - 1
            it = items[i]
            s = t - (n - st[i])
            e = s + it[2] + ((chf.get("ad") or {}).get("secs") or 0)  # unlisted ad rides on the program
            if chf.get("ad"):
                e = s + max(it[2], (st[i + 1] if i + 1 < len(st) else T) - st[i])  # break length varies per slot
            if t < e:
                sh = it[4] if len(it) > 4 else -1
                ttl = (sn[sh] + " - " + it[1]) if sh is not None and sh >= 0 and sh < len(sn) else it[1]
                out.append([s, min(e, nxt), ttl, it[0], 0])
                t = min(e, nxt)
            else:
                ns = (st[i + 1] if i + 1 < len(st) else T) - n + t
                t = min(ns, nxt)
            if t <= s and t < e:
                t = e
        return out

    # ------------------------------------------------------------ finish: od3/*
    def v3_finish(self, guide):
        base = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "roku", "v2", "od3")
        for d in ("", "i", "m", "s", "soon", "x"):
            os.makedirs(os.path.join(base, d), exist_ok=True)
        keep = {"": set(), "i": set(), "m": set(), "s": set(), "soon": set(), "x": set()}
        g = self.g
        src, shows, genres, people = self.v3_src, self.v3_shows, self.v3_genres, self.v3_people
        dead = self.dead
        chs = [c for c in self.live["ch"] if not c.get("radio")]
        gids = {e["id"] for e in guide}
        th = self.cat.get("th") or {}

        def bad(i):
            vid = g[i][0]
            return (not vid) or vid in dead

        def nood(i):  # no YouTube in On Demand (Chase, 2026-12-18); live channels still play their seq
            vid = g[i][0] or ""
            return bad(i) or not vid.startswith("http") or vid.endswith("#ad") or bool(re.search(r"youtube|youtu\.be", vid, re.I)) or fb_unplayable(vid)  # Facebook rows play on Roku via the watch Worker /fb/<id> redirect (fb_roku.py, 2026-12-28)
        # ---- indexes (app.js CABLE_IDX), dead titles hidden like heal.js
        byShow, byPerson, byGenre, byDec, byType, bySrc = {}, {}, {}, {}, {}, {}
        for i, v in enumerate(g):
            if nood(i):
                continue
            byShow.setdefault(v[4], []).append(i)
            bySrc.setdefault(v[3], []).append(i)
            byType.setdefault(v[7], []).append(i)
            for x in v[10] or []:
                byGenre.setdefault(x, []).append(i)
            for x in v[11] or []:
                byPerson.setdefault(x, {"s": [], "v": []})["v"].append(i)
            if v[8]:
                byDec.setdefault(10 * (int(v[8]) // 10), []).append(i)
        for k, s in enumerate(shows):
            for x in s.get("cast") or []:
                byPerson.setdefault(x, {"s": [], "v": []})["s"].append(k)
            s["_vids"] = byShow.get(k, [])
        chShow, chSrc = {}, {}
        for ci, c in enumerate(self.live["ch"]):
            for t in c.get("seq") or []:
                n = g[t]
                if isinstance(n[4], int) and n[4] >= 0:
                    chShow.setdefault(n[4], {})[ci] = 1
                chSrc.setdefault(n[3], {})[ci] = 1
        # kid-friendly On Demand (kids.js kidVod)
        kidsrc = set()
        for s_, m in chSrc.items():
            for ci in m:
                if self.v3_kidch(self.live["ch"][ci]):
                    kidsrc.add(s_)
                    break

        def kidv(i):
            gg = [genres[k] for k in (g[i][10] or []) if k < len(genres)]
            return 1 if (not _has(gg, V_BAD) and (_has(gg, V_IN) or g[i][3] in kidsrc)) else 0

        def art(i):
            vid = g[i][0]
            if vid.startswith("http"):
                return th.get(vid, "")  # else the device uses archive.org/services/img/<item> like app.js R()
            return ""  # YouTube: device builds i.ytimg.com/vi/<id>/mqdefault.jpg

        def artf(i):
            vid = g[i][0]
            if vid.startswith("http"):
                if vid in th:
                    return th[vid]
                m = re.search(r"archive\.org/download/([^/]+)", vid)
                return "https://archive.org/services/img/" + m.group(1) if m else ""
            return "https://i.ytimg.com/vi/" + vid + "/mqdefault.jpg" if YT_RE.match(vid) else ""

        def chlabel(c):
            return "%s %s" % (c["n"], c.get("name", ""))

        self._v4 = {"kidv": kidv, "artf": artf}  # Roku 4.0 odx data (build_roku_v4.py)
        # ---- item store (catalog rows, the web's "v")
        n_chunks = (len(g) + 999) // 1000
        for k in range(n_chunks):
            rows = []
            for i in range(k * 1000, min(len(g), k * 1000 + 1000)):
                v = g[i]
                kind = "yt" if YT_RE.match(v[0] or "") else ("hls" if re.search(r"\.m3u8(\?|$)", v[0] or "", re.I) else "mp4")
                rows.append([roku_src(v[0]), v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10] or [], v[11] or [], art(i), kidv(i), 1 if bad(i) else 0])
            _w(os.path.join(base, "i", "%d.json" % k), rows)
            keep["i"].add("%d.json" % k)

        # ---- menus
        menus = {}

        def vrow(i, ctx_withshow=False, noSE=False):
            v = g[i]
            sh = v[4] if isinstance(v[4], int) and v[4] >= 0 else -1
            lab = ((shows[sh]["n"] + ": ") if ctx_withshow and sh >= 0 else "") + \
                (("S%s%s - " % (v[5], (" E%s" % v[6]) if v[6] else "")) if v[5] and not noSE else (("Ep %s - " % v[6]) if v[6] and not noSE else "")) + v[1]
            return [lab, dstr(v[2]), i, kidv(i)]

        def mi(title, lst, withShow=False, mx=600, noSE=False):
            r = lst[:mx]
            items = [vrow(i, withShow, noSE) for i in r]
            if len(lst) > len(r):
                items.append({"hd": "Showing %d of %d" % (len(r), len(lst))})
            return {"title": title, "items": items}

        def W(sidx):
            return NETLOGO.get(src[sidx][0]) if sidx is not None and 0 <= sidx < len(src) else None

        def show_key(k):
            return "sh_%d" % k

        def pi(k):
            s = shows[k]
            vids = s["_vids"]
            a = s.get("img") or (artf(vids[0]) if vids else "")
            return {"l": s["n"], "c": len(vids), "ic": "\u25a0", "k": show_key(k), "art": a, "show": k, "logo": W(s.get("k"))}

        def bi(k):
            s = shows[k]
            n = list(s["_vids"])
            r, extra = {}, []
            for i in n:
                se = g[i][5]
                if se:
                    r.setdefault(se, []).append(i)
                else:
                    extra.append(i)
            seasons = sorted(r)
            o = [{"l": "\u2606 Add to Favorites", "go": "favshow", "show": k},
                 {"l": "\u25cf\u25cf Record Series", "go": "recseries", "show": k}]
            for ci in list((chShow.get(k) or {}).keys())[:3]:
                c = self.live["ch"][ci]
                o.append({"l": "Watch live on " + chlabel(c), "ch": c["id"], "logo": c["id"]})

            def gi(i):
                v = g[i]
                return ((v[5] or 999), (v[6] or 999), v[9] or "")
            if len(seasons) > 1 or (len(seasons) == 1 and extra):
                for se in seasons:
                    L = sorted(r[se], key=gi)
                    key = "shs_%d_%s" % (k, se)
                    menus[key] = mi("%s S%s" % (s["n"], se), L)
                    o.append({"l": "Season %s" % se, "c": "%d ep" % len(L), "ic": "\u25b8", "k": key, "art": artf(L[0])})
                if extra:
                    key = "shm_%d" % k
                    menus[key] = mi(s["n"] + " - More", extra)
                    o.append({"l": "More Episodes & Specials", "c": len(extra), "ic": "\u25b8", "k": key})
                o.append({"hd": "All episodes"})
            u = sorted(n, key=gi) if seasons and not extra else n
            for i in u[:600]:
                o.append(vrow(i))
            return {"title": s["n"], "items": o, "show": k}

        for k in range(len(shows)):
            if shows[k]["_vids"]:
                menus[show_key(k)] = bi(k)

        def wi(e):
            t = bySrc.get(e, [])
            nset, r = {}, []
            for i in t:
                sh = g[i][4]
                if isinstance(sh, int) and sh >= 0:
                    nset[sh] = 1
                else:
                    r.append(i)
            it = []
            live = [self.live["ch"][ci] for ci in (chSrc.get(e) or {})]
            live = [c for c in live if c["id"] in gids]
            if live:
                it.append({"hd": "On live TV"})
                for c in live:
                    it.append({"l": chlabel(c), "ch": c["id"], "logo": c["id"]})
            o = sorted(nset, key=lambda x: -len(shows[x]["_vids"]))
            if src[e][0] == "ia_powerrangers":  # Power Rangers hub (2026-12-26): series in air order
                o = sorted(nset, key=lambda x: min(shows[x]["_vids"]))
            if o:
                it.append({"hd": "Shows"})
                it += [pi(x) for x in o]
            if src[e][0] == "WWF":
                yrs = {}
                for i in t:
                    y = g[i][8]
                    if y:
                        yrs.setdefault(y, []).append(i)
                it.append({"hd": "By year"})
                for y in sorted(yrs, key=str):
                    L = sorted(yrs[y], key=lambda i: g[i][9] or "")
                    key = "wwfy_%s" % y
                    menus[key] = mi("WWF %s" % y, L)
                    it.append({"l": "WWF %s" % y, "c": len(L), "ic": "\u25b8", "k": key})
                for T_ in ("F", "W"):
                    L = [i for i in t if g[i][7] == T_]
                    if L:
                        key = "wwft_%s" % T_
                        nm = TYPES_PL.get(T_) or TYPES[T_] + "s"
                        menus[key] = mi("WWF " + nm, L)
                        it.append({"l": nm, "c": len(L), "ic": "\u25b8", "k": key})
            if r:
                it.append({"hd": "More full matches & events" if src[e][0] == "WWF" else "Movies, documentaries & specials"})
                it += [vrow(i) for i in r[:400]]
            return {"title": src[e][1], "items": it, "netlogo": W(e)}

        for e in range(len(src)):
            if bySrc.get(e):
                menus["net_%d" % e] = wi(e)

        def catscreen(cat):
            idx = [n for n, s in enumerate(src) if s[2] == cat]
            nset, r = [], []
            for e in idx:
                for i in bySrc.get(e, []):
                    sh = g[i][4]
                    if isinstance(sh, int) and sh >= 0:
                        if sh not in nset:
                            nset.append(sh)
                    else:
                        r.append(i)
            nset.sort(key=lambda x: -len(shows[x]["_vids"]))
            it = [{"hd": "Networks"}]
            for e in idx:
                n = len(bySrc.get(e, []))
                if n:
                    it.append({"l": src[e][1], "c": n, "ic": "" if W(e) else "\u25ba", "logo": W(e), "k": "net_%d" % e})
            if nset:
                it.append({"hd": "Shows"})
                it += [pi(x) for x in nset]
            if r:
                r.sort(key=lambda i: g[i][9] or "", reverse=True)
                it.append({"hd": "Movies, documentaries & specials"})
                it += [vrow(i) for i in r[:400]]
            return {"title": cat, "items": it}

        def catcount(cat):
            return sum(len(bySrc.get(n, [])) for n, s in enumerate(src) if s[2] == cat)

        root_cats = [("TV Entertainment", "\u25cf", "TV Entertainment"), ("Kids", "\u25cf", "Kids"), ("Music & MTV", "\u266b", "Music/MTV"),
                     ("Documentaries", "\u25b6", "Documentaries"), ("True Crime", "\u25cf", "True Crime"), ("Reality", "\u25cf", "Reality"), ("Game Shows", "\u25c6", "Game Shows")]
        for lab, ic, cat in root_cats:
            menus["cat_" + norm(cat).replace(" ", "_").replace("&", "and")] = catscreen(cat)
        M_ = list(byType.get("M", []))
        menus["moviesaz"] = mi("Free Movies A-Z", sorted(M_, key=lambda i: g[i][1].lower()))
        bymn = {}
        for i in M_:
            bymn.setdefault(g[i][3], []).append(i)
        mv = [{"l": "All Free Movies A-Z", "c": len(M_), "ic": "\u25b6", "k": "moviesaz"}, {"hd": "By network"}]
        for e in bymn:
            key = "movnet_%d" % e
            menus[key] = mi(src[e][1] + " Movies", bymn[e])
            mv.append({"l": src[e][1] + " Movies", "c": len(bymn[e]), "ic": "\u25b6", "k": key})
        mv.append({"hd": "Movie channels (live)"})
        for c in chs:
            if "Movie" in (c.get("g") or []) and c["id"] in gids:
                mv.append({"l": chlabel(c), "ch": c["id"], "logo": c["id"]})
        D_ = byType.get("D", [])
        menus["docs"] = mi("Documentaries", D_)
        mv.append({"hd": "Feature documentaries"})
        mv.append({"l": "Documentaries (%d)" % len(D_), "ic": "\u25b6", "k": "docs"})
        menus["movies"] = {"title": "Movies", "items": mv}
        rec = sorted([i for i in range(len(g)) if g[i][9] and not nood(i)], key=lambda i: g[i][9], reverse=True)
        menus["recent"] = mi("Recently Added", rec[:200], withShow=True)
        menus["nets"] = {"title": "Networks", "items": [{"l": src[e][1], "c": len(bySrc[e]), "ic": "" if W(e) else "\u25ba", "logo": W(e), "k": "net_%d" % e,
                                                         "info": "%s|%s|%s|%d" % (src[e][1], src[e][2], src[e][4] if len(src[e]) > 4 else "", len(bySrc[e]))}
                                                        for e in sorted([e for e in bySrc if 0 <= e < len(src)], key=lambda e: src[e][1].lower())]}
        menus["showsaz"] = {"title": "TV Shows A-Z", "items": [pi(k) for k in sorted([k for k in range(len(shows))], key=lambda k: shows[k]["n"].lower())]}
        # actors
        def surname(p):
            return p.split(" ")[-1]
        acts = [p for p in byPerson if any(shows[s]["_vids"] for s in byPerson[p]["s"]) or byPerson[p]["v"]]
        acts.sort(key=lambda p: (surname(people[p]).lower(), people[p].lower()))
        al = []
        for p in acts:
            n = byPerson[p]
            cnt = len(n["v"]) + sum(len(shows[s]["_vids"]) for s in n["s"])
            key = "p_%d" % p
            it = []
            if n["s"]:
                it.append({"hd": "TV shows"})
                it += [pi(s) for s in n["s"]]
            if n["v"]:
                it.append({"hd": "Movies & programs"})
                it += [vrow(i) for i in n["v"]]
            menus[key] = {"title": people[p], "items": it}
            a = (shows[n["s"][0]].get("img") if n["s"] else "") or ""
            al.append({"l": people[p], "c": cnt, "ic": "\u25cf", "k": key, "art": a, "info": "p:%d" % p})
        menus["actors"] = {"title": "Actors & Actresses", "items": al}
        # genres
        def xi(e):
            t = byGenre.get(e, [])
            nset, r = {}, []
            for i in t:
                sh = g[i][4]
                if isinstance(sh, int) and sh >= 0:
                    nset[sh] = 1
                else:
                    r.append(i)
            it = []
            lv = [c for c in chs if genres[e] in (c.get("g") or []) and c["id"] in gids]
            if lv:
                it.append({"hd": "Live channels"})
                it += [{"l": chlabel(c), "ch": c["id"], "logo": c["id"]} for c in lv]
            o = sorted(nset, key=lambda x: -len(shows[x]["_vids"]))
            if o:
                it.append({"hd": "Shows"})
                it += [pi(x) for x in o]
            if r:
                it.append({"hd": "Movies, documentaries & specials"})
                it += [vrow(i) for i in r[:400]]
            return {"title": genres[e], "items": it}
        gl = []
        for e in sorted([e for e in range(len(genres)) if byGenre.get(e)], key=lambda e: genres[e].lower()):
            menus["g_%d" % e] = xi(e)
            gl.append({"l": genres[e], "c": len(byGenre[e]), "ic": "\u25ba", "k": "g_%d" % e})
        menus["genres"] = {"title": "Genres", "items": gl}
        # decades
        dl = []
        for d in sorted(byDec, reverse=True):
            nset, r = [], []
            for i in byDec[d]:
                sh = g[i][4]
                if isinstance(sh, int) and sh >= 0:
                    if sh not in nset:
                        nset.append(sh)
                else:
                    r.append(i)
            it = []
            if nset:
                it.append({"hd": "Shows that premiered in the %ds" % d})
                it += [pi(x) for x in nset]
            if r:
                it.append({"hd": "Movies & documentaries"})
                it += [vrow(i) for i in r[:600]]
                if len(r) > 600:
                    it.append({"hd": "Showing 600 of %d" % len(r)})
            menus["dec_%d" % d] = {"title": "%ds" % d, "items": it}
            dl.append({"l": "%ds" % d, "c": len(byDec[d]), "ic": "\u25ba", "k": "dec_%d" % d,
                       "info": "The %ds|Shows by premiere year (TVmaze) and movies/documentaries by the year in their title." % d})
        menus["decades"] = {"title": "By Decade", "items": dl}
        # program type
        tl = []
        for T_ in ["E", "M", "D", "S", "K", "C", "F", "W"]:
            L = byType.get(T_, [])
            if L:
                menus["ty_" + T_] = mi(TYPES[T_] + "s (newest first)", L, withShow=True, mx=500)
                tl.append({"l": TYPES_PL.get(T_) or TYPES[T_] + "s", "c": len(L), "ic": "\u25ba", "k": "ty_" + T_})
        menus["types"] = {"title": "Program Type", "items": tl}
        # live channels by genre
        bg = {}
        for c in chs:
            if c["id"] not in gids:
                continue
            for x in c.get("g") or []:
                bg.setdefault(x, []).append(c)
        gl = [{"l": "All channels (%d)" % len([c for c in chs if c["id"] in gids]), "ic": "\u25a0", "k": "allch"}, {"hd": "By genre"}]
        menus["allch"] = {"title": "All Channels", "items": [{"l": chlabel(c), "ch": c["id"], "logo": c["id"]} for c in chs if c["id"] in gids]}
        for x in sorted(bg):
            key = "lg_" + norm(x).replace(" ", "_").replace("&", "and")
            menus[key] = {"title": x + " channels", "items": [{"l": chlabel(c), "ch": c["id"], "logo": c["id"]} for c in bg[x]]}
            gl.append({"l": x, "c": len(bg[x]), "ic": "\u25ba", "k": key})
        menus["livegenre"] = {"title": "Live Channels", "items": gl}
        wwf = next((e for e, s in enumerate(src) if s[0] == "WWF"), -1)
        nall = len([c for c in self.live["ch"] if not c.get("httponly")])
        root = [{"l": "Live TV & Channel Guide", "ic": "\u25a0", "go": "guide", "info": "Live TV|%d channels, on a schedule - everyone sees the same thing at the same time." % nall},
                {"l": "Recently Added", "ic": "\u2605", "k": "recent"}]
        def catitem(lab, ic, cat):
            return {"l": lab, "ic": ic, "c": catcount(cat), "k": "cat_" + norm(cat).replace(" ", "_").replace("&", "and"), "info": lab + "|Free full episodes, movies and documentaries."}
        root.append(catitem(*root_cats[0]))
        root.append({"l": "Movies", "ic": "\u25b6", "c": len(M_), "k": "movies"})
        root.append({"l": "Free Movies", "ic": "\u25b6", "c": len(M_), "k": "moviesaz"})
        for rc in root_cats[1:]:
            root.append(catitem(*rc))
        if wwf >= 0:
            root.append({"l": "WWE TV", "ic": "\u2605", "c": len(bySrc.get(wwf, [])), "k": "net_%d" % wwf,
                         "info": "WWE TV|WWE 2002\u20132014: Monday Night RAW, SmackDown, ECW on SciFi, Superstars, Main Event, PPVs and Saturday Night's Main Event. By show and by year."})
        prh = next((e for e, s in enumerate(src) if s[0] == "ia_powerrangers"), -1)
        if prh >= 0 and bySrc.get(prh):
            root.append({"l": "Power Rangers", "ic": "\u2605", "c": len(bySrc.get(prh, [])), "k": "net_%d" % prh,
                         "info": "Power Rangers|Mighty Morphin to Cosmic Fury, plus the movies and specials, in air order."})
        root += [{"hd": "Browse by"},
                 {"l": "Networks", "ic": "\u25ba", "k": "nets"},
                 {"l": "TV Shows A-Z", "ic": "\u25a0", "c": len(shows), "k": "showsaz"},
                 {"l": "Actors & Actresses", "ic": "\u25cf", "k": "actors"},
                 {"l": "Genres", "ic": "\u25ba", "k": "genres"},
                 {"l": "Decades", "ic": "\u25ba", "k": "decades"},
                 {"l": "Program Type", "ic": "\u25ba", "k": "types"},
                 {"l": "Live Channels by Genre", "ic": "\u25a0", "k": "livegenre"},
                 {"l": "Search", "ic": "\u25ba", "go": "search"},
                 {"hd": "Me"},
                 {"l": "My DVR / Recordings", "ic": "rd", "go": "dvr", "info": "My DVR|Your recordings, scheduled recordings and series recordings. Recorded programs play from the start, any time."},
                 {"l": "My Favorites", "ic": "\u2605", "go": "favs"},
                 {"l": "Sign In / Create Account", "ic": "\u25cf", "go": "account"},
                 {"l": "Phone Remote \u00b7 Pair your phone", "ic": "\u2637", "go": "remote", "info": "Phone Remote|Use your phone as the remote: D-pad, channel numbers, the guide and a tap-to-tune channel list.|Press OK, then scan the code with your phone's camera."},
                 {"l": "Get the App / Watch on TV", "ic": "\u25a0", "go": "app", "info": "Get the App|Cable on Fire TV, Google TV, Android TV, phones, tablets, iPhone and iPad. Fire TV / Google TV: Downloader code 4793854."},
                 {"l": "DONATE \u00b7 Cash App or Venmo", "ic": "$", "go": "donate", "info": "DONATE|Cash App: $cableOfficial|Venmo: @OfficialCable|Press OK for QR codes to scan with your phone."}]
        menus["root"] = {"title": "Main Menu", "items": root}
        for key, m in menus.items():
            _w(os.path.join(base, "m", key + ".json"), m)
            keep["m"].add(key + ".json")

        # ---- meta
        meta = {
            "n": len(g), "chunks": n_chunks,
            "src": [[s[0], s[1], s[2], s[4] if len(s) > 4 else "", W(e) or ""] for e, s in enumerate(src)],
            "genres": genres, "people": people,
            "shows": [[s["n"], s.get("k"), s.get("img") or "", s.get("y") or 0, s.get("g") or [], (s.get("cast") or [])[:8], s.get("sum") or "", len(s["_vids"]),
                       [self.live["ch"][ci]["id"] for ci in (chShow.get(k) or {})][:6]] for k, s in enumerate(shows)],
            "people_n": {str(p): [len(byPerson[p]["s"]), len(byPerson[p]["v"])] for p in byPerson},
            "cats": [[c["k"], c["l"]] for c in CATS],
            "markets": [],
        }
        try:
            sd = open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "smartdial.js"), encoding="utf-8").read()
            for m in re.finditer(r'\{ id: "(\w+)", city: "([^"]+)", state: "([^"]+)".*?chs: \[([^\]]*)\]', sd):
                meta["markets"].append([m.group(1), m.group(2), m.group(3), re.findall(r'"([^"]+)"', m.group(4))])
        except Exception:
            pass
        _w(os.path.join(base, "meta.json"), meta)
        keep[""].add("meta.json")

        # ---- search text
        lines = []
        for i, v in enumerate(g):
            if nood(i):
                continue
            sh = v[4] if isinstance(v[4], int) and v[4] >= 0 else -1
            lines.append("%s\t%d" % (norm(v[1] + " " + (shows[sh]["n"] if sh >= 0 else "")), i))
        per = 4000
        for k in range(0, len(lines), per):
            nm = "%d.txt" % (k // per)
            with open(os.path.join(base, "s", nm), "w", encoding="utf-8") as f:
                f.write("\n".join(lines[k:k + per]) + "\n")
            keep["s"].add(nm)
        meta2 = {"chunks": (len(lines) + per - 1) // per}
        _w(os.path.join(base, "s", "n.json"), meta2)
        keep["s"].add("n.json")

        # ---- Continue Watching everywhere (web cwsync.js <-> Roku CwSyncTask): synced resume points carry the catalog id
        # (v[0]); the Roku looks its catalog index up here: od3/x/<first 2 hex of md5(id)>.json = {id: index}
        xb = {}
        for i, v in enumerate(g):
            if nood(i):
                continue
            xb.setdefault(hashlib.md5(v[0].encode("utf-8")).hexdigest()[:2], {})[v[0]] = i
            rs = roku_src(v[0])
            if rs != v[0]:  # Facebook row: the Roku's own id is the watch Worker URL (fb_roku.py), index it too
                xb.setdefault(hashlib.md5(rs.encode("utf-8")).hexdigest()[:2], {})[rs] = i
        for bk, d in xb.items():
            _w(os.path.join(base, "x", bk + ".json"), d)
            keep["x"].add(bk + ".json")

        # ---- home rows: Premieres & Live Events (J(t) for the next 10 days) + Recently Added On Demand
        pre, seen = [], set()
        wk_first = set()
        for o in (self.ov + (self.wk_all() if hasattr(self, "wk_all") else [])):
            pass
        allov = list(self.ov)
        wk = self.wk_all()
        grp = {}
        for o in wk:
            grp.setdefault((o.get("ch"), o.get("slot")), []).append(o)
        for (cid, slot), L in grp.items():
            L.sort(key=lambda x: x["start"])
            L[0]["_p0"] = 1
        for o in allov + wk:
            if o.get("slate") or o.get("ticker") or o.get("rb") == "":
                continue
            if o.get("ch") not in gids:
                continue
            if "slot" in o and not o.get("_p0"):
                continue
            if o["start"] < self.now - 3600:
                continue
            key = "%s|%s|%s" % (o.get("ch"), o["start"], o.get("title"))
            if key in seen:
                continue
            seen.add(key)
            pre.append([int(o["start"]), int(o["end"]), o.get("ch"), o.get("title") or "", o.get("vid") or "", 1 if o.get("vod") else 0])
        pre.sort(key=lambda x: x[0])
        home = {"pre": pre[:4000], "recent": [vrow(i, True) for i in rec[:18]], "gen": self.now}
        _w(os.path.join(base, "home.json"), home)
        keep[""].add("home.json")

        # ---- Starting Soon: per hour, each channel's programs starting in (h, h + 2h]
        # 2027-01-01: each hour file ALSO carries the program already on the air at the top of the hour (start <= h < end)
        # as its first row. Before, a program that started before the build hour (or exactly on it, e.g. a 7:00 PM special
        # after a 7:14 PM rebuild) was in no file, so the Prism guide / live hero / Roku 5 On Now showed the channel name
        # instead (X Network 160, WWE New Year's Revolution 2006). Starting Soon readers all keep only start > now.
        # Specials (p[4] == 1) also carry p[5] = description and p[6] = episode line from live.json ov.
        h0 = int(self.now // 3600) * 3600
        H = 2 * 24
        per_h = {h0 + 3600 * k: {} for k in range(H)}
        ovd = {}
        for o in self.live.get("ov") or []:
            if isinstance(o, dict) and o.get("ch") and isinstance(o.get("start"), (int, float)) and (o.get("desc") or o.get("ep")):
                ovd[(o["ch"], int(o["start"]))] = o
        for cid, chf in self.v3_feeds.items():
            c = self.live["ch"][self.v3_chix[cid]]
            if chf.get("hls"):
                for p in chf.get("epg") or []:
                    for hh in per_h:
                        if (hh < p[0] <= hh + 7200 or p[0] <= hh < p[1]) and len(per_h[hh].setdefault(cid, [])) < 4:
                            per_h[hh][cid].append([p[0], p[1], p[2], "", 0])
                continue
            for p in self._progs(chf, self.now, h0 + 3600 * H + 7200):
                hs = {int(p[0] // 3600) * 3600 - 3600, int(p[0] // 3600) * 3600}
                hs.update(range(max(h0, int(-(-p[0] // 3600)) * 3600), int(p[1]), 3600))   # hours whose top it is on the air at
                for hh in sorted(hs):
                    if hh in per_h and (hh < p[0] <= hh + 7200 or p[0] <= hh < p[1]):
                        L = per_h[hh].setdefault(cid, [])
                        if len(L) < 4 and not any(q[0] == int(p[0]) for q in L):
                            row = [int(p[0]), int(p[1]), p[2], p[3], p[4]]
                            o = ovd.get((cid, int(p[0]))) if p[4] else None
                            if o:
                                row += [str(o.get("desc") or ""), str(o.get("ep") or "")]
                            L.append(row)
        for hh, d in per_h.items():
            nm = "%d.json" % hh
            _w(os.path.join(base, "soon", nm), {"h": hh, "c": d})
            keep["soon"].add(nm)

        for d, names in keep.items():
            p = os.path.join(base, d)
            for f in os.listdir(p):
                fp = os.path.join(p, f)
                if os.path.isfile(fp) and f not in names:
                    os.remove(fp)
        print("od3: %d menus, %d item chunks, %d search chunks, %d soon files" % (len(menus), n_chunks, meta2["chunks"], len(per_h)))
