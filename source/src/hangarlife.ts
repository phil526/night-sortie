// 0.21.0: the hangar comes alive. Shared by the hangar menu and the opening's launch deck.
// Light shafts under every ceiling lamp with dust turning in them, amber beacons sweeping,
// steam off the vents and umbilicals, a welder at work up on a catwalk with sparks falling,
// a tow tractor crossing the deck with its cart, people moving behind the control-room glass,
// and painted signs. Almost all of it is a handful of merged, unlit draws, so the iPad keeps up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const blobTex = (() => { let t: THREE.Texture | null = null; return () => {
  if (t) return t; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); t = new THREE.CanvasTexture(c); return t; }; })();
const puffTex = (() => { let t: THREE.Texture | null = null; return () => {
  if (t) return t; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  for (let i = 0; i < 14; i++) { const x = 64 + (Math.random() - 0.5) * 50, y = 64 + (Math.random() - 0.5) * 50, r = 18 + Math.random() * 26; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  t = new THREE.CanvasTexture(c); return t; }; })();

/** A pool of soft round particles drawn in one call (per-particle size, alpha and colour). */
class Pool {
  pts: THREE.Points; n: number;
  pos: Float32Array; vel: Float32Array; life: Float32Array; max: Float32Array; size: Float32Array; alpha: Float32Array; col: Float32Array; grow: Float32Array; grav: Float32Array;
  private next = 0;
  constructor(scene: THREE.Scene, n: number, tex: THREE.Texture, additive: boolean, public fade: 'inout' | 'out' = 'out') {
    this.n = n;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1);
    this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.col = new Float32Array(n * 3).fill(1); this.grow = new Float32Array(n); this.grav = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 700 } },
      vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC; uniform float scale; void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); float dz = -mv.z; vA *= smoothstep(0.8, 3.0, dz); gl_PointSize = min(size * scale / max(0.5, dz), 160.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map; varying float vA; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA); if (gl_FragColor.a < 0.004) discard; }',
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.pts = new THREE.Points(g, mat); this.pts.frustumCulled = false; scene.add(this.pts);
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grow: number, grav: number, c: number): number {
    const i = this.next; this.next = (this.next + 1) % this.n;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.life[i] = life; this.max[i] = life; this.size[i] = size; this.grow[i] = grow; this.grav[i] = grav;
    this.col[i * 3] = ((c >> 16) & 255) / 255; this.col[i * 3 + 1] = ((c >> 8) & 255) / 255; this.col[i * 3 + 2] = (c & 255) / 255;
    return i;
  }
  update(dt: number, peak = 1) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt; const k = Math.max(0, this.life[i] / this.max[i]);
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      this.alpha[i] = peak * (this.fade === 'inout' ? Math.sin(Math.PI * k) : k);
    }
    const g = this.pts.geometry; for (const a of ['position', 'size', 'alpha', 'color']) (g.getAttribute(a) as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** Painted signs on one canvas, cut into planes (one draw). */
function signs(): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d')!;
  const panel = (x: number, y: number, w: number, h: number, bg: string, fg: string, lines: [string, number][], stripe = false) => {
    g.fillStyle = bg; g.fillRect(x, y, w, h);
    if (stripe) { g.save(); g.beginPath(); g.rect(x, y + h - 22, w, 22); g.clip(); for (let i = -2; i < w / 20 + 2; i++) { g.fillStyle = i % 2 ? '#111' : '#e0b030'; g.beginPath(); g.moveTo(x + i * 20, y + h); g.lineTo(x + i * 20 + 20, y + h - 22); g.lineTo(x + i * 20 + 40, y + h - 22); g.lineTo(x + i * 20 + 20, y + h); g.fill(); } g.restore(); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let yy = y + 14; const tot = lines.reduce((a, l) => a + l[1] * 1.15, 0); yy = y + (h - (stripe ? 22 : 0) - tot) / 2;
    for (const [t, s] of lines) { g.font = `bold ${s}px "Arial Narrow", Arial, sans-serif`; yy += s * 0.575; g.fillText(t, x + w / 2, yy); yy += s * 0.575; }
    // wear: scuffs and rust streaks
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.18})`; g.fillRect(x + Math.random() * w, y + Math.random() * h, 2 + Math.random() * 18, 1 + Math.random() * 3); }
    for (let i = 0; i < 4; i++) { const sx = x + Math.random() * w; const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(90,40,10,.35)'); gr.addColorStop(1, 'rgba(90,40,10,0)'); g.fillStyle = gr; g.fillRect(sx, y, 3 + Math.random() * 4, h * (0.4 + Math.random() * 0.6)); }
  };
  panel(0, 0, 512, 256, '#c8a22a', '#141414', [['CAUTION', 72], ['JET BLAST AREA', 40], ['KEEP CLEAR WHEN LIGHTS ARE RED', 22]], true);   // 0
  panel(512, 0, 512, 256, '#2a3038', '#e8e4d8', [['CV-03  HALCYON', 54], ['HANGAR 03 · LAUNCH DECK', 30], ['FRAME BAYS 05 – 09', 24]]);       // 1
  panel(0, 256, 512, 256, '#a82a22', '#f4ece0', [['NO NAKED FLAME', 52], ['FUEL AND ORDNANCE', 30], ['HANDLING ZONE', 30]]);                   // 2
  panel(512, 256, 256, 256, '#e8e4d8', '#1a1a1a', [['EYE', 44], ['WASH', 44], ['⟶', 50]]);                                                       // 3
  panel(768, 256, 256, 256, '#2e5a3a', '#f0f0e8', [['MUSTER', 40], ['STATION', 40], ['B', 70]]);                                              // 4
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const quads: THREE.BufferGeometry[] = [];
  // [u0, v0, u1, v1, w, h, x, y, z, rotY]
  const put: number[][] = [
    [0, 0.5, 0.5, 1, 3.2, 1.6, -7.2, 3.4, -7.72, 0],          // caution, back wall left of the blast door
    [0.5, 0.5, 1, 1, 4.2, 2.1, 6.6, 6.6, -7.72, 0],           // ship name, back wall right, high
    [0, 0, 0.5, 0.5, 2.6, 1.3, 7.4, 2.6, -7.72, 0],           // no flame
    [0.5, 0, 0.75, 0.5, 0.9, 0.9, -10.68, 1.9, 6.5, Math.PI / 2],   // eye wash, left wall
    [0.75, 0, 1, 0.5, 1.1, 1.1, 10.68, 2.0, 12.5, -Math.PI / 2],    // muster, right wall
    [0, 0.5, 0.5, 1, 3.0, 1.5, -10.68, 3.0, 24, Math.PI / 2],       // caution, left wall further down
    [0, 0, 0.5, 0.5, 2.4, 1.2, 10.68, 2.4, 30, -Math.PI / 2],       // no flame, right wall by the racks
  ];
  for (const [u0, v0, u1, v1, w, h, x, y, z, r] of put) {
    const q = new THREE.PlaneGeometry(w, h); const uv = q.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
    q.rotateY(r); q.translate(x, y, z); quads.push(q);
  }
  const m = new THREE.Mesh(mergeGeometries(quads), new THREE.MeshBasicMaterial({ map: tex, color: 0x9a9a98, fog: true }));
  m.name = 'signs'; return m;
}

/** The renderer's pixel ratio, set by main on resize: point sprites are sized in real pixels. */
let PR = 1; export function setLifePR(pr: number) { PR = pr; }
/** Sprite scale for a camera (screen height in drawn pixels over the view's half-angle). */
export function lifeScale(fov: number) { return window.innerHeight * PR * 0.5 / Math.tan(fov * Math.PI / 360); }
export class HangarLife {
  private shafts: THREE.Mesh | null = null; private shaftMat: THREE.ShaderMaterial;
  private motes: Pool; private steam: Pool; private sparks: Pool; private flashes: Pool;
  private beams: THREE.Object3D[] = []; private moteBox = { x: 9, y0: 0.3, y1: 10.5, z0: -7, z1: 24 };
  private tractor: THREE.Group; private beacon: THREE.Mesh; private heads: THREE.Mesh;
  private shadows: THREE.Mesh[] = []; private ctrl: THREE.MeshBasicMaterial[] = [];
  private t = 0; private weldT = 0; private weldOn = 0;
  private vents: [number, number, number][] = [[-9.6, 0.1, -3], [9.6, 0.1, 6], [-9.6, 0.1, 15], [9.6, 0.1, 22], [-9.6, 0.1, 30], [9.6, 0.1, 38]];
  private welders: [number, number, number][] = [[-7.4, 5.3, -4.6], [7.8, 9.1, 10.5]];
  constructor(private scene: THREE.Scene, hangar: THREE.Object3D | null, private lite: boolean) {
    // ---- light shafts: a soft cone under each ceiling lamp, merged into one draw
    this.shaftMat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uA: { value: lite ? 0.085 : 0.13 } },
      vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vY = uv.y; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform float uT; uniform float uA; varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vec3 n = vN / max(length(vN), 1e-4); vec3 v = vV / max(length(vV), 1e-4); float edge = pow(clamp(abs(dot(n, v)), 0.0, 1.0), 1.6); float fall = pow(clamp(vY, 0.0, 1.0), 1.4); float drift = 0.8 + 0.2 * sin(vW.y * 1.7 + vW.z * 0.6 - uT * 0.7); float near = smoothstep(2.0, 7.0, distance(cameraPosition, vW)); gl_FragColor = vec4(vec3(1.0, 0.94, 0.84) * clamp(uA * edge * fall * drift * near, 0.0, 1.0), 1.0); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const cones: THREE.BufferGeometry[] = [];
    const lampPos: THREE.Vector3[] = [];
    if (hangar) {
      hangar.updateMatrixWorld(true);
      hangar.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (/^lamp\d/.test(m.name)) { const v = new THREE.Vector3(); m.getWorldPosition(v); lampPos.push(v); } if (/^ctrl/.test(m.name)) this.ctrl.push(m.material as THREE.MeshBasicMaterial); });
    }
    if (!lampPos.length) for (let i = 0; i < 11; i++) for (const sx of [-1, 1]) lampPos.push(new THREE.Vector3(sx * 4.8, 10.95, -4 + i * 6));
    for (const p of lampPos) {
      if (Math.abs(p.z - 2) < 2.5) continue; // not straight through the parked frame
      const h = p.y - 0.05, c = new THREE.CylinderGeometry(0.7, 3.4, h, lite ? 10 : 16, 1, true);
      c.translate(p.x, p.y - h / 2 - 0.05, p.z); cones.push(c);
    }
    this.shafts = new THREE.Mesh(mergeGeometries(cones), this.shaftMat); this.shafts.renderOrder = 2; scene.add(this.shafts);
    // ---- particles
    const tex = blobTex();
    this.motes = new Pool(scene, lite ? 160 : 420, tex, true, 'inout');
    for (let i = 0; i < this.motes.n; i++) this.spawnMote(true);
    this.steam = new Pool(scene, lite ? 24 : 90, puffTex(), false, 'inout');
    this.sparks = new Pool(scene, lite ? 60 : 160, tex, true);
    this.flashes = new Pool(scene, 8, tex, true);
    // ---- amber beacon sweeps on the tower tops: two flat additive blades each, spinning
    const bladeG = new THREE.PlaneGeometry(9, 1.6); bladeG.translate(4.5, 0, 0);
    const bladeM = new THREE.MeshBasicMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 32; const g = c.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, 'rgba(255,170,40,.9)'); gr.addColorStop(1, 'rgba(255,170,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 32); const v = g.createLinearGradient(0, 0, 0, 32); v.addColorStop(0, 'rgba(0,0,0,1)'); v.addColorStop(0.5, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = v; g.fillRect(0, 0, 128, 32); return new THREE.CanvasTexture(c); })(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.55, fog: false });
    for (const sx of [-1, 1]) {
      const b = new THREE.Group(); b.position.set(sx * 6.6, 9.45, 2);
      for (const a of [0, Math.PI]) { const m = new THREE.Mesh(bladeG, bladeM); m.rotation.set(Math.PI / 2 - 0.12, 0, a); const holder = new THREE.Group(); holder.rotation.y = a; holder.add(m); b.add(holder); }
      b.rotation.y = sx * 1.3; scene.add(b); this.beams.push(b);
    }
    // ---- a tow tractor crossing the back of the deck, pulling a parts cart
    const T = this.tractor = new THREE.Group();
    const std = (c: number, r = 0.7, m = 0.2) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const yel = std(0xd2a22a, 0.6), dark = std(0x24262a, 0.8), grey = std(0x55595f, 0.7), tyre = std(0x111214, 0.95, 0);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D = T) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o; };
    add(new THREE.BoxGeometry(1.5, 0.55, 2.4), yel, 0, 0.62, 0);                        // body
    add(new THREE.BoxGeometry(1.4, 0.5, 0.9), yel, 0, 1.12, 0.55);                      // engine hood
    add(new THREE.BoxGeometry(1.3, 0.08, 0.9), dark, 0, 1.4, -0.45);                    // roof
    for (const sx of [-1, 1]) for (const z of [-0.85, -0.05]) add(new THREE.BoxGeometry(0.06, 0.62, 0.06), dark, sx * 0.6, 1.1, z);   // cab posts
    add(new THREE.BoxGeometry(0.45, 0.5, 0.45), dark, 0, 1.0, -0.5);                    // seat
    add(new THREE.BoxGeometry(1.56, 0.12, 0.1), std(0x18191c), 0, 0.5, 1.22);           // bumper
    for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(0.22, 0.1, 0.02), i % 2 ? std(0x18191c) : yel, -0.55 + i * 0.22, 0.62, 1.21);
    const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14); wheel.rotateZ(Math.PI / 2);
    for (const sx of [-1, 1]) for (const z of [-0.8, 0.8]) add(wheel, tyre, sx * 0.78, 0.34, z);
    this.beacon = add(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa020, fog: false }), 0, 1.5, -0.45);
    this.heads = add(new THREE.BoxGeometry(1.0, 0.1, 0.02), new THREE.MeshBasicMaterial({ color: 0xfff4d0, fog: false }), 0, 0.82, 1.21);
    // headlight pools on the deck
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.6), new THREE.MeshBasicMaterial({ map: tex, color: 0x6a6450, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.04, 3.0); T.add(pool);
    // the cart behind it, a crated rifle magazine on it
    const cart = new THREE.Group(); cart.position.set(0, 0, -2.6); T.add(cart);
    add(new THREE.BoxGeometry(1.4, 0.16, 2.0), grey, 0, 0.5, 0, cart);
    add(new THREE.BoxGeometry(0.08, 0.08, 0.9), dark, 0, 0.48, 1.3, cart);
    add(new THREE.BoxGeometry(1.0, 0.7, 1.4), std(0x4a5058), 0, 0.93, 0, cart);
    add(new THREE.BoxGeometry(1.04, 0.1, 1.44), yel, 0, 1.12, 0, cart);
    for (const sx of [-1, 1]) add(wheel, tyre, sx * 0.62, 0.3, 0, cart);
    T.scale.setScalar(1.15); scene.add(T);
    // ---- control room: crew silhouettes moving behind the green glass (and a monitor flicker)
    const shM = new THREE.MeshBasicMaterial({ color: 0x0a1612, transparent: true, opacity: 0.85, fog: false });
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.05), shM); body.position.y = 0.45; s.add(body);
      const head = new THREE.Mesh(new THREE.CircleGeometry(0.17, 10), shM); head.position.y = 1.08; s.add(head);
      s.position.set(-3 + i * 3, 8.35, -7.36); scene.add(s); this.shadows.push(s as unknown as THREE.Mesh);
    }
    scene.add(signs());
  }
  private spawnMote(init = false) {
    const B = this.moteBox, life = 6 + Math.random() * 8;
    const i = this.motes.emit((Math.random() * 2 - 1) * B.x, B.y0 + Math.random() * (B.y1 - B.y0), B.z0 + Math.random() * (B.z1 - B.z0), (Math.random() - 0.5) * 0.16, (Math.random() - 0.4) * 0.08, (Math.random() - 0.5) * 0.16, life, 0.02 + Math.random() * 0.035, 0, 0, Math.random() < 0.2 ? 0xffe0b0 : 0xd8e4ff);
    if (init) this.motes.life[i] = life * Math.random();
  }
  /** px: pixels per unit at 1 m (so particles keep their size with the screen). */
  setScale(px: number) { for (const p of [this.motes, this.steam, this.sparks, this.flashes]) (p.pts.material as THREE.ShaderMaterial).uniforms.scale.value = px; }
  update(dt: number, opts: { tractor?: boolean; umbilical?: THREE.Vector3 | null } = {}) {
    this.t += dt; const t = this.t;
    this.shaftMat.uniforms.uT.value = t;
    // dust turning in the lamp light
    for (let i = 0; i < this.motes.n; i++) if (this.motes.life[i] <= 0 && Math.random() < 0.3) this.spawnMote();
    this.motes.update(dt, 0.55);
    // beacons spin
    for (let i = 0; i < this.beams.length; i++) this.beams[i].rotation.y += dt * (2.6 + i * 0.3);
    // steam: vents breathe in turns; the frame's umbilicals hiss
    for (let i = 0; i < this.vents.length; i++) {
      const ph = (t * 0.35 + i * 0.37) % 1; if (ph < 0.3 && Math.random() < dt * (this.lite ? 4 : 9)) { const [x, y, z] = this.vents[i]; this.steam.emit(x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.3 + (x < -5 ? 0.25 : x > 5 ? -0.25 : 0), 1.1 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3, 2.6 + Math.random(), 0.6, 1.0, -0.1, 0xb8c0cc); }
    }
    if (opts.umbilical && Math.random() < dt * 5) { const u = opts.umbilical; this.steam.emit(u.x, u.y, u.z, (Math.random() - 0.5) * 0.5, 0.5, 0.6, 1.6, 0.3, 0.9, -0.2, 0xd0d8e0); }
    this.steam.update(dt, 0.32);
    // the welders: bursts of white-blue arc light, sparks spilling off the catwalk edge
    this.weldT -= dt;
    if (this.weldT <= 0) { this.weldOn = this.weldOn > 0 ? 0 : 1.2 + Math.random() * 2.4; this.weldT = this.weldOn > 0 ? this.weldOn : 0.8 + Math.random() * 2.2; }
    if (this.weldOn > 0) {
      for (const [x, y, z] of this.welders) {
        if (Math.random() < 0.55) this.flashes.emit(x, y, z, 0, 0, 0, 0.06, 0.6 + Math.random() * 0.9, 0, 0, Math.random() < 0.5 ? 0xd8f0ff : 0x9fd0ff);
        const n = Math.random() < dt * 60 ? 1 + (this.lite ? 0 : 1) : 0;
        for (let k = 0; k < n; k++) this.sparks.emit(x, y, z, (Math.random() - 0.5) * 3.2, 0.8 + Math.random() * 2, (Math.random() - 0.5) * 3.2, 0.7 + Math.random() * 0.7, 0.05, -0.02, 9.8, Math.random() < 0.6 ? 0xffd27a : 0xfff4d8);
      }
    }
    this.flashes.update(dt, 1); this.sparks.update(dt, 1);
    // the tractor: across the back of the deck and back again, pausing at each end
    const T = this.tractor;
    if (opts.tractor === false) T.visible = false;
    else {
      T.visible = true;
      const cyc = 34, u = (t % cyc) / cyc;
      const leg = (k: number) => { const s = Math.min(1, Math.max(0, k)); return s * s * (3 - 2 * s); };
      let x: number, dir: number;
      if (u < 0.42) { x = -9 + 18 * leg(u / 0.42); dir = 1; } else if (u < 0.5) { x = 9; dir = 1; } else if (u < 0.92) { x = 9 - 18 * leg((u - 0.5) / 0.42); dir = -1; } else { x = -9; dir = -1; }
      T.position.set(x, 0, -4.4); T.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      (this.beacon.material as THREE.MeshBasicMaterial).color.setHex(Math.sin(t * 9) > 0 ? 0xffb030 : 0x402000);
    }
    // control room crew pacing; monitors flicker
    for (let i = 0; i < this.shadows.length; i++) { const s = this.shadows[i]; s.position.x = -3.5 + i * 3.2 + Math.sin(t * (0.25 + i * 0.11) + i * 2) * 1.6; }
    const f = 0.88 + Math.sin(t * 23) * 0.04 + (Math.random() < 0.02 ? -0.25 : 0);
    for (const m of this.ctrl) m.color.setRGB(0.376 * f, 1 * f, 0.69 * f);
  }
}
