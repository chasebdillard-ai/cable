import json,urllib.request,urllib.parse,time,os,re,difflib
UA={"User-Agent":"CablePreview/1.0 (github.com/chasebdillard-ai/cable; hark@users.noreply.github.com)"}
def get(u):
    for i in range(4):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read())
        except Exception as e: time.sleep(4+i*4)
inv=json.load(open('inv.json'))
FIX={'m55955','m66377','m72032','m66624','m89046','m89047','m68439','m71942','m63634','m110586'}
C='cache/wikisearch.json'; c=json.load(open(C)) if os.path.exists(C) else {}
todo=[o for o in inv if o['t']=='m' and (o['cls']=='replace:none' or o['id'] in FIX)]
t0=time.time()
for o in todo:
    if o['id'] in c: continue
    if time.time()-t0>100: break
    t=re.sub(r'\s+',' ',o['n']).strip()
    q='%s %s film'%(t,o['y'] or '')
    j=get("https://en.wikipedia.org/w/api.php?"+urllib.parse.urlencode({"action":"query","format":"json","generator":"search","gsrsearch":q,"gsrlimit":4,"prop":"pageimages|description","piprop":"thumbnail|original","pithumbsize":500,"pilicense":"any"}))
    if j is None: print('fail',o['n']); continue
    pages=sorted((j.get('query') or {}).get('pages',{}).values(),key=lambda p:p.get('index',9))
    c[o['id']]=[[p['title'],p.get('description',''),(p.get('original') or {}).get('source'),(p.get('original') or {}).get('width'),(p.get('original') or {}).get('height'),(p.get('thumbnail') or {}).get('source')] for p in pages]
    time.sleep(1.2)
json.dump(c,open(C,'w')); print(len(c),len(todo))
