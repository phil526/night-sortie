# The opening cutscene sets: the Halcyon's launch deck (hangar, catapult shuttle, deck crew) and the
# Kestrel's re-entry pod (four armour petals that blow off, a scorched heat shield, fins).
# Blender is Z-up facing -Y; the glTF export turns that into three.js Y-up facing +Z, so the catapult
# fires the frame along three's +Z. Run: /tmp/bvenv/bin/python tools/blender/make_cine.py [--render]
import sys, os, math, random
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from ns_kit import *
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))

DECK = 0x3a3e46; DECK2 = 0x2c2f36; WALL = 0x4a505a; RIB = 0x2a2d34; YEL = 0xd8a828; BLK = 0x1a1b1f; ORG = 0xd8682a; WHITE = 0xdcd8cc

def hangar():
    WEAR[0] = 0.5
    root = joint('hangar')
    L, W, H = 64, 16, 11          # length along -Y, width, height
    y0 = 6                         # the deck runs from y=+6 (back wall) to y=-58 (bay door)
    # deck: big plates with seams, a dark catapult slot down the middle, hazard stripes along it
    for i in range(16):
        y = y0 - 2 - i * 4
        for sx in (-1, 1):
            plate(root, (W / 2 - 0.9, 3.9, 0.3), (sx * (W / 4 + 0.45), y, -0.15), DECK if (i + (sx > 0)) % 2 else DECK2, bevel=0.03)
        plate(root, (0.9, 3.9, 0.18), (0, y, -0.25), BLK, bevel=0.0)
        for sx in (-1, 1):
            for k in range(4):
                plate(root, (0.18, 0.9, 0.02), (sx * 0.75, y - 1.5 + k, 0.01), YEL if k % 2 == 0 else BLK, bevel=0.0, rot=(0, 0, 0.5 * sx))
        # tie-down lugs
        for sx in (-1, 1): cylinder(root, 0.16, 0.12, 0.12, (sx * 4.5, y, 0.05), RIB, seg=8)
    # walls with ribs, pipes, a catwalk on each side
    for sx in (-1, 1):
        plate(root, (0.6, L, H), (sx * (W / 2 + 0.3), y0 - L / 2, H / 2), WALL, bevel=0.0)
        for i in range(17):
            y = y0 - i * 4
            plate(root, (0.7, 0.5, H), (sx * (W / 2 - 0.2), y, H / 2), RIB, bevel=0.05)
            plate(root, (0.4, 0.4, 0.6), (sx * (W / 2 - 0.5), y, 0.3), YEL, bevel=0.04)
        for k, z in enumerate((2.2, 2.6, 7.8)):
            cylinder(root, 0.16, 0.16, L, (sx * (W / 2 - 0.55), y0 - L / 2, z), [0x6a5a48, 0x50606a, 0x6a4a3a][k], rot=(math.pi / 2, 0, 0), seg=10)
        plate(root, (1.6, L, 0.15), (sx * (W / 2 - 1.1), y0 - L / 2, 5.2), RIB, bevel=0.02)
        for i in range(32): plate(root, (0.06, 0.06, 1.0), (sx * (W / 2 - 1.85), y0 - 1 - i * 2, 5.7), 0x707880, bevel=0.0)
        plate(root, (0.05, L, 0.06), (sx * (W / 2 - 1.85), y0 - L / 2, 6.2), 0x707880, bevel=0.0)
        # big painted hull numbers panel (plain blocks, no letters)
        plate(root, (0.1, 6, 2.4), (sx * (W / 2 - 0.05), y0 - 14, 8.6), ORG, bevel=0.0)
    # ceiling and beams
    plate(root, (W + 1.2, L, 0.5), (0, y0 - L / 2, H + 0.25), 0x202228, bevel=0.0)
    for i in range(11):
        y = y0 - 3 - i * 6
        plate(root, (W, 0.8, 1.0), (0, y, H - 0.5), RIB, bevel=0.06)
        cylinder(root, 0.25, 0.4, 0.5, (sx * 0 - 3, y, H - 1.2), 0x30343c, seg=10)
        cylinder(root, 0.25, 0.4, 0.5, (3, y, H - 1.2), 0x30343c, seg=10)
    # the back wall with a lit control window
    plate(root, (W + 1.2, 0.6, H), (0, y0 + 0.3, H / 2), WALL, bevel=0.0)
    plate(root, (8, 0.3, 1.6), (0, y0 - 0.1, 7.6), 0x15181c, bevel=0.05)
    # the bay door frame: heavy hazard-striped jambs and lintel, the door slabs slid open into the walls
    yb = y0 - L
    for sx in (-1, 1):
        plate(root, (2.0, 1.6, H), (sx * (W / 2 - 0.8), yb, H / 2), RIB, bevel=0.08)
        for k in range(6): plate(root, (0.1, 1.62, 0.9), (sx * (W / 2 - 1.85), yb, 0.9 + k * 1.8), YEL if k % 2 == 0 else BLK, bevel=0.0, rot=(0, 0.6, 0))
        plate(root, (3.0, 0.8, H - 0.4), (sx * (W / 2 + 1.4), yb - 0.6, H / 2), 0x585e68, bevel=0.06)
    plate(root, (W, 1.8, 1.6), (0, yb, H - 0.8), RIB, bevel=0.08)
    finalize(root)
    # lamps (own objects so the game can drive them): ceiling strips, launch lights down both walls
    for i in range(11):
        glow(root, 'lamp%d' % i, (6, 0.25, 0.08), (0, y0 - 3 - i * 6, H - 1.05), 0xfff0d8)
    for i in range(10):
        for sx, side in ((-1, 'L'), (1, 'R')):
            glow(root, 'll%s%d' % (side, i), (0.15, 0.7, 0.45), (sx * (W / 2 - 0.62), y0 - 10 - i * 5, 1.4), 0xff2010)
    glow(root, 'ctrl', (7.6, 0.05, 1.3), (0, y0 - 0.3, 7.6), 0x60ffb0)
    return root

def shuttle():
    WEAR[0] = 0.4
    root = joint('shuttle')
    plate(root, (3.6, 4.2, 0.45), (0, 0, 0.22), 0x4a4e56, bevel=0.06)
    plate(root, (0.8, 4.4, 0.5), (0, 0, -0.1), BLK, bevel=0.0)
    for sx in (-1, 1):
        plate(root, (1.1, 1.6, 0.35), (sx * 0.9, -0.3, 0.6), 0x5a606a, bevel=0.05)   # foot clamps
        plate(root, (0.25, 1.7, 0.4), (sx * 1.5, -0.3, 0.72), YEL, bevel=0.03)
    plate(root, (3.0, 0.5, 1.1), (0, 2.1, 0.75), 0x3a3e46, bevel=0.06, taper=(1, 0.6))  # blast deflector lip
    finalize(root)
    for sx in (-1, 1): glow(root, 'sh%s' % ('L' if sx < 0 else 'R'), (0.2, 0.2, 0.12), (sx * 1.65, -2.0, 0.5), 0xffa020)
    return root

def crew(name, wand):
    WEAR[0] = 0.0
    root = joint(name)
    plate(root, (0.5, 0.3, 0.75), (0, 0, 1.05), 0xd8b028 if wand else 0xb83a30, bevel=0.05)   # vest
    plate(root, (0.42, 0.26, 0.55), (0, 0, 0.42), 0x30343c, bevel=0.04, taper=(0.9, 1))
    for sx in (-1, 1): plate(root, (0.16, 0.2, 0.6), (sx * 0.12, 0, 0.0 + 0.25), 0x24262c, bevel=0.03)
    ico(root, 0.18, (0, 0, 1.62), 0xe8e4dc, scale=(1, 1, 1.05))   # helmet
    plate(root, (0.26, 0.05, 0.08), (0, -0.16, 1.6), 0x101418, bevel=0.0)
    arms = []
    for sx, side in ((-1, 'L'), (1, 'R')):
        a = joint(name + 'arm' + side, root, (sx * 0.3, 0, 1.36))
        plate(a, (0.13, 0.15, 0.62), (0, 0, -0.28), 0xd8b028 if wand else 0xb83a30, bevel=0.03)
        arms.append(a)
    finalize(root)
    if wand:
        for a, side in zip(arms, 'LR'): glow(a, name + 'wand' + side, (0.07, 0.07, 0.6), (0, 0, -0.85), 0xff8a20)
    return root

def pod():
    WEAR[0] = 0.6
    root = joint('pod')
    # heat shield underneath (scorched dark), nose cap up top, four tapered armour petals around a frame
    cylinder(root, 2.3, 1.7, 0.6, (0, 0, 0.3), 0x2a2420, seg=8)
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        p = joint('petal%d' % i, root, (math.cos(a) * 1.55, math.sin(a) * 1.55, 0.55))
        p.rotation_euler = (0, 0, a - math.pi / 2)
        plate(p, (2.4, 0.35, 5.4), (0, 0.0, 2.7), WHITE, bevel=0.06, taper=(0.55, 1), top_off=(0, -0.55))
        plate(p, (2.5, 0.38, 0.5), (0, 0.02, 0.35), ORG, bevel=0.04)
        plate(p, (0.6, 0.4, 5.4), (0, 0.03, 2.7), 0x56606e, bevel=0.03, taper=(0.55, 1), top_off=(0, -0.55))
        if i % 2 == 0:  # fins on two petals
            plate(p, (0.18, 1.3, 2.2), (0, 0.8, 1.6), 0x56606e, bevel=0.03, taper=(1, 0.4), top_off=(0, -0.3))
        # scorch low on the shell (dark band, the heat of re-entry)
        plate(p, (2.42, 0.36, 1.0), (0, 0.005, 0.95), 0x5a4a40, bevel=0.0)
    cap = joint('podcap', root, (0, 0, 6.0))
    cylinder(cap, 0.95, 0.35, 0.9, (0, 0, 0.3), WHITE, seg=8)
    cylinder(cap, 0.36, 0.2, 0.5, (0, 0, 0.9), ORG, seg=8)
    finalize(root)
    glow(root, 'podglow', (3.4, 3.4, 0.1), (0, 0, -0.05), 0xff5010)
    return root

if __name__ == '__main__':
    reset()
    objs = [shuttle(), pod()]   # 0.20: the hangar and crew have their own files (make_hangar.py, make_crew.py)
    for o in objs: print(o.name, tri_count(o))
    os.makedirs(os.path.join(ROOT, 'assets/models'), exist_ok=True)
    export(os.path.join(ROOT, 'assets/models/ns_cine.glb'), objs)
    print('exported')
    if '--render' in sys.argv:
        sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 16
        sc.render.resolution_x, sc.render.resolution_y = 960, 540
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
        sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun); sun.rotation_euler = (0.6, 0.3, 0.5); sun.data.energy = 3
        w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
        objs[1].location = (0, -2, 0); objs[2].location = (4, -8, 0); objs[3].location = (-4, -12, 0); objs[4].location = (30, -10, 0)
        cam.location = (0, 4.5, 4.5); cam.rotation_euler = (math.radians(84), 0, math.radians(180)); sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.1
        sc.render.filepath = '/tmp/ns_cine_hangar.png'; bpy.ops.render.render(write_still=True)
        cam.location = (30, 2, 6); cam.rotation_euler = (math.radians(75), 0, math.radians(180))
        sc.render.filepath = '/tmp/ns_cine_pod.png'; bpy.ops.render.render(write_still=True)
