#!/usr/bin/env python3
import json, os, sys, time, io
sys.path.insert(0, '/workspace/work/cable-art')
from build import *

inv = json.load(open(A + 'inv.json'))
offp = json.load(open(A + 'cache/offpicks.json'))
wpk = json.load(open(A + 'cache/wikipicks.json'))
wland = json.load(open(A + 'cache/wikiland.json'))
wmv = json.load(open(A + 'cache/wikimv.json'))
FIXM = {'m55955', 'm66377', 'm72032', 'm66624', 'm89046', 'm89047', 'm68439', 'm71942', 'm63634', 'm110586'}
MF = A + 'out/manifest.json'
os.makedirs(A + 'out', exist_ok=True)
man = json.load(open(MF)) if os.path.exists(MF) else {}

def plan(o):
    i = o['id']
    if o['t'] == 's':
        if o['cls'].startswith('keep'): return ('keep', None)
        if i in offp: return ('official', offp[i][3])
        return ('gen', None)
    if o['cls'].startswith('keep') and i not in FIXM:
        d = wmv.get(o.get('wt') or '', {})
        if d.get('w') and d['w'] / d['h'] > 1.1:
            return ('letterbox', d.get('thumb') or d.get('orig'))
        return ('keep', None)
    if i in wpk: return ('official', wpk[i][2])
    if i in wland: return ('letterbox', wland[i][2])
    return ('gen', None)

def tex_for(o):
    p = A + 'cache/cur/%s.jpg' % o['id']
    if os.path.exists(p):
        try: return Image.open(p).convert('RGB')
        except Exception: return None
    if o['t'] == 'm' and o['img'][:2] in ('0|', '2|'):
        u = idx['pre'][int(o['img'][0])] + o['img'][2:]
        d = fetch(u)
        if d:
            open(p, 'wb').write(d)
            try: return Image.open(io.BytesIO(d)).convert('RGB')
            except Exception: return None
    return None

def main(budget=100, only=None):
    t0 = time.time(); n = 0
    for o in inv:
        if time.time() - t0 > budget: break
        if only and o['id'] not in only: continue
        if o['id'] in man and not only and not REDO: continue
        if REDO and not (man.get(o['id'], {}).get('kind') == 'gen' and not man[o['id']].get('clean')): continue
        k, src = plan(o)
        rec = {'kind': k, 'n': o['n'], 't': o['t'], 'y': o['y'], 'cls': o['cls'], 'badtvm': o.get('badtvm', False)}
        try:
            if k == 'keep':
                pass
            elif k == 'official':
                d = fetch(src)
                if not d: raise Exception('download failed ' + src)
                im = Image.open(io.BytesIO(d)).convert('RGB')
                s = slug(o['t'] + ':' + o['n'] + ':' + str(o['y']))
                save_poster(cover(im, 800, 1200, .3) if abs(im.width / im.height - 2 / 3) > .02 else im.resize((800, 1200), Image.LANCZOS), s)
                rec.update(slug=s, src=src, bd=0)
            elif k == 'letterbox':
                d = fetch(src)
                if not d: raise Exception('download failed ' + src)
                im = Image.open(io.BytesIO(d)).convert('RGB')
                s = slug(o['t'] + ':' + o['n'] + ':' + str(o['y']))
                fam = F['default']
                save_poster(letterbox_poster(im, o['n'], o['y'], fam), s)
                # the landscape key art itself is a great backdrop
                save_backdrop(cover(im, 1280, 720, .5), s)
                rec.update(slug=s, src=src, bd=1)
            else:
                tex = None if o['cls'] == 'replace:oldlogo' else tex_for(o)
                sp = spec_for(o, tex)
                s = slug(o['t'] + ':' + o['n'] + ':' + str(o['y']))
                save_poster(render_poster(sp), s)
                save_backdrop(render_backdrop(sp), s)
                save_clean(render_backdrop_clean(sp), s)
                ne = ep_cards(o, sp, s) if o['t'] == 's' else 0
                rec.update(slug=s, bd=1, clean=1, ne=ne, family=sp['family'], title=sp['title'], year=sp['year'], logo=sp['logo'] is not None)
        except Exception as e:
            rec.update(kind='error', err=str(e)[:200]); print('ERR', o['n'], e)
        man[o['id']] = rec; n += 1
        json.dump(man, open(MF + '.tmp', 'w'), indent=0); os.replace(MF + '.tmp', MF)
    json.dump(man, open(MF, 'w'), indent=0)
    left = sum(1 for o in inv if o['id'] not in man)
    print('done', n, 'left', left)

REDO = os.environ.get('REDO') == '1'
if __name__ == '__main__':
    only = set(sys.argv[1].split(',')) if len(sys.argv) > 1 else None
    main(75, only)
