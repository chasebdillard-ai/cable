import json,re,os
R='/workspace/work/cable-redesign/repo/'
i=json.load(open(R+'roku/v2/odx/idx.json')); a=json.load(open(R+'preview/art.json'))
pre=i['pre']; net=i['net']; G=i['g']
TVM="https://static.tvmaze.com/uploads/images/"
def url(s):
    if not s: return ''
    if len(s)>1 and s[1]=='|': return pre[int(s[0])]+s[2:]
    return s if s.startswith('http') else 'https://watch.cable-tv.workers.dev/'+s.lstrip('/')
def norm(s): return re.sub(r'[^a-z0-9]','',s.lower())
out=[]; seen=set()
for k,s in enumerate(i['sh']):
    key='s:'+norm(s[0])
    if key in seen or not s[5]: continue
    seen.add(key)
    ar=a['s'].get(s[0])
    out.append(dict(t='s',k=k,id='s%d'%k,n=s[0],net=net[s[1]] if s[1]>=0 else '',g=[G[x] for x in s[2] or []],y=s[3],img=s[4] or '',cur=url(s[4]) or (TVM+ar[3] if ar and ar[3] else ''),
        tvm=ar[0] if ar else 0,po=(TVM+ar[3]) if ar and ar[3] else '',bg=(TVM+ar[2]) if ar and ar[2] else '',eps=s[5]))
mseen={}
for m in i['mv']:
    key=norm(m[1])+'|'+str(m[2]); am=a['m'].get('%s|%s'%(m[1],m[2]))
    prev=mseen.get(key) or mseen.get(norm(m[1])+'|'+str(m[2]-1)) or mseen.get(norm(m[1])+'|'+str(m[2]+1)) or (mseen.get(norm(m[1])+'|0') if m[2] else None)
    if prev:
        if not prev['cur'] and am: prev['cur']=am[0]; prev['wt']=am[1]
        continue
    it=dict(t='m',ci=m[0],id='m%d'%m[0],n=m[1],y=m[2],g=[G[x] for x in m[3] or []],net=net[m[4]] if m[4]>=0 else '',img=m[5] or '',cur=am[0] if am else '',wt=am[1] if am else '')
    mseen[key]=it; out.append(it)
json.dump(out,open('inv.json','w'),indent=0)
import collections
print(len(out), collections.Counter(o['t'] for o in out))
