# Cockpit touch keys for NIGHT SORTIE: a gunmetal hexagon key in an armoured bezel with a Halcyon-orange rim and
# a smoked glass face. Rendered up and pressed (face sinks and glows) on a transparent background.
# The stencil icon is drawn on top in CSS so one key serves every action.
# Run: /tmp/bvenv/bin/python tools/blender/cockpit_buttons.py
import bpy, bmesh, math, os
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(os.path.dirname(os.path.dirname(HERE)), 'assets/ui/cockpit')

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, col, metal=0.0, rough=0.5, emit=None, estr=0.0, alpha=1.0, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = estr
    return m

def hexprism(name, r, h, z, m, bevel=0.0, rot=math.pi / 6, inner=None):
    bm = bmesh.new()
    if inner is None:
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r, radius2=r, depth=h)
    else:
        # a hexagonal frame (ring): outer prism minus inner prism, built as a ring of quads
        top, bot = [], []
        for ring, rad in ((0, r), (1, inner)):
            for k in range(6):
                a = k * math.pi / 3
                top.append(bm.verts.new((math.cos(a) * rad, math.sin(a) * rad, h / 2)))
                bot.append(bm.verts.new((math.cos(a) * rad, math.sin(a) * rad, -h / 2)))
        for k in range(6):
            n = (k + 1) % 6
            bm.faces.new((top[k], top[n], top[6 + n], top[6 + k]))
            bm.faces.new((bot[k], bot[6 + k], bot[6 + n], bot[n]))
            bm.faces.new((top[k], bot[k], bot[n], top[n]))
            bm.faces.new((top[6 + k], top[6 + n], bot[6 + n], bot[6 + k]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    o.location.z = z; o.rotation_euler.z = rot; o.data.materials.append(m)
    if bevel:
        bv = o.modifiers.new('bv', 'BEVEL'); bv.width = bevel; bv.segments = 3; bv.limit_method = 'ANGLE'
    for p in me.polygons: p.use_smooth = True
    return o

def build(pressed):
    reset()
    scn = bpy.context.scene
    gun = mat('gun', (0.075, 0.085, 0.1), 0.85, 0.38)
    gun2 = mat('gun2', (0.12, 0.13, 0.15), 0.8, 0.3)
    orng = mat('orange', (0.85, 0.28, 0.05), 0.2, 0.42, coat=0.4)
    glass = mat('glass', (0.02, 0.035, 0.04), 0.0, 0.12, emit=(0.08, 0.85, 0.32) if pressed else (0.1, 0.35, 0.4), estr=0.9 if pressed else 0.1, coat=1.0)
    screw = mat('screw', (0.5, 0.52, 0.55), 1.0, 0.3)
    # armoured bezel, orange rim, key cap, glass face
    hexprism('bezel', 1.0, 0.22, 0.0, gun, bevel=0.05)
    hexprism('rim', 0.86, 0.08, 0.13, orng, bevel=0.015, inner=0.74, rot=0)
    d = -0.07 if pressed else 0.0
    hexprism('cap', 0.72, 0.18, 0.16 + d, gun2, bevel=0.04)
    hexprism('face', 0.6, 0.04, 0.26 + d, glass, bevel=0.012)
    for k in range(3):
        a = math.pi / 3 + k * 2 * math.pi / 3
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.045, depth=0.03, location=(math.cos(a) * 0.9, math.sin(a) * 0.9, 0.12))
        o = bpy.context.object; o.data.materials.append(screw)
        o.rotation_euler.z = a
    # light: soft key from the top left, cool fill, small warm kicker for the rim
    for nm, loc, en, col, sz in (('key', (-2.5, 2.5, 5), 650, (1, 0.97, 0.92), 3), ('fill', (3, -2, 3), 160, (0.7, 0.8, 1.0), 4), ('kick', (0, -4, 1.2), 120, (1, 0.8, 0.6), 2)):
        L = bpy.data.lights.new(nm, 'AREA'); L.energy = en; L.color = col; L.size = sz
        o = bpy.data.objects.new(nm, L); scn.collection.objects.link(o); o.location = loc
        tc = o.constraints.new('TRACK_TO'); tc.target = bpy.data.objects['bezel']; tc.track_axis = 'TRACK_NEGATIVE_Z'; tc.up_axis = 'UP_Y'
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.05, 0.06, 0.08, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.16; cam.location = (0, -0.9, 6); cam.rotation_euler = (math.radians(8.5), 0, 0)
    scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'; scn.cycles.samples = 48
    scn.render.film_transparent = True; scn.render.resolution_x = scn.render.resolution_y = 384
    scn.view_settings.view_transform = 'AgX'
    scn.render.image_settings.file_format = 'PNG'; scn.render.image_settings.color_mode = 'RGBA'
    scn.render.filepath = os.path.join(OUT, 'key_down.png' if pressed else 'key_up.png')
    bpy.ops.render.render(write_still=True)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    build(False); build(True)
