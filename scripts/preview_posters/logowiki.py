import json,urllib.request,urllib.parse,time,os
UA={"User-Agent":"CablePreview/1.0 (github.com/chasebdillard-ai/cable; hark@users.noreply.github.com)"}
def get(u):
    for i in range(4):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read())
        except Exception as e: time.sleep(5+i*5)
A={'ecw':'Extreme Championship Wrestling','wcw':'World Championship Wrestling','nwa':'National Wrestling Alliance','tna':'Total Nonstop Action Wrestling','czw':'Combat Zone Wrestling','iwa':'IWA Mid-South','cwa':'Continental Wrestling Association','uswa':'United States Wrestling Association','midsouth':'Mid-South Wrestling','xpw':'Xtreme Pro Wrestling','dream':'Dream (mixed martial arts)','wec':'World Extreme Cagefighting','revolver':'Wrestling Revolver','mtv':'MTV','comedycentral':'Comedy Central','abcnews':'ABC News','monsterjam':'Monster Jam','dewtour':'Dew Tour','wwe':'WWE','gcw':'Game Changer Wrestling','jcw':'Juggalo Championship Wrestling','wwa':'World Wrestling Association (Indianapolis)','fourthrope':'4th Rope Wrestling','iwtv':'Independent Wrestling TV','mlp':'Maple Leaf Pro Wrestling','hboboxing':'HBO World Championship Boxing','bellator':'Bellator MMA','cnn':'CNN','headline':'HLN (TV network)','g4':'G4 (American TV network)','snme':"Saturday Night's Main Event",'smackdown':'WWE SmackDown','heat':'Sunday Night Heat','superstars':'WWF Superstars of Wrestling','starrcade':'Starrcade','havoc':'Halloween Havoc','bash':'Bash at the Beach','fallbrawl':'Fall Brawl','uncensored':'WCW Uncensored','ww3':'World War 3 (professional wrestling)','nfl':'Super Bowl','ncaa':'NCAA Division I men\'s basketball tournament','xgames':'X Games','sls':'Street League Skateboarding','transworld':'Transworld Skateboarding','toonami':'Toonami','olympics80':'1980 Winter Olympics','nascar':'NASCAR on CBS','pbs':'PBS News Hour','totalrequest':'Total Request Live','headbangers':"Headbangers Ball",'yo':'Yo! MTV Raps','120min':'120 Minutes (TV program)','tenacious':'Tough Enough','205':'WWE 205 Live','ruthless':'Ruthless Aggression','roh':'Ring of Honor','aew':'All Elite Wrestling','nxt':'WWE NXT','sailormoon':'Sailor Moon','vh1':'VH1','ae':'A&E (TV network)','discovery':'Discovery Channel','animalplanet':'Animal Planet','tlc':'TLC (TV network)','tnt':'TNT (American TV network)','spike':'Spike (TV network)','bet':'BET','boomerang':'Boomerang (TV network)','nick':'Nickelodeon','disneyxd':'Disney XD','foxkids':'Fox Kids','kidswb':"Kids' WB",'jetix':'Jetix','syfy':'Syfy','fx':'FX (TV channel)','usa':'USA Network','abc':'American Broadcasting Company','cbs':'CBS','nbc':'NBC','upn':'UPN','thewb':'The WB','thecw':'The CW','lifetime':'Lifetime (TV network)','marvel':'Marvel Entertainment','dc':'DC Comics','owN':'Oprah Winfrey Network','mgm':'Metro-Goldwyn-Mayer','hbo':'HBO','blender':'Blender Foundation','mit':'MIT OpenCourseWare','mndew':'Mountain Dew','redbull':'Red Bull Rampage','monstervision':'MonsterVision','cky':'CKY (film series)'}
C='cache/logowiki.json'; c=json.load(open(C)) if os.path.exists(C) else {}
keys=[k for k in A if k not in c]
for x in range(0,len(keys),40):
    ks=keys[x:x+40]
    j=get("https://en.wikipedia.org/w/api.php?"+urllib.parse.urlencode({"action":"query","format":"json","prop":"pageimages","piprop":"original|name","pilicense":"any","redirects":1,"titles":"|".join(A[k] for k in ks)}))
    if not j: print('fail'); continue
    q=j['query']; m={}
    for d in q.get('normalized',[])+q.get('redirects',[]): m[d['from']]=d['to']
    pages={p['title']:p for p in q['pages'].values()}
    for k in ks:
        t=A[k]; t2=m.get(m.get(t,t),m.get(t,t)); p=pages.get(t2,{})
        o=p.get('original') or {}
        c[k]=[p.get('pageimage'),o.get('source'),o.get('width'),o.get('height')]
    time.sleep(2)
json.dump(c,open(C,'w'))
for k,v in c.items(): print(k,v[0],v[2],v[3])
