#!/usr/bin/env python3
"""Real guide listings for live network feeds that have no in-browser guide (2026-12-23, Chase).

Chase: COMET, CHARGE!, REELZ, ION, The Nest, Stadium, get. and Scripps Sports Network must always show what is
actually on, not the generic channel text. Their schedules can't be read from the browser (no CORS, or XMLTV
only), so this script fetches them server-side and writes them into epg.json  ch[<id>] = {"src": [...], "p": [...]}
(the same static guide format the app already merges with its live Xumo/LG fetches). Then run
scripts/build_data.py so data/epg-meta.json + data/epg/<block>.json carry them.

Run every 6 hours by .github/workflows/live-epg.yml (fetch -> epg.json -> build_data.py -> commit).

Per channel, sources are tried in order: the first one that answers fills its time span, later ones only fill
gaps it doesn't cover (e.g. Samsung's guide runs ~12 h ahead, Plex/Roku extend it for days). A source that fails
leaves that channel's previous listings in place; once they run out the guide falls back to the channel's own
text (never a blank row). Old programs (ended > 12 h ago) are pruned.

Sources, matched to the feed each channel actually plays (verified 2026-12-23 against the picture):
  sam      Samsung TV Plus guide via i.mjh.nz (ION, Scripps Sports Network = the Samsung feed, Stadium = same Wurl feed)
  roku     The Roku Channel guide via i.mjh.nz (get. = the GET TV FAST feed; ION / SSN extension)
  plex     Plex live TV grid API (ION, Stadium, SSN extension, ~9 days)
  sinclair Sinclair network sites' schedule JSON (comettv.com, watchcharge.com, watchthenest.com), Eastern
  reelz    reelz.com/schedule (ET)
  pluto    Pluto TV's own guide (timelines API, episode names) for the channel id; session token = the jwt jmp2.uk hands out
           (region of jmp2's server, CA, which is what the feed plays). plutoca = i.mjh.nz Pluto CA XMLTV (S/E only) to fill gaps.
           Added 2026-12-31 for NCIS: Los Angeles (400).
"""
import gzip, html, json, re, sys, time, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36 CableGuide"}
ET_TZ = ZoneInfo("America/New_York")

# channel id -> ordered sources (kind, key)
CHANNELS = {
    "comet":         [("sinclair", "comettv.com")],
    "charge":        [("sinclair", "watchcharge.com")],
    "thenest":       [("sinclair", "watchthenest.com")],
    "reelz":         [("reelz", "")],
    "ion":           [("sam", "USBD300002TU"), ("roku", "7df7b616c8b2562191428c1eea9550bf"), ("plex", "624c37af6281708eabbbe26b")],
    "scrippssports": [("sam", "US400221W2"), ("roku", "2aefb6659b573e55d0eb5fd2ff580079"), ("plex", "69b047eed42e70e462105dbb")],
    "stadium":       [("sam", "USAJ3504705A"), ("plex", "5f6142d2fc6ce20041ec3c92")],
    "gettv":         [("roku", "d54dae14466b380a18d261ff2048e25e")],
    "ncisla":         [("pluto", "66a106c8a79dea0008aa5ef3"), ("plutoca", "66a106c8a79dea0008aa5ef3")],
    "plutocomedy":    [("pluto", "62e92178946c8000079a3160"), ("plutoca", "62e92178946c8000079a3160")],
    "pluto90scomedy": [("pluto", "6a315581df0b6d462c18397e"), ("plutoca", "6a315581df0b6d462c18397e")],
    "plutotgif":      [("pluto", "6a71f490f5f14c2045cd6118"), ("plutoca", "6a71f490f5f14c2045cd6118")],
    "sabrina":        [("pluto", "6ad7c302365deb3f0242d25b"), ("plutoca", "6ad7c302365deb3f0242d25b")],
    "kingofqueens":   [("pluto", "62f4f414c2ba130007f8b24e"), ("plutoca", "62f4f414c2ba130007f8b24e")],
    "frasier":        [("pluto", "62f4f90e39183b000769f12b"), ("plutoca", "62f4f90e39183b000769f12b")],
    "cheers":         [("pluto", "62bdb7f0db2eb30007376d4d"), ("plutoca", "62bdb7f0db2eb30007376d4d")],
    "osbournes":      [("plex", "6515fa752ff655e77635c626")],
    "pinkpanther":    [("plex", "6876f76054325376973fd314")],
}
SRC_LABEL = {
    "sam": "Samsung TV Plus guide (i.mjh.nz mirror)",
    "roku": "The Roku Channel guide (i.mjh.nz mirror)",
    "plex": "Plex live TV guide",
    "sinclair": "network schedule (Sinclair site)",
    "reelz": "reelz.com schedule",
    "pluto": "Pluto TV guide",
    "plutoca": "Pluto TV guide (i.mjh.nz mirror)",
}
XMLTV = {"sam": "https://i.mjh.nz/SamsungTVPlus/us.xml.gz", "roku": "https://i.mjh.nz/Roku/all.xml.gz",
         "plutoca": "https://i.mjh.nz/PlutoTV/ca.xml.gz"}
DESC = 220
OVERNIGHT = 6           # schedule-site times before 6 AM belong to the next calendar day
MAX_GAP = 3 * 3600      # a listing with no end time runs to the next one, unless that's > 3 h away (then 1 h)


def get(url, headers=None, timeout=60):
    h = dict(UA); h.update(headers or {})
    for i in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout).read()
        except Exception:
            if i == 2:
                raise
            time.sleep(3 * (i + 1))


def clean(s, n=None):
    s = re.sub(r"\s+", " ", html.unescape(str(s or ""))).strip()
    return s[:n] if n else s


def sub_of(season, episode, title):
    se = (f"S{season} E{episode}" if season and episode else "")
    return " · ".join(x for x in (se, title) if x)


def ends_from_starts(rows):
    """rows: [(start, title, sub, desc)] sorted -> [[start, end, title, sub, desc]].
    A listing runs to the next one. Schedule sites leave paid programming out, so a long gap is capped at the
    show's usual length (seen elsewhere in the schedule), or 1 h if the gap is over 3 h and the length is unknown."""
    rows = sorted(rows, key=lambda r: r[0])
    nxt = [next((x[0] for x in rows[i + 1:] if x[0] > r[0]), None) for i, r in enumerate(rows)]
    usual = {}
    for r, n in zip(rows, nxt):
        if n and n - r[0] <= 2 * 3600:
            usual.setdefault(r[1], []).append(n - r[0])
    usual = {t: max(set(v), key=v.count) for t, v in usual.items()}
    out = []
    for r, n in zip(rows, nxt):
        gap = (n - r[0]) if n else None
        u = usual.get(r[1])
        if gap is None:
            end = r[0] + (u or 3600)
        elif gap > 5400 and u and u < gap:
            end = r[0] + u
        elif gap > MAX_GAP:
            end = r[0] + 3600
        else:
            end = n
        out.append([r[0], end, r[1], r[2], r[3]])
    return out


# ---------------- sources ----------------
_xml = {}


def xmltv(kind, want):
    """Parse an i.mjh.nz XMLTV file once, keep only the channel ids we use."""
    if kind not in _xml:
        ids = {k for sl in CHANNELS.values() for s, k in sl if s == kind}
        res = {i: [] for i in ids}
        raw = gzip.decompress(get(XMLTV[kind], timeout=120))
        fmt = "%Y%m%d%H%M%S %z"
        for _, el in ET.iterparse(__import__("io").BytesIO(raw)):
            if el.tag == "programme":
                c = el.get("channel")
                if c in res:
                    a = int(datetime.strptime(el.get("start"), fmt).timestamp())
                    b = int(datetime.strptime(el.get("stop"), fmt).timestamp())
                    t = clean(el.findtext("title"))
                    st = clean(el.findtext("sub-title"))
                    if st.lower() == t.lower():
                        st = ""
                    s = e = None
                    for en in el.findall("episode-num"):
                        m = re.match(r"\s*(\d+)\s*\.\s*(\d+)", en.text or "") if en.get("system") == "xmltv_ns" else None
                        if m:
                            s, e = int(m.group(1)) + 1, int(m.group(2)) + 1
                        m2 = re.match(r"\s*S(\d+)\s*E(\d+)", en.text or "", re.I) if en.get("system") == "onscreen" else None
                        if m2 and s is None:
                            s, e = int(m2.group(1)), int(m2.group(2))
                    if t:
                        res[c].append([a, b, t, sub_of(s, e, st), clean(el.findtext("desc"), DESC)])
                el.clear()
            elif el.tag == "channel":
                el.clear()
        _xml[kind] = res
    return _xml[kind].get(want) or []


def plex(key, now):
    out = []
    d0 = datetime.fromtimestamp(now, timezone.utc).date()
    for k in range(-1, 4):
        day = d0 + timedelta(days=k)
        j = json.loads(get(f"https://epg.provider.plex.tv/grid?channelGridKey={key}&date={day:%Y-%m-%d}",
                           {"Accept": "application/json"}))
        for x in (j.get("MediaContainer") or {}).get("Metadata") or []:
            gp = clean(x.get("grandparentTitle"))
            t = clean(x.get("title"))
            series = x.get("type") == "episode" and gp
            title = gp if series else t
            ep = t if series and not re.fullmatch(r"(?i)episode \d+", t) else ""
            sub = sub_of(x.get("parentIndex"), x.get("index"), ep) if series and ep else ""
            for m in x.get("Media") or []:
                if m.get("beginsAt") and m.get("endsAt") and title:
                    out.append([int(m["beginsAt"]), int(m["endsAt"]), title, sub, clean(x.get("summary"), DESC)])
    return out


def et_ts(y, mo, d, h, mi):
    return int(datetime(y, mo, d, h, mi, tzinfo=ET_TZ).timestamp())


def sinclair(site, now):
    d0 = datetime.fromtimestamp(now, ET_TZ).date()
    days = ",".join(str(d0 + timedelta(days=k)) for k in range(-1, 4))
    j = json.loads(get(f"https://{site}/wp-json/comet/v1/fetch-all-schedule-days?days={days}&timezone=America%2FNew_York"))
    rows = []
    for day, h in (j.get("html") or {}).items():
        y, mo, d = map(int, day[:10].split("-"))
        base = datetime(y, mo, d)
        for blk in re.split(r'<div class="row single-show', h)[1:]:
            tm = re.search(r'<div class="time">\s*<div>\s*(\d{1,2})(?::(\d\d))?\s*(AM|PM)', blk)
            ti = re.search(r'<h2 class="title">\s*<a[^>]*>(.*?)</a>', blk, re.S)
            if not tm or not ti:
                continue
            hh = int(tm.group(1)) % 12 + (12 if tm.group(3) == "PM" else 0)
            mi = int(tm.group(2) or 0)
            # each day's list is a broadcast day (~8 AM .. ~4 AM); the past part of today's list is dropped by the
            # site, so an early-hours time always belongs to the next calendar day
            dt = base + timedelta(days=1 if hh < OVERNIGHT else 0)
            ep = re.search(r'<small class="episode-title">\s*(?:<a[^>]*>)?(.*?)(?:</a>)?\s*</small>', blk, re.S)
            de = re.search(r'<div class="description">(.*?)</div>', blk, re.S)
            rows.append((et_ts(dt.year, dt.month, dt.day, hh, mi), clean(re.sub("<[^>]+>", "", ti.group(1))),
                         clean(re.sub("<[^>]+>", "", ep.group(1))) if ep else "",
                         clean(re.sub("<[^>]+>", "", de.group(1)), DESC) if de else ""))
    seen, uniq = set(), []
    for r in sorted(rows):
        if r[0] not in seen:
            seen.add(r[0]); uniq.append(r)
    return ends_from_starts(uniq)


def reelz(_key, now):
    d0 = datetime.fromtimestamp(now, ET_TZ).date()
    rows = []
    for k in range(-1, 4):
        day = d0 + timedelta(days=k)
        h = get(f"https://www.reelz.com/schedule/?date={day:%a}+{day:%m}%2F{day:%d}%2F{day:%Y}").decode("utf-8", "replace")
        for blk in h.split('<article class="archive-event"')[1:]:
            tm = re.search(r'<span time="(\d{1,2}):(\d\d) (AM|PM)"', blk)
            ti = re.search(r'archive-event__title cut-txt">(.*?)</div>', blk, re.S)
            if not tm or not ti:
                continue
            hh = int(tm.group(1)) % 12 + (12 if tm.group(3) == "PM" else 0)
            mi = int(tm.group(2))
            dd = day + timedelta(days=1 if hh < OVERNIGHT else 0)     # broadcast day, as above
            ep = re.search(r'class="archive-event__toggle"[^>]*>(.*?)</span>', blk, re.S)
            de = re.search(r'archive-event__tab-body-wrapper.*?<p>(.*?)</p>', blk, re.S)
            title = clean(re.sub("<[^>]+>", "", re.sub(r'<span class="reelz-fav-sr">.*?</span>', "", ti.group(1))))
            if title:
                rows.append((et_ts(dd.year, dd.month, dd.day, hh, mi), title,
                             clean(re.sub("<[^>]+>", "", ep.group(1))) if ep else "",
                             clean(re.sub("<[^>]+>", "", de.group(1)), DESC) if de else ""))
    seen, uniq = set(), []
    for r in sorted(rows):
        if r[0] not in seen:
            seen.add(r[0]); uniq.append(r)
    return ends_from_starts(uniq)


_pluto_jwt = None


def pluto(cid, now):
    """Pluto TV guide for one channel: jmp2.uk's redirect carries a Pluto session jwt; timelines API, 2 x 24 h."""
    global _pluto_jwt
    if not _pluto_jwt:
        class NoRedir(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a, **k):
                return None
        loc = ""
        try:
            urllib.request.build_opener(NoRedir).open(
                urllib.request.Request(f"https://jmp2.uk/plu-{cid}.m3u8", headers={"User-Agent": "okhttp/4.9.0"}), timeout=30)
        except urllib.error.HTTPError as e:
            loc = e.headers.get("Location") or ""
        m = re.search(r"[?&]jwt=([^&]+)", loc)
        if not m:
            raise RuntimeError("no pluto session from jmp2.uk")
        _pluto_jwt = m.group(1)
    out = []
    t0 = now - now % 3600 - 3 * 3600
    for k in range(2):
        st = datetime.fromtimestamp(t0 + k * 86400, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        j = json.loads(get(f"https://service-channels.clusters.pluto.tv/v2/guide/timelines?start={st}&channelIds={cid}&duration=1440",
                           {"Authorization": "Bearer " + _pluto_jwt, "Accept": "application/json"}))
        for d in j.get("data") or []:
            for x in d.get("timelines") or []:
                ep = x.get("episode") or {}
                ser = clean((ep.get("series") or {}).get("name"))
                title = ser or clean(x.get("title"))
                name = clean(ep.get("name"))
                if name.lower() == title.lower():
                    name = ""
                try:
                    a = int(datetime.fromisoformat(x["start"].replace("Z", "+00:00")).timestamp())
                    b = int(datetime.fromisoformat(x["stop"].replace("Z", "+00:00")).timestamp())
                except Exception:
                    continue
                if title:
                    out.append([a, b, title, sub_of(ep.get("season"), ep.get("number"), name), clean(ep.get("description"), DESC)])
    return out


def fetch(kind, key, now):
    if kind in XMLTV:
        return xmltv(kind, key)
    return {"plex": plex, "sinclair": sinclair, "reelz": reelz, "pluto": pluto}[kind](key, now)


# ---------------- merge ----------------
def tidy(L):
    L = sorted((p for p in L if p[1] > p[0] and p[2]), key=lambda p: (p[0], -p[1]))
    out = []
    for p in L:
        if out and p[0] < out[-1][1]:
            if p[0] <= out[-1][0]:
                continue
            out[-1][1] = p[0]          # trim an overlapping tail
        out.append(list(p))
    return out


def fill(base, extra):
    """add programs from extra that don't overlap anything in base"""
    out = list(base)
    for p in extra:
        if not any(p[0] < q[1] and q[0] < p[1] for q in base):
            out.append(p)
    return tidy(out)


def main():
    check = "--dry" in sys.argv
    now = int(time.time())
    path = ROOT / "epg.json"
    epg = json.loads(path.read_text(encoding="utf-8"))
    live_ids = {c["id"] for c in json.loads((ROOT / "live.json").read_text(encoding="utf-8"))["ch"]}
    ok_any = False
    report = []
    only = set(sys.argv[sys.argv.index("--only") + 1].split(",")) if "--only" in sys.argv else None
    for cid, sources in CHANNELS.items():
        if only and cid not in only:
            continue
        if cid not in live_ids:
            report.append(f"{cid}: not in live.json, skipped"); continue
        L, used = [], []
        for kind, key in sources:
            try:
                got = tidy([p for p in fetch(kind, key, now) if p[1] > now - 12 * 3600])
            except Exception as e:
                print(f"  {cid}: {kind} failed: {e}", file=sys.stderr); continue
            if got:
                L = fill(L, got) if L else got
                used.append(kind)
        old = (epg["ch"].get(cid) or {})
        if not L or L[-1][1] < now + 3600:
            # source down: keep what we had (still-current part), else leave the generic text
            keep = [p for p in old.get("p") or [] if p[1] > now - 12 * 3600]
            if keep:
                epg["ch"][cid] = {"src": old.get("src") or used, "p": keep}
            report.append(f"{cid}: NO FRESH DATA ({','.join(used) or 'all sources failed'}); kept {len(keep)} old listings")
            continue
        ok_any = True
        epg["ch"][cid] = {"src": used, "p": L}
        cur = next((p for p in L if p[0] <= now < p[1]), None)
        report.append(f"{cid}: {'+'.join(used)} {len(L)} listings to "
                      f"{datetime.fromtimestamp(L[-1][1], ET_TZ):%a %m-%d %H:%M} ET; now: {cur[2] + (' - ' + cur[3] if cur and cur[3] else '') if cur else '(gap -> channel text)'}")
    # these three used to be fetched in the browser, which the Sinclair sites now block (CORS); the static guide covers them
    for cid in ("comet", "charge", "thenest"):
        if (epg.get("live") or {}).get(cid, [None])[0] == "sinclair" and cid in epg["ch"]:
            epg["live"].pop(cid, None)
    for k, v in SRC_LABEL.items():
        epg.setdefault("src", {}).setdefault(k, v)
    print("\n".join(report))
    if not ok_any:
        print("no channel got fresh listings; epg.json left as is", file=sys.stderr)
        return 1 if check else 0
    epg["built"] = now
    if check:
        return 0
    path.write_text(json.dumps(epg, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
