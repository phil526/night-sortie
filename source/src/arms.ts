// Power-up weapons (0.12): one special slot beside the missiles. Picked up from caches, aces and Halcyon drops.
//  RAIL CANNON   hold SPECIAL to charge, let go: a beam that pierces every frame in a line, and kicks you back.
//  GUN BITS      SPECIAL launches four remote pods from the backpack; they circle your lock and shoot it.
//  HARPOON WIRE  SPECIAL fires an anchor: light frames are reeled in, heavy ones (and rock) pull you to them.
//  HYPER BAZOOKA SPECIAL swings the tube over the shoulder and fires one huge shell that breaks shields and cover.
import * as THREE from 'three';
import type { Game, Enemy } from './game';
import type { PlayerInput } from './input';
import { audio } from './audio/audio';
import { weaponModel } from './render/mechs';
import { glowMat } from './render/toon';
import { glow as haloTex } from './render/textures';

export type Sub = 'rail' | 'bits' | 'harpoon' | 'bazooka';
export const SUBS: Sub[] = ['rail', 'bits', 'harpoon', 'bazooka'];
export const SUB_INFO: Record<Sub, { name: string; short: string; give: number; cap: number; how: string }> = {
  rail: { name: 'RAIL CANNON', short: 'RAIL', give: 5, cap: 8, how: 'HOLD SPECIAL TO CHARGE · LET GO TO FIRE' },
  bits: { name: 'GUN BITS', short: 'BITS', give: 2, cap: 3, how: 'SPECIAL SENDS FOUR BITS AT YOUR LOCK' },
  harpoon: { name: 'HARPOON WIRE', short: 'WIRE', give: 6, cap: 9, how: 'REEL LIGHT FRAMES IN · ZIP TO HEAVY ONES' },
  bazooka: { name: 'HYPER BAZOOKA', short: 'BAZOOKA', give: 3, cap: 5, how: 'ONE HUGE SHELL · BREAKS SHIELDS AND COVER' },
};
const BLUE = 0x60d8ff, SCALE = 1.3, BITS_T = 14, RAIL_T = 0.6;
const v = new THREE.Vector3(), v2 = new THREE.Vector3();
const heavy = (e: Enemy) => e.kind === 'elite' || e.kind === 'boss' || e.kind === 'crawler' || e.kind === 'gen';
function segDist(x0: number, z0: number, x1: number, z1: number, px: number, pz: number) {
  const dx = x1 - x0, dz = z1 - z0, l = dx * dx + dz * dz; let t = l > 0 ? ((px - x0) * dx + (pz - z0) * dz) / l : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(x0 + dx * t - px, z0 + dz * t - pz);
}
interface Beam { o: THREE.Object3D; mats: THREE.Material[]; t: number; max: number }
interface Bit { o: THREE.Object3D; x: number; y: number; z: number; fireT: number; home: boolean; drive: THREE.Object3D | null }
interface Hook { o: THREE.Object3D; x: number; y: number; z: number; dx: number; dz: number; tg: Enemy | null; st: 'fly' | 'reel' | 'zip' | 'back'; t: number; run: number; wx: number; wz: number }
interface Shell { o: THREE.Object3D; x: number; y: number; z: number; vx: number; vz: number; life: number; tg: Enemy | null }

export class Arms {
  kind: Sub | null = null; ammo = 0;
  /** Rail charge 0..1, bits time left, bazooka cooldown, for the HUD. */
  charge = 0; bitsT = 0; cd = 0;
  private prev = false; private full = false; private ready = 0; private pend = 0;
  private beams: Beam[] = []; private bits: Bit[] = []; private dock: THREE.Group | null = null;
  private hook: Hook | null = null; private wire: THREE.Mesh;
  private shells: Shell[] = []; private seen = new Set<Sub>();
  /** 0.15.0: every special weapon picked up this sortie, so the hangar can unlock it. */
  found = new Set<Sub>();
  private beamGeo: THREE.CylinderGeometry;
  constructor(private g: Game) {
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true); this.beamGeo.rotateX(Math.PI / 2); this.beamGeo.translate(0, 0, 0.5);
    this.wire = new THREE.Mesh(this.beamGeo, glowMat(0xb8f0ff, 0.9)); this.wire.visible = false; this.wire.frustumCulled = false; g.scene.add(this.wire);
  }

  // ------------------------------------------------------------------ pick-ups
  /** Which weapon a cache or ace drops: one you don't already carry. */
  roll(): Sub { const pool = SUBS.filter(s => s !== this.kind); return pool[Math.floor(this.g.r() * pool.length)]; }
  give(s: Sub) {
    const g = this.g, I = SUB_INFO[s];
    if (s === this.kind) {
      const before = this.ammo; this.ammo = Math.min(I.cap, this.ammo + I.give);
      audio.play('reload'); g.ev.pickup(I.name, this.ammo > before ? `+${this.ammo - before} · ${this.ammo} / ${I.cap}` : 'FULL', '#60d8ff'); return;
    }
    const old = this.kind;
    this.found.add(s); g.ev.persist?.();
    this.cancel();
    this.kind = s; this.ammo = I.give; this.charge = 0; this.cd = 0;
    g.p.mech.setSub(s); g.dropGhosts();
    this.setDock(s === 'bits');
    audio.play('rare', 0.8); audio.play('reload', 0.8, 0.8);
    g.ev.pickup(I.name, old ? `REPLACES ${SUB_INFO[old].name}` : I.how, '#60d8ff');
    if (!this.seen.has(s)) { this.seen.add(s); g.ev.banner(I.name, I.how); }
    if (!g.flags.has('wpnRadio')) { g.flags.add('wpnRadio'); g.ev.radio('okafor', ['Halcyon hardware, Kestrel. It fits your special hardpoint.', 'Limited rounds. Caches and aces carry more.']); }
  }
  /** 0.15.0: launch with a special weapon chosen in the hangar (no pick-up fanfare). */
  equip(s: Sub) {
    this.cancel(); this.kind = s; this.ammo = SUB_INFO[s].give; this.charge = 0; this.cd = 0; this.seen.add(s);
    this.g.p.mech.setSub(s); this.g.dropGhosts(); this.setDock(s === 'bits');
  }
  /** Ammunition crates top up the special weapon by one (bits come only from new pods). */
  topUp() { if (this.kind && this.kind !== 'bits' && this.ammo < SUB_INFO[this.kind].cap) { this.ammo++; return true; } return false; }
  /** A pick-up model: the weapon floating over the sand. */
  model(s: Sub): THREE.Object3D | null {
    const o = weaponModel(s === 'rail' ? 'wpn_rail' : s === 'bits' ? 'wpn_bit' : s === 'harpoon' ? 'wpn_harpoon' : 'wpn_bazooka'); if (!o) return null;
    const w = new THREE.Group(); w.add(o);
    if (s === 'rail') { const a = o.getObjectByName('wpn_railArm'); if (a) a.rotation.x = 0; o.position.z = -0.9; o.scale.setScalar(1.25); }
    else if (s === 'bazooka') { o.position.z = -0.4; o.scale.setScalar(1.15); }
    else if (s === 'harpoon') { o.rotation.x = Math.PI / 2; o.scale.setScalar(2.2); }
    else { o.scale.setScalar(2.4); for (let i = 1; i < 3; i++) { const b = weaponModel('wpn_bit'); if (b) { b.scale.setScalar(2.4); b.position.set(i === 1 ? -0.9 : 0.9, -0.3, -0.4); w.add(b); } } }
    return w;
  }

  /** Cancel shots in flight when the weapon changes or the frame goes down. */
  private cancel() {
    const g = this.g;
    if (this.hook) { g.scene.remove(this.hook.o); this.hook = null; this.wire.visible = false; g.p.zipT = 0; }
    for (const b of this.bits) g.scene.remove(b.o); this.bits = []; this.bitsT = 0; if (this.dock) this.dock.visible = true;
    this.charge = 0; this.full = false; this.pend = 0;
  }
  /** After a respawn: a fresh frame, so fit the weapon again (rounds are kept). */
  reset() {
    this.cancel(); for (const s of this.shells) this.g.scene.remove(s.o); this.shells = [];
    this.dock = null; this.g.p.mech.setSub(this.kind); this.setDock(this.kind === 'bits');
  }
  /** Four bits racked on the backpack while the pod is fitted and the bits are home. */
  private setDock(on: boolean) {
    const m = this.g.p.mech;
    if (this.dock) { this.dock.parent?.remove(this.dock); this.dock = null; }
    if (!on) return;
    const d = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const b = weaponModel('wpn_bit', m.mat); if (!b) continue;
      const sd = i % 2 ? 1 : -1, hi = i < 2;
      b.position.set(sd * 0.5, hi ? 0.98 : 0.6, hi ? -0.62 : -0.68); b.rotation.set(-Math.PI / 2 + 0.25, 0, sd * 0.2); b.scale.setScalar(1.15);
      d.add(b);
    }
    m.torso.add(d); this.dock = d; this.g.dropGhosts();
  }

  // ------------------------------------------------------------------ every frame
  update(dt: number, inp: PlayerInput) {
    const g = this.g, p = g.p, m = p.mech;
    const press = inp.special && !this.prev; this.prev = inp.special;
    this.cd = Math.max(0, this.cd - dt); this.ready = Math.max(0, this.ready - dt);
    const busy = p.dead || p.lungeT > 0 || p.zipT > 0 || g.cleared;
    if (this.kind === 'rail') {
      if (inp.special && this.ammo > 0 && !busy && this.cd <= 0) {
        if (this.charge === 0) audio.play('railCharge', 0.8, 1.5);
        this.charge = Math.min(1, this.charge + dt / RAIL_T); this.ready = 0.3;
        if (this.charge >= 1 && !this.full) { this.full = true; audio.play('lock', 0.6, 1.5); }
        // charge: motes drawn into the muzzle, the barrel glow brightens
        m.root.updateMatrixWorld(true); (m.subMz ?? m.muzzle).getWorldPosition(v);
        if (Math.random() < 0.8) { const a = Math.random() * 6.28, r = 1.6 * (1.2 - this.charge); g.fx.glow.emit(v.x + Math.cos(a) * r, v.y + (Math.random() - 0.5) * r, v.z + Math.sin(a) * r, -Math.cos(a) * r * 5, 0, -Math.sin(a) * r * 5, 0.2, 0.35, 0.05, 0xd8fbff, BLUE, 1, 0.5); }
        if (this.full && Math.random() < 0.5) g.fx.glow.emit(v.x, v.y, v.z, 0, 0, 0, 0.08, 1.2 + Math.random() * 0.6, 0.8, 0xffffff, BLUE, 0.9);
      } else if (this.charge > 0) {
        if (this.full && this.ammo > 0 && !busy) this.fireRail(); else audio.play('fizz', 0.5, 0.8);
        this.charge = 0; this.full = false;
      }
      if (press && this.ammo <= 0) audio.play('tick');
      m.subReady = this.ready > 0 || this.charge > 0 ? 1 : 0;
    } else if (this.kind === 'bits') {
      if (press) { if (this.bitsT <= 0 && this.bits.length === 0 && this.ammo > 0 && !p.dead) this.launchBits(); else if (this.ammo <= 0 && this.bitsT <= 0) audio.play('tick'); }
    } else if (this.kind === 'harpoon') {
      if (press) { if (!this.hook && this.ammo > 0 && !busy) this.fireHook(); else if (this.ammo <= 0) audio.play('tick'); }
    } else if (this.kind === 'bazooka') {
      if (press && this.pend <= 0) { if (this.ammo > 0 && this.cd <= 0 && !busy) { this.pend = this.ready > 0 ? 0.05 : 0.2; this.ready = 1; audio.play('reload', 0.6, 0.6); } else if (this.ammo <= 0) audio.play('tick'); }
      if (this.pend > 0) { this.pend -= dt; this.ready = Math.max(this.ready, 0.8); if (this.pend <= 0 && !p.dead) this.fireBazooka(); }
      m.subReady = this.ready > 0 ? 1 : 0;
    }
    if (p.dead && (this.hook || this.bits.length)) this.cancel();
    this.updateBeams(dt); this.updateBits(dt); this.updateHook(dt); this.updateShells(dt);
  }

  // ------------------------------------------------------------------ rail cannon
  private fireRail() {
    const g = this.g, p = g.p, m = p.mech;
    this.ammo--; this.cd = 0.35; this.ready = 0.6;
    m.root.updateMatrixWorld(true); (m.subMz ?? m.muzzle).getWorldPosition(v);
    const a = p.aimYaw, dx = Math.sin(a), dz = Math.cos(a), sx = p.x + dx * 1.2, sz = p.z + dz * 1.2;
    let len = 72;
    for (let d = 1; d < 72; d += 0.5) if (g.world.solid(sx + dx * d, 1.9, sz + dz * d)) { len = d; break; }
    const ex = sx + dx * len, ez = sz + dz * len;
    let hits = 0;
    for (const e of g.foes) {
      if (e.dead) continue;
      if (segDist(sx, sz, ex, ez, e.x, e.z) < e.radius + 0.9) {
        hits++;
        const dmg = 520 * p.dmgLv; g.damage(e, dmg + Math.min(e.shield, dmg), false, true);
        g.fx.hitStars(e.x, 2, e.z, 6); g.fx.sparks(e.x, 2.2, e.z, 10, 0xb8f4ff); g.fx.spray(e.x, 2, e.z, dx, dz, 12, 0xd8fbff, 0.5);
        g.fx.glow.emit(e.x, 2.2, e.z, 0, 0, 0, 0.12, 3.2, 5, 0xffffff, BLUE, 1);
        if (!e.dead && e.kind !== 'boss' && e.kind !== 'gen' && e.kind !== 'crate') { e.stun = Math.max(e.stun, 0.5); e.vx += dx * 10; e.vz += dz * 10; }
      }
    }
    if (len < 72) { g.imm.hit(ex, ez, 520); g.fx.explode(ex, 1.6, ez, 0.7, false); g.fx.impact(ex, 1.9, ez, dx, dz); g.fx.hole(ex, ez, 1.6); }
    // the beam: a white core in a blue sheath, fading out; light all along it
    this.beam(v.x, v.y, v.z, ex, 1.9, ez, 0.55, 0.2, 0.42);
    for (let i = 0; i < 36; i++) { const k = Math.random(), x = v.x + (ex - v.x) * k, z = v.z + (ez - v.z) * k, y = v.y + (1.9 - v.y) * k; g.fx.glow.emit(x, y, z, (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.3 + Math.random() * 0.3, 0.6, 0.1, 0xd8fbff, BLUE, 0.9, 1); }
    g.fx.flashLight(v.x, v.y, v.z, 0x80e0ff, 16, 0.3); g.fx.flashLight((v.x + ex) / 2, 2.5, (v.z + ez) / 2, 0x60c8ff, 12, 0.3);
    g.fx.shockwave(v.x, v.y, v.z, 0.45); g.fx.haze(v.x, v.y, v.z, 3, 1);
    // recoil: the frame skids back on its heels
    p.vx -= dx * 15; p.vz -= dz * 15; m.recoil = 1; m.subKick = 1; m.crouch = Math.max(m.crouch, 0.35); p.skidT = 0.45;
    for (let i = 0; i < 8; i++) g.fx.dust(p.x, p.z, -dx * 8 + (Math.random() - 0.5) * 6, -dz * 8 + (Math.random() - 0.5) * 6, 1.1);
    g.shake = Math.max(g.shake, 0.55); g.hitstop = Math.max(g.hitstop, hits ? 0.07 : 0.04);
    audio.play('rail', 1); audio.play('boom', 0.35, 1.7);
  }
  private beam(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, rc: number, life: number) {
    const o = new THREE.Group(), mats: THREE.Material[] = [];
    const sheath = glowMat(BLUE, 0.85), core = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
    mats.push(sheath, core);
    const a = new THREE.Mesh(this.beamGeo, sheath), b = new THREE.Mesh(this.beamGeo, core);
    const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    a.scale.set(r, r, len); b.scale.set(rc, rc, len); a.userData.r = r; b.userData.r = rc; a.frustumCulled = b.frustumCulled = false;
    o.add(a, b); o.position.set(x0, y0, z0); o.lookAt(x1, y1, z1);
    this.g.scene.add(o); this.beams.push({ o, mats, t: 0, max: life });
  }
  private updateBeams(dt: number) {
    for (const b of this.beams) {
      b.t += dt; const k = 1 - b.t / b.max;
      const sc = 0.4 + 0.6 * Math.max(0, k);
      for (const c of b.o.children) c.scale.x = c.scale.y = c.userData.r * sc;
      for (const m of b.mats) (m as THREE.MeshBasicMaterial).opacity = Math.max(0, k) * (m === b.mats[0] ? 0.85 : 1);
      if (b.t >= b.max) { this.g.scene.remove(b.o); for (const m of b.mats) m.dispose(); }
    }
    this.beams = this.beams.filter(b => b.t < b.max);
  }

  // ------------------------------------------------------------------ gun bits
  private launchBits() {
    const g = this.g, m = g.p.mech;
    this.ammo--; this.bitsT = BITS_T;
    m.root.updateMatrixWorld(true);
    const src = this.dock ? this.dock.children : [];
    for (let i = 0; i < 4; i++) {
      const o = weaponModel('wpn_bit'); if (!o) continue;
      if (src[i]) src[i].getWorldPosition(v); else m.torso.getWorldPosition(v);
      o.scale.setScalar(SCALE * 2.1); o.position.copy(v); g.scene.add(o);
      { const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: BLUE, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 })); h.scale.setScalar(0.7); h.position.z = -0.3; o.add(h); }
      this.bits.push({ o, x: v.x, y: v.y, z: v.z, fireT: 0.3 + i * 0.14, home: false, drive: o.getObjectByName('wpn_bitDrive') ?? null });
      g.fx.flashLight(v.x, v.y, v.z, BLUE, 5, 0.2);
      for (let k = 0; k < 4; k++) g.fx.glow.emit(v.x, v.y, v.z, (Math.random() - 0.5) * 3, -2, (Math.random() - 0.5) * 3, 0.3, 0.6, 0.1, 0xd8fbff, BLUE, 1);
    }
    if (this.dock) this.dock.visible = false;
    audio.play('dash', 1, 1.4); audio.play('spawn', 0.6, 1.3);
    g.ev.pickup('BITS AWAY', `${BITS_T} s`, '#60d8ff');
  }
  private updateBits(dt: number) {
    if (!this.bits.length) return;
    const g = this.g, p = g.p, m = p.mech;
    this.bitsT = Math.max(0, this.bitsT - dt);
    const tg = p.lock && !p.lock.dead && Math.hypot(p.lock.x - p.x, p.lock.z - p.z) < 52 ? p.lock : null;
    const recall = this.bitsT <= 0 || p.dead || this.kind !== 'bits';
    m.root.updateMatrixWorld(true);
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i], ph = g.t * 1.3 + i * Math.PI / 2;
      let hx: number, hy: number, hz: number;
      if (recall) { const d = this.dock?.children[i]; if (d) d.getWorldPosition(v); else m.torso.getWorldPosition(v); hx = v.x; hy = v.y; hz = v.z; }
      else if (tg) { const r = tg.radius + 4.2; hx = tg.x + Math.cos(ph) * r; hz = tg.z + Math.sin(ph) * r; hy = 3.6 + Math.sin(ph * 2.3) * 0.6; }
      else { const r = 3.4; hx = p.x + Math.cos(ph) * r; hz = p.z + Math.sin(ph) * r; hy = 3.4 + Math.sin(ph * 1.7) * 0.4; }
      const k = Math.min(1, dt * (recall ? 6 : 3.2));
      const ox = b.x, oz = b.z;
      b.x += (hx - b.x) * k; b.y += (hy - b.y) * k; b.z += (hz - b.z) * k;
      b.o.position.set(b.x, b.y, b.z);
      // nose toward the target (or along the flight), a blue drive trail behind
      if (tg && !recall) b.o.lookAt(tg.x, 1.9, tg.z); else if (Math.hypot(b.x - ox, b.z - oz) > 1e-3) b.o.lookAt(b.x + (b.x - ox) * 20, b.y, b.z + (b.z - oz) * 20);
      if (b.drive && Math.random() < 0.7) { b.drive.getWorldPosition(v2); g.fx.glow.emit(v2.x, v2.y, v2.z, 0, 0, 0, 0.22, 0.45, 0.05, 0xd8fbff, BLUE, 0.9); }
      if (recall) { if (Math.hypot(hx - b.x, hy - b.y, hz - b.z) < 0.6 || p.dead) { g.scene.remove(b.o); b.home = true; } continue; }
      if (!tg) continue;
      b.fireT -= dt;
      if (b.fireT <= 0 && Math.hypot(tg.x - b.x, tg.z - b.z) < tg.radius + 7) {
        b.fireT = 0.5 + Math.random() * 0.1;
        const dmg = 24 * p.dmgLv; g.damage(tg, dmg);
        this.beam(b.x, b.y, b.z, tg.x + (Math.random() - 0.5) * tg.radius, 1.8 + Math.random(), tg.z + (Math.random() - 0.5) * tg.radius, 0.16, 0.06, 0.12);
        g.fx.sparks(tg.x, 2, tg.z, 3, 0xb8f4ff); g.fx.glow.emit(b.x, b.y, b.z, 0, 0, 0, 0.08, 0.9, 0.2, 0xffffff, BLUE, 1);
        audio.play('bits', 0.8, 0.9 + Math.random() * 0.25);
      }
    }
    this.bits = this.bits.filter(b => !b.home);
    if (!this.bits.length && this.dock) this.dock.visible = this.kind === 'bits';
  }

  // ------------------------------------------------------------------ harpoon wire
  private fireHook() {
    const g = this.g, p = g.p, m = p.mech;
    this.ammo--;
    m.aimL = 0.55; m.root.updateMatrixWorld(true);
    (m.anchor ?? m.foreL).getWorldPosition(v);
    const tg = p.lock && !p.lock.dead && Math.hypot(p.lock.x - p.x, p.lock.z - p.z) < 34 ? p.lock : null;
    const a = tg ? Math.atan2(tg.x - v.x, tg.z - v.z) : p.aimYaw;
    const o = weaponModel('wpn_harpoon'); const an = o?.getObjectByName('wpn_anchor');
    const obj = new THREE.Group();
    if (an) { an.removeFromParent(); an.position.set(0, 0, 0); an.rotation.set(-Math.PI / 2, 0, 0); obj.add(an); }
    obj.scale.setScalar(SCALE * 1.6); obj.position.copy(v); g.scene.add(obj);
    if (m.anchor) m.anchor.visible = false;
    this.hook = { o: obj, x: v.x, y: v.y, z: v.z, dx: Math.sin(a), dz: Math.cos(a), tg, st: 'fly', t: 0, run: 0, wx: 0, wz: 0 };
    g.fx.muzzle(v.x, v.y, v.z, Math.sin(a), Math.cos(a), 0xb8f0ff);
    audio.play('harpoon', 1);
  }
  private updateHook(dt: number) {
    const h = this.hook; if (!h) { this.wire.visible = false; return; }
    const g = this.g, p = g.p, m = p.mech;
    h.t += dt;
    m.root.updateMatrixWorld(true); (m.anchor ?? m.foreL).getWorldPosition(v);
    const tg = h.tg && !h.tg.dead ? h.tg : null;
    if (h.st === 'fly') {
      if (h.tg && !tg) h.st = 'back';
      else {
        if (tg) { const dx = tg.x - h.x, dz = tg.z - h.z, d = Math.hypot(dx, dz) || 1; h.dx = dx / d; h.dz = dz / d; }
        const step = 85 * dt; h.x += h.dx * step; h.z += h.dz * step; h.y += ((tg ? 1.9 : 1.8) - h.y) * Math.min(1, dt * 8); h.run += step;
        if (tg && Math.hypot(tg.x - h.x, tg.z - h.z) < tg.radius + 0.6) {
          // bite: sparks, a jolt; light frames get reeled in, heavy ones pull the Kestrel across
          g.damage(tg, 40 * p.dmgLv); g.fx.sparks(h.x, 2, h.z, 10, 0xffd080); g.fx.hitStars(h.x, 2, h.z, 4); audio.play('clank', 1, 0.8); audio.play('hit', 0.6, 0.8);
          g.shake = Math.max(g.shake, 0.2);
          if (tg.dead) h.st = 'back'; else if (heavy(tg)) { h.st = 'zip'; h.t = 0; p.zipT = 1.1; audio.play('reel', 0.9); } else { h.st = 'reel'; h.t = 0; audio.play('reel', 0.8, 1.15); }
        } else if (!tg && (h.tg = g.foes.find(e => !e.dead && e.kind !== 'crate' && Math.hypot(e.x - h.x, e.z - h.z) < e.radius + 0.8) ?? null)) {
          // fired blind and caught a frame on the way: bite it next frame
        } else if (!tg && (g.world.solid(h.x, 1.8, h.z) || g.world.blocked(h.x, h.z, 0.3))) {
          // into rock: the anchor bites and the Kestrel swings across to it
          g.fx.impact(h.x, 1.8, h.z, h.dx, h.dz); g.fx.sparks(h.x, 1.8, h.z, 8, 0xffd080); audio.play('clank', 1, 0.7);
          h.st = 'zip'; h.t = 0; p.zipT = 1.1; h.wx = h.x - h.dx * 2.2; h.wz = h.z - h.dz * 2.2; audio.play('reel', 0.9);
        } else if (h.run > 36) h.st = 'back';
      }
    } else if (h.st === 'reel') {
      if (!tg) h.st = 'back';
      else {
        const dx = p.x - tg.x, dz = p.z - tg.z, d = Math.hypot(dx, dz) || 1;
        const sp = Math.min(34, 10 + h.t * 90) * dt; tg.x += dx / d * sp; tg.z += dz / d * sp; tg.stun = Math.max(tg.stun, 0.6); tg.vx = tg.vz = 0;
        h.x = tg.x; h.z = tg.z; h.y = 1.9;
        if (Math.random() < 0.6) g.fx.dust(tg.x, tg.z, dx / d * 6, dz / d * 6, 1);
        if (d < tg.radius + 3.2 || h.t > 1.2) {
          tg.stun = 1.4; g.damage(tg, 70 * p.dmgLv, true); g.fx.hitStars(tg.x, 2, tg.z, 6); g.shake = Math.max(g.shake, 0.3); g.hitstop = Math.max(g.hitstop, 0.05);
          p.lock = tg.dead ? p.lock : tg; audio.play('thud', 0.7, 1.1); this.endHook();
          return;
        }
      }
    } else if (h.st === 'zip') {
      let ax = h.wx, az = h.wz, stop = 1.2;
      if (h.tg) { if (!tg) { p.zipT = 0; h.st = 'back'; } else { ax = tg.x; az = tg.z; h.x = tg.x; h.z = tg.z; stop = tg.radius + 2.2; } }
      p.zipX = ax; p.zipZ = az; p.zipT = Math.max(0, p.zipT - dt);
      m.vern[0] = m.vern[1] = 1.2; m.flare = Math.max(m.flare, 0.6);
      if (Math.random() < 0.6) g.fx.dust(p.x, p.z, -p.vx * 0.2, -p.vz * 0.2, 0.9);
      if (h.st === 'zip' && (Math.hypot(ax - p.x, az - p.z) < stop || p.zipT <= 0)) {
        p.zipT = 0; p.vx *= 0.25; p.vz *= 0.25; m.crouch = Math.max(m.crouch, 0.5); audio.play('thud', 0.8, 0.9); g.shake = Math.max(g.shake, 0.3);
        if (tg) { p.lock = tg; p.aimYaw = Math.atan2(tg.x - p.x, tg.z - p.z); g.slash(); tg.stun = Math.max(tg.stun, 0.9); }
        else for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28; g.fx.dust(p.x + Math.sin(a), p.z + Math.cos(a), Math.sin(a) * 8, Math.cos(a) * 8, 1.1); }
        this.endHook(); return;
      }
    } else {
      // back: the wire winds in
      const dx = v.x - h.x, dy = v.y - h.y, dz = v.z - h.z, d = Math.hypot(dx, dy, dz) || 1, step = 95 * dt;
      if (d < step + 0.3) { this.endHook(); return; }
      h.x += dx / d * step; h.y += dy / d * step; h.z += dz / d * step;
    }
    h.o.position.set(h.x, h.y, h.z); h.o.lookAt(h.x + (h.x - v.x), h.y, h.z + (h.z - v.z));
    // the wire, from the launcher to the anchor
    const len = Math.hypot(h.x - v.x, h.y - v.y, h.z - v.z);
    this.wire.visible = true; this.wire.position.copy(v); this.wire.scale.set(0.05, 0.05, Math.max(0.01, len)); this.wire.lookAt(h.x, h.y, h.z);
  }
  private endHook() {
    const g = this.g;
    if (this.hook) g.scene.remove(this.hook.o);
    this.hook = null; this.wire.visible = false; g.p.zipT = 0;
    if (g.p.mech.anchor) g.p.mech.anchor.visible = true;
  }

  // ------------------------------------------------------------------ hyper bazooka
  private fireBazooka() {
    const g = this.g, p = g.p, m = p.mech;
    this.ammo--; this.cd = 1.1; this.ready = 0.7;
    m.root.updateMatrixWorld(true); (m.subMz ?? m.muzzle).getWorldPosition(v);
    const tg = p.lock && !p.lock.dead ? p.lock : null;
    const a = tg && Math.abs(Math.atan2(tg.x - p.x, tg.z - p.z) - p.aimYaw) < 0.5 ? Math.atan2(tg.x - v.x, tg.z - v.z) : p.aimYaw;
    const dx = Math.sin(a), dz = Math.cos(a);
    const o = weaponModel('wpn_shell') ?? new THREE.Group(); o.scale.setScalar(SCALE * 1.4); o.position.copy(v); g.scene.add(o);
    this.shells.push({ o, x: v.x, y: v.y, z: v.z, vx: dx * 26, vz: dz * 26, life: 2.2, tg });
    // muzzle blast forward, back-blast of smoke out of the rear
    g.fx.muzzle(v.x, v.y, v.z, dx, dz, 0xffa040); g.fx.flashLight(v.x, v.y, v.z, 0xffa040, 14, 0.2);
    const rx = v.x - dx * 3.4, rz = v.z - dz * 3.4;
    for (let i = 0; i < 10; i++) g.fx.smoke.emit(rx, v.y, rz, -dx * (6 + Math.random() * 6) + (Math.random() - 0.5) * 3, 0.5 + Math.random(), -dz * (6 + Math.random() * 6) + (Math.random() - 0.5) * 3, 1.0 + Math.random() * 0.5, 0.6, 2.2, 0x9a968e, 0x55555c, 0.45, 2.4, 0.2);
    for (let i = 0; i < 4; i++) g.fx.glow.emit(rx, v.y, rz, -dx * 10, 0, -dz * 10, 0.12, 0.9, 0.2, 0xffd080, 0xff6010, 0.8, 4);
    p.vx -= dx * 9; p.vz -= dz * 9; m.recoil = 1; m.subKick = 1; m.crouch = Math.max(m.crouch, 0.4);
    g.shake = Math.max(g.shake, 0.45);
    audio.play('bazooka', 1); audio.play('boom', 0.3, 1.3);
  }
  private updateShells(dt: number) {
    const g = this.g;
    for (const s of this.shells) {
      s.life -= dt;
      // a slow, heavy round: it speeds up, and leans a little toward the locked frame
      const sp = Math.min(40, Math.hypot(s.vx, s.vz) + dt * 18);
      let a = Math.atan2(s.vx, s.vz);
      if (s.tg && !s.tg.dead) { const want = Math.atan2(s.tg.x - s.x, s.tg.z - s.z); let d = want - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; a += Math.sign(d) * Math.min(Math.abs(d), 1.1 * dt); }
      s.vx = Math.sin(a) * sp; s.vz = Math.cos(a) * sp;
      s.x += s.vx * dt; s.z += s.vz * dt; s.y += (2.1 - s.y) * Math.min(1, dt * 3);
      s.o.position.set(s.x, s.y, s.z); s.o.lookAt(s.x + s.vx, s.y, s.z + s.vz);
      g.fx.trail(s.x - Math.sin(a) * 0.9, s.y, s.z - Math.cos(a) * 0.9, true, s);
      g.fx.glow.emit(s.x - Math.sin(a) * 1.0, s.y, s.z - Math.cos(a) * 1.0, -s.vx * 0.1, 0, -s.vz * 0.1, 0.1, 1.0, 0.4, 0xfff0c0, 0xff7020, 1);
      let boom = s.life <= 0 || g.world.solid(s.x, s.y, s.z);
      if (!boom) for (const e of g.foes) { if (e.dead) continue; if (Math.hypot(e.x - s.x, e.z - s.z) < e.radius + 1.2) { boom = true; break; } }
      if (boom) { s.life = -1; g.scene.remove(s.o); this.blast(s.x, s.z); }
    }
    this.shells = this.shells.filter(s => s.life > 0);
  }
  private blast(x: number, z: number) {
    const g = this.g, p = g.p, R = 7.5;
    g.fx.explode(x, 1.2, z, 2.3); g.fx.shockwave(x, 1, z, 1.4); g.fx.flashLight(x, 3, z, 0xffa040, 12, 0.4);
    g.world.scorch.add(x, z, 11, g.r() * 6); g.imm.blast(x, z, R, 900);
    for (const e of g.foes) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, e.z - z); if (d > R + e.radius) continue;
      const dmg = 700 * p.dmgLv * (d < 3 + e.radius ? 1 : 0.55);
      g.damage(e, dmg + Math.min(e.shield, dmg * 1.5), false, true);
      g.fx.hitStars(e.x, 2, e.z, 4);
      if (!e.dead && e.kind !== 'boss' && e.kind !== 'gen' && e.kind !== 'crate') { const k = 14 / Math.max(1, d); e.vx += (e.x - x) / (d || 1) * k; e.vz += (e.z - z) / (d || 1) * k; e.stun = Math.max(e.stun, 0.7); }
    }
    const dp = Math.hypot(p.x - x, p.z - z);
    g.shake = Math.max(g.shake, dp < 30 ? 1 : 0.5); g.hitstop = Math.max(g.hitstop, 0.07);
    audio.play('boom', 1, 0.75); audio.play('boom', 0.6, 0.5);
  }
}
