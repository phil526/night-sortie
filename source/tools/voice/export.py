import json, subprocess, sys, os, numpy as np
sys.path.insert(0, '/tmp/vox/tools')
from split import load, best
from split2 import split2
ROOT='/tmp/ns/ns'; RAW='/tmp/vox/raw'; OUT=ROOT+'/public/voice'
chunks=json.load(open(ROOT+'/tools/voice/chunks.json'))
lines={l['key']:l for l in json.load(open(ROOT+'/tools/voice/lines.json'))}
SR=22050; dur={}; report=[]
def score(segs, texts):
    d=np.array([b-a for a,b in segs]); L=np.array([len(t)+8 for t in texts],float)
    if len(d)<3: return 1.0, d/L
    c=np.corrcoef(d,L)[0,1]; r=d/L; return c, r/np.median(r)
for c in chunks:
    texts=[lines[k]['text'] for k in c['keys']]
    cands=[]
    for t in 'ab':
        f=f"{RAW}/{c['name']}_{t}.mp3"
        if not os.path.exists(f): continue
        s=split2(f,texts)
        if s is None: continue
        cor,rel=score(s,texts); bad=int(np.sum((rel<0.5)|(rel>2.0)))
        cands.append((bad, float(np.std(np.log(rel))), t, s))
    if not cands: report.append(f"{c['name']}: NO TAKE"); continue
    cands.sort(); bad,ncor,t,s=cands[0]
    report.append(f"{c['name']}: take {t} spread {ncor:.2f} outliers {bad}")
    x=load(f"{RAW}/{c['name']}_{t}.mp3")
    for k,(a,b) in zip(c['keys'],s):
        i0=max(0,int((a-0.06)*SR)); i1=min(len(x),int((b+0.10)*SR))
        y=x[i0:i1].copy()
        rms=np.sqrt(np.mean(y**2))+1e-6; g=min(0.12/rms, 0.89/(np.max(np.abs(y))+1e-6)); y*=g
        fi=int(0.012*SR); fo=int(0.05*SR); y[:fi]*=np.linspace(0,1,fi); y[-fo:]*=np.linspace(1,0,fo)
        pcm=(np.clip(y,-1,1)*32767).astype(np.int16).tobytes()
        subprocess.run(['ffmpeg','-v','quiet','-y','-f','s16le','-ar',str(SR),'-ac','1','-i','-','-b:a','48k',f'{OUT}/{k}.mp3'],input=pcm,check=True)
        dur[k]=round(len(y)/SR,2)
json.dump(dur,open(ROOT+'/src/audio/voice.json','w'),separators=(',',':'))
print('\n'.join(report)); print('lines',len(dur),'of',len(lines))
