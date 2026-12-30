import json,re,datetime as dt
from zoneinfo import ZoneInfo
ET=ZoneInfo('America/New_York')
D=lambda s:dt.date.fromisoformat(s)
EVD={'ekSK2simxnU':'2014-02-27','raSPoXwF-ek':'2014-05-29','t4P4YjPjcX8':'2014-09-11','CSG6lqST-hc':'2014-12-11','HQXsUKjhhAU':'2015-02-11','9bClzbWfOnA':'2015-05-20','mfItWOx0wbY':'2015-08-22','WhoBAHlwvrM':'2015-10-07','lHwaNVbGSjc':'2015-12-16','woJyRmfia-M':'2016-04-01','wdZ8YdOaoNk':'2016-06-08','PkIMm6DoXsc':'2016-08-20','ZywLvctwZj8':'2016-11-19','WpYIVS7Xkxk':'2017-01-28','OwvazF54pFM':'2017-04-01','7JxX0SHrtNw':'2017-05-20','NZTv1ZnggyQ':'2017-08-19','0dA60NkBVyw':'2017-11-18','-HKBwav1vWA':'2018-01-27','PKUMW0beZ0Y':'2018-04-07','KCa3BNrHkJs':'2018-06-16','MtDGbc_Lgu0':'2018-08-18','yMdQUEiBOws':'2018-11-17','3n4_nTg2Biw':'2019-01-26','JOJkWBofJKQ':'2019-04-05','7ZgXb27F8_M':'2019-06-01','wK8bhsVVxCY':'2019-08-10','1YzVPzjHDvo':'2019-11-23','8vCoUJFUbjE':'2020-02-16','YY8F_O7ABmM':'2020-06-07','pT43lzw50Do':'2020-08-22','cPNqrn7Se3I':'2020-10-04','jdoZVVBV5Kw':'2020-12-06','Ayhn-vbbrKY':'2021-02-14','iFyw4CitczY':'2021-04-07','6FkRLpEZmOQ':'2021-04-08','jOb9QqnuGc0':'2021-06-13','HfFMnluxJ58':'2021-08-22','6AK05EB95u4':'2021-12-05','iji4v2ytG6E':'2022-04-02','WkzVpFen5UA':'2022-06-04','rJDZCqsrCjI':'2022-09-04','SyRIIOczaxU':'2022-10-22','R363bBoq9xQ':'2022-12-10','QAJGyeXt8JA':'2023-02-04','yp6zci9m00g':'2023-04-01','hkeLr1ysHaQ':'2023-05-28','H0OCQFtvQXE':'2023-07-30','merdRizP0zc':'2023-09-30','M2ZfYV4zZvk':'2023-12-09','PZXkApfEBRI':'2024-02-04','tWMferRqCmE':'2024-04-06','3mGCQCbBHIE':'2024-06-09','peoelMTwYSU':'2024-07-07','IIDlCZ40aKI':'2024-09-01','nrmgRf-hd8o':'2024-10-27','dGRl2bEOm_w':'2024-12-07','1FIMnukDgN8':'2025-02-15','zN5Ok4oa7iE':'2025-04-19','zFKvSfcD5xc':'2025-05-25','m9Tzjh9eOno':'2025-07-12','1PcSCiztgeQ':'2025-08-24','1bTBL_AaLZI':'2025-09-27','gs16-KEHdOk':'2025-10-25','jtt6REzP4dA':'2025-12-06'}
def secs(r):
    p=[int(x) for x in r.split(':')]; return p[0]*3600+p[1]*60+p[2] if len(p)==3 else p[0]*60+p[1]
MON={'jan':1,'feb':2,'mar':3,'apr':4,'may':5,'jun':6,'jul':7,'aug':8,'sep':9,'oct':10,'nov':11,'dec':12}
def pd(t):
    m=re.search(r'(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})[,.]? (\d{4})',t)
    return m and dt.date(int(m.group(3)),MON[m.group(1).lower()],int(m.group(2)))
fix={'bwdpYJM8J9M':'2021-04-27','Wr9R4xjgZ7I':'2016-02-03','Wx6aSVinZhI':'2018-02-07','xuKwlnXSFzg':'2018-02-14','uV4y0mPv71o':'2018-02-21','f0ifGzQDoUs':'2024-01-23','ULHnoXdyfhQ':'2024-01-16','iLfU5ao13m8':'2020-08-26','BQWD9Rg8BmM':'2020-04-22','2CZFziLQSfo':'2020-02-26','cxElmJJC7VU':'2020-01-22'}
items=[]
allv={}
for f in ('attsn/nxt_pl.json','attsn/nxtev_pl.json'):
    for x in json.load(open(f)): allv[x['id']]=x
for v,x in allv.items():
    if not x['badges']: continue
    s=secs(x['badges'][0])
    if v in EVD:
        name=re.sub(r'^FULL EVENT: ','',x['title']); name=re.split(r' \| | – ',name)[0].strip()
        items.append((D(EVD[v]),0,v,s,name))
    elif x['title'].startswith('FULL EPISODE'):
        d=D(fix[v]) if v in fix else pd(x['title'])
        if d and d>=dt.date(2012,6,20): items.append((d,1,v,s,'WWE NXT'))
miss=[v for v in EVD if v not in allv]; assert not miss,miss
items.sort()
raw=open('live.json').read(); L=json.loads(raw)
L['ov']=[o for o in L['ov'] if not (o['ch']=='thewb' and (o.get('src')=='WWE NXT' or str(o.get('vid','')).startswith('slate:wb-nxt')))]
day=dt.date(2026,12,13); k=0; ne=0
for d,ty,v,s,name in items:
    k+=1; st=int(dt.datetime.combine(day,dt.time(21,0),ET).timestamp()); en=st+s
    o={'ch':'thewb','vid':v,'title':f'{name} • {d.strftime("%B")} {d.day}, {d.year}','src':'WWE NXT','start':st,'end':en,'vod':True,'manual':True,'yr':d.year}
    if ty==0: o['ep']='Premium Live Event'; ne+=1
    L['ov'].append(o)
    nb=st+((s+1799)//1800)*1800
    if en<nb: L['ov'].append({'ch':'thewb','vid':f'slate:wb-nxt{k}','slate':True,'title':'Up next on The WB','src':'The WB','nosub':True,'manual':True,'logo':'logos/thewb-w.png','cd_fmt':'hh','start':en,'end':nb,'target':nb,'cd_pre':'BACK IN','cd_label':'THE WB'})
    day+=dt.timedelta(days=7)
print(k,ne,day)
# show sample around first takeover
for i,(d,ty,v,s,name) in enumerate(items):
    if ty==0 and d.year in (2014,2021) : print(i,[ (str(a),b) for a,b,_,_,b2 in []]) if False else print(i, d, name, '| prev', items[i-1][0], '| next', items[i+1][0] if i+1<len(items) else None)
ind=1 if raw.startswith('{\n') else None
json.dump(L,open('live.json','w'),ensure_ascii=False,indent=ind,separators=None if ind else (',',':'))
