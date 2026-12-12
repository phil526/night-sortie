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
import { applyKit } from './render/kit';
import { Fx } from './render/fx';
import { cine, hangarSet } from './render/models';
import { DeckCrew } from './crew';
import { HangarLife, lifeScale } from './hangarlife';
import { voiceKey } from './voicecast';
import VOICES from './audio/voice.json';
import { blob, glow as glowTex } from './render/textures';
import type { Post } from './render/post';
import { audio } from './audio/audio';
import { ST } from './stages';
// 0.26.3: the opening plays before every operation, so its words name the stage being dropped on
const dzName = () => ST.title.replace(/^THE /, 'the ').replace(/\b([A-Z])([A-Z]+)\b/g, (_, a, b) => a + b.toLowerCase());

const $ = (id: string) => document.getElementById(id)!;
const ease = (k: number) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
// 0.20: an establishing shot of the deck before the eye close-up, umbilicals dropping, and a shot from outside the
// carrier as the frame bursts out over the clouds; re-entry punches through a cloud deck with a plasma sheath
// 0.21: an orbital shot of the planet between the carrier and re-entry, cloud decks to fall through, and an altitude readout
// 0.25.3 (Philip: "clips play too short... the edit seems very choppy"): every shot held longer, ends 41.5 s (was 30.6)
const T = { boot: 1.6, hangar: 6.4, eye: 10.0, wide: 12.0, launch: 15.4, out: 17.6, orbit: 20.8, pod: 26.3, blow: 30.5, land: 33.9, card: 38.1, end: 41.5 };
const LAUNCH_A = (2 * (58 - 2)) / ((T.out - T.launch) ** 2); // the catapult reaches the bay door just as the outside shot starts
const LAND_S = (T.card - T.land) / 2.8; // the landing shot's beats, stretched with it
const DOOR_Z = 58;
let FRAME_NAME = 'AV-7 KESTREL';
let BOOT_LINES = ['AV-7 KESTREL  SYSTEM START', 'REACTOR ............ OK', 'FIRE CONTROL ....... OK', 'BEAM SABER ......... OK', 'THRUSTERS .......... OK', '<b>ALL GREEN</b>'];
type Phase = 'black' | 'boot' | 'hangar' | 'orbit' | 'pod' | 'land' | 'card' | 'done';

interface Flying { o: THREE.Object3D; v: THREE.Vector3; spin: THREE.Vector3 }

export class Opening {
  t = 0; phase: Phase = 'black'; landed = false;
  private hs = new THREE.Scene(); private hfx: Fx; private hm: Mech; private shuttle: THREE.Object3D | null = null;
  private crew: DeckCrew | null = null; private life: HangarLife; private lls: { m: THREE.MeshBasicMaterial; z: number }[] = []; private redL: THREE.PointLight[] = [];
  private pod: THREE.Object3D | null = null; private podGlow: THREE.MeshBasicMaterial | null = null; private flying: Flying[] = [];
  private shadow: THREE.Mesh | null = null; private podPos = new THREE.Vector3(); private podVel = new THREE.Vector3(); private fallFrom = new THREE.Vector3();
  private L = new THREE.Vector3(); private patrol: Enemy[] = []; private victim: Enemy | null = null;
  private slowT = 0; private cutDone = false; private subT = 0; private lastLine = -1; private said = new Set<string>();
  private camFrom = new THREE.Vector3(); private look = new THREE.Vector3(); private v = new THREE.Vector3();
  private umb: { m: THREE.Mesh; top: THREE.Vector3; end: THREE.Vector3; vel: THREE.Vector3; off: THREE.Vector3; free: boolean }[] = [];
  private outside: THREE.Group | null = null; private navL: THREE.MeshBasicMaterial[] = []; private sheath: THREE.Mesh | null = null; private exitV = new THREE.Vector3();
  constructor(private game: Game, private camera: THREE.PerspectiveCamera, private post: Post, private CAM: THREE.Vector3, env: THREE.Texture | null, private quality: 'high' | 'low', private lite: boolean, renderer: THREE.WebGLRenderer, private done: (landed: boolean) => void) {
    // ---- the launch deck
    const hs = this.hs; hs.background = nightSky(); hs.environment = env; hs.environmentIntensity = 0.12;
    hs.fog = new THREE.Fog(0x05060c, 40, 140);
    hs.add(new THREE.HemisphereLight(0x5a6a90, 0x141416, 0.9));
    const hangar = hangarSet() ?? cine('hangar');
    if (hangar) {
      hs.add(hangar);
      hangar.traverse(o => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        if (/^ll[LR]\d/.test(m.name)) { const mat = new THREE.MeshBasicMaterial({ color: 0xff2010 }); m.material = mat; m.getWorldPosition(this.v); this.lls.push({ m: mat, z: this.v.z }); }
        else if (/^lamp|^ctrl|^bcn/.test(m.name)) m.material = new THREE.MeshBasicMaterial({ color: /^ctrl/.test(m.name) ? 0x60ffb0 : /^bcn/.test(m.name) ? 0xffa020 : 0xfff0d8, fog: false });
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
    this.life = new HangarLife(hs, hangar, lite);
    // 0.20: the deck crew (realistic people): marshaller waving it on, mechanic on the tower, officer, crew crossing
    this.crew = new DeckCrew(hs, [
      { name: 'crewMarshal', x: -3.4, y: 0, z: 9.5, face: [0, 4], clip: 'work' },
      { name: 'crewMech', x: 4.3, y: 3.05, z: 1.2, face: [1.5, 2], clip: 'work' },
      { name: 'crewOfficer', x: -5.8, y: 0, z: 0.5, face: [0, 3], clip: 'work' },
      { name: 'crewMech', x: 5.6, y: 0, z: 6.5, face: [0, 3], clip: 'idle' },
    ], lite ? [] : [{ name: 'crewOfficer', from: [-8.6, 14], to: [-8.6, 30], speed: 1.2 }]);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(7, 8), new THREE.MeshBasicMaterial({ map: blob(), color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, 0.03, 2); hs.add(shadow); this.shadow = shadow;
    FRAME_NAME = `${game.p.cls.code} ${game.p.cls.name}`; BOOT_LINES[0] = `${FRAME_NAME}  SYSTEM START`;
    this.hm = new Mech(game.p.cls.id, HERO); if (game.kit) applyKit(this.hm, game.kit); this.hm.root.position.set(0, 0.45, 2); hs.add(this.hm.root);
    this.makeUmbilicals(); this.makeOutside();
    this.hfx = new Fx(hs, lite ? 'low' : quality); this.hfx.setScale(game.fx.boom.mat.uniforms.uScale.value);
    // ---- the drop site and the patrol waiting on it
    this.L.set(game.p.x, 0, game.p.z);
    // ---- the overlay
    ($('opEyes') as HTMLImageElement).src = eyesImg; ($('opFace') as HTMLImageElement).src = faceImg;
    $('opening').className = 'on'; $('opBoot').innerHTML = ''; $('opSub').textContent = ''; bootFrame(0);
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
    { const w = who === 'MIRA' ? 'mira' : 'okafor', k = voiceKey(w, line), d = (VOICES as Record<string, number>)[k]; if (d) { audio.voicePlay(k); this.subT = Math.max(2.6, d + 0.5); } } // 0.21.2: voiced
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
      if (this.once('card0')) { $('cinetext').innerHTML = `MERIDIAN YEAR 0211 · THE SABLE DIRECTORATE HOLDS ${ST.title}`; $('cinetext').style.opacity = '1'; }
      this.renderBlack(); return true;
    }
    // ---------------- 1: cockpit boot-up over Mira's eyes
    if (t < T.hangar) {
      if (this.phase !== 'boot') { this.phase = 'boot'; $('cinetext').style.opacity = '0'; $('opEyes').classList.add('on'); audio.play('boot', 0.7); }
      const k = (t - T.boot) / (T.hangar - T.boot);
      ($('opEyes') as HTMLElement).style.transform = `scale(${1.04 + k * 0.1})`;
      // the screens wake one line at a time, with a flicker
      const n = Math.min(BOOT_LINES.length, Math.floor((t - T.boot - 0.4) / 0.62) + 1);
      if (n !== this.lastLine && n > 0) { this.lastLine = n; $('opBoot').innerHTML = BOOT_LINES.slice(0, n).map(l => `<div>${l}</div>`).join(''); bootFrame(n); audio.play(n === BOOT_LINES.length ? 'rare' : 'tick', n === BOOT_LINES.length ? 0.6 : 0.5, 1.3); }
      $('opBoot').style.opacity = String(0.75 + Math.random() * 0.25);
      if (t > T.boot + 1.2) this.sub('m0', 'MIRA', 'Kestrel, all green. Ready when you are, Halcyon.');
      this.renderBlack(); return true;
    }
    // ---------------- 2: the launch deck
    if (t < T.orbit) { this.updateHangar(dt, t); return true; }
    // ---------------- 2b: high over the planet, the pod falling towards the night side
    if (t < T.pod) { this.updateOrbit(dt, t); return true; }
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
      this.phase = 'hangar'; $('opEyes').classList.remove('on'); $('opBoot').innerHTML = ''; bootFrame(-1); this.flash(0.9);
      cam.near = 0.3; cam.updateProjectionMatrix(); audio.play('door', 0.6, 0.8); audio.song('title');
    }
    this.hfx.begin();
    // the launch: the shuttle runs the rail with the frame crouched on it
    const lt = Math.max(0, t - T.launch), ot = Math.max(0, t - T.out);
    // the shuttle runs to the end of the rail; past the bay door the frame flies free, climbing away over the clouds
    const z = ot > 0 ? DOOR_Z + 4 + 73 * ot - 9 * ot * ot : 2 + 0.5 * LAUNCH_A * lt * lt;
    if (sh) sh.position.z = Math.min(z, DOOR_Z + 2);
    m.root.position.set(0, 0.45 + (ot > 0 ? ot * ot * 9 + ot * 3 : 0), z);
    if (ot > 0) { m.root.rotation.x = -Math.min(0.5, ot * 0.6); }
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
      this.hfx.cross.emit(head.x, head.y + 0.1, head.z + 0.5, 0, 0, 0, 0.45, 2.6, 4.5, 0xb8ffc8, 0x40d070, 0.9, 0, 0, 0);
      this.hfx.glow.emit(head.x, head.y + 0.1, head.z + 0.5, 0, 0, 0, 0.4, 1.3, 2.2, 0xd8ffe0, 0x50d080, 0.8);
      this.hfx.flashLight(head.x, head.y, head.z + 1.5, 0x7dff9a, 20, 0.6);
    }
    // crew wave it on; the launch lights go green down the deck, near to far
    this.crew?.update(dt);
    this.life.setScale(lifeScale(this.camera.fov)); this.life.update(dt);
    if (this.shadow) { this.shadow.position.z = z; this.shadow.visible = ot <= 0; }
    this.updateUmbilicals(dt, t);
    // establishing shot: the mechanic on the tower still welding, steam off the deck vents
    if (t < T.eye) {
      if (Math.random() < (this.lite ? 0.35 : 0.8)) { const wx = 2.5, wy = 4.6, wz = 1.6; this.hfx.glow.emit(wx, wy, wz, (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.2) * 3, 0.5, 0.18, 0.05, 0xfff4c0, 0xff8020, 1, 1, -12); if (!this.lite && Math.random() < 0.3) this.hfx.flashLight(wx, wy, wz, 0x9fd8ff, 14, 0.06); }
      if (Math.random() < (this.lite ? 0.12 : 0.3)) for (const sx of [-1, 1]) this.hfx.cel.emit(sx * 4.2, 0.2, 13 + Math.random() * 6, 0, 1.6, 0, 2.2, 1.2, 3.4, 0xc8ccd4, 0x6a6e78, 0.45, 0.6, 0.15);
    }
    // the clouds and the carrier's outside appear once the frame clears the bay
    if (this.outside) this.outside.visible = t > T.launch + 1.1;
    for (const n of this.navL) n.color.setHex(Math.sin(t * 6) > 0.4 ? 0xff3020 : 0x300806);
    const greenUpTo = t < T.wide + 0.4 ? -1 : 6 + (t - T.wide - 0.4) * 22;
    for (const l of this.lls) l.m.color.setHex(l.z <= greenUpTo ? 0x30ff70 : (Math.sin(t * 9) > 0 ? 0xff2010 : 0x601008));
    for (const l of this.redL) l.color.setHex(greenUpTo > 30 ? 0x30ff70 : 0xff2010);
    this.crew?.setWands(greenUpTo > 6 ? 0x40ff80 : 0xff9a30);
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
    if (t < T.eye - 0.5) {
      // crane down over the deck: crew at work, the frame on the catapult
      const k = ease((t - T.hangar) / (T.eye - 0.5 - T.hangar));
      cam.position.set(-7.5 + k * 3.2, 10.5 - k * 5.6, 24 - k * 9);
      cam.lookAt(0.6 * k, 2.6 + k * 0.4, 2 + (1 - k) * 4);
    } else if (t < T.wide) {
      const k = ease((t - T.eye + 0.5) / (T.wide - T.eye + 0.5));
      cam.position.set(head.x + 1.6 - k * 0.8, head.y - 0.3 - k * 0.2, head.z + 5.6 - k * 1.4);
      cam.lookAt(head.x, head.y + 0.05, head.z);
    } else if (lt <= 0) {
      const k = ease((t - T.wide) / (T.launch - T.wide));
      cam.position.set(7.5 - k * 2, 2.0 + k * 0.6, 15 - k * 2);
      cam.lookAt(0, 2.6, 3 + k * 2);
    } else if (ot <= 0) {
      cam.position.set(2.2, 2.4 + lt * 0.8, z - 8 - lt * 4);
      cam.lookAt(0, 2.8, z + 10);
    } else {
      // outside: off the carrier's quarter as the frame bursts out of the bay, then panning after it over the clouds
      const k = ease(Math.min(1, ot / (T.orbit - T.out))), mp = m.root.position;
      cam.position.set(-15 + k * 3, 4 + k * 4, DOOR_Z + 44 + k * 10);
      this.look.set(0, 5, DOOR_Z + 2).lerp(mp, ease(Math.min(1, Math.max(0, (mp.z - DOOR_Z - 6) / 34))));
      cam.lookAt(this.look);
    }
    if (ot > 0 && this.once('outboom')) { audio.play('flyby', 1, 0.8); audio.play('boostOn', 0.8, 0.7); this.sub('m3', 'MIRA', 'Clear of the Halcyon. Starting the drop.'); }
    if (ot > 0) for (const f of m.flames) { f.getWorldPosition(this.v); this.hfx.thrust(this.v.x, this.v.y, this.v.z, 0, -6, -10, -1, 1); }
    if (lt > 0 && ot <= 0) { const s = 0.12 * Math.min(1, lt * 2); cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; }
    (this.hs.fog as THREE.Fog).far = ot > 0 ? 900 : 140; (this.hs.fog as THREE.Fog).near = ot > 0 ? 200 : 40;
    this.hfx.update(dt); this.hfx.end(dt);
    this.hfx.cam.copy(cam.position); this.post.fx = this.hfx;
    if (t > T.orbit - 0.15 && this.once('cut')) this.flash(1);
    this.post.render(this.hs, cam, t);
  }

  /** Three umbilical cables from the tower walkways into the frame's back; they let go just before the launch. */
  private makeUmbilicals() {
    const mat = new THREE.MeshLambertMaterial({ color: 0x1c1e22 });
    const geo = new THREE.CylinderGeometry(0.07, 0.07, 1, 6); geo.translate(0, 0.5, 0); geo.rotateX(Math.PI / 2);
    const plug = new THREE.CylinderGeometry(0.13, 0.13, 0.3, 8); plug.rotateX(Math.PI / 2); plug.translate(0, 0, 0.98);
    const pm = new THREE.MeshLambertMaterial({ color: 0xd0a020 });
    for (const [tx, ty, tz, ox, oy, oz] of [[5.6, 6.6, 1.8, 0.35, 4.3, 1.2], [5.6, 4.0, 0.6, 0.55, 3.4, 1.0], [-5.6, 5.4, 1.2, -0.4, 4.0, 1.1]] as const) {
      const m = new THREE.Mesh(geo, mat); const pl = new THREE.Mesh(plug, pm); pl.scale.set(1, 1, 1); m.add(pl); this.hs.add(m);
      this.umb.push({ m, top: new THREE.Vector3(tx, ty, tz), end: new THREE.Vector3(), vel: new THREE.Vector3(), off: new THREE.Vector3(ox, oy, oz), free: false });
    }
  }
  private updateUmbilicals(dt: number, t: number) {
    const mp = this.hm.root.position;
    for (const [i, u] of this.umb.entries()) {
      const rel = T.wide + 0.9 + i * 0.18;
      if (!u.free) {
        u.end.set(mp.x + u.off.x, mp.y - 0.45 + u.off.y, mp.z + u.off.z - 2 + 0.0);
        if (t > rel) { u.free = true; u.vel.set(Math.sign(u.top.x) * 2.5, 2, -1); audio.play('clank', 0.5, 1.3); this.hfx.glow.emit(u.end.x, u.end.y, u.end.z, 0, 1, 0, 0.3, 0.8, 0.2, 0xffffff, 0x80c0ff, 1); for (let k = 0; k < 6; k++) this.hfx.glow.emit(u.end.x, u.end.y, u.end.z, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, 0.4, 0.15, 0.05, 0xfff0c0, 0xff8020, 1, 1, -12); }
      } else {
        // swing back toward the tower and drop
        u.vel.y -= 16 * dt; u.vel.x += (u.top.x - u.end.x) * 3 * dt; u.end.addScaledVector(u.vel, dt);
        if (u.end.y < 0.3) { u.end.y = 0.3; u.vel.y = Math.abs(u.vel.y) * 0.25; u.vel.x *= 0.6; }
      }
      const d = this.v.subVectors(u.end, u.top), len = d.length();
      u.m.position.copy(u.top); u.m.scale.set(1, 1, len); u.m.lookAt(u.end);
      (u.m.children[0] as THREE.Mesh).scale.set(1, 1, 1 / Math.max(0.01, len)); (u.m.children[0] as THREE.Mesh).position.z = 0;
    }
  }
  /** The carrier's stern round the bay door, nav lights, and a moonlit cloud deck far below. */
  private makeOutside() {
    const g = new THREE.Group(); g.visible = false; this.hs.add(g); this.outside = g;
    const plate = sternTex();
    const hull = new THREE.MeshLambertMaterial({ color: 0x8a90a0, emissive: 0x6a7080, map: plate, emissiveMap: plate });
    const hullD = new THREE.MeshLambertMaterial({ color: 0x3a3f4c, emissive: 0x06070a });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material = hull) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
    // stern face with the door cut out (door about 22 wide, 13 high)
    box(60, 14, 3, 0, 20.5, DOOR_Z + 1.6); box(60, 8, 3, 0, -4.2, DOOR_Z + 1.6, hullD);
    box(19, 13.5, 3, -20.5, 6.6, DOOR_Z + 1.6); box(19, 13.5, 3, 20.5, 6.6, DOOR_Z + 1.6);
    // flanks, keel and engine pods for the silhouette
    box(4, 30, 70, -31, 8, DOOR_Z - 34, hullD); box(4, 30, 70, 31, 8, DOOR_Z - 34, hullD); box(60, 4, 70, 0, -8, DOOR_Z - 34, hullD);
    for (const sx of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(5, 6, 26, 12).rotateX(Math.PI / 2), hull); pod.position.set(sx * 38, -2, DOOR_Z - 8); g.add(pod);
      const core = new THREE.Mesh(new THREE.CircleGeometry(3.6, 16), new THREE.MeshBasicMaterial({ color: 0x2a4a80, fog: false })); core.position.set(sx * 38, -2, DOOR_Z + 5.1); g.add(core);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x7ab8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); glow.position.set(sx * 38, -2, DOOR_Z + 5.3); g.add(glow);
      for (const y of [27, -8]) { const nm = new THREE.MeshBasicMaterial({ color: 0xff3020, fog: false }); const n = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 4), nm); n.position.set(sx * 29, y, DOOR_Z + 3.3); g.add(n); this.navL.push(nm); }
    }
    // door edge stripes
    for (const sx of [-1, 1]) box(0.6, 13, 0.4, sx * 11.2, 6.5, DOOR_Z + 3.2, new THREE.MeshBasicMaterial({ color: 0xc8a020 }));
    // cloud deck, moonlit, far below
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshBasicMaterial({ map: cloudTex(), color: 0x8a98c0, fog: false, transparent: true, depthWrite: false }));
    cl.rotation.x = -Math.PI / 2; cl.position.set(0, -34, DOOR_Z + 300); g.add(cl);
    const cl2 = cl.clone(); cl2.material = (cl.material as THREE.MeshBasicMaterial).clone(); (cl2.material as THREE.MeshBasicMaterial).color.setHex(0x5a6890); (cl2.material as THREE.MeshBasicMaterial).opacity = 0.8; cl2.position.y = -70; cl2.rotation.z = 0.7; cl2.scale.setScalar(1.4); g.add(cl2);
    const moon = new THREE.Mesh(new THREE.CircleGeometry(18, 24), new THREE.MeshBasicMaterial({ color: 0xf2ecd8, fog: false })); moon.position.set(-140, 90, DOOR_Z + 500); moon.lookAt(0, 0, DOOR_Z); g.add(moon);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x8090c0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); halo.position.copy(moon.position).add(new THREE.Vector3(0, 0, 1)); halo.lookAt(0, 0, DOOR_Z); g.add(halo);
  }

  // ---------------- 0.21: the orbit shot
  private os: THREE.Scene | null = null; private oPod: THREE.Object3D | null = null; private oStreak: THREE.Mesh | null = null; private oCarrier: THREE.Group | null = null;
  private oPlanet: THREE.Mesh | null = null; private clouds: THREE.Mesh[] = []; private altEl: HTMLDivElement | null = null;
  private makeOrbit() {
    const os = this.os = new THREE.Scene(); os.background = new THREE.Color(0x01020a);
    const R = 1000;
    // stars
    { const n = this.lite ? 900 : 2200, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(2600); p.set([v.x, v.y, v.z], i * 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      os.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 1.6, sizeAttenuation: false, fog: false }))); }
    // the planet: lit from the far side, so the drop site sits just past the terminator, in the night
    const sun = new THREE.Vector3(0.22, -0.12, 0.97).normalize();
    const pm = new THREE.ShaderMaterial({
      uniforms: { map: { value: planetTex() }, sun: { value: sun } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 sun; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vec3 c = texture2D(map, vUv).rgb; vec3 d1 = texture2D(map, vUv * vec2(36.0, 18.0)).rgb; vec3 d2 = texture2D(map, vUv * vec2(140.0, 70.0) + 0.37).rgb; c *= 0.35 + 0.8 * d1 + 0.35 * (d2 - 0.4); float d = dot(normalize(vN), sun); float day = smoothstep(-0.08, 0.25, d); vec3 night = c * vec3(0.05, 0.07, 0.12) + vec3(0.0, 0.004, 0.012); float rim = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vV))), 7.0); vec3 col = mix(night, c * (0.2 + 0.75 * max(d, 0.0)), day); col += vec3(0.25, 0.45, 0.9) * rim * 0.5 * (0.15 + 0.85 * smoothstep(-0.3, 0.4, d)); float term = exp(-pow(d * 9.0, 2.0)); col += vec3(1.0, 0.45, 0.18) * term * 0.12; gl_FragColor = vec4(col * 0.8, 1.0); }',
    });
    const planet = this.oPlanet = new THREE.Mesh(new THREE.SphereGeometry(R, this.lite ? 64 : 112, this.lite ? 40 : 72), pm);
    planet.position.set(0, -R, 0); planet.rotation.set(0.2, -1.5, 0); os.add(planet);
    // the atmosphere: a soft blue shell, warm where the sun skims through it
    const am = new THREE.ShaderMaterial({
      uniforms: { sun: { value: sun } }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform vec3 sun; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); float d = dot(normalize(-vN), sun); float lit = smoothstep(-0.35, 0.3, d); vec3 col = mix(vec3(0.05, 0.1, 0.35), vec3(0.35, 0.6, 1.0), lit) + vec3(1.0, 0.5, 0.2) * exp(-pow(d * 5.0, 2.0)) * 0.6; gl_FragColor = vec4(col * f * 0.9, 1.0); }',
    });
    const atm = new THREE.Mesh(new THREE.SphereGeometry(R * 1.035, 96, 64), am); atm.position.copy(planet.position); os.add(atm);
    // the sun just past the limb
    const sunG = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xffe2b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    sunG.position.copy(sun).multiplyScalar(2400).setY(-60); sunG.lookAt(0, 100, 0); os.add(sunG);
    // the Halcyon above and behind, nav lights blinking
    const C = this.oCarrier = new THREE.Group();
    const hm = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.8, metalness: 0.3 });
    const add = (w: number, h: number, d: number, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hm); b.position.set(x, y, z); C.add(b); return b; };
    add(6, 3, 26, 0, 0, 0); add(3, 2, 8, 0, 2.2, -4); add(14, 0.6, 5, 0, -0.4, -6);
    for (const sx of [-1, 1]) { add(2, 2, 9, sx * 4.4, -0.5, 4); const gl = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x7ab8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); gl.position.set(sx * 4.4, -0.5, 8.7); C.add(gl); }
    os.add(new THREE.AmbientLight(0x404858, 1.2)); const dl = new THREE.DirectionalLight(0xfff0d8, 2.2); dl.position.copy(sun).multiplyScalar(100); os.add(dl);
    C.position.set(-30, 96, -60); C.rotation.set(0.15, 0.5, 0); os.add(C);
    // the pod: the real model if there is one, else a blunt capsule; a plasma streak grows behind it
    const pod = this.pod ? this.pod.clone(true) : new THREE.Mesh(new THREE.ConeGeometry(1.4, 3.2, 12), hm);
    pod.visible = true; this.oPod = pod; os.add(pod);
    const sg = new THREE.ConeGeometry(1.6, 1, 16, 1, true); sg.translate(0, -0.5, 0); sg.rotateX(Math.PI);
    this.oStreak = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xff8a40, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    os.add(this.oStreak);
  }
  private updateOrbit(dt: number, t: number) {
    if (!this.os) this.makeOrbit();
    const cam = this.camera, k = (t - T.orbit) / (T.pod - T.orbit), os = this.os!;
    if (this.once('orbit')) { $('opEyes').classList.remove('on'); $('opBoot').innerHTML = ''; bootFrame(-1); $('cinetext').style.opacity = '0'; this.flash(0.7); cam.near = 0.5; cam.far = 6000; cam.updateProjectionMatrix(); audio.play('surge', 0.6, 0.45); this.sub('m4', 'MIRA', `Orbit insertion. Drop zone in sight: ${dzName()}.`); this.phase = 'orbit'; }
    // the pod falls from beside the carrier towards the night side, picking up a plasma glow as it bites the air
    const pp = new THREE.Vector3(-18 + k * 46, 92 - k * 64 - k * k * 18, -40 + k * 70);
    const vel = new THREE.Vector3(46, -64 - 36 * k, 70).normalize();
    const pod = this.oPod!; pod.position.copy(pp); pod.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), vel); pod.rotateY(t * 0.8); pod.scale.setScalar(0.8);
    const heat = ease((k - 0.35) / 0.55);
    const st = this.oStreak!; st.position.copy(pp); st.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vel.clone().negate()); st.scale.set(1 + heat * 0.6, 2 + heat * 40, 1 + heat * 0.6);
    (st.material as THREE.MeshBasicMaterial).opacity = heat * (0.5 + Math.random() * 0.25);
    if (this.oCarrier) this.oCarrier.position.x = -30 - k * 6;
    this.oPlanet!.rotation.y = -1.5 + t * 0.004;
    // camera: high over the limb, then dropping in behind the pod as it starts to burn
    const ck = ease(k);
    cam.position.set(pp.x - 36 + ck * 20, pp.y + 22 - ck * 14, pp.z - 34 + ck * 16);
    this.look.copy(pp).add(new THREE.Vector3(0, -30 * (1 - ck), 60 * (1 - ck)));
    cam.lookAt(this.look);
    if (heat > 0.2) { const s = 0.15 * heat; cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; }
    if (heat > 0.3 && this.once('burn')) { audio.play('boostOn', 0.7, 0.5); audio.play('thunder', 0.4, 0.7); }
    this.alt(212 - 112 * k, 7.82 - 5.7 * k, k < 0.35 ? 'ORBITAL DROP · ENTRY CORRIDOR' : 'ENTRY INTERFACE · HULL HEATING');
    if (t > T.pod - 0.12 && this.once('orbitcut')) this.flash(0.9);
    this.post.render(os, cam, t);
  }
  /** Two cloud decks over the drop site that the pod falls through (gone again by touchdown). */
  private makeClouds() {
    if (this.clouds.length) return;
    const g = this.game, tex = cloudTex();
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ map: tex, color: i ? 0x8890a8 : 0xa8b0c8, transparent: true, opacity: i ? 0.85 : 0.75, depthWrite: false, fog: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2; m.rotation.z = i * 1.3; m.position.set(this.L.x, CLOUD_Y[i], this.L.z - 40); m.renderOrder = 3;
      g.scene.add(m); this.clouds.push(m);
    }
  }
  private dropClouds() { for (const c of this.clouds) this.game.scene.remove(c); this.clouds = []; }
  /** The drop readout: altitude, speed and what is happening. alt < 0 hides it. */
  private alt(km: number, kms: number, what: string) {
    if (!this.altEl) { this.altEl = document.createElement('div'); this.altEl.id = 'opAlt'; document.body.appendChild(this.altEl); }
    const el = this.altEl;
    if (km < 0) { el.classList.remove('on'); return; }
    el.classList.add('on');
    const bar = Math.max(0, Math.min(1, km / 212));
    el.innerHTML = `<div class="hd">${FRAME_NAME} · DROP</div><div class="row"><span>ALT</span><b>${km >= 10 ? km.toFixed(1) : km.toFixed(2)}</b><i>KM</i></div><div class="row"><span>VEL</span><b>${kms.toFixed(2)}</b><i>KM/S</i></div><div class="tape"><em style="height:${(bar * 100).toFixed(1)}%"></em></div><div class="what">${what}</div><div class="dz">DROP ZONE · ${ST.title}</div>`;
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
    if (!this.sheath) {
      const sg = new THREE.ConeGeometry(4.2, 11, 14, 1, true); sg.translate(0, 3.5, 0);
      this.sheath = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xff7a30, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, map: glowTex() }));
      g.scene.add(this.sheath);
    }
    this.podVel.set(-26, -44, 38).multiplyScalar(0.95); this.podPos.set(L.x + 56, 170, L.z - 84).addScaledVector(this.podVel, 2.8 - (T.blow - T.pod)); // same end point, a longer fall
    this.camera.far = 1100; this.camera.updateProjectionMatrix();
    this.makeClouds();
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
      const pk0 = (t - T.pod) / (T.blow - T.pod);
      if (this.sheath && this.pod) { this.sheath.visible = pk0 < 0.75; this.sheath.position.copy(this.podPos); this.sheath.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.podVel.clone().normalize()); const sm = this.sheath.material as THREE.MeshBasicMaterial; sm.opacity = (0.35 + Math.random() * 0.2) * Math.max(0, 1 - pk0 / 0.75); this.sheath.scale.setScalar(1 + Math.random() * 0.08); }
      // punching down through a cloud deck: a ring of cloud thrown out round the pod
      for (const [cy, key] of [[CLOUD_Y[0], 'cloudpunch'], [CLOUD_Y[1], 'cloudpunch2']] as [number, string][]) if (this.podPos.y < cy && this.once(key)) {
        const nC = this.lite ? 10 : 22;
        for (let i = 0; i < nC; i++) { const a = (i / nC) * 6.28; g.fx.cel.emit(this.podPos.x + Math.sin(a) * 4, this.podPos.y, this.podPos.z + Math.cos(a) * 4, Math.sin(a) * 26, (Math.random() - 0.5) * 6, Math.cos(a) * 26, 2.4 + Math.random(), 7, 14, 0xe8ecf4, 0x8890a8, 0.85, 0.4, 0); }
        g.fx.shockwave(this.podPos.x, this.podPos.y, this.podPos.z, 2.2); audio.play('thunder', 0.6, 1.2); this.flash(0.25);
      }
      this.alt(8 + 92 * Math.max(0, 1 - pk0), 2.1 - pk0 * 1.4, pk0 < 0.6 ? 'RE-ENTRY · PLASMA BLACKOUT' : 'THROUGH THE CLOUD DECK');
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
      this.alt(8 * (1 - k) * (1 - k), 0.32 * (1 - k) + 0.01, k > 0.6 ? 'JETS · BRAKING BURN' : 'SHELL AWAY · FREE FALL');
      for (const c of this.clouds) { const mm = c.material as THREE.MeshBasicMaterial; mm.opacity = Math.max(0, mm.opacity - dt * 1.2); }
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
    if (this.sheath) this.sheath.visible = false;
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
    // 0.20: rocks and grit thrown up, a slow dust wall rolling out, sparks off the feet
    const nr = this.lite ? 10 : 24;
    for (let i = 0; i < nr; i++) { const a = Math.random() * 6.28, sp = 6 + Math.random() * 10; g.fx.cel.emit(L.x + Math.sin(a), 0.4, L.z + Math.cos(a), Math.sin(a) * sp, 8 + Math.random() * 10, Math.cos(a) * sp, 0.9 + Math.random() * 0.6, 0.35, 0.25, 0x5a4a3c, 0x2a221c, 1, 1, -22); }
    for (let i = 0; i < (this.lite ? 8 : 18); i++) { const a = (i / 18) * 6.28; g.fx.cel.emit(L.x + Math.sin(a) * 3, 0.6, L.z + Math.cos(a) * 3, Math.sin(a) * 6, 0.6, Math.cos(a) * 6, 2.6 + Math.random(), 3, 7, 0xb8a890, 0x6a5e50, 0.6, 0.5, 0.05); }
    for (let i = 0; i < (this.lite ? 6 : 14); i++) g.fx.glow.emit(L.x + (Math.random() - 0.5) * 2, 0.3, L.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 14, 3 + Math.random() * 6, (Math.random() - 0.5) * 14, 0.5, 0.2, 0.05, 0xfff0c0, 0xff7020, 1, 1, -18);
    // the GRAUL under the feet is crushed flat
    const v = this.victim;
    if (v && !v.dead) { g.damage(v, 1e7); const r = v.mech?.root; if (r) { r.scale.y *= 0.42; r.rotation.z = 0.25; } }
    for (const e of this.patrol) { if (e.dead) continue; e.aggro = true; e.stun = 1.4; const dx = e.x - L.x, dz = e.z - L.z, d = Math.hypot(dx, dz) || 1; e.vx += dx / d * 12; e.vz += dz / d * 12; }
    g.scene.remove(...this.flying.map(f => f.o)); this.flying = [];
    if (this.pod) { g.scene.remove(this.pod); this.pod = null; }
    this.dropClouds(); this.alt(-1, 0, ''); this.camera.far = 320; this.camera.updateProjectionMatrix();
  }

  private updateLand(dt: number, t: number) {
    const g = this.game, p = g.p, cam = this.camera, L = this.L;
    p.inv = 999;
    const lt = t - T.land;
    // the saber lights, time slows, the first cut
    let inp = NONE, scale = 1;
    if (lt > 0.55 * LAND_S && lt < 2.3 * LAND_S) {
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
    const l0 = 0.55 * LAND_S, l1 = 2.3 * LAND_S, zk = lt < l0 ? 0 : lt < l1 ? ease((lt - l0) / 0.5) : 1 - ease((lt - l1) / 0.8);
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
    if (skipped) audio.voiceStop();
    if (this.phase === 'done') return;
    const g = this.game, p = g.p;
    this.phase = 'done';
    bootFrame(-1); $('opening').className = ''; $('opEyes').classList.remove('on'); $('opCard').classList.remove('on'); $('opSub').classList.remove('show'); $('opBoot').innerHTML = '';
    $('cinetext').innerHTML = ''; $('cinetext').style.opacity = '1';
    this.post.mat.uniforms.uPaint.value = 0; this.post.mat.uniforms.uInk.value = 0; this.post.fx = g.fx;
    this.camera.near = 4; this.camera.far = 320; this.camera.updateProjectionMatrix();
    this.dropClouds(); this.alt(-1, 0, '');
    for (const f of this.flying) g.scene.remove(f.o); this.flying = [];
    if (this.pod) g.scene.remove(this.pod);
    this.hfx.clear();
    p.inv = 1.5;
    if (!this.landed) { p.x = this.L.x; p.z = this.L.z; p.vx = p.vz = 0; p.mech.root.visible = true; }
    p.mech.root.position.y = 0;
    this.done(this.landed && !skipped ? true : this.landed);
  }
}

const CLOUD_Y = [128, 84];
/** 0.21: the planet seen from orbit: ochre desert, the pale salt basin of the Dry Sea, dark ridges, thin cloud. */
// 0.26.3: each operation's world seen from orbit: [ground, light blot, dark blot, drop basin, seas?, clouds?]
const PLANET: Record<string, [string, string, string, string, boolean, boolean]> = {
  drysea: ['#7a5a3e', 'rgba(150,110,70,.35)', 'rgba(70,48,34,.35)', 'rgba(214,200,176,.42)', true, true],
  shelf: ['#9aa8b8', 'rgba(230,238,248,.45)', 'rgba(80,96,120,.35)', 'rgba(244,248,255,.5)', true, true],
  jungle: ['#2f5232', 'rgba(70,120,60,.4)', 'rgba(20,40,26,.4)', 'rgba(40,90,70,.45)', true, true],
  city: ['#5a5650', 'rgba(120,112,100,.35)', 'rgba(40,36,34,.4)', 'rgba(150,140,128,.4)', true, true],
  colony: ['#4e5a6a', 'rgba(110,130,150,.35)', 'rgba(30,38,50,.4)', 'rgba(150,170,190,.4)', true, true],
  moon: ['#6e6e72', 'rgba(150,150,154,.4)', 'rgba(40,40,44,.45)', 'rgba(30,30,34,.5)', false, false],
};
function planetTex(): THREE.Texture {
  const [base, lite, dark, basin, seas, clouds] = PLANET[ST.id] ?? PLANET.drysea;
  const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const g = c.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, 2048, 1024);
  const blot = (x: number, y: number, r: number, col: string) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 260; i++) blot(Math.random() * 2048, 120 + Math.random() * 780, 20 + Math.random() * 120, Math.random() < 0.5 ? lite : dark);
  // the Dry Sea: a huge pale salt basin with cracked edges, where the drop goes in (centre of the texture)
  for (let i = 0; i < 60; i++) blot(1024 + (Math.random() - 0.5) * 420, 512 + (Math.random() - 0.5) * 200, 40 + Math.random() * 110, basin);
  // ridges: dark wandering lines
  g.lineCap = 'round';
  for (let i = 0; i < 70; i++) { let x = Math.random() * 2048, y = 150 + Math.random() * 720, a = Math.random() * 6.28; g.strokeStyle = `rgba(40,26,20,${0.25 + Math.random() * 0.3})`; g.lineWidth = 1 + Math.random() * 4; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 30; k++) { a += (Math.random() - 0.5) * 0.8; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); } g.stroke(); }
  // two small dark seas and the polar ice
  if (seas) { blot(420, 360, 120, 'rgba(24,40,60,.8)'); blot(1640, 640, 90, 'rgba(24,40,60,.75)'); }
  const ice = g.createLinearGradient(0, 0, 0, 1024); ice.addColorStop(0, 'rgba(236,240,248,.95)'); ice.addColorStop(0.09, 'rgba(236,240,248,0)'); ice.addColorStop(0.91, 'rgba(236,240,248,0)'); ice.addColorStop(1, 'rgba(236,240,248,.95)'); g.fillStyle = ice; g.fillRect(0, 0, 2048, 1024);
  // cloud streaks
  for (let i = 0; i < (clouds ? 90 : 0); i++) { const x = Math.random() * 2048, y = 100 + Math.random() * 820, w = 60 + Math.random() * 260; g.fillStyle = `rgba(250,250,255,${0.08 + Math.random() * 0.14})`; g.beginPath(); g.ellipse(x, y, w, 6 + Math.random() * 18, (Math.random() - 0.5) * 0.4, 0, 6.28); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

const NONE = { mx: 0, mz: 0, ax: 0, az: 0, aimed: false, fire: false, boost: false, missile: false, saber: false, repair: false, reload: false, map: false, strike: false, hop: false, special: false };

/** 0.20: the boot screen draws the frame and lights each system as its line comes up. n = lines shown, -1 = hide. */
function bootFrame(n: number) {
  let el = document.getElementById('opFrame');
  if (n < 0) { el?.classList.remove('on'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'opFrame'; $('opening').appendChild(el); }
  const on = (k: number) => (n > k ? 'on' : '');
  el.innerHTML = `<svg viewBox="0 0 200 260"><g class="${on(5)}" id="fAll">
    <path class="${on(1)}" d="M70 70 L130 70 L140 130 L60 130 Z M85 130 L115 130 L112 150 L88 150 Z"/>
    <path class="${on(0)}" d="M88 40 L112 40 L116 66 L84 66 Z M94 52 L106 52"/>
    <path class="${on(2)}" d="M60 72 L40 78 L32 130 L44 160 L52 158 L46 128 L58 96 M140 72 L160 78 L168 130 L176 172 L168 176 L156 130 L142 96 M168 150 L196 150"/>
    <path class="${on(3)}" d="M40 150 L20 212 M44 162 L24 220"/>
    <path class="${on(4)}" d="M88 150 L76 200 L70 248 L90 248 L94 200 L100 160 L106 200 L110 248 L130 248 L124 200 L112 150 M66 110 L52 104 L54 124 M134 110 L148 104 L146 124"/>
  </g></svg><div class="fl">${FRAME_NAME} · FRAME CHECK</div>`;
  el.classList.add('on');
}
let _cloud: THREE.Texture | null = null;
/** A soft cloud-deck texture from a few octaves of value noise (made once). */
function cloudTex(): THREE.Texture {
  if (_cloud) return _cloud;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d')!, img = x.createImageData(S, S);
  const R = (i: number, j: number) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
  const N = (u: number, v: number, p: number) => { const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, a = R(i % p, j % p), b = R((i + 1) % p, j % p), cc = R(i % p, (j + 1) % p), d = R((i + 1) % p, (j + 1) % p), su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv); return a + (b - a) * su + (cc - a) * sv + (a - b - cc + d) * su * sv; };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    let v = 0, amp = 0.5, f = 4; for (let o = 0; o < 5; o++) { v += N(i / S * f, j / S * f, f) * amp; amp *= 0.5; f *= 2; }
    const k = Math.max(0, Math.min(1, (v - 0.38) * 2.4)), q = (j * S + i) * 4;
    img.data[q] = img.data[q + 1] = img.data[q + 2] = 150 + k * 105; img.data[q + 3] = k * 235;
  }
  x.putImageData(img, 0, 0);
  _cloud = new THREE.CanvasTexture(c); _cloud.wrapS = _cloud.wrapT = THREE.RepeatWrapping; _cloud.repeat.set(6, 6); _cloud.colorSpace = THREE.SRGBColorSpace;
  return _cloud;
}

let _stern: THREE.Texture | null = null;
/** Hull plating for the carrier's outside: panel seams, rows of lit ports, a hazard band. */
function sternTex(): THREE.Texture {
  if (_stern) return _stern;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d')!;
  x.fillStyle = '#5a5f6a'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${0.04 + Math.random() * 0.06})`; x.fillRect(Math.random() * S, Math.random() * S, 20 + Math.random() * 70, 10 + Math.random() * 40); }
  x.strokeStyle = 'rgba(0,0,0,.55)'; x.lineWidth = 1.5;
  for (let y = 0; y <= S; y += 32) { x.beginPath(); x.moveTo(0, y); x.lineTo(S, y); x.stroke(); }
  for (let y = 0; y < S; y += 32) for (let xx = (y / 32) % 2 ? 24 : 0; xx < S; xx += 48) { x.beginPath(); x.moveTo(xx, y); x.lineTo(xx, y + 32); x.stroke(); }
  for (let y = 12; y < S; y += 64) for (let xx = 6; xx < S; xx += 12) if (Math.random() < 0.55) { x.fillStyle = Math.random() < 0.85 ? '#ffe6a8' : '#9fd8ff'; x.fillRect(xx, y, 5, 3); }
  _stern = new THREE.CanvasTexture(c); _stern.wrapS = _stern.wrapT = THREE.RepeatWrapping; _stern.repeat.set(3, 1); _stern.colorSpace = THREE.SRGBColorSpace;
  return _stern;
}
