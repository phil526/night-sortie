// The night look: a real bloom chain with an anamorphic lens streak, heat haze and shock-ring warps,
// filmic tone map, a cool moonlit grade, colour split on big hits, vignette and film grain.
import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene; uniform sampler2D tDepth; uniform sampler2D tBloomA; uniform sampler2D tBloomB; uniform sampler2D tStreak;
uniform float uTime, uGrain, uHurt, uFlash, uNear, uFar, uInk, uExpo, uChain, uKick, uPaint; uniform vec3 uMood;
uniform vec2 uRes; uniform vec4 uHeat[8]; uniform vec4 uWave[4];
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float lin(vec2 uv){ float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear)); }
void main(){
  vec2 uv = vUv;
  float asp = uRes.x / uRes.y;
  // heat haze: a rippling bend over thrusters and vents
  for (int i = 0; i < 8; i++) {
    vec4 h = uHeat[i]; if (h.w <= 0.0) continue;
    vec2 q = (uv - h.xy) * vec2(asp, 1.0); float f = 1.0 - smoothstep(0.0, h.z, length(q));
    if (f <= 0.0) continue;
    uv += vec2(sin(uv.y * 180.0 + uTime * 23.0 + float(i)), cos(uv.x * 160.0 - uTime * 19.0)) * 0.0022 * h.w * f;
  }
  // shock rings: the picture is pushed out in a thin band
  for (int i = 0; i < 4; i++) {
    vec4 w = uWave[i]; if (w.w <= 0.0) continue;
    vec2 q = (uv - w.xy) * vec2(asp, 1.0); float l = length(q);
    float b = exp(-pow((l - w.z) / (0.018 + w.z * 0.12), 2.0));
    uv -= (q / max(l, 1e-4)) / vec2(asp, 1.0) * b * 0.022 * w.w;
  }
  vec2 d = uv - 0.5;
  float r2 = dot(d, d);
  vec2 off = d * r2 * (0.01 + uKick * 0.05) + d * uKick * 0.006;
  vec3 c;
  c.r = texture2D(tScene, uv + off).r; c.g = texture2D(tScene, uv).g; c.b = texture2D(tScene, uv - off).b;
  c = clamp(c, 0.0, 6.0e4); if (!(c.r >= 0.0 && c.g >= 0.0 && c.b >= 0.0)) c = vec3(0.0); // NaN-safe: a bad pixel never smears across the bloom
  // bloom: wide soft glow of whatever is very bright (thrusters, muzzle flashes, fire, beams)
  vec3 bl = vec3(0.0); vec2 px = 1.0 / uRes;
  if (uChain < 0.5) for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236 + 0.2; vec2 o = vec2(cos(a), sin(a)) * px;
    bl += max(texture2D(tScene, uv + o * 4.0).rgb - 1.0, 0.0) * 0.5;
    bl += max(texture2D(tScene, uv + o * 10.0).rgb - 1.0, 0.0) * 0.35;
    bl += max(texture2D(tScene, uv + o * 22.0).rgb - 1.0, 0.0) * 0.2; }
  if (uChain > 0.5) {
    // the bloom chain (quarter and eighth res) and a horizontal lens streak
    c += texture2D(tBloomA, uv).rgb * 0.55 + texture2D(tBloomB, uv).rgb * 0.75;
    c += texture2D(tStreak, uv).rgb * vec3(0.75, 0.88, 1.25) * 0.28;
  } else c += bl * 0.09;
  if (uInk > 0.5) { float dc = lin(uv); float e = abs(lin(uv + vec2(px.x, 0.0)) - dc) + abs(lin(uv + vec2(0.0, px.y)) - dc); c *= 1.0 - smoothstep(0.05, 0.12, e / dc) * 0.3; }
  // filmic tone map (ACES fit), then a cool moonlit grade
  c *= uExpo * uMood;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  c = pow(c, vec3(1.0 / 2.2));
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 1.0);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.7);
  // moonlit split tone: blue-teal shadows, neutral highs
  float sh = 1.0 - smoothstep(0.0, 0.45, l);
  c = c * vec3(0.96, 0.99, 1.04) + vec3(-0.014, -0.002, 0.024) * sh + vec3(0.03, 0.012, -0.015) * smoothstep(0.45, 0.9, l);
  if (uPaint > 0.0) {
    // the OVA freeze frame: flat posterised cel tones, a warm paper cast and a painted grain
    vec3 pc = floor(c * 5.0 + 0.5) / 5.0;
    float pl = dot(pc, vec3(0.299, 0.587, 0.114));
    pc = mix(pc, pl * vec3(1.1, 0.96, 0.82), 0.3);
    float paper = hash(floor(vUv * uRes / 3.0)) * 0.06 - 0.03;
    c = mix(c, pc + paper, uPaint);
  }
  c *= 1.0 - smoothstep(0.25, 0.9, r2 * 1.5) * 0.45;
  c = mix(c, vec3(0.7, 0.0, 0.05), uHurt * smoothstep(0.1, 0.5, r2) * 0.8);
  c = mix(c, vec3(1.0, 0.95, 0.85), uFlash * 0.35);
  // film grain, a touch heavier in the shadows like old cel film stock
  float g = hash(vUv * uRes + fract(uTime * 7.13) * 431.0) - 0.5;
  c += g * uGrain * (1.4 - l * 0.8);
  gl_FragColor = vec4(c, 1.0);
}`;

const BRIGHT = `precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx;
void main(){ vec3 c = vec3(0.0);
  c += texture2D(tSrc, vUv + uPx * vec2(-1.0, -1.0)).rgb; c += texture2D(tSrc, vUv + uPx * vec2(1.0, -1.0)).rgb;
  c += texture2D(tSrc, vUv + uPx * vec2(-1.0, 1.0)).rgb; c += texture2D(tSrc, vUv + uPx * vec2(1.0, 1.0)).rgb; c *= 0.25;
  c = clamp(c, 0.0, 6.0e4); if (!(c.r >= 0.0 && c.g >= 0.0 && c.b >= 0.0)) c = vec3(0.0);
  float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * max(0.0, l - 0.95) / max(l, 1e-4), 1.0); }`;
const BLUR = `precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir;
void main(){ vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
  c += (texture2D(tSrc, vUv + uDir * 1.385).rgb + texture2D(tSrc, vUv - uDir * 1.385).rgb) * 0.316;
  c += (texture2D(tSrc, vUv + uDir * 3.231).rgb + texture2D(tSrc, vUv - uDir * 3.231).rgb) * 0.070;
  gl_FragColor = vec4(c, 1.0); }`;
const STREAK = `precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir;
void main(){ vec3 c = vec3(0.0); float tw = 0.0;
  for (int i = -7; i <= 7; i++) { float w = exp(-abs(float(i)) * 0.32); c += texture2D(tSrc, vUv + uDir * float(i)).rgb * w; tw += w; }
  gl_FragColor = vec4(c / tw * 1.6, 1.0); }`;

export class Post {
  target: THREE.WebGLRenderTarget;
  mat: THREE.ShaderMaterial;
  private sc = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  enabled = true; hurt = 0; flash = 0;
  private quad!: THREE.Mesh; private rq: THREE.WebGLRenderTarget[] = []; private re: THREE.WebGLRenderTarget[] = []; private rs: THREE.WebGLRenderTarget[] = [];
  private bright: THREE.ShaderMaterial; private blur: THREE.ShaderMaterial; private streak: THREE.ShaderMaterial;
  private v = new THREE.Vector3(); private v2 = new THREE.Vector3(); private right = new THREE.Vector3();
  constructor(private renderer: THREE.WebGLRenderer) {
    const mk = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rq = [mk(), mk()]; this.re = [mk(), mk()]; this.rs = [mk(), mk()];
    const pass = (fs: string, u: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
    this.bright = pass(BRIGHT, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.blur = pass(BLUR, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.streak = pass(STREAK, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.target = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType });
    this.target.depthTexture = new THREE.DepthTexture(4, 4);
    this.target.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: this.target.texture }, tDepth: { value: this.target.depthTexture }, uTime: { value: 0 }, uGrain: { value: 0.03 }, uHurt: { value: 0 }, uFlash: { value: 0 }, uNear: { value: 1 }, uFar: { value: 200 }, uInk: { value: 0 }, uExpo: { value: 0.95 }, uMood: { value: new THREE.Vector3(1, 1, 1) }, uRes: { value: new THREE.Vector2(1, 1) }, tBloomA: { value: null }, tBloomB: { value: null }, tStreak: { value: null }, uChain: { value: 1 }, uKick: { value: 0 }, uPaint: { value: 0 }, uHeat: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uWave: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) } },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); quad.frustumCulled = false; this.sc.add(quad); this.quad = quad;
  }
  setSize(w: number, h: number) {
    this.target.setSize(w, h); this.mat.uniforms.uRes.value.set(w, h);
    for (const t of this.rq) t.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    for (const t of this.re) t.setSize(Math.max(1, w >> 3), Math.max(1, h >> 3));
    for (const t of this.rs) t.setSize(Math.max(1, w >> 3), Math.max(1, h >> 4));
  }
  private run(m: THREE.ShaderMaterial, out: THREE.WebGLRenderTarget) { this.quad.material = m; this.renderer.setRenderTarget(out); this.renderer.render(this.sc, this.cam); }
  /** Effects that bend the picture this frame, in world space (from Fx). */
  fx: { heat: { x: number; y: number; z: number; r: number; k: number }[]; waves: { x: number; y: number; z: number; t: number; max: number; r: number; k: number }[]; kick: number } | null = null;
  private project(camera: THREE.PerspectiveCamera, x: number, y: number, z: number, r: number) {
    this.v.set(x, y, z).project(camera);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    this.v2.set(x, y, z).addScaledVector(this.right, r).project(camera);
    return { sx: this.v.x * 0.5 + 0.5, sy: this.v.y * 0.5 + 0.5, sr: Math.abs(this.v2.x - this.v.x) * 0.5 * (this.mat.uniforms.uRes.value.x / this.mat.uniforms.uRes.value.y), ok: this.v.z < 1 && Math.abs(this.v.x) < 1.3 && Math.abs(this.v.y) < 1.3 };
  }
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, t: number) {
    if (!this.enabled) { this.renderer.setRenderTarget(null); this.renderer.render(scene, camera); return; }
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    const u = this.mat.uniforms;
    if (u.uChain.value > 0.5) {
      const W = this.target.width, H = this.target.height;
      this.bright.uniforms.tSrc.value = this.target.texture; this.bright.uniforms.uPx.value.set(1 / W, 1 / H); this.run(this.bright, this.rq[0]);
      const qw = this.rq[0].width, qh = this.rq[0].height;
      this.blur.uniforms.tSrc.value = this.rq[0].texture; this.blur.uniforms.uDir.value.set(1 / qw, 0); this.run(this.blur, this.rq[1]);
      this.blur.uniforms.tSrc.value = this.rq[1].texture; this.blur.uniforms.uDir.value.set(0, 1 / qh); this.run(this.blur, this.rq[0]);
      const ew = this.re[0].width, eh = this.re[0].height;
      this.blur.uniforms.tSrc.value = this.rq[0].texture; this.blur.uniforms.uDir.value.set(1.5 / ew, 0); this.run(this.blur, this.re[1]);
      this.blur.uniforms.tSrc.value = this.re[1].texture; this.blur.uniforms.uDir.value.set(0, 1.5 / eh); this.run(this.blur, this.re[0]);
      // the anamorphic streak: a very wide horizontal smear of only the brightest bits, in two passes
      const sw = this.rs[0].width;
      this.streak.uniforms.tSrc.value = this.rq[1].texture; this.streak.uniforms.uDir.value.set(3 / sw, 0); this.run(this.streak, this.rs[0]);
      this.streak.uniforms.tSrc.value = this.rs[0].texture; this.streak.uniforms.uDir.value.set(9 / sw, 0); this.run(this.streak, this.rs[1]);
      u.tBloomA.value = this.rq[0].texture; u.tBloomB.value = this.re[0].texture; u.tStreak.value = this.rs[1].texture;
    }
    // heat haze and shock rings, projected to the screen
    const hs = u.uHeat.value as THREE.Vector4[], ws = u.uWave.value as THREE.Vector4[];
    for (const h of hs) h.w = 0; for (const w of ws) w.w = 0;
    if (this.fx) {
      let n = 0;
      for (const h of this.fx.heat) { if (n >= 8) break; const q = this.project(camera, h.x, h.y, h.z, h.r); if (q.ok) hs[n++].set(q.sx, q.sy, q.sr, h.k); }
      n = 0;
      for (const w of this.fx.waves) { if (n >= 4) break; const k = w.t / w.max; const q = this.project(camera, w.x, w.y, w.z, w.r * (0.15 + k)); if (q.ok) ws[n++].set(q.sx, q.sy, q.sr, w.k * (1 - k)); }
      u.uKick.value = this.fx.kick;
    }
    this.quad.material = this.mat;
    this.renderer.setRenderTarget(null);
    u.uTime.value = t; u.uHurt.value = this.hurt; u.uFlash.value = this.flash; u.uNear.value = camera.near; u.uFar.value = camera.far;
    this.renderer.render(this.sc, this.cam);
  }
}
