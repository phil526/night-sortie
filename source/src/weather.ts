// 0.19.0: falling weather around the frame: snow on the White Shelf, rain in the Green Dark, ash over
// Fallen City, drifting lit pollen inside the Cylinder. A box of particles follows the player and wraps.
import * as THREE from 'three';
import type { Weather as Kind } from './stages';
import { glow as glowTex } from './render/textures';

const BX = 90, BY = 34, BZ = 80;
export class Weather {
  private pos: Float32Array; private vel: Float32Array; private n = 0; private obj: THREE.Points | THREE.LineSegments | null = null;
  private mat: THREE.PointsMaterial | THREE.LineBasicMaterial | null = null; private base = 0.8;
  constructor(scene: THREE.Scene, private kind: Kind, quality: 'high' | 'low') {
    const lo = quality === 'low';
    this.n = kind === 'snow' ? (lo ? 900 : 2200) : kind === 'rain' ? (lo ? 700 : 1800) : kind === 'ash' ? (lo ? 700 : 1600) : kind === 'motes' ? (lo ? 220 : 420) : 0;
    const line = kind === 'rain';
    this.pos = new Float32Array(this.n * (line ? 6 : 3)); this.vel = new Float32Array(this.n * 3);
    if (!this.n) return;
    for (let i = 0; i < this.n; i++) this.spawn(i, 0, 0, true);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    if (line) { this.base = 0.32; this.mat = new THREE.LineBasicMaterial({ color: 0xa8c0d0, transparent: true, opacity: this.base, depthWrite: false }); this.obj = new THREE.LineSegments(g, this.mat); }
    else {
      const col = kind === 'snow' ? 0xf0f6ff : kind === 'ash' ? 0x9a948e : 0xd8f0a0, size = kind === 'snow' ? 0.32 : kind === 'ash' ? 0.26 : 0.34;
      this.base = kind === 'motes' ? 0.9 : 0.85;
      this.mat = new THREE.PointsMaterial({ color: col, size, map: glowTex(), transparent: true, opacity: this.base, depthWrite: false, blending: kind === 'motes' ? THREE.AdditiveBlending : THREE.NormalBlending });
      this.obj = new THREE.Points(g, this.mat);
    }
    this.obj.frustumCulled = false; this.obj.renderOrder = 5; scene.add(this.obj);
  }
  private spawn(i: number, px: number, pz: number, any: boolean) {
    const k = this.kind, x = px + (Math.random() - 0.5) * BX, z = pz + (Math.random() - 0.5) * BZ, y = any ? Math.random() * BY : BY;
    const v = this.vel;
    if (k === 'snow') { v[i * 3] = 1.5 + Math.random(); v[i * 3 + 1] = -(2 + Math.random() * 2); v[i * 3 + 2] = (Math.random() - 0.5); }
    else if (k === 'rain') { v[i * 3] = 2; v[i * 3 + 1] = -(26 + Math.random() * 8); v[i * 3 + 2] = 1; }
    else if (k === 'ash') { v[i * 3] = 0.8 + Math.random() * 0.6; v[i * 3 + 1] = -(0.5 + Math.random() * 0.8); v[i * 3 + 2] = (Math.random() - 0.5) * 0.6; }
    else { v[i * 3] = (Math.random() - 0.5) * 0.6; v[i * 3 + 1] = (Math.random() - 0.5) * 0.3; v[i * 3 + 2] = (Math.random() - 0.5) * 0.6; }
    this.set(i, x, k === 'motes' ? Math.random() * 6 + 0.3 : y, z);
  }
  private set(i: number, x: number, y: number, z: number) {
    const P = this.pos;
    if (this.kind === 'rain') { const v = this.vel, L = 0.045; P.set([x, y, z, x - v[i * 3] * L, y - v[i * 3 + 1] * L, z - v[i * 3 + 2] * L], i * 6); }
    else P.set([x, y, z], i * 3);
  }
  update(dt: number, px: number, pz: number, storm: number, t: number) {
    if (!this.obj || !this.mat) return;
    const P = this.pos, V = this.vel, st = this.kind === 'rain' ? 6 : 3, wind = 1 + storm * (this.kind === 'snow' ? 7 : 2);
    for (let i = 0; i < this.n; i++) {
      let x = P[i * st], y = P[i * st + 1], z = P[i * st + 2];
      x += V[i * 3] * wind * dt; y += V[i * 3 + 1] * dt; z += V[i * 3 + 2] * dt;
      if (this.kind === 'snow' || this.kind === 'ash') x += Math.sin(t * 1.3 + i) * 0.4 * dt;
      if (this.kind === 'motes') { y += Math.sin(t * 0.9 + i * 1.7) * 0.25 * dt; }
      if (y < 0 || x - px > BX / 2 || px - x > BX / 2 || z - pz > BZ / 2 || pz - z > BZ / 2 || (this.kind === 'motes' && y > 8)) { this.spawn(i, px, pz, y >= 0 && this.kind !== 'rain'); continue; }
      this.set(i, x, y, z);
    }
    (this.obj.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.mat.opacity = Math.min(1, this.base * (1 + storm * 0.8)) * (this.kind === 'motes' ? 0.75 + 0.25 * Math.sin(t * 2) : 1);
  }
}
