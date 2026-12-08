// The zone: a long night desert route carved between mesa cliffs (always heading forward, never back),
// with rock outcrops for cover, side clearings, wrecks, pylons and old skid marks. Also the ground
// queries the game uses: height, walls, line of fire, and progress along the route.
import * as THREE from 'three';
import { part, toon, grp, glowMat } from './render/toon';
import { sandTex, saltTex, rockTex, blob } from './render/textures';
import { Mech, Crawler } from './render/mechs';

export const CELL = 2;
export interface RoutePt { x: number; z: number; w: number }
export interface Rock { x: number; z: number; r: number; h: number }

/** Seeded random numbers, so the zone is the same every visit. */
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function vnoise(seed: number) {
  const r = rng(seed), P = new Float32Array(512); for (let i = 0; i < 512; i++) P[i] = r();
  const h = (x: number, y: number) => P[((x * 73856093) ^ (y * 19349663)) & 511];
  return (x: number, y: number) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi; const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v; };
}

// Control points of the route: z only ever decreases (the way on is always ahead, up the screen).
const CONTROL: [number, number, number][] = [
  [0, 30, 30], [-6, -30, 26], [-14, -80, 30], [18, -135, 40], [52, -190, 28], [58, -245, 30],
  [34, -300, 40], [-12, -350, 28], [-48, -405, 44], [-50, -465, 30], [-16, -520, 26], [22, -575, 32],
  [30, -630, 30], [4, -690, 52], [0, -742, 16], [0, -770, 16],
];

export class World {
  scene: THREE.Scene;
  minX = -150; maxX = 150; minZ = -800; maxZ = 70;
  nx: number; nz: number; hgt: Float32Array; dist: Float32Array;
  route: RoutePt[] = []; rocks: Rock[] = []; pockets: { x: number; z: number; r: number }[] = [];
  marks: Marks; scorch: Decals;
  start = new THREE.Vector3(0, 0, 22);
  waypoint = new THREE.Vector3(); exit = new THREE.Vector3(0, 0, -748); bossPos = new THREE.Vector3(0, 0, -690);
  fires: { x: number; y: number; z: number; s: number }[] = [];
  beaconLight!: THREE.Mesh; exitBeam!: THREE.Mesh; exitRing!: THREE.Mesh; wpRing!: THREE.Mesh;
  explored: Uint8Array;

  constructor(scene: THREE.Scene, quality: 'high' | 'low') {
    this.scene = scene;
    this.nx = Math.round((this.maxX - this.minX) / CELL) + 1; this.nz = Math.round((this.maxZ - this.minZ) / CELL) + 1;
    this.hgt = new Float32Array(this.nx * this.nz); this.dist = new Float32Array(this.nx * this.nz);
    this.explored = new Uint8Array(Math.ceil(this.nx / 4) * Math.ceil(this.nz / 4));
    this.buildRoute();
    this.buildField();
    this.buildTerrain(quality);
    this.buildRocks();
    this.marks = new Marks(scene, 7000);
    this.scorch = new Decals(scene, 160);
    this.buildProps();
    this.seedMarks();
  }

  // ------------------------------------------------------------------ layout
  private buildRoute() {
    const curve = new THREE.CatmullRomCurve3(CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5);
    const pts = curve.getSpacedPoints(420);
    const wAt = (z: number) => { for (let i = 0; i < CONTROL.length - 1; i++) { const a = CONTROL[i], b = CONTROL[i + 1]; if (z <= a[1] && z >= b[1]) { const t = (a[1] - z) / (a[1] - b[1]); const s = t * t * (3 - 2 * t); return a[2] + (b[2] - a[2]) * s; } } return 20; };
    this.route = pts.map(p => ({ x: p.x, z: p.z, w: wAt(p.z) }));
    const r = rng(11);
    // side clearings, off to one side of the way (never behind it)
    for (let i = 40; i < this.route.length - 70; i += 34 + Math.floor(r() * 16)) {
      const p = this.route[i], q = this.route[Math.min(this.route.length - 1, i + 4)];
      const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1; const nx = -dz / l, nz = dx / l;
      const side = r() < 0.5 ? -1 : 1, rad = 9 + r() * 6;
      this.pockets.push({ x: p.x + nx * side * (p.w * 0.5 + rad * 0.55), z: p.z + nz * side * (p.w * 0.5 + rad * 0.55) - 4, r: rad });
    }
    this.waypoint.set(this.route[200].x, 0, this.route[200].z);
    // rock outcrops for cover, leaving a clear lane
    for (let i = 18; i < this.route.length - 50; i += 9 + Math.floor(r() * 8)) {
      if (Math.abs(i - 200) < 10) continue;
      const p = this.route[i];
      const off = (r() < 0.5 ? -1 : 1) * (0.12 + r() * 0.26) * p.w;
      const q = this.route[i + 2], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
      const rad = 2.2 + r() * Math.min(5, p.w * 0.12);
      this.rocks.push({ x: p.x - (dz / l) * off, z: p.z + (dx / l) * off, r: rad, h: 2.2 + r() * 2.8 });
    }
  }
  private idx(i: number, j: number) { return j * this.nx + i; }
  private buildField() {
    const n1 = vnoise(3), n2 = vnoise(8);
    for (let j = 0; j < this.nz; j++) {
      const z = this.maxZ - j * CELL;
      for (let i = 0; i < this.nx; i++) {
        const x = this.minX + i * CELL;
        let d = 1e9;
        for (const p of this.route) { if (Math.abs(p.z - z) > 70) continue; const e = Math.hypot(x - p.x, z - p.z) - p.w * 0.5; if (e < d) d = e; }
        for (const p of this.pockets) { const e = Math.hypot(x - p.x, z - p.z) - p.r; if (e < d) d = e; }
        // wobble the cliff line so it reads as natural rock
        d += (n1(x * 0.08, z * 0.08) - 0.5) * 5 + (n2(x * 0.3, z * 0.3) - 0.5) * 1.4;
        this.dist[this.idx(i, j)] = d;
        const top = 7 + n1(x * 0.03 + 9, z * 0.03) * 6;
        const k = Math.max(0, Math.min(1, d / 4.5));
        this.hgt[this.idx(i, j)] = d <= 0 ? 0 : top * (k * k * (3 - 2 * k)) + (d > 4.5 ? (n2(x * 0.15, z * 0.15) - 0.5) * 1.6 : 0);
      }
    }
  }
  private buildTerrain(quality: 'high' | 'low') {
    // chunks along z so the camera only draws what is near
    const chunkRows = 40;
    const mat = terrainMaterial();
    const nSalt = vnoise(21), nTone = vnoise(5);
    for (let j0 = 0; j0 < this.nz - 1; j0 += chunkRows) {
      const j1 = Math.min(this.nz - 1, j0 + chunkRows);
      const rows = j1 - j0 + 1;
      const pos = new Float32Array(rows * this.nx * 3), col = new Float32Array(rows * this.nx * 3), salt = new Float32Array(rows * this.nx), rock = new Float32Array(rows * this.nx);
      const c = new THREE.Color();
      for (let jj = 0; jj < rows; jj++) for (let i = 0; i < this.nx; i++) {
        const j = j0 + jj, k = jj * this.nx + i, x = this.minX + i * CELL, z = this.maxZ - j * CELL, h = this.hgt[this.idx(i, j)], d = this.dist[this.idx(i, j)];
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        const s = Math.max(0, Math.min(1, (nSalt(x * 0.025, z * 0.025) - 0.45) * 5));
        salt[k] = s;
        const cliff = Math.max(0, Math.min(1, d / 1.5)) * (d < 6 ? 1 : 0.55);
        rock[k] = d > 0 ? Math.min(1, cliff * 1.2) : 0;
        const tone = 0.88 + nTone(x * 0.05, z * 0.05) * 0.24;
        if (d <= 0) c.setHex(0x8e8494).lerp(new THREE.Color(0x8c94ac), s).multiplyScalar(tone);
        else if (d < 5) c.setHex(0x9c6e62).multiplyScalar(0.8 + 0.2 * tone);
        else c.setHex(0x6a5258).multiplyScalar(tone);
        // a painted ink line along each cliff's top lip and a dark foot where it meets the sand
        if (d > 3.9 && d < 5.2) c.multiplyScalar(0.22);
        else if (d > -0.8 && d < 0.6) c.multiplyScalar(0.55);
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
    const mat = toon(0xa07a6a, 0, rockTex()), top = toon(0xb89480), r = rng(41);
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
  private buildProps() {
    const r = rng(77);
    // wrecks of an earlier battle: frames and crawlers, some still burning
    for (let i = 0; i < 14; i++) {
      const k = 12 + Math.floor(r() * (this.route.length - 70)), p = this.route[k];
      const off = (r() - 0.5) * p.w * 0.7, x = p.x + off, z = p.z + (r() - 0.5) * 6;
      if (this.rockAt(x, z, 4) || this.distAt(x, z) > -3) continue;
      if (r() < 0.6) { const m = new Mech('graul', 1); m.wreck(); m.root.position.set(x, 0, z); m.root.rotation.y = r() * 6.28; this.scene.add(m.root); }
      else { const c = new Crawler(); c.burnt(); c.root.position.set(x, -0.2, z); c.root.rotation.set(0.1, r() * 6.28, (r() - 0.5) * 0.3); c.turret.rotation.y = r() * 3; this.scene.add(c.root); }
      this.scorch.add(x, z, 6 + r() * 4, r() * 6);
      if (r() < 0.6) this.fires.push({ x, y: 1.2, z, s: 0.7 + r() * 0.6 });
    }
    // a line of power pylons with sagging cables, crossing the dry sea
    const poleM = toon(0x34323a);
    let prev: THREE.Vector3 | null = null;
    const cable: number[] = [];
    for (let i = 6; i < this.route.length - 30; i += 7) {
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
    tower.add(part(new THREE.CylinderGeometry(0.35, 0.7, 7, 6), toon(0x4a5260), 0.07)).position.y = 3.5;
    tower.add(part(new THREE.BoxGeometry(1.6, 0.8, 1.6), toon(0xd8682a), 0.06)).position.y = 7.2;
    this.beaconLight = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), glowMat(0x60ffb0, 1)); this.beaconLight.position.y = 8; tower.add(this.beaconLight);
    this.wpRing = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.8, 40), glowMat(0x60ffb0, 0.35)); this.wpRing.rotation.x = -Math.PI / 2; this.wpRing.position.set(w.x, 0.06, w.z); this.scene.add(this.wpRing);
    // extraction beacon at the far end
    const ex = this.exit;
    this.exitRing = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.4, 40), glowMat(0xffc040, 0.25)); this.exitRing.rotation.x = -Math.PI / 2; this.exitRing.position.set(ex.x, 0.06, ex.z); this.scene.add(this.exitRing);
    this.exitBeam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, 40, 20, 1, true), glowMat(0xffc040, 0.0)); this.exitBeam.position.set(ex.x, 20, ex.z); this.scene.add(this.exitBeam);
    for (const s of [-1, 1]) { const pl = grp(this.scene, ex.x + s * 5.5, 0, ex.z); pl.add(part(new THREE.BoxGeometry(1, 3, 1), toon(0x4a5260), 0.06)).position.y = 1.5; const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), glowMat(0xffc040, 1)); lamp.position.y = 3.2; pl.add(lamp); }
  }
  /** Old boost-skid loops on the sand, like a battle has already raged here. */
  private seedMarks() {
    const r = rng(5);
    for (let n = 0; n < 60; n++) {
      const k = Math.floor(r() * (this.route.length - 20)), p = this.route[k];
      let x = p.x + (r() - 0.5) * p.w * 0.8, z = p.z + (r() - 0.5) * 10, a = r() * 6.28, turn = (r() - 0.5) * 0.12;
      for (let s = 0; s < 40 + r() * 60; s++) {
        const nx = x + Math.sin(a) * 1.2, nz = z + Math.cos(a) * 1.2;
        if (this.distAt(nx, nz) > -1 || this.rockAt(nx, nz, 0.5)) break;
        for (const side of [-0.45, 0.45]) this.marks.add(x + Math.cos(a) * side, z - Math.sin(a) * side, nx + Math.cos(a) * side, nz - Math.sin(a) * side, 0.32, 0.35);
        x = nx; z = nz; a += turn; turn += (r() - 0.5) * 0.02;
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
  distAt(x: number, z: number) { return this.sample(this.dist, x, z); }
  rockAt(x: number, z: number, pad = 0): Rock | null { for (const r of this.rocks) { if (Math.abs(r.z - z) > 12) continue; if (Math.hypot(r.x - x, r.z - z) < r.r + pad) return r; } return null; }
  /** Is this point inside a wall or outcrop (for a body of radius rad)? */
  blocked(x: number, z: number, rad = 1) { return this.distAt(x, z) > -rad * 0.6 || !!this.rockAt(x, z, rad); }
  /** Push a body out of cliffs and outcrops. */
  collide(p: { x: number; z: number }, rad: number) {
    for (let it = 0; it < 2; it++) {
      const d = this.distAt(p.x, p.z) + rad * 0.6;
      if (d > 0) { const e = 0.5, gx = this.distAt(p.x + e, p.z) - this.distAt(p.x - e, p.z), gz = this.distAt(p.x, p.z + e) - this.distAt(p.x, p.z - e), l = Math.hypot(gx, gz) || 1; p.x -= (gx / l) * d; p.z -= (gz / l) * d; }
    }
    for (const r of this.rocks) {
      if (Math.abs(r.z - p.z) > 12) continue;
      const dx = p.x - r.x, dz = p.z - r.z, l = Math.hypot(dx, dz), min = r.r + rad;
      if (l < min && l > 0.001) { p.x = r.x + (dx / l) * min; p.z = r.z + (dz / l) * min; }
    }
  }
  /** Does a shot at height y hit the scenery here? */
  solid(x: number, y: number, z: number) {
    if (this.heightAt(x, z) > y) return true;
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
function terrainMaterial(): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: terrainRamp() });
  m.onBeforeCompile = sh => {
    sh.uniforms.tSand = { value: sandTex() }; sh.uniforms.tSalt = { value: saltTex() }; sh.uniforms.tRock = { value: rockTex() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSalt; attribute float aRock; varying float vSalt; varying float vRock; varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSalt = aSalt; vRock = aRock; vWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tSand; uniform sampler2D tSalt; uniform sampler2D tRock; varying float vSalt; varying float vRock; varying vec3 vWP;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 sd = texture2D(tSand, vWP.xz / 15.0).rgb;
        vec3 st = texture2D(tSalt, vWP.xz / 20.0).rgb;
        vec3 rk = texture2D(tRock, vec2((vWP.x + vWP.z) * 0.04, vWP.y * 0.09)).rgb;
        vec3 det = mix(mix(sd, st, vSalt), rk, vRock);
        diffuseColor.rgb *= det * 1.05;`);
  };
  return m;
}
let tRamp: THREE.DataTexture | null = null;
function terrainRamp() {
  if (tRamp) return tRamp;
  const d = new Uint8Array([110, 110, 110, 255, 175, 175, 175, 255, 235, 235, 235, 255, 255, 255, 255, 255]);
  tRamp = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat); tRamp.minFilter = tRamp.magFilter = THREE.NearestFilter; tRamp.needsUpdate = true;
  return tRamp;
}

// ------------------------------------------------------------------ skid marks (ring buffer of thin quads)
export class Marks {
  private geo: THREE.BufferGeometry; private pos: Float32Array; private col: Float32Array; private n = 0;
  constructor(scene: THREE.Scene, private max: number) {
    this.pos = new Float32Array(max * 4 * 3); this.col = new Float32Array(max * 4 * 4);
    const idx = new Uint32Array(max * 6); for (let i = 0; i < max; i++) { const b = i * 4; idx.set([b, b + 1, b + 2, b + 2, b + 1, b + 3], i * 6); }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4)); this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.frustumCulled = false; m.renderOrder = 1; scene.add(m);
  }
  add(x0: number, z0: number, x1: number, z1: number, w: number, a: number) {
    const i = this.n % this.max; this.n++;
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * w * 0.5, nz = (dx / l) * w * 0.5, y = 0.04;
    this.pos.set([x0 + nx, y, z0 + nz, x0 - nx, y, z0 - nz, x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz], i * 12);
    for (let k = 0; k < 4; k++) this.col.set([0.06, 0.05, 0.08, a], (i * 4 + k) * 4);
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
