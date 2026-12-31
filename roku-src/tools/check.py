#!/usr/bin/env python3
"""Static checks for the Cable Roku 3.0 source (no device needed; run with `bsc` too, see build.sh):
1. every XML parses; each component's <script uri> exists; itemComponentName / child component names are defined
2. BrightScript blocks balance: if/end if, for/end for, while/end while, function/end function, sub/end sub
3. every name called as name(...) in a component's scripts is defined in that component's scope or is a builtin
4. observeField / onChange callbacks name a function in scope
5. 3.0 assets: every theme in data/themes.json has its background and all its 9-patch surfaces, every
   icon / emoji / avatar / font / logo the code asks for exists
Exit code 1 on any problem."""
import os, re, sys
import xml.etree.ElementTree as ET

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
errs = []

BUILTIN_NODES = {"Scene", "Group", "Rectangle", "Label", "Poster", "Video", "Timer", "Task", "LabelList", "MarkupList",
                 "MarkupGrid", "Font", "ContentNode", "StandardKeyboardDialog", "KeyboardDialog", "BusySpinner", "Animation",
                 "Vector2DFieldInterpolator", "FloatFieldInterpolator", "ColorFieldInterpolator", "Audio", "RowList"}
BUILTINS = set("""createobject wait type parsejson formatjson str val int fix abs sqr rnd sin cos atn tan chr asc len left right mid instr ucase lcase
string stri strtoi sleep getinterface box invalid tostr trim split join replace count push pop shift unshift delete keys exists
lookup sort readasciifile writeasciifile uptime print getglobalaa observefield unobservefield observefieldscoped unobservefieldscoped
findnode setfocus createchild appendchild removechildrenindex getchild getchildcount addfields getrosgnode getdata
setmessageport seturl setcertificatesfile initclientcertificates asyncgettostring asyncpostfromstring asynccancel
getresponsecode getfailurereason getstring retainbodyonerror enableencodings addheader setrequest setup process
fromasciistring fromhexstring tohexstring tobase64string frombase64string toasciistring getrandomuuid read write flush
fromseconds tolocaltime gethours getminutes asseconds getmilliseconds asdatestring getvalue getversion peek issamenode
getparent isscreenclosed show createscene setsendtoaddress connect close sethostname setport notifyreadable isreadable
getcountrcvbuf receivestr sendstr totalseconds mark match getmessageport cdbl cint
sortby append insertchild removechild boundingrect hasfield setfields getmessage fromiso8601string getdayofweek getmonth
doesexist getchannelclientid getdayofmonth getyear getmodeldisplayname getvideomode getrandomuuid gettostring getconnectioninfo setfocus asyncgettofile getfield
setmodecasesensitive hasfocus isinfocuschain getchildren appendchildren signalbeacon
isdev getmodel getosversion getseconds subtype""".split())

def strip_comment(line):
    out, q = [], False
    for i, ch in enumerate(line):
        if ch == '"':
            q = not q
        if ch == "'" and not q:
            break
        out.append(ch)
    s = "".join(out)
    if re.match(r"^\s*rem\b", s, re.I):
        return ""
    return s

def strip_strings(s):
    return re.sub(r'"[^"]*"', '""', s)

def check_blocks(path):
    stack = []
    defs = set()
    calls = set()
    callbacks = set()
    with open(path, encoding="utf-8") as f:
        lines = f.readlines()
    for n, raw in enumerate(lines, 1):
        full = strip_comment(raw).rstrip()
        for m in re.finditer(r'(?:observeField|observeFieldScoped)\(\s*"[^"]+"\s*,\s*"([A-Za-z_][A-Za-z0-9_]*)"', full):
            callbacks.add((m.group(1).lower(), n))
        line = strip_strings(full).strip()
        if not line:
            continue
        low = line.lower()
        m = re.match(r"^(?:function|sub)\s+([a-z_][a-z0-9_]*)\s*\(", low)
        if m:
            defs.add(m.group(1))
            stack.append(("function" if low.startswith("function") else "sub", n))
            continue
        if re.match(r"^end\s*(function|sub)\b", low):
            kind = re.match(r"^end\s*(function|sub)", low).group(1)
            if not stack or stack[-1][0] != kind:
                errs.append(f"{path}:{n}: 'end {kind}' without matching {kind} (open: {stack[-1] if stack else None})")
            else:
                stack.pop()
            continue
        for m2 in re.finditer(r"\b([a-z_][a-z0-9_]*)\s*\(", low):
            calls.add((m2.group(1), n))
        if re.match(r"^(end\s*if|endif)\b", low):
            if not stack or stack[-1][0] != "if":
                errs.append(f"{path}:{n}: 'end if' without if (open: {stack[-1] if stack else None})")
            else:
                stack.pop()
            continue
        if re.match(r"^(end\s*for|next)\b", low):
            if not stack or stack[-1][0] != "for":
                errs.append(f"{path}:{n}: 'end for' without for")
            else:
                stack.pop()
            continue
        if re.match(r"^(end\s*while|endwhile)\b", low):
            if not stack or stack[-1][0] != "while":
                errs.append(f"{path}:{n}: 'end while' without while")
            else:
                stack.pop()
            continue
        if re.match(r"^(else\s*if|elseif)\b", low) or low == "else":
            if not stack or stack[-1][0] != "if":
                errs.append(f"{path}:{n}: else outside if")
            continue
        if re.match(r"^if\b", low):
            # block if: nothing after THEN (or no THEN at all); single-line if has a statement after THEN
            m3 = re.match(r"^if\b(.*?)\bthen\b(.*)$", low)
            if m3 is None or m3.group(2).strip() == "":
                stack.append(("if", n))
            continue
        if re.match(r"^for\b", low):
            stack.append(("for", n))
            continue
        if re.match(r"^while\b", low):
            stack.append(("while", n))
            continue
    for s in stack:
        errs.append(f"{path}:{s[1]}: unclosed {s[0]}")
    assigned = set()
    for raw in lines:
        mm = re.match(r"^\s*([a-z_][a-z0-9_]*)\s*=", strip_comment(raw).lower())
        if mm:
            assigned.add(mm.group(1))
    calls = {(a, n) for a, n in calls if a not in assigned}
    return defs, calls, callbacks

def assets3():
    import json
    th = json.load(open(os.path.join(ROOT, "data", "themes.json")))
    p5 = json.load(open(os.path.join(ROOT, "data", "p5themes.json")))["t"]
    for tid in th["order"]:
        if tid not in th["t"]:
            errs.append("theme order names unknown theme " + tid)
    for tid, t in th["t"].items():
        # 5.0.3: every theme re-skins the Prism screens: a palette (data/p5themes.json) and, unless it is drawn from user
        # colours (custom), its primary-button gradients images/p5/t/<id>_pri(f).png
        if tid != "custom":
            if tid not in p5:
                errs.append("theme %s has no Prism palette in data/p5themes.json" % tid)
            elif p5[tid].get("art") == "t":
                for suf in ("_pri.png", "_prif.png"):
                    if not os.path.isfile(os.path.join(ROOT, "images", "p5", "t", tid + suf)):
                        errs.append("missing images/p5/t/%s%s" % (tid, suf))
        if t.get("gen"):
            # generated looks (Prism, Porcelain): no background picture, no captured 9-patches
            continue
        if not os.path.isfile(os.path.join(ROOT, "images", "bg", "bg_%s.jpg" % tid)):
            errs.append("missing images/bg/bg_%s.jpg" % tid)
        for nm in t["np"]:
            if not os.path.isfile(os.path.join(ROOT, "images", "np", "%s_%s.9.png" % (tid, nm))):
                errs.append("missing 9-patch %s_%s" % (tid, nm))
        for fam in (t["fb"], t["fh"]):
            if not any(f.startswith(fam + "-") for f in os.listdir(os.path.join(ROOT, "fonts"))):
                errs.append("theme %s font %s missing" % (tid, fam))
    for sh in ["r0", "r6", "r12", "r15", "r22", "pill", "pill32"]:
        for f in ("", "f"):
            if not os.path.isfile(os.path.join(ROOT, "images", "np", "g_%s%s.9.png" % (sh, f))):
                errs.append("missing generic 9-patch g_%s%s" % (sh, f))
    for i in range(20):
        if not os.path.isfile(os.path.join(ROOT, "images", "emoji", "av%d.png" % i)):
            errs.append("missing avatar av%d" % i)
    src = ""
    for d, _, fs in os.walk(os.path.join(ROOT, "components")):
        for fn in fs:
            if fn.endswith(".brs"):
                src += open(os.path.join(d, fn), encoding="utf-8").read()
    for m in re.finditer(r'mkIcon\([^,]+,\s*"([a-z0-9]+)",', src):
        if not os.path.isfile(os.path.join(ROOT, "images", "icons", m.group(1) + ".png")):
            errs.append("missing icon " + m.group(1))
    for m in re.finditer(r'mkEmoji\([^,]+,\s*"([a-z0-9]+)",', src):
        if not os.path.isfile(os.path.join(ROOT, "images", "emoji", m.group(1) + ".png")):
            errs.append("missing emoji " + m.group(1))
    for m in re.finditer(r'\["(palette|tv|popcorn|rewind|nerd|gift|party|pause|star2|calendar|bell|lock)", "', src):
        if not os.path.isfile(os.path.join(ROOT, "images", "emoji", m.group(1) + ".png")):
            errs.append("missing emoji " + m.group(1))
    for m in re.finditer(r'\["([a-z]+)", "[^"]+"\]', src):
        nm = m.group(1)
        if nm in ("home", "guide", "list", "last", "info", "restart", "mine", "rec", "od", "cc", "pip", "headphone", "mic", "ambi", "mixer", "game", "moon", "zoom", "cloud", "ticker", "mv", "play", "set", "phone", "live"):
            if not os.path.isfile(os.path.join(ROOT, "images", "icons", nm + ".png")):
                errs.append("missing remote icon " + nm)
    # every literal pkg:/images/... file the code names exists (5.0.3 dropped the old theme logos)
    for m in re.finditer(r'"pkg:/(images/[A-Za-z0-9_./-]+\.(?:png|jpg))"', src):
        if not os.path.isfile(os.path.join(ROOT, m.group(1))):
            errs.append("missing " + m.group(1))
    for f in ["w_ring.9.png", "w_corners.9.png", "w_badge.9.png", "w_scrim_hero.png", "w_scrim_b.png", "w_card_p.jpg", "w_card_w.jpg", "w_pill.png", "w_pill_f.png"] + ["w_n%d.png" % i for i in range(1, 11)]:
        if not os.path.isfile(os.path.join(ROOT, "images", "p5", f)):
            errs.append("missing images/p5/" + f)
    m = re.search(r"m\.fontW = \{([^}]*)\}", src)
    if m:
        for fam, ws in re.findall(r"(\w+): \[([^\]]*)\]", m.group(1)):
            for w in ws.split(","):
                f = "%s-%s.ttf" % (fam, w.strip())
                if not os.path.isfile(os.path.join(ROOT, "fonts", f)):
                    errs.append("missing font " + f)

def main():
    comps = {}
    xmls = []
    for d, _, fs in os.walk(os.path.join(ROOT, "components")):
        for fn in fs:
            if fn.endswith(".xml"):
                xmls.append(os.path.join(d, fn))
    info = {}
    for x in sorted(xmls):
        try:
            tree = ET.parse(x)
        except ET.ParseError as e:
            errs.append(f"{x}: XML parse error: {e}")
            continue
        r = tree.getroot()
        name = r.get("name")
        comps[name] = r
        scripts = []
        for s in r.findall("script"):
            uri = s.get("uri", "")
            p = os.path.join(ROOT, uri.replace("pkg:/", ""))
            if not os.path.isfile(p):
                errs.append(f"{x}: script uri missing: {uri}")
            else:
                scripts.append(p)
        info[name] = (x, r, scripts)
    allbrs = set()
    for name, (x, r, scripts) in info.items():
        defs, calls, cbs = set(), set(), set()
        for p in scripts:
            allbrs.add(p)
            d, c, cb = check_blocks(p)
            defs |= d
            calls |= {(a, p, n) for a, n in c}
            cbs |= {(a, p, n) for a, n in cb}
        # interface onChange callbacks
        for fld in r.iter("field"):
            oc = fld.get("onChange")
            if oc and oc.lower() not in defs:
                errs.append(f"{x}: onChange '{oc}' not defined in component scripts")
        for a, p, n in calls:
            if a not in defs and a not in BUILTINS and a not in {"if", "and", "or", "not", "for", "while", "return", "then", "to", "step", "each", "in", "function", "sub", "print"}:
                errs.append(f"{p}:{n}: call to undefined '{a}'")
        for a, p, n in cbs:
            if a not in defs:
                errs.append(f"{p}:{n}: callback '{a}' not defined in component {name}")
        ext = r.get("extends")
        if ext not in BUILTIN_NODES and ext not in info:
            errs.append(f"{x}: extends unknown '{ext}'")
        for el in r.iter():
            icn = el.get("itemComponentName")
            if icn and icn not in info:
                errs.append(f"{x}: itemComponentName '{icn}' not defined")
        ch = r.find("children")
        if ch is not None:
            for el in ch.iter():
                if el is ch:
                    continue
                if el.tag not in BUILTIN_NODES and el.tag not in info:
                    errs.append(f"{x}: unknown child node <{el.tag}>")
    # a bare value-returning helper call as a whole statement does nothing (3.0 shipped `cbTrue(m.vlayer.visible)`
    # where `m.vlayer.visible = true` was meant, which hid the video for good): flag them
    for d, _, fs in os.walk(ROOT):
        for fn in fs:
            if fn.endswith(".brs"):
                p2 = os.path.join(d, fn)
                for n, line in enumerate(open(p2, encoding="utf-8"), 1):
                    if re.match(r"^\s*(cbTrue|cbNum|cbStr|cbAlpha|cbInList)\(", line):
                        errs.append(f"{p2}:{n}: bare '{line.strip()}' statement has no effect (meant an assignment?)")
    # source/*.brs
    for d, _, fs in os.walk(os.path.join(ROOT, "source")):
        for fn in fs:
            if fn.endswith(".brs"):
                check_blocks(os.path.join(d, fn))
    # CreateObject("roSGNode", "X") names
    for d, _, fs in os.walk(ROOT):
        for fn in fs:
            if fn.endswith(".brs"):
                txt = open(os.path.join(d, fn), encoding="utf-8").read()
                for m in re.finditer(r'CreateObject\("roSGNode",\s*"([A-Za-z]+)"\)', txt):
                    if m.group(1) not in BUILTIN_NODES and m.group(1) not in info:
                        errs.append(f"{fn}: CreateObject roSGNode '{m.group(1)}' not defined")
    for p in [os.path.join(ROOT, "manifest")]:
        if not os.path.isfile(p):
            errs.append("manifest missing")
    # manifest image paths
    for line in open(os.path.join(ROOT, "manifest")):
        if "pkg:/" in line:
            pth = line.split("=", 1)[1].strip().replace("pkg:/", "")
            if not os.path.isfile(os.path.join(ROOT, pth)):
                errs.append(f"manifest: missing {pth}")
    # pkg:/ references in xml/brs
    for d, _, fs in os.walk(os.path.join(ROOT, "components")):
        for fn in fs:
            txt = open(os.path.join(d, fn), encoding="utf-8").read()
            for m in re.finditer(r'pkg:/([A-Za-z0-9_./-]+\.(?:png|jpg|ttf|brs))', txt):
                if not os.path.isfile(os.path.join(ROOT, m.group(1))):
                    errs.append(f"{fn}: missing pkg:/{m.group(1)}")
    assets3()
    if errs:
        print("\n".join(sorted(set(errs))))
        print(f"FAIL: {len(set(errs))} problem(s)")
        sys.exit(1)
    print(f"OK: {len(info)} components, {len(allbrs)} component scripts, blocks balanced, script uris present, calls resolved")

if __name__ == "__main__":
    main()
