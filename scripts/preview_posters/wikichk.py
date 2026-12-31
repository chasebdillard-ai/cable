import json,urllib.request,urllib.parse,time,os
UA={"User-Agent":"CablePreview/1.0 (github.com/chasebdillard-ai/cable; hark@users.noreply.github.com)"}
def get(u):
    for i in range(5):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read())
        except Exception as e: time.sleep(4+i*4)
inv=json.load(open('inv.json'))
C='cache/wikimv.json'; res=json.load(open(C)) if os.path.exists(C) else {}
ts=sorted({o['wt'] for o in inv if o['t']=='m' and o.get('wt')} - set(res))
t0=time.time()
for x in range(0,len(ts),50):
    if time.time()-t0>95: break
    q=urllib.parse.urlencode({"action":"query","format":"json","prop":"pageimages|description","piprop":"thumbnail|name|original","pithumbsize":500,"pilicense":"any","redirects":1,"titles":"|".join(ts[x:x+50])})
    j=get("https://en.wikipedia.org/w/api.php?"+q)
    if not j: print('fail'); continue
    j=j['query']; m={}
    for d in j.get('normalized',[])+j.get('redirects',[]): m[d['from']]=d['to']
    pages={p['title']:p for p in j['pages'].values()}
    for t in ts[x:x+50]:
        t2=m.get(m.get(t,t),m.get(t,t)); p=pages.get(t2,{})
        th=p.get('thumbnail') or {}; og=p.get('original') or {}
        res[t]=dict(desc=p.get('description',''),w=og.get('width') or th.get('width'),h=og.get('height') or th.get('height'),img=p.get('pageimage'),thumb=th.get('source'),orig=og.get('source'))
    time.sleep(1.5)
json.dump(res,open(C,'w')); print(len(res),len(ts))
