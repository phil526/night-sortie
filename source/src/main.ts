// NIGHT SORTIE: boot, screens, the OVA opening and the frame loop.
import * as THREE from 'three';
import './style.css';
import titleImg from '../art/ui/title.jpg';
import { Input } from './input';
import { Game, type Who } from './game';
import { Hud, Menu, hangarHtml, type MenuItem } from './ui';
import { Post } from './render/post';
import { setAniso } from './render/textures';
import { audio } from './audio/audio';
import { loadModels } from './render/models';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ARCADE, XBOX, claimController, goToArcade } from './platform';
import { skinButtons, iconSvg } from './buttons';
import { SUB_INFO } from './arms';
import { Opening } from './opening';
import { OVA } from './render/mechs';
import { BIND_ACTS, PAD_ACTS, ACT_LABEL, defaultKeys, defaultPad, mergeBinds, keysText, padText, keyName, padName, type BindAct, type KeyBinds, type PadBinds } from './controls';

const VERSION = '0.13.0';
const $ = (id: string) => document.getElementById(id)!;
const qs = new URLSearchParams(location.search);

// ------------------------------------------------------------------ settings and save
interface Save { night2: boolean; bestGrade: string; best: number; clears: number; dpad: boolean; quality: 'high' | 'low'; sfx: number; recSound?: boolean; mus: number; seenIntro: boolean; keys?: KeyBinds; pad?: PadBinds }
const SAVE_KEY = 'nightsortie.v1';
const save: Save = { night2: false, bestGrade: '', best: 0, clears: 0, dpad: false, quality: XBOX ? 'low' : 'high', sfx: 8, mus: 6, seenIntro: false };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch { /* fresh */ }
if (qs.has('low')) save.quality = 'low';
{ const b = mergeBinds(save.keys, save.pad); save.keys = b.keys; save.pad = b.pad; }
const store = () => { if (qs.has('nosave')) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };

// ------------------------------------------------------------------ renderer
const canvas = $('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const post = new Post(renderer);
const camera = new THREE.PerspectiveCamera(38, 16 / 9, 4, 320);
// high, steep camera like the reference: the frames are small, the battlefield is wide
const CAM = new THREE.Vector3(0, 58, 30);
let pixelScale = 1;
/** 0.13.0: the opening runs lighter on touch devices (iPad lag): 1x pixels, fewer lights and particles. */
let introLite = false;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, save.quality === 'high' && !introLite ? 1.6 : 1) * (introLite ? 1 : pixelScale);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  post.setSize(Math.floor(w * dpr), Math.floor(h * dpr));
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 58 : 38;
  camera.updateProjectionMatrix();
  OVA.res.value.set(w * dpr, h * dpr); OVA.width.value = 1.7 * dpr;
  if (game) game.fx.setScale((h * dpr * 0.5) / Math.tan((camera.fov * Math.PI) / 360) / (w / h < 1 ? 1 : 1));
  if (XBOX) document.documentElement.style.setProperty('--tv', String(h / 720));
}
window.addEventListener('resize', resize);

// ------------------------------------------------------------------ game objects
skinButtons();
const input = new Input(canvas, $('touch'));
input.keyBinds = save.keys!; input.padBinds = save.pad!;
input.setDpad(save.dpad);
const hud = new Hud();
const menu = new Menu();
let game: Game;
type Screen = 'title' | 'intro' | 'play' | 'pause' | 'dead' | 'clear';
let screen: Screen = 'title';
let dropT = -1, dropBrake = false;
let opening: Opening | null = null;

const events = {
  radio: (who: Who, l: string[]) => hud.radio(who, l),
  banner: (t: string, s?: string) => hud.banner(t, s),
  pickup: (t: string, s: string, c: string) => hud.pickup(t, s, c),
  dead: () => { if (screen === 'play') { screen = 'dead'; showDead(); } },
  clear: () => { screen = 'clear'; hud.show(false); showClear(); },
  boss: (on: boolean) => { $('bossbar').classList.toggle('on', on); if (on) audio.song('boss'); },
  levelUp: (lv: number) => hud.banner(`LEVEL ${lv}`, 'FRAME TUNED · ARMOUR AND DAMAGE UP'),
};
let hardRun = false;
function newGame() {
  OVA.ink = save.quality === 'high';
  if (game) { game.fx.clear(); }
  game = new Game(events, save.quality, hardRun);
  game.scene.environment = envMap(); game.scene.environmentIntensity = 0.07;
  game.onHurt = (dmg: number) => { post.hurt = 1; input.rumble(0.8, 0.5, 180); if (dmg >= 90) post.flash = Math.max(post.flash, 0.28); };
  input.screenToGround = (x, y) => {
    const v = new THREE.Vector3((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1, 0.5).unproject(camera);
    const d = v.sub(camera.position).normalize();
    const t = (1.9 - camera.position.y) / d.y; // aim plane at gun height
    return { x: camera.position.x + d.x * t, z: camera.position.z + d.z * t };
  };
  input.nearestFoe = () => game.nearestFoe();
  input.playerPos = () => game.p;
  hud.reset();
  resize();
}

function startSortie(intro: boolean, hard = false) {
  audio.unlock(); hardRun = hard;
  newGame();
  menu.hide(); $('title').classList.remove('on'); hud.show(false);
  document.body.classList.add('playing');
  document.body.classList.toggle('touch', input.touchDevice);
  $('bossbar').classList.remove('on');
  if (intro) {
    introLite = !qs.has('fullintro') && (qs.has('lite') || input.touchDevice || save.quality === 'low'); resize();
    screen = 'intro'; opening = new Opening(game, camera, post, CAM, game.scene.environment, save.quality, introLite, renderer, (landed) => { opening = null; if (introLite) { introLite = false; resize(); } camTarget.set(game.p.x, 0, game.p.z); beginPlay(!landed); });
  }
  else beginPlay(true);
}
function beginPlay(drop: boolean) {
  $('cine').classList.remove('on'); ($('cinetext') as HTMLElement).innerHTML = '';
  hud.show(true); screen = 'play';
  audio.song('zone'); audio.ambience(true);
  game.p.mech.root.visible = true;
  dropT = drop ? 0 : -1;
  if (hardRun) setTimeout(() => hud.banner('NIGHT 2', 'THE DIRECTORATE IS WAITING'), 1400);
  save.seenIntro = true; store();
  setTimeout(() => {
    if (game.t < 30) {
      hud.radio('okafor', ['Kestrel, Halcyon. You are down in the Dry Sea. The moon is up, so they see you as well as you see them.']);
      hud.radio('mira', ['Copy. Frame is green. Where is the relay?']);
      hud.radio('okafor', ['North, past the mesas. Link the relay beacon, then make for extraction. Directorate frames all along the route.']);
    }
  }, 1600);
}

// ------------------------------------------------------------------ menus
const options = (back: () => void): MenuItem[] => [
  { label: 'TOUCH CONTROLS', value: () => (save.dpad ? 'D-PAD' : 'JOYSTICK'), act: () => { save.dpad = !save.dpad; input.setDpad(save.dpad); store(); }, left: () => { save.dpad = !save.dpad; input.setDpad(save.dpad); store(); }, right: () => { save.dpad = !save.dpad; input.setDpad(save.dpad); store(); } },
  { label: 'PICTURE', value: () => (save.quality === 'high' ? 'HIGH' : 'LOW (FASTER)'), act: () => { save.quality = save.quality === 'high' ? 'low' : 'high'; store(); applyQuality(); }, left: () => { save.quality = 'low'; store(); applyQuality(); }, right: () => { save.quality = 'high'; store(); applyQuality(); } },
  { label: 'SOUND EFFECTS', value: () => '■'.repeat(save.sfx) + '□'.repeat(10 - save.sfx), act: () => { save.sfx = (save.sfx + 1) % 11; vol(); }, left: () => { save.sfx = Math.max(0, save.sfx - 1); vol(); }, right: () => { save.sfx = Math.min(10, save.sfx + 1); vol(); } },
  { label: 'SOUND SET', value: () => (save.recSound !== false ? 'RECORDED OVA' : 'CLASSIC SYNTH'), act: () => soundSet(save.recSound === false), left: () => soundSet(save.recSound === false), right: () => soundSet(save.recSound === false) },
  { label: 'MUSIC', value: () => '■'.repeat(save.mus) + '□'.repeat(10 - save.mus), act: () => { save.mus = (save.mus + 1) % 11; vol(); }, left: () => { save.mus = Math.max(0, save.mus - 1); vol(); }, right: () => { save.mus = Math.min(10, save.mus + 1); vol(); } },
  { label: 'CONTROLS', act: () => controlsMenu(() => menu.show('OPTIONS', '', options(back), menuCls())) },
  { label: 'BACK', act: back },
];
const menuCls = () => (screen === 'title' ? 'title' : '');

// ------------------------------------------------------------------ controls: remap keys and pad buttons
function controlsMenu(back: () => void) {
  menu.show('CONTROLS', 'CHOOSE WHAT TO REMAP', [
    { label: 'KEYBOARD AND MOUSE', act: () => bindMenu('keys', () => controlsMenu(back)) },
    { label: 'CONTROLLER', act: () => bindMenu('pad', () => controlsMenu(back)) },
    { label: 'RESET ALL TO DEFAULTS', act: () => { save.keys = defaultKeys(); save.pad = defaultPad(); input.keyBinds = save.keys; input.padBinds = save.pad; store(); hud.banner('CONTROLS RESET', 'BACK TO THE DEFAULT LAYOUT'); controlsMenu(back); } },
    { label: 'BACK', act: back },
  ], menuCls());
}
let bindBack: (() => void) | null = null;
function bindMenu(kind: 'keys' | 'pad', back: () => void, sel = 0) {
  bindBack = back;
  const acts: BindAct[] = kind === 'keys' ? [...BIND_ACTS] : PAD_ACTS;
  const note = kind === 'keys'
    ? 'SELECT AN ACTION, THEN PRESS A KEY OR MOUSE BUTTON · EACH ACTION KEEPS TWO · ← CLEARS THE SECOND · ESC CANCELS'
    : 'SELECT AN ACTION, THEN PRESS A BUTTON · EACH ACTION KEEPS TWO · ← CLEARS THE SECOND · MENU CANCELS · STICKS AND D-PAD MOVE AND AIM';
  let waiting: BindAct | null = null;
  const items: MenuItem[] = acts.map((a, i) => ({
    label: ACT_LABEL[a],
    value: () => (waiting === a ? (kind === 'keys' ? 'PRESS A KEY…' : 'PRESS A BUTTON…') : kind === 'keys' ? keysText(save.keys![a]) : padText(save.pad![a])),
    act: () => {
      if (input.listening) return;
      waiting = a; menu.refresh();
      const done = () => { waiting = null; store(); bindMenu(kind, back, i); };
      if (kind === 'keys') input.listenForKey(code => {
        if (code) {
          // a key does one job: take it off any other action, then put it first here (keeping one older key)
          for (const o of BIND_ACTS) if (o !== a) save.keys![o] = save.keys![o].filter(c => c !== code);
          save.keys![a] = [code, ...save.keys![a].filter(c => c !== code)].slice(0, 2);
          audio.play('lock', 0.6); hud.banner(ACT_LABEL[a], keyName(code));
        }
        done();
      });
      else input.listenForPad(btn => {
        if (btn !== null) {
          for (const o of PAD_ACTS) if (o !== a) save.pad![o] = (save.pad![o] ?? []).filter(b => b !== btn);
          save.pad![a] = [btn, ...(save.pad![a] ?? []).filter(b => b !== btn)].slice(0, 2);
          audio.play('lock', 0.6); hud.banner(ACT_LABEL[a], padName(btn));
        }
        done();
      });
    },
    left: () => { if (input.listening) return; if (kind === 'keys') save.keys![a] = save.keys![a].slice(0, 1); else save.pad![a] = (save.pad![a] ?? []).slice(0, 1); store(); },
  }));
  items.push(
    { label: 'RESET TO DEFAULTS', act: () => { if (kind === 'keys') { save.keys = defaultKeys(); input.keyBinds = save.keys; } else { save.pad = defaultPad(); input.padBinds = save.pad; } store(); bindMenu(kind, back, acts.length); } },
    { label: 'BACK', act: () => { if (!input.listening) back(); } });
  menu.show(kind === 'keys' ? 'KEYBOARD AND MOUSE' : 'CONTROLLER', note, items, menuCls() + ' binds');
  menu.select(sel);
}
void mergeBinds; void ({} as KeyBinds | PadBinds);
function soundSet(on: boolean) { save.recSound = on; audio.setRecorded(on); store(); }
function vol() { audio.setVol(save.sfx / 10, save.mus / 10); store(); }
function applyQuality() { post.enabled = save.quality === 'high'; renderer.shadowMap.enabled = save.quality === 'high'; resize(); }

function showTitle() {
  screen = 'title'; audio.ambience(false); audio.hold('jetLoop', 0); document.getElementById('landmarks')!.innerHTML = '';
  hud.show(false); document.body.classList.remove('playing'); $('cine').classList.remove('on'); $('bigmap').style.display = 'none';
  $('title').classList.add('on');
  audio.song('title');
  const items: MenuItem[] = [{ label: 'NEW SORTIE', act: () => startSortie(true) }];
  if (save.seenIntro) items.push({ label: 'SKIP THE OPENING', act: () => startSortie(false) });
  if (save.night2) items.push({ label: 'NIGHT 2 · HARD', act: () => startSortie(false, true) });
  items.push({ label: 'HOW TO PLAY', act: showHelp }, { label: 'OPTIONS', act: () => menu.show('OPTIONS', '', options(showTitle), 'title') });
  if (ARCADE) items.push({ label: 'BACK TO ARCADE', act: goToArcade });
  menu.show('', save.clears ? `ZONE CLEARED ${save.clears}× · BEST ${fmt(save.best)}${save.bestGrade ? ' · RANK ' + save.bestGrade : ''}` : '', items, 'title');
}
const K = (a: BindAct) => keysText(save.keys![a]), P = (a: BindAct) => padText(save.pad![a]);
function showHelp() {
  const pad = input.padUsed || XBOX, touch = input.touchDevice;
  const lines = touch
    ? 'LEFT THUMB moves · RIGHT THUMB aims and fires the rifle<br>BOOST: tap to dodge (twice in a row), hold to skate and carve, pull back hard to skid-turn · HOP jumps, hold it to hover<br>MISSILE fires a homing volley at your lock<br>SABER lunges at a locked frame nearby · REPAIR uses a charge · MAP shows the zone'
    : pad ? `LEFT STICK moves · RIGHT STICK aims and fires (or ${P('fire')})<br>${P('boost')} boost (tap to dodge, hold to skate, pull back hard to skid-turn) · ${P('hop')} hop (hold to hover)<br>${P('missile')} missiles · ${P('saber')} beam saber · ${P('special')} special weapon · ${P('repair')} repair · ${P('reload')} reload · ${P('map')} map · MENU pause<br>Remap buttons in OPTIONS › CONTROLS`
      : `${K('up')} ${K('left')} ${K('down')} ${K('right')} moves · MOUSE aims · ${K('fire')} fires the rifle<br>${K('boost')} boost (tap to dodge, hold to skate, pull back hard to skid-turn) · ${K('hop')} hop (hold to hover) · ${K('missile')} missiles · ${K('saber')} beam saber · ${K('special')} special weapon<br>${K('repair')} repair · ${K('reload')} reload · ${K('map')} map · ESC pause<br>Remap keys in OPTIONS › CONTROLS`;
  menu.show('HOW TO PLAY', `${lines}<br><br>Your lock jumps to the enemy nearest your aim. Gold-marked aces carry better parts.<br>Link the relay beacon (your checkpoint), beat the commander, and reach the extraction beacon.`, [{ label: 'BACK', act: showTitle }], 'title help');
}
function pause() {
  if (screen !== 'play') return;
  screen = 'pause'; audio.duck(true); audio.hold('jetLoop', 0);
  const items: MenuItem[] = [
    { label: 'RESUME', act: resume },
    { label: 'HANGAR', act: () => menu.show('HANGAR', 'PARTS FITTED TO THE KESTREL', [{ label: 'BACK', act: pauseMenu }], '', hangarHtml(game)) },
    { label: 'OPTIONS', act: () => menu.show('OPTIONS', '', options(pauseMenu)) },
    { label: 'RESTART SORTIE', act: () => startSortie(false) },
    { label: 'QUIT TO TITLE', act: showTitle },
  ];
  if (ARCADE) items.push({ label: 'BACK TO ARCADE', act: goToArcade });
  function pauseMenu() { menu.show('PAUSED', 'THE DRY SEA', items); }
  pauseMenu();
}
function resume() { menu.hide(); screen = 'play'; audio.duck(false); }
function showDead() {
  audio.song(null);
  menu.show('FRAME LOST', game.checkpoint ? 'Halcyon can drop a fresh Kestrel at the relay beacon.' : 'Halcyon can drop a fresh Kestrel at the landing zone.', [
    { label: 'DROP A NEW FRAME', act: () => { menu.hide(); game.respawn(); screen = 'play'; audio.song('zone'); dropT = 0; } },
    { label: 'RESTART SORTIE', act: () => startSortie(false) },
    { label: 'QUIT TO TITLE', act: showTitle },
  ]);
}
const fmt = (s: number) => s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '--';
function showClear() {
  save.clears++; save.best = save.best ? Math.min(save.best, game.timeTaken) : game.timeTaken;
  const L = game.level, gr = L.grade(), order = 'DCBAS';
  if (!save.bestGrade || order.indexOf(gr.letter) > order.indexOf(save.bestGrade)) save.bestGrade = gr.letter;
  const unlock = !save.night2 && order.indexOf(gr.letter) >= 2;
  if (unlock) save.night2 = true;
  store();
  $('bossbar').classList.remove('on');
  const bar = (k: number) => '■'.repeat(Math.round(k * 10)) + '□'.repeat(10 - Math.round(k * 10));
  const rows = `TIME ${fmt(game.timeTaken)} ${bar(gr.time)}<br>DAMAGE TAKEN ${Math.round(L.dmgTaken)} ${bar(gr.dmg)}<br>ACES ${L.aces} / ${L.acesTotal} ${bar(gr.aces)}<br>BEST BOOST COMBO ×${L.bestCombo} ${bar(gr.combo)}`;
  const extras = [`BLACK BOXES ${game.imm.boxesFound} / ${game.imm.boxes.length}`, `SECRET PATHS ${game.imm.secretsFound} / ${game.world.secrets.length}`, L.silent ? 'SILENT ENTRY' : '', L.walker?.safe ? 'WALKER SAVED' : '', L.duelsWon ? `DUELS WON ${L.duelsWon}` : ''].filter(Boolean).join(' · ');
  menu.show(hardRun ? 'NIGHT 2 CLEAR' : 'ZONE CLEAR', `<div class="grade ${gr.letter}">${gr.letter}</div>${rows}${extras ? '<br>' + extras : ''}<br>WRECKS ${game.kills} · PARTS ${game.found} · LEVEL ${game.p.level}${unlock ? '<br><br><b style="color:#ffd84a">NIGHT 2 UNLOCKED · tougher frames, more aces</b>' : save.night2 ? '' : '<br><br>Rank B or better unlocks Night 2.'}`, [
    { label: 'FLY IT AGAIN', act: () => startSortie(false, hardRun) },
    ...(save.night2 && !hardRun ? [{ label: 'NIGHT 2 · HARD', act: () => startSortie(false, true) }] : []),
    { label: 'TITLE', act: showTitle },
  ], '', hangarHtml(game));
}

// ------------------------------------------------------------------ Xbox help
let readyAt = 0;
function xboxHelp() {
  if (!XBOX) return;
  const n = $('xbox');
  const ready = input.pads().length > 0;
  n.innerHTML = ready ? 'CONTROLLER READY' : 'HOLD THE MENU BUTTON, THEN CHOOSE <b>USE GAME CONTROLS</b><br>HOLD THE VIEW BUTTON FOR FULL SCREEN';
  n.classList.toggle('on', !ready || (performance.now() - readyAt < 3000));
  if (ready && !readyAt) readyAt = performance.now();
}

// ------------------------------------------------------------------ loop
let last = performance.now();
let fpsAvg = 60, lowFor = 0;
const camTarget = new THREE.Vector3();
function frame(now: number) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsAvg += (1 / Math.max(dt, 1e-3) - fpsAvg) * 0.05;
  const m = input.takeMenu();
  if (m.confirm || m.pause) audio.unlock();
  audio.update();
  xboxHelp();
  if (screen === 'title') { menu.input(m, menu.el.classList.contains('binds') && bindBack ? bindBack : menu.el.querySelector('.mtitle')?.textContent ? showTitle : undefined); renderTitle(now); return; }
  if (screen === 'pause' || screen === 'dead' || screen === 'clear') menu.input(m, menu.el.classList.contains('binds') && bindBack ? bindBack : screen === 'pause' ? resume : undefined);
  if (screen === 'play' && (m.pause || (m.back && !menu.open))) pause();
  const inp = input.poll();
  if (screen === 'intro') {
    void inp;
    if (!opening || !opening.update(dt, m.confirm || m.back || m.pause)) { if (opening) opening.finish(true); }
    return;
  }
  if (game.hitstop > 0) { game.hitstop -= dt; dt *= 0.15; }
  if (screen === 'play' || screen === 'dead' || screen === 'clear') {
    if (screen !== 'play' || dropT >= 0) { inp.fire = inp.boost = inp.missile = inp.saber = inp.repair = false; inp.mx = inp.mz = 0; }
    if (!(window as any).__hold) game.update(dt, inp);
  }
  const p = game.p;
  // the drop: the frame falls from the carrier on its thrusters and lands in a ring of dust
  if (dropT >= 0) {
    dropT += dt;
    const k = Math.min(1, dropT / 1.1), y = (1 - k) * (1 - k) * 36;
    p.mech.root.position.y = y;
    // last stretch: the thrusters fire hard to brake, flaring and blowing the sand out from under it
    const brake = k > 0.62 ? 1 : 0;
    p.mech.boost = 1; p.mech.flare = Math.max(p.mech.flare, brake);
    for (const f of p.mech.flames) f.scale.set(1.2 + brake * 0.5, 1.6 + brake * 1.4, 1.2 + brake * 0.5);
    if (Math.random() < 0.8) game.fx.thrust(p.x, y + 1.5, p.z + 0.5, 0, 0);
    if (brake) {
      if (Math.random() < 0.6) game.fx.flashLight(p.x, y + 1, p.z - 1, 0x70c0ff, 6, 0.1);
      if (y < 12) for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28; game.fx.dust(p.x + Math.sin(a) * 2, p.z + Math.cos(a) * 2, Math.sin(a) * 10, Math.cos(a) * 10, 1.1); }
      if (!dropBrake) { dropBrake = true; audio.play('dash', 0.9, 0.7); }
    }
    if (k >= 1) {
      dropT = -1; dropBrake = false; p.mech.root.position.y = 0; audio.play('thud'); audio.play('boom', 0.6, 1.3); game.shake = 0.85; post.flash = 0.6;
      p.mech.crouch = 1.4;
      for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.28; game.fx.dust(p.x + Math.sin(a) * 1.5, p.z + Math.cos(a) * 1.5, Math.sin(a) * 18, Math.cos(a) * 18, 2); }
      for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28; game.fx.glow.emit(p.x + Math.sin(a) * 1.2, 0.3, p.z + Math.cos(a) * 1.2, Math.sin(a) * 9, 2.5, Math.cos(a) * 9, 0.35, 0.5, 0.12, 0xffd080, 0xff6010, 1, 2, -14); }
      game.fx.shock.push({ x: p.x, z: p.z, t: 0, max: 0.6, r: 14 });
      game.fx.flashLight(p.x, 2, p.z, 0x9fd8ff, 9, 0.35);
    }
  }
  // camera: follows with a lead towards the aim, and shakes
  const lead = 4.5;
  const target = new THREE.Vector3(p.x + Math.sin(p.aimYaw) * lead, 0, p.z + Math.cos(p.aimYaw) * lead * 0.75);
  // on a lookout ledge the camera pulls back and leans towards what lies ahead
  const lk = game.imm.lookK; if (lk > 0.01) target.lerp(game.imm.look, 0.45 * lk);
  camTarget.lerp(target, Math.min(1, dt * 3.2 * (1 - lk * 0.6)));
  const sh = game.shake * game.shake * 0.8;
  const portrait = camera.fov > 45;
  const pull = 1 + lk * 0.7;
  camera.position.set(camTarget.x + CAM.x + (Math.random() - 0.5) * sh, (CAM.y + (portrait ? 8 : 0)) * pull + (Math.random() - 0.5) * sh * 0.5, camTarget.z + (CAM.z + (portrait ? 4 : 0)) * pull + (Math.random() - 0.5) * sh);
  camera.lookAt(camTarget.x, 0, camTarget.z - 1);
  const co = (window as any).__camOverride; if (co) { camera.position.set(co[0], co[1], co[2]); camera.lookAt(co[3], co[4], co[5]); }
  $('touch').classList.toggle('strike', !!game.level?.strikeReady);
  { const sk = game.arms?.kind ?? null, tb = document.querySelector('.tb-special') as HTMLElement | null;
    $('touch').classList.toggle('sub', !!sk);
    if (tb && sk && tb.dataset.sub !== sk) { tb.dataset.sub = sk; tb.innerHTML = `${iconSvg(sk)}<span>${SUB_INFO[sk].short}</span>`; } }
  game.fx.cam.copy(camera.position); post.fx = game.fx; if (screen === 'play') game.imm.screen(camera);
  post.mat.uniforms.uMood.value.copy(game.mood); post.hurt = Math.max(0, post.hurt - dt * 2.5); post.flash = Math.max(0, post.flash - dt * 3);
  post.render(game.scene, camera, now / 1000);
  if (screen === 'play' || screen === 'pause' || screen === 'dead') hud.update(dt, game, camera);
  if (screen === 'dead') hud.show(false); else if (screen === 'play' && dropT < 0) hud.show(true);
  if (fpsAvg < 40 && pixelScale > 0.6) { lowFor += dt; if (lowFor > 3) { pixelScale -= 0.15; lowFor = 0; resize(); } } else lowFor = 0;
}

function renderTitle(now: number) {
  const t = now / 1000;
  ($('titleart') as HTMLElement).style.transform = `scale(1.08) translate(${Math.sin(t * 0.07) * 1.2}%, ${Math.cos(t * 0.05) * 0.8}%)`;
}

let envTex: THREE.Texture | null = null;
/** A dim studio environment so painted metal has highlights to reflect (the moon does the rest). */
function envMap() {
  if (!envTex) { const pm = new THREE.PMREMGenerator(renderer); envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
  return envTex;
}
// ------------------------------------------------------------------ start
function boot() {
  ($('titleart') as HTMLImageElement).src = titleImg;
  $('ver').textContent = `v${VERSION}`;
  claimController();
  newGame();
  applyQuality();
  audio.setVol(save.sfx / 10, save.mus / 10); audio.recorded = save.recSound !== false;
  document.addEventListener('pointerdown', () => audio.unlock());
  document.addEventListener('keydown', () => audio.unlock());
  $('pausebtn').addEventListener('click', () => pause());
  window.addEventListener('popstate', () => { if (screen === 'play') pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'play') pause(); });
  $('loading').remove();
  if (qs.has('autostart')) startSortie(false);
  else showTitle();
  requestAnimationFrame(frame);
  (window as any).__ns = { THREE, audio, get opening() { return opening; }, snap() { camTarget.set(game.p.x, 0, game.p.z); }, get game() { return game; }, startSortie, input, save, get screen() { return screen; }, renderer, post };
}
loadModels().then(() => { try { boot(); } catch (e) { const l = document.getElementById('loading'); if (l) l.textContent = 'Could not start: ' + (e as Error).message; throw e; } });
