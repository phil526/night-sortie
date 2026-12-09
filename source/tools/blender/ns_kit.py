# NIGHT SORTIE Blender kit: bevelled armour plates with vertex colours, parts parented to joint
# objects whose origins sit on the joints. Blender is Z-up and faces -Y; glTF export turns that into
# three.js Y-up facing +Z. Units are metres (the game's units).
import bpy, bmesh, math
from mathutils import Vector, Matrix

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for c in (bpy.data.meshes, bpy.data.materials, bpy.data.objects): 
        for x in list(c): c.remove(x)

def hexcol(h):
    def ch(v):
        v = v / 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (ch((h >> 16) & 255), ch((h >> 8) & 255), ch(h & 255), 1.0)

_mats = {}
def mat(name, emissive=None, rough=0.5, metal=0.3):
    if name in _mats: return _mats[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emissive is not None:
        b.inputs['Base Color'].default_value = hexcol(emissive)
        b.inputs['Emission Color'].default_value = hexcol(emissive); b.inputs['Emission Strength'].default_value = 4.0
    else:
        vc = m.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
        m.node_tree.links.new(vc.outputs['Color'], b.inputs['Base Color'])
    _mats[name] = m
    return m

def joint(name, parent=None, loc=(0, 0, 0)):
    """An empty-mesh object used as a joint (its own parts are joined into it later)."""
    me = bpy.data.meshes.new(name); o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if parent: o.parent = parent
    o.location = loc; o['joint'] = 1
    return o

def empty(name, parent, loc=(0, 0, 0), rot=(0, 0, 0)):
    o = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(o)
    o.parent = parent; o.location = loc; o.rotation_euler = rot
    return o

PANEL = [0.0]  # 0..1: bevel edges inked dark, so every armour plate reads as a panel with an inked line (OVA panel lines)
HILITE = [0.0] # 0..1 (0.18): bevels that face up on pale plates are painted as bright cel highlight edges, not inked
WEAR = [0.0]   # 0..1: worn bevel edges (bare metal), grime low on each plate, random chips; set per model
import random as _rnd
_wr = _rnd.Random(3)
def _colour(me, col):
    if 'Col' not in me.color_attributes: me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    a = me.color_attributes['Col']
    w = WEAR[0]
    if w <= 0 and PANEL[0] <= 0:
        for d in a.data: d.color = col
        return
    zs = [v.co.z for v in me.vertices]; z0, z1 = (min(zs), max(zs)) if zs else (0, 1)
    metal = (0.42, 0.42, 0.44, 1.0); grime = (col[0] * 0.45, col[1] * 0.42, col[2] * 0.4, 1.0)
    chip = _wr.random() < 0.5
    for p in me.polygons:
        n = p.normal; edge = max(abs(n.x), abs(n.y), abs(n.z)) < 0.93
        for li in p.loop_indices:
            vz = me.vertices[me.loops[li].vertex_index].co.z
            t = (vz - z0) / max(1e-4, z1 - z0)
            c = list(col)
            if edge and HILITE[0] > 0 and n.z > 0.3 and max(col[:3]) > 0.25: c = [c[i] + (1.0 - c[i]) * 0.55 * HILITE[0] for i in range(3)] + [1.0]
            elif edge and PANEL[0] > 0: c = [c[i] + (0.004 - c[i]) * PANEL[0] for i in range(3)] + [1.0]
            elif edge: c = [c[i] + (metal[i] - c[i]) * 0.6 * w for i in range(3)] + [1.0]
            g = max(0.0, 0.35 - t) / 0.35 * 0.55 * w
            c = [c[i] + (grime[i] - c[i]) * g for i in range(3)] + [1.0]
            if chip and edge and _wr.random() < 0.25 * w * (1 - PANEL[0] * 0.7): c = [metal[i] * 1.2 for i in range(3)] + [1.0]
            a.data[li].color = c

def plate(parent, size, loc=(0, 0, 0), col=0xffffff, taper=(1, 1), bevel=0.035, rot=(0, 0, 0), material='frame', seg=1, shear=0.0, top_off=(0, 0)):
    """A bevelled box. size=(w along X, d along Y, h along Z), loc relative to parent's origin.
    taper scales the top face (x, y); top_off shifts the top face (x, y); shear leans it forward."""
    w, d, h = size
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= w; v.co.y *= d; v.co.z *= h
        if v.co.z > 0:
            v.co.x = v.co.x * taper[0] + top_off[0]; v.co.y = v.co.y * taper[1] + top_off[1] + shear
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, affect='EDGES', profile=0.5)
    me = bpy.data.meshes.new('p'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('p', me); bpy.context.scene.collection.objects.link(o)
    o.parent = parent; o.location = loc; o.rotation_euler = rot
    me.materials.append(mat('frame') if material == 'frame' else material)
    o['part'] = 1
    _colour(me, hexcol(col) if isinstance(col, int) else col)
    for p in me.polygons: p.use_smooth = False
    return o

def cylinder(parent, r0, r1, h, loc=(0, 0, 0), col=0xffffff, rot=(0, 0, 0), seg=12, material='frame', bevel=0.02):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r0, radius2=r1, depth=h)
    if bevel > 0:
        edges = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect='EDGES')
    me = bpy.data.meshes.new('c'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('c', me); bpy.context.scene.collection.objects.link(o)
    o.parent = parent; o.location = loc; o.rotation_euler = rot
    me.materials.append(mat(material) if material == 'frame' else material)
    _colour(me, hexcol(col)); o['part'] = 1
    for p in me.polygons: p.use_smooth = True
    return o

def ico(parent, r, loc=(0, 0, 0), col=0xffffff, scale=(1, 1, 1), sub=2, material='frame'):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    me = bpy.data.meshes.new('s'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('s', me); bpy.context.scene.collection.objects.link(o)
    o.parent = parent; o.location = loc; o.scale = scale
    me.materials.append(mat(material) if material == 'frame' else material)
    _colour(me, hexcol(col)); o['part'] = 1
    for p in me.polygons: p.use_smooth = True
    return o

def glow(parent, name, size, loc, hexc, rot=(0, 0, 0)):
    """Emissive piece kept as its own object (eyes, lamps) so the game can switch it off."""
    o = plate(parent, size, loc, 0xffffff, bevel=0.0, rot=rot, material=mat('glow_%06x' % hexc, emissive=hexc))
    o.name = name; o['part'] = 0
    return o

def join_children(j):
    """Join the plain parts parented directly to joint j into j's own mesh (keeping j's origin)."""
    parts = [c for c in j.children if c.type == 'MESH' and c.get('part') == 1]
    # parts parented to parts: re-parent up to the joint first
    for c in list(parts):
        for g in c.children_recursive:
            if g.type == 'MESH' and g.get('part') == 1: parts.append(g)
    if not parts: return
    bpy.context.view_layer.update()
    inv = j.matrix_world.inverted()
    bm = bmesh.new(); bm.from_mesh(j.data)
    mats = list(j.data.materials)
    for c in parts:
        me = c.data.copy(); me.transform(inv @ c.matrix_world)
        # map materials
        remap = []
        for m in me.materials:
            if m not in mats: mats.append(m)
            remap.append(mats.index(m))
        for p in me.polygons: p.material_index = remap[p.material_index] if remap else 0
        tmp = bmesh.new(); tmp.from_mesh(me)
        me2 = bpy.data.meshes.new('t'); tmp.to_mesh(me2); tmp.free()
        bm.from_mesh(me2)
        bpy.data.meshes.remove(me2); bpy.data.meshes.remove(me)
    bm.to_mesh(j.data); bm.free()
    ca = j.data.color_attributes
    if 'Col' in ca: ca.active_color = ca['Col']; ca.render_color_index = list(ca).index(ca['Col'])
    j.data.materials.clear()
    for m in mats: j.data.materials.append(m)
    for c in parts: bpy.data.objects.remove(c)

def finalize(root):
    names = [o.name for o in [root] + list(root.children_recursive) if o.type == 'MESH' and o.get('joint') == 1]
    for n in names: join_children(bpy.data.objects[n])

def tri_count(root):
    n = 0
    for o in [root] + list(root.children_recursive):
        if o.type == 'MESH':
            for p in o.data.polygons: n += len(p.vertices) - 2
    return n

def export(path, roots):
    bpy.ops.object.select_all(action='DESELECT')
    for r in roots:
        r.select_set(True)
        for c in r.children_recursive: c.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=False,
        export_yup=True, export_materials='EXPORT', export_vertex_color='ACTIVE', export_normals=True, export_extras=False, export_animations=False)
