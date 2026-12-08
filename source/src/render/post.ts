// The night look: bloom on bright lights, filmic tone map, a cool moonlit grade, vignette, a light grain.
import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene; uniform sampler2D tDepth;
uniform float uTime, uGrain, uHurt, uFlash, uNear, uFar, uInk, uExpo; uniform vec3 uMood;
uniform vec2 uRes;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float lin(vec2 uv){ float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear)); }
void main(){
  vec2 uv = vUv;
  vec2 d = uv - 0.5;
  float r2 = dot(d, d);
  vec2 off = d * r2 * 0.01;
  vec3 c;
  c.r = texture2D(tScene, uv + off).r; c.g = texture2D(tScene, uv).g; c.b = texture2D(tScene, uv - off).b;
  c = max(c, 0.0);
  // bloom: wide soft glow of whatever is very bright (thrusters, muzzle flashes, fire, beams)
  vec3 bl = vec3(0.0); vec2 px = 1.0 / uRes;
  for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236 + 0.2; vec2 o = vec2(cos(a), sin(a)) * px;
    bl += max(texture2D(tScene, uv + o * 4.0).rgb - 1.0, 0.0) * 0.5;
    bl += max(texture2D(tScene, uv + o * 10.0).rgb - 1.0, 0.0) * 0.35;
    bl += max(texture2D(tScene, uv + o * 22.0).rgb - 1.0, 0.0) * 0.2; }
  c += bl * 0.09;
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
  c *= 1.0 - smoothstep(0.25, 0.9, r2 * 1.5) * 0.45;
  c = mix(c, vec3(0.7, 0.0, 0.05), uHurt * smoothstep(0.1, 0.5, r2) * 0.8);
  c = mix(c, vec3(1.0, 0.95, 0.85), uFlash * 0.35);
  float g = hash(uv * uRes + fract(uTime * 7.13) * 431.0) - 0.5;
  c += g * uGrain;
  gl_FragColor = vec4(c, 1.0);
}`;

export class Post {
  target: THREE.WebGLRenderTarget;
  mat: THREE.ShaderMaterial;
  private sc = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  enabled = true; hurt = 0; flash = 0;
  constructor(private renderer: THREE.WebGLRenderer) {
    this.target = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType });
    this.target.depthTexture = new THREE.DepthTexture(4, 4);
    this.target.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: this.target.texture }, tDepth: { value: this.target.depthTexture }, uTime: { value: 0 }, uGrain: { value: 0.022 }, uHurt: { value: 0 }, uFlash: { value: 0 }, uNear: { value: 1 }, uFar: { value: 200 }, uInk: { value: 0 }, uExpo: { value: 0.95 }, uMood: { value: new THREE.Vector3(1, 1, 1) }, uRes: { value: new THREE.Vector2(1, 1) } },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); quad.frustumCulled = false; this.sc.add(quad);
  }
  setSize(w: number, h: number) { this.target.setSize(w, h); this.mat.uniforms.uRes.value.set(w, h); }
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, t: number) {
    if (!this.enabled) { this.renderer.setRenderTarget(null); this.renderer.render(scene, camera); return; }
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    const u = this.mat.uniforms;
    u.uTime.value = t; u.uHurt.value = this.hurt; u.uFlash.value = this.flash; u.uNear.value = camera.near; u.uFar.value = camera.far;
    this.renderer.render(this.sc, this.cam);
  }
}
