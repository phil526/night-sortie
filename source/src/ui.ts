// HUD (the instrument cluster beside the frame, the lock reticle, target plates, minimap and map overlay,
// loot labels, radio, pick-up feed) and the menus. Menus work by mouse, touch, keys and pad.
import * as THREE from 'three';
import miraImg from '../art/ui/mira.jpg';
import okaforImg from '../art/ui/okafor.jpg';
import krollImg from '../art/ui/kroll.jpg';
import { audio } from './audio/audio';
import type { Game, Who, Enemy } from './game';
import { CELL } from './world';
import { GRADE_COL, MOD_TEXT, describe, type Slot } from './loot';
import type { MenuInput } from './input';

const $ = (id: string) => document.getElementById(id)!;
const FACES: Record<Who, [string, string]> = { okafor: [okaforImg, 'CHIEF OKAFOR · HALCYON'], mira: [miraImg, 'LT. MIRA SADOW · KESTREL'], kroll: [krollImg, 'VASHTI KROLL · DIRECTORATE'] };

export class Hud {
  root = $('hud');
  private gauge = $('gauge') as HTMLCanvasElement; private gg = this.gauge.getContext('2d')!;
  private mini = $('minimap') as HTMLCanvasElement; private mg = this.mini.getContext('2d')!;
  private big = $('bigmap') as HTMLCanvasElement; private bg = this.big.getContext('2d')!;
  private radioQ: [Who, string][] = []; private radioT = 0; private radioText = ''; private radioShown = 0;
  private bannerT = 0;
  private labels: HTMLElement[] = [];
  private feed: { el: HTMLElement; t: number }[] = [];
  private zoneImg: HTMLCanvasElement | null = null; private maskImg: HTMLCanvasElement | null = null; private fogImg: HTMLCanvasElement | null = null; private fogT = 0;
  private reticle = $('reticle'); private plate = $('plate');
  constructor() { ($('pilot') as HTMLImageElement).src = miraImg; }
  show(on: boolean) { this.root.classList.toggle('on', on); }
  reset() { this.zoneImg = null; this.fogImg = null; this.radioQ = []; this.radioText = ''; $('radio').classList.remove('on'); for (const f of this.feed) f.el.remove(); this.feed = []; }
  radio(who: Who, lines: string[]) { for (const l of lines) this.radioQ.push([who, l]); if (!this.radioText) this.nextLine(); }
  private nextLine() {
    const n = this.radioQ.shift();
    if (!n) { this.radioText = ''; $('radio').classList.remove('on'); return; }
    const [who, l] = n;
    ($('radioface') as HTMLImageElement).src = FACES[who][0]; $('radiowho').textContent = FACES[who][1];
    $('radio').className = 'on ' + who;
    this.radioText = l; this.radioShown = 0; this.radioT = 2.4 + l.length * 0.045;
    audio.play('tick', 0.6, 0.7);
  }
  banner(text: string, sub = '') {
    $('banner').innerHTML = `<b>${text}</b>${sub ? `<i>${sub}</i>` : ''}`;
    $('banner').classList.remove('on'); void $('banner').offsetWidth; $('banner').classList.add('on');
    this.bannerT = 2.6;
  }
  pickup(text: string, sub: string, col: string) {
    const el = document.createElement('div'); el.className = 'pick'; el.style.setProperty('--c', col);
    el.innerHTML = `<b>${text}</b><i>${sub}</i>`;
    $('feed').prepend(el); this.feed.unshift({ el, t: 4.5 });
    while (this.feed.length > 5) this.feed.pop()!.el.remove();
  }
  update(dt: number, g: Game, cam: THREE.Camera) {
    const p = g.p;
    $('status').textContent = g.status; $('status').style.opacity = g.status ? '1' : '0';
    $('lv').textContent = `LV ${p.level}`;
    ($('xpbar') as HTMLElement).style.width = `${(p.xp / p.xpNext) * 100}%`;
    $('repairs').innerHTML = [0, 1, 2].map(i => `<i class="${i < p.repairs ? 'on' : ''}${p.repairT > 0 && i === p.repairs ? ' use' : ''}"></i>`).join('') + `<span>REPAIR</span>`;
    // radio typing
    if (this.radioText) {
      this.radioShown = Math.min(this.radioText.length, this.radioShown + dt * 55);
      $('radiotext').textContent = this.radioText.slice(0, Math.floor(this.radioShown));
      this.radioT -= dt; if (this.radioT <= 0) this.nextLine();
    }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('banner').classList.remove('on'); }
    for (const f of this.feed) { f.t -= dt; f.el.style.opacity = String(Math.min(1, f.t)); }
    while (this.feed.length && this.feed[this.feed.length - 1].t <= 0) this.feed.pop()!.el.remove();
    this.drawGauge(g);
    this.drawLock(g, cam);
    this.drawLabels(g, cam);
    this.drawMaps(g, dt);
    const b = g.boss;
    if (b && g.bossSeen && !b.dead) {
      ($('bossfill') as HTMLElement).style.width = `${Math.max(0, b.hp / b.maxHp) * 100}%`;
      ($('bossshield') as HTMLElement).style.width = `${Math.max(0, b.shield / 1200) * 100}%`;
    }
  }

  // ---------------------------------------------------------------- the instrument cluster (bottom right)
  private drawGauge(g: Game) {
    const p = g.p, c = this.gg, cv = this.gauge;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = 310, H = 124;
    if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const CY = '#bfefff', OR = '#ff9a3c', DIM = 'rgba(191,239,255,.22)';
    c.lineCap = 'butt';
    // armour ring
    const cx = 52, cy = 66, R = 38, a0 = Math.PI * 0.72, a1 = Math.PI * 2.28, frac = p.ap / p.maxAp;
    c.lineWidth = 7; c.strokeStyle = DIM; c.beginPath(); c.arc(cx, cy, R, a0, a1); c.stroke();
    c.strokeStyle = frac < 0.3 ? (Math.floor(g.t * 4) % 2 ? '#ff4a4a' : '#ffa0a0') : CY;
    c.beginPath(); c.arc(cx, cy, R, a0, a0 + (a1 - a0) * frac); c.stroke();
    for (let i = 0; i <= 10; i++) { const a = a0 + ((a1 - a0) * i) / 10; c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(cx + Math.cos(a) * (R - 4), cy + Math.sin(a) * (R - 4)); c.lineTo(cx + Math.cos(a) * (R + 4), cy + Math.sin(a) * (R + 4)); c.stroke(); }
    // boost: inner thin ring
    c.lineWidth = 3; c.strokeStyle = DIM; c.beginPath(); c.arc(cx, cy, R - 9, a0, a1); c.stroke();
    c.strokeStyle = p.overheat > 0 ? '#ff5040' : p.boosting ? '#ffffff' : OR;
    c.beginPath(); c.arc(cx, cy, R - 9, a0, a0 + (a1 - a0) * (p.boost / p.boostCap)); c.stroke();
    // where hits came from: red arcs on the outside
    for (const h of p.hurtDirs) {
      const sa = Math.atan2(Math.cos(h.a), Math.sin(h.a));
      c.strokeStyle = `rgba(255,50,40,${Math.min(1, h.t * 1.6)})`; c.lineWidth = 5; c.beginPath(); c.arc(cx, cy, R + 9, sa - 0.4, sa + 0.4); c.stroke();
    }
    c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = '700 26px "Chakra Petch", Bahnschrift, sans-serif';
    c.fillText(String(Math.ceil(frac * 100)), cx, cy + 9);
    c.font = '9px "Share Tech Mono", Consolas, monospace'; c.fillStyle = CY; c.fillText(p.overheat > 0 ? 'OVERHEAT' : 'AP', cx, cy - 13);
    c.fillText('BOOST', cx, cy + 34);
    // right column
    const x0 = 106;
    c.textAlign = 'left';
    // lock distance + target bar
    c.strokeStyle = OR; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x0 + 6, 16); c.lineTo(x0, 16); c.lineTo(x0, 30); c.lineTo(x0 + 6, 30); c.stroke();
    const lk = p.lock;
    c.fillStyle = CY; c.font = '13px "Share Tech Mono", Consolas, monospace';
    c.fillText(lk ? `${Math.round(Math.hypot(lk.x - p.x, lk.z - p.z) * 1.0)} m` : '-- m', x0 + 10, 28);
    if (lk) { const f = lk.hp / lk.maxHp; for (let i = 0; i < 10; i++) { c.fillStyle = i / 10 < f ? CY : DIM; c.fillRect(x0 + 62 + i * 9, 19, 7, 7); } }
    // rifle
    drawRifle(c, x0 + 6, 54, CY);
    c.font = '700 22px "Chakra Petch", Bahnschrift, sans-serif'; c.fillStyle = p.mag === 0 ? '#ff6050' : '#fff';
    c.textAlign = 'right'; c.fillText(p.reloadT > 0 ? '--' : String(p.mag), x0 + 150, 62);
    c.font = '13px "Share Tech Mono", Consolas, monospace'; c.fillStyle = CY; c.textAlign = 'left'; c.fillText(`/ ${p.reserve}`, x0 + 154, 62);
    if (p.reloadT > 0) { c.fillStyle = OR; c.fillText('RELOAD', x0 + 66, 44); }
    // missiles
    c.fillStyle = OR; c.beginPath(); c.moveTo(x0 + 2, 92); c.lineTo(x0 + 12, 88); c.lineTo(x0 + 12, 96); c.closePath(); c.fill();
    const ready = Math.max(0, Math.min(1, 1 - p.misCd / 2.4));
    for (let i = 0; i < 12; i++) { c.fillStyle = i / 12 < ready ? OR : 'rgba(255,154,60,.25)'; c.fillRect(x0 + 18 + i * 7, 88, 5, 9); }
    c.font = '700 16px "Chakra Petch", Bahnschrift, sans-serif'; c.fillStyle = OR; c.textAlign = 'right';
    c.fillText(String(p.missiles), x0 + 150, 97); c.font = '12px "Share Tech Mono", Consolas, monospace'; c.textAlign = 'left'; c.fillText('/ 60', x0 + 154, 97);
  }

  // ---------------------------------------------------------------- lock reticle and the target's plate
  private v = new THREE.Vector3();
  private toScreen(x: number, y: number, z: number, cam: THREE.Camera): [number, number, boolean] {
    this.v.set(x, y, z).project(cam);
    return [(this.v.x * 0.5 + 0.5) * window.innerWidth, (-this.v.y * 0.5 + 0.5) * window.innerHeight, this.v.z < 1];
  }
  private drawLock(g: Game, cam: THREE.Camera) {
    const lk = g.p.lock;
    if (!lk || g.p.dead) { this.reticle.style.opacity = '0'; this.plate.style.opacity = '0'; return; }
    const h = lk.kind === 'boss' ? 4 : lk.kind === 'drone' ? 2.2 : lk.kind === 'crawler' ? 1.4 : lk.kind === 'elite' ? 2.4 : 1.8;
    const [sx, sy] = this.toScreen(lk.x, h, lk.z, cam);
    const size = (lk.kind === 'boss' ? 110 : lk.kind === 'elite' ? 76 : 58) * Math.min(1.4, window.innerHeight / 800);
    this.reticle.style.opacity = '1';
    this.reticle.style.transform = `translate(${sx - size / 2}px, ${sy - size / 2}px)`;
    this.reticle.style.width = this.reticle.style.height = size + 'px';
    this.reticle.className = 'r' + lk.rank;
    // plate at the top centre for anything locked (name, traits, armour)
    if (lk.kind === 'boss' && g.bossSeen) { this.plate.style.opacity = '0'; return; }
    this.plate.style.opacity = '1';
    const col = ['#e8e4dc', '#8ab8ff', '#ffd84a', '#ff8a3a'][lk.rank];
    const key = lk.id + '/' + lk.rank;
    if (this.plate.dataset.k !== key) {
      this.plate.dataset.k = key;
      this.plate.innerHTML = `<b style="color:${col}">${lk.name}</b>${lk.mods.length ? `<i>${lk.mods.map(m => MOD_TEXT[m]).join(' · ')}</i>` : ''}<div><s></s><u></u></div>`;
    }
    (this.plate.querySelector('s') as HTMLElement).style.width = `${(lk.hp / lk.maxHp) * 100}%`;
    (this.plate.querySelector('u') as HTMLElement).style.width = `${Math.min(1, lk.shield / (lk.maxHp * 0.3 || 1)) * 100}%`;
  }
  // ---------------------------------------------------------------- loot labels
  private drawLabels(g: Game, cam: THREE.Camera) {
    const near = g.loot.filter(l => Math.abs(l.z - g.p.z) < 34 && Math.abs(l.x - g.p.x) < 40).slice(0, 16);
    while (this.labels.length < near.length) { const d = document.createElement('div'); d.className = 'loot'; $('labels').appendChild(d); this.labels.push(d); }
    this.labels.forEach((d, i) => {
      const l = near[i];
      if (!l) { d.style.display = 'none'; return; }
      const [sx, sy] = this.toScreen(l.x, 0.6, l.z, cam);
      d.style.display = 'block';
      d.style.transform = `translate(${sx}px, ${sy - 24 - (i % 2) * 6}px) translate(-50%, -100%)`;
      const col = l.kind === 'ammo' ? '#ffc060' : l.kind === 'repair' ? '#7dff9a' : GRADE_COL[l.grade];
      if (d.dataset.k !== String(l.id)) { d.dataset.k = String(l.id); d.textContent = l.label; d.style.color = col; d.style.borderColor = col; d.className = 'loot g' + l.grade; }
    });
  }

  // ---------------------------------------------------------------- minimap and the full map overlay
  private buildZone(g: Game) {
    const W = g.world, c = document.createElement('canvas'); c.width = W.nx; c.height = W.nz;
    const x = c.getContext('2d')!, img = x.createImageData(W.nx, W.nz);
    for (let j = 0; j < W.nz; j++) for (let i = 0; i < W.nx; i++) {
      const d = W.dist[j * W.nx + i], k = (j * W.nx + i) * 4;
      if (d < 0) { img.data[k] = 70; img.data[k + 1] = 120; img.data[k + 2] = 140; img.data[k + 3] = 150; }
      else if (d < 2.5) { img.data[k] = 150; img.data[k + 1] = 220; img.data[k + 2] = 240; img.data[k + 3] = 230; }
    }
    x.putImageData(img, 0, 0);
    x.fillStyle = 'rgba(20,30,40,1)';
    for (const r of W.rocks) { x.beginPath(); x.arc((r.x - W.minX) / CELL, (W.maxZ - r.z) / CELL, r.r / CELL, 0, 7); x.fill(); }
    this.zoneImg = c;
    this.fogImg = document.createElement('canvas'); this.fogImg.width = W.nx; this.fogImg.height = W.nz;
  }
  private updateFog(g: Game) {
    const W = g.world, f = this.fogImg!, x = f.getContext('2d')!;
    if (!this.maskImg) { this.maskImg = document.createElement('canvas'); this.maskImg.width = f.width; this.maskImg.height = f.height; }
    const mx = this.maskImg.getContext('2d')!;
    const ew = Math.ceil(W.nx / 4), eh = Math.ceil(W.nz / 4);
    mx.clearRect(0, 0, f.width, f.height); mx.fillStyle = '#000';
    for (let j = 0; j < eh; j++) for (let i = 0; i < ew; i++) if (W.explored[j * ew + i]) mx.fillRect(i * 4 - 1, j * 4 - 1, 6, 6);
    x.clearRect(0, 0, f.width, f.height); x.drawImage(this.zoneImg!, 0, 0);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(this.maskImg, 0, 0);
    x.globalCompositeOperation = 'source-over';
  }
  private drawMaps(g: Game, dt: number) {
    if (!this.zoneImg) { this.buildZone(g); this.updateFog(g); }
    this.fogT -= dt; if (this.fogT <= 0) { this.fogT = 0.4; this.updateFog(g); }
    this.drawMap(this.mg, this.mini, g, 1.6, false);
    this.big.style.display = g.mapOpen ? 'block' : 'none';
    if (g.mapOpen) {
      if (this.big.width !== window.innerWidth || this.big.height !== window.innerHeight) { this.big.width = window.innerWidth; this.big.height = window.innerHeight; }
      this.drawMap(this.bg, this.big, g, Math.min(window.innerWidth, window.innerHeight) / 260, true);
    }
  }
  private drawMap(c: CanvasRenderingContext2D, cv: HTMLCanvasElement, g: Game, s: number, big: boolean) {
    const W = g.world, p = g.p, Wd = cv.width, Hd = cv.height;
    c.clearRect(0, 0, Wd, Hd);
    const px = (p.x - W.minX) / CELL, pz = (W.maxZ - p.z) / CELL;
    c.save(); c.translate(Wd / 2 - px * s, Hd / 2 - pz * s);
    c.globalAlpha = big ? 0.75 : 1; c.imageSmoothingEnabled = true;
    c.drawImage(this.fogImg!, 0, 0, W.nx * s, W.nz * s);
    c.globalAlpha = 1;
    const dot = (x: number, z: number, r: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc((x - W.minX) / CELL * s, (W.maxZ - z) / CELL * s, r, 0, 7); c.fill(); };
    const diamond = (x: number, z: number, r: number, col: string) => { const X = (x - W.minX) / CELL * s, Y = (W.maxZ - z) / CELL * s; c.fillStyle = col; c.beginPath(); c.moveTo(X, Y - r); c.lineTo(X + r, Y); c.lineTo(X, Y + r); c.lineTo(X - r, Y); c.closePath(); c.fill(); };
    diamond(W.waypoint.x, W.waypoint.z, big ? 8 : 5, g.checkpoint ? '#60ffb0' : 'rgba(96,255,176,.6)');
    if (W.explored.length) diamond(W.exit.x, W.exit.z, big ? 9 : 5, g.bossDead ? '#ffc040' : 'rgba(255,192,64,.45)');
    for (const l of g.loot) dot(l.x, l.z, big ? 3 : 2, l.kind === 'part' ? GRADE_COL[l.grade] : '#ffc060');
    for (const e of g.foes as Enemy[]) {
      if (e.dead || Math.hypot(e.x - p.x, e.z - p.z) > (big ? 60 : 46)) continue;
      dot(e.x, e.z, e.rank >= 2 ? (big ? 5 : 3.5) : big ? 3 : 2, e.kind === 'crate' ? '#60ffb0' : ['#ff4a50', '#6a9cff', '#ffd84a', '#ff8a3a'][e.rank]);
    }
    c.restore();
    // the player: an arrow pointing where the frame faces
    c.save(); c.translate(Wd / 2, Hd / 2); c.rotate(Math.atan2(Math.cos(p.yaw), Math.sin(p.yaw)) + Math.PI / 2);
    c.fillStyle = '#fff'; const r = big ? 9 : 6; c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.7, r * 0.8); c.lineTo(0, r * 0.4); c.lineTo(-r * 0.7, r * 0.8); c.closePath(); c.fill(); c.restore();
  }
}

function drawRifle(c: CanvasRenderingContext2D, x: number, y: number, col: string) {
  c.fillStyle = col;
  c.fillRect(x, y - 3, 42, 5); c.fillRect(x + 42, y - 2, 14, 3); c.fillRect(x + 6, y + 2, 6, 8); c.fillRect(x + 16, y + 2, 5, 6); c.fillRect(x - 8, y - 4, 10, 8); c.fillRect(x + 18, y - 7, 14, 3);
}

// ------------------------------------------------------------------- hangar (parts fitted)
export function hangarHtml(g: Game): string {
  const slots: Slot[] = ['RIFLE', 'MISSILES', 'SABER', 'ARMOUR', 'THRUSTERS'];
  const p = g.p;
  return `<div class="hangar">${slots.map(s => { const pt = p.parts[s]; return `<div class="slot"><span>${s}</span>${pt ? `<b style="color:${GRADE_COL[pt.grade]}">${pt.name}</b><i>${describe(pt).join('<br>')}</i>` : '<b class="none">STANDARD ISSUE</b>'}</div>`; }).join('')}</div>
  <div class="hstats">LV ${p.level} · AP ${Math.round(p.maxAp)} · SCRAP ${g.scrap} · PARTS FOUND ${g.found}</div>`;
}

// ------------------------------------------------------------------- menus
export interface MenuItem { label: string; act: () => void; value?: () => string; left?: () => void; right?: () => void }

export class Menu {
  el = $('menu');
  private items: MenuItem[] = [];
  private sel = 0;
  private btns: HTMLElement[] = [];
  open = false;
  show(title: string, sub: string, items: MenuItem[], cls = '', extra = '') {
    this.items = items; this.sel = 0; this.open = true;
    this.el.className = 'on ' + cls;
    this.el.innerHTML = `<div class="mtitle">${title}</div>${sub ? `<div class="msub">${sub}</div>` : ''}${extra}<div class="mlist"></div>`;
    const list = this.el.querySelector('.mlist')!;
    this.btns = items.map((it, i) => {
      const b = document.createElement('div'); b.className = 'mitem';
      b.innerHTML = `<span>${it.label}</span>${it.value ? `<em>${it.value()}</em>` : ''}`;
      b.addEventListener('pointerenter', e => { if ((e as PointerEvent).pointerType === 'mouse' && this.sel !== i) { this.sel = i; this.paint(); audio.play('tick'); } });
      b.addEventListener('click', () => { this.sel = i; this.choose(); });
      list.appendChild(b); return b;
    });
    this.paint();
  }
  hide() { this.open = false; this.el.className = ''; this.el.innerHTML = ''; }
  private paint() { this.btns.forEach((b, i) => { b.classList.toggle('sel', i === this.sel); const it = this.items[i]; if (it.value) b.querySelector('em')!.textContent = it.value(); }); }
  private choose() { const it = this.items[this.sel]; audio.unlock(); audio.play('chime'); it.act(); if (this.open) this.paint(); }
  input(m: MenuInput, onBack?: () => void) {
    if (!this.open) return;
    if (m.dy) { this.sel = (this.sel + m.dy + this.items.length) % this.items.length; audio.play('tick'); this.paint(); }
    const it = this.items[this.sel];
    if (m.dx && (it.left || it.right)) { (m.dx < 0 ? it.left : it.right)?.(); audio.play('tick'); this.paint(); }
    else if (m.confirm) this.choose();
    else if (m.back && onBack) { audio.play('tick'); onBack(); }
  }
}
