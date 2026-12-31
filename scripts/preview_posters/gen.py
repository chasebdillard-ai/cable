#!/usr/bin/env python3
"""Designed Cable posters (2:3) + backdrops (16:9), Prism family look.
render_poster(spec) -> PIL RGB 800x1200 ; render_backdrop(spec) -> RGB 1280x720
spec: title, kicker, year, sub, logo (RGBA or None), fam (c1,c2), tex (PIL or None), netlogo (RGBA or None)
"""
import re, os, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops, ImageOps

R = '/workspace/work/cable-redesign/repo/'
FX = R + 'fonts/archivo-xc900.ttf'
FB = R + 'fonts/archivo-700.ttf'
FI = R + 'fonts/inter-latin.woff2'
INK = (11, 9, 18)
EMBER, MAG, VIO = (255, 138, 61), (255, 46, 126), (123, 77, 255)
_fc = {}


def font(path, size, var=None):
    k = (path, size, var)
    if k not in _fc:
        f = ImageFont.truetype(path, size)
        if var:
            try: f.set_variation_by_name(var)
            except Exception: pass
        _fc[k] = f
    return _fc[k]


PRISM = None


def prism_mark(h):
    global PRISM
    if PRISM is None:
        PRISM = Image.open('/workspace/work/cable-logo/concept-3-prism/symbol-color.png').convert('RGBA')
        PRISM = PRISM.crop(PRISM.getbbox())
    w = int(PRISM.width * h / PRISM.height)
    return PRISM.resize((w, h), Image.LANCZOS)


LOCKUP = None


def prism_lockup(h):
    global LOCKUP
    if LOCKUP is None:
        LOCKUP = Image.open('/workspace/work/cable-logo/concept-3-prism/lockup-color-on-dark.png').convert('RGBA')
        LOCKUP = LOCKUP.crop(LOCKUP.getbbox())
    w = int(LOCKUP.width * h / LOCKUP.height)
    return LOCKUP.resize((w, h), Image.LANCZOS)


# ---------- logo prep ----------
def _flood_bg(im, tol=48):
    im = im.convert('RGBA')
    w, h = im.size
    rgb = im.convert('RGB')
    mask = Image.new('L', (w, h), 0)
    seeds = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]
    marker = (1, 254, 3)
    work = rgb.copy()
    for s in seeds:
        c = work.getpixel(s)
        if c == marker: continue
        if im.getpixel(s)[3] < 20: continue
        ImageDraw.floodfill(work, s, marker, thresh=tol)
    px = work.load(); a = im.split()[3].load(); m = mask.load()
    for y in range(h):
        for x in range(w):
            if px[x, y] == marker: m[x, y] = 255
    mask = mask.filter(ImageFilter.MaxFilter(3))
    alpha = ImageChops.subtract(im.split()[3], mask)
    im.putalpha(alpha)
    return im


def prep_logo(path, whiten=None, flood=None, maxdim=900):
    im = Image.open(path)
    im = im.convert('RGBA')
    if max(im.size) > maxdim:
        im.thumbnail((maxdim, maxdim), Image.LANCZOS)
    if flood is None:
        a = im.split()[3]
        corners = [a.getpixel(p) for p in [(0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)]]
        flood = min(corners) > 200
    if flood:
        im = _flood_bg(im)
    # luminance of visible pixels
    px = list(zip(im.convert('L').getdata(), im.split()[3].getdata()))
    vis = [l for l, al in px if al > 128]
    mean = sum(vis) / max(1, len(vis))
    dark_share = sum(1 for l in vis if l < 60) / max(1, len(vis))
    if whiten is None:
        whiten = mean < 85 or dark_share > .45
    if whiten:
        r, g, b, al = im.split()
        L = im.convert('L')
        hsv = im.convert('RGB').convert('HSV')
        S = hsv.split()[1]
        # dark or unsaturated pixels -> white; saturated colours kept
        lowsat = S.point(lambda v: 255 if v < 90 else 0)
        dark = L.point(lambda v: 255 if v < 110 else 0)
        sel = ImageChops.lighter(ImageChops.multiply(lowsat, Image.new('L', im.size, 255)), dark)
        white = Image.new('RGBA', im.size, (255, 255, 255, 255))
        im2 = Image.composite(white, im, sel)
        im2.putalpha(al)
        im = im2
    bb = im.split()[3].point(lambda v: 255 if v > 24 else 0).getbbox()
    if bb: im = im.crop(bb)
    return im


# ---------- helpers ----------
def cover(im, w, h, cy=.4):
    im = im.convert('RGB')
    s = max(w / im.width, h / im.height)
    nw, nh = int(im.width * s + .5), int(im.height * s + .5)
    im = im.resize((nw, nh), Image.LANCZOS)
    x = (nw - w) // 2; y = int((nh - h) * cy)
    return im.crop((x, y, x + w, y + h))


def radial(w, h, cx, cy, r, color, alpha):
    g = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(g)
    steps = 40
    for i in range(steps, 0, -1):
        rr = r * i / steps
        v = int(alpha * (1 - i / steps) ** 1.6 * 255)
        d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=v)
    g = g.filter(ImageFilter.GaussianBlur(r / 10))
    layer = Image.new('RGB', (w, h), color)
    return layer, g


def lin_grad(w, h, stops, horizontal=True):
    """stops: list of (pos, (r,g,b))"""
    n = w if horizontal else h
    line = Image.new('RGB', (n, 1))
    p = line.load()
    for i in range(n):
        t = i / max(1, n - 1)
        for k in range(len(stops) - 1):
            if stops[k][0] <= t <= stops[k + 1][0]:
                a, b = stops[k], stops[k + 1]
                u = (t - a[0]) / max(1e-6, b[0] - a[0])
                p[i, 0] = tuple(int(a[1][j] + (b[1][j] - a[1][j]) * u) for j in range(3))
                break
    return line.resize((w, h)) if horizontal else line.transpose(Image.ROTATE_90).resize((w, h))


def vfade(w, h, a0, a1, p0=0., p1=1.):
    g = Image.new('L', (1, h))
    for y in range(h):
        t = y / max(1, h - 1)
        t = 0 if t < p0 else 1 if t > p1 else (t - p0) / max(1e-6, p1 - p0)
        g.putpixel((0, y), int((a0 + (a1 - a0) * t) * 255))
    return g.resize((w, h))


def hfade(w, h, a0, a1, p0=0., p1=1.):
    return vfade(h, w, a0, a1, p0, p1).transpose(Image.ROTATE_90).transpose(Image.FLIP_TOP_BOTTOM).resize((w, h))


def wrap(text, f, maxw, maxlines):
    words = text.split()
    lines = []; cur = ''
    for wd in words:
        t = (cur + ' ' + wd).strip()
        if f.getlength(t) <= maxw or not cur:
            cur = t
        else:
            lines.append(cur); cur = wd
    if cur: lines.append(cur)
    if len(lines) > maxlines: return None
    if any(f.getlength(l) > maxw for l in lines): return None
    return lines


def fit_title(text, maxw, maxh, smax, smin, maxlines=4, lead=.9):
    for s in range(smax, smin - 1, -4):
        f = font(FX, s)
        ls = wrap(text, f, maxw, maxlines)
        if ls and len(ls) * s * lead <= maxh:
            return f, ls, s
    f = font(FX, smin)
    ls = wrap(text, f, maxw, 6) or [text]
    return f, ls, smin


def draw_text_shadow(base, xy, text, f, fill=(255, 255, 255), anchor='la', shadow=10, spacing=0):
    w, h = base.size
    sh = Image.new('L', (w, h), 0)
    ImageDraw.Draw(sh).text(xy, text, font=f, fill=200, anchor=anchor)
    sh = sh.filter(ImageFilter.GaussianBlur(shadow))
    base.paste(Image.new('RGB', (w, h), (0, 0, 0)), (0, 0), sh.point(lambda v: int(v * .75)))
    ImageDraw.Draw(base).text(xy, text, font=f, fill=fill, anchor=anchor)


def tracked(d, xy, text, f, fill, track, anchor_center=True):
    widths = [f.getlength(c) for c in text]
    total = sum(widths) + track * (len(text) - 1)
    x, y = xy
    if anchor_center: x -= total / 2
    for c, cw in zip(text, widths):
        d.text((x, y), c, font=f, fill=fill)
        x += cw + track
    return total


def paste_logo(base, logo, box, glow=True):
    """fit logo into box (x0,y0,x1,y1), centred; returns placed bbox"""
    x0, y0, x1, y1 = [int(v) for v in box]
    bw, bh = x1 - x0, y1 - y0
    s = min(bw / logo.width, bh / logo.height)
    lw, lh = max(1, int(logo.width * s)), max(1, int(logo.height * s))
    lg = logo.resize((lw, lh), Image.LANCZOS)
    x = x0 + (bw - lw) // 2; y = y0 + (bh - lh) // 2
    if glow:
        a = lg.split()[3]
        sh = Image.new('L', base.size, 0); sh.paste(a, (x, y + 6))
        sh = sh.filter(ImageFilter.GaussianBlur(14))
        base.paste(Image.new('RGB', base.size, (0, 0, 0)), (0, 0), sh.point(lambda v: int(v * .7)))
    base.paste(lg, (x, y), lg)
    return (x, y, x + lw, y + lh)


def background(w, h, fam, tex, tex_box=None, mode='poster'):
    c1, c2 = fam
    base = Image.new('RGB', (w, h), INK)
    if tex is not None:
        t = cover(tex, w, h, .35).filter(ImageFilter.GaussianBlur(w / 28))
        t = ImageOps.autocontrast(t, cutoff=2)
        # tint toward family colour, darken
        t = Image.blend(t, Image.new('RGB', (w, h), c1), .28)
        t = t.point(lambda v: int(v * .42))
        if mode == 'poster':
            m = vfade(w, h, .95, 0., .15, .78)
        else:
            m = hfade(w, h, 0., 1., .25, .75)
        base.paste(t, (0, 0), m)
    lay, m = radial(w, h, int(w * .12), int(h * .08), int(max(w, h) * .62), c1, .55 if tex is None else .38)
    base.paste(lay, (0, 0), m)
    lay, m = radial(w, h, int(w * .95), int(h * .92), int(max(w, h) * .55), c2, .42 if tex is None else .3)
    base.paste(lay, (0, 0), m)
    # fine grain
    noise = Image.effect_noise((w // 2, h // 2), 18).resize((w, h)).convert('RGB')
    base = Image.blend(base, ImageChops.add(base, noise.point(lambda v: max(0, v - 128) // 6)), 1)
    # vignette
    v = Image.new('L', (w, h), 0)
    ImageDraw.Draw(v).rectangle((0, 0, w, h), fill=0)
    edge = vfade(w, h, .55, 0, 0, .25)
    base.paste(Image.new('RGB', (w, h), INK), (0, 0), edge)
    edge2 = vfade(w, h, 0, .85, .62, 1)
    base.paste(Image.new('RGB', (w, h), INK), (0, 0), edge2)
    return base


def accent_bar(base, x, y, w, h):
    g = lin_grad(w, h, [(0, EMBER), (.45, MAG), (1, VIO)])
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), radius=h // 2, fill=255)
    base.paste(g, (x, y), m)


def render_poster(sp):
    W, H = 800, 1200
    base = background(W, H, sp['fam'], sp.get('tex'))
    d = ImageDraw.Draw(base)
    # top: Prism accent line + kicker
    accent_bar(base, 0, 0, W, 10)
    y = 70
    if sp.get('kicker'):
        f = font(FI, 30, b'SemiBold')
        tracked(d, (W / 2, y), sp['kicker'].upper()[:34], f, (235, 228, 245), 4.5)
        y += 64
    logo = sp.get('logo')
    title = (sp.get('title') or '').upper()
    if logo is not None:
        ar = logo.width / logo.height
        lh = 300 if ar < 1.4 else 250 if ar < 2.6 else 190
        lb = paste_logo(base, logo, (90, y + 20, W - 90, y + 20 + lh))
        ty0 = lb[3] + 64
    else:
        ty0 = y + 120 if not sp.get('netlogo') else y + 40
        if sp.get('netlogo') is not None:
            nb = paste_logo(base, sp['netlogo'], (W / 2 - 150, ty0, W / 2 + 150, ty0 + 110), glow=False)
            ty0 = nb[3] + 70
    # title block
    yrs = sp.get('year') or ''
    sub = sp.get('sub') or ''
    bottom_reserved = 250
    maxh = H - bottom_reserved - ty0
    f, lines, s = fit_title(title, W - 110, maxh, 220 if logo is None else 170, 84, 4 if logo is not None else 5)
    lead = int(s * .9)
    total = lead * len(lines)
    ty = ty0 + max(0, (maxh - total) // 2 - (20 if logo is None else 40))
    if logo is not None: ty = ty0
    for ln in lines:
        draw_text_shadow(base, (W / 2, ty), ln, f, anchor='mt', shadow=12)
        ty += lead
    d = ImageDraw.Draw(base)
    ty += 26
    if yrs:
        accent_bar(base, W // 2 - 60, int(ty), 120, 8)
        ty += 30
        fy = font(FB, 64)
        draw_text_shadow(base, (W / 2, ty), yrs, fy, fill=(255, 255, 255), anchor='mt', shadow=8)
        ty += 82
    if sub:
        fs = font(FI, 30, b'Medium')
        tracked(ImageDraw.Draw(base), (W / 2, ty), sub.upper(), fs, (200, 192, 214), 3)
    # bottom: Prism mark
    pm = prism_lockup(38)
    base.paste(pm, ((W - pm.width) // 2, H - 78), pm)
    return base


def render_backdrop(sp):
    W, H = 1280, 720
    base = background(W, H, sp['fam'], sp.get('tex'), mode='backdrop')
    # left scrim for text
    base.paste(Image.new('RGB', (W, H), INK), (0, 0), hfade(W, H, .82, 0., .0, .62))
    d = ImageDraw.Draw(base)
    x0 = 96
    y = 96
    if sp.get('kicker'):
        f = font(FI, 24, b'SemiBold')
        tracked(d, (x0, y), sp['kicker'].upper()[:40], f, (235, 228, 245), 4, anchor_center=False)
        y += 52
    logo = sp.get('logo')
    if logo is not None:
        ar = logo.width / logo.height
        lh = 170 if ar < 1.4 else 140 if ar < 2.6 else 110
        lw = min(520, int(lh * ar)); lh = int(lw / ar)
        lb = paste_logo(base, logo, (x0, y, x0 + lw, y + lh))
        y = lb[3] + 36
    elif sp.get('netlogo') is not None:
        nl = sp['netlogo']; ar = nl.width / nl.height
        lh = 70; lw = min(260, int(lh * ar)); lh = int(lw / ar)
        lb = paste_logo(base, nl, (x0, y, x0 + lw, y + lh), glow=False)
        y = lb[3] + 36
    title = (sp.get('title') or '').upper()
    f, lines, s = fit_title(title, 700, H - y - 170, 150 if logo is None else 120, 56, 3)
    lead = int(s * .9)
    for ln in lines:
        draw_text_shadow(base, (x0, y), ln, f, anchor='la', shadow=12)
        y += lead
    y += 22
    if sp.get('year'):
        accent_bar(base, x0, y, 90, 7)
        draw_text_shadow(base, (x0 + 110, y - 18), sp['year'], font(FB, 44), anchor='la', shadow=6)
        y += 52
    if sp.get('sub'):
        tracked(ImageDraw.Draw(base), (x0, y + 10), sp['sub'].upper(), font(FI, 24, b'Medium'), (200, 192, 214), 3, anchor_center=False)
    pm = prism_lockup(30)
    base.paste(pm, (W - pm.width - 56, H - 72), pm)
    return base


def letterbox_poster(art, title, year, fam):
    """official landscape key art -> 2:3 poster without cropping its title"""
    W, H = 800, 1200
    base = Image.new('RGB', (W, H), INK)
    t = cover(art, W, H, .5).filter(ImageFilter.GaussianBlur(40)).point(lambda v: int(v * .45))
    base.paste(t)
    a = art.convert('RGB')
    s = (W - 60) / a.width
    aw, ah = W - 60, int(a.height * s)
    if ah > 760:
        s = 760 / a.height; aw, ah = int(a.width * s), 760
    a = a.resize((aw, ah), Image.LANCZOS)
    x, y = (W - aw) // 2, 150 + (760 - ah) // 2
    sh = Image.new('L', (W, H), 0); ImageDraw.Draw(sh).rectangle((x, y + 10, x + aw, y + ah + 10), fill=255)
    sh = sh.filter(ImageFilter.GaussianBlur(24))
    base.paste(Image.new('RGB', (W, H), (0, 0, 0)), (0, 0), sh.point(lambda v: int(v * .8)))
    base.paste(a, (x, y))
    accent_bar(base, 0, 0, W, 10)
    f, lines, sz = fit_title(title.upper(), W - 100, 220, 110, 60, 2)
    ty = y + ah + 40
    for ln in lines:
        draw_text_shadow(base, (W / 2, ty), ln, f, anchor='mt'); ty += int(sz * .9)
    if year:
        draw_text_shadow(base, (W / 2, ty + 12), str(year), font(FB, 48), anchor='mt', shadow=6)
    return base


def render_backdrop_clean(sp):
    """16:9 art with no type: texture + family light + the logo large on the right (for hero / detail backgrounds,
    where the app draws its own title on the left)"""
    W, H = 1280, 720
    base = background(W, H, sp['fam'], sp.get('tex'), mode='backdrop')
    lg = sp.get('logo') if sp.get('logo') is not None else sp.get('netlogo')
    if lg is not None:
        ar = lg.width / lg.height
        bw, bh = (420, 300) if ar < 1.6 else (520, 240)
        paste_logo(base, lg, (W - 120 - bw, (H - bh) // 2 - 30, W - 120, (H + bh) // 2 - 30))
    return base
