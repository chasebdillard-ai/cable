from yt import *
import re, datetime, json, sys
from concurrent.futures import ThreadPoolExecutor
db=json.load(open("scan.json"))
def parse(m):
    mm=re.search(r"Scheduled for (\d+)/(\d+)/(\d+), (\d+):(\d+)\W+(AM|PM)",m.replace("\u202f"," "))
    if not mm: return None
    mo,d,y,h,mi,ap=mm.groups(); h=int(h)%12+(12 if ap=="PM" else 0)
    return datetime.datetime(2000+int(y),int(mo),int(d),h,int(mi))
def one(item):
    name,info=item
    try: meta,v=tab_all(info["cid"],"streams",8)
    except Exception as e: return name,[]
    res=[]
    for x in v:
        for m in x["meta"]:
            t=parse(m)
            if t: res.append((t,x["id"],x["title"],name))
    return name,res
names=sys.argv[1:] or list(db)
up=[]
with ThreadPoolExecutor(8) as ex:
    for name,res in ex.map(one,[(n,db[n]) for n in names]):
        up+=res
lo=datetime.datetime(2026,12,12,0,10); hi=datetime.datetime(2026,12,18,23,59)
sel=sorted({(t,i,ti,n) for t,i,ti,n in up if lo<=t<=hi})
for t,i,ti,n in sel: print(t.strftime("%a %m/%d %H:%M"),i,n,ti[:90])
json.dump([dict(start_et=t.isoformat(),id=i,title=ti,src=n) for t,i,ti,n in sel],open("upcoming.json","w"),indent=1)
