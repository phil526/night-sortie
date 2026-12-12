// 0.20.0: upgrades you can see. Every fitted part puts its kit on the Kestrel, more of it the better the grade:
//  ARMOUR     chest plate and shin guards (tuned), shoulder armour (prototype), orange trim (ace)
//  THRUSTERS  twin booster pods on the back (tuned), bigger wing binders (prototype), heavy boosters (ace)
//  RIFLE      a scope (tuned), a barrel shroud (prototype), accelerator coils (ace)
//  MISSILES   an armoured hatch cover (tuned), a side pod (prototype), a second pod on the other shoulder (ace)
//  SABER      a spare hilt on the hip (tuned), a hotter blade (prototype), Kroll's crimson blade (ace)
// Each tune step adds a chevron to the left shoulder. Same cel paint and ink lines as the frame.
import * as THREE from 'three';
import type { Mech } from './mechs';
import { celFrame, outlineMat, outNormals, OVA } from './mechs';
import { glowMat } from './toon';

export type KitSlot = 'RIFLE' | 'MISSILES' | 'SABER' | 'ARMOUR' | 'THRUSTERS';
export type KitFit = Partial<Record<KitSlot, { grade: number; tune: number; name?: string }>>;
const WHITE = 0xcfc8bb, GREY = 0x6a6c76, ORANGE = 0xf0903a, DARK = 0x2a2c32, GOLD = 0xe8b040;
let kitMat: THREE.MeshStandardMaterial | null = null;
function mat() {
  if (!kitMat) { kitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.2 }); celFrame(kitMat, 0xa8d0ff, 1.1); kitMat.userData.wear.scr.value = 1.2; kitMat.userData.wear.shade.value.setRGB(0.9, 0.84, 0.97); }
  return kitMat;
}
function paint(g: THREE.BufferGeometry, hex: number) {
  g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals();
  const c = new THREE.Color(hex), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function piece(parent: THREE.Object3D, geo: THREE.BufferGeometry, hex: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
  const g = paint(geo, hex), m = new THREE.Mesh(g, mat());
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.userData.kit = true;
  if (OVA.ink) { outNormals(g); const ol = new THREE.Mesh(g, outlineMat); ol.userData.ink = true; ol.raycast = () => {}; m.add(ol); }
  parent.add(m); return m;
}
const bevelBox = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
/** a plate with a chamfered (tapered) top, like armour */
function plateGeo(w: number, h: number, d: number, taper = 0.8) {
  const g = new THREE.BoxGeometry(w, h, d); const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setX(i, p.getX(i) * taper);
  return g;
}
/** Box of a joint's own mesh plus its direct mesh children (optionally only those whose name matches), in its frame. */
function bb(o: THREE.Object3D, only?: RegExp): THREE.Box3 {
  const box = new THREE.Box3(), add = (m: THREE.Mesh, mat?: THREE.Matrix4) => {
    if (!m.geometry || m.userData.kit || m.userData.ink) return;
    m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox!.clone(); if (mat) b.applyMatrix4(mat); box.union(b);
  };
  if (!only) add(o as THREE.Mesh);
  for (const c of o.children) if ((c as THREE.Mesh).isMesh && (!only || only.test(c.name))) { c.updateMatrix(); add(c as THREE.Mesh, c.matrix); }
  if (box.isEmpty()) box.set(new THREE.Vector3(-0.15, -0.3, -0.15), new THREE.Vector3(0.15, 0.3, 0.15));
  return box;
}
const ctr = (b: THREE.Box3) => b.getCenter(new THREE.Vector3());
const byName = (m: Mech, re: RegExp) => { let f: THREE.Object3D | null = null; m.root.traverse(o => { if (!f && re.test(o.name)) f = o; }); return f as THREE.Object3D | null; };

export function applyKit(m: Mech, fit: KitFit) {
  // clear the old kit
  const old: THREE.Object3D[] = []; m.root.traverse(o => { if (o.userData.kit) old.push(o); });
  for (const o of old) o.parent?.remove(o);
  const g = (s: KitSlot) => fit[s]?.grade ?? -1;
  const T = m.torso;
  // ---- armour: side plates on the chest (the hatch stays clear), shin guards, then pad toppers and trim
  const ar = g('ARMOUR');
  if (ar >= 1) {
    const trim = ar >= 3 ? GOLD : ORANGE;
    for (const sx of [-1, 1]) {
      piece(T, plateGeo(0.2, 0.2, 0.06, 0.8), WHITE, sx * 0.34, 0.36, 0.37, -0.12, sx * 0.25, 0);
      piece(T, bevelBox(0.16, 0.025, 0.03), trim, sx * 0.34, 0.27, 0.41, 0, sx * 0.25, 0);
    }
    for (const s of [m.shinL, m.shinR]) {
      const b = bb(s, /calf/), c = ctr(b), h = b.max.y - b.min.y, w = b.max.x - b.min.x;
      piece(s, plateGeo(w * 0.7, h * 0.36, 0.05, 0.7), WHITE, c.x, b.min.y + h * 0.62, b.max.z + 0.02, -0.08);
      piece(s, bevelBox(w * 0.5, 0.025, 0.03), trim, c.x, b.min.y + h * 0.44, b.max.z + 0.04);
    }
  }
  if (ar >= 2) for (const p of m.pads) {
    const b = bb(p), c = ctr(b), w = b.max.x - b.min.x, d = b.max.z - b.min.z;
    piece(p, plateGeo(w * 0.86, 0.05, d * 0.8, 0.85), WHITE, c.x, b.max.y + 0.02, c.z);
    piece(p, bevelBox(w * 0.7, 0.03, 0.03), ar >= 3 ? GOLD : ORANGE, c.x, b.max.y + 0.03, b.max.z - 0.03);
  }
  // ---- thrusters: slim booster cans beside the backpack, then wing extensions
  const tr = g('THRUSTERS');
  if (tr >= 1) {
    const big = tr >= 3 ? 1.25 : 1;
    for (const sx of [-1, 1]) {
      const can = piece(T, new THREE.CylinderGeometry(0.07 * big, 0.09 * big, 0.34 * big, 10), GREY, sx * 0.46, 0.62, -0.72, -0.45, 0, sx * 0.08);
      piece(can, new THREE.CylinderGeometry(0.1 * big, 0.08 * big, 0.07, 10), DARK, 0, -0.19 * big, 0);
      piece(can, bevelBox(0.03, 0.22 * big, 0.06), tr >= 3 ? GOLD : ORANGE, sx * 0.075 * big, 0.02, 0);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.06 * big, 0.2 * big, 8, 1, true), glowMat(0x6cc4ff, 0.7));
      fl.rotation.x = Math.PI; fl.position.y = -0.31 * big; fl.userData.kit = true; can.add(fl);
    }
  }
  if (tr >= 2) for (const w of m.wings) {
    const b = bb(w), sx = Math.sign(ctr(b).x) || 1;
    piece(w, plateGeo(0.26, 0.03, 0.18, 1), WHITE, sx * (Math.abs(sx > 0 ? b.max.x : b.min.x) + 0.11), b.max.y, (b.min.z + b.max.z) / 2 - 0.02, 0, 0, sx * 0.22);
    piece(w, bevelBox(0.2, 0.025, 0.03), tr >= 3 ? GOLD : ORANGE, sx * (Math.abs(sx > 0 ? b.max.x : b.min.x) + 0.12), b.max.y + 0.025, b.max.z - 0.02, 0, 0, sx * 0.22);
  }
  // ---- rifle (pieces ride on the muzzle's parent, in its frame: the barrel points along the muzzle's offset)
  const rf = g('RIFLE');
  if (rf >= 1 && m.muzzle?.parent) {
    const host = m.muzzle.parent, mz = m.muzzle.position.clone(), dir = mz.clone().normalize();
    const along = (k: number) => mz.clone().addScaledVector(dir, -k);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    const e = new THREE.Euler().setFromQuaternion(q);
    const sc = along(0.7), up = new THREE.Vector3(0, 0.1, 0).applyQuaternion(q);
    const scope = piece(host, bevelBox(0.06, 0.07, 0.3), DARK, sc.x + up.x, sc.y + up.y, sc.z + up.z, e.x, e.y, e.z);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.026, 10), new THREE.MeshBasicMaterial({ color: 0x60ff9a })); lens.position.z = 0.152; lens.userData.kit = true; scope.add(lens);
    if (rf >= 2) { const sh = along(0.2); piece(host, new THREE.CylinderGeometry(0.06, 0.06, 0.34, 10).rotateX(Math.PI / 2), GREY, sh.x, sh.y, sh.z, e.x, e.y, e.z); }
    if (rf >= 3) for (let k = 0; k < 3; k++) { const c = along(0.36 + k * 0.12); piece(host, new THREE.TorusGeometry(0.075, 0.018, 6, 12), GOLD, c.x, c.y, c.z, e.x, e.y, e.z); }
  }
  // ---- missiles: armoured cover on the launcher, a side pod, a second pod on the other shoulder
  const ms = g('MISSILES');
  const pg = byName(m, /podG$/) ?? m.pod;
  if (ms >= 1 && pg) {
    const b = bb(pg), c = ctr(b), w = b.max.x - b.min.x, d = b.max.z - b.min.z, sx = Math.sign(pg.position.x) || -1;
    piece(pg, plateGeo(w * 0.96, 0.04, d * 0.94, 0.92), WHITE, c.x, b.max.y + 0.02, c.z);
    for (let k = 0; k < 3; k++) piece(pg, bevelBox(w * 0.7, 0.015, 0.02), DARK, c.x, b.max.y + 0.045, b.min.z + d * (0.28 + k * 0.22));
    if (ms >= 2) {
      const side = piece(pg, bevelBox(0.11, (b.max.y - b.min.y) * 0.75, d * 0.8), WHITE, sx > 0 ? b.max.x + 0.06 : b.min.x - 0.06, c.y, c.z);
      for (let i = 0; i < 4; i++) piece(side, new THREE.CylinderGeometry(0.022, 0.022, 0.015, 8).rotateX(Math.PI / 2), DARK, 0, (i - 1.5) * 0.055, d * 0.4);
    }
    if (ms >= 3) {
      const pad = m.pads.find(p => Math.sign(p.position.x) !== sx) ?? m.pads[1];
      if (pad) { const pb = bb(pad), pc = ctr(pb); const box = piece(pad, bevelBox(0.18, 0.11, 0.24), WHITE, pc.x, pb.max.y + 0.08, pc.z);
        for (let i = 0; i < 4; i++) piece(box, new THREE.CylinderGeometry(0.02, 0.02, 0.012, 8).rotateX(Math.PI / 2), DARK, (i % 2 - 0.5) * 0.08, (Math.floor(i / 2) - 0.5) * 0.05, 0.122); }
    }
  }
  // ---- saber: a spare hilt on the hip, a hotter blade, the crimson blade
  const sb = g('SABER');
  if (sb >= 1) { const host = m.skirts[0] ?? m.hips; const b = bb(host); piece(host, new THREE.CylinderGeometry(0.035, 0.04, 0.26, 8), GREY, b.min.x - 0.03, ctr(b).y, ctr(b).z, 0, 0, 0.3); }
  if (m.blade) {
    const col = sb >= 3 && /crimson/i.test(fit.SABER?.name ?? '') ? 0xff4060 : sb >= 2 ? 0x9af4ff : 0x6ae0ff;
    const bm = m.blade.material as THREE.MeshBasicMaterial; if (bm.color) bm.color.setHex(col);
  }
  // ---- tune chevrons on the left shoulder
  let tunes = 0; for (const s of Object.values(fit)) tunes += s?.tune ?? 0;
  const pad = m.pads.find(p => /L$/.test(p.name)) ?? m.pads[0];
  if (pad && tunes > 0) {
    const b = bb(pad);
    for (let i = 0; i < Math.min(6, tunes); i++) piece(pad, bevelBox(0.012, 0.03, 0.1).rotateY(0.6), ORANGE, b.min.x - 0.008, b.max.y - 0.06 - i * 0.042, ctr(b).z);
  }
}
