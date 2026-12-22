#!/usr/bin/env python3
"""Cable Roku 4.0 "Porcelain" surfaces for the default look (theme id "modern"), matching beta/beta.css:
deep navy base, glass surfaces with a lit top edge, porcelain-white focus (#fff -> #f1f4fb -> #dde4f2) with a white
ring and a soft blue halo. Writes images/np/modern_<surface>.9.png (28 px margin all round, like themes.json np) and
images/bg/bg_modern.jpg. odArt is left as it was. Run: python3 tools/make_porcelain.py"""
from PIL import Image, ImageDraw, ImageFilter
import os

HERE = os.path.dirname(os.path.abspath(__file__))
NP = os.path.join(HERE, "..", "images", "np")
BG = os.path.join(HERE, "..", "images", "bg")
S = 4
M = 28


def vgrad(w, h, stops):
    """vertical gradient image, stops = [(pos 0..1, (r,g,b,a)), ...]"""
    im = Image.new("RGBA", (w, h))
    px = im.load()
    for y in range(h):
        t = y / max(1, h - 1)
        for i in range(len(stops) - 1):
            p0, c0 = stops[i]
            p1, c1 = stops[i + 1]
            if p0 <= t <= p1:
                f = (t - p0) / max(1e-6, p1 - p0)
                c = tuple(int(c0[k] + (c1[k] - c0[k]) * f) for k in range(4))
                break
        for x in range(w):
            px[x, y] = c
    return im


def surface(name, r, fill, ring=None, halo=None, shadow=0.0, edge=None, border=None, inner=24):
    box = 2 * r + inner
    W = box + 2 * M
    big = Image.new("RGBA", (W * S, W * S), (0, 0, 0, 0))
    x0, y0, x1, y1 = M * S, M * S, (M + box) * S - 1, (M + box) * S - 1
    if shadow:
        sh = Image.new("RGBA", big.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([x0, y0 + 8 * S, x1, y1 + 8 * S], radius=r * S, fill=(0, 6, 30, int(255 * shadow)))
        big = Image.alpha_composite(big, sh.filter(ImageFilter.GaussianBlur(10 * S)))
    if halo:
        hl = Image.new("RGBA", big.size, (0, 0, 0, 0))
        g = 7
        ImageDraw.Draw(hl).rounded_rectangle([x0 - g * S, y0 - g * S, x1 + g * S, y1 + g * S], radius=(r + g) * S, fill=halo)
        big = Image.alpha_composite(big, hl.filter(ImageFilter.GaussianBlur(5 * S)))
    if ring:
        rg = Image.new("RGBA", big.size, (0, 0, 0, 0))
        g = 3
        ImageDraw.Draw(rg).rounded_rectangle([x0 - g * S, y0 - g * S, x1 + g * S, y1 + g * S], radius=(r + g) * S, fill=ring)
        big = Image.alpha_composite(big, rg)
    mask = Image.new("L", big.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([x0, y0, x1, y1], radius=r * S, fill=255)
    body = vgrad(W * S, W * S, [(0.0, fill[0]), (M / W, fill[0]), (0.5, fill[1]), ((M + box) / W, fill[2]), (1.0, fill[2])]) if isinstance(fill, list) else Image.new("RGBA", big.size, fill)
    if ring:
        # a porcelain body is opaque: punch the ring's inside first so the body sits cleanly in it
        clear = Image.new("RGBA", big.size, (0, 0, 0, 0))
        big.paste(clear, (0, 0), mask)
    lay = Image.new("RGBA", big.size, (0, 0, 0, 0))
    lay.paste(body, (0, 0), mask)
    big = Image.alpha_composite(big, lay)
    if border:
        bd = Image.new("RGBA", big.size, (0, 0, 0, 0))
        ImageDraw.Draw(bd).rounded_rectangle([x0, y0, x1, y1], radius=r * S, outline=border, width=S)
        big = Image.alpha_composite(big, bd)
    if edge:
        ed = Image.new("RGBA", big.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(ed)
        d.rounded_rectangle([x0, y0, x1, y1], radius=r * S, outline=edge, width=int(1.5 * S))
        # keep only the top part of that outline: the lit top edge
        cut = Image.new("L", big.size, 0)
        ImageDraw.Draw(cut).rectangle([0, 0, W * S, y0 + r * S], fill=255)
        ed2 = Image.new("RGBA", big.size, (0, 0, 0, 0))
        ed2.paste(ed, (0, 0), cut)
        big = Image.alpha_composite(big, ed2)
    im = big.resize((W, W), Image.LANCZOS)
    c = Image.new("RGBA", (W + 2, W + 2), (0, 0, 0, 0))
    c.paste(im, (1, 1))
    px = c.load()
    a0, a1 = 1 + M + r + 1, 1 + M + box - r - 2
    for i in range(a0, a1 + 1):
        px[i, 0] = (0, 0, 0, 255)
        px[0, i] = (0, 0, 0, 255)
    c.save(os.path.join(NP, "modern_%s.9.png" % name), optimize=True)


GLASS = [(255, 255, 255, 26), (255, 255, 255, 16), (255, 255, 255, 9)]
GLASS2 = [(255, 255, 255, 46), (255, 255, 255, 36), (255, 255, 255, 28)]
PORC = [(255, 255, 255, 255), (241, 244, 251, 255), (221, 228, 242, 255)]
EDGE = (255, 255, 255, 46)
LINE = (186, 206, 255, 22)
RING = (255, 255, 255, 255)
HALO = (110, 168, 255, 120)

for nm, r in [("card", 16), ("cell", 12), ("li", 14), ("rbtn", 16), ("poster", 18), ("odItem", 14)]:
    surface(nm, r, GLASS, edge=EDGE, border=LINE, shadow=0.25)
surface("panel", 22, [(17, 28, 66, 250), (12, 21, 52, 250), (9, 16, 40, 250)], edge=(255, 255, 255, 40), border=LINE, shadow=0.5)
surface("head", 12, [(255, 255, 255, 22), (255, 255, 255, 14), (255, 255, 255, 10)], edge=EDGE, border=LINE)
for nm, r in [("btn", 22), ("chip", 22)]:
    surface(nm, r, GLASS, edge=EDGE, border=LINE, shadow=0.2)
surface("chipOn", 22, GLASS2, edge=(255, 255, 255, 80), border=(186, 206, 255, 50), shadow=0.2)
surface("navOn", 22, GLASS2, edge=(255, 255, 255, 70), border=(186, 206, 255, 40))
for nm, r in [("focus", 16), ("liF", 14), ("rbtnF", 16), ("odSel", 14)]:
    surface(nm, r, PORC, ring=RING, halo=HALO, shadow=0.45)
surface("btnF", 22, PORC, ring=RING, halo=HALO, shadow=0.45)
# primary buttons: drawn tinted with the profile accent on the device (UI.brs setSurf); these are the fallbacks
surface("btnPri", 22, [(255, 255, 255, 255), (241, 244, 251, 255), (221, 228, 242, 255)], shadow=0.35)
surface("btnPriF", 22, PORC, ring=RING, halo=HALO, shadow=0.45)
surface("pill", 6, [(142, 197, 255, 60), (142, 197, 255, 50), (142, 197, 255, 44)])
surface("barT", 4, [(255, 255, 255, 36)] * 3)
surface("barF", 4, [(255, 198, 90, 255), (255, 198, 90, 255), (255, 170, 60, 255)])
surface("pv", 18, (0, 0, 0, 255))

# background: navy with violet top-left and blue bottom-right glows (beta.css #tv)
W, H = 1920, 1080
bg = vgrad(W, H, [(0.0, (8, 18, 54, 255)), (0.42, (5, 10, 28, 255)), (1.0, (4, 8, 23, 255))])
gl = Image.new("RGBA", (W, H), (0, 0, 0, 0))
d = ImageDraw.Draw(gl)
d.ellipse([-500, -560, 1100, 500], fill=(92, 80, 255, 60))
d.ellipse([1000, 640, 2700, 1700], fill=(30, 130, 255, 44))
bg = Image.alpha_composite(bg, gl.filter(ImageFilter.GaussianBlur(160)))
bg.convert("RGB").save(os.path.join(BG, "bg_modern.jpg"), quality=88)
print("ok")
