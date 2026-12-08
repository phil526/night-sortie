// Frame parts that drop from wrecks, in four grades (common, tuned, prototype, ace), each with rolled
// bonuses. A better part is fitted at once; a worse one is stripped for scrap.
export type Slot = 'RIFLE' | 'MISSILES' | 'SABER' | 'ARMOUR' | 'THRUSTERS';
export type Grade = 0 | 1 | 2 | 3;
export const GRADE_NAME = ['COMMON', 'TUNED', 'PROTOTYPE', 'ACE'];
export const GRADE_COL = ['#e8e4dc', '#7fb4ff', '#ffd84a', '#ff8a3a'];
export const GRADE_HEX = [0xe8e4dc, 0x7fb4ff, 0xffd84a, 0xff8a3a];

export type Stat = 'rifleDmg' | 'rifleRate' | 'mag' | 'reload' | 'misDmg' | 'misCount' | 'misCd' | 'sabDmg' | 'sabRange' | 'sabCd' | 'ap' | 'armour' | 'repair' | 'boostSpd' | 'boostCap' | 'boostRegen';
export interface Part { slot: Slot; grade: Grade; name: string; stats: Partial<Record<Stat, number>>; power: number }

const POOL: Record<Slot, [Stat, number, number, string][]> = {
  RIFLE: [['rifleDmg', 8, 30, '% rifle damage'], ['rifleRate', 6, 22, '% rate of fire'], ['mag', 10, 40, ' rounds per magazine'], ['reload', 8, 30, '% faster reload']],
  MISSILES: [['misDmg', 10, 40, '% missile damage'], ['misCount', 1, 2, ' missile per volley'], ['misCd', 8, 28, '% faster volleys']],
  SABER: [['sabDmg', 12, 45, '% saber damage'], ['sabRange', 10, 35, '% lunge reach'], ['sabCd', 8, 25, '% faster swings']],
  ARMOUR: [['ap', 60, 220, ' armour points'], ['armour', 4, 14, '% less damage taken'], ['repair', 10, 35, '% stronger repairs']],
  THRUSTERS: [['boostSpd', 6, 22, '% boost speed'], ['boostCap', 10, 40, '% boost capacity'], ['boostRegen', 10, 40, '% faster boost recovery']],
};
export const STAT_TEXT: Record<Stat, string> = Object.fromEntries(Object.values(POOL).flat().map(([s, , , t]) => [s, t])) as Record<Stat, string>;
const BASE: Record<Slot, string[]> = {
  RIFLE: ['Long Barrel', 'Rail Feeder', 'Burst Chamber', 'Field Carbine Kit'],
  MISSILES: ['Pod Rack', 'Seeker Bank', 'Twin Launcher', 'Swarm Cell'],
  SABER: ['Beam Emitter', 'Arc Coil', 'Lance Focus', 'Plasma Hilt'],
  ARMOUR: ['Ceramic Plate', 'Layered Hull', 'Spall Liner', 'Reactive Shell'],
  THRUSTERS: ['Skate Nozzle', 'Vector Vane', 'Afterburner', 'Ion Booster'],
};
const PREFIX = ['Ashen', 'Moonlit', 'Dune', 'Grave', 'Sable', 'Cinder', 'Night', 'Saltborn', 'Hollow', 'Vesper'];
// Ace parts: one of a kind, fixed names and stronger rolls
const ACES: { slot: Slot; name: string; stats: Partial<Record<Stat, number>> }[] = [
  { slot: 'SABER', name: "Kroll's Crimson Edge", stats: { sabDmg: 70, sabRange: 40, sabCd: 20 } },
  { slot: 'MISSILES', name: 'Nightjar Swarm Array', stats: { misCount: 3, misDmg: 30, misCd: 15 } },
  { slot: 'THRUSTERS', name: 'Halcyon Glide Unit', stats: { boostSpd: 30, boostCap: 50, boostRegen: 40 } },
];

export function rollPart(r: () => number, grade: Grade, level: number, slot?: Slot): Part {
  if (grade === 3) { const a = ACES[Math.floor(r() * ACES.length)]; return { slot: a.slot, grade: 3, name: a.name, stats: { ...a.stats }, power: score(a.stats) * 1.4 }; }
  const slots = Object.keys(POOL) as Slot[];
  const s = slot ?? slots[Math.floor(r() * slots.length)];
  const pool = [...POOL[s]];
  const n = grade === 0 ? 1 : grade === 1 ? 2 : 3;
  const stats: Partial<Record<Stat, number>> = {};
  const lv = 1 + level * 0.06;
  for (let i = 0; i < n && pool.length; i++) {
    const [st, lo, hi] = pool.splice(Math.floor(r() * pool.length), 1)[0];
    const v = lo + (hi - lo) * Math.pow(r(), 1.3) * (0.7 + grade * 0.15);
    stats[st] = st === 'misCount' ? Math.max(1, Math.round(v * (grade >= 2 ? 1 : 0.6))) : Math.round(v * lv);
  }
  const base = BASE[s][Math.floor(r() * BASE[s].length)];
  const name = grade === 0 ? base : `${PREFIX[Math.floor(r() * PREFIX.length)]} ${base}`;
  return { slot: s, grade, name, stats, power: score(stats) };
}
function score(st: Partial<Record<Stat, number>>) {
  let p = 0;
  for (const [k, v] of Object.entries(st)) p += k === 'ap' ? (v as number) / 6 : k === 'misCount' ? (v as number) * 20 : k === 'mag' ? (v as number) * 0.6 : (v as number);
  return p;
}
export function describe(p: Part) { return Object.entries(p.stats).map(([k, v]) => `+${v}${STAT_TEXT[k as Stat]}`); }

/** Names for elite frames, made like call signs. */
const N1 = ['Ash', 'Grave', 'Rust', 'Hollow', 'Cinder', 'Iron', 'Night', 'Bitter', 'Storm', 'Dust', 'Pale', 'Sable'];
const N2 = ['Hound', 'Lance', 'Warden', 'Fang', 'Choir', 'Herald', 'Maw', 'Reaver', 'Widow', 'Saint', 'Jackal', 'Spur'];
export function eliteName(r: () => number) { return `${N1[Math.floor(r() * N1.length)]} ${N2[Math.floor(r() * N2.length)]}`; }
export type Mod = 'HARDENED' | 'HASTY' | 'BARRAGE' | 'SHIELDED' | 'VOLATILE' | 'MENDING';
export const MODS: Mod[] = ['HARDENED', 'HASTY', 'BARRAGE', 'SHIELDED', 'VOLATILE', 'MENDING'];
export const MOD_TEXT: Record<Mod, string> = { HARDENED: 'Hardened', HASTY: 'Hasty', BARRAGE: 'Missile Barrage', SHIELDED: 'Beam Shielded', VOLATILE: 'Volatile Reactor', MENDING: 'Self-Repairing' };
