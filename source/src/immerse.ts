// 0.9.0: what makes the Dry Sea feel lived in. The first sortie's black boxes, lookouts, enemies at work,
// a Sable convoy and their radio, pillars that topple and rubble that hides side canyons, salt that cracks,
// a changing night (cloud over the moon, far lightning, dawn by the Kiln), the Halcyon flying over with
// supply drops, birds, dust devils and blown debris, landmark glows at the screen edge, and the area sound.
import * as THREE from 'three';
import type { Game, Enemy, Who } from './game';
import { Mech, Crawler, inkProp, decalPlane } from './render/mechs';
import { prop } from './render/models';
import { glowMat } from './render/toon';
import { glow as glowTex } from './render/textures';
import { audio } from './audio/audio';
import { AREAS, CLOUD_K, rng, type Breakable, type Ledge } from './world';

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const v3 = new THREE.Vector3();
type Line = [Who, string];

/** Raven Squadron's flight recorders, in route order (the second one waits in the hidden crevice). */
const BOXES: { t: number; secret?: 'crevice'; lines: Line[]; after?: Line[] }[] = [
  { t: 0.09, lines: [['box', 'RAVEN 4: Landing Flats, clear... no. Movement on the ridge. They knew we were coming.']], after: [['mira', 'A black box. This frame is one of ours.'], ['okafor', 'Raven Squadron. The first sortie. Pull every recorder you find, Kestrel.']] },
  { t: 0.15, secret: 'crevice', lines: [['box', 'RAVEN LEAD: Halcyon, the relay on the ridge is bait. Sable will hit whoever links it.'], ['box', 'RAVEN LEAD: Hold it for thirty seconds and the uplink is ours. Do not let them break it.']] },
  { t: 0.3, lines: [['box', 'RAVEN 2: Red lasers on the cliff edge. Snipers! Break, break...'], ['box', 'RAVEN 2: Leg is gone. Lead, go on without me.']], after: [['mira', 'Raven Two... that was Jun.']] },
  { t: 0.445, lines: [['box', 'RAVEN 3: Relay linked! Halcyon, do you copy?'], ['box', 'RAVEN 3: ...Nothing. They are jamming everything past the wrecks.']] },
  { t: 0.62, lines: [['box', 'RAVEN LEAD: The walker is down, the crew is alive. I am staying with them.'], ['box', "RAVEN LEAD: Kroll's frames are everywhere. If anyone hears this, keep the walker moving north."]] },
  { t: 0.785, lines: [['box', 'RAVEN LEAD: The outpost lamps see heat. Go cold. Walk, do not boost.'], ['box', 'RAVEN LEAD: ...She is here. The Censer. Tell Okafor I am sorry.']], after: [['mira', 'Captain Varga. I will finish it for you.']] },
];
/** Sable radio the Halcyon picks up along the way. */
const CHATTER: { t: number; lines: Line[] }[] = [
  { t: 0.05, lines: [['sable', 'Patrol Four to Outpost: something came down on the flats. Debris, probably.'], ['sable', 'Outpost: Check it anyway, Four.']] },
  { t: 0.36, lines: [['sable', 'Convoy Seven, ore run to the Kiln. Lights low. A Halcyon frame is loose on the ridge.']] },
  { t: 0.53, lines: [['sable', 'All units: the relay has been linked. Lady Kroll wants that frame in pieces.']] },
  { t: 0.7, lines: [['sable', 'Outpost watch: lamps sweeping. Heat only. Nothing boosts past us.']] },
  { t: 0.855, lines: [['sable', 'Kiln control: the Censer is on the field. Seal the basin when the Kestrel enters.']] },
];
const LEDGE_LINES: Record<string, Line[]> = {
  'RELAY RIDGE': [['mira', 'Relay mast on the ridge. Snipers dug in all along the edge.']],
  'THE WRECK FIELD': [['mira', 'The wreck field... frames as far as I can see. It is the first sortie.'], ['okafor', 'A walker survived down there. Find it.']],
  'THE KILN': [['mira', 'Smoke over the basin. That is where she is.']],
};

interface Box { x: number; z: number; mech: Mech | null; lamp: THREE.Sprite; done: boolean; i: number }
interface Bird { x: number; y: number; z: number; vx: number; vy: number; vz: number; fly: boolean; gone: boolean; yaw: number; hop: number }
interface Flock { x: number; z: number; birds: Bird[]; up: boolean }
interface Devil { t: number; ph: number; x: number; z: number; in: boolean }
interface Scrap { o: THREE.Object3D; x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number }
interface Drop { o: THREE.Object3D; chute: THREE.Object3D | null; x: number; y: number; z: number; landed: boolean; t: number; good: boolean; parts: Record<string, THREE.Object3D | undefined>; side: number }
interface Ship { o: THREE.Object3D; z: number; x: number; end: number; drop: boolean; dropped: boolean; spot: THREE.SpotLight; engines: THREE.Object3D[]; parts: Record<string, THREE.Object3D | undefined>; runs: THREE.Object3D[]; t: number }
interface Convoy { units: { o: THREE.Object3D; lamp: THREE.Sprite }[]; s: number; side: number; i0: number; i1: number }

export class Immerse {
  boxes: Box[] = []; boxesFound = 0; secretsFound = 0;
  /** Multiplies how far enemies notice the player (dust devils and cloud cover make it smaller). */
  hide = 1; overwatch = false;
  /** 0..1 how far the camera has pulled out for a lookout, and where it looks. */
  lookK = 0; look = new THREE.Vector3(); private ledge: Ledge | null = null; private seenLedges = new Set<Ledge>();
  // night
  cover = 0; private coverT = 38; private coverLeft = 0; private lightT = 20; private bolt = 0; private boltN = 0; dawn = 0; skyFlash = 0;
  // the Halcyon
  private ship: Ship | null = null; private drops: Drop[] = [];
  // life and weather
  private birds!: THREE.InstancedMesh; private flocks: Flock[] = []; private birdU = { value: 0 };
  private devils: Devil[] = []; private scraps: Scrap[] = []; private convoy: Convoy | null = null;
  private crackT = 0; private cracks: THREE.InstancedMesh; private crackN = 0;
  private hoses: { e: Enemy; line: THREE.Line; bx: number; bz: number }[] = [];
  private spine: THREE.Sprite[] = []; private mastLamp: THREE.Sprite;
  private area = -1; private devilSaid = false;
  private lm: HTMLElement[] = [];

  constructor(private g: Game) {
    const W = g.world, r = rng(515), sc = g.scene;
    // ---- 1: Raven Squadron's wrecked Kestrels, each with its flight recorder blinking amber
    const lampMat = new THREE.SpriteMaterial({ map: glowTex(), color: 0xffa020, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    BOXES.forEach((b, i) => {
      let x: number, z: number;
      if (b.secret) { const s = W.secrets.find(q => q.kind === b.secret); if (!s) { this.boxes.push({ x: 1e5, z: 1e5, mech: null, lamp: new THREE.Sprite(), done: true, i }); return; } const p = s.pts[Math.round(s.pts.length * 0.62)]; x = p.x; z = p.z; }
      else {
        const p = W.routeAt(b.t), q = W.routeAt(b.t + 0.004), dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1; let side = i % 2 ? 1 : -1;
        if (b.t > 0.55 && b.t < 0.65) side = Math.sign((p.x - W.hullAt.x) * (-dz / l) + (p.z - W.hullAt.z) * (dx / l)) || 1;
        x = p.x - (dz / l) * side * (p.w * 0.5 - 6); z = p.z + (dx / l) * side * (p.w * 0.5 - 6);
        for (let k = 0; k < 8 && (W.distAt(x, z) > -3 || W.rockAt(x, z, 2.5)); k++) { x -= (-dz / l) * side * 1.5; z -= (dx / l) * side * 1.5; }
      }
      const m = new Mech('kestrel', 1.3); m.wreck(); m.mat.color.setHex(0x59606e);
      m.root.position.set(x, 0, z); m.root.rotation.set(-0.2, r() * 6.28, (r() - 0.5) * 0.5); sc.add(m.root);
      const bb = prop('blackbox'); if (bb) { bb.position.set(x + 2.2, 0, z + 1.2); bb.rotation.y = r() * 6; sc.add(bb); }
      const lamp = new THREE.Sprite(lampMat); lamp.position.set(x + 2.2, 0.9, z + 1.2); lamp.scale.setScalar(1.6); sc.add(lamp);
      W.scorch.add(x, z, 7, r() * 6); W.fires.push({ x: x - 0.6, y: 1.4, z, s: 0.5 });
      this.boxes.push({ x: x + 2.2, z: z + 1.2, mech: m, lamp, done: false, i });
    });
    // ---- 3: enemies at work until they notice you: welding, refuelling, scanning
    for (const e of g.foes) {
      if (e.dead || e.pack <= 0 || e.pack >= 800 || e.post || e.escort || e.sniper || e.duel || e.rank >= 2) continue;
      if (e.kind === 'grunt' && r() < 0.6) {
        const a = r() * 6.28; e.job = 'weld'; e.jx = e.hx + Math.sin(a) * 2.6; e.jz = e.hz + Math.cos(a) * 2.6;
        const o = prop(['plate0', 'plate1', 'plate2', 'barrel'][Math.floor(r() * 4)]); if (o) { o.position.set(e.jx, 0, e.jz); o.scale.setScalar(1.8); o.rotation.set(0.25, r() * 6, 0.1); sc.add(o); }
      } else if (e.kind === 'crawler' && r() < 0.75) {
        const a = r() * 6.28, bx = e.hx + Math.sin(a) * 5, bz = e.hz + Math.cos(a) * 5;
        if (W.blocked(bx, bz, 2.5)) continue;
        const o = prop('bowser'); if (!o) continue;
        o.position.set(bx, 0, bz); o.rotation.y = a + Math.PI / 2; sc.add(o); e.job = 'fuel';
        const brk: Breakable = { kind: 'fuel', x: bx, z: bz, hp: 90, maxHp: 90, obj: o, rocks: [], dir: 0, fall: 0, done: false };
        const rk = { x: bx, z: bz, r: 1.7, h: 2.6, brk }; W.rocks.push(rk); brk.rocks.push(rk); W.breaks.push(brk);
        const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(bx, 1, bz), new THREE.Vector3(e.hx, 1, e.hz)]);
        const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0x1a1a1e })); sc.add(line); this.hoses.push({ e, line, bx, bz });
      } else if (e.kind === 'drone') e.job = 'scan';
    }
    // ---- 10: who waits in the secret canyons
    for (const s of W.secrets) {
      const p = s.pts[Math.round(s.pts.length * 0.45)], q = s.pts[Math.round(s.pts.length * 0.8)];
      if (s.kind === 'crevice') { g.spawn('crate', p.x, p.z, 0, -1); g.spawn('crate', q.x, q.z, 0, -1); }
      if (s.kind === 'nest') { const c = s.pts[Math.round(s.pts.length * 0.62)]; g.spawn('grunt', c.x, c.z, 1, 960); g.spawn('crate', q.x, q.z, 0, -1); }
      if (s.kind === 'tube') { for (let k = 0; k < 3; k++) g.spawn('drone', p.x + (k - 1) * 3, p.z, 0, 961); g.spawn('crate', q.x, q.z, 0, -1); }
    }
    // ---- 7: birds resting in flocks near the banks
    { const geo = new THREE.BufferGeometry();
      const P = [0, 0, 0.45, -0.12, 0, -0.1, 0.12, 0, -0.1, 0, 0, -0.1, -0.12, 0, -0.45, 0.12, 0, -0.45, -0.1, 0, 0.15, -0.1, 0, -0.15, -0.95, 0, -0.1, 0.1, 0, 0.15, 0.95, 0, -0.1, 0.1, 0, -0.15];
      const Wg = [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0];
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('aWing', new THREE.Float32BufferAttribute(Wg, 1));
      const n = 120, flap = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); geo.setAttribute('aFlap', flap);
      const mat = new THREE.ShaderMaterial({ uniforms: { uT: this.birdU }, side: THREE.DoubleSide,
        vertexShader: 'attribute float aWing; attribute float aFlap; uniform float uT; void main(){ vec3 p = position; float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3; p.y += aWing * sin(uT * 15.0 + ph) * 0.6 * aFlap; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0); }',
        fragmentShader: 'void main(){ gl_FragColor = vec4(0.012, 0.01, 0.016, 1.0); }' });
      this.birds = new THREE.InstancedMesh(geo, mat, n); this.birds.count = 0; this.birds.frustumCulled = false; sc.add(this.birds);
      let total = 0;
      for (const t of [0.04, 0.13, 0.205, 0.28, 0.37, 0.455, 0.52, 0.73, 0.8]) {
        const p = W.routeAt(t); let fx = p.x, fz = p.z;
        for (let k = 0; k < 10; k++) { fx = p.x + (r() - 0.5) * p.w * 0.8; fz = p.z + (r() - 0.5) * 10; if (W.distAt(fx, fz) < -3 && !W.rockAt(fx, fz, 3)) break; }
        const birds: Bird[] = []; const m = 6 + Math.floor(r() * 6);
        for (let k = 0; k < m && total < n; k++, total++) birds.push({ x: fx + (r() - 0.5) * 6, y: 0.1, z: fz + (r() - 0.5) * 6, vx: 0, vy: 0, vz: 0, fly: false, gone: false, yaw: r() * 6.28, hop: r() * 3 });
        this.flocks.push({ x: fx, z: fz, birds, up: false });
      } }
    // ---- 7: dust devils wandering across the open stretches
    for (const t of [0.135, 0.33, 0.425, 0.775]) this.devils.push({ t, ph: r() * 6, x: 0, z: 0, in: false });
    // ---- 4: salt crust cracks under a skating frame
    { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
      x.strokeStyle = 'rgba(255,255,255,0.95)'; x.lineCap = 'round';
      const branch = (px: number, py: number, a: number, len: number, w: number) => { if (len < 6 || w < 0.4) return; const nx = px + Math.cos(a) * len, ny = py + Math.sin(a) * len; x.lineWidth = w; x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke(); branch(nx, ny, a + (Math.random() - 0.5) * 0.9, len * 0.7, w * 0.75); if (Math.random() < 0.6) branch(nx, ny, a + (Math.random() < 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.6), len * 0.55, w * 0.6); };
      for (let k = 0; k < 6; k++) branch(64, 64, (k / 6) * Math.PI * 2 + Math.random() * 0.5, 22, 3);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
      this.cracks = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: 0x2a2420, opacity: 0.7, polygonOffset: true, polygonOffsetFactor: -3 }), 140);
      this.cracks.count = 0; this.cracks.frustumCulled = false; this.cracks.renderOrder = 2; sc.add(this.cracks); }
    // ---- 7: loose scraps and dry brush the wind bowls across
    for (let k = 0; k < 6; k++) { const o = prop(k % 2 ? 'scrub2' : 'plate' + (k % 3)); if (!o) break; o.scale.setScalar(k % 2 ? 0.9 : 0.45); sc.add(o); this.scraps.push({ o, x: 1e5, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 }); }
    // ---- 8: landmarks: blinking lights along the crashed carrier's spine, a red lamp on the relay mast
    { const red = new THREE.SpriteMaterial({ map: glowTex(), color: 0xff3020, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
      const h = W.hullAt; for (let k = 0; k < 6; k++) { const s = new THREE.Sprite(red); s.position.set(h.x + (k - 2.5) * 4.2, 6 + Math.sin(k) * 0.8, h.z + (k - 2.5) * 1.2); s.scale.setScalar(2.4); sc.add(s); this.spine.push(s); }
      this.mastLamp = new THREE.Sprite(red); this.mastLamp.position.set(W.waypoint.x + 7, 9.4, W.waypoint.z); this.mastLamp.scale.setScalar(4); sc.add(this.mastLamp); }
    // ---- landmark glows on the screen edge (beyond the steep camera's view)
    const host = document.getElementById('landmarks');
    if (host) { host.innerHTML = ''; for (const [c, label] of [['96,255,176', 'RELAY'], ['255,176,64', 'WRECK'], ['255,90,30', 'KILN'], ['255,208,80', 'EXTRACTION']]) { const d = document.createElement('div'); d.className = 'lm'; d.style.setProperty('--c', c); d.innerHTML = `<i>${label}</i>`; host.appendChild(d); this.lm.push(d); } }
  }

  // ------------------------------------------------------------------ hits from shots and blasts
  /** A shot struck scenery here. */
  hit(x: number, z: number, dmg: number) {
    for (const b of this.g.world.breaks) {
      if (b.done) continue;
      if (b.rocks.some(rk => Math.hypot(rk.x - x, rk.z - z) < rk.r + 0.7)) { this.damageBrk(b, dmg, x, z); return; }
    }
  }
  /** An explosion here (missile, shell, strike). */
  blast(x: number, z: number, r: number, dmg: number) {
    for (const b of this.g.world.breaks) if (!b.done && b.rocks.some(rk => Math.hypot(rk.x - x, rk.z - z) < rk.r + r)) this.damageBrk(b, dmg * 1.6, x, z);
    for (const f of this.flocks) if (!f.up && Math.hypot(f.x - x, f.z - z) < 26) this.scatter(f, x, z);
  }
  private damageBrk(b: Breakable, dmg: number, x: number, z: number) {
    const g = this.g; b.hp -= dmg;
    if (Math.random() < 0.5) g.fx.cel.emit(x, 1 + Math.random() * 2, z, (Math.random() - 0.5) * 3, 1.5, (Math.random() - 0.5) * 3, 0.8, 0.6, 1.8, 0xb09a84, 0x6a5a52, 0.6, 2);
    if (b.hp > 0) return;
    b.done = true; const W = g.world;
    W.rocks = W.rocks.filter(rk => !b.rocks.includes(rk));
    if (b.kind === 'pillar') { b.fall = 0.0001; audio.play('creak', 1, 0.6); audio.play('crunch', 1, 0.5); for (let i = 0; i < 8; i++) g.fx.dust(b.x, b.z, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, 1.3); }
    else if (b.kind === 'rubble') {
      b.obj.visible = false; audio.play('boom', 0.9, 0.8); g.shake = Math.max(g.shake, 0.5);
      for (const rk of b.rocks) { g.fx.explode(rk.x, 1, rk.z, 0.8); for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28; g.fx.dust(rk.x, rk.z, Math.sin(a) * 12, Math.cos(a) * 12, 1.6); g.fx.cel.emit(rk.x, 1 + Math.random() * 2, rk.z, Math.sin(a) * 7, 4 + Math.random() * 5, Math.cos(a) * 7, 1 + Math.random() * 0.6, 0.6, 2.2, 0xb09a84, 0x5a4c44, 0.85, 1.5, -8); } }
      g.ev.pickup('ROCKFALL CLEARED', 'A WAY THROUGH THE ROCKS', '#ffd84a');
    } else {
      // a Sable fuel bowser goes up: burns everything around it
      b.obj.rotation.z = 0.3; b.obj.position.y = -0.4; g.fx.explode(b.x, 1.5, b.z, 2.2); g.fx.shockwave(b.x, 1, b.z, 1.4); audio.play('boom'); g.shake = Math.max(g.shake, 0.7);
      W.fires.push({ x: b.x, y: 1.5, z: b.z, s: 1.3 }); W.scorch.add(b.x, b.z, 12, Math.random() * 6);
      for (const e of g.foes) if (!e.dead && e.kind !== 'crate' && e.kind !== 'gen' && Math.hypot(e.x - b.x, e.z - b.z) < 8 + e.radius) { g.damage(e, 450, false, true); if (!e.aggro) g.alert(e); }
      if (Math.hypot(g.p.x - b.x, g.p.z - b.z) < 6.5) g.hurtPlayer(120, b.x, b.z);
      for (const h of this.hoses) if (h.bx === b.x && h.bz === b.z) h.line.visible = false;
      g.ev.pickup('FUEL BOWSER', 'BLOWN', '#ff8040');
    }
  }
  private landPillar(b: Breakable) {
    const g = this.g, W = g.world, dx = Math.sin(b.dir), dz = Math.cos(b.dir), L = 10.5;
    g.shake = Math.max(g.shake, 0.9); audio.play('thud'); audio.play('boom', 0.8, 0.7);
    for (let k = 1; k <= 4; k++) { const d = k * 2.4; const rk = { x: b.x + dx * d, z: b.z + dz * d, r: 1.5, h: 1.9 }; W.rocks.push(rk); }
    for (let i = 0; i < 26; i++) { const t = Math.random() * L, s = (Math.random() - 0.5) * 2; g.fx.dust(b.x + dx * t + dz * s, b.z + dz * t - dx * s, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, 1.8); }
    g.fx.shockwave(b.x + dx * L * 0.6, 0.5, b.z + dz * L * 0.6, 1.2);
    let crushed = 0;
    for (const e of g.foes) {
      if (e.dead || e.kind === 'boss' || e.kind === 'crate' || e.kind === 'gen') continue;
      const ex = e.x - b.x, ez = e.z - b.z, t = Math.max(0, Math.min(L, ex * dx + ez * dz)), d = Math.hypot(ex - dx * t, ez - dz * t);
      if (d < e.radius + 1.5) { g.damage(e, 2500, true); crushed++; }
    }
    const p = g.p, px = p.x - b.x, pz = p.z - b.z, pt = Math.max(0, Math.min(L, px * dx + pz * dz));
    if (Math.hypot(px - dx * pt, pz - dz * pt) < 2.6) g.hurtPlayer(150, b.x, b.z);
    if (crushed) g.ev.pickup(crushed > 1 ? `CRUSHED ×${crushed}` : 'CRUSHED', 'THE PILLAR CAME DOWN ON THEM', '#ffd84a');
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number) {
    const g = this.g, p = g.p, W = g.world, sc = g.scene;
    const prog = W.progress(p.x, p.z);
    this.birdU.value = g.t;
    // area sound and music
    const area = AREAS.reduce((a, ar, i) => (prog >= ar[0] ? i : a), 0);
    if (area !== this.area) { this.area = area; audio.setArea(area); }
    audio.ambTick(dt, g.level.storm);
    // ---- 1: black boxes
    for (const b of this.boxes) {
      if (b.done) continue;
      b.lamp.material.opacity = 0.5 + 0.5 * Math.max(0, Math.sin(g.t * 5 + b.i));
      if (Math.hypot(p.x - b.x, p.z - b.z) < 5 && !p.dead) {
        b.done = true; b.lamp.visible = false; this.boxesFound++;
        audio.play('pickup'); g.ev.pickup('BLACK BOX', `RAVEN SQUADRON · ${this.boxesFound} / ${this.boxes.length}`, '#ffb030');
        const B = BOXES[b.i]; for (const [w, l] of B.lines) g.ev.radio(w, [l]); if (B.after) for (const [w, l] of B.after) g.ev.radio(w, [l]);
      }
    }
    // Sable chatter
    for (let i = 0; i < CHATTER.length; i++) if (prog > CHATTER[i].t && !g.flags.has('ch' + i)) { g.flags.add('ch' + i); for (const [w, l] of CHATTER[i].lines) g.ev.radio(w, [l]); if (i === 1) this.startConvoy(); }
    // ---- 2: lookouts and the sniper's nest
    const L = W.ledgeAt(p.x, p.z), up = L && p.y > L.h - 0.4 ? L : null;
    if (up !== this.ledge) {
      this.ledge = up;
      if (up && !this.seenLedges.has(up)) {
        this.seenLedges.add(up); audio.play('chime');
        if (up.kind === 'nest') g.ev.banner("SNIPER'S NEST", 'OVERWATCH · RIFLE DAMAGE +50%');
        else { g.ev.banner('LOOKOUT', up.name); for (const [w, l] of LEDGE_LINES[up.name] ?? []) g.ev.radio(w, [l]); }
        W.reveal(up.look.x, up.look.z, 70);
      }
    }
    this.overwatch = !!up && up.kind === 'nest';
    this.lookK += ((up ? 1 : 0) - this.lookK) * Math.min(1, dt * 1.6);
    if (up) this.look.copy(up.look);
    { const fog = sc.fog as THREE.Fog; fog.near += this.lookK * 60; fog.far += this.lookK * 120; }
    // ---- 10: secret paths found
    for (const s of W.secrets) if (!s.found && Math.hypot(p.x - s.mid.x, p.z - s.mid.z) < 9) {
      s.found = true; this.secretsFound++; audio.play('rare');
      g.ev.banner('SECRET PATH', s.kind === 'crevice' ? 'A HIDDEN CREVICE' : s.kind === 'nest' ? "A SABLE SNIPER'S NEST" : 'THE LAVA TUBE');
    }
    for (const a of W.arches) { const near = Math.hypot(p.x - a.position.x, p.z - a.position.z) < 8; if (a.userData.near !== near) { a.userData.near = near; a.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (!m.userData.own) { m.material = (m.material as THREE.Material).clone(); m.userData.own = true; } const mt = m.material as THREE.MeshStandardMaterial; mt.transparent = near; mt.opacity = near ? 0.3 : 1; mt.depthWrite = !near; }); } }
    // ---- 4: pillars falling
    for (const b of W.breaks) if (b.kind === 'pillar' && b.fall > 0 && b.fall < 9) {
      const T = 1.25, was = b.fall; b.fall += dt;
      const k = Math.min(1, b.fall / T), th = (Math.PI / 2 - 0.05) * k * k;
      const axis = v3.set(Math.cos(b.dir), 0, -Math.sin(b.dir)).normalize();
      b.obj.quaternion.setFromAxisAngle(axis, th).multiply(b.obj.userData.q0 as THREE.Quaternion);
      if (Math.random() < 0.5) g.fx.cel.emit(b.x + Math.sin(b.dir) * 9 * Math.sin(th), 10 * Math.cos(th), b.z + Math.cos(b.dir) * 9 * Math.sin(th), 0, -1, 0, 0.8, 0.5, 1.6, 0xb09a84, 0x6a5a52, 0.5, 2);
      if (was < T && b.fall >= T) { this.landPillar(b); b.fall = 9; }
    }
    // salt crust cracks under a skating frame
    const sp = Math.hypot(p.vx, p.vz);
    if (p.boosting && sp > 12 && W.saltAt(p.x, p.z) > 0.45) { this.crackT -= dt; if (this.crackT <= 0) { this.crackT = 0.16; this.crack(p.x - p.vx * 0.04, p.z - p.vz * 0.04, 2.4 + Math.random() * 1.8); if (Math.random() < 0.5) audio.play('crunch', 0.8, 0.8 + Math.random() * 0.4); } }
    // ---- 3: enemies at work
    for (const e of g.foes) {
      if (!e.job || e.dead) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z); if (d > 60) continue;
      if (e.job === 'weld' && !e.aggro && Math.random() < dt * 9) {
        const x = e.x + (e.jx! - e.x) * 0.55, z = e.z + (e.jz! - e.z) * 0.55;
        g.fx.sparks(x, 1.2, z, 2, 0xbfe4ff); g.fx.glow.emit(x, 1.2, z, 0, 0, 0, 0.05, 1.4, 0.6, 0xe8f6ff, 0x60a0ff, 1);
        if (Math.random() < 0.06) g.fx.flashLight(x, 1.6, z, 0x9fd0ff, 3, 0.05);
        if (d < 22 && Math.random() < 0.08) audio.play('fizz', 0.12, 1.6);
      }
      if (e.job === 'scan' && !e.aggro) { const k = 0.5 + 0.5 * Math.sin(g.t * 3 + e.id); g.fx.rings.add(e.x, 0.15, e.z, 3 + k * 4, 3 + k * 4, 0, 0xff3020, 0.35 * (1 - k)); }
    }
    for (const h of this.hoses) { const on = !h.e.dead && !h.e.aggro && h.line.visible; if (!on) { h.line.visible = false; continue; } const at = h.line.geometry.attributes.position as THREE.BufferAttribute; at.setXYZ(1, h.e.x, 1, h.e.z); at.needsUpdate = true; }
    this.updateConvoy(dt);
    // ---- 5: the night: cloud over the moon, far lightning, dawn near the Kiln
    this.coverT -= dt;
    if (this.coverT <= 0 && this.coverLeft <= 0) { this.coverLeft = 13 + Math.random() * 8; this.coverT = 55 + Math.random() * 30; if (!g.flags.has('moon')) { g.flags.add('moon'); g.ev.radio('mira', ["Cloud over the moon. I can barely see the ground."]); g.ev.radio('okafor', ['Their eyes are as blind as yours. Use it.']); } }
    this.coverLeft -= dt;
    this.cover += ((this.coverLeft > 0 ? 1 : 0) - this.cover) * Math.min(1, dt * 0.35);
    this.lightT -= dt;
    if (this.lightT <= 0) { this.lightT = 16 + Math.random() * 20; this.bolt = 0.4; this.boltN = 0; setTimeout(() => audio.play('thunder', 0.6 + Math.random() * 0.4, 0.8 + Math.random() * 0.3, (Math.random() - 0.5)), 1500 + Math.random() * 2000); }
    let flick = 0; if (this.bolt > 0) { this.bolt -= dt; const t = 0.4 - this.bolt; flick = (t < 0.06 ? 1 : t > 0.14 && t < 0.2 ? 0.7 : 0); }
    this.skyFlash = flick;
    this.dawn = clamp01((prog - 0.72) / 0.2);
    g.sun.intensity = 2.6 * (1 - 0.62 * this.cover) + flick * 2.2;
    g.sun.color.setHex(0xccd4e8).lerp(new THREE.Color(0xffc49a), this.dawn * 0.55); if (flick) g.sun.color.lerp(new THREE.Color(0xd8e0ff), 0.6);
    CLOUD_K.value = 0.09 + this.cover * 0.28;
    // ---- 7: dust devils hide the player
    this.hide = 1 - this.cover * 0.3;
    let inDevil = false;
    for (const dv of this.devils) {
      const rp = W.routeAt(dv.t), q = W.routeAt(dv.t + 0.004), dx = q.x - rp.x, dz = q.z - rp.z, l = Math.hypot(dx, dz) || 1;
      const s = Math.sin(g.t * 0.11 + dv.ph) * rp.w * 0.32; dv.x = rp.x - (dz / l) * s + (dx / l) * Math.sin(g.t * 0.07 + dv.ph) * 10; dv.z = rp.z + (dx / l) * s + (dz / l) * Math.sin(g.t * 0.07 + dv.ph) * 10;
      const d = Math.hypot(p.x - dv.x, p.z - dv.z); if (d > 75) continue;
      for (let k = 0; k < 5; k++) {
        const a = Math.random() * 6.28, y = Math.random() * 11, rr = 0.8 + y * 0.28 + Math.random() * 0.8;
        g.fx.smoke.emit(dv.x + Math.cos(a) * rr, y, dv.z + Math.sin(a) * rr, -Math.sin(a) * 7, 1.5 + Math.random() * 2, Math.cos(a) * 7, 1.2, 1 + y * 0.12, 2.6 + y * 0.2, 0xcab496, 0x8a7458, 0.38, 0.6);
      }
      if (Math.random() < dt * 3) g.fx.dust(dv.x, dv.z, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, 1.2);
      if (d < 6) inDevil = true;
    }
    if (inDevil) { this.hide = 0.3; if (!this.devilSaid) { this.devilSaid = true; g.ev.pickup('HIDDEN', 'INSIDE THE DUST DEVIL · THEY CANNOT SEE YOU', '#cab496'); } }
    else if (this.devilSaid && Math.random() < dt * 0.05) this.devilSaid = false;
    // ---- 7: birds
    this.updateBirds(dt);
    // ---- 7: scraps bowled along by the wind
    for (const s of this.scraps) {
      if (s.x > p.x + 46 || Math.abs(s.z - p.z) > 40) { s.x = p.x - 40 - Math.random() * 20; s.z = p.z + (Math.random() - 0.6) * 50; s.y = 0.3; s.vx = 6 + Math.random() * 5; s.vz = (Math.random() - 0.5) * 2; s.vy = 0; s.spin = 3 + Math.random() * 5; if (W.distAt(s.x, s.z) > -1) s.x = p.x + 100; }
      s.vy -= 18 * dt; s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
      if (s.y < 0.2) { s.y = 0.2; s.vy = 2 + Math.random() * 4; }
      if (W.distAt(s.x, s.z) > -0.5) s.vx *= -0.3;
      s.o.position.set(s.x, s.y, s.z); s.o.rotation.x += s.spin * dt; s.o.rotation.z += s.spin * 0.6 * dt;
    }
    // ---- 6: the Halcyon passes over: at the start, when the relay links, when the outpost falls
    if (!g.flags.has('hal0') && g.t > 5) { g.flags.add('hal0'); this.flyOver(false); g.ev.radio('okafor', ["Halcyon passing over you. We'll light your way as far as the ridge."]); }
    if (g.checkpoint && !g.flags.has('hal1')) { g.flags.add('hal1'); this.flyOver(true); }
    if (g.outpostOpen && !g.flags.has('hal2')) { g.flags.add('hal2'); this.flyOver(true); }
    this.updateShip(dt);
    // ---- 8: landmarks
    for (let i = 0; i < this.spine.length; i++) this.spine[i].material.opacity = Math.max(0, Math.sin(g.t * 3 - i * 0.6)) ** 4;
    this.mastLamp.material.opacity = g.checkpoint ? 0 : (Math.sin(g.t * 4) > 0.3 ? 1 : 0.15);
    if (Math.hypot(p.x - W.bossPos.x, p.z - W.bossPos.z) < 110 && Math.random() < dt * 14) {
      const b = W.bossPos; g.fx.smoke.emit(b.x + (Math.random() - 0.5) * 8, 2 + Math.random() * 3, b.z + (Math.random() - 0.5) * 6, 1 + Math.random(), 4 + Math.random() * 2, 2 + Math.random() * 2, 6, 4, 12, 0x4a3a36, 0x1e1a1e, 0.35, 0.3, 0.4);
    }
  }
  private crack(x: number, z: number, s: number) {
    const m = new THREE.Matrix4().compose(v3.set(x, 0.04, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.28), new THREE.Vector3(s, 1, s));
    this.cracks.setMatrixAt(this.crackN % 140, m); this.crackN++; this.cracks.count = Math.min(140, this.crackN); this.cracks.instanceMatrix.needsUpdate = true;
  }
  private scatter(f: Flock, fromX: number, fromZ: number) {
    f.up = true; audio.play('flap', 1, 0.9 + Math.random() * 0.3);
    for (const b of f.birds) { const a = Math.atan2(b.x - fromX, b.z - fromZ) + (Math.random() - 0.5) * 1.2, sp = 7 + Math.random() * 5; b.fly = true; b.vx = Math.sin(a) * sp; b.vz = Math.cos(a) * sp - 3; b.vy = 4 + Math.random() * 3; b.yaw = a; }
  }
  private updateBirds(dt: number) {
    const g = this.g, p = g.p, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const flap = this.birds.geometry.getAttribute('aFlap') as THREE.InstancedBufferAttribute;
    let n = 0;
    for (const f of this.flocks) {
      const d = Math.hypot(p.x - f.x, p.z - f.z);
      if (!f.up && (d < 13 || (p.boosting && d < 26))) this.scatter(f, p.x, p.z);
      if (d > 120 && !f.up) continue;
      for (const b of f.birds) {
        if (b.gone) continue;
        if (b.fly) {
          b.vy += (b.y < 12 ? 2.5 : -1.5) * dt; b.vy = Math.max(-1, Math.min(6, b.vy));
          b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.yaw = Math.atan2(b.vx, b.vz);
          if (b.y > 30 || Math.hypot(b.x - p.x, b.z - p.z) > 110) { b.gone = true; continue; }
        } else { b.hop -= dt; if (b.hop < 0) { b.hop = 1 + Math.random() * 3; b.yaw += (Math.random() - 0.5) * 2; } }
        q.setFromAxisAngle(up, b.yaw);
        const k = 1.7; s.set(b.fly ? k : k * 0.5, k, k);
        this.birds.setMatrixAt(n, m4.compose(v3.set(b.x, b.y, b.z), q, s)); flap.setX(n, b.fly ? 1 : 0); n++;
      }
    }
    this.birds.count = n; this.birds.instanceMatrix.needsUpdate = true; flap.needsUpdate = true;
  }
  // ------------------------------------------------------------------ 6: the carrier
  private flyOver(drop: boolean) {
    const g = this.g, p = g.p;
    if (this.ship) { g.scene.remove(this.ship.o); g.scene.remove(this.ship.spot, this.ship.spot.target); this.ship = null; }
    const o = prop('halcyon'); if (!o) return;
    o.scale.setScalar(0.62); o.position.set(p.x - 6, 17, p.z + 70); g.scene.add(o);
    o.traverse(c => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = false; } });
    inkProp(o);
    // painted deck markings: the ship's crest between the catapult rails, its name down the port edge (Blender x,y,z = three x,z,-y)
    const crest = decalPlane('halcyon', 5.2, 5.2); crest.position.set(0, 3.22, 3); o.add(crest);
    const name = decalPlane('stencil:CV-03  HALCYON', 11, 1.4); name.rotation.z = Math.PI / 2; name.position.set(-5.5, 3.22, 12); o.add(name);
    const spot = new THREE.SpotLight(0xfff0d8, 0, 70, 0.33, 0.55, 1.1); g.scene.add(spot, spot.target);
    const engines: THREE.Object3D[] = [], runs: THREE.Object3D[] = [], parts: Ship['parts'] = {};
    o.traverse(c => { if (/hal_eng/.test(c.name)) engines.push(c); if (/hal_run/.test(c.name)) runs.push(c); if (/^hal_(radar|tur0|tur1|bayL|bayR|beacon|catL|catR|win)$/.test(c.name)) parts[c.name.slice(4)] = c; });
    runs.sort((a, b) => a.name.localeCompare(b.name));
    this.ship = { o, z: p.z + 70, x: p.x - 6, end: p.z - 130, drop, dropped: false, spot, engines, parts, runs, t: 0 };
    audio.play('flyby');
  }
  private updateShip(dt: number) {
    const s = this.ship; if (!s) { for (const d of this.drops) this.updateDrop(d, dt); return; }
    const g = this.g, p = g.p;
    s.z -= 15 * dt; s.x += (p.x - 6 - s.x) * Math.min(1, dt * 0.3);
    s.o.position.set(s.x, 17 + Math.sin(g.t * 0.6) * 0.4, s.z); s.o.rotation.z = Math.sin(g.t * 0.4) * 0.03;
    s.o.updateMatrixWorld(true);
    // searchlight sweeping the ground ahead of the ship
    const sw = g.t * 0.9;
    s.spot.position.set(s.x, 15, s.z - 6); s.spot.target.position.set(s.x + Math.sin(sw) * 12, 0, s.z - 14 + Math.cos(sw * 0.7) * 6);
    s.spot.intensity = Math.abs(s.z - p.z) < 70 ? 520 : 0;
    for (const e of s.engines) { e.getWorldPosition(v3); if (Math.random() < 0.5) g.fx.glow.emit(v3.x, v3.y, v3.z, 0, 0, 6, 0.3, 2.2, 0.6, 0xbfe8ff, 0x3080ff, 0.8); }
    // 0.14.0: the ship's life: radar turning, turrets watching the ground, beacon and running lights blinking, bay doors open for a drop
    s.t += dt; const P = s.parts, t = s.t;
    if (P.radar) P.radar.rotation.y = t * 1.6;
    if (P.tur0) P.tur0.rotation.y = Math.sin(t * 0.7) * 0.9 + 0.4;
    if (P.tur1) P.tur1.rotation.y = Math.sin(t * 0.6 + 2) * 0.9 - 0.4;
    if (P.beacon) P.beacon.visible = (t % 1.2) < 0.18;
    for (let i = 0; i < s.runs.length; i++) s.runs[i].visible = Math.floor(t * 8 - (i >> 1)) % 6 === 0 || Math.floor(t * 8 - (i >> 1)) % 6 === 1;
    if (P.catL) P.catL.visible = Math.sin(t * 5) > -0.3; if (P.catR) P.catR.visible = Math.sin(t * 5 + 1.5) > -0.3;
    if (s.drop) { const open = s.dropped ? Math.max(0, 1 - (s.z < p.z - 20 ? (p.z - 20 - s.z) / 10 : 0)) : Math.max(0, Math.min(1, 1 - (s.z - p.z - 6) / 22)); if (P.bayL) P.bayL.rotation.z = -open * 1.3; if (P.bayR) P.bayR.rotation.z = open * 1.3; }
    if (s.drop && !s.dropped && s.z < p.z + 6) {
      s.dropped = true;
      const o = prop('dropcrate');
      if (o) {
        const W = g.world; let lx = p.x + (Math.random() - 0.5) * 6, lz = p.z - 9; if (W.blocked(lx, lz, 2)) { const rp = W.routeAt(W.progress(p.x, p.z) + 0.01); lx = rp.x; lz = rp.z; }
        inkProp(o); o.traverse(c => { const m = c as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
        const parts: Drop['parts'] = {}; o.traverse(c => { if (/^(drop_lamp|drop_core|drop_doorL|drop_doorR|canopy)$/.test(c.name)) parts[c.name] = c; });
        if (parts.drop_core) parts.drop_core.visible = false;
        o.position.set(s.x, 13, s.z); o.rotation.y = Math.random() * 6.28; g.scene.add(o);
        this.drops.push({ o, chute: o.getObjectByName('chute') ?? null, x: lx, y: 13, z: lz, landed: false, t: 0, good: g.outpostOpen, parts, side: Math.random() < 0.5 ? -1 : 1 });
        audio.play('door', 0.5, 0.8);
      }
      g.ev.radio('okafor', ['Supply drop on your position, Kestrel. Repairs and rounds.']);
    }
    for (const d of this.drops) this.updateDrop(d, dt);
    if (s.z < s.end) { g.scene.remove(s.o); g.scene.remove(s.spot, s.spot.target); this.ship = null; }
  }
  private updateDrop(d: Drop, dt: number) {
    const g = this.g;
    const P = d.parts;
    if (P.drop_lamp) P.drop_lamp.visible = (d.t % 0.9) < 0.12;  // strobe
    if (d.landed) {
      d.t += dt;
      // the doors fall open with a bounce, the supplies glow, green marker smoke rises for a few seconds
      const dk = Math.min(1, d.t / 0.45), open = 1.45 * (1 - Math.cos(dk * Math.PI * 1.5) * Math.exp(-dk * 3) * (dk < 1 ? 1 : 0));
      if (P.drop_doorL) P.drop_doorL.rotation.x = open; if (P.drop_doorR) P.drop_doorR.rotation.x = -open;
      if (P.drop_core) { P.drop_core.visible = d.t > 0.2; P.drop_core.scale.setScalar(0.9 + Math.sin(d.t * 4) * 0.08); }
      if (d.t < 7 && Math.random() < 0.5) g.fx.cel.emit(d.x + 0.4, 1.6, d.z, 0.4 + Math.random() * 0.4, 2.2 + Math.random(), (Math.random() - 0.5) * 0.5, 2.4, 0.6, 2.6, 0x9affc0, 0x3a8a5a, 0.55, 0.8, -0.4);
      // the canopy sags down beside the crate and lies there
      const c = d.chute;
      if (c && c.visible) { const ck = Math.min(1, d.t / 1.6), e = ck * ck; c.position.set(d.side * 4.2 * e, 6.5 - 6.3 * e, 0.8 * e); c.scale.set(1 + 0.1 * e, 1 - 0.93 * e, 1 + 0.1 * e); c.rotation.z = d.side * 0.12 * e; if (d.t > 9) c.visible = false; }
      if (d.t > 25) { g.scene.remove(d.o); d.t = -1e9; }
      return;
    }
    d.t += dt; d.y -= (d.t < 1.4 ? 7 : 2.8) * dt;
    const k = Math.min(1, d.t / 1.5); d.o.position.set(d.o.position.x + (d.x - d.o.position.x) * Math.min(1, dt * 0.8 * k), d.y, d.o.position.z + (d.z - d.o.position.z) * Math.min(1, dt * 0.8 * k));
    d.o.rotation.z = Math.sin(d.t * 1.6) * 0.12; d.o.rotation.x = Math.cos(d.t * 1.3) * 0.08;
    // the canopy snaps open when it leaves the bay, then breathes as it falls
    // the canopy stays packed until the crate is clear of the ship, snaps open, then breathes as it falls
    if (d.chute) { const op = Math.max(0, Math.min(1, (d.t - 1.0) / 0.5)), e = 1 - (1 - op) * (1 - op), br = 1 + Math.sin(d.t * 3.1) * 0.04 * op; d.chute.position.y = 1.7 + 4.8 * e; d.chute.scale.set((0.12 + 0.88 * e) * br, (0.15 + 0.85 * e) / br, (0.12 + 0.88 * e) * br); }
    if (d.y <= 0) {
      d.landed = true; d.t = 0; d.o.position.set(d.x, 0, d.z); d.o.rotation.set(0, d.o.rotation.y, 0);
      audio.play('door', 0.6, 1.2);
      audio.play('thud', 0.7); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28; g.fx.dust(d.x + Math.sin(a), d.z + Math.cos(a), Math.sin(a) * 9, Math.cos(a) * 9, 1.2); }
      g.addLoot(d.x + 1.6, d.z, 'repair', 0); g.addLoot(d.x - 1.6, d.z, 'ammo', 0); if (d.good) { g.drop(d.x, d.z + 1.5, 1, 2, true); g.addLoot(d.x, d.z - 1.8, 'weapon', 2, undefined, g.arms.roll()); }
      g.ev.pickup('SUPPLY DROP', 'FROM THE HALCYON', '#60ffb0');
    }
  }
  // ------------------------------------------------------------------ 3: a Sable ore convoy on the mesa top
  private startConvoy() {
    const g = this.g, W = g.world, N = W.route.length - 1, i0 = Math.round(0.33 * N), i1 = Math.round(0.52 * N);
    const nest = W.secrets.find(s => s.kind === 'nest');
    const side = nest ? -nest.side : 1;
    const units: Convoy['units'] = [];
    const lm = new THREE.SpriteMaterial({ map: glowTex(), color: 0xfff0c0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    for (let k = 0; k < 5; k++) {
      let o: THREE.Object3D | null = null;
      if (k === 2) o = prop('bowser'); else { const c = new Crawler(); o = c.root; o.scale.setScalar(1.1); }
      if (!o) continue; g.scene.add(o);
      const lamp = new THREE.Sprite(lm); lamp.scale.setScalar(2.2); g.scene.add(lamp);
      units.push({ o, lamp });
    }
    this.convoy = { units, s: i0, side, i0, i1 };
  }
  private updateConvoy(dt: number) {
    const c = this.convoy; if (!c) return;
    const g = this.g, W = g.world, R = W.route;
    c.s += dt * 3.4;
    c.units.forEach((u, k) => {
      const f = c.s - k * 5, i = Math.max(c.i0, Math.min(c.i1, Math.floor(f))), p = R[i], q = R[Math.min(R.length - 1, i + 2)];
      const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1, off = p.w * 0.5 + 15;
      const x = p.x - (dz / l) * c.side * off, z = p.z + (dx / l) * c.side * off, y = Math.max(0, W.heightAt(x, z));
      u.o.position.set(x, y, z); u.o.rotation.y = Math.atan2(dx, dz); u.o.visible = f >= c.i0 && f < c.i1;
      u.lamp.position.set(x + (dx / l) * 2.4, y + 1.4, z + (dz / l) * 2.4); u.lamp.visible = u.o.visible;
      if (u.o.visible && Math.random() < dt * 6) g.fx.dust(x - (dx / l) * 2, z - (dz / l) * 2, 0, 0, 0.8);
    });
    if (c.s - 25 > c.i1) { for (const u of c.units) { g.scene.remove(u.o); g.scene.remove(u.lamp); } this.convoy = null; }
  }
  // ------------------------------------------------------------------ 8: glows at the screen edge for landmarks out of view
  screen(cam: THREE.PerspectiveCamera) {
    const g = this.g, W = g.world, p = g.p, prog = W.progress(p.x, p.z);
    const dawn = document.getElementById('dawn'); if (dawn) { dawn.style.opacity = String(this.dawn * 0.5); }
    const sky = document.getElementById('skyflash'); if (sky) sky.style.opacity = String(this.skyFlash * 0.55);
    const marks: [THREE.Vector3, boolean][] = [
      [new THREE.Vector3(W.waypoint.x + 7, 0, W.waypoint.z), !g.checkpoint],
      [new THREE.Vector3(W.hullAt.x, 0, W.hullAt.z), prog > 0.3 && prog < 0.58],
      [new THREE.Vector3(W.bossPos.x, 0, W.bossPos.z), g.checkpoint && !g.bossDead],
      [W.exit, g.bossDead && !g.cleared],
    ];
    const w = window.innerWidth, h = window.innerHeight;
    marks.forEach(([pos, on], i) => {
      const el = this.lm[i]; if (!el) return;
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      v3.copy(pos).project(cam);
      const inView = v3.z < 1 && Math.abs(v3.x) < 0.95 && Math.abs(v3.y) < 0.95;
      if (!on || inView || d > 420) { el.style.opacity = '0'; return; }
      // direction on the screen from the centre, clamped to the edge (top edge mostly)
      let sx = v3.x, sy = v3.y; if (v3.z > 1) { sx = -sx; sy = -sy; }
      const m = Math.max(Math.abs(sx), Math.abs(sy)) || 1; sx /= m; sy /= m;
      const px = (sx * 0.5 + 0.5) * w, py = (-sy * 0.5 + 0.5) * h;
      el.style.transform = `translate(${Math.max(40, Math.min(w - 40, px))}px, ${Math.max(10, Math.min(h - 10, py))}px)`;
      el.style.opacity = String(0.35 + 0.65 * clamp01(1 - d / 420));
    });
  }
}
