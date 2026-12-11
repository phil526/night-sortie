// 0.19.0: what makes each operation's ground its own place: snow-laden pines and ice spires on the White
// Shelf; canopy trees, palms and ferns over the Green Dark's river; broken tower blocks, street lamps,
// burnt cars and lane lines in Fallen City; houses, hedges, orchards, silos and a glass window strip with
// the stars underneath inside the Cylinder; habitat domes, dish antennas and big craters on Mare Noctis.
// Props are instanced in 80 m chunks along the route so the camera only draws the near ones.
import * as THREE from 'three';
import type { World } from './world';
import { ST, type Walls } from './stages';
import { propMesh, prop } from './render/models';
import { addRim, glowMat } from './render/toon';
import { glow as glowTex } from './render/textures';

type RGB = [number, number, number];
/** Per wall style: multipliers for the brown sandstone rock and olive scrub colours (linear), the landmark wreck. */
export const WALL_TINT: Record<Walls, { stone: RGB; brush: RGB; hull: RGB; hullScale: number; hullY: number; hullFire: boolean; braziers: boolean; crater: RGB }> = {
  rock: { stone: [1, 1, 1], brush: [1, 1, 1], hull: [1, 1, 1], hullScale: 1, hullY: -1.1, hullFire: true, braziers: true, crater: [1, 1, 1] },
  ice: { stone: [2.3, 5.4, 10.5], brush: [1.1, 1.5, 2.1], hull: [1.15, 1.25, 1.45], hullScale: 1, hullY: -1.6, hullFire: false, braziers: true, crater: [1.1, 1.3, 1.6] },
  trees: { stone: [1.0, 2.9, 2.7], brush: [0.7, 1.7, 0.75], hull: [0.62, 0.72, 0.55], hullScale: 1.1, hullY: -2.4, hullFire: true, braziers: true, crater: [0.65, 0.85, 0.65] },
  city: { stone: [1.2, 2.9, 5.4], brush: [0.9, 1.1, 0.8], hull: [1.05, 1.08, 1.15], hullScale: 1.7, hullY: -2.6, hullFire: true, braziers: true, crater: [0.95, 1.05, 1.15] },
  colony: { stone: [1.2, 2.8, 5.0], brush: [0.75, 1.55, 0.7], hull: [1.0, 1.02, 1.08], hullScale: 0.85, hullY: -0.9, hullFire: true, braziers: false, crater: [0.85, 1.05, 0.8] },
  moon: { stone: [1.0, 2.05, 3.5], brush: [1, 1, 1], hull: [0.95, 1.0, 1.08], hullScale: 1.15, hullY: -1.4, hullFire: false, braziers: false, crater: [1.0, 1.12, 1.3] },
};

function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Instances of one prop (and its lit windows, if it has any), bucketed in 80 m chunks along z. */
class Batch {
  private m = new Map<number, THREE.Matrix4[]>();
  private q = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0);
  constructor(public name: string) {}
  add(x: number, y: number, z: number, yaw: number, sx: number, sy = sx, sz = sx) {
    const k = Math.floor(z / 80); let a = this.m.get(k); if (!a) this.m.set(k, a = []);
    a.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), this.q.setFromAxisAngle(this.up, yaw), new THREE.Vector3(sx, sy, sz)));
  }
  build(scene: THREE.Scene, mat: THREE.Material, shadow: boolean, glow?: THREE.Material) {
    const g = propMesh(this.name)?.geometry, gg = glow ? propMesh(this.name + '_glow')?.geometry : undefined;
    if (!g) return;
    for (const mats of this.m.values()) {
      for (const [geo, mt, sh] of [[g, mat, shadow], ...(gg && glow ? [[gg, glow, false]] : [])] as [THREE.BufferGeometry, THREE.Material, boolean][]) {
        const im = new THREE.InstancedMesh(geo, mt, mats.length);
        mats.forEach((m4, i) => im.setMatrixAt(i, m4));
        im.instanceMatrix.needsUpdate = true; im.castShadow = sh; im.receiveShadow = sh && mt !== glow; im.computeBoundingSphere();
        scene.add(im);
      }
    }
  }
}

export function dressStage(w: World, quality: 'high' | 'low') {
  const walls = ST.walls; if (walls === 'rock') return;
  const r = rng(4242 + ST.seed * 31), sc = w.scene, hi = quality === 'high';
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 });
  addRim(solid, ST.rimC, 0.28);
  const leaf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  addRim(leaf, ST.rimC, 0.22);
  const winGlow = glowMat(0xffc878, 0.95), lampGlow = glowMat(0xfff0c8, 1);
  const B: Record<string, Batch> = {};
  const put = (name: string, x: number, z: number, yaw: number, s: number, sy = s, y?: number) => { (B[name] ??= new Batch(name)).add(x, y ?? w.heightAt(x, z) - 0.1, z, yaw, s, sy, s); };
  /** Angle that faces a point at the route (down the slope of the distance field). */
  const faceRoute = (x: number, z: number) => { const e = 1, gx = w.distAt(x + e, z) - w.distAt(x - e, z), gz = w.distAt(x, z + e) - w.distAt(x, z - e); return Math.atan2(-gx, -gz); };
  const clear = (x: number, z: number, pad: number) => !w.rockAt(x, z, pad) && Math.hypot(x - w.waypoint.x, z - w.waypoint.z) > 14 && Math.hypot(x - w.hullAt.x, z - w.hullAt.z) > 26 && Math.hypot(x - w.bossPos.x, z - w.bossPos.z) > 30 && Math.hypot(x - w.start.x, z - w.start.z) > 14;
  /** Scatter on a jittered grid between two distances from the route. */
  const scatter = (step: number, d0: number, d1: number, fn: (x: number, z: number, d: number) => void) => {
    for (let z = w.maxZ; z > w.minZ; z -= step) for (let x = w.minX; x < w.maxX; x += step) {
      const px = x + (r() - 0.5) * step * 0.8, pz = z + (r() - 0.5) * step * 0.8, d = w.distAt(px, pz);
      if (d < d0 || d > d1) continue;
      fn(px, pz, d);
    }
  };
  const blocker = (x: number, z: number, rad: number, h: number) => w.rocks.push({ x, z, r: rad, h });

  if (walls === 'ice') {
    // pine forest on the banks, thinning out on the ridges; ice spires along the edge of the way
    scatter(4.2, 2.5, 30, (x, z, d) => { if (r() < 0.25 + Math.min(0.5, d / 60)) return; put(r() < 0.5 ? 'pine0' : 'pine1', x, z, r() * 6.28, 0.8 + r() * 0.6); });
    for (let i = 0; i < w.route.length; i += 6) {
      const p = w.route[i], q = w.route[Math.min(w.route.length - 1, i + 2)], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
      for (const s of [-1, 1]) { if (r() < 0.45) continue; const off = p.w * 0.5 + 0.5 + r() * 2.5, x = p.x - (dz / l) * s * off, z = p.z + (dx / l) * s * off; put('icespire', x, z, r() * 6.28, 0.9 + r() * 0.9, 0.8 + r() * 1.2, -0.2); }
    }
    // a few spires stand out on the open ice as cover
    for (let i = 0; i < 18; i++) { const p = w.routeAt(0.06 + r() * 0.82), x = p.x + (r() - 0.5) * p.w * 0.6, z = p.z + (r() - 0.5) * 8; if (w.distAt(x, z) > -4 || !clear(x, z, 4)) continue; put('icespire', x, z, r() * 6.28, 0.9, 0.8 + r() * 0.5, -0.2); blocker(x, z, 1.3, 3.5); }
    B.pine0?.build(sc, leaf, hi); B.pine1?.build(sc, leaf, hi);
    const ice = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.1, transparent: true, opacity: 0.92 }); addRim(ice, 0xa0fff0, 0.7);
    B.icespire?.build(sc, ice, hi);
  }

  if (walls === 'trees') {
    // canopy over the banks: big trees behind, palms and ferns at the water's edge
    scatter(4.8, 0.6, 16, (x, z, d) => { if (r() < 0.12) return; const n = d < 3.5 && r() < 0.45 ? 'palm' : r() < 0.5 ? 'jtree0' : 'jtree1'; put(n, x, z, r() * 6.28, (n === 'palm' ? 0.9 : 1.0) + r() * 0.45); });
    scatter(2.6, -5, 3, (x, z, d) => { if (d < -3.5 && r() < 0.8) return; if (!w.rockAt(x, z, 0.5)) put('fern', x, z, r() * 6.28, 1.1 + r() * 1.1); });
    // a few fallen-tree trunks across the open as cover? no: ferns and boulders do it. Mangrove clumps at pools.
    for (let i = 0; i < 30; i++) { const p = w.routeAt(0.05 + r() * 0.85), x = p.x + (r() - 0.5) * p.w * 0.7, z = p.z + (r() - 0.5) * 8; if (w.distAt(x, z) > -5 || !clear(x, z, 5)) continue; put('palm', x, z, r() * 6.28, 0.8 + r() * 0.3); blocker(x, z, 0.6, 7); }
    for (const n of ['jtree0', 'jtree1', 'palm']) B[n]?.build(sc, leaf, hi);
    B.fern?.build(sc, leaf, false);
  }

  if (walls === 'city') {
    // tower blocks on lots along both sides of the street, faced to it; taller further back
    const SZ: Record<string, number> = { tower0: 5.5, tower1: 5.8, tower2: 6.4, tower3: 5 };
    scatter(10.5, 4.5, 44, (x, z, d) => {
      if (r() < 0.08) return;
      const n = 'tower' + Math.floor(r() * 4), s = 0.85 + r() * 0.25, half = SZ[n] * s; if (d < half - 1) return;
      const yaw = Math.round(faceRoute(x, z) / (Math.PI / 2)) * (Math.PI / 2) + (r() - 0.5) * 0.08;
      put(n, x, z, yaw, s, s * (d < 12 ? 0.7 : 1) * (0.85 + r() * 0.3), -0.3);
    });
    // street lamps along the kerb, burnt cars and barriers in the road, lane lines down the middle
    for (let i = 4; i < w.route.length - 20; i += 9) {
      const p = w.route[i], q = w.route[i + 2], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1, s = (i / 9) % 2 ? 1 : -1;
      const x = p.x - (dz / l) * s * (p.w * 0.5 - 1.2), z = p.z + (dx / l) * s * (p.w * 0.5 - 1.2);
      if (w.distAt(x, z) > -0.5 || w.rockAt(x, z, 1)) continue;
      const yaw = Math.atan2(dx, dz) + (s > 0 ? -Math.PI / 2 : Math.PI / 2);
      put('lamp', x, z, yaw, 1, 1, 0); blocker(x, z, 0.35, 6);
    }
    for (let i = 0; i < 34; i++) { const p = w.routeAt(0.04 + r() * 0.84), x = p.x + (r() - 0.5) * p.w * 0.75, z = p.z + (r() - 0.5) * 8; if (w.distAt(x, z) > -3 || !clear(x, z, 3.5)) continue; put('car', x, z, r() * 6.28, 1.05, 1.05, 0); blocker(x, z, 2.1, 1.5); w.scorch.add(x, z, 4, r() * 6); if (r() < 0.25) w.fires.push({ x, y: 1, z, s: 0.5 }); }
    const lane: number[] = [];
    for (let i = 0; i < w.route.length - 1; i++) { if (i % 4 > 1) continue; const p = w.route[i], q = w.route[i + 1]; const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * 0.16, nz = dx / l * 0.16; lane.push(p.x + nx, 0.045, p.z + nz, p.x - nx, 0.045, p.z - nz, q.x + nx, 0.045, q.z + nz, q.x + nx, 0.045, q.z + nz, p.x - nx, 0.045, p.z - nz, q.x - nx, 0.045, q.z - nz); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lane, 3));
    const lm = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: 0x8a7a48, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); lm.renderOrder = 1; sc.add(lm);
    for (let k = 0; k < 4; k++) B['tower' + k]?.build(sc, solid, hi, winGlow);
    // lamps: the second batch is the same lamps, used for the glow heads
    const lampB = B.lamp; if (lampB) { lampB.build(sc, solid, hi); }
    B.car?.build(sc, solid, hi);
    lampHeads(w, lampGlow);
  }

  if (walls === 'colony') {
    // houses and farm silos on lots, orchards in rows, hedges along the field edges
    scatter(12, 4.5, 40, (x, z, d) => {
      const roll = r(), yaw = Math.round(faceRoute(x, z) / (Math.PI / 2)) * (Math.PI / 2);
      if (roll < 0.42) put(r() < 0.5 ? 'house0' : 'house1', x, z, yaw, 0.95 + r() * 0.15, undefined, -0.05);
      else if (roll < 0.8) { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (r() < 0.8) put('otree', x + a * 3.6 + (r() - 0.5) * 0.6, z + b * 3.6 + (r() - 0.5) * 0.6, r() * 6.28, 0.9 + r() * 0.3); }
      else if (roll < 0.86) put('silo', x, z, r() * 6.28, 0.9 + r() * 0.2, undefined, -0.1);
    });
    for (let i = 2; i < w.route.length - 20; i += 3) {
      const p = w.route[i], q = w.route[i + 2], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1, yaw = Math.atan2(dx, dz) + Math.PI / 2;
      for (const s of [-1, 1]) { const off = p.w * 0.5 + 1.2, x = p.x - (dz / l) * s * off, z = p.z + (dx / l) * s * off; if (Math.abs(w.distAt(x, z) - 1) > 1.6) continue; put('hedge', x, z, yaw, 0.9 + r() * 0.3, 1.2, 0); }
    }
    // a few orchard trees out on the open ground as cover
    for (let i = 0; i < 26; i++) { const p = w.routeAt(0.05 + r() * 0.85), x = p.x + (r() - 0.5) * p.w * 0.7, z = p.z + (r() - 0.5) * 8; if (w.distAt(x, z) > -4 || !clear(x, z, 4)) continue; put('otree', x, z, r() * 6.28, 1.1); blocker(x, z, 1.2, 3.5); }
    B.house0?.build(sc, solid, hi, glowMat(0xffd890, 0.95)); B.house1?.build(sc, solid, hi, glowMat(0xffd890, 0.95));
    B.otree?.build(sc, leaf, hi); B.silo?.build(sc, solid, hi); B.hedge?.build(sc, leaf, hi);
    windowStrip(w);
  }

  if (walls === 'moon') {
    // habitat domes and dish antennas off the haul road, ore hoppers by the mine
    scatter(26, 9, 60, (x, z) => { const roll = r(); if (roll < 0.25) put('dome', x, z, r() * 6.28, 0.8 + r() * 0.4, undefined, -0.3); else if (roll < 0.5) put('dish', x, z, r() * 6.28, 0.9 + r() * 0.3, undefined, 0); });
    const og = w.route[Math.round(0.73 * (w.route.length - 1))];
    for (let i = 0; i < 6; i++) { const x = og.x + (r() - 0.5) * og.w * 0.9, z = og.z + 6 + r() * 30; if (w.distAt(x, z) > -3 || !clear(x, z, 4)) continue; put('hopper', x, z, r() * 6.28, 0.9, 0.9, 0); blocker(x, z, 2.2, 6); }
    B.dome?.build(sc, solid, hi, glowMat(0xa8d8ff, 0.95)); B.dish?.build(sc, solid, hi); B.hopper?.build(sc, solid, hi);
    // big old impact craters, grey like the rest
    const cm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }); cm.color.setRGB(...WALL_TINT.moon.crater);
    for (const n of ['crater0', 'crater1']) {
      const b = new Batch(n);
      for (let i = 0; i < 40; i++) { const p = w.routeAt(0.03 + r() * 0.94), x = p.x + (r() - 0.5) * p.w * 1.1, z = p.z + (r() - 0.5) * 10; if (!clear(x, z, 6)) continue; b.add(x, -0.08, z, r() * 6.28, 4 + r() * 6, 1.2 + r() * 0.8, 4 + r() * 6); }
      b.build(sc, cm, false);
    }
  }
}

/** Fallen City: a soft glow sprite and a pool of light under every street lamp head. */
function lampHeads(w: World, _m: THREE.Material) {
  const sm = new THREE.SpriteMaterial({ map: glowTex(), color: 0xffe0a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75 });
  const pool = new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x806040, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 });
  const pg = new THREE.PlaneGeometry(9, 9); pg.rotateX(-Math.PI / 2);
  for (const rk of w.rocks) {
    if (rk.r !== 0.35 || rk.h !== 6) continue;
    // the lamp head hangs 1.5 m out from the pole towards the road
    const e = 1, gx = w.distAt(rk.x + e, rk.z) - w.distAt(rk.x - e, rk.z), gz = w.distAt(rk.x, rk.z + e) - w.distAt(rk.x, rk.z - e), l = Math.hypot(gx, gz) || 1;
    const hx = rk.x - (gx / l) * 1.5, hz = rk.z - (gz / l) * 1.5;
    const s = new THREE.Sprite(sm); s.position.set(hx, 5.9, hz); s.scale.setScalar(2.4); w.scene.add(s);
    const p = new THREE.Mesh(pg, pool); p.position.set(hx, 0.06, hz); p.renderOrder = 2; w.scene.add(p);
  }
}

/** The Cylinder: the route crosses a glass window strip; under the glass, open space and the stars turn. */
export const WINDOW = { z0: 0, z1: 0, t: { value: 0 } };
function windowStrip(w: World) {
  const i = Math.round(0.565 * (w.route.length - 1)), p = w.route[i], zc = p.z, half = 15;
  WINDOW.z0 = zc - half; WINDOW.z1 = zc + half;
  let x0 = p.x, x1 = p.x; while (x0 > w.minX + 2 && w.distAt(x0 - 1, zc) < 2) x0--; while (x1 < w.maxX - 2 && w.distAt(x1 + 1, zc) < 2) x1++;
  x0 -= 4; x1 += 4;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uT: WINDOW.t }, depthWrite: true, fog: false, polygonOffset: true, polygonOffsetFactor: -1,
    vertexShader: 'varying vec3 vW; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: `varying vec3 vW; uniform float uT;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        // the colony spins: the starfield under the glass slides past
        vec2 p = vW.xz * 0.35 + vec2(uT * 0.9, 0.0);
        vec2 c = floor(p), f = fract(p);
        float s = h(c); float star = step(0.93, s) * smoothstep(0.12, 0.0, length(f - vec2(h(c + 1.7), h(c + 3.1))));
        vec2 p2 = vW.xz * 0.12 + vec2(uT * 0.3, 0.0); float s2 = step(0.9, h(floor(p2))) * smoothstep(0.08, 0.0, length(fract(p2) - 0.5)) * 0.5;
        vec3 col = vec3(0.01, 0.015, 0.04) + vec3(0.85, 0.9, 1.0) * (star + s2);
        // glass: a cool sheen and the frame mullions every 6 m
        float mull = step(abs(fract(vW.x / 6.0) - 0.5), 0.03) + step(abs(fract(vW.z / 10.0) - 0.5), 0.02);
        col = mix(col, vec3(0.32, 0.36, 0.42), clamp(mull, 0.0, 1.0));
        col += vec3(0.05, 0.08, 0.12) * (0.5 + 0.5 * sin(vW.x * 0.05 + vW.z * 0.08));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const g = new THREE.PlaneGeometry(x1 - x0, half * 2); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, 0.035, zc); m.renderOrder = 1; w.scene.add(m);
  // steel edges of the strip and railing posts along the way across
  const steel = new THREE.MeshStandardMaterial({ color: 0x8a909a, roughness: 0.4, metalness: 0.7 });
  for (const z of [WINDOW.z0, WINDOW.z1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.2, 0.8), steel); e.position.set((x0 + x1) / 2, 0.1, z); e.receiveShadow = true; w.scene.add(e); }
  const lamp = new THREE.SpriteMaterial({ map: glowTex(), color: 0x80c0ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  for (let z = WINDOW.z0 + 2; z < WINDOW.z1; z += 4) {
    const k = w.route.reduce((b, q, j) => (Math.abs(q.z - z) < Math.abs(w.route[b].z - z) ? j : b), 0), q = w.route[k];
    for (const s of [-1, 1]) { const x = q.x + s * (q.w * 0.5 - 0.6); const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 0.18), steel); post.position.set(x, 0.55, z); post.castShadow = true; w.scene.add(post); const sp = new THREE.Sprite(lamp); sp.position.set(x, 1.2, z); sp.scale.setScalar(0.9); w.scene.add(sp); }
  }
  void prop;
}
