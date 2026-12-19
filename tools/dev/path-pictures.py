# Cuts the city pictures into pieces for media/ui/path. Pieces lie on plain snow, their edges go around the objects.
from PIL import Image;import numpy as np,glob,os,sys,json
OUT=sys.argv[1];os.makedirs(OUT,exist_ok=True)
CITIES='harvard oxford london edinburgh washington chicago sanfrancisco toronto'.split()
W={'d':1122,'p':887};FIRST={'d':440,'p':480}
R,SOFT=90,36;OVER=R+SOFT
TARGET=np.array([166,127,232.]);OLD=np.array([158,124,214.])
def blur(a,n):
    k=np.ones(n)/n
    for ax in (0,1):a=np.apply_along_axis(lambda v:np.convolve(np.pad(v,n//2,'edge'),k,'same')[n//2:n//2+len(v)],ax,a)
    return a
def seam(cost,y0):
    cost=np.max([np.roll(cost,s,0) for s in (-1,0,1,2,3)],0)
    # cheapest line from left to right near the row y0, on a 4 times smaller picture
    lo=(y0-R)//4;c=cost[lo:(y0+R)//4];n,w=c.shape
    c=c+np.abs(np.arange(n)-n/2)[:,None]/n*.04
    D=c.copy();B=np.zeros((n,w),int)
    for x in range(1,w):
        best=np.full(n,1e9)
        for s in (-2,-1,0,1,2):
            v=np.full(n,1e9);i=np.arange(n)+s;ok=(i>=0)&(i<n);v[ok]=D[i[ok],x-1]+abs(s)*.01
            m=v<best;best[m]=v[m];B[m,x]=(np.arange(n)+s)[m]
        D[:,x]+=best
    y=[int(D[:,-1].argmin())]
    for x in range(w-1,0,-1):y.append(B[y[-1],x])
    y=np.array(y[::-1]);return (y+lo)*4.,float(c[y,np.arange(w)].mean()),float(c[y,np.arange(w)].max())
sizes={}
P='C:/Users/erasy/Desktop/прототип cloud/media/ui/path/'
NY={'manhattan':{'d':(455,383,276,372),'p':(556,478,352,424)},'park':{'d':(445,293,328,376),'p':(528,454,410,424)},'brooklyn':{'d':(478,380,236,376),'p':(584,418,398,426)},'times':{'d':(472,340,276,376),'p':(546,462,392,462)}}
def whole(c,k):   # an old street put together again from its pieces: city, a, b, end
    hs=NY[c][k];im=Image.new('RGBA',(W[k],sum(hs)));y=0
    for n,hh in zip(('city','a','b','end'),hs):
        pc=Image.open(f'{P}{c}-{k}-{n}.webp').convert('RGBA')
        if y:im.alpha_composite(pc,(0,y-(pc.height-hh)))
        else:im.paste(pc,(0,0))
        y+=hh
    return im.convert('RGB')
for c in CITIES+list(NY):
  sizes[c]={}
  for k in 'dp':
    ny=c in NY
    im=whole(c,k) if ny else Image.open(f'src/{c}-{k}.png').convert('RGB')
    im=im.resize((W[k],round(im.height*W[k]/im.width)),Image.LANCZOS)
    a=np.asarray(im).astype(float);h,w=a.shape[:2]
    ref=np.median(a[int(h*.35):int(h*.75),int(w*.42):int(w*.58)].reshape(-1,3),0)
    diff=np.clip((np.abs(a-ref).sum(2)-70)/200,0,1)
    small=diff[:h//4*4,:w//4*4].reshape(h//4,4,w//4,4).mean((1,3))
    a=np.clip(a*(TARGET/ref),0,255)
    edge=small[:,np.r_[0:int(w*.075),int(w*.175):w//4]].mean(1);edge=np.convolve(edge,np.ones(5)/5,'same')
    cuts=[];note=[]
    hs=NY[c][k] if ny else None
    for lo,hi in ([((y-70)/h,(y+70)/h) for y in (hs[0]+hs[1],hs[0]+hs[1]+hs[2])] if ny else ((.385,.45),(.55,.645),(.70,.83))):
        s=edge[int(h*lo/4):int(h*hi/4)];y0=(int(h*lo/4)+int(s.argmin()))*4
        if c=='manhattan' and k=='p' and cuts:y0=1372   # between the kiosk and the lamps
        y,m,mx=seam(small,y0);cuts.append((y0,np.interp(np.arange(w),np.arange(len(y))*4+2,y)));note.append((y0,round(m,3),round(mx,2)))
    first=hs[0] if ny else FIRST[k];cuts=[(first,np.full(w,float(first)))]+cuts
    yy=np.arange(h)[:,None]
    names=['city','a','b','end'] if ny else ['city','a','x','b','end'];N=len(names)-1;H={}
    soft=[None]
    for y0,line in cuts[1:]:   # how many rows above the line are free, for every column: 12 to 48
        up=np.zeros(w);go=np.ones(w,bool)
        for s in range(1,49):
            go&=diff[np.clip(line.astype(int)-s,0,h-1),np.arange(w)]<.25;up+=go
        m=np.min([np.roll(up,s) for s in range(-30,31,3)],0);m=np.convolve(np.pad(m,30,'edge'),np.ones(61)/61,'valid')
        soft.append(np.clip(m,12,48)[None])
    soft[0]=np.full((1,w),float(SOFT))
    for i,n in enumerate(names):
        top=0 if i==0 else cuts[i-1][0];bot=h if i==N else cuts[i][0];H[n]=bot-top
        al=np.ones((h,w))
        if i>0:L=soft[i-1];al=np.minimum(al,np.clip((yy-cuts[i-1][1][None]+L)/L,0,1))
        if 0<i<N:L=soft[i];tied=c=='oxford' and n=='a';al=np.minimum(al,np.clip((cuts[i][1][None]+(SOFT if tied else 0)-yy)/(SOFT if tied else L),0,1))
        al=al*al*(3-2*al)
        y0=0 if i==0 else top-OVER;y1=h if i==N else bot if i==0 else bot+OVER
        px=np.dstack([a,al*255])[y0:y1].round().astype('uint8')
        (Image.fromarray(px[...,:3]) if i==0 else Image.fromarray(px,'RGBA')).save(f'{OUT}/{c+('-st' if ny else '')}-{k}-{n}.webp',quality=84,alpha_quality=80,method=6)
    sizes[c][k]=H;print(c,k,h,H,note)
    if k=='d' and not ny:
        y=int(h*.06);b=Image.fromarray(a.astype('uint8')).crop((0,y,w,y+round(w*120/466))).resize((466,120),Image.LANCZOS);b.save(f'{OUT}/{c}-bar.webp',quality=82,method=6)
# plain snow, repeats downwards without a joint
for k in 'dp':
    im=Image.open(f'src/sanfrancisco-{k}.png').convert('RGB');im=im.resize((W[k],round(im.height*W[k]/im.width)),Image.LANCZOS)
    a=np.asarray(im).astype(float);h,w=a.shape[:2]
    t=a[int(h*.37):int(h*.74),int(w*.34):int(w*.66)]
    t=np.dstack([t[...,i]-blur(t[...,i],161) for i in range(3)])
    n=90;f=np.linspace(0,1,n)[:,None,None];f=f*f*(3-2*f);body=t[:-n].copy();body[:n]=body[:n]*f+t[-n:]*(1-f)
    g=f.transpose(1,0,2);side=body[:,:-n].copy();side[:,:n]=side[:,:n]*g+body[:,-n:]*(1-g)
    t=np.concatenate([side]*6,1)[:,40:40+w]
    for nm,col in (('snow',TARGET),):
        Image.fromarray(np.clip(t+col,0,255).astype('uint8')).save(f'{OUT}/{nm}-{k}.webp',quality=80,method=6)
    print('snow',k,t.shape)
json.dump(sizes,open('sizes.json','w'))
