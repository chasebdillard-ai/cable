#!/usr/bin/env python3
"""Build replacement artwork for Cable v5 preview into the repo (preview/art/p, preview/art/b) + manifest.
Reads inv.json (classification) and caches. Writes out/manifest.json (what was done per title)."""
import json, os, re, sys, hashlib, io, urllib.request, time, concurrent.futures as cf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen import *
from PIL import Image

A = '/workspace/work/cable-art/'
R = '/workspace/work/cable-redesign/repo/'
OUTP = R + 'preview/art/p/'; OUTB = R + 'preview/art/b/'
os.makedirs(OUTP, exist_ok=True); os.makedirs(OUTB, exist_ok=True)
UA = {"User-Agent": "CablePreview/1.0 (github.com/chasebdillard-ai/cable; hark@users.noreply.github.com)"}
idx = json.load(open(R + 'roku/v2/odx/idx.json'))

def slug(s):
    b = re.sub(r'[^a-z0-9]+', '-', s.lower().replace('&', 'and')).strip('-')[:48].strip('-')
    return b + '-' + hashlib.md5(s.encode()).hexdigest()[:5]

LOGO = {}
def logo(key):
    if key in LOGO: return LOGO[key]
    kind, name = key.split(':', 1)
    path = R + 'logos/' + name + '.png' if kind == 'repo' else A + 'cache/logos/' + name + '.png'
    KW = {'wwe': dict(flood=True, whiten=True), 'snme': dict(whiten=False), 'sls': dict(whiten=False, flood=True), 'yo': dict(whiten=False, flood=True),
          'wcw': dict(whiten=True), 'wwfblock': dict(whiten=True), 'dream2': dict(whiten=True, flood=True), 'bellator2': dict(whiten=True),
          'hbo': dict(whiten=True), 'nwa': dict(flood=True), 'wec': dict(flood=True), 'superstars': dict(flood=True), 'uswa': dict(flood=True),
          'iwa': dict(flood=True), 'xpw': dict(flood=True), 'cwa': dict(flood=True), 'aew2': dict(flood=True), 'czw2': dict(whiten=False), 'wwf': dict(whiten=False), 'ecw': dict(whiten=False)}
    im = prep_logo(path, **KW.get(name, {}))
    # safeguard: a whitened logo that became a solid slab is unreadable -> keep original colours
    a = im.split()[3].point(lambda v: 255 if v > 128 else 0)
    fill = sum(a.getdata()) / 255 / max(1, im.width * im.height)
    if fill > .8 and name not in KW:
        im2 = prep_logo(path, whiten=False)
        im = im2
    LOGO[key] = im
    return im

# family colours
F = {'ecw': ((205, 18, 30), VIO), 'wcw': ((40, 80, 230), MAG), 'wwf': ((220, 20, 40), VIO), 'wwe': ((220, 20, 40), VIO),
     'nwa': ((214, 160, 40), MAG), 'aew': ((200, 160, 60), VIO), 'roh': ((200, 20, 40), VIO), 'tna': ((220, 30, 40), VIO),
     'gcw': ((220, 30, 40), VIO), 'czw': ((240, 200, 30), MAG), 'iwa': ((200, 30, 30), VIO), 'memphis': ((255, 138, 61), MAG),
     'midsouth': ((40, 90, 210), MAG), 'xpw': ((220, 30, 40), VIO), 'indie': ((255, 46, 126), VIO), 'nxt': ((210, 170, 60), VIO),
     'mma': ((220, 40, 40), VIO), 'boxing': ((210, 160, 50), MAG), 'sports': ((30, 170, 140), VIO), 'xsports': ((120, 210, 40), MAG),
     'news': ((40, 110, 230), MAG), 'music': ((255, 46, 126), VIO), 'kids': ((30, 180, 230), MAG), 'comedy': ((255, 160, 30), MAG),
     'doc': ((60, 150, 200), VIO), 'drama': ((140, 60, 220), MAG), 'scifi': ((60, 90, 240), MAG), 'default': (MAG, VIO)}

# (regex on title, logo key or None, family, kicker, strip regex, title when nothing left)
RULES = [
    (r'^ECW\b', 'repo:ecw', 'ecw', 'Extreme Championship Wrestling', r'^ECW\s*', 'ECW'),
    (r'^WCW\b', 'wiki:wcw', 'wcw', 'World Championship Wrestling', r'^WCW\s*', ''),
    (r'^(Halloween Havoc|Starrcade)$', 'wiki:wcw', 'wcw', 'World Championship Wrestling', None, ''),
    (r'^WWF SmackDown', 'repo:wwf', 'wwf', 'World Wrestling Federation', r'^WWF SmackDown!?\s*', 'SmackDown!'),
    (r'^WWF Sunday Night Heat', 'wiki:heat', 'wwf', 'World Wrestling Federation', r'^WWF Sunday Night Heat\s*', 'Sunday Night Heat'),
    (r'^WWF Superstars', 'wiki:superstars', 'wwf', 'World Wrestling Federation', r'^WWF Superstars\s*', 'Superstars'),
    (r'^WWF\b', 'repo:wwf', 'wwf', 'World Wrestling Federation', r'^WWF\s*', ''),
    (r"^Saturday Night's Main Event", 'wiki:snme', 'wwe', 'WWE', r"^Saturday Night's Main Event", "Saturday Night's Main Event"),
    (r'^WWE 205 Live', 'wiki:205', 'wwe', 'WWE', r'^WWE 205 Live', '205 Live'),
    (r'^(WWE|The Best of WWE|History of the WWE)', 'wiki:wwe', 'wwe', 'WWE', r'^WWE\s*', ''),
    (r'^NXT\b', 'wiki:nxt2', 'nxt', 'WWE NXT', r'^NXT\s*', ''),
    (r'^NWA\b', 'wiki:nwa', 'nwa', 'National Wrestling Alliance', r'^NWA\s*', ''),
    (r'^AEW\b', 'wiki:aew2', 'aew', 'All Elite Wrestling', r'^AEW\s*', ''),
    (r'^(ROH|Ring of Honor)\b', 'wiki:roh2', 'roh', 'Ring of Honor', r'^(ROH|Ring of Honor)\s*', 'Ring of Honor Wrestling'),
    (r'^TNA\b', 'repo:tnawrestling-w', 'tna', 'Total Nonstop Action Wrestling', r'^TNA\s*', ''),
    (r'^GCW\b', 'wiki:gcw2', 'gcw', 'Game Changer Wrestling', r'^GCW\s*', 'Game Changer Wrestling'),
    (r'^CZW\b', 'wiki:czw2', 'czw', 'Combat Zone Wrestling', r'^CZW\s*', 'Combat Zone Wrestling'),
    (r'^IWA Mid-South', 'wiki:iwa', 'iwa', 'Independent Wrestling Association', r'^IWA Mid-South\s*', 'IWA Mid-South'),
    (r'^CWA Memphis', 'wiki:cwa', 'memphis', 'Continental Wrestling Association', r'^CWA\s*', ''),
    (r'^USWA Memphis', 'wiki:uswa', 'memphis', 'United States Wrestling Association', r'^USWA\s*', ''),
    (r'^Mid-South Wrestling', None, 'midsouth', 'Bill Watts presents', None, ''),
    (r'^XPW\b', 'wiki:xpw', 'xpw', 'Xtreme Pro Wrestling', r'^XPW\s*', 'Xtreme Pro Wrestling'),
    (r'^JCW\b', 'wiki:jcw', 'indie', 'Juggalo Championship Wrestling', r'^JCW\s*', 'Juggalo Championship Wrestling'),
    (r'^IWTV\b', 'wiki:iwtv', 'indie', 'Independent Wrestling TV', r'^IWTV\s*', ''),
    (r'^MLP\b', 'wiki:mlp', 'indie', 'Maple Leaf Pro Wrestling', r'^MLP\s*', ''),
    (r'^4th Rope', None, 'indie', 'Independent Wrestling', None, ''),
    (r'^Wrestling REVOLVER', 'wiki:revolver', 'indie', 'Independent Wrestling', r'^Wrestling REVOLVER\s*', 'Wrestling Revolver'),
    (r'^WWA Championship', None, 'indie', 'World Wrestling Association', None, ''),
    (r'^Wrestling TV', None, 'indie', 'Classic Wrestling', None, ''),
    (r'^DREAM\b', 'wiki:dream2', 'mma', 'Mixed Martial Arts', None, ''),
    (r'^Bellator', 'wiki:bellator2', 'mma', 'Mixed Martial Arts', r'^Bellator\s*', ''),
    (r'WEC\b', 'wiki:wec', 'mma', 'World Extreme Cagefighting', None, ''),
    (r'^HBO (Boxing|World Championship Boxing)', 'repo:hboboxing-w', 'boxing', 'HBO Sports', r'^HBO\s*', ''),
    (r'^Boxing PPV', None, 'boxing', 'Pay-Per-View', None, ''),
    (r'^Bare Knuckle', None, 'mma', 'Combat Sports', None, ''),
    (r'NCAA Final Four', None, 'sports', 'College Basketball', None, ''),
    (r'^Super Bowl', 'wiki:nfl', 'sports', 'NFL', None, ''),
    (r'Winter Olympics', 'wiki:olympics80', 'sports', 'Lake Placid', None, ''),
    (r'^X Games', 'wiki:xgames95', 'xsports', 'ESPN', None, ''),
    (r'^Monster Jam', 'wiki:monsterjam', 'xsports', 'Motorsports', r'^Monster Jam\s*', ''),
    (r'^Street League', 'wiki:sls', 'xsports', 'Skateboarding', None, ''),
    (r'^CNN Headline', 'wiki:headline', 'news', 'Cable News Archive', None, ''),
    (r'^CNN\b', 'wiki:cnn2', 'news', 'Cable News Archive', r'^CNN\s*', 'CNN'),
    (r'^(ABC News|ABC Evening|ABC World)', 'repo:abc-w', 'news', 'ABC News', None, ''),
    (r'^(NBC News|The Huntley)', 'wiki:nbcnews', 'news', 'NBC News', None, ''),
    (r'CBS News', 'wiki:cbsnews', 'news', 'CBS News', None, ''),
    (r'^(PBS NewsHour|The MacNeil)', 'wiki:pbs', 'news', 'PBS', None, ''),
    (r'^Total Request Live', 'wiki:totalrequest', 'music', 'MTV', None, ''),
    (r'^Headbangers Ball', 'wiki:headbangers', 'music', 'MTV', None, ''),
    (r'^Yo! MTV Raps', 'wiki:yo', 'music', 'MTV', None, 'Yo! MTV Raps'),
    (r'^MonsterVision', None, 'drama', 'TNT', r'^MonsterVision:\s*', ''),
    (r'^Toonami', 'wiki:toonami03', 'kids', 'Cartoon Network', None, ''),
]
NETFAM = {'Cable News': 'news', 'MTV': 'music', 'VH1': 'music', 'BET': 'music', 'Comedy Central': 'comedy', 'Cable Comedy': 'comedy', 'Mountain Dew X-Sports': 'xsports',
          'Cable Sports': 'sports', 'Cable Combat': 'mma', 'Boomerang': 'kids', 'Jetix': 'kids', 'Fox Kids': 'kids', "Kids' WB!": 'kids', 'Disney XD': 'kids', 'Nickelodeon': 'kids',
          'Toonami': 'kids', 'The WB': 'kids', 'Syfy': 'scifi', 'Lifetime': 'drama', 'A&E': 'doc', 'Animal Planet': 'doc', 'Discovery Channel': 'doc', 'Cable Guide': 'doc', 'G4': 'comedy'}
GENFAM = {'News': 'news', 'Music': 'music', 'Comedy': 'comedy', 'Sports': 'sports', 'Kids': 'kids', 'Animation': 'kids', 'Documentary': 'doc', 'Sci-Fi': 'scifi', 'Wrestling': 'indie',
          'Drama': 'drama', 'Crime': 'drama', 'Horror': 'drama', 'Thriller': 'drama', 'Action': 'drama'}

def norm(s): return re.sub(r'[^a-z0-9]+', '', re.sub(r'^the\s+', '', s.lower().replace('&', 'and')))

def netlogo(net):
    if not net or net.lower().startswith(('cable', 'free', 'x ')) or norm(net) in ('toonami', 'dc', 'sailormoon'): return None
    n = norm(net)
    alias = {'thecw': 'cw', 'cartoonnetwork': 'cn', 'discoverychannel': 'discovery', 'usanetwork': 'usa', 'mountaindewxsports': 'mtndewsports', 'harrypotterchannel': 'harrypotter',
             'theratchetnetwork': 'ratchet', 'code3network': 'code3', 'kidswb': 'kidswb', 'wwfattitudeeranetwork': 'attitude', 'czwnetwork': 'czwnetwork', 'tnawrestling': 'tnawrestling'}
    n = alias.get(n, n)
    p = R + 'logos/' + n + '-w.png'
    if os.path.exists(p):
        try: return logo('repo:' + n + '-w')
        except Exception: return None
    return None

def years_of(o):
    ys = []
    if o['t'] == 's':
        try:
            d = json.load(open(R + 'roku/v2/odx/s/%d.json' % o['k']))
            for e in d.get('e', []):
                for y in re.findall(r'\b(19[4-9]\d|20[0-3]\d)\b', e[3] if len(e) > 3 and isinstance(e[3], str) else ''):
                    ys.append(int(y))
        except Exception: pass
    m = re.search(r'\((\d{4})\s*[–-]\s*(\d{4})\)', o['n'])
    if m: return '%s – %s' % (m.group(1), m.group(2))
    if ys and o['t'] == 's':
        a, b = min(ys), max(ys)
        if b - a > 40: ys = [y for y in ys if y >= (o['y'] or a)]; a, b = min(ys), max(ys)
        return str(a) if a == b else '%d – %d' % (a, b)
    return str(o['y']) if o.get('y') else ''

def spec_for(o, tex):
    name = o['n']
    title = re.sub(r'\s*\((?:\d{4}(?:\s*[–-]\s*\d{4})?|[^)]*(?:Film|Miniseries|Original|Remaster|Unrated|dub|Dub)[^)]*)\)\s*', ' ', name).strip()
    lg = None; fam = None; kicker = ''
    for rx, lk, fm, kk, strip, empty in RULES:
        if re.search(rx, name, re.I):
            fam = fm; kicker = kk
            if lk:
                try: lg = logo(lk)
                except Exception as e: print('logo fail', lk, e); lg = None
            if strip and lg is not None:
                rest = re.sub(strip, '', title, flags=re.I).strip(' :-–')
                if not rest: rest = empty or title
                elif re.fullmatch(r'[\d\s]+', rest): rest = title
                title = rest
            break
    nl = None
    if fam is None:
        fam = NETFAM.get(o['net']) or next((GENFAM[g] for g in o['g'] if g in GENFAM), 'default')
        nl = netlogo(o['net'])
        if o['t'] == 'm':
            kicker = (o['net'] + ' Movie') if o['net'] and not o['net'].startswith(('Cable', 'Free')) else ((o['g'][0] if o['g'] else 'Feature') + ' Film')
        else:
            kicker = o['net'] if o['net'] and not o['net'].startswith(('Cable', 'Free', 'X ')) else ((o['g'][0] if o['g'] else 'Series'))
        if nl is not None and o['t'] == 's': kicker = (o['g'][0] if o['g'] else 'Series')
        if nl is not None and o['t'] == 'm': kicker = 'Movie'
    yr = years_of(o)
    sub = ''
    if o['t'] == 's':
        n = o.get('eps') or 0
        evt = fam in ('ecw', 'wcw', 'wwf', 'wwe', 'nwa', 'aew', 'roh', 'tna', 'gcw', 'czw', 'iwa', 'xpw', 'indie', 'nxt', 'mma', 'boxing') and n <= 12
        sub = ('%d %s' % (n, ('Events' if evt else 'Episodes') if n != 1 else ('Event' if evt else 'Special'))) if n else ''
    return dict(title=title, kicker=kicker, year=yr, sub=sub, logo=lg, netlogo=nl, fam=F[fam], tex=tex, family=fam)

def fetch(url):
    for i in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40).read()
        except Exception as e:
            time.sleep(3 + i * 4)
    return None

def save_poster(im, s):
    im = im.convert('RGB')
    p = im.resize((400, 600), Image.LANCZOS)
    p.save(OUTP + s + '.webp', 'WEBP', quality=80, method=6)
    p.save(OUTP + s + '.jpg', 'JPEG', quality=82, optimize=True, progressive=True)
    sm = im.resize((240, 360), Image.LANCZOS)
    sm.save(OUTP + s + '-s.jpg', 'JPEG', quality=84, optimize=True, progressive=True)

def save_backdrop(im, s):
    im = im.convert('RGB')
    b = im.resize((1280, 720), Image.LANCZOS)
    b.save(OUTB + s + '.webp', 'WEBP', quality=76, method=6)
    sm = im.resize((640, 360), Image.LANCZOS)
    sm.save(OUTB + s + '-s.jpg', 'JPEG', quality=80, optimize=True, progressive=True)


def save_clean(im, s):
    im = im.convert('RGB')
    im.resize((1280, 720), Image.LANCZOS).save(OUTB + s + '-c.webp', 'WEBP', quality=76, method=6)
    im.resize((640, 360), Image.LANCZOS).save(OUTB + s + '-c-s.jpg', 'JPEG', quality=80, optimize=True, progressive=True)

MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
def ep_when(t):
    m = re.search(r'\b(\d{1,2})[./-](\d{1,2})[./-]((?:19|20)\d\d)\b', t)
    if m:
        mo, d, y = int(m.group(1)), int(m.group(2)), m.group(3)
        if 1 <= mo <= 12 and 1 <= d <= 31: return '%s %d, %s' % (MON[mo - 1], d, y)
    m = re.findall(r'\b(19[4-9]\d|20[0-3]\d)\b', t)
    return m[-1] if m else ''

def ep_cards(o, sp, s):
    """per-episode 16:9 cards (640x360 JPEG) for event-style series: logo + title + that episode's date/year"""
    try: d = json.load(open(R + 'roku/v2/odx/s/%d.json' % o['k']))
    except Exception: return 0
    eps = d.get('e', [])
    if not eps or len(eps) > 40: return 0
    whens = [ep_when(e[3] if len(e) > 3 and isinstance(e[3], str) else '') for e in eps]
    if len(set(w for w in whens if w)) < 2: return 0
    od = R + 'preview/art/e/' + s + '/'
    os.makedirs(od, exist_ok=True)
    n = 0
    for e, w in zip(eps, whens):
        p = od + '%d.jpg' % e[0]
        sp2 = dict(sp); sp2['year'] = w or sp['year']; sp2['sub'] = ''
        render_backdrop(sp2).resize((640, 360), Image.LANCZOS).save(p, 'JPEG', quality=80, optimize=True, progressive=True)
        n += 1
    return n
