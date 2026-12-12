// Effects: painted smoke and dust, fireballs, thruster glow, gold hit stars, tracers, rings and flash lights.
import * as THREE from 'three';
import { glow, softPuff, star, ring } from './textures';
import boomUrl from '../../assets/fx/boom.png';
import puffUrl from '../../assets/fx/puff.png';

const loader = new THREE.TextureLoader();
function sheetTex(url: string) { const t = loader.load(url); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
function canvas(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
/** The OVA "cross" glint: two long thin rays and a hot core, for a frame's core going critical. */
const crossTex = () => canvas(256, (g, s) => {
  const c = s / 2;
  for (const [w, h] of [[s, 12], [12, s * 0.85]] as const) { const gr = g.createLinearGradient(c - w / 2, c - h / 2, c + w / 2, c + h / 2); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(c - w / 2, c - h / 2, w, h); }
  const r = g.createRadialGradient(c, c, 0, c, c, s * 0.09); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, s, s);
});
/** A thin glassy shard for a breaking shield. */
const shardTex = () => canvas(64, (g) => {
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.moveTo(32, 4); g.lineTo(44, 40); g.lineTo(26, 60); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,255,1)'; g.beginPath(); g.moveTo(32, 4); g.lineTo(36, 34); g.lineTo(26, 60); g.closePath(); g.fill();
});
/** A small chipped bullet hole with a scorched rim. */
const holeTex = () => canvas(64, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.22, 'rgba(0,0,0,0.95)'); r.addColorStop(0.3, 'rgba(0,0,0,0.5)'); r.addColorStop(0.75, 'rgba(0,0,0,0.18)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, s, s);
  g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3; g.beginPath(); g.moveTo(s / 2 + Math.cos(a) * 7, s / 2 + Math.sin(a) * 7); g.lineTo(s / 2 + Math.cos(a) * 15, s / 2 + Math.sin(a) * 15); g.stroke(); }
});


const VS = `
attribute float aSize; attribute vec4 aCol; attribute float aRot; attribute float aAge; attribute float aVar;
varying vec4 vCol; varying float vRot; varying float vAge; varying float vVar;
uniform float uScale;
void main(){
  vCol = aCol; vRot = aRot; vAge = aAge; vVar = aVar;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.5, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
uniform sampler2D tMap; uniform vec3 uTint; uniform float uGrid, uFrames, uHot;
varying vec4 vCol; varying float vRot; varying float vAge; varying float vVar;
void main(){
  vec2 uv = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  uv = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y) + 0.5;
  if (uGrid > 0.5) {
    // flipbook: by age (uFrames > 0) or a fixed random cell; rows run top to bottom in the sheet
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
    float f = uFrames > 0.5 ? min(floor(vAge * uFrames), uFrames - 1.0) : floor(vVar * uGrid * uGrid);
    float cx = mod(f, uGrid), cy = floor(f / uGrid);
    uv = vec2((cx + uv.x) / uGrid, 1.0 - (cy + uv.y) / uGrid);
  }
  vec4 t = texture2D(tMap, uv);
  vec3 lin = pow(t.rgb * vCol.rgb, vec3(2.2)) * uTint;
  // the hottest painted bands are pushed over 1 so the bloom picks them up
  if (uHot > 0.0) lin *= 1.0 + uHot * smoothstep(0.55, 0.95, dot(t.rgb, vec3(0.3, 0.55, 0.15)));
  gl_FragColor = vec4(lin, t.a * vCol.a);
  if (gl_FragColor.a < 0.01) discard;
}`;

interface P { v: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; s0: number; s1: number; r: number; g: number; b: number; r1: number; g1: number; b1: number; a: number; drag: number; grav: number; rot: number; spin: number }

export class Particles {
  points: THREE.Points; private ps: P[] = []; private pos: Float32Array; private size: Float32Array; private col: Float32Array; private rot: Float32Array; private age: Float32Array; private vr: Float32Array;
  mat: THREE.ShaderMaterial; fixedRot: number | null = null;
  constructor(scene: THREE.Scene, tex: THREE.Texture, private max: number, additive: boolean, order: number, grid = 0, frames = 0, hot = 0) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.size = new Float32Array(max); this.col = new Float32Array(max * 4); this.rot = new Float32Array(max); this.age = new Float32Array(max); this.vr = new Float32Array(max);
    g.setAttribute('aAge', new THREE.BufferAttribute(this.age, 1)); g.setAttribute('aVar', new THREE.BufferAttribute(this.vr, 1));
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1));
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { tMap: { value: tex }, uScale: { value: 400 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uGrid: { value: grid }, uFrames: { value: frames }, uHot: { value: hot } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = order;
    scene.add(this.points);
  }
  get count() { return this.ps.length; }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, c0: number, c1: number, a = 1, drag = 1.5, grav = 0, spin = 0) {
    if (this.ps.length >= this.max) this.ps.shift();
    this.ps.push({ x, y, z, vx, vy, vz, life, max: life, s0, s1, r: ((c0 >> 16) & 255) / 255, g: ((c0 >> 8) & 255) / 255, b: (c0 & 255) / 255, r1: ((c1 >> 16) & 255) / 255, g1: ((c1 >> 8) & 255) / 255, b1: (c1 & 255) / 255, a, drag, grav, rot: this.fixedRot ?? Math.random() * 6.28, spin, v: Math.random() * 0.999 });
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
      this.rot[i] = p.rot; this.age[i] = t; this.vr[i] = p.v;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, w);
    for (const n of ['position', 'aSize', 'aCol', 'aRot', 'aAge', 'aVar']) (g.getAttribute(n) as THREE.BufferAttribute).needsUpdate = true;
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

// ---------------------------------------------------------------- missile smoke ribbons
const RVS = `attribute float aA; attribute float aV; attribute float aH; attribute float aS;
varying float vA; varying float vV; varying float vH; varying float vS;
void main(){ vA = aA; vV = aV; vH = aH; vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RFS = `varying float vA; varying float vV; varying float vH; varying float vS;
void main(){
  float e = abs(vV);
  if (vS > 0.5) {
    // 0.25.0 clip smoke: soft edges, a gentle lit-top to grey-underside shade, no ink rim
    float a = vA * pow(max(0.0, 1.0 - e * e), 1.6);
    if (a < 0.01) discard;
    vec3 c = mix(vec3(0.66, 0.68, 0.75), vec3(0.97, 0.97, 0.98), smoothstep(-0.9, 0.6, vV));
    c = mix(c, vec3(2.4, 1.3, 1.6), vH);
    gl_FragColor = vec4(pow(c, vec3(2.2)) * vec3(0.86, 0.9, 1.0), a);
    return;
  }
  float a = vA * (1.0 - smoothstep(0.72, 0.92, e));
  if (a < 0.01) discard;
  // painted bands: a lit top edge, a mid body, a cool shadow underneath, an ink rim
  vec3 c = vV < -0.25 ? vec3(0.50, 0.53, 0.64) : vV < 0.35 ? vec3(0.80, 0.81, 0.86) : vec3(0.97, 0.97, 0.98);
  c *= 1.0 - smoothstep(0.62, 0.8, e) * 0.35;
  c = mix(c, vec3(2.6, 1.5, 0.6), vH);
  gl_FragColor = vec4(pow(c, vec3(2.2)) * vec3(0.8, 0.86, 1.0), a);
}`;
interface RPt { x: number; y: number; z: number; t: number }
interface Rib { key: object; pts: RPt[]; last: number; seed: number; big: boolean; ended: boolean; style: number }
class Ribbons {
  private ribs: Rib[] = []; private mesh: THREE.Mesh; private pos: Float32Array; private aA: Float32Array; private aV: Float32Array; private aH: Float32Array; private aS: Float32Array; private idx: Uint32Array;
  private readonly PTS = 92; private clock = 0;
  constructor(scene: THREE.Scene, private max: number) {
    const nv = max * this.PTS * 2;
    this.pos = new Float32Array(nv * 3); this.aA = new Float32Array(nv); this.aV = new Float32Array(nv); this.aH = new Float32Array(nv); this.aS = new Float32Array(nv);
    this.idx = new Uint32Array(max * (this.PTS - 1) * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aA', new THREE.BufferAttribute(this.aA, 1)); g.setAttribute('aV', new THREE.BufferAttribute(this.aV, 1)); g.setAttribute('aH', new THREE.BufferAttribute(this.aH, 1)); g.setAttribute('aS', new THREE.BufferAttribute(this.aS, 1));
    g.setIndex(new THREE.BufferAttribute(this.idx, 1));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: RVS, fragmentShader: RFS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh);
  }
  push(key: object, x: number, y: number, z: number, big: boolean, style = 0) {
    let r = this.ribs.find(q => q.key === key && !q.ended);
    if (!r) { if (this.ribs.length >= this.max) this.ribs.shift(); r = { key, pts: [], last: -1, seed: Math.random() * 100, big, ended: false, style }; this.ribs.push(r); }
    r.last = this.clock;
    const q = r.pts[r.pts.length - 1];
    if (q && this.clock - q.t < 0.03) { q.x = x; q.y = y; q.z = z; return; } // move the head until the next sample
    r.pts.push({ x, y, z, t: this.clock });
    if (r.pts.length > this.PTS) r.pts.shift();
  }
  clear() { this.ribs.length = 0; }
  update(dt: number, cam: THREE.Vector3) {
    this.clock += dt;
    const life = 2.6;
    let v = 0, n = 0;
    for (const r of this.ribs) {
      if (this.clock - r.last > 0.12) r.ended = true;
      const L0 = r.style === 1 ? 2.7 : r.big ? life * 1.4 : life;
      while (r.pts.length && this.clock - r.pts[0].t > L0) r.pts.shift();
      // the smoke hangs, rises a little and curls (the clip smoke drifts and waves a little more, and spreads)
      const dr = r.style === 1 ? 0.75 : 0.45, up = r.style === 1 ? 0.28 : 0.35;
      for (const q of r.pts) { const age = this.clock - q.t; q.y += dt * up; q.x += Math.sin(age * 2.2 + r.seed + q.t * 3) * dt * dr; q.z += Math.cos(age * 1.7 + r.seed * 1.3 + q.t * 2) * dt * dr; }
    }
    this.ribs = this.ribs.filter(r => r.pts.length > 1 || !r.ended);
    const P = this.pos, tmp = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3();
    for (const r of this.ribs) {
      const pts = r.pts; if (pts.length < 2) continue;
      let psx = 0, psy = 0, psz = 0;
      const v0 = v, S = r.style === 1, L = S ? 2.7 : r.big ? life * 1.4 : life;
      for (let i = 0; i < pts.length; i++) {
        const q = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        d.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
        tmp.set(cam.x - q.x, cam.y - q.y, cam.z - q.z).normalize();
        side.crossVectors(d, tmp);
        // keep the ribbon's sides from flipping where it curves round past the camera (no bow-tie twists),
        // and where it points straight at the camera lean on the last good side (no fanned-out tips)
        if (i > 0 && side.x * psx + side.y * psy + side.z * psz < 0) side.negate();
        { const sl = side.length(); if (i > 0 && sl < 0.6) { const kk = (0.6 - sl) * 3; side.x += psx * kk; side.y += psy * kk; side.z += psz * kk; } side.normalize(); }
        psx = side.x; psy = side.y; psz = side.z;
        const age = this.clock - q.t, k = age / L;
        const w = S ? 0.12 + Math.sqrt(age) * 0.62 : (r.big ? 0.4 : 0.16) + Math.sqrt(age) * (r.big ? 0.8 : 0.42);
        const al = S ? Math.pow(Math.max(0, 1 - k), 1.15) * 0.78 * Math.min(1, (pts.length - 1 - i + 1) * 0.35 + 0.15)
          : Math.pow(Math.max(0, 1 - k), 1.4) * (r.big ? 0.8 : 0.62) * Math.min(1, (pts.length - 1 - i + 1) * 0.5 + 0.2);
        const hot = Math.max(0, 1 - age / 0.07);
        for (const sgn of [-1, 1]) {
          P[v * 3] = q.x + side.x * w * sgn; P[v * 3 + 1] = q.y + side.y * w * sgn; P[v * 3 + 2] = q.z + side.z * w * sgn;
          this.aA[v] = al; this.aV[v] = sgn * (side.y >= 0 ? 1 : -1); this.aH[v] = hot; this.aS[v] = S ? 1 : 0; v++;
        }
        if (i > 0) { const s0 = v0 + (i - 1) * 2; this.idx.set([s0, s0 + 1, s0 + 2, s0 + 1, s0 + 3, s0 + 2], n); n += 6; }
      }
    }
    const g = this.mesh.geometry;
    g.setDrawRange(0, n);
    for (const k of ['position', 'aA', 'aV', 'aH', 'aS']) (g.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
    g.index!.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- hex energy shields
const SVS = `varying vec3 vN; varying vec3 vVN; varying vec3 vP;
void main(){ vN = normalize(normal); vVN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vP = mv.xyz; gl_Position = projectionMatrix * mv; }`;
const SFS = `uniform vec3 uCol; uniform float uTime, uOn, uLow; uniform vec4 uHit[4];
varying vec3 vN; varying vec3 vVN; varying vec3 vP;
float hexEdge(vec2 p){ p.x *= 1.1547; p.y += mod(floor(p.x), 2.0) * 0.5; p = abs(fract(p) - 0.5); return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0); }
void main(){
  vec3 n = normalize(vN);
  vec2 uv = vec2(atan(n.z, n.x) / 6.2832 * 22.0, acos(clamp(n.y, -1.0, 1.0)) / 3.1416 * 9.0);
  float edge = 1.0 - smoothstep(0.0, 0.12, hexEdge(uv));
  float fres = pow(1.0 - abs(dot(normalize(vVN), normalize(-vP))), 2.2);
  float rip = 0.0, flash = 0.0;
  for (int i = 0; i < 4; i++) {
    float age = uTime - uHit[i].w; if (age < 0.0 || age > 0.9) continue;
    float ang = acos(clamp(dot(n, normalize(uHit[i].xyz)), -1.0, 1.0));
    rip += exp(-pow((ang - age * 3.2) / 0.16, 2.0)) * (1.0 - age / 0.9);
    flash += exp(-ang * ang * 9.0) * max(0.0, 1.0 - age * 5.0);
  }
  float pulse = 0.8 + sin(uTime * 5.0 + n.y * 6.0) * 0.2;
  float a = (0.05 + fres * 0.42 + edge * (0.08 + fres * 0.25) * pulse + rip * (0.35 + edge * 0.6) + flash * 0.9) * uOn;
  a *= 1.0 - uLow * (0.5 + 0.5 * step(0.5, fract(uTime * 9.0)));
  vec3 c = uCol * (1.2 + rip * 2.0 + flash * 3.0 + edge * 0.6);
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
}`;
export function shieldMat(col: number) {
  return new THREE.ShaderMaterial({ vertexShader: SVS, fragmentShader: SFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    uniforms: { uCol: { value: new THREE.Color(col) }, uTime: { value: 0 }, uOn: { value: 1 }, uLow: { value: 0 }, uHit: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 1, 0, -9)) } } });
}
let shieldHitN = 0;
/** Ripple a shield where a hit came from (world direction from its centre). */
export function shieldHit(mesh: THREE.Mesh, dx: number, dy: number, dz: number, now: number) {
  const m = mesh.material as THREE.ShaderMaterial; if (!m.uniforms?.uHit) return;
  const q = new THREE.Quaternion(); mesh.getWorldQuaternion(q); const v = new THREE.Vector3(dx, dy, dz).normalize().applyQuaternion(q.invert());
  const slot = m.uniforms.uHit.value[shieldHitN++ % 4] as THREE.Vector4; slot.set(v.x, v.y, v.z, now);
}

export class Fx {
  smoke: Particles; glow: Particles; stars: Particles; fire: Particles;
  boom: Particles; cel: Particles; cross: Particles; shards: Particles;
  streaks: QuadPool; rings: QuadPool; marks: QuadPool; ground: QuadPool;
  holes: { mesh: THREE.InstancedMesh; n: number };
  ribbons: Ribbons;
  lights: { l: THREE.PointLight; t: number; max: number; i: number }[] = [];
  /** Screen-space work for the post pass: heat haze blobs and shock rings (world space; post projects them). */
  heat: { x: number; y: number; z: number; r: number; k: number }[] = [];
  waves: { x: number; y: number; z: number; t: number; max: number; r: number; k: number }[] = [];
  /** Colour split kick for big hits and blasts near the camera (post reads and decays it). */
  kick = 0;
  cam = new THREE.Vector3(0, 60, 0);
  private later: { t: number; fn: () => void }[] = []; private clock = 0;
  private chunks: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; hot: number }[] = [];
  private arcs: { x: number; y: number; z: number; a0: number; a1: number; r: number; t: number; max: number; col: number; core: number; smear: number; w: number }[] = [];
  private flashes: { x: number; y: number; z: number; yaw: number; t: number; max: number; s: number; spin: number; pal: [number, number, number, number] }[] = [];
  private cases!: { mesh: THREE.InstancedMesh; list: { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; wx: number; wy: number; t: number }[]; m: THREE.Matrix4; q: THREE.Quaternion; e: THREE.Euler; p: THREE.Vector3; s: THREE.Vector3 };
  constructor(scene: THREE.Scene, private quality: 'high' | 'low') {
    const hi = quality === 'high';
    this.smoke = new Particles(scene, softPuff(), hi ? 3200 : 1600, false, 4);
    this.smoke.mat.uniforms.uTint.value.set(0.78, 0.84, 1.0);
    this.cel = new Particles(scene, sheetTex(puffUrl), hi ? 700 : 350, false, 4, 2, 0); this.cel.fixedRot = 0;
    this.cel.mat.uniforms.uTint.value.set(0.8, 0.85, 1.0);
    this.fire = new Particles(scene, softPuff(), 900, true, 5);
    this.fire.mat.uniforms.uTint.value.set(2.4, 2.0, 1.6);
    this.boom = new Particles(scene, sheetTex(boomUrl), hi ? 90 : 45, false, 5, 4, 16, 1.1); this.boom.fixedRot = 0;
    this.glow = new Particles(scene, glow(), 1600, true, 7);
    this.glow.mat.uniforms.uTint.value.set(3, 3, 3);
    this.stars = new Particles(scene, star(), 300, true, 8);
    this.stars.mat.uniforms.uTint.value.set(2.5, 2.5, 2.5);
    this.cross = new Particles(scene, crossTex(), 24, true, 9); this.cross.fixedRot = 0;
    this.cross.mat.uniforms.uTint.value.set(1.8, 1.8, 1.8);
    this.shards = new Particles(scene, shardTex(), 260, true, 8);
    this.shards.mat.uniforms.uTint.value.set(2.2, 2.2, 2.2);
    this.streaks = new QuadPool(scene, glow(), 700, true, true);
    this.rings = new QuadPool(scene, ring(), 80, true, true);
    this.marks = new QuadPool(scene, ring(), 40, false, true);
    this.ground = new QuadPool(scene, glow(), 140, true, true); this.ground.mesh.renderOrder = 3;
    { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
      const mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: holeTex(), transparent: true, depthWrite: false, color: 0x000000, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -4 }), 220);
      mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh); this.holes = { mesh, n: 0 }; }
    this.ribbons = new Ribbons(scene, hi ? 64 : 32);
    { const g = new THREE.CylinderGeometry(0.035, 0.035, 0.13, 6); const mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0xe0b050, emissive: 0x3a2408 }), 70); mesh.count = 0; mesh.frustumCulled = false; scene.add(mesh);
      this.cases = { mesh, list: [], m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3() }; }
    for (let i = 0; i < (hi ? 5 : 2); i++) { const l = new THREE.PointLight(0xffa040, 0, 26, 1.6); scene.add(l); this.lights.push({ l, t: 0, max: 1, i: 0 }); }
  }
  setScale(s: number) { for (const p of [this.smoke, this.fire, this.glow, this.stars, this.boom, this.cel, this.cross, this.shards]) p.mat.uniforms.uScale.value = s; }
  /** Run fn after s seconds of effect time (stops with the game). */
  after(s: number, fn: () => void) { this.later.push({ t: this.clock + s, fn }); }
  update(dt: number) {
    this.clock += dt;
    if (this.later.length) { const due = this.later.filter(l => l.t <= this.clock); this.later = this.later.filter(l => l.t > this.clock); for (const l of due) l.fn(); }
    // burning debris: arcs out, trails smoke, bounces once, leaves a small fire
    for (const c of this.chunks) {
      c.t -= dt; c.vy -= 22 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      if (c.y < 0.2) { c.y = 0.2; if (c.vy < -4) { c.vy *= -0.3; c.vx *= 0.5; c.vz *= 0.5; this.cel.emit(c.x, 0.3, c.z, 0, 0.6, 0, 0.9, 0.5, 1.4, 0xb8a088, 0x6a5a52, 0.7, 2); } else { c.vx *= 0.8; c.vz *= 0.8; c.vy = 0; } }
      this.glow.emit(c.x, c.y, c.z, 0, 0, 0, 0.06, 0.55 * c.hot + 0.2, 0.2, 0xffd080, 0xff5010, 1);
      if (Math.random() < 0.7) this.cel.emit(c.x, c.y, c.z, c.vx * 0.05, 0.6, c.vz * 0.05, 0.7 + Math.random() * 0.5, 0.35, 1.3, 0x3a3236, 0x2a2630, 0.75, 1.5, 0.2);
    }
    this.chunks = this.chunks.filter(c => c.t > 0);
    this.smoke.update(dt); this.fire.update(dt); this.glow.update(dt); this.stars.update(dt); this.boom.update(dt); this.cel.update(dt); this.cross.update(dt); this.shards.update(dt);
    this.ribbons.update(dt, this.cam);
    for (const L of this.lights) { if (L.t > 0) { L.t -= dt; L.l.intensity = Math.max(0, L.t / L.max) * L.i; } else L.l.intensity = 0; }
    this.kick = Math.max(0, this.kick - dt * 2.5);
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
  /** pal = [spike, core, cross, points] colours of the star flash; s = its size. */
  muzzle(x: number, y: number, z: number, dx: number, dz: number, col = 0xffc060, star = false, pal: [number, number, number, number] = [0xffd070, 0xfff4c8, 0xffc050, 0xffa040], s = 1, hot = 0xff6020) {
    if (Math.random() < 0.6) this.flashLight(x + dx, y + 0.6, z + dz, col, 9, 0.07);
    this.glow.emit(x, y, z, dx * 4, 0, dz * 4, 0.07, 2.6 * s, 1.2 * s, col, hot, 1, 6);
    if (star) this.flashes.push({ x: x + dx * 0.5 * s, y, z: z + dz * 0.5 * s, yaw: Math.atan2(dx, dz), t: 0, max: 0.06 * (0.6 + s * 0.4), s: (0.85 + Math.random() * 0.4) * s, spin: Math.random() < 0.5 ? 0 : Math.PI / 4, pal });
  }
  /** 0.18: a spent brass casing that tumbles out, bounces and lies on the sand for a while. */
  casing(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const C = this.cases; if (C.list.length >= 70) C.list.shift();
    C.list.push({ x, y, z, vx, vy, vz, rx: Math.random() * 6, ry: Math.random() * 6, wx: (Math.random() - 0.5) * 40, wy: (Math.random() - 0.5) * 30, t: 2.6 + Math.random() });
  }
  /** 0.18: a rooster tail of sand thrown off a boosting foot (dx,dz = away from travel), bigger on turns and skids. */
  rooster(x: number, z: number, dx: number, dz: number, sp: number, big = 1) {
    const n = Math.round(1 + big * 1.2);
    for (let i = 0; i < n; i++) { const sx = (Math.random() - 0.5) * 3 * big, f = sp * (0.25 + Math.random() * 0.2); this.cel.emit(x, 0.25, z, dx * f - dz * sx, 3.5 + Math.random() * 4 * Math.min(2, big), dz * f + dx * sx, 0.55 + Math.random() * 0.35, 0.35 * big, (1.1 + Math.random() * 0.6) * Math.min(2, big), 0xdcc8a6, 0x8a7a6a, 0.8, 1.8, -16); }
    if (Math.random() < 0.4 * big) this.stars.emit(x, 0.3, z, dx * sp * 0.4 + (Math.random() - 0.5) * 3, 4 + Math.random() * 4, dz * sp * 0.4 + (Math.random() - 0.5) * 3, 0.5, 0.22, 0.18, 0xe8dcc4, 0x9a8a7a, 1, 1, -22, 10);
  }
  /** Grey-brown cel puffs, the trail a boosting frame kicks up. */
  dust(x: number, z: number, vx: number, vz: number, s = 1) {
    const k = 0.6 + Math.random() * 0.8; this.smoke.emit(x + (Math.random() - 0.5) * 1.4, 0.3 + Math.random() * 0.5, z + (Math.random() - 0.5) * 1.4, vx + (Math.random() - 0.5) * 3, 0.4 + Math.random() * 1.4, vz + (Math.random() - 0.5) * 3, 0.8 + Math.random() * 1.2, 0.7 * s * k, 2.4 * s * k, 0xa89c90, 0x5e5650, 0.18 + Math.random() * 0.3, 2.2, 0.2, (Math.random() - 0.5) * 2);
  }
  /** Thruster exhaust: a blue-white core with shock diamonds trailing out of the nozzle (dx,dz = exhaust direction). */
  thrust(x: number, y: number, z: number, vx: number, vz: number, dx = 0, dz = 0, power = 0) {
    this.glow.emit(x, y, z, vx, 0, vz, 0.09, 0.9 + power * 0.5, 0.3, 0xc8ecff, 0x3060ff, 0.9, 3);
    if (power > 0) {
      for (let i = 1; i <= 3; i++) { const k = i * 0.55 * power; this.glow.emit(x + dx * k, y - k * 0.25, z + dz * k, vx, 0, vz, 0.04, (i % 2 ? 0.75 : 0.45) * (1.2 - i * 0.2), 0.2, i % 2 ? 0xffffff : 0x9fd8ff, 0x4080ff, 0.95, 0); }
      if (this.quality === 'high' && Math.random() < 0.5) this.heat.push({ x: x + dx * 1.2, y: y - 0.3, z: z + dz * 1.2, r: 1.6, k: 0.7 * power });
    }
  }
  /** Missile launch: a cel puff kicked out of the pod and a hot spark. */
  launch(x: number, y: number, z: number, dx: number, dz: number, pink = false) {
    for (let i = 0; i < 3; i++) this.cel.emit(x - dx * 0.4, y, z - dz * 0.4, -dx * 2 + (Math.random() - 0.5) * 2, 0.8 + Math.random(), -dz * 2 + (Math.random() - 0.5) * 2, 0.8 + Math.random() * 0.4, 0.5, 1.4, 0xf4f4f6, 0x9a9eac, 0.85, 2.5, 0.2);
    if (pink) { // 0.25.0: the pod's pink-magenta launch flash from the clip
      this.glow.emit(x, y, z, 0, 0, 0, 0.1, 2.2, 0.6, 0xffb0f0, 0xe02cb0, 1);
      this.glow.emit(x, y, z, 0, 0, 0, 0.06, 1.0, 0.3, 0xfff0e0, 0xff9040, 1);
      this.flashLight(x, y, z, 0xff50d0, 5, 0.08);
    } else this.glow.emit(x, y, z, 0, 0, 0, 0.08, 1.6, 0.5, 0xfff0c0, 0xff8030, 1);
  }
  /** Missile exhaust: a curling painted ribbon (one per missile, keyed by the missile) plus a few puffs for body. */
  trail(x: number, y: number, z: number, big = false, key?: object, style = 0) {
    if (style === 1 && key) {
      // 0.25.0 clip trail: a thick soft white smoke ribbon that hangs and drifts, behind a pink-magenta head with a hot orange core
      this.ribbons.push(key, x, y, z, big, 1);
      this.glow.emit(x, y, z, 0, 0, 0, 0.05, 1.15, 0.5, 0xff9ce8, 0xd02aa8, 0.9);
      this.glow.emit(x, y, z, 0, 0, 0, 0.035, 0.5, 0.25, 0xfff4d8, 0xff8a30, 1);
      if (Math.random() < 0.12) this.smoke.emit(x, y, z, (Math.random() - 0.5) * 0.5, 0.25, (Math.random() - 0.5) * 0.5, 2.4, 0.8, 2.6, 0xf2f2f4, 0xa4a8b4, 0.2, 0.8, 0.1, (Math.random() - 0.5) * 2);
      return;
    }
    if (key) this.ribbons.push(key, x, y, z, big);
    if (!key || Math.random() < 0.3) { const k = 0.8 + Math.random() * 0.5; this.smoke.emit(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.6, 0.2 + Math.random() * 0.3, (Math.random() - 0.5) * 0.6, (big ? 3 : 2.2) * k, (big ? 1.3 : 0.95) * k, (big ? 3.6 : 2.4) * k, 0xeeeef0, 0x8a8e9c, 0.22 + Math.random() * 0.15, 0.8, 0.1, (Math.random() - 0.5) * 2); }
    this.glow.emit(x, y, z, 0, 0, 0, 0.05, 0.8, 0.4, 0xffe0a0, 0xff8020, 0.95);
  }
  sparks(x: number, y: number, z: number, n: number, col = 0xffb040) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, sp = 6 + Math.random() * 10; this.glow.emit(x, y, z, Math.cos(a) * sp, 3 + Math.random() * 7, Math.sin(a) * sp, 0.3 + Math.random() * 0.4, 0.45, 0.15, col, 0xff4010, 1, 2, -18); }
  }
  /** Sparks thrown along a direction (a blade's swing, a ricochet). */
  spray(x: number, y: number, z: number, dx: number, dz: number, n: number, col = 0xffd080, spread = 0.7) {
    const a0 = Math.atan2(dx, dz);
    for (let i = 0; i < n; i++) { const a = a0 + (Math.random() - 0.5) * spread * 2, sp = 10 + Math.random() * 14; this.glow.emit(x, y, z, Math.sin(a) * sp, 2 + Math.random() * 6, Math.cos(a) * sp, 0.25 + Math.random() * 0.3, 0.5, 0.12, col, 0xff5010, 1, 2.5, -20); }
  }
  /** A round hitting rock or ground: sand puff, salt chips, a ricochet spark and a hole left behind. */
  impact(x: number, y: number, z: number, dx: number, dz: number) {
    this.cel.emit(x, Math.max(0.3, y * 0.6), z, -dx * 1.5, 1.2, -dz * 1.5, 0.8 + Math.random() * 0.3, 0.6, 2.2, 0xc8b49c, 0x7a6a5e, 0.8, 2.5, 0.3);
    for (let i = 0; i < 4; i++) { const a = Math.random() * 6.28; this.stars.emit(x, y, z, Math.cos(a) * 3 - dx * 4, 3 + Math.random() * 4, Math.sin(a) * 3 - dz * 4, 0.5 + Math.random() * 0.2, 0.34, 0.26, 0xe8e4dc, 0x8a8076, 1, 1, -24, 10); }
    if (Math.random() < 0.45) { const a = Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 1.4, sp = 26; this.glow.emit(x, y, z, Math.sin(a) * sp, 4 + Math.random() * 6, Math.cos(a) * sp, 0.14, 0.5, 0.2, 0xfff0c0, 0xffa040, 1, 1, -10); }
    this.hole(x - dx * 0.4, z - dz * 0.4, 0.9 + Math.random() * 0.5);
  }
  hole(x: number, z: number, s: number) {
    const H = this.holes, m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.28);
    H.mesh.setMatrixAt(H.n % 220, m4.compose(new THREE.Vector3(x, 0.06, z), q, new THREE.Vector3(s, 1, s))); H.n++;
    H.mesh.count = Math.min(220, H.n); H.mesh.instanceMatrix.needsUpdate = true;
  }
  /** An OVA explosion: painted flipbook fireballs that cool to hard-edged smoke, sparks, rolling dust, a ring and a shock wave. */
  explode(x: number, y: number, z: number, size = 1, dust = true) {
    this.glow.emit(x, y + 0.5, z, 0, 0, 0, 0.16, 6 * size, 10 * size, 0xfff0c0, 0xff8030, 1);
    const life = 0.95 + size * 0.25;
    this.boom.emit(x, y + 0.6 * size, z, 0, 1.2, 0, life, 8 * size, 9.5 * size, 0xffffff, 0xffffff, 1, 0.5, 0.6);
    const lobes = Math.round(1 + size * 1.6);
    for (let i = 0; i < lobes; i++) {
      const a = Math.random() * 6.28, o = (0.8 + Math.random()) * size;
      this.after(0.04 + Math.random() * 0.16, () => this.boom.emit(x + Math.cos(a) * o, y + (0.3 + Math.random()) * size, z + Math.sin(a) * o, Math.cos(a) * size, 1.6, Math.sin(a) * size, life * 0.85, 4 * size, 5.2 * size, 0xffffff, 0xffffff, 1, 0.8, 0.4));
    }
    for (let i = 0; i < 4 * size; i++) {
      const a = Math.random() * 6.28, sp = (3 + Math.random() * 6) * size;
      this.fire.emit(x + Math.cos(a) * 0.5, y + 0.3 + Math.random(), z + Math.sin(a) * 0.5, Math.cos(a) * sp, 2 + Math.random() * 4 * size, Math.sin(a) * sp, 0.35 + Math.random() * 0.25, 1.2 * size, 2.4 * size, 0xffe070, 0xc83018, 1, 3.5, 1);
    }
    // the smoke column left behind, painted
    for (let i = 0; i < 3 * size; i++) {
      const a = Math.random() * 6.28, sp = (0.5 + Math.random() * 1.5) * size;
      this.after(0.35 + Math.random() * 0.3, () => this.cel.emit(x + Math.cos(a) * size, y + 1.5 * size + Math.random() * 2, z + Math.sin(a) * size, Math.cos(a) * sp, 1.6 + Math.random() * 1.6, Math.sin(a) * sp, 2.4 + Math.random() * 1.4, 2.6 * size, 5 * size, 0x4a3e46, 0x2a2630, 0.85, 1.2, 0.35));
    }
    if (dust) for (let i = 0; i < 9 * size; i++) {
      const a = Math.random() * 6.28, sp = (4 + Math.random() * 5) * size;
      { const o = Math.random() * 2.5 * size; this.smoke.emit(x + Math.cos(a) * o, 0.4 + Math.random() * 1.2, z + Math.sin(a) * o, Math.cos(a) * sp * (0.3 + Math.random()), 0.3 + Math.random() * 1.6, Math.sin(a) * sp * (0.3 + Math.random()), 2.5 + Math.random() * 3.5, (2 + Math.random() * 2.5) * size, (6 + Math.random() * 6) * size, 0xb89878, 0x6a5a52, 0.4 + Math.random() * 0.45, 1.3, 0.15, (Math.random() - 0.5) * 1.5); }
    }
    this.sparks(x, y + 0.5, z, Math.round(8 * size));
    this.flashLight(x, y + 2, z, 0xffa040, 14 * size, 0.5);
    this.shock.push({ x, z, t: 0, max: 0.4, r: 7 * size });
    if (size >= 1.1) this.shockwave(x, y, z, size);
    const dc = Math.hypot(x - this.cam.x, z - (this.cam.z - 30));
    if (size >= 1.2 && dc < 40) this.kick = Math.max(this.kick, Math.min(1, size * 0.35));
  }
  // ---------------------------------------------------------------- 0.21.2: each frame's own weapon look
  /** BASTION cannon: a big orange muzzle blast, a fan of fire out of the barrel, a quick grey puff and a ring of heat. */
  cannonBlast(x: number, y: number, z: number, dx: number, dz: number) {
    this.muzzle(x, y, z, dx, dz, 0xff9a40, true, [0xff8a30, 0xffe0a0, 0xff6a20, 0xff4a10], 1.9, 0xff3010);
    for (let i = 0; i < 7; i++) { const a = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.7, sp = 10 + Math.random() * 12; this.fire.emit(x + dx * 0.6, y, z + dz * 0.6, Math.sin(a) * sp, 0.5 + Math.random() * 1.5, Math.cos(a) * sp, 0.16 + Math.random() * 0.1, 0.7, 1.6, 0xffe070, 0xd03010, 1, 7, 0.5); }
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.28; this.glow.emit(x + dx * 0.8, y, z + dz * 0.8, Math.cos(a) * 7 * Math.abs(dz) + dx * 3, Math.sin(a) * 6, -Math.cos(a) * 7 * Math.abs(dx) + dz * 3, 0.14, 0.7, 0.2, 0xffc070, 0xff5010, 0.9, 6); }
    for (let i = 0; i < 2; i++) this.cel.emit(x + dx * 1.2, y, z + dz * 1.2, dx * 4 + (Math.random() - 0.5) * 2, 0.8, dz * 4 + (Math.random() - 0.5) * 2, 0.45 + Math.random() * 0.2, 0.9, 2.2, 0xd8d0c8, 0x7a7068, 0.7, 3, 0.2);
    this.haze(x + dx, y, z + dz, 2.4, 1);
  }
  /** BASTION shell bursting: an orange flak ball, a ring of hot fragments and a ground shock ring. */
  flak(x: number, y: number, z: number, r: number) {
    this.glow.emit(x, y, z, 0, 0, 0, 0.12, 3.5, 6.5, 0xffe0a0, 0xff5010, 1);
    this.boom.emit(x, y + 0.3, z, 0, 1, 0, 0.7, 3.2, 4.4, 0xffffff, 0xffffff, 1, 0.6, 0.5);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.28 + Math.random() * 0.2, sp = 14 + Math.random() * 8; this.glow.emit(x, y, z, Math.cos(a) * sp, 2 + Math.random() * 5, Math.sin(a) * sp, 0.3 + Math.random() * 0.2, 0.55, 0.15, 0xffb050, 0xff3a10, 1, 2.5, -16); }
    this.shock.push({ x, z, t: 0, max: 0.32, r: r * 1.6 });
    this.flashLight(x, y + 1.5, z, 0xff8a30, 10, 0.25);
  }
  /** BASTION shell in flight: hot embers shed behind it. */
  shellTrail(x: number, y: number, z: number, dx: number, dz: number) {
    this.glow.emit(x - dx * 0.8, y, z - dz * 0.8, (Math.random() - 0.5) * 1.5, 0.5 + Math.random(), (Math.random() - 0.5) * 1.5, 0.18 + Math.random() * 0.1, 0.55, 0.15, 0xffb040, 0xc02a08, 0.9, 2, -3);
  }
  /** SWIFT needle muzzle: a small cyan star and a twist of light, no brass (energy rounds). */
  needleMuzzle(x: number, y: number, z: number, dx: number, dz: number) {
    this.muzzle(x, y, z, dx, dz, 0x60f0d0, true, [0x5af0d8, 0xe8fffa, 0x40c0ff, 0x2ae0b0], 0.7, 0x0090c0);
    this.glow.emit(x + dx * 0.3, y, z + dz * 0.3, -dz * 2, 1, dx * 2, 0.1, 0.5, 0.1, 0xb0fff0, 0x20c0b0, 1, 4);
  }
  /** SWIFT needle hit: cyan splinters and a crackle of light. */
  needleHit(x: number, y: number, z: number, dx: number, dz: number) {
    this.spray(x, y, z, -dx, -dz, 5, 0x80fff0, 1.0);
    this.glow.emit(x, y, z, 0, 0, 0, 0.07, 1.4, 0.4, 0xc8fff8, 0x20b0c0, 1);
    for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28; this.streaks.add(x + Math.sin(a) * 0.4, y, z + Math.cos(a) * 0.4, 0.08, 0.9, a, 0x9ffff0, 3); }
  }
  /** BASTION rocket exhaust: a flame tongue and sparks, no smoke left hanging. */
  rocketTrail(x: number, y: number, z: number) {
    this.fire.emit(x, y, z, (Math.random() - 0.5) * 1.2, 0.3, (Math.random() - 0.5) * 1.2, 0.14, 0.7, 0.25, 0xffe080, 0xe03810, 1, 3, 0);
    if (Math.random() < 0.4) this.glow.emit(x, y, z, (Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4, 0.25, 0.3, 0.1, 0xffc060, 0xff4010, 1, 2, -10);
  }
  /** SWIFT micro-missile: a thin cyan comet tail. */
  swarmTrail(x: number, y: number, z: number) {
    this.glow.emit(x, y, z, 0, 0, 0, 0.22, 0.45, 0.08, 0x9ffff0, 0x1890d0, 0.9, 0);
  }
  /** SWIFT micro-missile hit: a crisp cyan pop with a ring of sparks. */
  swarmPop(x: number, y: number, z: number) {
    this.glow.emit(x, y, z, 0, 0, 0, 0.14, 2.6, 3.4, 0xd8fff8, 0x20c0d0, 1);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28, sp = 9 + Math.random() * 5; this.glow.emit(x, y, z, Math.cos(a) * sp, 1 + Math.random() * 4, Math.sin(a) * sp, 0.22, 0.4, 0.1, 0x8ffff0, 0x1080c0, 1, 3, -12); }
    this.flashLight(x, y + 1, z, 0x60f0e0, 6, 0.14);
  }
  /** BASTION heat-axe finisher: the axe hits the ground, a ring of fire and a shock wave. */
  heatSlam(x: number, z: number, r: number) {
    this.shock.push({ x, z, t: 0, max: 0.4, r: r * 1.4 });
    for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.28, sp = 10 + Math.random() * 6; this.fire.emit(x + Math.cos(a) * 0.8, 0.4, z + Math.sin(a) * 0.8, Math.cos(a) * sp, 1 + Math.random() * 2, Math.sin(a) * sp, 0.3 + Math.random() * 0.15, 1, 2.2, 0xffe070, 0xc82a10, 1, 4, 0.5); }
    this.shockwave(x, 0.5, z, 0.8);
    this.flashLight(x, 2, z, 0xff7030, 12, 0.3);
  }
  /** A ring that bends the picture and shoves a wave of dust across the sand. */
  shockwave(x: number, y: number, z: number, size: number) {
    if (this.quality === 'high') this.waves.push({ x, y: Math.max(0.5, y), z, t: 0, max: 0.55, r: 9 * size, k: Math.min(1.2, 0.5 + size * 0.3) });
    const n = Math.round(10 + size * 6);
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + Math.random() * 0.3, sp = (13 + Math.random() * 5) * size; this.cel.emit(x + Math.cos(a) * size, 0.35, z + Math.sin(a) * size, Math.cos(a) * sp, 0.4 + Math.random() * 0.6, Math.sin(a) * sp, 0.9 + Math.random() * 0.4, 0.8 * size, 2.4 * size, 0xc4ae94, 0x7a6a5e, 0.65, 3.2, 0.1); }
  }
  /** A frame's core goes: flash and a cross of light, a beat, the main blast, smaller pops, burning debris. */
  death(x: number, y: number, z: number, size: number, onBlast?: () => void) {
    this.glow.emit(x, y + 0.5, z, 0, 0, 0, 0.2, 2 * size, 4 * size, 0xffffff, 0x9fe0ff, 0.8);
    this.cross.emit(x, y + 0.8, z, 0, 0, 0, 0.36, 9 * size, 14 * size, 0xffffff, 0xffd090, 1, 0, 0, 0);
    this.cross.emit(x, y + 0.8, z, 0, 0, 0, 0.26, 4 * size, 8 * size, 0xffe8b0, 0xff8040, 0.9, 0, 0, 0);
    this.flashLight(x, y + 2, z, 0xfff0d0, 12 * size, 0.25);
    this.sparks(x, y + 0.5, z, Math.round(6 * size), 0xfff0c0);
    this.after(0.2, () => {
      this.explode(x, y, z, size); onBlast?.();
      const n = Math.round(3 + size * 3);
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, sp = 6 + Math.random() * 8; this.chunks.push({ x, y: y + 1, z, vx: Math.cos(a) * sp, vy: 8 + Math.random() * 9, vz: Math.sin(a) * sp, t: 1.2 + Math.random() * 0.8, hot: Math.random() }); }
    });
    const pops = size >= 1.5 ? 3 : size >= 1 ? 2 : 1;
    for (let i = 0; i < pops; i++) this.after(0.42 + i * 0.17 + Math.random() * 0.08, () => this.explode(x + (Math.random() - 0.5) * 2.5 * size, y + Math.random() * size, z + (Math.random() - 0.5) * 2.5 * size, 0.45 + size * 0.15, false));
  }
  /** A fire-support shell landing: a tall stacked column of fire, a shock wave and a crater of dust. */
  column(x: number, z: number) {
    this.explode(x, 0.6, z, 1.3);
    for (let i = 1; i <= 2; i++) this.after(i * 0.08, () => this.boom.emit(x + (Math.random() - 0.5) * 1.5, 1.5 + i * 3.4, z + (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2, 6 - i, (Math.random() - 0.5) * 2, 0.8 + Math.random() * 0.3, 7.5 - i * 1.5, 8.5 - i * 1.2, 0xffffff, 0xffffff, 1, 0.6, 0));
    for (let i = 0; i < 10; i++) this.fire.emit(x + (Math.random() - 0.5) * 1.5, 1, z + (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 3, 14 + Math.random() * 10, (Math.random() - 0.5) * 3, 0.5 + Math.random() * 0.3, 2, 3.2, 0xfff0a0, 0xd04018, 1, 2.2, 0);
    for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28, sp = 8 + Math.random() * 10; this.glow.emit(x, 1, z, Math.cos(a) * sp, 12 + Math.random() * 12, Math.sin(a) * sp, 0.7 + Math.random() * 0.5, 0.5, 0.2, 0xffd080, 0xff5010, 1, 0.8, -26); }
    this.flashLight(x, 6, z, 0xffc070, 22, 0.55);
  }
  /** A round falling from the sky: a glowing streak and a cel smoke trail (call per frame while it falls). */
  incoming(x: number, y: number, z: number, col = 0xfff0c0, hot = 0xff9030, smoke = true) {
    for (let i = 0; i < 3; i++) this.glow.emit(x, y + i * 1.6, z, 0, -60, 0, 0.06, 0.8 - i * 0.2, 0.4, i ? hot : col, hot, 0.6);
    if (smoke && Math.random() < 0.6) this.cel.emit(x + (Math.random() - 0.5) * 0.4, y + 1.5, z + (Math.random() - 0.5) * 0.4, 0, 1, 0, 0.9 + Math.random() * 0.4, 0.5, 1.6, 0xd8d0cc, 0x6a6470, 0.7, 2, 0.1);
  }
  /** A shield breaking: glass shards, a ring, a flash. */
  shatter(x: number, y: number, z: number, r: number, col: number) {
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * 6.28, el = Math.random() * 1.4 - 0.2, sp = 7 + Math.random() * 9;
      const dx = Math.cos(a) * Math.cos(el), dy = Math.sin(el), dz = Math.sin(a) * Math.cos(el);
      this.shards.emit(x + dx * r, y + dy * r, z + dz * r, dx * sp, dy * sp + 4, dz * sp, 0.6 + Math.random() * 0.5, 0.7 + Math.random() * 0.5, 0.3, col, 0x2040ff, 1, 1.2, -16, (Math.random() - 0.5) * 18);
    }
    this.glow.emit(x, y, z, 0, 0, 0, 0.25, r * 3, r * 5, 0xffffff, col, 1);
    this.flashLight(x, y + 1, z, col, 12, 0.35);
    this.shock.push({ x, z, t: 0, max: 0.5, r: r * 2.5 });
    if (this.quality === 'high') this.waves.push({ x, y, z, t: 0, max: 0.45, r: r * 3, k: 0.7 });
    this.kick = Math.max(this.kick, 0.4);
  }
  /** A saber swing: a fading arc of light drawn round (x,z) from angle a0 to a1. */
  arc(x: number, y: number, z: number, a0: number, a1: number, r: number, col = 0x5ce0ff, core = 0xf4fdff, smear = 0x2a90d0, w = 1) { this.arcs.push({ x, y, z, a0, a1, r, t: 0, max: 0.42, col, core, smear, w }); if (this.quality === 'high') for (let i = 0; i < 5; i++) { const u = i / 4, a = a0 + (a1 - a0) * u; this.after(u * 0.08, () => this.haze(x + Math.sin(a) * r, y, z + Math.cos(a) * r, 1.6, 0.8)); } }
  /** A fire that keeps burning on a wreck; it lights the ground under it. */
  burn(x: number, y: number, z: number, s = 1, wreck = false) {
    if (Math.random() < 0.5) this.fire.emit(x + (Math.random() - 0.5) * s, y, z + (Math.random() - 0.5) * s, 0, 2 + Math.random() * 2, 0, 0.5 + Math.random() * 0.3, 1 * s, 0.3 * s, 0xffd060, 0xc02010, 0.95, 1, 1);
    if (wreck) { // 0.18: hand-drawn flame tongues (painted puffs that lick up and shrink) and a tall black smoke column
      for (let i = 0; i < 2; i++) if (Math.random() < 0.6) this.cel.emit(x + (Math.random() - 0.5) * s * 1.6, y + 0.5 + Math.random() * 0.6, z + (Math.random() - 0.5) * s * 1.6, (Math.random() - 0.5) * 0.8, 3.2 + Math.random() * 2.8, (Math.random() - 0.5) * 0.8, 0.42 + Math.random() * 0.25, 1.5 * s, 0.35 * s, 0xffe070, 0xf05a18, 1, 1, 1.5);
      if (Math.random() < 0.5) this.glow.emit(x + (Math.random() - 0.5) * s, y + 0.9, z + (Math.random() - 0.5) * s, 0, 2.5, 0, 0.3, 2.2 * s, 0.8 * s, 0xffa040, 0xff3010, 0.55);
      if (Math.random() < 0.3) this.cel.emit(x, y + 1.2, z, 0.5 + Math.random() * 0.4, 3.6 + Math.random() * 1.4, -0.3, 4.2 + Math.random() * 1.8, 1.3 * s, 6.5 * s, 0x221e24, 0x3e3a44, 0.85, 0.25, 0.15);
    } else if (Math.random() < 0.2) this.cel.emit(x, y + 1, z, 0.8, 2.2, -0.4, 2.6 + Math.random() * 1.6, 1.2 * s, 4.4 * s, 0x6e6674, 0x3c3844, 0.6, 0.5, 0.25);
    if (Math.random() < 0.06) this.stars.emit(x, y + 0.5, z, (Math.random() - 0.5) * 1.5, 3 + Math.random() * 2, (Math.random() - 0.5) * 1.5, 1.4, 0.16, 0.08, 0xffb050, 0xff4010, 1, 0.6, 0.4, 2);
    this.ground.add(x, 0.12, z, 7 * s + 1.5, 7 * s + 1.5, 0, 0xff6a20, 0.3 + Math.sin(this.clock * 17 + x) * 0.06 + Math.random() * 0.06);
  }
  /** Heat haze over something hot (post bends the picture here this frame). */
  haze(x: number, y: number, z: number, r: number, k: number) { if (this.quality === 'high') this.heat.push({ x, y, z, r, k }); }
  shock: { x: number; z: number; t: number; max: number; r: number }[] = [];
  /** Per frame: tracers, rings, landing marks. Callers fill them through the pools between begin and end. */
  begin() { this.streaks.begin(); this.rings.begin(); this.marks.begin(); this.ground.begin(); this.heat.length = 0; }
  end(dt: number) {
    this.shock = this.shock.filter(s => (s.t += dt) < s.max);
    for (const s of this.shock) { const k = s.t / s.max; this.rings.add(s.x, 0.2, s.z, s.r * (0.3 + k), s.r * (0.3 + k), 0, 0xffc080, (1 - k) * 0.9); }
    this.waves = this.waves.filter(w => (w.t += dt) < w.max);
    this.arcs = this.arcs.filter(a => (a.t += dt) < a.max);
    for (const a of this.arcs) {
      // 0.18: a curved swing trail: a wide cyan edge, a white-hot core, and a soft smear on the inside of the curve
      const k = a.t / a.max, n = 20, sweep = Math.min(1, a.t / 0.08);
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1); if (u > sweep) break;
        const ang = a.a0 + (a.a1 - a.a0) * u, head = u > sweep - 0.25 ? 1 : 0.6;
        const fade = (1 - k) * (0.25 + u * 0.75);
        const px = a.x + Math.sin(ang) * a.r, pz = a.z + Math.cos(ang) * a.r;
        this.streaks.add(px, a.y, pz, (1.25 * head + 0.35) * a.w, a.r * 0.26, ang + Math.PI / 2, a.col, 2.6 * fade);
        this.streaks.add(px, a.y, pz, (0.32 * head + 0.1) * a.w, a.r * 0.24, ang + Math.PI / 2, a.core, 3.4 * fade);
        const ix = a.x + Math.sin(ang) * a.r * 0.7, iz = a.z + Math.cos(ang) * a.r * 0.7;
        this.streaks.add(ix, a.y - 0.05, iz, a.r * 0.55, a.r * 0.24, ang + Math.PI / 2, a.smear, 0.9 * fade);
      }
    }
    // 0.18: star-shaped muzzle flashes (gold, a long spike down the barrel, a short cross, small diagonal points)
    this.flashes = this.flashes.filter(f => (f.t += dt) < f.max);
    for (const f of this.flashes) { const k = 1 - f.t / f.max, s = f.s * (0.7 + k * 0.5);
      const P = f.pal;
      this.streaks.add(f.x, f.y, f.z, 0.42 * s, 3.0 * s, f.yaw, P[0], 3.2 * k); this.streaks.add(f.x, f.y, f.z, 0.14 * s, 2.4 * s, f.yaw, P[1], 3 * k);
      this.streaks.add(f.x, f.y, f.z, 0.32 * s, 1.5 * s, f.yaw + Math.PI / 2, P[2], 2.6 * k);
      this.streaks.add(f.x, f.y, f.z, 0.2 * s, 0.95 * s, f.yaw + Math.PI / 4 + f.spin, P[3], 2 * k); this.streaks.add(f.x, f.y, f.z, 0.2 * s, 0.95 * s, f.yaw - Math.PI / 4 + f.spin, P[3], 2 * k); }
    { const C = this.cases; let i = 0;
      for (const c of C.list) { c.t -= dt;
        if (c.y > 0.06 || c.vy > 0) { c.vy -= 24 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.wx * dt; c.ry += c.wy * dt; if (c.y < 0.06) { c.y = 0.06; if (c.vy < -3) { c.vy *= -0.35; c.vx *= 0.5; c.vz *= 0.5; c.wx *= 0.5; } else { c.vy = 0; c.vx = c.vz = 0; c.rx = Math.PI / 2; } } }
        const sc = Math.min(1, c.t * 2); C.e.set(c.rx, c.ry, 0); C.q.setFromEuler(C.e); C.m.compose(C.p.set(c.x, c.y, c.z), C.q, C.s.set(sc, sc, sc)); C.mesh.setMatrixAt(i++, C.m); }
      C.list = C.list.filter(c => c.t > 0); C.mesh.count = i; C.mesh.instanceMatrix.needsUpdate = true; }
    this.streaks.end(); this.rings.end(); this.marks.end(); this.ground.end();
  }
  clear() { for (const p of [this.smoke, this.fire, this.glow, this.stars, this.boom, this.cel, this.cross, this.shards]) p.clear(); this.shock = []; this.waves = []; this.chunks = []; this.arcs = []; this.later = []; this.flashes = []; this.cases.list = []; this.cases.mesh.count = 0; this.ribbons.clear(); }
}
