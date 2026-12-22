#!/usr/bin/env python3
"""Cable Roku 4.0.3 "Marble" surfaces for the default look (theme id "modern"), matching beta/beta.css (2026-12-22):
white-marble page (beta/marble.jpg), white cards with a light grey hairline, charcoal type, graphite selection
(#373a40 -> #202226) with a white + cobalt (#2c56d0) focus ring. Writes images/np/modern_<surface>.9.png (28 px margin,
like themes.json np), images/bg/bg_modern.jpg, the marble logo, the channel icons and the splash.
Run: python3 tools/make_marble.py"""
from PIL import Image, ImageDraw, ImageFilter
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
WEB = os.path.join(ROOT, "..")
NP = os.path.join(ROOT, "images", "np")
BG = os.path.join(ROOT, "images", "bg")
S = 4
M = 28


def vgrad(w, h, stops):
    im = Image.new("RGBA", (w, h))
    d = ImageDraw.Draw(im)
    for y in range(h):
        t = y / max(1, h - 1)
        c = stops[-1][1]
        for i in range(len(stops) - 1):
            p0, c0 = stops[i]
            p1, c1 = stops[i + 1]
            if p0 <= t <= p1:
                f = (t - p0) / max(1e-6, p1 - p0)
                c = tuple(int(c0[k] + (c1[k] - c0[k]) * f) for k in range(4))
                break
        d.line([(0, y), (w, y)], fill=c)
    return im


def surface(name, r, fill, border=None, bw=1.0, shadow=0.0, rings=None, inner=24):
    """rings: list of (gap_px, rgba) drawn outside the body, outermost first"""
    box = 2 * r + inner
    W = box + 2 * M
    big = Image.new("RGBA", (W * S, W * S), (0, 0, 0, 0))
    x0, y0, x1, y1 = M * S, M * S, (M + box) * S - 1, (M + box) * S - 1
    if shadow:
        sh = Image.new("RGBA", big.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([x0, y0 + 6 * S, x1, y1 + 6 * S], radius=r * S, fill=(20, 22, 28, int(255 * shadow)))
        big = Image.alpha_composite(big, sh.filter(ImageFilter.GaussianBlur(9 * S)))
    for g, col in (rings or []):
        rg = Image.new("RGBA", big.size, (0, 0, 0, 0))
        ImageDraw.Draw(rg).rounded_rectangle([x0 - g * S, y0 - g * S, x1 + g * S, y1 + g * S], radius=(r + g) * S, fill=col)
        big = Image.alpha_composite(big, rg)
    mask = Image.new("L", big.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([x0, y0, x1, y1], radius=r * S, fill=255)
    if rings:
        big.paste(Image.new("RGBA", big.size, (0, 0, 0, 0)), (0, 0), mask)
    if isinstance(fill, list):
        body = vgrad(W * S, W * S, [(0.0, fill[0]), (M / W, fill[0]), ((M + box) / W, fill[1]), (1.0, fill[1])])
    else:
        body = Image.new("RGBA", big.size, fill)
    lay = Image.new("RGBA", big.size, (0, 0, 0, 0))
    lay.paste(body, (0, 0), mask)
    big = Image.alpha_composite(big, lay)
    if border:
        bd = Image.new("RGBA", big.size, (0, 0, 0, 0))
        ImageDraw.Draw(bd).rounded_rectangle([x0, y0, x1, y1], radius=r * S, outline=border, width=max(1, int(bw * S)))
        big = Image.alpha_composite(big, bd)
    im = big.resize((W, W), Image.LANCZOS)
    c = Image.new("RGBA", (W + 2, W + 2), (0, 0, 0, 0))
    c.paste(im, (1, 1))
    px = c.load()
    a0, a1 = 1 + M + r + 1, 1 + M + box - r - 2
    for i in range(a0, a1 + 1):
        px[i, 0] = (0, 0, 0, 255)
        px[0, i] = (0, 0, 0, 255)
    c.save(os.path.join(NP, "modern_%s.9.png" % name), optimize=True)


CARD = [(255, 255, 255, 255), (247, 247, 244, 255)]
LINE = (28, 30, 34, 26)
GRAPH = [(55, 58, 64, 255), (32, 34, 38, 255)]
RINGS = [(6, (44, 86, 208, 255)), (3, (255, 255, 255, 255))]

for nm, r in [("card", 16), ("cell", 12), ("li", 14), ("rbtn", 16), ("poster", 18), ("odItem", 14)]:
    surface(nm, r, CARD, border=LINE, shadow=0.08)
surface("panel", 22, CARD, border=(28, 30, 34, 30), shadow=0.22)
surface("head", 12, (255, 255, 255, 190), border=LINE)
for nm, r in [("btn", 22), ("chip", 22)]:
    surface(nm, r, CARD, border=(28, 30, 34, 34), shadow=0.06)
surface("chipOn", 22, (255, 255, 255, 255), border=(42, 45, 50, 255), bw=1.5, shadow=0.08)
surface("navOn", 22, (255, 255, 255, 255), border=(28, 30, 34, 36), shadow=0.08)
for nm, r in [("focus", 16), ("liF", 14), ("rbtnF", 16), ("odSel", 14)]:
    surface(nm, r, GRAPH, rings=RINGS, shadow=0.30)
surface("btnF", 22, GRAPH, rings=RINGS, shadow=0.30)
surface("btnPri", 22, GRAPH, shadow=0.26)
surface("btnPriF", 22, GRAPH, rings=RINGS, shadow=0.30)
surface("pill", 6, (28, 30, 34, 22))
surface("barT", 4, (28, 30, 34, 30))
surface("barF", 4, [(91, 79, 214, 255), (44, 86, 208, 255)])
surface("pv", 18, (0, 0, 0, 255))


def cover(im, w, h):
    sw, sh = im.size
    sc = max(w / sw, h / sh)
    im = im.resize((int(sw * sc + 0.5), int(sh * sc + 0.5)), Image.LANCZOS)
    x, y = (im.size[0] - w) // 2, (im.size[1] - h) // 2
    return im.crop((x, y, x + w, y + h))


marble = Image.open(os.path.join(WEB, "beta", "marble.jpg")).convert("RGB")
bg = cover(marble, 1920, 1080)
bg.save(os.path.join(BG, "bg_modern.jpg"), quality=90)

logo = Image.open(os.path.join(WEB, "cable-logo-marble.png")).convert("RGBA")
bb = logo.getbbox()
logo = logo.crop(bb)


def fit(im, w, h):
    sc = min(w / im.size[0], h / im.size[1])
    return im.resize((max(1, int(im.size[0] * sc)), max(1, int(im.size[1] * sc))), Image.LANCZOS)


# logo at the same box as the old cable-logo.png (480x157), centered, transparent
lg = Image.new("RGBA", (480, 157), (0, 0, 0, 0))
l2 = fit(logo, 480, 157)
lg.paste(l2, ((480 - l2.size[0]) // 2, (157 - l2.size[1]) // 2), l2)
lg.save(os.path.join(ROOT, "images", "logo", "cable-logo-marble.png"), optimize=True)


def card(w, h, lw, name, jpg=False):
    im = cover(marble, w, h).convert("RGBA")
    l2 = fit(logo, lw, h * 0.7)
    sh = Image.new("RGBA", im.size, (0, 0, 0, 0))
    m = l2.split()[3].point(lambda a: int(a * 0.18))
    px, py = (w - l2.size[0]) // 2, (h - l2.size[1]) // 2
    sh.paste((20, 22, 28, 255), (px, py + max(2, h // 60)), m)
    im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(max(2, h // 40))))
    im.paste(l2, (px, py), l2)
    out = os.path.join(ROOT, "images", name)
    if jpg:
        im.convert("RGB").save(out, quality=92)
    else:
        im.convert("RGB").save(out, optimize=True)


card(540, 405, 430, "icon_focus_fhd.png")
card(290, 218, 232, "icon_focus_hd.png")
card(246, 140, 196, "icon_focus_sd.png")
card(108, 69, 92, "icon_side_hd.png")
card(1920, 1080, 980, "splash_fhd.jpg", jpg=True)
card(1280, 720, 650, "splash_hd.jpg", jpg=True)
print("ok")
