// 0.23.0: combat from more angles in the later operations (Philip 12 Dec, from a high-speed mech shooter clip):
// packs that come in from the flanks and from behind, gunships that circle overhead and dive in strafing runs, and
// missile salvos fired from far off-screen. Operation 3 starts it gently; it builds through Operation 6.
import type { Game, Enemy } from './game';
import { STAGES, ST } from './stages';
import { audio } from './audio/audio';

export class Angles {
  /** 0 = off (Operations 1 and 2), then 1 .. 2 through Operations 3 to 6. */
  heat = 0;
  private ambushT = 30; private gunT = 45; private salvoT = 60; private made = 0; private cap = 0;
  /** Directions of threats the HUD should point at (world x, z, kind), refreshed each frame. */
  warn: { x: number; z: number; t: number; kind: 'missile' | 'ambush' }[] = [];
  constructor(private g: Game) {
    const op = STAGES.indexOf(ST);
    this.heat = op >= 2 ? 1 + (op - 2) * 0.33 : 0;
    this.cap = op >= 2 ? 7 + op * 2 : 0;
    if ((window as any).__anglesNow) { this.ambushT = 3; this.gunT = 6; this.salvoT = 9; }
  }
  /** Seconds between events, shorter as the operations go on. */
  private gap(base: number) { return (base / this.heat) * (0.75 + this.g.r() * 0.5); }
  update(dt: number) {
    for (const w of this.warn) w.t -= dt; this.warn = this.warn.filter(w => w.t > 0);
    if (!this.heat) return;
    const g = this.g, p = g.p;
    if (p.dead || g.bossSeen || g.cleared || g.t < 20) return;
    // only once the pilot is in the fight or moving through the zone, not while standing at the drop point
    const busy = g.foes.some(e => e.aggro && !e.dead && Math.hypot(e.x - p.x, e.z - p.z) < 55);
    this.ambushT -= dt * (busy ? 1 : 0.6); this.gunT -= dt; this.salvoT -= dt * (busy ? 1.2 : 0.7);
    if (this.made < this.cap && this.ambushT <= 0) { this.ambushT = this.gap(38); if (this.ambush()) this.made++; }
    if (this.made < this.cap && this.gunT <= 0) { this.gunT = this.gap(55); if (this.gunships()) this.made++; }
    if (this.salvoT <= 0) { this.salvoT = this.gap(46); this.salvo(); }
  }
  /** A free spot about d metres from the pilot at bearing a (world yaw), or null if it's rock. */
  private spot(a: number, d: number, air = false) {
    const W = this.g.world, p = this.g.p;
    if (air) return { x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d };
    // canyons are narrow: sweep out from the wanted bearing and come in closer before giving up
    const turns = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05];
    for (let k = 0; k < 6; k++) for (const da of turns) {
      const dd = d - k * 3, x = p.x + Math.sin(a + da) * dd, z = p.z + Math.cos(a + da) * dd;
      if (!W.blocked(x, z, 2) && this.clear(p.x, p.z, x, z)) return { x, z };
    }
    // boxed in: anywhere open round the pilot, closer in
    for (let dd = 22; dd >= 12; dd -= 5) for (let k = 0; k < 12; k++) {
      const b = a + Math.PI + k * (Math.PI / 6), x = p.x + Math.sin(b) * dd, z = p.z + Math.cos(b) * dd;
      if (!W.blocked(x, z, 2) && this.clear(p.x, p.z, x, z)) return { x, z };
    }
    return null;
  }
  /** Open ground most of the way from the pilot to (x,z), so a pack doesn't drop in behind a cliff it can't get round. */
  private clear(ax: number, az: number, bx: number, bz: number) {
    const W = this.g.world; let bad = 0;
    for (let i = 1; i < 8; i++) { const f = i / 8; if (W.blocked(ax + (bx - ax) * f, az + (bz - az) * f, 1)) bad++; }
    return bad <= 1;
  }
  /** Bearing from the view: 0 behind the camera, +-PI/2 the flanks. */
  private around(): number {
    const g = this.g, r = g.r(), back = g.viewYaw + Math.PI;
    return r < 0.45 ? back + (g.r() - 0.5) * 0.8 : back + (r < 0.72 ? 1 : -1) * (Math.PI / 2 + (g.r() - 0.5) * 0.6);
  }
  private ambush(): boolean {
    const g = this.g, a = this.around(), s = this.spot(a, 30 + g.r() * 6); if (!s) return false;
    const n = 3 + (this.heat > 1.5 ? 1 : 0), pack = 1200 + this.made;
    let first: Enemy | null = null;
    for (let i = 0; i < n; i++) {
      const k = i === n - 1 && g.r() < 0.5 ? 'drone' : 'grunt';
      const ox = Math.cos(a) * (i - (n - 1) / 2) * 4, oz = -Math.sin(a) * (i - (n - 1) / 2) * 4;
      const e = g.spawn(k, s.x + ox, s.z + oz, this.heat > 1.6 && i === 0 ? 1 : 0, pack); e.hx = e.x; e.hz = e.z;
      if (!first) first = e;
    }
    // they run in boosting, so the first sign is the radio and the arrow on the screen edge
    this.warn.push({ x: s.x, z: s.z, t: 3.5, kind: 'ambush' });
    if (first) g.alert(first);
    return true;
  }
  private gunships(): boolean {
    const g = this.g, a = this.around(), s = this.spot(a, 40, true)!;
    const n = this.heat > 1.4 ? 3 : 2, pack = 1300 + this.made;
    let first: Enemy | null = null;
    for (let i = 0; i < n; i++) {
      const e = g.spawn('drone', s.x + (i - 1) * 5, s.z + (i % 2) * 4, 1, pack);
      e.gunship = true; e.alt = ST.id === 'jungle' ? 10 : 16; e.diveCd = 3 + i * 1.6 + g.r() * 2; e.radius = 1.6; e.hp = e.maxHp = e.maxHp * 2.2; e.name = 'KITE GUNSHIP';
      if (!first) first = e;
    }
    this.warn.push({ x: s.x, z: s.z, t: 3.5, kind: 'ambush' });
    if (first) g.alert(first);
    return true;
  }
  /** Long-range missiles from a battery far off-screen: they climb, arc over and come down on the pilot. Boost out from under them. */
  private salvo() {
    const g = this.g, p = g.p, a = this.around(), d = 70, x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
    const n = Math.round(3 + this.heat * 2);
    for (let i = 0; i < n; i++) {
      const sp = (i - (n - 1) / 2) * 0.22, ux = Math.sin(a + Math.PI + sp), uz = Math.cos(a + Math.PI + sp);
      g.missiles.push({ x: x + uz * i * 0.6, y: 4, z: z - ux * i * 0.6, vx: ux * 9, vy: 16 + g.r() * 5, vz: uz * 9, life: 6.5, dmg: 34 * (g.hard ? 1.25 : 1), mine: false, target: null, arm: 0.9 + i * 0.12, speed: 17, turn: 1.5, trailT: 0, big: false });
    }
    this.warn.push({ x, z, t: 4, kind: 'missile' });
    g.chat?.missiles(); audio.play('alarm', 0.45);
  }
}
