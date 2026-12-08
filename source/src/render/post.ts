// The OVA film look: ink lines found from depth (hand-inked edges on rock and cliff), a cool night grade,
// a soft halation on bright lights, vignette, chromatic fringe and film grain.
import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene; uniform sampler2D tDepth;
uniform float uTime, uGrain, uHurt, uFlash, uNear, uFar, uInk;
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
  // halation: a wide soft bloom of whatever is very bright (beams, fire, thrusters)
  vec3 bl = vec3(0.0); vec2 px = 1.0 / uRes;
  for (int i = 0; i < 8; i++) { float a = float(i) * 0.785; vec2 o = vec2(cos(a), sin(a)) * px * 9.0; vec3 s = texture2D(tScene, uv + o).rgb; bl += max(s - 0.85, 0.0); vec3 s2 = texture2D(tScene, uv + o * 2.4).rgb; bl += max(s2 - 0.85, 0.0) * 0.6; }
  c += bl * vec3(0.16, 0.13, 0.11);
  // ink: depth discontinuities become dark lines
  if (uInk > 0.5) {
    float dc = lin(uv);
    float e = 0.0;
    e = max(e, abs(lin(uv + vec2(px.x, 0.0)) - dc)); e = max(e, abs(lin(uv - vec2(px.x, 0.0)) - dc));
    e = max(e, abs(lin(uv + vec2(0.0, px.y)) - dc)); e = max(e, abs(lin(uv - vec2(0.0, px.y)) - dc));
    float ink = smoothstep(0.035, 0.07, e / dc);
    c = mix(c, c * 0.12 + vec3(0.01, 0.01, 0.02), ink * 0.85);
  }
  c = c * (1.0 + c / 5.0) / (1.0 + c);
  c = pow(c, vec3(1.0 / 2.2));
  // late-80s cel grade: lift shadows to violet, warm the highs a touch, ease saturation
  c = vec3(0.012, 0.016, 0.04) + c * vec3(0.98, 1.0, 1.06);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 0.92);
  c *= 1.0 - smoothstep(0.2, 0.8, r2 * 1.6) * 0.5;
  c = mix(c, vec3(0.7, 0.0, 0.05), uHurt * smoothstep(0.1, 0.5, r2) * 0.8);
  c = mix(c, vec3(1.0, 0.95, 0.85), uFlash * 0.35);
  float g = hash(uv * uRes + fract(uTime * 7.13) * 431.0) - 0.5;
  c += g * uGrain;
  gl_FragColor = vec4(c, 1.0);
}`;

export class Post {
  target: THREE.WebGLRenderTarget;
  private mat: THREE.ShaderMaterial;
  private sc = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  enabled = true; hurt = 0; flash = 0;
  constructor(private renderer: THREE.WebGLRenderer) {
    this.target = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType });
    this.target.depthTexture = new THREE.DepthTexture(4, 4);
    this.target.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: this.target.texture }, tDepth: { value: this.target.depthTexture }, uTime: { value: 0 }, uGrain: { value: 0.05 }, uHurt: { value: 0 }, uFlash: { value: 0 }, uNear: { value: 1 }, uFar: { value: 200 }, uInk: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) } },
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
