#!/usr/bin/env python3
"""Cable 5.0.3: brs bundle for the theme tests (tools/test_themes.sh): the REAL theme functions from the channel source
+ tools/test/test_themes.brs. Usage: bundle_themes.py OUT.brs"""
import os, re, sys
ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))


def funcs(path):
    src = open(os.path.join(ROOT, path), encoding="utf-8").read().split("\n")
    out, cur, name, kind = {}, [], None, None
    for line in src:
        m = re.match(r"^(sub|function)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(", line, re.I)
        if name is None and m:
            name, kind, cur = m.group(2), m.group(1).lower(), [line]
            continue
        if name is not None:
            cur.append(line)
            if re.match(r"^end\s+" + kind + r"\b", line.strip(), re.I):
                out[name] = "\n".join(cur)
                name = None
    return out

TAKE = {
    "components/UI.brs": ["uiInit", "themeSet", "themePrism", "themePorcelain", "themeGen5", "themeWizard", "wizHouse", "p5ThemeSet",
                          "p5PalCustom", "p5Lum", "fontFile", "logoUri", "tc", "isPorc"],
    "components/Store.brs": ["custGet", "themeCustomize"],
    "components/Util.brs": ["cbTrue", "cbNum", "cbStr"],
    "components/Util3.brs": ["cbCol", "cbMix", "cbHex2", "cbAlpha"],
    "components/P5Item.brs": ["p5ItemTheme", "p5Dim"],
    "components/Perks.brs": ["themeCurId"],
}
parts = []
for path, names in TAKE.items():
    fs = funcs(path)
    for n in names:
        if n not in fs:
            sys.exit("bundle_themes: %s not found in %s" % (n, path))
        parts.append("' ---- from %s ----\n%s\n" % (path, fs[n]))
parts.append(open(os.path.join(ROOT, "tools/test/test_themes.brs"), encoding="utf-8").read())
open(sys.argv[1], "w").write("\n".join(parts))
