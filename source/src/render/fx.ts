// Effects: painted smoke and dust, fireballs, thruster glow, gold hit stars, tracers, rings and flash lights.
import * as THREE from 'three';
import { glow, softPuff, star, ring } from './textures';

const VS = `
attribute float aSize; attribute vec4 aCol; attribute float aRot;
varying vec4 vCol; varying float vRot;
uniform float uScale;
void main(){
  vCol = aCol; vRot = aRot;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.5, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
uniform sampler2D tMap; uniform vec3 uTint;
varying vec4 vCol; varying float vRot;
void main(){
  vec2 uv = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  uv = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y) + 0.5;
  vec4 t = texture2D(tMap, uv);
  gl_FragColor = vec4(pow(t.rgb * vCol.rgb, vec3(2.2)) * uTint, t.a * vCol.a);
  if (gl_FragColor.a < 0.01) discard;
}`;

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; s0: number; s1: number; r: number; g: number; b: number; r1: number; g1: number; b1: number; a: number; drag: number; grav: number; rot: number; spin: number }

export class Particles {
  points: THREE.Points; private ps: P[] = []; private pos: Float32Array; private size: Float32Array; private col: Float32Array; private rot: Float32Array;
  mat: THREE.ShaderMaterial;
  constructor(scene: THREE.Scene, tex: THREE.Texture, private max: number, additive: boolean, order: number) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.size = new Float32Array(max); this.col = new Float32Array(max * 4); this.rot = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1));
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { tMap: { value: tex }, uScale: { value: 400 }, uTint: { value: new THREE.Vector3(1, 1, 1) } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = order;
    scene.add(this.points);
  }
  get count() { return this.ps.length; }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, c0: number, c1: number, a = 1, drag = 1.5, grav = 0, spin = 0) {
    if (this.ps.length >= this.max) this.ps.shift();
    this.ps.push({ x, y, z, vx, vy, vz, life, max: life, s0, s1, r: ((c0 >> 16) & 255) / 255, g: ((c0 >> 8) & 255) / 255, b: (c0 & 255) / 255, r1: ((c1 >> 16) & 255) / 255, g1: ((c1 >> 8) & 255) / 255, b1: (c1 & 255) / 255, a, drag, grav, rot: Math.random() * 6.28, spin });
  }
  update(dt: number) {
    const ps = this.ps; let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]; p.life -= dt; if (p.life <= 0) continue;
      const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy = p.vy * k + p.grav * dt; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
      if (p.y < 0.05 && p.grav < 0) { p.y = 0.05; p.vy *= -0.3; }
      ps[w++] = p;
    }
    ps.length = w;
    for (let i = 0; i < w; i++) {
      const p = ps[i], t = 1 - p.life / p.max;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      this.size[i] = p.s0 + (p.s1 - p.s0) * Math.sqrt(t);
      const fadeIn = Math.min(1, t * 12), fadeOut = Math.min(1, (1 - t) * 2.5);
      this.col[i * 4] = p.r + (p.r1 - p.r) * t; this.col[i * 4 + 1] = p.g + (p.g1 - p.g) * t; this.col[i * 4 + 2] = p.b + (p.b1 - p.b) * t; this.col[i * 4 + 3] = p.a * fadeIn * fadeOut;
      this.rot[i] = p.rot;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, w);
    for (const n of ['position', 'aSize', 'aCol', 'aRot']) (g.getAttribute(n) as THREE.BufferAttribute).needsUpdate = true;
  }
  clear() { this.ps.length = 0; }
}

/** Flat quads redrawn every frame: tracers, rings, landing marks. */
class QuadPool {
  mesh: THREE.InstancedMesh; n = 0;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private s = new THREE.Vector3(); private p = new THREE.Vector3(); private c = new THREE.Color(); private e = new THREE.Euler();
  constructor(scene: THREE.Scene, tex: THREE.Texture | null, private max: number, additive: boolean, flat: boolean) {
    const geo = new THREE.PlaneGeometry(1, 1); if (flat) geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(x: number, y: number, z: number, sx: number, sz: number, yaw: number, col: number, k = 1, pitch = 0) {
    if (this.n >= this.max) return;
    this.e.set(pitch, yaw, 0, 'YXZ'); this.q.setFromEuler(this.e);
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(sx, 1, sz));
    this.mesh.setMatrixAt(this.n, this.m); this.c.setHex(col).multiplyScalar(k); this.mesh.setColorAt(this.n, this.c); this.n++;
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
}

export class Fx {
  smoke: Particles; glow: Particles; stars: Particles; fire: Particles;
  streaks: QuadPool; rings: QuadPool; marks: QuadPool;
  lights: { l: THREE.PointLight; t: number; max: number; i: number }[] = [];
  constructor(scene: THREE.Scene, quality: 'high' | 'low') {
    this.smoke = new Particles(scene, softPuff(), quality === 'high' ? 3200 : 1600, false, 4);
    this.smoke.mat.uniforms.uTint.value.set(0.78, 0.84, 1.0);
    this.fire = new Particles(scene, softPuff(), 900, true, 5);
    this.fire.mat.uniforms.uTint.value.set(2.4, 2.0, 1.6);
    this.glow = new Particles(scene, glow(), 1600, true, 7);
    this.glow.mat.uniforms.uTint.value.set(3, 3, 3);
    this.stars = new Particles(scene, star(), 300, true, 8);
    this.stars.mat.uniforms.uTint.value.set(2.5, 2.5, 2.5);
    this.streaks = new QuadPool(scene, glow(), 600, true, true);
    this.rings = new QuadPool(scene, ring(), 80, true, true);
    this.marks = new QuadPool(scene, ring(), 40, false, true);
    for (let i = 0; i < (quality === 'high' ? 5 : 2); i++) { const l = new THREE.PointLight(0xffa040, 0, 26, 1.6); scene.add(l); this.lights.push({ l, t: 0, max: 1, i: 0 }); }
  }
  setScale(s: number) { for (const p of [this.smoke, this.fire, this.glow, this.stars]) p.mat.uniforms.uScale.value = s; }
  update(dt: number) {
    this.smoke.update(dt); this.fire.update(dt); this.glow.update(dt); this.stars.update(dt);
    for (const L of this.lights) { if (L.t > 0) { L.t -= dt; L.l.intensity = Math.max(0, L.t / L.max) * L.i; } else L.l.intensity = 0; }
  }
  flashLight(x: number, y: number, z: number, col: number, intensity: number, time: number) {
    let best = this.lights[0]; for (const L of this.lights) if (L.t < best.t) best = L;
    if (!best) return;
    best.l.position.set(x, y, z); best.l.color.setHex(col); best.t = best.max = time; best.i = intensity; best.l.intensity = intensity;
  }
  // ---------------------------------------------------------------- recipes
  /** Small gold hit stars (Philip's arcade rule: no big white comic bursts). */
  hitStars(x: number, y: number, z: number, n = 3) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, sp = 3 + Math.random() * 5; this.stars.emit(x, y, z, Math.cos(a) * sp, 2 + Math.random() * 3, Math.sin(a) * sp, 0.22 + Math.random() * 0.12, 0.9, 0.3, 0xffe080, 0xffa020, 1, 4, -10, 8); }
    this.glow.emit(x, y, z, 0, 0, 0, 0.08, 1.4, 0.6, 0xffc060, 0xff8020, 0.8);
    if (Math.random() < 0.4) this.flashLight(x, y + 0.8, z, 0xffa050, 6, 0.09);
  }
  muzzle(x: number, y: number, z: number, dx: number, dz: number, col = 0xffc060) {
    if (Math.random() < 0.6) this.flashLight(x + dx, y + 0.6, z + dz, col, 9, 0.07);
    this.glow.emit(x, y, z, dx * 4, 0, dz * 4, 0.07, 2.6, 1.2, col, 0xff6020, 1, 6);
  }
  /** Grey-brown cel puffs, the trail a boosting frame kicks up. */
  dust(x: number, z: number, vx: number, vz: number, s = 1) {
    const k = 0.6 + Math.random() * 0.8; this.smoke.emit(x + (Math.random() - 0.5) * 1.4, 0.3 + Math.random() * 0.5, z + (Math.random() - 0.5) * 1.4, vx + (Math.random() - 0.5) * 3, 0.4 + Math.random() * 1.4, vz + (Math.random() - 0.5) * 3, 0.8 + Math.random() * 1.2, 0.7 * s * k, 2.4 * s * k, 0xa89c90, 0x5e5650, 0.18 + Math.random() * 0.3, 2.2, 0.2, (Math.random() - 0.5) * 2);
  }
  thrust(x: number, y: number, z: number, vx: number, vz: number) {
    this.glow.emit(x, y, z, vx, 0, vz, 0.09, 0.9, 0.3, 0x80d0ff, 0x3060ff, 0.9, 3);
  }
  /** Missile exhaust: a long white smoke ribbon. */
  trail(x: number, y: number, z: number, big = false) {
    { const k = 0.8 + Math.random() * 0.5; this.smoke.emit(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.6, 0.2 + Math.random() * 0.3, (Math.random() - 0.5) * 0.6, (big ? 3 : 2.2) * k, (big ? 1.3 : 0.95) * k, (big ? 3.6 : 2.4) * k, 0xeeeef0, 0x8a8e9c, 0.32 + Math.random() * 0.2, 0.8, 0.1, (Math.random() - 0.5) * 2); }
    this.glow.emit(x, y, z, 0, 0, 0, 0.05, 0.7, 0.4, 0xffd080, 0xff8020, 0.9);
  }
  sparks(x: number, y: number, z: number, n: number, col = 0xffb040) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, sp = 6 + Math.random() * 10; this.glow.emit(x, y, z, Math.cos(a) * sp, 3 + Math.random() * 7, Math.sin(a) * sp, 0.3 + Math.random() * 0.4, 0.45, 0.15, col, 0xff4010, 1, 2, -18); }
  }
  /** An anime explosion: flash, flat-painted fireball puffs that cool to smoke, sparks, a rolling dust cloud, a ring. */
  explode(x: number, y: number, z: number, size = 1, dust = true) {
    this.glow.emit(x, y + 0.5, z, 0, 0, 0, 0.16, 6 * size, 10 * size, 0xfff0c0, 0xff8030, 1);
    for (let i = 0; i < 10 * size; i++) {
      const a = Math.random() * 6.28, sp = (2 + Math.random() * 5) * size;
      this.fire.emit(x + Math.cos(a) * 0.5, y + 0.3 + Math.random(), z + Math.sin(a) * 0.5, Math.cos(a) * sp, 2 + Math.random() * 4 * size, Math.sin(a) * sp, 0.45 + Math.random() * 0.35, 1.8 * size, 3.6 * size, 0xffe070, 0xc83018, 1, 3.5, 1);
    }
    for (let i = 0; i < 7 * size; i++) {
      const a = Math.random() * 6.28, sp = (1 + Math.random() * 3) * size;
      this.smoke.emit(x, y + 1 + Math.random() * 2, z, Math.cos(a) * sp, 1.5 + Math.random() * 2, Math.sin(a) * sp, 2.2 + Math.random() * 1.6, 2.2 * size, 5.5 * size, 0x40343a, 0x2a2630, 0.85, 1.2, 0.4);
    }
    if (dust) for (let i = 0; i < 9 * size; i++) {
      const a = Math.random() * 6.28, sp = (4 + Math.random() * 5) * size;
      { const o = Math.random() * 2.5 * size; this.smoke.emit(x + Math.cos(a) * o, 0.4 + Math.random() * 1.2, z + Math.sin(a) * o, Math.cos(a) * sp * (0.3 + Math.random()), 0.3 + Math.random() * 1.6, Math.sin(a) * sp * (0.3 + Math.random()), 2.5 + Math.random() * 3.5, (2 + Math.random() * 2.5) * size, (6 + Math.random() * 6) * size, 0xb89878, 0x6a5a52, 0.4 + Math.random() * 0.45, 1.3, 0.15, (Math.random() - 0.5) * 1.5); }
    }
    this.sparks(x, y + 0.5, z, Math.round(8 * size));
    this.flashLight(x, y + 2, z, 0xffa040, 14 * size, 0.5);
    this.shock.push({ x, z, t: 0, max: 0.4, r: 7 * size });
  }
  /** A fire that keeps burning on a wreck. */
  burn(x: number, y: number, z: number, s = 1) {
    if (Math.random() < 0.5) this.fire.emit(x + (Math.random() - 0.5) * s, y, z + (Math.random() - 0.5) * s, 0, 2 + Math.random() * 2, 0, 0.5 + Math.random() * 0.3, 1 * s, 0.3 * s, 0xffd060, 0xc02010, 0.95, 1, 1);
    if (Math.random() < 0.25) this.smoke.emit(x, y + 1, z, 0.8, 2.2, -0.4, 3 + Math.random() * 2, 1.4 * s, 5 * s, 0x2a2228, 0x18161c, 0.7, 0.5, 0.25);
  }
  shock: { x: number; z: number; t: number; max: number; r: number }[] = [];
  /** Per frame: tracers, rings, landing marks. Callers fill them through the pools between begin and end. */
  begin() { this.streaks.begin(); this.rings.begin(); this.marks.begin(); }
  end(dt: number) {
    this.shock = this.shock.filter(s => (s.t += dt) < s.max);
    for (const s of this.shock) { const k = s.t / s.max; this.rings.add(s.x, 0.2, s.z, s.r * (0.3 + k), s.r * (0.3 + k), 0, 0xffc080, (1 - k) * 0.9); }
    this.streaks.end(); this.rings.end(); this.marks.end();
  }
  clear() { this.smoke.clear(); this.fire.clear(); this.glow.clear(); this.stars.clear(); this.shock = []; }
}
