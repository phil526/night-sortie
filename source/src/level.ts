// The Dry Sea's gameplay beats, layered on the zone: the relay ambush, the Wreck Field sandstorm and escort,
// ridge snipers, boost-skating lanes, side-arena duels, carrier fire support, the outpost's searchlights,
// the Censer's phases, the end-of-level grade, and the harder Night 2.
import * as THREE from 'three';
import type { Game, Enemy } from './game';
import { Mech } from './render/mechs';
import { glowMat } from './render/toon';
import { shieldMat } from './render/fx';
import { prop } from './render/models';
import { audio } from './audio/audio';
import { rollPart } from './loot';
import { CELL } from './world';

const v3 = new THREE.Vector3();
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const angDiff = (a: number, b: number) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
/** The radar sweep angle (shared with the HUD so pings line up with the sweep). */
export const sweepAt = (t: number) => (t * 2.4) % (Math.PI * 2);

interface Lane { t0: number; t1: number; strips: { x: number; z: number; yaw: number; hit: boolean }[]; mesh: THREE.InstancedMesh }
interface Walker { x: number; z: number; vx: number; vz: number; dead: boolean; hp: number; maxHp: number; mech: Mech; k: number; safe: boolean; started: boolean; yaw: number; waveT: number; waitSaid: boolean }
interface Vent { x: number; z: number; grp: number; mesh: THREE.Mesh }

export class Level {
  // 1 relay ambush
  uplink = 0; uplinkOn = false; private waveN = 0;
  // 2 sandstorm
  storm = 0;
  // 3 snipers
  private snipers: Enemy[] = []; private lasers = new Map<number, THREE.Mesh>();
  // 4 boost lanes
  private lanes: Lane[] = []; combo = 0; bestCombo = 0; private comboIdle = 0; laneBoost = 1;
  // 5 duels
  duelsWon = 0;
  // 6 fire support
  flares = 0; strikeReady = false; private strikePrev = false; strikesUsed = 0;
  // 7 outpost
  alarm = false; silent = false;
  // 8 escort
  walker: Walker | null = null;
  // 9 boss vents
  private vents: Vent[] = []; private ventT = 0; private ventGrp = 0;
  // 10 grade
  dmgTaken = 0; aces = 0; acesTotal = 0;

  private later: { t: number; fn: () => void }[] = []; private clock = 0;
  /** Run fn after `s` seconds of game time (pauses with the game, unlike setTimeout). */
  after(s: number, fn: () => void) { this.later.push({ t: this.clock + s, fn }); }
  constructor(private g: Game) {}

  /** Place everything once the zone and its packs exist. */
  build() {
    const g = this.g, W = g.world, r = g.r;
    // 3: snipers at the canyon edge behind sandbag lines, overlooking the way
    for (const [t, side] of [[0.27, 1], [0.34, -1], [0.41, 1], [0.8, -1]] as [number, number][]) {
      const p = W.routeAt(t); let x = p.x, z = p.z;
      for (let d = 0; d < p.w; d += 0.5) { const xx = p.x + side * d; if (W.distAt(xx, z) > -3.2) break; x = xx; }
      if (Math.abs(x - p.x) < 6) continue;
      const e = g.spawn('crawler', x, z, 1, -1); e.sniper = true; e.name = 'MULE SNIPER'; e.hx = x; e.hz = z; this.snipers.push(e);
      const b = prop('barrier'); if (b) { b.position.set(x - side * 2.6, 0, z); b.rotation.y = Math.PI / 2; g.scene.add(b); W.rocks.push({ x: x - side * 2.6, z, r: 1.1, h: 1.3 }); }
    }
    // 4: boost lanes: chevron strips down the middle of three long straights, a pack waiting at each end
    const chev = (() => { const s = new THREE.Shape(); s.moveTo(-1.3, -0.5); s.lineTo(0, 0.5); s.lineTo(1.3, -0.5); s.lineTo(1.3, -0.05); s.lineTo(0, 0.95); s.lineTo(-1.3, -0.05); s.closePath(); const geo = new THREE.ShapeGeometry(s); geo.rotateX(-Math.PI / 2); return geo; })();
    for (const [t0, t1] of [[0.1, 0.165], [0.355, 0.42], [0.79, 0.835]]) {
      const strips: Lane['strips'] = [];
      for (let t = t0; t <= t1; t += 0.0045) { const p = W.routeAt(t), q = W.routeAt(t + 0.003); strips.push({ x: p.x, z: p.z, yaw: Math.atan2(q.x - p.x, q.z - p.z), hit: false }); }
      const mesh = new THREE.InstancedMesh(chev, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }), strips.length);
      const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      strips.forEach((s, i) => { q4.setFromAxisAngle(up, s.yaw); mesh.setMatrixAt(i, m4.compose(new THREE.Vector3(s.x, 0.1, s.z), q4, new THREE.Vector3(1.4, 1, 1.4))); mesh.setColorAt(i, new THREE.Color(0x58c8ff)); });
      mesh.renderOrder = 3; g.scene.add(mesh);
      this.lanes.push({ t0, t1, strips, mesh });
      const end = W.routeAt(t1 + 0.012), pk = 900 + this.lanes.length;
      for (let i = 0; i < 3; i++) g.spawn(i === 2 ? 'drone' : 'grunt', end.x + (i - 1) * 5, end.z - 4 - r() * 4, 0, pk);
    }
    // 5: duel arenas in two side clearings: one ace each, saber to saber
    const pockets = [...W.pockets].filter(pk => { if (pk.use) return false; const t = W.progress(pk.x, pk.z); return t > 0.2 && t < 0.72 && Math.abs(t - 0.476) > 0.05 && Math.abs(t - 0.6) > 0.06; });
    for (const pk of [pockets[Math.floor(pockets.length * 0.25)], pockets[Math.floor(pockets.length * 0.75)]]) {
      if (!pk) continue;
      for (const o of g.foes) if (o.kind === 'crate' && Math.hypot(o.x - pk.x, o.z - pk.z) < 3) { o.dead = true; o.hp = 0; }
      const e = g.spawn('elite', pk.x, pk.z, 2, 800 + this.acesTotal);
      e.duel = true; e.hp = e.maxHp = e.maxHp * 1.25; e.hx = pk.x; e.hz = pk.z; this.acesTotal++;
      e.name = ['ASHEN BLADE', 'THE SALT WIDOW', 'HOLLOW LANCE', 'RED HERON'][Math.floor(r() * 4)];
      for (const s of [-1, 1]) { const gp = prop('gatepost'); if (gp) { gp.position.set(pk.x + s * pk.r * 0.8, 0, pk.z + pk.r * 0.6); g.scene.add(gp); } }
      const ring = new THREE.Mesh(new THREE.RingGeometry(pk.r - 0.4, pk.r, 48), glowMat(0xffc840, 0.35)); ring.rotation.x = -Math.PI / 2; ring.position.set(pk.x, 0.09, pk.z); g.scene.add(ring);
    }
    // count every ace for the grade
    this.acesTotal = g.foes.filter(o => o.rank === 2).length;
    // 6: three Halcyon flares along the route
    for (const t of [0.19, 0.44, 0.63]) { const p = W.routeAt(t); g.addLoot(p.x + (r() - 0.5) * p.w * 0.3, p.z, 'flare', 1); }
    // 8: the walker waits by the crashed carrier
    { const i0 = Math.round(0.548 * (W.route.length - 1)), p = W.route[i0];
      const mech = new Mech('kestrel', 1.5); mech.mat.color.setHex(0x8c8a80); mech.armL.visible = false;
      mech.root.position.set(p.x, 0, p.z); g.scene.add(mech.root);
      this.walker = { x: p.x, z: p.z, vx: 0, vz: 0, dead: false, hp: 1800, maxHp: 1800, mech, k: i0, safe: false, started: false, yaw: Math.PI, waveT: 6, waitSaid: false }; }
    // 9: lava vents in the Kiln, dormant until the Censer is hurt
    { const b = W.bossPos; let i = 0;
      for (const [rad, n] of [[8, 4], [15, 6]] as [number, number][]) for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + rad * 0.1, x = b.x + Math.cos(a) * rad, z = b.z + Math.sin(a) * rad * 0.8;
        if (W.distAt(x, z) > -2) continue;
        const mesh = new THREE.Mesh(new THREE.CircleGeometry(3, 20), glowMat(0xff5a10, 0)); mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, 0.12, z); g.scene.add(mesh);
        this.vents.push({ x, z, grp: i++ % 2, mesh });
      } }
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number, inp: { strike: boolean }) {
    const g = this.g, p = g.p, W = g.world;
    const prog = W.progress(p.x, p.z);
    this.clock += dt;
    if (this.later.length) { const due = this.later.filter(l => l.t <= this.clock); this.later = this.later.filter(l => l.t > this.clock); for (const l of due) l.fn(); }
    this.updateUplink(dt);
    // 2: sandstorm over the Wreck Field
    { const want = prog > 0.56 && prog < 0.69 ? 1 : 0; this.storm += (want - this.storm) * Math.min(1, dt * 0.6);
      const fog = g.scene.fog as THREE.Fog; fog.near = 110 - this.storm * 85; fog.far = 230 - this.storm * 160;
      if (this.storm > 0.05) { fog.color.lerp(new THREE.Color(0.2, 0.15, 0.1), this.storm * 0.6);
        for (let i = 0; i < Math.round(this.storm * 6); i++) { const x = p.x - 38 + Math.random() * 20, z = p.z + (Math.random() - 0.6) * 48; g.fx.smoke.emit(x, 0.5 + Math.random() * 6, z, 22 + Math.random() * 10, 0.5, (Math.random() - 0.5) * 3, 2.5 + Math.random(), 3, 7, 0xc8a880, 0x8a6a50, (0.12 + Math.random() * 0.1) * this.storm, 0.1, 0); }
        if (!g.flags.has('storm')) { g.flags.add('storm'); g.ev.banner('SANDSTORM', 'RADAR RANGE HALVED · WATCH THE SWEEP'); g.ev.radio('okafor', ['Sandstorm rolling over the wrecks. You will be flying blind, Kestrel.', 'Trust the radar. Every sweep paints what is out there.']); }
        // radar pings: foes the sweep passes get a red ring on the sand
        const sw = sweepAt(g.t), range = (84 / 3.2) * CELL;
        for (const e of g.foes) {
          if (e.dead || e.kind === 'crate' || e.kind === 'gen') continue;
          const dx = (e.x - p.x), dz = -(e.z - p.z), d = Math.hypot(dx, dz); if (d > range) { e.ping = 0; continue; }
          let since = sw - Math.atan2(dz, dx); since = ((since % 6.2832) + 6.2832) % 6.2832;
          if (since < 0.15) e.ping = 1; e.ping = Math.max(0, (e.ping ?? 0) - dt * 0.9);
          if (e.ping > 0.02) g.fx.rings.add(e.x, 0.12, e.z, e.radius * 3, e.radius * 3, 0, 0xff4030, e.ping * this.storm);
        }
      } }
    this.updateSnipers();
    this.updateLanes(dt);
    // 6: carrier fire support
    if (inp.strike && !this.strikePrev && this.strikeReady && !p.dead) this.callStrike();
    this.strikePrev = inp.strike;
    this.updateOutpost();
    this.updateWalker(dt, prog);
    this.updateVents(dt);
  }

  // ------------------------------------------------------------------ 1: relay ambush
  startUplink() {
    if (this.uplinkOn || this.g.checkpoint) return;
    this.uplinkOn = true; this.uplink = 0; this.waveN = 0;
    const g = this.g; g.ev.banner('UPLINK STARTED', 'HOLD THE RELAY FOR 30 SECONDS'); audio.play('alarm', 0.6);
    g.ev.radio('okafor', ['Relay is talking to us. Keep it alive while the uplink fills.', 'Contacts dropping on your position! Directorate drop pods!']);
  }
  private updateUplink(dt: number) {
    const g = this.g, p = g.p, W = g.world;
    if (!this.uplinkOn || g.checkpoint) return;
    const near = Math.hypot(p.x - W.waypoint.x, p.z - W.waypoint.z) < 18 && !p.dead;
    if (near) this.uplink += dt / 30;
    // three waves of drop pods
    const due = this.uplink >= 0 && this.waveN === 0 ? 1 : this.uplink > 0.33 && this.waveN === 1 ? 1 : this.uplink > 0.66 && this.waveN === 2 ? 1 : 0;
    if (due) { this.waveN++; this.dropPods(this.waveN); }
    // the ring fills like a gauge
    W.wpRing.scale.setScalar(1 + this.uplink * 0.4);
    if (Math.random() < 0.3) g.fx.glow.emit(W.waypoint.x, 4 + this.uplink * 10, W.waypoint.z, 0, 4, 0, 0.6, 0.8, 0.2, 0x60ffb0, 0x20a060, 0.9);
    if (this.uplink >= 1) {
      this.uplinkOn = false; g.checkpoint = true; audio.play('chime'); audio.play('rare', 0.6);
      g.ev.banner('RELAY BEACON LINKED', 'CHECKPOINT');
      g.ev.radio('okafor', ['Uplink complete. If your frame goes down, we will drop a fresh one here.', 'The extraction beacon is north, past the Wreck Field and their outpost. Their commander is waiting.']);
    }
  }
  private dropPods(wave: number) {
    const g = this.g, W = g.world, r = g.r, n = 2 + wave;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = 14 + r() * 6;
      let x = W.waypoint.x + Math.sin(a) * d, z = W.waypoint.z + Math.cos(a) * d;
      if (W.blocked(x, z, 2)) { x = W.waypoint.x + (r() - 0.5) * 10; z = W.waypoint.z - 10 - r() * 6; }
      const kind = i === n - 1 && wave === 3 ? 'elite' : r() < 0.3 ? 'drone' : 'grunt';
      this.after(i * 0.26, () => {
        // a streak from the sky, then the pod bursts open in a ring of dust
        for (let k = 0; k < 14; k++) { g.fx.glow.emit(x, 40 - k * 2.8, z, 0, -60, 0, 0.12 + k * 0.01, 1.9 - k * 0.04, 0.5, k < 3 ? 0xfff0e0 : 0xff6040, 0xff2000, 0.95); if (k % 2) g.fx.cel.emit(x + (Math.random() - 0.5), 40 - k * 2.8, z + (Math.random() - 0.5), 0, 0.5, 0, 1.4 + Math.random() * 0.6, 0.8, 2.4, 0x8a6a68, 0x3a3236, 0.75, 1.5, 0); }
        g.fx.marks.add(x, 0.09, z, 5, 5, 0, 0xff4020, 0.9);
        this.after(0.35, () => {
          g.fx.explode(x, 0.5, z, 0.9); g.fx.shockwave(x, 0.5, z, 0.8); audio.play('thud', 0.8); g.shake = Math.max(g.shake, 0.3);
          for (let k = 0; k < 10; k++) { const b = (k / 10) * 6.28; g.fx.dust(x, z, Math.sin(b) * 10, Math.cos(b) * 10, 1.1); }
          const e = g.spawn(kind as any, x, z, wave === 3 && kind === 'elite' ? 1 : 0, 700 + wave); e.aggro = true; e.hx = x; e.hz = z;
          if (kind === 'elite') e.name = 'DROP CAPTAIN';
        });
      });
    }
  }

  // ------------------------------------------------------------------ 3: snipers
  private updateSnipers() { for (const e of this.snipers) { const L = this.lasers.get(e.id); if (e.dead && L) L.visible = false; } }
  /** Called from the crawler AI for snipers: paint with a laser, hold, fire one heavy round. */
  aiSniper(e: Enemy, dt: number, dist: number) {
    const g = this.g, p = g.p, c = e.crawler!;
    const toP = Math.atan2(p.x - e.x, p.z - e.z);
    let L = this.lasers.get(e.id);
    if (!L) { const geo = new THREE.BoxGeometry(0.09, 0.09, 1); geo.translate(0, 0, 0.5); L = new THREE.Mesh(geo, glowMat(0xff2020, 0.8)); L.visible = false; g.scene.add(L); this.lasers.set(e.id, L); }
    e.yaw += angDiff(toP, e.yaw) * Math.min(1, dt * 1.5);
    c.root.rotation.y = e.yaw; c.turret.rotation.y = angDiff(toP, e.yaw); c.barrel.rotation.x = -0.04; c.animate(dt);
    if (!e.aggro || p.dead || dist > 75) { L.visible = false; return; }
    e.shellCd -= dt;
    // shellCd: > 2 cooling, 2..0.35 painting (tracks you), 0.35..0 locked (white, fixed), then the shot
    c.root.updateMatrixWorld(true); c.barrel.getWorldPosition(v3);
    const sx = v3.x + Math.sin(toP) * 1.5, sz = v3.z + Math.cos(toP) * 1.5, sy = v3.y + 0.2;
    if (e.shellCd > 2.2) { L.visible = false; return; }
    if (e.shellCd > 0.35) { e.strafe = p.x; e.orbit = p.z; } // remember the aim point while painting
    const tx = e.strafe, tz = e.orbit, len = Math.hypot(tx - sx, tz - sz);
    L.visible = g.world.lineClear(e.x, e.z, tx, tz) || e.shellCd < 0.35;
    L.position.set(sx, sy, sz); L.lookAt(tx, 1.8, tz); L.scale.set(1, 1, len);
    (L.material as THREE.MeshBasicMaterial).color.setHex(e.shellCd < 0.35 ? 0xffffff : 0xff2020);
    (L.material as THREE.MeshBasicMaterial).opacity = e.shellCd < 0.35 ? 0.95 : 0.35 + Math.sin(g.t * 30) * 0.2;
    if (e.shellCd < 0.35 && !(e as any).beeped) { (e as any).beeped = true; audio.play('lock', 0.6, 0.6); }
    if (e.shellCd <= 0) {
      (e as any).beeped = false; e.shellCd = 5 + g.r() * 1.5;
      const a = Math.atan2(tx - sx, tz - sz);
      g.bullets.push({ x: sx, y: 1.9, z: sz, vx: Math.sin(a) * 120, vz: Math.cos(a) * 120, life: 0.9, dmg: 140 * e.dmgMul, mine: false, col: 0xfff0e0, len: 6, w: 0.8 });
      g.fx.muzzle(sx, sy, sz, Math.sin(a), Math.cos(a), 0xffe0c0); g.fx.flashLight(sx, sy + 1, sz, 0xffe0c0, 8, 0.12);
      audio.play('shotBig', 0.9, 0.7); c.recoil = 1; L.visible = false;
    }
  }

  // ------------------------------------------------------------------ 4: boost lanes
  private updateLanes(dt: number) {
    const g = this.g, p = g.p, sp = Math.hypot(p.vx, p.vz);
    this.laneBoost = 1;
    for (const ln of this.lanes) {
      let dirty = false;
      for (let i = 0; i < ln.strips.length; i++) {
        const s = ln.strips[i], d = Math.hypot(s.x - p.x, s.z - p.z);
        if (d < 7 && p.boosting) this.laneBoost = 1.25;
        if (!s.hit && d < 3.6 && p.boosting && sp > 12) {
          s.hit = true; dirty = true; this.combo++; this.comboIdle = 0; ln.mesh.setColorAt(i, new THREE.Color(0xffa040));
          audio.play('tick', 0.35, 1 + Math.min(1.5, this.combo * 0.04));
          g.fx.glow.emit(s.x, 0.4, s.z, 0, 2, 0, 0.3, 1.6, 0.4, 0xffc070, 0xff6020, 0.9);
          if (this.combo % 5 === 0) g.ev.pickup(`BOOST COMBO ×${this.combo}`, 'keep the boost held', '#8fe0ff');
        }
      }
      if (dirty && ln.mesh.instanceColor) ln.mesh.instanceColor.needsUpdate = true;
    }
    if (this.combo > 0) {
      this.comboIdle += p.boosting ? 0 : dt;
      if (this.comboIdle > 0.9 || p.dead) {
        const bonus = this.combo * 4; g.scrap += bonus; this.bestCombo = Math.max(this.bestCombo, this.combo);
        g.ev.pickup(`COMBO ×${this.combo}`, `+${bonus} scrap`, '#ffc060'); audio.play('pickup', 0.6);
        this.combo = 0;
        // the strips light again for another run
        for (const ln of this.lanes) { ln.strips.forEach((s, i) => { s.hit = false; ln.mesh.setColorAt(i, new THREE.Color(0x58c8ff)); }); if (ln.mesh.instanceColor) ln.mesh.instanceColor.needsUpdate = true; }
      }
    }
  }

  // ------------------------------------------------------------------ 5: duels
  duelKilled(e: Enemy) {
    const g = this.g; this.duelsWon++;
    g.addLoot(e.x, e.z + 1.5, 'part', 3, rollPart(g.r, 3, g.p.level));
    g.ev.banner('DUEL WON', e.name); audio.play('rare');
  }
  duelStart(e: Enemy) { this.g.ev.banner('DUEL', `${e.name} · SABER TO SABER`); this.g.ev.radio('kroll', ['One of my best is waiting for you, Lieutenant. Do try to make it interesting.']); }

  // ------------------------------------------------------------------ 6: fire support
  pickFlare() {
    const g = this.g; this.flares++;
    audio.play('pickup'); g.ev.pickup('HALCYON FLARE', `${this.flares} / 3`, '#ff9a3c');
    if (this.flares >= 3 && !this.strikeReady) {
      this.strikeReady = true; this.flares = 0; audio.play('rare', 0.7);
      g.ev.banner('FIRE SUPPORT READY', 'G · R3 · STRIKE KEY');
      g.ev.radio('okafor', ['Three flares up. Halcyon’s guns are yours, Kestrel.', 'Mark a target and we walk a line of shells across it.']);
    }
  }
  private callStrike() {
    const g = this.g, p = g.p; this.strikeReady = false; this.strikesUsed++;
    const tg = p.lock, cx = tg ? tg.x : p.x + Math.sin(p.aimYaw) * 20, cz = tg ? tg.z : p.z + Math.cos(p.aimYaw) * 20;
    const px = Math.cos(p.aimYaw), pz = -Math.sin(p.aimYaw);
    for (let i = 0; i < 9; i++) { const k = (i - 4) * 3.2; g.shells.push({ x: cx + px * k, z: cz + pz * k, t: 0, max: 1.4 + i * 0.13, dmg: 420, r: 4.8, mine: true }); }
    audio.play('alarm', 0.4); g.ev.radio('okafor', ['Fire mission, danger close! Shells away!']);
    g.fx.flashLight(cx, 20, cz, 0x80d0ff, 6, 0.5);
  }

  // ------------------------------------------------------------------ 7: outpost searchlights
  raiseAlarm() {
    const g = this.g; if (this.alarm || g.outpostOpen) return; this.alarm = true;
    g.ev.banner('ALARM', 'THE OUTPOST IS ON ALERT'); audio.play('alarm');
    g.ev.radio('kroll', ['Intruder at the narrows! All units, wake up!']);
    for (const o of g.foes) if (o.post && !o.dead) o.aggro = true;
    const og = g.world.outpostGate;
    for (let i = 0; i < 5; i++) { const x = og.x0 + 4 + ((og.x1 - og.x0 - 8) * i) / 4, z = og.z + 4; const e = g.spawn(i % 2 ? 'drone' : 'grunt', x, z, 0, 650); e.aggro = true; e.post = true; }
    // generators raise shields
    for (const o of g.foes) if (o.kind === 'gen' && !o.dead) { o.shield = 300; const root = o.crate; if (root && !o.shieldMesh) { o.shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(o.radius * 2, 32, 20), shieldMat(0xff5040)); o.shieldMesh.position.y = 2; root.add(o.shieldMesh); } }
    for (const sl of g.world.floods) sl.color.setHex(0xff4030);
  }
  private updateOutpost() {
    const g = this.g, p = g.p, og = g.world.outpostGate;
    if (g.outpostOpen || this.alarm || p.dead) return;
    if (p.z > og.z + 70 || p.z < og.z) return;
    for (const sl of g.world.floods) if (sl.intensity > 0 && Math.hypot(sl.target.position.x - p.x, sl.target.position.z - p.z) < 6) { this.raiseAlarm(); return; }
  }
  outpostOpened() {
    const g = this.g;
    if (!this.alarm) { this.silent = true; g.scrap += 150; g.ev.pickup('SILENT ENTRY', '+150 scrap · no alarm raised', '#9dffb4'); }
  }
  /** Before the alarm the garrison is half asleep. */
  alertRange(e: Enemy): number { return this.alertBase(e) * (this.g.imm?.hide ?? 1); }
  private alertBase(e: Enemy): number {
    if (e.sniper) return 62;
    if (e.duel) return 14;
    if (e.post && !this.alarm) return 9;
    return e.kind === 'crawler' ? 50 : e.kind === 'boss' ? 44 : 40;
  }

  // ------------------------------------------------------------------ 8: escort
  /** Who an enemy shoots at: escort-wave units go for the walker. */
  targetOf(e: Enemy) { const w = this.walker; return e.escort && w && !w.dead && !w.safe ? w : this.g.p; }
  hitWalker(x0: number, z0: number, b: { x: number; z: number; dmg: number }) {
    const w = this.walker; if (!w || w.dead || w.safe || !w.started) return false;
    if (Math.hypot(b.x - w.x, b.z - w.z) > 2.2 && Math.hypot(x0 - w.x, z0 - w.z) > 2.2) return false;
    w.hp -= b.dmg; w.mech.hit(); this.g.fx.hitStars(b.x, 2, b.z, 2);
    if (w.hp <= 0) this.walkerDown();
    return true;
  }
  private walkerDown() {
    const g = this.g, w = this.walker!; w.dead = true; w.hp = 0;
    g.fx.explode(w.x, 2, w.z, 1.8); audio.play('boom'); w.mech.wreck();
    g.ev.banner('WALKER LOST', 'THE CACHE IS GONE'); g.ev.radio('okafor', ['We lost the walker. Damn it.', 'Keep moving, Kestrel. Nothing more you can do for them.']);
  }
  private updateWalker(dt: number, prog: number) {
    const g = this.g, p = g.p, w = this.walker, W = g.world; if (!w) return;
    const N = W.route.length - 1, i1 = Math.round(0.70 * N);
    if (w.dead) { if (Math.random() < 0.3) g.fx.burn(w.x, 1.5, w.z, 1); return; }
    if (!w.started) {
      w.mech.animate(dt, 0, false, 0, 0); w.mech.root.rotation.y = w.yaw;
      if (Math.random() < 0.2) g.fx.smoke.emit(w.x, 4, w.z, 0.3, 1.8, 0, 2, 0.8, 3, 0x3a3438, 0x1c1a1e, 0.5, 0.5, 0.2);
      if (prog > 0.5 && Math.hypot(p.x - w.x, p.z - w.z) < 26) {
        w.started = true; g.ev.banner('ESCORT', 'GET THE WALKER THROUGH THE WRECK FIELD');
        g.ev.radio('mira', ['There is a frame moving in the wrecks. One of ours!']);
        this.after(3, () => g.ev.radio('okafor', ['Salvage walker from the first sortie. It is carrying a supply cache.', 'Escort it through, Kestrel. Their patrols will go for it.']));
      }
      return;
    }
    if (w.safe) { w.mech.animate(dt, 0, false, 0, 0); return; }
    // walk the route while the Kestrel is close (or ahead), wait otherwise
    const d = Math.hypot(p.x - w.x, p.z - w.z), ahead = prog > W.progress(w.x, w.z) + 0.03;
    const go = (d < 30 || ahead) && !p.dead;
    const tp = W.route[Math.min(i1, w.k + 3)], dx = tp.x - w.x, dz = tp.z - w.z, dl = Math.hypot(dx, dz) || 1;
    if (dl < 3) w.k = Math.min(i1, w.k + 2);
    const spd = go ? 2.8 : 0;
    w.vx += ((dx / dl) * spd - w.vx) * Math.min(1, dt * 2); w.vz += ((dz / dl) * spd - w.vz) * Math.min(1, dt * 2);
    w.x += w.vx * dt; w.z += w.vz * dt;
    const sp = Math.hypot(w.vx, w.vz); if (sp > 0.3) w.yaw += angDiff(Math.atan2(w.vx, w.vz), w.yaw) * Math.min(1, dt * 3);
    w.mech.root.position.set(w.x, 0, w.z); w.mech.root.rotation.y = w.yaw; w.mech.animate(dt, sp * 0.8, false, 0, 0);
    if (Math.random() < 0.25) { w.mech.root.updateMatrixWorld(true); w.mech.torso.getWorldPosition(v3); g.fx.smoke.emit(v3.x, v3.y + 1, v3.z, 0.3, 1.8, 0, 2, 0.8, 3, 0x3a3438, 0x1c1a1e, 0.5, 0.5, 0.2); }
    if (Math.random() < 0.04) g.fx.sparks(w.x, 3, w.z, 3);
    if (!go && d > 40 && !w.waitSaid) { w.waitSaid = true; g.ev.radio('okafor', ['The walker will not move without you, Kestrel.']); }
    if (go) w.waitSaid = false;
    // patrol waves come for it
    w.waveT -= dt;
    if (go && w.waveT <= 0) {
      w.waveT = 11 + g.r() * 3;
      const ap = W.route[Math.min(N, w.k + 26)];
      for (let i = 0; i < 3; i++) { const x = ap.x + (i - 1) * 6, z = ap.z - g.r() * 4; if (W.blocked(x, z, 1.5)) continue; const e = g.spawn(i === 1 && g.r() < 0.5 ? 'drone' : 'grunt', x, z, 0, 600 + w.k); e.aggro = true; e.escort = true; }
    }
    if (w.k >= i1) {
      w.safe = true; audio.play('chime'); g.ev.banner('WALKER SAFE', 'SUPPLY CACHE OPEN');
      g.ev.radio('okafor', ['Walker is through. Grab what it was carrying.']);
      p.missiles = Math.min(60, p.missiles + 30);
      for (let i = 0; i < 4; i++) g.addLoot(w.x + Math.sin(i * 1.6) * 3, w.z + Math.cos(i * 1.6) * 3, i < 2 ? 'repair' : 'ammo', 0);
      g.addLoot(w.x, w.z - 3, 'part', 2, rollPart(g.r, 2, p.level));
    }
  }
  walkerStatus() { const w = this.walker; if (!w || !w.started || w.safe || w.dead) return ''; return `ESCORT THE WALKER · ${Math.ceil((w.hp / w.maxHp) * 100)}%`; }

  // ------------------------------------------------------------------ 9: the Censer's phases
  bossPhase(e: Enemy) {
    const g = this.g, k = e.hp / e.maxHp;
    if (e.phase === 0 && k < 0.66) {
      e.phase = 1; audio.play('alarm'); g.shake = Math.max(g.shake, 0.8);
      g.ev.banner('THE KILN WAKES', 'WATCH THE GLOWING VENTS');
      g.ev.radio('kroll', ['You want heat, Lieutenant? The whole basin is a furnace.']);
      for (const v of this.vents) { g.fx.explode(v.x, 0.4, v.z, 0.8, true); g.world.scorch.add(v.x, v.z, 7, g.r() * 6); }
    }
    if (e.phase === 1 && k < 0.33) {
      e.phase = 2; audio.play('alarm');
      e.shield = 900; e.misOnly = true;
      if (e.shieldMesh) { const u = (e.shieldMesh.material as THREE.ShaderMaterial).uniforms; if (u?.uCol) u.uCol.value.setHex(0xff6040); }
      g.ev.banner('MISSILE SHIELD', 'ONLY MISSILES BREAK IT');
      g.ev.radio('kroll', ['Hornets, swarm it! I will not lose to a single frame!']);
      this.after(3, () => g.ev.radio('okafor', ['That shield shrugs off rifle rounds. Hit it with missiles!']));
      for (let i = 0; i < 4; i++) { const d = g.spawn('drone', e.x + (i - 1.5) * 4, e.z - 6, 0, e.pack); d.aggro = true; }
      g.p.missiles = Math.max(g.p.missiles, 18);
    }
  }
  private updateVents(dt: number) {
    const g = this.g, b = g.boss, p = g.p;
    const on = b && !b.dead && b.phase >= 1 && g.bossSeen;
    if (!on) { for (const v of this.vents) (v.mesh.material as THREE.MeshBasicMaterial).opacity = 0; return; }
    this.ventT += dt;
    const cyc = 3.4, warn = 1.3;
    if (this.ventT > cyc) { this.ventT = 0; this.ventGrp = 1 - this.ventGrp; (this as any).hitDone = false; }
    for (const v of this.vents) {
      const m = v.mesh.material as THREE.MeshBasicMaterial;
      if (v.grp !== this.ventGrp) { m.opacity = 0.08; continue; }
      if (this.ventT < warn) { m.opacity = 0.2 + (this.ventT / warn) * 0.5 * (0.6 + Math.sin(g.t * 20) * 0.4); m.color.setHex(0xff7020); if (Math.random() < 0.3) g.fx.glow.emit(v.x + (Math.random() - 0.5) * 3, 0.3, v.z + (Math.random() - 0.5) * 3, 0, 1, 0, 0.4, 0.6, 0.2, 0xffa040, 0xff4010, 0.8); if (Math.random() < 0.25) g.fx.stars.emit(v.x + (Math.random() - 0.5) * 2.5, 0.4, v.z + (Math.random() - 0.5) * 2.5, (Math.random() - 0.5), 2 + Math.random() * 2, (Math.random() - 0.5), 1.2, 0.2, 0.08, 0xffa040, 0xff3010, 1, 0.5, 0.5, 3); g.fx.haze(v.x, 1.5, v.z, 3, 0.4 * this.ventT / warn); }
      else if (this.ventT < warn + 1.3) {
        m.opacity = 0.9; m.color.setHex(0xffc060);
        if (Math.random() < 0.7) g.fx.fire.emit(v.x + (Math.random() - 0.5) * 2, 0.5, v.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 9 + Math.random() * 5, (Math.random() - 0.5) * 2, 0.6, 2.2, 0.6, 0xffe070, 0xc83018, 1, 1, 0);
        if (this.ventT - dt < warn) { g.fx.flashLight(v.x, 3, v.z, 0xff6020, 7, 0.5); audio.play('boom', 0.25, 1.8); g.fx.boom.emit(v.x, 1.6, v.z, 0, 2, 0, 0.9, 4, 5, 0xffffff, 0xffffff, 1, 0.5, 0); }
        if (Math.random() < 0.5) g.fx.stars.emit(v.x + (Math.random() - 0.5) * 2, 1, v.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 5, 8 + Math.random() * 8, (Math.random() - 0.5) * 5, 1.1, 0.26, 0.1, 0xffd060, 0xff3010, 1, 0.6, -9, 4);
        g.fx.haze(v.x, 2.5, v.z, 3.6, 1); g.fx.ground.add(v.x, 0.12, v.z, 9, 9, 0, 0xff6020, 0.5);
        if (!p.dead && Math.hypot(p.x - v.x, p.z - v.z) < 3.4 && !(v as any).hit) { (v as any).hit = true; g.hurtPlayer(70, v.x, v.z); }
      } else { m.opacity = 0.15; (v as any).hit = false; }
    }
  }

  // ------------------------------------------------------------------ 10: the grade
  grade() {
    const g = this.g;
    const time = clamp01(1 - (g.timeTaken - 420) / 660);
    const dmg = clamp01(1 - this.dmgTaken / (g.p.maxAp * 4));
    const aces = this.acesTotal ? clamp01(this.aces / this.acesTotal) : 1;
    const combo = clamp01(this.bestCombo / 24);
    const bonus = (this.silent ? 0.06 : 0) + (this.walker?.safe ? 0.06 : 0) + (this.duelsWon ? 0.03 * this.duelsWon : 0);
    const score = time * 0.28 + dmg * 0.28 + aces * 0.22 + combo * 0.22 + bonus;
    const letter = score >= 0.85 ? 'S' : score >= 0.7 ? 'A' : score >= 0.55 ? 'B' : score >= 0.4 ? 'C' : 'D';
    return { letter, score, time, dmg, aces, combo };
  }
  onRespawn() {
    if (!this.g.checkpoint) { this.uplinkOn = false; this.uplink = 0; this.waveN = 0; }
    this.combo = 0;
  }
  status(): string {
    if (this.uplinkOn && !this.g.checkpoint) return `HOLD THE RELAY · UPLINK ${Math.floor(this.uplink * 100)}%`;
    return this.walkerStatus();
  }
}
