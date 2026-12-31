#!/usr/bin/env python3
"""End Cable's Wizarding Week default-look takeover (2026-12-26 .. Sat 2027-01-02 11:59 PM ET) in the repo.

The LOOK switches itself by date on every device: until END the redesign's default look is the wizarding night; from END on it
is only shown to Cable+ members who pick the "Wizarding Week" theme (themes.js id "wizarding", Roku 4.2.0 data/themes.json
"wizarding"). So this script deletes NOTHING: the <!--wiz--> blocks in index.html, wiz/ and fonts/cinzel-latin.woff2 stay,
because the member theme needs them.

What it does put back (things that cannot switch by date): the APP ICONS.
  - static icon links: index.html (favicon / icon / apple-touch-icon), tv.html, link/index.html, roku-beta/index.html
  - manifest.json icons (any + maskable + shortcut icons) and background_color
  - roku-src/manifest splash_color, roku-src/images channel poster/side icon/splash (from wiz/marble/), then rebuilds
    roku-app/cable-roku-4.2.0.zip with roku-src/tools/build.sh (needs `zip`)
  - app/cable.apk (Fire TV / Google TV / Android), tizen/cable-tizen.wgt + tizen/app/icon.png (Samsung),
    webos/cable-webos.ipk (+ app/ icons, appinfo.json, manifest.json, repo.json; LG; the Marble ipk is v1.0.3 so the
    Homebrew Channel offers it as an update over the wizarding v1.0.2) -- all from wiz/marble/
  - bumps the sw.js version so installed web apps refetch the manifest/icons.
Idempotent: exits 0 with no changes once done, or before END unless --force. --apply re-applies the wizarding icons
(the reverse of the text swaps only; binaries are not re-made by it).
Run by .github/workflows/retire-wizweek.yml. After it: python3 scripts/sync_lineup.py (restamps ?v= hashes)."""
import filecmp, re, shutil, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
END_MS = 1798952340000  # 2027-01-02 23:59 EST = 2027-01-03 04:59 UTC
MARBLE = ROOT / "wiz" / "marble"

# (file, Marble text, Wizarding text) -- every occurrence is swapped
SWAPS = [
    ("index.html", '<link rel="icon" type="image/png" href="icon-192.png?v=m1">', '<link rel="icon" type="image/png" href="wiz/icon-192.png?v=wz1">'),
    ("index.html", '<link rel="icon" href="favicon-32.png?v=m1" sizes="32x32" type="image/png">', '<link rel="icon" href="wiz/favicon-32.png?v=wz1" sizes="32x32" type="image/png">'),
    ("index.html", '<link rel="apple-touch-icon" sizes="180x180" href="icon-180.png?v=m1">', '<link rel="apple-touch-icon" sizes="180x180" href="wiz/icon-180.png?v=wz1">'),
    ("tv.html", '<link rel="apple-touch-icon" sizes="180x180" href="icon-180.png">', '<link rel="apple-touch-icon" sizes="180x180" href="wiz/icon-180.png?v=wz1">'),
    ("link/index.html", '<link rel="icon" href="../favicon-32.png" sizes="32x32" type="image/png">', '<link rel="icon" href="../wiz/favicon-32.png?v=wz1" sizes="32x32" type="image/png">'),
    ("link/index.html", '<link rel="apple-touch-icon" sizes="180x180" href="../icon-180.png">', '<link rel="apple-touch-icon" sizes="180x180" href="../wiz/icon-180.png?v=wz1">'),
    ("roku-beta/index.html", 'href="/favicon-32.png?v=m1"', 'href="/wiz/favicon-32.png?v=wz1"'),
    ("roku-beta/index.html", 'href="/icon-180.png?v=m1"', 'href="/wiz/icon-180.png?v=wz1"'),
    ("manifest.json", '"src": "icon-192.png"', '"src": "wiz/icon-192.png"'),
    ("manifest.json", '"src": "icon-512.png"', '"src": "wiz/icon-512.png"'),
    ("manifest.json", '"src": "icon-maskable-512.png"', '"src": "wiz/icon-maskable-512.png"'),
    ("manifest.json", '"background_color": "#f7f7f5"', '"background_color": "#0a0b10"'),
    ("roku-src/manifest", "splash_color=#F7F7F5", "splash_color=#0A0B10"),
]
# packaged apps / Roku images: wiz/marble/<path> is copied back over <path>
BINARIES = ["app/cable.apk", "tizen/cable-tizen.wgt", "tizen/app/icon.png",
            "webos/cable-webos.ipk", "webos/manifest.json", "webos/repo.json", "webos/app/appinfo.json",
            "webos/app/icon80.png", "webos/app/icon130.png", "webos/app/splash.png"]
ROKU_IMAGES = ["roku-src/images/" + f for f in ("icon_focus_fhd.png", "icon_focus_hd.png", "icon_focus_sd.png",
                                                 "icon_side_hd.png", "splash_fhd.jpg", "splash_hd.jpg")]


def swap(to_wiz, dry):
    n = []
    for rel, mb, wz in SWAPS:
        p = ROOT / rel
        if not p.exists():
            continue
        s = p.read_text(encoding="utf-8")
        a, b = (mb, wz) if to_wiz else (wz, mb)
        if a in s:
            n.append(rel)
            print("%s: %s -> %s" % (rel, a, b))
            if not dry:
                p.write_text(s.replace(a, b), encoding="utf-8")
    return sorted(set(n))


def restore(paths, dry):
    changed = []
    for rel in paths:
        src, dst = MARBLE / rel, ROOT / rel
        if src.exists() and (not dst.exists() or not filecmp.cmp(src, dst, shallow=False)):
            changed.append(rel)
            print("restore", rel, "from wiz/marble/")
            if not dry:
                shutil.copy2(src, dst)
    return changed


def main():
    force, dry = "--force" in sys.argv, "--dry-run" in sys.argv
    # 2026-12-31 (Chase): the app icon is now the Prism CABLE wordmark on every device (brand/icons/, Roku 5.0.2, APK, Tizen,
    # webOS). Putting the Marble icons back on Jan 3 would undo that, so this retirement is switched off. The Wizarding LOOK still
    # ends by date on its own (client-side), so nothing else needs this script.
    if (ROOT / "brand" / "icons" / "icon-512.png").exists() and "--apply" not in sys.argv:
        print("Prism icons are in place (brand/icons/); Marble icon restore is retired."); return 0
    if "--apply" in sys.argv:
        print("applied wizarding icons in", swap(True, dry)); return 0
    if time.time() * 1000 < END_MS and not force:
        print("Wizarding Week still running; nothing to do."); return 0
    n = swap(False, dry)
    bins = restore(BINARIES, dry)
    roku = restore(ROKU_IMAGES, dry)
    if not (n or bins or roku):
        print("Already retired (icons are Marble)."); return 0
    if (roku or "roku-src/manifest" in n) and not dry:
        subprocess.run(["sh", str(ROOT / "roku-src" / "tools" / "build.sh")], check=True)
    sw = ROOT / "sw.js"
    s = sw.read_text(encoding="utf-8")
    m = re.search(r'var V = "cable-plus-v(\d+)"; /\* ', s)
    if m:
        v = int(m.group(1)) + 1
        print("sw.js -> v%d" % v)
        if not dry:
            s = s.replace(m.group(0), 'var V = "cable-plus-v%d"; /* v%d (2027-01-03): Wizarding Week over: default look and app icons back to Cable Marble; Wizarding Week stays a Cable+ theme. ' % (v, v), 1)
            sw.write_text(s, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
