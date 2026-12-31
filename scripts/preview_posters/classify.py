import json
from PIL import Image
inv=json.load(open('inv.json'))
KEEP_PORTRAIT={'s156','s353','s876','s1080'}
EVENTS_OLD={'205-live','4th-rope','czw','ecw-scifi','gcw','iwa','nxt-ple','revolver','roh','tna-ppv','wwe-ppv'}
WRONG_TVM={'s95','s245','s247','s363','s686','s758','s850','s882','s976','s1115','s207','s913','s917','s977','s747'}
BAD_TVM_NAMES={'AEW Dark','Cinematech','CZW','GCW',"I Love the '70s",'Mermaids','Scream Queens','The MacNeil/Lehrer Report','The Marvel Super Heroes','The Underdog Show','Warren Miller','X Games','Bare Knuckle'}
for o in inv:
    o['badtvm']= o['id'] in WRONG_TVM or o['n'] in BAD_TVM_NAMES
    if o['t']=='s':
        p=o['img'][:2]
        if p in ('1|','3|'):
            o['cls']='replace:wrongshow' if o['id'] in WRONG_TVM else 'keep:official'
        elif p in ('0|','2|'):
            o['cls']='keep:cover' if o['id'] in KEEP_PORTRAIT else 'replace:frame'
        elif o['img']:
            slug=o['img'].rsplit('/',1)[-1][:-4]
            o['cls']='replace:oldlogo' if slug in EVENTS_OLD else 'keep:designed'
        else:
            o['cls']='keep:official' if (o['po'] and not o['badtvm']) else 'replace:none'
    else:
        o['cls']='keep:official' if o['cur'] else 'replace:none'
json.dump(inv,open('inv.json','w'),indent=0)
import collections; print(collections.Counter((o['t'],o['cls']) for o in inv))
