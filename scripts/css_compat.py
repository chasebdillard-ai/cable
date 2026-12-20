#!/usr/bin/env python3
"""Cable old-TV CSS fallbacks (2026-12-20, Chase).

Older smart-TV browsers (Samsung Tizen 2017-2021, older LG webOS, Fire TV / Android TV WebViews before Chrome 84-88)
silently ignore some newer CSS that Cable's styles use:
  - flex `gap` / `row-gap` / `column-gap`   (flex gap: Chrome 84+)      -> menus and rows bunch up
  - `inset`                                  (Chrome 87+)                -> overlays don't cover the screen
  - CSS grid                                 (Chrome 57+, `gap` on grid 66+) -> grids collapse into one column
  - `aspect-ratio`                           (Chrome 88+)                -> tiles lose their shape

This script reads the site's stylesheets and writes compat.css: the same layout expressed with old-school
properties, every rule scoped under a class on <html> that the inline feature test in index.html adds ONLY on
browsers that lack the feature. Modern browsers never match a single rule in compat.css.

  html.cx-noinset  -> inset:a b c d          becomes top/right/bottom/left
  html.cx-nofg     -> flex gap               becomes child margins (row: margin-left on every child after the first,
                                                column: margin-top, wrapping rows: right + bottom margins)
  html.cx-nogg     -> gap on a grid (Chrome 57-65) becomes grid-gap
  html.cx-nogrid   -> display:grid           becomes a wrapping flexbox with the same column count
  html.cx-noar     -> aspect-ratio:W/H       becomes height:auto + a min-height from the ratio where width is known

Run: python3 scripts/css_compat.py   (sync_lineup.py / build_data.py do not need it; re-run after editing any .css)
"""
import json
import re
import sys
from pathlib import Path

import tinycss2

ROOT = Path(__file__).resolve().parent.parent
FILES = ["app.css", "themes.css", "perks.css", "features.css", "cx.css", "a11y.css", "clite.css"]
OUT = ROOT / "compat.css"


def decls_of(rule):
    out = []
    for d in tinycss2.parse_declaration_list(rule.content, skip_comments=True, skip_whitespace=True):
        if d.type == "declaration":
            out.append((d.lower_name, tinycss2.serialize(d.value).strip(), d.important))
    return out


def split_sel(prelude):
    s = tinycss2.serialize(prelude).strip()
    parts, depth, cur = [], 0, ""
    for ch in s:
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(cur.strip()); cur = ""
        else:
            cur += ch
    if cur.strip():
        parts.append(cur.strip())
    return parts


def scope(sel, cls):
    """put .cls on the <html> element of a selector"""
    m = re.match(r"^(html|:root)((?:[.#:\[][^\s>+~]*)?)(.*)$", sel, re.S)
    if m:
        return m.group(1) + "." + cls + m.group(2) + m.group(3)
    if re.match(r"^body\b", sel):
        return "html." + cls + " " + sel
    return "html." + cls + " " + sel


def sels(parts, cls, suffix=""):
    return ",".join(scope(p, cls) + suffix for p in parts)


def four(v):
    t = v.split()
    if len(t) == 1:
        t = t * 4
    elif len(t) == 2:
        t = [t[0], t[1], t[0], t[1]]
    elif len(t) == 3:
        t = [t[0], t[1], t[2], t[1]]
    return t[:4]


def gaps(d):
    row = col = None
    for n, v, _ in d:
        if n in ("gap", "grid-gap"):
            t = v.split()
            row, col = t[0], (t[1] if len(t) > 1 else t[0])
        elif n in ("row-gap", "grid-row-gap"):
            row = v
        elif n in ("column-gap", "grid-column-gap"):
            col = v
    return row, col


def grid_cols(v):
    v = v.strip()
    m = re.match(r"^repeat\(\s*(\d+)\s*,", v)
    if m:
        return ("n", int(m.group(1)))
    m = re.match(r"^repeat\(\s*auto-(?:fill|fit)\s*,\s*minmax\(\s*([^,]+?)\s*,", v)
    if m:
        return ("min", m.group(1))
    toks = re.findall(r"minmax\([^)]*\)|[^\s]+", v)
    if toks:
        return ("n", len(toks))
    return None


# selector -> display value / flex-direction / flex-wrap seen anywhere (the layout may be set in another rule)
DISPLAY, DIRECTION, WRAP = {}, {}, {}


def collect(rules, ctx=""):
    # keyed by (media context, selector); the last declaration in source order wins, like the cascade
    for r in rules:
        if r.type == "qualified-rule":
            d = decls_of(r)
            for p in split_sel(r.prelude):
                for n, v, _ in d:
                    if n == "display":
                        DISPLAY[(ctx, p)] = v
                    elif n == "flex-direction":
                        DIRECTION[(ctx, p)] = v
                    elif n == "flex-wrap":
                        WRAP[(ctx, p)] = v
                    elif n == "flex-flow":
                        DIRECTION[(ctx, p)] = "column" if "column" in v else "row"
                        WRAP[(ctx, p)] = "wrap" if ("wrap" in v and "nowrap" not in v) else "nowrap"
        elif r.type == "at-rule" and r.lower_at_keyword in ("media", "supports") and r.content:
            collect(tinycss2.parse_rule_list(r.content, skip_comments=True, skip_whitespace=True), ctx + "@" + tinycss2.serialize(r.prelude).strip())


def look(tbl, ctx, parts, default=None):
    for p in parts:
        if (ctx, p) in tbl:
            return tbl[(ctx, p)]
    for p in parts:
        if ("", p) in tbl:
            return tbl[("", p)]
    return default


AR = []  # (selector, ratio) for compat.js


def convert(rules, stats, ctx=""):
    out = []
    for r in rules:
        if r.type == "at-rule":
            if r.lower_at_keyword in ("media", "supports") and r.content:
                inner = convert(tinycss2.parse_rule_list(r.content, skip_comments=True, skip_whitespace=True), stats, ctx + "@" + tinycss2.serialize(r.prelude).strip())
                if inner:
                    out.append("@" + r.at_keyword + " " + tinycss2.serialize(r.prelude).strip() + "{" + "".join(inner) + "}")
            continue
        if r.type != "qualified-rule":
            continue
        d = decls_of(r)
        names = {n for n, _, _ in d}
        parts = split_sel(r.prelude)
        if not parts:
            continue
        imp = lambda i: " !important" if i else ""
        # inset
        for n, v, i in d:
            if n == "inset":
                t = four(v)
                out.append(sels(parts, "cx-noinset") + "{top:%s%s;right:%s%s;bottom:%s%s;left:%s%s}" % (t[0], imp(i), t[1], imp(i), t[2], imp(i), t[3], imp(i)))
                stats["inset"] += 1
            elif n in ("inset-inline", "inset-block"):
                t = v.split(); a, b = t[0], (t[1] if len(t) > 1 else t[0])
                if n == "inset-inline":
                    out.append(sels(parts, "cx-noinset") + "{left:%s;right:%s}" % (a, b))
                else:
                    out.append(sels(parts, "cx-noinset") + "{top:%s;bottom:%s}" % (a, b))
                stats["inset"] += 1
        # display, for this rule or any other rule with the same selector
        disp = None
        for n, v, _ in d:
            if n == "display":
                disp = v
        if disp is None:
            disp = look(DISPLAY, ctx, parts)
        is_grid = bool(disp and "grid" in disp)
        is_flex = bool(disp and "flex" in disp)
        row, col = gaps(d)
        if (row or col) and not is_grid:
            # flex gap (also the default guess when the display is set somewhere we cannot see)
            dirn = next((v for n, v, _ in d if n == "flex-direction"), None) or look(DIRECTION, ctx, parts, "row")
            wrap = next((v for n, v, _ in d if n == "flex-wrap"), None) or look(WRAP, ctx, parts, "nowrap")
            for n, v, _ in d:
                if n == "flex-flow":
                    if "column" in v: dirn = "column"
                    if "wrap" in v and "nowrap" not in v: wrap = "wrap"
            if is_flex or disp is None or "inline-flex" in (disp or ""):
                if "wrap" in wrap and "nowrap" not in wrap:
                    decl = []
                    if col and col not in ("0", "0px"): decl.append("margin-right:" + col)
                    if row and row not in ("0", "0px"): decl.append("margin-bottom:" + row)
                    if decl:
                        out.append(sels(parts, "cx-nofg", ">*") + "{" + ";".join(decl) + "}")
                        stats["flexgap"] += 1
                elif "column" in dirn:
                    g = row or col
                    if g and g not in ("0", "0px"):
                        out.append(sels(parts, "cx-nofg", ">*+*") + "{margin-top:" + g + (";margin-left:0;margin-right:0" if ctx else "") + "}")
                        stats["flexgap"] += 1
                else:
                    g = col or row
                    if g and g not in ("0", "0px"):
                        side = "right" if "reverse" in dirn else "left"
                        out.append(sels(parts, "cx-nofg", ">*+*") + "{margin-" + side + ":" + g + (";margin-top:0" if ctx else "") + "}")
                        if side == "left":
                            # icon + bare text ("<svg/>Guide"): the text is no element, so give the leading icon the gap
                            ic = [">svg:first-child", ">img:first-child", ">i:first-child"]
                            out.append(",".join(sels(parts, "cx-nofg", x) for x in ic) + "{margin-right:" + g + "}")
                            out.append(",".join(sels(parts, "cx-nofg", x + "+*") for x in ic) + "{margin-left:0}")
                        stats["flexgap"] += 1
        if is_grid:
            if row or col:
                out.append(sels(parts, "cx-nogg") + "{grid-row-gap:%s;grid-column-gap:%s}" % (row or "0", col or "0"))
                stats["gridgap"] += 1
            # no grid at all: wrapping flexbox with the same column count
            tc = next((v for n, v, _ in d if n == "grid-template-columns"), None)
            gc = grid_cols(tc) if tc else None
            out.append(sels(parts, "cx-nogrid") + "{display:flex;flex-wrap:wrap}")
            cg = col or "0px"
            rg = row or "0px"
            if gc and gc[0] == "n" and gc[1] > 0:
                n = gc[1]
                w = "100%" if n == 1 else "calc(%s%% - %s)" % (round(100.0 / n, 4), cg if cg != "0" else "0px")
                out.append(sels(parts, "cx-nogrid", ">*") + "{width:%s;flex:0 0 auto;box-sizing:border-box;margin-bottom:%s}" % (w, rg))
                if n > 1 and cg not in ("0", "0px"):
                    out.append(sels(parts, "cx-nogrid", ">*") + "{margin-right:calc(%s * %d / %d)}" % (cg, n, n - 1))
                    out.append(sels(parts, "cx-nogrid", ">*:nth-child(%dn)" % n) + "{margin-right:0}")
            elif gc and gc[0] == "min":
                out.append(sels(parts, "cx-nogrid", ">*") + "{flex:1 1 %s;min-width:%s;box-sizing:border-box;margin:0 %s %s 0}" % (gc[1], gc[1], cg, rg))
            else:
                out.append(sels(parts, "cx-nogrid", ">*") + "{width:100%;margin-bottom:" + rg + "}")
            stats["grid"] += 1
        elif "grid-template-columns" in names and disp is None:
            pass
        # aspect-ratio
        for n, v, i in d:
            if n == "aspect-ratio":
                m = re.match(r"^\s*([\d.]+)\s*(?:/\s*([\d.]+))?", v)
                if m:
                    a, b = float(m.group(1)), float(m.group(2) or 1)
                    if a > 0 and b > 0:
                        wdecl = next((vv for nn, vv, _ in d if nn == "width"), None)
                        if wdecl and re.match(r"^[\d.]+(px|rem|em|vw|vh|vmin|vmax)$", wdecl):
                            out.append(sels(parts, "cx-noar") + "{height:calc(%s * %s)}" % (wdecl, round(b / a, 5)))
                        else:
                            out.append(sels(parts, "cx-noar") + "{min-height:0}")
                        stats["ar"] += 1
                        if not ctx:
                            AR.append((",".join(parts), round(a / b, 5)))
    return out


def main():
    allrules = []
    for f in FILES:
        rules = tinycss2.parse_stylesheet((ROOT / f).read_text(encoding="utf-8"), skip_comments=True, skip_whitespace=True)
        allrules.append((f, rules))
        collect(rules)
    stats = {"inset": 0, "flexgap": 0, "gridgap": 0, "grid": 0, "ar": 0}
    body = []
    for f, rules in allrules:
        conv = convert(rules, stats)
        if conv:
            body.append("/* from %s */\n" % f + "\n".join(conv))
    head = ("/* Cable old-TV fallbacks - GENERATED by scripts/css_compat.py from %s. Do not edit by hand.\n"
            "   Every rule is scoped under a class index.html puts on <html> only when the browser lacks that feature\n"
            "   (cx-noinset, cx-nofg, cx-nogg, cx-nogrid, cx-noar), so modern browsers match none of it. */\n") % ", ".join(FILES)
    OUT.write_text(head + "\n".join(body) + "\n", encoding="utf-8")
    js = ("/* Cable old-TV aspect-ratio helper - GENERATED by scripts/css_compat.py. Runs only when index.html flagged cx-noar\n"
          "   (no CSS aspect-ratio): sizes the missing side of each listed element from the side the layout gave it. Plain ES5. */\n"
          "(function(W,D){var H=D.documentElement;if(!/\\bcx-noar\\b/.test(H.className))return;var L=" + json.dumps(AR, separators=(",", ":")) + ";\n"
          "function fix(){for(var i=0;i<L.length;i++){var n;try{n=D.querySelectorAll(L[i][0])}catch(e){continue}for(var j=0;j<n.length;j++){var e=n[j],r=L[i][1],w=e.offsetWidth,h=e.offsetHeight;"
          "if(e.getAttribute('data-cxar')==='w'){if(h>0)e.style.width=Math.round(h*r)+'px';continue}if(e.getAttribute('data-cxar')==='h'){if(w>0)e.style.height=Math.round(w/r)+'px';continue}"
          "if(w>=2){e.setAttribute('data-cxar','h');e.style.height=Math.round(w/r)+'px'}else if(h>0){e.setAttribute('data-cxar','w');e.style.width=Math.round(h*r)+'px'}}}}\n"
          "var t=0;function soon(){if(t)return;t=setTimeout(function(){t=0;fix()},250)}W.addEventListener('resize',soon);W.addEventListener('load',soon);"
          "D.addEventListener('DOMContentLoaded',soon);try{new MutationObserver(soon).observe(D.documentElement,{childList:true,subtree:true})}catch(e){setInterval(fix,1500)}})(window,document);\n")
    (ROOT / "compat.js").write_text(js, encoding="utf-8")
    print("compat.css:", stats, OUT.stat().st_size, "bytes; compat.js:", len(AR), "aspect-ratio selectors")


if __name__ == "__main__":
    main()
