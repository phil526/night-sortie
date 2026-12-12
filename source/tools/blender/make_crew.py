# 0.20.0: realistic flight-deck crew for the hangar and the opening, built from the MakeHuman base mesh
# (CC0, makehumancommunity/mpfb2 data: base.obj, macro targets, the game_engine rig + weights). Each crew
# member gets real body proportions from the macro targets, the tight helper suit as a coverall, a float
# vest, boots, gloves and a cranial helmet with goggles and ear defenders (deck crew), or a cap (officer).
# Rigged with the game_engine skeleton, three looping clips per role, decimated for the iPad.
# Run: /tmp/bvenv/bin/python tools/blender/make_crew.py [--render]   (needs /tmp/ext/mpfb2 sparse clone)
import sys, os, math, gzip, json, random
sys.path.insert(0, os.path.dirname(__file__))
import bpy, bmesh
from mathutils import Vector, Matrix, Euler
from ns_kit import reset, hexcol, export, tri_count
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
MH = '/tmp/ext/mpfb2/src/mpfb/data'
S = 0.1   # MakeHuman units are decimetres
arg_clip = sys.argv[sys.argv.index('--clip') + 1] if '--clip' in sys.argv else 'work'
arg_frame = sys.argv[sys.argv.index('--frame') + 1] if '--frame' in sys.argv else '7'

def load_obj():
    vs, groups, cur = [], {}, None
    for ln in open(MH + '/3dobjs/base.obj'):
        if ln.startswith('v '): vs.append([float(t) for t in ln.split()[1:4]])
        elif ln.startswith('g '): cur = ln.split()[1]
        elif ln.startswith('f '): groups.setdefault(cur, []).append([int(t.split('/')[0]) - 1 for t in ln.split()[1:]])
    return vs, groups

def apply_target(vs, name, w):
    if w == 0: return
    with gzip.open(MH + '/targets/macrodetails/' + name + '.target.gz', 'rt') as f:
        for ln in f:
            if not ln.strip() or ln.startswith('#'): continue
            p = ln.split(); i = int(p[0]); vs[i][0] += float(p[1]) * w; vs[i][1] += float(p[2]) * w; vs[i][2] += float(p[3]) * w

def body(spec):
    vs, groups = load_obj()
    g = spec['gender']
    for race, rw in spec['race'].items(): apply_target(vs, f'{race}-{g}-young', rw)
    m = spec.get('muscle', 'average'); wt = spec.get('weight', 'average')
    apply_target(vs, f'universal-{g}-young-{m}muscle-{wt}weight', 1.0)
    if spec.get('height'): apply_target(vs, f'height/{g}-young-{m}muscle-{wt}weight-{spec["height"]}height', spec.get('hw', 0.6))
    return vs, groups

def to_b(v): return Vector((v[0] * S, -v[2] * S, v[1] * S + 0.845))   # obj y-up, facing +z -> Blender z-up, facing -y

RIG = json.load(open(MH + '/rigs/standard/rig.game_engine.json'))
WTS = json.load(open(MH + '/rigs/standard/weights.game_engine.json'))['weights']
SKIN = ('head', 'neck_01')
HANDS = ('hand_', 'thumb', 'index', 'middle', 'ring', 'pinky')

def vweights():
    """per base vertex: {bone: weight}"""
    out = {}
    for b, lst in WTS.items():
        for i, w in lst: out.setdefault(i, {})[b] = w
    return out

def region(wd):
    """which part of the body a vertex belongs to, from its strongest bones"""
    if not wd: return 'torso'
    top = max(wd.items(), key=lambda kv: kv[1])[0]
    if top in ('head',): return 'head'
    if top == 'neck_01': return 'neck'
    if any(top.startswith(h) for h in HANDS): return 'hand'
    if top.startswith('foot') or top.startswith('ball'): return 'foot'
    if top.startswith('thigh') or top.startswith('calf') or top == 'pelvis': return 'leg'
    if top.startswith('lowerarm'): return 'forearm'
    if top.startswith('upperarm'): return 'arm'
    return 'torso'

def build(name, spec):
    vs, groups = body(spec)
    W = vweights()
    P = [to_b(v) for v in vs]
    # joint positions for the skeleton: centroids of the joint cubes
    def cube(n):
        idx = sorted({i for f in groups.get(n, []) for i in f})
        return sum((P[i] for i in idx), Vector()) / len(idx)
    eye_z = cube('joint-l-eye').z; eye_y = cube('joint-l-eye').y
    bm = bmesh.new(); col_layer = bm.loops.layers.color.new('Col'); vmap = {}
    def vert(i, off=Vector()):
        key = (i, round(off.length, 4))
        if key not in vmap: vmap[key] = (bm.verts.new(P[i] + off), i)
        return vmap[key][0]
    vcol = {}
    C = spec['cols']
    def add_face(idx, col, off=None):
        vv = [vert(i, off(i) if off else Vector()) for i in idx]
        if len(set(vv)) < 3: return
        try: f = bm.faces.new(vv)
        except ValueError: return
        for l in f.loops: l[col_layer] = col
    # skin: head, neck and (if no gloves) hands, from the body; everything else is under clothes
    for f in groups['body']:
        regs = [region(W.get(i)) for i in f]
        if all(r == 'head' for r in regs) or (all(r in ('head', 'neck') for r in regs) and not spec.get('collar')):
            zc = sum(P[i].z for i in f) / len(f); yc = sum(P[i].y for i in f) / len(f)
            hairy = C.get('hair') and (zc > eye_z + 0.045 or (yc > eye_y + 0.075 and zc > eye_z - 0.09))
            add_face(f, hexcol(C['hair'] if hairy else C['skin']))
        elif all(r == 'hand' for r in regs): add_face(f, hexcol(C['glove']) if C.get('glove') else hexcol(C['skin']))
    # the suit: the tight helper, pushed out a little, coloured by region
    nrm = {}
    tf = groups['helper-tights']
    for f in tf:
        a, b, c = P[f[0]], P[f[1]], P[f[2]]; n = (b - a).cross(c - a)
        for i in f: nrm[i] = nrm.get(i, Vector()) + n
    for i in nrm: nrm[i] = nrm[i].normalized()
    def suit_col(r):
        return hexcol({'torso': C['top'], 'arm': C['top'], 'forearm': C.get('sleeve', C['top']), 'leg': C['legs'], 'foot': C['boots'], 'neck': C['top'], 'head': C['top'], 'hand': C['top']}[r])
    for f in tf:
        regs = [region(W.get(i)) for i in f]
        r = max(set(regs), key=regs.count)
        if r in ('head', 'hand'): continue
        boot = r == 'foot'
        zc = sum(P[i].z for i in f) / len(f)
        cc = suit_col(r)
        if r in ('torso', 'leg') and abs(zc - (cube('joint-pelvis').z + 0.07)) < 0.025: cc = hexcol(0x1c1c1e)      # belt
        if r == 'leg' and C.get('tape') and abs(zc - 0.42) < 0.02: cc = hexcol(0xd8dcd0)                                # reflective tape on the legs
        add_face(f, cc, off=lambda i, boot=boot: nrm.get(i, Vector()) * (0.016 if boot else 0.009))
    # float vest over the torso (deck crew) or a jacket front (officer): the suit's torso pushed further out
    if C.get('vest'):
        for f in tf:
            regs = [region(W.get(i)) for i in f]
            if all(r == 'torso' for r in regs):
                zc = sum(P[i].z for i in f) / len(f)
                if zc < cube('joint-pelvis').z + 0.06: continue
                stripe = abs(zc - (cube('joint-spine-2').z + 0.02)) < 0.035 or abs(zc - (cube('joint-spine-3').z + 0.06)) < 0.025
                add_face(f, hexcol(0xd8dcd0 if stripe else C['vest']), off=lambda i: nrm.get(i, Vector()) * 0.03)
    if spec['role'] == 'officer':
        pz = cube('joint-pelvis').z
        for f in tf:
            regs = [region(W.get(i)) for i in f]
            if all(r in ('torso', 'arm', 'forearm', 'neck') for r in regs):
                zc = sum(P[i].z for i in f) / len(f); xc = sum(P[i].x for i in f) / len(f); yc = sum(P[i].y for i in f) / len(f)
                if zc < pz - 0.12: continue
                neck = all(r == 'neck' for r in regs)
                lapel = (not neck) and yc < cube('joint-spine-3').y - 0.03 and abs(xc) < 0.022 + max(0.0, zc - cube('joint-spine-3').z) * 0.18 and zc > cube('joint-spine-3').z + 0.02
                c = 0xe8e6e0 if (neck or lapel) else 0x1e2436
                if abs(zc - (pz + 0.07)) < 0.02 and not neck: c = 0x121214
                add_face(f, hexcol(c), off=lambda i: nrm.get(i, Vector()) * 0.02)
    # hair cap for the officer (helper-hair), eyes for everyone
    for eye in ('helper-l-eye', 'helper-r-eye'):
        for f in groups[eye]: add_face(f, hexcol(0x1a1410))
    bm.normal_update()
    me = bpy.data.meshes.new(name); bm.to_mesh(me)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    # vertex groups from the rig weights (helper verts carry their own weights in the file)
    rev = {}
    for (i, off), (v, _) in vmap.items(): rev.setdefault(i, []).append(v.index)
    for bn, lst in WTS.items():
        vg = ob.vertex_groups.new(name=bn)
        for i, w in lst:
            if i in rev: vg.add(rev[i], w, 'REPLACE')
    # the helmet / cap and goggles: rigid pieces on the head bone
    head_c = cube('joint-head'); top = max(P[i].z for f in groups['body'] for i in f)
    gear = []
    def piece(bmesh_fn, col, loc, scale=(1, 1, 1), rot=(0, 0, 0), bone='head'):
        b2 = bmesh.new(); bmesh_fn(b2)
        m2 = bpy.data.meshes.new('g'); b2.to_mesh(m2); b2.free()
        o2 = bpy.data.objects.new('g', m2); bpy.context.scene.collection.objects.link(o2)
        o2.location = loc; o2.scale = scale; o2.rotation_euler = rot
        m2.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        for d in m2.color_attributes['Col'].data: d.color = hexcol(col)
        vg = o2.vertex_groups.new(name=bone); vg.add(list(range(len(m2.vertices))), 1.0, 'REPLACE')
        gear.append(o2)
    hz = top - 0.1; hy = head_c.y + 0.01
    if spec['role'] != 'officer':
        def shell(b):
            bmesh.ops.create_uvsphere(b, u_segments=18, v_segments=12, radius=0.13)
            bmesh.ops.delete(b, geom=[v for v in b.verts if v.co.z < -0.02], context='VERTS')
        piece(shell, C['helmet'], (0, hy + 0.018, eye_z + 0.035), (0.93, 1.05, 1.0), rot=(-0.28, 0, 0))
        def band(b):
            bmesh.ops.create_cone(b, cap_ends=False, segments=18, radius1=0.124, radius2=0.124, depth=0.03)
        piece(band, 0xe0e4d8, (0, hy + 0.018, eye_z + 0.07), (0.935, 1.055, 1.0), rot=(-0.28, 0, 0))
        for sx in (-1, 1):
            piece(lambda b: bmesh.ops.create_cone(b, cap_ends=True, segments=12, radius1=0.05, radius2=0.044, depth=0.05), 0x26282c, (sx * 0.098, hy + 0.012, eye_z - 0.035), rot=(0, math.pi / 2, 0))
            piece(lambda b: bmesh.ops.create_cube(b, size=1.0), 0x26282c, (sx * 0.094, hy + 0.012, (hz + eye_z) / 2 + 0.01), (0.02, 0.025, 0.11))
        piece(lambda b: bmesh.ops.create_cube(b, size=1.0), 0x1a1c20, (0, hy - 0.118, eye_z + 0.085), (0.17, 0.035, 0.05))    # goggles up on the brow
        for sx in (-1, 1): piece(lambda b: bmesh.ops.create_uvsphere(b, u_segments=10, v_segments=6, radius=0.026), 0x6a8494, (sx * 0.038, hy - 0.138, eye_z + 0.085), (1, 0.5, 0.85))
    else:
        piece(lambda b: bmesh.ops.create_cone(b, cap_ends=True, segments=16, radius1=0.104, radius2=0.1, depth=0.065), C['helmet'], (0, hy + 0.005, hz + 0.055), (1, 1.08, 1))
        piece(lambda b: bmesh.ops.create_cube(b, size=1.0), 0x15161a, (0, hy - 0.125, hz + 0.03), (0.17, 0.09, 0.012), rot=(-0.2, 0, 0))   # cap peak
        piece(lambda b: bmesh.ops.create_cube(b, size=1.0), 0xc8a040, (0, hy - 0.105, hz + 0.065), (0.04, 0.01, 0.03))                     # badge
    if spec['role'] == 'marshal':
        for sx, side in ((-1, 'l'), (1, 'r')):
            h = cube(f'joint-{side}-hand') if f'joint-{side}-hand' in groups else None
    for o2 in gear:
        o2.parent = None
    # join gear
    bpy.ops.object.select_all(action='DESELECT')
    for o2 in gear: o2.select_set(True)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.join()
    # decimate to the iPad budget, keeping weights
    md = ob.modifiers.new('dec', 'DECIMATE'); md.ratio = spec.get('dec', 0.32)
    bpy.ops.object.modifier_apply(modifier='dec')
    # armature
    ob.name = name + '_body'
    ad = bpy.data.armatures.new(name + '_rig'); arm = bpy.data.objects.new(name, ad); bpy.context.scene.collection.objects.link(arm); arm.name = name
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    def jpos(d):
        n = d.get('cube_name')
        if n and n in groups: return cube(n)
        dp = d['default_position']; return Vector(dp)
    for bn, d in RIG.items():
        eb = ad.edit_bones.new(bn); eb.head = jpos(d['head']); eb.tail = jpos(d['tail'])
        if (eb.tail - eb.head).length < 1e-3: eb.tail = eb.head + Vector((0, 0, 0.05))
        eb.roll = d.get('roll', 0.0)
    for bn, d in RIG.items():
        if d.get('parent'): ad.edit_bones[bn].parent = ad.edit_bones[d['parent']]; ad.edit_bones[bn].use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    ob.parent = arm; mo = ob.modifiers.new('arm', 'ARMATURE'); mo.object = arm
    for p in ob.data.polygons: p.use_smooth = True
    return arm, ob

# ---- clips: each key frame aims bones along world directions (parents first), then keys every bone.
ORDER = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r']
def aim(arm, bn, d):
    pb = arm.pose.bones[bn]; bpy.context.view_layer.update()
    M = pb.matrix.copy(); cur = (M.to_3x3() @ Vector((0, 1, 0))).normalized()
    q = cur.rotation_difference(Vector(d).normalized()); loc = M.translation.copy()
    N = q.to_matrix().to_4x4() @ M; N.translation = loc; pb.matrix = N
def clip(arm, name, keys, length):
    """keys: {frame: {bone: direction}}; frame `length` repeats frame 1 so the loop is seamless"""
    act = bpy.data.actions.new(name); arm.animation_data_create(); arm.animation_data.action = act
    for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
    fr_list = sorted(keys) + [length]
    for fr in fr_list:
        pose = keys[fr if fr in keys else 1]
        for pb in arm.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
        for bn in ORDER:
            if bn in pose: aim(arm, bn, pose[bn])
        bpy.context.view_layer.update()
        for pb in arm.pose.bones: pb.keyframe_insert('rotation_quaternion', frame=fr)
        hip = pose.get('_hip')
        pbp = arm.pose.bones['pelvis']
        if hip is not None: pbp.location = hip
        pbp.keyframe_insert('location', frame=fr)
    trk = arm.animation_data.nla_tracks.new(); trk.name = arm.name + '|' + name; trk.strips.new(name, 1, act); arm.animation_data.action = None
    for pb in arm.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
def m(x, sx): return (x[0] * sx, x[1], x[2])
def arms(ua, la, ub=None, lb=None):
    ub = ub or ua; lb = lb or la
    return {'upperarm_l': ua, 'lowerarm_l': la, 'upperarm_r': m(ub, -1), 'lowerarm_r': m(lb, -1)}
DOWN = arms((0.14, 0.03, -0.99), (0.08, -0.12, -0.99))
def clips(arm, role):
    out = []
    # idle: arms relaxed, breathing, a slow look round (everyone has it)
    k = {}
    for i, fr in enumerate((1, 25, 49)):
        b = [0, 1, 0][i]
        d = dict(DOWN); d['spine_03'] = (0, -0.06 - 0.03 * b, 1); d['head'] = (0.12 * (1 if i == 1 else -0.4), -0.08, 1)
        k[fr] = d
    out.append(clip(arm, 'idle', k, 72))
    if role == 'marshal':
        # marshalling: both arms up, wands beckoning the frame forward
        k = {}
        for i, fr in enumerate((1, 7, 13, 19)):
            ph = [0, 1, 0, -1][i]
            d = arms((0.62, -0.25, 0.75), (0.15 + 0.45 * ph, -0.55, 0.8), (0.62, -0.25, 0.75), (0.15 - 0.45 * ph, -0.55, 0.8))
            d['spine_03'] = (0, -0.1, 1); d['head'] = (0, -0.12, 1)
            k[fr] = d
        out.append(clip(arm, 'work', k, 25))
    elif role == 'mech':
        # checking the frame on a tablet: forearms forward, one hand tapping, head bobbing
        k = {}
        for i, fr in enumerate((1, 9, 17, 33)):
            tap = [0, 1, 0, 0][i]
            d = arms((0.22, -0.32, -0.92), (-0.25, -0.95, 0.12), (0.22, -0.32, -0.92), (-0.35, -0.9, 0.05 + 0.18 * tap))
            d['spine_03'] = (0, -0.22, 1); d['head'] = (0, -0.5 - 0.1 * (i == 2), 0.85)
            k[fr] = d
        out.append(clip(arm, 'work', k, 49))
    else:
        # officer: hands behind the back, weight shift, looking up at the frame
        k = {}
        for i, fr in enumerate((1, 37)):
            d = arms((0.12, 0.42, -0.9), (-0.55, 0.55, -0.3))
            d['spine_03'] = (0.02 * (1 - 2 * i), 0.04, 1); d['head'] = (0.08 * (1 - 2 * i), -0.15, 1)
            d['_hip'] = (0.012 * (1 - 2 * i), 0, 0)
            k[fr] = d
        out.append(clip(arm, 'work', k, 73))
    # walk (for crew crossing the deck): one stride cycle, 1 s
    k = {}
    for i, fr in enumerate((1, 7, 13, 19)):
        ph = [1, 0, -1, 0][i]; lift = [0, 1, 0, -1][i]
        d = {}
        d['thigh_l'] = (0.06, -0.45 * ph, -0.89); d['thigh_r'] = (-0.06, 0.45 * ph, -0.89)
        d['calf_l'] = (0.04, 0.05 + 0.5 * max(0, -lift) + 0.15 * max(0, ph), -0.9); d['calf_r'] = (-0.04, 0.05 + 0.5 * max(0, lift) + 0.15 * max(0, -ph), -0.9)
        d.update(arms((0.12, 0.3 * ph, -0.95), (0.06, -0.25, -0.97), (0.12, -0.3 * ph, -0.95), (0.06, -0.25, -0.97)))
        d['spine_03'] = (0, -0.08, 1); d['_hip'] = (0, 0, 0.02 * abs(lift) - 0.01)
        k[fr] = d
    out.append(clip(arm, 'walk', k, 25))
    return out

ROLES = {
    'crewMarshal': dict(role='marshal', gender='male', race={'caucasian': 0.5, 'african': 0.3, 'asian': 0.2}, muscle='average', weight='average',
                        cols=dict(skin=0xb88a6a, top=0x3a3e44, sleeve=0xd8b028, legs=0x30343c, boots=0x141416, glove=0xe8e8e0, vest=0xe0b828, helmet=0xd8b028, tape=1)),
    'crewMech': dict(role='mech', gender='male', race={'asian': 0.6, 'caucasian': 0.4}, muscle='max', weight='average', height='min', hw=0.3,
                     cols=dict(skin=0xc49a78, top=0x5a6a3a, sleeve=0x5a6a3a, legs=0x5a6a3a, boots=0x1a1a1a, glove=0x3a3a3a, vest=0x6a3a9a, helmet=0x6a3a9a, tape=1)),
    'crewOfficer': dict(role='officer', gender='female', race={'african': 0.5, 'caucasian': 0.5}, muscle='average', weight='min',
                        cols=dict(skin=0x8a5a40, top=0x2a3048, sleeve=0x2a3048, legs=0x2a3048, boots=0x101012, hair=0x1a1210, helmet=0x22283a)),
}

if __name__ == '__main__':
    reset()
    objs = []
    for nm, sp in ROLES.items():
        arm, ob = build(nm, sp)
        print(nm, 'tris', sum(len(p.vertices) - 2 for p in ob.data.polygons), flush=True)
        clips(arm, sp['role'])
        objs.append(arm)
    os.makedirs(os.path.join(ROOT, 'assets/models'), exist_ok=True)
    mt = bpy.data.materials.new('crew'); mt.use_nodes = True; vc = mt.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
    mt.node_tree.links.new(vc.outputs['Color'], mt.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    mt.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.75; mt.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.0
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.data.materials.clear(); o.data.materials.append(mt)
            ca = o.data.color_attributes
            # keep only the paint layer: a second colour layer (from the join) was exported as COLOR_0 and showed white
            for a in [a for a in ca if a.name != 'Col']: ca.remove(a)
            if 'Col' in ca: ca.active_color = ca['Col']; ca.render_color_index = ca.active_color_index
    bpy.ops.object.select_all(action='DESELECT')
    for a in objs:
        a.select_set(True)
        for c in a.children_recursive: c.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'tools/raw/ns_crew.glb'), export_format='GLB', use_selection=True, export_yup=True,
        export_materials='EXPORT', export_vertex_color='ACTIVE', export_normals=True, export_skins=True, export_animations=True,
        export_animation_mode='NLA_TRACKS', export_extras=False, export_def_bones=False, export_optimize_animation_size=True)
    print('exported crew', flush=True)
    if '--render' in sys.argv:
        sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 24
        sc.render.resolution_x, sc.render.resolution_y = 1100, 700
        for i, a in enumerate(objs):
            a.location = ((i - 1) * 0.95, 0, 0)
            for t in a.animation_data.nla_tracks: t.mute = not t.name.endswith('|' + arg_clip)
        sc.frame_set(int(arg_frame))
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
        cam.location = (2.6, -4.0, 1.2); cam.rotation_euler = (math.radians(88), 0, math.radians(32)); cam.data.lens = 40
        for loc, e in (((2, -3, 4), 900), ((-3, -2, 2), 300), ((0, 3, 3), 500)):
            l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'AREA')); l.data.energy = e; l.data.size = 2; sc.collection.objects.link(l); l.location = loc
            l.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0.3
        sc.render.filepath = '/tmp/ns/renders/crew_%s.png' % arg_clip; bpy.ops.render.render(write_still=True)
