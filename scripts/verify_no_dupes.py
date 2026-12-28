#!/usr/bin/env python3
"""Prove no show airs on two non-Cable-branded networks (Chase's rule, 2026-12-28).

Walks every scheduled channel's real program list exactly as Roku gets it (roku/v2/ch/<id>.json: loop + overrides +
weekly blocks, back-to-back fills) for the next N days, maps every program to its show, and lists any show seen on
2+ channels outside the Cable-branded block (30-45 and any channel named "Cable ..."). Exit 1 if any.
usage: python3 scripts/verify_no_dupes.py [--days 14] [--from UNIX]
Run scripts/build_roku.py first so roku/v2 matches live.json.
"""
import json, re, sys, time, collections, unicodedata, pathlib, importlib.util
ROOT = pathlib.Path(__file__).resolve().parent.parent
args = sys.argv
DAYS = int(args[args.index('--days') + 1]) if '--days' in args else 14
FEEDS = pathlib.Path(args[args.index('--feeds') + 1]) if '--feeds' in args else ROOT / 'roku' / 'v2'
T0 = int(args[args.index('--from') + 1]) if '--from' in args else int(time.time())
T1 = T0 + DAYS * 86400
L = json.load(open(ROOT / 'live.json', encoding='utf-8'))
C = json.load(open(ROOT / 'catalog.json', encoding='utf-8'))
V, S = C['v'], C['shows']
y = {}
for i, v in enumerate(V):
    y[v[0]] = i
spec = importlib.util.spec_from_file_location('v3', ROOT / 'scripts' / 'build_roku_v3.py')
v3 = importlib.util.module_from_spec(spec); spec.loader.exec_module(v3)
progs = v3.V3._progs

def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    s = s.replace('&', ' and ')
    s = re.sub(r"\((19|20)\d\d\)", '', s)
    s = re.sub(r"\b(us|u\.s\.)\b$", '', s.strip())
    s = re.sub(r"[^a-z0-9]+", ' ', s).strip()
    s = re.sub(r"^the ", '', s)
    s = re.sub(r" the$", '', s)
    return s


def key_of_idx(i):
    k, n = _key_of_idx(i)
    return canon(k), n


def _key_of_idx(i):
    v = V[i]
    if isinstance(v[4], int) and v[4] >= 0:
        return norm(S[v[4]]['n']), S[v[4]]['n']
    t = v[1].split(' | ')[0]
    m = re.match(r"^(.*?)[\s:\-–·]+(S\d+\s*[E·x]|Season \d|\d+x\d+|Episode \d|Ep\.? ?\d)", t, re.I)
    if m and m.group(1).strip():
        t = m.group(1).strip(' -:·')
        return norm(t), t
    if v[7] == 'E' and ':' in t:
        t = t.split(':')[0].strip()
        return norm(t), t
    t = re.sub(r"\s*[\(\[](19|20)\d\d[\)\]].*$", '', t)
    return ('M:' if v[7] == 'M' else 'X:') + norm(t), t


ALIAS = {
    'twilight zone colorized': 'twilight zone', 'late night with conan o brien 19931999': 'late night with conan o brien',
    'ren and stimpy show s3': 'ren and stimpy show', 'ren and stimpy show s5': 'ren and stimpy show',
    'X:ren and stimpy show the classics': 'ren and stimpy show', 'M:ren and stimpy show the classics': 'ren and stimpy show',
    'world s wildest police videos special': 'world s wildest police videos',
    'trading spaces boys vs girls': 'trading spaces', 'kids in the hall nerdist': 'kids in the hall',
    '16 and pregnant reunion': '16 and pregnant', 'forensic files rare specials': 'forensic files',
    'george carlin stand up archive': 'george carlin', 'gold rush alaska': 'gold rush',
    'america s dumbest criminals series premiere': 'america s dumbest criminals',
    'M:wildboyz': 'wildboyz', 'X:wildboyz': 'wildboyz', 'live pd special': 'live pd', 'live pd wanted': 'live pd',
    'superman fleischer': 'superman fleischer',
}
FRANCH = ['cops', 'rescue 911', 'tna impact', 'unsolved mysteries', 'wcw monday nitro', 'wwe main event',
          'baywatch', 'wwe monday night raw', 'wwe superstars', 'wwf superstars', 'america s most wanted',
          'oprah winfrey show', 'friends', 'live pd', 'jerry springer', 'wcw thunder', 'wwe smackdown', 'monster jam',
          'south park', 'kids in the hall', 'mtv movie awards', 'andy milonakis show', 'dead at 21', 'the osbournes']


def canon(k):
    if k in ALIAS:
        return ALIAS[k]
    b = k[2:] if k[:2] in ('M:', 'X:') else k
    if 'wcw monday nitro' in b:
        return 'wcw monday nitro'
    if b.startswith('wwf smackdown') or b.startswith('wwe smackdown'):
        return 'wwe smackdown'
    for f in FRANCH:
        if b == f or b.startswith(f + ' '):
            if k[:2] == 'M:' and b != f and f in ('friends',):
                continue
            return f
    return k



def cable_branded(c):
    return 30 <= c['n'] <= 45 or c['name'].lower().startswith('cable ') or c['id'] == 'afterdark'


def key_of_prog(title, src):
    i = y.get(src)
    if i is not None:
        return key_of_idx(i)
    t = re.sub(r'\s+-\s+.*$', '', title or '')
    return canon(norm(t)), t


seen = collections.defaultdict(lambda: collections.defaultdict(float))
names, checked = {}, []
for c in L['ch']:
    if not c.get('seq') or c.get('hls') or c.get('web') or cable_branded(c):
        continue
    f = FEEDS / 'ch' / (c['id'] + '.json')
    if not f.exists():
        print('no roku feed for', c['id']); continue
    chf = json.load(open(f, encoding='utf-8'))
    n = 0
    for s, e, title, src, isov in progs(chf, T0, T1):
        if (title or '').strip() in ('Up Next', ''):  # countdown slate between scheduled shows
            continue
        k, nm = key_of_prog(title, src)
        if not k:
            continue
        names.setdefault(k, nm)
        seen[k][c['id']] += (min(e, T1) - max(s, T0)) / 3600
        n += 1
    checked.append((c['id'], n))
# live single-show feeds we don't schedule (can't change) - informational
# Chase hard rule (2026-12-28 09:55 ET): wrestling channels stay exactly as on main and wrestling shows are never dropped or
# added to fix a duplicate - those are listed for Chase to decide, not counted as failures.
WRESTLING = {'wrestlingnet', 'wwf', 'wcw', 'ecw', 'attitude', 'coliseum', 'czwnetwork', 'totaldivasbellas'}
WTERMS = re.compile(r'\b(wwe|wwf|wcw|ecw|tna|aew|roh|njpw|nwa|czw|impact|smackdown|nitro|raw|wrestl\w*|lucha|powerrr|ring of honor|total divas)\b')
def wrestling_case(k, m):
    return bool(set(m) & WRESTLING) or bool(WTERMS.search(k[2:] if k[:2] in ('M:', 'X:') else k))
alld = {k: m for k, m in seen.items() if len(m) >= 2}
wdups = {k: m for k, m in alld.items() if wrestling_case(k, m)}
dups = {k: m for k, m in alld.items() if k not in wdups}
print('window: %s UTC + %d days | channels walked: %d | programs: %d | shows: %d' % (
    time.strftime('%Y-%m-%d %H:%M', time.gmtime(T0)), DAYS, len(checked), sum(n for _, n in checked), len(seen)))
for k, m in sorted(dups.items(), key=lambda x: -sum(x[1].values())):
    print('DUPLICATE %-40s %s' % (names.get(k, k)[:40], ', '.join('%s %.1fh' % x for x in sorted(m.items(), key=lambda x: -x[1]))))
for k, m in sorted(wdups.items(), key=lambda x: -sum(x[1].values())):
    print('WRESTLING (for Chase) %-32s %s' % (names.get(k, k)[:32], ', '.join('%s %.1fh' % x for x in sorted(m.items(), key=lambda x: -x[1]))))
print('wrestling duplicates left as on main for Chase: %d' % len(wdups))
print('RESULT:', 'PASS - 0 cross-network duplicates outside Cable-branded channels' if not dups else 'FAIL - %d duplicated shows' % len(dups))
sys.exit(1 if dups else 0)
