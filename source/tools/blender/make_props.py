# Environment props from the ChatGPT props sheet (art/sheets/03): flat sandstone outcrops with strata and a
# skirt of fallen slabs, loose boulders, dry scrub, the supply cache, the relay mast and the beacon pylons.
# Rocks are made at radius ~1, height ~1 so the game scales them to each outcrop's footprint.
# Run: /tmp/bvenv/bin/python tools/blender/make_props.py [--render]
import sys, os, math, random
sys.path.insert(0, os.path.dirname(__file__))
import bpy, bmesh
from mathutils import Vector, noise
from ns_kit import *
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))

def mesh_obj(name, bm, parent=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if parent: o.parent = parent
    return o

def paint(o, fn):
    """per-corner colour from fn(world_pos, normal) -> hex or rgba"""
    me = o.data
    if 'Col' not in me.color_attributes: me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    a = me.color_attributes['Col']; me.color_attributes.active_color = a; me.color_attributes.render_color_index = 0
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            c = fn(v, poly.normal)
            a.data[li].color = hexcol(c) if isinstance(c, int) else c
    me.materials.clear(); me.materials.append(mat('frame'))

def lerp(a, b, t): return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))

def mesa(name, seed, nsides=11, tiers=4):
    rnd = random.Random(seed)
    bm = bmesh.new()
    # stacked strata rings: each tier its own slightly different outline, so ledges show on the sides
    rings = []
    base = [0.82 + rnd.random() * 0.3 for _ in range(nsides)]
    for t in range(tiers + 1):
        z = t / tiers
        inset = 1.0 - z * 0.12 - (rnd.random() * 0.05)
        ring = []
        for i in range(nsides):
            a = i / nsides * math.tau
            r = base[i] * inset * (0.95 + rnd.random() * 0.1) * (1.18 if t == 0 else 1)
            ring.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z * (0.92 + rnd.random() * 0.06) if t else -0.08)))
        rings.append(ring)
    for t in range(tiers):
        for i in range(nsides):
            a, b = rings[t][i], rings[t][(i + 1) % nsides]; c, d = rings[t + 1][(i + 1) % nsides], rings[t + 1][i]
            bm.faces.new((a, b, c, d))
    top = bm.faces.new(rings[-1])
    # stepped cap: an inset ledge, then a smaller raised plateau off-centre (reads from the high camera)
    for k, (th, up) in enumerate(((0.16 + rnd.random() * 0.08, 0.2), (0.12 + rnd.random() * 0.1, 0.14))):
        bmesh.ops.inset_region(bm, faces=[top], thickness=th, depth=0)
        ex = bmesh.ops.extrude_face_region(bm, geom=[top])
        vs = [e for e in ex['geom'] if isinstance(e, bmesh.types.BMVert)]
        top = [e for e in ex['geom'] if isinstance(e, bmesh.types.BMFace)][0]
        c = sum((v.co for v in vs), Vector()) / len(vs)
        sh = Vector(((rnd.random() - 0.5) * 0.25, (rnd.random() - 0.5) * 0.25, up))
        for v in vs: v.co = c + (v.co - c) * (0.8 - k * 0.1) + sh
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    # erode: noise displacement, stronger on the sides, a chipped top edge
    off = Vector((seed * 3.1, seed * 1.7, 0))
    for v in bm.verts:
        p = v.co * 2.2 + off
        n = noise.fractal(p, 0.6, 2.0, 4) * 0.12
        side = Vector((v.co.x, v.co.y, 0))
        if side.length > 0.01:
            k = 1 if v.co.z < 0.97 else 0.3
            v.co += side.normalized() * n * k
        if v.co.z > 0.9: v.co.z += noise.noise(p * 1.7) * 0.05
        # strata grooves
        v.co.x *= 1 + 0.03 * math.sin(v.co.z * 38 + seed); v.co.y *= 1 + 0.03 * math.sin(v.co.z * 38 + seed)
    o = mesh_obj(name, bm)
    for p in o.data.polygons: p.use_smooth = False
    sand_lo, sand_hi, top_c = hexcol(0x5a3a2a), hexcol(0x8a5c40), hexcol(0x7e6450)
    def col(v, n):
        band = 0.5 + 0.5 * math.sin(v.z * 31 + seed * 2) * 0.6 + noise.noise(v * 4) * 0.25
        c = lerp(sand_lo, sand_hi, max(0, min(1, band)))
        if n.z > 0.75:
            t = noise.noise(v * 2.3 + Vector((seed, 0, 0)))
            c = lerp(c, lerp(top_c, hexcol(0xa08a70), max(0, t) * 0.8), 0.8)
            c = lerp(c, hexcol(0xb49a7c), max(0, min(1, (v.z - 1.05) * 3)) * 0.55)
            if noise.noise(v * 7.0) > 0.35: c = lerp(c, hexcol(0x4a3a30), 0.5)
        elif v.z > 0.9: c = lerp(c, hexcol(0x3e2c24), 0.35)
        # crevice AO: grooves (inward displaced verts) darker
        g = 0.5 + 0.5 * math.sin(v.z * 38 + seed)
        c = lerp(c, hexcol(0x2a1e1a), (1 - g) * 0.28)
        if v.z < 0.15: c = lerp(c, hexcol(0x3a2c26), 0.5)
        if v.z < 0.04: c = lerp(c, hexcol(0x1e1816), 0.5)
        return c
    paint(o, col)
    # fallen slabs and rubble skirt (joined in)
    for k in range(6 + rnd.randint(0, 4)):
        a = rnd.random() * math.tau; d = 1.05 + rnd.random() * 0.45; s = 0.08 + rnd.random() * 0.2
        sb = bmesh.new(); bmesh.ops.create_cube(sb, size=1)
        for v in sb.verts: v.co.x *= s * (1.5 + rnd.random()); v.co.y *= s * (1 + rnd.random()); v.co.z *= s * 0.6
        bmesh.ops.bevel(sb, geom=sb.edges[:], offset=s * 0.15, segments=1, affect='EDGES')
        so = mesh_obj('slab', sb, o); so.location = (math.cos(a) * d, math.sin(a) * d, s * 0.15); so.rotation_euler = (rnd.random() * 0.5, rnd.random() * 0.5, rnd.random() * 3)
        paint(so, lambda v, n: 0x5a3c2c if n.z < 0.6 else 0x7a5a44); so['part'] = 1
    o['joint'] = 1
    join_children(o)
    return o

def boulder(name, seed, flat=0.6):
    rnd = random.Random(seed)
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    off = Vector((seed, seed * 2, seed * 3))
    for v in bm.verts:
        v.co *= 1 + noise.fractal(v.co * 1.5 + off, 0.6, 2, 3) * 0.35
        v.co.z *= flat
        if v.co.z < -0.2: v.co.z = -0.2
    o = mesh_obj(name, bm)
    for p in o.data.polygons: p.use_smooth = False
    paint(o, lambda v, n: 0x7c5a44 if n.z > 0.5 else 0x5a4034)
    return o

def scrub(name, seed, dead=False):
    rnd = random.Random(seed)
    bm = bmesh.new()
    for k in range(22):
        a = rnd.random() * math.tau; tilt = 0.3 + rnd.random() * 0.8; L = 0.4 + rnd.random() * 0.6
        tip = Vector((math.cos(a) * math.sin(tilt) * L, math.sin(a) * math.sin(tilt) * L, math.cos(tilt) * L * 0.8))
        side = Vector((-math.sin(a), math.cos(a), 0)) * 0.04
        v0 = bm.verts.new(side); v1 = bm.verts.new(-side); v2 = bm.verts.new(tip)
        bm.faces.new((v0, v1, v2))
        # a few twigs fork
        for j in range(2):
            b = a + (rnd.random() - 0.5) * 1.2; mid = tip * (0.4 + rnd.random() * 0.4)
            t2 = mid + Vector((math.cos(b) * 0.25, math.sin(b) * 0.25, 0.15 + rnd.random() * 0.15))
            w0 = bm.verts.new(mid + side * 0.6); w1 = bm.verts.new(mid - side * 0.6); w2 = bm.verts.new(t2)
            bm.faces.new((w0, w1, w2))
    o = mesh_obj(name, bm)
    c0, c1 = (0x4a4434, 0x6a6048) if not dead else (0x5a4a3a, 0x7a6a56)
    paint(o, lambda v, n: c1 if v.z > 0.3 else c0)
    o.data.materials.clear(); o.data.materials.append(mat('foliage', rough=0.9, metal=0))
    return o

def crate():
    root = joint('crate')
    plate(root, (1.6, 1.1, 1.0), (0, 0, 0.5), 0x4a4c3a, bevel=0.05)
    plate(root, (1.64, 1.14, 0.16), (0, 0, 0.72), 0xd8682a, bevel=0.02)
    for s in (-1, 1): plate(root, (0.1, 1.16, 0.9), (s * 0.7, 0, 0.48), 0x2a2c26, bevel=0.02)
    plate(root, (0.5, 0.06, 0.3), (0, -0.56, 0.4), 0x2a2c26, bevel=0.01)
    glow(root, 'crate_lamp', (0.12, 0.12, 0.08), (0.6, -0.4, 1.06), 0x60ffb0)
    finalize(root); return root

def mast():
    root = joint('mast')
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        leg = plate(root, (0.12, 0.12, 7.2), (math.cos(a) * 0.45, math.sin(a) * 0.45, 3.6), 0x3a4250, bevel=0.01, taper=(1, 1), top_off=(-math.cos(a) * 0.32, -math.sin(a) * 0.32))
    for k in range(6):
        z = 0.8 + k * 1.1; r = 0.45 - k * 0.045
        plate(root, (r * 2.2, 0.06, 0.06), (0, r, z), 0x3a4250, bevel=0); plate(root, (r * 2.2, 0.06, 0.06), (0, -r, z), 0x3a4250, bevel=0)
        plate(root, (0.06, r * 2.2, 0.06), (r, 0, z), 0x3a4250, bevel=0); plate(root, (0.06, r * 2.2, 0.06), (-r, 0, z), 0x3a4250, bevel=0)
    plate(root, (1.5, 1.5, 0.7), (0, 0, 7.4), 0xd8682a, bevel=0.05)
    plate(root, (0.9, 0.9, 0.4), (0, 0, 7.95), 0x2a2e36, bevel=0.04)
    plate(root, (1.6, 1.0, 0.9), (1.6, -0.8, 0.45), 0x4a5260, bevel=0.06)
    plate(root, (1.2, 0.1, 0.5), (1.6, -1.32, 0.5), 0x24272e, bevel=0.01)
    finalize(root); return root

def beacon():
    root = joint('beacon')
    plate(root, (1.0, 1.0, 0.4), (0, 0, 0.2), 0x2a2e36, bevel=0.05)
    plate(root, (0.6, 0.6, 3.0), (0, 0, 1.8), 0x4a5260, bevel=0.04, taper=(0.7, 0.7))
    for z in (1.0, 2.0): plate(root, (0.66, 0.66, 0.12), (0, 0, z), 0xd8a030, bevel=0.01)
    finalize(root); return root

def hull():
    """The wreck of the Halcyon's sister ship: a broken carrier hull section lying in the sand (~28 m)."""
    root = joint('hull')
    W, G, O, D = 0x8a8e94, 0x5a5e66, 0xd8682a, 0x2a2a2e
    tilt = (0.0, 0.12, 0.0)
    plate(root, (24, 8, 5.2), (0, 0, 2.0), W, bevel=0.25, taper=(0.96, 0.8), rot=tilt)
    plate(root, (22, 8.2, 0.5), (0.5, 0, 0.9), G, bevel=0.1, rot=tilt)
    plate(root, (18, 1.0, 0.4), (-1, -4.1, 3.2), O, bevel=0.05, rot=tilt)
    plate(root, (10, 5, 1.6), (-4, 0.5, 5.0), G, bevel=0.15, taper=(0.9, 0.85), rot=tilt)
    plate(root, (3.5, 3.0, 1.6), (-6, 0.8, 6.4), W, bevel=0.12, taper=(0.8, 0.8), rot=tilt)
    for k in range(5): plate(root, (0.6, 0.15, 0.4), (-7.2 + k * 0.6, -0.75, 6.6), 0x40c8ff if k % 2 else D, bevel=0.02, rot=tilt)
    # engine nacelles at the stern
    for s in (-1, 1):
        cylinder(root, 1.6, 1.4, 6, (13.2, s * 2.6, 2.2), G, rot=(0, math.pi / 2, 0), seg=14, bevel=0.06)
        cylinder(root, 1.2, 1.2, 0.5, (16.3, s * 2.6, 2.2), D, rot=(0, math.pi / 2, 0), seg=14, bevel=0)
    # broken bow: exposed ribs and torn plates
    for k in range(6):
        x = -12.6 - k * 1.0; h = 4.6 - k * 0.5
        plate(root, (0.25, 7.2 - k * 0.6, 0.3), (x, 0, 0.6 + h), D, bevel=0.03, rot=(0.1 * k, 0, 0))
        for s in (-1, 1): plate(root, (0.25, 0.3, h), (x, s * (3.6 - k * 0.3), 0.6 + h / 2), D, bevel=0.03, rot=(s * 0.08 * k, 0, 0))
    for k in range(5):
        plate(root, (2.2, 0.12, 1.6), (-12.5 - k * 0.9, -3.9 + (k % 2) * 7.8, 1.6 + k * 0.3), W, bevel=0.02, rot=(0.3 * (k % 2 * 2 - 1), 0.4, 0.2 * k))
    # scattered hull plates in the sand
    rnd = random.Random(7)
    for k in range(10):
        a = rnd.random() * math.tau; d = 6 + rnd.random() * 9
        plate(root, (1.5 + rnd.random() * 2, 1 + rnd.random() * 1.5, 0.12), (-10 + math.cos(a) * d * 0.6 - 6, math.sin(a) * d, 0.1), [W, G, D][k % 3], bevel=0.02, rot=(rnd.random() * 0.3, rnd.random() * 0.3, rnd.random() * 3))
    # scorch on the hull
    plate(root, (6, 8.25, 2.0), (6, 0, 2.6), 0x3a3a3c, bevel=0.0, taper=(0.9, 1), rot=tilt)
    glow(root, 'hull_fire', (0.8, 0.8, 0.3), (-12.8, 0.3, 1.4), 0xff7020)
    finalize(root); return root

def gatepost():
    """Sable Directorate barrier pylon: the field runs between two of these."""
    root = joint('gatepost')
    R, D = 0x6a2a22, 0x2a2426
    plate(root, (2.4, 2.4, 0.8), (0, 0, 0.4), D, bevel=0.08)
    plate(root, (1.4, 1.4, 6.0), (0, 0, 3.6), R, bevel=0.06, taper=(0.75, 0.75))
    for z in (1.6, 3.2, 4.8): plate(root, (1.6, 1.6, 0.18), (0, 0, z), D, bevel=0.02)
    plate(root, (1.8, 1.0, 1.0), (0, 0, 6.8), D, bevel=0.06)
    for s in (-1, 1): plate(root, (0.15, 2.2, 0.35), (s * 0.95, 0, 0.9), 0xd8a030, bevel=0.01)
    glow(root, 'gatepost_eye', (0.5, 1.05, 0.3), (0, 0, 6.8), 0xff3020)
    finalize(root); return root

def generator():
    root = joint('generator')
    R, D = 0x6a2a22, 0x2a2426
    plate(root, (2.6, 2.0, 0.5), (0, 0, 0.25), D, bevel=0.05)
    plate(root, (2.2, 1.7, 1.6), (0, 0, 1.3), R, bevel=0.08, taper=(0.9, 0.9))
    for k in range(5): plate(root, (0.08, 1.9, 1.2), (-0.8 + k * 0.4, 0, 1.3), D, bevel=0.01)
    cylinder(root, 0.45, 0.45, 1.0, (0, 0, 2.6), D, seg=10)
    glow(root, 'generator_core', (0.6, 0.6, 0.7), (0, 0, 2.7), 0xff4020)
    plate(root, (0.4, 0.4, 2.2), (0.9, 0.6, 1.6), 0x3a3436, bevel=0.03)
    finalize(root); return root

def brazier():
    """The Censer's ritual braziers ringing its basin."""
    root = joint('brazier')
    D, B = 0x2a2426, 0x4a3a2a
    for i in range(3):
        a = i / 3 * math.tau
        plate(root, (0.18, 0.18, 3.2), (math.cos(a) * 0.55, math.sin(a) * 0.55, 1.5), D, bevel=0.02, top_off=(-math.cos(a) * 0.4, -math.sin(a) * 0.4))
    cylinder(root, 0.5, 1.1, 0.8, (0, 0, 3.2), B, seg=10)
    cylinder(root, 1.15, 1.15, 0.12, (0, 0, 3.62), 0xb08040, seg=10, bevel=0)
    glow(root, 'brazier_ember', (1.4, 1.4, 0.12), (0, 0, 3.6), 0xff7030)
    finalize(root); return root

def barrier():
    root = joint('barrier')
    plate(root, (3.0, 0.9, 1.3), (0, 0, 0.65), 0x6a6660, bevel=0.06, taper=(1, 0.45))
    plate(root, (3.0, 0.92, 0.2), (0, 0, 0.35), 0xd8a030, bevel=0.01)
    finalize(root); return root

def plate_bent(name, seed):
    """A torn armour plate half buried in the sand."""
    rnd = random.Random(seed)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=6, y_segments=4, size=1.0)
    for v in bm.verts:
        v.co.x *= 1.3; v.co.y *= 0.8
        v.co.z = 0.25 * math.sin(v.co.x * 1.6 + seed) + (v.co.x + 1.3) * 0.18 + rnd.random() * 0.06
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.06)
    o = mesh_obj(name, bm)
    for p in o.data.polygons: p.use_smooth = False
    base = [0x8a8e94, 0x5a5e66, 0xa2452e][seed % 3]
    paint(o, lambda v, n: (base if n.z > 0.3 else 0x2a2a2e) if rnd.random() > 0.18 else 0x3a3a3c)
    o.rotation_euler = (0.25, 0.1, 0); return o

def barrel_snap(name):
    root = joint(name)
    cylinder(root, 0.16, 0.2, 2.4, (0, 0, 0.18), 0x26241f, rot=(0, math.pi / 2 - 0.08, 0), seg=10)
    cylinder(root, 0.26, 0.26, 0.4, (-1.1, 0, 0.22), 0x4a4844, rot=(0, math.pi / 2, 0), seg=10)
    plate(root, (0.5, 0.42, 0.3), (-1.4, 0, 0.2), 0x3a3836, bevel=0.03, rot=(0.2, 0, 0.3))
    for k in range(4): plate(root, (0.06, 0.08, 0.16), (1.2 + k * 0.05, (k - 1.5) * 0.06, 0.2 + (k % 2) * 0.05), 0x5a5856, bevel=0, rot=(0, 0.4 * k, 0.3))
    finalize(root); return root

def casings(name, seed):
    rnd = random.Random(seed)
    root = joint(name)
    for k in range(14):
        a = rnd.random() * math.tau; d = rnd.random() * 1.2
        cylinder(root, 0.07, 0.07, 0.34, (math.cos(a) * d, math.sin(a) * d, 0.07), 0xc8a050 if k % 4 else 0x8a6a30, rot=(math.pi / 2, 0, rnd.random() * 3), seg=6, bevel=0)
    finalize(root); return root

def crater(name, seed):
    """A blast crater: a raised, broken rim of thrown sand around a shallow dark bowl."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    n, rings = 28, [(0.0, -0.18), (0.55, -0.12), (0.85, 0.12), (1.0, 0.22), (1.25, 0.06), (1.6, 0.0)]
    vs = []
    for r, h in rings:
        ring = []
        for i in range(n):
            a = i / n * math.tau; j = 1 + (rnd.random() - 0.5) * 0.16
            ring.append(bm.verts.new((math.cos(a) * r * j, math.sin(a) * r * j, h * (0.7 + rnd.random() * 0.6) if r > 0 else h)))
        vs.append(ring)
    for t in range(len(vs) - 1):
        for i in range(n): bm.faces.new((vs[t][i], vs[t][(i + 1) % n], vs[t + 1][(i + 1) % n], vs[t + 1][i]))
    o = mesh_obj(name, bm)
    for p in o.data.polygons: p.use_smooth = True
    def col(v, nn):
        r = math.hypot(v.x, v.y)
        if r < 0.7: return lerp(hexcol(0x141214), hexcol(0x2a2420), r / 0.7)
        if r < 1.1: return lerp(hexcol(0x4a3a30), hexcol(0x8a7a6a), (r - 0.7) / 0.4)
        return lerp(hexcol(0x8a7a6a), hexcol(0x6a5e56), min(1, (r - 1.1) / 0.5))
    paint(o, col)
    return o

def render(objs, path):
    scn = bpy.context.scene; scn.render.engine = 'CYCLES'; scn.cycles.samples = 24
    scn.render.resolution_x, scn.render.resolution_y = 1400, 600
    x = -9
    for o in objs: o.location.x = x; x += 2.6 if 'rock' not in o.name else 3.4
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
    cam.location = (1, -22, 14); cam.rotation_euler = (math.radians(58), 0, 0); cam.data.lens = 45
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun)
    sun.data.energy = 4; sun.rotation_euler = (math.radians(50), math.radians(-30), math.radians(-40))
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.08, 0.09, 0.12, 1)
    bpy.ops.mesh.primitive_plane_add(size=80)
    scn.render.filepath = path; bpy.ops.render.render(write_still=True)

if __name__ == '__main__':
    reset()
    rocks = [mesa('rock%d' % i, 11 + i * 7, tiers=6) for i in range(4)]
    bould = [boulder('boulder%d' % i, 5 + i, 0.5 + i * 0.1) for i in range(4)]
    shr = [scrub('scrub0', 1), scrub('scrub1', 2), scrub('scrub2', 3, dead=True)]
    others = [crate(), mast(), beacon(), hull(), gatepost(), generator(), brazier(), barrier()]
    junk = [plate_bent('plate%d' % i, i) for i in range(3)] + [barrel_snap('barrel'), casings('casings', 4), crater('crater0', 6), crater('crater1', 9)]
    others += junk
    allo = rocks + bould + shr + others
    for o in allo: print(o.name, tri_count(o))
    export(os.path.join(ROOT, 'assets/models/ns_props.glb'), allo)
    if '--render' in sys.argv: render(allo, '/tmp/ns/renders/props.png')
    if '--render-set' in sys.argv:
        for o in allo:
            if o not in others[3:]: o.hide_render = True; [c.__setattr__('hide_render', True) for c in o.children_recursive]
        for o, p in zip(others[3:], [(-4, 6, 0), (12, -4, 0), (16, -4, 0), (20, -4, 0), (24, -4, 0)]): o.location = p
        scn = bpy.context.scene; scn.render.engine = 'CYCLES'; scn.cycles.samples = 24
        scn.render.resolution_x, scn.render.resolution_y = 1400, 700
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
        cam.location = (8, -34, 26); cam.rotation_euler = (math.radians(52), 0, 0); cam.data.lens = 35
        sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun)
        sun.data.energy = 4; sun.rotation_euler = (math.radians(50), math.radians(-30), math.radians(-40))
        w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.08, 0.09, 0.12, 1)
        bpy.ops.mesh.primitive_plane_add(size=120)
        scn.render.filepath = '/tmp/ns/renders/set.png'; bpy.ops.render.render(write_still=True)
