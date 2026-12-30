#!/usr/bin/env python3
"""Cable Roku v2.1 art: header logo, 1920x1080 navy splash and channel icons in the Cable Porcelain palette.
Usage: python3 make_assets.py [logo.png]   (default ../../cable-logo-modern.png, per the v2.1 brief)"""
import os, sys
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.normpath(os.path.join(HERE, ".."))
REPO = os.path.normpath(os.path.join(SRC, ".."))
LOGO = sys.argv[1] if len(sys.argv) > 1 else os.path.join(REPO, "cable-logo-modern.png")
NAVY = (5, 10, 31)


def bg(w, h):
    im = Image.new("RGB", (w, h), NAVY)
    glow = Image.new("RGB", (w, h), NAVY)
    d = ImageDraw.Draw(glow)
    r = int(max(w, h) * 0.55)
    d.ellipse([int(w * 0.12) - r, -r, int(w * 0.12) + r, r], fill=(52, 34, 130))
    d.ellipse([w - r, h - r, w + r, h + r], fill=(16, 52, 128))
    glow = glow.filter(ImageFilter.GaussianBlur(max(w, h) // 5))
    return Image.blend(im, glow, 0.5)


def fit(logo, maxw, maxh):
    lg = logo.copy()
    lg.thumbnail((maxw, maxh), Image.LANCZOS)
    return lg


def place(canvas, lg):
    x = (canvas.width - lg.width) // 2
    y = (canvas.height - lg.height) // 2
    canvas.paste(lg, (x, y), lg)
    return canvas


def main():
    logo = Image.open(LOGO).convert("RGBA")
    bb = logo.getbbox()
    if bb:
        logo = logo.crop(bb)
    out = os.path.join(SRC, "images")
    os.makedirs(out, exist_ok=True)
    fit(logo, 520, 180).save(os.path.join(out, "logo.png"))
    s = bg(1920, 1080)
    place(s, fit(logo, 900, 400)).save(os.path.join(out, "splash_fhd.jpg"), quality=92)
    s.resize((1280, 720), Image.LANCZOS).save(os.path.join(out, "splash_hd.jpg"), quality=92)
    for name, (w, h) in {"icon_focus_fhd.png": (540, 405), "icon_focus_hd.png": (290, 218),
                         "icon_focus_sd.png": (246, 140), "icon_side_hd.png": (108, 69)}.items():
        c = bg(w, h)
        place(c, fit(logo, int(w * 0.82), int(h * 0.7))).save(os.path.join(out, name))
    # lock / slate backdrop
    bg(1920, 1080).save(os.path.join(out, "slate.jpg"), quality=88)
    print("assets from", LOGO)


if __name__ == "__main__":
    main()
