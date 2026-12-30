#!/usr/bin/env python3
"""Fresh XMLTV guide for Cable's live (HLS) channels -> epg.xml (2026-12-21, Chase).

Used by cable.m3u (url-tvg) and the Enigma2 bouquet's EPGImport source. Run every 6 hours by
.github/workflows/xmltv.yml. Sources (the same public guides the web app reads live):
  - Xumo Play guide  (valencia-app-mds.xumo.com, 6-hour blocks, now .. +48 h)
  - LG Channels guide (api.lgchannels.com schedulelist, base64 + deflate JSON)
Channels with no guide source get 2-hour placeholder blocks with the channel's own description (data/epg-meta.json fb),
so every channel shows something on a set-top box. Channel ids/numbers/logos come from cable.m3u.
"""
import base64, json, re, time, urllib.request, zlib
from datetime import datetime, timezone
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr

ROOT = Path(__file__).resolve().parent.parent
UA = {"User-Agent": "Mozilla/5.0 (CableGuide)"}


def get(url, headers=None, timeout=30):
    h = dict(UA); h.update(headers or {})
    return urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout).read()


def ts(s):
    s = str(s).replace("Z", "+0000")
    s = re.sub(r"([+-]\d\d):(\d\d)$", r"\1\2", s)
    for f in ("%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%S.%f%z", "%Y%m%dT%H%M%S%z"):
        try:
            return int(datetime.strptime(s, f).timestamp())
        except ValueError:
            pass
    return None


def channels():
    out = []
    txt = (ROOT / "cable.m3u").read_text(encoding="utf-8")
    for m in re.finditer(r'#EXTINF:-1 ([^\n]*?),([^\n]*)\n(\S+)', txt):
        a = dict(re.findall(r'([\w-]+)="([^"]*)"', m.group(1)))
        out.append({"id": a.get("tvg-id"), "name": m.group(2).strip(), "no": a.get("tvg-chno", ""), "logo": a.get("tvg-logo", ""), "url": m.group(3)})
    return out


def xumo(live, now, P):
    groups = {}
    for cid, v in live.items():
        if v[0] == "xumo":
            groups.setdefault(int(v[2] or 0), {})[str(v[1])] = cid
    for t0 in range(now - now % 21600, now + 48 * 3600, 21600):
        d = datetime.fromtimestamp(t0, timezone.utc)
        for off, ids in groups.items():
            url = (f"https://valencia-app-mds.xumo.com/v2/epg/10006/{d:%Y%m%d}/{d.hour // 6}.json?limit=50&offset={off}"
                   "&f=asset.title&f=asset.episodeTitle&f=asset.descriptions")
            try:
                j = json.loads(get(url))
            except Exception as e:
                print("xumo", url, e); continue
            assets = j.get("assets") or {}
            for ch in j.get("channels") or []:
                cid = ids.get(str(ch.get("channelId")))
                if not cid:
                    continue
                for s in ch.get("schedule") or []:
                    a = assets.get(s.get("assetId")) or {}
                    if not a.get("title"):
                        continue
                    ds = a.get("descriptions") or {}
                    P.setdefault(cid, []).append((ts(s["start"]), ts(s["end"]), a["title"], a.get("episodeTitle") or "",
                                                  str(ds.get("medium") or ds.get("small") or ds.get("tiny") or "")[:400]))


def lg(live, P):
    names = {str(v[1]).strip(): cid for cid, v in live.items() if v[0] == "lg"}
    if not names:
        return
    try:
        raw = get("https://api.lgchannels.com/api/v1.0/schedulelist", {"X-Device-Country": "US", "X-Device-Language": "en"})
        b = base64.b64decode(raw.strip())
        try:
            j = json.loads(zlib.decompress(b))
        except zlib.error:
            j = json.loads(zlib.decompress(b, -15))
    except Exception as e:
        print("lg", e); return
    for cat in j.get("categories") or []:
        for ch in cat.get("channels") or []:
            cid = names.get(str(ch.get("channelName") or "").strip())
            if not cid:
                continue
            for p in ch.get("programs") or []:
                P.setdefault(cid, []).append((ts(p.get("startDateTime")), ts(p.get("endDateTime")), p.get("programTitle") or "", "",
                                              str(p.get("description") or "")[:400]))


def main():
    meta = json.loads((ROOT / "data" / "epg-meta.json").read_text())
    live, fb = meta.get("live", {}), meta.get("fb", {})
    now = int(time.time())
    P = {}
    xumo(live, now, P)
    lg(live, P)
    # static listings in epg.json (e.g. the network feeds scripts/update_live_epg.py refreshes), where still current
    try:
        for cid, c in json.loads((ROOT / "epg.json").read_text(encoding="utf-8")).get("ch", {}).items():
            cur = [tuple(x[:5]) for x in c.get("p") or [] if len(x) >= 5 and x[1] > now]
            if cur and cid not in P:
                P[cid] = cur
    except Exception as e:
        print("epg.json", e)
    chs = channels()
    fmt = lambda t: datetime.fromtimestamp(t, timezone.utc).strftime("%Y%m%d%H%M%S +0000")
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<tv generator-info-name="Cable" generator-info-url="https://watch.cable-tv.workers.dev/">']
    for c in chs:
        out.append(f'  <channel id={quoteattr(c["id"])}><display-name>{escape(c["name"])}</display-name>'
                   f'<display-name>{escape(c["no"])}</display-name><icon src={quoteattr(c["logo"])} /></channel>')
    real = 0
    for c in chs:
        L = sorted({(a, b, t, s, d) for a, b, t, s, d in P.get(c["id"], []) if a and b and b > now - 3600 and b > a})
        if L:
            real += 1
        else:
            t, sub = (fb.get(c["id"]) or [c["name"], ""])[:2]
            sub = re.sub(r"^Live:\s*", "", sub or "")
            start = now - now % 7200 - 7200
            L = [(x, x + 7200, t or c["name"], "", sub) for x in range(start, now + 48 * 3600, 7200)]
        last = 0
        for a, b, t, s, d in L:
            if a < last:
                continue
            last = b
            out.append(f'  <programme start="{fmt(a)}" stop="{fmt(b)}" channel={quoteattr(c["id"])}><title lang="en">{escape(t)}</title>'
                       + (f'<sub-title lang="en">{escape(s)}</sub-title>' if s else "")
                       + (f'<desc lang="en">{escape(d)}</desc>' if d else "") + "</programme>")
    out.append("</tv>")
    (ROOT / "epg.xml").write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"epg.xml: {len(chs)} channels, {real} with a real guide, {sum(len(v) for v in P.values())} listings fetched")


if __name__ == "__main__":
    main()
