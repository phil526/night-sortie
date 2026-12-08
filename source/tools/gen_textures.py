# Ground textures for NIGHT SORTIE: tileable (periodic) albedo + normal maps made from height fields.
# salt: cracked salt-mud flat (curled polygon plates, dark cracks). sand: wind ripples. Run: python3 tools/gen_textures.py
import numpy as np
from PIL import Image
N = 1024
rng = np.random.default_rng(7)
yy, xx = np.mgrid[0:N, 0:N] / N

def pnoise(freq, seed, octaves=4):
    """periodic value noise (fBm) on the unit torus"""
    r = np.random.default_rng(seed); out = np.zeros((N, N)); amp = 1; tot = 0
    for o in range(octaves):
        f = freq * 2 ** o
        g = r.random((f, f))
        x = xx * f; y = yy * f
        xi = np.floor(x).astype(int); yi = np.floor(y).astype(int); xf = x - xi; yf = y - yi
        u = xf * xf * (3 - 2 * xf); v = yf * yf * (3 - 2 * yf)
        a = g[yi % f, xi % f]; b = g[yi % f, (xi + 1) % f]; c = g[(yi + 1) % f, xi % f]; d = g[(yi + 1) % f, (xi + 1) % f]
        out += amp * ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v); tot += amp; amp *= 0.5
    return out / tot

def voronoi(npts, seed, warp=None):
    """periodic Voronoi on a jittered grid; returns (distance to nearest cell edge, unused, cell index)"""
    r = np.random.default_rng(seed); g = int(np.ceil(np.sqrt(npts)))
    pts = np.array([((i + 0.15 + r.random() * 0.7) / g, (j + 0.15 + r.random() * 0.7) / g) for j in range(g) for i in range(g)])
    X, Y = xx.copy(), yy.copy()
    if warp is not None: X = (X + warp[0]) % 1.0; Y = (Y + warp[1]) % 1.0
    d1 = np.full((N, N), 9.0); d2 = np.full((N, N), 9.0); i1 = np.zeros((N, N), int); i2 = np.zeros((N, N), int)
    for i, (px, py) in enumerate(pts):
        dx = X - px; dx -= np.round(dx); dy = Y - py; dy -= np.round(dy)
        d = np.sqrt(dx * dx + dy * dy)
        m = d < d1; m2 = (~m) & (d < d2)
        d2 = np.where(m, d1, np.where(m2, d, d2)); i2 = np.where(m, i1, np.where(m2, i, i2))
        d1 = np.where(m, d, d1); i1 = np.where(m, i, i1)
    a = pts[i1]; b = pts[i2]; sep = b - a; sep -= np.round(sep); L = np.sqrt((sep ** 2).sum(-1)) + 1e-6
    edge = (d2 * d2 - d1 * d1) / (2 * L)
    return edge, None, i1

def normal_map(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8))

def save(img, name, q=88):
    img.save(f'assets/tex/{name}.jpg', quality=q)

# ---------- salt flat
w = (pnoise(6, 1) - 0.5) * 0.035, (pnoise(6, 2) - 0.5) * 0.035
edge, _, idx = voronoi(120, 3, w)                              # distance to the crack
crackw = 0.0028 + pnoise(8, 4) * 0.004
crack = 1 - np.clip(edge / crackw, 0, 1)    # 1 in the crack
# plates: slightly domed, edges curl up a little right next to the crack
plate = np.clip(edge / 0.016, 0, 1); plate = plate * plate * (3 - 2 * plate)
curl = np.exp(-((edge - crackw * 1.6) / 0.004) ** 2) * 0.35
fine = pnoise(64, 5, 3)
h = plate * 0.6 + curl - crack * 1.0 + fine * 0.08
# a second, finer crack set inside big plates
fe, _, _ = voronoi(500, 6, (w[0] * 0.5, w[1] * 0.5))
fc = 1 - np.clip(fe / 0.0009, 0, 1); fc *= (pnoise(5, 7) > 0.55)
h -= fc * 0.35
cellTone = np.random.default_rng(9).random(300)[idx] * 0.08
base = 0.70 + cellTone + (pnoise(4, 10) - 0.5) * 0.18 + (fine - 0.5) * 0.08
alb = np.dstack([base * 0.93, base * 0.94, base * 0.98])
alb *= (1 - crack[..., None] * 0.82) * (1 - fc[..., None] * 0.35)
alb = np.clip(alb, 0, 1)
save(Image.fromarray((alb * 255).astype(np.uint8)), 'salt_a')
save(normal_map(h, 8), 'salt_n')

# ---------- sand ripples
wx = (pnoise(3, 11) - 0.5) * 0.25 + (pnoise(9, 12) - 0.5) * 0.05
ph = (yy + wx) * 2 * np.pi * 34 + (pnoise(5, 13) - 0.5) * 3.0
rip = np.sin(ph)
rip = np.sign(rip) * np.abs(rip) ** 0.7
# asymmetric ripples: steeper lee side
rip = rip + 0.35 * np.sin(2 * ph + 0.8)
mask = 0.55 + 0.45 * pnoise(4, 14)
grain = pnoise(128, 15, 2)
h2 = rip * mask * 0.5 + grain * 0.15 + pnoise(8, 16) * 0.3
sb = 0.62 + (pnoise(5, 17) - 0.5) * 0.12 + (grain - 0.5) * 0.07 + rip * 0.025
salb = np.dstack([sb * 1.04, sb * 0.94, sb * 0.86])
save(Image.fromarray((np.clip(salb, 0, 1) * 255).astype(np.uint8)), 'sand_a')
save(normal_map(h2, 20), 'sand_n')

# ---------- rough ground / gravel (scrub patches, cliff foot)
g1 = pnoise(48, 21, 4); stones = (pnoise(90, 22, 2) > 0.62).astype(float)
h3 = g1 * 0.5 + stones * 0.4
gb = 0.52 + (g1 - 0.5) * 0.22 + stones * 0.1
galb = np.dstack([gb * 1.02, gb * 0.94, gb * 0.88])
save(Image.fromarray((np.clip(galb, 0, 1) * 255).astype(np.uint8)), 'grit_a')
save(normal_map(h3, 14), 'grit_n')
print('ok')

# ---------- macro variation (very low frequency tone and hue drift, ~1)
m1 = pnoise(3, 31, 5); m2 = pnoise(5, 32, 4)
mb = 0.8 + (m1 - 0.5) * 0.5
mac = np.dstack([mb * (1 + (m2 - 0.5) * 0.12), mb, mb * (1 - (m2 - 0.5) * 0.12)])
save(Image.fromarray((np.clip(mac, 0, 1) * 255).astype(np.uint8)), 'macro_a')
