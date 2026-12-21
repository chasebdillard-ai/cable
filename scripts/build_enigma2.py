#!/usr/bin/env python3
"""Cable for Enigma2 set-top boxes (VU+, Dreambox, Zgemma, Octagon, GigaBlue ...), 2026-12-21, Chase.

Writes enigma2/:
  userbouquet.cable.tv   - "Cable" bouquet with every live HLS channel from cable.m3u, in channel-number order,
                           as stream services (4097 = GStreamer player; install.sh can switch to 5001/exteplayer3)
  cable.channels.xml     - EPGImport channel map (xmltv id -> service reference)
  cable.sources.xml      - EPGImport source: Cable's epg.xml (refreshed every 6 h by xmltv.yml)
install.sh (hand written, in enigma2/) downloads these onto the box. Re-run by .github/workflows/xmltv.yml.
"""
import re
from pathlib import Path
from urllib.parse import quote
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://chasebdillard-ai.github.io/cable"


def main():
    txt = (ROOT / "cable.m3u").read_text(encoding="utf-8")
    chs = []
    for m in re.finditer(r'#EXTINF:-1 ([^\n]*?),([^\n]*)\n(\S+)', txt):
        a = dict(re.findall(r'([\w-]+)="([^"]*)"', m.group(1)))
        no = int(a.get("tvg-chno") or 0) if (a.get("tvg-chno") or "").isdigit() else 99999
        chs.append((no, a.get("tvg-id"), m.group(2).strip(), m.group(3), a.get("group-title", "")))
    chs.sort(key=lambda c: (c[0], c[2].lower()))
    out = ["#NAME Cable"]
    cmap = ['<?xml version="1.0" encoding="utf-8"?>', "<channels>"]
    for i, (no, cid, name, url, grp) in enumerate(chs):
        sid = format(0xC000 + i, "X")
        u = quote(url, safe="/?=&.-_~!*'()[];@+$,%").replace(":", "%3a")
        ref = f"4097:0:1:{sid}:0:0:0:0:0:0:"
        label = f"{no} {name}" if no != 99999 else name
        out.append(f"#SERVICE {ref}{u}:{label}")
        out.append(f"#DESCRIPTION {label}")
        cmap.append(f'  <channel id="{escape(cid)}">{ref}http%3a//example.m3u8</channel>'.replace("http%3a//example.m3u8", u))
        cmap.append(f'  <channel id="{escape(cid)}">{ref}</channel>')
    cmap.append("</channels>")
    d = ROOT / "enigma2"; d.mkdir(exist_ok=True)
    (d / "userbouquet.cable.tv").write_text("\n".join(out) + "\n", encoding="utf-8")
    (d / "cable.channels.xml").write_text("\n".join(cmap) + "\n", encoding="utf-8")
    (d / "cable.sources.xml").write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<sources>
  <sourcecat sourcecatname="Cable">
    <source type="gen_xmltv" nocheck="1" channels="{BASE}/enigma2/cable.channels.xml">
      <description>Cable TV guide</description>
      <url>{BASE}/epg.xml</url>
    </source>
  </sourcecat>
</sources>
''', encoding="utf-8")
    print(f"enigma2: {len(chs)} channels")


if __name__ == "__main__":
    main()
