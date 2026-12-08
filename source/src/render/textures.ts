// Textures drawn once in code: the cel ramp, soft glows, smoke puffs, gold stars and the painted ground detail.
import * as THREE from 'three';

let maxAniso = 4;
export function setAniso(n: number) { maxAniso = n; }
const cache = new Map<string, THREE.Texture>();
function canvasTex(key: string, size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, repeat = false, srgb = false): THREE.Texture {
  let t = cache.get(key);
  if (t) return t;
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; }
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}
const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

/** Three flat tones: the late-80s cel ramp (shadow, body, a thin highlight). */
let rampTex: THREE.Texture | null = null;
export function ramp(): THREE.Texture {
  if (rampTex) return rampTex;
  const d = new Uint8Array([118, 118, 118, 255, 118, 118, 118, 255, 215, 215, 215, 255, 255, 255, 255, 255]);
  rampTex = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  rampTex.minFilter = rampTex.magFilter = THREE.NearestFilter; rampTex.needsUpdate = true;
  return rampTex;
}

/** Soft round glow (additive). */
export const glow = () => canvasTex('glow', 128, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.22, 'rgba(255,255,255,0.7)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
});

/** A cel-painted smoke puff: a flat disc with a lighter top-left lobe and a soft rim (anime smoke). */
export const puff = () => canvasTex('puff', 128, (g, s) => {
  const r = rnd(9);
  g.clearRect(0, 0, s, s);
  const blobs: [number, number, number][] = [];
  for (let i = 0; i < 7; i++) { const a = r() * Math.PI * 2, d = r() * s * 0.16; blobs.push([s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, s * (0.2 + r() * 0.1)]); }
  // body (mid tone)
  g.fillStyle = 'rgba(200,200,200,1)';
  for (const [x, y, rr] of blobs) { g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); }
  // lit lobe up-left (light tone), clipped to the body
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(255,255,255,1)';
  for (const [x, y, rr] of blobs) { g.beginPath(); g.arc(x - rr * 0.28, y - rr * 0.3, rr * 0.78, 0, 7); g.fill(); }
  // shadow lobe down-right
  g.fillStyle = 'rgba(140,140,150,1)';
  for (const [x, y, rr] of blobs) { g.beginPath(); g.arc(x + rr * 0.5, y + rr * 0.55, rr * 0.5, 0, 7); g.fill(); }
  g.globalCompositeOperation = 'destination-in';
  const gr = g.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s * 0.5);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
});

/** A four-point star, for the small gold hit stars. */
export const star = () => canvasTex('star', 64, (g) => {
  g.translate(32, 32);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30); gr.addColorStop(0, '#fff'); gr.addColorStop(0.3, '#fff3b0'); gr.addColorStop(1, 'rgba(255,200,60,0)');
  g.fillStyle = gr; g.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, r = i % 2 ? 6 : 30; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath(); g.fill();
});

/** Soft dark blob (scorch marks, shadows). */
export const blob = () => canvasTex('blob', 64, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
});

/** A thin ring (shock waves, lock rings, shells' landing marks). */
export const ring = () => canvasTex('ring', 128, (g, s) => {
  g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 6, 0, 7); g.stroke();
  g.lineWidth = 2; g.globalAlpha = 0.5; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 16, 0, 7); g.stroke();
});

/** Painted sand: wind ripples in soft brush strokes, tiled. */
export const sandTex = () => canvasTex('sand', 512, (g, s) => {
  const r = rnd(31);
  g.fillStyle = '#b8b8b8'; g.fillRect(0, 0, s, s);
  // broad mottling
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '60,60,70'},${0.03 + r() * 0.05})`; const x = r() * s, y = r() * s, rr = 30 + r() * 90; for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) { g.beginPath(); g.ellipse(x + ox, y + oy, rr * 1.6, rr, 0.3, 0, 7); g.fill(); } }
  // ripples: wavy dark/light line pairs running roughly across
  for (let k = 0; k < 46; k++) {
    const y0 = (k / 46) * s + r() * 6, amp = 3 + r() * 5, ph = r() * 7, len = s * (0.3 + r() * 0.6), x0 = r() * s;
    for (const [col, dy, w] of [['rgba(40,40,60,0.28)', 2.5, 2.2], ['rgba(255,255,255,0.22)', -1, 1.6]] as const) {
      g.strokeStyle = col; g.lineWidth = w; g.beginPath();
      for (let x = 0; x <= len; x += 6) { const xx = x0 + x, yy = y0 + dy + Math.sin(xx * 0.03 + ph) * amp + Math.sin(xx * 0.011 + k) * 6; if (x === 0) g.moveTo(xx, yy); else g.lineTo(xx, yy); }
      g.stroke();
      g.save(); g.translate(-s, 0); g.stroke(); g.restore();
    }
  }
  // pebbles
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(40,36,48,${0.25 + r() * 0.3})`; g.fillRect(r() * s, r() * s, 1 + r() * 2.5, 1 + r() * 2); }
}, true);

/** Painted salt flat: polygon cracks with lighter plates. */
export const saltTex = () => canvasTex('salt', 512, (g, s) => {
  const r = rnd(77);
  g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, s, s);
  // jittered grid of plate centres -> draw plates as irregular polygons, then dark crack lines
  const n = 9, pts: [number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) pts.push([(i + 0.2 + r() * 0.6) * s / n, (j + 0.2 + r() * 0.6) * s / n]);
  const plateAt = (x: number, y: number) => { let b = 0, bd = 1e9, b2 = 1e9; for (let k = 0; k < pts.length; k++) { for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) { const dx = pts[k][0] + ox - x, dy = pts[k][1] + oy - y, d = dx * dx + dy * dy; if (d < bd) { b2 = bd; bd = d; b = k; } else if (d < b2) b2 = d; } } return [b, Math.sqrt(b2) - Math.sqrt(bd)]; };
  const img = g.getImageData(0, 0, s, s), D = img.data;
  const shade = pts.map(() => 0.86 + r() * 0.2);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const [k, e] = plateAt(x, y); const i = (y * s + x) * 4;
    let v = 196 * shade[k];
    if (e < 2.2) v = 70 + e * 20; else if (e < 5) v *= 0.9 + (e - 2.2) * 0.035; // dark crack + a soft lip
    D[i] = D[i + 1] = v; D[i + 2] = v * 1.04; D[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.08})`; g.fillRect(r() * s, r() * s, 2 + r() * 6, 1 + r() * 2); }
}, true);

/** Rock strata for mesas and cliffs: horizontal painted bands. */
export const rockTex = () => canvasTex('rock', 256, (g, s) => {
  const r = rnd(5);
  g.fillStyle = '#bbb'; g.fillRect(0, 0, s, s);
  let y = 0;
  while (y < s) { const h = 6 + r() * 22; g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '40,30,40'},${0.06 + r() * 0.14})`; g.fillRect(0, y, s, h); g.fillStyle = 'rgba(30,20,30,0.35)'; g.fillRect(0, y + h - 1.5, s, 1.5); y += h; }
  for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(30,20,30,0.3)'; g.lineWidth = 1.2; g.beginPath(); const x = r() * s; g.moveTo(x, 0); g.lineTo(x + (r() - 0.5) * 30, s); g.stroke(); }
}, true);

let tSoft: THREE.CanvasTexture | null = null;
/** A soft, lumpy smoke puff (lit a little from the upper left, like moonlit smoke). */
export function softPuff() {
  if (tSoft) return tSoft;
  const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d')!;
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 22; i++) {
    const a = r() * 6.28, d = r() * 26, x = n / 2 + Math.cos(a) * d, y = n / 2 + Math.sin(a) * d, rad = 18 + r() * 22;
    const gr = g.createRadialGradient(x - rad * 0.25, y - rad * 0.25, 0, x, y, rad);
    const l = 225 + Math.floor(r() * 30);
    gr.addColorStop(0, `rgba(${l},${l},${l},0.34)`); gr.addColorStop(0.6, `rgba(${l - 40},${l - 38},${l - 30},0.16)`); gr.addColorStop(1, 'rgba(160,160,170,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.29); g.fill();
  }
  // fade the edge so no square shows
  const im = g.getImageData(0, 0, n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const d = Math.hypot(x - n / 2, y - n / 2) / (n / 2); const k = Math.max(0, Math.min(1, (1 - d) * 2.2)); im.data[(y * n + x) * 4 + 3] *= k; }
  g.putImageData(im, 0, 0);
  tSoft = new THREE.CanvasTexture(c); tSoft.colorSpace = THREE.NoColorSpace;
  return tSoft;
}
