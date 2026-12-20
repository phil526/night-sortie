// Remappable controls: which keys / mouse buttons and which pad buttons do each action.
// Saved with the game; the Controls screen (main.ts) edits them, Input reads them every frame.

export const BIND_ACTS = ['up', 'down', 'left', 'right', 'fire', 'boost', 'hop', 'missile', 'saber', 'special', 'repair', 'reload', 'strike', 'map', 'cam', 'aimUp', 'aimDown', 'aimLeft', 'aimRight'] as const;
export type BindAct = typeof BIND_ACTS[number];
/** Actions a pad can remap (the sticks and the D-pad move and aim, MENU pauses). */
export const PAD_ACTS: BindAct[] = ['fire', 'boost', 'hop', 'missile', 'saber', 'special', 'repair', 'reload', 'strike', 'map', 'cam'];

export const ACT_LABEL: Record<BindAct, string> = {
  up: 'MOVE UP', down: 'MOVE DOWN', left: 'MOVE LEFT', right: 'MOVE RIGHT', fire: 'FIRE RIFLE', boost: 'BOOST / DODGE', hop: 'JET HOP', missile: 'MISSILES',
  saber: 'BEAM SABER', special: 'SPECIAL WEAPON', repair: 'REPAIR', reload: 'RELOAD', strike: 'FIRE SUPPORT', map: 'MAP', cam: 'CAMERA VIEW', aimUp: 'AIM UP', aimDown: 'AIM DOWN', aimLeft: 'AIM LEFT', aimRight: 'AIM RIGHT',
};

export type KeyBinds = Record<BindAct, string[]>;
export type PadBinds = Partial<Record<BindAct, number[]>>;

export const defaultKeys = (): KeyBinds => ({
  up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
  fire: ['Mouse0', 'KeyJ'], boost: ['ShiftLeft', 'ShiftRight'], hop: ['Space'], missile: ['Mouse2', 'KeyQ'], saber: ['KeyE', 'KeyF'], special: ['KeyV', 'Mouse1'],
  repair: ['KeyC', 'KeyH'], reload: ['KeyR'], strike: ['KeyG', 'KeyX'], map: ['Tab', 'KeyM'], cam: ['KeyT'],
  aimUp: ['ArrowUp'], aimDown: ['ArrowDown'], aimLeft: ['ArrowLeft'], aimRight: ['ArrowRight'],
});
export const defaultPad = (): PadBinds => ({ fire: [7], boost: [1], hop: [0], missile: [6], saber: [5], special: [4], repair: [3], reload: [2], strike: [11], map: [8], cam: [10] });

/** Fill in anything missing from an older save (new actions get their defaults). */
export function mergeBinds(k: Partial<KeyBinds> | undefined, p: PadBinds | undefined): { keys: KeyBinds; pad: PadBinds } {
  const keys = defaultKeys(), pad = defaultPad();
  if (k) for (const a of BIND_ACTS) if (Array.isArray(k[a])) keys[a] = k[a]!.slice(0, 2);
  // Move only saved copies of the complete old factory pad.
  const former: PadBinds = { fire: [7], boost: [0], hop: [1], missile: [6], saber: [2], special: [4], repair: [3], reload: [5], strike: [11], map: [8], cam: [10] };
  if (p && PAD_ACTS.every(a => JSON.stringify(p?.[a]) === JSON.stringify(former[a]))) p = undefined;
  if (p) for (const a of PAD_ACTS) if (Array.isArray(p[a])) pad[a] = p[a]!.slice(0, 2);
  // 0.12: LB moved from boost to the new special weapon; free it on saves that still have the old boost default
  if (p && !Array.isArray(p.special)) { const b = pad.boost ?? []; if (b.includes(4)) pad.boost = b.filter(x => x !== 4); if (!pad.boost!.length) pad.boost = [0]; for (const a of PAD_ACTS) if (a !== 'special' && pad[a]?.includes(4)) pad.special = []; }
  if (k && !Array.isArray(k.special)) for (const a of BIND_ACTS) if (a !== 'special' && keys[a].some(c => c === 'KeyV' || c === 'Mouse1')) keys.special = keys.special.filter(c => !keys[a].includes(c));
  return { keys, pad };
}

/** Never let these be taken: pause and menu keys. */
export const RESERVED_KEYS = new Set(['Escape', 'KeyP', 'Enter']);
export const RESERVED_PAD = new Set([9, 12, 13, 14, 15]);

const PAD_NAME = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'MENU', 'L3', 'R3', 'D-UP', 'D-DOWN', 'D-LEFT', 'D-RIGHT', 'HOME'];
export const padName = (i: number) => PAD_NAME[i] ?? 'B' + i;
export function keyName(c: string) {
  if (c === 'Mouse0') return 'LEFT CLICK'; if (c === 'Mouse1') return 'MIDDLE CLICK'; if (c === 'Mouse2') return 'RIGHT CLICK';
  if (c.startsWith('Key')) return c.slice(3); if (c.startsWith('Digit')) return c.slice(5); if (c.startsWith('Numpad')) return 'NUM ' + c.slice(6);
  const m: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'L-SHIFT', ShiftRight: 'R-SHIFT', ControlLeft: 'L-CTRL', ControlRight: 'R-CTRL', AltLeft: 'L-ALT', AltRight: 'R-ALT', Space: 'SPACE', Tab: 'TAB', Backspace: 'BACKSPACE', CapsLock: 'CAPS', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\' };
  return (m[c] ?? c).toUpperCase();
}
export const keysText = (b: string[]) => (b.length ? b.map(keyName).join(' / ') : '—');
export const padText = (b: number[] | undefined) => (b && b.length ? b.map(padName).join(' / ') : '—');
