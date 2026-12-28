#!/usr/bin/env python3
"""Cable News (ch 40, was 411 before the 2026-12-28 renumbering; id cablenews): builds news.json, the headline feed the Cable News board shows
(web cablenews.js and Roku NewsCh.brs read it).

Pulls today's top U.S. headlines from public RSS feeds of national newsrooms (AP, NPR, ABC, CBS, NBC, PBS NewsHour,
CNBC, ESPN, ...) and of newsrooms across the country (Indianapolis, Chicago, Cleveland, Boston, New York, Philadelphia,
Atlanta, New Orleans, Austin, Houston, Denver, Phoenix, Los Angeles, San Francisco, Seattle, Portland, ...).
Only headline, source, place, time, a short summary (<= 200 characters, from the feed's own description) and the link
are kept; no article text is copied.

Run by .github/workflows/news.yml (hourly + on demand); the workflow commits news.json only when the stories changed.
Usage: python3 scripts/build_news.py [--out news.json] [--quiet]
Stdlib only."""
import concurrent.futures as cf
import email.utils
import html
import json
import os
import re
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET

UA = "Mozilla/5.0 (compatible; CableNewsBot/1.0; +https://watch.cable-tv.workers.dev/)"
# (source, url, kind, place) kind: top | nat | biz | sports | ent | wx | loc
NATIONAL = [
    ("AP", "https://feedx.net/rss/ap.xml", "top", None),
    ("NPR", "https://feeds.npr.org/1001/rss.xml", "top", None),
    ("NPR", "https://feeds.npr.org/1003/rss.xml", "nat", None),
    ("ABC News", "https://abcnews.go.com/abcnews/topstories", "top", None),
    ("ABC News", "https://abcnews.go.com/abcnews/usheadlines", "nat", None),
    ("CBS News", "https://www.cbsnews.com/latest/rss/main", "top", None),
    ("CBS News", "https://www.cbsnews.com/latest/rss/us", "nat", None),
    ("NBC News", "https://feeds.nbcnews.com/nbcnews/public/news", "top", None),
    ("NBC News", "https://feeds.nbcnews.com/nbcnews/public/us-news", "nat", None),
    ("PBS NewsHour", "https://www.pbs.org/newshour/feeds/rss/headlines", "top", None),
    ("PBS NewsHour", "https://www.pbs.org/newshour/feeds/rss/nation", "nat", None),
    ("The New York Times", "https://rss.nytimes.com/services/xml/rss/nyt/US.xml", "nat", None),
    ("The Washington Post", "https://feeds.washingtonpost.com/rss/national", "nat", None),
    ("CNBC", "https://www.cnbc.com/id/100003114/device/rss/rss.html", "biz", None),
    ("NPR", "https://feeds.npr.org/1006/rss.xml", "biz", None),
    ("ABC News", "https://abcnews.go.com/abcnews/moneyheadlines", "biz", None),
    ("CBS MoneyWatch", "https://www.cbsnews.com/latest/rss/moneywatch", "biz", None),
    ("NBC News", "https://feeds.nbcnews.com/nbcnews/public/business", "biz", None),
    ("ESPN", "https://www.espn.com/espn/rss/news", "sports", None),
    ("CBS Sports", "https://www.cbssports.com/rss/headlines/", "sports", None),
    ("NPR", "https://feeds.npr.org/1055/rss.xml", "sports", None),
    ("ABC News", "https://abcnews.go.com/abcnews/sportsheadlines", "sports", None),
    ("Variety", "https://variety.com/feed/", "ent", None),
    ("Deadline", "https://deadline.com/feed/", "ent", None),
    ("NPR", "https://feeds.npr.org/1008/rss.xml", "ent", None),
    ("ABC News", "https://abcnews.go.com/abcnews/entertainmentheadlines", "ent", None),
    ("CBS News", "https://www.cbsnews.com/latest/rss/entertainment", "ent", None),
    ("CBS News", "https://www.cbsnews.com/latest/rss/weather", "wx", None),
    ("NBC News", "https://feeds.nbcnews.com/nbcnews/public/weather", "wx", None),
]
# regional newsrooms: (source, url, "loc", (city, state, region))
MW, NE, SO, WE = "Midwest", "Northeast", "South", "West"
REGIONAL = [
    ("WTHR 13", "https://www.wthr.com/feeds/syndication/rss/news", ("Indianapolis", "IN", MW)),
    ("WISH-TV", "https://www.wishtv.com/feed/", ("Indianapolis", "IN", MW)),
    ("Indiana Capital Chronicle", "https://indianacapitalchronicle.com/feed/", ("Indianapolis", "IN", MW)),
    ("WBEZ", "https://www.wbez.org/rss/index.xml", ("Chicago", "IL", MW)),
    ("Star Tribune", "https://www.startribune.com/local/index.rss2", ("Minneapolis", "MN", MW)),
    ("cleveland.com", "https://www.cleveland.com/arc/outboundfeeds/rss/?outputType=xml", ("Cleveland", "OH", MW)),
    ("Ohio Capital Journal", "https://ohiocapitaljournal.com/feed/", ("Columbus", "OH", MW)),
    ("MLive", "https://www.mlive.com/arc/outboundfeeds/rss/?outputType=xml", ("Grand Rapids", "MI", MW)),
    ("Michigan Advance", "https://michiganadvance.com/feed/", ("Lansing", "MI", MW)),
    ("The Boston Globe", "https://www.bostonglobe.com/arc/outboundfeeds/rss/?outputType=xml", ("Boston", "MA", NE)),
    ("WBUR", "https://www.wbur.org/feed", ("Boston", "MA", NE)),
    ("Gothamist", "https://gothamist.com/feed", ("New York", "NY", NE)),
    ("The Philadelphia Inquirer", "https://www.inquirer.com/arc/outboundfeeds/rss/?outputType=xml", ("Philadelphia", "PA", NE)),
    ("WAMU", "https://wamu.org/feed/", ("Washington", "DC", NE)),
    ("VTDigger", "https://vtdigger.org/feed/", ("Montpelier", "VT", NE)),
    ("Georgia Recorder", "https://georgiarecorder.com/feed/", ("Atlanta", "GA", SO)),
    ("Florida Phoenix", "https://floridaphoenix.com/feed/", ("Tallahassee", "FL", SO)),
    ("NOLA.com", "https://www.nola.com/search/?f=rss&t=article&c=news&l=50&s=start_time&sd=desc", ("New Orleans", "LA", SO)),
    ("WPLN", "https://wpln.org/feed/", ("Nashville", "TN", SO)),
    ("KXAN", "https://www.kxan.com/feed/", ("Austin", "TX", SO)),
    ("Houston Public Media", "https://www.houstonpublicmedia.org/feed/", ("Houston", "TX", SO)),
    ("Los Angeles Times", "https://www.latimes.com/california/rss2.0.xml", ("Los Angeles", "CA", WE)),
    ("KQED", "https://ww2.kqed.org/news/feed/", ("San Francisco", "CA", WE)),
    ("The Seattle Times", "https://www.seattletimes.com/feed/", ("Seattle", "WA", WE)),
    ("OPB", "https://www.opb.org/arc/outboundfeeds/rss/?outputType=xml", ("Portland", "OR", WE)),
    ("Colorado Newsline", "https://coloradonewsline.com/feed/", ("Denver", "CO", WE)),
    ("Colorado Public Radio", "https://www.cpr.org/feed/", ("Denver", "CO", WE)),
    ("Arizona Mirror", "https://azmirror.com/feed/", ("Phoenix", "AZ", WE)),
    ("The Nevada Independent", "https://thenevadaindependent.com/feed", ("Las Vegas", "NV", WE)),
    ("Honolulu Civil Beat", "https://www.civilbeat.org/feed/", ("Honolulu", "HI", WE)),
]
CATS = [("top", "Top Stories", 10), ("nat", "National", 14), ("loc", "Around the Country", 20),
        ("biz", "Business", 7), ("sports", "Sports", 7), ("wx", "Weather", 5), ("ent", "Entertainment", 6)]
REGION_ORDER = [MW, NE, SO, WE]

STATES = {"Alabama": "AL", "Alaska": "AK", "Arizona": "AZ", "Arkansas": "AR", "California": "CA", "Colorado": "CO",
          "Connecticut": "CT", "Delaware": "DE", "Florida": "FL", "Georgia": "GA", "Hawaii": "HI", "Idaho": "ID",
          "Illinois": "IL", "Indiana": "IN", "Iowa": "IA", "Kansas": "KS", "Kentucky": "KY", "Louisiana": "LA",
          "Maine": "ME", "Maryland": "MD", "Massachusetts": "MA", "Michigan": "MI", "Minnesota": "MN",
          "Mississippi": "MS", "Missouri": "MO", "Montana": "MT", "Nebraska": "NE", "Nevada": "NV",
          "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC",
          "North Dakota": "ND", "Ohio": "OH", "Oklahoma": "OK", "Oregon": "OR", "Pennsylvania": "PA",
          "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", "Tennessee": "TN", "Texas": "TX",
          "Utah": "UT", "Vermont": "VT", "Virginia": "VA", "Washington": "WA", "West Virginia": "WV",
          "Wisconsin": "WI", "Wyoming": "WY"}
# AP-style state abbreviations used in datelines
APST = {"Ala.": "AL", "Ariz.": "AZ", "Ark.": "AR", "Calif.": "CA", "Colo.": "CO", "Conn.": "CT", "Del.": "DE",
        "Fla.": "FL", "Ga.": "GA", "Ill.": "IL", "Ind.": "IN", "Kan.": "KS", "Ky.": "KY", "La.": "LA", "Md.": "MD",
        "Mass.": "MA", "Mich.": "MI", "Minn.": "MN", "Miss.": "MS", "Mo.": "MO", "Mont.": "MT", "Neb.": "NE",
        "Nev.": "NV", "N.H.": "NH", "N.J.": "NJ", "N.M.": "NM", "N.Y.": "NY", "N.C.": "NC", "N.D.": "ND",
        "Okla.": "OK", "Ore.": "OR", "Pa.": "PA", "R.I.": "RI", "S.C.": "SC", "S.D.": "SD", "Tenn.": "TN",
        "Vt.": "VT", "Va.": "VA", "Wash.": "WA", "W.Va.": "WV", "Wis.": "WI", "Wyo.": "WY"}
APST.update({k: v for k, v in STATES.items()})
# big cities that stand alone in AP datelines / headlines
CITIES = {"Atlanta": "GA", "Baltimore": "MD", "Boston": "MA", "Chicago": "IL", "Cincinnati": "OH", "Cleveland": "OH",
          "Dallas": "TX", "Denver": "CO", "Detroit": "MI", "Honolulu": "HI", "Houston": "TX", "Indianapolis": "IN",
          "Las Vegas": "NV", "Los Angeles": "CA", "Miami": "FL", "Milwaukee": "WI", "Minneapolis": "MN",
          "New Orleans": "LA", "New York": "NY", "Oklahoma City": "OK", "Philadelphia": "PA", "Phoenix": "AZ",
          "Pittsburgh": "PA", "St. Louis": "MO", "Salt Lake City": "UT", "San Antonio": "TX", "San Diego": "CA",
          "San Francisco": "CA", "Seattle": "WA", "Nashville": "TN", "Memphis": "TN", "Kansas City": "MO",
          "Portland": "OR", "Austin": "TX", "Tampa": "FL", "Orlando": "FL", "Charlotte": "NC", "Louisville": "KY",
          "Columbus": "OH", "Washington": "DC", "Anchorage": "AK", "Albuquerque": "NM", "Sacramento": "CA"}
REGION_OF = {}
for _s in "IL IN IA KS MI MN MO NE ND OH SD WI".split(): REGION_OF[_s] = MW
for _s in "CT ME MA NH NJ NY PA RI VT DC".split(): REGION_OF[_s] = NE
for _s in "AL AR DE FL GA KY LA MD MS NC OK SC TN TX VA WV".split(): REGION_OF[_s] = SO
for _s in "AK AZ CA CO HI ID MT NV NM OR UT WA WY".split(): REGION_OF[_s] = WE

WX = re.compile(r"\b(weather|forecast|snow\w*|blizzard|winter storm|storms?|tornado\w*|hurricane|tropical storm|"
                r"flood\w*|heat wave|wind chill|ice storm|freezing rain|heavy rain|rainfall|wildfire|cold snap|arctic blast|nor'?easter|white christmas|"
                r"atmospheric river|national weather service)\b", re.I)
JUNK = re.compile(r"^(watch|video|listen|photos?|podcast|quiz|live updates?:?|opinion|editorial|letters?|crossword|"
                  r"horoscope|wordle|today's (puzzle|games?))\b|\b(sponsored|deals? of the day|promo code|coupon|"
                  r"best .* to buy|shop (now|the)|on sale|\d+% off|sales?:|black friday deals|cyber monday|polymarket|sportsbook|"
                  r"promo|betting odds|is .{3,30} legal in)\b|^AP Top .* at \d|^this week on\b|asking eric|dear abby|ask amy|miss manners|carolyn hax|^(the )?(morning|evening) (briefing|rundown|newsletter)", re.I)


def fetch(url, timeout=15):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/rss+xml, application/xml, text/xml, */*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def clean(s):
    s = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    s = re.sub(r"\s+", " ", s.replace("\u00a0", " ")).strip()
    return s


def short(s, n=200):
    s = clean(s)
    s = re.sub(r"\s*(The post .* appeared first on .*|Continue reading.*|Read more.*|\[(…|\.\.\.)\])$", "", s).strip()
    if len(s) <= n: return s
    cut = s[:n - 1]
    cut = cut[:cut.rfind(" ")] if " " in cut[n // 2:] else cut
    return cut.rstrip(" ,;:-\u2014") + "\u2026"


def when(s):
    if not s: return 0
    try:
        d = email.utils.parsedate_to_datetime(s.strip())
        return int(d.timestamp())
    except Exception:
        pass
    m = re.match(r"(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?(Z|[+-]\d\d:?\d\d)?", s.strip())
    if not m: return 0
    import datetime as dt
    y, mo, d, h, mi, se, tz = m.groups()
    t = dt.datetime(int(y), int(mo), int(d), int(h), int(mi), int(se))
    off = 0
    if tz and tz != "Z":
        sg = 1 if tz[0] == "+" else -1; tz = tz[1:].replace(":", ""); off = sg * (int(tz[:2]) * 3600 + int(tz[2:]) * 60)
    return int(t.replace(tzinfo=dt.timezone.utc).timestamp()) - off


def tag(e):
    return e.tag.rsplit("}", 1)[-1].lower()


def parse_loose(raw):
    """regex fallback for feeds with broken XML (stray & or control characters)"""
    s = raw.decode("utf-8", "replace"); out = []
    for blk in re.findall(r"<item\b.*?</item>", s, re.S | re.I):
        def g(t):
            m = re.search(r"<%s\b[^>]*>(.*?)</%s>" % (t, t), blk, re.S | re.I)
            if not m: return ""
            v = m.group(1); c = re.match(r"\s*<!\[CDATA\[(.*)\]\]>\s*$", v, re.S)
            return c.group(1) if c else v
        t = clean(g("title"))
        if t: out.append({"h": t, "u": clean(g("link")), "desc": g("description"), "t": when(clean(g("pubDate")))})
    return out


def parse(raw):
    raw = re.sub(rb"^\s+", b"", raw)
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return parse_loose(raw)
    out = []
    for it in root.iter():
        if tag(it) not in ("item", "entry"): continue
        d = {}
        for c in it:
            k = tag(c)
            if k == "link":
                href = c.get("href")
                if href and (c.get("rel") in (None, "alternate")): d.setdefault("link", href)
                elif c.text and c.text.strip(): d.setdefault("link", c.text.strip())
            elif k in ("title", "description", "summary", "pubdate", "published", "updated", "date", "encoded"):
                d.setdefault(k, "".join(c.itertext()))
            elif k == "guid" and (c.text or "").startswith("http"):
                d.setdefault("guid", c.text.strip())
        t = clean(d.get("title"))
        if not t: continue
        out.append({"h": t, "u": d.get("link") or d.get("guid") or "",
                    "desc": d.get("description") or d.get("summary") or "",
                    "t": when(d.get("pubdate") or d.get("published") or d.get("date") or d.get("updated"))})
    return out


def dateline(text):
    """'INDIANAPOLIS (AP) - ...' or 'SPRINGFIELD, Ill. (AP) - ...' -> ('Springfield', 'IL')"""
    m = re.match(r"\s*([A-Z][A-Z .'\-]{2,30}?)(?:,\s*([A-Z][A-Za-z.]{1,13}(?: [A-Z][a-z.]+)?))?\s*\((?:AP|Reuters|CNN|AFP)\)", text)
    if not m: return None
    city = m.group(1).strip().title().replace("'S", "'s")
    st = m.group(2)
    if st:
        code = APST.get(st.strip())
        return (city, code) if code else None
    code = CITIES.get(city)
    return (city, code) if code else None


def place_in(text):
    for c, st in CITIES.items():
        if re.search(r"\b" + re.escape(c) + r"\b", text):
            if c == "Washington" and re.search(r"Washington (state|State)", text): return ("", "WA")
            if c in ("Washington", "Portland", "Columbus", "Austin", "Phoenix", "Charlotte"):
                continue  # too ambiguous on their own (people, teams, the capital as shorthand)
            return (c, st)
    for name, st in STATES.items():
        if name in ("Washington", "Georgia", "Indiana", "Virginia") and not re.search(r"\b" + name + r"\b(?! (Post|Commanders|Pacers|Jones))", text):
            continue
        if re.search(r"\b" + re.escape(name) + r"\b", text):
            return ("", st)
    return None


def norm(t):
    t = re.sub(r"[^a-z0-9 ]", " ", t.lower())
    stop = {"the", "a", "an", "of", "to", "in", "on", "for", "and", "at", "is", "as", "by", "with", "after", "from", "says", "say"}
    return {w for w in t.split() if w not in stop and len(w) > 1}


COMMON = {"trump", "trump's", "house", "senate", "congress", "president", "court", "state", "new", "york", "says",
          "america", "american", "americans", "democrats", "republicans", "gop", "federal", "national", "city", "county",
          "the", "a", "an", "in", "how", "why", "what", "who", "live", "update", "updates", "u.s.", "us", "nfl", "nba"}


PLACES = {x.lower() for x in list(STATES) + list(CITIES)}


def proper(h, desc):
    """names in the headline: words that its own summary also capitalizes mid-sentence (works for Title Case feeds)"""
    caps = {x.lower() for x in re.findall(r"(?<=[a-z,;] )([A-Z][a-zA-Z\u2019'.-]{2,})", desc)}
    caps = {re.sub(r"(\u2019|')s$", "", x).strip(".") for x in caps}
    words = {re.sub(r"(\u2019|')s$", "", x.lower()).strip(".") for x in re.findall(r"\b([A-Z][a-zA-Z\u2019'.-]{2,})", h)}
    return (words & caps) - COMMON


def same_story(a, b):
    if similar(a["n"], b["n"]): return True
    common = (a.get("p") or set()) & (b.get("p") or set())
    if len(common) >= 2: return True
    return any(len(w) >= 5 and w not in PLACES for w in common)


def similar(a, b):
    if not a or not b: return False
    j = len(a & b) / float(len(a | b))
    return j >= 0.5 or (len(a & b) >= 5 and j >= 0.35)


def build(quiet=False):
    now = int(time.time())
    jobs = [(s, u, k, None) for s, u, k, _ in NATIONAL] + [(s, u, "loc", p) for s, u, p in REGIONAL]
    got, ok, bad = [], [], []

    def one(j):
        s, u, k, p = j
        for attempt in range(2):
            try:
                return j, parse(fetch(u))
            except Exception as e:
                err = str(e)[:80]
                time.sleep(1.5)
        return j, err

    with cf.ThreadPoolExecutor(12) as ex:
        for j, res in ex.map(one, jobs):
            if isinstance(res, str) or not res:
                bad.append("%s %s: %s" % (j[0], j[1], res if isinstance(res, str) else "no items")); continue
            ok.append(j[0])
            for rank, it in enumerate(res[:40]):
                it.update(src=j[0], kind=j[2], home=j[3], rank=rank)
                got.append(it)
    if not quiet:
        print("feeds ok %d, failed %d" % (len(jobs) - len(bad), len(bad)))
        for b in bad: print("  failed:", b)
    # freshness: keep the last 36 h (items with no date count as fresh only if near the top of their feed)
    def fresh(it, hrs):
        if it["t"]: return now - hrs * 3600 <= it["t"] <= now + 3600
        return it["rank"] < 8
    items = [it for it in got if fresh(it, 36) and not JUNK.search(it["h"]) and len(it["h"]) >= 18]
    if len(items) < 40:
        items = [it for it in got if fresh(it, 96) and not JUNK.search(it["h"]) and len(it["h"]) >= 18]
    for it in items:
        it["sum"] = short(it["desc"])
        if it["sum"].lower().startswith(it["h"].lower()[:40]): it["sum"] = short(it["sum"][len(it["h"]):].lstrip(" .:-\u2014"))
        it["n"] = norm(it["h"]); it["p"] = proper(it["h"], it["h"] + ". " + clean(it["desc"]))
        txt = clean(it["desc"])
        loc = None
        if it["home"]:
            city, st, rg = it["home"]
            loc = dateline(txt) or (city, st)
        else:
            loc = dateline(txt) or place_in(it["h"]) or None
        if loc:
            city, st = loc
            it["loc"] = (city + ", " + st) if city else st
            it["st"] = st; it["rg"] = REGION_OF.get(st, "")
        else:
            it["loc"] = "U.S."; it["st"] = ""; it["rg"] = ""
        if it["kind"] in ("top", "nat", "loc") and WX.search(it["h"]) and not re.search(r"\b(Storm|Rain|Snow)\b(?= [A-Z])", it["h"]):
            it["wx"] = 1
    # how many different newsrooms carry the story -> the Top Stories order
    for i, a in enumerate(items):
        srcs = {a["src"]}
        for b in items:
            if b is not a and b["kind"] != "loc" and same_story(a, b): srcs.add(b["src"])
        a["cov"] = len(srcs)
    used = []

    def taken(it):
        return any(same_story(it, u) or (it["u"] and it["u"] == u["u"]) for u in used)

    def pick(pool, n, key):
        out = []
        for it in sorted(pool, key=key):
            if len(out) >= n: break
            if taken(it): continue
            used.append(it); out.append(it)
        return out

    recent = lambda it: (-(it["t"] or now - 7200), it["rank"])
    cats = []
    for cid, name, n in CATS:
        if cid == "top":
            pool = [it for it in items if it["kind"] in ("top", "nat")]
            age = lambda it: (now - it["t"]) / 3600.0 if it["t"] else 3.0
            sel = pick([it for it in pool if age(it) <= 24] or pool, n, lambda it: (-min(it["cov"], 5) + age(it) / 6.0, it["rank"]))
        elif cid == "nat":
            pool = [it for it in items if it["kind"] in ("nat", "top") and not it.get("wx")]
            sel = pick(pool, n, recent)
        elif cid == "loc":
            sel = []
            per = max(3, n // len(REGION_ORDER))
            for rg in REGION_ORDER:
                pool = [it for it in items if it["kind"] == "loc" and it["home"][2] == rg and not it.get("wx")]
                # one story per newsroom first, then fill
                first = []; seen_src = set()
                for it in sorted(pool, key=recent):
                    if it["src"] in seen_src: continue
                    seen_src.add(it["src"]); first.append(it)
                chosen = pick(first, per, recent)
                if len(chosen) < per: chosen += pick(pool, per - len(chosen), recent)
                for it in chosen: it["rgh"] = rg
                sel += chosen
        elif cid == "wx":
            pool = [it for it in items if it["kind"] == "wx" or it.get("wx")]
            sel = pick(pool, n, recent)
        else:
            pool = [it for it in items if it["kind"] == cid]
            sel = pick(pool, n, recent)
        if sel:
            cats.append({"id": cid, "name": name, "items": [{
                "h": it["h"][:180], "s": it["src"], "loc": it["loc"], "st": it["st"],
                "rg": it.get("rgh") or it["rg"], "t": it["t"] or 0, "sum": it["sum"], "u": it["u"]} for it in sel]})
    total = sum(len(c["items"]) for c in cats)
    return {"v": 1, "name": "Cable News", "updated": now,
            "note": "Headlines and short summaries from each newsroom's public RSS feed; tap/open the link for the full story.",
            "sources": sorted(set(ok)), "count": total, "cats": cats}, bad


def main():
    out = "news.json"
    if "--out" in sys.argv: out = sys.argv[sys.argv.index("--out") + 1]
    quiet = "--quiet" in sys.argv
    data, bad = build(quiet)
    if data["count"] < 20:
        print("only %d stories; keeping the old %s" % (data["count"], out)); return 2
    old = None
    try: old = json.load(open(out, encoding="utf-8"))
    except Exception: pass
    if old and old.get("cats") == data["cats"]:
        print("stories unchanged; %s left as is" % out); return 0
    s = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    tmp = out + ".tmp"
    open(tmp, "w", encoding="utf-8").write(s)
    os.replace(tmp, out)
    print("wrote %s: %d stories in %d sections, %d bytes" % (out, data["count"], len(data["cats"]), len(s)))
    for c in data["cats"]:
        print("  %-20s %d" % (c["name"], len(c["items"])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
