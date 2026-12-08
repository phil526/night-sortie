"""NIGHT SORTIE effect flipbooks, rendered in Blender (Cycles) as cel-shaded sprite sheets.

  /tmp/bvenv/bin/python tools/blender/make_fx.py

Writes assets/fx/boom.png (4x4 flipbook: OVA fireball that cools to hard-edged smoke and breaks up)
and assets/fx/puff.png (2x2 cel smoke puffs). Everything is emission only (flat painted bands from
a fixed key light), so it reads as hand-drawn animation and needs no scene lighting in the game.
"""
import math, os, random, sys
import bpy
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'assets', 'fx'))
TMP = '/tmp/ns_fx'
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
CELL = 128

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.use_denoising = False
    sc.cycles.device = 'CPU'; sc.cycles.transparent_max_bounces = 128; sc.cycles.max_bounces = 128
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = CELL
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    sc.render.filter_size = 0.8
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.0
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = 6.4
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    # the game camera looks steeply down; match it so the bands sit right
    a = math.radians(58); d = 20
    co.location = (0, -d * math.cos(a), d * math.sin(a) + 0.9)
    co.rotation_euler = (math.radians(90 - 58), 0, 0)
    return sc

def make_mat(name, heat, dissolve, seed, smoke_tint=(0.17, 0.14, 0.17)):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes; L = nt.links
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial')
    geo = N.new('ShaderNodeNewGeometry')
    # key light from upper left, three hard bands
    dot = N.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
    dot.inputs[1].default_value = (-0.45, -0.35, 0.82)
    L.new(geo.outputs['Normal'], dot.inputs[0])
    band = N.new('ShaderNodeValToRGB'); band.color_ramp.interpolation = 'CONSTANT'
    cr = band.color_ramp.elements
    cr[0].position = 0.0; cr[0].color = (0.42, 0.42, 0.5, 1)
    cr[1].position = 0.38; cr[1].color = (0.72, 0.72, 0.76, 1)
    e = cr.new(0.72); e.color = (1, 1, 1, 1)
    L.new(dot.outputs['Value'], band.inputs['Fac'])
    # heat: base value per frame, broken up by noise, hotter towards the middle of the silhouette
    tc = N.new('ShaderNodeTexCoord')
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.6; nz.inputs['Detail'].default_value = 3
    nz.noise_dimensions = '4D'; nz.inputs['W'].default_value = seed
    L.new(tc.outputs['Object'], nz.inputs['Vector'])
    lw = N.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.35
    h1 = N.new('ShaderNodeMath'); h1.operation = 'MULTIPLY_ADD'
    L.new(nz.outputs['Fac'], h1.inputs[0]); h1.inputs[1].default_value = 0.7; h1.inputs[2].default_value = heat - 0.35
    h2 = N.new('ShaderNodeMath'); h2.operation = 'MULTIPLY_ADD'
    L.new(lw.outputs['Facing'], h2.inputs[0]); h2.inputs[1].default_value = -0.35
    L.new(h1.outputs[0], h2.inputs[2])
    h3 = N.new('ShaderNodeMath'); h3.operation = 'ADD'; L.new(h2.outputs[0], h3.inputs[0]); h3.inputs[1].default_value = 0.18
    fire = N.new('ShaderNodeValToRGB'); fire.color_ramp.interpolation = 'CONSTANT'
    fe = fire.color_ramp.elements
    fe[0].position = 0.0; fe[0].color = (*smoke_tint, 1)
    fe[1].position = 0.3; fe[1].color = (0.75, 0.12, 0.05, 1)
    for p, c in ((0.44, (1.0, 0.42, 0.08)), (0.6, (1.0, 0.78, 0.22)), (0.78, (1.0, 0.98, 0.82))):
        el = fe.new(p); el.color = (*c, 1)
    L.new(h3.outputs[0], fire.inputs['Fac'])
    # fire is barely shaded, smoke gets the full bands
    isSmoke = N.new('ShaderNodeMath'); isSmoke.operation = 'LESS_THAN'; isSmoke.inputs[1].default_value = 0.3
    L.new(h3.outputs[0], isSmoke.inputs[0])
    shadeMix = N.new('ShaderNodeMix'); shadeMix.data_type = 'RGBA'
    shadeMix.inputs['A'].default_value = (1, 1, 1, 1)
    L.new(isSmoke.outputs[0], shadeMix.inputs['Factor']); L.new(band.outputs['Color'], shadeMix.inputs['B'])
    fireShade = N.new('ShaderNodeMix'); fireShade.data_type = 'RGBA'; fireShade.inputs['Factor'].default_value = 0.25
    fireShade.inputs['A'].default_value = (1, 1, 1, 1); L.new(band.outputs['Color'], fireShade.inputs['B'])
    shade = N.new('ShaderNodeMix'); shade.data_type = 'RGBA'
    L.new(isSmoke.outputs[0], shade.inputs['Factor']); L.new(fireShade.outputs['Result'], shade.inputs['A']); L.new(band.outputs['Color'], shade.inputs['B'])
    mul = N.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1
    L.new(fire.outputs['Color'], mul.inputs['A']); L.new(shade.outputs['Result'], mul.inputs['B'])
    em = N.new('ShaderNodeEmission'); L.new(mul.outputs['Result'], em.inputs['Color'])
    # hard-edged dissolve: holes open up in the smoke as it thins out
    nz2 = N.new('ShaderNodeTexNoise'); nz2.inputs['Scale'].default_value = 2.4; nz2.inputs['Detail'].default_value = 2
    nz2.noise_dimensions = '4D'; nz2.inputs['W'].default_value = seed * 3.1
    L.new(tc.outputs['Object'], nz2.inputs['Vector'])
    cut = N.new('ShaderNodeMath'); cut.operation = 'LESS_THAN'; cut.inputs[1].default_value = dissolve
    L.new(nz2.outputs['Fac'], cut.inputs[0])
    tr = N.new('ShaderNodeBsdfTransparent'); mix = N.new('ShaderNodeMixShader')
    L.new(cut.outputs[0], mix.inputs['Fac']); L.new(em.outputs[0], mix.inputs[1]); L.new(tr.outputs[0], mix.inputs[2])
    L.new(mix.outputs[0], out.inputs['Surface'])
    return m

def blob(name, loc, r, seed, mat):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=r, location=loc)
    o = bpy.context.active_object; o.name = name
    tex = bpy.data.textures.new(name + 't', 'CLOUDS'); tex.noise_scale = 0.55 + seed % 3 * 0.1
    d = o.modifiers.new('d', 'DISPLACE'); d.texture = tex; d.strength = r * 0.35; d.mid_level = 0.5
    d.texture_coords = 'OBJECT'
    o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o

def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

def boom():
    frames = 16; paths = []
    rnd = random.Random(7)
    lobes = []
    for i in range(8):
        a = rnd.uniform(0, math.tau); el = rnd.uniform(0.1, 1.2)
        dirv = (math.cos(a) * math.cos(el), math.sin(a) * math.cos(el) * 0.8, math.sin(el))
        lobes.append((dirv, rnd.uniform(0.55, 1.0), rnd.uniform(0, 0.12), rnd.uniform(0.6, 1.0)))
    for f in range(frames):
        reset()
        t = f / (frames - 1)
        grow = 1 - math.exp(-t * 6.5)
        heat = max(0.0, 1.2 - t * 1.4)
        dissolve = 0.0 if t < 0.45 else (t - 0.45) / 0.55 * 0.8
        rise = t * 1.3
        for i, (dv, rs, delay, sp) in enumerate(lobes):
            tt = max(0.0, t - delay); g = 1 - math.exp(-tt * 7)
            if g <= 0.01: continue
            r = (0.45 + 0.85 * g) * rs
            off = 0.4 + 1.0 * g * sp
            loc = (dv[0] * off, dv[1] * off, 0.6 + dv[2] * off * 0.8 + rise * (0.6 + i % 3 * 0.25))
            mat = make_mat(f'm{i}', heat + (0.12 if i < 2 else 0) - i * 0.015, dissolve + i * 0.015, 1.3 + i * 0.7 + t * 0.9)
            blob(f'b{i}', loc, r, i, mat)
        # a hot core for the first frames
        if t < 0.35:
            core = make_mat('core', 1.4 - t, 0, 9)
            blob('core', (0, 0, 0.7 + rise), 0.6 + grow * 0.7, 3, core)
        p = f'{TMP}/boom_{f:02d}.png'; render(p); paths.append(p)
    sheet(paths, 4, f'{OUT}/boom.png')

def puffs():
    paths = []
    for v in range(4):
        reset()
        rnd = random.Random(30 + v)
        for i in range(5):
            a = rnd.uniform(0, math.tau); o = rnd.uniform(0.3, 0.9)
            loc = (math.cos(a) * o, math.sin(a) * o * 0.7, 0.6 + rnd.uniform(-0.2, 0.6))
            mat = make_mat(f'p{i}', -0.5, 0.0, 2 + v + i * 0.4, smoke_tint=(0.82, 0.82, 0.86))
            blob(f'p{i}', loc, rnd.uniform(0.75, 1.15), i + v, mat)
        p = f'{TMP}/puff_{v}.png'; render(p); paths.append(p)
    sheet(paths, 2, f'{OUT}/puff.png')

def sheet(paths, n, out):
    S = Image.new('RGBA', (CELL * n, CELL * n), (0, 0, 0, 0))
    for i, p in enumerate(paths):
        im = Image.open(p).convert('RGBA')
        # flipbook rows run top to bottom in the PNG; the shader flips v
        S.paste(im, ((i % n) * CELL, (i // n) * CELL))
    S.save(out, optimize=True); print('wrote', out, S.size)

if __name__ == '__main__':
    which = sys.argv[1:] or ['boom', 'puff']
    if 'boom' in which: boom()
    if 'puff' in which: puffs()
