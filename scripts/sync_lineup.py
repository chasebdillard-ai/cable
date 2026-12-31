#!/usr/bin/env python3
"""Cable Automated Lineup Validator, M3U Generator & Cache-Hash Stamper.

Usage:
  python3 scripts/sync_lineup.py          # Validate, rebuild data/ (scripts/build_data.py), regenerate cable.m3u, stamp ?v= hashes in index.html
  python3 scripts/sync_lineup.py --check  # CI mode: fail if validation errors or out-of-sync M3U/hashes
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE_URL = "https://watch.cable-tv.workers.dev"


def md5_8(path: Path) -> str:
    return hashlib.md5(path.read_bytes()).hexdigest()[:8]


def validate_lineup() -> tuple[dict, list[str]]:
    errors: list[str] = []

    for fn in ("live.json", "catalog.json", "epg.json"):
        p = ROOT / fn
        if not p.exists():
            errors.append(f"Missing required file: {fn}")
        else:
            try:
                json.loads(p.read_text(encoding="utf-8"))
            except Exception as exc:
                errors.append(f"Invalid JSON in {fn}: {exc}")

    if errors:
        return {}, errors

    live = json.loads((ROOT / "live.json").read_text(encoding="utf-8"))
    channels = live.get("ch", [])
    logos_map = live.get("logos", {})
    if not isinstance(channels, list) or not channels:
        errors.append("live.json has empty or missing 'ch' array")
        return live, errors
    if not isinstance(logos_map, dict):
        errors.append("live.json 'logos' must be an object mapping id -> aspect ratio")

    seen_ids: set[str] = set()
    seen_nums: set[int] = set()

    for ch in channels:
        cid = ch.get("id")
        num = ch.get("n")
        name = ch.get("name")
        if not cid or num is None or not name:
            errors.append(f"Channel missing required id/n/name: {ch}")
            continue

        if cid in seen_ids:
            errors.append(f"Duplicate channel id '{cid}' (CH {num})")
        seen_ids.add(cid)

        if num in seen_nums:
            errors.append(f"Duplicate channel number {num} ('{cid}')")
        seen_nums.add(num)

        if not isinstance(ch.get("g"), list) or not ch["g"]:
            errors.append(f"CH {num} ({cid}) missing non-empty genre list 'g'")

        # Check logo exists on disk
        png = ROOT / "logos" / f"{cid}.png"
        webp = ROOT / "logos" / f"{cid}.webp"
        svg = ROOT / "logos" / f"{cid}.svg"
        if not (png.exists() or webp.exists() or svg.exists()):
            errors.append(f"CH {num} ({cid}) missing logo file in logos/")

        # Interactive web channel invariants (prevents runtime U() crash in app.js)
        if ch.get("web"):
            if not isinstance(ch.get("hls"), list):
                errors.append(f"CH {num} ({cid}) is a web channel but missing 'hls': []")
            if not isinstance(ch.get("sched"), str):
                errors.append(f"CH {num} ({cid}) is a web channel but missing 'sched': ''")
            web_target = ch["web"].split("?", 1)[0].split("#", 1)[0]
            if not web_target.startswith(("http://", "https://")):
                if not (ROOT / web_target).exists():
                    errors.append(f"CH {num} ({cid}) web target not found: {web_target}")
            if isinstance(logos_map, dict) and cid not in logos_map:
                errors.append(f"CH {num} ({cid}) missing aspect-ratio entry in live.json['logos']")

    errors.extend(check_no_youtube(live))
    return live, errors


# Owner rule (Chase, 2026-12-30): no YouTube content on ANY live channel. A YouTube id, a youtube.com /
# youtu.be / ytimg link, or an archive.org copy whose link says "youtube" fails validation (CI included),
# so automation cannot put YouTube back on a channel loop, weekly block, special or embed.
_YT_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_YT_URL = re.compile(r"youtube|youtu\.be|ytimg", re.I)


def _is_yt(src) -> bool:
    return isinstance(src, str) and bool(_YT_ID.match(src) or _YT_URL.search(src))


def check_no_youtube(live: dict) -> list[str]:
    errs: list[str] = []
    try:
        g = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8")).get("v") or []
    except Exception:
        g = []
    src = lambda i: g[i][0] if isinstance(i, int) and 0 <= i < len(g) and g[i] else i
    for ch in live.get("ch", []):
        cid, num = ch.get("id"), ch.get("n")
        if _is_yt(ch.get("web") or ""):
            errs.append(f"CH {num} ({cid}) is a YouTube embed (no YouTube on live channels)")
        bad = [i for i in (ch.get("seq") or []) if _is_yt(src(i))]
        if bad:
            errs.append(f"CH {num} ({cid}) loop has {len(bad)} YouTube item(s), e.g. catalog #{bad[0]} (no YouTube on live channels)")
        if any(_is_yt(h) for h in (ch.get("hls") or []) if isinstance(h, str)):
            errs.append(f"CH {num} ({cid}) stream list has a YouTube link")
    for w in live.get("wk", []):
        for r in w.get("rot") or []:
            n = sum(1 for i in (r.get("pool") or []) + (r.get("pad") or []) if _is_yt(src(i)))
            if n:
                errs.append(f"weekly block {w.get('id')} ({w.get('ch')}) has {n} YouTube item(s)")
    n_ov = 0
    for o in live.get("ov", []):
        hl = o.get("hls") or []
        hl = hl if isinstance(hl, list) else [hl]
        vid = o.get("vid") or ""
        if o.get("ls") or str(vid).startswith("live:") or _is_yt(o.get("web") or "") or \
                (hl and any(_is_yt(h) for h in hl)) or (not hl and not o.get("slate") and o.get("rb") is None and _is_yt(vid)):
            n_ov += 1
            if n_ov <= 5:
                errs.append(f"special '{o.get('title', '')}' on {o.get('ch')} is YouTube (no YouTube on live channels)")
    if n_ov > 5:
        errs.append(f"... {n_ov - 5} more YouTube specials")
    return errs


def build_m3u(live: dict) -> str:
    lines = [
        f'#EXTM3U url-tvg="{BASE_URL}/epg.xml" x-tvg-url="{BASE_URL}/epg.xml"'
    ]
    channels = sorted(live.get("ch", []), key=lambda c: c["n"])
    for ch in channels:
        if ch.get("web"):
            continue
        hls = ch.get("hls") or []
        if not hls:
            continue
        url = hls[0]
        if not isinstance(url, str) or not url.startswith(("http://", "https://")):
            continue
        cid = ch["id"]
        num = ch["n"]
        name = ch["name"].replace('"', "'")
        group = (ch.get("g") or ["Live"])[0]
        if ch.get("radio"):
            group = "Radio"
        logo_url = f"{BASE_URL}/logos/{cid}.png"
        lines.append(
            f'#EXTINF:-1 tvg-id="{cid}" tvg-chno="{num}" channel-number="{num}" '
            f'tvg-name="{name}" tvg-logo="{logo_url}" group-title="{group}",{name}'
        )
        lines.append(url)
    return "\n".join(lines) + "\n"


def stamp_index_hashes(html: str) -> tuple[str, list[str]]:
    """Replace ?v=<hex8> for every existing local asset referenced in index.html."""
    changes: list[str] = []
    # Matches filenames like app.js?v=7fbcd49b, live.json?v=b5e25f48, sw.js?v=189f19a0, features.css?v=391ee0f4
    pattern = re.compile(r'([A-Za-z0-9_./-]+\.(?:js|css|json))\?v=([0-9a-f]{6,12})')

    def repl(match: re.Match[str]) -> str:
        rel, old_hash = match.group(1), match.group(2)
        target = ROOT / rel
        if not target.exists():
            return match.group(0)
        new_hash = md5_8(target)
        if new_hash != old_hash:
            changes.append(f"{rel}: {old_hash} -> {new_hash}")
        return f"{rel}?v={new_hash}"

    updated = pattern.sub(repl, html)
    return updated, changes


def main() -> int:
    ap = argparse.ArgumentParser(description="Validate Cable lineup, sync cable.m3u, and stamp cache hashes.")
    ap.add_argument("--check", action="store_true", help="Check only (do not write files); exit 1 if out of sync.")
    args = ap.parse_args()

    live, errors = validate_lineup()
    if errors:
        print(f"VALIDATION FAILED ({len(errors)} error(s)):", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1

    ch_count = len(live["ch"])
    m3u_new = build_m3u(live)
    m3u_path = ROOT / "cable.m3u"
    m3u_old = m3u_path.read_text(encoding="utf-8") if m3u_path.exists() else ""
    m3u_dirty = m3u_new != m3u_old

    # split / slim startup data (data/, see scripts/DATA.md): rebuilt from live.json, catalog.json, epg.json
    import subprocess
    bd = subprocess.run([sys.executable, str(ROOT / "scripts" / "build_data.py")] + (["--check"] if args.check else []))
    if bd.returncode != 0:
        print("data/ build/check failed (scripts/build_data.py)", file=sys.stderr)
        return 1

    # 2026-12-31 launch: two pages name ?v= files: the site root (Prism, index.html) and the old app (classic/index.html)
    pages = []
    for rel in ("index.html", "classic/index.html"):
        pth = ROOT / rel
        if pth.exists():
            old = pth.read_text(encoding="utf-8")
            new, ch = stamp_index_hashes(old)
            pages.append((rel, pth, old, new, [rel + ": " + c for c in ch]))
    hash_changes = [c for p in pages for c in p[4]]
    idx_dirty = any(p[2] != p[3] for p in pages)

    if args.check:
        failed = False
        if m3u_dirty:
            print("OUT OF SYNC: cable.m3u differs from live.json (run `python3 scripts/sync_lineup.py`)", file=sys.stderr)
            failed = True
        if idx_dirty:
            print("OUT OF SYNC: index.html cache hashes stale:", file=sys.stderr)
            for c in hash_changes:
                print(f"  - {c}", file=sys.stderr)
            failed = True
        if failed:
            return 1
        print(f"OK: {ch_count} channels validated, cable.m3u and index.html hashes are 100% synced.")
        return 0

    if m3u_dirty:
        m3u_path.write_text(m3u_new, encoding="utf-8")
        print(f"Updated cable.m3u ({(len(m3u_new.splitlines()) - 1) // 2} direct streams)")
    else:
        print(f"cable.m3u already up to date ({(len(m3u_new.splitlines()) - 1) // 2} direct streams)")

    if idx_dirty:
        for rel, pth, old, new, _ in pages:
            if new != old:
                pth.write_text(new, encoding="utf-8")
        print(f"Stamped {len(hash_changes)} cache hash(es) in index.html / classic/index.html:")
        for c in hash_changes:
            print(f"  - {c}")
    else:
        print("index.html cache hashes already up to date.")

    print(f"SUCCESS: {ch_count} channels validated with 0 errors.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
