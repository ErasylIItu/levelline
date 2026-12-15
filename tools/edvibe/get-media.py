# Usage (from tools/edvibe): python -X utf8 get-media.py e01 e02 ...  (reads data/<key>.json, saves files to data/m, map in data/media-map.json)
# Downloads every picture and sound of the lessons; big pictures become JPEG (PNG only with real transparency).
import urllib.parse,json,hashlib,os,sys,io,urllib.request,concurrent.futures as cf
from PIL import Image
L=sys.argv[1:]
os.makedirs('data/m',exist_ok=True); jobs={}; cropped=[]
for k in L:
    for s in json.load(open(f'data/{k}.json',encoding='utf8'))['sections']:
        for x in s['exs']:
            e=x['ex']
            side=800 if e['Type'] in (17,38,39) else 1600
            for i in e.get('Images') or []: jobs.setdefault(i['Url'],(side,None if side==800 else i.get('UrlFull')))
            for a in e.get('Audios') or []: jobs.setdefault(a['Url'],(0,None))
            es=e.get('Essay') or {}
            if e.get('Type')==26 and es.get('ImageUrl'): jobs.setdefault(es['ImageUrl'],(1600,es.get('FullImageUrl')))
def go(it):
    url,(side,alt)=it; h=hashlib.md5(url.encode()).hexdigest()[:12]; old=[f for f in os.listdir('data/m') if f.startswith(h)]
    if old: return url,old[0]
    get=lambda u: urllib.request.urlopen(urllib.request.Request(urllib.parse.quote(u,safe=':/?=&%'),headers={'User-Agent':'Mozilla/5.0'}),timeout=60).read()
    try: r=get(url)
    except Exception as ex: return url,'ERR '+str(ex)
    if alt and not url.lower().endswith('gif'):
        # The "full" file is the same picture in better quality, unless the teacher cropped it.
        try:
            q=get(alt); A=Image.open(io.BytesIO(r)); B=Image.open(io.BytesIO(q))
            same=abs(A.width/A.height-B.width/B.height)<.02*A.width/A.height
            t=[list(Z.convert('RGB').resize((16,16)).tobytes()) for Z in (A,B)]
            diff=sum(abs(x-y) for x,y in zip(*t))/768
            if same and diff<12: r=q if B.width>=A.width else r
            else: cropped.append((url[-16:],A.size,B.size,round(diff)))
        except Exception as ex: cropped.append((url[-16:],str(ex)))
    if not side: n=h+'.mp3'; open('data/m/'+n,'wb').write(r); return url,n
    im=Image.open(io.BytesIO(r))
    if im.format=='GIF': n=h+'.gif'; open('data/m/'+n,'wb').write(r); return url,n
    im.load(); 
    if im.mode=='P': im=im.convert('RGBA')
    clear=im.mode in('RGBA','LA') and im.getchannel('A').getextrema()[0]<250
    im.thumbnail((side,side),Image.LANCZOS)
    if clear:
        bg=Image.new('RGB',im.size,'white'); bg.paste(im,mask=im.getchannel('A')); im=bg
    n=h+'.jpg'; im.convert('RGB').save('data/m/'+n,quality=84,optimize=True,progressive=True); return url,n
with cf.ThreadPoolExecutor(8) as p: res=dict(p.map(go,jobs.items()))
old=json.load(open('data/media-map.json')) if os.path.exists('data/media-map.json') else {}; old.update(res); json.dump(old,open('data/media-map.json','w'),indent=0)
bad={u:n for u,n in res.items() if n.startswith('ERR')}
sz=sum(os.path.getsize('data/m/'+f) for f in set(res.values()) if not f.startswith('ERR')); print('cropped',len(cropped),cropped[:60]); print(len(res),'files',sz//1024//1024,'MB bad',bad)
for f in sorted(os.listdir('data/m'),key=lambda f:-os.path.getsize('data/m/'+f))[:6]: print(f,os.path.getsize('data/m/'+f)//1024,'KB')
