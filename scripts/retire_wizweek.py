#!/usr/bin/env python3
"""Retire Cable's Wizarding Week default look (2026-12-26 .. Sat 2027-01-02 11:59 PM ET).
The look already switches itself off at END on every device (index.html boot snippet + wiz/wiz.js + holiday.js compare the
clock to 1798952340000). This cleans the repo up afterwards: removes the <!--wiz-->...<!--/wiz--> blocks from index.html,
deletes wiz/ and fonts/cinzel-latin.woff2, and bumps the service worker version. beta/intro.js keeps its dormant wand
branch (it only runs when index.html sets window.__wiz, which is gone after this). Idempotent: exits 0 with no changes
once retired, or before END unless --force.
Run by .github/workflows/retire-wizweek.yml. After it: python3 scripts/sync_lineup.py (restamps ?v= hashes)."""
import re, shutil, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
END_MS = 1798952340000  # 2027-01-02 23:59 EST = 2027-01-03 04:59 UTC


def main():
    force = "--force" in sys.argv
    if time.time() * 1000 < END_MS and not force:
        print("Wizarding Week still running; nothing to do."); return 0
    idx = ROOT / "index.html"
    html = idx.read_text(encoding="utf-8")
    new = re.sub(r"<!--wiz-->.*?<!--/wiz-->\n?", "", html, flags=re.S)
    changed = new != html
    if changed:
        idx.write_text(new, encoding="utf-8"); print("index.html: removed wiz blocks")
    for p in (ROOT / "wiz", ROOT / "fonts" / "cinzel-latin.woff2"):
        if p.is_dir():
            shutil.rmtree(p); changed = True; print("deleted", p.relative_to(ROOT))
        elif p.exists():
            p.unlink(); changed = True; print("deleted", p.relative_to(ROOT))
    if not changed:
        print("Already retired."); return 0
    sw = ROOT / "sw.js"
    s = sw.read_text(encoding="utf-8")
    m = re.search(r'var V = "cable-plus-v(\d+)"; /\* ', s)
    if m:
        n = int(m.group(1)) + 1
        s = s.replace(m.group(0), 'var V = "cable-plus-v%d"; /* v%d (2027-01-03): Wizarding Week retired, default look back to Cable Marble. ' % (n, n), 1)
        sw.write_text(s, encoding="utf-8"); print("sw.js -> v%d" % n)
    return 0


if __name__ == "__main__":
    sys.exit(main())
