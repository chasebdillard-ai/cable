import json,urllib.request,urllib.parse,time,os,re,difflib
inv=json.load(open('inv.json'))
C='cache/tvmsearch.json'; c=json.load(open(C)) if os.path.exists(C) else {}
t0=time.time()
for o in inv:
    if o['t']!='s' or not o['cls'].startswith('replace') or o['n'] in c: continue
    if time.time()-t0>100: break
    q=re.sub(r'\s*\(.*?\)','',o['n'])
    try: j=json.loads(urllib.request.urlopen('https://api.tvmaze.com/search/shows?q='+urllib.parse.quote(q),timeout=20).read())
    except Exception as e: j=[]
    c[o['n']]=[[r['show']['id'],r['show']['name'],(r['show'].get('premiered') or '')[:4],(r['show'].get('image') or {}).get('original'),((r['show'].get('network') or r['show'].get('webChannel') or {}).get('name'))] for r in j[:6]]
    time.sleep(.5)
json.dump(c,open(C,'w'))
print(len(c))
