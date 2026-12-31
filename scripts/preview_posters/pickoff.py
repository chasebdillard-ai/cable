import json,re,difflib
inv=json.load(open('inv.json')); c=json.load(open('cache/tvmsearch.json'))
def n(s): return re.sub(r'^the ','',re.sub(r'[^a-z0-9 ]','',re.sub(r'\s*\(.*?\)','',s.lower()).replace('&','and'))).strip()
picks={}
for o in inv:
    if o['t']!='s' or not o['cls'].startswith('replace'): continue
    best=None
    for r in c.get(o['n'],[]):
        sid,name,yr,img,netw=r
        if not img: continue
        sim=difflib.SequenceMatcher(None,n(o['n']),n(name)).ratio()
        yok = (not o['y']) or (yr and abs(int(yr)-o['y'])<=1)
        if sim>=0.85 and yok:
            best=r; break
    if best: picks[o['id']]=best; print(o['id'],o['n'],o['y'],'->',best)
json.dump(picks,open('cache/offpicks.json','w'))
print(len(picks))
