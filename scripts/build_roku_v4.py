"""Cable Roku 4.0 On Demand + Search data (mixed into build_roku.Gen, called after v3_finish).

Built from search/odx.json (scripts/build_odx.py: clean genres, real series, cast from TVmaze + Wikidata) so the Roku
redesign shows exactly what the web redesign (beta/od.js, beta/search.js) shows, cut into Roku-sized files:

  roku/v2/odx/idx.json        genres, networks, every visible series and movie (compact rows), featured picks,
                              recently added, od3 show index -> series map (history on the device)
  roku/v2/odx/s/<k>.json      one series: description, cast, episodes [ci, season, episode, title, secs]
  roku/v2/odx/mc/<b>.json     movie cast, bucketed by catalog index mod 32: {"<ci>": [names]}
  roku/v2/odx/pp/<a>.json     actor pages, bucketed by first letter: {"<name>": [[series k], [movie ci]]}
  roku/v2/odx/sx.txt          search text, one line per show / movie / person / genre / network:
                              "<normalized text>\t<kind s|m|p|g|n>\t<ref>\t<kid 0|1>\t<label>\t<count>"
Art urls are shortened with idx.pre prefixes ("<n>|rest").
Never in here: YouTube items, After Dark ('#ad' links), dead links (dead.json), non-http sources.
Never hand-edit roku/v2/odx: the roku-v2 workflow rebuilds it with the rest of roku/v2.
"""
import json, os, re, unicodedata, hashlib
from fb_roku import fb_unplayable

PRE = ["https://archive.org/services/img/", "https://static.tvmaze.com/uploads/images/", "https://archive.org/download/",
       "https://image.tmdb.org/t/p/", "https://upload.wikimedia.org/wikipedia/"]


def _norm(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    s = s.replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _short(u):
    u = u or ""
    if u and not re.match(r"^[a-z]+://", u) and "|" not in u[:2]:
        u = "https://watch.cable-tv.workers.dev/" + u.lstrip("/")  # site-relative poster (od/posters/...): the Roku needs a full url
    for i, p in enumerate(PRE):
        if u.startswith(p):
            return "%d|%s" % (i, u[len(p):])
    return u


def _w(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


SE_RE = re.compile(r"^(.*?)\bS\d+\s*E\d+\s*[:\-\u2013\u2014]?\s*", re.I)


def ep_title(t, show):
    t = (t or "").strip()
    m = SE_RE.match(t)
    if m and len(t) > m.end():
        t = t[m.end():]
    elif show and t.lower().startswith(show.lower() + ":"):
        t = t[len(show) + 1:].strip()
    return t or show


class V4:
    def v4_odx(self):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        src_path = os.path.join(root, "search", "odx.json")
        if not os.path.exists(src_path):
            print("v4: no search/odx.json, skipping roku/v2/odx")
            return
        d = json.load(open(src_path, encoding="utf-8"))
        h = getattr(self, "_v4", None) or {}
        g = self.g
        dead = getattr(self, "dead", set()) or set()

        def nood(i):
            if i < 0 or i >= len(g):
                return True
            vid = g[i][0] or ""
            return (not vid) or vid in dead or not vid.startswith("http") or vid.endswith("#ad") or bool(re.search(r"youtube|youtu\.be", vid, re.I)) or fb_unplayable(vid)  # Facebook rows play on Roku via the watch Worker /fb/<id> redirect (fb_roku.py, 2026-12-28)
        kidv = h.get("kidv") or (lambda i: 0)
        artf = h.get("artf") or (lambda i: "")
        base = os.path.join(root, "roku", "v2", "odx")
        keep = {"": set(), "s": set(), "mc": set(), "pp": set()}
        genres = d["genres"]
        people = d["people"]
        srcn = d.get("src") or []
        nets, netk = [], {}

        def net(si):
            if si is None or si < 0 or si >= len(srcn):
                return -1
            n = re.sub(r"\s*\([^)]*\)$", "", str(srcn[si] or "")).strip()
            if not n or re.match(r"^Cable On Demand$", n, re.I):
                return -1
            if n not in netk:
                netk[n] = len(nets)
                nets.append(n)
            return netk[n]

        # ---- series
        sh, smap_votes, sfiles = [], {}, []
        for s in d["series"]:
            vids = [i for i in s.get("v") or [] if not nood(i)]
            if not vids:
                continue
            k = len(sh)
            kid = 1 if all(kidv(i) for i in vids[:5]) else 0
            up = max((g[i][9] or "") for i in vids)
            eps = []
            for i in vids:
                v = g[i]
                eps.append([i, int(v[5] or 0), int(v[6] or 0), ep_title(v[1], s["n"]), int(v[2] or 0)])
            eps.sort(key=lambda e: (e[1] or 999, e[2] or 9999, e[0]))
            ns = len({e[1] for e in eps if e[1]})
            img = s.get("i") or artf(vids[0])
            nt = net(s.get("s"))
            if nt >= 0 and _norm(nets[nt]).replace(" ", "") in (_norm(s["n"]).replace(" ", ""),):
                nt = -1
            sh.append([s["n"], nt, s.get("g") or [], int(s.get("y") or 0), _short(img), len(eps), kid, up, ns])
            cast = [people[p] for p in (s.get("c") or [])[:14] if 0 <= p < len(people)]
            sfiles.append({"n": s["n"], "d": s.get("d") or "", "c": cast, "e": eps})
            for i in vids:
                c4 = g[i][4]
                if isinstance(c4, int) and c4 >= 0:
                    smap_votes.setdefault(c4, {}).setdefault(k, 0)
                    smap_votes[c4][k] += 1
        smap = {str(c4): max(v, key=v.get) for c4, v in smap_votes.items()}
        # ---- movies
        mv, mcast = [], {}
        for row in d["movies"]:
            ci = row[0]
            if nood(ci):
                continue
            v = g[ci]
            t = re.sub(r"\s*\((19|20)\d\d\)\s*$", "", v[1] or "").strip() or v[1]
            mv.append([ci, t, int(v[8] or 0), row[1] or [], net(v[3]), _short(artf(ci)), kidv(ci), int(v[2] or 0), v[9] or ""])
            if len(row) > 2 and row[2]:
                mcast.setdefault(str(ci % 32), {})[str(ci)] = [people[p] for p in row[2][:12] if 0 <= p < len(people)]
        # ---- featured (rotates daily on the device by picking from these), recently added
        ft = [k for k, s in enumerate(sh) if s[4] and sfiles[k]["d"] and s[5] >= 6]
        ft.sort(key=lambda k: -sh[k][5])
        ft = ft[:60]
        fm = [j for j, m_ in enumerate(mv) if m_[5]][:400]
        ra = sorted([("s", k, s[7]) for k, s in enumerate(sh)] + [("m", j, m_[8]) for j, m_ in enumerate(mv)], key=lambda x: x[2], reverse=True)
        ra = [[a, b] for a, b, _ in ra[:40]]
        idx = {"v": 1, "pre": PRE, "g": genres, "net": nets, "sh": sh, "mv": mv, "smap": smap, "ft": ft, "fm": fm, "ra": ra}
        _w(os.path.join(base, "idx.json"), idx)
        keep[""].add("idx.json")
        for k, sf in enumerate(sfiles):
            sf["k"] = k
            _w(os.path.join(base, "s", "%d.json" % k), sf)
            keep["s"].add("%d.json" % k)
        for b, aa in mcast.items():
            _w(os.path.join(base, "mc", b + ".json"), aa)
            keep["mc"].add(b + ".json")
        # ---- people (only with something visible)
        mvpos = {m_[0]: j for j, m_ in enumerate(mv)}
        ppl = {}
        sk_by_old = {}
        k2 = 0
        for s in d["series"]:
            vids = [i for i in s.get("v") or [] if not nood(i)]
            if not vids:
                continue
            for p in s.get("c") or []:
                ppl.setdefault(p, [[], []])[0].append(k2)
            k2 += 1
        for row in d["movies"]:
            if row[0] in mvpos and len(row) > 2:
                for p in row[2] or []:
                    ppl.setdefault(p, [[], []])[1].append(row[0])
        buckets = {}
        lines = []
        for p, (ss, ms) in ppl.items():
            if not (0 <= p < len(people)):
                continue
            name = people[p]
            a = (_norm(name)[:1] or "_")
            if not a.isalpha():
                a = "_"
            buckets.setdefault(a, {})[name] = [ss, ms]
            kid = 1 if any(sh[k][6] for k in ss) or any(mv[mvpos[c]][6] for c in ms) else 0
            lines.append("%s\tp\t%s\t%d\t%s\t%d" % (_norm(name), name, kid, name, len(ss) + len(ms)))
        for a, aa in buckets.items():
            _w(os.path.join(base, "pp", a + ".json"), aa)
            keep["pp"].add(a + ".json")
        for k, s in enumerate(sh):
            lines.append("%s\ts\t%d\t%d\t%s\t%d" % (_norm(s[0]), k, s[6], s[0].replace("\t", " "), s[5]))
        for j, m_ in enumerate(mv):
            lines.append("%s\tm\t%d\t%d\t%s\t%d" % (_norm(m_[1]), j, m_[6], m_[1].replace("\t", " "), m_[2]))
        gcount = [0] * len(genres)
        for s in sh:
            for x in s[2]:
                if 0 <= x < len(gcount):
                    gcount[x] += 1
        for m_ in mv:
            for x in m_[3]:
                if 0 <= x < len(gcount):
                    gcount[x] += 1
        for j, gn in enumerate(genres):
            if gcount[j]:
                lines.append("%s\tg\t%d\t%d\t%s\t%d" % (_norm(gn), j, 1 if gn in ("Kids", "Family", "Animation") else 0, gn, gcount[j]))
        ncount = [0] * len(nets)
        for s in sh:
            if s[1] >= 0:
                ncount[s[1]] += 1
        for m_ in mv:
            if m_[4] >= 0:
                ncount[m_[4]] += 1
        for j, nn in enumerate(nets):
            if ncount[j]:
                lines.append("%s\tn\t%d\t0\t%s\t%d" % (_norm(nn), j, nn, ncount[j]))
        lines = [ln for ln in lines if ln.split("\t", 1)[0]]
        with open(os.path.join(base, "sx.txt"), "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
        keep[""].add("sx.txt")
        # drop stale files
        for sub, names in keep.items():
            p = os.path.join(base, sub)
            if not os.path.isdir(p):
                continue
            for fn in os.listdir(p):
                fp = os.path.join(p, fn)
                if os.path.isfile(fp) and fn not in names:
                    os.remove(fp)
        print("v4 odx: %d series, %d movies, %d people, %d networks, idx %d KB, sx %d KB" % (
            len(sh), len(mv), len(ppl), len(nets), os.path.getsize(os.path.join(base, "idx.json")) // 1024,
            os.path.getsize(os.path.join(base, "sx.txt")) // 1024))
