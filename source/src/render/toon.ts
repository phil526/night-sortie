// Cel shading helpers: flat toon materials and ink outlines (an inflated back-facing copy of each part).
import * as THREE from 'three';

export const INK = new THREE.MeshBasicMaterial({ color: 0x07070c, side: THREE.BackSide });
const matCache = new Map<string, THREE.MeshStandardMaterial>();
/** Lit material (moonlight look): painted metal for frames, matte for props. Name kept from the cel version. */
export function toon(hex: number, emissive = 0, map?: THREE.Texture, rough = 0.62, metal = 0.25): THREE.MeshStandardMaterial {
  const k = hex + '/' + emissive + '/' + (map ? map.uuid : '') + '/' + rough + '/' + metal;
  let m = matCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, emissive: new THREE.Color(emissive), emissiveIntensity: emissive ? 2.2 : 1, map: map ?? null }); matCache.set(k, m); }
  return m;
}
/** Ink outlines belong to the old cel look; off for the lit look. */
export const INK_ON = false;
export const flashMat = new THREE.MeshBasicMaterial({ color: 0xfff4e0 });
export const glowMat = (hex: number, op = 1) => new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false });

/** A part with its ink outline. */
export function part(geo: THREE.BufferGeometry, mat: THREE.Material, ink = 0.06, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  if (ink > 0 && INK_ON) {
    const g2 = geo.index ? geo.toNonIndexed() : geo.clone();
    g2.computeVertexNormals();
    // average the normals of vertices at the same place, so hard edges inflate without cracks
    const pos = g2.getAttribute('position') as THREE.BufferAttribute, nor = g2.getAttribute('normal') as THREE.BufferAttribute;
    const acc = new Map<string, THREE.Vector3>();
    const key = (i: number) => `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    for (let i = 0; i < pos.count; i++) { const k = key(i); const v = acc.get(k) || new THREE.Vector3(); v.x += nor.getX(i); v.y += nor.getY(i); v.z += nor.getZ(i); acc.set(k, v); }
    for (const v of acc.values()) v.normalize();
    for (let i = 0; i < pos.count; i++) { const n = acc.get(key(i))!; pos.setXYZ(i, pos.getX(i) + n.x * ink, pos.getY(i) + n.y * ink, pos.getZ(i) + n.z * ink); }
    const o = new THREE.Mesh(g2, INK);
    o.userData.ink = true;
    m.add(o);
  }
  return m;
}
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
/** A box whose top is smaller (or larger) than its bottom: mech armour plates. */
export function tbox(w: number, h: number, d: number, top = 0.8, topD = top): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * top); p.setZ(i, p.getZ(i) * topD); }
  g.computeVertexNormals();
  return g;
}
export const cyl = (r0: number, r1: number, h: number, s = 8) => new THREE.CylinderGeometry(r0, r1, h, s);
export const sph = (r: number, s = 10) => new THREE.SphereGeometry(r, s, Math.max(6, s - 2));
export function grp(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merge every toon part under each joint group into one vertex-coloured mesh (plus one ink mesh),
 * so a whole frame draws in a few dozen calls instead of hundreds. Meshes in `keep` (glows, eyes)
 * stay as they are. Returns the frame's own material (for hit flashes and burnt wrecks).
 */
export function bakeRig(root: THREE.Object3D, keep: Set<THREE.Object3D>, shadow = true): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35, emissive: new THREE.Color(0) });
  const savedScale = root.scale.clone(), savedPos = root.position.clone(), savedRot = root.rotation.clone();
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);
  const groups: THREE.Object3D[] = [root];
  root.traverse(o => { if ((o as THREE.Group).isGroup && o !== root) groups.push(o); });
  const inv = new THREE.Matrix4(), rel = new THREE.Matrix4();
  for (const g of groups) {
    const body: THREE.BufferGeometry[] = [], ink: THREE.BufferGeometry[] = [], drop: THREE.Mesh[] = [], lift: THREE.Object3D[] = [];
    const walk = (o: THREE.Object3D) => {
      for (const c of o.children) {
        if ((c as THREE.Group).isGroup) continue;
        if (keep.has(c) || !(c as THREE.Mesh).isMesh) { if (o !== g) lift.push(c); continue; }
        const m = c as THREE.Mesh;
        if (m.isMesh) {
          inv.copy(g.matrixWorld).invert(); rel.multiplyMatrices(inv, m.matrixWorld);
          let geo = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone());
          for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
          geo.applyMatrix4(rel);
          if (m.userData.ink) ink.push(geo);
          else {
            const col = ((m.material as THREE.MeshStandardMaterial).color ?? new THREE.Color(1, 1, 1)).clone();
            const n = geo.getAttribute('position').count, ca = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) { ca[i * 3] = col.r; ca[i * 3 + 1] = col.g; ca[i * 3 + 2] = col.b; }
            geo.setAttribute('color', new THREE.BufferAttribute(ca, 3));
            body.push(geo);
          }
          drop.push(m);
        }
        walk(c);
      }
    };
    walk(g);
    for (const c of lift) g.attach(c);
    for (const m of drop) m.parent?.remove(m);
    if (body.length) { const bm = new THREE.Mesh(mergeGeometries(body)!, mat); bm.castShadow = shadow; bm.userData.body = true; g.add(bm); }
    if (ink.length) { const im = new THREE.Mesh(mergeGeometries(ink)!, INK); im.userData.ink = true; g.add(im); }
  }
  root.position.copy(savedPos); root.rotation.copy(savedRot); root.scale.copy(savedScale);
  return mat;
}

/** Fresnel rim on a lit material, so small frames read against the ground at night (cool on ours, warm on theirs). */
export function addRim(m: THREE.MeshStandardMaterial, hex: number, k = 1.2) {
  const rc = new THREE.Color(hex).multiplyScalar(k);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = { value: rc };
    sh.fragmentShader = 'uniform vec3 uRim;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float fr = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.6); totalEmissiveRadiance += uRim * fr; }`);
  };
  m.customProgramCacheKey = () => 'rim' + hex;
}
