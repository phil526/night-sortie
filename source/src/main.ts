// NIGHT SORTIE: boot, screens, the OVA opening and the frame loop.
import * as THREE from 'three';
import './style.css';
import titleImg from '../art/ui/title.jpg';
import { Input, type PlayerInput } from './input';
import { Game, type Who } from './game';
import { Hud, Menu, hangarHtml, type MenuItem } from './ui';
import { Post } from './render/post';
import { setAniso } from './render/textures';
import { audio } from './audio/audio';
import { loadModels } from './render/models';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ARCADE, XBOX, claimController, goToArcade } from './platform';
import { skinButtons, iconSvg } from './buttons';
import { SUB_INFO, type Sub } from './arms';
import { Bay } from './bay';
import { GRADE_COL, GRADE_NAME, type Slot, type Part } from './loot';
import { kitFit } from './profile';
import { applyKit } from './render/kit';
import { frameHtml, ratings, startInstall, updateInstall, installing, setFrameLabel } from './frameui';
import { GRADE_HEX } from './loot';
import { loadProfile, applyProfile, syncProfile, SLOTS, fitted, tuned, slotParts, isFitted, partHtml, compareHtml, tuneCost, scrapValue, scrapPart, xpNeed, TUNE_MAX, STASH_MAX, LEVEL_MAX, gradeBonus, type Kept } from './profile';
import { Opening } from './opening';
import { setLifePR } from './hangarlife';
import { Chatter } from './chatter';
import { STAGES, ST, setStage, stageIndex } from './stages';
import { CampaignMap } from './campaign';
import { OVA } from './render/mechs';
import { CLASS_IDS, classOf, classHtml, type ClassId } from './classes';
import { BIND_ACTS, PAD_ACTS, ACT_LABEL, defaultKeys, defaultPad, mergeBinds, keysText, padText, keyName, padName, type BindAct, type KeyBinds, type PadBinds } from './controls';

const VERSION = '0.26.2';
const $ = (id: string) => document.getElementById(id)!;
const qs = new URLSearchParams(location.search);

// ------------------------------------------------------------------ settings and save
interface Save { night2: boolean; bestGrade: string; best: number; clears: number; dpad: boolean; quality: 'high' | 'low'; sfx: number; recSound?: boolean; voices?: boolean; mus: number; seenIntro: boolean; keys?: KeyBinds; pad?: PadBinds; pilot?: unknown; op?: number; cls?: ClassId; wing?: 'off' | 'cpu' | 'p2'; cls2?: ClassId; cam?: 'top' | 'chase'; cuts?: boolean; ops?: Record<string, { clears: number; best: number; grade: string }> }
const SAVE_KEY = 'nightsortie.v1';
const save: Save = { night2: false, bestGrade: '', best: 0, clears: 0, dpad: false, quality: XBOX ? 'low' : 'high', sfx: 8, mus: 6, seenIntro: false };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch { /* fresh */ }
if (qs.has('low')) save.quality = 'low';
{ const b = mergeBinds(save.keys, save.pad); save.keys = b.keys; save.pad = b.pad; }
/** 0.15.0: the pilot's lasting profile: level, scrap, the hangar of parts, special weapons found. */
const prof = loadProfile(save.pilot); save.pilot = prof;
const store = () => { if (game?.prof) syncProfile(game, prof); if (qs.has('nosave')) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };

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
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); setLifePR(dpr);
  post.setSize(Math.floor(w * dpr), Math.floor(h * dpr));
  camera.aspect = w / h;
  camera.fov = chaseView() ? (w / h < 1 ? 74 : 56) : w / h < 1 ? 58 : 38;
  if (screen !== 'bay') camera.near = chaseView() ? 0.3 : 4;
  if (screen !== 'bay') camera.far = chaseView() ? 175 : 320;
  camera.updateProjectionMatrix();
  OVA.res.value.set(w * dpr, h * dpr); OVA.width.value = 1.7 * dpr;
  if (game) game.fx.setScale((h * dpr * 0.5) / Math.tan((camera.fov * Math.PI) / 360) / (w / h < 1 ? 1 : 1));
  if (XBOX) document.documentElement.style.setProperty('--tv', String(h / 720));
  if (screen === 'bay') bayView();
}
window.addEventListener('resize', resize);

// ------------------------------------------------------------------ game objects
skinButtons();
const input = new Input(canvas, $('touch'));
input.keyBinds = save.keys!; input.padBinds = save.pad!;
input.setDpad(save.dpad);
const hud = new Hud();
const menu = new Menu();
// 0.26.0: the campaign chart (destinations unlock one by one)
const cmap = new CampaignMap();
const opRec = (i: number) => { const S = STAGES[i]; const r = save.ops?.[S.id] ?? (S.id === 'drysea' && save.clears ? { clears: save.clears, best: save.best, grade: save.bestGrade } : null); return r && r.clears ? r : null; };
const allOps = new URLSearchParams(location.search).has('allops');
const opOpen = (i: number) => allOps || i === 0 || !!opRec(i) || !!opRec(i - 1);
function showMap(o: { sel: number; from?: number; to?: number; confirm: string; back: string; onPick: (i: number) => void; onBack: () => void }) {
  menu.hide(); hideFrame(); screen = 'map';
  cmap.show({ sel: o.sel, from: o.from, to: o.to, rec: opRec, open: opOpen, confirmLabel: o.confirm, backLabel: o.back, onPick: i => { cmap.hide(); o.onPick(i); }, onBack: () => { cmap.hide(); o.onBack(); }, fmt });
}
let game: Game;
let introTap = false, introArm = 0; // 0.21.2: skipping takes two presses, so a stray touch or held button never skips the film
type Screen = 'title' | 'bay' | 'intro' | 'play' | 'pause' | 'dead' | 'clear' | 'map';
let screen: Screen = 'title';
let dropT = -1, dropBrake = false, coopZoom = 1;
let opening: Opening | null = null;

const events = {
  radio: (who: Who, l: string[], o?: { opt?: boolean; own?: boolean; join?: boolean }) => hud.radio(who, l, o),
  banner: (t: string, s?: string) => hud.banner(t, s),
  pickup: (t: string, s: string, c: string) => hud.pickup(t, s, c),
  dead: () => { if (screen === 'play') { screen = 'dead'; showDead(); } },
  clear: () => { screen = 'clear'; hud.show(false); showClear(); },
  boss: (on: boolean) => { $('bossbar').classList.toggle('on', on); if (on) audio.song('boss'); },
  levelUp: (lv: number) => hud.banner(`PILOT LEVEL ${lv}`, lv >= LEVEL_MAX ? 'TOP RANK · ARMOUR AND DAMAGE UP' : 'ARMOUR AND DAMAGE UP · KEPT BETWEEN SORTIES'),
  persist: () => { dirty = true; },
};
let dirty = false, storedAt = 0;
let hardRun = false;
function newGame() {
  OVA.ink = save.quality === 'high';
  if (game) { game.fx.clear(); }
  setStage(save.op ?? 0);
  game = new Game(events, save.quality, hardRun, prof.level, classOf(save.cls));
  game.chat = new Chatter(game, (w, t, u) => screen === 'play' && hud.bark(w, t, u), (w, t, first) => hud.radio(w, [t], { own: first }));
  $('zone').textContent = ST.title; ($('bossbar').querySelector('span') as HTMLElement).textContent = `${ST.boss.name} · '${ST.boss.short}'`;
  game.scene.environment = envMap(); game.scene.environmentIntensity = 0.07;
  { const v = new THREE.Vector3(); audio.ear = (x, y, z) => { v.set(x, y, z).project(camera); const p = game.p; return { pan: Math.max(-1, Math.min(1, v.x)), dist: Math.hypot(x - p.x, z - p.z) }; }; } // 0.18.0: sounds pan by where they are on screen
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

function skipLabel(armed: boolean) {
  const el = $('opSkip'); el.classList.toggle('armed', armed);
  el.textContent = armed ? (input.touchDevice ? 'TAP AGAIN TO SKIP' : 'PRESS AGAIN TO SKIP') : (input.touchDevice ? 'TAP TWICE · SKIP' : 'PRESS TWICE · SKIP');
}
function startSortie(intro: boolean, hard = false) {
  input.resetTouchCursor();
  audio.unlock(); hardRun = hard;
  closeBay();
  if ((save.op ?? 0) !== 0) intro = false; // 0.19: the opening film belongs to the Dry Sea
  newGame();
  applyProfile(game, prof); prof.sorties++; store();
  // 0.21.0: co-op: the second frame (a second pad, or the computer when there is none)
  if ((save.wing ?? 'cpu') !== 'off') { const q = game.addP2(classOf(save.cls2 ?? 'bastion'), save.wing !== 'p2'); if (intro && (save.op ?? 0) === 0) q.mech.root.visible = false; }
  menu.hide(); $('title').classList.remove('on'); hud.show(false);
  document.body.classList.add('playing');
  document.body.classList.toggle('touch', input.touchDevice);
  $('bossbar').classList.remove('on');
  if (intro) {
    introLite = !qs.has('fullintro') && (qs.has('lite') || input.touchDevice || save.quality === 'low'); resize();
    screen = 'intro'; introTap = false; introArm = 0; document.body.classList.add('intro'); skipLabel(false);
    opening = new Opening(game, camera, post, CAM, game.scene.environment, save.quality, introLite, renderer, (landed) => { opening = null; document.body.classList.remove('intro'); if (introLite) { introLite = false; resize(); } camTarget.set(game.p.x, 0, game.p.z); beginPlay(!landed); });
  }
  else beginPlay(true);
}
function beginPlay(drop: boolean) {
  $('cine').classList.remove('on'); ($('cinetext') as HTMLElement).innerHTML = '';
  hud.show(true); screen = 'play'; camMode(true);
  audio.song('zone'); audio.ambience(true);
  game.p.mech.root.visible = true;
  if (game.p2) { const q = game.p2, p = game.p; q.mech.root.visible = true; q.x = p.x + 3.5; q.z = p.z + 2.5; q.yaw = q.aimYaw = p.yaw; q.mech.root.position.set(q.x, 0, q.z); hud.banner(q.cpu ? 'WINGMAN ONLINE' : 'PLAYER 2 ONLINE', `${q.cls.code} ${q.cls.name} · ${q.cpu ? 'COMPUTER PILOT' : 'SECOND CONTROLLER'}`); }
  dropT = drop ? 0 : -1;
  if (ST.id !== 'drysea' && drop) setTimeout(() => hud.banner(ST.title, ST.sub), 600);
  if (hardRun) setTimeout(() => hud.banner('NIGHT 2', 'THE DIRECTORATE IS WAITING'), ST.id !== 'drysea' && drop ? 4200 : 1400);
  save.seenIntro = true; store();
  setTimeout(() => {
    if (game.t < 30) {
      for (const [w, l] of ST.txt.intro) hud.radio(w, [l]);
      game.chat?.start();
    }
  }, 1600);
}

// ------------------------------------------------------------------ 0.15.0: the hangar between sorties
let bay: Bay | null = null, bayIntro = false, bayBack: () => void = () => {};
function bayView() {
  const w = window.innerWidth, h = window.innerHeight;
  // keep the frame clear of the menu: to the right on a wide screen, to the top on a tall one
  if (w / h >= 1) camera.setViewOffset(w, h, -w * 0.2, 0, w, h); else camera.setViewOffset(w, h, 0, h * 0.24, w, h);
  camera.updateProjectionMatrix();
}
function openBay(intro: boolean, hard: boolean) {
  audio.unlock(); hardRun = hard; bayIntro = intro;
  if (game?.prof) { syncProfile(game, prof); store(); }
  if (!bay) bay = new Bay(envMap(), input.touchDevice || save.quality === 'low');
  bay.setFrame(save.cls ?? 'kestrel', prof.startSub); bay.setSub(prof.startSub); bay.focus = 'ALL'; bayKit();
  hud.show(false); document.body.classList.remove('playing'); $('cine').classList.remove('on'); $('bigmap').style.display = 'none'; $('bossbar').classList.remove('on');
  $('title').classList.remove('on'); $('landmarks').innerHTML = '';
  audio.ambience(false); audio.hold('jetLoop', 0); audio.hold('servoLoop', 0); audio.song('title');
  camera.near = 0.3; camera.fov = window.innerWidth / window.innerHeight < 1 ? 62 : 40;
  screen = 'bay'; bayView();
  bayMenu();
}
function closeBay() {
  hideFrame();
  if (screen !== 'bay' && !camera.view) return;
  camera.clearViewOffset(); camera.near = 4; camera.updateProjectionMatrix(); resize();
}
const xpBar = () => { const k = prof.level >= LEVEL_MAX ? 1 : Math.min(1, prof.xp / xpNeed(prof.level)); return `<span class="xpbar"><i style="width:${Math.round(k * 100)}%"></i></span>`; };
function pilotBar() {
  let ap = 1000 + (prof.level - 1) * 60;
  for (const s of SLOTS) { const k = fitted(prof, s); if (k) ap += tuned(k).stats.ap ?? 0; }
  return `<div class="pilot"><b>PILOT LV ${prof.level}${prof.level >= LEVEL_MAX ? ' · MAX' : ''}</b>${xpBar()}<span>AP ${Math.round(ap * classOf(save.cls).ap)}</span><span>DAMAGE +${(prof.level - 1) * 7}%</span><span class="scrap">SCRAP ${prof.scrap}</span><span>HANGAR ${prof.stash.length}/${STASH_MAX}</span></div>`;
}
const partLabel = (k: Kept) => `<b style="color:${GRADE_COL[k.grade]}">${tuned(k).name}</b>${k.isNew ? ' <i class="newtag">NEW</i>' : ''}`;
// 0.20.0: the fitted parts' kit on the hangar frame, the FRAME STATUS panel and the install moment
function bayKit() { if (bay) applyKit(bay.mech, kitFit(prof)); }
let framePanel: HTMLDivElement | null = null;
function showFrame(focus: Slot | null, preview?: Part | null) {
  if (!framePanel) { framePanel = document.createElement('div'); framePanel.id = 'framep'; document.body.appendChild(framePanel); }
  framePanel.innerHTML = frameHtml(prof, focus, preview); framePanel.classList.add('on');
}
function hideFrame() { framePanel?.classList.remove('on'); }
function runInstall(k: Kept, verb: 'INSTALLING' | 'TUNING', before: number[], then: () => void) {
  const B = bay!; menu.hide(); hideFrame(); B.focus = k.slot; B.install(GRADE_HEX[k.grade]);
  startInstall({
    slot: k.slot, name: tuned(k).name.toUpperCase(), grade: k.grade, verb, before, after: ratings(prof),
    onKit: () => { bayKit(); B.fitFx(); audio.play('thud', 0.6, 1.2); },
    onDone: then,
    sound: w => { if (w === 'clank') { audio.play('creak', 0.5); audio.play('clank', 0.5, 0.8); } else if (w === 'weld') { audio.play('zap', 0.4, 1.4); audio.play('reload', 0.6); } else { audio.stinger('rare', 0.9); audio.play('chime', 0.8); } },
  });
}
function bayMenu(sel = 0) {
  const B = bay!;
  bayBack = showTitle;
  const subs: (Sub | null)[] = [null, ...prof.subs];
  const cycleSub = (d: number) => {
    if (!prof.subs.length) { audio.play('clank', 0.5); return; }
    const i = subs.indexOf(prof.startSub); prof.startSub = subs[(i + d + subs.length) % subs.length]; B.setSub(prof.startSub); B.fitFx(); audio.play('reload', 0.6); store();
  };
  const items: MenuItem[] = SLOTS.map(s => {
    const n = slotParts(prof, s).length, fresh = prof.stash.some(k => k.slot === s && k.isNew);
    return {
      label: `${s}${fresh ? ' <i class="newtag">NEW</i>' : ''}`,
      value: () => { const k = fitted(prof, s); return k ? tuned(k).name.toUpperCase() : 'STANDARD ISSUE'; },
      info: () => partHtml(fitted(prof, s), null, true) + `<div class="pspare">${n ? `${n} PART${n > 1 ? 'S' : ''} IN THE HANGAR FOR THIS SLOT` : 'NO PARTS FOR THIS SLOT YET · WRECKS, CACHES AND ACES DROP THEM'}</div>`,
      hover: () => { B.focus = s; showFrame(s); },
      act: () => slotMenu(s),
    };
  });
  // 0.21.0: the frame class, and who flies alongside (the computer, a second controller, or nobody)
  const cycleCls = (d: number, two = false) => {
    const cur = two ? (save.cls2 ?? 'bastion') : (save.cls ?? 'kestrel'), n = CLASS_IDS[(CLASS_IDS.indexOf(cur) + d + CLASS_IDS.length) % CLASS_IDS.length];
    if (two) save.cls2 = n; else save.cls = n;
    B.setFrame(n, prof.startSub); bayKit(); B.fitFx(); audio.play('clank', 0.6, 0.9); audio.play('reload', 0.5); store(); bayMenu(two ? SLOTS.length + 2 : 0);
  };
  const WINGS = ['cpu', 'p2', 'off'] as const;
  const cycleWing = (d: number) => { const i = WINGS.indexOf(save.wing ?? 'cpu'); save.wing = WINGS[(i + d + WINGS.length) % WINGS.length]; audio.play('tick', 0.8); store(); menu.refresh(); };
  const wingName = () => ({ cpu: 'COMPUTER', p2: 'PLAYER 2', off: 'SOLO' }[save.wing ?? 'cpu']);
  const frameItem: MenuItem = {
    label: 'FRAME',
    value: () => { const c = classOf(save.cls); return `${c.code} ${c.name}`; },
    info: () => classHtml(classOf(save.cls)) + '<div class="pspare">← → TO CHOOSE · PARTS AND TUNING CARRY ACROSS ALL THREE</div>',
    hover: () => { B.focus = 'ALL'; showFrame(null); },
    act: () => cycleCls(1), left: () => cycleCls(-1), right: () => cycleCls(1),
  };
  const wingItem: MenuItem = {
    label: 'WINGMAN',
    value: wingName,
    info: () => `<div class="pname">${wingName()}</div><div class="pstats">${save.wing === 'off' ? 'Fly alone.' : save.wing === 'p2' ? 'Two players on one screen. P2 flies with a second controller (on a PC or tablet, one controller is P2 and P1 keeps the keyboard or touch). Until a controller is there, the computer flies P2.' : 'A computer pilot keeps formation off your shoulder, picks fights near you, fires missiles at tough targets and cuts up close.'}${save.wing === 'off' ? '' : '<br>A downed frame reboots beside its partner. The sortie ends only if both go down.'}</div><div class="pspare">← → COMPUTER · PLAYER 2 · SOLO</div>`,
    hover: () => { B.focus = 'ALL'; showFrame(null); },
    act: () => cycleWing(1), left: () => cycleWing(-1), right: () => cycleWing(1),
  };
  const frame2Item: MenuItem = {
    label: 'WINGMAN FRAME',
    value: () => (save.wing === 'off' ? '—' : (c => `${c.code} ${c.name}`)(classOf(save.cls2 ?? 'bastion'))),
    info: () => save.wing === 'off' ? '<div class="pname none">NO WINGMAN</div>' : classHtml(classOf(save.cls2 ?? 'bastion')) + '<div class="pspare">← → TO CHOOSE THE SECOND FRAME</div>',
    hover: () => { B.focus = 'ALL'; showFrame(null); },
    act: () => cycleCls(1, true), left: () => cycleCls(-1, true), right: () => cycleCls(1, true),
  };
  items.unshift(frameItem);
  items.push(wingItem, frame2Item);
  items.push({
    label: 'SPECIAL WEAPON',
    value: () => (prof.startSub ? SUB_INFO[prof.startSub].name : prof.subs.length ? 'NONE' : 'LOCKED'),
    info: () => prof.subs.length
      ? (prof.startSub ? `<div class="pname" style="color:#60d8ff">${SUB_INFO[prof.startSub].name}</div><div class="pstats">${SUB_INFO[prof.startSub].how}<br>LAUNCHES WITH ${SUB_INFO[prof.startSub].give} ROUNDS</div>` : '<div class="pname none">NONE</div>')
        + `<div class="pspare">← → TO CHANGE · ${prof.subs.length} OF 4 FOUND</div>`
      : '<div class="pname none">LOCKED</div><div class="pstats">Pick up a special weapon in the field and it is yours to launch with from then on.</div>',
    hover: () => { B.focus = 'SPECIAL'; showFrame(null); },
    act: () => cycleSub(1), left: () => cycleSub(-1), right: () => cycleSub(1),
  });
  const toggleIntro = () => { if ((save.op ?? 0) === 0) bayIntro = !bayIntro; };
  const cycleOp = (d: number) => { let i = save.op ?? 0; for (let n = 0; n < STAGES.length; n++) { i = (i + d + STAGES.length) % STAGES.length; if (opOpen(i)) break; } save.op = i; if (save.op !== 0) bayIntro = false; audio.play('tick', 0.8); store(); };
  const opMap = () => { const at = items.indexOf(opItem); showMap({ sel: save.op ?? 0, confirm: 'SET COURSE', back: 'BACK TO THE HANGAR', onPick: i => { save.op = i; if (i !== 0) bayIntro = false; store(); screen = 'bay'; bayMenu(at); }, onBack: () => { screen = 'bay'; bayMenu(at); } }); };
  const opItem: MenuItem = {
    label: 'OPERATION',
    value: () => { const S = STAGES[save.op ?? 0]; return `${S.op} · ${S.title}`; },
    info: () => { const S = STAGES[save.op ?? 0], rec = save.ops?.[S.id] ?? (S.id === 'drysea' && save.clears ? { clears: save.clears, best: save.best, grade: save.bestGrade } : null);
      const open = STAGES.filter((_, i) => opOpen(i)).length;
      return `<div class="pname">${S.title}${rec ? '' : ' <i class="newtag">NEW</i>'}</div><div class="pstats">${S.sub}<br>${S.blurb}${rec ? `<br><b>CLEARED ${rec.clears}× · BEST ${fmt(rec.best)}${rec.grade ? ' · RANK ' + rec.grade : ''}</b>` : ''}</div><div class="pspare">SELECT TO OPEN THE CAMPAIGN CHART · ← → TO CHOOSE · ${open} OF ${STAGES.length} DESTINATIONS OPEN</div>`; },
    hover: () => { B.focus = 'LAUNCH'; showFrame(null); },
    act: opMap, left: () => cycleOp(-1), right: () => cycleOp(1),
  };
  items.push(opItem);
  items.push(
    {
      label: hardRun ? 'LAUNCH · NIGHT 2' : 'LAUNCH', cls: 'launch',
      value: () => (bayIntro && (save.op ?? 0) === 0 ? 'WITH THE OPENING' : 'QUICK DROP'),
      info: () => `<div class="pname">${hardRun ? 'NIGHT 2 · ' : ''}${STAGES[save.op ?? 0].title}</div><div class="pstats">SORTIE ${prof.sorties + 1}${prof.level > 1 ? `<br>Directorate frames scale with your level: +${Math.round((prof.level - 1) * 4.5)}% armour` : ''}${(save.op ?? 0) === 0 ? '<br>← → opening on or off' : ''}</div>`,
      hover: () => { B.focus = 'LAUNCH'; showFrame(null); },
      left: toggleIntro, right: toggleIntro,
      act: () => {
        menu.hide(); hideFrame(); B.launch(); audio.play('catapult', 1); audio.play('door', 0.5, 1.3);
        setTimeout(() => { if (screen === 'bay') startSortie(bayIntro, hardRun); }, 900);
      },
    },
    { label: 'BACK TO TITLE', hover: () => { B.focus = 'ALL'; showFrame(null); }, act: () => { hideFrame(); showTitle(); } },
  );
  // the deck shows the wingman's frame while its item is picked, P1's otherwise
  for (const it of items) { const h = it.hover; it.hover = () => { const id = it === frame2Item && save.wing !== 'off' ? (save.cls2 ?? 'bastion') : (save.cls ?? 'kestrel'); if (B.mech.kind !== id) { B.setFrame(id, prof.startSub); bayKit(); } const c = classOf(id); setFrameLabel(`${c.code} ${c.name}`); h?.(); }; }
  menu.show('HANGAR', 'CV-03 HALCYON · LAUNCH DECK', items, 'bay', pilotBar());
  menu.select(sel);
}
function slotMenu(s: Slot, sel = 0, note = '') {
  const B = bay!;
  bayBack = () => { clearNew(s); bayMenu(SLOTS.indexOf(s) + 1); };
  const list = slotParts(prof, s), cur = fitted(prof, s);
  const items: MenuItem[] = list.map(k => ({
    label: partLabel(k),
    value: () => (isFitted(prof, k) ? 'FITTED' : GRADE_NAME[k.grade]),
    info: () => partHtml(k, cur ? tuned(cur) : null, isFitted(prof, k)),
    hover: () => { B.focus = s; showFrame(s, tuned(k)); },
    act: () => { clearNew(s); partMenu(k); },
  }));
  items.push({ label: 'BACK', info: () => partHtml(cur, null, true), hover: () => { B.focus = s; showFrame(s); }, act: bayBack });
  menu.show(s, note || (list.length ? `${list.length} IN THE HANGAR · SCRAP ${prof.scrap}` : 'NOTHING HERE YET · WRECKS, CACHES AND ACES DROP PARTS'), items, 'bay', pilotBar());
  menu.select(sel);
}
function clearNew(s: Slot) { let ch = false; for (const k of prof.stash) if (k.slot === s && k.isNew) { k.isNew = false; ch = true; } if (ch) store(); }
function partMenu(k: Kept, sel = 0, note = '') {
  const B = bay!, s = k.slot;
  const back = () => slotMenu(s, Math.max(0, slotParts(prof, s).indexOf(k)));
  bayBack = back;
  let armed = false;
  const card = () => { const cur = fitted(prof, s); return partHtml(k, cur ? tuned(cur) : null, isFitted(prof, k)); };
  const items: MenuItem[] = [];
  if (!isFitted(prof, k)) items.push({
    label: 'FIT TO YOUR FRAMES', info: card, hover: () => { B.focus = s; showFrame(s, tuned(k)); },
    act: () => { const before = ratings(prof); prof.fit[s] = k.id; store(); runInstall(k, 'INSTALLING', before, () => slotMenu(s, slotParts(prof, s).indexOf(k), `${tuned(k).name.toUpperCase()} FITTED`)); },
  });
  if (k.tune < TUNE_MAX) {
    const cost = tuneCost(k);
    items.push({
      label: `TUNE TO +${k.tune + 1}`, value: () => `${cost} SCRAP`,
      info: () => { const next = { ...k, tune: k.tune + 1 }; return `<div class="pname" style="color:${GRADE_COL[k.grade]}">${tuned(next).name}</div><div class="pgrade">EVERY BONUS +12%</div><div class="pcmp">AFTER TUNING<br>${compareHtml(tuned(next), tuned(k))}</div><div class="pspare">${prof.scrap >= cost ? `SCRAP ${prof.scrap} → ${prof.scrap - cost}` : `NEED ${cost} SCRAP · YOU HAVE ${prof.scrap}`}</div>`; },
      hover: () => { B.focus = s; showFrame(s, isFitted(prof, k) ? tuned({ ...k, tune: k.tune + 1 }) : undefined); },
      act: () => {
        if (prof.scrap < cost) { audio.play('clank', 0.6); partMenu(k, items.findIndex(i => i.label.startsWith('TUNE')), `NOT ENOUGH SCRAP · NEED ${cost}`); return; }
        const before = ratings(prof); prof.scrap -= cost; k.tune++; if (game) game.scrap = prof.scrap; store();
        const done = () => partMenu(k, k.tune < TUNE_MAX ? items.findIndex(i => i.label.startsWith('TUNE')) : 0, `TUNED TO +${k.tune}`);
        if (isFitted(prof, k)) runInstall(k, 'TUNING', before, done); else { B.fitFx(); audio.play('rare', 0.8); audio.play('reload', 0.6, 1.2); done(); }
      },
    });
  } else items.push({ label: 'FULLY TUNED', info: card, hover: () => { B.focus = s; }, act: () => audio.play('clank', 0.4) });
  items.push({
    label: 'SCRAP IT', value: () => (armed ? 'PRESS AGAIN' : `+${scrapValue(k)} SCRAP`),
    info: () => card() + `<div class="pspare">${isFitted(prof, k) ? 'FITTED NOW · THE SLOT GOES BACK TO STANDARD ISSUE · ' : ''}CAN'T BE UNDONE</div>`,
    hover: () => { B.focus = s; },
    act: () => {
      if (!armed) { armed = true; menu.refresh(); return; }
      const v = scrapValue(k); scrapPart(prof, k); bayKit(); if (game) game.scrap = prof.scrap; audio.play('clank'); audio.play('thud', 0.5, 0.8); store();
      slotMenu(s, 0, `STRIPPED FOR ${v} SCRAP · SCRAP ${prof.scrap}`);
    },
  });
  items.push({ label: 'BACK', info: card, hover: () => { B.focus = s; }, act: back });
  menu.show(tuned(k).name.toUpperCase(), note || `${GRADE_NAME[k.grade]} ${s} · SCRAP ${prof.scrap}`, items, 'bay', pilotBar());
  menu.select(sel);
}

// ------------------------------------------------------------------ menus
const options = (back: () => void): MenuItem[] => [
  { label: 'TOUCH CONTROLS', value: () => (save.dpad ? 'D-PAD' : 'JOYSTICK'), act: () => { save.dpad = !save.dpad; input.setDpad(save.dpad); store(); }, left: () => { save.dpad = !save.dpad; input.setDpad(save.dpad); store(); }, right: () => { save.dpad = !save.dpad; input.setDpad(save.dpad); store(); } },
  { label: 'CAMERA', value: () => (save.cam === 'chase' ? 'CHASE (BEHIND)' : 'TOP-DOWN'), act: () => setCam(save.cam === 'chase' ? 'top' : 'chase', false), left: () => setCam(save.cam === 'chase' ? 'top' : 'chase', false), right: () => setCam(save.cam === 'chase' ? 'top' : 'chase', false) },
  { label: 'CUTAWAYS', value: () => (save.cuts !== false ? 'ON' : 'OFF'), act: () => { save.cuts = save.cuts === false; store(); }, left: () => { save.cuts = save.cuts === false; store(); }, right: () => { save.cuts = save.cuts === false; store(); } },
  { label: 'PICTURE', value: () => (save.quality === 'high' ? 'HIGH' : 'LOW (FASTER)'), act: () => { save.quality = save.quality === 'high' ? 'low' : 'high'; store(); applyQuality(); }, left: () => { save.quality = 'low'; store(); applyQuality(); }, right: () => { save.quality = 'high'; store(); applyQuality(); } },
  { label: 'SOUND EFFECTS', value: () => '■'.repeat(save.sfx) + '□'.repeat(10 - save.sfx), act: () => { save.sfx = (save.sfx + 1) % 11; vol(); }, left: () => { save.sfx = Math.max(0, save.sfx - 1); vol(); }, right: () => { save.sfx = Math.min(10, save.sfx + 1); vol(); } },
  { label: 'RADIO VOICES', value: () => (save.voices !== false ? 'ON' : 'OFF'), act: () => voicesSet(save.voices === false), left: () => voicesSet(save.voices === false), right: () => voicesSet(save.voices === false) },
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
function voicesSet(on: boolean) { save.voices = on; audio.voiceOn = on; if (!on) audio.voiceStop(); store(); }
function soundSet(on: boolean) { save.recSound = on; audio.setRecorded(on); store(); }
function vol() { audio.setVol(save.sfx / 10, save.mus / 10); store(); }
function applyQuality() { post.enabled = save.quality === 'high'; renderer.shadowMap.enabled = save.quality === 'high'; resize(); }

function showTitle() {
  closeBay();
  if (game?.prof) { syncProfile(game, prof); store(); }
  screen = 'title'; audio.ambience(false); audio.hold('jetLoop', 0); audio.hold('servoLoop', 0); document.getElementById('landmarks')!.innerHTML = '';
  hud.show(false); document.body.classList.remove('playing'); $('cine').classList.remove('on'); $('bigmap').style.display = 'none';
  $('title').classList.add('on');
  audio.song('title');
  // 0.15.0: every sortie starts in the hangar, where the loadout is chosen
  const items: MenuItem[] = [{ label: save.seenIntro ? 'SORTIE' : 'NEW SORTIE', act: () => openBay(!save.seenIntro, false) }];
  if (save.night2) items.push({ label: 'NIGHT 2 · HARD', act: () => openBay(false, true) });
  items.push({ label: 'HOW TO PLAY', act: showHelp }, { label: 'OPTIONS', act: () => menu.show('OPTIONS', '', options(showTitle), 'title') });
  if (ARCADE) items.push({ label: 'BACK TO ARCADE', act: goToArcade });
  const pl = prof.level > 1 || prof.stash.length || prof.scrap ? `PILOT LV ${prof.level} · SCRAP ${prof.scrap} · ${prof.stash.length} PARTS IN THE HANGAR` : '';
  menu.show('', [pl, save.clears ? `ZONE CLEARED ${save.clears}× · BEST ${fmt(save.best)}${save.bestGrade ? ' · RANK ' + save.bestGrade : ''}` : ''].filter(Boolean).join('<br>'), items, 'title');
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
  screen = 'pause'; if (document.pointerLockElement) document.exitPointerLock?.(); audio.duck(true); audio.hold('jetLoop', 0); audio.hold('servoLoop', 0); store();
  const items: MenuItem[] = [
    { label: 'RESUME', act: resume },
    { label: 'LOADOUT', act: () => { store(); menu.show('LOADOUT', 'PARTS FITTED TO THE KESTREL · CHANGE AND TUNE THEM IN THE HANGAR BETWEEN SORTIES', [{ label: 'BACK', act: pauseMenu }], '', hangarHtml(game) + pilotBar()); } },
    { label: 'OPTIONS', act: () => menu.show('OPTIONS', '', options(pauseMenu)) },
    { label: 'RESTART SORTIE', act: () => startSortie(false, hardRun) },
    { label: 'BACK TO THE HANGAR', act: () => openBay(false, hardRun) },
    { label: 'QUIT TO TITLE', act: showTitle },
  ];
  if (ARCADE) items.push({ label: 'BACK TO ARCADE', act: goToArcade });
  function pauseMenu() { menu.show('PAUSED', ST.title, items); }
  pauseMenu();
}
function resume() { menu.hide(); screen = 'play'; audio.duck(false); }
function showDead() {
  audio.song(null); store();
  menu.show('FRAME LOST', game.checkpoint ? 'Halcyon can drop a fresh Kestrel at the relay beacon.' : 'Halcyon can drop a fresh Kestrel at the landing zone.', [
    { label: 'DROP A NEW FRAME', act: () => { menu.hide(); game.respawn(); screen = 'play'; audio.song('zone'); dropT = 0; } },
    { label: 'RESTART SORTIE', act: () => startSortie(false, hardRun) },
    { label: 'BACK TO THE HANGAR', act: () => openBay(false, hardRun) },
    { label: 'QUIT TO TITLE', act: showTitle },
  ]);
}
const fmt = (s: number) => s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '--';
function showClear() {
  save.clears++; save.best = save.best ? Math.min(save.best, game.timeTaken) : game.timeTaken;
  const L = game.level, gr = L.grade(), order = 'DCBAS';
  if (!save.bestGrade || order.indexOf(gr.letter) > order.indexOf(save.bestGrade)) save.bestGrade = gr.letter;
  // 0.19: every operation keeps its own record
  { const ops = (save.ops ??= {}), o = (ops[ST.id] ??= { clears: 0, best: 0, grade: '' }); o.clears++; o.best = o.best ? Math.min(o.best, game.timeTaken) : game.timeTaken; if (!o.grade || order.indexOf(gr.letter) > order.indexOf(o.grade)) o.grade = gr.letter; }
  const unlock = !save.night2 && order.indexOf(gr.letter) >= 2;
  const nx = stageIndex() + 1, next = nx < STAGES.length ? nx : -1;
  const opened = next >= 0 && !save.ops?.[STAGES[next].id];
  if (unlock) save.night2 = true;
  // 0.15.0: the Halcyon pays out scrap for the rank (more on Night 2)
  const bonus = Math.round((gradeBonus[gr.letter] ?? 8) * (hardRun ? 1.5 : 1));
  game.scrap += bonus;
  store();
  $('bossbar').classList.remove('on');
  const bar = (k: number) => '■'.repeat(Math.round(k * 10)) + '□'.repeat(10 - Math.round(k * 10));
  const rows = `TIME ${fmt(game.timeTaken)} ${bar(gr.time)}<br>DAMAGE TAKEN ${Math.round(L.dmgTaken)} ${bar(gr.dmg)}<br>ACES ${L.aces} / ${L.acesTotal} ${bar(gr.aces)}<br>BEST BOOST COMBO ×${L.bestCombo} ${bar(gr.combo)}`;
  const extras = [`${ST.txt.wreckBox === 'BLACK BOX' ? 'BLACK BOXES' : ST.txt.wreckBox + 'S'} ${game.imm.boxesFound} / ${game.imm.boxes.length}`, `SECRET PATHS ${game.imm.secretsFound} / ${game.world.secrets.length}`, L.silent ? 'SILENT ENTRY' : '', L.walker?.safe ? 'WALKER SAVED' : '', L.duelsWon ? `DUELS WON ${L.duelsWon}` : ''].filter(Boolean).join(' · ');
  menu.show(hardRun ? 'NIGHT 2 CLEAR' : 'ZONE CLEAR', `<b>${ST.op} · ${ST.title}</b><div class="grade ${gr.letter}">${gr.letter}</div>${rows}${extras ? '<br>' + extras : ''}<br>WRECKS ${game.kills} · PARTS ${game.found} · PILOT LV ${game.p.level}<br><b style="color:#ffd84a">RANK BONUS +${bonus} SCRAP</b> · SCRAP ${prof.scrap}${opened ? `<br><b style="color:#8fe8ff">NEW DESTINATION · ${STAGES[next].op} ${STAGES[next].title}</b>` : next < 0 ? '<br><b style="color:#ffd84a">CAMPAIGN COMPLETE · EVERY DESTINATION CLEARED</b>' : ''}${unlock ? '<br><br><b style="color:#ffd84a">NIGHT 2 UNLOCKED · tougher frames, more aces</b>' : save.night2 ? '' : '<br><br>Rank B or better unlocks Night 2.'}`, [
    { label: next >= 0 ? 'CONTINUE · CAMPAIGN CHART' : 'CAMPAIGN CHART', act: () => {
      const here = stageIndex();
      if (next >= 0) { save.op = next; store(); }
      showMap({ sel: next >= 0 ? next : here, from: here, to: next >= 0 ? next : undefined, confirm: 'TO THE HANGAR', back: 'TITLE', onPick: i => { save.op = i; store(); openBay(false, hardRun); }, onBack: showTitle });
    } },
    { label: 'BACK TO THE HANGAR', act: () => openBay(false, hardRun) },
    ...(save.night2 && !hardRun ? [{ label: 'NIGHT 2 · HARD', act: () => openBay(false, true) }] : []),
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
  let dt = Math.min(0.05, (now - last) / 1000) * ((window as any).__dtScale || 1); last = now;
  fpsAvg += (1 / Math.max(dt, 1e-3) - fpsAvg) * 0.05;
  const m = input.takeMenu();
  if (m.confirm || m.pause) audio.unlock();
  audio.update();
  xboxHelp();
  if (dirty && now - storedAt > 2000 && game?.prof) { dirty = false; storedAt = now; store(); }
  if (screen === 'map') { cmap.input(m); cmap.update(dt); return; }
  if (screen === 'bay' && bay) { if (installing()) updateInstall(dt, !!m.confirm); else menu.input(m, menu.el.classList.contains('binds') && bindBack ? bindBack : bayBack); bay.update(dt, camera); post.render(bay.scene, camera, now / 1000); return; }
  if (screen === 'title') { menu.input(m, menu.el.classList.contains('binds') && bindBack ? bindBack : menu.el.querySelector('.mtitle')?.textContent ? showTitle : undefined); renderTitle(now); return; }
  if (screen === 'pause' || screen === 'dead' || screen === 'clear') menu.input(m, menu.el.classList.contains('binds') && bindBack ? bindBack : screen === 'pause' ? resume : undefined);
  if (screen === 'play' && (m.pause || (m.back && !menu.open))) pause();
  // 0.21.0: which pad flies P2 (two pads: the second; one pad on a PC or tablet: that pad, P1 keeps keys/mouse/touch)
  { const q = game?.p2, ps = input.pads(); let idx: number | null = null;
    if (q && save.wing === 'p2' && (screen === 'play' || screen === 'intro')) idx = ps.length >= 2 ? ps[1].index : ps.length === 1 && !XBOX ? ps[0].index : null;
    input.p2Pad = idx; if (q && save.wing === 'p2') { const was = q.cpu; q.cpu = idx === null; if (was !== q.cpu && screen === 'play') hud.banner(q.cpu ? 'P2 CONTROLLER LOST' : 'PLAYER 2 JOINED', q.cpu ? 'THE COMPUTER FLIES P2 UNTIL IT IS BACK' : `${q.cls.code} ${q.cls.name}`); } }
  input.chase = chaseView() && screen === 'play';
  const inp = input.poll();
  const inp2 = game?.p2 && !game.p2.cpu && input.p2Pad !== null ? input.pollPad(input.p2Pad) : null;
  if (screen === 'play' && input.takeCam()) setCam(save.cam === 'chase' ? 'top' : 'chase', true);
  if (screen === 'play' && chaseView()) chaseControl(dt, inp, inp2, dropT < 0);
  if (screen === 'intro') {
    void inp;
    const press = (introTap || m.confirm || m.back || m.pause) && !!opening && opening.t > 1.2; introTap = false;
    let skip = false;
    if (introArm > 0) { introArm -= dt; if (press) skip = true; else if (introArm <= 0) skipLabel(false); }
    else if (press) { introArm = 3; skipLabel(true); }
    if (!opening || !opening.update(dt, skip)) { if (opening) opening.finish(true); }
    return;
  }
  if (game.hitstop > 0) { game.hitstop -= dt; dt *= 0.15; }
  const cs = cutSlow(); dt *= cs;
  if (screen === 'play' || screen === 'dead' || screen === 'clear') {
    if (screen !== 'play' || dropT >= 0) { for (const i of [inp, inp2]) if (i) { i.fire = i.boost = i.missile = i.saber = i.repair = false; i.mx = i.mz = 0; } }
    if (!(window as any).__hold) game.update(dt, inp, (screen !== 'play' || dropT >= 0) && game.p2 ? { ...inp, hop: false, aimed: false, special: false, reload: false, map: false, strike: false } : inp2);
  }
  const p = game.p;
  // the drop: the frame falls from the carrier on its thrusters and lands in a ring of dust (0.21: P2 a beat behind)
  if (dropT >= 0) {
    dropT += dt;
    let landed = 0;
    game.players.forEach((q, n) => {
      const k = Math.max(0, Math.min(1, (dropT - n * 0.35) / 1.1)), y = (1 - k) * (1 - k) * 36;
      const was = q.mech.root.position.y;
      q.mech.root.position.y = y;
      // last stretch: the thrusters fire hard to brake, flaring and blowing the sand out from under it
      const brake = k > 0.62 ? 1 : 0;
      q.mech.boost = 1; q.mech.flare = Math.max(q.mech.flare, brake);
      for (const f of q.mech.flames) f.scale.set(1.2 + brake * 0.5, 1.6 + brake * 1.4, 1.2 + brake * 0.5);
      if (Math.random() < 0.8) game.fx.thrust(q.x, y + 1.5, q.z + 0.5, 0, 0);
      if (brake) {
        if (Math.random() < 0.6) game.fx.flashLight(q.x, y + 1, q.z - 1, 0x70c0ff, 6, 0.1);
        if (y < 12) for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28; game.fx.dust(q.x + Math.sin(a) * 2, q.z + Math.cos(a) * 2, Math.sin(a) * 10, Math.cos(a) * 10, 1.1); }
        if (!dropBrake && n === 0) { dropBrake = true; audio.play('dash', 0.9, 0.7); }
      }
      if (k >= 1) {
        landed++;
        if (was > 0) {
          q.mech.root.position.y = 0; audio.play('thud'); audio.play('boom', 0.6, 1.3); game.shake = 0.85; if (n === 0) post.flash = 0.6;
          q.mech.crouch = 1.4;
          for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.28; game.fx.dust(q.x + Math.sin(a) * 1.5, q.z + Math.cos(a) * 1.5, Math.sin(a) * 18, Math.cos(a) * 18, 2); }
          for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28; game.fx.glow.emit(q.x + Math.sin(a) * 1.2, 0.3, q.z + Math.cos(a) * 1.2, Math.sin(a) * 9, 2.5, Math.cos(a) * 9, 0.35, 0.5, 0.12, 0xffd080, 0xff6010, 1, 2, -14); }
          game.fx.shock.push({ x: q.x, z: q.z, t: 0, max: 0.6, r: 14 });
          game.fx.flashLight(q.x, 2, q.z, 0x9fd8ff, 9, 0.35);
        }
      }
    });
    if (landed === game.players.length) { dropT = -1; dropBrake = false; }
  }
  game.viewYaw = chaseView() ? camYaw : Math.PI;
  watchCuts(dt);
  if (cut) cutCamera(dt / cs); // the shot runs on screen time, the world under it runs slow
  else if (chaseView()) chaseCamera(dt);
  else {
  // camera: follows with a lead towards the aim, and shakes
  const lead = 4.5;
  const target = new THREE.Vector3(p.x + Math.sin(p.aimYaw) * lead, 0, p.z + Math.cos(p.aimYaw) * lead * 0.75);
  // 0.21.0 co-op: frame both pilots (the middle of the two), pulling back as they spread out
  let spread = 0;
  { const q = game.p2; if (q && !q.dead && q.mech.root.visible) { if (p.dead) target.set(q.x, 0, q.z); else { spread = Math.hypot(q.x - p.x, q.z - p.z); target.set((p.x + q.x) / 2 + Math.sin(p.aimYaw) * lead * 0.5, 0, (p.z + q.z) / 2 + Math.cos(p.aimYaw) * lead * 0.4); } } }
  coopZoom += ((1 + Math.max(0, spread - 12) / 44) - coopZoom) * Math.min(1, dt * 2);
  // on a lookout ledge the camera pulls back and leans towards what lies ahead
  const lk = game.imm.lookK; if (lk > 0.01) target.lerp(game.imm.look, 0.45 * lk);
  camTarget.lerp(target, Math.min(1, dt * 3.2 * (1 - lk * 0.6)));
  const sh = game.shake * game.shake * 0.8;
  const portrait = camera.fov > 45;
  const pull = (1 + lk * 0.7) * coopZoom;
  camera.position.set(camTarget.x + CAM.x + (Math.random() - 0.5) * sh, (CAM.y + (portrait ? 8 : 0)) * pull + (Math.random() - 0.5) * sh * 0.5, camTarget.z + (CAM.z + (portrait ? 4 : 0)) * pull + (Math.random() - 0.5) * sh);
  camera.lookAt(camTarget.x, 0, camTarget.z - 1);
  }
  threatHud(screen === 'play' && dropT < 0 && !cut);
  const co = (window as any).__camOverride; if (co) { camera.position.set(co[0], co[1], co[2]); camera.lookAt(co[3], co[4], co[5]); }
  $('touch').classList.toggle('strike', !!game.level?.strikeReady);
  { const sk = game.arms?.kind ?? null, tb = document.querySelector('.tb-special') as HTMLElement | null;
    $('touch').classList.toggle('sub', !!sk);
    if (tb && sk && tb.dataset.sub !== sk) { tb.dataset.sub = sk; tb.innerHTML = `${iconSvg(sk)}<span>${SUB_INFO[sk].short}</span>`; } }
  game.fx.cam.copy(camera.position); post.fx = game.fx; if (screen === 'play') game.imm.screen(camera);
  post.mat.uniforms.uMood.value.copy(game.mood); post.hurt = Math.max(0, post.hurt - dt * 2.5); post.flash = Math.max(0, post.flash - dt * 3);
  post.render(game.scene, camera, now / 1000);
  if (screen === 'play' || screen === 'pause' || screen === 'dead') hud.update(dt, game, camera);
  coopHud(screen === 'play' && dropT < 0);
  if (screen === 'dead') hud.show(false); else if (screen === 'play' && dropT < 0) hud.show(true);
  if (fpsAvg < 40 && pixelScale > 0.6) { lowFor += dt; if (lowFor > 3) { pixelScale -= 0.15; lowFor = 0; resize(); } } else lowFor = 0;
}

// ------------------------------------------------------------------ 0.22.0: chase camera (third person, low behind the frame)
// Philip 12 Dec: "switch camera to a third person view" like a mech-sim clip. The view sits low behind and to the right of
// the frame so it stands in the lower left; the right stick / arrows / mouse turn it, the left stick moves relative to it,
// and the guns fire where it looks, snapping to a lock inside the hexagon aim box. T / L3 / the VIEW key swap views.
let camYaw = Math.PI, camPitch = 0, chaseDist = 10, chaseSide = 3, chaseReady = false, camAuto = 0, camRoll = 0;
const chaseAt = new THREE.Vector3(), chaseLook = new THREE.Vector3();
function chaseView() { return save.cam === 'chase' && (screen === 'play' || screen === 'pause' || screen === 'dead' || screen === 'clear'); }
/** Body classes, touch label, fov and near plane for the current view. */
function camMode(fresh: boolean) {
  const on = chaseView();
  document.body.classList.toggle('chase', on); if (!on) { document.body.classList.remove('zoom'); zoomK = 0; if (game?.p) { game.p.hard = false; game.p.paints = []; } }
  const lab = document.querySelector('.tstick.aim .tlabel'); if (lab) lab.textContent = on ? 'LOOK + FIRE' : 'AIM + FIRE';
  if (on && (fresh || !chaseReady) && game?.p) { camYaw = game.p.aimYaw; camPitch = 0.08; chaseReady = false; }
  if (game) game.aimCone = on ? 0.34 : 0.22;
  if (!on && document.pointerLockElement) document.exitPointerLock?.();
  if (!on && game?.scene.background && (game.scene.background as THREE.Texture).repeat) { const bg = game.scene.background as THREE.Texture; bg.repeat.set(1, 1); bg.offset.set(0, 0); }
  if (!on && game?.scene.fog) { const f = game.scene.fog as THREE.Fog; f.near = ST.fog[1]; f.far = ST.fog[2]; }
  resize();
}
function setCam(mode: 'top' | 'chase', banner: boolean) {
  save.cam = mode; store(); camMode(true);
  if (banner) hud.banner(mode === 'chase' ? 'CHASE CAMERA' : 'TOP-DOWN CAMERA', mode === 'chase'
    ? (input.touchDevice ? 'DRAG TO AIM · FIRE · ZOOM · LOCK · VIEW SWAPS BACK' : input.padUsed ? 'RT FIRE · LT ZOOM · R3 LOCK · HOLD RB MISSILES · L3 BACK' : 'CLICK FIRE · RIGHT-CLICK ZOOM · Z LOCK · HOLD Q MISSILES · T BACK')
    : (input.touchDevice ? 'VIEW KEY · SWAP BACK' : input.padUsed ? 'L3 · SWAP BACK' : 'T · SWAP BACK'));
  if (menu.open) menu.refresh();
}
function chaseControl(dt: number, inp: PlayerInput, inp2: PlayerInput | null, live: boolean) {
  // 0.24.0 lock-on shooter controls: the stick / mouse / thumb aims a crosshair (the hex box centre) up and down too,
  // foes inside the box lock, R3 / middle-click / Z / LOCK holds a lock and the view tracks it, LT / right mouse / ZOOM zooms.
  const [mdx, mdy] = input.takeLook(), P = game.p;
  zoomK += ((inp.zoom ? 1 : 0) - zoomK) * Math.min(1, dt * 9);
  if ((zoomK > 0.5) !== document.body.classList.contains('zoom')) document.body.classList.toggle('zoom', zoomK > 0.5);
  game.aimCone = 0.26 - 0.1 * zoomK;
  const sens = 1 - 0.55 * zoomK;
  const lx = inp.aimed ? inp.ax : 0, ly = inp.aimed ? inp.az : 0;
  // 0.25.4: free cursor. Where the page can't lock the mouse pointer (the Claude link runs in a frame that may refuse it),
  // the pointer stays on screen: the shot goes where the pointer is, and the view turns when it nears the screen edge.
  // 0.26.2: on touch, the last place a finger aimed is the cursor (until then the crosshair stays in the middle)
  const tcur = input.touchUsed && !input.padUsed ? input.tCursor : null;
  const free = (!document.pointerLockElement && input.mouseActive && !input.padUsed && !input.touchUsed) || !!tcur;
  const [cux, cuy] = tcur ?? input.cursor, cnx = Math.max(-1, Math.min(1, (cux / window.innerWidth) * 2 - 1)), cny = Math.max(-1, Math.min(1, 1 - (cuy / window.innerHeight) * 2));
  if (live && inp.lockTap) {
    if (P.hard) { P.hard = false; audio.play('tick', 0.6, 0.9); }
    else { const t = P.lock ?? game.pickLock(P, P.aimYaw, P.aimPitch, 0.7); if (t) { P.lock = t; P.hard = true; audio.play('lock', 0.7, 1.2); } else audio.play('tick', 0.5, 0.7); }
  }
  if (P.hard && (!P.lock || P.lock.dead)) P.hard = false;
  if (live && P.hard && P.lock) {
    // held lock: the view swings onto the target; a flick of the stick, the D-pad or a quick mouse swipe moves to the next one
    const fl = inp.flick || (Math.abs(lx) > 0.8 && Math.abs(flickPrev) <= 0.8 ? Math.sign(lx) : 0) || (!free && Math.abs(mdx) > 60 ? Math.sign(mdx) : 0);
    flickPrev = lx;
    if (fl) game.switchLock(P, fl);
    const L = P.lock, d = Math.hypot(L.x - P.x, L.z - P.z), by = Math.max(P.mech.root.position.y || 0, game.world.groundY(P.x, P.z)) + 4.2;
    const wy = Math.atan2(L.x - P.x, L.z - P.z), wp = Math.max(-0.4, Math.min(0.9, Math.atan2(game.aimHeight(L) - by + 1.2, Math.max(4, d)) + 0.17));
    const k = Math.min(1, dt * 7);
    // 0.25.2: manual aim means the crosshair itself must sit on the target, so steer by where it shows on screen
    // (the camera sits off the shoulder, so pointing it from the frame at the target would leave the crosshair beside it)
    lockV.set(L.x, game.aimHeight(L), L.z).project(camera);
    if (lockV.z < 1 && Math.abs(lockV.x) < 1.1 && Math.abs(lockV.y) < 1.1) {
      const tv = Math.tan((camera.fov * Math.PI) / 360), th = tv * camera.aspect;
      const ox = free ? cnx : 0, oy = free ? cny : 0; // with a free pointer, bring the target under the pointer instead of the centre
      camYaw -= (Math.atan(lockV.x * th) - Math.atan(ox * th)) * k; camPitch = Math.max(-0.4, Math.min(0.9, camPitch + (Math.atan(lockV.y * tv) - Math.atan(oy * tv)) * k));
    } else { camYaw += angDiffM(wy, camYaw) * k; camPitch += (wp - camPitch) * k; }
  } else if (live) {
    flickPrev = lx;
    if (free) {
      // pointer near the left/right edge turns the view, near the top/bottom tilts it
      // (a touch cursor turns the view only while the finger is down, from a little further in)
      const eg = tcur ? (input.tCursorDown ? 0.6 : 2) : 0.72;
      const ex = Math.abs(cnx) > eg ? Math.sign(cnx) * Math.min(1, (Math.abs(cnx) - eg) / (1 - eg)) : 0, ey = !tcur && Math.abs(cny) > 0.8 ? Math.sign(cny) * ((Math.abs(cny) - 0.8) / 0.2) : 0;
      camYaw -= (lx * Math.abs(lx) * 2.7 + ex * 2.2) * dt * sens + (tcur ? mdx * 0.0042 * sens : 0);
      camPitch = Math.max(-0.4, Math.min(0.9, camPitch - (ly * Math.abs(ly) * 1.6 - ey * 1.1) * dt * sens - (tcur ? mdy * 0.0032 * sens : 0)));
    } else {
    camYaw -= (lx * Math.abs(lx) * 2.7 * dt + mdx * 0.0042) * sens;
    camPitch = Math.max(-0.4, Math.min(0.9, camPitch - (ly * Math.abs(ly) * 1.6 * dt + mdy * 0.0032) * sens));
    }
  }
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
  const turn = (o: PlayerInput, aim: boolean) => {
    const mx = o.mx, mz = o.mz; o.mx = rx * mx - fx * mz; o.mz = rz * mx - fz * mz;
    if (aim && o.aimed) { const ax = o.ax, az = o.az; o.ax = rx * ax - fx * az; o.az = rz * ax - fz * az; }
  };
  turn(inp, false);
  // where the crosshair points: a ray from the camera through the screen centre, stopped by ground, rock or a foe
  const W = game.world, cy0 = 1.9 + P.y; const o = camera.position;
  if (free) aimDir.set(cnx, cny, 0.5).unproject(camera).sub(o).normalize(); else camera.getWorldDirection(aimDir);
  let hx = o.x + aimDir.x * 150, hy = o.y + aimDir.y * 150, hz = o.z + aimDir.z * 150, best = 1e9;
  for (const e of game.foes) {
    if (e.dead || e.kind === 'crate') continue;
    const ex = e.x - o.x, ey = game.aimHeight(e) - o.y, ez = e.z - o.z, t = ex * aimDir.x + ey * aimDir.y + ez * aimDir.z;
    if (t < 4 || t > 150 || t > best) continue;
    const px = ex - aimDir.x * t, py = ey - aimDir.y * t, pz = ez - aimDir.z * t;
    // 0.25.4: the exact point on the ray, not the foe's centre (no pull onto targets)
    if (px * px + py * py + pz * pz < (e.radius + 0.3) ** 2) { best = t; hx = o.x + aimDir.x * t; hy = o.y + aimDir.y * t; hz = o.z + aimDir.z * t; }
  }
  let blocked = false;
  for (let t = 6; t < Math.min(150, best); t += 1.5) {
    const x = o.x + aimDir.x * t, y = o.y + aimDir.y * t, z = o.z + aimDir.z * t;
    if (W.heightAt(x, z) > y || W.solid(x, y, z)) { hx = x; hy = y; hz = z; blocked = true; break; }
  }
  const dx = hx - P.x, dz = hz - P.z, hd = Math.hypot(dx, dz);
  inp.aimPt = [hx, hy, hz]; onFoe = best < 1e9 && !blocked;
  if (hd > 3) { inp.ax = dx / hd; inp.az = dz / hd; } else { inp.ax = fx; inp.az = fz; }
  inp.pitch = Math.max(-0.5, Math.min(0.9, Math.atan2(hy - cy0, Math.max(3, hd))));
  inp.aimed = true;
  if (inp2) turn(inp2, true); // a human P2 keeps aiming with their own stick, turned to match this view
  paintHud();
}
let zoomK = 0, flickPrev = 0, onFoe = false; const aimDir = new THREE.Vector3(), lockV = new THREE.Vector3();
const angDiffM = (a: number, b: number) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
/** 0.24.0: small orange diamonds on each foe painted for the missile volley (count shown when one foe holds several). */
let paintEl: HTMLDivElement | null = null; const paintV = new THREE.Vector3();
function paintHud() {
  if (!paintEl) { paintEl = document.createElement('div'); paintEl.id = 'paints'; $('hud').appendChild(paintEl); }
  const ps = game.p.paints, W = window.innerWidth, H = window.innerHeight, seen = new Map<number, number>();
  for (const e of ps) seen.set(e.id, (seen.get(e.id) ?? 0) + 1);
  const ids = [...seen.keys()];
  while (paintEl.children.length < ids.length) { const d = document.createElement('div'); d.className = 'pnt'; d.innerHTML = '<i></i><span></span>'; paintEl.appendChild(d); }
  [...paintEl.children].forEach((c, i) => {
    const el = c as HTMLElement; if (i >= ids.length) { el.style.display = 'none'; return; }
    const e = game.foes.find(f => f.id === ids[i]); if (!e) { el.style.display = 'none'; return; }
    paintV.set(e.x, game.aimHeight(e), e.z).project(camera); if (paintV.z > 1) { el.style.display = 'none'; return; }
    el.style.display = ''; el.style.transform = `translate(${(paintV.x * 0.5 + 0.5) * W}px, ${(-paintV.y * 0.5 + 0.5) * H}px)`;
    const n = seen.get(ids[i])!; (el.lastChild as HTMLElement).textContent = n > 1 ? '×' + n : '';
  });
}
function chaseCamera(dt: number) {
  const P = game.p.dead && game.p2 && !game.p2.dead ? game.p2 : game.p, W = game.world;
  const wide = window.innerWidth >= window.innerHeight;
  const my = P.mech.root.position.y || 0, gy = W.groundY(P.x, P.z);
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
  // 0.24.0: the player aims up at gunships now (and a held lock tracks them), so the 0.23 auto tilt eases out
  camAuto += (0 - camAuto) * Math.min(1, dt * 2.5);
  const pit = camPitch - 0.17, cp = Math.cos(pit), sp = Math.sin(pit); // camAuto tilts only the look (below), so the camera keeps its height
  const side = wide ? 3.3 : 1.4, want = wide ? 11 : 13.5;
  // pivot over the right shoulder; the camera swings back from it, pulled in where a cliff or outcrop is in the way
  // hugging a cliff on the right: slide the shoulder pivot back towards the frame so it never sits inside the rock
  const by = Math.max(my, gy) + 4.2; let sd = side;
  for (let k = 0.4; k <= side; k += 0.4) { const qx = P.x + rx * (k + 0.8), qz = P.z + rz * (k + 0.8); if (W.heightAt(qx, qz) > by - 1.2 || W.solid(qx, by - 1, qz)) { sd = Math.max(0, k - 0.8); break; } }
  chaseSide += (sd - chaseSide) * Math.min(1, dt * (sd < chaseSide ? 12 : 2)); if (!chaseReady) chaseSide = sd;
  const px = P.x + rx * chaseSide, py = by, pz = P.z + rz * chaseSide;
  let free = want;
  for (let t = 1.2; t <= want; t += 0.6) {
    const x = px - fx * cp * t, y = py - sp * t + 1, z = pz - fz * cp * t;
    let hit = W.solid(x, y - 0.6, z) || W.heightAt(x, z) > y - 0.9;
    // also keep the frame's chest in sight: a ledge between the camera and the body (not just the pivot) pulls it in
    if (!hit) for (let k = 0.15; k < 1; k += 0.14) { const qx = P.x + (x - P.x) * k, qy = my + 2.6 + (y - my - 2.6) * k, qz = P.z + (z - P.z) * k; if (W.heightAt(qx, qz) > qy - 0.3 || W.solid(qx, qy, qz)) { hit = true; break; } }
    if (hit) { free = Math.max(2.6, t - 0.9); break; }
  }
  chaseDist += (free - chaseDist) * Math.min(1, dt * (free < chaseDist ? 14 : 2.5));
  if (!chaseReady) { chaseDist = free; }
  const sh = game.shake * game.shake * 0.5;
  const cx = px - fx * cp * chaseDist + (Math.random() - 0.5) * sh, cy = py - sp * chaseDist + 1 + (Math.random() - 0.5) * sh * 0.5, cz = pz - fz * cp * chaseDist + (Math.random() - 0.5) * sh;
  chaseAt.set(cx, Math.max(cy, gy + 1.2), cz);
  { const lp = pit + camAuto, lc = Math.cos(lp); chaseLook.set(px + fx * lc * 30, py + Math.sin(lp) * 30 - 0.6, pz + fz * lc * 30); }
  if (!chaseReady) { camera.position.copy(chaseAt); chaseReady = true; } else camera.position.lerp(chaseAt, Math.min(1, dt * 18));
  camera.lookAt(chaseLook);
  // 0.23.0: like the clip, the camera banks into strafes and dashes, and widens a touch on boost
  { const lat = P.vx * rx + P.vz * rz, roll = Math.max(-0.075, Math.min(0.075, -lat * 0.0042)); camRoll += (roll - camRoll) * Math.min(1, dt * 5); camera.rotateZ(camRoll);
    const f0 = wide ? 56 : 74, fw = f0 * (1 - 0.4 * zoomK) + (P.boosting ? 5 * (1 - zoomK) : 0); if (Math.abs(camera.fov - fw) > 0.05) { camera.fov += (fw - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); } }
  camTarget.set(P.x + fx * 6, 0, P.z + fz * 6); // the top-down view picks up from here if swapped back
  // looking along the ground, the far canyon fades into the night sooner so the far end is never drawn (iPad)
  { const f = game.scene.fog as THREE.Fog; f.near = Math.min(f.near, 62); f.far = Math.min(f.far, 168); }
  // the painted sky is a flat picture: crop it to the screen's shape so the moon stays round on a tall iPad
  { const bg = game.scene.background as THREE.Texture | null, im = bg && (bg as any).image;
    if (bg && !(bg as any).isCubeTexture && im && im.width) { const a = window.innerWidth / window.innerHeight, ia = im.width / im.height;
      if (a < ia) { bg.repeat.set(a / ia, 1); bg.offset.set((1 - a / ia) / 2, 0); } else { bg.repeat.set(1, ia / a); bg.offset.set(0, 1 - ia / a); } } }
  const box = $('chasebox'); box.classList.toggle('locked', !!game.p.lock); box.classList.toggle('onfoe', onFoe);
  // 0.25.4: the aim box sits on the free pointer (the system arrow is hidden over the game)
  const tcp = chaseView() && screen === 'play' && input.touchUsed && !input.padUsed ? input.tCursor : null;
  const fp = chaseView() && screen === 'play' && ((!document.pointerLockElement && input.mouseActive && !input.padUsed && !input.touchUsed) || !!tcp);
  document.body.classList.toggle('freeaim', fp);
  if (fp) { const [x, y] = tcp ?? input.cursor; box.style.left = x + 'px'; box.style.top = y + 'px'; } else if (box.style.left) { box.style.left = ''; box.style.top = ''; }
}

// ------------------------------------------------------------------ 0.23.0: cutaways and threat arrows (from Philip's high-speed mech clip)
// A short letterboxed shot of a big moment (the commander's entrance, an ace or gunship going down), in either camera,
// then straight back to play. The pilot can't be hurt while it runs.
let cut: { t: number; dur: number; x: number; y: number; z: number; side: number; r: number; slow: boolean } | null = null;
let cutSeen = new Set<number>(), cutBoss = false, cutGame: unknown = null, cutWait: { t: number; go: () => void } | null = null;
function startCut(x: number, y: number, z: number, dur: number, r: number, slow = false) {
  if (cut || save.cuts === false) return;
  cut = { t: 0, dur, x, y, z, side: Math.random() < 0.5 ? -1 : 1, r, slow };
  $('cine').classList.add('on'); document.body.classList.add('cutting'); game.p.inv = Math.max(game.p.inv, dur + 0.4); if (game.p2) game.p2.inv = Math.max(game.p2.inv, dur + 0.4);
}
function watchCuts(dt: number) {
  if (cutGame !== game) { cutGame = game; cutSeen = new Set(); cutBoss = false; cut = null; cutWait = null; document.body.classList.remove('cutting'); }
  if (screen !== 'play' || dropT >= 0) { cutWait = null; return; }
  if (cutWait && (cutWait.t -= dt) <= 0) { const w = cutWait; cutWait = null; if (!game.p.dead) w.go(); }
  const b = game.boss;
  if (!cutBoss && game.bossSeen && b) { cutBoss = true; startCut(b.x, 4.5, b.z, 3.0, 15); } // 0.25.3: held long enough to take the commander in
  for (const e of game.foes) {
    if (!e.dead || cutSeen.has(e.id)) continue; cutSeen.add(e.id);
    if (e.kind === 'boss' || (e.kind === 'elite' && e.rank >= 2) || (e.gunship && (e.alt ?? 0) < 7.5)) { // a gunship gets a cutaway when it's shot down low on a strafing run
      // cut in a beat after the kill, once the white flash has gone and the fireball is rolling
      if (Math.hypot(e.x - game.p.x, e.z - game.p.z) < 60) { const boss = e.kind === 'boss', x = e.x, y = (e.alt ?? 0) + 2.5, z = e.z; cutWait = { t: boss ? 0.5 : 0.55, go: () => startCut(x, y, z, boss ? 3.6 : 2.5, boss ? 21 : 16, true) }; } // 0.25.3: longer, in slow motion, so the wreck goes down on screen
    }
  }
}
function cutCamera(dt: number) {
  const c = cut!; c.t += dt;
  const W = game.world, k = c.t / c.dur, base = Math.atan2(game.p.x - c.x, game.p.z - c.z);
  // pick the side with open ground once, then orbit; pull in so the camera never sits inside rock
  const open = (a: number, r: number) => { const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r, y = Math.max(W.heightAt(x, z) + 1.4, c.y * 0.35 + 1.2); return !(W.solid(x, y, z) || W.heightAt(x, z) > y - 0.8); };
  if (c.t === dt) { let best = c.side; for (const sd of [c.side, -c.side, 0]) { if (open(base + sd * 1.1, c.r * 0.7)) { best = sd; break; } } c.side = best; }
  const a = base + c.side * (1.1 + k * 0.5);
  let r = c.r; while (r > 3 && !open(a, r)) r -= 0.75;
  for (let q = 0.2; q < 1; q += 0.2) { const qx = c.x + Math.sin(a) * r * q, qz = c.z + Math.cos(a) * r * q; if (W.solid(qx, c.y, qz) || W.heightAt(qx, qz) > c.y - 0.5) { r = Math.max(3, r * q - 0.5); break; } }
  const cx = c.x + Math.sin(a) * r, cz = c.z + Math.cos(a) * r;
  camera.position.set(cx, Math.max(W.heightAt(cx, cz) + 1.4, c.y * 0.35 + 1.2), cz);
  camera.lookAt(c.x, c.y, c.z);
  if (camera.near !== 0.3) { camera.near = 0.3; camera.fov = window.innerWidth / window.innerHeight < 1 ? 70 : 50; camera.updateProjectionMatrix(); }
  if (c.t >= c.dur) { cut = null; $('cine').classList.remove('on'); document.body.classList.remove('cutting'); chaseReady = false; resize(); }
}
/** 0.25.3: game speed during a kill cutaway: slow while the wreck blows apart, easing back to full speed for the cut back. */
function cutSlow() { if (!cut || !cut.slow) return 1; const k = cut.t / cut.dur; return k < 0.4 ? 0.5 : 0.5 + 0.5 * Math.min(1, ((k - 0.4) / 0.45) ** 2); }
/** Red arrows on the screen edge for missile salvos, ambushes and close foes the view can't see. */
let thrEl: HTMLDivElement | null = null; const thrV = new THREE.Vector3();
function threatHud(show: boolean) {
  if (!thrEl) { thrEl = document.createElement('div'); thrEl.id = 'threats'; for (let i = 0; i < 8; i++) { const a = document.createElement('div'); a.className = 'thr'; a.innerHTML = '<i></i><span></span>'; thrEl.appendChild(a); } $('hud').appendChild(thrEl); }
  const els = thrEl.children as HTMLCollectionOf<HTMLElement>; let n = 0;
  if (show && game) {
    const W = window.innerWidth, H = window.innerHeight, p = game.p;
    const put = (x: number, y: number, z: number, cls: string, label: string) => {
      if (n >= els.length) return;
      thrV.set(x, y, z).project(camera);
      const on = thrV.z < 1 && Math.abs(thrV.x) < 0.92 && Math.abs(thrV.y) < 0.88; if (on && cls !== 'mis') return;
      let sx = thrV.x, sy = thrV.y; if (thrV.z > 1) { sx = -sx; sy = -sy; if (Math.abs(sy) < 0.2) sy = -0.9; }
      if (on) { sy = Math.max(sy, -0.6); }
      const m = Math.max(Math.abs(sx) / 0.9, sy > 0 ? sy / 0.62 : -sy / 0.58) || 1; sx /= m; sy /= m; // clear of the objective/radar at the top and the gauges at the bottom
      const px = (sx * 0.5 + 0.5) * W, py = (-sy * 0.5 + 0.5) * H, ang = Math.atan2(sx, sy);
      const el = els[n++]; el.className = 'thr on ' + cls; (el.lastChild as HTMLElement).textContent = label;
      el.style.transform = `translate(${px}px, ${py}px)`; (el.firstChild as HTMLElement).style.transform = `rotate(${ang}rad)`;
    };
    for (const w of game.angles.warn) put(w.x, 3, w.z, w.kind === 'missile' ? 'mis' : 'amb', w.kind === 'missile' ? 'MISSILES' : 'CONTACT');
    const near = game.foes.filter(e => e.aggro && !e.dead && (e.kind === 'grunt' || e.kind === 'drone' || e.kind === 'elite' || e.kind === 'crawler') && Math.hypot(e.x - p.x, e.z - p.z) < 34)
      .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    for (const e of near) put(e.x, (e.alt ?? 0) + 2, e.z, e.alt ? 'air' : 'foe', e.alt ? 'ABOVE' : '');
  }
  for (let i = n; i < els.length; i++) if (els[i].classList.contains('on')) els[i].className = 'thr';
}

// ------------------------------------------------------------------ 0.21.0: co-op tags over each frame and P2's own gauge strip
let coopEl: HTMLDivElement | null = null;
const tagV = new THREE.Vector3();
function coopHud(show: boolean) {
  const q = game?.p2;
  if (!coopEl) { coopEl = document.createElement('div'); coopEl.id = 'coop'; coopEl.innerHTML = '<div class="ctag p1"></div><div class="ctag p2"></div><div id="p2hud"></div>'; document.body.appendChild(coopEl); }
  coopEl.classList.toggle('on', show && !!q);
  if (!show || !q) return;
  const W = window.innerWidth, H = window.innerHeight;
  [game.p, q].forEach((pl, i) => {
    const el = coopEl!.children[i] as HTMLElement;
    el.style.display = i === 0 && chaseView() ? 'none' : ''; // the chase camera is already on P1
    tagV.set(pl.x, (pl.mech.root.position.y || 0) + 6.4, pl.z).project(camera);
    const name = pl.cpu && pl.tag === 'P2' ? 'P2 · CPU' : pl.tag;
    const k = pl.dead ? 0 : pl.ap / pl.maxAp;
    const html = pl.dead ? `<b>${name}</b><span class="reb">${pl.reviveT > 0 ? 'REBOOT ' + Math.ceil(pl.reviveT) : 'DOWN'}</span>` : `<b>${name}</b><span class="cap"><i style="width:${Math.round(k * 100)}%;background:${k < 0.3 ? '#ff5a3a' : ''}"></i></span>`;
    if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
    el.style.transform = `translate(${((tagV.x + 1) / 2) * W}px, ${((1 - tagV.y) / 2) * H}px) translate(-50%, -100%)`;
  });
  const p2h = coopEl.children[2] as HTMLElement, G = q.cls.gun;
  const bk = q.boost / q.boostCap, ak = q.dead ? 0 : q.ap / q.maxAp;
  const html = `<b class="who">${q.cpu ? (q.tag === 'P2' ? 'P2 · CPU' : 'CPU WINGMAN') : 'PLAYER 2'}</b><span class="cls">${q.cls.code} ${q.cls.name}</span>`
    + `<span class="bar ap"><i style="width:${Math.round(ak * 100)}%"></i><em>AP ${Math.ceil(q.ap)}</em></span><span class="bar bo${q.overheat > 0 ? ' hot' : ''}"><i style="width:${Math.round(bk * 100)}%"></i><em>BOOST</em></span>`
    + `<span class="am">${G.name} ${q.reloadT > 0 ? 'RELOAD' : q.mag + '/' + q.reserve} · MIS ${q.missiles} · REP ${'◆'.repeat(q.repairs)}${'◇'.repeat(Math.max(0, 3 - q.repairs))}</span>`;
  if (p2h.dataset.h !== html) { p2h.innerHTML = html; p2h.dataset.h = html; }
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
  audio.setVol(save.sfx / 10, save.mus / 10); audio.recorded = save.recSound !== false; audio.voiceOn = save.voices !== false;
  document.addEventListener('pointerdown', () => audio.unlock());
  document.addEventListener('keydown', () => audio.unlock());
  // touch: the pause button sits above the thumb layer and answers the press itself (a click never came through on iPad)
  // 0.22.0 chase camera: a click on the picture captures the mouse for turning; letting it go (Esc) pauses
  const lockPtr = () => { if (screen === 'play' && chaseView() && !document.pointerLockElement && !input.touchUsed) { try { const r = (canvas as any).requestPointerLock?.(); if (r && r.catch) r.catch(() => {}); } catch { /* not allowed here */ } } };
  canvas.addEventListener('mousedown', lockPtr); $('touch').addEventListener('mousedown', lockPtr);
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && screen === 'play' && chaseView()) pause(); });
  $('pausebtn').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); audio.unlock(); if (screen === 'play') pause(); });
  // touch: a tap anywhere skips the opening film
  document.addEventListener('pointerdown', e => { if (screen === 'intro' && e.isPrimary) introTap = true; }, true);
  window.addEventListener('popstate', () => { if (screen === 'play') pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'play') pause(); });
  $('loading').remove();
  if (qs.has('op')) save.op = Math.max(0, Math.min(STAGES.length - 1, Number(qs.get('op')) || 0));
  if (qs.has('autostart')) startSortie(false);
  else if (qs.has('bay')) openBay(false, false);
  else showTitle();
  requestAnimationFrame(frame);
  (window as any).__ns = { THREE, audio, camera, get opening() { return opening; }, snap() { camTarget.set(game.p.x, 0, game.p.z); }, get game() { return game; }, hud, startSortie, input, save, get screen() { return screen; }, renderer, post, prof, openBay, get bay() { return bay; }, menu, cmap, showMap, clear: () => events.clear() };
}
loadModels().then(() => { try { boot(); } catch (e) { const l = document.getElementById('loading'); if (l) l.textContent = 'Could not start: ' + (e as Error).message; throw e; } });
