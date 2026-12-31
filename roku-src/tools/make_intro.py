#!/usr/bin/env python3
"""Cable 5.0.1 Prism ident ("Cable is Able"): pre-rendered layers for the Roku intro, the Prism wordmark PNGs, the splash
screens, the generated SceneGraph timeline (components/IntroIdent.brs) and a preview render (MP4) of the same timeline.

The Roku plays the ident with native Animation / Interpolator nodes on these few layers (no per-frame BrightScript).
The timeline below is the single source: it is written into IntroIdent.brs AND used to render the preview video, so the
preview shows exactly what the Roku plays.

Run from roku-src/:  python3 tools/make_intro.py [--video out.mp4]   (Pillow, cairosvg, ffmpeg for the video)
Source: the Prism lockup (preview/brand/logos/3/logo.svg geometry: white C B L E + the ember->magenta->violet A)."""
import os, sys, json, subprocess, tempfile, math
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops
import cairosvg

R = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
OUT = os.path.join(R, "images", "intro5")
os.makedirs(OUT, exist_ok=True)
BG = (11, 9, 18)
INTER = {w: os.path.join(R, "fonts", "inter-%d.ttf" % w) for w in (400, 600, 700)}
TAGLINE = "Cable is Able"

# lockup geometry (svg units), from the Prism logo
WHITE = open(os.path.join(R, "..", "preview", "brand", "logos", "3", "logo.svg")).read()
import re
paths = re.findall(r'<path d="([^"]+)"', WHITE)
D_WHITE, D_A = paths[0], paths[1]
X0, Y0, X1, Y1 = 6.8, -142.8, 719.0, 2.8          # content bbox of the whole lockup
CW = X1 - X0
CH = Y1 - Y0
# letter columns (svg x ranges; the letters never overlap horizontally)
COLS = {"C": (0, 150), "B": (316, 462), "L": (474, 592), "E": (600, 725)}
A_BOX = (144.8, -140.0, 307.6, 0.0)

LOCK_W = 900.0                         # lockup width in the ident (FHD px)
S = LOCK_W / CW
LOCK_H = CH * S
LOCK_X = (1920 - LOCK_W) / 2           # where the lockup ends (= splash layout)
TAG_GAP = 44
TAG_SIZE = 46
LOCK_Y = round((1080 - (LOCK_H + TAG_GAP + TAG_SIZE * 1.3)) / 2)
PICK = (768.0, 218.0, 384.0)           # the Who's watching? logo: x, y, width (Intro.brs introLogoBox)
GRAD = [(0, "#FF8A3D"), (0.45, "#FF2E7E"), (1, "#7B4DFF")]


def svg(d_white=None, d_a=None, scale=S, white="#FFFFFF", a_fill="url(#g)", pad=0):
    w = int(math.ceil(CW * scale)) + 2 * pad
    h = int(math.ceil(CH * scale)) + 2 * pad
    stops = "".join('<stop offset="%s" stop-color="%s"/>' % s for s in GRAD)
    body = ""
    if d_white:
        body += '<path d="%s" fill="%s"/>' % (d_white, white)
    if d_a:
        body += '<path d="%s" fill="%s"/>' % (d_a, a_fill)
    doc = ('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="%f %f %f %f">'
           '<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="144.8" y1="0" x2="307.6" y2="-140">%s</linearGradient>'
           '<linearGradient id="g2" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="719" y2="0">%s</linearGradient></defs>'
           '<g>%s</g></svg>') % (w, h, X0 - pad / scale, Y0 - pad / scale, w / scale, h / scale, stops, stops, body)
    fd, tmp = tempfile.mkstemp(suffix=".png")
    os.close(fd)
    cairosvg.svg2png(bytestring=doc.encode(), write_to=tmp, output_width=w, output_height=h)
    im = Image.open(tmp).convert("RGBA")
    os.remove(tmp)
    return im


def crop_cols(im, x0, x1, pad=0):
    """columns of a full-lockup render (svg x range) -> (image, local offset in lockup px)"""
    a = int(max(0, (x0 - X0) * S + pad))
    b = int(min(im.size[0], (x1 - X0) * S + pad + 1))
    c = im.crop((a, 0, b, im.size[1]))
    bb = c.getbbox()
    c = c.crop(bb)
    return c, (a + bb[0] - pad, bb[1] - pad)


def tagline_img(size=TAG_SIZE, col=(207, 200, 222)):
    f = ImageFont.truetype(INTER[600], size * 2)
    track = int(size * 2 * 0.06)
    ws = [f.getlength(ch) for ch in TAGLINE]
    w = int(sum(ws) + track * (len(TAGLINE) - 1)) + 8
    h = int(size * 2 * 1.3)
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    x = 4
    for ch, cw in zip(TAGLINE, ws):
        d.text((x, int(size * 0.12)), ch, font=f, fill=col + (255,))
        x += cw + track
    im = im.crop(im.getbbox())
    return im.resize((im.size[0] // 2, im.size[1] // 2), Image.LANCZOS)


def save(im, name):
    im.save(os.path.join(OUT, name), optimize=True)
    return im.size


def build_layers():
    L = {}
    white = svg(D_WHITE, None)
    agrad = svg(None, D_A)
    # letters
    for k, (x0, x1) in COLS.items():
        im, off = crop_cols(white, x0, x1)
        L[k] = {"f": "l_%s.png" % k, "x": off[0], "y": off[1], "w": im.size[0], "h": im.size[1]}
        save(im, L[k]["f"])
    im = agrad.crop(agrad.getbbox())
    bb = agrad.getbbox()
    L["A"] = {"f": "l_A.png", "x": bb[0], "y": bb[1], "w": im.size[0], "h": im.size[1]}
    save(im, "l_A.png")
    # A glow: the gradient A blurred, 70 px pad
    P = 70
    ag = svg(None, D_A, pad=P)
    glow = ag.filter(ImageFilter.GaussianBlur(26))
    glow = Image.alpha_composite(glow, ag.filter(ImageFilter.GaussianBlur(9)))
    a = glow.split()[3].point(lambda v: min(255, int(v * 1.9)))
    glow.putalpha(a)
    gb = glow.getbbox()
    gim = glow.crop(gb)
    L["Ag"] = {"f": "l_Aglow.png", "x": gb[0] - P, "y": gb[1] - P, "w": gim.size[0], "h": gim.size[1]}
    save(gim, "l_Aglow.png")
    # ABLE glow: A + B + L + E in the prism gradient (left->right), blurred, sits behind the letters
    d_able = D_WHITE  # the white path holds C B L E; C is cut away below
    ab = svg(d_able, D_A, white="url(#g2)", a_fill="url(#g2)", pad=P)
    cut = int((316 - X0) * S + P) - 160  # keep from just left of the A
    cut = int((144.8 - X0) * S + P) - 30
    ab = ab.crop((cut, 0, ab.size[0], ab.size[1]))
    abg = ab.filter(ImageFilter.GaussianBlur(22))
    abg = Image.alpha_composite(abg, ab.filter(ImageFilter.GaussianBlur(8)))
    abg.putalpha(abg.split()[3].point(lambda v: min(255, int(v * 1.6))))
    bb = abg.getbbox()
    abi = abg.crop(bb)
    L["ABg"] = {"f": "l_ableglow.png", "x": cut + bb[0] - P, "y": bb[1] - P, "w": abi.size[0], "h": abi.size[1]}
    save(abi, "l_ableglow.png")
    # glint layer: the whole lockup in white
    hi = svg(D_WHITE, D_A, a_fill="#FFFFFF")
    bb = hi.getbbox()
    L["hi"] = {"f": "l_hi.png", "x": bb[0], "y": bb[1], "w": bb[2] - bb[0], "h": bb[3] - bb[1]}
    save(hi.crop(bb), "l_hi.png")
    # light sweep: a soft, slightly slanted band of light (drawn small, shown large)
    sw = Image.new("L", (300, 540), 0)
    sd = ImageDraw.Draw(sw)
    sd.polygon([(110, 0), (190, 0), (150, 540), (70, 540)], fill=255)
    sw = sw.filter(ImageFilter.GaussianBlur(34))
    sw = sw.point(lambda v: int(v * 0.6))
    swi = Image.new("RGBA", sw.size, (255, 236, 244, 0))
    swi.putalpha(sw)
    L["sweep"] = {"f": "sweep.png", "w": 600, "h": 1080}
    save(swi, "sweep.png")
    # tagline
    t = tagline_img()
    L["tag"] = {"f": "tagline.png", "w": t.size[0], "h": t.size[1]}
    save(t, "tagline.png")
    return L, white, agrad


def build_logos(white, agrad):
    """the Prism wordmark (white C B L E + gradient A), tight-cropped: nav size (exact), picker size, splash/about"""
    full = Image.alpha_composite(white, agrad)
    full = full.crop(full.getbbox())
    lg = os.path.join(R, "images", "logo")
    for name, w in (("cable-logo-prism.png", 480), ("cable-logo-prism-nav.png", 170)):
        h = round(full.size[1] * w / full.size[0])
        big = svg(D_WHITE, D_A, scale=w / CW * 4)
        big = big.crop(big.getbbox()).resize((w, h), Image.LANCZOS)
        big.save(os.path.join(lg, name), optimize=True)
    return full


def splash(full):
    """splash = the ident's final frame (lockup + tagline on night ink), so launch -> intro -> picker never jumps"""
    tag = Image.open(os.path.join(OUT, "tagline.png"))
    for name, W, H in (("splash_fhd.jpg", 1920, 1080), ("splash_hd.jpg", 1280, 720)):
        k = W / 1920
        im = Image.new("RGB", (W, H), BG)
        lw = round(LOCK_W * k)
        lk = svg(D_WHITE, D_A, scale=lw / CW)
        lk = lk.crop(lk.getbbox())
        im.paste(lk, (round(LOCK_X * k), round(LOCK_Y * k)), lk)
        t = tag.resize((round(tag.size[0] * k), round(tag.size[1] * k)), Image.LANCZOS)
        im.paste(t, (round((W - t.size[0]) / 2), round((LOCK_Y + LOCK_H + TAG_GAP) * k)), t)
        im.save(os.path.join(R, "images", name), quality=92)


# ---------------- timeline (seconds). Each track: node, field, start, duration, keys 0..1, values ----------------
def ease(n=6, kind="out"):
    ks = [i / n for i in range(n + 1)]
    if kind == "out":
        vs = [1 - (1 - k) ** 3 for k in ks]
    elif kind == "inout":
        vs = [3 * k * k - 2 * k * k * k for k in ks]
    else:
        vs = ks
    return ks, vs


def lerpv(a, b, t):
    if isinstance(a, (list, tuple)):
        return [round(a[i] + (b[i] - a[i]) * t, 2) for i in range(len(a))]
    return round(a + (b - a) * t, 4)


def track(node, field, t0, dur, a, b, kind="out", n=6):
    ks, es = ease(n, kind)
    return {"n": node, "f": field, "t": t0, "d": dur, "k": [round(k, 4) for k in ks], "v": [lerpv(a, b, e) for e in es]}


def keys(node, field, t0, dur, ks, vs):
    return {"n": node, "f": field, "t": t0, "d": dur, "k": ks, "v": vs}


def timeline(L):
    T = []
    aw, ah = L["A"]["w"], L["A"]["h"]
    acx = L["A"]["x"] + aw / 2
    # A group starts centred on the screen, then slides into the lockup
    dx = round(960 - LOCK_X - acx, 1)
    # 0. the splash (same picture as the ident's end) dims away to night ink
    T.append(track("iSplash", "opacity", 0.0, 0.32, 1.0, 0.0, "inout"))
    # 1. a soft light sweep crosses the screen
    T.append(track("iSweep", "translation", 0.12, 0.85, [-640.0, 0.0], [1960.0, 0.0], "inout", 8))
    T.append(keys("iSweep", "opacity", 0.12, 0.85, [0, 0.3, 0.7, 1], [0.0, 1.0, 1.0, 0.0]))
    # 2. the Prism A draws in behind the sweep (fade + rise + scale) with its glow
    T.append(track("iAG", "opacity", 0.38, 0.5, 0.0, 1.0))
    T.append(track("iAG", "scale", 0.38, 0.6, [0.82, 0.82], [1.0, 1.0]))
    T.append(track("iAglow", "opacity", 0.45, 0.55, 0.0, 1.0))
    # 3. the A slides into place while C and B-L-E slide out from behind it
    T.append(track("iAG", "translation", 1.0, 0.5, [dx, 0.0], [0.0, 0.0], "inout", 8))
    T.append(track("iC", "opacity", 1.08, 0.38, 0.0, 1.0))
    T.append(track("iC", "translation", 1.08, 0.42, [L["C"]["x"] + 60, L["C"]["y"]], [L["C"]["x"], L["C"]["y"]]))
    for i, k in enumerate("BLE"):
        t0 = 1.1 + 0.06 * i
        T.append(track("i" + k, "opacity", t0, 0.36, 0.0, 1.0))
        T.append(track("i" + k, "translation", t0, 0.42, [L[k]["x"] - 70 - 20 * i, L[k]["y"]], [L[k]["x"], L[k]["y"]]))
    # 4. a glint runs across the wordmark (a moving clip window over a white copy that stays still)
    gl0, gl1 = -160.0, LOCK_W + 60
    for nm, w in (("W", 150), ("N", 54)):
        T.append(track("iClip" + nm, "translation", 1.6, 0.42, [gl0, 0.0], [gl1, 0.0], "lin", 1))
        T.append(track("iHi" + nm, "translation", 1.6, 0.42, [L["hi"]["x"] - gl0, L["hi"]["y"]], [L["hi"]["x"] - gl1, L["hi"]["y"]], "lin", 1))
    # 5. ABLE catches a glow, the A's glow settles, "Cable is Able" fades in beneath
    T.append(keys("iABg", "opacity", 1.86, 0.5, [0, 0.45, 1], [0.0, 1.0, 0.6]))
    T.append(track("iAglow", "opacity", 1.86, 0.5, 1.0, 0.45))
    T.append(track("iTag", "opacity", 1.98, 0.36, 0.0, 1.0))
    T.append(track("iTag", "translation", 1.98, 0.42, [(1920 - L["tag"]["w"]) / 2, LOCK_Y + LOCK_H + TAG_GAP + 14], [(1920 - L["tag"]["w"]) / 2, LOCK_Y + LOCK_H + TAG_GAP]))
    return T


HOLD_END = 2.42         # the ident is complete here; the hand-off to the picker follows
HANDOFF = 0.42           # lockup glides to the picker's logo, glows + tagline fade


def handoff(L):
    k = PICK[2] / LOCK_W
    return [
        track("iLock", "translation", 0.0, HANDOFF, [LOCK_X, LOCK_Y], [PICK[0], PICK[1]], "inout", 8),
        track("iLock", "scale", 0.0, HANDOFF, [1.0, 1.0], [k, k], "inout", 8),
        track("iTag", "opacity", 0.0, 0.22, 1.0, 0.0, "lin", 1),
        track("iABg", "opacity", 0.0, 0.3, 0.6, 0.0, "lin", 1),
        track("iAglow", "opacity", 0.0, 0.3, 0.45, 0.0, "lin", 1),
    ]


def brs(v):
    if isinstance(v, list):
        return "[" + ", ".join(brs(x) for x in v) + "]"
    if isinstance(v, float):
        s = ("%.4f" % v).rstrip("0")
        if s.endswith("."):
            s += "0"
        return s
    if isinstance(v, int):
        return "%d.0" % v
    return '"%s"' % v


def write_brs(L, T, H):
    out = []
    out.append("' GENERATED by tools/make_intro.py - do not edit by hand (edit the timeline there and re-run).")
    out.append("' Cable 5.0.1 Prism ident (\"Cable is Able\"): layer layout and the native Animation timeline.")
    out.append("")
    out.append("' layers: id -> [uri, x, y, w, h] (x/y inside the lockup group, FHD px)")
    out.append("function identLayers() as Object")
    out.append("    return {")
    rows = []
    for nid, key in (("iABg", "ABg"), ("iAglow", "Ag"), ("iA", "A"), ("iC", "C"), ("iB", "B"), ("iL", "L"), ("iE", "E"), ("iHiW", "hi"), ("iHiN", "hi")):
        l = L[key]
        rows.append('        %s: ["pkg:/images/intro5/%s", %s, %s, %s, %s]' % (nid, l["f"], brs(float(l["x"])), brs(float(l["y"])), brs(float(l["w"])), brs(float(l["h"]))))
    out.append("\n".join(rows))
    out.append("    }")
    out.append("end function")
    out.append("")
    out.append("function identGeo() as Object")
    acx = L["A"]["x"] + L["A"]["w"] / 2
    acy = L["A"]["y"] + L["A"]["h"] / 2
    out.append("    return {lockX: %s, lockY: %s, lockW: %s, lockH: %s, aCx: %s, aCy: %s, tagW: %s, tagH: %s, tagY: %s, sweepW: 600.0, holdEnd: %s, handoff: %s, pickX: %s, pickY: %s, pickW: %s, pickH: %s}" % (
        brs(float(LOCK_X)), brs(float(LOCK_Y)), brs(float(LOCK_W)), brs(round(LOCK_H, 2)), brs(round(acx, 2)), brs(round(acy, 2)),
        brs(float(L["tag"]["w"])), brs(float(L["tag"]["h"])), brs(round(LOCK_Y + LOCK_H + TAG_GAP, 2)), brs(HOLD_END), brs(HANDOFF),
        brs(PICK[0]), brs(PICK[1]), brs(PICK[2]), brs(round(PICK[2] * LOCK_H / LOCK_W, 2))))
    out.append("end function")
    out.append("")
    for name, tracks in (("identTracks", T), ("identHandoff", H)):
        out.append("' tracks: [node id, field, delay s, duration s, keys, values]")
        out.append("function %s() as Object" % name)
        out.append("    t = []")
        for tr in tracks:
            out.append("    t.push([%s, %s, %s, %s, %s, %s])" % (brs(tr["n"]), brs(tr["f"]), brs(float(tr["t"])), brs(float(tr["d"])), brs([float(x) for x in tr["k"]]), brs(tr["v"])))
        out.append("    return t")
        out.append("end function")
        out.append("")
    open(os.path.join(R, "components", "IntroIdent.brs"), "w").write("\n".join(out))


# ---------------- preview render (same layers, same timeline) ----------------
def sample(tr, t):
    if t <= tr["t"]:
        return tr["v"][0], t >= tr["t"]
    f = min(1.0, (t - tr["t"]) / tr["d"]) if tr["d"] > 0 else 1.0
    ks, vs = tr["k"], tr["v"]
    for i in range(len(ks) - 1):
        if f <= ks[i + 1]:
            u = (f - ks[i]) / max(1e-9, ks[i + 1] - ks[i])
            return lerpv(vs[i], vs[i + 1], u), True
    return vs[-1], True


def render(L, T, H, path, fps=30, W=1280):
    k = W / 1920
    Hh = int(1080 * k)
    img = {n: Image.open(os.path.join(OUT, L[n]["f"])).convert("RGBA") for n in ("A", "Ag", "ABg", "C", "B", "L", "E", "hi", "sweep", "tag")}
    spl = Image.open(os.path.join(R, "images", "splash_fhd.jpg")).convert("RGBA")
    # initial state (what IntroIdent sets before starting the animations)
    st = {"iSplash.opacity": 1.0, "iSweep.opacity": 0.0, "iSweep.translation": [-640.0, 0.0], "iAG.opacity": 0.0, "iAG.scale": [0.82, 0.82],
          "iAG.translation": [960 - LOCK_X - (L["A"]["x"] + L["A"]["w"] / 2), 0.0], "iAglow.opacity": 0.0, "iABg.opacity": 0.0,
          "iTag.opacity": 0.0, "iTag.translation": [(1920 - L["tag"]["w"]) / 2, LOCK_Y + LOCK_H + TAG_GAP],
          "iLock.translation": [LOCK_X, LOCK_Y], "iLock.scale": [1.0, 1.0], "iClipW.translation": [-160.0, 0.0], "iClipN.translation": [-160.0, 0.0]}
    for c in "CBLE":
        st["i%s.opacity" % c] = 0.0
        st["i%s.translation" % c] = [L[c]["x"], L[c]["y"]]
    total = HOLD_END + HANDOFF + 0.5
    tmp = tempfile.mkdtemp()
    n = int(total * fps)
    for fi in range(n):
        t = fi / fps
        s = dict(st)
        for tr in T:
            v, on = sample(tr, t)
            if on or t >= tr["t"]:
                s[tr["n"] + "." + tr["f"]] = v
        th = t - HOLD_END
        if th >= 0:
            for tr in H:
                v, on = sample(tr, th)
                s[tr["n"] + "." + tr["f"]] = v
        fr = Image.new("RGBA", (1920, 1080), BG + (255,))
        # lockup group drawn on its own canvas then placed with its translation / scale
        pad = 200
        lock = Image.new("RGBA", (int(LOCK_W) + 2 * pad, int(LOCK_H) + 2 * pad), (0, 0, 0, 0))

        def put(dst, im, x, y, op):
            if op <= 0.001:
                return
            if op < 1:
                im = im.copy()
                im.putalpha(im.split()[3].point(lambda v: int(v * op)))
            dst.alpha_composite(im, (int(round(x)) + pad, int(round(y)) + pad))
        put(lock, img["ABg"], L["ABg"]["x"], L["ABg"]["y"], s["iABg.opacity"])
        for c in "CBLE":
            x, y = s["i%s.translation" % c]
            put(lock, img[c], x, y, s["i%s.opacity" % c])
        # A group: glow + A, scaled about the A centre, translated
        ag = Image.new("RGBA", lock.size, (0, 0, 0, 0))
        put(ag, img["Ag"], L["Ag"]["x"], L["Ag"]["y"], s["iAglow.opacity"])
        put(ag, img["A"], L["A"]["x"], L["A"]["y"], 1.0)
        sc = s["iAG.scale"][0]
        cx, cy = L["A"]["x"] + L["A"]["w"] / 2 + pad, L["A"]["y"] + L["A"]["h"] / 2 + pad
        if abs(sc - 1) > 1e-3:
            ag = ag.resize((int(ag.size[0] * sc), int(ag.size[1] * sc)), Image.LANCZOS)
            ox, oy = cx - cx * sc, cy - cy * sc
        else:
            ox, oy = 0, 0
        tx, ty = s["iAG.translation"]
        op = s["iAG.opacity"]
        if op > 0:
            agi = ag.copy()
            agi.putalpha(agi.split()[3].point(lambda v: int(v * op)))
            layer = Image.new("RGBA", lock.size, (0, 0, 0, 0))
            layer.alpha_composite(agi, (int(ox + tx), int(oy + ty))) if ox + tx >= 0 and oy + ty >= 0 else layer.paste(agi, (int(ox + tx), int(oy + ty)), agi)
            lock = Image.alpha_composite(lock, layer)
        # glint: white copy visible through two moving windows
        for nm, w, op in (("W", 150, 0.22), ("N", 54, 0.55)):
            cx0 = s["iClip%s.translation" % nm][0]
            if -w < cx0 < LOCK_W:
                hi = Image.new("RGBA", lock.size, (0, 0, 0, 0))
                put(hi, img["hi"], L["hi"]["x"], L["hi"]["y"], op)
                mask = Image.new("L", lock.size, 0)
                ImageDraw.Draw(mask).rectangle([cx0 + pad, 0, cx0 + w + pad, lock.size[1]], fill=255)
                hi.putalpha(ImageChops.multiply(hi.split()[3], mask))
                lock = Image.alpha_composite(lock, hi)
        sc = s["iLock.scale"][0]
        lx, ly = s["iLock.translation"]
        if abs(sc - 1) > 1e-3:
            lock = lock.resize((max(1, int(lock.size[0] * sc)), max(1, int(lock.size[1] * sc))), Image.LANCZOS)
        fr.alpha_composite(lock, (int(lx - pad * sc), int(ly - pad * sc)))
        # sweep, tagline, splash on top
        swo = s["iSweep.opacity"]
        if swo > 0:
            sw = img["sweep"].resize((600, 1080))
            sw.putalpha(sw.split()[3].point(lambda v: int(v * swo)))
            x = int(s["iSweep.translation"][0])
            layer = Image.new("RGBA", fr.size, (0, 0, 0, 0))
            layer.paste(sw, (x, 0), sw)
            fr = Image.alpha_composite(fr, layer)
        to = s["iTag.opacity"]
        if to > 0:
            tg = img["tag"].copy()
            tg.putalpha(tg.split()[3].point(lambda v: int(v * to)))
            fr.alpha_composite(tg, tuple(int(round(v)) for v in s["iTag.translation"]))
        so = s["iSplash.opacity"]
        if so > 0:
            fr = Image.blend(fr, spl, so)
        # after the hand-off: the picker title fades in (stand-in text so the preview shows the hand-off)
        if th > HANDOFF:
            a = min(1, (th - HANDOFF) / 0.35)
            d = ImageDraw.Draw(fr)
            f = ImageFont.truetype(INTER[700], 40)
            txt = "Who\u2019s watching?"
            d.text(((1920 - f.getlength(txt)) / 2, 443), txt, font=f, fill=(247, 245, 250, int(255 * a)))
        fr.convert("RGB").resize((W, Hh), Image.LANCZOS).save(os.path.join(tmp, "f%04d.png" % fi))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", os.path.join(tmp, "f%04d.png"),
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", path], check=True)
    return n


if __name__ == "__main__":
    L, white, agrad = build_layers()
    full = build_logos(white, agrad)
    splash(full)
    T = timeline(L)
    H = handoff(L)
    write_brs(L, T, H)
    json.dump({"layers": L, "lock": [LOCK_X, LOCK_Y, LOCK_W, LOCK_H], "end": HOLD_END, "handoff": HANDOFF}, open(os.path.join(OUT, "layout.json"), "w"), indent=1)
    if "--video" in sys.argv:
        p = sys.argv[sys.argv.index("--video") + 1]
        os.makedirs(os.path.dirname(p), exist_ok=True)
        print("frames", render(L, T, H, p))
    print("ok", json.dumps({k: v for k, v in L.items()}))
