// HUD (the instrument cluster beside the frame, the lock reticle, target plates, minimap and map overlay,
// loot labels, radio, pick-up feed) and the menus. Menus work by mouse, touch, keys and pad.
import * as THREE from 'three';
import miraImg from '../art/ui/mira.jpg';
import okaforImg from '../art/ui/okafor.jpg';
import krollImg from '../art/ui/kroll.jpg';
import { audio } from './audio/audio';
import type { Game, Who, Enemy } from './game';
import { sweepAt } from './level';
import { CELL } from './world';
import { ST } from './stages';
import { bossFace } from './faces';
import { voiceOf, voiceKey, spoken } from './voicecast';
import VOICES from './audio/voice.json';
const VOICE = VOICES as Record<string, number>;
import { GRADE_COL, MOD_TEXT, describe, type Slot } from './loot';
import { SUB_INFO } from './arms';
import type { MenuInput } from './input';

const $ = (id: string) => document.getElementById(id)!;
/** Katakana lines for the area title cards. */
const KANA: Record<string, string> = {
  'THE DRY SEA': 'ザ・ドライ・シー', 'THE LANDING FLATS': 'ランディング・フラッツ', 'RELAY RIDGE': 'リレー・リッジ', 'THE WRECK FIELD': 'レック・フィールド',
  'SABLE OUTPOST': 'セーブル・アウトポスト', 'THE KILN': 'ザ・キルン', 'VASHTI KROLL': 'ヴァシュティ・クロール',
};
/** Little painted cards for the voices without a portrait: the first sortie's flight recorders, and Sable radio traffic. */
function card(draw: (x: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = 88; c.height = 100; const x = c.getContext('2d')!; draw(x); return c.toDataURL(); }
const boxImg = card(x => {
  x.fillStyle = '#120c08'; x.fillRect(0, 0, 88, 100);
  x.fillStyle = '#ff7a1a'; x.fillRect(16, 26, 56, 40); x.fillStyle = '#f0ece0'; x.fillRect(16, 38, 56, 6); x.fillRect(16, 52, 56, 6);
  x.fillStyle = '#ffb030'; x.beginPath(); x.arc(70, 18, 5, 0, 7); x.fill();
  x.strokeStyle = '#ffb030'; x.lineWidth = 2; x.beginPath(); for (let i = 0; i <= 60; i++) { const px = 14 + i, py = 82 + Math.sin(i * 0.7) * (i % 9 < 4 ? 8 : 2); i ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke();
  x.fillStyle = '#ffb030'; x.font = 'bold 10px monospace'; x.fillText('REC', 14, 18);
});
const sableImg = card(x => {
  x.fillStyle = '#140608'; x.fillRect(0, 0, 88, 100);
  x.strokeStyle = '#ff3a40'; x.lineWidth = 3; x.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; const px = 44 + Math.cos(a) * 26, py = 46 + Math.sin(a) * 26; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.closePath(); x.stroke();
  x.fillStyle = '#ff3a40'; x.beginPath(); x.moveTo(30, 36); x.lineTo(44, 50); x.lineTo(58, 36); x.lineTo(58, 44); x.lineTo(44, 58); x.lineTo(30, 44); x.closePath(); x.fill();
  x.font = 'bold 9px monospace'; x.fillText('INTERCEPT', 18, 90);
});
/** 0.21.2: the wingman's call-sign card (Lt. Dex Rourke) until a painted portrait is made. */
const dexImg = card(x => {
  const g = x.createLinearGradient(0, 0, 0, 100); g.addColorStop(0, '#0a1a24'); g.addColorStop(1, '#04080c'); x.fillStyle = g; x.fillRect(0, 0, 88, 100);
  x.strokeStyle = '#ffb44a'; x.lineWidth = 3; x.beginPath(); x.moveTo(44, 14); x.lineTo(70, 30); x.lineTo(70, 56); x.lineTo(44, 72); x.lineTo(18, 56); x.lineTo(18, 30); x.closePath(); x.stroke();
  x.fillStyle = '#ffb44a'; x.font = 'bold 24px monospace'; x.textAlign = 'center'; x.fillText('DR', 44, 52);
  x.font = 'bold 9px monospace'; x.fillText('HALCYON 2', 44, 90);
});
const FACES: Record<Who, [string, string]> = { dex: [dexImg, 'LT. DEX ROURKE · WINGMAN'], okafor: [okaforImg, 'CHIEF OKAFOR · HALCYON'], mira: [miraImg, 'LT. MIRA SADOW · KESTREL'], kroll: [krollImg, 'VASHTI KROLL · DIRECTORATE'], box: [boxImg, 'BLACK BOX · RAVEN SQUADRON'], sable: [sableImg, 'INTERCEPT · SABLE NET'] };

interface RQ { who: Who; text: string; kind: 'story' | 'bark' | 'warn'; grp: number; opt?: boolean; born: number }
export class Hud {
  /** 0.21.0: P1's frame code under the damage outline. */
  frameCode = 'AV-7';
  root = $('hud');
  private gauge = $('gauge') as HTMLCanvasElement; private gg = this.gauge.getContext('2d')!;
  private mini = $('minimap') as HTMLCanvasElement; private mg = this.mini.getContext('2d')!;
  private big = $('bigmap') as HTMLCanvasElement; private bg = this.big.getContext('2d')!;
  private radioQ: RQ[] = []; private radioWho = ''; private radioT = 0; private radioText = ''; private radioShown = 0;
  // 0.25.0 radio pacing: one conversation at a time, then a stretch of quiet before the next; warnings can still cut in
  private rClock = 0; private rest = 0; private grp = 0; private curGrp = -1; private curKind: RQ['kind'] = 'story'; private lastStory = -99; private lastWarn = -99;
  private bannerT = 0;
  private labels: HTMLElement[] = [];
  private feed: { el: HTMLElement; t: number }[] = [];
  private zoneImg: HTMLCanvasElement | null = null; private maskImg: HTMLCanvasElement | null = null; private fogImg: HTMLCanvasElement | null = null; private fogT = 0;
  private reticle = $('reticle'); private plate = $('plate');
  constructor() {
    ($('pilot') as HTMLImageElement).src = miraImg;
    // a small noise tile for the radio screen's static
    const n = document.createElement('canvas'); n.width = n.height = 64; const x = n.getContext('2d')!, im = x.createImageData(64, 64);
    for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    x.putImageData(im, 0, 0); document.documentElement.style.setProperty('--noise', `url(${n.toDataURL()})`);
  }
  show(on: boolean) { this.root.classList.toggle('on', on); }
  reset() { audio.voiceStop(); this.zoneImg = null; this.fogImg = null; this.radioQ = []; this.radioText = ''; this.radioWho = ''; this.rest = 0; this.curGrp = -1; audio.radio(false); $('radio').classList.remove('on'); for (const f of this.feed) f.el.remove(); this.feed = []; }
  /** A story line or conversation (lines pushed together, or follow-ups while it is still running, stay one conversation).
   *  opt = flavour (enemy chatter, lookouts): dropped if it has waited too long. own = always its own conversation. */
  radio(who: Who, lines: string[], o: { opt?: boolean; own?: boolean; join?: boolean } = {}) {
    // join = a scripted reply to the last story line: it rides with that conversation (front of the queue if that one is done)
    const join = !o.own && (this.rClock - this.lastStory < 0.25 || !!o.join);
    if (!join) this.grp++;
    if (o.join) {
      const g = this.radioText && this.curKind === 'story' ? this.curGrp : -1;
      if (g >= 0) { let at = this.radioQ.findIndex(q => q.grp !== g); if (at < 0) at = this.radioQ.length; this.radioQ.splice(at, 0, ...lines.map(l => ({ who, text: l, kind: 'story' as const, grp: g, born: this.rClock }))); for (const l of lines) this.prefetch(who, l); this.lastStory = this.rClock; return; }
      this.grp++; // its conversation already ended: it starts a short one of its own, first in line
      this.radioQ.unshift(...lines.map(l => ({ who, text: l, kind: 'story' as const, grp: this.grp, born: this.rClock }))); for (const l of lines) this.prefetch(who, l);
      this.lastStory = this.rClock; if (!this.radioText) { this.rest = Math.min(this.rest, 1); }
      return;
    }
    for (const l of lines) { this.radioQ.push({ who, text: l, kind: 'story', grp: this.grp, opt: o.opt, born: this.rClock }); this.prefetch(who, l); }
    this.lastStory = this.rClock;
    if (!this.radioText && this.rest <= 0) this.nextLine();
  }
  /** 0.21.2 battle chatter / 0.25.0 paced: warnings play now (or next) unless one just played; small talk only in a quiet moment with nothing waiting. */
  bark(who: Who, text: string, urgent: number | boolean): boolean {
    // contact calls: a heads-up when the radio is free (even in the quiet spell), never on top of a conversation
    if (urgent === 1 && (this.radioText || this.radioQ.length)) return false;
    if (urgent) {
      if (this.rClock - this.lastWarn < 6 || this.radioQ.some(q => q.kind === 'warn')) return false;
      this.lastWarn = this.rClock; this.prefetch(who, text);
      const q: RQ = { who, text, kind: 'warn', grp: ++this.grp, born: this.rClock };
      if (!this.radioText) { this.radioQ.unshift(q); this.nextLine(); return true; }
      this.radioQ.unshift(q); if (this.radioWho !== who && this.radioT > 1.2 && this.radioWho !== 'kroll') this.radioT = Math.min(this.radioT, 0.9); return true;
    }
    if (this.radioText || this.rest > 0 || this.radioQ.length) return false;
    this.radioQ.push({ who, text, kind: 'bark', grp: ++this.grp, born: this.rClock }); this.prefetch(who, text); this.nextLine(); return true;
  }
  /** Seconds of quiet still owed (for tests). */
  get radioRest() { return this.rest; }
  private take(who: Who, l: string): [string, number] | null { const k = voiceKey(voiceOf(who, l, ST.boss.name), spoken(who, l)); const d = VOICE[k]; if (!d) ((window as any).__novox ??= []).push(who + ': ' + l); return d ? [k, d] : null; }
  private prefetch(who: Who, l: string) { const t = this.take(who, l); if (t) audio.voicePrefetch(t[0]); }
  private nextLine() {
    // flavour that waited too long is no longer news
    this.radioQ = this.radioQ.filter(q => !(q.opt && this.rClock - q.born > 24 && q.grp !== this.curGrp));
    let n = this.radioQ[0];
    // carry on the same conversation, or let a warning in; anything else waits for the quiet stretch to pass
    if (n && this.radioText && n.kind !== 'warn' && n.grp !== this.curGrp) n = undefined as unknown as RQ;
    if (!n) {
      // a long quiet after a conversation (shorter when more story is already waiting, so it never falls far behind the action)
      if (this.radioText) this.rest = this.curKind === 'story' ? (this.radioQ.some(q => q.kind === 'story' && this.rClock - q.born > 12) ? 4.5 : 7.5) : this.curKind === 'warn' ? 5 : 6;
      audio.voiceStop(); if (this.radioText) audio.play('fizz', 0.35); this.radioText = ''; $('radio').classList.remove('on'); audio.radio(false); this.radioWho = ''; return;
    }
    this.radioQ.shift();
    // a warning in the middle of a conversation: the conversation picks up again straight after it
    if (n.kind === 'warn' && this.radioQ[0] && this.radioQ[0].grp === this.curGrp) n.grp = this.curGrp;
    else this.curGrp = n.grp;
    if (n.kind !== 'warn' || n.grp !== this.curGrp) this.curKind = n.kind;
    const who = n.who, l = n.text;
    if (this.radioWho && this.radioWho !== who) audio.radio(false); // 0.18.0: each speaker keys their own mic: click off, squelch on
    audio.radio(true); this.radioWho = who;
    const face = who === 'kroll' ? [bossFace(krollImg), ST.boss.label] : FACES[who];
    ($('radioface') as HTMLImageElement).src = face[0]; $('radiowho').textContent = face[1];
    $('radio').className = 'on ' + who; void $('radio').offsetWidth; $('radio').classList.add('tvon'); $('radio').classList.toggle('jam', audio.interf > 0.3);
    audio.play('fizz', 0.25, 1.3);
    this.radioText = l; this.radioShown = 0; this.radioT = 2.4 + l.length * 0.045;
    { const t = this.take(who, l); if (t && audio.voiceOn) { audio.voicePlay(t[0]); this.radioT = Math.max(t[1] + 0.45, 1.4 + l.length * 0.02); } else audio.voiceStop(); }
    this.radioT += 0.3; // a breath between lines
    audio.play('tick', 0.6, 0.7);
  }
  banner(text: string, sub = '') {
    const kana = KANA[text] ?? ST.kanaAreas[text] ?? (text === ST.title ? ST.kana : undefined);
    const el = $('banner');
    el.className = '';
    if (kana) el.innerHTML = `<div class="card"><em>${kana}</em><b>${text}</b>${sub ? `<i>${sub}</i>` : ''}</div>`;
    else el.innerHTML = `<b>${text}</b>${sub ? `<i>${sub}</i>` : ''}`;
    void el.offsetWidth; el.classList.add('on'); if (kana) { el.classList.add('area'); audio.play('dash', 0.4, 0.6); }
    this.bannerT = kana ? 3.2 : 2.6;
  }
  pickup(text: string, sub: string, col: string) {
    const el = document.createElement('div'); el.className = 'pick'; el.style.setProperty('--c', col);
    el.innerHTML = `<b>${text}</b><i>${sub}</i>`;
    $('feed').prepend(el); this.feed.unshift({ el, t: 4.5 });
    while (this.feed.length > 5) this.feed.pop()!.el.remove();
  }
  update(dt: number, g: Game, cam: THREE.Camera) {
    this.frameCode = g.p.cls.code;
    const p = g.p;
    $('status').textContent = g.status; $('status').style.opacity = g.status ? '1' : '0';
    $('lv').textContent = `LV ${p.level}`;
    ($('xpbar') as HTMLElement).style.width = `${(p.xp / p.xpNext) * 100}%`;
    $('repairs').innerHTML = [0, 1, 2].map(i => `<i class="${i < p.repairs ? 'on' : ''}${p.repairT > 0 && i === p.repairs ? ' use' : ''}"></i>`).join('') + `<span>REPAIR</span>`;
    { const L = g.level, el = $('strike'), key = L.strikeReady ? 'R' : String(L.flares);
      if (el.dataset.k !== key) { el.dataset.k = key; el.className = L.strikeReady ? 'ready' : ''; el.innerHTML = L.strikeReady ? '<i class="on"></i><i class="on"></i><i class="on"></i><span>STRIKE READY</span>' : [0, 1, 2].map(i => `<i class="${i < L.flares ? 'on' : ''}"></i>`).join('') + '<span>FLARES</span>'; } }
    // special weapon: ammo pips, name, and a bar for the rail charge / bits time / bazooka reload
    { const A = g.arms, el = $('special'), key = A.kind ? `${A.kind}:${A.ammo}` : '';
      if (el.dataset.k !== key) { el.dataset.k = key; el.className = A.kind ? 'on' : '';
        el.innerHTML = A.kind ? Array.from({ length: SUB_INFO[A.kind].cap }, (_, i) => `<i class="${i < A.ammo ? 'on' : ''}"></i>`).join('') + `<span>${SUB_INFO[A.kind].short}</span><u><s></s></u>` : ''; }
      if (A.kind) { const f = A.kind === 'rail' ? A.charge : A.kind === 'bits' ? A.bitsT / 14 : A.kind === 'bazooka' ? 1 - A.cd / 1.1 : 1; const s = el.querySelector('s') as HTMLElement | null; if (s) s.style.width = `${Math.max(0, Math.min(1, f)) * 100}%`; el.classList.toggle('full', A.kind === 'rail' && A.charge >= 1); } }
    // radio typing
    this.rClock += dt;
    if (!this.radioText && this.radioQ.length) { if (this.rest > 0) this.rest -= dt; else this.nextLine(); }
    else if (!this.radioText && this.rest > 0) this.rest -= dt;
    if (this.radioText) {
      this.radioShown = Math.min(this.radioText.length, this.radioShown + dt * 55);
      $('radiotext').textContent = this.radioText.slice(0, Math.floor(this.radioShown));
      audio.radioTick(dt);
      this.radioT -= dt; if (this.radioT <= 0) this.nextLine();
    }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('banner').classList.remove('on'); }
    for (const f of this.feed) { f.t -= dt; f.el.style.opacity = String(Math.min(1, f.t)); }
    while (this.feed.length && this.feed[this.feed.length - 1].t <= 0) this.feed.pop()!.el.remove();
    this.drawGauge(g);
    this.drawEdges(g);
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
  // An armoured cockpit panel: armour + boost rings, the frame's damage outline, lock range, magazine strip, missile pod.
  private drawGauge(g: Game) {
    const p = g.p, c = this.gg, cv = this.gauge;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = 384, H = 128;
    if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const PH = '#9dffb4', OR = '#ff9a3c', DIM = 'rgba(157,255,180,.2)', RED = '#ff4a3a';
    // panel: chamfered armour plate, orange edge, screws, scanlines
    const ch = 14, pl = () => { c.beginPath(); c.moveTo(ch, 1); c.lineTo(W - 1, 1); c.lineTo(W - 1, H - ch); c.lineTo(W - ch, H - 1); c.lineTo(1, H - 1); c.lineTo(1, ch); c.closePath(); };
    pl(); const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(30,35,42,.86)'); gr.addColorStop(1, 'rgba(10,12,15,.9)'); c.fillStyle = gr; c.fill();
    c.lineWidth = 2; c.strokeStyle = '#3c434c'; c.stroke();
    c.strokeStyle = OR; c.lineWidth = 2; c.beginPath(); c.moveTo(1, ch + 22); c.lineTo(1, ch); c.lineTo(ch, 1); c.lineTo(ch + 60, 1); c.stroke();
    c.beginPath(); c.moveTo(W - 1, H - ch - 22); c.lineTo(W - 1, H - ch); c.lineTo(W - ch, H - 1); c.lineTo(W - ch - 60, H - 1); c.stroke();
    for (const [sx, sy] of [[W - 9, 9], [9, H - 9], [ch + 70, H - 9], [W - ch - 70, 9]]) { c.fillStyle = '#5a626c'; c.beginPath(); c.arc(sx, sy, 3, 0, 7); c.fill(); c.strokeStyle = '#1a1d22'; c.lineWidth = 1; c.beginPath(); c.moveTo(sx - 2, sy - 1); c.lineTo(sx + 2, sy + 1); c.stroke(); }
    c.save(); pl(); c.clip(); c.fillStyle = 'rgba(0,0,0,.22)'; for (let y = 2; y < H; y += 3) c.fillRect(0, y, W, 1); c.restore();
    c.shadowColor = PH; c.shadowBlur = 4;
    // armour ring
    const cx = 56, cy = 66, R = 38, a0 = Math.PI * 0.72, a1 = Math.PI * 2.28, frac = p.ap / p.maxAp;
    c.lineCap = 'butt'; c.lineWidth = 7; c.strokeStyle = DIM; c.beginPath(); c.arc(cx, cy, R, a0, a1); c.stroke();
    c.strokeStyle = frac < 0.3 ? (Math.floor(g.t * 4) % 2 ? RED : '#ffa0a0') : PH;
    c.beginPath(); c.arc(cx, cy, R, a0, a0 + (a1 - a0) * frac); c.stroke();
    c.shadowBlur = 0;
    for (let i = 0; i <= 10; i++) { const a = a0 + ((a1 - a0) * i) / 10; c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(cx + Math.cos(a) * (R - 4), cy + Math.sin(a) * (R - 4)); c.lineTo(cx + Math.cos(a) * (R + 4), cy + Math.sin(a) * (R + 4)); c.stroke(); }
    // boost heat: the inner ring cools from white through orange to red as the tank runs low
    const bf = p.boost / p.boostCap, hot = p.overheat > 0;
    c.lineWidth = 4; c.strokeStyle = DIM; c.beginPath(); c.arc(cx, cy, R - 10, a0, a1); c.stroke();
    c.strokeStyle = hot ? (Math.floor(g.t * 8) % 2 ? RED : '#ffd0c0') : bf > 0.5 ? (p.boosting ? '#ffffff' : '#bfefff') : bf > 0.25 ? OR : RED;
    c.beginPath(); c.arc(cx, cy, R - 10, a0, a0 + (a1 - a0) * (hot ? 1 - p.overheat / 1.3 : bf)); c.stroke();
    // where hits came from: red arcs on the outside
    for (const h of p.hurtDirs) {
      const sa = Math.atan2(Math.cos(h.a), Math.sin(h.a));
      c.strokeStyle = `rgba(255,50,40,${Math.min(1, h.t * 1.6)})`; c.lineWidth = 5; c.beginPath(); c.arc(cx, cy, R + 9, sa - 0.4, sa + 0.4); c.stroke();
    }
    c.textAlign = 'center'; c.fillStyle = '#eafff0'; c.font = '700 26px "Chakra Petch", Bahnschrift, sans-serif'; c.shadowColor = PH; c.shadowBlur = 6;
    c.fillText(String(Math.ceil(frac * 100)), cx, cy + 9);
    c.font = '9px "Share Tech Mono", Consolas, monospace'; c.fillStyle = PH; c.fillText('AP', cx, cy - 14);
    if (hot) { c.fillStyle = Math.floor(g.t * 8) % 2 ? RED : '#ffd0c0'; c.font = '700 10px "Share Tech Mono", Consolas, monospace'; c.fillText(`OVERHEAT ${p.overheat.toFixed(1)}`, cx, cy + 36); }
    else { c.fillStyle = bf > 0.5 ? PH : bf > 0.25 ? OR : RED; c.fillText('BOOST', cx, cy + 34); }
    c.shadowBlur = 0;
    // the frame's damage outline (seen from behind, like the chase camera)
    this.drawFrame(c, 124, 18, p, g.t);
    // right column
    const x0 = 176;
    c.textAlign = 'left'; c.shadowColor = PH; c.shadowBlur = 3;
    // lock distance + target bar
    c.strokeStyle = OR; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x0 + 6, 14); c.lineTo(x0, 14); c.lineTo(x0, 28); c.lineTo(x0 + 6, 28); c.stroke();
    const lk = p.lock;
    c.fillStyle = PH; c.font = '13px "Share Tech Mono", Consolas, monospace';
    c.fillText(lk ? `${Math.round(Math.hypot(lk.x - p.x, lk.z - p.z))} m` : '-- m', x0 + 10, 26);
    if (lk) { const f = lk.hp / lk.maxHp; for (let i = 0; i < 10; i++) { c.fillStyle = i / 10 < f ? PH : DIM; c.fillRect(x0 + 62 + i * 13, 17, 10, 7); } }
    // rifle: magazine strip (one block per five rounds) with a sweeping reload bar
    drawRifle(c, x0 + 6, 46, PH);
    c.font = '700 20px "Chakra Petch", Bahnschrift, sans-serif'; c.fillStyle = p.mag === 0 ? RED : '#eafff0'; c.textAlign = 'right';
    c.fillText(p.reloadT > 0 ? '--' : String(p.mag), x0 + 158, 53);
    c.font = '12px "Share Tech Mono", Consolas, monospace'; c.fillStyle = PH; c.textAlign = 'left'; c.fillText(`/ ${p.reserve}`, x0 + 162, 53);
    const blocks = Math.ceil(p.magMax / 5), bw = Math.min(8, (196 - blocks) / blocks), sy = 60;
    if (p.reloadT > 0) {
      const k = 1 - p.reloadT / (1.7 * (1 - p.st.reload / 100));
      c.fillStyle = 'rgba(255,154,60,.2)'; c.fillRect(x0 + 6, sy, blocks * (bw + 1), 8);
      c.fillStyle = OR; c.fillRect(x0 + 6, sy, blocks * (bw + 1) * Math.max(0, Math.min(1, k)), 8);
      c.font = '700 9px "Share Tech Mono", Consolas, monospace'; c.fillStyle = '#1a0e04'; c.shadowBlur = 0; c.fillText('RELOAD', x0 + 10, sy + 7.5);
    } else for (let i = 0; i < blocks; i++) { const left = p.mag - i * 5; c.fillStyle = left >= 5 ? PH : left > 0 ? OR : DIM; c.fillRect(x0 + 6 + i * (bw + 1), sy, bw, 8); }
    // missiles: six tubes like the shoulder pod, filling as the launcher cools
    const ready = Math.max(0, Math.min(1, 1 - p.misCd / (2.4 * (1 - p.st.misCd / 100))));
    c.shadowColor = OR;
    for (let i = 0; i < 6; i++) {
      const tx = x0 + 6 + (i % 3) * 14, ty = 82 + Math.floor(i / 3) * 14, has = i < p.missiles;
      c.strokeStyle = has ? OR : 'rgba(255,154,60,.3)'; c.lineWidth = 1.2; c.strokeRect(tx, ty, 11, 11);
      if (has) { c.fillStyle = ready >= 1 ? OR : 'rgba(255,154,60,.35)'; const f = ready >= 1 ? 1 : ready; c.fillRect(tx + 2, ty + 2 + 7 * (1 - f), 7, 7 * f); }
    }
    c.font = '700 9px "Share Tech Mono", Consolas, monospace'; c.fillStyle = OR; c.fillText(ready >= 1 && p.missiles > 0 ? 'MSL READY' : 'MSL', x0 + 52, 92);
    c.font = '700 16px "Chakra Petch", Bahnschrift, sans-serif'; c.textAlign = 'right';
    c.fillText(String(p.missiles), x0 + 158, 107); c.font = '12px "Share Tech Mono", Consolas, monospace'; c.textAlign = 'left'; c.fillText('/ 60', x0 + 162, 107);
    c.shadowBlur = 0;
  }
  /** A small KESTREL schematic: each part green, amber, then red as it takes hits. */
  private drawFrame(c: CanvasRenderingContext2D, x: number, y: number, p: Game['p'], t: number) {
    const col = (v: number) => v < 0.33 ? '#9dffb4' : v < 0.66 ? '#ffc040' : (v > 0.9 && Math.floor(t * 5) % 2 ? '#ff9080' : '#ff4a3a');
    const d = p.frameDmg;
    const part = (v: number, pts: number[]) => { c.beginPath(); c.moveTo(x + pts[0], y + pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(x + pts[i], y + pts[i + 1]); c.closePath(); c.strokeStyle = col(v); c.lineWidth = 1.4; c.globalAlpha = 0.22; c.fillStyle = col(v); c.fill(); c.globalAlpha = 1; c.stroke(); };
    c.shadowColor = '#9dffb4'; c.shadowBlur = 3;
    part(d.head, [19, 0, 27, 0, 29, 8, 17, 8]);                         // head
    part(d.torso, [13, 11, 33, 11, 31, 33, 15, 33]);                     // chest
    part(d.pack, [16, 14, 30, 14, 29, 28, 17, 28]);                      // backpack (drawn over the chest, seen from behind)
    part(d.armR, [1, 11, 11, 11, 11, 18, 9, 40, 3, 40, 1, 18]);          // rifle arm (left on screen from behind)
    part(d.armL, [35, 11, 45, 11, 45, 18, 43, 40, 37, 40, 35, 18]);
    part(d.legs, [14, 36, 22, 36, 21, 62, 12, 62]); part(d.legs, [24, 36, 32, 36, 34, 62, 25, 62]);
    c.shadowBlur = 0;
    c.font = '8px "Share Tech Mono", Consolas, monospace'; c.fillStyle = 'rgba(157,255,180,.7)'; c.textAlign = 'center'; c.fillText(this.frameCode, x + 23, y + 76);
  }

  // ---------------------------------------------------------------- danger: red arcs at the screen edge facing each shooter, vignette when low
  private edges = $('edges') as HTMLCanvasElement; private eg = this.edges.getContext('2d')!;
  private drawEdges(g: Game) {
    const p = g.p, cv = this.edges, W = window.innerWidth, H = window.innerHeight;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const c = this.eg; c.clearRect(0, 0, W, H);
    const low = !p.dead && p.ap / p.maxAp < 0.3;
    $('danger').style.opacity = low ? String(0.32 + Math.sin(g.t * 6) * 0.14) : '0';
    if (!p.hurtDirs.length) return;
    const rx = W / 2 - 10, ry = H / 2 - 10;
    c.lineCap = 'round';
    for (const h of p.hurtDirs) {
      // world direction to the shooter -> screen: x right, z towards the camera is down
      const sa = Math.atan2(Math.cos(h.a), Math.sin(h.a)), al = Math.min(1, h.t * 1.5);
      c.strokeStyle = `rgba(255,40,30,${al})`; c.shadowColor = '#ff2010'; c.shadowBlur = 24; c.lineWidth = 9;
      c.beginPath(); for (let k = -10; k <= 10; k++) { const a = sa + k * 0.025, x = W / 2 + Math.cos(a) * rx, y = H / 2 + Math.sin(a) * ry; if (k === -10) c.moveTo(x, y); else c.lineTo(x, y); } c.stroke();
    }
    c.shadowBlur = 0;
  }

  // ---------------------------------------------------------------- lock reticle and the target's plate
  private v = new THREE.Vector3();
  private toScreen(x: number, y: number, z: number, cam: THREE.Camera): [number, number, boolean] {
    this.v.set(x, y, z).project(cam);
    return [(this.v.x * 0.5 + 0.5) * window.innerWidth, (-this.v.y * 0.5 + 0.5) * window.innerHeight, this.v.z < 1];
  }
  private lockId = -1; private lockT = 9;
  private drawLock(g: Game, cam: THREE.Camera) {
    const lk = g.p.lock;
    if (!lk || g.p.dead) { this.reticle.style.opacity = '0'; this.plate.style.opacity = '0'; this.lockId = -1; return; }
    if (lk.id !== this.lockId) { this.lockId = lk.id; this.lockT = 0; } // 0.26.3: no lock-on ping (Philip)
    this.lockT += 1 / 60;
    const h = lk.kind === 'boss' ? 4 : lk.kind === 'drone' ? 2.2 : lk.kind === 'crawler' ? 1.4 : lk.kind === 'elite' ? 2.4 : 1.8;
    const [sx, sy] = this.toScreen(lk.x, h + (lk.alt ?? 0), lk.z, cam); // 0.24.0: gunships fly at alt
    // brackets start wide and close on the target, like an anime lock-on
    const snap = Math.min(1, this.lockT / 0.22), ease = 1 - Math.pow(1 - snap, 3);
    const size = (lk.kind === 'boss' ? 110 : lk.kind === 'elite' ? 76 : 58) * Math.min(1.4, window.innerHeight / 800) * (1 + (1 - ease) * 1.6);
    this.reticle.classList.toggle('mis', g.p.misCd <= 0 && g.p.missiles > 0 && snap >= 1);
    this.reticle.style.opacity = '1';
    if (this.reticle.classList.contains('hard') !== !!g.p.hard) { this.reticle.classList.toggle('hard', !!g.p.hard); (this.reticle.querySelector('.lk') as HTMLElement).textContent = g.p.hard ? 'LOCKED ON' : 'LOCK'; }
    this.reticle.style.transform = `translate(${sx - size / 2}px, ${sy - size / 2}px)`;
    this.reticle.style.width = this.reticle.style.height = size + 'px';
    this.reticle.classList.remove('r0', 'r1', 'r2', 'r3'); this.reticle.classList.add('r' + lk.rank); this.reticle.classList.toggle('snap', snap < 1);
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
    this.drawRadar(g);
    this.big.style.display = g.mapOpen ? 'block' : 'none';
    if (g.mapOpen) {
      if (this.big.width !== window.innerWidth || this.big.height !== window.innerHeight) { this.big.width = window.innerWidth; this.big.height = window.innerHeight; }
      this.drawMap(this.bg, this.big, g, Math.min(window.innerWidth, window.innerHeight) / 260, true);
    }
  }
  /** The minimap as a round radar: fogged zone, a sweep that lights foes as it passes, the objective chevron at the rim. */
  private drawRadar(g: Game) {
    const c = this.mg, cv = this.mini, W = g.world, p = g.p, D = cv.width, R = D / 2 - 3, s = 1.6 * (1 + g.level.storm);
    c.clearRect(0, 0, D, D);
    c.save(); c.beginPath(); c.arc(D / 2, D / 2, R, 0, 7); c.clip();
    const bgr = c.createRadialGradient(D / 2, D / 2, 0, D / 2, D / 2, R); bgr.addColorStop(0, 'rgba(8,24,16,.78)'); bgr.addColorStop(1, 'rgba(2,8,6,.9)'); c.fillStyle = bgr; c.fillRect(0, 0, D, D);
    const px = (p.x - W.minX) / CELL, pz = (W.maxZ - p.z) / CELL;
    c.save(); c.translate(D / 2 - px * s, D / 2 - pz * s); c.globalAlpha = 0.8; c.drawImage(this.fogImg!, 0, 0, W.nx * s, W.nz * s); c.restore();
    // green phosphor tint over the zone
    c.globalCompositeOperation = 'multiply'; c.fillStyle = '#7dffa0'; c.fillRect(0, 0, D, D); c.globalCompositeOperation = 'source-over';
    // range rings and cross hairs
    c.strokeStyle = 'rgba(157,255,180,.22)'; c.lineWidth = 1;
    for (const r of [R / 3, (R * 2) / 3]) { c.beginPath(); c.arc(D / 2, D / 2, r, 0, 7); c.stroke(); }
    c.beginPath(); c.moveTo(D / 2, 4); c.lineTo(D / 2, D - 4); c.moveTo(4, D / 2); c.lineTo(D - 4, D / 2); c.stroke();
    // the sweep: a bright leading line with a fading wedge behind it
    const sw = sweepAt(g.t);
    for (let i = 0; i < 14; i++) { const a = sw - i * 0.05; c.fillStyle = `rgba(157,255,180,${0.16 * (1 - i / 14)})`; c.beginPath(); c.moveTo(D / 2, D / 2); c.arc(D / 2, D / 2, R, a - 0.05, a); c.closePath(); c.fill(); }
    c.strokeStyle = 'rgba(200,255,215,.85)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(D / 2, D / 2); c.lineTo(D / 2 + Math.cos(sw) * R, D / 2 + Math.sin(sw) * R); c.stroke();
    const toR = (x: number, z: number): [number, number] => [D / 2 + (x - p.x) / CELL * s, D / 2 - (z - p.z) / CELL * s];
    // loot as faint dots, foes blink when the sweep passes them
    for (const l of g.loot) { const [x, y] = toR(l.x, l.z); c.fillStyle = l.kind === 'part' ? GRADE_COL[l.grade] : '#ffc060'; c.globalAlpha = 0.7; c.fillRect(x - 1, y - 1, 2, 2); }
    for (const e of g.foes as Enemy[]) {
      if (e.dead) continue;
      const [x, y] = toR(e.x, e.z), dx = x - D / 2, dy = y - D / 2; if (dx * dx + dy * dy > R * R) continue;
      let since = sw - Math.atan2(dy, dx); since = ((since % 6.2832) + 6.2832) % 6.2832;
      c.globalAlpha = Math.max(0.12, Math.exp(-since * 0.9));
      c.fillStyle = e.kind === 'crate' ? '#60ffb0' : ['#ff4a50', '#6a9cff', '#ffd84a', '#ff8a3a'][e.rank];
      c.beginPath(); c.arc(x, y, e.rank >= 2 || e.kind === 'boss' ? 3.5 : 2.2, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    c.restore();
    // rim, north tick and the objective chevron
    c.strokeStyle = 'rgba(157,255,180,.6)'; c.lineWidth = 2; c.beginPath(); c.arc(D / 2, D / 2, R, 0, 7); c.stroke();
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832, l = i % 6 === 0 ? 6 : 3; c.strokeStyle = 'rgba(157,255,180,.45)'; c.lineWidth = 1; c.beginPath(); c.moveTo(D / 2 + Math.cos(a) * R, D / 2 + Math.sin(a) * R); c.lineTo(D / 2 + Math.cos(a) * (R - l), D / 2 + Math.sin(a) * (R - l)); c.stroke(); }
    c.fillStyle = '#9dffb4'; c.font = '700 9px "Share Tech Mono", Consolas, monospace'; c.textAlign = 'center'; c.fillText('N', D / 2, 14);
    const obj = g.checkpoint ? W.exit : W.waypoint;
    { const [ox, oy] = toR(obj.x, obj.z), dx = ox - D / 2, dy = oy - D / 2, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      const rr = Math.min(d, R - 9), X = D / 2 + Math.cos(a) * rr, Y = D / 2 + Math.sin(a) * rr;
      c.save(); c.translate(X, Y); c.rotate(a); c.fillStyle = '#ff9a3c'; c.shadowColor = '#ff9a3c'; c.shadowBlur = 6;
      c.beginPath(); c.moveTo(6, 0); c.lineTo(-4, -5); c.lineTo(-1, 0); c.lineTo(-4, 5); c.closePath(); c.fill(); c.restore(); }
    // the player: an arrow pointing where the frame faces
    c.save(); c.translate(D / 2, D / 2); c.rotate(Math.atan2(Math.cos(p.yaw), Math.sin(p.yaw)) + Math.PI / 2);
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -6); c.lineTo(4.2, 4.8); c.lineTo(0, 2.4); c.lineTo(-4.2, 4.8); c.closePath(); c.fill(); c.restore();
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
export interface MenuItem { label: string; act: () => void; value?: () => string; left?: () => void; right?: () => void;
  /** 0.15.0: shown in the info panel while this item is selected, and a hook when it becomes selected. */
  info?: () => string; hover?: () => void; cls?: string }

export class Menu {
  el = $('menu');
  private items: MenuItem[] = [];
  private sel = 0;
  private btns: HTMLElement[] = [];
  open = false;
  show(title: string, sub: string, items: MenuItem[], cls = '', extra = '') {
    this.items = items; this.sel = 0; this.open = true;
    this.el.className = 'on ' + cls;
    const info = items.some(it => it.info);
    this.el.innerHTML = `<div class="mtitle">${title}</div>${sub ? `<div class="msub">${sub}</div>` : ''}${extra}<div class="mbody"><div class="mlist"></div>${info ? '<div class="minfo"></div>' : ''}</div>`;
    const list = this.el.querySelector('.mlist')!;
    this.btns = items.map((it, i) => {
      const b = document.createElement('div'); b.className = 'mitem' + (it.cls ? ' ' + it.cls : '');
      b.innerHTML = `<span>${it.label}</span>${it.value ? `<em>${it.value()}</em>` : ''}`;
      b.addEventListener('pointerenter', e => { if ((e as PointerEvent).pointerType === 'mouse' && this.sel !== i) { this.sel = i; this.paint(); audio.play('tick'); } });
      b.addEventListener('click', () => { this.sel = i; this.choose(); });
      list.appendChild(b); return b;
    });
    this.paint();
  }
  hide() { this.open = false; this.el.className = ''; this.el.innerHTML = ''; }
  refresh() { this.paint(); }
  select(i: number) { this.sel = Math.max(0, Math.min(this.items.length - 1, i)); this.paint(); this.btns[this.sel]?.scrollIntoView({ block: 'nearest' }); }
  private paint() {
    this.btns.forEach((b, i) => { b.classList.toggle('sel', i === this.sel); const it = this.items[i]; if (it.value) b.querySelector('em')!.textContent = it.value(); });
    const it = this.items[this.sel]; if (!it) return;
    const box = this.el.querySelector('.minfo') as HTMLElement | null; if (box) { const h = it.info ? it.info() : ''; box.innerHTML = h; box.classList.toggle('empty', !h); }
    it.hover?.();
  }
  private choose() { const it = this.items[this.sel]; audio.unlock(); audio.play('chime'); it.act(); if (this.open) this.paint(); }
  input(m: MenuInput, onBack?: () => void) {
    if (!this.open) return;
    if (m.dy) { this.sel = (this.sel + m.dy + this.items.length) % this.items.length; audio.play('tick'); this.paint(); this.btns[this.sel]?.scrollIntoView({ block: 'nearest' }); }
    const it = this.items[this.sel];
    if (m.dx && (it.left || it.right)) { (m.dx < 0 ? it.left : it.right)?.(); audio.play('tick'); this.paint(); }
    else if (m.confirm) this.choose();
    else if (m.back && onBack) { audio.play('tick'); onBack(); }
  }
}
