// 0.21.2: who voices what. One ElevenLabs voice per speaker; the Black Box squads and the Sable intercepts
// are split by the call sign at the start of the line. Shared by the game (to find a line's take) and by
// tools/voice (to know which voice records it), so the two always agree.
import type { Who } from './game';

export type VoiceName = 'mira' | 'okafor' | 'dex' | 'sq_lead' | 'sq_f' | 'sq_m' | 'sable_a' | 'sable_b' | 'kroll' | 'osk' | 'telle' | 'dray' | 'vance';
const BOSS: Record<string, VoiceName> = { 'VASHTI KROLL': 'kroll', 'IVO OSK': 'osk', 'SELA TELLE': 'telle', 'AUGUST DRAY': 'dray', 'LIO VANCE': 'vance' };

/** The call sign at the head of a Black Box or intercept line ("RAVEN 2: ...", "Patrol Four to Outpost: ..."). */
export function callSign(text: string): string { const m = /^([A-Za-z0-9 ]{2,32}):\s/.exec(text); return m ? m[1] : ''; }
/** What is actually spoken (Black Box call signs are shown on screen, not read out). */
export function spoken(who: Who, text: string): string { return who === 'box' ? text.replace(/^([A-Z0-9 ]{2,32}):\s*/, '') : text; }

export function voiceOf(who: Who, text: string, bossName: string): VoiceName {
  if (who === 'kroll') return BOSS[bossName] ?? 'kroll';
  if (who === 'box') { const c = callSign(text).toUpperCase(); if (/LEAD$/.test(c) || c === '') return 'sq_lead'; const n = parseInt(c.replace(/\D/g, '') || '1', 10); return n % 2 === 0 ? 'sq_f' : 'sq_m'; }
  if (who === 'sable') { const c = callSign(text); let h = 0; for (const ch of c) h = (h * 31 + ch.charCodeAt(0)) | 0; return (h & 1) ? 'sable_b' : 'sable_a'; }
  if (who === 'okafor' || who === 'mira' || who === 'dex') return who;
  return 'okafor';
}
/** The key a take is filed under: the voice and the exact words. */
export function voiceKey(v: VoiceName, text: string): string {
  let h = 0x811c9dc5; const s = v + '|' + text.trim();
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return v + '_' + h.toString(36);
}
