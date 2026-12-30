#!/usr/bin/env python3
"""Generic white 9-patches for the Make Your Own theme (tinted on device with blendColor): g_<shape>[f].9.png"""
from PIL import Image, ImageDraw, ImageFilter
import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "images", "np")
S = 4
for name, r in [("r0", 0), ("r6", 6), ("r12", 12), ("r15", 15), ("r22", 22), ("pill", 26), ("pill32", 34)]:
    for ring in (False, True):
        g = 24 if ring else 0
        box = 2 * r + 8
        W = box + 2 * g
        big = Image.new("RGBA", (W * S, W * S), (0, 0, 0, 0))
        d = ImageDraw.Draw(big)
        if ring:
            glow = Image.new("RGBA", big.size, (0, 0, 0, 0))
            ImageDraw.Draw(glow).rounded_rectangle([(g - 6) * S, (g - 6) * S, (g + box + 6) * S, (g + box + 6) * S], radius=(r + 6) * S, fill=(255, 255, 255, 120))
            big = Image.alpha_composite(big, glow.filter(ImageFilter.GaussianBlur(8 * S)))
            d = ImageDraw.Draw(big)
        d.rounded_rectangle([g * S, g * S, (g + box) * S - 1, (g + box) * S - 1], radius=r * S, fill=(255, 255, 255, 255))
        im = big.resize((W, W), Image.LANCZOS)
        c = Image.new("RGBA", (W + 2, W + 2), (0, 0, 0, 0))
        c.paste(im, (1, 1))
        px = c.load()
        a0, a1 = 1 + g + r + 1, 1 + g + box - r - 2
        for i in range(a0, a1 + 1):
            px[i, 0] = (0, 0, 0, 255)
            px[0, i] = (0, 0, 0, 255)
        c.save(os.path.join(OUT, "g_%s%s.9.png" % (name, "f" if ring else "")), optimize=True)
print("ok")
