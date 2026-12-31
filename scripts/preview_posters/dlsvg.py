import json,urllib.request,time,os,cairosvg
UA={"User-Agent":"CablePreview/1.0 (github.com/chasebdillard-ai/cable; hark@users.noreply.github.com)"}
L=json.load(open('cache/logo_src.json'))
t0=time.time()
for k,u in L.items():
    u=u.split('?')[0]
    p='cache/logos/%s.png'%k
    if os.path.exists(p) or time.time()-t0>100: continue
    try:
        d=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read()
        if u.lower().endswith('.svg'):
            open('cache/svg/%s.svg'%k,'wb').write(d)
            cairosvg.svg2png(bytestring=d,write_to=p,output_width=1000)
        else: open(p,'wb').write(d)
    except Exception as e: print(k,str(e)[:80])
    time.sleep(1.2)
print(len(os.listdir('cache/logos')))
