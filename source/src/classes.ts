// 0.21.0: three frame classes. Each is its own model (tools/blender/make_mechs.py) with its own
// weapons and handling. The Kestrel is the all-rounder the game was built around; the others are scaled from it.
export type ClassId = 'kestrel' | 'bastion' | 'swift';
export interface ClassDef {
  id: ClassId; name: string; code: string; role: string; blurb: string;
  /** Armour multiplier and damage taken. */
  ap: number; taken: number;
  /** Handling: walk speed, boost top speed, boost tank, boost regen, dodges in a row. */
  walk: number; boostTop: number; boostCap: number; regen: number; dodges: number;
  gun: { name: string; dmg: number; rate: number; mag: number; speed: number; spread: number; splash: number; len: number; w: number; col: number; pitch: number };
  mis: { name: string; count: number; dmg: number; cd: number };
  sab: { name: string; dmg: number; reach: number; cd: number; col: number; core: number; smear: number; hit: number };
  /** Bars for the hangar card, 1..5. */
  bars: { armour: number; speed: number; fire: number; melee: number };
}
export const CLASSES: Record<ClassId, ClassDef> = {
  kestrel: {
    id: 'kestrel', name: 'KESTREL', code: 'AV-7', role: 'ALL-ROUNDER',
    blurb: 'The Halcyon\'s line frame. Beam rifle, homing missiles and beam saber in balance; two dodges in a row.',
    ap: 1, taken: 1, walk: 1, boostTop: 1, boostCap: 1, regen: 1, dodges: 2,
    gun: { name: 'BEAM RIFLE', dmg: 1, rate: 1, mag: 1, speed: 1, spread: 1, splash: 0, len: 3.6, w: 0.5, col: 0xffb050, pitch: 1 },
    mis: { name: 'HOMING MISSILES', count: 0, dmg: 1, cd: 1 }, sab: { name: 'BEAM SABER', dmg: 1, reach: 1, cd: 1, col: 0x5ce0ff, core: 0xf4fdff, smear: 0x2a90d0, hit: 0x9ff0ff },
    bars: { armour: 3, speed: 3, fire: 3, melee: 3 },
  },
  bastion: {
    id: 'bastion', name: 'BASTION', code: 'AH-4', role: 'HEAVY',
    blurb: 'Siege frame. Thick plate, a heavy cannon whose shells burst, dumb-fire rocket pods and a heat axe that slams the ground. Slow, one dodge.',
    ap: 1.55, taken: 0.85, walk: 0.82, boostTop: 0.85, boostCap: 1.3, regen: 0.85, dodges: 1,
    gun: { name: 'HEAVY CANNON', dmg: 2.6, rate: 0.38, mag: 0.4, speed: 0.85, spread: 0.6, splash: 3.2, len: 4.4, w: 0.95, col: 0xff9a40, pitch: 0.62 },
    mis: { name: 'ROCKET PODS', count: 3, dmg: 1.1, cd: 1.15 }, sab: { name: 'HEAT AXE', dmg: 1.4, reach: 0.8, cd: 1.25, col: 0xff7a2a, core: 0xffcf80, smear: 0xc03a10, hit: 0xffa050 },
    bars: { armour: 5, speed: 1, fire: 5, melee: 3 },
  },
  swift: {
    id: 'swift', name: 'SWIFT', code: 'AL-9', role: 'LIGHT',
    blurb: 'Raider frame. Light plate, fast jets, a needle carbine firing from twin barrels, a swarm of micro-missiles and two phase blades. Three dodges in a row.',
    ap: 0.72, taken: 1, walk: 1.2, boostTop: 1.22, boostCap: 1.15, regen: 1.35, dodges: 3,
    gun: { name: 'NEEDLE CARBINE', dmg: 0.55, rate: 1.9, mag: 1.3, speed: 1.1, spread: 2.2, splash: 0, len: 2.8, w: 0.36, col: 0x60f0d0, pitch: 1.3 },
    mis: { name: 'MICRO SWARM', count: 1, dmg: 0.5, cd: 0.85 }, sab: { name: 'TWIN PHASE BLADES', dmg: 1.3, reach: 1.45, cd: 0.7, col: 0xff5ad8, core: 0xfff0fc, smear: 0x9a30d0, hit: 0xff9ae8 },
    bars: { armour: 1, speed: 5, fire: 2, melee: 5 },
  },
};
export const CLASS_IDS: ClassId[] = ['kestrel', 'bastion', 'swift'];
export const classOf = (id: unknown): ClassDef => CLASSES[(CLASS_IDS as unknown[]).includes(id) ? (id as ClassId) : 'kestrel'];
const bar = (n: number) => '■'.repeat(n) + '□'.repeat(5 - n);
/** The hangar card for a class. */
export function classHtml(c: ClassDef): string {
  const b = c.bars;
  return `<div class="pname">${c.code} ${c.name}</div><div class="pgrade">${c.role} FRAME</div><div class="pgrade">${c.gun.name} · ${c.mis.name} · ${c.sab.name}</div><div class="pstats">${c.blurb}<br><span class="cbar">ARMOUR ${bar(b.armour)}</span><br><span class="cbar">SPEED&nbsp; ${bar(b.speed)}</span><br><span class="cbar">GUNS&nbsp;&nbsp; ${bar(b.fire)}</span><br><span class="cbar">SABER&nbsp; ${bar(b.melee)}</span></div>`;
}
