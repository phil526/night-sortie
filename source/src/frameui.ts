// 0.20.0: the frame's ratings panel and the install moment in the hangar.
// FRAME STATUS shows five bars (firepower, missiles, saber, armour, mobility) built from the fitted parts and
// the pilot level. Hovering a spare part shows what it would change, green or red, on top of the bars.
// Fitting or tuning plays INSTALLING (crane, welding) then UPGRADE COMPLETE with the bars rising.
import type { Part, Slot } from './loot';
import { GRADE_COL, GRADE_NAME } from './loot';
import { type Profile, SLOTS, fitted, tuned } from './profile';

const RATE_NAME: Record<Slot, string> = { RIFLE: 'FIREPOWER', MISSILES: 'MISSILES', SABER: 'SABER', ARMOUR: 'ARMOUR', THRUSTERS: 'MOBILITY' };
/** 0..100 per slot: a base the pilot's level lifts, plus the part's power. */
/** 0.21.0: the class shown on the deck (FRAME STATUS header). */
let frameLabel = 'AV-7 KESTREL';
export function setFrameLabel(s: string) { frameLabel = s; }
export function ratings(pr: Profile, swap?: { slot: Slot; part: Part | null }): number[] {
  return SLOTS.map(s => {
    const k = fitted(pr, s), p = swap && swap.slot === s ? swap.part : k ? tuned(k) : null;
    const base = 18 + Math.min(12, (pr.level - 1) * 0.5);
    return Math.round(Math.min(100, base + (p ? Math.min(70, p.power * 0.55) : 0)));
  });
}
export const frameScore = (r: number[]) => Math.round(r.reduce((a, b) => a + b, 0) * 2);

/** FRAME STATUS: the bars, with a preview of another part in one slot when given. */
export function frameHtml(pr: Profile, focus?: Slot | null, preview?: Part | null): string {
  const now = ratings(pr), nxt = preview !== undefined && focus ? ratings(pr, { slot: focus, part: preview }) : now;
  const rows = SLOTS.map((s, i) => {
    const a = now[i], b = nxt[i], lo = Math.min(a, b), d = b - a;
    const k = fitted(pr, s), col = k ? GRADE_COL[k.grade] : '#8a96a0';
    return `<div class="frow${focus === s ? ' on' : ''}"><span class="fn">${RATE_NAME[s]}</span><span class="fbar"><i class="fb" style="width:${lo}%;--c:${col}"></i>${d > 0 ? `<i class="fup" style="left:${lo}%;width:${d}%"></i>` : d < 0 ? `<i class="fdn" style="left:${lo}%;width:${-d}%"></i>` : ''}<u></u></span><b class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${b}${d ? `<small>${d > 0 ? '+' : ''}${d}</small>` : ''}</b></div>`;
  }).join('');
  const sc = frameScore(now), sn = frameScore(nxt);
  return `<div class="frame"><div class="fhead"><span>FRAME STATUS</span><em>${frameLabel}</em></div>${rows}<div class="fscore">FRAME RATING <b>${sn}</b>${sn !== sc ? `<small class="${sn > sc ? 'up' : 'down'}">${sn > sc ? '▲' : '▼'} ${Math.abs(sn - sc)}</small>` : ''}</div></div>`;
}

// ------------------------------------------------------------------ the install moment
export interface InstallOpts {
  slot: Slot; name: string; grade: number; verb: 'INSTALLING' | 'TUNING';
  before: number[]; after: number[];
  /** called at the weld flash: put the new kit on the frame */
  onKit: () => void; onDone: () => void;
  sound: (k: 'clank' | 'weld' | 'done') => void;
}
let el: HTMLDivElement | null = null, run: { t: number; o: InstallOpts; kit: boolean; done: boolean; stage: number } | null = null;
export const installing = () => !!run;
export function startInstall(o: InstallOpts) {
  if (!el) { el = document.createElement('div'); el.id = 'install'; document.body.appendChild(el); }
  const col = GRADE_COL[o.grade];
  const bars = SLOTS.map((s, i) => `<div class="irow" data-i="${i}"><span>${RATE_NAME[s]}</span><span class="ibar"><i class="ib" style="width:${o.before[i]}%"></i><i class="ig" style="left:${o.before[i]}%;width:0"></i></span><b>${o.before[i]}</b></div>`).join('');
  el.innerHTML = `<div class="ibox" style="--c:${col}"><div class="itop"><span class="iblink">●</span> ${o.verb} · ${o.slot}</div><div class="iname">${o.name}</div><div class="igrade">${GRADE_NAME[o.grade]} GRADE</div>`
    + `<div class="iprog"><i></i></div><div class="isteps"><span>CLAMP</span><span>WELD</span><span>SYNC</span><span>TEST</span></div>`
    + `<div class="istats">${bars}</div><div class="istamp">UPGRADE COMPLETE</div><div class="iskip">A · CONTINUE</div></div>`;
  el.className = 'on';
  run = { t: 0, o, kit: false, done: false, stage: -1 };
  o.sound('clank');
}
/** Returns true while the install runs (the menu is hidden). Confirm skips ahead. */
export function updateInstall(dt: number, confirm: boolean): boolean {
  if (!run || !el) return false;
  const r = run, o = r.o; r.t += dt;
  if (confirm && r.t > 0.3) { if (r.t < 2.2) r.t = 2.2; else r.t = 9; }
  const prog = Math.min(1, r.t / 2.0);
  (el.querySelector('.iprog i') as HTMLElement).style.width = `${Math.round(prog * 100)}%`;
  const st = Math.min(3, Math.floor(prog * 4));
  if (st !== r.stage) { r.stage = st; el.querySelectorAll('.isteps span').forEach((s, i) => s.classList.toggle('on', i <= st)); if (st === 1) o.sound('weld'); }
  if (!r.kit && r.t > 1.2) { r.kit = true; o.onKit(); }
  if (!r.done && r.t > 2.0) {
    r.done = true; el.classList.add('done'); o.sound('done');
    el.querySelectorAll('.irow').forEach((row, i) => {
      const a = o.before[i], b = o.after[i], d = b - a;
      const g = row.querySelector('.ig') as HTMLElement, n = row.querySelector('b') as HTMLElement;
      if (d > 0) { g.style.width = `${d}%`; n.innerHTML = `${b}<small>+${d}</small>`; row.classList.add('up'); }
      else if (d < 0) { (row.querySelector('.ib') as HTMLElement).style.width = `${b}%`; n.innerHTML = `${b}<small>${d}</small>`; row.classList.add('down'); }
    });
  }
  if (r.t > 4.4) { el.className = ''; el.innerHTML = ''; run = null; o.onDone(); return false; }
  return true;
}
