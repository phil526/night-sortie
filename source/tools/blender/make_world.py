# The 0.9.0 immersion props: lookout ledges, breakable rock pillars, rubble that seals secret paths,
# rock arches over the lava tube, the Halcyon carrier (flies over the zone), its supply crate on a
# parachute, the first sortie's black boxes, and the Sable fuel bowser the crawlers refuel at.
# Run: /tmp/bvenv/bin/python tools/blender/make_world.py [--render]
import sys, os, math, random
sys.path.insert(0, os.path.dirname(__file__))
import bpy, bmesh
from mathutils import Vector, noise
from ns_kit import *
from make_props import mesh_obj, paint, lerp, mesa, boulder
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))

ROCK_LO, ROCK_HI = 0x5a3a2a, 0x8a5c40

def rock_col(seed):
    def col(v, n):
        band = 0.5 + 0.3 * math.sin(v.z * 7 + seed) + noise.noise(v * 1.3) * 0.25
        c = lerp(hexcol(ROCK_LO), hexcol(ROCK_HI), max(0, min(1, band)))
        if n.z > 0.75: c = lerp(c, hexcol(0x9a8064), 0.6)
        if n.z < -0.3: c = lerp(c, hexcol(0x2a1e1a), 0.6)
        return c
    return col

def ledge():
    """Lookout: a flat-topped rock shelf 3.2 m high with a ramp of packed scree up one side (ramp along -Y = towards +Z in game)."""
    root = joint('ledge')
    m = mesa('ledge_rock', 23, nsides=12, tiers=5); m.parent = root; m.scale = (5.2, 5.2, 2.3)
    # flat landing on top (the mesa cap is stepped; this gives a clean deck to stand on)
    cylinder(root, 4.7, 4.5, 0.5, (0, 0, 3.0), 0x8a7058, seg=14, bevel=0.12)
    for k in range(10):
        a = k / 10 * math.tau; plate(root, (1.3, 0.9, 0.35), (math.cos(a) * 4.4, math.sin(a) * 4.4, 3.2), 0x6a4c3a, bevel=0.12, rot=(0.2, 0.1, a))
    # the ramp: a wedge from the ground at -Y up to the deck edge
    plate(root, (4.2, 9.0, 3.2), (0, -8.2, 1.5), 0x7a5a44, bevel=0.12, taper=(1.0, 0.04), top_off=(0, 4.3))
    for k in range(7):
        a = k * 0.9; plate(root, (0.5 + k % 3 * 0.2, 0.4, 0.3), (2.3 * (1 if k % 2 else -1), -5 - k * 0.9, 0.2 + (7 - k) * 0.25), 0x5a4034, bevel=0.06, rot=(0.2, 0.3, a))
    # survey post with a beacon (the lookout reads as a place to go)
    plate(root, (0.16, 0.16, 2.2), (2.8, 2.6, 4.2), 0x3a4250, bevel=0.01)
    plate(root, (0.9, 0.6, 0.12), (2.8, 2.6, 5.2), 0xd8682a, bevel=0.01)
    glow(root, 'ledge_lamp', (0.22, 0.22, 0.22), (2.8, 2.6, 5.45), 0x60ffb0)
    finalize(root); return root

def pillar():
    """A tall eroded stone column (game scales it to ~2 m across, ~10 m tall). Breakable: it topples."""
    o = mesa('pillar', 31, nsides=9, tiers=9)
    for v in o.data.vertices: v.co.x *= 1 - v.co.z * 0.25; v.co.y *= 1 - v.co.z * 0.25
    # a crack band near the base so it looks ready to go
    return o

def rubble():
    """A pile of fallen boulders that seals a crevice (radius ~3.4 m, ~2.6 m high)."""
    root = joint('rubble'); rnd = random.Random(5)
    for k in range(11):
        b = boulder('rb%d' % k, 40 + k, 0.6 + rnd.random() * 0.3); b.parent = root; b['part'] = 1
        a = rnd.random() * math.tau; d = rnd.random() * 2.4 * (1 if k else 0); s = 1.6 - d * 0.35 + rnd.random() * 0.4
        b.location = (math.cos(a) * d, math.sin(a) * d, 0.2 + (1.6 - d) * 0.5); b.scale = (s, s * 0.9, s * 0.8); b.rotation_euler = (rnd.random(), rnd.random(), rnd.random() * 6)
        for p in b.data.polygons: p.use_smooth = False
    # bake the boulders' scale into their meshes before joining
    bpy.context.view_layer.update()
    finalize(root); return root

def arch():
    """A natural rock arch over the lava tube, spanning X (-6..6), 5.5 m high, 2.6 m thick."""
    root = joint('arch'); rnd = random.Random(9)
    n = 11
    for k in range(n):
        t = k / (n - 1); ang = math.pi * (1 - t)
        x = math.cos(ang) * 6.2; z = math.sin(ang) * 5.0 + 0.4
        w = 2.4 + rnd.random() * 0.6; h = 1.7 + rnd.random() * 0.5
        o = plate(root, (w, 2.6 + rnd.random() * 0.6, h), (x, (rnd.random() - 0.5) * 0.4, z), ROCK_HI if k % 2 else ROCK_LO, bevel=0.22, rot=(0, ang - math.pi / 2 + (rnd.random() - 0.5) * 0.2, (rnd.random() - 0.5) * 0.2))
    for s in (-1, 1): plate(root, (3.4, 3.4, 1.4), (s * 6.4, 0, 0.6), 0x5a4034, bevel=0.3, taper=(0.8, 0.8))
    finalize(root); return root

def halcyon():
    """The carrier Halcyon, ~50 m, nose along +Y (north in game). 0.14.0: a battle-worn OVA carrier with a hammerhead
    prow and twin launch tubes, catapult rails down the deck, a tiered bridge with a turning radar, point-defence
    turrets, VLS hatches, patched armour, three main engines plus side nacelles, belly bay doors that open for drops.
    Moving / blinking parts are their own named objects (hal_radar, hal_tur0/1, hal_bayL/R, hal_beacon, hal_run0-5,
    hal_eng*, hal_win, hal_cat*)."""
    PANEL[0] = 0.45; WEAR[0] = 0.55
    root = joint('halcyon')
    W, G, D, O, P, Y = 0xb4b8be, 0x6a7078, 0x2a2e36, 0xd8682a, 0x8a8478, 0xe0b030
    # ---- hull: a long armoured body, stepped belts down the sides
    plate(root, (11, 40, 5.0), (0, -2, 0), G, bevel=0.3, taper=(0.84, 0.94))
    for s in (-1, 1):
        plate(root, (1.4, 34, 2.6), (s * 5.9, -2, -0.4), D, bevel=0.15, taper=(0.7, 0.96))               # lower belt
        for k in range(6): plate(root, (0.5, 5.2, 1.6), (s * 6.5, -16 + k * 5.6, 0.9), W if k % 2 else P, bevel=0.08)   # armour slabs
        plate(root, (2.6, 7, 2.2), (s * 7.0, 6, 1.2), G, bevel=0.15, taper=(0.8, 0.85))                   # sponson
    # ---- hammerhead prow: wide armoured bow with two launch tubes, tapering to a blade
    plate(root, (15, 9, 4.6), (0, 22, 0.4), G, bevel=0.3, taper=(0.86, 0.8))
    plate(root, (9, 5, 3.2), (0, 28, -0.2), G, bevel=0.25, taper=(0.6, 0.5), top_off=(0, -0.8))
    plate(root, (2.0, 7, 0.8), (0, 30, -1.8), D, bevel=0.1, taper=(0.3, 0.6))                              # ram keel
    for s in (-1, 1):
        # launch tube riding on the bow, fed by the deck's catapult rail (the Kestrel left through one of these)
        cylinder(root, 1.35, 1.35, 11, (s * 3.2, 22, 3.9), G, rot=(math.pi / 2, 0, 0), seg=12, bevel=0.06)
        cylinder(root, 1.0, 1.0, 0.4, (s * 3.2, 27.55, 3.9), 0x101216, rot=(math.pi / 2, 0, 0), seg=12, bevel=0)
        cylinder(root, 1.5, 1.5, 0.5, (s * 3.2, 27.1, 3.9), D, rot=(math.pi / 2, 0, 0), seg=12, bevel=0)
        for k in range(3): cylinder(root, 1.42, 1.42, 0.3, (s * 3.2, 18 + k * 3.2, 3.9), O if k == 2 else D, rot=(math.pi / 2, 0, 0), seg=12, bevel=0)
        plate(root, (0.25, 10, 0.25), (s * 3.2, 22, 5.28), 0xdcd8cc, bevel=0)
        glow(root, 'hal_cat%s' % ('L' if s < 0 else 'R'), (1.7, 0.2, 1.7), (s * 3.2, 27.8, 3.9), 0x60ffb0)
    # ---- flight deck: white deck, two catapult rails, landing lines, VLS hatches, a parked shuttle
    plate(root, (13, 44, 0.6), (0, 2, 2.8), W, bevel=0.1)
    for s in (-1, 1):
        plate(root, (0.7, 40, 0.3), (s * 6.4, 2, 3.0), D, bevel=0.03)                                     # deck edge
        plate(root, (0.5, 22, 0.12), (s * 2.4, 6, 3.13), D, bevel=0)                                       # catapult rails
        plate(root, (0.12, 22, 0.14), (s * 2.4, 6, 3.2), 0x9aa4b0, bevel=0)
        plate(root, (0.5, 3, 0.12), (s * 2.8, 17.6, 3.13), D, bevel=0, rot=(0, 0, s * 0.27))
    plate(root, (0.35, 30, 0.1), (0, -4, 3.13), O, bevel=0)                                               # centre line
    for k in range(7): plate(root, (2.4, 0.5, 0.1), (-3.6, -14 + k * 2.6, 3.13), Y, bevel=0)               # landing dashes
    for k in range(4): plate(root, (1.8, 0.35, 0.1), (0, 24.5 - k * 0.9, 3.13), Y if k % 2 else D, bevel=0)  # bow chevrons
    for i in range(2):
        for j in range(4): plate(root, (1.0, 1.0, 0.12), (-3.6 + i * 1.3, -22 + j * 1.3, 3.13), 0x3a3e46, bevel=0.03)   # VLS hatches
    # landing pad circle (ring of short plates)
    for k in range(16):
        a = k / 16 * math.tau; plate(root, (0.9, 0.22, 0.1), (3.4 + math.cos(a) * 2.2, -16 + math.sin(a) * 2.2, 3.13), Y, bevel=0, rot=(0, 0, a + math.pi / 2))
    # parked shuttle on the pad
    plate(root, (1.6, 3.4, 0.9), (3.4, -16, 3.7), P, bevel=0.15, taper=(0.7, 0.6), top_off=(0, -0.3))
    plate(root, (3.6, 1.2, 0.18), (3.4, -16.8, 3.6), G, bevel=0.04, taper=(0.5, 1))
    # ---- bridge island: tiered tower, window band, mast with crossarms, radar, beacon, whip antennas
    plate(root, (3.6, 10, 4.8), (5.4, -6, 5.6), W, bevel=0.2, taper=(0.86, 0.8))
    plate(root, (3.2, 6, 2.4), (5.2, -5, 9.0), P, bevel=0.18, taper=(0.8, 0.75), top_off=(0, 0.4))
    plate(root, (3.7, 4.2, 1.2), (5.2, -3.8, 10.6), D, bevel=0.12, taper=(0.92, 0.9))
    glow(root, 'hal_win', (3.4, 0.15, 0.4), (5.2, -1.65, 10.6), 0x7ae0ff)
    plate(root, (0.25, 0.25, 5.0), (5.4, -6, 13.6), D, bevel=0)
    for z, w in ((14.6, 3.0), (15.8, 2.0)): plate(root, (w, 0.18, 0.18), (5.4, -6, z), D, bevel=0)
    for dx in (-1.4, 1.4): plate(root, (0.06, 0.06, 2.2), (5.4 + dx, -6, 15.7), D, bevel=0)
    rad = joint('hal_radar', root, (5.4, -6, 12.2))
    plate(rad, (2.8, 0.25, 0.9), (0, 0.35, 0), 0xdcd8cc, bevel=0.05, taper=(1, 1), rot=(0.25, 0, 0))
    plate(rad, (0.3, 0.6, 0.3), (0, 0, -0.1), D, bevel=0.03)
    glow(root, 'hal_beacon', (0.35, 0.35, 0.35), (5.4, -6, 16.3), 0xff3020)
    # ---- point-defence turrets on the sponsons
    for i, s in enumerate((-1, 1)):
        t = joint('hal_tur%d' % i, root, (s * 7.0, 6, 2.6))
        cylinder(t, 1.0, 0.8, 0.8, (0, 0, 0.3), G, seg=10, bevel=0.05)
        for dx in (-0.25, 0.25): cylinder(t, 0.12, 0.12, 2.2, (dx, 1.2, 0.45), D, rot=(math.pi / 2, 0, 0), seg=6, bevel=0)
    # ---- patched, scorched armour: a few mismatched plates riveted on (battle damage repaired in the field)
    for (x, y, w, d, c) in ((-3.2, 6, 2.2, 3.0, 0x9a9488), (2.0, -9, 1.8, 2.4, 0x7a7468), (-4.8, -6, 1.4, 3.6, 0x5a5e66), (4.6, 16, 2.6, 2.0, 0x8a8478)):
        plate(root, (w, d, 0.12), (x, y, 3.16), c, bevel=0.03, rot=(0, 0, 0.05))
    plate(root, (0.7, 3.4, 0.1), (-5.2, 14, 3.16), 0x1c1a1a, bevel=0)                                     # scorch streak
    # ---- stern: engine block with three big nozzles, side nacelles with fin rings
    plate(root, (9, 6, 5.0), (0, -23, 0.2), D, bevel=0.25, taper=(0.9, 0.9))
    for k, x in enumerate((-2.8, 0, 2.8)):
        cylinder(root, 1.35, 1.6, 1.6, (x, -26.4, 0.2), G, rot=(math.pi / 2, 0, 0), seg=12, bevel=0.06)
        glow(root, 'hal_engM%d' % k, (2.2, 0.25, 2.2), (x, -27.25, 0.2), 0x7ac8ff)
    for s in (-1, 1):
        cylinder(root, 2.1, 2.1, 11, (s * 8.0, -16, 0), G, rot=(math.pi / 2, 0, 0), seg=14, bevel=0.08)
        cylinder(root, 2.3, 2.3, 0.5, (s * 8.0, -12, 0), D, rot=(math.pi / 2, 0, 0), seg=14, bevel=0)
        cylinder(root, 2.3, 2.3, 0.5, (s * 8.0, -19, 0), D, rot=(math.pi / 2, 0, 0), seg=14, bevel=0)
        cylinder(root, 2.2, 1.7, 1.2, (s * 8.0, -22.0, 0), D, rot=(math.pi / 2, 0, 0), seg=14, bevel=0)
        cylinder(root, 1.6, 1.6, 0.6, (s * 8.0, -11, 0), 0x101216, rot=(math.pi / 2, 0, 0), seg=14, bevel=0)  # intake
        plate(root, (3.4, 8, 0.8), (s * 5.6, -15, 0.6), G, bevel=0.1)                                     # pylon
        plate(root, (0.4, 4, 2.4), (s * 8.0, -18, 2.6), P, bevel=0.06, taper=(1, 0.6), top_off=(0, -1))    # tail fin
        plate(root, (1.4, 30, 0.5), (s * 5.8, 2, -1.9), O, bevel=0.05)                                     # belly stripe
        glow(root, 'hal_eng%s' % ('L' if s < 0 else 'R'), (3.0, 0.3, 3.0), (s * 8.0, -22.65, 0), 0x7ac8ff)
    # ---- belly: keel fin, hangar with two bay doors (hinged at the outer edge, open for supply drops)
    plate(root, (7, 12, 3.0), (0, -4, -3.6), D, bevel=0.2, taper=(0.8, 0.9))
    plate(root, (0.6, 14, 2.4), (0, -14, -3.4), G, bevel=0.08, taper=(1, 0.7))
    for s, n in ((-1, 'hal_bayL'), (1, 'hal_bayR')):
        bd = joint(n, root, (s * 3.0, -4, -5.15))
        plate(bd, (2.9, 10, 0.25), (-s * 1.45, 0, 0), 0x4a4e56, bevel=0.04)
        plate(bd, (2.9, 0.4, 0.3), (-s * 1.45, -3, -0.02), Y, bevel=0)
    plate(root, (5.6, 9.6, 0.2), (0, -4, -4.95), 0x0c0d10, bevel=0)                                        # dark bay inside
    # ---- lights: nav, running lights down both sides (they chase in game), deck lights, belly spot
    for s, c, n in ((-1, 0xff3030, 'hal_navL'), (1, 0x30ff70, 'hal_navR')): glow(root, n, (0.6, 0.6, 0.6), (s * 7.6, 24, 2.9), c)
    for k in range(6):
        for s in (-1, 1): glow(root, 'hal_run%d%s' % (k, 'L' if s < 0 else 'R'), (0.3, 0.3, 0.3), (s * 6.85, 16 - k * 6, 2.4), 0xffd060)
    for k in range(9): glow(root, 'hal_deck%d' % k, (0.25, 0.25, 0.1), (0, 14 - k * 3.6, 3.2), 0xffc040)
    glow(root, 'hal_spot', (1.2, 1.2, 0.4), (0, 10, -3.0), 0xfff4d8)
    finalize(root); PANEL[0] = 0; WEAR[0] = 0; return root

def dropcrate():
    """0.14.0: a Halcyon supply pod: reinforced container on an airbag, strobe and whip antenna, red-cross and
    ammo panels, side doors that fall open on landing (drop_doorL/R), on a 16-gore striped canopy with a vent,
    hem and 8 shroud lines to a riser ring (chute / canopy)."""
    PANEL[0] = 0.35; WEAR[0] = 0.5
    root = joint('dropcrate')
    B, F, O = 0x4a4c3a, 0x2e302a, 0xd8682a
    plate(root, (1.5, 1.5, 1.3), (0, 0, 0.75), B, bevel=0.06)
    for sx in (-1, 1):                                                                       # corner posts
        for sy in (-1, 1): plate(root, (0.18, 0.18, 1.42), (sx * 0.72, sy * 0.72, 0.75), F, bevel=0.03)
    for z in (0.18, 1.36): plate(root, (1.62, 1.62, 0.12), (0, 0, z), F, bevel=0.03)          # frame rings
    for sy in (-1, 1): plate(root, (1.54, 0.08, 0.36), (0, sy * 0.76, 0.98), O, bevel=0.01)    # orange bands
    # red cross panel (front) and ammo stripes (back)
    plate(root, (0.08, 0.7, 0.7), (0.77, 0, 0.72), 0xe8e4dc, bevel=0.01)
    plate(root, (0.1, 0.5, 0.14), (0.79, 0, 0.72), 0xc02020, bevel=0); plate(root, (0.1, 0.14, 0.5), (0.79, 0, 0.72), 0xc02020, bevel=0)
    for k in range(3): plate(root, (0.08, 0.16, 0.6), (-0.77, -0.3 + k * 0.3, 0.72), 0xe0b030, bevel=0.01)
    # airbag cushion under it (grey-white lumpy ring)
    for k in range(8):
        a = k / 8 * math.tau; ico(root, 0.42, (math.cos(a) * 0.6, math.sin(a) * 0.6, 0.12), 0xc8c4b8, scale=(1, 1, 0.55), sub=1)
    # top: hatch, strobe on a short post, whip antenna, lifting eyes, strap cross
    plate(root, (0.9, 0.9, 0.1), (0, 0, 1.46), F, bevel=0.02)
    plate(root, (0.1, 0.1, 0.3), (0.45, 0.45, 1.6), F, bevel=0)
    glow(root, 'drop_lamp', (0.2, 0.2, 0.16), (0.45, 0.45, 1.8), 0x60ffb0)
    plate(root, (0.03, 0.03, 1.6), (-0.5, 0.5, 2.2), 0x2a2a2e, bevel=0)
    for a in (0.785, -0.785): plate(root, (2.0, 0.12, 0.04), (0, 0, 1.49), O, bevel=0, rot=(0, 0, a))
    # side doors: hinged at the bottom edge, fall open on landing to show the glowing supplies
    for s, n in ((-1, 'drop_doorL'), (1, 'drop_doorR')):
        d = joint(n, root, (0, s * 0.78, 0.18))
        plate(d, (1.2, 0.06, 1.05), (0, 0, 0.55), 0x5a5c48, bevel=0.02)
        plate(d, (1.0, 0.08, 0.12), (0, s * 0.02, 0.85), O, bevel=0)
    glow(root, 'drop_core', (1.0, 1.0, 0.7), (0, 0, 0.72), 0x60ffb0)
    # the parachute: a joint 6.5 m above, canopy with 16 alternating gores, vent hole, hem; 8 lines to a riser ring
    ch = joint('chute', root, (0, 0, 6.5))
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=8, radius=3.4)
    for v in list(bm.verts):
        if v.co.z < -0.4: v.co.z = -0.4 + (v.co.z + 0.4) * 0.05
        # scalloped hem: each gore bellies out between the lines
        a = math.atan2(v.co.y, v.co.x); v.co.x *= 1 + 0.06 * abs(math.sin(a * 8)); v.co.y *= 1 + 0.06 * abs(math.sin(a * 8))
        v.co.z *= 0.6
    top = [f for f in bm.faces if all(v.co.z > 1.9 for v in f.verts)]
    bmesh.ops.delete(bm, geom=top, context='FACES')                                           # vent hole
    co = mesh_obj('canopy', bm, ch); co['part'] = 1
    # one colour per gore, decided by the face's centre so the stripes stay crisp (corner colours would smear)
    me = co.data; ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for f in me.polygons:
        c = f.center; k = int(((math.atan2(c.y, c.x) + math.pi) / math.tau) * 16) % 16
        col = hexcol(0xe8e4dc if k % 2 else 0xd8682a)
        if c.z < -0.1: col = tuple(x * 0.82 for x in col[:3]) + (1,)
        for li in f.loop_indices: ca.data[li].color = col
        f.use_smooth = True
    me.color_attributes.active_color = ca; me.color_attributes.render_color_index = 0; me.materials.clear(); me.materials.append(mat('frame'))
    cylinder(ch, 3.6, 3.6, 0.16, (0, 0, -0.32), 0xb85a22, seg=16, bevel=0)                    # hem band
    for k in range(8):
        a = k / 8 * math.tau + math.pi / 8
        top = Vector((math.cos(a) * 3.4, math.sin(a) * 3.4, -0.3)); bot = Vector((0, 0, -4.7))
        mid = (top + bot) / 2; d = bot - top
        ln = plate(ch, (0.035, 0.035, d.length), tuple(mid), 0x2a2a2e, bevel=0)
        ln.rotation_mode = 'QUATERNION'; ln.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    cylinder(ch, 0.22, 0.22, 0.08, (0, 0, -4.7), 0x2a2a2e, seg=8, bevel=0)                      # riser ring
    for k in range(4):
        a = k / 4 * math.tau + math.pi / 4; top = Vector((0, 0, -4.7)); bot = Vector((math.cos(a) * 0.6, math.sin(a) * 0.6, -6.5 + 1.5))
        mid = (top + bot) / 2; d = bot - top
        ln = plate(ch, (0.06, 0.06, d.length), tuple(mid), O, bevel=0)
        ln.rotation_mode = 'QUATERNION'; ln.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    finalize(root); PANEL[0] = 0; WEAR[0] = 0; return root

def blackbox():
    root = joint('blackbox')
    plate(root, (0.7, 0.5, 0.45), (0, 0, 0.22), 0xff7a1a, bevel=0.06)
    for s in (-1, 1): plate(root, (0.72, 0.08, 0.46), (s * 0.18, 0, 0.22), 0xf0f0e8, bevel=0.01, rot=(0, 0, math.pi / 2))
    plate(root, (0.04, 0.04, 0.8), (0.25, 0.15, 0.8), 0x2a2a2e, bevel=0)
    glow(root, 'bb_lamp', (0.14, 0.14, 0.14), (-0.2, 0.1, 0.5), 0xffb030)
    finalize(root); return root

def bowser():
    """Sable fuel bowser on skids, with a hose reel (crawlers refuel here)."""
    root = joint('bowser')
    R, D = 0x6a2a22, 0x2a2426
    plate(root, (2.6, 5.2, 0.4), (0, 0, 0.3), D, bevel=0.05)
    cylinder(root, 1.1, 1.1, 4.6, (0, 0, 1.6), R, rot=(math.pi / 2, 0, 0), seg=16, bevel=0.06)
    for y in (-1.6, 0, 1.6): cylinder(root, 1.15, 1.15, 0.16, (0, y, 1.6), D, rot=(math.pi / 2, 0, 0), seg=16, bevel=0)
    plate(root, (0.5, 0.6, 0.5), (0, 0, 2.9), D, bevel=0.04)
    cylinder(root, 0.45, 0.45, 0.5, (1.4, -2.0, 1.0), 0xd8a030, rot=(0, math.pi / 2, 0), seg=12, bevel=0)
    plate(root, (0.1, 1.6, 0.1), (1.2, 0, 2.2), 0xd8a030, bevel=0)
    glow(root, 'bowser_lamp', (0.16, 0.16, 0.16), (-1.0, 2.4, 2.4), 0xff3020)
    finalize(root); return root

def render(objs, path):
    scn = bpy.context.scene; scn.render.engine = 'CYCLES'; scn.cycles.samples = 24
    scn.render.resolution_x, scn.render.resolution_y = 1600, 800
    xs = {'ledge': -30, 'pillar': -18, 'rubble': -12, 'arch': -3, 'halcyon': 22, 'dropcrate': 6, 'blackbox': 9, 'bowser': 12}
    for o in objs: o.location.x = xs.get(o.name, 0)
    for o in objs:
        if o.name == 'pillar': o.scale = (1.8, 1.8, 10)
        if o.name == 'halcyon': o.location.z = 4; o.scale = (0.6, 0.6, 0.6)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
    cam.location = (-4, -60, 40); cam.rotation_euler = (math.radians(56), 0, 0); cam.data.lens = 32
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun)
    sun.data.energy = 4; sun.rotation_euler = (math.radians(50), math.radians(-30), math.radians(-40))
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.08, 0.09, 0.12, 1)
    bpy.ops.mesh.primitive_plane_add(size=200)
    scn.render.filepath = path; bpy.ops.render.render(write_still=True)

def render_close(objs):
    """Close-ups of the Halcyon (3/4 from above, like the game camera, and from below) and the supply drop."""
    scn = bpy.context.scene; scn.render.engine = 'CYCLES'; scn.cycles.samples = 32
    scn.render.resolution_x, scn.render.resolution_y = 1400, 900
    keep = set()
    for o in objs:
        if o.name in ('halcyon', 'dropcrate'): keep |= {o.name} | {c.name for c in o.children_recursive}
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.name not in keep: o.hide_render = True
    hal = bpy.data.objects['halcyon']; dc = bpy.data.objects['dropcrate']
    hal.location = (0, 0, 0); dc.location = (0, 0, -200)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam; cam.data.lens = 35
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun)
    sun.data.energy = 3.5; sun.rotation_euler = (math.radians(40), math.radians(-25), math.radians(-30))
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.12, 0.13, 0.17, 1)
    def shot(loc, look, path):
        cam.location = loc; d = Vector(look) - Vector(loc); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = path; bpy.ops.render.render(write_still=True)
    shot((-38, -42, 40), (0, 0, 2), '/tmp/ns/renders/hal_top.png')
    shot((30, 40, -14), (0, 0, -1), '/tmp/ns/renders/hal_low.png')
    hal.location = (0, 0, -200); dc.location = (0, 0, 0)
    shot((9, -12, 7), (0, 0, 3.4), '/tmp/ns/renders/drop.png')

if __name__ == '__main__':
    reset()
    objs = [ledge(), pillar(), rubble(), arch(), halcyon(), dropcrate(), blackbox(), bowser()]
    for o in objs: print(o.name, tri_count(o))
    export(os.path.join(ROOT, 'assets/models/ns_world.glb'), objs)
    if '--render' in sys.argv: render(objs, '/tmp/ns/renders/world.png')
    if '--ship' in sys.argv: render_close(objs)
