import json,time
R='/workspace/work/cable-redesign/repo/'
m=json.load(open('out/manifest.json'))
art=json.load(open(R+'preview/art.json'))
x={}
for k,v in m.items():
    if not v.get('slug'): continue
    key=('s|%s'%v['n']) if v['t']=='s' else ('m|%s|%s'%(v['n'],v['y']))
    fl=(1 if v.get('bd') else 0)|(2 if (v.get('badtvm') or k in ('m55955','m66377','m72032','m66624','m89046','m89047','m68439','m71942','m63634','m110586')) else 0)
    fl|=(4 if v.get('clean') else 0)|(8 if v.get('ne') else 0)
    x[key]=[v['slug'],fl]
art['x']=x
art['xh']="x = replacement artwork (scripts/preview_posters, 2026-12-31). key 's|<series>' or 'm|<title>|<year>' -> [slug, flags]. Poster: art/p/<slug>.webp (400x600), .jpg (400x600), -s.jpg (240x360). flags&1: backdrop art/b/<slug>.webp (1280x720) + -s.jpg (640x360). flags&2: TVmaze/Wikipedia match was the wrong title, ignore its bg/rating/id/wiki page. flags&4: clean art without type art/b/<slug>-c.webp (1280x720) + -c-s.jpg (640x360) for hero/detail backgrounds. flags&8: per-episode cards art/e/<slug>/<episode id>.jpg (640x360, logo + title + that episode date/year). Wins over idx img / s / m."
with open(R+'preview/art.json','w') as f: json.dump(art,f,separators=(',',':'),ensure_ascii=False,sort_keys=True)
print(len(x))
