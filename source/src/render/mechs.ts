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

export type MechKind = 'kestrel' | 'graul' | 'elite' | 'boss' | 'bastion' | 'swift';
/** 0.21: the three player classes share the hero look (cel highlights, long jets, glint, stance). */
export const isHero = (k: MechKind) => k === 'kestrel' || k === 'bastion' || k === 'swift';
export interface Palette { main: number; second: number; trim: number; joint: number; eye: number }
const PAL: Record<MechKind, Palette> = {
  // the player's AV-7 KESTREL: off-white and slate, burnt-orange trim, green visor slits
  bastion: { main: 0x8c9278, second: 0x4a4e46, trim: 0xe8b830, joint: 0x23252a, eye: 0xffc040 },
  swift: { main: 0xd6d9dc, second: 0x342c4e, trim: 0x38c8b0, joint: 0x1e1c26, eye: 0xff5a9a },
  kestrel: { main: 0xdcd8cc, second: 0x56606e, trim: 0xd8682a, joint: 0x22252c, eye: 0x7dff9a },
  // Directorate GRAUL line frames: rust red and olive with an amber goggle visor
  graul: { main: 0xa04a34, second: 0x5a5a40, trim: 0xd8b060, joint: 0x26241e, eye: 0xffa040 },
  elite: { main: 0x6a1e2a, second: 0x2c2a30, trim: 0xf0c040, joint: 0x1a1618, eye: 0xff4060 },
  boss: { main: 0x3c2e52, second: 0x1e1a26, trim: 0xe8b848, joint: 0x141018, eye: 0xff3050 },
};

/** 0.24.0: clean thruster jets like Philip's CodePhantom clip: a smooth tapered cone, hottest and widest at the nozzle,
 * fading to nothing at the tip, soft at the edges. Additive, no particles. t = 0 at the nozzle, 1 at the tip (uv.y). */
function jetMat(col: number, hot: number, power: number, fall: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(col) }, uHot: { value: new THREE.Color(hot) }, uK: { value: 1 }, uP: { value: power }, uF: { value: fall } },
    vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV;
      void main() { vT = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol; uniform vec3 uHot; uniform float uK; uniform float uP; uniform float uF; varying float vT; varying vec3 vN; varying vec3 vV;
      void main() {
        float along = pow(clamp(1.0 - vT, 0.0, 1.0), uF);           // bright at the nozzle, gone at the tip
        float edge = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 1.4); // soft rim, solid middle
        float a = along * edge * uP * uK;
        vec3 c = mix(uCol, uHot, clamp(along * along * 1.2, 0.0, 1.0));
        gl_FragColor = vec4(c * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
}
/** A jet of three nested cones along +Y from the nozzle: a wide faint sheath, the blue body, a short white-hot core. */
function jetCones(len: number, r: number, col: number) {
  const mk = (rr: number, ll: number, m: THREE.Material) => { const g = new THREE.ConeGeometry(rr, ll, 18, 6, true); g.translate(0, ll / 2, 0); const o = new THREE.Mesh(g, m); o.raycast = () => {}; o.frustumCulled = false; return o; };
  return [mk(r * 1.55, len * 0.8, jetMat(0x2a6cff, 0x5aa8ff, 0.35, 1.6)), mk(r, len, jetMat(col, 0xbfeaff, 0.95, 1.25)), mk(r * 0.42, len * 0.45, jetMat(0xbfeaff, 0xffffff, 1.0, 1.0))];
}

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
  /** Moving armour: shoulder pads, skirt plates, heat vents, the cockpit hatch (each its own hinge in the model). */
  pads: THREE.Object3D[] = []; skirts: (THREE.Object3D | null)[] = []; vents: THREE.Object3D[] = []; hatch: THREE.Object3D | null = null;
  heat = 0; hatchOpen = 0; private hatchK = 0; private padSw = [0, 0]; private padV = [0, 0]; private skL = 0; private ventK = 0;
  /** Eyes: the Kestrel's visor glint, the Sable mono-eye's resting place. */
  private glintS: THREE.Sprite | null = null; private glintT = 0; private glintNext = 3; private monoX = 0; private yawPrev = 0; private eyeV = 0;
  private killCv: HTMLCanvasElement | null = null; private killTex: THREE.CanvasTexture | null = null; private killN = -1;
  // hero extras: backpack wings, idle life (head scan, rifle down, visor blink, vent steam), dash flare
  /** 0.12 power-up weapons: the mount (rail cannon / bazooka on the shoulder, harpoon on the left forearm). */
  sub: THREE.Object3D | null = null; subArm: THREE.Object3D | null = null; subMz: THREE.Object3D | null = null; anchor: THREE.Object3D | null = null;
  subReady = 0; subKick = 0; aimL = 0; private subK = 0; private subStow = 0; private aimLK = 0;
  /** Standing hip height (0.16: the Kestrel's longer legs put its hips higher than the Sable frames'). */
  hipY = 1.38;
  /** 0.22.1: hip jets that fan out sideways (the clip's waist thrusters), the ground glow under them, and the rifle carry. */
  hipJets: THREE.Mesh[] = []; hipNoz: THREE.Object3D[] = []; cleanJets = false; private jetT = Math.random() * 10; groundGlow: THREE.Mesh | null = null; aimHold = false; ready = 0; readyK = 1; hipFl = 0;
  wings: THREE.Object3D[] = []; still = 0; idle = 0; blinkT = 2.5; ventT = 3; puff = false; flare = 0; t = 0; crouch = 0;
  constructor(public kind: MechKind, scale = 1) {
    if (this.fromModel(kind, scale)) return;
    const P = PAL[kind];
    const main = toon(P.main), second = toon(P.second), trim = toon(P.trim), joint = toon(P.joint), eye = toon(P.eye, P.eye);
    const add = <T extends THREE.Object3D>(p: THREE.Object3D, m: T, x = 0, y = 0, z = 0): T => { m.position.set(x, y, z); p.add(m); if ((m as any).isMesh) this.meshes.push(m as any); return m; };
    const heavy = !isHero(kind);
    const R = this.root;
    this.hips = grp(R, 0, 1.38, 0);
    add(this.hips, part(tbox(0.62, 0.3, 0.42, 1.15), second));
    add(this.hips, part(tbox(0.26, 0.34, 0.12, 0.7), main), 0, -0.12, 0.22); // front skirt
    for (const s of [-1, 1]) { const sk = add(this.hips, part(tbox(0.22, 0.42, 0.36, 0.8), main), s * 0.38, -0.12, 0); sk.rotation.z = s * 0.18; }
    this.torso = grp(this.hips, 0, 0.18, 0);
    add(this.torso, part(tbox(0.46, 0.32, 0.36, 1.3), joint), 0, 0.12, 0); // waist
    const chest = add(this.torso, part(tbox(heavy ? 1.02 : 0.92, 0.56, heavy ? 0.66 : 0.58, 0.82, 0.9), main), 0, 0.55, 0);
    add(chest, part(box(0.56, 0.16, 0.08), trim), 0, 0.02, heavy ? 0.33 : 0.29); // chest band
    if (isHero(kind)) { for (const s of [-1, 1]) add(chest, part(box(0.16, 0.12, 0.1), second), s * 0.28, 0.1, 0.27); } // intakes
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
    if (isHero(kind)) {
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
      if (isHero(kind)) { const sh = add(arm, part(tbox(0.42, 0.34, 0.46, 0.75), main), s * 0.08, 0.1, 0); add(sh, part(box(0.44, 0.06, 0.2), trim, 0.03), 0, -0.1, 0.2); }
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
    const rcol = isHero(kind) ? second : joint;
    add(rifle, part(box(0.14, 0.2, 1.1), rcol), 0, 0.02, 0.3);
    add(rifle, part(box(0.1, 0.24, 0.14), joint), 0, -0.16, 0.05);
    add(rifle, part(cyl(0.045, 0.045, 0.5, 6), joint, 0.03), 0, 0.04, 1.05).rotation.x = Math.PI / 2;
    add(rifle, part(box(0.06, 0.08, 0.3), trim, 0.02), 0, 0.15, 0.25);
    this.muzzle.position.set(0, 0.04, 1.32); rifle.add(this.muzzle);
    // saber hilt in the left hand, the beam blade appears only when swung
    const hilt = grp(this.foreL, 0, -0.56, 0.02); hilt.rotation.x = Math.PI / 2;
    add(hilt, part(cyl(0.05, 0.05, 0.3, 6), joint, 0.02)).rotation.x = Math.PI / 2;
    const bladeCol = isHero(kind) ? 0xb8f4ff : 0xff7090;
    this.blade = new THREE.Mesh(cyl(0.06, 0.09, 1.9, 8), glowMat(bladeCol, 0.95));
    this.blade.geometry.rotateX(Math.PI / 2); this.blade.geometry.translate(0, 0, 1.1);
    const core = new THREE.Mesh(cyl(0.025, 0.04, 1.8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    core.geometry.rotateX(Math.PI / 2); core.geometry.translate(0, 0, 1.08); this.blade.add(core);
    this.blade.visible = false; hilt.add(this.blade);
    this.bladeTip.position.set(0, 0, 2.0); hilt.add(this.bladeTip);
    // shoulder missile pod
    const podG = grp(this.torso, isHero(kind) ? -0.62 : 0.66, 1.05, -0.18);
    add(podG, part(box(0.36, 0.3, 0.5), isHero(kind) ? second : main));
    for (let i = 0; i < 4; i++) add(podG, new THREE.Mesh(cyl(0.045, 0.045, 0.04, 6), toon(0x111111)), -0.08 + (i % 2) * 0.16, 0.16, -0.08 + Math.floor(i / 2) * 0.16);
    this.pod.position.set(0, 0.2, 0); podG.add(this.pod);
    // legs
    const leg = (s: number) => {
      const th = grp(this.hips, s * 0.26, -0.12, 0);
      add(th, part(tbox(0.26, 0.56, 0.3, 1.15), joint), 0, -0.28, 0);
      const sh = grp(th, 0, -0.6, 0);
      add(sh, part(tbox(0.34, 0.66, 0.42, 1.2, 1.1), main), 0, -0.3, 0.02);
      add(sh, part(box(0.24, 0.2, 0.1), isHero(kind) ? trim : second, 0.03), 0, -0.12, 0.24); // knee plate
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
    this.hipY = this.hips.position.y;
    this.armL = n('armL'); this.armR = n('armR'); this.foreL = n('foreL'); this.foreR = n('foreR');
    this.legL = n('legL'); this.legR = n('legR'); this.shinL = n('shinL'); this.shinR = n('shinR'); this.footL = n('footL'); this.footR = n('footR');
    this.muzzle = n('muzzle'); this.pod = n('pod'); this.bladeTip = n('bladeTip');
    this.pads = ['padL', 'padR'].map(n).filter(Boolean); this.skirts = ['skirtL', 'skirtR', 'skirtF', 'skirtB'].map(j => n(j) ?? null);
    this.vents = ['ventL', 'ventR'].map(n).filter(Boolean); this.hatch = n('hatch') ?? null;
    // one material per frame (hit flash, burnt wrecks); glows keep their own
    const frame = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.2, emissive: new THREE.Color(0) });
    celFrame(frame, isHero(kind) ? 0xa8d0ff : 0xffa070, isHero(kind) ? 1.1 : 1.05);
    frame.userData.wear.scale.value = scale * (kind === 'boss' ? 1.1 : 1);
    // 0.17: the hero's paint is scratched like the title art's, and its shadows take a cool violet cel tone
    if (isHero(kind)) { frame.userData.wear.scr.value = 1.9; frame.userData.wear.shade.value.setRGB(0.9, 0.84, 0.97); }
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
      halo.scale.setScalar(kind === 'boss' ? 0.9 : isHero(kind) ? 0.42 : 0.6); e.add(halo); this.halos.push(halo);
    }
    // thruster flames out of the backpack nozzles (pointing back and down)
    const dir = new THREE.Vector3(0, -0.35, -0.94).normalize();
    for (const side of ['nozL', 'nozR']) {
      const noz = n(side); if (!noz) continue;
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.1, 10, 1, true), glowMat(isHero(kind) ? 0x6cc4ff : 0xff9a50, 0.9));
      fl.geometry.translate(0, -0.55, 0); fl.geometry.rotateX(Math.PI);
      fl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); fl.position.copy(dir).multiplyScalar(0.12); fl.scale.setScalar(0.001);
      noz.add(fl); this.flames.push(fl);
      if (isHero(kind)) { // 0.18: a white-hot core and a soft outer sheath ride inside the long jet
        const core = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.8, 8, 1, true), glowMat(0xeaf8ff, 1)); core.geometry.translate(0, -0.4, 0); core.geometry.rotateX(Math.PI); fl.add(core);
        const sheath = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.25, 10, 1, true), glowMat(0x2f7cff, 0.32)); sheath.geometry.translate(0, -0.62, 0); sheath.geometry.rotateX(Math.PI); fl.add(sheath);
      }
    }
    const hilt = n('hilt');
    // 0.21.2: each frame's blade has its own colour and shape: Kestrel cyan beam, Bastion orange heat axe (short, wide), Swift magenta phase blade (long, thin)
    const hero = isHero(kind), bx = kind === 'bastion', sw = kind === 'swift';
    const bladeCol = bx ? 0xff7a2a : sw ? 0xff5ad8 : hero ? 0x6ae0ff : 0xff7090, sheathCol = bx ? 0xff3a10 : sw ? 0xb030ff : 0x2cb8ff, haloCol = bx ? 0xffa050 : sw ? 0xff9ae8 : 0x80d8ff;
    const BL = bx ? 1.7 : sw ? 2.6 : 2.2, BW = bx ? 1.9 : sw ? 0.75 : 1;
    this.blade = new THREE.Mesh(cyl(hero ? 0.09 * BW : 0.06, hero ? 0.13 * BW : 0.09, hero ? BL : 1.9, 8), glowMat(bladeCol, hero ? 1 : 0.95));
    this.blade.geometry.rotateX(Math.PI / 2); this.blade.geometry.translate(0, 0, hero ? BL * 0.57 : 1.1);
    const core = new THREE.Mesh(cyl(hero ? 0.06 * BW : 0.025, hero ? 0.085 * BW : 0.04, hero ? BL - 0.1 : 1.8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    core.geometry.rotateX(Math.PI / 2); core.geometry.translate(0, 0, hero ? BL * 0.555 : 1.08); this.blade.add(core);
    if (hero) { const sh = new THREE.Mesh(cyl(0.2 * BW, 0.26 * BW, BL + 0.15, 10), glowMat(sheathCol, bx ? 0.4 : 0.3)); sh.geometry.rotateX(Math.PI / 2); sh.geometry.translate(0, 0, BL * 0.57); this.blade.add(sh); } // 0.18: a soft cyan edge round the white-hot core
    if (hero) { const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: haloCol, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 })); h.scale.set(1.6 * BW, 1.6 * BW, 1); h.position.set(0, 0, BL * 0.55); this.blade.add(h); this.bladeTip.position.set(0, 0, BL + 0.15); }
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
    // hinged armour follows its parent's proportions (geometry and hinge position)
    const follow = (o: THREE.Object3D | null, f: [number, number, number]) => { if (!o) return; proportion(o, ...f); o.position.multiply(new THREE.Vector3(...f)); };
    for (const p of this.pads) follow(p, [1.16, 1.04, 1.12]);
    for (const sk of this.skirts) follow(sk, [0.84, 1, 0.94]);
    for (const v of this.vents) follow(v, [1.12, 1.02, 1.06]);
    follow(this.hatch, [1.12, 1.02, 1.06]);
    if (isHero(kind)) this.clipBuild(kind);
    this.decals(kind);
    if (isHero(kind)) {
      // visor glint: a four-point star that flashes across the eyes
      this.glintS = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex(), color: 0xe8fff0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
      this.glintS.position.set(0.05, 0.16, 0.24); this.glintS.scale.setScalar(0.001); this.head.add(this.glintS);
    } else if (this.eyes[0]) this.monoX = this.eyes[0].position.x;
    // ink outlines (an inflated back-facing hull with a fixed width in pixels)
    if (OVA.ink) {
      const list: THREE.Mesh[] = [];
      this.root.traverse(o => { const me = o as THREE.Mesh; if (me.isMesh && (me.material === frame || (Array.isArray(me.material) && me.material.includes(frame)))) list.push(me); });
      for (const me of list) { outNormals(me.geometry); const ol = new THREE.Mesh(me.geometry, outlineMat); ol.userData.ink = true; ol.castShadow = false; ol.raycast = () => {}; me.add(ol); }
    }
    // exposed mechanics: knee and elbow pistons, hoses at the neck and waist, verniers on the calves
    const chrome = new THREE.MeshStandardMaterial({ color: 0x9aa2ae, roughness: 0.45, metalness: 0.7 });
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
      const vf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 8, 1, true), glowMat(isHero(kind) ? 0x6cc4ff : 0xff9a50, 0.85)); vf.geometry.translate(0, -0.25, 0); vf.position.y = -0.07; vf.scale.setScalar(0.001); vn.add(vf); this.verniers.push(vf);
    }
    this.updateRods();
  }
  /** 0.22.1 (Philip: posture and jets closer to his mech clip): broad blocky shoulders, a head sunk between them,
   *  heavier legs and big flat feet, and twin hip jets that spray out sideways. Colours untouched. */
  private clipBuild(kind: MechKind) {
    // 0.24.0: the backpack jets become clean blades too (same direction as before, swapped to the jet cones)
    for (const f of this.flames) {
      f.geometry.computeBoundingBox(); const bb = f.geometry.boundingBox!, down = bb.max.y < -bb.min.y;
      for (const c of [...f.children]) f.remove(c);
      f.geometry = new THREE.BufferGeometry(); f.material = new THREE.MeshBasicMaterial({ visible: false });
      for (const c of jetCones(1, 0.13, 0x6cc4ff)) { if (down) c.rotation.x = Math.PI; f.add(c); }
    }
    this.cleanJets = true;
    for (const p of this.pads) { p.scale.multiplyScalar(1.32); p.position.x *= 1.1; p.position.y += 0.06; }
    for (const a of [this.armL, this.armR]) a.position.x *= 1.07;
    this.head.position.y -= 0.07; this.head.scale.setScalar(0.76);
    for (const l of [this.legL, this.legR]) l.scale.set(1.08, 1, 1.06);
    for (const sh of [this.shinL, this.shinR]) sh.scale.set(1.14, 1, 1.12);
    for (const f of [this.footL, this.footR]) f.scale.set(1.3, 1.12, 1.34);
    const col = 0x6cc4ff, house = new THREE.MeshStandardMaterial({ color: 0x2a2d34, roughness: 0.55, metalness: 0.6 });
    for (const sd of [-1, 1]) {
      const noz = new THREE.Group(); noz.position.set(sd * 0.46, -0.04, -0.2); this.hips.add(noz); this.hipNoz.push(noz);
      const dir = new THREE.Vector3(sd * 0.3, -0.42, -0.86).normalize(); // 0.24.0: back and down, alongside the backpack jets (CodePhantom clip)
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.22, 10, 1, true), house); bell.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir); bell.position.copy(dir).multiplyScalar(0.06); bell.castShadow = false; noz.add(bell);
      // 0.24.0: a clean tapered jet (no fan, no halo sprite)
      const fl = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ visible: false }));
      for (const c of jetCones(1, 0.17, col)) fl.add(c);
      fl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); fl.position.copy(dir).multiplyScalar(0.14); fl.scale.setScalar(0.001);
      noz.add(fl); this.hipJets.push(fl);
    }
    const g = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), new THREE.MeshBasicMaterial({ map: glow(), color: 0x3f9cff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    g.rotation.x = -Math.PI / 2; g.position.set(0, 0.06, -0.5); g.renderOrder = 2; g.raycast = () => {}; this.root.add(g); this.groundGlow = g;
    void kind;
  }
  /** Painted markings: decals on the armour (stencils, stripes, emblems, crests, kill marks). */
  private decals(kind: MechKind) {
    const T = [1.12, 1.02, 1.06];
    const put = (par: THREE.Object3D | null, tex: THREE.Texture, w: number, h: number, x: number, y: number, z: number, face: 'x-' | 'x+' | 'z-' | 'z+' | 'y+', f = [1, 1, 1]) => {
      if (!par) return;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.35, roughness: 0.55, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      m.position.set(x * f[0], y * f[1], z * f[2]);
      if (face === 'x-') m.rotation.y = -Math.PI / 2; else if (face === 'x+') m.rotation.y = Math.PI / 2; else if (face === 'z-') m.rotation.y = Math.PI; else if (face === 'y+') m.rotation.x = -Math.PI / 2;
      m.userData.decal = true; m.castShadow = false; m.raycast = () => {}; par.add(m); return m;
    };
    const wing = (nm: string) => this.wings.find(w => w.name.endsWith(nm)) ?? null;
    if (isHero(kind)) {
      put(this.pads[0] ?? null, decalTex('halcyon'), 0.34, 0.26, -0.29, -0.22, 0, 'x-', [1.16, 1.04, 1.12]);
      put(this.torso, decalTex('caution'), 0.56, 0.1, 0, 0.74, -0.6, 'z-', T);
      put(this.torso, decalTex(kind === 'bastion' ? 'stencil:AH-4  BASTION  12' : kind === 'swift' ? 'stencil:AL-9  SWIFT  03' : 'stencil:AV-7  KESTREL  07'), 0.52, 0.07, 0, 0.62, -0.6, 'z-', T);
      put(this.torso, decalTex('stencil:NO STEP'), 0.2, 0.05, 0.29, 0.44, 0.346, 'z+', T);
      // 0.18: small stencils on the thighs and forearm, like the title art's markings
      put(this.legL, decalTex(kind === 'bastion' ? 'stencil:AH-4' : kind === 'swift' ? 'stencil:AL-9' : 'stencil:AV-7'), 0.18, 0.05, -0.02, -0.42, 0.284, 'z+', [1, 1, 1]);
      put(this.legR, decalTex(kind === 'bastion' ? 'stencil:12' : kind === 'swift' ? 'stencil:03' : 'stencil:07'), 0.12, 0.06, 0.02, -0.42, 0.284, 'z+', [1, 1, 1]);
      put(this.foreL, decalTex('stencil:HALCYON'), 0.2, 0.045, 0, -0.42, 0.205, 'z+', [1, 1, 1]);
      const k = killTex(); this.killCv = k.image as HTMLCanvasElement; this.killTex = k; this.setKills(0);
      put(wing('wingL'), k, 0.26, 0.13, -0.3, 0.036, -0.11, 'y+');
      put(wing('wingR'), decalTex('chevron'), 0.16, 0.12, 0.3, 0.036, -0.11, 'y+');
    } else if (kind === 'boss') {
      put(this.torso, decalTex('sigil'), 0.28, 0.28, 0, -0.05, 0.452, 'z+', T);
    } else {
      put(this.torso, decalTex(kind === 'elite' ? 'ace' : 'crest'), 0.36, 0.24, 0, 1.095, -0.16, 'y+', T);
      put(this.torso, decalTex('crest'), 0.3, 0.3, 0, 0.64, -0.668, 'z-', T);
      const serial = 'stencil:SD-' + (10 + Math.floor(Math.random() * 89));
      for (const sh of [this.shinL, this.shinR]) put(sh, decalTex(serial), 0.22, 0.07, 0, -0.42, 0.257, 'z+', [1.14, 1, 1.12]);
    }
  }
  /** Kill marks on the Kestrel's wing: one tally per 5 kills (up to 30). */
  setKills(kills: number) {
    if (!this.killCv || !this.killTex) return;
    const n = Math.min(30, 3 + Math.floor(kills / 5)); if (n === this.killN) return; this.killN = n;
    const c = this.killCv.getContext('2d')!; c.clearRect(0, 0, 256, 128);
    c.fillStyle = '#1b1d22'; for (let i = 0; i < n; i++) { const g = Math.floor(i / 5), j = i % 5, x = 14 + g * 40 + j * 6, y = 20 + Math.floor(g / 6) * 60; if (j < 4) c.fillRect(x, y - (g >= 6 ? 0 : 0), 4, 36); else { c.save(); c.translate(x - 12, y + 30); c.rotate(-0.9); c.fillRect(0, 0, 4, 34); c.restore(); } }
    this.killTex.needsUpdate = true;
  }
  /** Visor glint now (lock-on, a fresh target). */
  glint() { if (this.glintS) this.glintT = 0.35; }
  /** Cockpit hatch: open (1) or shut (0); instant skips the swing. */
  setHatch(open: number, instant = false) { this.hatchOpen = open; if (instant) this.hatchK = open; }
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
    const heavy = isHero(this.kind);
    this.phase += dt * (heavy ? 2.6 + speed * 0.47 : 3 + speed * 0.55) * (1 - b * 0.8);
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    // lean into the boost and bank into turns, like a skater
    this.lean += ((b * 0.42 + w * 0.08) - this.lean) * Math.min(1, dt * 6);
    this.bank += (Math.max(-0.62, Math.min(0.62, -turn * 0.17)) * b - this.bank) * Math.min(1, dt * 6);
    this.t += dt;
    // idle: after a moment standing still the frame relaxes and looks around
    this.still = speed < 0.6 && this.recoil <= 0 && this.slash <= 0 && !boosting ? this.still + dt : 0;
    this.idle += ((this.still > 1.5 ? 1 : 0) - this.idle) * Math.min(1, dt * 3);
    this.hips.rotation.set(this.lean, 0, this.bank + this.tilt + (heavy ? s * 0.055 * w : 0));
    this.hips.position.y = this.hipY - b * (heavy ? 0.34 : 0.22) - (heavy ? Math.pow(Math.abs(s), 4) * 0.17 : Math.abs(c) * 0.06) * w;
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
    // 0.17: the Kestrel's OVA stance: knees bent, feet wide, leaning forward into the fight (eases off in a boost)
    if (isHero(this.kind) && !this.dead) {
      // 0.22.1: deeper still, like Philip's clip: a low wide crouch with the knees well bent
      const st = 1 - b * 0.6;
      this.hips.position.y -= 0.15 * st; this.hips.rotation.x += 0.13 * st;
      this.legL.rotation.x -= 0.52 * st; this.legR.rotation.x -= 0.42 * st; this.shinL.rotation.x += 0.92 * st; this.shinR.rotation.x += 0.78 * st;
      this.legL.rotation.z -= 0.17 * st + b * 0.1; this.legR.rotation.z += 0.17 * st + b * 0.1;
      // 0.18: the title-art lunge while skating: left leg far forward, right leg trailing with the knee near the sand
      if (b > 0.01 && this.air < 0.5) {
        this.legL.rotation.x -= b * 0.35; this.shinL.rotation.x += b * 0.15;
        this.legR.rotation.x += b * 1.05; this.shinR.rotation.x += b * 0.6;
        this.hips.position.y -= b * 0.14; this.hips.rotation.x += b * 0.12;
      }
      this.footL.rotation.x = -this.legL.rotation.x - this.shinL.rotation.x + this.hips.rotation.x; this.footR.rotation.x = -this.legR.rotation.x - this.shinR.rotation.x + this.hips.rotation.x;
      this.footL.rotation.z = 0.17 * st; this.footR.rotation.z = -0.17 * st;
      this.footL.rotation.y = -0.2 * st; this.footR.rotation.y = 0.2 * st; // toes turned out
    }
    // torso aims; the right arm holds the rifle out
    const yr = Math.max(-1.7, Math.min(1.7, yawRel));
    this.torso.rotation.y = yr; this.torso.rotation.x = -this.lean * 0.6;
    const id = this.idle, scan = Math.sin(this.t * 0.8) * 0.55 + Math.sin(this.t * 2.3) * 0.08;
    this.head.rotation.y = Math.max(-0.4, Math.min(0.4, yawRel - yr)) * (1 - id) + scan * id;
    this.head.rotation.x = id * 0.12;
    if (heavy && !this.dead) { this.torso.rotation.x += 0.22 * (1 - b * 0.4); this.head.rotation.x -= 0.3; } // hunched forward, visor still level
    this.recoil = Math.max(0, this.recoil - dt * 9);
    const kick = isHero(this.kind) ? 1.6 : 1;
    this.armR.rotation.set(-1.45 + this.recoil * 0.25 * kick + id * 1.0, 0, 0.12 + id * 0.08); this.foreR.rotation.set(-0.12 - this.recoil * 0.3 * kick - id * 0.35, 0, 0);
    if (heavy) {
      // 0.22.1: the rifle rides upright by the shoulder until there is something to shoot, then swings level at the target
      this.ready = Math.max(0, this.ready - dt); if (this.aimHold || this.recoil > 0.4) this.ready = 1.4;
      const want = this.ready > 0 || this.dead ? 1 : 0; this.readyK += (want - this.readyK) * Math.min(1, dt * 9); if (this.recoil > 0.4) this.readyK = 1;
      const r = this.readyK, q = 1 - r;
      this.armR.rotation.set((-1.45 + this.recoil * 0.25 * kick) * r + -0.5 * q, 0, 0.2 * r + 0.36 * q);
      this.foreR.rotation.set((-0.12 - this.recoil * 0.3 * kick) * r + -2.05 * q, 0, 0);
    }
    if (isHero(this.kind)) { this.torso.rotation.x += this.recoil * 0.06; this.hips.position.y -= id * 0.05; }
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
      if (isHero(this.kind)) { this.armL.rotation.set(s * 0.4 * w + b * 0.95, 0, -0.42 - b * 0.45); this.foreL.rotation.set(-0.3 - b * 0.25, 0, 0); } // 0.18: left arm swept back in the boost
      else { this.armL.rotation.set(s * 0.4 * w - b * 0.5, 0, -0.18 - b * 0.25); this.foreL.rotation.set(-0.3 - b * 0.4, 0, 0); }
      // harpoon: the left arm comes up level to shoot the anchor, then drops back
      this.aimL = Math.max(0, this.aimL - dt); this.aimLK += ((this.aimL > 0 ? 1 : 0) - this.aimLK) * Math.min(1, dt * 14);
      if (this.aimLK > 0.01) { const k = this.aimLK; this.armL.rotation.x += (-1.5 - this.armL.rotation.x) * k; this.armL.rotation.z += (0.12 - this.armL.rotation.z) * k; this.foreL.rotation.x += (-0.08 - this.foreL.rotation.x) * k; }
      this.blade.visible = false;
    }
    // living thrusters: a low shimmer at rest, full flame on boost, a big flare on the dash
    this.flare = Math.max(0, this.flare - dt * 4);
    const pilot = isHero(this.kind) && !this.dead ? 0.16 + Math.random() * 0.06 : 0;
    const fl = Math.max(pilot, b > 0.05 ? b * (0.85 + Math.random() * 0.35) : 0) + this.flare * 1.1;
    if (this.cleanJets) {
      // 0.24.0: steady jets (a gentle shimmer, no random jitter): a short blue pilot at rest, long blades on boost, a lunge on the dash
      this.jetT += dt; const sh = 1 + Math.sin(this.jetT * 41) * 0.035 + Math.sin(this.jetT * 23.7) * 0.025;
      const k = this.dead ? 0 : Math.min(1.6, (b > 0.05 ? b : 0) + this.flare * 0.9);
      const len = (0.32 + k * 2.6) * sh, wid = 0.85 + k * 0.35;
      for (const f of this.flames) f.scale.set(wid, this.dead ? 0.001 : len, wid);
      const hl = (0.26 + k * 1.9) * sh, hw = 0.85 + k * 0.3; this.hipFl = this.dead ? 0 : 0.2 + k;
      for (const f of this.hipJets) f.scale.set(hw, this.dead ? 0.001 : hl, hw);
      if (this.groundGlow) { const gy = this.root.position.y; (this.groundGlow.material as THREE.MeshBasicMaterial).opacity = this.dead ? 0 : Math.min(1, k) * 0.4 * Math.max(0, 1 - gy / 6); this.groundGlow.position.y = 0.06 - gy / (this.root.scale.y || 1); }
    } else { const hero = isHero(this.kind), len = hero ? 1.15 : 1.3, wid = hero ? 0.45 : 0.5; // 0.22.1: the hero's backpack jets are short now; the hip jets carry the boost
      for (const f of this.flames) f.scale.set(0.7 + fl * wid, fl * len + 0.001, 0.7 + fl * wid); }
    if (this.hipJets.length && !this.cleanJets) {
      const hf = this.dead ? 0 : Math.max(pilot * 1.3, b > 0.05 ? b * (0.9 + Math.random() * 0.5) : 0) + this.flare * 1.4; this.hipFl = hf;
      for (const f of this.hipJets) { const j = 0.85 + Math.random() * 0.3; f.scale.set((0.7 + hf * 1.0) * j, hf * 1.6 * (0.8 + Math.random() * 0.4) + 0.001, (0.7 + hf * 1.0) * j); }
      if (this.groundGlow) { const gy = this.root.position.y; (this.groundGlow.material as THREE.MeshBasicMaterial).opacity = Math.max(0, hf - 0.2) * 0.55 * Math.max(0, 1 - gy / 6); this.groundGlow.position.y = 0.06 - gy / (this.root.scale.y || 1); }
    }
    { const v = this.dead ? 0 : Math.max(b * (0.6 + Math.random() * 0.4), this.flare * 0.9, this.crouch > 0 ? 0.5 : 0); for (let i = 0; i < this.verniers.length; i++) { const e = Math.max(v, this.vern[i % 2] * (0.85 + Math.random() * 0.3)); this.verniers[i].scale.set(1 + e * 0.4, e + 0.001, 1 + e * 0.4); } this.vern[0] = Math.max(0, this.vern[0] - dt * 5); this.vern[1] = Math.max(0, this.vern[1] - dt * 5); }
    // ---- moving armour: shoulder pads lag and flare, skirts lift when skating or airborne, vents dump heat
    { const k = Math.min(1, dt * 10);
      for (let i = 0; i < this.pads.length; i++) {
        const sd = i ? 1 : -1, want = 0.05 * w * Math.abs(s) + 0.16 * b + 0.12 * this.air + Math.max(0, sd * this.bank) * 0.5;
        // a damped spring, kicked by the walk and by turns, so the pads swing with weight
        this.padV[i] += ((want - this.padSw[i]) * 90 - this.padV[i] * 9) * dt + (i ? 1 : -1) * turn * 0.02 * b;
        this.padSw[i] += this.padV[i] * dt;
        this.pads[i].rotation.set(-0.12 * b - this.recoil * 0.06 * (i ? 1 : 0), 0, sd * this.padSw[i]);
      }
      this.skL += ((b * 0.55 + this.air * 0.45 + Math.min(0.3, speed * 0.01)) - this.skL) * k;
      const [sL, sR, sF, sB] = this.skirts;
      if (sL) sL.rotation.z = -(this.skL * 0.8 + Math.max(0, -this.legL.rotation.z - 0.05) * 0.5 + Math.max(0, -this.bank) * 0.6);
      if (sR) sR.rotation.z = this.skL * 0.8 + Math.max(0, this.bank) * 0.6;
      if (sF) sF.rotation.x = -(this.skL * 0.9 + Math.max(0, -Math.min(this.legL.rotation.x, this.legR.rotation.x)) * 0.7 + this.crouch * 0.3);
      if (sB) sB.rotation.x = this.skL * 0.7 + Math.max(0, Math.max(this.legL.rotation.x, this.legR.rotation.x)) * 0.4;
      if (!isHero(this.kind) && this.recoil > 0.95) this.heat = Math.min(1, this.heat + 0.12);
      this.heat = Math.max(0, this.heat - dt * (isHero(this.kind) ? 0.3 : 0.25));
      this.ventK += ((this.heat > 0.2 && !this.dead ? 1 : 0) - this.ventK) * Math.min(1, dt * 8);
      for (const v of this.vents) v.rotation.x = isHero(this.kind) ? -this.ventK * 1.15 : this.ventK * 0.9;
      if (isHero(this.kind) && this.heat > 0.3 && Math.random() < dt * 5) this.puff = true;
      this.hatchK += (this.hatchOpen - this.hatchK) * Math.min(1, dt * 7);
      if (this.hatch) this.hatch.rotation.x = -1.25 * this.hatchK * this.hatchK * (3 - 2 * this.hatchK);
    }
    // ---- eyes: the Kestrel's visor glint; a Sable mono-eye runs along its slot to the target and flares when it fires
    if (this.glintS) {
      this.glintNext -= dt; if (this.glintNext <= 0 && !this.dead) { this.glintNext = 5 + Math.random() * 5; this.glintT = 0.35; }
      if (this.glintT > 0) { this.glintT = Math.max(0, this.glintT - dt); const u = 1 - this.glintT / 0.35, a = Math.sin(u * Math.PI);
        this.glintS.position.x = 0.09 - u * 0.18; this.glintS.scale.setScalar(0.05 + a * 0.6); (this.glintS.material as THREE.SpriteMaterial).opacity = a; (this.glintS.material as THREE.SpriteMaterial).rotation = u * 0.6; }
      else this.glintS.scale.setScalar(0.001);
    } else if (this.eyes[0] && !this.dead) {
      const av = (yawRel - this.yawPrev) / Math.max(dt, 1e-3); this.yawPrev = yawRel; this.eyeV += (av - this.eyeV) * Math.min(1, dt * 6);
      const e = this.eyes[0], look = Math.max(-0.13, Math.min(0.13, this.eyeV * 0.12 + (yawRel - yr) * 0.25 + Math.sin(this.t * 1.1 + this.monoX * 9) * 0.07 * (1 - Math.min(1, Math.abs(this.eyeV) * 2))));
      e.position.x += (this.monoX + look - e.position.x) * Math.min(1, dt * 12);
      const fl = 1 + this.recoil * 0.9; e.scale.set(fl, fl, 1);
      for (const h of this.halos) h.material.opacity = 0.85 + this.recoil * 0.15;
    }
    // power-up weapon: the barrel swings from stowed to level when readied; a kick on each shot
    this.subK += (this.subReady - this.subK) * Math.min(1, dt * 11); this.subKick = Math.max(0, this.subKick - dt * 5);
    if (this.subArm) { this.subArm.rotation.x = this.subStow * (1 - this.subK) - this.torso.rotation.x * this.subK - this.subKick * 0.35; this.subArm.position.z = -this.subKick * 0.25; }
    this.updateRods();
    if (this.flash > 0) { this.flash -= dt; if (this.flash <= 0) this.setFlash(false); }
    { const wu = this.mat?.userData.wear; if (wu) wu.base.value = this.root.position.y; }
  }
  hit() { if (this.flash <= 0) this.setFlash(true); this.flash = 0.06; }
  /** Fit (or take off) a power-up weapon. Bits fly free, so they have no mount here (the game docks them on the pack). */
  setSub(kind: string | null) {
    if (this.sub) { this.sub.parent?.remove(this.sub); this.sub = this.subArm = this.subMz = this.anchor = null; }
    this.subK = 0;
    if (!kind || kind === 'bits') return;
    const name = kind === 'rail' ? 'wpn_rail' : kind === 'harpoon' ? 'wpn_harpoon' : 'wpn_bazooka';
    const o = weaponModel(name, this.mat); if (!o) return;
    if (kind === 'harpoon') { o.position.set(-0.2, -0.18, 0.02); this.foreL.add(o); this.anchor = o.getObjectByName('wpn_anchor') ?? null; }
    else {
      if (kind === 'rail') o.position.set(0.64, 1.08, -0.2); else o.position.set(0.34, 0.95, -0.84);
      this.torso.add(o);
      this.subArm = o.getObjectByName(kind === 'rail' ? 'wpn_railArm' : 'wpn_bazArm') ?? null;
      this.subMz = o.getObjectByName(kind === 'rail' ? 'wpn_railMz' : 'wpn_bazMz') ?? null;
      this.subStow = kind === 'rail' ? -2.85 : 1.35;   // rail folds back over the shoulder; the bazooka hangs muzzle-down on the back
      if (this.subArm) this.subArm.rotation.x = this.subStow;
    }
    this.sub = o;
  }
  /** A see-through copy of the frame for boost afterimages: same joints, one additive material. */
  ghost(): Ghost {
    const g = this.root.clone(true);
    const mat = new THREE.MeshBasicMaterial({ color: 0x5aa8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    g.traverse(o => { const me = o as THREE.Mesh; if (me.isMesh) me.material = mat; if ((o as THREE.Sprite).isSprite || o.userData.ink || o.userData.decal) o.visible = false; });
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
export const outlineMat = new THREE.ShaderMaterial({
  uniforms: { uW: OVA.width, uRes: OVA.res }, side: THREE.BackSide,
  vertexShader: `attribute vec3 aOut; uniform float uW; uniform vec2 uRes;
    void main() { vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      vec3 n = normalize(normalMatrix * aOut); vec2 d = (projectionMatrix * vec4(n, 0.0)).xy; float l = length(d);
      if (l > 1e-5) c.xy += d / l * uW * c.w / uRes * 2.0; c.z += 0.0004 * c.w; gl_Position = c; }`,
  fragmentShader: 'void main() { gl_FragColor = vec4(0.012, 0.012, 0.02, 1.0); }',
});
/** Smoothed normals (averaged over vertices at the same place) so the inflated hull has no cracks at hard edges. */
export function outNormals(g: THREE.BufferGeometry) {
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
  const wear = { base: { value: 0 }, scale: { value: 1 }, scr: { value: 1 }, shade: { value: new THREE.Color(1, 1, 1) } }; m.userData.wear = wear;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = { value: rc }; sh.uniforms.uBase = wear.base; sh.uniforms.uScale = wear.scale; sh.uniforms.uScr = wear.scr; sh.uniforms.uShade = wear.shade;
    sh.vertexShader = 'varying vec3 vObj; varying float vWY;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vObj = position;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n vWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = 'uniform vec3 uRim; uniform vec3 uShade; uniform float uBase; uniform float uScale; uniform float uScr; varying vec3 vObj; varying float vWY;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef USE_COLOR
        {
          // battle wear: sand dust caked up the legs, and bright scratches through the paint here and there
          float pnt = smoothstep(0.012, 0.03, max(max(vColor.r, vColor.g), vColor.b));
          float hg = (vWY - uBase) / max(uScale, 0.1);
          float dust = (1.0 - smoothstep(0.05, 0.75, hg)) * (0.42 + 0.18 * sin(vObj.x * 31.0 + vObj.z * 19.0 + vObj.y * 7.0)) * pnt;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.21, 0.13), dust);
          vec3 q = floor(vObj * 6.0); float cell = fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float ln = abs(fract(dot(vObj, normalize(vec3(cell * 2.0 - 1.0, 0.6, 1.0 - cell))) * 8.0) - 0.5);
          float scr = step(0.86, cell) * (1.0 - smoothstep(0.03, 0.06, ln)) * pnt;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.52, 0.55), scr * 0.35 * uScr);
        }
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float fr = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.6); totalEmissiveRadiance += uRim * smoothstep(0.42, 0.46, fr) * 0.45; }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          vec3 dd = reflectedLight.directDiffuse; float dc = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
          float l = max(max(dd.r, dd.g), dd.b) / max(dc, 0.02);
          vec3 hue = diffuseColor.rgb * mix(vec3(0.8, 0.85, 0.96), dd / max(l * dc, 1e-4) * 0.9, step(0.02, l));
          float n = l / 0.62;
          // 0.20: matte OVA paint. Two flat tones (cool shadow, lit) and a capped light level so strong
          // lamps never blow the paint out to white; the shine is a thin painted glint, not a sheen.
          float lit = smoothstep(0.3, 0.34, n);
          float band = mix(mix(0.46, 0.62, smoothstep(0.05, 0.08, n)), min(1.0, 0.92 + n * 0.08), lit);
          vec3 shadeTint = mix(vec3(0.74, 0.77, 0.95) * uShade, vec3(1.0), lit);
          reflectedLight.directDiffuse = hue * band * 0.82 * shadeTint;
          vec3 ds = reflectedLight.directSpecular; float sp = max(max(ds.r, ds.g), ds.b);
          reflectedLight.directSpecular = vec3(0.9, 0.92, 0.98) * smoothstep(0.62, 0.66, sp) * 0.32;
          reflectedLight.indirectSpecular *= 0.08;
          #ifdef USE_COLOR
          float ink = 1.0 - smoothstep(0.006, 0.009, max(max(vColor.r, vColor.g), vColor.b));
          reflectedLight.directDiffuse *= 1.0 - ink; reflectedLight.directSpecular *= 1.0 - ink; reflectedLight.indirectSpecular *= 1.0 - ink; reflectedLight.indirectDiffuse *= 1.0 - ink * 0.8;
          #endif
        }`);
  };
  m.customProgramCacheKey = () => 'celw' + rimHex;
}
/** Heroic OVA proportions, once per shared geometry: narrow waist, broad chest, big shoulders, thick shins. */
function proportion(o: THREE.Object3D, sx: number, sy: number, sz: number) {
  const m = o as THREE.Mesh; if (!m.isMesh || m.geometry.userData.ova) return;
  m.geometry.scale(sx, sy, sz); m.geometry.userData.ova = true; m.geometry.computeBoundingSphere();
}

/** Four-point star for the visor glint. */
let _star: THREE.CanvasTexture | null = null;
function starTex() {
  if (_star) return _star;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(32, 0); g.lineTo(35, 29); g.lineTo(64, 32); g.lineTo(35, 35); g.lineTo(32, 64); g.lineTo(29, 35); g.lineTo(0, 32); g.lineTo(29, 29); g.closePath(); g.fill();
  _star = new THREE.CanvasTexture(c); return _star;
}
/** A fresh canvas for the Kestrel's kill tally. */
function killTex() { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
/** Painted markings, drawn once and shared: Halcyon emblem and chevron, caution stripes, stencils, Sable crest, ace badge, the Censer's sigil. */
const _decals = new Map<string, THREE.CanvasTexture>();
function decalTex(key: string) {
  const hit = _decals.get(key); if (hit) return hit;
  const stencil = key.startsWith('stencil:');
  const c = document.createElement('canvas'); c.width = stencil ? 512 : 256; c.height = stencil ? 64 : 256; const g = c.getContext('2d')!;
  const W = c.width, H = c.height;
  if (stencil) {
    g.font = 'bold 50px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#16181c';
    const txt = key.slice(8); let size = 50; while (g.measureText(txt).width > W - 10 && size > 20) { size -= 2; g.font = `bold ${size}px "Arial Narrow", Arial, sans-serif`; }
    g.fillText(txt, W / 2, H / 2 + 2);
    // stencil bridges: thin gaps cut through the letters
    g.globalCompositeOperation = 'destination-out'; g.fillRect(0, H / 2 - 2, W, 3); g.globalCompositeOperation = 'source-over';
  } else if (key === 'caution') {
    c.height = 48; g.fillStyle = '#e8b030'; g.fillRect(0, 0, W, 48); g.fillStyle = '#16181c';
    for (let x = -48; x < W + 48; x += 32) { g.beginPath(); g.moveTo(x, 48); g.lineTo(x + 16, 48); g.lineTo(x + 64, 0); g.lineTo(x + 48, 0); g.closePath(); g.fill(); }
  } else if (key === 'halcyon' || key === 'chevron') {
    g.translate(W / 2, H / 2);
    if (key === 'halcyon') { g.fillStyle = '#16181c'; g.beginPath(); g.arc(0, -8, 92, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#d8682a'; g.lineWidth = 10; g.stroke(); }
    g.fillStyle = '#d8682a';
    const chev = (y: number, s: number) => { g.beginPath(); g.moveTo(-70 * s, y); g.lineTo(0, y - 50 * s); g.lineTo(70 * s, y); g.lineTo(70 * s, y + 24 * s); g.lineTo(0, y - 26 * s); g.lineTo(-70 * s, y + 24 * s); g.closePath(); g.fill(); };
    chev(key === 'halcyon' ? 0 : 20, key === 'halcyon' ? 0.8 : 1.3); if (key === 'halcyon') { g.fillStyle = '#dcd8cc'; chev(36, 0.6); }
    if (key === 'halcyon') { g.fillStyle = '#dcd8cc'; g.font = 'bold 30px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('HALCYON', 0, 116); }
  } else if (key === 'crest' || key === 'ace') {
    g.translate(W / 2, H / 2);
    const hex = (r: number) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); };
    g.fillStyle = '#121014'; hex(110); g.fill(); g.strokeStyle = key === 'ace' ? '#f0c040' : '#d02a20'; g.lineWidth = 10; hex(98); g.stroke();
    g.fillStyle = key === 'ace' ? '#f0c040' : '#d02a20';
    g.beginPath(); g.moveTo(-60, -30); g.lineTo(0, 30); g.lineTo(60, -30); g.lineTo(60, 0); g.lineTo(0, 60); g.lineTo(-60, 0); g.closePath(); g.fill();
    if (key === 'ace') { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 14 : 34, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(Math.cos(a) * r, -40 + Math.sin(a) * r); } g.closePath(); g.fill(); }
  } else if (key === 'sigil') {
    g.translate(W / 2, H / 2); g.strokeStyle = '#e8b848'; g.lineWidth = 9;
    g.beginPath(); g.arc(0, 0, 100, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(-60, 80); g.lineTo(-60, -10); g.quadraticCurveTo(-60, -70, 0, -100); g.quadraticCurveTo(60, -70, 60, -10); g.lineTo(60, 80); g.stroke();
    g.fillStyle = '#ff4030'; g.beginPath(); g.arc(0, -10, 22, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(0, 20); g.lineTo(0, 80); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; _decals.set(key, t); return t;
}

/** A copy of one power-up weapon from the units file, painted with the given frame material (or a shared one), inked. */
let _wpnMat: THREE.MeshStandardMaterial | null = null;
export function weaponModel(name: string, frame?: THREE.Material): THREE.Object3D | null {
  const o = unit(name); if (!o) return null;
  if (!frame) { if (!_wpnMat) { _wpnMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.2 }); celFrame(_wpnMat, 0xa8d0ff, 1.1); } frame = _wpnMat; }
  const list: THREE.Mesh[] = [];
  o.traverse(c => {
    const me = c as THREE.Mesh; if (!me.isMesh) return;
    const mats = Array.isArray(me.material) ? me.material : [me.material];
    const out = mats.map(x => (x as THREE.MeshStandardMaterial).name === 'frame' ? frame! : x);
    me.material = Array.isArray(me.material) ? out : out[0];
    me.castShadow = true;
    if (out.includes(frame!)) list.push(me); else { const em = me.material as THREE.MeshStandardMaterial; if (em.emissive) em.emissiveIntensity = /railGlow/.test(me.name) ? 1.2 : 3; }
  });
  if (OVA.ink) for (const me of list) { outNormals(me.geometry); const ol = new THREE.Mesh(me.geometry, outlineMat); ol.userData.ink = true; ol.castShadow = false; ol.raycast = () => {}; me.add(ol); }
  return o;
}

/** 0.14.0: the OVA look for a Blender prop (the Halcyon, the supply pod): cel-banded paint, ink outlines, bright lamps. */
let _propMat: THREE.MeshStandardMaterial | null = null;
export function inkProp(o: THREE.Object3D, ink = OVA.ink) {
  if (!_propMat) { _propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35, color: 0xb8b8b8 }); celFrame(_propMat, 0xa8c8ff, 0.9); _propMat.userData.wear.scr.value = 0; _propMat.userData.wear.base.value = -0.6; }
  const list: THREE.Mesh[] = [];
  o.traverse(c => {
    const me = c as THREE.Mesh; if (!me.isMesh) return;
    const mats = Array.isArray(me.material) ? me.material : [me.material];
    const out = mats.map(x => (x as THREE.MeshStandardMaterial).name === 'frame' ? _propMat! : x);
    me.material = Array.isArray(me.material) ? out : out[0];
    if (out.includes(_propMat!)) list.push(me); else for (const m of out) { const em = m as THREE.MeshStandardMaterial; if (em.emissive) em.emissiveIntensity = 2.4; }
  });
  if (ink) for (const me of list) { if (me.userData.inked) continue; me.userData.inked = true; outNormals(me.geometry); const ol = new THREE.Mesh(me.geometry, outlineMat); ol.userData.ink = true; ol.castShadow = false; ol.raycast = () => {}; me.add(ol); }
  return o;
}
/** A flat painted decal (emblem, stencil text) for props: a plane with the same canvas art the mechs wear. */
export function decalPlane(key: string, w: number, h: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: decalTex(key), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: true }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 2; return m;
}
