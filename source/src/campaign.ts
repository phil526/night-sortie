// 0.26.0: the campaign chart. Six destinations on a painted map (ChatGPT art); when an
// operation is cleared the Kestrel token flies along the route to the next destination,
// which unlocks. The chart is also where the hangar picks an operation.
import mapImg from '../art/ui/campaign_map.jpg';
import tokenImg from '../art/ui/campaign_token.png';
import { STAGES } from './stages';
import type { MenuInput } from './input';
import { audio } from './audio/audio';

// where each destination sits on the painting (0..1 of its width / height)
export const NODES: [number, number][] = [
  [0.14, 0.60], [0.29, 0.34], [0.44, 0.79], [0.70, 0.58], [0.68, 0.17], [0.89, 0.18],
];
// bend of the route leg that leaves each node (perpendicular push, 0..1 of the leg)
const BEND = [-0.22, 0.26, 0.2, -0.45, 0.2];

export interface MapRec { clears: number; best: number; grade: string }
export interface MapOpen {
  sel: number;                         // destination picked at the start
  from?: number; to?: number;          // fly the token from -> to first
  rec: (i: number) => MapRec | null;   // record of an operation
  open: (i: number) => boolean;        // unlocked?
  confirmLabel: string;                // 'TO THE HANGAR' / 'SET COURSE'
  onPick: (i: number) => void;
  onBack: () => void;
  backLabel: string;
  fmt: (s: number) => string;
}

const $ = (id: string) => document.getElementById(id)!;
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

export class CampaignMap {
  el: HTMLDivElement;
  private cv: HTMLCanvasElement;
  private cx: CanvasRenderingContext2D;
  private card: HTMLDivElement;
  private img = new Image();
  private tok = new Image();
  private o: MapOpen | null = null;
  private sel = 0;
  private at = 0;               // where the token stands
  private fly = -1;             // 0..1 while travelling
  private flyFrom = 0; private flyTo = 0;
  private arrive = -1;          // arrival flash timer
  private t = 0;
  private trail: { x: number; y: number; a: number }[] = [];
  private view = { s: 1, ox: 0, oy: 0 };
  private zoom = 1; private focus = [0.5, 0.5];
  isOpen = false;

  constructor() {
    this.el = document.createElement('div'); this.el.id = 'campaign';
    this.el.innerHTML = `<canvas></canvas><div class="chead"><b>CAMPAIGN CHART</b><i>CV-03 HALCYON · ROUTE OF THE KESTREL</i></div><div class="ccard"></div><div class="chint"></div>`;
    document.body.appendChild(this.el);
    this.cv = this.el.querySelector('canvas')!; this.cx = this.cv.getContext('2d')!;
    this.card = this.el.querySelector('.ccard') as HTMLDivElement;
    this.img.src = mapImg; this.tok.src = tokenImg;
    this.cv.addEventListener('pointerdown', e => this.tap(e));
    this.cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') this.hover(e); });
    window.addEventListener('resize', () => this.isOpen && this.size());
  }

  show(o: MapOpen) {
    this.o = o; this.isOpen = true; this.sel = o.sel; this.t = 0; this.trail = [];
    this.el.classList.add('on');
    if (o.from != null && o.to != null && o.to !== o.from) {
      this.at = o.from; this.flyFrom = o.from; this.flyTo = o.to; this.fly = 0; this.arrive = -1;
      this.sel = o.to; this.zoom = 1; this.focus = [...NODES[o.from]];
    } else { this.at = o.sel; this.fly = -1; this.arrive = -1; this.zoom = 1; this.focus = [0.515, 0.5]; }
    this.size(); this.paintCard();
  }
  hide() { this.isOpen = false; this.o = null; this.el.classList.remove('on'); }
  get busy() { return this.fly >= 0; }

  private size() {
    const d = Math.min(2, window.devicePixelRatio || 1);
    this.cv.width = Math.round(window.innerWidth * d); this.cv.height = Math.round(window.innerHeight * d);
    this.el.classList.toggle('tall', window.innerWidth / window.innerHeight < 1.15);
  }

  // ---------------------------------------------------------------- input
  input(m: MenuInput) {
    if (!this.o) return;
    if (this.fly >= 0) { if (m.confirm || m.back) this.fly = Math.max(this.fly, 0.97); return; }
    const d = m.dx || m.dy;
    if (d) this.step(d > 0 ? 1 : -1);
    else if (m.confirm) this.pick();
    else if (m.back) { audio.play('tick'); this.o.onBack(); }
  }
  private step(d: number) {
    const o = this.o!; let i = this.sel;
    for (let n = 0; n < STAGES.length; n++) { i = (i + d + STAGES.length) % STAGES.length; if (o.open(i)) break; }
    if (i !== this.sel) { this.sel = i; audio.play('tick'); this.paintCard(); }
  }
  private pick() {
    const o = this.o!;
    if (!o.open(this.sel)) { audio.play('clank', 0.5); return; }
    audio.unlock(); audio.play('chime'); o.onPick(this.sel);
  }
  private toScreen(i: number): [number, number] {
    const [nx, ny] = NODES[i], v = this.view;
    return [(v.ox + nx * this.img.width * v.s) / (this.cv.width / window.innerWidth), (v.oy + ny * this.img.height * v.s) / (this.cv.height / window.innerHeight)];
  }
  private nodeAt(e: PointerEvent) {
    let best = -1, bd = 46;
    for (let i = 0; i < NODES.length; i++) { const [x, y] = this.toScreen(i), dd = Math.hypot(x - e.clientX, y - e.clientY); if (dd < bd) { bd = dd; best = i; } }
    return best;
  }
  private hover(e: PointerEvent) {
    if (this.fly >= 0) return;
    const i = this.nodeAt(e); this.cv.style.cursor = i >= 0 ? 'pointer' : '';
    if (i >= 0 && i !== this.sel) { this.sel = i; audio.play('tick'); this.paintCard(); }
  }
  private tap(e: PointerEvent) {
    if (this.fly >= 0) { this.fly = Math.max(this.fly, 0.97); return; }
    const i = this.nodeAt(e); if (i < 0) return;
    if (i === this.sel && e.pointerType !== 'mouse') { this.pick(); return; }
    if (i !== this.sel) { this.sel = i; audio.play('tick'); this.paintCard(); }
    if (e.pointerType === 'mouse') this.pick();
  }

  // ---------------------------------------------------------------- card
  private paintCard() {
    const o = this.o!, S = STAGES[this.sel], r = o.rec(this.sel), open = o.open(this.sel), here = this.sel === this.at && this.fly < 0;
    const state = !open ? '<i class="cst lock">LOCKED</i>' : r ? `<i class="cst done">CLEARED ${r.clears}×${r.grade ? ' · RANK ' + r.grade : ''}</i>` : '<i class="cst new">NEW DESTINATION</i>';
    const prev = this.sel > 0 ? STAGES[this.sel - 1].title : '';
    this.card.innerHTML = `<div class="cl"><div class="cop">${S.op}<span>${S.kana}</span></div><div class="cname">${S.title}</div><div class="csub">${S.sub}</div>${state}</div>`
      + `<div class="cm"><p>${open ? S.blurb : `Clear ${prev} to open the route here.`}</p>`
      + (open ? `<div class="cboss">COMMANDER · ${S.boss.name} · ${S.boss.short}${r?.best ? ` · BEST ${o.fmt(r.best)}` : ''}</div>` : '')
      + (here ? '<div class="chere">◆ THE KESTREL IS HERE</div>' : '') + '</div>'
      + `<div class="cbtns"><div class="mitem${open ? ' sel' : ' off'}" data-a="go"><span>${open ? o.confirmLabel : 'LOCKED'}</span></div><div class="mitem" data-a="back"><span>${o.backLabel}</span></div></div>`;
    this.card.querySelector('[data-a=go]')!.addEventListener('click', () => this.fly < 0 && this.pick());
    this.card.querySelector('[data-a=back]')!.addEventListener('click', () => { if (this.fly < 0) { audio.play('tick'); this.o?.onBack(); } });
    $('campaign').querySelector('.chint')!.innerHTML = this.fly >= 0 ? 'EN ROUTE · PRESS TO SKIP' : '← → DESTINATION &nbsp;·&nbsp; Ⓐ / ENTER SELECT &nbsp;·&nbsp; Ⓑ / ESC BACK';
  }

  // ---------------------------------------------------------------- route maths
  private leg(i: number) { // quadratic leg i -> i+1 in image units
    const W = this.img.width, H = this.img.height;
    const a = [NODES[i][0] * W, NODES[i][1] * H], b = [NODES[i + 1][0] * W, NODES[i + 1][1] * H];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
    const c = [mx - dy * BEND[i], my + dx * BEND[i]];
    return { a, b, c };
  }
  private on(i: number, k: number): [number, number] {
    const { a, b, c } = this.leg(i), u = 1 - k;
    return [u * u * a[0] + 2 * u * k * c[0] + k * k * b[0], u * u * a[1] + 2 * u * k * c[1] + k * k * b[1]];
  }

  // ---------------------------------------------------------------- frame
  update(dt: number) {
    if (!this.isOpen || !this.o) return;
    this.t += dt;
    if (this.fly >= 0) {
      const lead = 0.6; // a beat on the cleared node first
      if (this.t > lead) {
        const before = this.fly;
        this.fly = Math.min(1, this.fly + dt / 3.4);
        if (before === 0) { audio.play('catapult', 0.6); audio.play('flyby', 0.5); }
        if (this.fly >= 1) { this.fly = -1; this.at = this.flyTo; this.arrive = 0; audio.play('lock', 0.8); audio.stinger?.('rare', 0.7); this.paintCard(); }
      }
    }
    if (this.arrive >= 0) { this.arrive += dt; if (this.arrive > 2.6) this.arrive = -1; }
    // camera: lean in on the token while it flies, settle back after
    const flying = this.fly >= 0 && this.t > 0.6;
    const tgtZ = flying ? 1.32 : 1;
    this.zoom += (tgtZ - this.zoom) * Math.min(1, dt * 1.6);
    if (flying) { const p = this.tokenPos(); this.focus[0] += (p[0] / this.img.width - this.focus[0]) * Math.min(1, dt * 2.5); this.focus[1] += (p[1] / this.img.height - this.focus[1]) * Math.min(1, dt * 2.5); }
    else { this.focus[0] += (0.515 - this.focus[0]) * Math.min(1, dt * 1.2); this.focus[1] += (0.5 - this.focus[1]) * Math.min(1, dt * 1.2); }
    this.draw();
  }
  private tokenPos(): [number, number] {
    if (this.fly >= 0) return this.on(this.flyFrom, ease(this.fly));
    return [NODES[this.at][0] * this.img.width, NODES[this.at][1] * this.img.height];
  }

  private draw() {
    const c = this.cx, W = this.cv.width, H = this.cv.height, d = W / window.innerWidth, o = this.o!;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#04080c'; c.fillRect(0, 0, W, H);
    if (!this.img.complete || !this.img.width) return;
    const iw = this.img.width, ih = this.img.height;
    // fit: cover the screen but keep every node on it (with room for the card)
    // the map fills the space above the destination bar
    const areaY = 0, areaH = Math.max(H * 0.3, H - this.card.offsetHeight * d);
    let s = Math.max(W / iw, areaH / ih);
    const xs = NODES.map(n => n[0]), ys = NODES.map(n => n[1]);
    const spanX = (Math.max(...xs) - Math.min(...xs)) * iw, spanY = (Math.max(...ys) - Math.min(...ys)) * ih;
    const tallNow = W < H;
    s = Math.min(s, (W - (tallNow ? 110 : 160) * d) / spanX, (areaH - Math.min(150 * d, areaH * 0.3)) / spanY);
    s *= this.zoom;
    const fx = this.focus[0] * iw * s, fy = this.focus[1] * ih * s;
    let ox = W / 2 - fx, oy = areaY + areaH / 2 - fy;
    ox = Math.min(0, Math.max(W - iw * s, ox)) || ox; if (iw * s < W) ox = (W - iw * s) / 2;
    oy = Math.min(areaY, Math.max(areaY + areaH - ih * s, oy)); if (ih * s < areaH) oy = areaY + (areaH - ih * s) / 2;
    this.view = { s, ox, oy };
    // a dim, wider copy fills any bands the fitted chart leaves (tall screens)
    if (iw * s < W - 2 || ih * s < areaH - 2) {
      const s2 = Math.max(W / iw, H / ih) * 1.05;
      c.globalAlpha = 0.28; c.setTransform(s2, 0, 0, s2, (W - iw * s2) / 2, (H - ih * s2) / 2); c.drawImage(this.img, 0, 0); c.globalAlpha = 1;
      c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = 'rgba(2,6,10,.45)'; c.fillRect(0, 0, W, H);
    }
    c.setTransform(s, 0, 0, s, ox, oy);
    c.drawImage(this.img, 0, 0);
    const px = 1 / s * d; // one css pixel in image units
    // ---- route
    for (let i = 0; i < NODES.length - 1; i++) {
      const done = o.rec(i) && (o.open(i + 1));
      const flyingThis = this.fly >= 0 && i === this.flyFrom;
      const { a, b, c: cc } = this.leg(i);
      c.lineCap = 'round';
      // underlay
      c.beginPath(); c.moveTo(a[0], a[1]); c.quadraticCurveTo(cc[0], cc[1], b[0], b[1]);
      c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 7 * px; c.setLineDash([]); c.stroke();
      c.strokeStyle = done && !flyingThis ? 'rgba(255,208,96,.9)' : o.open(i + 1) || flyingThis ? 'rgba(191,239,255,.75)' : 'rgba(150,170,180,.35)';
      c.lineWidth = 2.6 * px; c.setLineDash([9 * px, 8 * px]); c.lineDashOffset = -this.t * 18 * px; c.stroke();
      if (flyingThis) { // the lit part behind the token
        const k = ease(this.fly); c.beginPath();
        for (let n = 0; n <= 40; n++) { const p = this.on(i, (n / 40) * k); n ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }
        c.setLineDash([]); c.strokeStyle = 'rgba(255,170,70,.95)'; c.lineWidth = 3.4 * px; c.shadowColor = '#ff9a3c'; c.shadowBlur = 12 * px; c.stroke(); c.shadowBlur = 0;
      }
    }
    c.setLineDash([]);
    // ---- nodes
    for (let i = 0; i < NODES.length; i++) {
      const [nx, ny] = NODES[i], x = nx * iw, y = ny * ih, r = o.rec(i), open = o.open(i) && !(this.fly >= 0 && i === this.flyTo);
      const R = 15 * px, sel = i === this.sel;
      if (open && !r) { // pulse on a new destination
        const k = (this.t * 0.8) % 1; c.beginPath(); c.arc(x, y, R * (1.2 + k * 1.8), 0, 7); c.strokeStyle = `rgba(120,230,255,${0.7 * (1 - k)})`; c.lineWidth = 2 * px; c.stroke();
      }
      hex(c, x, y, R * 1.25); c.fillStyle = 'rgba(2,8,12,.78)'; c.fill();
      hex(c, x, y, R); c.fillStyle = r ? '#f0b040' : open ? '#2fb8e0' : '#3a444c'; c.fill();
      c.lineWidth = 2 * px; c.strokeStyle = r ? '#fff0c0' : open ? '#dff8ff' : '#7a8790'; c.stroke();
      c.fillStyle = r ? '#2a1600' : open ? '#02161e' : '#9aa6ae';
      c.font = `700 ${13 * px}px "Chakra Petch", "Bahnschrift", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(open ? (r?.grade || String(i + 1)) : '✕', x, y + px);
      if (sel) { // turning lock brackets
        c.save(); c.translate(x, y); c.rotate(this.t * 0.9); c.strokeStyle = '#ff9a3c'; c.lineWidth = 2.6 * px;
        const q = R * 2.0, L = R * 0.7;
        for (let k = 0; k < 4; k++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(q - L, -q); c.lineTo(q, -q); c.lineTo(q, -q + L); c.stroke(); }
        c.restore();
      }
      // name plate
      const S = STAGES[i], label = `${S.op}  ${S.title}`;
      c.font = `700 ${12 * px}px "Chakra Petch", "Bahnschrift", sans-serif`;
      const tw = c.measureText(label).width + 14 * px, ty = y + R * 2.1;
      // keep the plate on screen near the edges
      const left = -ox / s + 6 * px, right = (W - ox) / s - 6 * px, lx = Math.max(left + tw / 2, Math.min(right - tw / 2, x));
      c.fillStyle = sel ? 'rgba(200,80,40,.92)' : 'rgba(4,10,14,.78)'; c.fillRect(lx - tw / 2, ty, tw, 18 * px);
      c.fillStyle = sel ? '#fff' : open ? '#dff6ff' : '#8a969e'; c.textBaseline = 'middle'; c.fillText(label, lx, ty + 9.5 * px);
    }
    // ---- arrival burst
    if (this.arrive >= 0) {
      const [nx, ny] = NODES[this.at], x = nx * iw, y = ny * ih, k = this.arrive;
      for (let n = 0; n < 2; n++) { const kk = Math.min(1, (k - n * 0.25) / 1.1); if (kk <= 0) continue; c.beginPath(); c.arc(x, y, 15 * px * (1 + kk * 4), 0, 7); c.strokeStyle = `rgba(255,216,74,${(1 - kk) * 0.9})`; c.lineWidth = 3 * px; c.stroke(); }
      if (k < 2.4) {
        const a = Math.min(1, k * 4) * Math.min(1, (2.4 - k) * 3);
        c.globalAlpha = a; c.font = `italic 900 ${22 * px}px "Chakra Petch", "Bahnschrift", sans-serif`; c.textAlign = 'center';
        c.lineWidth = 5 * px; c.strokeStyle = '#000'; c.strokeText('NEW DESTINATION', x, y - 46 * px);
        c.fillStyle = '#ffd060'; c.fillText('NEW DESTINATION', x, y - 46 * px); c.globalAlpha = 1;
      }
    }
    // ---- the Kestrel token
    const [tx, ty] = this.tokenPos();
    if (this.fly >= 0) {
      this.trail.push({ x: tx, y: ty, a: 1 });
      for (const p of this.trail) p.a -= 0.02;
      this.trail = this.trail.filter(p => p.a > 0);
    } else this.trail.length = 0;
    for (const p of this.trail) { c.beginPath(); c.arc(p.x, p.y, 4 * px * p.a, 0, 7); c.fillStyle = `rgba(255,170,80,${p.a * 0.5})`; c.fill(); }
    const bob = Math.sin(this.t * 2.4) * 2.5 * px, sz = 86 * px * (this.fly >= 0 ? 1.1 : 1);
    c.beginPath(); c.ellipse(tx, ty + 2 * px, 13 * px, 5 * px, 0, 0, 7); c.fillStyle = 'rgba(0,0,0,.45)'; c.fill();
    if (this.tok.complete && this.tok.width) {
      let ang = 0;
      if (this.fly >= 0) { const a = this.on(this.flyFrom, ease(Math.min(1, this.fly + 0.02))); ang = Math.max(-0.35, Math.min(0.35, (a[0] - tx) * 0.02)); }
      // anchor: the centre of the token's hex base (53% across, 92% down) sits on the route
      c.save(); c.translate(tx, ty + bob - (this.fly >= 0 ? 10 * px : 0)); c.rotate(ang);
      const w = sz * this.tok.width / this.tok.height;
      c.shadowColor = 'rgba(255,154,60,.55)'; c.shadowBlur = 12 * px; c.drawImage(this.tok, -w * 0.53, -sz * 0.92, w, sz); c.restore(); c.shadowBlur = 0;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
}

function hex(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath();
  for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; k ? c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  c.closePath();
}
