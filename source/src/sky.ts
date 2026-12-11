// 0.19.0: a painted sky per operation (seen in low shots and at the screen's top edge on wide screens).
import * as THREE from 'three';
import type { Sky } from './stages';

function paint(draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function grad(g: CanvasRenderingContext2D, stops: [number, string][]) { const gr = g.createLinearGradient(0, 0, 0, 512); for (const [k, c] of stops) gr.addColorStop(k, c); g.fillStyle = gr; g.fillRect(0, 0, 1024, 512); }
function stars(g: CanvasRenderingContext2D, n: number, top = 380, a0 = 0.2) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(255,255,255,${a0 + Math.random() * 0.6})`; const s = Math.random() < 0.08 ? 2 : 1; g.fillRect(Math.random() * 1024, Math.random() * top, s, s); } }
function moon(g: CanvasRenderingContext2D, mx: number, my: number, r: number, halo: string, body = '#e8ecf6') {
  const h = g.createRadialGradient(mx, my, r * 0.6, mx, my, r * 3); h.addColorStop(0, halo); h.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = h; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = body; g.beginPath(); g.arc(mx, my, r, 0, 7); g.fill();
}

export function stageSky(kind: Sky): THREE.Texture | null {
  if (kind === 'night') return null;
  if (kind === 'polar') return paint(g => {
    grad(g, [[0, '#040a16'], [0.6, '#0c1a2e'], [1, '#1e3446']]); stars(g, 420);
    // aurora: green curtains with a violet-free cyan edge
    for (let k = 0; k < 3; k++) {
      const y0 = 90 + k * 50, amp = 30 + k * 10;
      for (let x = 0; x < 1024; x += 2) {
        const y = y0 + Math.sin(x * 0.008 + k * 2) * amp + Math.sin(x * 0.021 + k) * 12;
        const gr = g.createLinearGradient(0, y - 90, 0, y + 6); gr.addColorStop(0, 'rgba(60,255,170,0)'); gr.addColorStop(0.75, `rgba(80,255,180,${0.08 + 0.06 * Math.sin(x * 0.05 + k)})`); gr.addColorStop(1, 'rgba(160,255,230,0.22)');
        g.fillStyle = gr; g.fillRect(x, y - 90, 2, 96);
      }
    }
    moon(g, 820, 110, 36, 'rgba(200,230,255,.25)');
  });
  if (kind === 'jungle') return paint(g => {
    grad(g, [[0, '#060a08'], [0.55, '#0e1612'], [1, '#1a2620']]);
    moon(g, 700, 140, 40, 'rgba(160,200,180,.3)', '#a8bcb0');
    // low rain cloud
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(20,30,26,${0.4 + Math.random() * 0.4})`; g.beginPath(); g.ellipse(Math.random() * 1024, 60 + Math.random() * 300, 120 + Math.random() * 200, 20 + Math.random() * 30, 0, 0, 7); g.fill(); }
  });
  if (kind === 'city') return paint(g => {
    grad(g, [[0, '#0a0808'], [0.6, '#24140e'], [1, '#5a2a14']]); stars(g, 80, 200, 0.05);
    // smoke columns and the glow of fires below the horizon
    for (let i = 0; i < 9; i++) { const x = Math.random() * 1024; const gr = g.createLinearGradient(0, 120, 0, 512); gr.addColorStop(0, 'rgba(30,24,22,0)'); gr.addColorStop(1, 'rgba(30,24,22,.8)'); g.fillStyle = gr; g.beginPath(); g.moveTo(x - 20, 512); g.quadraticCurveTo(x + 40, 300, x + 120 + Math.random() * 80, 120); g.lineTo(x + 200, 140); g.quadraticCurveTo(x + 80, 320, x + 30, 512); g.fill(); }
    // the fallen colony's broken rim standing on the horizon
    g.fillStyle = '#120c0a'; g.beginPath(); g.moveTo(560, 512); g.lineTo(600, 330); g.lineTo(700, 300); g.lineTo(760, 340); g.lineTo(820, 512); g.fill();
    moon(g, 240, 100, 30, 'rgba(255,150,100,.25)', '#e0b8a0');
  });
  if (kind === 'colony') return paint(g => {
    // looking up inside the cylinder: the far land strips curve overhead, dotted with town lights, between dark window strips
    grad(g, [[0, '#0a0e1a'], [1, '#141c2a']]);
    for (let s = 0; s < 3; s++) {
      const y0 = 40 + s * 150, land = s % 2 === 0;
      g.fillStyle = land ? '#1a2418' : '#04060c'; g.fillRect(0, y0, 1024, 110);
      if (land) { for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,${200 + Math.random() * 40},140,${0.3 + Math.random() * 0.6})`; g.fillRect(Math.random() * 1024, y0 + Math.random() * 110, 2, 2); } }
      else stars(g, 60, 0, 0.3), (() => { for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`; g.fillRect(Math.random() * 1024, y0 + Math.random() * 110, 1, 1); } })();
    }
    // the axis: a thin bright line of the central spindle
    g.fillStyle = 'rgba(200,220,255,.35)'; g.fillRect(0, 252, 1024, 3);
  });
  // moon: black sky, hard stars, the Earth half lit
  return paint(g => {
    g.fillStyle = '#000000'; g.fillRect(0, 0, 1024, 512); stars(g, 900, 512, 0.35);
    const ex = 300, ey = 130, er = 58;
    const h = g.createRadialGradient(ex, ey, er, ex, ey, er * 1.4); h.addColorStop(0, 'rgba(120,170,255,.4)'); h.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = h; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#1a3a7a'; g.beginPath(); g.arc(ex, ey, er, 0, 7); g.fill();
    g.fillStyle = '#3a6a3a'; for (const [x, y, rx, ry] of [[-20, -10, 22, 14], [14, 18, 16, 10], [24, -24, 10, 8]]) { g.beginPath(); g.ellipse(ex + x, ey + y, rx, ry, 0.4, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(240,245,255,.6)'; for (let i = 0; i < 8; i++) { g.beginPath(); g.ellipse(ex + (Math.random() - 0.5) * 80, ey + (Math.random() - 0.5) * 80, 18, 4, Math.random(), 0, 7); g.fill(); }
    // the night half
    g.fillStyle = 'rgba(0,0,0,.82)'; g.beginPath(); g.arc(ex + er * 0.55, ey, er * 1.02, 0, 7); g.fill();
    g.globalCompositeOperation = 'destination-over'; g.globalCompositeOperation = 'source-over';
  });
}
