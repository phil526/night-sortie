// 0.19.0: the enemy commander's radio portrait for each operation. Kroll keeps her painted portrait; the
// other commanders use their own portraits when the art is in, otherwise a painted intercept card.
import { ST } from './stages';
const ART: Record<string, string> = {};
const mods = import.meta.glob('../art/ui/boss_*.jpg', { eager: true, import: 'default' }) as Record<string, string>;
for (const [k, v] of Object.entries(mods)) ART[k.replace(/^.*boss_(\w+)\.jpg$/, '$1')] = v;
const cards: Record<string, string> = {};
export function bossFace(kroll: string): string {
  if (ST.boss.name === 'VASHTI KROLL') return kroll;
  if (ART[ST.id]) return ART[ST.id];
  if (cards[ST.id]) return cards[ST.id];
  const c = document.createElement('canvas'); c.width = 88; c.height = 100; const x = c.getContext('2d')!;
  x.fillStyle = '#140608'; x.fillRect(0, 0, 88, 100);
  x.strokeStyle = '#ff3a40'; x.lineWidth = 3; x.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; const px = 44 + Math.cos(a) * 26, py = 44 + Math.sin(a) * 26; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.closePath(); x.stroke();
  x.fillStyle = '#ff3a40'; x.font = 'bold 22px monospace'; x.textAlign = 'center'; x.fillText(ST.boss.name.split(' ').map(w => w[0]).join(''), 44, 52);
  x.font = 'bold 9px monospace'; x.fillText(ST.boss.short, 44, 90);
  return (cards[ST.id] = c.toDataURL());
}
