#!/usr/bin/env python3
"""Cable Roku 5.0.3: every Roku theme re-skins the 5.0 Prism screens (Home, Movies, TV Shows, Hubs, rails, billboard,
cards, top bar, focus, Up Next), like the web's preview/brand/themes.css.

Writes
  data/p5themes.json      one palette per Roku theme id (colors as 0xRRGGBBAA), taken from the web's
                          preview/tools/build_themes.py THEMES (same palettes as the web Prism themes); "prism" is the default.
  images/p5/w_*.png|jpg   white / grey versions of the Prism art (focus ring, rounded corners, scrims, Top 10 numerals,
                          badge, fallback cards, pills) that the app tints per theme with Poster.blendColor.
  images/p5/t/<id>_pri.png, <id>_prif.png   each theme's primary-button gradient (unfocused / focused with ring + glow).
Prism itself keeps its own pre-rendered art (tools/make_prism.py). Make Your Own and Wizarding Week (house colour) are
user colours, so they use the tinted white pills. The CABLE logo is never themed.
Run from roku-src/:  python3 tools/make_p5themes.py   (needs Pillow)"""
import importlib.util, json, os, re
from PIL import Image, ImageDraw, ImageFilter, ImageFont

R = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
P5 = os.path.join(R, "images", "p5")
TD = os.path.join(P5, "t")
os.makedirs(TD, exist_ok=True)
INTER7 = os.path.join(R, "fonts", "inter-700.ttf")
spec = importlib.util.spec_from_file_location("bt", os.path.join(R, "..", "preview", "tools", "build_themes.py"))
bt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bt)
WEB = {t["id"]: t for t in bt.THEMES}


def h2t(h):
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def col(h, a=255):
    r, g, b = h2t(h) if isinstance(h, str) else h
    return "0x%02X%02X%02X%02X" % (r, g, b, a)


def mix(a, b, w):
    A, B = h2t(a), h2t(b)
    return "#%02x%02x%02x" % tuple(int(round(A[i] + (B[i] - A[i]) * w)) for i in range(3))


def parse_color(s):
    s = s.strip()
    if s.startswith("#"):
        return h2t(s) + (255,)
    m = re.match(r"rgba?\(([^)]*)\)", s)
    if m:
        p = [x.strip() for x in m.group(1).split(",")]
        a = float(p[3]) if len(p) > 3 else 1.0
        return (int(float(p[0])), int(float(p[1])), int(float(p[2])), int(a * 255))
    raise ValueError(s)


def parse_grad(g):
    """linear-gradient(ANGdeg, c [p%], ...) -> (angle, [(t, rgba)])"""
    inner = g[g.index("(") + 1:g.rindex(")")]
    parts, depth, cur = [], 0, ""
    for ch in inner:
        if ch == "(":
            depth += 1
        if ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(cur.strip())
            cur = ""
        else:
            cur += ch
    parts.append(cur.strip())
    ang = 180.0
    if parts[0].endswith("deg"):
        ang = float(parts[0][:-3])
        parts = parts[1:]
    stops = []
    for i, p in enumerate(parts):
        m = re.match(r"(.*?)(?:\s+([\d.]+)%)?$", p)
        c = parse_color(m.group(1))
        t = float(m.group(2)) / 100 if m.group(2) else (i / max(1, len(parts) - 1))
        stops.append((t, c))
    return ang, stops


def grad_img(w, h, g):
    import math
    ang, stops = parse_grad(g)
    a = math.radians(ang)
    dx, dy = math.sin(a), -math.cos(a)
    L = abs(w * dx) + abs(h * dy)
    im = Image.new("RGBA", (w, h))
    px = im.load()
    for y in range(h):
        for x in range(w):
            t = ((x - w / 2) * dx + (y - h / 2) * dy) / L + 0.5
            t = max(0.0, min(1.0, t))
            c = stops[-1][1]
            for i in range(len(stops) - 1):
                t0, c0 = stops[i]
                t1, c1 = stops[i + 1]
                if t <= t1:
                    f = 0 if t1 == t0 else max(0.0, min(1.0, (t - t0) / (t1 - t0)))
                    c = tuple(int(c0[k] + (c1[k] - c0[k]) * f) for k in range(4))
                    break
                if t < t0:
                    c = c0
                    break
            px[x, y] = c
    return im


def rrect_mask(w, h, r):
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], r, fill=255)
    return m


def ninepatch(im, path):
    w, h = im.size
    out = Image.new("RGBA", (w + 2, h + 2), (0, 0, 0, 0))
    out.paste(im, (1, 1))
    px = out.load()
    px[1 + w // 2, 0] = (0, 0, 0, 255)
    px[0, 1 + h // 2] = (0, 0, 0, 255)
    out.save(path, optimize=True)


def save_q(im, path):
    """8-bit palette PNG with alpha (small package)"""
    q = im.quantize(colors=128, method=Image.Quantize.FASTOCTREE)
    q.save(path, optimize=True)


WHITE = (255, 255, 255)


def w_ring(path, r=14, stroke=7, glow=22):
    n = 2 * (glow + r) + 4
    ss = 4
    g = glow * ss
    big = Image.new("RGBA", (n * ss, n * ss), (0, 0, 0, 0))
    gl = Image.new("RGBA", big.size, (0, 0, 0, 0))
    ImageDraw.Draw(gl).rounded_rectangle([g, g, n * ss - g - 1, n * ss - g - 1], r * ss, outline=WHITE + (235,), width=9 * ss)
    big = Image.alpha_composite(big, gl.filter(ImageFilter.GaussianBlur(glow * ss / 2.6)))
    ImageDraw.Draw(big).rounded_rectangle([g - stroke * ss // 2, g - stroke * ss // 2, n * ss - g + stroke * ss // 2 - 1, n * ss - g + stroke * ss // 2 - 1],
                                          (r + stroke // 2) * ss, outline=WHITE + (255,), width=stroke * ss)
    hole = Image.new("L", big.size, 0)
    ImageDraw.Draw(hole).rounded_rectangle([g + stroke * ss // 2, g + stroke * ss // 2, n * ss - g - stroke * ss // 2 - 1, n * ss - g - stroke * ss // 2 - 1], max(1, r - stroke // 2) * ss, fill=255)
    a = Image.composite(Image.new("L", big.size, 0), big.split()[3], hole)
    big.putalpha(a)
    ninepatch(big.resize((n, n), Image.LANCZOS), path)


def w_corners(path, r=14):
    n = 2 * r + 4
    ss = 4
    m = rrect_mask(n * ss, n * ss, r * ss).resize((n, n), Image.LANCZOS)
    im = Image.new("RGBA", (n, n), WHITE + (255,))
    im.putalpha(Image.eval(m, lambda v: 255 - v))
    ninepatch(im, path)


def w_badge(path, r=8):
    n = 2 * r + 4
    ss = 4
    m = rrect_mask(n * ss, n * ss, r * ss).resize((n, n), Image.LANCZOS)
    im = Image.new("RGBA", (n, n), WHITE + (255,))
    im.putalpha(m)
    ninepatch(im, path)


def w_scrim_hero(path):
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
            px[x, y] = WHITE + (int(255 * min(1, a)),)
    im.save(path, optimize=True)


def w_scrim_b(path):
    im = Image.new("RGBA", (8, 128))
    for y in range(128):
        a = max(0.0, (y / 127 - .35) / .65) ** 1.3 * .9
        for x in range(8):
            im.putpixel((x, y), WHITE + (int(255 * a),))
    im.save(path, optimize=True)


def w_rank(n, path):
    s = str(n)
    f = ImageFont.truetype(INTER7, 220)
    w = int(f.getlength(s)) + 40
    h = 260
    ss = 2
    fb = ImageFont.truetype(INTER7, 220 * ss)
    txt = Image.new("L", (w * ss, h * ss), 0)
    ImageDraw.Draw(txt).text((20 * ss, -14 * ss), s, font=fb, fill=255)
    st = Image.new("L", txt.size, 0)
    ImageDraw.Draw(st).text((20 * ss, -14 * ss), s, font=fb, fill=255, stroke_width=5 * ss, stroke_fill=255)
    outline = Image.composite(st, Image.new("L", txt.size, 0), Image.eval(txt, lambda v: 255 - v))
    # outline full white, the inside a faint white wash (tinted by the theme accent it reads as a soft fill)
    a = Image.eval(txt, lambda v: int(v * .16))
    a = Image.composite(outline, a, outline)
    im = Image.new("RGBA", txt.size, WHITE + (0,))
    im.putalpha(a)
    save_q(im.resize((w, h), Image.LANCZOS), path)


def w_card(path, w, h):
    im = Image.new("L", (w, h))
    px = im.load()
    for y in range(h):
        for x in range(w):
            t = (x / w * .4 + y / h * .6)
            px[x, y] = int(255 - 105 * t)
    im.convert("RGB").save(path, quality=88)


def pill_img(body, w=280, h=72, focus=False, ring=None, glow=None):
    """body: RGBA image w x h (gradient or flat). focus: ring outline + soft glow around (18 px margin)"""
    ss = 2
    g = 18 if focus else 0
    W, H = w + 2 * g, h + 2 * g
    big = Image.new("RGBA", (W * ss, H * ss), (0, 0, 0, 0))
    if focus and glow:
        gl = Image.new("RGBA", big.size, (0, 0, 0, 0))
        ImageDraw.Draw(gl).rounded_rectangle([g * ss, g * ss, (g + w) * ss, (g + h) * ss], h * ss // 2, fill=glow + (170,))
        big = Image.alpha_composite(big, gl.filter(ImageFilter.GaussianBlur(10 * ss)))
    b = body.resize((w * ss, h * ss), Image.BILINEAR)
    m = rrect_mask(w * ss, h * ss, h * ss // 2)
    b.putalpha(Image.composite(b.split()[3], Image.new("L", b.size, 0), m))
    big.alpha_composite(b, (g * ss, g * ss))
    if focus and ring:
        ImageDraw.Draw(big).rounded_rectangle([g * ss + 1, g * ss + 1, (g + w) * ss - 2, (g + h) * ss - 2], h * ss // 2, outline=ring + (255,), width=3 * ss)
    return big.resize((W, H), Image.LANCZOS)


def palette(t):
    """web palette -> Roku colours"""
    meta = mix(t["text"], t["muted"], .5)
    return {
        "bg": col(t["bg"]), "bg2": col(t["bg2"]), "card": col(t["card"]), "card2": col(t["card2"]),
        "tx": col(t["text"]), "mut": col(t["muted"]), "faint": col(t["faint"]), "meta": col(meta),
        "ac": col(t["a1"]), "a2": col(t["a2"]), "a3": col(t["a3"]), "on": col(t["on"]), "live": col(t["live"]),
        "ring": col(t["ring"]), "rad": int(t.get("radius", 14)),
    }


def main():
    roku = json.load(open(os.path.join(R, "data", "themes.json"), encoding="utf-8"))
    out = {"_note": "GENERATED by tools/make_p5themes.py from preview/tools/build_themes.py - do not hand edit", "t": {}}
    # Prism (default): the Prism art as made by tools/make_prism.py
    out["t"]["prism"] = {"bg": "0x0B0912FF", "bg2": "0x110E19FF", "card": "0x17131FFF", "card2": "0x201A2BFF", "tx": "0xF7F5FAFF",
                         "mut": "0xB4ADC4FF", "faint": "0x8C85A0FF", "meta": "0xD9D3E6FF", "ac": "0xFF2E7EFF", "a2": "0xFF8A3DFF",
                         "a3": "0x7B4DFFFF", "on": "0xFFFFFFFF", "live": "0xFF2E7EFF", "ring": "0xFF2E7EFF", "rad": 14, "art": "prism"}
    for tid in roku["order"]:
        if tid in ("prism", "custom"):
            continue
        w = WEB.get(tid)
        if w is None:
            raise SystemExit("no web palette for Roku theme " + tid)
        p = palette(w)
        p["art"] = "t"
        out["t"][tid] = p
        if tid == "wizarding":
            # Wizarding Week buttons take the profile's house colour at run time (tinted white pills)
            p["art"] = "u"
            continue
        grad = w["grad"]
        body = grad_img(280, 72, grad)
        # full-colour PNGs: a palette PNG bands the gradients
        pill_img(body).save(os.path.join(TD, tid + "_pri.png"), optimize=True)
        ringc = h2t(w["ring"])
        pill_img(body, focus=True, ring=ringc, glow=h2t(w["ring"])).save(os.path.join(TD, tid + "_prif.png"), optimize=True)
    # tintable white art
    w_ring(os.path.join(P5, "w_ring.9.png"))
    w_corners(os.path.join(P5, "w_corners.9.png"))
    w_badge(os.path.join(P5, "w_badge.9.png"))
    w_scrim_hero(os.path.join(P5, "w_scrim_hero.png"))
    w_scrim_b(os.path.join(P5, "w_scrim_b.png"))
    for n in range(1, 11):
        w_rank(n, os.path.join(P5, "w_n%d.png" % n))
    w_card(os.path.join(P5, "w_card_p.jpg"), 200, 300)
    w_card(os.path.join(P5, "w_card_w.jpg"), 448, 252)
    white = Image.new("RGBA", (280, 72), WHITE + (255,))
    save_q(pill_img(white), os.path.join(P5, "w_pill.png"))
    save_q(pill_img(white, focus=True, ring=WHITE, glow=WHITE), os.path.join(P5, "w_pill_f.png"))
    with open(os.path.join(R, "data", "p5themes.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    print(len(out["t"]), "palettes")


if __name__ == "__main__":
    main()
