# 0.20.0: the Halcyon's launch hangar, rebuilt for realism and baked.
# A detailed working hangar (deck plates and markings, ribbed bulkheads, two catwalk levels, structural columns
# and braces, roof trusses, an overhead gantry crane, a maintenance tower round the frame, ducts, pipe runs,
# cable trays, munitions racks, a tow tractor, fuel cart, crates, tool carts) whose light is baked in Cycles
# (ceiling lamps, launch lights, the control room, moonlight through the bay door, bounce) into one lightmap.
# The game draws it unlit with that lightmap: it looks lit like a real hangar and costs almost nothing (iPad).
# Blender Z-up facing -Y; three.js gets Y-up facing +Z. The frame stands at y=-2 (three z=+2).
# Run: /tmp/bvenv/bin/python tools/blender/make_hangar.py [--size 2048] [--samples 96] [--nobake]
import sys, os, math, random
sys.path.insert(0, os.path.dirname(__file__))
import bpy, bmesh
import numpy as np
from ns_kit import *
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
arg = lambda k, d: (sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d)
SIZE = int(arg('--size', 2048)); SAMPLES = int(arg('--samples', 96))
R = random.Random(7)

# palette: worn naval greys, painted safety colours
DECK = 0x3b3f45; DECK2 = 0x33363c; DECKD = 0x2a2c31; WALL = 0x565c64; WALL2 = 0x4c5259; RIB = 0x2c2f35; COL = 0x3a3e45
YEL = 0xd2a22a; BLK = 0x18191c; ORG = 0xc8602a; WHITE = 0xd8d4c8; RED = 0xa82a22; GRN = 0x2e5a3a; STEEL = 0x7a8088; RAIL = 0xb89a2a
W, H = 22.0, 13.0; Y0 = 8.0; YD = -58.0; L = Y0 - YD
def box(p, size, loc, col, bevel=0.0, rot=(0, 0, 0), **k): return plate(p, size, loc, col, bevel=bevel, rot=rot, **k)
def cyl(p, r, h, loc, col, rot=(0, 0, 0), seg=10): return cylinder(p, r, r, h, loc, col, rot=rot, seg=seg, bevel=0.0)
def vary(c, k=0.08):
    r, g, b = (c >> 16) & 255, (c >> 8) & 255, c & 255; f = 1 + (R.random() * 2 - 1) * k
    return (min(255, int(r * f)) << 16) | (min(255, int(g * f)) << 8) | min(255, int(b * f))

def rail(p, x0, y0, x1, y1, z, posts=True):
    """A safety railing from (x0,y0) to (x1,y1) at deck height z: top and mid rails, posts every 1.5 m."""
    dx, dy = x1 - x0, y1 - y0; ln = math.hypot(dx, dy); a = math.atan2(dy, dx)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    for hz in (1.05, 0.55): box(p, (ln, 0.05, 0.05), (cx, cy, z + hz), RAIL, rot=(0, 0, a))
    box(p, (ln, 0.02, 0.12), (cx, cy, z + 0.06), RAIL, rot=(0, 0, a))
    if posts:
        n = max(1, int(ln / 1.5))
        for i in range(n + 1):
            t = i / n; box(p, (0.05, 0.05, 1.08), (x0 + dx * t, y0 + dy * t, z + 0.54), RAIL)

def stairs(p, x, y, z0, z1, dirY, width=1.0):
    """A steel stair flight climbing along Y (dirY=+1/-1) from z0 to z1."""
    n = int((z1 - z0) / 0.25); run = 0.28
    for i in range(n):
        box(p, (width, 0.26, 0.04), (x, y + dirY * i * run, z0 + (i + 1) * 0.25), 0x5a5e66)
    ln = math.hypot(n * run, z1 - z0); ang = math.atan2(z1 - z0, n * run) * dirY
    for sx in (-1, 1):
        box(p, (0.06, ln, 0.24), (x + sx * width / 2, y + dirY * n * run / 2, (z0 + z1) / 2), RIB, rot=(ang, 0, 0))
        box(p, (0.05, ln, 0.05), (x + sx * width / 2, y + dirY * n * run / 2, (z0 + z1) / 2 + 1.0), RAIL, rot=(ang, 0, 0))

def ibeam(p, loc, h, rot=(0, 0, 0), col=COL, w=0.45):
    """A vertical I-beam column."""
    x, y, z = loc
    box(p, (w, 0.08, h), (x, y - w / 2 + 0.04, z), col, rot=rot); box(p, (w, 0.08, h), (x, y + w / 2 - 0.04, z), col, rot=rot)
    box(p, (0.07, w, h), (x, y, z), col, rot=rot)

def digits(p, txt, x, y, z, s, col, face):
    """Seven-segment painted digits on a wall facing +X or -X (face = +1/-1)."""
    SEG = {'0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g'}
    for i, ch in enumerate(txt):
        oy = y + (i - (len(txt) - 1) / 2) * s * 0.75 * -face
        seg = SEG.get(ch, '')
        hw, hh, t = s * 0.28, s * 0.5, s * 0.1
        defs = {'a': (0, hh, 0), 'g': (0, 0, 0), 'd': (0, -hh, 0), 'b': (hw, hh / 2, 1), 'c': (hw, -hh / 2, 1), 'e': (-hw, -hh / 2, 1), 'f': (-hw, hh / 2, 1)}
        for k in seg:
            u, v, vert = defs[k]
            if vert: box(p, (0.03, t, hh), (x, oy - u * face, z + v), col)
            else: box(p, (0.03, hw * 2, t), (x, oy - u * face, z + v), col)

def hangar():
    WEAR[0] = 0.35
    root = joint('hangar')
    # ---------------- deck
    nx = 5; pw = W / nx
    for i in range(int(L / 4)):
        y = Y0 - 2 - i * 4
        for j in range(nx):
            x = -W / 2 + pw * (j + 0.5)
            if abs(x) < 1.0: continue
            box(root, (pw - 0.06, 3.94, 0.3), (x, y, -0.15), vary(DECK if (i + j) % 2 else DECK2, 0.06), bevel=0.02)
        box(root, (1.0, 3.94, 0.18), (0, y, -0.26), BLK)                 # catapult slot
        for sx in (-1, 1): box(root, (0.12, 3.94, 0.05), (sx * 0.56, y, 0.0), STEEL)   # slot lips
        # tie-down rings (recessed) on a grid
        for xx in (-8.4, -4.2, 4.2, 8.4):
            cyl(root, 0.16, 0.04, (xx, y, 0.02), 0x2a2c30, seg=8); box(root, (0.22, 0.04, 0.03), (xx, y, 0.05), STEEL)
        # oil and tyre stains: darker patches here and there
        if R.random() < 0.45: box(root, (R.uniform(0.8, 2.2), R.uniform(0.6, 1.8), 0.01), (R.uniform(-9, 9), y + R.uniform(-1, 1), 0.006), 0x24262a, rot=(0, 0, R.uniform(0, 3)))
    # painted lines: yellow walkway borders full length, launch centre arrows towards the door
    for sx in (-1, 1):
        for x in (sx * 7.3, sx * 7.6): box(root, (0.1, L - 2, 0.012), (x, (Y0 + YD) / 2, 0.008), YEL)
        box(root, (0.14, L - 2, 0.012), (sx * 1.6, (Y0 + YD) / 2 - 8, 0.008), WHITE)
    for k in range(7):
        y = -16 - k * 6
        for sx in (-1, 1): box(root, (0.18, 1.4, 0.012), (sx * 0.55 + 0.0, y, 0.009), WHITE, rot=(0, 0, sx * 0.55))
    # hazard frame round the parked frame and the catapult shuttle
    for k in range(12):
        for sx in (-1, 1):
            box(root, (0.3, 0.9, 0.012), (sx * 4.2, 3.0 - k * 1.0, 0.009), YEL if k % 2 == 0 else BLK, rot=(0, 0, 0.6 * sx))
        box(root, (0.9, 0.3, 0.012), (-3.6 + k * 0.66, 3.6, 0.009), YEL if k % 2 == 0 else BLK, rot=(0, 0, 0.6))
    # drain grates along the walls
    for i in range(int(L / 3)):
        for sx in (-1, 1): box(root, (0.5, 2.6, 0.02), (sx * (W / 2 - 0.8), Y0 - 2 - i * 3, 0.01), 0x1c1d20)
    # ---------------- side walls
    for sx in (-1, 1):
        xw = sx * (W / 2 + 0.3)
        box(root, (0.6, L, H), (xw, (Y0 + YD) / 2, H / 2), WALL2)
        for i in range(int(L / 4) + 1):
            y = Y0 - i * 4
            # structural column (I-beam) with a footing, and recessed bulkhead panels between columns
            ibeam(root, (sx * (W / 2 - 0.25), y, H / 2), H, col=COL)
            box(root, (0.7, 0.7, 0.5), (sx * (W / 2 - 0.3), y, 0.25), YEL)
            if i < int(L / 4):
                yc = y - 2
                for zc, hc in ((1.9, 3.2), (6.6, 3.4), (10.9, 3.2)):
                    box(root, (0.12, 3.3, hc), (sx * (W / 2 - 0.05), yc, zc), vary(WALL if (i + int(zc)) % 2 else WALL2, 0.05))
                    box(root, (0.08, 3.0, hc - 0.4), (sx * (W / 2 - 0.12), yc, zc), vary(WALL, 0.07))
                # diagonal braces in the upper bay
                ang = math.atan2(3.2, 4.0)
                box(root, (0.14, math.hypot(4, 3.2), 0.18), (sx * (W / 2 - 0.35), yc, 6.6), RIB, rot=(ang if i % 2 else -ang, 0, 0))
                # vents and wall boxes
                if i % 3 == 1: box(root, (0.3, 1.2, 0.8), (sx * (W / 2 - 0.3), yc, 2.6), 0x3a4048); [box(root, (0.32, 1.1, 0.04), (sx * (W / 2 - 0.3), yc, 2.3 + q * 0.12), 0x22252a) for q in range(6)]
                if i % 4 == 2: box(root, (0.25, 0.6, 0.9), (sx * (W / 2 - 0.3), yc + 1.0, 1.4), RED); box(root, (0.27, 0.5, 0.15), (sx * (W / 2 - 0.3), yc + 1.0, 2.0), WHITE)
                if i % 4 == 0: box(root, (0.25, 0.8, 1.1), (sx * (W / 2 - 0.3), yc - 0.6, 1.3), 0x6a6e74)
        # pipe runs: a bundle low and a bundle high, with brackets
        for k, (z, c, r) in enumerate(((2.9, 0x6a5a48, 0.14), (3.25, 0x4a6070, 0.11), (3.55, 0x6a3a32, 0.09), (11.6, 0x50606a, 0.2), (12.1, 0x5a5a5a, 0.16))):
            cyl(root, r, L, (sx * (W / 2 - 0.65 - (k % 2) * 0.25), (Y0 + YD) / 2, z), c, rot=(math.pi / 2, 0, 0), seg=10)
        for i in range(int(L / 2)):
            box(root, (0.6, 0.06, 0.9), (sx * (W / 2 - 0.55), Y0 - 1 - i * 2, 3.2), RIB)
        # cable tray
        box(root, (0.5, L, 0.08), (sx * (W / 2 - 0.9), (Y0 + YD) / 2, 9.9), RIB); box(root, (0.4, L, 0.1), (sx * (W / 2 - 0.9), (Y0 + YD) / 2, 9.98), 0x202226)
        # catwalk level 1 (z 4.6) and level 2 (z 8.4): grating decks on brackets, kick plates, rails
        for z, wd in ((4.6, 1.8), (8.4, 1.4)):
            xc = sx * (W / 2 - 0.4 - wd / 2)
            box(root, (wd, L - 1, 0.08), (xc, (Y0 + YD) / 2, z), 0x3c4046)
            for i in range(int(L / 1.0)): box(root, (wd, 0.04, 0.02), (xc, Y0 - 1 - i, z + 0.05), 0x2a2d32)
            rail(root, sx * (W / 2 - 0.4 - wd), Y0 - 1, sx * (W / 2 - 0.4 - wd), YD + 2, z)
            for i in range(int(L / 4)):
                y = Y0 - 2 - i * 4; box(root, (wd, 0.12, 0.3), (xc, y, z - 0.18), RIB)
                box(root, (0.1, 0.1, math.hypot(wd, 1.2)), (sx * (W / 2 - 0.4 - wd * 0.5), y, z - 0.7), RIB, rot=(0, sx * 0.9, 0))
        # stairs between the levels, two per side
        for ys in (-22.0, -44.0):
            stairs(root, sx * (W / 2 - 1.3), ys, 0.0, 4.6, 1, 0.9)
            stairs(root, sx * (W / 2 - 1.3), ys - 8, 4.6, 8.4, 1, 0.8)
        # bay number on the wall, big painted 03 and a hazard band
        digits(root, '03', sx * (W / 2 - 0.02), -14.0, 6.6, 2.4, WHITE, -sx)
        box(root, (0.05, 8, 0.5), (sx * (W / 2 - 0.02), -14.0, 4.0), ORG)
        for k in range(16): box(root, (0.05, 0.25, 0.4), (sx * (W / 2 - 0.03), -34 + k * 0.5, 4.0), YEL if k % 2 else BLK, rot=(0.6, 0, 0))
    # ---------------- roof: trusses, crane rails, ducts
    box(root, (W + 1.2, L, 0.5), (0, (Y0 + YD) / 2, H + 0.25), 0x1c1e22)
    for i in range(int(L / 6) + 1):
        y = Y0 - 1 - i * 6
        box(root, (W, 0.3, 0.3), (0, y, H - 1.8), RIB); box(root, (W, 0.3, 0.3), (0, y, H - 0.2), RIB)
        for k in range(10):
            x = -W / 2 + 1.1 + k * 2.2; box(root, (0.12, 0.12, 1.9), (x, y, H - 1.0), RIB, rot=(0, 0.6 if k % 2 else -0.6, 0))
        # lamp housings under the truss (the lamps are separate glow objects)
    for sx in (-1, 1):
        box(root, (0.5, L, 0.6), (sx * 6.5, (Y0 + YD) / 2, H - 2.3), 0x40444a)    # crane rail girders
        box(root, (0.12, L, 0.1), (sx * 6.5, (Y0 + YD) / 2, H - 1.95), STEEL)
        cyl(root, 0.5, L, (sx * 3.4, (Y0 + YD) / 2, H - 0.9), 0x4a4e54, rot=(math.pi / 2, 0, 0), seg=12)   # ventilation ducts
        for i in range(int(L / 6)): cyl(root, 0.56, 0.14, (sx * 3.4, Y0 - 3 - i * 6, H - 0.9), 0x2e3136, rot=(math.pi / 2, 0, 0), seg=12)
    # overhead gantry crane over the frame
    yc = -6.0
    box(root, (13.6, 0.8, 0.9), (0, yc, H - 2.9), YEL, bevel=0.03)
    for k in range(9): box(root, (0.6, 0.82, 0.3), (-6 + k * 1.5, yc, H - 2.9), BLK, rot=(0, 0.7, 0))
    for sx in (-1, 1): box(root, (0.9, 1.6, 0.7), (sx * 6.5, yc, H - 2.5), 0x3a3e44)
    box(root, (1.4, 1.2, 0.8), (1.2, yc, H - 3.7), 0x3a3e44)                       # trolley
    for sx in (-0.25, 0.25): box(root, (0.04, 0.04, 3.0), (1.2 + sx, yc, H - 5.6), STEEL)   # cables
    box(root, (0.7, 0.4, 0.6), (1.2, yc, H - 7.3), YEL); cyl(root, 0.12, 0.6, (1.2, yc, H - 7.9), STEEL, seg=8)    # hook block
    # ---------------- maintenance tower round the frame (both sides, open towards the frame)
    for sx in (-1, 1):
        xo = sx * 6.6
        for dy in (-4.6, 0.6):
            for dx in (-0.9, 0.9): box(root, (0.16, 0.16, 9.2), (xo + dx, -2 + dy, 4.6), YEL)
        for z in (3.0, 6.0, 9.0):
            box(root, (2.0, 5.6, 0.1), (xo, -2.0, z), 0x3c4046)
            box(root, (2.7, 4.0, 0.1), (sx * 4.7, -2.0, z), 0x3c4046)            # walkway arm reaching to the frame
            rail(root, sx * 3.35, -4.0, sx * 3.35, 0.0, z)
            rail(root, xo + sx * 1.0, -4.8, xo + sx * 1.0, 0.8, z)
            for dy in (-2.8, 0.8): box(root, (0.12, 0.12, 2.9), (xo, -2 + dy, z - 1.45), RIB, rot=(0.0, sx * 0.6, 0))
            # tool chest and monitor on each level
            box(root, (0.6, 0.9, 0.9), (xo + sx * 0.4, -3.9, z + 0.5), RED); box(root, (0.62, 0.92, 0.06), (xo + sx * 0.4, -3.9, z + 0.98), BLK)
            box(root, (0.1, 0.8, 0.55), (xo - sx * 0.6, -0.1, z + 1.25), 0x22252a)
        stairs(root, xo + sx * 1.6, -6.5, 0.0, 3.0, 1, 0.8)
        # hanging power cables from the tower top towards the frame
        for k in range(3):
            pts = [(xo - sx * 0.5, -3.2 + k * 0.8, 8.9)]
            for t in range(1, 7):
                tt = t / 6; pts.append((xo - sx * (0.5 + 2.6 * tt), -3.2 + k * 0.8, 8.9 - math.sin(tt * math.pi) * 1.6 - tt * 1.2))
            for a, b in zip(pts, pts[1:]):
                mx, my, mz = [(a[i] + b[i]) / 2 for i in range(3)]; ln = math.dist(a, b)
                ang = math.atan2(b[2] - a[2], (b[0] - a[0]) * sx)
                box(root, (ln, 0.07, 0.07), (mx, my, mz), 0x111214, rot=(0, -ang * sx, 0))
    # ---------------- back wall, control room, blast door
    box(root, (W + 1.2, 0.6, H), (0, Y0 + 0.3, H / 2), WALL2)
    for i in range(7):
        x = -W / 2 + 1.5 + i * 3.17; ibeam(root, (x, Y0 - 0.25, H / 2), H)
    box(root, (10, 0.5, 2.2), (0, Y0 - 0.15, 9.2), 0x15181c)                        # control window frame
    for k in range(5): box(root, (0.12, 0.55, 2.0), (-4 + k * 2, Y0 - 0.35, 9.2), RIB)
    box(root, (11, 2.2, 0.15), (0, Y0 - 1.2, 7.9), 0x3c4046); rail(root, -5.5, Y0 - 2.3, 5.5, Y0 - 2.3, 7.9)
    stairs(root, 6.5, Y0 - 9.0, 0.0, 4.6, 1, 1.0)
    box(root, (8.4, 0.4, 6.2), (0, Y0 - 0.1, 3.1), 0x4a5058)                         # blast door
    for k in range(8): box(root, (0.6, 0.42, 0.25), (-3.6 + k * 1.03, Y0 - 0.12, 0.4), YEL if k % 2 == 0 else BLK, rot=(0, 0.6, 0))
    box(root, (0.1, 0.44, 6.2), (0, Y0 - 0.14, 3.1), BLK)
    for sx in (-1, 1): box(root, (0.6, 0.6, 6.6), (sx * 4.5, Y0 - 0.2, 3.3), YEL)
    digits(root, '03', 0, Y0 - 0.32, 11.3, 1.4, WHITE, 1) if False else None
    for k, c in enumerate((ORG, WHITE, ORG)): box(root, (2.2, 0.05, 0.35), (-7.2, Y0 - 0.32, 6.6 - k * 0.5), c)
    # ---------------- the bay door end
    for sx in (-1, 1):
        box(root, (2.4, 1.8, H), (sx * (W / 2 - 1.0), YD, H / 2), RIB, bevel=0.05)
        for k in range(7): box(root, (0.1, 1.82, 1.0), (sx * (W / 2 - 2.25), YD, 0.9 + k * 1.8), YEL if k % 2 == 0 else BLK, rot=(0, 0.6, 0))
        box(root, (3.4, 0.9, H - 0.4), (sx * (W / 2 + 1.6), YD - 0.6, H / 2), 0x585e68, bevel=0.05)
    box(root, (W, 2.0, 1.8), (0, YD, H - 0.9), RIB, bevel=0.05)
    # deck lip outside the door, the catapult run continuing into the night
    for i in range(4): box(root, (W - 2, 3.9, 0.3), (0, YD - 2.5 - i * 4, -0.15), vary(DECKD, 0.05))
    # ---------------- equipment on the deck
    def crate(x, y, z, s, c, rz=0.0):
        box(root, (s, s * 0.8, s * 0.7), (x, y, z + s * 0.35), c, bevel=0.02, rot=(0, 0, rz))
        box(root, (s + 0.02, 0.06, s * 0.72), (x, y, z + s * 0.35), BLK, rot=(0, 0, rz))
    for sx in (-1, 1):
        # munitions racks: giant rifle magazines and missile pods
        for k in range(3):
            y = -20 - k * 2.2
            box(root, (1.6, 1.8, 0.12), (sx * 8.6, y, 1.6), RIB); box(root, (1.6, 1.8, 0.12), (sx * 8.6, y, 0.1), RIB)
            for q in range(2): box(root, (0.12, 0.12, 1.6), (sx * (8.6 - 0.75 + q * 1.5), y - 0.85, 0.85), RIB); box(root, (0.12, 0.12, 1.6), (sx * (8.6 - 0.75 + q * 1.5), y + 0.85, 0.85), RIB)
            for q in range(3): box(root, (0.4, 0.55, 1.2), (sx * 8.6 + (q - 1) * 0.48, y, 0.78), 0x4a4e3e, bevel=0.03)
            box(root, (1.2, 1.4, 0.6), (sx * 8.6, y, 2.0), 0x56605a, bevel=0.04)
            for q in range(4): cyl(root, 0.12, 0.05, (sx * 8.6 + (q % 2 - 0.5) * 0.5, y + (q // 2 - 0.5) * 0.6 - 0.7, 2.0), BLK, rot=(math.pi / 2, 0, 0), seg=8)
        # crate stacks
        for k in range(4): crate(sx * (8.8 - (k % 2) * 1.3), -30 - (k // 2) * 1.4, 0, 1.1, vary(GRN, 0.1), R.uniform(-0.1, 0.1))
        crate(sx * 8.8, -30, 0.77, 1.0, vary(0x5a5a48, 0.1))
        # tool carts and gas bottles near the tower
        box(root, (0.9, 0.5, 0.8), (sx * 4.4, 4.6, 0.5), RED, bevel=0.02); box(root, (0.92, 0.52, 0.05), (sx * 4.4, 4.6, 0.92), STEEL)
        for q in range(3): cyl(root, 0.11, 1.3, (sx * (9.6 - q * 0.26), 3.4, 0.65), [0x2a5a3a, 0x9a9a9a, 0x5a2a2a][q], seg=8)
        # hose reel
        cyl(root, 0.6, 0.4, (sx * 9.8, -10, 0.8), RED, rot=(0, math.pi / 2, 0), seg=12); cyl(root, 0.25, 0.42, (sx * 9.8, -10, 0.8), 0x222222, rot=(0, math.pi / 2, 0), seg=10)
    # tow tractor
    box(root, (2.2, 3.4, 0.8), (-6.8, -38, 0.75), YEL, bevel=0.06); box(root, (1.6, 1.2, 0.9), (-6.8, -37, 1.5), 0x2a2c30, bevel=0.05)
    for q in range(4): cyl(root, 0.4, 0.3, (-6.8 + (q % 2 - 0.5) * 2.3, -38 + (q // 2 - 0.5) * 2.2, 0.4), BLK, rot=(0, math.pi / 2, 0), seg=12)
    # fuel cart with a hose
    box(root, (1.8, 3.6, 1.4), (7.0, -46, 1.0), 0x707478, bevel=0.08); cyl(root, 0.62, 3.2, (7.0, -46, 1.5), 0x8a8e92, rot=(math.pi / 2, 0, 0), seg=14)
    box(root, (0.4, 3.62, 0.1), (7.0, -46, 2.13), RED)
    finalize(root)
    # ---------------- lamps the game drives (separate glow objects)
    n = 0
    for i in range(int(L / 6)):
        for sx in (-1, 1):
            y = Y0 - 4 - i * 6
            glow(root, 'lamp%d' % n, (1.6, 0.5, 0.08), (sx * 4.8, y, H - 2.05), 0xfff0d8); n += 1
    for i in range(10):
        for sx, side in ((-1, 'L'), (1, 'R')):
            glow(root, 'll%s%d' % (side, i), (0.15, 0.7, 0.45), (sx * (W / 2 - 0.5), Y0 - 14 - i * 5, 1.4), 0xff2010)
    glow(root, 'ctrl', (9.6, 0.05, 1.9), (0, Y0 - 0.42, 9.2), 0x60ffb0)
    # beacons on the tower tops (amber)
    for sx in (-1, 1): glow(root, 'bcn%d' % (sx > 0), (0.25, 0.25, 0.25), (sx * 6.6, -2, 9.45), 0xffa020)
    return root, n

def bake(root, nlamps):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SAMPLES
    sc.cycles.max_bounces = 4; sc.cycles.diffuse_bounces = 3; sc.cycles.use_denoising = False
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.02, 0.025, 0.045, 1); bg.inputs[1].default_value = 1.0
    def light(kind, loc, energy, col, size=None, rot=(0, 0, 0)):
        ld = bpy.data.lights.new('L', kind); ld.energy = energy; ld.color = col
        if kind == 'AREA' and size: ld.shape = 'RECTANGLE'; ld.size, ld.size_y = size
        if kind == 'POINT': ld.shadow_soft_size = 0.2
        o = bpy.data.objects.new('L', ld); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = rot
    for i in range(int(L / 6)):
        for sx in (-1, 1): light('AREA', (sx * 4.8, Y0 - 4 - i * 6, H - 2.15), 900, (1.0, 0.93, 0.82), (1.6, 0.5))
    for i in range(10):
        for sx in (-1, 1): light('POINT', (sx * (W / 2 - 0.8), Y0 - 14 - i * 5, 1.4), 25, (1.0, 0.12, 0.05))
    light('AREA', (0, Y0 - 0.8, 9.2), 600, (0.45, 1.0, 0.7), (9.6, 1.9), rot=(math.radians(90), 0, 0))
    light('AREA', (0, YD - 4, 7.0), 9000, (0.55, 0.65, 1.0), (W - 2, 10), rot=(math.radians(-75), 0, 0))     # moonlight through the door
    light('AREA', (0, -2, 12.0), 1400, (0.85, 0.9, 1.0), (8, 8))              # work light over the frame
    for sx in (-1, 1): light('POINT', (sx * 6.6, -2, 9.6), 30, (1.0, 0.6, 0.15))
    # the lightmap UVs
    bpy.ops.object.select_all(action='DESELECT'); root.select_set(True); bpy.context.view_layer.objects.active = root
    me = root.data
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='lm')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0015)
    bpy.ops.object.mode_set(mode='OBJECT')
    img = bpy.data.images.new('lm', SIZE, SIZE, float_buffer=True)
    for m in me.materials:
        nt = m.node_tree; tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img; nt.nodes.active = tn
        b = nt.nodes['Principled BSDF']; b.inputs['Metallic'].default_value = 0.0; b.inputs['Roughness'].default_value = 0.8
    sc.render.bake.use_pass_direct = True; sc.render.bake.use_pass_indirect = True; sc.render.bake.use_pass_color = False
    sc.render.bake.margin = 6; sc.render.bake.margin_type = 'EXTEND'
    print('baking', SIZE, SAMPLES, flush=True)
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=6)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4)[::-1, :, :3]
    lum = px.max(axis=2); nz = lum[lum > 1e-4]
    scale = float(np.percentile(nz, 99.0)) if nz.size else 1.0
    v = np.clip(px / scale, 0, 1)
    srgb = np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)
    from PIL import Image
    out = os.path.join(ROOT, 'assets/tex/hangar_lm.jpg')
    Image.fromarray((srgb * 255 + 0.5).astype(np.uint8)).save(out, quality=86)
    with open(os.path.join(ROOT, 'assets/tex/hangar_lm.json'), 'w') as f: f.write('{"scale": %.5f}' % scale)
    print('lightmap', out, 'scale', scale, flush=True)
    # remove the bake node so the export carries only the vertex colours
    for m in me.materials:
        nt = m.node_tree
        for n in list(nt.nodes):
            if n.type == 'TEX_IMAGE': nt.nodes.remove(n)

if __name__ == '__main__':
    reset()
    root, n = hangar()
    print('hangar tris', tri_count(root), 'lamps', n, flush=True)
    if '--nobake' not in sys.argv: bake(root, n)
    bpy.ops.object.select_all(action='DESELECT'); root.select_set(True); [c.select_set(True) for c in root.children_recursive]
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'tools/raw/ns_hangar.glb'), export_format='GLB', use_selection=True, export_yup=True, export_materials='EXPORT', export_vertex_color='ACTIVE', export_normals=False, export_extras=False, export_animations=False)
    print('exported', flush=True)
