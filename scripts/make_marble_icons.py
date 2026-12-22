#!/usr/bin/env python3
"""Marble brand assets (2026-12-22): web/PWA icons, favicon, og.png, remote + ops icons, Samsung Tizen icon,
LG webOS icons/splash, Apple TV app icon layers, top shelf and in-app logo. Source art: cable-logo-marble.png
and beta/marble.jpg. Run from the repo root: python3 scripts/make_marble_icons.py"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import base64, io, os

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
P = lambda *a: os.path.join(ROOT, *a)
FONTS = P("roku-src", "fonts")
MARBLE = Image.open(P("beta", "marble.jpg")).convert("RGBA")
LOGO = Image.open(P("cable-logo-marble.png")).convert("RGBA")
LOGO = LOGO.crop(LOGO.getbbox())
# ring + C emblem: the C touches the "a", so cut along x 398 (x 420 above the a's top, for the C's upper terminal)
_m = Image.new("L", LOGO.size, 0)
ImageDraw.Draw(_m).polygon([(0, 0), (420, 0), (420, 128), (398, 128), (398, LOGO.height), (0, LOGO.height)], fill=255)
EMB = Image.new("RGBA", LOGO.size, (0, 0, 0, 0)); EMB.paste(LOGO, (0, 0), _m)
EMB = EMB.crop(EMB.getbbox())


def cover(im, w, h):
    sc = max(w / im.width, h / im.height)
    im = im.resize((int(im.width * sc + .5), int(im.height * sc + .5)), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((x, y, x + w, y + h))


def fit(im, w, h):
    sc = min(w / im.width, h / im.height)
    return im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.LANCZOS)


def place(base, art, cx, cy, shadow=True):
    x, y = int(cx - art.width / 2), int(cy - art.height / 2)
    if shadow:
        sh = Image.new("RGBA", base.size, (0, 0, 0, 0))
        m = art.split()[3].point(lambda a: int(a * 0.22))
        sh.paste((20, 22, 28, 255), (x, y + max(1, art.height // 16)), m)
        base = Image.alpha_composite(base, sh.filter(ImageFilter.GaussianBlur(max(1, art.height // 14))))
    base.alpha_composite(art, (x, y))
    return base


def icon(size, frac=0.74):
    b = cover(MARBLE, size, size)
    e = fit(EMB, size * frac, size * frac)
    return place(b, e, size / 2, size / 2, shadow=size >= 64)


def save(im, path, mode="RGB", **kw):
    im = im.convert(mode)
    if path.endswith(".jpg"):
        im.save(P(path), quality=90)
    else:
        im.save(P(path), optimize=True, **kw)


def svg_wrap(im, path):
    buf = io.BytesIO(); im.convert("RGB").save(buf, "JPEG", quality=88)
    b64 = base64.b64encode(buf.getvalue()).decode()
    open(P(path), "w").write('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 512 512" width="512" height="512"><image width="512" height="512" href="data:image/jpeg;base64,%s"/></svg>' % b64)


# web / PWA
i512 = icon(512)
mask = icon(512, 0.58)  # maskable: keep inside the 80% safe zone
for d in ["", "remote/", "ops-ca0e959243f4/"]:
    save(i512, d + "icon-512.png")
    save(icon(192), d + "icon-192.png")
    save(icon(180), d + "icon-180.png")
for d in ["", "remote/"]:
    save(icon(32, 0.86), d + "favicon-32.png")
    save(mask, d + "icon-maskable-512.png")
svg_wrap(i512, "icon.svg"); svg_wrap(i512, "remote/icon.svg"); svg_wrap(mask, "icon-maskable.svg")

# link preview 1200x630
og = cover(MARBLE, 1200, 630)
og = place(og, fit(LOGO, 820, 270), 600, 270)
d = ImageDraw.Draw(og)
f = ImageFont.truetype(os.path.join(FONTS, "sora-800.ttf"), 44)
t = "Free TV, the way it used to be."
d.text((600 - d.textlength(t, font=f) / 2, 455), t, font=f, fill=(27, 29, 33))
f2 = ImageFont.truetype(os.path.join(FONTS, "inter-600.ttf"), 26)
t2 = "Live channels  ·  TV Guide  ·  On Demand  ·  DVR"
d.text((600 - d.textlength(t2, font=f2) / 2, 525), t2, font=f2, fill=(69, 73, 80))
save(og, "og.png")

# Samsung Tizen + LG webOS
save(i512, "tizen/app/icon.png")
save(icon(130), "webos/app/icon130.png")
save(icon(80), "webos/app/icon80.png")
sp = place(cover(MARBLE, 1920, 1080), fit(LOGO, 980, 330), 960, 540)
save(sp, "webos/app/splash.png")

# Apple TV (tvOS layered icon: back = marble, middle = soft shadow, front = logo)
AT = "appletv/CableTV/Assets.xcassets/App Icon & Top Shelf Image.brandassets/"
for stack, (w, h) in [("App Icon.imagestack", (400, 240)), ("App Icon - App Store.imagestack", (1280, 768))]:
    base = AT + stack + "/%s.imagestacklayer/Content.imageset/%s.png"
    save(cover(MARBLE, w, h), base % ("Back", "back"))
    lg = fit(LOGO, w * 0.78, h * 0.62)
    x, y = int(w / 2 - lg.width / 2), int(h / 2 - lg.height / 2)
    mid = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    m = lg.split()[3].point(lambda a: int(a * 0.30))
    mid.paste((20, 22, 28, 255), (x, y + max(2, lg.height // 14)), m)
    save(mid.filter(ImageFilter.GaussianBlur(max(2, lg.height // 12))), base % ("Middle", "middle"), "RGBA")
    fr = Image.new("RGBA", (w, h), (0, 0, 0, 0)); fr.alpha_composite(lg, (x, y))
    save(fr, base % ("Front", "front"), "RGBA")
ts = cover(MARBLE, 2320, 720)
ts = place(ts, fit(LOGO, 1100, 360), 1160, 360)
save(ts, AT + "Top Shelf Image Wide.imageset/top-shelf-wide.png")
cl = Image.new("RGBA", (960, 416), (0, 0, 0, 0))
l2 = fit(LOGO, 940, 400); cl.alpha_composite(l2, ((960 - l2.width) // 2, (416 - l2.height) // 2))
save(cl, "appletv/CableTV/Assets.xcassets/CableLogo.imageset/cable-logo-w.png", "RGBA")
print("ok")
