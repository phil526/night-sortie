// The zone: a long night desert route carved between mesa cliffs (always heading forward, never back),
// with rock outcrops for cover, side clearings, wrecks, pylons and old skid marks. Also the ground
// queries the game uses: height, walls, line of fire, and progress along the route.
import * as THREE from 'three';
import { part, toon, grp, glowMat, addRim } from './render/toon';
import { sandTex, saltTex, rockTex, blob, glow as glowTex } from './render/textures';
import { Mech, Crawler } from './render/mechs';
import { prop, propMesh } from './render/models';
import { ST, AREAS } from './stages';
import { dressStage, WALL_TINT } from './dress';
export { AREAS };

export const CELL = 2;
/** Time for the drifting cloud shadows on the ground (the game advances it). */
export const CLOUD_T = { value: 0 };
/** How dark the drifting cloud shadows are (rises when cloud covers the moon). */
export const CLOUD_K = { value: 0.09 };
export interface RoutePt { x: number; z: number; w: number }
export interface Rock { x: number; z: number; r: number; h: number; brk?: Breakable }
/** A hidden side canyon: leaves the route at t0 and rejoins it further ahead at t1 (never back). */
export interface Secret { kind: 'crevice' | 'nest' | 'tube'; t0: number; t1: number; side: number; pts: RoutePt[]; mid: THREE.Vector3; seal: THREE.Vector3; found: boolean; window?: THREE.Vector3 }
/** Scenery that breaks: stone pillars topple across the way, rubble opens a secret path, fuel bowsers blow. */
export interface Breakable { kind: 'pillar' | 'rubble' | 'fuel'; x: number; z: number; hp: number; maxHp: number; obj: THREE.Object3D; rocks: Rock[]; dir: number; fall: number; done: boolean; secret?: Secret }
/** A rock shelf with a ramp: stand on top for a wide view of what lies ahead. */
export interface Ledge { x: number; z: number; yaw: number; h: number; kind: 'lookout' | 'nest'; obj: THREE.Object3D | null; look: THREE.Vector3; name: string }
/** An energy barrier across the route. keep = which side of z bodies are held on (+1 = the near side, -1 = beyond). */
export interface Gate { z: number; x0: number; x1: number; keep: 1 | -1; closed: boolean; field: THREE.Mesh; mat: THREE.ShaderMaterial; fade: number }

/** Seeded random numbers, so the zone is the same every visit. */
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function vnoise(seed: number) {
  const r = rng(seed), P = new Float32Array(512); for (let i = 0; i < 512; i++) P[i] = r();
  const h = (x: number, y: number) => P[((x * 73856093) ^ (y * 19349663)) & 511];
  return (x: number, y: number) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi; const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v; };
}


/** 0.19: the Blender rock props (ledges, pillars, rubble, arches) take the stage's stone colour. */
function tintRock(o: THREE.Object3D | null) {
  if (!o || ST.walls === 'rock') return o;
  const t = WALL_TINT[ST.walls].stone;
  o.traverse(c => { const m = c as THREE.Mesh; if (!m.isMesh) return; const mm = m.material as THREE.MeshStandardMaterial; if (!mm.vertexColors) return; const k = mm.clone(); k.color.setRGB(...t); m.material = k; });
  return o;
}

export class World {
  scene: THREE.Scene;
  minX = -150; maxX = 150; minZ = -800; maxZ = 70;
  nx: number; nz: number; hgt: Float32Array; dist: Float32Array;
  route: RoutePt[] = []; rocks: Rock[] = []; pockets: { x: number; z: number; r: number; use?: string }[] = [];
  marks: Marks; oldMarks: Marks; scorch: Decals;
  start = new THREE.Vector3(0, 0, 22);
  waypoint = new THREE.Vector3(); exit = new THREE.Vector3(0, 0, -748); bossPos = new THREE.Vector3(0, 0, -690);
  fires: { x: number; y: number; z: number; s: number }[] = [];
  beaconLight!: THREE.Mesh; exitBeam!: THREE.Mesh; exitRing!: THREE.Mesh; wpRing!: THREE.Mesh;
  explored: Uint8Array;
  secrets: Secret[] = []; breaks: Breakable[] = []; ledges: Ledge[] = []; salt: Float32Array; arches: THREE.Object3D[] = [];
  stoneMat: THREE.MeshStandardMaterial | null = null; gates: Gate[] = []; outpostGate!: Gate; arenaGate!: Gate; gens: THREE.Vector3[] = []; hullAt = new THREE.Vector3(); flares: THREE.Vector3[] = []; flareSprites: THREE.Sprite[] = []; floods: THREE.SpotLight[] = []; uCloud = { value: 0 };

  constructor(scene: THREE.Scene, quality: 'high' | 'low') {
    this.scene = scene;
    this.nx = Math.round((this.maxX - this.minX) / CELL) + 1; this.nz = Math.round((this.maxZ - this.minZ) / CELL) + 1;
    this.hgt = new Float32Array(this.nx * this.nz); this.dist = new Float32Array(this.nx * this.nz); this.salt = new Float32Array(this.nx * this.nz);
    this.explored = new Uint8Array(Math.ceil(this.nx / 4) * Math.ceil(this.nz / 4));
    this.buildRoute();
    this.buildField();
    this.buildTerrain(quality);
    this.buildRocks();
    this.marks = new Marks(scene, 7000);
    this.oldMarks = new Marks(scene, 36000);
    this.scorch = new Decals(scene, 160);
    this.buildProps();
    this.buildSetPieces();
    this.buildSecretsAndLedges();
    dressStage(this, quality);
    this.seedMarks();
  }

  // ------------------------------------------------------------------ layout
  private buildRoute() {
    const CONTROL = ST.control;
    const curve = new THREE.CatmullRomCurve3(CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5);
    const pts = curve.getSpacedPoints(420);
    const wAt = (z: number) => { for (let i = 0; i < CONTROL.length - 1; i++) { const a = CONTROL[i], b = CONTROL[i + 1]; if (z <= a[1] && z >= b[1]) { const t = (a[1] - z) / (a[1] - b[1]); const s = t * t * (3 - 2 * t); return a[2] + (b[2] - a[2]) * s; } } return 20; };
    this.route = pts.map(p => ({ x: p.x, z: p.z, w: wAt(p.z) }));
    const r = rng(11 + ST.seed * 1013);
    // side clearings, off to one side of the way (never behind it)
    for (let i = 40; i < this.route.length - 70; i += 34 + Math.floor(r() * 16)) {
      const p = this.route[i], q = this.route[Math.min(this.route.length - 1, i + 4)];
      const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1; const nx = -dz / l, nz = dx / l;
      const side = r() < 0.5 ? -1 : 1, rad = 9 + r() * 6;
      this.pockets.push({ x: p.x + nx * side * (p.w * 0.5 + rad * 0.55), z: p.z + nz * side * (p.w * 0.5 + rad * 0.55) - 4, r: rad });
    }
    this.planSecrets();
    this.waypoint.set(this.route[200].x, 0, this.route[200].z);
    { const i = Math.round(0.6 * (this.route.length - 1)), p = this.route[i], q = this.route[i + 3];
      const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
      this.hullAt.set(p.x + (dz / l) * (p.w * 0.5 + 1), Math.atan2(dx, dz), p.z - (dx / l) * (p.w * 0.5 + 1)); }
    // rock outcrops for cover, leaving a clear lane
    for (let i = 18; i < this.route.length - 50; i += 9 + Math.floor(r() * 8)) {
      if (Math.abs(i - 200) < 10) continue;
      if (Math.hypot(this.route[i].x - this.hullAt.x, this.route[i].z - this.hullAt.z) < 30) continue;
      const p = this.route[i];
      const off = (r() < 0.5 ? -1 : 1) * (0.12 + r() * 0.26) * p.w;
      const q = this.route[i + 2], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
      const rad = 2.2 + r() * Math.min(5, p.w * 0.12);
      this.rocks.push({ x: p.x - (dz / l) * off, z: p.z + (dx / l) * off, r: rad, h: 2.6 + r() * 1.6 });
    }
  }
  /** Three hidden side canyons, each leaving the route and rejoining it further on (forward only). */
  private planSecrets() {
    const R = this.route, N = R.length - 1;
    const specs: [Secret['kind'], number, number, number][] = [['crevice', 0.105, 0.19, 0], ['nest', 0.25, 0.345, 0], ['tube', 0.565, 0.665, 1]];
    for (const [kind, t0, t1, pref] of specs) {
      const i0 = Math.round(t0 * N), i1 = Math.round(t1 * N), ramp = 12, im = Math.round((i0 + i1) / 2);
      for (const side of pref ? [pref, -pref] : [1, -1]) {
        const pts: RoutePt[] = [], fs: number[] = [], ns: [number, number][] = [];
        for (let i = i0; i <= i1; i++) {
          const p = R[i], q = R[Math.min(N, i + 1)], o = R[Math.max(0, i - 1)];
          const dx = q.x - o.x, dz = q.z - o.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
          const u = Math.min(1, (i - i0) / ramp, (i1 - i) / ramp), f = u * u * (3 - 2 * u);
          const bump = kind === 'nest' ? Math.max(0, 1 - Math.abs(i - im) / 7) : 0, pw = 9 + bump * 8;
          const off = (p.w * 0.5 + 8 + 4.5 + bump * 3) * f;
          pts.push({ x: p.x + nx * side * off, z: p.z + nz * side * off, w: pw }); fs.push(f); ns.push([nx * side, nz * side]);
        }
        // a solid wall must stay between the canyon and every stretch of the route
        let ok = pts.every(pt => pt.x > this.minX + 14 && pt.x < this.maxX - 14);
        for (let k = 0; k < pts.length && ok; k++) {
          const pt = pts[k], i = i0 + k;
          for (let j = 0; j <= N; j++) {
            if (fs[k] < 0.95 && Math.abs(j - i) < 16) continue;
            const r = R[j]; if (Math.abs(r.z - pt.z) > 70) continue;
            if (Math.hypot(r.x - pt.x, r.z - pt.z) < r.w * 0.5 + pt.w * 0.5 + 5) { ok = false; break; }
          }
        }
        if (!ok) continue;
        const k0 = fs.findIndex((f, k) => f * (R[i0 + k].w * 0.5 + 12.5) > R[i0 + k].w * 0.5 + 7);
        const km = im - i0, mp = pts[km];
        const sc: Secret = { kind, t0, t1, side, pts, mid: new THREE.Vector3(mp.x, 0, mp.z), seal: new THREE.Vector3(pts[k0].x, Math.atan2(ns[k0][0], ns[k0][1]), pts[k0].z), found: false };
        if (kind === 'nest') { const p = R[im], [nx, nz] = ns[km]; sc.window = new THREE.Vector3(p.x + nx * (p.w * 0.5 + 4), 5, p.z + nz * (p.w * 0.5 + 4)); }
        this.secrets.push(sc);
        // side clearings that would break into the canyon are dropped
        this.pockets = this.pockets.filter(pk => pts.every(pt => Math.hypot(pk.x - pt.x, pk.z - pt.z) > pk.r + pt.w * 0.5 + 6));
        break;
      }
    }
  }
  /** Secret canyons' seals and dressing, lookout ledges, and the stone pillars that topple. */
  private buildSecretsAndLedges() {
    const r = rng(303 + ST.seed * 1013), R = this.route, N = R.length - 1;
    const headAt = (pts: RoutePt[], k: number) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)]; return Math.atan2(b.x - a.x, b.z - a.z); };
    const addLedge = (x: number, z: number, yaw: number, kind: Ledge['kind'], look: THREE.Vector3, name: string) => {
      const o = tintRock(prop('ledge')); if (o) { o.position.set(x, 0, z); o.rotation.y = yaw; this.scene.add(o); }
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (let k = 0; k < 12; k++) { const ph = (k / 12) * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(ph), Math.cos(ph))) < 0.5) continue; const lx = Math.sin(ph) * 5.4, lz = Math.cos(ph) * 5.4; this.rocks.push({ x: x + lx * c + lz * s, z: z - lx * s + lz * c, r: 1.5, h: 1.0 }); }
      this.ledges.push({ x, z, yaw, h: 3.25, kind, obj: o, look, name });
    };
    for (const sc of this.secrets) {
      // the seal: a fall of boulders across the canyon mouth (shoot it open)
      const g = new THREE.Group(); this.scene.add(g);
      const across = sc.seal.y, ax = Math.sin(across), az = Math.cos(across);
      const brk: Breakable = { kind: 'rubble', x: sc.seal.x, z: sc.seal.z, hp: 420, maxHp: 420, obj: g, rocks: [], dir: 0, fall: 0, done: false, secret: sc };
      for (const s of [-1, 1]) {
        const x = sc.seal.x + ax * s * 2.3, z = sc.seal.z + az * s * 2.3;
        const o = tintRock(prop('rubble')); if (o) { o.position.set(x, 0, z); o.rotation.y = r() * 6.28; o.scale.setScalar(0.95 + r() * 0.2); g.add(o); }
        const rk: Rock = { x, z, r: 3.1, h: 3, brk }; this.rocks.push(rk); brk.rocks.push(rk);
      }
      this.breaks.push(brk);
      const km = Math.round(sc.pts.length / 2);
      if (sc.kind === 'tube') {
        // the lava tube: rock arches overhead, glowing cracks underfoot, a few small fires
        const lava = glowMat(ST.lava, 0.55);
        for (const f of [0.3, 0.42, 0.58, 0.7]) { const k = Math.round(sc.pts.length * f), p = sc.pts[k]; const o = tintRock(prop('arch')); if (!o) break; o.position.set(p.x, 0, p.z); o.rotation.y = headAt(sc.pts, k); this.scene.add(o); this.arches.push(o); }
        for (let k = 14; k < sc.pts.length - 14; k += 2) {
          const p = sc.pts[k], h = headAt(sc.pts, k);
          const m = new THREE.Mesh(new THREE.PlaneGeometry(0.35 + r() * 0.3, 2.5 + r() * 3), lava); m.rotation.set(-Math.PI / 2, 0, h + (r() - 0.5) * 0.9); m.position.set(p.x + (r() - 0.5) * 5, 0.06, p.z + (r() - 0.5) * 2); m.renderOrder = 2; this.scene.add(m);
          if (k % 8 === 0 && ST.walls === 'rock') this.fires.push({ x: p.x + (r() - 0.5) * 6, y: 0.4, z: p.z, s: 0.35 });
        }
      }
      if (sc.kind === 'nest' && sc.window) {
        // sandbags across the firing slit, a Sable sniper's ledge behind them
        const w = sc.window, h = headAt(sc.pts, km);
        for (let k = -3; k <= 3; k++) {
          const x = w.x + Math.sin(h) * k * 2.1, z = w.z + Math.cos(h) * k * 2.1; if (this.distAt(x, z) > 1) continue;
          const b = prop('barrier'); if (b) { b.position.set(x, 0, z); b.rotation.y = h - Math.PI / 2; this.scene.add(b); }
          this.rocks.push({ x, z, r: 1.15, h: 1.3 });
        }
        const p = sc.pts[km], out = Math.atan2(p.x - w.x, p.z - w.z);
        addLedge(p.x + Math.sin(out) * 1.5, p.z + Math.cos(out) * 1.5, h + Math.PI, 'nest', new THREE.Vector3(w.x - Math.sin(out) * 18, 0, w.z - Math.cos(out) * 18), "SNIPER'S NEST");
      }
    }
    // lookout ledges in three side clearings, each looking on into the next stretch
    for (const [t, ahead] of [[0.215, 0.33], [0.5, 0.6], [0.815, 0.9]]) {
      let best: (typeof this.pockets)[number] | null = null, bd = 0.07;
      for (const pk of this.pockets) { if (pk.use) continue; const d = Math.abs(this.progress(pk.x, pk.z) - t); if (d < bd && pk.r > 9.5) { bd = d; best = pk; } }
      if (!best) continue;
      best.use = 'lookout';
      const rp = R[Math.round(this.progress(best.x, best.z) * N)], la = this.routeAt(ahead);
      const area = AREAS.filter(a => a[0] <= ahead).pop()!;
      addLedge(best.x, best.z, Math.atan2(rp.x - best.x, rp.z - best.z), 'lookout', new THREE.Vector3(la.x, 0, la.z), area[1]);
    }
    // stone pillars at the canyon's edge: bring one down with missiles and it falls across the way
    for (const t of [0.075, 0.235, 0.3, 0.385, 0.44, 0.715, 0.79, 0.83]) {
      const i = Math.round(t * N), p = R[i], q = R[Math.min(N, i + 2)], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
      const side = r() < 0.5 ? -1 : 1, nx = -dz / l * side, nz = dx / l * side;
      let x = p.x + nx * (p.w * 0.5 - 3.5), z = p.z + nz * (p.w * 0.5 - 3.5);
      for (let k = 0; k < 6 && this.distAt(x, z) > -2.2; k++) { x -= nx; z -= nz; }
      if (this.rockAt(x, z, 3) || Math.hypot(x - this.hullAt.x, z - this.hullAt.z) < 26 || Math.hypot(x - this.waypoint.x, z - this.waypoint.z) < 16) continue;
      const o = tintRock(prop('pillar')); if (!o) break;
      o.position.set(x, -0.2, z); o.scale.set(1.7, 10.5, 1.7); o.rotation.y = r() * 6.28; o.userData.q0 = o.quaternion.clone(); this.scene.add(o);
      const brk: Breakable = { kind: 'pillar', x, z, hp: 300, maxHp: 300, obj: o, rocks: [], dir: Math.atan2(-nx, -nz), fall: 0, done: false };
      const rk: Rock = { x, z, r: 1.8, h: 10, brk }; this.rocks.push(rk); brk.rocks.push(rk); this.breaks.push(brk);
    }
  }
  private idx(i: number, j: number) { return j * this.nx + i; }
  private buildField() {
    const n1 = vnoise(3 + ST.seed * 97), n2 = vnoise(8 + ST.seed * 97);
    for (let j = 0; j < this.nz; j++) {
      const z = this.maxZ - j * CELL;
      for (let i = 0; i < this.nx; i++) {
        const x = this.minX + i * CELL;
        let d = 1e9;
        for (const p of this.route) { if (Math.abs(p.z - z) > 70) continue; const e = Math.hypot(x - p.x, z - p.z) - p.w * 0.5; if (e < d) d = e; }
        for (const p of this.pockets) { const e = Math.hypot(x - p.x, z - p.z) - p.r; if (e < d) d = e; }
        for (const sc of this.secrets) { for (const p of sc.pts) { if (Math.abs(p.z - z) > 30) continue; const e = Math.hypot(x - p.x, z - p.z) - p.w * 0.5; if (e < d) d = e; }
          if (sc.window) { const e = Math.hypot(x - sc.window.x, z - sc.window.z) - sc.window.y; if (e < d) d = e; } }
        // wobble the cliff line so it reads as natural rock
        d += (n1(x * 0.08, z * 0.08) - 0.5) * 5 + (n2(x * 0.3, z * 0.3) - 0.5) * 1.4;
        this.dist[this.idx(i, j)] = d;
        // low eroded banks and rough ground at the edges (seen from high above, like the flats' rim)
        const top = 3.4 + n1(x * 0.03 + 9, z * 0.03) * 2.6;
        const k = Math.max(0, Math.min(1, d / 3.2));
        const flat = (n2(x * 0.05, z * 0.05) - 0.5) * 0.5;
        this.hgt[this.idx(i, j)] = d <= 0 ? 0 : top * (k * k * (3 - 2 * k)) + (d > 3 ? (n2(x * 0.15, z * 0.15) - 0.5) * 1.2 : 0) + flat * 0.4;
      }
    }
  }
  /** 0..1 how much this point sits in the dark scree skirt around an outcrop. */
  private rockShade(x: number, z: number) {
    let v = 0;
    for (const r of this.rocks) { if (Math.abs(r.z - z) > 14) continue; const d = Math.hypot(r.x - x, r.z - z) / (r.r * 2.1); if (d < 1) v = Math.max(v, 1 - d * d); }
    return v;
  }
  private buildTerrain(quality: 'high' | 'low') {
    // chunks along z so the camera only draws what is near
    const chunkRows = 40;
    const mat = terrainMaterial();
    const fieldSalt = ST.walls === 'colony';
    const nSalt = vnoise(21 + ST.seed * 97), nTone = vnoise(5 + ST.seed * 97), nGrav = vnoise(33 + ST.seed * 97);
    for (let j0 = 0; j0 < this.nz - 1; j0 += chunkRows) {
      const j1 = Math.min(this.nz - 1, j0 + chunkRows);
      const rows = j1 - j0 + 1;
      const pos = new Float32Array(rows * this.nx * 3), col = new Float32Array(rows * this.nx * 3), salt = new Float32Array(rows * this.nx), rock = new Float32Array(rows * this.nx);
      const c = new THREE.Color();
      for (let jj = 0; jj < rows; jj++) for (let i = 0; i < this.nx; i++) {
        const j = j0 + jj, k = jj * this.nx + i, x = this.minX + i * CELL, z = this.maxZ - j * CELL, h = this.hgt[this.idx(i, j)], d = this.dist[this.idx(i, j)];
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        const s = fieldSalt ? 0 : Math.max(0, Math.min(1, (nSalt(x * 0.022, z * 0.022) * 0.8 + nSalt(x * 0.07 + 9, z * 0.07) * 0.2 - (ST.walls === 'moon' ? 0.5 : 0.33)) * 2.4));
        salt[k] = s; this.salt[this.idx(i, j)] = s;
        const nearRock = this.rockShade(x, z);
        rock[k] = Math.max(0, Math.min(1, (d + 0.5) / 3)) * 0.8 + nearRock * 0.45 * (d <= 0 ? 1 : 0);
        rock[k] = Math.min(1, rock[k] + Math.max(0, Math.min(1, (nGrav(x * 0.035, z * 0.035) - 0.7) * 6)) * 0.4 * (1 - s));
        const tone = (0.9 + nTone(x * 0.02, z * 0.02) * 0.16) * ST.tone;
        c.setRGB(tone, tone, tone);
        if (ST.walls === 'colony') {
          // farm plots: crop fields in tidy rectangles, each its own crop colour, with darker rows across them
          const fx = Math.floor((x + 400) / 26), fz = Math.floor((z + 800) / 34), h = ((fx * 73856093) ^ (fz * 19349663)) >>> 0, kind = h % 5;
          const plot: [number, number, number] = kind === 0 ? [1.5, 1.25, 0.55] : kind === 1 ? [0.85, 1.12, 0.75] : kind === 2 ? [1.25, 0.95, 0.7] : kind === 3 ? [0.75, 1.05, 0.6] : [1.1, 1.1, 0.8];
          const row = 0.82 + 0.18 * (Math.floor(x / 2) % 2 === 0 ? 1 : 0), edge = (x + 400) % 26 < 2 || (z + 800) % 34 < 2 ? 0.55 : 1;
          c.setRGB(c.r * plot[0] * row * edge, c.g * plot[1] * row * edge, c.b * plot[2] * row * edge);
        }
        // dark rough ground around outcrops and along the banks (scree and old burns)
        c.multiplyScalar(1 - nearRock * 0.22);
        if (d > -1.5 && d < 1.5) c.multiplyScalar(0.93 + Math.min(1, Math.abs(d) / 1.5) * 0.07);
        col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      }
      const index: number[] = [];
      for (let jj = 0; jj < rows - 1; jj++) for (let i = 0; i < this.nx - 1; i++) { const a = jj * this.nx + i, b = a + 1, cc = a + this.nx, dd = cc + 1; index.push(a, b, cc, b, dd, cc); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('aSalt', new THREE.BufferAttribute(salt, 1)); g.setAttribute('aRock', new THREE.BufferAttribute(rock, 1));
      g.setIndex(index); g.computeVertexNormals(); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = quality === 'high';
      this.scene.add(m);
    }
  }
  private buildRocks() {
    if (propMesh('rock0')) return this.buildRockModels();
    const mat = toon(0xa07a6a, 0, rockTex()), top = toon(0xb89480), r = rng(41 + ST.seed * 1013);
    const rubbleGeo = new THREE.DodecahedronGeometry(0.5, 0);
    const rubble = new THREE.InstancedMesh(rubbleGeo, toon(0x6a5050), 900); let rn = 0;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    for (const rk of this.rocks) {
      const shape = new THREE.Shape(); const n = 9 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, rr = rk.r * (0.78 + r() * 0.32); const x = Math.cos(a) * rr, y = Math.sin(a) * rr; if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y); }
      const g = new THREE.ExtrudeGeometry(shape, { depth: rk.h, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.45, bevelSegments: 1 });
      g.rotateX(-Math.PI / 2);
      // flare the base out a little, so it sits on a skirt of fallen stone
      const pa = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); const k = 1 + Math.max(0, 1 - y / rk.h) * 0.22; pa.setX(i, pa.getX(i) * k); pa.setZ(i, pa.getZ(i) * k); }
      g.computeVertexNormals();
      const mesh = part(g, mat, 0.12); mesh.position.set(rk.x, -0.3, rk.z); mesh.receiveShadow = true; this.scene.add(mesh);
      const cap = new THREE.Mesh(new THREE.ShapeGeometry(shape), top); cap.rotation.x = -Math.PI / 2; cap.position.y = rk.h + 0.21; cap.scale.setScalar(0.9); mesh.add(cap);
      for (let k = 0; k < 10 && rn < 900; k++) {
        const a = r() * Math.PI * 2, d = rk.r * (1.05 + r() * 0.6);
        const sc = 0.3 + r() * 0.8; p.set(rk.x + Math.cos(a) * d, sc * 0.2, rk.z + Math.sin(a) * d); e.set(r() * 3, r() * 3, r() * 3); q.setFromEuler(e); s.set(sc, sc * 0.7, sc);
        rubble.setMatrixAt(rn++, m4.compose(p, q, s));
      }
    }
    // scattered stones and dry shrubs on the open sand
    const shrubs = new THREE.InstancedMesh(new THREE.ConeGeometry(0.45, 0.5, 5), toon(0x2e2a30), 500); let sn = 0;
    for (let i = 0; i < 1600; i++) {
      const x = this.minX + r() * (this.maxX - this.minX), z = this.minZ + r() * (this.maxZ - this.minZ);
      const d = this.distAt(x, z); if (d > -1 || this.rockAt(x, z, 1)) continue;
      if (r() < 0.45 && rn < 900) { const sc = 0.2 + r() * 0.5; p.set(x, sc * 0.15, z); e.set(r() * 3, r() * 3, r() * 3); q.setFromEuler(e); s.set(sc, sc * 0.6, sc); rubble.setMatrixAt(rn++, m4.compose(p, q, s)); }
      else if (sn < 500) { const sc = 0.5 + r() * 0.8; p.set(x, 0.2 * sc, z); q.identity(); s.set(sc, sc, sc); shrubs.setMatrixAt(sn++, m4.compose(p, q, s)); }
    }
    rubble.count = rn; shrubs.count = sn; rubble.castShadow = true;
    this.scene.add(rubble, shrubs);
  }
  /** Blender outcrops (flat sandstone with strata and fallen slabs), boulders and scrub. */
  private buildRockModels() {
    const r = rng(41 + ST.seed * 1013), nClump = vnoise(77 + ST.seed * 97);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: ST.walls === 'ice' ? 0.45 : 0.82, metalness: 0 });
    stone.color.setRGB(...WALL_TINT[ST.walls].stone);
    addRim(stone, ST.rimC, 0.35);
    this.stoneMat = stone;
    for (const rk of this.rocks) {
      const o = prop('rock' + Math.floor(r() * 4))!;
      o.traverse(c => { const m = c as THREE.Mesh; if (m.isMesh) { m.material = stone; m.castShadow = true; m.receiveShadow = true; } });
      o.position.set(rk.x, -0.15, rk.z); o.rotation.y = r() * 6.28; o.scale.set(rk.r * 1.05, rk.h, rk.r * 1.05);
      this.scene.add(o);
    }
    // cliff walls: layered rock blocks stood shoulder to shoulder along the canyon edge, so the edge reads
    // as a wall with a lit face and a shadowed face instead of a soft dark slope
    { const rc = rng(57 + ST.seed * 1013), geos = [0, 1, 2, 3].map(i => propMesh('rock' + i)?.geometry).filter(Boolean) as THREE.BufferGeometry[];
      if (geos.length && ST.walls !== 'city' && ST.walls !== 'colony') {
        const ims = geos.map(g => { const im = new THREE.InstancedMesh(g, stone, 700); im.count = 0; im.castShadow = true; im.receiveShadow = true; this.scene.add(im); return im; });
        const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), ss = new THREE.Vector3(), pp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
        const used = new Set<string>();
        for (let j = 0; j < this.nz; j += 1) for (let i = 0; i < this.nx; i += 1) {
          const d = this.dist[this.idx(i, j)]; if (d < 0.4 || d > 2.4) continue;
          const x = this.minX + i * CELL, z = this.maxZ - j * CELL, key = Math.floor(x / 5.5) + ',' + Math.floor(z / 5.5);
          if (used.has(key) || rc() < (ST.walls === 'trees' ? 0.6 : 0.12)) continue; used.add(key);
          const e = 1, gx = this.distAt(x + e, z) - this.distAt(x - e, z), gz = this.distAt(x, z + e) - this.distAt(x, z - e);
          const ang = Math.atan2(gx, gz), h = 2.8 + rc() * 2.4, w = 3.4 + rc() * 2;
          qq.setFromAxisAngle(up, ang + (rc() - 0.5) * 0.5);
          const im = ims[Math.floor(rc() * ims.length)]; if (im.count >= 700) continue;
          im.setMatrixAt(im.count++, mm.compose(pp.set(x + Math.sin(ang) * 2.4, -0.3, z + Math.cos(ang) * 2.4), qq, ss.set(w, h, w * 0.8)));
        }
        for (const im of ims) im.instanceMatrix.needsUpdate = true;
      } }
    const inst = (name: string, n: number, mat: THREE.Material) => { const g = propMesh(name)!.geometry; const im = new THREE.InstancedMesh(g, mat, n); im.count = 0; im.castShadow = true; im.receiveShadow = true; this.scene.add(im); return im; };
    const bould = [0, 1, 2, 3].map(i => inst('boulder' + i, 420, stone));
    const brush = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide });
    brush.color.setRGB(...WALL_TINT[ST.walls].brush);
    const scrubs = [0, 1, 2].map(i => inst('scrub' + i, 480, brush));
    const put = (im: THREE.InstancedMesh, x: number, y: number, z: number, sc: number, sy = sc) => { if (im.count >= (im.instanceMatrix.count)) return; e.set(0, r() * 6.28, 0); q.setFromEuler(e); im.setMatrixAt(im.count++, m4.compose(p.set(x, y, z), q, s.set(sc, sy, sc))); };
    // stones around each outcrop
    for (const rk of this.rocks) for (let k = 0; k < 7; k++) {
      const a = r() * Math.PI * 2, d = rk.r * (1.2 + r() * 0.9), sc = 0.2 + r() * 0.45;
      put(bould[Math.floor(r() * 4)], rk.x + Math.cos(a) * d, -0.05, rk.z + Math.sin(a) * d, sc, sc * 0.8);
    }
    // scattered stones and dry scrub on the open ground, thicker near the banks
    for (let i = 0; i < 9000; i++) {
      const x = this.minX + r() * (this.maxX - this.minX), z = this.minZ + r() * (this.maxZ - this.minZ);
      const d = this.distAt(x, z); if (d > 4 || this.rockAt(x, z, 0.8)) continue;
      const edge = d > -4;
      const clump = nClump(x * 0.06, z * 0.06);
      if (!edge && clump < 0.55) continue;
      if (edge && clump < 0.4) continue;
      const y = this.heightAt(x, z);
      if (r() < 0.4) { const sc = 0.15 + r() * (edge ? 0.6 : 0.3); put(bould[Math.floor(r() * 4)], x, y - 0.05, z, sc, sc * 0.7); }
      else if (ST.scrub > 0) { const sc = (0.6 + r() * 0.9) * ST.scrub; put(scrubs[Math.floor(r() * 3)], x, y, z, sc); }
    }
    for (const im of [...bould, ...scrubs]) im.instanceMatrix.needsUpdate = true;
  }
  private buildProps() {
    const r = rng(77 + ST.seed * 1013);
    // wrecks of an earlier battle: frames and crawlers, some still burning
    for (let i = 0; i < 14; i++) {
      const k = 12 + Math.floor(r() * (this.route.length - 70)), p = this.route[k];
      const off = (r() - 0.5) * p.w * 0.7, x = p.x + off, z = p.z + (r() - 0.5) * 6;
      if (this.rockAt(x, z, 4) || this.distAt(x, z) > -3) continue;
      if (r() < 0.6) { const m = new Mech('graul', 1.3); m.wreck(); m.root.position.set(x, 0, z); m.root.rotation.y = r() * 6.28; this.scene.add(m.root); }
      else { const c = new Crawler(); c.burnt(); c.root.position.set(x, -0.2, z); c.root.rotation.set(0.1, r() * 6.28, (r() - 0.5) * 0.3); c.turret.rotation.y = r() * 3; this.scene.add(c.root); }
      this.scorch.add(x, z, 6 + r() * 4, r() * 6);
      if (r() < 0.6) this.fires.push({ x, y: 1.2, z, s: 0.7 + r() * 0.6 });
    }
    // a line of power pylons with sagging cables, crossing the dry sea
    const poleM = toon(0x34323a);
    let prev: THREE.Vector3 | null = null;
    const cable: number[] = [];
    for (let i = 6; i < 0; i += 7) { // pylons removed: their cables read as glitch lines from the high camera
      const p = this.route[i], off = p.w * 0.36 * (Math.sin(i * 0.05) > 0 ? 1 : -1) * 0.9;
      const q = this.route[i + 1], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
      const x = p.x - (dz / l) * off, z = p.z + (dx / l) * off;
      if (this.rockAt(x, z, 1.5)) { prev = null; continue; }
      const pole = grp(this.scene, x, 0, z);
      pole.add(part(new THREE.CylinderGeometry(0.12, 0.16, 6, 6), poleM, 0.05)).position.y = 3;
      const arm = part(new THREE.BoxGeometry(2.2, 0.14, 0.14), poleM, 0.04); arm.position.y = 5.6; arm.rotation.y = Math.atan2(dx, dz) + Math.PI / 2; pole.add(arm);
      const top = new THREE.Vector3(x, 5.7, z);
      if (prev) for (const s of [-0.9, 0.9]) {
        const ox = Math.cos(arm.rotation.y) * s, oz = -Math.sin(arm.rotation.y) * s;
        for (let k = 0; k < 8; k++) { const t0 = k / 8, t1 = (k + 1) / 8, sag = (t: number) => 4 * t * (1 - t) * 1.2; cable.push(prev.x + (top.x - prev.x) * t0 + ox, 5.7 - sag(t0), prev.z + (top.z - prev.z) * t0 + oz, prev.x + (top.x - prev.x) * t1 + ox, 5.7 - sag(t1), prev.z + (top.z - prev.z) * t1 + oz); }
      }
      prev = top;
      if (r() < 0.2) { pole.rotation.z = (r() - 0.5) * 0.4; prev = null; }
    }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cable, 3));
    this.scene.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x0a0a10 })));
    // landing zone flares at the start
    for (const [x, z] of [[-6, 26], [6, 26], [-6, 16], [6, 16]]) { const f = new THREE.Mesh(new THREE.CircleGeometry(0.4, 10), glowMat(0xff4040, 0.9)); f.rotation.x = -Math.PI / 2; f.position.set(x, 0.05, z); this.scene.add(f); }
    // relay beacon (checkpoint)
    const w = this.waypoint;
    const tower = grp(this.scene, w.x + 7, 0, w.z);
    const mast = prop('mast');
    if (mast) tower.add(mast);
    else { tower.add(part(new THREE.CylinderGeometry(0.35, 0.7, 7, 6), toon(0x4a5260), 0.07)).position.y = 3.5; tower.add(part(new THREE.BoxGeometry(1.6, 0.8, 1.6), toon(0xd8682a), 0.06)).position.y = 7.2; }
    this.beaconLight = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), glowMat(0x60ffb0, 1)); this.beaconLight.position.y = 8.6; tower.add(this.beaconLight);
    this.wpRing = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.8, 40), glowMat(0x60ffb0, 0.35)); this.wpRing.rotation.x = -Math.PI / 2; this.wpRing.position.set(w.x, 0.06, w.z); this.scene.add(this.wpRing);
    // extraction beacon at the far end
    const ex = this.exit;
    this.exitRing = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.4, 40), glowMat(0xffc040, 0.25)); this.exitRing.rotation.x = -Math.PI / 2; this.exitRing.position.set(ex.x, 0.06, ex.z); this.scene.add(this.exitRing);
    this.exitBeam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, 40, 20, 1, true), glowMat(0xffc040, 0.0)); this.exitBeam.position.set(ex.x, 20, ex.z); this.scene.add(this.exitBeam);
    for (const s of [-1, 1]) { const pl = grp(this.scene, ex.x + s * 5.5, 0, ex.z); pl.add(part(new THREE.BoxGeometry(1, 3, 1), toon(0x4a5260), 0.06)).position.y = 1.5; const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), glowMat(0xffc040, 1)); lamp.position.y = 3.2; pl.add(lamp); }
  }
  /** Route index nearest a z. */
  private idxAtZ(z: number) { let bi = 0, bd = 1e9; for (let i = 0; i < this.route.length; i++) { const d = Math.abs(this.route[i].z - z); if (d < bd) { bd = d; bi = i; } } return bi; }
  /** Across-route extent at z (where the floor is open), scanning out from the route centre. */
  private spanAt(z: number) { const p = this.route[this.idxAtZ(z)]; let x0 = p.x, x1 = p.x; while (x0 > this.minX + 2 && this.distAt(x0 - 1, z) < 0.5) x0--; while (x1 < this.maxX - 2 && this.distAt(x1 + 1, z) < 0.5) x1++; return [x0, x1, p.x] as const; }
  private makeGate(z: number, keep: 1 | -1, col: number): Gate {
    const [x0, x1] = this.spanAt(z), w = x1 - x0 + 3, cx = (x0 + x1) / 2;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color(col) }, uA: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uT, uA; uniform vec3 uC; varying vec2 vUv; void main(){ float band = 0.5 + 0.5 * sin(vUv.y * 40.0 - uT * 6.0); float sweep = smoothstep(0.92, 1.0, sin(vUv.x * 9.0 + uT * 2.5)); float edge = pow(1.0 - vUv.y, 3.0); float a = (0.12 + band * 0.1 + sweep * 0.35 + edge * 0.5) * (1.0 - smoothstep(0.75, 1.0, vUv.y)); gl_FragColor = vec4(uC * (0.55 + sweep * 1.2) * a * uA, 1.0); }',
    });
    const field = new THREE.Mesh(new THREE.PlaneGeometry(w, 5), mat); field.position.set(cx, 2.5, z); this.scene.add(field);
    for (const x of [x0 - 1, x1 + 1]) { const gp = prop('gatepost'); if (gp) { gp.position.set(x, this.heightAt(x, z), z); this.scene.add(gp); } }
    const line = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.5), glowMat(col, 0.5)); line.rotation.x = -Math.PI / 2; line.position.set(cx, 0.08, z); field.userData.line = line; this.scene.add(line);
    const g: Gate = { z, x0, x1, keep, closed: true, field, mat, fade: 1 }; this.gates.push(g); return g;
  }
  /** The zone's landmarks: the fallen carrier, the Directorate outpost and its barrier, the Censer's basin. */
  private buildSetPieces() {
    const r = rng(91 + ST.seed * 1013);
    // the crashed carrier in the wreck field, lying along the left bank
    { const x = this.hullAt.x, z = this.hullAt.z, ang = this.hullAt.y; this.hullAt.y = 0;
      const h = prop('hull');
      if (h) { const W = WALL_TINT[ST.walls], hs = W.hullScale; h.position.set(x, W.hullY, z); h.rotation.order = 'YXZ'; h.rotation.set(0.3, ang + Math.PI / 2 + 0.25, -0.05); h.scale.setScalar(hs); this.scene.add(h);
        if (ST.walls !== 'rock') h.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const mm = (m.material as THREE.MeshStandardMaterial).clone(); if (mm.color) mm.color.multiply(new THREE.Color().setRGB(...W.hull)); m.material = mm; });
        const yaw = h.rotation.y; for (let k = -12; k <= 14; k += 4.5) this.rocks.push({ x: x + Math.cos(yaw) * k * hs, z: z - Math.sin(yaw) * k * hs, r: 3.8 * hs, h: 6 * hs });
        if (W.hullFire) for (const k of [-12.8, -10, 6, 10]) this.fires.push({ x: x + Math.cos(yaw) * k * hs, y: (2 + r() * 2) * hs, z: z - Math.sin(yaw) * k * hs, s: 1.2 });
        for (let k = 0; k < 10; k++) this.scorch.add(x + (r() - 0.5) * 30, z + (r() - 0.5) * 16, 3 + r() * 5, r() * 6);
      }
    }
    // the Sable outpost: a barrier across the narrows, fed by two generators on the near side
    { const gz = this.route[Math.round(0.76 * (this.route.length - 1))].z;
      this.outpostGate = this.makeGate(gz, 1, 0xff3a28);
      const [x0, x1, cx] = this.spanAt(gz + 12);
      for (const f of [0.18, 0.82]) this.gens.push(new THREE.Vector3(x0 + (x1 - x0) * f, 0, gz + 10 + r() * 4));
      // barricade lines and floodlights in front of the barrier
      for (let k = 0; k < 7; k++) { const b = prop('barrier'); if (!b) break; const x = cx + (k - 3) * 4.2 + (r() - 0.5), z = gz + 22 + (k % 2) * 1.5; if (this.distAt(x, z) > -2) continue; b.position.set(x, 0, z); b.rotation.y = (r() - 0.5) * 0.4; this.scene.add(b); this.rocks.push({ x, z, r: 1.1, h: 1.3 }); }
      for (const s of [-1, 1]) { const m = prop('mast'); if (m) { m.position.set(cx + s * 9, 0, gz - 6); m.scale.setScalar(0.9); this.scene.add(m); this.rocks.push({ x: cx + s * 9, z: gz - 6, r: 1, h: 7 }); }
        const sl = new THREE.SpotLight(0xfff0d0, 0, 70, 0.32, 0.5, 1.2); sl.position.set(cx + s * 9, 7.2, gz - 6); sl.target.position.set(cx, 0, gz + 20); this.scene.add(sl, sl.target); this.floods.push(sl);
        const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xfff0d0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); lamp.position.set(cx + s * 9, 7.3, gz - 6); lamp.scale.setScalar(2.2); this.scene.add(lamp); }
    }
    // leftovers of the first sortie: rimmed craters, torn plates, snapped barrels, spent casings
    { const jm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.3 });
      const kinds = ['crater0', 'crater1', 'plate0', 'plate1', 'plate2', 'barrel', 'casings'];
      const ims: Record<string, THREE.InstancedMesh> = {};
      for (const k of kinds) { const pm = propMesh(k); if (!pm) continue; const cm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }); cm.color.setRGB(...WALL_TINT[ST.walls].crater);
        const im = new THREE.InstancedMesh(pm.geometry, k.startsWith('crater') ? cm : jm, 120); im.count = 0; im.castShadow = !k.startsWith('crater'); im.receiveShadow = true; this.scene.add(im); ims[k] = im; }
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tilt = new THREE.Quaternion();
      const put = (k: string, x: number, z: number, s: number, y = 0, lean = 0) => { const im = ims[k]; if (!im || im.count >= 120) return; q.setFromAxisAngle(up, r() * 6.28); if (lean) q.multiply(tilt.setFromAxisAngle(new THREE.Vector3(1, 0, 0), lean)); im.setMatrixAt(im.count++, m4.compose(ps.set(x, y, z), q, sc.set(s, s, s))); };
      const spot = (t0: number, t1: number, spread = 0.8): [number, number] | null => { for (let k = 0; k < 8; k++) { const p = this.routeAt(t0 + r() * (t1 - t0)); const x = p.x + (r() - 0.5) * p.w * spread, z = p.z + (r() - 0.5) * 8; if (this.distAt(x, z) < -2 && !this.rockAt(x, z, 2.5)) return [x, z]; } return null; };
      for (let i = 0; i < 46; i++) { const s = spot(0.04, 0.97); if (!s) continue; const k = 1.6 + r() * 2.4; put(r() < 0.5 ? 'crater0' : 'crater1', s[0], s[1], k, -0.05); this.scorch.add(s[0], s[1], k * 1.6, r() * 6); }
      for (let i = 0; i < 160; i++) { const wf = r() < 0.55, s = wf ? spot(0.5, 0.72, 1.0) : spot(0.05, 0.97); if (!s) continue;
        const roll = r(); if (roll < 0.5) put('plate' + Math.floor(r() * 3), s[0], s[1], 0.8 + r() * 1.2, -0.1, (r() - 0.5) * 0.5); else if (roll < 0.75) put('barrel', s[0], s[1], 0.9 + r() * 0.5, 0, (r() - 0.5) * 0.3); else put('casings', s[0], s[1], 1 + r() * 0.6); }
      for (const im of Object.values(ims)) im.instanceMatrix.needsUpdate = true;
      // flares stuck in the sand along the way: red sputtering glows (the nearest also lights the ground)
      for (let i = 0; i < 26; i++) { const s = spot(0.02, 0.95, 0.9); if (!s) continue; this.flares.push(new THREE.Vector3(s[0], 0.3, s[1])); }
      const fm = new THREE.SpriteMaterial({ map: glowTex(), color: 0xff3a20, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
      for (const f of this.flares) { const sp = new THREE.Sprite(fm); sp.position.copy(f); sp.scale.setScalar(1.4); this.scene.add(sp); this.flareSprites.push(sp); }
    }
    // the Kiln: braziers ring the commander's basin; the way back seals once the fight starts
    { const b = this.bossPos;
      for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; const x = b.x + Math.cos(a) * 22, z = b.z + Math.sin(a) * 15; if (this.distAt(x, z) > -1.5) continue; const lit = WALL_TINT[ST.walls].braziers; const o = prop(lit ? 'brazier' : 'lamp'); if (!o) break; o.position.set(x, 0, z); if (!lit) o.rotation.y = Math.atan2(b.x - x, b.z - z) + Math.PI; this.scene.add(o); if (lit) this.fires.push({ x, y: 3.7, z, s: 0.55 }); else { const g = prop('lamp_glow'); if (g) { g.position.copy(o.position); g.rotation.copy(o.rotation); this.scene.add(g); } } this.rocks.push({ x, z, r: 0.8, h: 3.8 }); }
      this.arenaGate = this.makeGate(b.z + 30, -1, 0xff7a20); this.arenaGate.closed = false; this.arenaGate.fade = 0;
    }
  }
  /** Old boost-skid loops on the sand, like a battle has already raged here. */
  private seedMarks() {
    const r = rng(5 + ST.seed * 1013);
    for (let n = 0; n < 70; n++) { const p = this.route[Math.floor(r() * (this.route.length - 10))]; const x = p.x + (r() - 0.5) * p.w * 0.8, z = p.z + (r() - 0.5) * 8; if (this.distAt(x, z) < -2) this.scorch.add(x, z, 1.6 + r() * 2.6, r() * 6); }
    for (let n = 0; n < 170; n++) {
      const k = Math.floor(r() * (this.route.length - 20)), p = this.route[k];
      let x = p.x + (r() - 0.5) * p.w * 0.8, z = p.z + (r() - 0.5) * 10, a = r() * 6.28, turn = (r() - 0.5) * 0.22;
      const len = Math.floor(25 + r() * 45), gap = 0.35 + r() * 0.3, str = 0.5 + r() * 0.5;
      for (let s = 0; s < len; s++) {
        const nx = x + Math.sin(a) * 1.1, nz = z + Math.cos(a) * 1.1;
        if (this.distAt(nx, nz) > -1 || this.rockAt(nx, nz, 0.5)) break;
        const f = Math.sin(Math.PI * (s + 0.5) / len) * str * (0.75 + r() * 0.25);
        for (const side of [-gap, gap]) {
          const sx = Math.cos(a), sz = -Math.sin(a), j = (r() - 0.5) * 0.06;
          this.oldMarks.add(x + sx * (side + j), z + sz * (side + j), nx + sx * side, nz + sz * side, 0.26 + f * 0.3 + r() * 0.1, 0.5 * f, 0.02);
        }
        x = nx; z = nz; a += turn; turn += (r() - 0.5) * 0.04;
      }
    }
  }

  // ------------------------------------------------------------------ queries
  private sample(arr: Float32Array, x: number, z: number) {
    const fx = (x - this.minX) / CELL, fz = (this.maxZ - z) / CELL;
    const i = Math.max(0, Math.min(this.nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(this.nz - 2, Math.floor(fz)));
    const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fz - j));
    const a = arr[this.idx(i, j)], b = arr[this.idx(i + 1, j)], c = arr[this.idx(i, j + 1)], d = arr[this.idx(i + 1, j + 1)];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  heightAt(x: number, z: number) { return this.sample(this.hgt, x, z); }
  saltAt(x: number, z: number) { return this.sample(this.salt, x, z); }
  /** Standing height on lookout ledges and their ramps (0 elsewhere). */
  groundY(x: number, z: number) {
    for (const L of this.ledges) {
      const dx = x - L.x, dz = z - L.z; if (dx * dx + dz * dz > 200) continue;
      const c = Math.cos(L.yaw), s = Math.sin(L.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (lx * lx + lz * lz < 4.7 * 4.7) return L.h;
      if (Math.abs(lx) < 2.2 && lz > 3.6 && lz < 12.7) return L.h * Math.min(1, (12.7 - lz) / 8.8);
    }
    return 0;
  }
  /** The ledge the point stands on, if any. */
  ledgeAt(x: number, z: number) { for (const L of this.ledges) if (Math.hypot(x - L.x, z - L.z) < 4.8) return L; return null; }
  distAt(x: number, z: number) { return this.sample(this.dist, x, z); }
  rockAt(x: number, z: number, pad = 0): Rock | null { for (const r of this.rocks) { if (Math.abs(r.z - z) > 12) continue; if (Math.hypot(r.x - x, r.z - z) < r.r + pad) return r; } return null; }
  /** Is this point inside a wall or outcrop (for a body of radius rad)? */
  blocked(x: number, z: number, rad = 1) { return this.distAt(x, z) > -rad * 0.6 || !!this.rockAt(x, z, rad); }
  /** Push a body out of cliffs and outcrops. */
  collide(p: { x: number; z: number }, rad: number, y = 0) {
    for (let it = 0; it < 2; it++) {
      const d = this.distAt(p.x, p.z) + rad * 0.6;
      if (d > 0) { const e = 0.5, gx = this.distAt(p.x + e, p.z) - this.distAt(p.x - e, p.z), gz = this.distAt(p.x, p.z + e) - this.distAt(p.x, p.z - e), l = Math.hypot(gx, gz) || 1; p.x -= (gx / l) * d; p.z -= (gz / l) * d; }
    }
    for (const r of this.rocks) {
      if (Math.abs(r.z - p.z) > 12) continue;
      if (y > 0 && !r.brk && r.h < y + 0.2) continue; // hopped over it
      const dx = p.x - r.x, dz = p.z - r.z, l = Math.hypot(dx, dz), min = r.r + rad;
      if (l < min && l > 0.001) { p.x = r.x + (dx / l) * min; p.z = r.z + (dz / l) * min; }
    }
    for (const g of this.gates) {
      if (!g.closed || p.x < g.x0 - 2 || p.x > g.x1 + 2) continue;
      if (g.keep > 0 && p.z < g.z + rad && p.z > g.z - 4) p.z = g.z + rad;
      if (g.keep < 0 && p.z > g.z - rad && p.z < g.z + 4) p.z = g.z - rad;
    }
  }
  /** Does a shot at height y hit the scenery here? */
  solid(x: number, y: number, z: number) {
    if (this.heightAt(x, z) > y) return true;
    for (const g of this.gates) if (g.closed && y < 5 && x > g.x0 && x < g.x1 && Math.abs(z - g.z) < 0.6) return true;
    const r = this.rockAt(x, z, 0); return !!r && y < r.h;
  }
  /** Clear line of fire between two points (at shoulder height)? */
  lineClear(x0: number, z0: number, x1: number, z1: number) {
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(l / 1.5);
    for (let i = 1; i < n; i++) { const t = i / n; if (this.solid(x0 + (x1 - x0) * t, 1.8, z0 + (z1 - z0) * t)) return false; }
    return true;
  }
  /** 0 at the landing zone, 1 at the extraction beacon. */
  progress(x: number, z: number) {
    let best = 0, bd = 1e9;
    for (let i = 0; i < this.route.length; i++) { const p = this.route[i]; if (Math.abs(p.z - z) > 40) continue; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best / (this.route.length - 1);
  }
  routeAt(t: number) { return this.route[Math.max(0, Math.min(this.route.length - 1, Math.round(t * (this.route.length - 1))))]; }
  reveal(x: number, z: number, r = 30) {
    const W = Math.ceil(this.nx / 4);
    const ci = Math.floor((x - this.minX) / (CELL * 4)), cj = Math.floor((this.maxZ - z) / (CELL * 4)), rr = Math.ceil(r / (CELL * 4));
    for (let j = cj - rr; j <= cj + rr; j++) for (let i = ci - rr; i <= ci + rr; i++) if (i >= 0 && j >= 0 && i < W && j < Math.ceil(this.nz / 4) && (i - ci) ** 2 + (j - cj) ** 2 <= rr * rr) this.explored[j * W + i] = 1;
  }
}

// ------------------------------------------------------------------ terrain material
// Lit ground: cracked salt flat, rippled sand and rough grit blended by weights per vertex, each with its
// own normal map in world space (so the moon rakes across the cracks and ripples), plus large soft
// variation so the tiling never shows from the high camera.
import saltA from '../assets/tex/salt_a.jpg';
import saltN from '../assets/tex/salt_n.jpg';
import sandA from '../assets/tex/sand_a.jpg';
import sandN from '../assets/tex/sand_n.jpg';
import gritA from '../assets/tex/grit_a.jpg';
import gritN from '../assets/tex/grit_n.jpg';
import macroA from '../assets/tex/macro_a.jpg';
function tex(url: string, srgb: boolean) {
  const t = new THREE.TextureLoader().load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}
function terrainMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: ST.walls === 'ice' ? 0.7 : 0.92, metalness: 0 });
  const G = ST.ground, v3s = (c: number[]) => `vec3(${c.map(x => x.toFixed(4)).join(', ')})`;
  const U = { tMacro: { value: tex(macroA, true) }, tSaltA: { value: tex(saltA, true) }, tSaltN: { value: tex(saltN, false) }, tSandA: { value: tex(sandA, true) }, tSandN: { value: tex(sandN, false) }, tGritA: { value: tex(gritA, true) }, tGritN: { value: tex(gritN, false) }, tVar: { value: blob() } , uCloudT: CLOUD_T, uCloudK: CLOUD_K };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSalt; attribute float aRock; varying float vSalt; varying float vRock; varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSalt = aSalt; vRock = aRock; vWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uCloudT; uniform float uCloudK; uniform sampler2D tMacro, tSaltA, tSaltN, tSandA, tSandN, tGritA, tGritN; varying float vSalt; varying float vRock; varying vec3 vWP;
        vec3 gW; vec3 gN;
        // two rotated samples of a tile, blended, to hide repeats
        vec4 tri(sampler2D t, vec2 uv) { vec2 r = mat2(0.8, -0.6, 0.6, 0.8) * uv * 0.73 + 0.37; return mix(texture2D(t, uv), texture2D(t, r), 0.35); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 uS = vWP.xz / 26.0, uD = vWP.xz / 11.0, uG = vWP.xz / 8.0;
          float wSalt = vSalt * (1.0 - vRock), wRock = vRock, wSand = (1.0 - vSalt) * (1.0 - vRock);
          vec2 uS2 = mat2(0.6, -0.8, 0.8, 0.6) * vWP.xz / 17.0;
          float big = smoothstep(0.35, 0.65, texture2D(tMacro, vWP.xz / 260.0 + 0.3).g);
          // each ground texture normalised to the same average brightness, then tinted: the materials differ
          // in pattern and hue, never in overall value (unequal values read as dirty smudges from above)
          vec3 sa = mix(texture2D(tSaltA, uS).rgb, texture2D(tSaltA, uS2).rgb, big) / 0.398;
          sa = mix(vec3(dot(sa, vec3(0.33))), sa, ${G.sat.toFixed(3)});
          { float lu = dot(sa, vec3(0.33)); sa *= mix(0.4, 1.12, smoothstep(0.45, 1.0, lu)); }
          sa *= ${v3s(G.salt)};
          vec3 sd = tri(tSandA, uD).rgb / 0.306; sd = mix(vec3(dot(sd, vec3(0.33))), sd, ${Math.min(1, G.sat * 1.82).toFixed(3)}) * ${v3s(G.sand)};
          vec3 gr = tri(tGritA, uG).rgb / 0.232; gr = mix(vec3(dot(gr, vec3(0.33))), gr, ${Math.min(1, G.sat * 1.82).toFixed(3)}) * ${v3s(G.grit)};
          vec3 a = sa * wSalt + sd * wSand + gr * wRock;
          a *= 0.77 + (texture2D(tMacro, vWP.xz / 31.0).g - 0.79) * 0.25;
          a *= 1.0 - smoothstep(0.55, 0.85, texture2D(tMacro, vWP.xz / 210.0 + vec2(uCloudT * 0.004, uCloudT * 0.0015)).r) * uCloudK;
          vec3 n = (mix(texture2D(tSaltN, uS).rgb, texture2D(tSaltN, uS2).rgb, big) * 2.0 - 1.0) * wSalt + ((tri(tSandN, uD).rgb * 2.0 - 1.0) - vec3(-0.005, -0.179, 0.0)) * vec3(0.7, 0.7, 1.0) * wSand + (tri(tGritN, uG).rgb * 2.0 - 1.0) * vec3(0.35, 0.35, 1.0) * wRock;
          gN = n;
          diffuseColor.rgb *= a * 0.82;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 nw = normalize((inverse(viewMatrix) * vec4(normal, 0.0)).xyz);
          vec3 T = normalize(vec3(1.0, 0.0, 0.0) - nw * nw.x), B = normalize(cross(T, nw));
          vec3 pn = normalize(T * gN.x * 1.0 - B * gN.y * 1.0 + nw * max(0.2, gN.z));
          normal = normalize((viewMatrix * vec4(pn, 0.0)).xyz);
        }`);
  };
  return m;
}
// ------------------------------------------------------------------ skid marks (ring buffer of thin quads)
export class Marks {
  private geo: THREE.BufferGeometry; private pos: Float32Array; private col: Float32Array; private n = 0;
  constructor(scene: THREE.Scene, private max: number) {
    this.pos = new Float32Array(max * 4 * 3); this.col = new Float32Array(max * 4 * 4);
    const idx = new Uint32Array(max * 6); for (let i = 0; i < max; i++) { const b = i * 4; idx.set([b, b + 1, b + 2, b + 2, b + 1, b + 3], i * 6); }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4)); this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.frustumCulled = false; m.renderOrder = 1; scene.add(m);
  }
  add(x0: number, z0: number, x1: number, z1: number, w: number, a: number, c = 0.03) {
    const i = this.n % this.max; this.n++;
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * w * 0.5, nz = (dx / l) * w * 0.5, y = 0.04;
    this.pos.set([x0 + nx, y, z0 + nz, x0 - nx, y, z0 - nz, x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz], i * 12);
    for (let k = 0; k < 4; k++) this.col.set([c, c, c * 1.15, Math.min(1, a * 1.3)], (i * 4 + k) * 4);
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true; (this.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}

// ------------------------------------------------------------------ scorch decals
export class Decals {
  private mesh: THREE.InstancedMesh; private n = 0; private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private Y = new THREE.Vector3(0, 1, 0);
  constructor(scene: THREE.Scene, private max: number) {
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false, color: 0x000000, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -3 }), max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; scene.add(this.mesh);
  }
  add(x: number, z: number, s: number, rot = 0) {
    const i = this.n % this.max; this.n++;
    this.q.setFromAxisAngle(this.Y, rot);
    this.mesh.setMatrixAt(i, this.m4.compose(new THREE.Vector3(x, 0.05, z), this.q, new THREE.Vector3(s, 1, s * 0.85)));
    this.mesh.count = Math.min(this.max, this.n); this.mesh.instanceMatrix.needsUpdate = true;
  }
}
