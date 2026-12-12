// 0.15.0: the long-term loop. The pilot's level, scrap, every part worth keeping and the special weapons
// found all carry over between sorties. Between sorties the hangar fits parts, tunes them with scrap and
// picks the special weapon that launches with the frame.
import type { Part, Slot, Stat, Grade } from './loot';
import { describe, GRADE_COL, GRADE_NAME } from './loot';
import type { Sub } from './arms';
import type { Game } from './game';
import { applyKit, type KitFit } from './render/kit';

export const SLOTS: Slot[] = ['RIFLE', 'MISSILES', 'SABER', 'ARMOUR', 'THRUSTERS'];
export const STASH_MAX = 40;
export const LEVEL_MAX = 30;
export const TUNE_MAX = 3;

export interface Kept extends Part { id: number; tune: number; isNew?: boolean }
export interface Profile {
  v: 1; level: number; xp: number; scrap: number; nextId: number; sorties: number;
  stash: Kept[]; fit: Record<Slot, number | null>; subs: Sub[]; startSub: Sub | null;
}
export function freshProfile(): Profile {
  return { v: 1, level: 1, xp: 0, scrap: 0, nextId: 1, sorties: 0, stash: [], fit: { RIFLE: null, MISSILES: null, SABER: null, ARMOUR: null, THRUSTERS: null }, subs: [], startSub: null };
}
/** Read a saved profile, filling in anything an older or damaged save lacks. */
export function loadProfile(raw: unknown): Profile {
  const p = freshProfile();
  if (!raw || typeof raw !== 'object') return p;
  const r = raw as Partial<Profile>;
  if (typeof r.level === 'number') p.level = Math.max(1, Math.min(LEVEL_MAX, Math.floor(r.level)));
  if (typeof r.xp === 'number') p.xp = Math.max(0, r.xp);
  if (typeof r.scrap === 'number') p.scrap = Math.max(0, Math.floor(r.scrap));
  if (typeof r.sorties === 'number') p.sorties = r.sorties;
  if (Array.isArray(r.stash)) p.stash = r.stash.filter(k => k && SLOTS.includes(k.slot) && k.stats && typeof k.id === 'number').slice(0, STASH_MAX).map(k => ({ ...k, tune: Math.max(0, Math.min(TUNE_MAX, k.tune | 0)) }));
  p.nextId = Math.max(typeof r.nextId === 'number' ? r.nextId : 1, ...p.stash.map(k => k.id + 1));
  if (r.fit) for (const s of SLOTS) { const id = r.fit[s]; p.fit[s] = p.stash.some(k => k.id === id && k.slot === s) ? id! : null; }
  if (Array.isArray(r.subs)) p.subs = r.subs.filter(s => ['rail', 'bits', 'harpoon', 'bazooka'].includes(s));
  p.startSub = r.startSub && p.subs.includes(r.startSub) ? r.startSub : null;
  return p;
}

// ------------------------------------------------------------------ parts: tuning, value, comparison
/** Each tune step adds 12% to every bonus on the part (an extra missile per volley stays whole). */
export function tuned(k: Kept): Part {
  const m = 1 + k.tune * 0.12, stats: Partial<Record<Stat, number>> = {};
  for (const [s, v] of Object.entries(k.stats)) stats[s as Stat] = s === 'misCount' ? (v as number) : Math.round((v as number) * m);
  return { slot: k.slot, grade: k.grade, name: k.name + (k.tune ? ` +${k.tune}` : ''), stats, power: k.power * m };
}
export const tuneCost = (k: Kept) => (k.tune + 1) * (6 + k.grade * 6);
export const scrapValue = (k: Kept | Part) => 2 + k.grade * 4 + ('tune' in k ? Math.floor(spentOn(k) / 2) : 0);
function spentOn(k: Kept) { let s = 0; for (let t = 0; t < k.tune; t++) s += (t + 1) * (6 + k.grade * 6); return s; }
export function fitted(pr: Profile, s: Slot): Kept | null { const id = pr.fit[s]; return id == null ? null : pr.stash.find(k => k.id === id) ?? null; }
export const isFitted = (pr: Profile, k: Kept) => pr.fit[k.slot] === k.id;
export function slotParts(pr: Profile, s: Slot): Kept[] { return pr.stash.filter(k => k.slot === s).sort((a, b) => tuned(b).power - tuned(a).power); }

/** Keep a part found in the field. Returns false when the stash is full and this is the weakest. */
export function keep(pr: Profile, part: Part): Kept | null {
  const k: Kept = { ...part, stats: { ...part.stats }, id: pr.nextId++, tune: 0, isNew: true };
  if (pr.stash.length >= STASH_MAX) {
    // full: the weakest spare part in the hangar goes for scrap to make room (never a fitted one)
    const spare = pr.stash.filter(o => !isFitted(pr, o)).sort((a, b) => tuned(a).power - tuned(b).power)[0];
    if (!spare || tuned(spare).power >= part.power) return null;
    pr.scrap += scrapValue(spare); pr.stash = pr.stash.filter(o => o !== spare);
  }
  pr.stash.push(k); return k;
}
export function scrapPart(pr: Profile, k: Kept) {
  if (isFitted(pr, k)) pr.fit[k.slot] = null;
  pr.stash = pr.stash.filter(o => o !== k); pr.scrap += scrapValue(k);
}

/** One line per stat that would change: the part against what is fitted now. */
export function compareHtml(next: Part | null, cur: Part | null): string {
  const keys = new Set<string>([...Object.keys(next?.stats ?? {}), ...Object.keys(cur?.stats ?? {})]);
  const rows: string[] = [];
  for (const s of keys) {
    const a = (cur?.stats as Record<string, number> | undefined)?.[s] ?? 0, b = (next?.stats as Record<string, number> | undefined)?.[s] ?? 0;
    const d = b - a; if (!d) continue;
    const txt = describe({ slot: 'RIFLE', grade: 0, name: '', power: 0, stats: { [s]: Math.abs(d) } })[0].slice(1);
    rows.push(`<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲ +' : '▼ −'}${txt}</span>`);
  }
  return rows.length ? rows.join('') : '<span class="same">NO CHANGE</span>';
}
export function partHtml(k: Kept | null, cur: Part | null, fittedNow: boolean): string {
  if (!k) return `<div class="pname none">STANDARD ISSUE</div><div class="pstats">No bonuses.</div>`;
  const t = tuned(k);
  return `<div class="pname" style="color:${GRADE_COL[k.grade]}">${t.name}</div><div class="pgrade">${GRADE_NAME[k.grade]} ${k.slot}${k.tune ? ` · TUNED ${'◆'.repeat(k.tune)}${'◇'.repeat(TUNE_MAX - k.tune)}` : ''}${fittedNow ? ' · <b>FITTED</b>' : ''}</div>`
    + `<div class="pstats">${describe(t).join('<br>')}</div>`
    + (fittedNow ? '' : `<div class="pcmp">AGAINST FITTED<br>${compareHtml(t, cur)}</div>`);
}

// ------------------------------------------------------------------ between the profile and a sortie
/** Put the pilot and the fitted parts into a fresh sortie. */
export function applyProfile(g: Game, pr: Profile) {
  const p = g.p;
  p.level = pr.level; p.xp = pr.xp;
  for (const s of SLOTS) { const k = fitted(pr, s); p.parts[s] = k ? tuned(k) : null; }
  p.recalc(); p.ap = p.maxAp; p.boost = p.boostCap; p.mag = p.magMax;
  g.scrap = pr.scrap;
  g.prof = pr;
  if (pr.startSub) g.arms.equip(pr.startSub);
  g.kit = kitFit(pr); applyKit(p.mech, g.kit);
}
/** 0.20.0: what the fitted parts put on the Kestrel's frame (grade, tune steps, name). */
export function kitFit(pr: Profile): KitFit {
  const f: KitFit = {};
  for (const s of SLOTS) { const k = fitted(pr, s); if (k) f[s] = { grade: k.grade, tune: k.tune, name: k.name }; }
  return f;
}
/** Copy a sortie's progress back into the profile (called on every pick-up, level-up and screen change). */
export function syncProfile(g: Game, pr: Profile) {
  pr.level = Math.min(LEVEL_MAX, g.p.level); pr.xp = g.p.xp; pr.scrap = g.scrap;
  for (const s of g.arms.found) if (!pr.subs.includes(s)) pr.subs.push(s);
}
export const xpNeed = (lv: number) => Math.round(70 * Math.pow(lv, 1.45));
export const gradeBonus: Record<string, number> = { S: 40, A: 30, B: 20, C: 12, D: 8 };
export type { Grade };
