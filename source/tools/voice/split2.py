# DP splitter: choose N-1 silences so segment durations match text lengths
import numpy as np
from split import load
def gaps(x, sr=22050, thr_rel=0.012, ming=0.22):
    hop=int(sr*0.01); n=len(x)//hop
    e=np.sqrt(np.mean(x[:n*hop].reshape(n,hop)**2,axis=1))
    pk=np.percentile(np.abs(x),99.5); on=e>thr_rel*max(pk,0.1)/0.5
    idx=np.where(on)[0]; s0,s1=idx[0]*0.01,(idx[-1]+1)*0.01
    g=[]; i=idx[0]
    while i<=idx[-1]:
        if not on[i]:
            j=i
            while j<=idx[-1] and not on[j]: j+=1
            if (j-i)*0.01>=ming: g.append((i*0.01,j*0.01))
            i=j
        else: i+=1
    return s0,s1,g
def split2(f, texts):
    x=load(f); s0,s1,g=gaps(x); N=len(texts)
    if len(g)<N-1: return None
    L=np.array([len(t)+6 for t in texts],float)
    # speech-time cumulative positions of gap midpoints
    pts=[s0]+[ (a+b)/2 for a,b in g]+[s1]; G=len(pts)
    glen=[0]+[b-a for a,b in g]+[0]
    rate=(s1-s0-0.8*(N-1))/L.sum()
    INF=1e9; D=np.full((N+1,G),INF); P=np.zeros((N+1,G),int); D[0][0]=0
    for k in range(1,N+1):
        for j in range(1,G):
            if k==N and j!=G-1: continue
            if k<N and j==G-1: continue
            best=INF;bi=0
            for i in range(j):
                if D[k-1][i]>=INF: continue
                d=pts[j]-pts[i]; e=L[k-1]*rate+0.6
                c=D[k-1][i]+np.log(d/e)**2-0.8*min(glen[j],1.2)
                if c<best: best=c;bi=i
            D[k][j]=best;P[k][j]=bi
    j=G-1; cuts=[]
    for k in range(N,0,-1): i=P[k][j]; cuts.append((i,j)); j=i
    cuts=cuts[::-1]; segs=[]
    for i,j in cuts:
        a=s0 if i==0 else g[i-1][1]; b=s1 if j==G-1 else g[j-1][0]
        segs.append([a,b])
    return segs
