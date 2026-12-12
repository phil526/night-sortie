# split.py take.mp3 N -> prints segment boundaries that give exactly N speech segments
import sys, subprocess, numpy as np, json
def load(f):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', f, '-ac', '1', '-ar', '22050', '-f', 's16le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768
def segs(x, sr, gap, thr):
    hop = int(sr * 0.01); n = len(x) // hop
    e = np.sqrt(np.mean(x[:n * hop].reshape(n, hop) ** 2, axis=1))
    on = e > thr
    out = []; i = 0
    while i < n:
        if on[i]:
            j = i; last = i
            while j < n:
                if on[j]: last = j
                elif (j - last) * 0.01 > gap: break
                j += 1
            out.append([i * 0.01, (last + 1) * 0.01]); i = j
        else: i += 1
    return [s for s in out if s[1] - s[0] > 0.12]
def best(f, N):
    x = load(f); sr = 22050
    pk = np.percentile(np.abs(x), 99.5)
    for thr in (0.012, 0.018, 0.008, 0.025, 0.005):
        for gap in np.arange(0.45, 2.0, 0.05):
            s = segs(x, sr, gap, thr * max(pk, 0.1) / 0.5)
            if len(s) == N: return s, gap, thr
    return None, 0, 0
if __name__ == '__main__':
    s, g, t = best(sys.argv[1], int(sys.argv[2]))
    print(json.dumps({'ok': s is not None, 'gap': g, 'thr': t, 'segs': s}))
