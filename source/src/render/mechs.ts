// The mobile frames, drones and crawlers: built from armour plates, cel-shaded with ink outlines,
// every joint its own group so code can pose walk, skate-boost, aim, recoil and saber swings.
// All designs are original to this game.
import * as THREE from 'three';
import { part, toon, tbox, box, cyl, sph, grp, glowMat, bakeRig, addRim } from './toon';
import { unit } from './models';
import { blob, glow } from './textures';
/** Soft contact shadow under a unit (grounds it on the sand). */
function contact(size: number, op = 0.55) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: blob(), color: 0x000000, transparent: true, opacity: op, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.06; m.renderOrder = 2; return m;
}

export type MechKind = 'kestrel' | 'graul' | 'elite' | 'boss';
export interface Palette { main: number; second: number; trim: number; joint: number; eye: number }
const PAL: Record<MechKind, Palette> = {
  // the player's AV-7 KESTREL: off-white and slate, burnt-orange trim, green visor slits
  kestrel: { main: 0xdcd8cc, second: 0x56606e, trim: 0xd8682a, joint: 0x22252c, eye: 0x7dff9a },
  // Directorate GRAUL line frames: rust red and olive with an amber goggle visor
  graul: { main: 0xa04a34, second: 0x5a5a40, trim: 0xd8b060, joint: 0x26241e, eye: 0xffa040 },
  elite: { main: 0x6a1e2a, second: 0x2c2a30, trim: 0xf0c040, joint: 0x1a1618, eye: 0xff4060 },
  boss: { main: 0x3c2e52, second: 0x1e1a26, trim: 0xe8b848, joint: 0x141018, eye: 0xff3050 },
};

export class Mech {
  root = new THREE.Group();
  hips!: THREE.Group; torso!: THREE.Group; head!: THREE.Group;
  armL!: THREE.Group; armR!: THREE.Group; foreL!: THREE.Group; foreR!: THREE.Group;
  legL!: THREE.Group; legR!: THREE.Group; shinL!: THREE.Group; shinR!: THREE.Group; footL!: THREE.Group; footR!: THREE.Group;
  muzzle = new THREE.Object3D(); pod = new THREE.Object3D(); bladeTip = new THREE.Object3D();
  blade!: THREE.Mesh; flames: THREE.Mesh[] = []; eyes: THREE.Mesh[] = []; halos: THREE.Sprite[] = [];
  meshes: THREE.Mesh[] = [];
  phase = 0; recoil = 0; slash = 0; slashDir = 1; flash = 0; lean = 0; bank = 0; boost = 0; dead = false;
  /** Extra kick per calf vernier [left, right], hip tip for dodges/skid turns, and the airborne tuck (0..1). */
  vern = [0, 0]; tilt = 0; air = 0;
  // hero extras: backpack wings, idle life (head scan, rifle down, visor blink, vent steam), dash flare
  wings: THREE.Object3D[] = []; still = 0; idle = 0; blinkT = 2.5; ventT = 3; puff = false; flare = 0; t = 0; crouch = 0;
  constructor(public kind: MechKind, scale = 1) {
    if (this.fromModel(kind, scale)) return;
    const P = PAL[kind];
    const main = toon(P.main), second = toon(P.second), trim = toon(P.trim), joint = toon(P.joint), eye = toon(P.eye, P.eye);
    const add = <T extends THREE.Object3D>(p: THREE.Object3D, m: T, x = 0, y = 0, z = 0): T => { m.position.set(x, y, z); p.add(m); if ((m as any).isMesh) this.meshes.push(m as any); return m; };
    const heavy = kind !== 'kestrel';
    const R = this.root;
    this.hips = grp(R, 0, 1.38, 0);
    add(this.hips, part(tbox(0.62, 0.3, 0.42, 1.15), second));
    add(this.hips, part(tbox(0.26, 0.34, 0.12, 0.7), main), 0, -0.12, 0.22); // front skirt
    for (const s of [-1, 1]) { const sk = add(this.hips, part(tbox(0.22, 0.42, 0.36, 0.8), main), s * 0.38, -0.12, 0); sk.rotation.z = s * 0.18; }
    this.torso = grp(this.hips, 0, 0.18, 0);
    add(this.torso, part(tbox(0.46, 0.32, 0.36, 1.3), joint), 0, 0.12, 0); // waist
    const chest = add(this.torso, part(tbox(heavy ? 1.02 : 0.92, 0.56, heavy ? 0.66 : 0.58, 0.82, 0.9), main), 0, 0.55, 0);
    add(chest, part(box(0.56, 0.16, 0.08), trim), 0, 0.02, heavy ? 0.33 : 0.29); // chest band
    if (kind === 'kestrel') { for (const s of [-1, 1]) add(chest, part(box(0.16, 0.12, 0.1), second), s * 0.28, 0.1, 0.27); } // intakes
    // backpack + thrusters
    const pack = add(this.torso, part(tbox(0.72, 0.52, 0.34, 0.85), second), 0, 0.58, -0.42);
    for (const s of [-1, 1]) {
      const noz = add(pack, part(cyl(0.11, 0.15, 0.26, 8), joint), s * 0.22, -0.2, -0.14); noz.rotation.x = -0.5;
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.1, 8, 1, true), glowMat(0x60b8ff, 0.9));
      fl.geometry.translate(0, -0.55, 0); fl.rotation.x = Math.PI; fl.position.set(0, -0.12, 0); fl.scale.setScalar(0.001);
      noz.add(fl); this.flames.push(fl);
    }
    // head
    this.head = grp(this.torso, 0, 0.92, 0.02);
    if (kind === 'kestrel') {
      add(this.head, part(tbox(0.3, 0.26, 0.32, 0.75), main), 0, 0.13, 0);
      add(this.head, part(box(0.22, 0.12, 0.08), second), 0, 0.03, 0.16); // jaw
      for (const s of [-1, 1]) { const e = add(this.head, new THREE.Mesh(box(0.08, 0.035, 0.04), eye), s * 0.065, 0.16, 0.165); e.rotation.z = s * -0.25; this.eyes.push(e as THREE.Mesh); }
      const ant = add(this.head, part(tbox(0.05, 0.42, 0.1, 0.2), trim, 0.03), -0.11, 0.38, -0.04); ant.rotation.z = 0.35; ant.rotation.x = -0.5; // single swept blade antenna
      add(this.head, part(box(0.1, 0.08, 0.3), trim, 0.03), 0, 0.29, -0.02); // crest ridge (not a V)
    } else {
      add(this.head, part(sph(0.2, 10), main), 0, 0.14, 0).scale.set(1.1, 0.95, 1.05);
      const g = add(this.head, part(cyl(0.21, 0.21, 0.11, 12, ), second, 0.03), 0, 0.15, 0.02); g.scale.set(1.08, 1, 1.02);
      const e = add(this.head, new THREE.Mesh(box(0.3, 0.06, 0.06), eye), 0, 0.15, 0.2); this.eyes.push(e as THREE.Mesh); // goggle band
      for (const s of [-1, 1]) add(this.head, part(cyl(0.035, 0.05, 0.2, 6), joint, 0.02), s * 0.18, 0.05, 0.08).rotation.x = 0.9; // cheek pipes
      if (kind !== 'graul') { const h = add(this.head, part(tbox(0.06, 0.34, 0.26, 0.3), trim, 0.03), 0, 0.38, -0.02); h.rotation.x = -0.3; }
    }
    // shoulders and arms
    const shoulder = (s: number) => {
      const arm = grp(this.torso, s * (heavy ? 0.66 : 0.6), 0.7, 0);
      if (kind === 'kestrel') { const sh = add(arm, part(tbox(0.42, 0.34, 0.46, 0.75), main), s * 0.08, 0.1, 0); add(sh, part(box(0.44, 0.06, 0.2), trim, 0.03), 0, -0.1, 0.2); }
      else { add(arm, part(sph(0.3, 10), main), s * 0.1, 0.1, 0).scale.set(1, 0.85, 1.05); add(arm, part(cyl(0.05, 0.05, 0.16, 6), trim, 0.02), s * 0.3, 0.18, 0); }
      add(arm, part(tbox(0.2, 0.46, 0.22, 1.1), joint), s * 0.04, -0.28, 0);
      const fore = grp(arm, s * 0.04, -0.52, 0);
      add(fore, part(tbox(0.26, 0.5, 0.3, 0.85), second), 0, -0.24, 0);
      add(fore, part(box(0.16, 0.14, 0.18), joint), 0, -0.54, 0); // fist
      return [arm, fore];
    };
    [this.armL, this.foreL] = shoulder(-1);
    [this.armR, this.foreR] = shoulder(1);
    // rifle in the right hand (points along the forearm, which is raised forward when aiming)
    const rifle = grp(this.foreR, 0, -0.56, 0.05); rifle.rotation.x = Math.PI / 2;
    const rcol = kind === 'kestrel' ? second : joint;
    add(rifle, part(box(0.14, 0.2, 1.1), rcol), 0, 0.02, 0.3);
    add(rifle, part(box(0.1, 0.24, 0.14), joint), 0, -0.16, 0.05);
    add(rifle, part(cyl(0.045, 0.045, 0.5, 6), joint, 0.03), 0, 0.04, 1.05).rotation.x = Math.PI / 2;
    add(rifle, part(box(0.06, 0.08, 0.3), trim, 0.02), 0, 0.15, 0.25);
    this.muzzle.position.set(0, 0.04, 1.32); rifle.add(this.muzzle);
    // saber hilt in the left hand, the beam blade appears only when swung
    const hilt = grp(this.foreL, 0, -0.56, 0.02); hilt.rotation.x = Math.PI / 2;
    add(hilt, part(cyl(0.05, 0.05, 0.3, 6), joint, 0.02)).rotation.x = Math.PI / 2;
    const bladeCol = kind === 'kestrel' ? 0xb8f4ff : 0xff7090;
    this.blade = new THREE.Mesh(cyl(0.06, 0.09, 1.9, 8), glowMat(bladeCol, 0.95));
    this.blade.geometry.rotateX(Math.PI / 2); this.blade.geometry.translate(0, 0, 1.1);
    const core = new THREE.Mesh(cyl(0.025, 0.04, 1.8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    core.geometry.rotateX(Math.PI / 2); core.geometry.translate(0, 0, 1.08); this.blade.add(core);
    this.blade.visible = false; hilt.add(this.blade);
    this.bladeTip.position.set(0, 0, 2.0); hilt.add(this.bladeTip);
    // shoulder missile pod
    const podG = grp(this.torso, kind === 'kestrel' ? -0.62 : 0.66, 1.05, -0.18);
    add(podG, part(box(0.36, 0.3, 0.5), kind === 'kestrel' ? second : main));
    for (let i = 0; i < 4; i++) add(podG, new THREE.Mesh(cyl(0.045, 0.045, 0.04, 6), toon(0x111111)), -0.08 + (i % 2) * 0.16, 0.16, -0.08 + Math.floor(i / 2) * 0.16);
    this.pod.position.set(0, 0.2, 0); podG.add(this.pod);
    // legs
    const leg = (s: number) => {
      const th = grp(this.hips, s * 0.26, -0.12, 0);
      add(th, part(tbox(0.26, 0.56, 0.3, 1.15), joint), 0, -0.28, 0);
      const sh = grp(th, 0, -0.6, 0);
      add(sh, part(tbox(0.34, 0.66, 0.42, 1.2, 1.1), main), 0, -0.3, 0.02);
      add(sh, part(box(0.24, 0.2, 0.1), kind === 'kestrel' ? trim : second, 0.03), 0, -0.12, 0.24); // knee plate
      add(sh, part(tbox(0.3, 0.2, 0.26, 0.7), second), 0, -0.5, -0.2); // calf thruster
      const ft = grp(sh, 0, -0.68, 0);
      add(ft, part(tbox(0.36, 0.16, 0.64, 0.75), second), 0, -0.04, 0.08);
      return [th, sh, ft];
    };
    [this.legL, this.shinL, this.footL] = leg(-1);
    [this.legR, this.shinR, this.footR] = leg(1);
    R.scale.setScalar(scale);
    this.mat = bakeRig(R, new Set<THREE.Object3D>([...this.eyes, ...this.flames, this.blade]));
  }
  mat!: THREE.MeshStandardMaterial;

  /** Use the Blender-built frame if it loaded: same joints and pivots as the code-built one. */
  private fromModel(kind: MechKind, scale: number): boolean {
    const m = unit(kind); if (!m) return false;
    const n = (j: string) => m.getObjectByName(kind + '_' + j) as THREE.Group;
    this.root.add(m);
    this.hips = n('hips'); this.torso = n('torso'); this.head = n('head');
    this.armL = n('armL'); this.armR = n('armR'); this.foreL = n('foreL'); this.foreR = n('foreR');
    this.legL = n('legL'); this.legR = n('legR'); this.shinL = n('shinL'); this.shinR = n('shinR'); this.footL = n('footL'); this.footR = n('footR');
    this.muzzle = n('muzzle'); this.pod = n('pod'); this.bladeTip = n('bladeTip');
    // one material per frame (hit flash, burnt wrecks); glows keep their own
    const frame = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.45, emissive: new THREE.Color(0) });
    celFrame(frame, kind === 'kestrel' ? 0xa8d0ff : 0xffa070, kind === 'kestrel' ? 1.1 : 1.05);
    for (const w of ['wingL', 'wingR']) { const o = n(w); if (o) this.wings.push(o); }
    m.traverse(o => {
      const me = o as THREE.Mesh; if (!me.isMesh) return;
      const mats = Array.isArray(me.material) ? me.material : [me.material];
      const out = mats.map(x => (x as THREE.MeshStandardMaterial).name === 'frame' ? frame : x);
      me.material = Array.isArray(me.material) ? out : out[0];
      if (/_(eye|scope)/.test(o.name)) this.eyes.push(me);
      this.meshes.push(me);
    });
    this.mat = frame;
    // visor: brighter emissive and a soft additive halo so the eye reads from the high camera
    for (const e of this.eyes) {
      const em = e.material as THREE.MeshStandardMaterial; if (em.emissive) em.emissiveIntensity = 3.2;
      if (/_scope/.test(e.name)) continue;
      const col = em.emissive ? em.emissive.getHex() : 0xff6030;
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 }));
      halo.scale.setScalar(kind === 'boss' ? 0.9 : kind === 'kestrel' ? 0.75 : 0.6); e.add(halo); this.halos.push(halo);
    }
    // thruster flames out of the backpack nozzles (pointing back and down)
    const dir = new THREE.Vector3(0, -0.35, -0.94).normalize();
    for (const side of ['nozL', 'nozR']) {
      const noz = n(side); if (!noz) continue;
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.1, 10, 1, true), glowMat(kind === 'kestrel' ? 0x6cc4ff : 0xff9a50, 0.9));
      fl.geometry.translate(0, -0.55, 0); fl.geometry.rotateX(Math.PI);
      fl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); fl.position.copy(dir).multiplyScalar(0.12); fl.scale.setScalar(0.001);
      noz.add(fl); this.flames.push(fl);
    }
    const hilt = n('hilt');
    const bladeCol = kind === 'kestrel' ? 0x9ce8ff : 0xff7090, hero = kind === 'kestrel';
    this.blade = new THREE.Mesh(cyl(hero ? 0.09 : 0.06, hero ? 0.13 : 0.09, hero ? 2.2 : 1.9, 8), glowMat(bladeCol, hero ? 1 : 0.95));
    this.blade.geometry.rotateX(Math.PI / 2); this.blade.geometry.translate(0, 0, hero ? 1.25 : 1.1);
    const core = new THREE.Mesh(cyl(hero ? 0.04 : 0.025, hero ? 0.06 : 0.04, hero ? 2.1 : 1.8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    core.geometry.rotateX(Math.PI / 2); core.geometry.translate(0, 0, hero ? 1.22 : 1.08); this.blade.add(core);
    if (hero) { const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: 0x80d8ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 })); h.scale.set(1.6, 1.6, 1); h.position.set(0, 0, 1.2); this.blade.add(h); this.bladeTip.position.set(0, 0, 2.35); }
    this.blade.visible = false; hilt.add(this.blade);
    if (kind === 'boss') { this.blade.scale.setScalar(0.001); }
    this.dress(kind, frame);
    this.root.scale.setScalar(scale);
    return true;
  }

  /** Pistons, hoses and verniers that follow the joints (updated in animate). */
  rods: { a: THREE.Object3D; b: THREE.Object3D; m: THREE.Object3D; sleeve: number }[] = []; verniers: THREE.Mesh[] = [];
  /** The OVA look: heroic proportions, ink outlines, and the exposed mechanics. */
  private dress(kind: MechKind, frame: THREE.Material) {
    // proportions: geometry once (shared), joint spacing per copy
    proportion(this.hips, 0.84, 1, 0.94); proportion(this.torso, 1.12, 1.02, 1.06);
    for (const a of [this.armL, this.armR]) { proportion(a, 1.16, 1.04, 1.12); a.position.x *= 1.1; }
    for (const f of [this.foreL, this.foreR]) proportion(f, 1.1, 1, 1.1);
    for (const s of [this.shinL, this.shinR]) proportion(s, 1.14, 1, 1.12);
    this.head.scale.setScalar(0.82);
    this.footL.scale.setScalar(1.28); this.footR.scale.setScalar(1.28);
    // ink outlines (an inflated back-facing hull with a fixed width in pixels)
    if (OVA.ink) {
      const list: THREE.Mesh[] = [];
      this.root.traverse(o => { const me = o as THREE.Mesh; if (me.isMesh && (me.material === frame || (Array.isArray(me.material) && me.material.includes(frame)))) list.push(me); });
      for (const me of list) { outNormals(me.geometry); const ol = new THREE.Mesh(me.geometry, outlineMat); ol.userData.ink = true; ol.castShadow = false; ol.raycast = () => {}; me.add(ol); }
    }
    // exposed mechanics: knee and elbow pistons, hoses at the neck and waist, verniers on the calves
    const chrome = new THREE.MeshStandardMaterial({ color: 0xb8c0cc, roughness: 0.25, metalness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x24262c, roughness: 0.6, metalness: 0.5 });
    const hose = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.85, metalness: 0.1 });
    const anchor = (p: THREE.Object3D, x: number, y: number, z: number) => { const o = new THREE.Object3D(); o.position.set(x, y, z); p.add(o); return o; };
    const cylY = (r: number, mat: THREE.Material) => { const g = new THREE.CylinderGeometry(r, r, 1, 6); g.translate(0, 0.5, 0); const m = new THREE.Mesh(g, mat); m.castShadow = false; return m; };
    const rod = (a: THREE.Object3D, b: THREE.Object3D, r: number, mat: THREE.Material, sleeve = 0) => {
      const g = new THREE.Group(); g.add(cylY(r, mat));
      if (sleeve) { const sl = cylY(r * 2, dark); sl.scale.y = sleeve; sl.userData.sleeve = true; g.add(sl); }
      this.root.add(g); this.rods.push({ a, b, m: g, sleeve });
    };
    const big = kind === 'boss' ? 1.25 : 1;
    for (const s of [-1, 1]) {
      const leg = s < 0 ? this.legL : this.legR, shin = s < 0 ? this.shinL : this.shinR, arm = s < 0 ? this.armL : this.armR, fore = s < 0 ? this.foreL : this.foreR;
      rod(anchor(leg, s * 0.06, -0.12, -0.2), anchor(shin, s * 0.04, -0.3, -0.2), 0.035 * big, chrome, 0.28);
      rod(anchor(arm, 0, -0.12, -0.16), anchor(fore, 0, -0.26, -0.15), 0.03 * big, chrome, 0.2);
      rod(anchor(this.torso, s * 0.14, 0.86, -0.12), anchor(this.head, s * 0.1, 0.06, -0.1), 0.035, hose);
      rod(anchor(this.torso, s * 0.2, 0.08, -0.22), anchor(this.hips, s * 0.24, -0.04, -0.2), 0.04, hose);
      const vn = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.14, 8), dark); vn.position.set(s * 0.12, -0.45, -0.24); vn.rotation.x = 0.5; shin.add(vn);
      const vf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 8, 1, true), glowMat(kind === 'kestrel' ? 0x6cc4ff : 0xff9a50, 0.85)); vf.geometry.translate(0, -0.25, 0); vf.position.y = -0.07; vf.scale.setScalar(0.001); vn.add(vf); this.verniers.push(vf);
    }
    this.updateRods();
  }
  private static tmpA = new THREE.Vector3(); private static tmpB = new THREE.Vector3(); private static inv = new THREE.Matrix4(); private static up = new THREE.Vector3(0, 1, 0);
  /** Stretch each piston and hose between its two anchors (in the root's own space). */
  private updateRods() {
    if (!this.rods.length) return;
    this.root.updateMatrixWorld(true);
    const inv = Mech.inv.copy(this.root.matrixWorld).invert(), A = Mech.tmpA, B = Mech.tmpB;
    for (const r of this.rods) {
      r.a.getWorldPosition(A).applyMatrix4(inv); r.b.getWorldPosition(B).applyMatrix4(inv);
      B.sub(A); const L = B.length() || 1e-3;
      r.m.position.copy(A); r.m.quaternion.setFromUnitVectors(Mech.up, B.divideScalar(L));
      r.m.children[0].scale.y = L;
      if (r.sleeve) r.m.children[1].scale.y = Math.min(L * 0.6, r.sleeve);
    }
  }
  /** Pose for this frame. speed in units/s, yawRel = aim relative to body facing, turn = body turn rate. */
  animate(dt: number, speed: number, boosting: boolean, yawRel: number, turn: number) {
    const walk = Math.min(1, speed / 6);
    this.boost += ((boosting && speed > 4 ? 1 : 0) - this.boost) * Math.min(1, dt * 8);
    const b = this.boost, w = walk * (1 - b);
    this.phase += dt * (3 + speed * 0.55) * (1 - b * 0.8);
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    // lean into the boost and bank into turns, like a skater
    this.lean += ((b * 0.42 + w * 0.08) - this.lean) * Math.min(1, dt * 6);
    this.bank += (Math.max(-0.62, Math.min(0.62, -turn * 0.17)) * b - this.bank) * Math.min(1, dt * 6);
    this.t += dt;
    // idle: after a moment standing still the frame relaxes and looks around
    this.still = speed < 0.6 && this.recoil <= 0 && this.slash <= 0 && !boosting ? this.still + dt : 0;
    this.idle += ((this.still > 1.5 ? 1 : 0) - this.idle) * Math.min(1, dt * 3);
    this.hips.rotation.set(this.lean, 0, this.bank + this.tilt);
    this.hips.position.y = 1.38 - b * 0.22 - Math.abs(c) * 0.06 * w;
    this.legL.rotation.x = s * 0.62 * w - b * 0.75; this.legR.rotation.x = -s * 0.62 * w - b * 0.5;
    this.shinL.rotation.x = Math.max(0, -c) * 0.9 * w + b * 1.05; this.shinR.rotation.x = Math.max(0, c) * 0.9 * w + b * 0.8;
    this.footL.rotation.x = -this.legL.rotation.x - this.shinL.rotation.x + this.lean; this.footR.rotation.x = -this.legR.rotation.x - this.shinR.rotation.x + this.lean;
    this.legL.rotation.z = -0.05 - b * 0.12; this.legR.rotation.z = 0.05 + b * 0.12;
    // landing crouch: knees take the weight, then stand back up
    if (this.crouch > 0) {
      this.crouch = Math.max(0, this.crouch - dt * 2.2); const c2 = Math.sin(Math.min(1, this.crouch) * Math.PI * 0.5);
      this.hips.position.y -= c2 * 0.5; this.legL.rotation.x -= c2 * 0.7; this.legR.rotation.x -= c2 * 0.55; this.shinL.rotation.x += c2 * 1.2; this.shinR.rotation.x += c2 * 1.0;
      this.footL.rotation.x = -this.legL.rotation.x - this.shinL.rotation.x + this.lean; this.footR.rotation.x = -this.legR.rotation.x - this.shinR.rotation.x + this.lean;
      this.lean += c2 * 0.05;
    }
    // airborne: knees tuck up under the frame
    if (this.air > 0.01) {
      const a = this.air; this.legL.rotation.x -= a * 0.55; this.legR.rotation.x -= a * 0.3; this.shinL.rotation.x += a * 0.9; this.shinR.rotation.x += a * 0.6;
      this.footL.rotation.x = -this.legL.rotation.x - this.shinL.rotation.x + this.lean * 0.5; this.footR.rotation.x = -this.legR.rotation.x - this.shinR.rotation.x + this.lean * 0.5;
    }
    // torso aims; the right arm holds the rifle out
    const yr = Math.max(-1.7, Math.min(1.7, yawRel));
    this.torso.rotation.y = yr; this.torso.rotation.x = -this.lean * 0.6;
    const id = this.idle, scan = Math.sin(this.t * 0.8) * 0.55 + Math.sin(this.t * 2.3) * 0.08;
    this.head.rotation.y = Math.max(-0.4, Math.min(0.4, yawRel - yr)) * (1 - id) + scan * id;
    this.head.rotation.x = id * 0.12;
    this.recoil = Math.max(0, this.recoil - dt * 9);
    const kick = this.kind === 'kestrel' ? 1.6 : 1;
    this.armR.rotation.set(-1.45 + this.recoil * 0.25 * kick + id * 1.0, 0, 0.12 + id * 0.08); this.foreR.rotation.set(-0.12 - this.recoil * 0.3 * kick - id * 0.35, 0, 0);
    if (this.kind === 'kestrel') { this.torso.rotation.x += this.recoil * 0.06; this.hips.position.y -= id * 0.05; }
    // visor blink and vent steam while idle (game.ts reads puff)
    if (id > 0.5) {
      this.blinkT -= dt; if (this.blinkT <= 0) this.blinkT = 2.5 + Math.random() * 3;
      this.ventT -= dt; if (this.ventT <= 0) { this.ventT = 3 + Math.random() * 3; this.puff = true; }
    }
    if (!this.dead) { const on = !(id > 0.5 && this.blinkT < 0.12); for (const e of this.eyes) if (!/_scope/.test(e.name)) e.visible = on; }
    // backpack wings: spread at rest, folded up and back when boosting
    for (let i = 0; i < this.wings.length; i++) { const sd = i ? 1 : -1, w2 = this.wings[i]; w2.rotation.z = sd * (0.55 + b * 0.6); w2.rotation.y = sd * (0.4 + b * 0.5); }
    // left arm: swings with the walk, or the saber cut
    if (this.slash > 0) {
      this.slash = Math.max(0, this.slash - dt);
      const k = 1 - this.slash / 0.32; // 0..1 over the swing
      const a = -2.2 + k * 3.4;
      this.armL.rotation.set(-1.2, this.slashDir * a, this.slashDir * -0.5);
      this.foreL.rotation.set(-0.5, 0, 0);
      this.torso.rotation.y = yr + this.slashDir * (k - 0.5) * 0.9;
      this.blade.visible = true;
    } else {
      this.armL.rotation.set(s * 0.4 * w - b * 0.5, 0, -0.18 - b * 0.25); this.foreL.rotation.set(-0.3 - b * 0.4, 0, 0);
      this.blade.visible = false;
    }
    // living thrusters: a low shimmer at rest, full flame on boost, a big flare on the dash
    this.flare = Math.max(0, this.flare - dt * 4);
    const pilot = this.kind === 'kestrel' && !this.dead ? 0.16 + Math.random() * 0.06 : 0;
    const fl = Math.max(pilot, b > 0.05 ? b * (0.85 + Math.random() * 0.35) : 0) + this.flare * 1.1;
    for (const f of this.flames) f.scale.set(0.7 + fl * 0.5, fl * 1.3 + 0.001, 0.7 + fl * 0.5);
    { const v = this.dead ? 0 : Math.max(b * (0.6 + Math.random() * 0.4), this.flare * 0.9, this.crouch > 0 ? 0.5 : 0); for (let i = 0; i < this.verniers.length; i++) { const e = Math.max(v, this.vern[i % 2] * (0.85 + Math.random() * 0.3)); this.verniers[i].scale.set(1 + e * 0.4, e + 0.001, 1 + e * 0.4); } this.vern[0] = Math.max(0, this.vern[0] - dt * 5); this.vern[1] = Math.max(0, this.vern[1] - dt * 5); }
    this.updateRods();
    if (this.flash > 0) { this.flash -= dt; if (this.flash <= 0) this.setFlash(false); }
  }
  hit() { if (this.flash <= 0) this.setFlash(true); this.flash = 0.06; }
  /** A see-through copy of the frame for boost afterimages: same joints, one additive material. */
  ghost(): Ghost {
    const g = this.root.clone(true);
    const mat = new THREE.MeshBasicMaterial({ color: 0x5aa8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    g.traverse(o => { const me = o as THREE.Mesh; if (me.isMesh) me.material = mat; if ((o as THREE.Sprite).isSprite || o.userData.ink) o.visible = false; });
    const src: THREE.Object3D[] = [], dst: THREE.Object3D[] = [];
    this.root.traverse(o => src.push(o)); g.traverse(o => dst.push(o));
    g.visible = false;
    return { root: g, mat, src, dst, t: 0 };
  }
  private setFlash(on: boolean) { this.mat.emissive.setHex(on ? 0xc8c0b0 : 0); }
  /** A burnt-out pose for wrecks: knelt over and dark. */
  wreck() {
    this.dead = true;
    this.mat.color.setHex(0x2a2428); this.mat.emissive.setHex(0); this.mat.metalness = 0.1; this.mat.roughness = 0.9;
    for (const e of this.eyes) e.visible = false;
    for (const h of this.halos) h.visible = false;
    for (const f of this.flames) f.visible = false;
    this.blade.visible = false;
    this.hips.position.y = 0.7; this.hips.rotation.set(0.5, 0, (Math.random() - 0.5) * 0.6);
    this.legL.rotation.x = -1.4; this.shinL.rotation.x = 2.2; this.legR.rotation.x = -0.4; this.shinR.rotation.x = 1.6;
    this.armL.rotation.set(0.3, 0, -0.5); this.armR.rotation.set(-0.2, 0, 0.6); this.head.rotation.set(0.6, 0.4, 0);
    for (const f of this.verniers) f.scale.set(1, 0.001, 1);
    this.updateRods();
  }
}

export interface Ghost { root: THREE.Object3D; mat: THREE.MeshBasicMaterial; src: THREE.Object3D[]; dst: THREE.Object3D[]; t: number }
/** Copy the frame's current pose into a ghost and start its fade. */
export function stampGhost(g: Ghost, scale = 1) {
  for (let i = 0; i < g.src.length && i < g.dst.length; i++) { const a = g.src[i], b = g.dst[i]; b.position.copy(a.position); b.quaternion.copy(a.quaternion); b.scale.copy(a.scale); if (!(b as THREE.Sprite).isSprite) b.visible = a.visible; }
  g.root.scale.setScalar(scale); g.root.visible = true; g.t = 1;
}

/** A Directorate hover drone: a disc body on four rotor arms with glowing rotor rings. */
export class Drone {
  root = new THREE.Group(); body!: THREE.Group; rotors: THREE.Mesh[] = []; meshes: THREE.Mesh[] = []; flash = 0; eye!: THREE.Mesh; blades: THREE.Group[] = []; beam: THREE.Mesh | null = null;
  constructor(tint = 0x3c4a6a) {
    const m = unit('drone');
    if (m) {
      this.root.add(m); this.root.add(contact(1.8, 0.35)); this.body = m.getObjectByName('drone_body') as THREE.Group;
      this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5, color: tint === 0x3c4a6a ? 0xffffff : 0xa8c0ff });
      let eye: THREE.Mesh | null = null;
      m.traverse(o => { const me = o as THREE.Mesh; if (!me.isMesh) return; if (o.name === 'drone_eye') eye = me; else me.material = this.mat; this.meshes.push(me); });
      this.eye = eye!;
      for (const r of ['drone_rotorL', 'drone_rotorR']) {
        const at = m.getObjectByName(r)!; const ring = new THREE.Mesh(new THREE.CircleGeometry(0.28, 16), glowMat(0xff9040, 0.35)); ring.rotation.x = -Math.PI / 2; at.add(ring); this.rotors.push(ring);
        const blades = new THREE.Group(); at.add(blades); this.blades.push(blades);
        for (let k = 0; k < 2; k++) { const b = new THREE.Mesh(box(0.56, 0.015, 0.05), new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.5 })); b.rotation.y = k * Math.PI / 2; b.position.y = 0.03; blades.add(b); }
      }
      // red scanning beam: a thin cone from the eye down to the sand ahead, sweeping side to side
      const bg = new THREE.ConeGeometry(0.9, 2.6, 16, 1, true); bg.translate(0, -1.3, 0); bg.rotateX(-0.75);
      this.beam = new THREE.Mesh(bg, glowMat(0xff3020, 0.12)); this.beam.position.set(0, 0, 0.45); this.body.add(this.beam);
      return;
    }
    this.body = grp(this.root, 0, 2.2, 0);
    const shell = toon(tint), dark = toon(0x1c1e26);
    const add = (m: THREE.Mesh, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); this.body.add(m); this.meshes.push(m); return m; };
    add(part(cyl(0.42, 0.52, 0.26, 10), shell, 0.05));
    add(part(sph(0.26, 8), dark, 0.04), 0, 0.14, 0).scale.set(1, 0.6, 1);
    this.eye = add(new THREE.Mesh(box(0.22, 0.07, 0.06), toon(0xff5030, 0xff5030)), 0, 0, 0.5) as THREE.Mesh;
    add(part(box(0.12, 0.1, 0.34), dark, 0.03), 0, -0.14, 0.4); // gun
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2, x = Math.cos(a) * 0.72, z = Math.sin(a) * 0.72;
      const arm = add(part(box(0.62, 0.06, 0.1), dark, 0.03), x * 0.55, 0, z * 0.55); arm.rotation.y = -a;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 14), glowMat(0xff9040, 0.75)); ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.06, z); this.body.add(ring); this.rotors.push(ring);
    }
    this.mat = bakeRig(this.root, new Set<THREE.Object3D>([this.eye, ...this.rotors]));
  }
  mat!: THREE.MeshStandardMaterial;
  animate(dt: number, t: number, vx: number, vz: number, yaw: number) {
    this.body.position.y = 2.2 + Math.sin(t * 3.1) * 0.12;
    // tilt into the direction of travel
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const fwd = vx * s + vz * c, side = vx * c - vz * s;
    this.body.rotation.x = fwd * 0.03; this.body.rotation.z = -side * 0.03;
    for (const r of this.rotors) (r.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.random() * 0.4;
    for (let i = 0; i < this.blades.length; i++) this.blades[i].rotation.y += dt * (i ? -38 : 38);
    if (this.beam) { this.beam.rotation.y = Math.sin(t * 1.7) * 0.6; (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.09 + Math.sin(t * 9) * 0.03; }
    if (this.flash > 0) { this.flash -= dt; if (this.flash <= 0) this.mat.emissive.setHex(0); }
  }
  hit() { this.mat.emissive.setHex(0xc8c0b0); this.flash = 0.06; }
}

/** A tracked artillery crawler: low hull, turret and a long gun that lobs shells. */
export class Crawler {
  root = new THREE.Group(); turret!: THREE.Group; barrel!: THREE.Group; meshes: THREE.Mesh[] = []; flash = 0; treads: THREE.Mesh[] = []; recoil = 0; barrelZ = 0;
  constructor() {
    const m = unit('crawler');
    if (m) {
      this.root.add(m); this.root.add(contact(4.2, 0.6)); this.turret = m.getObjectByName('crawler_turret') as THREE.Group; this.barrel = m.getObjectByName('crawler_barrel') as THREE.Group; this.barrelZ = this.barrel.position.z;
      this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 });
      m.traverse(o => { const me = o as THREE.Mesh; if (me.isMesh) { me.material = this.mat; this.meshes.push(me); } });
      return;
    }
    const hullM = toon(0x6a6448), dark = toon(0x24221c), trimM = toon(0xb04030);
    const add = (p: THREE.Object3D, m: THREE.Mesh, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); p.add(m); this.meshes.push(m); return m; };
    add(this.root, part(tbox(2.0, 0.7, 2.8, 0.82), hullM, 0.07), 0, 0.75, 0);
    for (const s of [-1, 1]) { const t = add(this.root, part(box(0.5, 0.6, 3.0), dark, 0.06), s * 1.1, 0.35, 0); this.treads.push(t); }
    this.turret = grp(this.root, 0, 1.25, -0.2);
    add(this.turret, part(tbox(1.3, 0.45, 1.4, 0.75), hullM, 0.06), 0, 0.1, 0);
    add(this.turret, part(box(0.5, 0.12, 0.2), trimM, 0.03), 0, 0.2, 0.62);
    this.barrel = grp(this.turret, 0, 0.18, 0.5);
    add(this.barrel, part(cyl(0.11, 0.14, 2.2, 8), dark, 0.05), 0, 0, 1.1).rotation.x = Math.PI / 2;
    this.mat = bakeRig(this.root, new Set());
  }
  mat!: THREE.MeshStandardMaterial;
  animate(dt: number) { if (this.flash > 0) { this.flash -= dt; if (this.flash <= 0) this.mat.emissive.setHex(0); } this.recoil = Math.max(0, this.recoil - dt * 2.5); this.barrel.position.z = this.barrelZ - Math.sin(Math.min(1, this.recoil) * Math.PI * 0.5) * 0.6; }
  hit() { this.mat.emissive.setHex(0xc8c0b0); this.flash = 0.06; }
  burnt() { this.mat.color.setHex(0x2a2428); }
}

// ------------------------------------------------------------------ 0.9.0: the OVA look
/** Ink outlines on (High picture) or off (Low); the outline width in pixels and the screen height. */
export const OVA = { ink: true, width: { value: 1.7 }, res: { value: new THREE.Vector2(1280, 720) } };
const outlineMat = new THREE.ShaderMaterial({
  uniforms: { uW: OVA.width, uRes: OVA.res }, side: THREE.BackSide,
  vertexShader: `attribute vec3 aOut; uniform float uW; uniform vec2 uRes;
    void main() { vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      vec3 n = normalize(normalMatrix * aOut); vec2 d = (projectionMatrix * vec4(n, 0.0)).xy; float l = length(d);
      if (l > 1e-5) c.xy += d / l * uW * c.w / uRes * 2.0; c.z += 0.0004 * c.w; gl_Position = c; }`,
  fragmentShader: 'void main() { gl_FragColor = vec4(0.012, 0.012, 0.02, 1.0); }',
});
/** Smoothed normals (averaged over vertices at the same place) so the inflated hull has no cracks at hard edges. */
function outNormals(g: THREE.BufferGeometry) {
  if (g.getAttribute('aOut')) return;
  const pos = g.getAttribute('position') as THREE.BufferAttribute, nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const acc = new Map<string, THREE.Vector3>(), key = (i: number) => `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
  for (let i = 0; i < pos.count; i++) { const k = key(i); const v = acc.get(k) || new THREE.Vector3(); v.x += nor.getX(i); v.y += nor.getY(i); v.z += nor.getZ(i); acc.set(k, v); }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const v = acc.get(key(i))!.clone().normalize(); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
  g.setAttribute('aOut', new THREE.BufferAttribute(out, 3));
}
/**
 * Hard cel shading on the frame material: light falls into three flat bands with a crisp terminator,
 * the metal shine becomes one painted highlight, inked panel lines (the darkest vertex colour) stay ink,
 * and the cool/warm rim is kept.
 */
export function celFrame(m: THREE.MeshStandardMaterial, rimHex: number, k = 1.1) {
  const rc = new THREE.Color(rimHex).multiplyScalar(k);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = { value: rc };
    sh.fragmentShader = 'uniform vec3 uRim;\n' + sh.fragmentShader
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float fr = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.6); totalEmissiveRadiance += uRim * smoothstep(0.32, 0.4, fr) * 0.7; }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          vec3 dd = reflectedLight.directDiffuse; float dc = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
          float l = max(max(dd.r, dd.g), dd.b) / max(dc, 0.02);
          vec3 hue = diffuseColor.rgb * mix(vec3(0.8, 0.85, 0.96), dd / max(l * dc, 1e-4) * 0.9, step(0.02, l));
          float n = l / 0.62;
          float band = mix(0.44, 0.68, smoothstep(0.05, 0.08, n)); band = mix(band, max(1.0, n * 0.9), smoothstep(0.3, 0.34, n));
          reflectedLight.directDiffuse = hue * band * 0.85;
          vec3 ds = reflectedLight.directSpecular; float sp = max(max(ds.r, ds.g), ds.b);
          reflectedLight.directSpecular = vec3(0.85, 0.88, 0.95) * smoothstep(0.26, 0.3, sp) * 0.9;
          reflectedLight.indirectSpecular *= 0.4;
          #ifdef USE_COLOR
          float ink = 1.0 - smoothstep(0.006, 0.009, max(max(vColor.r, vColor.g), vColor.b));
          reflectedLight.directDiffuse *= 1.0 - ink; reflectedLight.directSpecular *= 1.0 - ink; reflectedLight.indirectSpecular *= 1.0 - ink; reflectedLight.indirectDiffuse *= 1.0 - ink * 0.8;
          #endif
        }`);
  };
  m.customProgramCacheKey = () => 'cel' + rimHex;
}
/** Heroic OVA proportions, once per shared geometry: narrow waist, broad chest, big shoulders, thick shins. */
function proportion(o: THREE.Object3D, sx: number, sy: number, sz: number) {
  const m = o as THREE.Mesh; if (!m.isMesh || m.geometry.userData.ova) return;
  m.geometry.scale(sx, sy, sz); m.geometry.userData.ova = true; m.geometry.computeBoundingSphere();
}
