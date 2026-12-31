#!/usr/bin/env python3
"""Cable 5.0.2: build the brs bundle for the selection / focus-routing tests (tools/test_route.sh).
Copies the REAL functions named below out of the channel source (so the tests exercise the shipped code, not a copy),
then the test file (mocks for screens, players and drawing + the simulated remote). Usage: bundle_route.py OUT.brs"""
import re, sys, os
ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
TAKE = {
    "components/Prism.brs": ["p5Top", "p5WantList", "p5DialogOpen", "p5FocusSync", "p5Mark", "p5NodeAt", "p5Key",
                             "p5HeroKey", "p5HeroDo", "onP5SelectRun", "onP5FocusRun", "p5FocusedAct", "p5Act", "p5ShowK",
                             "p5Zone", "p5Back", "p5RailsY", "p5HeroListY"],
    "components/Nav.brs": ["navItems", "navFocus", "navKey"],
    "components/MainScene.brs": ["mapKey", "onKeyRun"],
    "components/P5Look.brs": ["p5Look"],
}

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

parts = []
for path, names in TAKE.items():
    fs = funcs(path)
    for n in names:
        if n not in fs:
            sys.exit("bundle_route: %s not found in %s" % (n, path))
        parts.append("' ---- from %s ----\n%s\n" % (path, fs[n]))
parts.append(open(os.path.join(ROOT, "tools/test/test_route.brs"), encoding="utf-8").read())
open(sys.argv[1], "w").write("\n".join(parts))
