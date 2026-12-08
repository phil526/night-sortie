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
    """The carrier Halcyon, ~48 m, nose along +Y (north in game). Lights kept as separate objects."""
    root = joint('halcyon')
    W, G, D, O = 0xa8aeb6, 0x6a7078, 0x2a2e36, 0xd8682a
    plate(root, (11, 44, 5.0), (0, 0, 0), G, bevel=0.3, taper=(0.82, 0.92))
    plate(root, (9, 12, 3.6), (0, 26, -0.6), G, bevel=0.3, taper=(0.5, 0.6), top_off=(0, -1.5))   # nose
    plate(root, (13, 38, 0.6), (0, -1, 2.8), W, bevel=0.1)                                           # flight deck
    plate(root, (0.5, 34, 0.1), (0, -2, 3.15), O, bevel=0)                                          # deck stripe
    for s in (-1, 1): plate(root, (0.6, 38, 0.3), (s * 6.4, -1, 3.0), D, bevel=0.03)
    plate(root, (3.4, 9, 6.5), (5.2, -6, 6.2), W, bevel=0.2, taper=(0.85, 0.8))                    # bridge island
    plate(root, (3.6, 4, 1.3), (5.2, -4.5, 9.6), D, bevel=0.1)
    for k in range(6): plate(root, (0.1, 0.7, 0.4), (3.4, -6.2 + k * 0.75, 9.7), 0x40c8ff if k % 2 else D, bevel=0)
    plate(root, (0.2, 0.2, 4.0), (5.6, -8, 12.0), D, bevel=0)
    plate(root, (2.4, 0.2, 0.2), (5.6, -8, 13.2), D, bevel=0)
    plate(root, (7, 10, 3.0), (0, -6, -3.6), D, bevel=0.2, taper=(0.8, 0.9))                       # belly hangar
    for s in (-1, 1):
        cylinder(root, 2.1, 2.1, 9, (s * 6.8, -18, 0), G, rot=(math.pi / 2, 0, 0), seg=14, bevel=0.08)
        cylinder(root, 1.6, 1.6, 0.6, (s * 6.8, -22.8, 0), D, rot=(math.pi / 2, 0, 0), seg=14, bevel=0)
        plate(root, (3.0, 6, 0.8), (s * 5, -15, 0.6), G, bevel=0.1)
        plate(root, (1.4, 30, 0.5), (s * 5.8, 4, -1.8), O, bevel=0.05)
    for s, c, n in ((-1, 0xff3030, 'hal_navL'), (1, 0x30ff70, 'hal_navR')): glow(root, n, (0.6, 0.6, 0.6), (s * 6.6, 10, 2.9), c)
    for s in (-1, 1): glow(root, 'hal_eng%s' % ('L' if s < 0 else 'R'), (2.8, 0.3, 2.8), (s * 6.8, -23.15, 0), 0x7ac8ff)
    for k in range(9): glow(root, 'hal_deck%d' % k, (0.25, 0.25, 0.1), (0, 14 - k * 3.6, 3.2), 0xffc040)
    glow(root, 'hal_spot', (1.2, 1.2, 0.4), (0, 8, -3.0), 0xfff4d8)
    finalize(root); return root

def dropcrate():
    root = joint('dropcrate')
    plate(root, (1.5, 1.5, 1.2), (0, 0, 0.6), 0x4a4c3a, bevel=0.06)
    for s in (-1, 1): plate(root, (1.54, 0.2, 1.24), (0, s * 0.45, 0.6), 0xd8682a, bevel=0.02)
    glow(root, 'drop_lamp', (0.2, 0.2, 0.12), (0.5, 0.5, 1.26), 0x60ffb0)
    ch = joint('chute', root, (0, 0, 6.5))
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=6, radius=3.2)
    for v in list(bm.verts):
        if v.co.z < -0.2: v.co.z = -0.2 + (v.co.z + 0.2) * 0.05
        v.co.z *= 0.55
    co = mesh_obj('canopy', bm, ch); co['part'] = 1
    paint(co, lambda v, n: 0xe8e4dc if (math.atan2(v.y, v.x) * 6 / math.pi) % 2 < 1 else 0xd8682a)
    for k in range(4):
        a = k / 4 * math.tau + math.pi / 4
        ln = plate(ch, (0.04, 0.04, 6.4), (math.cos(a) * 1.6, math.sin(a) * 1.6, -3.0), 0x2a2a2e, bevel=0, rot=(math.sin(a) * 0.33, -math.cos(a) * 0.33, 0))
    finalize(root); return root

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

if __name__ == '__main__':
    reset()
    objs = [ledge(), pillar(), rubble(), arch(), halcyon(), dropcrate(), blackbox(), bowser()]
    for o in objs: print(o.name, tri_count(o))
    export(os.path.join(ROOT, 'assets/models/ns_world.glb'), objs)
    if '--render' in sys.argv: render(objs, '/tmp/ns/renders/world.png')
