from yt import *
import sys, json
def playlist(pid,pages=2):
    d=post("browse",{"browseId":"VL"+pid}); v=vids(d)+lockups(d)
    for _ in range(pages-1):
        toks=[c["continuationEndpoint"]["continuationCommand"]["token"] for c in walk(d,"continuationItemRenderer",[]) if "continuationCommand" in c.get("continuationEndpoint",{})]
        if not toks: break
        d=post("browse",{"continuation":toks[-1]}); v+=vids(d)+lockups(d)
    return v
out={}
for a in sys.argv[1:]:
    k,v=a.split("=")
    if v.startswith("UC"):
        _,items=tab_all(v,"videos",2)
        items=[{"id":x["id"],"title":x["title"],"len":(x["badges"] or [""])[0],"pub":x["meta"][-1] if x["meta"] else ""} for x in items]
    else:
        items=[{"id":x["id"],"title":x["title"],"len":x.get("len") or (x.get("badges") or [""])[0],"pub":x.get("pub") or ""} for x in playlist(v)]
    out[k]=items
    print("==",k,len(items))
    for x in items[:45]: print("  ",x["id"],x["len"],"|",x["title"][:95],"|",x["pub"])
json.dump(out,open("lists_%s.json"%sys.argv[1].split("=")[0],"w"))
