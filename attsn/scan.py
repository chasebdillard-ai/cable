from yt import *
import sys, json
from concurrent.futures import ThreadPoolExecutor
chs=dict(a.split("=") for a in sys.argv[1:])
def one(item):
    name,cid=item
    try:
        d=tab(cid,"streams")
        meta=walk(d,"channelMetadataRenderer",[])
        return name,cid,(meta[0]["title"] if meta else "?"),lockups(d)
    except Exception as e: return name,cid,"ERR "+str(e),[]
db=json.load(open("scan.json")) if __import__("os").path.exists("scan.json") else {}
with ThreadPoolExecutor(8) as ex:
    for name,cid,title,v in ex.map(one, chs.items()):
        db[name]={"cid":cid,"title":title,"vids":v}
        up=[x for x in v if any("Scheduled" in m or "Premieres" in m for m in x["meta"]) or "UPCOMING" in " ".join(x["badges"]).upper()]
        live=[x for x in v if "LIVE" in " ".join(x["badges"]).upper()]
        print(f"== {name} {cid} [{title}] n={len(v)} upcoming={len(up)} live={len(live)}")
        for x in (up+live)[:12]: print("   UP",x["id"],x["meta"],x["badges"],x["title"][:80])
        for x in [y for y in v if y not in up and y not in live][:4]: print("   ",x["id"],x["meta"][-1:] ,x["badges"],x["title"][:80])
json.dump(db,open("scan.json","w"))
