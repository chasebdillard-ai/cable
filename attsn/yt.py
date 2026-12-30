import json, sys, urllib.request, re
CTX={"client":{"clientName":"WEB","clientVersion":"2.20241201.00.00","hl":"en","gl":"US","timeZone":"America/New_York"}}
def post(ep, body):
    body=dict(body); body["context"]=CTX
    req=urllib.request.Request("https://www.youtube.com/youtubei/v1/"+ep, data=json.dumps(body).encode(), headers={"Content-Type":"application/json"})
    return json.load(urllib.request.urlopen(req, timeout=30))
def resolve(handle):
    r=post("navigation/resolve_url",{"url":"https://www.youtube.com/"+handle})
    try: return r["endpoint"]["browseEndpoint"]["browseId"]
    except Exception: return None
def walk(o, key, out):
    if isinstance(o, dict):
        for k,v in o.items():
            if k==key: out.append(v)
            walk(v,key,out)
    elif isinstance(o, list):
        for x in o: walk(x,key,out)
    return out
def txt(t):
    if not t: return ""
    if "simpleText" in t: return t["simpleText"]
    return "".join(r.get("text","") for r in t.get("runs",[]))
def vids(data):
    res=[]
    for v in walk(data,"videoRenderer",[]):
        d={"id":v.get("videoId"),"title":txt(v.get("title")),"len":txt(v.get("lengthText")),"pub":txt(v.get("publishedTimeText")),"views":txt(v.get("viewCountText"))}
        uv=v.get("upcomingEventData")
        if uv: d["start"]=int(uv.get("startTime",0))
        b=json.dumps(v.get("badges",[]))+json.dumps(v.get("thumbnailOverlays",[]))
        if "LIVE" in b and "DEFAULT" not in b: d["live"]=True
        if '"style": "LIVE"' in b: d["live"]=True
        res.append(d)
    for v in walk(data,"playlistVideoRenderer",[]):
        res.append({"id":v.get("videoId"),"title":txt(v.get("title")),"len":txt(v.get("lengthText")),"secs":v.get("lengthSeconds"),"pub":txt((v.get("videoInfo") or {}))})
    return res
TABS={"streams":"EgdzdHJlYW1z8gYECgJ6AA%3D%3D","videos":"EgZ2aWRlb3PyBgQKAjoA"}
def tab(cid, name):
    import urllib.parse
    return post("browse",{"browseId":cid,"params":urllib.parse.unquote(TABS[name])})
if __name__=="__main__":
    cmd=sys.argv[1]
    if cmd=="resolve":
        for h in sys.argv[2:]: print(h, resolve(h))

def strs(o, out):
    if isinstance(o, dict):
        for k,v in o.items():
            if k in ("content","text") and isinstance(v,str): out.append(v)
            else: strs(v,out)
    elif isinstance(o, list):
        for x in o: strs(x,out)
    return out
def lockups(data):
    res=[]
    for l in walk(data,"lockupViewModel",[]):
        if l.get("contentType")!="LOCKUP_CONTENT_TYPE_VIDEO": continue
        md=l.get("metadata",{}).get("lockupMetadataViewModel",{})
        title=md.get("title",{}).get("content","")
        rows=strs(md.get("metadata",{}),[])
        badges=strs(walk(l.get("contentImage",{}),"thumbnailBadgeViewModel",[]),[])
        res.append({"id":l.get("contentId"),"title":title,"meta":rows,"badges":badges})
    return res

def tab_all(cid, name, pages=3):
    d=tab(cid,name); allv=lockups(d); meta=walk(d,"channelMetadataRenderer",[])
    for _ in range(pages-1):
        toks=[c["continuationEndpoint"]["continuationCommand"]["token"] for c in walk(d,"continuationItemRenderer",[]) if "continuationEndpoint" in c and "continuationCommand" in c["continuationEndpoint"]]
        if not toks: break
        d=post("browse",{"continuation":toks[-1]})
        allv+=lockups(d)
    return (meta[0] if meta else {}), allv

def search(q):
    d=post("search",{"query":q})
    return vids(d)+lockups(d)
