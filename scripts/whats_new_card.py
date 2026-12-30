#!/usr/bin/env python3
"""Roku 'What's New' corner card (2026-12-30).

Draws whats_new.json "roku_card" (title + 3-4 short lines) as a 576x346 PNG for the Roku pop-up slot
(Features.brs popupShow: lower-right corner of full-screen live TV, ~20 s, no click). Roku 4.2.x shows it through
guide.json "popup" (scripts/build_roku.py), only between roku_card.start and roku_card.end and only while the
sponsor pop-up (live.json "popup") is off.

  python3 scripts/whats_new_card.py            # writes roku/whatsnew/card.png
Needs Pillow; build_roku.py calls render() when Pillow is there and otherwise uses the committed card.png.
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CARD = os.path.join(ROOT, "roku", "whatsnew", "card.png")
FONTS = os.path.join(ROOT, "roku-src", "fonts")
W, H = 576, 346


def render(data=None, out=CARD):
    from PIL import Image, ImageDraw, ImageFont
    if data is None:
        with open(os.path.join(ROOT, "whats_new.json"), encoding="utf-8") as f:
            data = json.load(f)
    rc = data.get("roku_card") or {}
    title = rc.get("title") or data.get("title") or "What\u2019s new on Cable"
    lines = (rc.get("lines") or [])[:4]
    ver = str(data.get("version") or "")
    S = 2  # draw at 2x, scale down for clean edges
    im = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = lambda w, px: ImageFont.truetype(os.path.join(FONTS, "nunito-%d.ttf" % w), px * S)
    d.rounded_rectangle([0, 0, W * S - 1, H * S - 1], radius=26 * S, fill=(11, 18, 48, 242), outline=(107, 77, 255, 255), width=4 * S)
    x, y = 30 * S, 24 * S
    pill = "UPDATE " + ver if ver else "UPDATE"
    pf = f(900, 17)
    pw = d.textlength(pill, font=pf)
    d.rounded_rectangle([x, y, x + pw + 28 * S, y + 32 * S], radius=16 * S, fill=(107, 77, 255, 255))
    d.text((x + 14 * S, y + 16 * S), pill, font=pf, fill=(255, 255, 255, 255), anchor="lm")
    y += 46 * S
    tf = f(900, 34)
    while d.textlength(title, font=tf) > W * S - 60 * S and tf.size > 22 * S:
        tf = ImageFont.truetype(tf.path, tf.size - S)
    d.text((x, y), title, font=tf, fill=(244, 246, 251, 255), anchor="lt")
    y += tf.size + 16 * S
    lf = f(700, 22)
    # one size for every line: the largest that fits the longest one
    while lines and max(d.textlength(ln, font=lf) for ln in lines) > W * S - x - 52 * S and lf.size > 15 * S:
        lf = ImageFont.truetype(lf.path, lf.size - S)
    avail = H * S - y - 22 * S
    step = max(30 * S, min(44 * S, avail // max(1, len(lines))))
    for ln in lines:
        cy = y + step // 2
        d.ellipse([x + 2 * S, cy - 5 * S, x + 12 * S, cy + 5 * S], fill=(47, 123, 255, 255))
        d.text((x + 24 * S, cy), ln, font=lf, fill=(170, 190, 240, 255), anchor="lm")
        y += step
    im = im.resize((W, H), Image.LANCZOS)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out, optimize=True)
    return out


if __name__ == "__main__":
    print(render())
