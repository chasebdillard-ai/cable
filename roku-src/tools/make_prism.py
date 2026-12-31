#!/usr/bin/env python3
"""Cable Roku 5.0 Prism assets (pre-rendered, so the Roku never draws a gradient or a glow itself).
Writes images/p5/* , images/logo/cable-logo-prism.png and the channel icons + splash (Prism).
Run from roku-src/:  python3 tools/make_prism.py   (needs Pillow; source logo = ../preview/brand/logos/3/logo.png)
Sizes are for the FHD layout (1920x1080 coordinates); on an HD Roku the OS scales them down once at load."""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

R = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
P5 = os.path.join(R, "images", "p5")
os.makedirs(P5, exist_ok=True)
BG = (11, 9, 18)
MAG = (255, 46, 126)
EMB = (255, 138, 61)
VIO = (123, 77, 255)
INTER7 = os.path.join(R, "fonts", "inter-700.ttf")
LOGO = os.path.join(R, "..", "preview", "brand", "logos", "3", "logo.png")


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))


def prism(t):
    """ember -> magenta (45%) -> violet"""
    return lerp(EMB, MAG, t / .45) if t < .45 else lerp(MAG, VIO, (t - .45) / .55)


def hgrad(w, h):
    im = Image.new("RGBA", (w, h))
    px = im.load()
    for x in range(w):
        c = prism(x / max(1, w - 1)) + (255,)
        for y in range(h):
            px[x, y] = c
    return im


def rrect_mask(w, h, r, ss=4):
    m = Image.new("L", (w * ss, h * ss), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, w * ss - 1, h * ss - 1], r * ss, fill=255)
    return m.resize((w, h), Image.LANCZOS)


def ninepatch(im, path):
    """add the 1-px 9-patch guide border: stretch the centre row / column"""
    w, h = im.size
    out = Image.new("RGBA", (w + 2, h + 2), (0, 0, 0, 0))
    out.paste(im, (1, 1))
    px = out.load()
    px[1 + w // 2, 0] = (0, 0, 0, 255)
    px[0, 1 + h // 2] = (0, 0, 0, 255)
    out.save(path, optimize=True)


def ring(path, r=14, stroke=4, glow=16, col=MAG):
    """card focus ring: magenta stroke + ember/violet glow, transparent centre. Drawn `glow` px outside the card."""
    n = 2 * (glow + r) + 4
    ss = 4
    big = Image.new("RGBA", (n * ss, n * ss), (0, 0, 0, 0))
    g = glow * ss
    d = ImageDraw.Draw(big)
    # glow: a blurred ring, ember top-left / violet bottom-right
    glowim = Image.new("RGBA", big.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glowim)
    gd.rounded_rectangle([g, g, n * ss - g - 1, n * ss - g - 1], r * ss, outline=MAG + (235,), width=9 * ss)
    glowim = glowim.filter(ImageFilter.GaussianBlur(glow * ss / 2.6))
    big = Image.alpha_composite(big, glowim)
    d = ImageDraw.Draw(big)
    d.rounded_rectangle([g - stroke * ss // 2, g - stroke * ss // 2, n * ss - g + stroke * ss // 2 - 1, n * ss - g + stroke * ss // 2 - 1],
                        (r + stroke // 2) * ss, outline=col + (255,), width=stroke * ss)
    # punch the card area so the poster shows through untouched
    hole = Image.new("L", big.size, 0)
    ImageDraw.Draw(hole).rounded_rectangle([g + stroke * ss // 2, g + stroke * ss // 2, n * ss - g - stroke * ss // 2 - 1, n * ss - g - stroke * ss // 2 - 1], max(1, r - stroke // 2) * ss, fill=255)
    a = big.split()[3]
    a = Image.composite(Image.new("L", big.size, 0), a, hole)
    big.putalpha(a)
    ninepatch(big.resize((n, n), Image.LANCZOS), path)


def corner_mask(path, r=14):
    """rounds a card's corners: page colour outside the radius, transparent inside"""
    n = 2 * r + 4
    m = rrect_mask(n, n, r)
    im = Image.new("RGBA", (n, n), BG + (255,))
    inv = Image.eval(m, lambda v: 255 - v)
    im.putalpha(inv)
    ninepatch(im, path)


def pill(w, h, fill, path, focus=False, outline=None):
    ss = 4
    g = 18 if focus else 0
    W, H = w + 2 * g, h + 2 * g
    big = Image.new("RGBA", (W * ss, H * ss), (0, 0, 0, 0))
    if focus:
        gl = Image.new("RGBA", big.size, (0, 0, 0, 0))
        ImageDraw.Draw(gl).rounded_rectangle([g * ss, g * ss, (g + w) * ss, (g + h) * ss], h * ss // 2, fill=MAG + (170,))
        big = Image.alpha_composite(big, gl.filter(ImageFilter.GaussianBlur(10 * ss)))
    if fill == "grad":
        body = hgrad(w * ss, h * ss)
    else:
        body = Image.new("RGBA", (w * ss, h * ss), fill)
    m = rrect_mask(w * ss, h * ss, h * ss // 2, 1)
    body.putalpha(Image.composite(body.split()[3], Image.new("L", body.size, 0), m))
    big.alpha_composite(body, (g * ss, g * ss))
    if outline:
        ImageDraw.Draw(big).rounded_rectangle([g * ss + 2, g * ss + 2, (g + w) * ss - 3, (g + h) * ss - 3], h * ss // 2, outline=outline, width=3 * ss)
    big.resize((W, H), Image.LANCZOS).save(path, optimize=True)


def scrim_hero(path):
    """hero / billboard scrim, 480x270 scaled to 1920x1080: dark left for the copy, fade to the page at the bottom, top band for the bar"""
    w, h = 480, 270
    im = Image.new("RGBA", (w, h))
    px = im.load()
    for x in range(w):
        for y in range(h):
            fx = x / w
            left = max(0.0, 1 - fx / .62) ** 1.4 * .92
            bot = max(0.0, (y / h - .5) / .5) ** 1.6
            top = max(0.0, 1 - y / (h * .2)) * .55
            a = 1 - (1 - left) * (1 - bot) * (1 - top)
            px[x, y] = BG + (int(255 * min(1, a)),)
    im.save(path, optimize=True)


def scrim_bottom(path):
    """wide card / live card text scrim: transparent top -> 85% page at the bottom"""
    im = Image.new("RGBA", (8, 128))
    for y in range(128):
        a = max(0.0, (y / 127 - .35) / .65) ** 1.3 * .9
        for x in range(8):
            im.putpixel((x, y), (8, 6, 14, int(255 * a)))
    im.save(path, optimize=True)


def rank(n, path):
    """Top 10 numeral: outlined, prism gradient stroke, like the web's .top10 .num"""
    f = ImageFont.truetype(INTER7, 220)
    s = str(n)
    w = int(f.getlength(s)) + 40
    h = 260
    ss = 2
    txt = Image.new("L", (w * ss, h * ss), 0)
    fb = ImageFont.truetype(INTER7, 220 * ss)
    ImageDraw.Draw(txt).text((20 * ss, -14 * ss), s, font=fb, fill=255, stroke_width=0)
    strokeim = Image.new("L", txt.size, 0)
    ImageDraw.Draw(strokeim).text((20 * ss, -14 * ss), s, font=fb, fill=255, stroke_width=5 * ss, stroke_fill=255)
    outline = Image.composite(strokeim, Image.new("L", txt.size, 0), Image.eval(txt, lambda v: 255 - v))
    g = hgrad(w * ss, h * ss)
    # vertical shading so it reads on the dark page
    g.putalpha(outline)
    inner = Image.new("RGBA", txt.size, (23, 19, 31, 230))
    inner.putalpha(Image.eval(txt, lambda v: int(v * .9)))
    out = Image.alpha_composite(inner, g)
    out.resize((w, h), Image.LANCZOS).save(path, optimize=True)


def badge(text, path, fill=MAG, dot=False, size=22):
    f = ImageFont.truetype(INTER7, size * 4)
    tw = int(f.getlength(text) / 4)
    h = size + 14
    w = tw + 28 + (18 if dot else 0)
    ss = 4
    im = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, w * ss - 1, h * ss - 1], 8 * ss, fill=fill + (255,))
    x = 14 * ss
    if dot:
        d.ellipse([x, (h // 2 - 5) * ss, x + 10 * ss, (h // 2 + 5) * ss], fill=(255, 255, 255, 255))
        x += 18 * ss
    d.text((x, (h * ss - size * 4) // 2 - 6), text, font=f, fill=(255, 255, 255, 255))
    im.resize((w, h), Image.LANCZOS).save(path, optimize=True)


def fallback_card(path, w, h):
    """card for a title with no art yet: a soft prism-tinted gradient (the title is drawn on it as text)"""
    im = Image.new("RGB", (w, h))
    px = im.load()
    a, b = (43, 29, 78), (18, 12, 36)
    for y in range(h):
        for x in range(w):
            t = (x / w * .4 + y / h * .6)
            px[x, y] = lerp(a, b, t)
    im.save(path, quality=88)


def see_all(path):
    w, h = 200, 300
    im = Image.new("RGB", (w, h), (23, 19, 31))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(INTER7, 28)
    d.text(((w - f.getlength("See all")) / 2, 150), "See all", font=f, fill=(247, 245, 250))
    g = hgrad(64, 64)
    m = Image.new("L", (64, 64), 0)
    ImageDraw.Draw(m).ellipse([0, 0, 63, 63], fill=255)
    im.paste(g.convert("RGB"), (68, 70), m)
    ImageDraw.Draw(im).line([(92, 88), (108, 102), (92, 116)], fill=(255, 255, 255), width=5)
    im.save(path, quality=90)


def brand():
    lg = Image.open(LOGO).convert("RGBA")
    bb = lg.getbbox()
    lg = lg.crop(bb)
    out = lg.resize((480, int(480 * lg.size[1] / lg.size[0])), Image.LANCZOS)
    out.save(os.path.join(R, "images", "logo", "cable-logo-prism.png"), optimize=True)

    def card(w, h, path, lw):
        im = Image.new("RGB", (w, h), BG)
        glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        gd.ellipse([w * .15, h * .2, w * .55, h * .95], fill=EMB + (70,))
        gd.ellipse([w * .45, h * .05, w * .9, h * .8], fill=VIO + (80,))
        glow = glow.filter(ImageFilter.GaussianBlur(min(w, h) / 6))
        im = Image.alpha_composite(im.convert("RGBA"), glow)
        l2 = lg.resize((lw, int(lw * lg.size[1] / lg.size[0])), Image.LANCZOS)
        im.alpha_composite(l2, ((w - l2.size[0]) // 2, (h - l2.size[1]) // 2))
        im = im.convert("RGB")
        if path.endswith(".jpg"):
            im.save(path, quality=90)
        else:
            im.save(path, optimize=True)
    card(540, 405, os.path.join(R, "images", "icon_focus_fhd.png"), 400)
    card(290, 218, os.path.join(R, "images", "icon_focus_hd.png"), 214)
    card(246, 140, os.path.join(R, "images", "icon_focus_sd.png"), 180)
    card(108, 69, os.path.join(R, "images", "icon_side_hd.png"), 84)
    card(1920, 1080, os.path.join(R, "images", "splash_fhd.jpg"), 640)
    card(1280, 720, os.path.join(R, "images", "splash_hd.jpg"), 426)


def main():
    ring(os.path.join(P5, "ring.9.png"), r=14, stroke=7, glow=22)  # 5.0.1: thicker ring + stronger glow (card at 22 px in)
    corner_mask(os.path.join(P5, "corners.9.png"))
    pill(280, 72, "grad", os.path.join(P5, "btn_pri.png"))
    pill(280, 72, "grad", os.path.join(P5, "btn_pri_f.png"), focus=True, outline=(255, 255, 255, 255))
    pill(280, 72, (255, 255, 255, 38), os.path.join(P5, "btn_sec.png"))
    pill(280, 72, (255, 255, 255, 255), os.path.join(P5, "btn_sec_f.png"), focus=True)
    scrim_hero(os.path.join(P5, "scrim_hero.png"))
    scrim_bottom(os.path.join(P5, "scrim_b.png"))
    for n in range(1, 11):
        rank(n, os.path.join(P5, "n%d.png" % n))
    badge("LIVE", os.path.join(P5, "live.png"), size=18)
    badge("ON THE AIR", os.path.join(P5, "onair.png"), dot=True, size=22)
    fallback_card(os.path.join(P5, "card_p.jpg"), 200, 300)
    fallback_card(os.path.join(P5, "card_w.jpg"), 448, 252)
    see_all(os.path.join(P5, "seeall.jpg"))
    # 4x4 white: tinted rectangles with rounded ends for progress bars / chips come from the existing g_* shapes
    brand()
    print("prism assets written")


if __name__ == "__main__":
    main()
