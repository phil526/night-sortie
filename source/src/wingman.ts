// 0.21.0: the computer wingman. It flies the second frame with the same controls a player has:
// keeps formation off P1's shoulder, picks fights near the squad, shoots, fires missiles at tough targets,
// cuts with the saber up close, dodges incoming rounds, and repairs when it gets low.
import type { Game, Enemy, Player } from './game';
import type { PlayerInput } from './input';

export interface WingAI { side: number; sideT: number; dodgeCd: number; tapBoost: boolean; misT: number; sabT: number; hopT: number; stuckT: number; lx: number; lz: number; target: Enemy | null; pickT: number; prevSab: boolean }
const blank = (): PlayerInput => ({ mx: 0, mz: 0, ax: 0, az: 0, fire: false, boost: false, missile: false, saber: false, repair: false, reload: false, map: false, aimed: false, strike: false, hop: false, special: false });
const RANGE: Record<string, number> = { kestrel: 17, bastion: 22, swift: 11 };

export function cpuInput(g: Game, q: Player, dt: number): PlayerInput {
  const inp = blank();
  if (q.dead) return inp;
  const ai = q.ai ?? (q.ai = { side: 1, sideT: 3, dodgeCd: 1, tapBoost: false, misT: 2, sabT: 0, hopT: 0, stuckT: 0, lx: q.x, lz: q.z, target: null, pickT: 0, prevSab: false });
  const lead = g.p, W = g.world;
  // ---- who to fight: the closest awake foe near the squad, preferring P1's lock
  ai.pickT -= dt;
  if (ai.pickT <= 0 || (ai.target && ai.target.dead)) {
    ai.pickT = 0.4; let best: Enemy | null = null, bs = 1e9;
    for (const e of g.foes) {
      if (e.dead || e.kind === 'crate') continue;
      const d = Math.hypot(e.x - q.x, e.z - q.z); if (d > 42) continue;
      if (!e.aggro && e.kind !== 'gen' && d > 24) continue;
      const s = d * (e === lead.lock ? 0.7 : 1) * (e.kind === 'gen' ? 1.3 : 1);
      if (s < bs && (d < 12 || W.lineClear(q.x, q.z, e.x, e.z))) { bs = s; best = e; }
    }
    ai.target = best;
  }
  const tg = ai.target;
  // ---- where to stand: off P1's shoulder, swapping sides now and then; closer in when fighting
  ai.sideT -= dt; if (ai.sideT <= 0) { ai.sideT = 4 + Math.random() * 4; if (Math.random() < 0.4) ai.side *= -1; }
  let gx: number, gz: number;
  if (!lead.dead) {
    const h = lead.aimYaw, back = tg ? 2 : 5, off = tg ? 7 : 5;
    gx = lead.x - Math.sin(h) * back + Math.cos(h) * off * ai.side; gz = lead.z - Math.cos(h) * back - Math.sin(h) * off * ai.side;
  } else { gx = q.x; gz = q.z; }
  if (tg) {
    // hold the class's fighting range from the target, circling it, but never far from the leader
    const R = RANGE[q.cls.id] ?? 16, dx = q.x - tg.x, dz = q.z - tg.z, d = Math.hypot(dx, dz) || 1;
    const close = q.cls.id === 'swift' || (tg.kind !== 'boss' && d < 8);
    const want = close ? Math.max(3, tg.radius + 2.5) : R;
    const ang = Math.atan2(dx, dz) + ai.side * 0.5 * dt * 2;
    const fx = tg.x + Math.sin(ang) * want, fz = tg.z + Math.cos(ang) * want;
    const k = lead.dead ? 1 : 0.65; gx = gx * (1 - k) + fx * k; gz = gz * (1 - k) + fz * k;
  }
  const mx = gx - q.x, mz = gz - q.z, md = Math.hypot(mx, mz);
  if (md > 1.6) { const s = Math.min(1, md / 6); inp.mx = (mx / md) * s; inp.mz = (mz / md) * s; }
  // ---- boost to catch up; a tap to dodge a round about to hit
  const far = md > 13 && q.boost > 25;
  ai.dodgeCd -= dt; let dodge = false;
  if (ai.dodgeCd <= 0) for (const b of g.bullets) {
    if (b.mine) continue; const rx = q.x - b.x, rz = q.z - b.z, d = Math.hypot(rx, rz); if (d > 9) continue;
    const bl = Math.hypot(b.vx, b.vz) || 1; if ((rx * b.vx + rz * b.vz) / (d * bl) > 0.9) { dodge = Math.random() < 0.55; ai.dodgeCd = 1.2 + Math.random(); break; }
  }
  if (dodge && q.boost > 20) { const bx = -inp.mz || ai.side, bz = inp.mx || 0.3; const l = Math.hypot(bx, bz) || 1; inp.mx = bx / l; inp.mz = bz / l; inp.boost = !ai.tapBoost; }
  else inp.boost = far;
  ai.tapBoost = inp.boost;
  // stuck on a rock: hop over it
  ai.hopT -= dt; ai.stuckT = Math.hypot(q.x - ai.lx, q.z - ai.lz) < 0.08 && md > 4 ? ai.stuckT + dt : 0; ai.lx = q.x; ai.lz = q.z;
  if (ai.stuckT > 0.6 && ai.hopT <= 0) { inp.hop = true; ai.hopT = 1.2; ai.side *= -1; }
  // ---- weapons
  if (tg) {
    const dx = tg.x - q.x, dz = tg.z - q.z, d = Math.hypot(dx, dz) || 1;
    inp.ax = dx / d; inp.az = dz / d; inp.aimed = true;
    const see = d < 12 || W.lineClear(q.x, q.z, tg.x, tg.z);
    inp.fire = see && d < 40 && q.mag > 0 && (tg.aggro || tg.kind === 'gen');
    ai.misT -= dt;
    const tough = tg.rank >= 1 || tg.kind === 'elite' || tg.kind === 'boss' || tg.kind === 'crawler' || tg.kind === 'gen';
    if (ai.misT <= 0 && see && d < 38 && q.misCd <= 0 && q.missiles > 6 && (tough || Math.random() < 0.3)) { inp.missile = true; ai.misT = 3 + Math.random() * 3; }
    ai.sabT -= dt;
    const reach = 6 * q.cls.sab.reach;
    if (d < reach + tg.radius && q.sabCd <= 0 && ai.sabT <= 0 && tg.kind !== 'gen') { inp.saber = !ai.prevSab; ai.sabT = 0.15; }
  }
  ai.prevSab = inp.saber;
  if (q.ap < q.maxAp * 0.35 && q.repairs > 0 && q.repairT <= 0) inp.repair = true;
  if (!tg && q.mag < q.magMax * 0.5 && q.reserve > 0) inp.reload = true;
  return inp;
}
