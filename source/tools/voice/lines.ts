// Gathers every line the game can say on the radio (story lines from every stage, code literals, the opening
// film, battle chatter) and writes tools/voice/lines.json: { voice, key, text, who } per unique take.
// Run: npx tsx tools/voice/lines.ts
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { STAGES } from '../../src/stages';
import { allChatter } from '../../src/chatter';
import { voiceOf, voiceKey, spoken } from '../../src/voicecast';
type Who = 'okafor' | 'mira' | 'kroll' | 'box' | 'sable' | 'dex';
const out = new Map<string, { voice: string; key: string; text: string; who: Who; stage: string }>();
const add = (who: Who, text: string, boss = 'VASHTI KROLL', stage = '') => {
  if (!text || /\$\{/.test(text)) return;
  const v = voiceOf(who as any, text, boss), sp = spoken(who as any, text), k = voiceKey(v, sp);
  if (!out.has(k)) out.set(k, { voice: v, key: k, text: sp, who, stage });
};
for (const S of STAGES) {
  const B = S.boss.name, id = S.id, L = (ls: [string, string][] | undefined) => { for (const [w, t] of ls ?? []) add(w as Who, t, B, id); };
  const T = S.txt;
  L(T.intro as any); L(T.r2 as any); L(T.cloud as any);
  for (const t of [T.r3, ...T.outpost, ...T.barrier[1], ...T.uplink, T.escort[2] ? '' : '', ...T.lost, T.halcyon, ...T.okaforDown]) add('okafor', t as string, B, id);
  for (const t of (T.escort[2] as unknown as string[]) ?? []) add('okafor', t, B, id);
  add('mira', T.escort[1] as string, B, id);
  for (const t of S.storm?.lines ?? []) add('okafor', t, B, id);
  const bo = S.boss; for (const t of [...bo.intro, bo.down, bo.wake[2], bo.shield, bo.alarm, bo.duel]) add('kroll', t, B, id);
  for (const b of S.boxes) { L(b.lines as any); L(b.after as any); }
  for (const c of S.chatter) L(c.lines as any);
  for (const v of Object.values(S.ledge ?? {})) L(v as any);
}
// code literals: radio('who', ['...', '...'])
const re = /radio\('(okafor|mira|kroll|box|sable|dex)',\s*\[((?:\s*'(?:[^'\\]|\\.)*'\s*,?)+)\]/g;
for (const f of readdirSync('src').filter(f => f.endsWith('.ts'))) {
  const s = readFileSync('src/' + f, 'utf8');
  for (const m of s.matchAll(re)) for (const q of m[2].matchAll(/'((?:[^'\\]|\\.)*)'/g)) add(m[1] as Who, q[1].replace(/\\'/g, "'"));
  for (const m of s.matchAll(/this\.sub\('\w+', '(MIRA|CHIEF OKAFOR)', '((?:[^'\\]|\\.)*)'\)/g)) add(m[1] === 'MIRA' ? 'mira' : 'okafor', m[2].replace(/\\'/g, "'"));
}
for (const [w, t] of allChatter()) add(w as Who, t);
const list = [...out.values()];
writeFileSync('tools/voice/lines.json', JSON.stringify(list, null, 1));
const by: Record<string, [number, number]> = {}; for (const l of list) { by[l.voice] ??= [0, 0]; by[l.voice][0]++; by[l.voice][1] += l.text.length; }
console.log(list.length, 'lines', list.reduce((a, l) => a + l.text.length, 0), 'chars'); console.log(by);
