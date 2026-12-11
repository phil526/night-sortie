# 0.19.0: scenery for the five new operations. Each prop is one mesh (vertex colours, 'frame' material) so
# the game can instance hundreds of them; lit windows and lamps are separate '<name>_glow' meshes the game
# instances with the same matrices and a glow material.
#   White Shelf: snow-laden pines, an ice spire
#   Green Dark:  a buttressed canopy tree, a leaning palm, ferns, a mangrove clump
#   Fallen City: four broken tower blocks (+ window glows), a street lamp (+ glow), a burnt car, a road barrier
#   The Cylinder: two colony houses (+ window glows), a round orchard tree, a grain silo, a hedge
#   Mare Noctis: a habitat dome (+ glow band), a dish antenna, an ore hopper
# Run: /tmp/bvenv/bin/python tools/blender/make_stages.py [--render]
import sys, os, math, random
sys.path.insert(0, os.path.dirname(__file__))
import bpy, bmesh
from mathutils import Vector, noise
from ns_kit import *
from make_props import mesh_obj, paint, lerp
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))

def done(root):
    finalize(root)
    for p in root.data.polygons: p.use_smooth = False
    return root

def quad_glow(parent, name, quads, hexc):
    """Emissive quads (list of 4-corner tuples) joined into one mesh named name."""
    bm = bmesh.new()
    for q in quads:
        vs = [bm.verts.new(c) for c in q]; bm.faces.new(vs)
    o = mesh_obj(name, bm, parent)
    o.data.materials.append(mat('glow_%06x' % hexc, emissive=hexc))
    return o

# ------------------------------------------------------------------ White Shelf
def pine(name, seed, h=7.0):
    rnd = random.Random(seed); root = joint(name)
    cylinder(root, 0.22, 0.14, h * 0.35, (0, 0, h * 0.17), 0x2a2018, seg=6, bevel=0)
    tiers = 5
    for k in range(tiers):
        t = k / tiers; z = h * (0.18 + t * 0.7); r = (1.0 - t * 0.78) * h * 0.3
        cone = cylinder(root, r, r * 0.12, h * 0.3, (0, 0, z + h * 0.12), 0x14221c, seg=9, bevel=0)
        cone.rotation_euler = (0, 0, rnd.random() * 3)
        # snow: the upper half of every tier is painted white (reads from the high camera)
        me = cone.data
        ca = me.color_attributes['Col']
        for poly in me.polygons:
            for li in poly.loop_indices:
                v = me.vertices[me.loops[li].vertex_index].co
                up = poly.normal.z > 0.3 and (v.z > -h * 0.02 or rnd.random() < 0.6)
                ca.data[li].color = hexcol(0xdde8f4) if up else hexcol(0x0f1c17)
    return done(root)

def icespire(name, seed):
    rnd = random.Random(seed); root = joint(name)
    for k in range(5):
        a = rnd.random() * math.tau; d = rnd.random() * 0.8; hh = 2 + rnd.random() * 4.5
        p = plate(root, (0.9 + rnd.random() * 0.8, 0.8 + rnd.random() * 0.7, hh), (math.cos(a) * d, math.sin(a) * d, hh / 2 - 0.2), 0x9cc4e8, taper=(0.25, 0.3), bevel=0.06, rot=((rnd.random() - 0.5) * 0.35, (rnd.random() - 0.5) * 0.35, rnd.random() * 3))
    return done(root)

# ------------------------------------------------------------------ Green Dark
def blob(parent, r, loc, col_top, col_low, seed, squash=0.55):
    o = ico(parent, r, loc, 0xffffff, (1, 1, squash), sub=2)
    me = o.data; ca = me.color_attributes['Col']; off = Vector((seed, seed * 1.7, seed * 2.3))
    for v in me.vertices:
        v.co *= 1 + noise.noise(v.co * 1.2 + off) * 0.28
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            k = max(0, min(1, (v.z / r + 0.6) / 1.4 + noise.noise(v * 2.1 + off) * 0.3))
            ca.data[li].color = lerp(hexcol(col_low), hexcol(col_top), k)
    for p in me.polygons: p.use_smooth = False
    return o

def jtree(name, seed, h=9.0):
    rnd = random.Random(seed); root = joint(name)
    cylinder(root, 0.42, 0.26, h, (0, 0, h / 2), 0x3a3426, seg=7, bevel=0)
    for k in range(4):  # buttress roots
        a = k / 4 * math.tau + rnd.random() * 0.4
        plate(root, (1.6, 0.12, 1.4), (math.cos(a) * 0.7, math.sin(a) * 0.7, 0.6), 0x342e22, taper=(0.15, 1), bevel=0, rot=(0, 0, a))
    for k in range(5):
        a = rnd.random() * math.tau; d = 0.8 + rnd.random() * 1.8; r = 2.0 + rnd.random() * 1.4
        blob(root, r, (math.cos(a) * d, math.sin(a) * d, h - 0.6 + rnd.random() * 1.6), 0x3e6a34, 0x0e2014, seed * 7 + k)
    blob(root, 2.6, (0, 0, h + 1.2), 0x4a7a3a, 0x163020, seed * 11)
    return done(root)

def palm(name, seed, h=7.5):
    rnd = random.Random(seed); root = joint(name)
    lean = 0.25 + rnd.random() * 0.2
    for k in range(6):
        t = k / 6
        cylinder(root, 0.26 - t * 0.08, 0.24 - t * 0.08, h / 6 + 0.05, (lean * h * t * t, 0, h * (t + 1 / 12)), 0x4a4030, seg=6, bevel=0, rot=(0, lean * 1.2 * t, 0))
    top = Vector((lean * h, 0, h))
    bm = bmesh.new()
    for k in range(9):
        a = k / 9 * math.tau + rnd.random() * 0.3; L = 3.0 + rnd.random() * 1.2
        for s in range(4):
            t0, t1 = s / 4, (s + 1) / 4
            def pt(t, w):
                return top + Vector((math.cos(a) * L * t + math.cos(a + 1.57) * w, math.sin(a) * L * t + math.sin(a + 1.57) * w, 0.4 - (t * t) * 1.8))
            w0, w1 = 0.45 * math.sin(math.pi * max(0.12, t0)), 0.45 * math.sin(math.pi * max(0.12, t1))
            vs = [bm.verts.new(pt(t0, -w0)), bm.verts.new(pt(t1, -w1)), bm.verts.new(pt(t1, w1)), bm.verts.new(pt(t0, w0))]
            bm.faces.new(vs)
    f = mesh_obj('fronds', bm, root); f['part'] = 1
    paint(f, lambda v, n: 0x3a6a30 if v.z > h - 0.2 else 0x1e3a1c)
    return done(root)

def fern(name, seed):
    rnd = random.Random(seed)
    bm = bmesh.new()
    for k in range(11):
        a = k / 11 * math.tau + rnd.random() * 0.4; L = 0.9 + rnd.random() * 0.7; up = 0.5 + rnd.random() * 0.4
        for s in range(3):
            t0, t1 = s / 3, (s + 1) / 3
            def pt(t, w): return Vector((math.cos(a) * L * t + math.cos(a + 1.57) * w, math.sin(a) * L * t + math.sin(a + 1.57) * w, up * math.sin(t * 2.4) * 0.9))
            w0, w1 = 0.18 * (1 - t0) + 0.02, 0.18 * (1 - t1) + 0.02
            vs = [bm.verts.new(pt(t0, -w0)), bm.verts.new(pt(t1, -w1)), bm.verts.new(pt(t1, w1)), bm.verts.new(pt(t0, w0))]
            bm.faces.new(vs)
    o = mesh_obj(name, bm)
    paint(o, lambda v, n: 0x4a8a3a if v.z > 0.3 else 0x1e3a1a)
    o.data.materials.clear(); o.data.materials.append(mat('foliage', rough=0.9, metal=0))
    return o

# ------------------------------------------------------------------ Fallen City
def tower(name, seed, w, d, h):
    """A broken concrete block: floors, window bands, a jagged top, roof clutter, lit windows in _glow."""
    rnd = random.Random(seed); root = joint(name)
    plate(root, (w, d, h), (0, 0, h / 2), 0x5a5856, bevel=0.08)
    floors = int(h // 3)
    quads = []
    for f in range(floors):
        z = 1.4 + f * 3
        if z > h - 1: break
        # dark window band all round each floor
        for sx, sy, ww, dd in ((0, -d / 2 - 0.02, w * 0.92, 0.04), (0, d / 2 + 0.02, w * 0.92, 0.04), (-w / 2 - 0.02, 0, 0.04, d * 0.92), (w / 2 + 0.02, 0, 0.04, d * 0.92)):
            plate(root, (ww, dd, 1.1), (sx, sy, z), 0x121416, bevel=0)
        # a few windows still lit
        for side in range(4):
            n = int((w if side < 2 else d) // 1.6)
            for i in range(n):
                if rnd.random() > 0.16: continue
                u = (i + 0.5) / n - 0.5
                if side == 0: c = (u * w * 0.92, -d / 2 - 0.06); ax = (0.55, 0)
                elif side == 1: c = (u * w * 0.92, d / 2 + 0.06); ax = (0.55, 0)
                elif side == 2: c = (-w / 2 - 0.06, u * d * 0.92); ax = (0, 0.55)
                else: c = (w / 2 + 0.06, u * d * 0.92); ax = (0, 0.55)
                quads.append(((c[0] - ax[0], c[1] - ax[1], z - 0.45), (c[0] + ax[0], c[1] + ax[1], z - 0.45), (c[0] + ax[0], c[1] + ax[1], z + 0.45), (c[0] - ax[0], c[1] - ax[1], z + 0.45)))
    # jagged broken top: chunks of the next floor still standing, rebar stubs, a collapsed corner
    for k in range(4):
        cw, cd = w * (0.2 + rnd.random() * 0.3), d * (0.2 + rnd.random() * 0.3); ch = 1 + rnd.random() * 2.4
        plate(root, (cw, cd, ch), ((rnd.random() - 0.5) * (w - cw), (rnd.random() - 0.5) * (d - cd), h + ch / 2 - 0.1), 0x6a6864, bevel=0.05, taper=(0.8 + rnd.random() * 0.2, 0.7 + rnd.random() * 0.3))
    for k in range(6):
        plate(root, (0.08, 0.08, 0.8 + rnd.random()), ((rnd.random() - 0.5) * w * 0.9, (rnd.random() - 0.5) * d * 0.9, h + 0.4), 0x5a3a2a, bevel=0, rot=((rnd.random() - 0.5) * 0.6, (rnd.random() - 0.5) * 0.6, 0))
    plate(root, (1.4, 1.0, 0.8), ((rnd.random() - 0.5) * w * 0.5, (rnd.random() - 0.5) * d * 0.5, h + 0.4), 0x3a3c40, bevel=0.04)
    # rubble at the foot
    for k in range(5):
        a = rnd.random() * math.tau
        plate(root, (1 + rnd.random(), 0.8 + rnd.random(), 0.5 + rnd.random() * 0.4), (math.cos(a) * (w / 2 + 0.6), math.sin(a) * (d / 2 + 0.6), 0.25), 0x4a4846, bevel=0.06, rot=(rnd.random() * 0.4, rnd.random() * 0.4, rnd.random() * 3))
    done(root)
    if quads: quad_glow(None, name + '_glow', quads, 0xffc878)
    return root

def lamp(name):
    root = joint(name)
    cylinder(root, 0.12, 0.09, 6.2, (0, 0, 3.1), 0x3a3c42, seg=6, bevel=0)
    plate(root, (0.1, 1.6, 0.1), (0, -0.75, 6.1), 0x3a3c42, bevel=0)
    plate(root, (0.36, 0.7, 0.16), (0, -1.5, 6.0), 0x2a2c30, bevel=0.02)
    done(root)
    quad_glow(None, name + '_glow', [((-0.14, -1.8, 5.9), (0.14, -1.8, 5.9), (0.14, -1.2, 5.9), (-0.14, -1.2, 5.9))], 0xfff0c8)
    return root

def car(name, seed):
    rnd = random.Random(seed); root = joint(name)
    plate(root, (1.9, 4.2, 0.8), (0, 0, 0.55), 0x3a2a22, bevel=0.12)
    plate(root, (1.7, 2.2, 0.7), (0, 0.2, 1.2), 0x241a16, bevel=0.1, taper=(0.85, 0.75))
    for sx in (-0.95, 0.95):
        for sy in (-1.3, 1.3): cylinder(root, 0.36, 0.36, 0.25, (sx, sy, 0.3), 0x141210, rot=(0, math.pi / 2, 0), seg=8, bevel=0)
    return done(root)

def jersey(name):
    root = joint(name)
    plate(root, (3.0, 0.7, 0.9), (0, 0, 0.45), 0x8a8682, taper=(1, 0.45), bevel=0.04)
    for k in range(3): plate(root, (0.5, 0.72, 0.12), (-1 + k, 0, 0.7), 0xc8a030, bevel=0)
    return done(root)

# ------------------------------------------------------------------ The Cylinder
def house(name, seed, w, d, floors):
    rnd = random.Random(seed); root = joint(name)
    hh = floors * 2.8
    wall = [0xc8bca8, 0xb8c4c0, 0xd0c4b0][seed % 3]; roofc = [0x5a3a34, 0x3a4450, 0x4a4a3a][seed % 3]
    plate(root, (w, d, hh), (0, 0, hh / 2), wall, bevel=0.05)
    # pitched roof: a prism along X
    bm = bmesh.new(); ov = 0.35; rh = 1.6
    pts = [(-w / 2 - ov, -d / 2 - ov, hh), (w / 2 + ov, -d / 2 - ov, hh), (w / 2 + ov, 0, hh + rh), (-w / 2 - ov, 0, hh + rh), (-w / 2 - ov, d / 2 + ov, hh), (w / 2 + ov, d / 2 + ov, hh)]
    v = [bm.verts.new(p) for p in pts]
    bm.faces.new((v[0], v[1], v[2], v[3])); bm.faces.new((v[3], v[2], v[5], v[4])); bm.faces.new((v[0], v[3], v[4])); bm.faces.new((v[1], v[5], v[2]))
    r = mesh_obj('roof', bm, root); r['part'] = 1; paint(r, lambda vv, n: roofc if n.z > 0.2 else lerp(hexcol(wall), hexcol(0), 0.3))
    plate(root, (0.5, 0.5, 1.2), (w * 0.25, 0.4, hh + 1.4), 0x6a5a50, bevel=0.03)
    quads = []
    for f in range(floors):
        z = 1.4 + f * 2.8
        for side in (-1, 1):
            n = max(1, int(w // 2))
            for i in range(n):
                lit = rnd.random() < 0.45; u = (i + 0.5) / n - 0.5
                x = u * w * 0.8; y = side * (d / 2 + 0.03)
                plate(root, (0.9, 0.06, 1.0), (x, y, z), 0x1a1e26, bevel=0)
                if lit: quads.append(((x - 0.38, y + side * 0.04, z - 0.42), (x + 0.38, y + side * 0.04, z - 0.42), (x + 0.38, y + side * 0.04, z + 0.42), (x - 0.38, y + side * 0.04, z + 0.42)))
    plate(root, (1.0, 0.08, 2.0), (-w * 0.3, -d / 2 - 0.03, 1.0), 0x3a2e28, bevel=0)
    done(root)
    if quads: quad_glow(None, name + '_glow', quads, 0xffd890)
    return root

def otree(name, seed):
    root = joint(name)
    cylinder(root, 0.2, 0.15, 1.8, (0, 0, 0.9), 0x4a3a2a, seg=6, bevel=0)
    blob(root, 1.6, (0, 0, 2.7), 0x5a9a44, 0x1e3a1c, seed, squash=0.85)
    return done(root)

def silo(name):
    root = joint(name)
    cylinder(root, 2.2, 2.2, 9, (0, 0, 4.5), 0x9a9a92, seg=16, bevel=0.04)
    for z in (2.5, 5, 7.5): cylinder(root, 2.26, 2.26, 0.14, (0, 0, z), 0x6a6a64, seg=16, bevel=0)
    o = ico(root, 2.2, (0, 0, 9), 0xa8a8a0, (1, 1, 0.5), sub=2)
    plate(root, (0.3, 0.3, 10), (2.3, 0, 5), 0x4a4a46, bevel=0)
    return done(root)

def hedge(name, seed):
    root = joint(name)
    blob(root, 1.0, (0, 0, 0.7), 0x3a6a30, 0x12261a, seed, squash=0.75).scale = (2.6, 0.9, 0.75)
    return done(root)

# ------------------------------------------------------------------ Mare Noctis
def dome(name):
    root = joint(name)
    o = ico(root, 6, (0, 0, 0), 0xd8d8dc, (1, 1, 0.62), sub=3)
    me = o.data; ca = me.color_attributes['Col']
    for poly in me.polygons:
        c = poly.center
        band = abs(math.sin(math.atan2(c.y, c.x) * 6)) < 0.12 or abs(math.sin(c.z * 1.6)) < 0.1
        for li in poly.loop_indices: ca.data[li].color = hexcol(0x6a6c72) if band else hexcol(0xd0d0d6)
    cylinder(root, 6.3, 6.1, 0.8, (0, 0, 0.2), 0x5a5c62, seg=24, bevel=0.04)
    plate(root, (2.4, 3.2, 2.4), (0, -6.8, 1.2), 0xc8c8cc, bevel=0.1)
    done(root)
    # a ring of lit windows round the dome
    quads = []
    for k in range(24):
        a0, a1 = k / 24 * math.tau, (k + 0.6) / 24 * math.tau; r = 6.02; z0, z1 = 1.2, 1.7
        quads.append(((math.cos(a0) * r, math.sin(a0) * r, z0), (math.cos(a1) * r, math.sin(a1) * r, z0), (math.cos(a1) * r * 0.985, math.sin(a1) * r * 0.985, z1), (math.cos(a0) * r * 0.985, math.sin(a0) * r * 0.985, z1)))
    quad_glow(None, name + '_glow', quads, 0xa8d8ff)
    return root

def dish(name):
    root = joint(name)
    for k in range(3):
        a = k / 3 * math.tau
        plate(root, (0.18, 0.18, 4.2), (math.cos(a) * 1.1, math.sin(a) * 1.1, 2.0), 0x6a6c72, bevel=0, top_off=(-math.cos(a) * 0.9, -math.sin(a) * 0.9))
    o = ico(root, 2.6, (0, 0, 5.0), 0xe0e0e4, (1, 1, 0.3), sub=2)
    o.rotation_euler = (0.6, 0, 0)
    cylinder(root, 0.08, 0.06, 2.2, (0, -0.7, 6.0), 0x4a4a50, rot=(0.6, 0, 0), seg=6, bevel=0)
    return done(root)

def hopper(name):
    root = joint(name)
    plate(root, (4, 4, 3), (0, 0, 4.5), 0x8a6a3a, taper=(0.35, 0.35), bevel=0.06)
    for sx in (-1.6, 1.6):
        for sy in (-1.6, 1.6): plate(root, (0.3, 0.3, 3.2), (sx, sy, 1.6), 0x4a4a50, bevel=0)
    plate(root, (4.2, 4.2, 0.3), (0, 0, 6.1), 0x5a5a60, bevel=0.03)
    return done(root)

def render(objs, path):
    scn = bpy.context.scene; scn.render.engine = 'CYCLES'; scn.cycles.samples = 24
    scn.render.resolution_x, scn.render.resolution_y = 1600, 700
    x = -40
    for o in objs:
        o.location.x = x
        g = bpy.data.objects.get(o.name + '_glow')
        if g: g.location.x = x
        x += 8 if o.dimensions.x < 8 else o.dimensions.x + 3
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
    cam.location = (x / 2 - 40, -95, 55); cam.rotation_euler = (math.radians(60), 0, 0); cam.data.lens = 34
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun)
    sun.data.energy = 4; sun.rotation_euler = (math.radians(50), math.radians(-30), math.radians(-40))
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.08, 0.09, 0.12, 1)
    bpy.ops.mesh.primitive_plane_add(size=400)
    scn.render.filepath = path; bpy.ops.render.render(write_still=True)

if __name__ == '__main__':
    reset()
    objs = [pine('pine0', 1, 7), pine('pine1', 2, 9.5), icespire('icespire', 3),
            jtree('jtree0', 4, 9), jtree('jtree1', 5, 11), palm('palm', 6), fern('fern', 7),
            tower('tower0', 8, 8, 7, 10), tower('tower1', 9, 6, 9, 15), tower('tower2', 10, 10, 8, 7), tower('tower3', 11, 7, 7, 19),
            lamp('lamp'), car('car', 12), jersey('jersey'),
            house('house0', 13, 6, 5, 1), house('house1', 14, 7, 6, 2), otree('otree', 15), silo('silo'), hedge('hedge', 16),
            dome('dome'), dish('dish'), hopper('hopper')]
    glows = [o for o in bpy.data.objects if o.name.endswith('_glow')]
    for o in objs: print(o.name, tri_count(o))
    export(os.path.join(ROOT, 'assets/models/ns_stages.glb'), objs + glows)
    if '--render' in sys.argv: render(objs, '/tmp/ns/renders/stages.png')
