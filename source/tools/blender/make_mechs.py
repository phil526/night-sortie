# Builds the frames (KESTREL, GRAUL, ace GRAUL, CENSER), the HORNET drone and the MULE crawler from the
# ChatGPT model sheets (art/sheets/01, 02). Joint objects carry the names and pivots the game animates.
# Run: /tmp/bvenv/bin/python tools/blender/make_mechs.py [--render]
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from ns_kit import *
import ns_kit

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
def B(x, y, z): return (x, -z, y)            # three.js (x, y, z) -> Blender
def S(w, h, d): return (w, d, h)             # three.js size -> Blender size

def P(par, w, h, d, x, y, z, col, taper=(1, 1), bevel=0.05, rot=(0, 0, 0), top=(0, 0), seg=1):
    # taper/top in three terms: taper=(x, z) scale of the top; top=(x, z) shift of the top
    return plate(par, S(w, h, d), B(x, y, z), col, taper=(taper[0], taper[1]), bevel=bevel, rot=(rot[0], -rot[2], rot[1]), top_off=(top[0], -top[1]), seg=seg)
def CY(par, r0, r1, h, x, y, z, col, rot=(0, 0, 0), seg=12):
    # cylinder along three's Y unless rotated; rot in three terms
    return cylinder(par, r0, r1, h, B(x, y, z), col, rot=(rot[0], -rot[2], rot[1]), seg=seg)
KIND = ['']
def J(name, par, x, y, z): return joint(KIND[0] + '_' + name if par is not None else name, par, B(x, y, z))
def E(name, par, x, y, z, rot=(0, 0, 0)): return empty(KIND[0] + '_' + name, par, B(x, y, z), (rot[0], -rot[2], rot[1]))

HEROES = ('kestrel', 'bastion', 'swift')
def hero(kind): return kind in HEROES
PAL = {
    # 0.21: the two new hero classes: BASTION (heavy, olive drab with yellow) and SWIFT (light, white/navy/red)
    'bastion': dict(main=0x8c9278, second=0x4a4e46, trim=0xe8b830, joint=0x23252a, eye=0xffc040),
    'swift':   dict(main=0xd6d9dc, second=0x342c4e, trim=0x38c8b0, joint=0x1e1c26, eye=0xff5a9a),   # pale grey, indigo, mint trim, rose eyes
    'kestrel': dict(main=0xcfc8bb, second=0x7a7272, trim=0xf0903a, joint=0x23252c, eye=0x7dff9a),   # 0.17: grey-violet slate like the title art
    'graul':   dict(main=0xa2452e, second=0x3a3836, trim=0xc89a50, joint=0x26241f, eye=0xffa040),
    'elite':   dict(main=0x6e1a26, second=0x262428, trim=0xe0b848, joint=0x18161a, eye=0xff4060),
    'boss':    dict(main=0x7c1d28, second=0x1d1b20, trim=0xc9a052, joint=0x141216, eye=0xff5030),
}

def marks(torso, armL, armR, kind, c):
    """Unit markings: a Sable crest (black hex with a red chevron) on the shoulder, unit number bars,
    soot under the vents. The Kestrel gets Halcyon stripes and its number instead."""
    sh = 0.52 if kind != 'boss' else 0.62
    if hero(kind):
        # "07" painted on the top of the right shoulder pad, read from the chase camera (x right, -z up)
        D, th, y = 0x1e2128, 0.04, 0.392   # 0.16: on top of the taller pauldron (0.18: bolder strokes)
        def bar(x, z, w, d, r=0): P(armR, w, 0.012, d, x, y, z, D, bevel=0, rot=(0, r, 0))
        # the chase camera sits behind the frame, so screen-right is the frame's -x and screen-up its +z
        x0, x1 = 0.2, 0.05   # digit centres: "0" on the left of the screen, "7" on the right
        bar(x0 - 0.045, 0, th, 0.17); bar(x0 + 0.045, 0, th, 0.17); bar(x0, -0.07, 0.12, th); bar(x0, 0.07, 0.12, th)   # 0
        bar(x1, 0.07, 0.12, th); bar(x1 + 0.01, -0.005, th, 0.16, r=-0.49)                                              # 7
        # Halcyon chevron crest on the chest and soot round the backpack nozzles
        P(torso, 0.62, 0.3, 0.02, 0, 0.36, -0.61, 0x16171a, bevel=0, taper=(1.2, 1))
        return
    P(armL, 0.02, 0.2, 0.2, -sh * 0.69, 0.3, 0, 0x141214, bevel=0.01)
    P(armL, 0.025, 0.08, 0.06, -sh * 0.69 - 0.005, 0.32, 0, 0xd02a20, bevel=0, rot=(0, 0, 0.6))
    P(armL, 0.025, 0.08, 0.06, -sh * 0.69 - 0.005, 0.27, 0, 0xd02a20, bevel=0, rot=(0, 0, -0.6))
    for k in range(2 if kind == 'graul' else 3): P(armR, 0.02, 0.035, 0.16, sh * 0.69, 0.33 - k * 0.06, 0, 0xe8e0cc, bevel=0)
    for s in (-1, 1): P(torso, 0.14, 0.12, 0.02, s * 0.22, 0.86, -0.27, 0x18161a, bevel=0)

INK = 0x010101   # pure black reads as an ink line in the game's cel shader
def seam(par, w, h, d, x, y, z, rot=(0, 0, 0)):
    # 0.17: a hand-drawn panel line: a hair-thin black strip standing just proud of the armour
    return P(par, w, h, d, x, y, z, INK, bevel=0, rot=rot)

def frame(kind):
    KIND[0] = kind
    ns_kit.HILITE[0] = 1.0 if hero(kind) else 0.0   # 0.18: cel highlight edges on the hero only
    WEAR[0] = 0.8 if hero(kind) else 0.85   # 0.17: the Kestrel's paint is as battered as the title art's
    c = PAL[kind]; M, S2, T, K = c['main'], c['second'], c['trim'], c['joint']
    heavy = not hero(kind)
    root = J(kind, None, 0, 0, 0)
    # 0.16: the Kestrel stands taller on longer legs, like the title art (the game reads the hip height from here)
    hips = J('hips', root, 0, 1.52 if hero(kind) else 1.38, 0)
    kes0 = hero(kind)
    P(hips, 0.5 if kes0 else 0.6, 0.3, 0.42, 0, 0, 0, S2, taper=(1.12, 1))
    # skirt armour hangs from hinges so it can swing and lift when skating (moving armour)
    skF = J('skirtF', hips, 0, 0.04, 0.23)
    if kes0:
        # 0.18: a bigger front skirt with a large orange plate; long side skirts splayed out (the title art's V shape)
        P(skF, 0.32, 0.42, 0.1, 0, -0.2, 0, M, taper=(0.68, 1), rot=(0.14, 0, 0), bevel=0.03)
        P(skF, 0.2, 0.3, 0.05, 0, -0.18, 0.06, T, taper=(0.7, 1), rot=(0.14, 0, 0), bevel=0.015)
        seam(skF, 0.012, 0.24, 0.012, 0, -0.16, 0.09, rot=(0.14, 0, 0))
    else:
        P(skF, 0.28, 0.36, 0.1, 0, -0.18, 0, M, taper=(0.7, 1), rot=(0.12, 0, 0))
    for s in (-1, 1):
        sk = J('skirt' + ('L' if s < 0 else 'R'), hips, s * (0.3 if kes0 else 0.36), 0.06, 0)
        if kes0:
            P(sk, 0.2, 0.56, 0.4, s * 0.1, -0.26, 0, M, taper=(0.75, 0.85), rot=(0, 0, s * 0.32), bevel=0.05)
            P(sk, 0.04, 0.36, 0.22, s * 0.215, -0.28, 0.02, S2, rot=(0, 0, s * 0.32), bevel=0.01)
            P(sk, 0.03, 0.14, 0.3, s * 0.2, -0.47, 0, T, rot=(0, 0, s * 0.32), bevel=0.01)
        else:
            P(sk, 0.2, 0.44, 0.36, s * 0.04, -0.2, 0, M, taper=(0.8, 0.9), rot=(0, 0, s * 0.18))
            P(sk, 0.04, 0.3, 0.2, s * 0.15, -0.22, 0.02, S2, rot=(0, 0, s * 0.18))
        if hero(kind) and s < 0:   # 0.17: the beam saber hilt hangs ready on the left hip
            CY(sk, 0.045, 0.045, 0.3, s * 0.28, -0.24, 0.1, K, rot=(0.35, 0, 0), seg=8)
            CY(sk, 0.058, 0.058, 0.05, s * 0.28, -0.1, 0.15, 0xb0b0b0, rot=(0.35, 0, 0), seg=8)
            P(sk, 0.05, 0.08, 0.12, s * 0.255, -0.2, 0.1, S2, bevel=0.01)
        if heavy:   # Sable skirts end in a hooked spike
            CY(sk, 0.05, 0.004, 0.22, s * 0.1, -0.5, 0.1, T, rot=(0.4, 0, s * 0.3), seg=6)
    skB = J('skirtB', hips, 0, 0.07, -0.24)
    P(skB, 0.36, 0.3, 0.12, 0, -0.15, 0, S2)
    torso = J('torso', hips, 0, 0.18, 0)
    wz = 0.8 if hero(kind) else 1.0   # 0.18: the Kestrel's waist is pinched in
    P(torso, 0.44 * wz, 0.3, 0.34, 0, 0.12, 0, K, taper=(1.3 / wz if hero(kind) else 1.3, 1.2))
    for i in range(3): P(torso, (0.5 - i * 0.02) * wz, 0.05, 0.36, 0, 0.04 + i * 0.08, 0, K, bevel=0.015)
    if hero(kind):
        # 0.16 (title art): a slate chest core with chamfered light armour either side in a V, an orange
        # belly plate, a high back collar behind the head
        P(torso, 0.84, 0.5, 0.54, 0, 0.56, 0, S2, taper=(0.86, 0.92), bevel=0.06)
        P(torso, 0.4, 0.3, 0.05, 0, 0.56, 0.27, 0x07080a, bevel=0.01)
        glow(torso, KIND[0] + '_cockpit', S(0.14, 0.04, 0.02), B(0, 0.62, 0.29), 0x60ff90)
        hatch = J('hatch', torso, 0, 0.77, 0.3)
        P(hatch, 0.36, 0.42, 0.1, 0, -0.21, 0.0, S2, taper=(0.8, 1), bevel=0.04)
        P(hatch, 0.16, 0.04, 0.03, 0, -0.08, 0.06, 0x8a8f98, bevel=0)
        for s in (-1, 1): P(hatch, 0.05, 0.05, 0.04, s * 0.12, -0.36, 0.05, K, bevel=0.01)
        P(torso, 0.26, 0.18, 0.1, 0, 0.32, 0.29, T, taper=(0.7, 1), bevel=0.03)
        P(torso, 0.3, 0.06, 0.08, 0, 0.21, 0.27, M, bevel=0.02)
        for s in (-1, 1):
            # chest armour: a chamfered plate each side of the hatch, angled into a V, with the heat vent in it
            P(torso, 0.3, 0.4, 0.14, s * 0.3, 0.64, 0.26, M, taper=(0.82, 1), top=(s * -0.03, 0), bevel=0.07, rot=(0.08, 0, 0))
            for k in range(3): P(torso, 0.13, 0.014, 0.03, s * 0.3, 0.6 + k * 0.03, 0.345, 0x5a6070, bevel=0)
            vf = J('vent' + ('L' if s < 0 else 'R'), torso, s * 0.3, 0.7, 0.35)
            P(vf, 0.15, 0.11, 0.04, 0, -0.055, 0.01, K, rot=(0.25, 0, 0))
            P(torso, 0.16, 0.36, 0.34, s * 0.45, 0.52, 0, M, taper=(0.8, 0.9), bevel=0.05)
            # 0.17: more pale armour on the chest (lower plates under the vents) and inked seams
            P(torso, 0.3, 0.15, 0.12, s * 0.29, 0.41, 0.28, M, taper=(0.9, 1), bevel=0.04)
            seam(torso, 0.01, 0.3, 0.012, s * 0.38, 0.64, 0.335, rot=(0.08, 0, 0))
            seam(torso, 0.24, 0.012, 0.012, s * 0.29, 0.485, 0.345)
        P(torso, 0.4, 0.1, 0.4, 0, 0.86, 0, S2, taper=(0.8, 0.85))
        P(torso, 0.48, 0.06, 0.36, 0, 0.84, 0.02, K, taper=(0.86, 0.86))
        P(torso, 0.5, 0.28, 0.12, 0, 1.0, -0.2, M, taper=(0.66, 1), rot=(-0.28, 0, 0), bevel=0.04)   # back collar
    elif kind == 'boss':
        P(torso, 1.1, 0.64, 0.74, 0, 0.56, 0, M, taper=(0.82, 0.9))
        P(torso, 0.5, 0.36, 0.1, 0, 0.6, 0.36, S2)
        P(torso, 0.56, 0.08, 0.12, 0, 0.84, 0.34, T)
        P(torso, 0.3, 1.3, 0.05, 0, -0.35, 0.42, M, taper=(1, 1))   # tabard banner hanging over the hips
        P(torso, 0.34, 0.06, 0.06, 0, 0.28, 0.43, T)
        P(torso, 0.04, 1.2, 0.06, -0.15, -0.35, 0.44, T); P(torso, 0.04, 1.2, 0.06, 0.15, -0.35, 0.44, T)
        # gothic: a pointed arch framing the chest, a rose-window glow, organ-pipe spires on the back
        for s in (-1, 1): P(torso, 0.06, 0.5, 0.06, s * 0.14, 0.66, 0.42, T, rot=(0, 0, s * 0.32))
        glow(torso, KIND[0] + '_rose', S(0.14, 0.14, 0.02), B(0, 0.62, 0.42), 0xff4030, rot=(0, 0, 0.785))
        for i, (xx, hh) in enumerate(((-0.42, 1.3), (-0.22, 1.7), (0, 2.1), (0.22, 1.7), (0.42, 1.3))):
            CY(torso, 0.06, 0.06, hh, xx, 0.9 + hh / 2, -0.55, S2, seg=6)
            CY(torso, 0.09, 0.004, 0.36, xx, 0.9 + hh + 0.18, -0.55, T, seg=6)
            P(torso, 0.16, 0.04, 0.16, xx, 0.9 + hh * 0.6, -0.55, T, bevel=0)
    else:
        P(torso, 1.0, 0.6, 0.68, 0, 0.52, 0.04, M, taper=(0.84, 0.86), top=(0, 0.06))
        P(torso, 0.6, 0.14, 0.1, 0, 0.58, 0.38, T if kind == 'elite' else S2)
        for s in (-1, 1): P(torso, 0.18, 0.24, 0.12, s * 0.3, 0.4, 0.36, S2)
        # the hunch: a raised armoured hump over the shoulders, the head sunk forward in front of it
        P(torso, 0.78, 0.3, 0.46, 0, 0.9, -0.12, M, taper=(0.62, 0.7), top=(0, -0.06))
        P(torso, 0.5, 0.06, 0.3, 0, 1.06, -0.16, S2, taper=(0.8, 0.8))
        for k, (yy, zz) in enumerate(((1.04, -0.3), (0.94, -0.44), (0.8, -0.58))):
            CY(torso, 0.07 if kind == 'graul' else 0.09, 0.004, 0.32 if kind == 'graul' else 0.42, 0, yy, zz, T if kind == 'elite' else K, rot=(-1.0 - k * 0.25, 0, 0), seg=6)
    # backpack + thrusters
    pk = (0.74, 0.54, 0.36) if not heavy else (0.8, 0.5, 0.36)
    P(torso, pk[0], pk[1], pk[2], 0, 0.56, -0.42 - (0.06 if heavy else 0), S2, taper=(0.86, 0.9))
    P(torso, pk[0] * 0.7, 0.1, 0.2, 0, 0.86, -0.42, K)
    if hero(kind):   # spare beam saber racked on the backpack
        CY(torso, 0.05, 0.05, 0.38, 0.3, 0.98, -0.5, K, rot=(-0.55, 0, -0.3), seg=8)
        CY(torso, 0.065, 0.065, 0.06, 0.36, 1.13, -0.41, 0xb0b0b0, rot=(-0.55, 0, -0.3), seg=8)
        P(torso, 0.08, 0.06, 0.1, 0.27, 0.86, -0.56, T, bevel=0.01)
    elif kind in ('graul', 'elite'):   # heat flaps on top of the pack
        for s in (-1, 1):
            hf = J('vent' + ('L' if s < 0 else 'R'), torso, s * 0.2, 0.83, -0.32 - 0.06)
            P(hf, 0.26, 0.04, 0.3, 0, 0.02, -0.15, S2)
    for s in (-1, 1):
        noz = J('noz' + ('L' if s < 0 else 'R'), torso, s * (0.26 if hero(kind) else 0.22), 0.38, -0.62 - (0.06 if heavy else 0))
        if hero(kind):
            # 0.18: big angled booster blocks on the backpack, a wide bell and a glowing throat each
            P(torso, 0.26, 0.52, 0.3, s * 0.27, 0.6, -0.62, M, taper=(0.85, 0.8), rot=(-0.3, 0, -s * 0.08), bevel=0.06)
            P(torso, 0.05, 0.3, 0.24, s * 0.41, 0.62, -0.62, T, rot=(-0.3, 0, -s * 0.08), bevel=0.012)
            seam(torso, 0.2, 0.012, 0.012, s * 0.27, 0.72, -0.79, rot=(-0.3, 0, 0))
            CY(noz, 0.15, 0.21, 0.26, 0, 0, 0, K, rot=(-1.93, 0, 0), seg=16)
            CY(noz, 0.15, 0.15, 0.02, 0, -0.045, -0.125, 0x60c8ff, rot=(-1.93, 0, 0), seg=16)
            CY(noz, 0.23, 0.23, 0.05, 0, 0.06, 0.03, 0x1a1a1c, rot=(-1.93, 0, 0), seg=16)
        else:
            CY(noz, 0.12, 0.17, 0.26, 0, 0, 0, K, rot=(-1.93, 0, 0), seg=14)
            CY(noz, 0.105, 0.105, 0.02, 0, -0.045, -0.125, 0xff8040, rot=(-1.93, 0, 0), seg=14)
        E('flame' + ('L' if s < 0 else 'R'), noz, 0, -0.08, -0.12, rot=(-1.1 + math.pi, 0, 0))
        if hero(kind):
            wg = J('wing' + ('L' if s < 0 else 'R'), torso, s * 0.34, 0.8, -0.56)
            P(wg, 0.46, 0.06, 0.26, s * 0.22, 0, -0.06, M, taper=(0.55, 0.7), top=(s * 0.08, -0.05))
            P(wg, 0.36, 0.08, 0.08, s * 0.2, 0.02, 0.05, S2)
            P(wg, 0.12, 0.07, 0.2, s * 0.44, 0, -0.1, T, taper=(0.6, 0.8))
            glow(wg, KIND[0] + '_wingtip' + ('L' if s < 0 else 'R'), S(0.05, 0.03, 0.05), B(s * 0.49, 0.04, -0.18), 0x60c8ff)
    # head
    head = J('head', torso, 0, 0.92, 0.02) if not heavy else J('head', torso, 0, 0.84 if kind != 'boss' else 0.88, 0.18)
    if hero(kind):
        # 0.16 (title art): a compact helmet with a jutting brow over a dark face slot and green eyes,
        # cheek guards, and one long curved horn sweeping up and back from the right of the head
        P(head, 0.26, 0.24, 0.3, 0, 0.13, -0.01, M, taper=(0.8, 0.82), bevel=0.05)
        P(head, 0.2, 0.1, 0.06, 0, 0.145, 0.15, 0x0b0b0e, bevel=0.01)
        P(head, 0.28, 0.06, 0.13, 0, 0.215, 0.13, M, taper=(0.9, 0.8), rot=(0.22, 0, 0), bevel=0.02)
        P(head, 0.13, 0.07, 0.08, 0, 0.06, 0.15, S2, taper=(0.7, 1), bevel=0.02)
        for s in (-1, 1):
            glow(head, KIND[0] + '_eye' + ('L' if s < 0 else 'R'), S(0.058, 0.02, 0.02), B(s * 0.05, 0.152, 0.185), c['eye'], rot=(0, 0, s * -0.22))
            P(head, 0.06, 0.18, 0.22, s * 0.155, 0.12, 0.02, M, taper=(0.8, 0.8), bevel=0.02)
        P(head, 0.07, 0.1, 0.24, 0, 0.27, -0.04, M, taper=(0.6, 0.8), bevel=0.02)
        # 0.17: the horn is one smooth crescent blade: many short segments whose ends match, no gaps or steps
        px, py, pz, a = 0.13, 0.2, 0.03, 0.05
        n = 16 if kind == 'kestrel' else 0   # 0.21: the horn is the Kestrel's alone
        for k in range(n):
            L = 0.078
            dy, dz = math.cos(a), -math.sin(a)
            w0 = 0.05 * (1 - k / n) + 0.008; w1 = 0.05 * (1 - (k + 1) / n) + 0.008
            d0 = 0.11 * (1 - k / n) ** 0.8 + 0.012; d1 = 0.11 * (1 - (k + 1) / n) ** 0.8 + 0.012
            P(head, w0, L + 0.012, d0, px + 0.006 * k, py + dy * L / 2, pz + dz * L / 2, M, taper=(w1 / w0, d1 / d0), bevel=0, rot=(-a, 0, -0.1))
            py += dy * L; pz += dz * L; a += 0.115
        # a tall fin behind the head, like the painting's
        if kind == 'kestrel': P(head, 0.035, 0.3, 0.2, 0, 0.32, -0.15, M, taper=(0.5, 0.35), rot=(-0.45, 0, 0), bevel=0.008)
        P(head, 0.08, 0.08, 0.1, 0.11, 0.22, 0.02, K, bevel=0.015)
    else:
        bs = 0.24 if kind != 'boss' else 0.26
        ico(head, bs, B(0, 0.14, 0), M, scale=(1.08, 1.02, 0.95), sub=2)
        CY(head, bs * 1.02, bs * 1.02, 0.1, 0, 0.15, 0.02, K, seg=16)
        # mono-eye: a single lens that runs along a dark slot (the game slides it toward its target)
        P(head, 0.4 if kind != 'boss' else 0.36, 0.08, 0.05, 0, 0.15, 0.215, 0x0c0606, bevel=0.01)
        glow(head, KIND[0] + '_eye', S(0.09, 0.07, 0.04), B(0, 0.15, 0.245), c['eye'])
        for s in (-1, 1): CY(head, 0.035, 0.05, 0.2, s * 0.18, 0.04, 0.1, K, rot=(0.9, 0, 0), seg=6)
        if kind == 'elite':
            P(head, 0.06, 0.4, 0.26, 0, 0.42, -0.04, T, taper=(0.3, 0.4), rot=(-0.35, 0, 0))
            for s in (-1, 1): CY(head, 0.05, 0.004, 0.34, s * 0.2, 0.34, -0.02, T, rot=(-0.3, 0, -s * 0.7), seg=6)   # horns
        if kind == 'boss':
            P(head, 0.1, 0.36, 0.3, 0, 0.42, 0, M, taper=(0.4, 0.5))
            P(head, 0.06, 0.2, 0.1, 0, 0.62, 0.02, T, taper=(0.2, 0.4))
            for i in range(5):   # a crown of spikes
                a = (i - 2) * 0.42
                CY(head, 0.04, 0.004, 0.3, math.sin(a) * 0.2, 0.36, -0.02 + math.cos(a) * 0.05 - 0.05, T, rot=(-0.25, 0, -a * 0.8), seg=6)
    # shoulders and arms
    for s, nm in ((-1, 'L'), (1, 'R')):
        arm = J('arm' + nm, torso, s * (0.66 if heavy else 0.6), 0.7, 0)
        if hero(kind):
            # 0.16 (title art): big chamfered block pauldrons, an orange corner front and back
            pad = J('pad' + nm, arm, s * 0.12, 0.3, 0)
            P(pad, 0.54, 0.5, 0.64, s * 0.02, -0.17, 0, M, taper=(0.86, 0.9), bevel=0.11)
            P(pad, 0.04, 0.26, 0.32, s * 0.285, -0.22, 0, S2, taper=(1, 0.8), bevel=0.012)
            P(pad, 0.2, 0.28, 0.04, s * 0.13, -0.13, 0.305, T, taper=(0.9, 1), bevel=0.012)
            P(pad, 0.16, 0.22, 0.04, s * 0.14, -0.14, -0.305, T, taper=(0.9, 1), bevel=0.012)
            P(pad, 0.46, 0.05, 0.52, s * 0.02, -0.43, 0, K)
            seam(pad, 0.3, 0.012, 0.012, s * -0.04, -0.27, 0.322)
            seam(pad, 0.012, 0.012, 0.44, s * -0.06, 0.083, 0)
            seam(pad, 0.3, 0.012, 0.012, s * -0.04, -0.27, -0.322)
        elif kind == 'boss':
            # censer bowl: a wide open dish with an ember glow and a spire
            CY(arm, 0.34, 0.22, 0.26, s * 0.12, 0.16, 0, M, seg=16)
            CY(arm, 0.36, 0.36, 0.06, s * 0.12, 0.3, 0, T, seg=16)
            glow(arm, KIND[0] + '_ember' + nm, S(0.42, 0.04, 0.42), B(s * 0.12, 0.31, 0), 0xff7020)
            CY(arm, 0.03, 0.06, 0.3, s * 0.12, 0.46, 0, T, seg=6)
            for zz in (-0.26, 0.26):   # pinnacles at the bowl's rim
                CY(arm, 0.05, 0.05, 0.5, s * 0.34, 0.5, zz, S2, seg=6); CY(arm, 0.07, 0.004, 0.26, s * 0.34, 0.88, zz, T, seg=6)
            P(arm, 0.5, 0.24, 0.52, s * 0.1, -0.02, 0, M, taper=(0.9, 0.9))
            P(arm, 0.52, 0.05, 0.54, s * 0.1, 0.1, 0, T, bevel=0.01)
        else:
            pad = J('pad' + nm, arm, s * 0.12, 0.3, 0)
            P(pad, 0.56, 0.46, 0.62, 0, -0.2, 0, M, taper=(0.7, 0.8), top=(s * -0.04, 0))
            P(arm, 0.42, 0.12, 0.5, s * 0.14, -0.16, 0, S2)
            P(pad, 0.06, 0.3, 0.36, s * 0.28, -0.26, 0, S2, taper=(1, 0.8))
            P(pad, 0.12, 0.08, 0.3, s * 0.18, 0.02, 0, K)
            if kind == 'elite': P(pad, 0.06, 0.06, 0.4, s * 0.22, 0.0, 0, T)
            # spikes along the pad's ridge: two on a GRAUL, three longer gold ones on an ace
            n_sp, ln = (2, 0.34) if kind == 'graul' else (3, 0.48)
            for k in range(n_sp):
                zz = (k - (n_sp - 1) / 2) * 0.2
                CY(pad, 0.07, 0.004, ln, s * 0.14, 0.04 + ln * 0.4, zz, T if kind == 'elite' else K, rot=(0, 0, -s * 0.55), seg=6)
        if hero(kind):
            # 0.18: longer arms: an armoured upper arm with an inked seam
            P(arm, 0.2, 0.56, 0.22, s * 0.04, -0.33, 0, K, taper=(1.1, 1.1))
            P(arm, 0.26, 0.3, 0.28, s * 0.05, -0.4, 0.01, M, taper=(0.92, 0.92), bevel=0.05)
            seam(arm, 0.012, 0.22, 0.012, s * 0.05, -0.4, 0.152)
            fore = J('fore' + nm, arm, s * 0.04, -0.62, 0)
        else:
            P(arm, 0.2, 0.46, 0.22, s * 0.04, -0.28, 0, K, taper=(1.1, 1.1))
            fore = J('fore' + nm, arm, s * 0.04, -0.52, 0)
        fw = 0.26 if not heavy else 0.34
        P(fore, fw, 0.5, fw + 0.04, 0, -0.24, 0, M if heavy else S2, taper=(0.85, 0.85))
        if hero(kind):
            P(fore, fw + 0.06, 0.4, fw + 0.1, 0, -0.26, 0.02, M, taper=(0.86, 0.86), bevel=0.06)
            seam(fore, 0.26, 0.012, 0.012, 0, -0.32, 0.205)
            # 0.18: an elbow guard pointing back, and a second layered plate over the top of the forearm
            P(fore, 0.2, 0.18, 0.16, 0, 0.0, -0.13, M, taper=(0.7, 0.5), top=(0, -0.05), bevel=0.04)
            P(fore, fw + 0.03, 0.14, fw + 0.06, 0, -0.06, 0.03, M, taper=(0.9, 0.9), bevel=0.04)
            P(fore, 0.04, 0.12, 0.1, s * (fw / 2 + 0.04), -0.06, 0.03, T, bevel=0.01)
        if hero(kind):
            # 0.17: chunky jointed hands: palm, knuckle guard, four curled fingers and a thumb
            P(fore, 0.19, 0.15, 0.2, 0, -0.54, 0, K, bevel=0.02)
            P(fore, 0.2, 0.06, 0.08, 0, -0.6, 0.08, S2, bevel=0.015)
            for f in range(4):
                fx = -0.072 + f * 0.048
                P(fore, 0.042, 0.1, 0.05, fx, -0.66, 0.08, K, bevel=0.008, rot=(0.6, 0, 0))
                P(fore, 0.04, 0.08, 0.045, fx, -0.7, 0.02, K, bevel=0.008, rot=(1.4, 0, 0))
            P(fore, 0.05, 0.12, 0.06, -s * 0.11, -0.6, 0.06, K, bevel=0.01, rot=(0.3, 0, -s * 0.5))
        else:
            P(fore, 0.17, 0.15, 0.19, 0, -0.55, 0, K)
    fR = bpy.data.objects[kind + '_foreR']; fL = bpy.data.objects[kind + '_foreL']
    # weapon in the right hand (+Z of three along the forearm when the arm is raised)
    gun = J('gun', fR, 0, -0.56, 0.05)
    gun.rotation_euler = (math.pi / 2, 0, 0)
    if hero(kind):
        # 0.16 (title art): a long scoped rifle: stock, box magazine, shrouded barrel, scope with a green lens
        P(gun, 0.14, 0.2, 0.86, 0, 0.02, 0.3, S2, bevel=0.03)
        P(gun, 0.1, 0.28, 0.14, 0, -0.18, 0.06, K)
        P(gun, 0.1, 0.18, 0.44, 0, -0.02, -0.32, S2, taper=(1, 0.8), bevel=0.03)
        P(gun, 0.11, 0.24, 0.08, 0, -0.04, -0.55, K, bevel=0.02)
        P(gun, 0.1, 0.3, 0.17, 0, -0.22, 0.4, K, rot=(0.25, 0, 0), bevel=0.02)
        P(gun, 0.15, 0.06, 0.44, 0, 0.0, 0.56, T)
        P(gun, 0.12, 0.14, 0.46, 0, 0.03, 0.92, S2, taper=(0.85, 0.85), bevel=0.03)
        CY(gun, 0.04, 0.04, 0.96, 0, 0.04, 1.4, K, rot=(math.pi / 2, 0, 0), seg=8)
        CY(gun, 0.065, 0.065, 0.14, 0, 0.04, 1.86, K, rot=(math.pi / 2, 0, 0), seg=8)
        P(gun, 0.03, 0.02, 0.1, 0, 0.0, 1.9, 0x16171a, bevel=0)
        P(gun, 0.05, 0.06, 0.1, 0, 0.13, 0.3, K, bevel=0)
        P(gun, 0.05, 0.06, 0.1, 0, 0.13, 0.62, K, bevel=0)
        P(gun, 0.09, 0.1, 0.46, 0, 0.21, 0.44, K, bevel=0.02)
        CY(gun, 0.06, 0.06, 0.06, 0, 0.21, 0.7, S2, rot=(math.pi / 2, 0, 0), seg=10)
        glow(gun, KIND[0] + '_scope', S(0.05, 0.05, 0.02), B(0, 0.21, 0.735), c['eye'])
        mz = 1.94
    elif kind == 'boss':
        P(gun, 0.5, 0.4, 0.9, 0, 0.0, 0.3, S2)
        for s in (-1, 1): CY(gun, 0.11, 0.11, 1.3, s * 0.12, 0.0, 1.1, K, rot=(math.pi / 2, 0, 0), seg=12); CY(gun, 0.13, 0.13, 0.12, s * 0.12, 0.0, 1.7, T, rot=(math.pi / 2, 0, 0), seg=12)
        mz = 1.8
    else:
        P(gun, 0.16, 0.24, 0.7, 0, 0.0, 0.25, K)
        P(gun, 0.1, 0.12, 0.2, 0, -0.18, 0.4, S2)
        CY(gun, 0.05, 0.05, 0.3, 0, 0.03, 0.72, K, rot=(math.pi / 2, 0, 0), seg=8)
        mz = 0.9
    E('muzzle', gun, 0, 0.04, mz)
    hilt = J('hilt', fL, 0, -0.56, 0.02)
    hilt.rotation_euler = (math.pi / 2, 0, 0)
    if kind == 'boss':
        sh = P(hilt, 0.1, 1.7, 0.9, -0.2, 0.1, 0.3, S2, taper=(1, 0.8))
        P(hilt, 0.12, 1.5, 0.06, -0.26, 0.1, 0.3, T)
        P(hilt, 0.12, 0.06, 0.7, -0.26, 0.8, 0.3, T)
    else:
        CY(hilt, 0.05, 0.05, 0.3, 0, 0, 0, K, rot=(math.pi / 2, 0, 0), seg=8)
        CY(hilt, 0.06, 0.06, 0.05, 0, 0, 0.15, 0xb0b0b0, rot=(math.pi / 2, 0, 0), seg=8)
    E('bladeTip', hilt, 0, 0, 2.0)
    # shoulder missile pod
    pod = J('podG', torso, -0.62 if hero(kind) else (0.0 if kind == 'boss' else 0.66), 1.05 if kind != 'boss' else 0.95, -0.18 if kind != 'boss' else -0.62)
    P(pod, 0.38, 0.32, 0.5, 0, 0, 0, S2 if hero(kind) else M)
    for i in range(6):
        glow(pod, KIND[0] + '_tube%d' % i, S(0.07, 0.02, 0.07), B(-0.11 + (i % 3) * 0.11, 0.16, -0.08 + (i // 3) * 0.16), 0x902018)
    E('pod', pod, 0, 0.2, 0)
    # legs
    for s, nm in ((-1, 'L'), (1, 'R')):
        th = J('leg' + nm, hips, s * 0.26, -0.12, 0)
        kes = hero(kind)
        if kes:
            # 0.16 (title art): longer legs, chunky chamfered thigh armour
            P(th, 0.24, 0.64, 0.28, 0, -0.3, 0, K, taper=(1.15, 1.1))
            # 0.17: bulkier: big angled thigh plates with a front hex plate and inked seams
            P(th, 0.4, 0.54, 0.34, s * 0.02, -0.32, 0.06, M, taper=(1.12, 1.06), bevel=0.1)
            P(th, 0.08, 0.4, 0.3, s * 0.22, -0.3, 0.02, M, bevel=0.03)
            P(th, 0.26, 0.3, 0.08, s * 0.02, -0.38, 0.24, M, taper=(0.75, 1), bevel=0.03)
            seam(th, 0.3, 0.012, 0.012, s * 0.02, -0.2, 0.236)
        else:
            P(th, 0.26, 0.58, 0.3, 0, -0.28, 0, K, taper=(1.15, 1.1))
            P(th, 0.28, 0.4, 0.12, 0, -0.3, 0.14, M, taper=(1.1, 1))
        sh = J('shin' + nm, th, 0, -0.66 if kes else -0.6, 0)
        lw = 0.36 if heavy else 0.34
        if kes:
            # long faceted shin, an orange-faced knee guard, orange side panels, the calf thruster housing
            P(sh, 0.38, 0.76, 0.46, 0, -0.36, 0.02, M, taper=(1.16, 1.1), bevel=0.09)
            # 0.17: the knee guard juts forward to a point; orange face
            P(sh, 0.34, 0.3, 0.28, 0, 0.02, 0.25, M, taper=(0.7, 0.55), top=(0, 0.05), bevel=0.07)
            P(sh, 0.2, 0.16, 0.05, 0, -0.02, 0.385, T, taper=(0.75, 1), bevel=0.015, rot=(-0.15, 0, 0))
            P(sh, 0.24, 0.42, 0.08, 0, -0.42, 0.26, M, taper=(0.8, 1), bevel=0.025)
            seam(sh, 0.18, 0.012, 0.012, 0, -0.3, 0.302); seam(sh, 0.18, 0.012, 0.012, 0, -0.52, 0.302)
            P(sh, 0.04, 0.32, 0.24, s * 0.215, -0.4, 0.06, T, taper=(1, 0.8), bevel=0.012)
            # flared calf armour and two thrusters on the back of each calf (the painting's blue jets)
            P(sh, 0.44, 0.44, 0.24, 0, -0.38, -0.17, M, taper=(0.82, 0.8), bevel=0.08)
            P(sh, 0.3, 0.24, 0.2, 0, -0.58, -0.26, S2, taper=(0.8, 0.8), bevel=0.03)
            for xx in (-0.075, 0.075):
                CY(sh, 0.06, 0.075, 0.1, xx, -0.6, -0.37, K, rot=(-1.9, 0, 0), seg=10)
                glow(sh, KIND[0] + '_calf' + nm + ('a' if xx < 0 else 'b'), S(0.09, 0.09, 0.02), B(xx, -0.62, -0.42), 0x60c8ff, rot=(-0.33, 0, 0))
            P(sh, 0.4, 0.06, 0.46, 0, -0.71, 0.02, K)
            ft = J('foot' + nm, sh, 0, -0.76, 0)
            P(ft, 0.36, 0.16, 0.66, 0, -0.04, 0.06, M, taper=(0.75, 0.8), bevel=0.04)
            P(ft, 0.28, 0.11, 0.24, 0, -0.01, 0.42, T, taper=(0.6, 0.5), bevel=0.02)
            P(ft, 0.2, 0.08, 0.16, 0, -0.02, -0.28, K)
        else:
            P(sh, lw, 0.68, 0.44, 0, -0.3, 0.02, M, taper=(1.18, 1.12))
            P(sh, 0.26, 0.22, 0.12, 0, -0.1, 0.25, S2, rot=(0.15, 0, 0))
            P(sh, 0.3, 0.22, 0.26, 0, -0.5, -0.22, S2, taper=(0.7, 0.8))
            P(sh, 0.4, 0.06, 0.46, 0, -0.62, 0.02, K)
            ft = J('foot' + nm, sh, 0, -0.68, 0)
            P(ft, 0.38, 0.16, 0.66, 0, -0.04, 0.08, S2, taper=(0.75, 0.8))
            P(ft, 0.3, 0.1, 0.2, 0, 0.02, 0.36, K, taper=(0.8, 0.7))
            P(ft, 0.2, 0.08, 0.16, 0, -0.02, -0.26, K)
    marks(bpy.data.objects[kind + '_torso'], bpy.data.objects[kind + '_armL'], bpy.data.objects[kind + '_armR'], kind, c)
    # ace: a gold-edged banner hanging from the back
    if kind == 'elite':
        P(torso, 0.34, 0.9, 0.03, 0.12, 0.4, -0.36, 0x6e1a26, taper=(1.1, 1), rot=(0.12, 0, 0))
        P(torso, 0.36, 0.05, 0.04, 0.12, 0.86, -0.34, T)
        P(torso, 0.04, 0.9, 0.04, -0.06, 0.4, -0.36, T, rot=(0.12, 0, 0))
    if kind in ('bastion', 'swift'): class_extras(kind, c)
    finalize(root)
    if kind in ('bastion', 'swift'): class_shape(kind)
    return root

def ob(kind, j): return bpy.data.objects[kind + '_' + j]
def class_extras(kind, c):
    """0.21: parts that make each class read at a glance from the high camera."""
    M, S2, T, K = c['main'], c['second'], c['trim'], c['joint']
    torso = ob(kind, 'torso')
    if kind == 'bastion':
        # a twin-barrel shoulder cannon over the right shoulder, a slab of chest armour, heavy shin plates, a tall missile box
        cb = J('cannon', torso, 0.5, 1.12, -0.28)
        P(cb, 0.3, 0.26, 0.7, 0, 0, 0.05, S2, bevel=0.04)
        P(cb, 0.32, 0.06, 0.5, 0, 0.15, 0.0, T, bevel=0.01)
        for xx in (-0.07, 0.07):
            CY(cb, 0.055, 0.055, 1.2, xx, 0.02, 0.85, K, rot=(math.pi / 2, 0, 0), seg=10)
            CY(cb, 0.075, 0.075, 0.16, xx, 0.02, 1.42, K, rot=(math.pi / 2, 0, 0), seg=10)
        P(cb, 0.16, 0.22, 0.22, -0.1, -0.2, -0.2, K, bevel=0.02)
        P(torso, 0.7, 0.2, 0.12, 0, 0.36, 0.34, M, taper=(0.85, 1), bevel=0.04)
        P(torso, 0.5, 0.05, 0.04, 0, 0.3, 0.41, T, bevel=0)
        pod = ob(kind, 'podG')
        P(pod, 0.44, 0.22, 0.56, 0, 0.26, 0, S2, bevel=0.03)
        for i in range(6): glow(pod, KIND[0] + '_tubeB%d' % i, S(0.07, 0.02, 0.07), B(-0.13 + (i % 3) * 0.13, 0.38, -0.1 + (i // 3) * 0.2), 0x902018)
        for nm in ('L', 'R'):
            s = -1 if nm == 'L' else 1
            sh = ob(kind, 'shin' + nm)
            P(sh, 0.46, 0.36, 0.12, 0, -0.3, 0.28, M, taper=(0.85, 1), bevel=0.04)
            P(sh, 0.06, 0.4, 0.3, s * 0.27, -0.4, 0.0, T, bevel=0.015)
            pad = ob(kind, 'pad' + nm)
            P(pad, 0.5, 0.1, 0.6, s * 0.03, 0.12, 0, T, taper=(0.85, 0.85), bevel=0.03)
            sk = ob(kind, 'skirt' + nm)
            P(sk, 0.24, 0.3, 0.44, s * 0.12, -0.36, 0, S2, rot=(0, 0, s * 0.32), bevel=0.04)
        hd = ob(kind, 'head')
        P(hd, 0.34, 0.08, 0.3, 0, 0.26, -0.02, M, taper=(0.8, 0.8), bevel=0.02)   # flat heavy brow cap
        P(hd, 0.22, 0.05, 0.03, 0, 0.15, 0.19, 0x0b0b0e, bevel=0)
        P(hd, 0.08, 0.12, 0.2, -0.2, 0.16, 0.0, S2, bevel=0.015)   # rangefinder pod on the left of the head
        glow(hd, KIND[0] + '_scopeR', S(0.05, 0.05, 0.02), B(-0.2, 0.17, 0.105), c['eye'])
        CY(hd, 0.01, 0.01, 0.3, -0.2, 0.36, -0.06, K, seg=5)
    else:
        # SWIFT: a tall V-fin crest, big swept wing binders, ankle fins, a second hilt on the right hip
        hd = ob(kind, 'head')
        for s in (-1, 1):   # twin blades swept straight back from the temples, like a hawk's crest
            P(hd, 0.03, 0.05, 0.46, s * 0.12, 0.25, -0.2, M, taper=(0.5, 0.3), top=(0, -0.08), rot=(-0.35, 0, -s * 0.12), bevel=0.006)
            P(hd, 0.032, 0.02, 0.3, s * 0.122, 0.28, -0.16, T, rot=(-0.35, 0, -s * 0.12), bevel=0)
        P(hd, 0.12, 0.05, 0.12, 0, 0.27, 0.06, T, taper=(0.6, 0.8), bevel=0.01)
        for nm in ('L', 'R'):
            s = -1 if nm == 'L' else 1
            wg = ob(kind, 'wing' + nm)
            P(wg, 0.7, 0.04, 0.24, s * 0.45, 0.12, -0.05, M, taper=(0.4, 1), rot=(0, 0, s * 0.42), bevel=0.01)
            P(wg, 0.5, 0.03, 0.06, s * 0.42, 0.14, 0.07, T, taper=(0.4, 1), rot=(0, 0, s * 0.42), bevel=0)
            ft = ob(kind, 'foot' + nm)
            P(ft, 0.03, 0.2, 0.22, s * 0.17, 0.08, -0.18, T, taper=(1, 0.5), rot=(-0.4, 0, 0), bevel=0)
        sk = ob(kind, 'skirtR')
        CY(sk, 0.045, 0.045, 0.3, 0.28, -0.24, 0.1, K, rot=(0.35, 0, 0), seg=8)
        CY(sk, 0.058, 0.058, 0.05, 0.28, -0.1, 0.15, 0xb0b0b0, rot=(0.35, 0, 0), seg=8)

def scale_joint(kind, j, sx, sy, sz, move_kids=True):
    """Scale a joint's own mesh (three axes) about its pivot, and push its child joints out to match."""
    from mathutils import Matrix
    o = ob(kind, j)
    if o.type == 'MESH': o.data.transform(Matrix.Diagonal((sx, sz, sy, 1.0)))
    if move_kids:
        for ch in o.children:
            ch.location = (ch.location[0] * sx, ch.location[1] * sz, ch.location[2] * sy)
def class_shape(kind):
    if kind == 'bastion':
        scale_joint(kind, 'torso', 1.16, 1.0, 1.12); scale_joint(kind, 'hips', 1.14, 1.0, 1.08)
        for nm in ('L', 'R'):
            scale_joint(kind, 'arm' + nm, 1.18, 1.0, 1.14); scale_joint(kind, 'pad' + nm, 1.22, 1.15, 1.2, False)
            scale_joint(kind, 'fore' + nm, 1.18, 1.0, 1.16, False)
            scale_joint(kind, 'leg' + nm, 1.18, 0.94, 1.14); scale_joint(kind, 'shin' + nm, 1.18, 0.94, 1.14)
            scale_joint(kind, 'foot' + nm, 1.2, 1.1, 1.12, False)
        scale_joint(kind, 'gun', 1.35, 1.35, 1.0)
        h = ob(kind, 'hips'); h.location[2] -= 0.66 * 0.06 + 0.76 * 0.06
    else:
        scale_joint(kind, 'torso', 0.88, 1.0, 0.9); scale_joint(kind, 'hips', 0.86, 1.0, 0.9)
        for nm in ('L', 'R'):
            scale_joint(kind, 'arm' + nm, 0.86, 1.0, 0.88); scale_joint(kind, 'pad' + nm, 0.78, 0.9, 0.82, False)
            scale_joint(kind, 'fore' + nm, 0.86, 1.0, 0.86, False)
            scale_joint(kind, 'leg' + nm, 0.86, 1.1, 0.88); scale_joint(kind, 'shin' + nm, 0.86, 1.08, 0.88)
            scale_joint(kind, 'foot' + nm, 0.86, 0.9, 1.0, False)
        scale_joint(kind, 'gun', 0.8, 0.8, 0.72)   # a short carbine
        h = ob(kind, 'hips'); h.location[2] += 0.66 * 0.1 + 0.76 * 0.08

def drone():
    NAV, DK, RED = 0x2a3350, 0x16181e, 0xff3020
    KIND[0] = 'drone'; WEAR[0] = 0.6
    root = J('drone', None, 0, 0, 0)
    body = J('body', root, 0, 2.2, 0)
    # flat hexagonal hull
    cylinder(body, 0.5, 0.42, 0.22, B(0, 0, 0), NAV, seg=6, bevel=0.03)
    cylinder(body, 0.32, 0.26, 0.12, B(0, 0.14, 0), DK, seg=6, bevel=0.02)
    P(body, 0.3, 0.05, 0.2, 0, 0.2, -0.05, 0x8a6030)
    glow(body, KIND[0] + '_eye', S(0.22, 0.07, 0.05), B(0, 0, 0.47), RED)
    P(body, 0.14, 0.12, 0.3, 0, -0.18, 0.18, DK); CY(body, 0.035, 0.035, 0.3, 0, -0.18, 0.44, DK, rot=(math.pi / 2, 0, 0), seg=6)
    # the HORNET look: bulging compound eyes, mandibles, a striped segmented abdomen with a sting, hanging legs
    for sx in (-1, 1):
        ico(body, 0.13, B(sx * 0.2, 0.04, 0.42), 0x3a0c0a, scale=(1, 1.1, 0.9), sub=2)
        glow(body, KIND[0] + '_facet' + ('L' if sx < 0 else 'R'), S(0.1, 0.06, 0.03), B(sx * 0.21, 0.06, 0.53), RED)
        P(body, 0.05, 0.05, 0.26, sx * 0.1, -0.12, 0.58, DK, taper=(0.3, 0.5), rot=(0.3, 0, sx * 0.4))
    for k, (r, zz) in enumerate(((0.24, -0.5), (0.21, -0.78), (0.16, -1.02))):
        ico(body, r, B(0, -0.04 - k * 0.05, zz), NAV if k % 2 == 0 else 0xc89030, scale=(1, 0.8, 1.15), sub=2)
    CY(body, 0.06, 0.004, 0.3, 0, -0.2, -1.22, DK, rot=(-2.0, 0, 0), seg=6)   # sting
    for sx in (-1, 1):
        for k, zz in enumerate((0.15, -0.05, -0.25)):
            P(body, 0.03, 0.4, 0.03, sx * (0.22 + k * 0.02), -0.3, zz, DK, bevel=0, rot=(0.15 - k * 0.12, 0, sx * 0.35))
    for s, nm in ((-1, 'L'), (1, 'R')):
        P(body, 0.3, 0.06, 0.12, s * 0.5, 0, 0, DK)
        CY(body, 0.34, 0.34, 0.16, s * 0.82, 0, 0, NAV, seg=16)
        CY(body, 0.29, 0.29, 0.17, s * 0.82, 0, 0, DK, seg=16)
        E('rotor' + nm, body, s * 0.82, 0.06, 0)
    finalize(root)
    return root

def crawler():
    R_, G, DK, Y = 0x9a4430, 0x4a4844, 0x1e1d1a, 0xc8a050
    KIND[0] = 'crawler'; WEAR[0] = 0.9
    root = J('crawler', None, 0, 0, 0)
    hull = J('hull', root, 0, 0, 0)
    P(hull, 1.9, 0.62, 2.6, 0, 1.15, 0, R_, taper=(0.9, 0.92))
    P(hull, 1.94, 0.12, 2.64, 0, 0.84, 0, G)
    P(hull, 1.6, 0.1, 2.2, 0, 1.5, 0, G, taper=(0.9, 0.9))
    for s in (-1, 1):
        P(hull, 0.06, 0.24, 0.9, s * 0.98, 1.2, 0.3, Y)
        P(hull, 0.3, 0.3, 0.5, s * 0.8, 1.2, -1.2, G)
    # tracked running gear: two long pods with road wheels and segmented track plates
    for s in (-1, 1):
        tr = J('track' + ('L' if s < 0 else 'R'), hull, s * 1.12, 0.45, 0)
        P(tr, 0.56, 0.62, 3.1, 0, 0, 0, DK, taper=(1, 0.86))
        for k in range(14): P(tr, 0.6, 0.06, 0.16, 0, 0.32, -1.45 + k * 0.223, G, bevel=0.01)
        for k in range(14): P(tr, 0.6, 0.06, 0.16, 0, -0.32, -1.45 + k * 0.223, G, bevel=0.01)
        for k in range(5): cylinder(tr, 0.22, 0.22, 0.62, B(0, -0.12, -1.1 + k * 0.55), 0x2c2a26, rot=(0, math.pi / 2, 0), seg=10)
        P(tr, 0.62, 0.12, 3.0, 0, 0.36, 0, R_, bevel=0.02)
        P(tr, 0.04, 0.3, 0.7, s * 0.32, 0.12, 0.6, Y)
    tur = J('turret', root, 0, 1.6, -0.2)
    P(tur, 1.1, 0.4, 1.2, 0, 0.12, 0, R_, taper=(0.8, 0.8))
    P(tur, 0.5, 0.1, 0.2, 0, 0.26, 0.55, Y)
    bar = J('barrel', tur, 0, 0.25, 0.3)
    CY(bar, 0.16, 0.2, 2.0, 0, 0, 0.95, DK, rot=(math.pi / 2, 0, 0), seg=14)
    CY(bar, 0.24, 0.24, 0.3, 0, 0, 1.95, G, rot=(math.pi / 2, 0, 0), seg=14)
    E('muzzle', bar, 0, 0, 2.15)
    CY(bar, 0.26, 0.26, 0.16, 0, 0, 0.9, G, rot=(math.pi / 2, 0, 0), seg=14)
    finalize(root)
    return root


def weapons():
    """Power-up weapons the Kestrel picks up (0.12): shoulder rail cannon, gun bits, harpoon wire, hyper bazooka.
    Each is its own root under 'wpn'; moving parts are joints. +Z is the firing direction (three.js)."""
    M, S2, T, K, BL = 0xd6d1c2, 0x4b5361, 0xd8662a, 0x24272e, 0x60d8ff
    KIND[0] = 'wpn'; WEAR[0] = 0.5
    root = J('wpn', None, 0, 0, 0)
    # --- rail cannon: a mount block on the shoulder, a barrel arm that swings from stowed (up) to level
    rail = J('rail', root, 0, 0, 0)
    P(rail, 0.3, 0.24, 0.42, 0, 0, 0, S2, taper=(0.85, 0.9))
    P(rail, 0.32, 0.05, 0.2, 0, 0.12, -0.1, T, bevel=0.01)
    ra = J('railArm', rail, 0, 0.16, 0)
    P(ra, 0.34, 0.28, 0.6, 0, 0.0, 0.05, M, taper=(0.9, 0.9))                   # breech housing
    P(ra, 0.36, 0.06, 0.24, 0, 0.16, -0.05, T, bevel=0.01)
    for s in (-1, 1):
        P(ra, 0.06, 0.13, 1.75, s * 0.075, 0.0, 1.15, S2, taper=(1, 0.9))       # the twin rails
        P(ra, 0.02, 0.05, 1.6, s * 0.11, 0.02, 1.15, K, bevel=0)
    glow(ra, 'wpn_railGlow', S(0.05, 0.04, 1.62), B(0, 0.0, 1.15), BL)
    for zz in (0.55, 0.95, 1.35):
        CY(ra, 0.17, 0.17, 0.07, 0, 0, zz, K, rot=(math.pi / 2, 0, 0), seg=10)   # capacitor rings
    P(ra, 0.3, 0.22, 0.16, 0, 0, 2.04, K, taper=(0.8, 0.8))                       # muzzle block
    P(ra, 0.08, 0.08, 0.3, 0, 0.17, 0.25, K); glow(ra, 'wpn_railSight', S(0.04, 0.04, 0.02), B(0, 0.17, 0.41), 0x7dff9a)
    E('railMz', ra, 0, 0, 2.15)
    # --- gun bit: a small finned dart with a beam muzzle at the nose and a glowing drive at the tail
    bit = J('bit', root, 0, 0, 0)
    CY(bit, 0.12, 0.05, 0.42, 0, 0, 0.06, M, rot=(math.pi / 2, 0, 0), seg=6)
    CY(bit, 0.1, 0.12, 0.16, 0, 0, -0.2, S2, rot=(math.pi / 2, 0, 0), seg=6)
    for k in range(3):
        a = k * 2.094
        P(bit, 0.02, 0.2, 0.18, math.sin(a) * 0.12, math.cos(a) * 0.12, -0.18, T, rot=(0, 0, -a), taper=(1, 0.4), bevel=0.005)
    glow(bit, 'wpn_bitEye', S(0.05, 0.05, 0.03), B(0, 0, 0.3), BL)
    glow(bit, 'wpn_bitDrive', S(0.12, 0.12, 0.02), B(0, 0, -0.29), BL)
    # --- harpoon wire: a launcher strapped to the left forearm (along -Y), a spool, and the anchor
    hp = J('harpoon', root, 0, 0, 0)
    P(hp, 0.16, 0.56, 0.2, 0, -0.1, 0, S2, taper=(0.9, 0.9))
    P(hp, 0.18, 0.06, 0.22, 0, 0.1, 0, T, bevel=0.01)
    CY(hp, 0.11, 0.11, 0.12, -0.06, 0.02, 0, K, rot=(0, 0, math.pi / 2), seg=12)     # wire spool
    CY(hp, 0.06, 0.06, 0.13, -0.06, 0.02, 0, 0x8a8f98, rot=(0, 0, math.pi / 2), seg=8)
    an = J('anchor', hp, 0, -0.42, 0)
    CY(an, 0.05, 0.05, 0.22, 0, 0.02, 0, K, seg=8)
    CY(an, 0.07, 0.004, 0.18, 0, -0.18, 0, M, rot=(math.pi, 0, 0), seg=8)             # the point
    for k in range(3):
        a = k * 2.094
        P(an, 0.03, 0.16, 0.03, math.sin(a) * 0.07, -0.06, math.cos(a) * 0.07, T, rot=(math.cos(a) * 0.6, 0, -math.sin(a) * 0.6), bevel=0.005)   # claws
    # --- hyper bazooka: slung on the back, swings over the right shoulder to fire
    bz = J('bazooka', root, 0, 0, 0)
    P(bz, 0.22, 0.2, 0.26, 0, 0, 0, K)
    ba = J('bazArm', bz, 0, 0.12, 0)
    CY(ba, 0.2, 0.2, 2.0, 0, 0, 0.45, M, rot=(math.pi / 2, 0, 0), seg=14)
    CY(ba, 0.22, 0.3, 0.3, 0, 0, -0.66, S2, rot=(math.pi / 2, 0, 0), seg=14)        # flared rear
    CY(ba, 0.23, 0.23, 0.14, 0, 0, 1.42, S2, rot=(math.pi / 2, 0, 0), seg=14)       # front lip
    CY(ba, 0.15, 0.15, 0.02, 0, 0, 1.5, 0x050506, rot=(math.pi / 2, 0, 0), seg=14)
    for zz in (0.0, 0.9): CY(ba, 0.21, 0.21, 0.08, 0, 0, zz, T, rot=(math.pi / 2, 0, 0), seg=14)
    P(ba, 0.12, 0.2, 0.3, 0, -0.26, 0.25, K)                                         # grip
    P(ba, 0.1, 0.12, 0.36, 0.2, 0.12, 0.35, S2); glow(ba, 'wpn_bazSight', S(0.04, 0.04, 0.02), B(0.2, 0.12, 0.54), 0x7dff9a)
    P(ba, 0.24, 0.05, 0.5, 0, 0.21, -0.2, S2, bevel=0.01)
    E('bazMz', ba, 0, 0, 1.55)
    # --- the bazooka round
    sh = J('shell', root, 0, 0, 0)
    CY(sh, 0.15, 0.15, 0.5, 0, 0, 0, 0x5a5f48, rot=(math.pi / 2, 0, 0), seg=12)
    CY(sh, 0.15, 0.02, 0.32, 0, 0, 0.41, T, rot=(math.pi / 2, 0, 0), seg=12)
    for k in range(4):
        a = k * 1.571
        P(sh, 0.02, 0.18, 0.2, math.sin(a) * 0.17, math.cos(a) * 0.17, -0.26, K, rot=(0, 0, -a), bevel=0.005)
    finalize(root)
    return root

def render(roots, path, cam=None, rot=-25, res=(1400, 600)):
    # quick look render: three-quarter view from above, moonlight
    scn = bpy.context.scene
    scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'
    if scn.render.engine == 'CYCLES': scn.cycles.samples = 24
    scn.render.resolution_x, scn.render.resolution_y = res
    xs = [-7.5, -4.6, -1.4, 2.6, 6.2, 9.4] if cam is None else [(i - (len(roots) - 1) / 2) * 3.8 for i in range(len(roots))]
    for i, r in enumerate(roots): r.location.x = xs[i]; r.rotation_euler.z = math.radians(rot)
    cm = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cm); scn.camera = cm
    cm.location = (1, -24, 11) if cam is None else cam[0]; cm.rotation_euler = (math.radians(68), 0, 0) if cam is None else tuple(math.radians(a) for a in cam[1]); cm.data.lens = 50
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun)
    sun.data.energy = 4; sun.rotation_euler = (math.radians(50), math.radians(-30), math.radians(-40))
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.08, 0.09, 0.12, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    bpy.ops.mesh.primitive_plane_add(size=60); 
    scn.render.filepath = path; bpy.ops.render.render(write_still=True)

if __name__ == '__main__':
    PANEL[0] = 0.85
    reset()
    roots = [frame('kestrel'), frame('graul'), frame('elite'), frame('boss'), drone(), crawler(), weapons(), frame('bastion'), frame('swift')]
    for r in roots: print(r.name, 'tris', tri_count(r))
    export(os.path.join(ROOT, 'tools/raw/ns_units.glb'), roots)
    if '--weapons' in sys.argv:
        for r in roots[:6]:
            r.hide_render = True
            for ch in r.children_recursive: ch.hide_render = True
        w = roots[6]
        for nm, x in (('wpn_rail', -3.2), ('wpn_bit', -1.4), ('wpn_harpoon', -0.4), ('wpn_bazooka', 1.0), ('wpn_shell', 3.0)):
            bpy.data.objects[nm].location = (x, 0, 1.2)
        bpy.data.objects['wpn_harpoon'].rotation_euler = (math.radians(90), 0, 0)
        bpy.data.objects['wpn_bit'].scale = (2.5, 2.5, 2.5); bpy.data.objects['wpn_shell'].scale = (2, 2, 2)
        render([w], '/tmp/ns/renders/weapons.png', cam=((0, -9, 5), (62, 0, 0)), rot=-35, res=(1400, 700))
        sys.exit(0)
    if '--render' in sys.argv:
        roots[3].scale = (1.75, 1.75, 1.75); roots[2].scale = (1.25,) * 3
        render(roots, '/tmp/ns/renders/units.png')
    if '--hero' in sys.argv:
        # Kestrel close-ups: front three-quarter and the game's high chase view
        for r in roots[1:]: r.hide_render = True
        for o in roots[1:]:
            for ch in o.children_recursive: ch.hide_render = True
        render(roots[:1], '/tmp/ns/renders/hero_front.png', cam=((3.2, -6.5, 3.4), (72, 0, 22)), rot=-25, res=(900, 900))
        bpy.data.objects['kestrel'].rotation_euler.z = math.radians(180)
        scn = bpy.context.scene; scn.camera.location = (0, -5.5, 8.5); scn.camera.rotation_euler = (math.radians(38), 0, 0)
        scn.render.filepath = '/tmp/ns/renders/hero_chase.png'; bpy.ops.render.render(write_still=True)
    if '--classes' in sys.argv:
        # 0.21: the three hero classes side by side
        for r in roots[1:7]:
            r.hide_render = True
            for ch in r.children_recursive: ch.hide_render = True
        trio = [roots[7], roots[0], roots[8]]
        render(trio, '/tmp/ns/renders/classes.png', cam=((0, -13, 3.4), (84, 0, 0)), rot=-20, res=(1500, 760))
        sys.exit(0)
    if '--hero2' in sys.argv:
        # 0.16: close looks at the Kestrel alone: front three-quarter, side, back
        for r in roots[1:]:
            r.hide_render = True
            for ch in r.children_recursive: ch.hide_render = True
        render(roots[:1], '/tmp/ns/renders/k_front.png', cam=((2.6, -5.2, 2.6), (80, 0, 26)), rot=0, res=(800, 900))
        scn = bpy.context.scene; k = bpy.data.objects['kestrel']
        for nm, rz in (('k_side', 90), ('k_back', 160), ('k_q2', -35)):
            k.rotation_euler.z = math.radians(rz); scn.render.filepath = '/tmp/ns/renders/%s.png' % nm; bpy.ops.render.render(write_still=True)
        sys.exit(0)
    if '--inspect' in sys.argv:
        import numpy as np
        o = bpy.data.objects['graul_torso']
        print('ATTRS', [(a.name, a.domain, a.data_type) for a in o.data.color_attributes], o.data.color_attributes.active_color_name)
        for a in o.data.color_attributes:
            v = np.array([d.color[:] for d in a.data]); print('ATTR', a.name, v.mean(0))
