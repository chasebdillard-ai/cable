import json,io,os,urllib.request,sys
sys.path.insert(0,'.')
from gen import cover, font, FX, FI
from PIL import Image,ImageDraw,ImageFont
R='/workspace/work/cable-redesign/repo/'
inv={o['id']:o for o in json.load(open('inv.json'))}
m=json.load(open('out/manifest.json'))
UA={"User-Agent":"CablePreview/1.0 (github.com/chasebdillard-ai/cable; hark@users.noreply.github.com)"}
def get(u):
    try: return Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read())).convert('RGB')
    except Exception as e: print('x',u,e); return None
def tcard(n,sub):
    im=Image.new('RGB',(400,600),(40,30,70)); d=ImageDraw.Draw(im)
    d.rectangle((28,24,80,30),fill=(255,46,126))
    f=ImageFont.truetype('DejaVuSans-Bold.ttf',30); y=420
    words=n.split(); line=''; lines=[]
    for w in words:
        if f.getlength(line+' '+w)>340: lines.append(line); line=w
        else: line=(line+' '+w).strip()
    lines.append(line)
    y=480-len(lines)*36
    for l in lines: d.text((28,y),l,font=f,fill='white'); y+=36
    d.text((28,y+6),str(sub),font=ImageFont.truetype('DejaVuSans.ttf',22),fill=(200,200,200))
    return im
def before(o):
    p='cache/cur/%s.jpg'%o['id']
    if o['t']=='s' and o['img'][:2] in ('0|','2|') and os.path.exists(p): return Image.open(p).convert('RGB')
    if o['t']=='s' and o['img'].startswith(('http','od/')):
        return Image.open(R+'od/posters/'+o['img'].rsplit('/',1)[1]).convert('RGB')
    if o['cur']: return get(o['cur'])
    return tcard(o['n'],o['y'] or o['net'])
def sheet(ids,out,title):
    W=4; cw=2*220+30; ch=360+40
    rows=(len(ids)+W-1)//W
    sh=Image.new('RGB',(W*cw+40,rows*ch+90),(11,9,18)); d=ImageDraw.Draw(sh)
    d.text((24,22),title,font=font(FX,46),fill='white')
    fl=ImageFont.truetype('DejaVuSans-Bold.ttf',14); fn=ImageFont.truetype('DejaVuSans.ttf',14)
    for i,k in enumerate(ids):
        o=inv[k]; v=m[k]; x=24+(i%W)*cw; y=90+(i//W)*ch
        b=before(o); b=cover(b,220,330,.3) if b else Image.new('RGB',(220,330),(60,0,0))
        a=Image.open(R+'preview/art/p/'+v['slug']+'.jpg').resize((220,330),Image.LANCZOS)
        sh.paste(b,(x,y)); sh.paste(a,(x+230,y))
        d.text((x,y+334),'BEFORE',font=fl,fill=(160,150,180)); d.text((x+230,y+334),'AFTER · '+{'gen':'designed','official':'official art','letterbox':'official, uncropped'}[v['kind']],font=fl,fill=(255,46,126))
        d.text((x,y+352),o['n'][:52],font=fn,fill='white')
    sh.save(out); print(out)
S='/workspace/work/cable-redesign/shots/'
os.makedirs(S,exist_ok=True)
sheet(['s286','s282','s1051','s364','s199','s720','s339','s1084','s991','s1100','s258','s1110','s23','s207','s449','s1094'],S+'art-wrestling.png','Wrestling & combat — before → after')
sheet(['m66560','m55955','m66624','m55811','m55817','m63634','m89046','m71844','m71898','m66496','m66710','m110586','m91661','m71132','m75868','m81433'],S+'art-movies.png','Movies — before → after')
sheet(['s170','s6','s95','s247','s686','s10','s546','s576','s811','s377','s735','s976','s1115','s583' if 's583' in m and m['s583'].get('slug') else 's584','s896','s1013'],S+'art-tv.png','TV — before → after')
