// The OVA opening, played on NEW SORTIE (any button skips):
//  1 cockpit boot-up: Mira's eyes (ChatGPT painting), the screens wake, ALL GREEN
//  2 the Halcyon's launch deck (Blender set): eye camera ignites, crew wave it on, lights go green, catapult
//  3 re-entry: the pod falls red-hot over the Dry Sea, the shell blows, the Kestrel free-falls and brakes
//  4 it lands on a Sable patrol: one GRAUL crushed, slow-motion first cut on the next
//  5 freeze frame: a painted still and the episode card
import * as THREE from 'three';
import eyesImg from '../art/ui/mira_eyes.jpg';
import faceImg from '../art/ui/mira.jpg';
import type { Game, Enemy } from './game';
import { HERO, nightSky } from './game';
import { Mech } from './render/mechs';
import { Fx } from './render/fx';
import { cine } from './render/models';
import type { Post } from './render/post';
import { audio } from './audio/audio';

const $ = (id: string) => document.getElementById(id)!;
const ease = (k: number) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
const T = { boot: 1.6, hangar: 6.4, eye: 6.9, wide: 8.0, launch: 10.6, pod: 12.3, blow: 14.6, land: 16.8, card: 19.6, end: 22.8 };
const BOOT_LINES = ['AV-7 KESTREL  SYSTEM START', 'REACTOR ............ OK', 'FIRE CONTROL ....... OK', 'BEAM SABER ......... OK', 'THRUSTERS .......... OK', '<b>ALL GREEN</b>'];
type Phase = 'black' | 'boot' | 'hangar' | 'pod' | 'land' | 'card' | 'done';

interface Flying { o: THREE.Object3D; v: THREE.Vector3; spin: THREE.Vector3 }

export class Opening {
  t = 0; phase: Phase = 'black'; landed = false;
  private hs = new THREE.Scene(); private hfx: Fx; private hm: Mech; private shuttle: THREE.Object3D | null = null;
  private crew: THREE.Object3D[] = []; private lls: { m: THREE.MeshBasicMaterial; z: number }[] = []; private redL: THREE.PointLight[] = [];
  private pod: THREE.Object3D | null = null; private podGlow: THREE.MeshBasicMaterial | null = null; private flying: Flying[] = [];
  private podPos = new THREE.Vector3(); private podVel = new THREE.Vector3(); private fallFrom = new THREE.Vector3();
  private L = new THREE.Vector3(); private patrol: Enemy[] = []; private victim: Enemy | null = null;
  private slowT = 0; private cutDone = false; private subT = 0; private lastLine = -1; private said = new Set<string>();
  private camFrom = new THREE.Vector3(); private look = new THREE.Vector3(); private v = new THREE.Vector3();
  constructor(private game: Game, private camera: THREE.PerspectiveCamera, private post: Post, private CAM: THREE.Vector3, env: THREE.Texture | null, private quality: 'high' | 'low', private lite: boolean, renderer: THREE.WebGLRenderer, private done: (landed: boolean) => void) {
    // ---- the launch deck
    const hs = this.hs; hs.background = nightSky(); hs.environment = env; hs.environmentIntensity = 0.12;
    hs.fog = new THREE.Fog(0x05060c, 40, 140);
    hs.add(new THREE.HemisphereLight(0x5a6a90, 0x141416, 0.9));
    const hangar = cine('hangar');
    if (hangar) {
      hs.add(hangar);
      hangar.traverse(o => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        if (/^ll[LR]\d/.test(m.name)) { const mat = new THREE.MeshBasicMaterial({ color: 0xff2010 }); m.material = mat; m.getWorldPosition(this.v); this.lls.push({ m: mat, z: this.v.z }); }
        else if (/^lamp|^ctrl/.test(m.name)) m.material = new THREE.MeshBasicMaterial({ color: /^ctrl/.test(m.name) ? 0x60ffb0 : 0xfff0d8 });
      });
    } else {
      // fallback deck if the set failed to load
      const f = new THREE.Mesh(new THREE.BoxGeometry(16, 0.3, 64), new THREE.MeshStandardMaterial({ color: 0x3a3e46 })); f.position.set(0, -0.15, 26); hs.add(f);
    }
    if (lite) {
      // light version (touch devices): every light costs every pixel, so 2 lights and a brighter sky fill instead of 8
      hs.add(new THREE.HemisphereLight(0x5a6a90, 0x141416, 0.6));
      const key = new THREE.PointLight(0xffe6c8, 140, 70, 1.2); key.position.set(2, 10, 6); hs.add(key);
      const red = new THREE.PointLight(0xff2010, 45, 40, 1.4); red.position.set(0, 2, 20); hs.add(red); this.redL.push(red);
    } else {
      for (let i = 0; i < 5; i++) { const l = new THREE.PointLight(0xffe6c8, 55, 26, 1.5); l.position.set(0, 9, -2 + i * 13); hs.add(l); }
      for (const sx of [-1, 1]) { const l = new THREE.PointLight(0xff2010, 30, 30, 1.6); l.position.set(sx * 6, 2, 20); hs.add(l); this.redL.push(l); }
      const spot = new THREE.SpotLight(0xcfe0ff, 260, 40, 0.42, 0.6, 1.4); spot.position.set(3, 12, 10); spot.target.position.set(0, 2, 2); hs.add(spot, spot.target);
    }
    this.shuttle = cine('shuttle'); if (this.shuttle) { this.shuttle.position.set(0, 0, 2); hs.add(this.shuttle); }
    for (const [name, x, z, ry] of [['crewA', -4.2, 7, 0.5], ['crewB', 4.6, 10, -0.8], ['crewA', 5.2, 4, -1.9]] as const) {
      const c = cine(name); if (!c) continue; c.position.set(x, 0, z); c.rotation.y = ry; hs.add(c); this.crew.push(c);
      c.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && /wand/.test(m.name)) m.material = new THREE.MeshBasicMaterial({ color: 0xff9a30 }); });
    }
    this.hm = new Mech('kestrel', HERO); this.hm.root.position.set(0, 0.45, 2); hs.add(this.hm.root);
    this.hfx = new Fx(hs, lite ? 'low' : quality); this.hfx.setScale(game.fx.boom.mat.uniforms.uScale.value);
    // ---- the drop site and the patrol waiting on it
    this.L.set(game.p.x, 0, game.p.z);
    // ---- the overlay
    ($('opEyes') as HTMLImageElement).src = eyesImg; ($('opFace') as HTMLImageElement).src = faceImg;
    $('opening').className = 'on'; $('opBoot').innerHTML = ''; $('opSub').textContent = '';
    $('cine').classList.add('on'); $('cinetext').innerHTML = '';
    this.makePod();
    // compile every shader now, while the screen is still black, instead of stalling at each cut
    try { renderer.compile(hs, camera); renderer.compile(game.scene, camera); } catch { /* compile is only a head start */ }
    if (this.pod) this.pod.visible = false;
    game.p.mech.root.visible = false; game.p.inv = 999;
    audio.song(null);
  }

  private makePod() {
    const g = this.game;
    this.pod = cine('pod');
    if (this.pod) {
      g.scene.add(this.pod); this.pod.position.set(this.L.x, 0, this.L.z + 30);
      this.pod.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.name === 'podglow') { this.podGlow = new THREE.MeshBasicMaterial({ color: 0xff5010, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); m.material = this.podGlow; } else if (m.isMesh) { const mm = (m.material as THREE.MeshStandardMaterial).clone(); mm.emissive = new THREE.Color(0x401008); m.material = mm; } });
    }
  }

  private sub(id: string, who: string, line: string) {
    if (this.said.has(id)) return; this.said.add(id);
    const el = $('opSub'); el.innerHTML = `<i>${who}</i>${line}`; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); this.subT = 2.6;
  }
  private flash(k = 1) { const f = $('opFlash'); f.style.transition = 'none'; f.style.opacity = String(k); void f.offsetWidth; f.style.transition = 'opacity .45s'; f.style.opacity = '0'; }
  private once(id: string) { if (this.said.has(id)) return false; this.said.add(id); return true; }

  /** Returns false once the opening is over. */
  update(dt: number, skip: boolean): boolean {
    if (this.phase === 'done') return false;
    if (skip && this.t > 0.4) { this.finish(true); return false; }
    this.t += dt; const t = this.t;
    if (this.subT > 0) { this.subT -= dt; if (this.subT <= 0) $('opSub').classList.remove('show'); }
    // ---------------- 0: a black card with the setting
    if (t < T.boot) {
      if (this.once('card0')) { $('cinetext').innerHTML = 'MERIDIAN YEAR 0211 · THE SABLE DIRECTORATE HOLDS THE DRY SEA'; $('cinetext').style.opacity = '1'; }
      this.renderBlack(); return true;
    }
    // ---------------- 1: cockpit boot-up over Mira's eyes
    if (t < T.hangar) {
      if (this.phase !== 'boot') { this.phase = 'boot'; $('cinetext').style.opacity = '0'; $('opEyes').classList.add('on'); audio.play('boot', 0.7); }
      const k = (t - T.boot) / (T.hangar - T.boot);
      ($('opEyes') as HTMLElement).style.transform = `scale(${1.04 + k * 0.1})`;
      // the screens wake one line at a time, with a flicker
      const n = Math.min(BOOT_LINES.length, Math.floor((t - T.boot - 0.4) / 0.62) + 1);
      if (n !== this.lastLine && n > 0) { this.lastLine = n; $('opBoot').innerHTML = BOOT_LINES.slice(0, n).map(l => `<div>${l}</div>`).join(''); audio.play(n === BOOT_LINES.length ? 'rare' : 'tick', n === BOOT_LINES.length ? 0.6 : 0.5, 1.3); }
      $('opBoot').style.opacity = String(0.75 + Math.random() * 0.25);
      if (t > T.boot + 1.2) this.sub('m0', 'MIRA', 'Kestrel, all green. Ready when you are, Halcyon.');
      this.renderBlack(); return true;
    }
    // ---------------- 2: the launch deck
    if (t < T.pod) { this.updateHangar(dt, t); return true; }
    // ---------------- 3: re-entry over the Dry Sea
    if (t < T.land || !this.landed) { this.updatePod(dt, t); return true; }
    // ---------------- 4: the landing and the first cut
    if (t < T.card) { this.updateLand(dt, t); return true; }
    // ---------------- 5: the episode card
    if (t < T.end) { this.updateCard(dt, t); return true; }
    this.finish(false); return false;
  }

  private renderBlack() { this.post.render(this.hs, this.camera, this.t); this.camera.position.set(0, -500, 0); this.camera.lookAt(0, -600, 1); }

  private updateHangar(dt: number, t: number) {
    const m = this.hm, cam = this.camera, sh = this.shuttle;
    if (this.phase !== 'hangar') {
      this.phase = 'hangar'; $('opEyes').classList.remove('on'); $('opBoot').innerHTML = ''; this.flash(0.9);
      cam.near = 0.3; cam.updateProjectionMatrix(); audio.play('door', 0.6, 0.8); audio.song('title');
    }
    this.hfx.begin();
    // the launch: the shuttle runs the rail with the frame crouched on it
    const lt = Math.max(0, t - T.launch), z = 2 + 0.5 * 46 * lt * lt;
    if (sh) sh.position.z = z;
    m.root.position.set(0, 0.45, z);
    m.crouch = t > T.launch - 0.8 ? 1 : 0;
    // the pilot's in: the cockpit hatch swings shut just before the eyes light
    if (this.once('hatchOpen')) m.setHatch(1, true);
    m.setHatch(t < T.eye + 0.5 ? 1 : 0);
    if (t >= T.eye + 0.5 && this.once('hatch')) { audio.play('door', 0.5, 1.3); audio.play('thud', 0.4, 1.4); }
    m.animate(dt, lt > 0 ? 20 : 0, lt > 0, 0, 0);
    if (lt > 0) { m.flare = 1; for (const f of m.flames) f.scale.set(1.5, 2.6, 1.5); }
    // eye camera: dark until it ignites
    const eyesOn = t > T.eye;
    for (const e of m.eyes) e.visible = eyesOn; for (const h of m.halos) h.visible = eyesOn;
    m.root.updateMatrixWorld(true); m.head.getWorldPosition(this.v);
    const head = this.v.clone();
    if (eyesOn && this.once('eye')) {
      audio.play('lock', 0.8, 0.7); audio.play('zap', 0.4, 0.6);
      this.hfx.cross.emit(head.x, head.y + 0.1, head.z + 0.5, 0, 0, 0, 0.5, 6, 10, 0xd8ffe0, 0x60ff90, 1, 0, 0, 0);
      this.hfx.glow.emit(head.x, head.y + 0.1, head.z + 0.5, 0, 0, 0, 0.4, 2.2, 4, 0xffffff, 0x7dff9a, 1);
      this.hfx.flashLight(head.x, head.y, head.z + 1.5, 0x7dff9a, 20, 0.6);
    }
    // crew wave it on; the launch lights go green down the deck, near to far
    for (const c of this.crew) for (const a of c.children) if (/arm/.test(a.name)) a.rotation.x = Math.PI * 0.85 + Math.sin(t * 7 + (a.name.endsWith('L') ? 0 : 1.4)) * 0.5;
    const greenUpTo = t < T.wide + 0.4 ? -1 : 6 + (t - T.wide - 0.4) * 22;
    for (const l of this.lls) l.m.color.setHex(l.z <= greenUpTo ? 0x30ff70 : (Math.sin(t * 9) > 0 ? 0xff2010 : 0x601008));
    for (const l of this.redL) l.color.setHex(greenUpTo > 30 ? 0x30ff70 : 0xff2010);
    if (t > T.wide + 0.3) this.sub('o0', 'CHIEF OKAFOR', 'Catapult is hot. Deck crew clear. Kestrel, you are go.');
    if (t > T.launch - 0.9 && this.once('launchcall')) { this.sub('o1', 'CHIEF OKAFOR', 'Kestrel, LAUNCH!'); audio.play('catapult', 1); }
    if (lt > 0) {
      // rail sparks, blast smoke off the deflector, the frame's jets at full
      for (let i = 0; i < (this.lite ? 1 : 3); i++) this.hfx.glow.emit((Math.random() - 0.5) * 0.6, 0.15, z - 1.8, (Math.random() - 0.5) * 6, 1 + Math.random() * 3, -10 - Math.random() * 10, 0.4, 0.35, 0.1, 0xffe0a0, 0xff6010, 1, 1, -14);
      for (const f of m.flames) { f.getWorldPosition(this.v); this.hfx.thrust(this.v.x, this.v.y, this.v.z, 0, -8, 0, -1, 1); }
      if (Math.random() < (this.lite ? 0.3 : 0.6)) this.hfx.cel.emit((Math.random() - 0.5) * 4, 0.5, z - 3, (Math.random() - 0.5) * 3, 1.5, -3, 1.6, 1.4, 4, 0xd8d4d0, 0x6a6670, 0.7, 1.2, 0.2);
      if (this.once('launchboom')) { this.hfx.flashLight(0, 2, z, 0x9fd8ff, 30, 0.5); }
    }
    // cameras: the eye close-up, the wide deck, the chase out of the bay
    if (t < T.wide) {
      const k = ease((t - T.hangar) / (T.wide - T.hangar));
      cam.position.set(head.x + 1.6 - k * 0.8, head.y - 0.3 - k * 0.2, head.z + 5.6 - k * 1.4);
      cam.lookAt(head.x, head.y + 0.05, head.z);
    } else if (lt <= 0) {
      const k = ease((t - T.wide) / (T.launch - T.wide));
      cam.position.set(7.5 - k * 2, 2.0 + k * 0.6, 15 - k * 2);
      cam.lookAt(0, 2.6, 3 + k * 2);
    } else {
      cam.position.set(2.2, 2.4 + lt * 0.8, z - 8 - lt * 4);
      cam.lookAt(0, 2.8, z + 10);
    }
    if (lt > 0) { const s = 0.12 * Math.min(1, lt * 2); cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; }
    this.hfx.update(dt); this.hfx.end(dt);
    this.hfx.cam.copy(cam.position); this.post.fx = this.hfx;
    if (t > T.pod - 0.15 && this.once('cut')) this.flash(1);
    this.post.render(this.hs, cam, t);
  }

  private startPod() {
    const g = this.game, p = g.p, L = this.L;
    this.phase = 'pod';
    this.camera.near = 1; this.camera.updateProjectionMatrix();
    // the patrol on the drop site: one right under the landing, two more just ahead
    this.victim = g.spawn('grunt', L.x + 0.3, L.z - 0.9, 0, 980);
    this.patrol = [g.spawn('grunt', L.x - 6, L.z - 7, 0, 980), g.spawn('grunt', L.x + 6.5, L.z - 9, 0, 980)];
    for (const e of [this.victim, ...this.patrol]) { e.yaw = Math.PI; e.hx = e.x; e.hz = e.z; }
    // park the (hidden) Kestrel behind the drop site until it lands
    p.x = L.x; p.z = L.z + 46; p.vx = p.vz = 0;
    if (this.pod) this.pod.visible = true;
    this.podPos.set(L.x + 46, 150, L.z - 70); this.podVel.set(-26, -44, 38).multiplyScalar(0.95);
    audio.play('surge', 0.8, 0.6); audio.song('zone');
    this.sub('o2', 'CHIEF OKAFOR', 'Re-entry looks good. Shell separation on my mark.');
  }

  private updatePod(dt: number, t: number) {
    const g = this.game, p = g.p, cam = this.camera, L = this.L;
    if (this.phase !== 'pod') this.startPod();
    g.p.inv = 999;
    g.update(dt, NONE);
    const blown = t >= T.blow;
    if (!blown) {
      // the pod falls red-hot on a long diagonal, trailing fire and smoke
      this.podPos.addScaledVector(this.podVel, dt);
      if (this.pod) {
        this.pod.position.copy(this.podPos);
        this.pod.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.podVel.clone().normalize());
        this.pod.rotateY(t * 0.6);
      }
      if (this.podGlow) this.podGlow.opacity = 0.7 + Math.random() * 0.3;
      const dir = this.podVel.clone().normalize(), hx = this.podPos.x + dir.x * 0.3, hy = this.podPos.y + dir.y * 0.3, hz = this.podPos.z + dir.z * 0.3;
      for (let i = 0; i < (this.lite ? 1 : 3); i++) g.fx.fire.emit(hx + (Math.random() - 0.5) * 3, hy + (Math.random() - 0.5) * 2, hz + (Math.random() - 0.5) * 3, -this.podVel.x * 0.35, -this.podVel.y * 0.35, -this.podVel.z * 0.35, 0.35 + Math.random() * 0.2, 3, 1.2, 0xfff0a0, 0xd03010, 1, 1.5, 0);
      g.fx.glow.emit(hx, hy, hz, 0, 0, 0, 0.1, 9, 6, 0xffb060, 0xff4010, 0.8);
      if (Math.random() < (this.lite ? 0.4 : 0.8)) g.fx.cel.emit(this.podPos.x - dir.x * 4, this.podPos.y - dir.y * 4, this.podPos.z - dir.z * 4, -this.podVel.x * 0.1, -this.podVel.y * 0.1, -this.podVel.z * 0.1, 2.2 + Math.random(), 2.4, 6, 0x6a5a5a, 0x2a2630, 0.8, 0.6, 0.1);
      // camera: flying alongside, the moon and the Dry Sea beyond
      const pk = (t - T.pod) / (T.blow - T.pod);
      cam.position.set(this.podPos.x - 19 + pk * 4, this.podPos.y + 1 + pk * 6, this.podPos.z + 14 - pk * 2);
      cam.lookAt(this.podPos.x + this.podVel.x * 0.02, this.podPos.y + 1 + this.podVel.y * 0.02, this.podPos.z + this.podVel.z * 0.02);
      cam.position.x += (Math.random() - 0.5) * 0.25; cam.position.y += (Math.random() - 0.5) * 0.25;
      if (t > T.blow - 1.1) this.sub('o3', 'CHIEF OKAFOR', 'Mark!');
      this.camFrom.copy(cam.position);
    } else {
      if (this.once('blow')) this.blowShell();
      const k = Math.min(1, (t - T.blow) / (T.land - T.blow));
      // free fall to the drop site, wings spread, then the jets brake hard
      const y = this.fallFrom.y * (1 - k) * (1 - k), hk = ease(k * 1.15);
      const x = this.fallFrom.x + (L.x - this.fallFrom.x) * hk, z = this.fallFrom.z + (L.z - this.fallFrom.z) * hk;
      const m = p.mech; m.root.visible = true; m.root.position.set(x, y, z); m.root.rotation.y = Math.PI * (1 - hk) + 0;
      const brake = k > 0.6;
      m.animate(dt, 0, true, 0, 0); m.flare = Math.max(m.flare, brake ? 1 : 0.3);
      for (const f of m.flames) f.scale.set(1.2 + (brake ? 0.5 : 0), 1.6 + (brake ? 1.4 : 0), 1.2 + (brake ? 0.5 : 0));
      if (Math.random() < 0.8) g.fx.thrust(x, y + 1.5, z + 0.5, 0, 0);
      if (brake && y < 14) for (let i = 0; i < (this.lite ? 1 : 3); i++) { const a = Math.random() * 6.28; g.fx.dust(L.x + Math.sin(a) * 2, L.z + Math.cos(a) * 2, Math.sin(a) * 10, Math.cos(a) * 10, 1.1); }
      if (brake && this.once('brake')) audio.play('dash', 0.9, 0.7);
      // the flying shell pieces
      for (const f of this.flying) { f.v.y -= 22 * dt; f.o.position.addScaledVector(f.v, dt); f.o.rotation.x += f.spin.x * dt; f.o.rotation.z += f.spin.z * dt; if (Math.random() < (this.lite ? 0.15 : 0.4)) g.fx.cel.emit(f.o.position.x, f.o.position.y, f.o.position.z, 0, 0.5, 0, 1.2, 0.8, 2.4, 0x5a4e52, 0x2a2630, 0.7, 1, 0); }
      // camera: from beside the pod round to the play camera over the drop site
      const ck = ease((t - T.blow) / (T.land - T.blow - 0.25));
      const tx = L.x + this.CAM.x, ty = this.CAM.y, tz = L.z + this.CAM.z;
      cam.position.set(this.camFrom.x + (tx - this.camFrom.x) * ck, this.camFrom.y + (ty - this.camFrom.y) * ck, this.camFrom.z + (tz - this.camFrom.z) * ck);
      this.look.set(x + (L.x - x) * ck, y * (1 - ck), z + (L.z - 1 - z) * ck);
      cam.lookAt(this.look);
      if (k >= 1) this.touchdown();
    }
    g.fx.cam.copy(cam.position); this.post.fx = g.fx;
    this.post.mat.uniforms.uMood.value.copy(g.mood);
    this.post.render(g.scene, cam, t);
  }

  private blowShell() {
    const g = this.game, P = this.podPos;
    this.fallFrom.copy(P);
    g.fx.explode(P.x, P.y, P.z, 1.4, false); g.fx.flashLight(P.x, P.y, P.z, 0xffd080, 30, 0.5); audio.play('boom', 0.9, 1.2); this.flash(0.5);
    if (this.pod) {
      this.pod.updateMatrixWorld(true);
      const parts: THREE.Object3D[] = []; this.pod.traverse(o => { if (/^petal\d|^podcap/.test(o.name)) parts.push(o); });
      for (const o of parts) {
        g.scene.attach(o);
        const out = o.position.clone().sub(P); out.y = 0; out.normalize();
        this.flying.push({ o, v: new THREE.Vector3(out.x * 16, /cap/.test(o.name) ? 22 : 6 + Math.random() * 6, out.z * 16).addScaledVector(this.podVel, 0.4), spin: new THREE.Vector3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6) });
      }
      this.pod.visible = false;
    }
    this.sub('m1', 'MIRA', 'Shell away. Kestrel going in.');
  }

  private touchdown() {
    const g = this.game, p = g.p, L = this.L, m = p.mech;
    this.landed = true; this.phase = 'land'; this.t = Math.max(this.t, T.land);
    p.x = L.x; p.z = L.z; p.vx = p.vz = 0; p.yaw = p.aimYaw = Math.PI;
    m.root.position.set(L.x, 0, L.z); m.root.rotation.y = Math.PI; m.crouch = 1.4;
    for (const f of m.flames) f.scale.set(1, 1, 1);
    audio.play('thud'); audio.play('boom', 0.7, 1.1); g.shake = 1; this.post.flash = 0.6;
    const nd = this.lite ? 14 : 28; for (let i = 0; i < nd; i++) { const a = (i / nd) * 6.28; g.fx.dust(L.x + Math.sin(a) * 1.5, L.z + Math.cos(a) * 1.5, Math.sin(a) * 18, Math.cos(a) * 18, 2); }
    g.fx.shockwave(L.x, 0.5, L.z, 1.2); g.fx.shock.push({ x: L.x, z: L.z, t: 0, max: 0.6, r: 14 });
    // the GRAUL under the feet is crushed flat
    const v = this.victim;
    if (v && !v.dead) { g.damage(v, 1e7); const r = v.mech?.root; if (r) { r.scale.y *= 0.42; r.rotation.z = 0.25; } }
    for (const e of this.patrol) { if (e.dead) continue; e.aggro = true; e.stun = 1.4; const dx = e.x - L.x, dz = e.z - L.z, d = Math.hypot(dx, dz) || 1; e.vx += dx / d * 12; e.vz += dz / d * 12; }
    g.scene.remove(...this.flying.map(f => f.o)); this.flying = [];
    if (this.pod) { g.scene.remove(this.pod); this.pod = null; }
  }

  private updateLand(dt: number, t: number) {
    const g = this.game, p = g.p, cam = this.camera, L = this.L;
    p.inv = 999;
    const lt = t - T.land;
    // the saber lights, time slows, the first cut
    let inp = NONE, scale = 1;
    if (lt > 0.55 && lt < 2.3) {
      scale = 0.22;
      if (this.once('saberon')) {
        const tg = this.patrol.filter(e => !e.dead).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
        if (tg) { tg.hp = 1; tg.stun = 3; p.lock = tg; p.aimYaw = Math.atan2(tg.x - p.x, tg.z - p.z); p.sabCd = 0; }
        audio.play('saber', 1, 0.7); this.sub('m2', 'MIRA', 'Contact. Engaging.');
        inp = { ...NONE, saber: true };
      }
    }
    g.update(dt * scale, inp);
    // camera: in close on the frame while time is slow, then back out to the play view
    const zk = lt < 0.55 ? 0 : lt < 2.3 ? ease((lt - 0.55) / 0.4) : 1 - ease((lt - 2.3) / 0.5);
    const f = 1 - zk * 0.5;
    const cx = p.x + (L.x - p.x) * 0.3;
    cam.position.set(cx + this.CAM.x * f, this.CAM.y * f, p.z + this.CAM.z * f);
    cam.lookAt(cx, 0, p.z - 1);
    const sh = g.shake * g.shake * 0.8; cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh * 0.5;
    g.fx.cam.copy(cam.position); this.post.fx = g.fx;
    this.post.mat.uniforms.uMood.value.copy(g.mood);
    this.post.render(g.scene, cam, t);
  }

  private updateCard(_dt: number, t: number) {
    const ct = t - T.card;
    // the frame freezes into a painted still; the card slides in
    if (this.once('card')) {
      audio.play('sting', 1); this.flash(0.6);
      $('opCard').classList.add('on'); this.post.mat.uniforms.uInk.value = 1;
    }
    const u = this.post.mat.uniforms;
    u.uPaint.value = Math.min(1, ct / 0.15) * (ct > T.end - T.card - 0.4 ? Math.max(0, (T.end - T.card - ct) / 0.4) : 1);
    if (ct > T.end - T.card - 0.5) $('opCard').classList.remove('on');
    this.post.render(this.game.scene, this.camera, this.t - ct); // time held so the grain is still too
  }

  /** Clean up; skipped = the player pressed a button. */
  finish(skipped: boolean) {
    if (this.phase === 'done') return;
    const g = this.game, p = g.p;
    this.phase = 'done';
    $('opening').className = ''; $('opEyes').classList.remove('on'); $('opCard').classList.remove('on'); $('opSub').classList.remove('show'); $('opBoot').innerHTML = '';
    $('cinetext').innerHTML = ''; $('cinetext').style.opacity = '1';
    this.post.mat.uniforms.uPaint.value = 0; this.post.mat.uniforms.uInk.value = 0; this.post.fx = g.fx;
    this.camera.near = 4; this.camera.updateProjectionMatrix();
    for (const f of this.flying) g.scene.remove(f.o); this.flying = [];
    if (this.pod) g.scene.remove(this.pod);
    this.hfx.clear();
    p.inv = 1.5;
    if (!this.landed) { p.x = this.L.x; p.z = this.L.z; p.vx = p.vz = 0; p.mech.root.visible = true; }
    p.mech.root.position.y = 0;
    this.done(this.landed && !skipped ? true : this.landed);
  }
}

const NONE = { mx: 0, mz: 0, ax: 0, az: 0, aimed: false, fire: false, boost: false, missile: false, saber: false, repair: false, reload: false, map: false, strike: false, hop: false, special: false };
