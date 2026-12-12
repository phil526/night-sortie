// NIGHT SORTIE: one zone of play. The player's frame, enemy packs (common, veteran, ace, the commander),
// rifle rounds, homing missiles, the beam saber, artillery shells, loot, levels, the relay beacon and extraction.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { World, rng, AREAS, CLOUD_T } from './world';
import { ST } from './stages';
import { Angles } from './angles';
import { stageSky } from './sky';
import { Weather } from './weather';
import { WINDOW } from './dress';
import { prop } from './render/models';
import { Mech, Drone, Crawler, stampGhost, type Ghost } from './render/mechs';
import { Fx, shieldMat, shieldHit } from './render/fx';
import { toon, part, glowMat } from './render/toon';
import { audio } from './audio/audio';
import type { PlayerInput } from './input';
import { Level } from './level';
/** The player's frame is drawn 1.3x so it reads as the hero from the high camera. */
export const HERO = 1.3;
import { Immerse } from './immerse';
import { Arms, SUB_INFO, type Sub } from './arms';
import { type Part, type Slot, type Stat, type Grade, type Mod, rollPart, eliteName, MODS, MOD_TEXT, GRADE_HEX, GRADE_COL } from './loot';
import { type Profile, keep, scrapValue, LEVEL_MAX, kitFit } from './profile';
import { applyKit, type KitFit } from './render/kit';
import { CLASSES, type ClassDef } from './classes';
import type { Chatter } from './chatter';
import { cpuInput, type WingAI } from './wingman';

export type Kind = 'grunt' | 'drone' | 'crawler' | 'elite' | 'boss' | 'crate' | 'gen';
export interface Enemy {
  id: number; kind: Kind; rank: 0 | 1 | 2 | 3; name: string; mods: Mod[];
  x: number; z: number; vx: number; vz: number; yaw: number; hx: number; hz: number;
  hp: number; maxHp: number; shield: number; dmgMul: number; spdMul: number;
  aggro: boolean; pack: number; dead: boolean; deathT: number; stun: number;
  fireCd: number; burst: number; misCd: number; shellCd: number; lungeCd: number; lunge: number; strafe: number; strafeT: number; boostT: number; orbit: number;
  mech?: Mech; drone?: Drone; crawler?: Crawler; crate?: THREE.Object3D; ring?: THREE.Mesh; shieldMesh?: THREE.Mesh;
  phase: number; summoned: boolean; lastFoot: [number, number] | null; radius: number; xp: number;
  sniper?: boolean; duel?: boolean; post?: boolean; escort?: boolean; misOnly?: boolean; ping?: number;
  job?: 'weld' | 'fuel' | 'scan'; jx?: number; jz?: number;
  /** 0.23.0: gunships fly high (alt) and dive in strafing runs. */
  gunship?: boolean; alt?: number; diveCd?: number; dive?: number; diveX?: number; diveZ?: number;
}
interface Bullet { x: number; y: number; z: number; vx: number; vz: number; vy?: number; life: number; dmg: number; mine: boolean; col: number; len: number; w: number; whiz?: boolean; splash?: number; fx?: string }
interface Missile { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; dmg: number; mine: boolean; target: Enemy | null; arm: number; speed: number; turn: number; trailT: number; big: boolean; kind?: 'rocket' | 'swarm'; wob?: number;
  /** 0.25.0 guided flight like the clip: fan out on a wide arc, then curve back in on the target; arrivals spaced one by one. */
  g?: { t: number; T: number; x0: number; y0: number; z0: number; cx: number; cy: number; cz: number; rx: number; ry: number; rz: number; A: number; px?: number; py?: number; pz?: number }; style?: number }
interface Shell { x: number; z: number; t: number; max: number; dmg: number; r: number; mine?: boolean }
export interface Loot { id: number; x: number; z: number; kind: 'part' | 'ammo' | 'repair' | 'flare' | 'weapon'; part?: Part; grade: Grade; t: number; beam?: THREE.Mesh; label: string; sub?: Sub; obj?: THREE.Object3D | null }
const inert = (e: { kind: Kind }) => e.kind === 'crate' || e.kind === 'gen';
export interface Events { radio: (who: Who, lines: string[], o?: { opt?: boolean; own?: boolean; join?: boolean }) => void; banner: (t: string, s?: string) => void; pickup: (text: string, sub: string, col: string) => void; dead: () => void; clear: () => void; boss: (on: boolean) => void; levelUp: (lv: number) => void; persist?: () => void }
export type Who = 'okafor' | 'mira' | 'kroll' | 'box' | 'sable' | 'dex';

const STAT0: Record<Stat, number> = { rifleDmg: 0, rifleRate: 0, mag: 0, reload: 0, misDmg: 0, misCount: 0, misCd: 0, sabDmg: 0, sabRange: 0, sabCd: 0, ap: 0, armour: 0, repair: 0, boostSpd: 0, boostCap: 0, boostRegen: 0 };
const angDiff = (a: number, b: number) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const v3 = new THREE.Vector3();
const FLIP = 0.42;
/** A hex read as linear values (the fog colours were always set that way). */
const lin = (c: THREE.Color, h: number) => c.setRGB(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);

export class Player {
  x = 0; y = 0; z = 0; vx = 0; vz = 0; yaw = Math.PI; aimYaw = Math.PI; turnRate = 0;
  /** 0.21.0: the frame class (Kestrel, Bastion, Swift) and, in co-op, who is flying it. */
  cls: ClassDef; mech: Mech; tag = 'P1'; cpu = false; reviveT = 0; ai: WingAI | null = null; twin = false;
  constructor(cls: ClassDef = CLASSES.kestrel) { this.cls = cls; this.mech = new Mech(cls.id, HERO); }
  ap = 1000; maxAp = 1000; boost = 100; boostCap = 100; overheat = 0; boostIdle = 0; boosting = false; boostPrev = false;
  mag = 90; magMax = 90; reserve = 1080; reloadT = 0; fireCd = 0;
  missiles = 45; misCd = 0; volley: { t: number; n: number; tg?: Enemy }[] = [];
  sabCd = 0; lungeT = 0; lungeTarget: Enemy | null = null; combo = 0; comboT = 0; sabPrev = false; misPrev = false; repPrev = false;
  repairs = 3; repairPts = 0; repairT = 0; skidT = 0; sandHd = 0; sandTurn = 0; aimPrev = 0; lowT = 0; repairGlow = false;
  vy = 0; air = false; boostRun = 0; hopPrev = false; hoverT = 0; carve = 0;
  dodgeT = 0; dodgeN = 0; dodgeGap = 9; dodgeSide = 0; flipT = 0; flipCd = 0; flipFrom = 0; flipTo = 0; flipSp = 0; flipSign = 1;
  /** Harpoon zip: pulled toward (zipX, zipZ) while zipT > 0. */
  zipT = 0; zipX = 0; zipZ = 0;
  level = 1; xp = 0;
  parts: Record<Slot, Part | null> = { RIFLE: null, MISSILES: null, SABER: null, ARMOUR: null, THRUSTERS: null };
  st: Record<Stat, number> = { ...STAT0 };
  lock: Enemy | null = null; lockT = 0;
  /** 0.24.0 chase controls: held lock (R3 / middle-click / LOCK), the crosshair's elevation, missile targets painted while the button is held. */
  hard = false; aimPitch = 0; paints: Enemy[] = []; paintT = 0;
  hurtDirs: { a: number; t: number }[] = [];
  /** Per-part damage for the HUD's frame outline, 0..1. */
  frameDmg = { head: 0, torso: 0, pack: 0, armL: 0, armR: 0, legs: 0 };
  dead = false; inv = 0; lastFoot: [number, number][] = [[0, 0], [0, 0]];
  get xpNext() { return Math.round(70 * Math.pow(this.level, 1.45)); }
  get dmgLv() { return 1 + (this.level - 1) * 0.07; }
  recalc() {
    const s = { ...STAT0 };
    for (const p of Object.values(this.parts)) if (p) for (const [k, v] of Object.entries(p.stats)) s[k as Stat] += v as number;
    this.st = s;
    const oldMax = this.maxAp;
    const c = this.cls;
    this.maxAp = Math.round((1000 + (this.level - 1) * 60 + s.ap) * c.ap);
    this.ap = Math.min(this.maxAp, this.ap + Math.max(0, this.maxAp - oldMax));
    this.boostCap = 100 * (1 + s.boostCap / 100) * c.boostCap;
    this.magMax = Math.round((90 + s.mag) * c.gun.mag);
  }
}

export class Game {
  scene = new THREE.Scene();
  world: World; fx: Fx; p: Player;
  /** 0.21.0: the second frame in co-op (a second pad, or the computer wingman). */
  p2: Player | null = null;
  get players(): Player[] { return this.p2 ? [this.p, this.p2] : [this.p]; }
  /** The closest frame still standing to a point (enemies pick their target with this). */
  nearestPlayer(x: number, z: number): Player { let best = this.p, bd = this.p.dead ? 1e9 : Math.hypot(this.p.x - x, this.p.z - z); const q = this.p2; if (q && !q.dead) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) best = q; } return best; }
  foes: Enemy[] = []; bullets: Bullet[] = []; missiles: Missile[] = []; shells: Shell[] = []; loot: Loot[] = [];
  ghosts: Ghost[] = []; ghostT = 0;
  /** Boost afterimages: four see-through copies of the hero, reused in turn. */
  private nextGhost(): Ghost | null {
    if (this.quality === 'low') return null;
    if (!this.ghosts.length) for (let i = 0; i < 4; i++) { const g = this.p.mech.ghost(); this.scene.add(g.root); this.ghosts.push(g); }
    let best = this.ghosts[0]; for (const g of this.ghosts) if (g.t < best.t) best = g; return best;
  }
  dropGhosts() { for (const g of this.ghosts) this.scene.remove(g.root); this.ghosts = []; }
  private fadeGhosts(dt: number) { for (const g of this.ghosts) if (g.t > 0) { g.t -= dt * 4.5; g.mat.opacity = Math.max(0, g.t) * 0.26; if (g.t <= 0) g.root.visible = false; } }
  t = 0; shake = 0; kills = 0; found = 0; scrap = 0; timeTaken = 0;
  /** 0.21.2: battle chatter (set by main). */
  chat: Chatter | null = null;
  boss: Enemy | null = null; bossSeen = false; bossDead = false; checkpoint = false; cleared = false;
  sun: THREE.DirectionalLight;
  status = ''; mapOpen = false;
  onHurt = (_dmg: number) => {};
  r = rng(1234); private nextId = 1; flags = new Set<string>();
  private wrecks: THREE.Object3D[] = [];
  level!: Level; imm!: Immerse; arms!: Arms;
  /** 0.15.0: the pilot's lasting profile (level, scrap, hangar). Parts found go into its stash. */
  prof: Profile | null = null;
  kit: KitFit | null = null;
  weather: Weather;
  constructor(public ev: Events, public quality: 'high' | 'low', public hard = false, public pilotLv = 1, cls: ClassDef = CLASSES.kestrel) {
    this.p = new Player(cls);
    const sc = this.scene;
    sc.background = stageSky(ST.sky) ?? nightSky();
    sc.fog = new THREE.Fog(ST.fog[0], ST.fog[1], ST.fog[2]);
    // moonlight: cool blue-white from the upper left, long soft shadows; a blue sky fill (0.19: per operation)
    sc.add(new THREE.HemisphereLight(ST.hemi[0], ST.hemi[1], ST.hemi[2]));
    this.sun = new THREE.DirectionalLight(ST.sun[0], ST.sun[1]);
    this.sun.position.set(-34, 50, 18);
    if (quality === 'high') {
      this.sun.castShadow = true; this.sun.shadow.mapSize.set(4096, 4096);
      const c = this.sun.shadow.camera; c.left = -62; c.right = 62; c.top = 62; c.bottom = -62; c.near = 1; c.far = 180;
      this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04;
    }
    sc.add(this.sun, this.sun.target);
    // a cool rim light from behind and the right, so frames read against the ground
    const rim = new THREE.DirectionalLight(ST.rim[0], ST.rim[1]); rim.position.set(30, 25, -40); sc.add(rim);
    this.world = new World(sc, quality);
    this.weather = new Weather(sc, ST.weather, quality);
    this.fx = new Fx(sc, quality);
    const p = this.p;
    p.x = this.world.start.x; p.z = this.world.start.z; p.yaw = p.aimYaw = Math.PI;
    sc.add(p.mech.root);
    this.populate();
    this.level = new Level(this); this.level.build();
    this.imm = new Immerse(this);
    this.angles = new Angles(this);
    this.arms = new Arms(this);
    // the first special weapon waits on the sand a little way in, so every sortie gets to try one
    { const at = this.world.routeAt(0.085); let x = at.x, z = at.z; for (let k = 0; k < 40; k++) { const tx = at.x + (k % 2 ? 1 : -1) * (2 + k * 0.5), tz = at.z + (k % 3 - 1) * 2; if (!this.world.blocked(tx, tz, 1.5)) { x = tx; z = tz; break; } } this.addLoot(x, z, 'weapon', 2, undefined, this.arms.roll()); }
  }

  // ------------------------------------------------------------------ enemies
  spawn(kind: Kind, x: number, z: number, rank: 0 | 1 | 2 | 3, pack: number, mods: Mod[] = []): Enemy {
    const base: Record<Kind, [number, number]> = { grunt: [250, 14], drone: [80, 7], crawler: [420, 22], elite: [1600, 120], boss: [7000, 600], crate: [60, 0], gen: [900, 40] };
    const [hp0, xp] = base[kind];
    // the Directorate sends harder frames as the pilot's level climbs (slower than the pilot grows)
    const lvK = Math.max(0, this.pilotLv - 1);
    let hp = hp0 * (this.hard ? 1.4 : 1) * (1 + lvK * 0.045), dmgMul = (this.hard ? 1.25 : 1) * (1 + lvK * 0.025), spdMul = this.hard ? 1.08 : 1;
    if (rank === 1) { hp *= 1.5; dmgMul = 1.2; }
    if (mods.includes('HARDENED')) hp *= 1.4;
    if (mods.includes('HASTY')) spdMul = 1.35;
    const e: Enemy = {
      id: this.nextId++, kind, rank, name: '', mods, x, z, vx: 0, vz: 0, yaw: 0, hx: x, hz: z, hp, maxHp: hp, shield: mods.includes('SHIELDED') ? hp * 0.3 : 0, dmgMul, spdMul,
      aggro: false, pack, dead: false, deathT: 0, stun: 0, fireCd: 1 + this.r() * 2, burst: 0, misCd: 3 + this.r() * 4, shellCd: 2 + this.r() * 2, lungeCd: 3, lunge: 0, strafe: this.r() < 0.5 ? -1 : 1, strafeT: 1 + this.r() * 2, boostT: 0, orbit: this.r() * 6.28,
      phase: 0, summoned: false, lastFoot: null, radius: kind === 'boss' ? 2.8 : kind === 'crawler' ? 2.3 : kind === 'elite' ? 1.9 : kind === 'crate' ? 1.1 : kind === 'gen' ? 1.7 : kind === 'drone' ? 1.3 : 1.5, xp: xp * (rank === 1 ? 2.2 : 1),
    };
    e.name = kind === 'grunt' ? 'GRAUL FRAME' : kind === 'drone' ? 'HORNET DRONE' : kind === 'crawler' ? 'MULE CRAWLER' : kind === 'crate' ? 'SUPPLY CACHE' : kind === 'gen' ? 'BARRIER GENERATOR' : '';
    if (rank === 1) e.name = 'VETERAN ' + e.name;
    this.foes.push(e);
    return e;
  }
  /** Build the visual only when the player is near; keeps draw calls low. */
  private visual(e: Enemy) {
    if (e.mech || e.drone || e.crawler || e.crate) return;
    const sc = this.scene;
    let root: THREE.Object3D;
    if (e.kind === 'grunt' || e.kind === 'elite' || e.kind === 'boss') { e.mech = new Mech(e.kind === 'grunt' ? 'graul' : e.kind, e.kind === 'boss' ? 2.0 : e.kind === 'elite' ? 1.55 : 1.3); root = e.mech.root; }
    else if (e.kind === 'drone') { e.drone = new Drone(e.rank === 1 ? 0x2a4a8a : 0x3c4a6a); root = e.drone.root; root.scale.setScalar(1.25); }
    else if (e.kind === 'crawler') { e.crawler = new Crawler(); root = e.crawler.root; root.scale.setScalar(1.15); }
    else if (e.kind === 'gen') { const g = prop('generator') ?? new THREE.Group(); e.crate = g; root = g; }
    else {
      const g = new THREE.Group();
      g.add(part(new THREE.BoxGeometry(1.6, 1.1, 1.1), toon(0x5a5a48), 0.07)).position.y = 0.55;
      g.add(part(new THREE.BoxGeometry(1.64, 0.18, 1.14), toon(0xd8682a), 0.03)).position.y = 0.75;
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), glowMat(0x60ffb0, 1)); lamp.position.set(0.6, 1.15, 0.4); g.add(lamp);
      e.crate = g; root = g;
    }
    root.position.set(e.x, 0, e.z);
    sc.add(root);
    if (e.rank >= 1 && e.kind !== 'crate') {
      const col = e.rank === 1 ? 0x5a8cff : e.rank === 2 ? 0xffc840 : 0xff7030;
      e.ring = new THREE.Mesh(arcs(e.radius * 1.35, e.radius * 1.47), glowMat(col, 0.7)); e.ring.rotation.x = -Math.PI / 2; e.ring.position.y = 0.07; root.add(e.ring);
    }
    if (e.shield > 0) { e.shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(e.radius * 2.1, 32, 20), shieldMat(0x60a0ff)); e.shieldMesh.position.y = 2; root.add(e.shieldMesh); }
  }
  private rootOf(e: Enemy) { return e.mech?.root ?? e.drone?.root ?? e.crawler?.root ?? e.crate; }

  /** Packs placed along the route; quieter near the landing zone, heavier towards the end. */
  private populate() {
    const W = this.world, r = this.r;
    let pack = 0;
    const along = (t: number, spread = 0.5) => { const p = W.routeAt(t); let x = p.x, z = p.z; for (let k = 0; k < 12; k++) { x = p.x + (r() - 0.5) * p.w * spread; z = p.z + (r() - 0.5) * 14; if (!W.blocked(x, z, 2)) break; } return [x, z] as const; };
    for (let t = 0.07; t < 0.88; t += 0.032 + r() * 0.02) {
      if (Math.abs(t - 0.476) < 0.03) continue; // keep the relay beacon calm
      pack++;
      const magic = r() < 0.18 + t * 0.2 + (this.hard ? 0.25 : 0) ? 1 : 0;
      const [cx, cz] = along(t, 0.4);
      const roll = r();
      const mods: Mod[] = magic ? [MODS[Math.floor(r() * MODS.length)]] : [];
      const put = (k: Kind, n: number) => { for (let i = 0; i < n; i++) { let x = cx + (r() - 0.5) * 10, z = cz + (r() - 0.5) * 10; if (W.blocked(x, z, 1.5)) { x = cx; z = cz; } this.spawn(k, x, z, magic as 0 | 1, pack, mods); } };
      if (roll < 0.3) put('drone', 3 + Math.floor(r() * 3));
      else if (roll < 0.75) { put('grunt', 2 + Math.floor(r() * 2 + t * 2)); if (r() < 0.4) put('drone', 2); }
      else { put('crawler', 1); put('grunt', 1 + Math.floor(r() * 2)); }
    }
    // aces: gold-marked elite frames with two traits and an escort
    for (const t of this.hard ? [0.2, 0.3, 0.6, 0.7, 0.8] : [0.3, 0.6, 0.8]) {
      pack++;
      const [x, z] = along(t, 0.2);
      const mods = [...MODS].sort(() => r() - 0.5).slice(0, this.hard ? 3 : 2) as Mod[];
      const e = this.spawn('elite', x, z, 2, pack, mods); e.name = eliteName(r);
      for (let i = 0; i < 3; i++) this.spawn(i === 2 ? 'drone' : 'grunt', x + (r() - 0.5) * 8, z + 4 + r() * 4, 0, pack);
    }
    // the outpost: barrier generators and a veteran garrison in front of them
    pack++;
    for (const g of W.gens) { const e = this.spawn('gen', g.x, g.z, 0, -1); e.hx = g.x; e.hz = g.z; }
    { const gz = W.outpostGate.z; const [cx] = [W.routeAt(0.74).x];
      for (let i = 0; i < 4; i++) this.spawn(i < 3 ? 'grunt' : 'crawler', cx + (i - 1.5) * 5, gz + 16 + (i % 2) * 3, 1, pack).post = true;
      this.spawn('crawler', cx - 8, gz + 6, 1, pack).post = true; this.spawn('crawler', cx + 8, gz + 6, 1, pack).post = true; }
    // supply caches in side clearings
    for (const pk of W.pockets) if (r() < 0.8 && !pk.use) this.spawn('crate', pk.x, pk.z, 0, -1);
    // the commander in the last basin
    pack++;
    const b = this.spawn('boss', W.bossPos.x, W.bossPos.z, 3, pack, ['SHIELDED']); b.name = `${ST.boss.name} · '${ST.boss.short}'`; b.shield = 1200; this.boss = b; b.mech?.mat.color.setRGB(...ST.boss.tint);
  }

  // ------------------------------------------------------------------ frame
  update(dt: number, inp: PlayerInput, inp2?: PlayerInput | null) {
    this.t += dt; this.chat?.update(dt);
    if (!this.cleared && !(this.p.dead && (!this.p2 || this.p2.dead))) this.timeTaken += dt;
    if (inp.map) this.mapOpen = !this.mapOpen;
    this.fx.begin();
    this.updatePlayer(dt, inp, this.p);
    const q = this.p2;
    if (q) { const i2 = inp2 ?? cpuInput(this, q, dt); this.updatePlayer(dt, i2, q); this.coop(dt); }
    this.arms.update(dt, inp);
    this.updateFoes(dt);
    this.updateBullets(dt);
    this.updateMissiles(dt);
    this.updateShells(dt);
    this.updateLoot(dt);
    this.updateWorld(dt);
    this.level.update(dt, inp); this.angles.update(dt);
    this.imm.update(dt);
    this.updateDebris(dt);
    this.fx.update(dt); this.fadeGhosts(dt);
    this.fx.end(dt);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    // keep the shadow camera on the player
    const p = this.p;
    this.sun.position.set(p.x - 50, 30, p.z + 8); this.sun.target.position.set(p.x, 0, p.z - 12);
  }

  // ------------------------------------------------------------------ player
  /** 0.22.0: how far off the aim a lock still pulls the guns onto it (wider in the chase camera's aim box). */
  aimCone = 0.22;
  /** 0.23.0: which way the view faces (world yaw; the top-down camera looks up -z = PI), for 'behind you' calls and ambushes. */
  viewYaw = Math.PI;
  angles!: Angles;
  private updatePlayer(dt: number, inp: PlayerInput, p: Player) {
    const W = this.world, st = p.st, main = p === this.p, C = p.cls, G = C.gun;
    if (p.dead) return;
    p.inv = Math.max(0, p.inv - dt);
    // ---- aim and lock-on
    p.lockT -= dt;
    if (p.lock && (p.lock.dead || Math.hypot(p.lock.x - p.x, p.lock.z - p.z) > (this.imm?.overwatch ? 70 : 52))) p.lock = null;
    const aimGiven = inp.aimed && Math.hypot(inp.ax, inp.az) > 0.3;
    let aim = aimGiven ? Math.atan2(inp.ax, inp.az) : (p.lock ? Math.atan2(p.lock.x - p.x, p.lock.z - p.z) : p.yaw);
    const box = inp.pitch !== undefined; // 0.24.0: third-person crosshair aiming
    if (!box) p.hard = false;
    if (box) p.aimPitch = inp.pitch!;
    if (box && p.hard && (!p.lock || p.lock.dead)) { p.lock = this.pickLock(p, aim, p.aimPitch, 0.9); if (!p.lock) p.hard = false; }
    if (box && p.lockT <= 0 && !p.hard) {
      // only what sits inside the hex box round the crosshair locks; nothing there, nothing locked
      p.lockT = 0.1; const best = this.pickLock(p, aim, p.aimPitch, this.aimCone);
      if (best && best !== p.lock) p.mech.glint();
      p.lock = best;
    } else if (!box && p.lockT <= 0) {
      p.lockT = 0.12;
      let best: Enemy | null = null, bs = 1e9;
      for (const e of this.foes) {
        if (e.dead || e.kind === 'crate') continue;
        const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz); if (d > (this.imm?.overwatch ? 66 : 48)) continue;
        const da = Math.abs(angDiff(Math.atan2(dx, dz), aim));
        const s = d * (1 + da * 1.6) * (e === p.lock ? 0.7 : 1) * (e.rank >= 2 ? 0.8 : 1);
        if (s < bs && (d < 14 || W.lineClear(p.x, p.z, e.x, e.z))) { bs = s; best = e; }
      }
      if (best && best !== p.lock) p.mech.glint();
      p.lock = best;
    }
    if (box) {
      // 0.25.2: third person is manual aim (Philip): rounds go exactly where the crosshair points, no bending onto the lock.
      // The lock still drives missiles, the saber lunge and (when held) the camera.
    } else if (p.lock) {
      // aim assist with a little lead on moving targets
      const L = p.lock, d = Math.hypot(L.x - p.x, L.z - p.z), tt = d / 95;
      const la = Math.atan2(L.x + L.vx * tt - p.x, L.z + L.vz * tt - p.z);
      if (!aimGiven || Math.abs(angDiff(la, aim)) < this.aimCone) aim = la;
    }
    p.aimYaw = aim;
    const wantBoost = inp.boost && p.overheat <= 0;
    // ---- boost: a tap is a strafe dodge (two in a row, then a breather); holding skates
    const ml0 = Math.hypot(inp.mx, inp.mz), m = p.mech;
    p.dodgeGap += dt; p.dodgeT = Math.max(0, p.dodgeT - dt); p.flipCd = Math.max(0, p.flipCd - dt);
    if (inp.boost && !p.boostPrev && p.boost > 14 && p.overheat <= 0 && p.lungeT <= 0 && p.flipT <= 0) {
      if (p.dodgeGap > 0.75) p.dodgeN = 0;
      if (p.dodgeN < C.dodges) {
        p.dodgeN++; p.dodgeGap = 0;
        const dx = ml0 > 0.2 ? inp.mx / ml0 : Math.sin(p.yaw), dz = ml0 > 0.2 ? inp.mz / ml0 : Math.cos(p.yaw);
        const sp = (p.dodgeN === 2 ? 35 : 32) * (1 + st.boostSpd / 100); p.vx = dx * sp; p.vz = dz * sp; p.boost -= 14;
        p.dodgeT = 0.3; p.inv = Math.max(p.inv, 0.24);
        audio.play('dash', 1, p.dodgeN === 2 ? 1.18 : 1); this.shake = Math.max(this.shake, 0.25);
        // the calf thruster on the far side kicks it sideways while the guns stay on target
        const side = dx * Math.cos(p.aimYaw) - dz * Math.sin(p.aimYaw);
        if (Math.abs(side) < 0.4) { m.vern[0] = m.vern[1] = 1.3; } else m.vern[side > 0 ? 0 : 1] = 2;
        p.dodgeSide = Math.abs(side) < 0.4 ? 0 : Math.sign(side);
        m.flare = 1; this.fx.flashLight(p.x - dx * 1.5, 2.5, p.z - dz * 1.5, 0x70c0ff, 7, 0.25);
        for (let i = 0; i < 6; i++) this.fx.dust(p.x, p.z, -dx * 6, -dz * 6, 1.2);
        if (p.dodgeSide) { m.root.updateMatrixWorld(true); const vf = m.verniers[p.dodgeSide > 0 ? 0 : 1]; if (vf) { vf.getWorldPosition(v3); for (let i = 0; i < 6; i++) this.fx.glow.emit(v3.x, v3.y, v3.z, -dx * (8 + i * 2), 0.4, -dz * (8 + i * 2), 0.25, 0.5, 0.1, 0xb0e8ff, 0x3070ff, 1, 1); } }
      }
    }
    p.boostPrev = inp.boost;
    const wasBoosting = p.boosting;
    p.boosting = wantBoost && p.boost > 0;
    // 0.13.0 recorded jets: an ignition roar as the boost lights, then a held thruster loop while it burns (and while hovering)
    if (p.boosting && !wasBoosting) audio.play('boostOn', 0.8, 0.95 + Math.random() * 0.1);
    if (main) audio.hold('jetLoop', p.dead ? 0 : p.boosting ? 1 : p.air && inp.hop ? 0.6 : 0, p.boosting ? 1 : 0.85);
    if (p.boosting) { p.boost -= 26 * dt; p.boostIdle = 0; p.boostRun += dt; if (p.boost <= 0) { p.boost = 0; p.overheat = 1.3; audio.play('alarm', 0.5); m.puff = true; m.heat = 1; } }
    else if (p.boostRun > 0) { if (p.boostRun > 0.8) { m.heat = Math.max(m.heat, Math.min(1, 0.5 + p.boostRun * 0.25)); audio.play('zap', 0.15, 0.4); } p.boostRun = 0; }
    else { p.boostIdle += dt; if (p.boostIdle > 0.45) p.boost = Math.min(p.boostCap, p.boost + 38 * (1 + st.boostRegen / 100) * C.regen * dt); }
    p.overheat = Math.max(0, p.overheat - dt);
    // ---- jet hop: a short boosted jump; hold it to hang in the air and shoot
    const gy = W.groundY(p.x, p.z);
    if (inp.hop && !p.hopPrev && !p.air && p.lungeT <= 0 && p.flipT <= 0) {
      const big = p.boost >= 8 && p.overheat <= 0; p.vy = big ? 12 : 7.5; if (big) p.boost -= 8;
      p.air = true; p.hoverT = big ? 0.75 : 0; p.boostIdle = 0;
      audio.play('dash', 0.9, 0.8); m.flare = 1; m.vern[0] = m.vern[1] = 1.6; this.shake = Math.max(this.shake, 0.15);
      for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28; this.fx.dust(p.x + Math.sin(a) * 1.2, p.z + Math.cos(a) * 1.2, Math.sin(a) * 8, Math.cos(a) * 8, 1); }
    }
    p.hopPrev = inp.hop;
    // ---- movement: brisk walk, carving on thrusters, a hard skid turn, sliding glide
    const ml = Math.min(1, ml0);
    const top = p.boosting ? 21 * (1 + st.boostSpd / 100) * C.boostTop * this.level.laneBoost : 8.5 * C.walk;
    const tx = ml > 0.05 ? (inp.mx / Math.max(ml, 1e-3)) * top * ml : 0, tz = ml > 0.05 ? (inp.mz / Math.max(ml, 1e-3)) * top * ml : 0;
    const acc = (p.boosting ? (ml > 0.05 ? 5 : 1.2) : (ml > 0.05 ? 10 : 7)) * (p.air && !p.boosting ? 0.35 : 1) * (p.dodgeT > 0 ? 0.3 : 1);
    const k = Math.min(1, acc * dt);
    const cur = Math.hypot(p.vx, p.vz);
    p.carve += (0 - p.carve) * Math.min(1, dt * 5);
    if (p.zipT > 0) {
      // harpoon zip: the wire hauls the frame across, low and fast
      const dx = p.zipX - p.x, dz = p.zipZ - p.z, d = Math.hypot(dx, dz) || 1; p.vx = dx / d * 50; p.vz = dz / d * 50; p.inv = Math.max(p.inv, 0.12); p.aimYaw = Math.atan2(dx, dz);
    } else if (p.lungeT > 0) {
      p.lungeT -= dt;
      const tg = p.lungeTarget;
      if (tg && !tg.dead) { const dx = tg.x - p.x, dz = tg.z - p.z, d = Math.hypot(dx, dz); if (d > 2.6 + tg.radius) { p.vx = (dx / d) * 46; p.vz = (dz / d) * 46; } else { p.vx *= 0.5; p.vz *= 0.5; p.lungeT = Math.min(p.lungeT, 0.001); } p.aimYaw = Math.atan2(dx, dz); }
      if (p.lungeT <= 0) this.slash(p);
    } else if (p.flipT > 0) {
      // skid turn: heels dig in, bleed the speed, swing round and fire off the other way
      p.flipT -= dt; const u = 1 - Math.max(0, p.flipT) / FLIP;
      const s = u < 0.45 ? p.flipSp * (1 - u / 0.45) : p.flipSp * 0.92 * Math.min(1, (u - 0.45) / 0.4);
      const a = u < 0.45 ? p.flipFrom : p.flipTo; p.vx = Math.sin(a) * s; p.vz = Math.cos(a) * s;
      m.tilt = p.flipSign * 0.55 * Math.sin(Math.PI * Math.min(1, u * 1.2));
      if (u < 0.6) { m.root.updateMatrixWorld(true); for (const f of [m.footL, m.footR]) { f.getWorldPosition(v3); if (Math.random() < 0.8) this.fx.glow.emit(v3.x, 0.2, v3.z, Math.sin(p.flipFrom) * 8 + (Math.random() - 0.5) * 7, 2 + Math.random() * 4, Math.cos(p.flipFrom) * 8 + (Math.random() - 0.5) * 7, 0.3, 0.38, 0.1, 0xffd080, 0xff6010, 1, 2, -14); } if (Math.random() < 0.7) this.fx.dust(p.x, p.z, Math.sin(p.flipFrom) * 9, Math.cos(p.flipFrom) * 9, 1.1); }
      if (p.flipT <= 0) { m.tilt = 0; p.flipCd = 0.35; }
    } else if (p.boosting && p.dodgeT <= 0 && cur > 8) {
      const h = Math.atan2(p.vx, p.vz);
      if (ml > 0.05) {
        const want = Math.atan2(inp.mx, inp.mz), dd = angDiff(want, h);
        if (Math.abs(dd) > 2.35 && cur > 12 && p.flipCd <= 0 && !p.air) {
          // stick pulled hard against the skate: skid turn
          p.flipT = FLIP; p.flipFrom = h; p.flipTo = want; p.flipSp = Math.max(cur, top * 0.85); p.flipSign = Math.sign(angDiff(want, p.yaw)) || 1; p.boost = Math.max(0, p.boost - 6);
          audio.play('crunch', 1.4, 0.7); audio.play('thud', 0.5, 0.8); this.shake = Math.max(this.shake, 0.35); m.crouch = Math.max(m.crouch, 0.55); m.vern[0] = m.vern[1] = 1.4;
          for (let i = 0; i < 12; i++) { const a = h + (i / 11 - 0.5) * 2.2; this.fx.dust(p.x + Math.sin(a), p.z + Math.cos(a), Math.sin(a) * 10, Math.cos(a) * 10, 1.1); }
          this.fx.flashLight(p.x, 0.6, p.z, 0xffa040, 5, 0.25);
        } else {
          // carving: the speed carries, the heading sweeps round toward the stick
          const rate = 3.2 * Math.min(1.4, top / Math.max(cur, 1));
          const nh = h + Math.sign(dd) * Math.min(Math.abs(dd), rate * dt), ns = cur + (top * ml - cur) * Math.min(1, 2.4 * dt);
          p.vx = Math.sin(nh) * ns; p.vz = Math.cos(nh) * ns; p.carve = Math.max(-1, Math.min(1, dd * 1.2));
        }
      } else {
        // let go of the stick and the frame glides on, free to turn and shoot
        const ns = cur * (1 - 0.55 * dt); p.vx = Math.sin(h) * ns; p.vz = Math.cos(h) * ns;
      }
    } else { p.vx += (tx - p.vx) * k; p.vz += (tz - p.vz) * k; }
    const ox = p.x, oz = p.z;
    p.x += p.vx * dt; p.z += p.vz * dt;
    W.collide(p, 1.3, p.y);
    const sp = Math.hypot(p.vx, p.vz);
    // facing: the legs follow travel; dodging or gliding, they stay square to the aim; standing still, they turn to the aim
    let want = sp > 2 ? Math.atan2(p.vx, p.vz) : (Math.abs(angDiff(p.aimYaw, p.yaw)) > 1.2 ? p.aimYaw : p.yaw);
    if (p.dodgeT > 0 || (p.boosting && ml < 0.05 && sp > 2 && p.flipT <= 0)) want = p.aimYaw;
    if (box && p.lungeT <= 0) want = p.aimYaw; // 0.26.1: third person, the frame always squares up to the crosshair (strafes)
    if (p.flipT > 0) want = p.flipTo;
    const tr = p.flipT > 0 ? 15 : p.dodgeT > 0 ? 14 : box ? 14 : p.boosting ? 6 : 9;
    const d = angDiff(want, p.yaw), turn = Math.sign(d) * Math.min(Math.abs(d), tr * dt);
    p.yaw += turn; p.turnRate = p.flipT > 0 || p.dodgeT > 0 ? 0 : turn / Math.max(dt, 1e-3);
    // dodge: hips tip away from the side thruster; carving: a fan of sand off the outside edge
    if (p.dodgeT > 0 && p.dodgeSide) m.tilt = -p.dodgeSide * 0.35 * Math.sin(Math.PI * p.dodgeT / 0.3);
    else if (p.flipT <= 0) m.tilt *= Math.max(0, 1 - dt * 8);
    if (Math.abs(p.carve) > 0.35 && sp > 12 && !p.air && p.boosting) {
      const h = Math.atan2(p.vx, p.vz), ox2 = -Math.sign(p.carve) * Math.cos(h), oz2 = Math.sign(p.carve) * Math.sin(h);
      for (let i = 0; i < 2; i++) this.fx.cel.emit(p.x + ox2 * 1.1, 0.3, p.z + oz2 * 1.1, ox2 * (7 + Math.random() * 5) - p.vx * 0.15, 1.5 + Math.random() * 2.5, oz2 * (7 + Math.random() * 5) - p.vz * 0.15, 0.5 + Math.random() * 0.4, 0.55, 1.6, 0xc4b09a, 0x7a6a5e, 0.6, 3, -3);
    }
    // ---- height: in the air (hop, hover, off a ledge) or riding the ground
    if (p.air) {
      const hover = inp.hop && p.vy < 2 && p.hoverT > 0 && p.boost > 0 && p.overheat <= 0;
      if (hover) {
        p.hoverT -= dt; p.boost = Math.max(0, p.boost - 22 * dt); p.boostIdle = 0; p.vy += (1.6 - p.vy) * Math.min(1, dt * 6); m.vern[0] = m.vern[1] = 1.2;
        if (Math.random() < 0.6) { m.root.updateMatrixWorld(true); for (const f of m.flames) { f.getWorldPosition(v3); this.fx.glow.emit(v3.x, v3.y - 0.3, v3.z, (Math.random() - 0.5) * 1.5, -7 - Math.random() * 3, (Math.random() - 0.5) * 1.5, 0.22, 0.45, 0.08, 0xb0e8ff, 0x3070ff, 1, 1); } }
      } else p.vy -= 26 * ST.grav * dt;
      p.y += p.vy * dt;
      const g2 = W.groundY(p.x, p.z);
      if (p.y <= g2) {
        const hard = -p.vy; p.y = g2; p.vy = 0; p.air = false;
        if (hard > 5) { m.crouch = Math.max(m.crouch, Math.min(1, hard / 12)); audio.play('thud', Math.min(0.9, hard / 14), 0.85); audio.play('land', Math.min(1, hard / 11), 0.9 + Math.random() * 0.15); this.shake = Math.max(this.shake, Math.min(0.4, hard / 30));
          for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; this.fx.dust(p.x + Math.sin(a) * 1.3, p.z + Math.cos(a) * 1.3, Math.sin(a) * 9 + p.vx * 0.3, Math.cos(a) * 9 + p.vz * 0.3, 1.1); } }
      }
    } else if (p.y - gy > 0.7) { p.air = true; p.vy = 0; p.hoverT = 0; }
    else p.y += (gy - p.y) * Math.min(1, dt * 10);
    m.air += ((p.air ? 1 : 0) - m.air) * Math.min(1, dt * 10);
    const grounded = !p.air;
    // ---- the frame's look: skate pose, flames, dust, skid marks
    m.root.position.set(p.x, p.y, p.z); m.root.rotation.y = p.yaw;
    m.aimHold = inp.fire || !!p.lock;
    m.animate(dt, sp, p.boosting || p.lungeT > 0, angDiff(p.aimYaw, p.yaw), p.turnRate);
    // 0.22.1: the hip jets spit crackling blue-white sparks out sideways (a few at idle, a spray on boost and dodges)
    if (m.hipNoz.length && !p.dead && !m.cleanJets) { // 0.24.0: the clean jets throw no sparks
      const hf = m.hipFl, n = hf > 0.6 ? 3 : Math.random() < hf * 0.6 ? 1 : 0;
      if (n) { m.root.updateMatrixWorld(true); const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
        for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; m.hipNoz[i].getWorldPosition(v3);
          for (let k = 0; k < n; k++) { const o = 7 + Math.random() * 8, bk = 4 + Math.random() * 5;
            this.fx.glow.emit(v3.x, v3.y, v3.z, sd * cy * o - sy * bk + p.vx * 0.5, (Math.random() - 0.4) * 3, -sd * sy * o - cy * bk + p.vz * 0.5, 0.12 + Math.random() * 0.14, 0.32 + Math.random() * 0.2, 0.04, 0xeaf6ff, 0x3a7cff, 1, 2.6, -5); } } }
    }
    if ((p.boosting || p.lungeT > 0) && sp > 6 && grounded) {
      m.root.updateMatrixWorld(true);
      if (!m.cleanJets) { const vl = Math.hypot(p.vx, p.vz) || 1; for (const f of m.flames) { f.getWorldPosition(v3); this.fx.thrust(v3.x, v3.y, v3.z, -p.vx * 0.2, -p.vz * 0.2, -p.vx / vl, -p.vz / vl, p.boosting ? 1 : 0.6); } }
      // the jets blow the sand flat under the frame
      { // 0.18: the feet throw rooster tails of sand; turns throw more (trenches are cut in the foot marks below)
        const sp = Math.hypot(p.vx, p.vz), hd = Math.atan2(p.vx, p.vz), turn = Math.min(1, Math.abs(Math.atan2(Math.sin(hd - p.sandHd), Math.cos(hd - p.sandHd))) / Math.max(dt, 1e-3) / 3);
        p.sandHd = hd; p.sandTurn = turn; const big = 1 + turn * 1.6;
        if (sp > 4) for (const f of [m.footL, m.footR]) { f.getWorldPosition(v3); if (Math.random() < 0.3 * big) this.fx.rooster(v3.x, v3.z, -p.vx / sp, -p.vz / sp, sp, big); }
      }
      if (p.boosting && Math.random() < 0.45) { const a = Math.random() * 6.28; this.fx.cel.emit(p.x + Math.sin(a) * 1.2, 0.3, p.z + Math.cos(a) * 1.2, Math.sin(a) * 9 - p.vx * 0.1, 0.5, Math.cos(a) * 9 - p.vz * 0.1, 0.5 + Math.random() * 0.3, 0.6, 1.8, 0xc4b09a, 0x7a6a5e, 0.55, 3, 0.1); }
      const drift = Math.abs(angDiff(Math.atan2(p.vx, p.vz), p.yaw));
      if (Math.random() < 0.5 + drift) this.fx.dust(p.x - p.vx * 0.05, p.z - p.vz * 0.05, -p.vx * 0.15, -p.vz * 0.15, 0.8 + drift * 0.6);
      [m.footL, m.footR].forEach((f, i) => { f.getWorldPosition(v3); const lf = p.lastFoot[i]; if (Math.hypot(v3.x - lf[0], v3.z - lf[1]) > 0.7) { if (Math.hypot(v3.x - lf[0], v3.z - lf[1]) < 3) this.trench(lf[0], lf[1], v3.x, v3.z, 1 + p.sandTurn * 0.8); p.lastFoot[i] = [v3.x, v3.z]; } });
      // skates throw sparks off the grit; afterimages trail behind at full speed
      if (Math.random() < 0.35) { const f = Math.random() < 0.5 ? m.footL : m.footR; f.getWorldPosition(v3); this.fx.glow.emit(v3.x, 0.2, v3.z, -p.vx * 0.25 + (Math.random() - 0.5) * 4, 1.5 + Math.random() * 3, -p.vz * 0.25 + (Math.random() - 0.5) * 4, 0.25 + Math.random() * 0.2, 0.32, 0.1, 0xffd080, 0xff6010, 1, 2, -14); }
      if (sp > 17 && main && p.dodgeT > 0) { this.ghostT -= dt; if (this.ghostT <= 0) { this.ghostT = 0.08; /* 0.24.0: afterimages only on a dodge, so a held boost reads as clean jets */ const g = this.nextGhost(); if (g) { stampGhost(g, HERO); g.root.position.copy(m.root.position); g.root.quaternion.copy(m.root.quaternion); } } }
      p.skidT = 0.45;
    } else {
      // skid to a stop after a boost: heels dig in, dust and sparks fan out, marks keep drawing
      if (p.skidT > 0 && sp > 5 && grounded && p.flipT <= 0) {
        if (p.skidT >= 0.45) { m.crouch = Math.max(m.crouch, 0.6); audio.play('thud', 0.35, 0.9); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; this.fx.dust(p.x + Math.sin(a), p.z + Math.cos(a), Math.sin(a) * 7 + p.vx * 0.3, Math.cos(a) * 7 + p.vz * 0.3, 0.9); } }
        p.skidT -= dt;
        if (Math.random() < 0.8) this.fx.dust(p.x + p.vx * 0.04, p.z + p.vz * 0.04, p.vx * 0.3, p.vz * 0.3, 0.9);
        { m.root.updateMatrixWorld(true); for (const f of [m.footL, m.footR]) { f.getWorldPosition(v3); if (Math.random() < 0.5) this.fx.rooster(v3.x, v3.z, p.vx / sp, p.vz / sp, sp, 2.2); } } // 0.18: heels throw sand ahead and plough deep trenches (below)
        [m.footL, m.footR].forEach((f, i) => { f.getWorldPosition(v3); const lf = p.lastFoot[i]; if (Math.random() < 0.5) this.fx.glow.emit(v3.x, 0.2, v3.z, p.vx * 0.4 + (Math.random() - 0.5) * 5, 2 + Math.random() * 3, p.vz * 0.4 + (Math.random() - 0.5) * 5, 0.3, 0.35, 0.1, 0xffd080, 0xff6010, 1, 2, -14); if (Math.hypot(v3.x - lf[0], v3.z - lf[1]) > 0.5) { if (Math.hypot(v3.x - lf[0], v3.z - lf[1]) < 3) this.trench(lf[0], lf[1], v3.x, v3.z, 1.7); p.lastFoot[i] = [v3.x, v3.z]; } });
        m.lean = Math.min(m.lean, -0.18); // sit back against the skid
      } else { p.skidT = 0; m.footL.getWorldPosition(v3); p.lastFoot[0] = [v3.x, v3.z]; m.footR.getWorldPosition(v3); p.lastFoot[1] = [v3.x, v3.z]; }
    }
    // idle: heat shimmer at the nozzles and a puff of steam from the vents now and then
    if (sp < 1 && !p.boosting) { m.root.updateMatrixWorld(true); for (const f of m.flames) if (Math.random() < dt * 6) { f.getWorldPosition(v3); this.fx.glow.emit(v3.x, v3.y, v3.z, (Math.random() - 0.5) * 0.4, 0.6, (Math.random() - 0.5) * 0.4, 0.35, 0.25, 0.05, 0x7ac8ff, 0x2040a0, 0.5); } }
    if (m.puff) { m.puff = false; m.root.updateMatrixWorld(true); m.torso.getWorldPosition(v3); for (let i = 0; i < 5; i++) { const sd = i % 2 ? 1 : -1, c = Math.cos(p.yaw), s2 = Math.sin(p.yaw); this.fx.smoke.emit(v3.x + c * sd * 0.6 - s2 * 0.6, v3.y + 0.6, v3.z - s2 * sd * 0.6 - c * 0.6, (c * sd - s2) * 1.2, 1.6 + Math.random(), (-s2 * sd - c) * 1.2, 1.2 + Math.random() * 0.6, 0.4, 1.8, 0xf0f4f8, 0xa0a8b0, 0.5, 1.5, 0.2); } audio.play('zap', 0.12, 0.5); }
    // battle damage: scorch with lost armour, sparking plates under half, shoulder smoke under 30%; repair = blue shimmer
    { const lost = 1 - p.ap / p.maxAp, sc = 1 - lost * 0.5; if (!p.dead) { m.mat.color.setRGB(sc, sc * 0.97, sc * 0.94); m.mat.roughness = 0.42 + lost * 0.35; }
      if (!p.dead) {
        if (lost > 0.5 && Math.random() < (lost - 0.5) * 0.9) { m.root.updateMatrixWorld(true); (Math.random() < 0.5 ? m.armL : m.torso).getWorldPosition(v3); this.fx.sparks(v3.x + (Math.random() - 0.5), v3.y + Math.random() * 0.6, v3.z + (Math.random() - 0.5), 2, 0xffd070); }
        if (lost > 0.7 && Math.random() < 0.5) { m.root.updateMatrixWorld(true); m.armR.getWorldPosition(v3); this.fx.smoke.emit(v3.x, v3.y + 0.5, v3.z, 0.3, 2.4, -0.3, 1.8 + Math.random(), 0.6, 2.6, 0x3a3438, 0x1c1a1e, 0.55, 0.6, 0.3); }
      }
      if (p.repairT > 0) { const k = 0.5 + Math.sin(this.t * 22) * 0.5; if (m.flash <= 0) m.mat.emissive.setRGB(0.012 * k, 0.05 * k, 0.12 * k); p.repairGlow = true;
        if (Math.random() < 0.6) { const a = Math.random() * 6.28; this.fx.glow.emit(p.x + Math.sin(a) * 1.6, 0.3, p.z + Math.cos(a) * 1.6, 0, 3.5 + Math.random() * 2, 0, 0.6, 0.5, 0.15, 0xa0e8ff, 0x3080ff, 0.9, 0.5); } }
      else if (p.repairGlow) { p.repairGlow = false; if (m.flash <= 0) m.mat.emissive.setHex(0); this.fx.flashLight(p.x, 3, p.z, 0x80c8ff, 6, 0.4); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28; this.fx.glow.emit(p.x, 1.5, p.z, Math.sin(a) * 6, 1, Math.cos(a) * 6, 0.4, 0.6, 0.2, 0xc0f0ff, 0x4090ff, 1, 3); } } }
    if (!p.boosting && sp > 3 && Math.sin(m.phase) * Math.sin(m.phase - dt * 8) < 0) { audio.play('step', 0.7, 0.9 + Math.random() * 0.2); audio.play('sand', 0.8, 0.85 + Math.random() * 0.3); } // 0.18.0: sand crunch under each foot
    { // 0.18.0: servo whine when the frame swings its aim; the cockpit alarm when armour runs low
      const ar = Math.abs(angDiff(p.aimYaw, p.aimPrev)) / Math.max(dt, 1e-3); p.aimPrev = p.aimYaw;
      const sv = p.dead ? 0 : Math.min(1, Math.max(0, ar - 0.8) / 7); if (main) audio.hold('servoLoop', sv, 0.85 + sv * 0.45);
      const k = p.ap / p.maxAp; if (main && !p.dead && k < 0.25) { p.lowT -= dt; if (p.lowT <= 0) { p.lowT = k < 0.1 ? 0.7 : 1.15; audio.play('lowAp', 0.8); } } else p.lowT = 0;
    }
    void ox; void oz;
    if (m.blade.visible && Math.random() < 0.5) { m.bladeTip.getWorldPosition(v3); this.fx.haze(v3.x, v3.y, v3.z, 1.3, 0.55); } // 0.18: heat shimmer off the lit saber
    // ---- rifle
    p.fireCd -= dt;
    if (p.reloadT > 0) { p.reloadT -= dt; if (p.reloadT <= 0) { const n = Math.min(p.magMax - p.mag, p.reserve); p.mag += n; p.reserve -= n; audio.play('reload'); } }
    if (inp.reload && p.reloadT <= 0 && p.mag < p.magMax && p.reserve > 0) p.reloadT = 1.7 * (1 - p.st.reload / 100);
    if (p.fireCd < -0.2) p.fireCd = 0;
    let shots = 0;
    while (inp.fire && p.fireCd <= 0 && p.reloadT <= 0 && p.lungeT <= 0 && shots++ < 3) {
      if (p.mag > 0) {
        p.fireCd += 1 / (9 * G.rate * (1 + st.rifleRate / 100)); p.mag--;
        m.root.updateMatrixWorld(true); m.muzzle.getWorldPosition(v3);
        const a = p.aimYaw + (Math.random() - 0.5) * 0.035 * G.spread;
        const sx = Math.sin(a), sz = Math.cos(a), cid = C.id;
        // 0.21.2: the Swift's carbine fires from twin barrels in turn
        const side = cid === 'swift' ? ((p.twin = !p.twin) ? 0.42 : -0.42) : 0;
        if (side) { v3.x += sz * side; v3.z -= sx * side; }
        // start the round from the muzzle, but along the aim line from the frame's chest so close shots still land
        const la = p.lock?.alt ?? 0; let lvy = la > 1 && p.lock ? ((la + 1.6 - 1.9) * 95 * G.speed) / Math.max(4, Math.hypot(p.lock.x - p.x, p.lock.z - p.z)) : 0; // 0.23.0: rounds climb to a gunship overhead
        if (box) lvy = Math.tan(Math.max(-0.5, Math.min(0.9, p.aimPitch))) * 95 * G.speed; // 0.24.0: rounds fly where the crosshair points, up or down
        // 0.26.1: third person, the round leaves the muzzle and flies straight to the point under the crosshair
        const ap = box ? inp.aimPt : undefined, spd = 95 * G.speed;
        let bx = p.x + sx * 1.2 + sz * side, by = 1.9 + (box ? p.y : 0), bz = p.z + sz * 1.2 - sx * side, bvx = sx * spd, bvz = sz * spd, life = 0.6 / G.speed;
        if (ap) { const ddx = ap[0] - v3.x, ddy = ap[1] - v3.y, ddz = ap[2] - v3.z, dl = Math.hypot(ddx, ddy, ddz);
          if (dl > 2.5 && Math.hypot(ddx, ddz) > 1.5) { const j = (Math.random() - 0.5) * 0.012 * G.spread, c = Math.cos(j), sn = Math.sin(j), ux = (ddx * c + ddz * sn) / dl, uz = (ddz * c - ddx * sn) / dl;
            bx = v3.x; by = v3.y; bz = v3.z; bvx = ux * spd; bvz = uz * spd; lvy = (ddy / dl) * spd || 0.0001; life = Math.min(2, Math.max(0.6 / G.speed, dl / spd + 0.25)); } }
        this.bullets.push({ vy: lvy || undefined, x: bx, y: by, z: bz, vx: bvx, vz: bvz, life, dmg: 25 * G.dmg * (1 + st.rifleDmg / 100) * p.dmgLv * (this.imm.overwatch ? 1.5 : 1), mine: true, col: G.col, len: G.len, w: G.w, splash: G.splash || undefined, fx: cid });
        if (cid === 'bastion') this.fx.cannonBlast(v3.x, v3.y, v3.z, sx, sz);
        else if (cid === 'swift') this.fx.needleMuzzle(v3.x, v3.y, v3.z, sx, sz);
        else { this.fx.muzzle(v3.x, v3.y, v3.z, sx, sz, 0xffc060, true); this.fx.glow.emit(v3.x + sx * 0.4, v3.y, v3.z + sz * 0.4, sx * 3, 0, sz * 3, 0.05, 3.4, 1.6, 0xfff0c0, 0xff9030, 1, 6); }
        if (shots === 1) { this.chat?.fired(p, 'gun'); } if (shots === 1) this.fx.flashLight(v3.x - sx * 0.8, v3.y + 0.4, v3.z - sz * 0.8, cid === 'swift' ? 0x60f0d0 : cid === 'bastion' ? 0xff8a30 : 0xffb060, cid === 'bastion' ? 12 : 7, cid === 'bastion' ? 0.12 : 0.07);
        // a hot brass casing flicks out to the right of the rifle (the Bastion's is a fat shell case; the Swift fires energy needles)
        if (cid !== 'swift') { const rx = sz, rz = -sx; this.fx.casing(v3.x - sx * 1.2, v3.y + 0.1, v3.z - sz * 1.2, rx * (4 + Math.random() * 2) - sx * 1.5 + p.vx * 0.6, 3 + Math.random() * 2, rz * (4 + Math.random() * 2) - sz * 1.5 + p.vz * 0.6); this.fx.glow.emit(v3.x - sx * 1.2, v3.y + 0.1, v3.z - sz * 1.2, rx * 3, 1, rz * 3, 0.12, 0.3, 0.1, 0xffd070, 0xa06020, 0.8); } // 0.18: real tumbling brass
        m.recoil = 1; audio.play('shot', main ? 0.8 : 0.55, G.pitch);
        if (G.splash) { audio.play('boom', main ? 0.28 : 0.18, 1.9); this.shake = Math.max(this.shake, 0.18); m.recoil = 1.6; }
      } else { if (p.reserve > 0) p.reloadT = 1.7 * (1 - st.reload / 100); break; }
    }
    if (p.mag === 0 && p.reserve > 0 && p.reloadT <= 0) p.reloadT = 1.7 * (1 - st.reload / 100);
    // ---- missiles: a volley from the shoulder pod at the locked target
    p.misCd -= dt;
    const vol = Math.min(p.missiles, Math.max(1, 3 + st.misCount + C.mis.count));
    if (box && inp.missile && p.misCd <= 0 && p.missiles > 0) {
      // 0.24.0: hold to paint targets in the box (one every 0.22 s, the lock first), let go to launch at all of them
      if (!p.misPrev) { p.paints = []; p.paintT = 0; }
      p.paintT -= dt;
      if (p.paintT <= 0 && p.paints.length < Math.min(vol, 6)) {
        p.paintT = 0.22;
        const fresh = this.pickLock(p, p.aimYaw, p.aimPitch, this.aimCone * 1.6, p.paints);
        const t = p.paints.length === 0 && p.lock ? p.lock : fresh ?? (p.paints.length ? p.paints[p.paints.length % Math.max(1, new Set(p.paints).size)] : null);
        if (t) { p.paints.push(t); if (main) audio.play('tick', 0.7, 1.3 + p.paints.length * 0.08); }
      }
      p.paints = p.paints.filter(e => !e.dead);
    }
    if (box && !inp.missile && p.misPrev && p.misCd <= 0 && p.missiles > 0) {
      const n = vol, tg = p.paints.length ? p.paints.slice() : null;
      p.missiles -= n; p.misCd = 2.4 * C.mis.cd * (1 - st.misCd / 100);
      this.chat?.fired(p, 'mis');
      for (let i = 0; i < n; i++) p.volley.push({ t: i * (C.id === 'bastion' ? 0.05 : C.id === 'swift' ? 0.07 : 0.15), n: i, tg: tg ? tg[i % tg.length] : undefined });
      p.paints = [];
    } else if (!box && inp.missile && !p.misPrev && p.misCd <= 0 && p.missiles > 0) {
      const n = vol;
      p.missiles -= n; p.misCd = 2.4 * C.mis.cd * (1 - st.misCd / 100);
      this.chat?.fired(p, 'mis');
      for (let i = 0; i < n; i++) p.volley.push({ t: i * (C.id === 'bastion' ? 0.05 : C.id === 'swift' ? 0.07 : 0.15), n: i });
    } else if (inp.missile && !p.misPrev && p.missiles <= 0) { audio.play('tick'); if (main) this.chat?.noMissiles(); }
    p.misPrev = inp.missile;
    for (const v of p.volley) {
      v.t -= dt;
      if (v.t <= 0) {
        m.root.updateMatrixWorld(true); m.pod.getWorldPosition(v3);
        const dmgM = 60 * C.mis.dmg * (1 + st.misDmg / 100) * p.dmgLv;
        if (C.id === 'bastion') {
          // 0.21.2 ROCKET PODS: dumb-fire rockets straight down the aim line in a tight fan, fast and heavy
          const rt = v.tg && !v.tg.dead ? v.tg : null; // 0.24.0: painted rockets go straight at their own target
          const a = (rt ? Math.atan2(rt.x - p.x, rt.z - p.z) : p.aimYaw) + ((v.n % 2 ? 1 : -1) * Math.ceil(v.n / 2) * 0.045) + (Math.random() - 0.5) * 0.03;
          const rvy = rt ? ((this.aimHeight(rt) - v3.y) * 36) / Math.max(4, Math.hypot(rt.x - p.x, rt.z - p.z)) + 0.6 : box ? Math.tan(Math.max(-0.4, Math.min(0.9, p.aimPitch))) * 36 + 0.6 : 0.6;
          this.fx.muzzle(v3.x, v3.y, v3.z, Math.sin(a), Math.cos(a), 0xff9040, false);
          this.missiles.push({ x: v3.x, y: v3.y, z: v3.z, vx: Math.sin(a) * 36, vy: rvy, vz: Math.cos(a) * 36, life: 1.6, dmg: dmgM, mine: true, target: null, arm: 99, speed: 36, turn: 0, trailT: 0, big: false, kind: 'rocket' });
          audio.play('missile', 0.6, 0.75);
        } else if (C.id === 'swift') {
          // 0.21.2 MICRO SWARM: two little missiles per tube that corkscrew in on the lock
          for (let j = 0; j < 2; j++) { const a = p.aimYaw + (Math.random() - 0.5) * 2.6;
            const sm: Missile = { x: v3.x, y: v3.y, z: v3.z, vx: Math.sin(a) * 12, vy: 5 + Math.random() * 4, vz: Math.cos(a) * 12, life: 6, dmg: dmgM, mine: true, target: v.tg ?? p.lock, arm: 0.12 + j * 0.05, speed: 14, turn: 6, trailT: 0, big: false, kind: 'swarm', wob: Math.random() * 6.28 };
            this.planGuided(sm, p, v.n * 2 + j, 0.6); this.missiles.push(sm); }
          this.fx.glow.emit(v3.x, v3.y, v3.z, 0, 0, 0, 0.08, 1.2, 0.4, 0xc8fff8, 0x20b0c0, 1);
          audio.play('missile', 0.45, 1.45);
        } else {
          // 0.25.0: one at a time off the pod with a pink flash, each on its own wide arc, homing back in on the lock one by one
          const km: Missile = { x: v3.x, y: v3.y, z: v3.z, vx: 0, vy: 6, vz: 0, life: 7, dmg: dmgM, mine: true, target: v.tg ?? p.lock, arm: 0.22, speed: 10, turn: 4.2, trailT: 0, big: false, style: 1 };
          this.planGuided(km, p, v.n, 1);
          const kl = Math.hypot(km.vx, km.vz) || 1;
          this.fx.launch(v3.x, v3.y, v3.z, km.vx / kl, km.vz / kl, true);
          this.missiles.push(km);
          audio.play('missile', 0.7);
        }
      }
    }
    p.volley = p.volley.filter(v => v.t > 0);
    // ---- beam saber: lunge at the locked target if near, three-cut combo
    p.sabCd -= dt; p.comboT -= dt;
    if (inp.saber && !p.sabPrev && p.sabCd <= 0 && p.lungeT <= 0) {
      if (p.comboT <= 0) p.combo = 0;
      p.sabCd = 0.42 * C.sab.cd * (1 - st.sabCd / 100);
      const tg = p.lock, reach = 11 * C.sab.reach * (1 + st.sabRange / 100);
      audio.play('saber'); this.chat?.fired(p, 'sab');
      if (tg && Math.hypot(tg.x - p.x, tg.z - p.z) < reach) { p.lungeT = 0.22; p.lungeTarget = tg; this.fx.flashLight(p.x, 2, p.z, 0x80e0ff, 4, 0.2); }
      else this.slash(p);
    }
    p.sabPrev = inp.saber;
    if (m.slash > 0 && m.blade.visible) {
      m.root.updateMatrixWorld(true);
      m.bladeTip.getWorldPosition(v3); const tx2 = v3.x, ty2 = v3.y, tz2 = v3.z;
      m.blade.parent!.getWorldPosition(v3);
      const S = C.sab; for (let i = 1; i <= 4; i++) { const k = 0.25 + i * 0.1875, x = v3.x + (tx2 - v3.x) * k, y = v3.y + (ty2 - v3.y) * k, z = v3.z + (tz2 - v3.z) * k; this.fx.glow.emit(x, y, z, 0, 0, 0, 0.16, 0.9 - i * 0.05 + k * 0.4, 0.3, i === 4 ? 0xffffff : S.hit, S.smear, 0.85); this.fx.glow.emit(x, y, z, 0, 0, 0, 0.05, 0.42, 0.2, 0xffffff, 0xd0f8ff, 1); }
    }
    // ---- repair charges (they refill from wrecks you make)
    if (inp.repair && !p.repPrev && p.repairs >= 1 && p.repairT <= 0 && p.ap < p.maxAp) { p.repairs--; p.repairT = 2; audio.play('pickup', 0.6, 0.8); this.chat?.repaired(p); if (main) this.ev.pickup('REPAIR', 'armour restoring', '#7dff9a'); }
    p.repPrev = inp.repair;
    if (p.repairT > 0) { p.repairT -= dt; p.ap = Math.min(p.maxAp, p.ap + p.maxAp * 0.38 * (1 + st.repair / 100) * dt / 2); if (Math.random() < 0.4) this.fx.glow.emit(p.x + (Math.random() - 0.5) * 2, 0.5 + Math.random() * 2.5, p.z + (Math.random() - 0.5) * 2, 0, 2, 0, 0.5, 0.5, 0.1, 0x7dff9a, 0x40c060, 0.8); }
    p.hurtDirs = p.hurtDirs.filter(h => (h.t -= dt) > 0);
    { const cap = (1 - p.ap / p.maxAp) * 1.8 + 0.05, fd = p.frameDmg; for (const k in fd) { const kk = k as keyof typeof fd; if (fd[kk] > cap) fd[kk] = cap; } }
    W.reveal(p.x, p.z, 34);
  }
  slash(p: Player = this.p) {
    const m = p.mech, st = p.st, C = p.cls;
    p.combo = (p.combo % 3) + 1; p.comboT = 0.9;
    m.slash = 0.32; m.slashDir = p.combo % 2 ? 1 : -1;
    const S = C.sab, cid = C.id;
    this.fx.flashLight(p.x + Math.sin(p.aimYaw) * 2, 2.5, p.z + Math.cos(p.aimYaw) * 2, S.col, 5, 0.25);
    audio.play('slash', 1, (p.combo === 3 ? 0.8 : 1) * (cid === 'bastion' ? 0.7 : cid === 'swift' ? 1.25 : 1));
    const reach = 4.2 * C.sab.reach * (p.combo === 3 ? 1.3 : 1);
    const dmg = (p.combo === 3 ? 260 : 160) * C.sab.dmg * (1 + st.sabDmg / 100) * p.dmgLv;
    let hitAny = false;
    for (const e of this.foes) {
      if (e.dead) continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d > reach + e.radius) continue;
      if (Math.abs(angDiff(Math.atan2(dx, dz), p.aimYaw)) > 1.5 && d > e.radius + 0.5 && !(cid === 'bastion' && p.combo === 3)) continue; // the heat axe finisher hits all round
      this.damage(e, dmg, true);
      hitAny = true;
      if (!e.dead && e.kind !== 'boss' && !inert(e)) { e.stun = 0.5; const kb = p.combo === 3 ? 18 : 9; e.vx += (dx / (d || 1)) * kb; e.vz += (dz / (d || 1)) * kb; }
      this.fx.hitStars(e.x, 2, e.z, 6); this.fx.sparks(e.x, 2, e.z, 10, S.hit); this.fx.sparks(e.x, 2.2, e.z, 6, 0xffd070);
      { const ta = p.aimYaw + m.slashDir * Math.PI / 2; this.fx.spray(e.x, 2, e.z, Math.sin(ta), Math.cos(ta), 20, S.hit, 0.5); this.fx.spray(e.x, 2, e.z, Math.sin(ta), Math.cos(ta), 8, 0xffd080, 0.35); }
      this.fx.haze(e.x, 2.2, e.z, 2.4, 1);
      // a burst of light where the blade bites
      this.fx.glow.emit(e.x, 2.2, e.z, 0, 0, 0, 0.12, 2.6, 4.4, S.core, S.smear, 1); this.fx.flashLight(e.x, 3, e.z, S.hit, 10, 0.22);
    }
    // the cut's arc of light
    if (cid === 'bastion' && p.combo === 3) { this.fx.arc(p.x, 2, p.z, p.aimYaw - m.slashDir * 1.4, p.aimYaw + m.slashDir * 1.4, reach * 0.8, S.col, S.core, S.smear, 1.8); this.fx.heatSlam(p.x + Math.sin(p.aimYaw) * 2, p.z + Math.cos(p.aimYaw) * 2, reach); this.shake = Math.max(this.shake, 0.5); }
    else this.fx.arc(p.x, 2, p.z, p.aimYaw - m.slashDir * 1.0, p.aimYaw + m.slashDir * 1.0, reach * 0.8, S.col, S.core, S.smear, cid === 'bastion' ? 1.6 : cid === 'swift' ? 0.7 : 1);
    // the Swift's second blade cuts back the other way a beat later
    if (cid === 'swift') this.fx.after(0.07, () => this.fx.arc(p.x, 2.3, p.z, p.aimYaw + m.slashDir * 0.9, p.aimYaw - m.slashDir * 0.9, reach * 0.7, S.col, S.core, S.smear, 0.6));
    for (let i = 0; i < 9; i++) { const a = p.aimYaw + m.slashDir * (-1 + i / 4) * 0.9; this.fx.glow.emit(p.x + Math.sin(a) * 3, 2, p.z + Math.cos(a) * 3, 0, 0, 0, 0.12 + i * 0.008, 1.0, 0.4, S.hit, S.smear, 0.6); }
    if (cid === 'bastion') for (let i = 0; i < 6; i++) { const a = p.aimYaw + (Math.random() - 0.5) * 2; this.fx.glow.emit(p.x + Math.sin(a) * 3, 2, p.z + Math.cos(a) * 3, Math.sin(a) * 6, 3 + Math.random() * 3, Math.cos(a) * 6, 0.5, 0.35, 0.1, 0xffc060, 0xff4010, 1, 1.5, -10); } // embers off the axe
    if (hitAny) { this.shake = Math.max(this.shake, p.combo === 3 ? 0.6 : 0.35); this.hitstop = p.combo === 3 ? 0.08 : 0.04; }
  }
  hitstop = 0;
  private wrecksLit: { x: number; y: number; z: number; s: number }[] = [];

  hurtPlayer(dmg: number, fromX: number, fromZ: number, p: Player = this.p) {
    if (p.dead || p.inv > 0 || this.cleared) return;
    const main = p === this.p;
    dmg *= p.cls.taken;
    p.ap -= dmg * (1 - Math.min(0.5, p.st.armour / 100)); if (main) this.level.dmgTaken += dmg;
    p.mech.hit();
    const ha = Math.atan2(fromX - p.x, fromZ - p.z);
    p.hurtDirs.push({ a: ha, t: 0.8 });
    // which part took it: front = chest or head, sides = that arm, behind = the pack; legs now and then
    { const rel = angDiff(ha, p.yaw), k = (dmg / p.maxAp) * 2.4, fd = p.frameDmg;
      const key: keyof typeof fd = Math.random() < 0.25 ? 'legs' : Math.abs(rel) < 0.8 ? (Math.random() < 0.35 ? 'head' : 'torso') : Math.abs(rel) > 2.3 ? 'pack' : rel > 0 ? 'armR' : 'armL';
      fd[key] = Math.min(1, fd[key] + k); }
    if (main) { this.onHurt(dmg); audio.play('hit', 0.9, 0.7); audio.play('hurt', Math.min(1, 0.4 + dmg / 150)); this.shake = Math.max(this.shake, Math.min(0.6, dmg / 120)); }
    else audio.from(p.x, 2, p.z).play('hit', 0.7, 0.75);
    if (p.ap > 0) this.chat?.hurt(p);
    if (p.ap <= 0) {
      p.ap = 0; p.dead = true;
      this.fx.explode(p.x, 1.5, p.z, 1.6);
      audio.play('boom'); this.shake = 1;
      p.mech.wreck();
      const mate = this.players.find(o => o !== p && !o.dead);
      if (mate) {
        // co-op: the frame reboots beside its partner after a few seconds; the sortie ends only if both go down
        p.reviveT = 7; this.ev.banner(`${p.tag} FRAME DOWN`, `REBOOTING BESIDE ${mate.tag} · STAY ALIVE`);
        if (this.chat) this.chat.down(p); else this.ev.radio('okafor', [p.cpu ? 'We lost the wingman! Systems are rebooting, cover them.' : `${p.tag} is down! Reboot in progress, hold the line.`]);
      } else {
        this.ev.radio('okafor', ['Kestrel? Kestrel, respond!']);
        setTimeout(() => this.ev.dead(), 1600);
      }
    }
  }

  // ------------------------------------------------------------------ enemies
  private updateFoes(dt: number) {
    const p = this.p, W = this.world;
    { // 0.18.0: the score follows the fight (unseen = tense, spotted = swell), and the radio picks up interference
      let fight = false, near = false, jam = 0;
      for (const e of this.foes) { if (e.dead || inert(e)) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (e.kind === 'boss' && d < 70) jam = Math.max(jam, 0.55 * (1 - d / 70) + 0.2); if (e.aggro) { if (d < 60) fight = true; } else if (d < this.level.alertRange(e) + 24) near = true; }
      if (!p.dead) audio.mood(fight ? 'fight' : near ? 'tense' : 'calm');
      if (this.imm.area === 3) jam = Math.max(jam, 0.4); // the Directorate outpost's jammers
      audio.interf = Math.min(1, Math.max(jam, Math.max(0, (0.4 - p.ap / p.maxAp) / 0.4)) + audio.storm * 0.3);
    }
    const q2 = this.p2;
    for (const e of this.foes) {
      const dist = q2 ? Math.min(Math.hypot(e.x - p.x, e.z - p.z), Math.hypot(e.x - q2.x, e.z - q2.z)) : Math.hypot(e.x - p.x, e.z - p.z);
      if (e.dead) {
        // wrecks smoke and burn for a while
        e.deathT += dt;
        if (e.deathT < 16 && !inert(e)) { const fade = Math.min(1, (16 - e.deathT) / 5); this.fx.burn(e.x, 1, e.z, (e.kind === 'boss' ? 2 : 0.9) * (0.5 + fade * 0.5), true); this.wrecksLit.push({ x: e.x, y: 1, z: e.z, s: (e.kind === 'boss' ? 1.6 : 0.8) * fade }); } // 0.18: wrecks burn longer
        continue;
      }
      if (dist > 80) continue;
      this.visual(e);
      if (inert(e)) { if (e.kind === 'gen' && !e.dead && Math.random() < 0.08) this.fx.sparks(e.x, 2.8, e.z, 1, 0xff5030); continue; }
      if (!e.aggro && dist < this.level.alertRange(e)) this.alert(e);
      e.stun = Math.max(0, e.stun - dt);
      if (e.mods.includes('MENDING') && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.02 * dt);
      { const hk = e.hp / e.maxHp, mt = e.mech?.mat ?? e.crawler?.mat;
        if (mt && e.kind !== 'boss') mt.color.setRGB(0.62 + hk * 0.38, 0.58 + hk * 0.42, 0.56 + hk * 0.44);
        if (hk < 0.55 && Math.random() < (0.55 - hk) * 0.5) this.fx.sparks(e.x + (this.r() - 0.5) * 1.2, 2 + this.r() * 1.5, e.z + (this.r() - 0.5) * 1.2, 1 + (hk < 0.3 ? 2 : 0), 0xffc060);
        if (hk < 0.3 && Math.random() < 0.25) this.fx.smoke.emit(e.x, 3, e.z, 0.5, 2, -0.3, 1.6, 0.6, 2.4, 0x3a3236, 0x201c22, 0.6, 0.6, 0.2); }
      if (e.kind === 'drone') this.aiDrone(e, dt, dist);
      else if (e.kind === 'crawler') this.aiCrawler(e, dt, dist);
      else this.aiFrame(e, dt, dist);
      // keep apart from each other and from the player
      for (const o of this.foes) { if (o === e || o.dead || Math.abs(o.z - e.z) > 5 || inert(o)) continue; const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz), min = e.radius + o.radius; if (d < min && d > 0.01) { e.x += (dx / d) * (min - d) * 0.5; e.z += (dz / d) * (min - d) * 0.5; } }
      for (const q of this.players) { const dq = Math.hypot(e.x - q.x, e.z - q.z); if (dq < e.radius + 1.3 && dq > 0.01) { e.x += ((e.x - q.x) / dq) * (e.radius + 1.3 - dq); e.z += ((e.z - q.z) / dq) * (e.radius + 1.3 - dq); } }
      if (e.kind !== 'drone') W.collide(e, e.radius);
      const root = this.rootOf(e)!; root.position.set(e.x, e.alt ?? 0, e.z);
      if (e.shieldMesh) { e.shieldMesh.visible = e.shield > 0; const su = (e.shieldMesh.material as THREE.ShaderMaterial).uniforms; if (su) { su.uTime.value = this.t; su.uLow.value = e.shield < (e.kind === 'boss' ? 180 : 60) ? 1 : 0; } }
      if (e.ring) e.ring.rotation.z += dt;
    }
  }
  alert(e: Enemy) {
    if (e.post && !this.level.alarm) this.level.raiseAlarm();
    if (!e.aggro && !e.dead) this.chat?.alert(e);
    for (const o of this.foes) if (!o.dead && (o === e || (o.pack === e.pack && e.pack >= 0)) && !o.aggro) {
      o.aggro = true;
      if (o.duel) { this.flags.add('ace' + o.id); this.level.duelStart(o); }
      if (o.rank === 2 && !this.flags.has('ace' + o.id)) { this.flags.add('ace' + o.id); this.ev.banner(o.name.toUpperCase(), o.mods.map(m => MOD_TEXT[m]).join(' · ')); if (!this.flags.has('aceRadio')) { this.flags.add('aceRadio'); this.ev.radio('okafor', ['Gold markings on that one. Directorate ace, Kestrel.', 'Aces carry better parts. Bring it down and take what it drops.']); } audio.play('alarm', 0.6); audio.stinger('stingAce', 0.9); }
      if (o.kind === 'boss' && !this.bossSeen) {
        this.bossSeen = true; this.ev.boss(true); this.ev.banner(ST.boss.name, ST.boss.frame);
        this.ev.radio('kroll', ST.boss.intro);
        setTimeout(() => this.ev.radio('mira', ['Get out of my way.'], { join: true }), 6500);
        audio.play('alarm');
      }
    }
  }
  private moveFrame(e: Enemy, dt: number, tx: number, tz: number, accel: number) {
    const k = Math.min(1, accel * dt); e.vx += (tx - e.vx) * k; e.vz += (tz - e.vz) * k;
    if (e.stun > 0) { e.vx *= 1 - Math.min(1, dt * 3); e.vz *= 1 - Math.min(1, dt * 3); }
    e.x += e.vx * dt; e.z += e.vz * dt;
  }
  private aiFrame(e: Enemy, dt: number, dist: number) {
    const p = this.level.targetOf(e), m = e.mech!, boss = e.kind === 'boss', elite = e.kind === 'elite';
    const dx = p.x - e.x, dz = p.z - e.z, toP = Math.atan2(dx, dz), ux = dx / (dist || 1), uz = dz / (dist || 1);
    let tx = 0, tz = 0, boosting = false;
    if (p !== this.p) dist = Math.hypot(p.x - e.x, p.z - e.z);
    if (!e.aggro || p.dead) {
      if (e.job === 'weld') {
        // at work: stand at the job, facing it
        const hx = e.hx - e.x, hz = e.hz - e.z, hl = Math.hypot(hx, hz);
        if (hl > 0.8) { tx = (hx / hl) * 3; tz = (hz / hl) * 3; } else e.yaw += angDiff(Math.atan2(e.jx! - e.x, e.jz! - e.z), e.yaw) * Math.min(1, dt * 3);
      } else {
      // idle: amble around the post
      e.strafeT -= dt; if (e.strafeT <= 0) { e.strafeT = 2 + this.r() * 3; e.orbit = this.r() * 6.28; }
      const hx = e.hx + Math.sin(e.orbit) * 4 - e.x, hz = e.hz + Math.cos(e.orbit) * 4 - e.z, hl = Math.hypot(hx, hz);
      if (hl > 1) { tx = (hx / hl) * 3; tz = (hz / hl) * 3; }
      }
    } else if (e.lunge > 0) {
      // ace and commander saber lunge
      e.lunge -= dt; boosting = true;
      if (dist > 3 + e.radius) { tx = ux * 40; tz = uz * 40; } else e.lunge = Math.min(e.lunge, 0.001);
      if (e.lunge <= 0) {
        m.slash = 0.32; m.slashDir = this.r() < 0.5 ? 1 : -1; audio.from(e.x, 2, e.z).play('slash', 0.8, 0.85);
        if (dist < 5 + e.radius) { if (p instanceof Player) this.hurtPlayer((boss ? 140 : 90) * e.dmgMul, e.x, e.z, p); else this.hurtPlayer((boss ? 140 : 90) * e.dmgMul, e.x, e.z); this.fx.sparks(p.x, 2, p.z, 10, 0xff8090); p.vx += ux * 14; p.vz += uz * 14; }
      }
    } else {
      const [dmin, dmax] = boss ? [14, 26] : elite ? [10, 22] : [16, 26];
      e.strafeT -= dt;
      if (e.strafeT <= 0) { e.strafe *= this.r() < 0.7 ? -1 : 1; e.strafeT = 1.4 + this.r() * 2.2; e.boostT = 0.7 + this.r() * 0.8; }
      e.boostT -= dt;
      boosting = e.boostT > 0;
      const spd = (boosting ? 17 : 7.5) * e.spdMul * (boss ? 0.95 : 1);
      let rad = dist > dmax ? 1 : dist < dmin ? -0.8 : 0;
      tx = (ux * rad + uz * e.strafe * (rad === 0 ? 1 : 0.6)) * spd; tz = (uz * rad - ux * e.strafe * (rad === 0 ? 1 : 0.6)) * spd;
      // if a wall is ahead, flip the strafe
      if (this.world.blocked(e.x + tx * 0.3, e.z + tz * 0.3, e.radius)) { e.strafe *= -1; e.strafeT = 1.5; }
      // fire bursts when the way is clear
      e.fireCd -= dt;
      const canSee = dist < 44 && this.world.lineClear(e.x, e.z, p.x, p.z);
      if (e.fireCd <= 0 && canSee) { e.burst = boss ? (e.phase ? 7 : 5) : e.duel ? 2 : elite ? 4 : 3; e.fireCd = (boss ? 2.2 : elite ? 2 : 2.4 + this.r()) / e.spdMul; }
      if (e.burst > 0 && (this.t * 9 + e.id) % 1 < dt * 9) {
        e.burst--;
        m.root.updateMatrixWorld(true); m.muzzle.getWorldPosition(v3);
        const a = toP + (Math.random() - 0.5) * (boss ? 0.06 : 0.1);
        this.bullets.push({ x: e.x + Math.sin(a) * 1.4, y: 1.9, z: e.z + Math.cos(a) * 1.4, vx: Math.sin(a) * 40, vz: Math.cos(a) * 40, life: 1.3, dmg: (boss ? 24 : elite ? 20 : 15) * e.dmgMul, mine: false, col: 0xff5a30, len: 2.6, w: 0.55 });
        this.fx.muzzle(v3.x, v3.y, v3.z, Math.sin(a), Math.cos(a), 0xff7040); m.recoil = 1; audio.from(e.x, 2, e.z).play('foeShot', 0.5, 0.9);
      }
      // missiles: aces with Barrage, the commander, and some line frames
      e.misCd -= dt;
      const hasMis = !e.duel && !e.escort && (boss || e.mods.includes('BARRAGE') || (e.id % 4 === 0));
      if (hasMis && e.misCd <= 0 && dist < 40) {
        const n = boss ? (e.phase ? 8 : 6) : e.mods.includes('BARRAGE') ? 6 : 2;
        e.misCd = boss ? 6 : 6.5 + this.r() * 3;
        m.root.updateMatrixWorld(true); m.pod.getWorldPosition(v3);
        this.chat?.missiles(); this.fx.launch(v3.x, v3.y, v3.z, Math.sin(toP), Math.cos(toP)); for (let i = 0; i < n; i++) { const a = toP + (i - n / 2) * 0.35; this.missiles.push({ x: v3.x, y: v3.y, z: v3.z, vx: Math.sin(a + Math.PI / 2 * (i % 2 ? 1 : -1)) * 7, vy: 8, vz: Math.cos(a + Math.PI / 2 * (i % 2 ? 1 : -1)) * 7, life: 3.6, dmg: (boss ? 55 : 40) * e.dmgMul, mine: false, target: null, arm: 0.35 + i * 0.05, speed: 8, turn: 2.2, trailT: 0, big: false }); }
        audio.from(e.x, 3, e.z).play('missile', 0.6, 0.85);
      }
      // saber lunge
      if ((boss || elite) && e.lungeCd > 0) e.lungeCd -= dt;
      if ((boss && e.phase) || elite) if (e.lungeCd <= 0 && dist < (boss ? 22 : e.duel ? 16 : 12)) { e.lunge = 0.45; e.lungeCd = boss ? 4.5 : e.duel ? 2.2 + this.r() : 5 + this.r() * 2; audio.from(e.x, 2, e.z).play('saber', 0.8, 0.8); this.fx.flashLight(e.x, 2, e.z, 0xff4060, 6, 0.4); }
      // the commander's second phase: drones and an artillery call
      if (boss) {
        this.level.bossPhase(e);
        e.shellCd -= dt;
        if (e.phase && e.shellCd <= 0) { e.shellCd = 7; this.chat?.shells(); for (let i = 0; i < 5; i++) { const a = this.r() * 6.28, r = i === 0 ? 0 : 4 + this.r() * 7; this.shells.push({ x: p.x + Math.sin(a) * r + p.vx * 0.6, z: p.z + Math.cos(a) * r + p.vz * 0.6, t: 0, max: 1.5 + i * 0.15, dmg: 100, r: 4.5 }); } }
      }
    }
    this.moveFrame(e, dt, tx, tz, boosting ? 4 : 6);
    const sp = Math.hypot(e.vx, e.vz);
    const want = e.aggro ? (sp > 3 ? Math.atan2(e.vx, e.vz) : toP) : (sp > 0.5 ? Math.atan2(e.vx, e.vz) : e.yaw);
    const d = angDiff(want, e.yaw), turn = Math.sign(d) * Math.min(Math.abs(d), 7 * dt);
    e.yaw += turn;
    m.root.rotation.y = e.yaw;
    m.animate(dt, sp, boosting || e.lunge > 0, e.aggro ? angDiff(toP, e.yaw) : 0, turn / Math.max(dt, 1e-3));
    // 0.18.0: heavy footfalls, heard before the frame is on screen (the commander's from furthest off)
    if (!boosting && sp > 1.5 && Math.sin(m.phase) * Math.sin(m.phase - dt * 8) < 0 && dist < (boss ? 95 : elite ? 75 : 45)) audio.from(e.x, 0, e.z).play('heavyStep', boss ? 1 : elite ? 0.75 : 0.4, boss ? 0.7 : elite ? 0.85 : 1.05);
    if ((boosting || e.lunge > 0) && sp > 6 && dist < 60) {
      if (Math.random() < 0.6) this.fx.dust(e.x, e.z, -e.vx * 0.15, -e.vz * 0.15, e.kind === 'boss' ? 1.5 : 0.8);
      if (Math.random() < 0.7) { m.root.updateMatrixWorld(true); for (const f of m.flames) { f.getWorldPosition(v3); this.fx.thrust(v3.x, v3.y, v3.z, 0, 0); } }
      if (e.lastFoot && Math.hypot(e.x - e.lastFoot[0], e.z - e.lastFoot[1]) > 0.9) { this.world.marks.add(e.lastFoot[0], e.lastFoot[1], e.x, e.z, 0.5 * (e.kind === 'boss' ? 1.6 : 1), 0.45); e.lastFoot = [e.x, e.z]; }
      else if (!e.lastFoot) e.lastFoot = [e.x, e.z];
    } else e.lastFoot = null;
  }
  private aiDrone(e: Enemy, dt: number, dist: number) {
    const p = this.level.targetOf(e), dr = e.drone!;
    if (p !== this.p) dist = Math.hypot(p.x - e.x, p.z - e.z);
    let tx = 0, tz = 0;
    if (e.gunship) { this.aiGunship(e, dt, dist, p); return; }
    if (e.aggro && !p.dead) {
      e.orbit += dt * 0.8 * e.strafe * e.spdMul;
      const R = 12 + Math.sin(this.t * 0.7 + e.id) * 3;
      const gx = p.x + Math.sin(e.orbit) * R - e.x, gz = p.z + Math.cos(e.orbit) * R - e.z, gl = Math.hypot(gx, gz) || 1;
      const spd = Math.min(14 * e.spdMul, gl * 2);
      tx = (gx / gl) * spd; tz = (gz / gl) * spd;
      e.fireCd -= dt;
      if (e.fireCd <= 0 && dist < 30) {
        e.fireCd = 1 + this.r() * 0.6;
        const a = Math.atan2(p.x - e.x, p.z - e.z) + (Math.random() - 0.5) * 0.12;
        this.bullets.push({ x: e.x, y: 2.1, z: e.z, vx: Math.sin(a) * 34, vz: Math.cos(a) * 34, life: 1.2, dmg: 11 * e.dmgMul, mine: false, col: 0xff8040, len: 1.4, w: 0.36 });
        this.fx.muzzle(e.x + Math.sin(a), 2.1, e.z + Math.cos(a), Math.sin(a), Math.cos(a), 0xff8040); audio.from(e.x, 2, e.z).play('foeShot', 0.35, 1.3);
      }
    } else { e.orbit += dt * 0.5; tx = Math.cos(e.orbit) * 3; tz = -Math.sin(e.orbit) * 3; }
    this.moveFrame(e, dt, tx, tz, 3);
    // drones fly over low rock but not out of the canyon
    if (this.world.distAt(e.x, e.z) > 0) this.world.collide(e, 1);
    e.yaw = Math.atan2(p.x - e.x, p.z - e.z);
    dr.root.rotation.y = e.yaw;
    dr.animate(dt, this.t + e.id, e.vx, e.vz, e.yaw);
  }
  /** 0.23.0: a gunship circles high over the pilot, drops missiles, then dives in a strafing run across them and climbs away. */
  /** 0.24.0: a round has to be at the right height too: over a grunt's head misses, and a gunship needs rounds that climb to it. */
  private vHit(b: { y: number; vy?: number }, e: Enemy) {
    if (b.vy === undefined && !e.alt) return true;
    return Math.abs(b.y - this.aimHeight(e)) < (e.alt ? 2.6 : e.kind === 'boss' ? 6 : 3.4);
  }
  /** 0.24.0: the height to aim at on a foe (gunships fly at alt). */
  /** 0.25.0: plan a missile's guided arc (cubic curve: pod, a wide control point out to one side or straight up, a point beside the target, the target).
   *  n picks its place in the fan and makes later missiles fly a little longer, so they land one by one. k < 1 = the SWIFT's tighter swarm. */
  private static FAN = [1.57, 0.3, 2.85, 1.0, 2.15, 0.06, 3.08, 1.3, 1.85, 0.62, 2.5, 0.45];
  planGuided(m: Missile, p: Player | null, n: number, k: number, mid = false) {
    const tg = m.target && !m.target.dead ? m.target : null;
    const yaw = p && !mid ? p.aimYaw : Math.atan2(m.vx, m.vz);
    let tx: number, ty: number, tz: number, px: number | undefined, py: number | undefined, pz: number | undefined;
    if (tg) { tx = tg.x; ty = this.aimHeight(tg); tz = tg.z; }
    else { // nothing locked: the volley converges on the aim point ahead
      const ox = p ? p.x : m.x, oz = p ? p.z : m.z, pit = p ? Math.max(-0.2, Math.min(0.6, p.aimPitch || 0)) : 0;
      tx = px = ox + Math.sin(yaw) * 26; tz = pz = oz + Math.cos(yaw) * 26; ty = py = 1.2 + Math.tan(pit) * 26 * 0.5;
    }
    const d = Math.hypot(tx - m.x, tz - m.z), slot = k < 1 ? n % 16 : n % 8;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let rx: number, ry: number, rz: number;
    if (mid) { // re-aimed in flight: keep its heading, bend out to the side it is already on
      const vl = Math.hypot(m.vx, m.vy, m.vz) || 1; rx = m.vx / vl; ry = Math.max(0.2, m.vy / vl); rz = m.vz / vl;
    } else {
      const th = Game.FAN[n % Game.FAN.length] + (Math.random() - 0.5) * 0.2;
      rx = -Math.cos(yaw) * Math.cos(th); rz = Math.sin(yaw) * Math.cos(th); ry = Math.max(0.28, Math.sin(th));
    }
    const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
    const A = mid ? 3 + d * 0.15 : (4.5 + Math.min(d, 60) * 0.3 + slot * (k < 1 ? 0.35 : 0.7)) * k;
    const T = mid ? 0.45 + d / 40 : (0.7 + Math.min(d, 70) / 36) * (k < 1 ? 0.85 : 1) + slot * (k < 1 ? 0.11 : 0.24);
    const cx = mid ? m.x + m.vx * T / 3 : m.x + rx * A + fx * A * 0.75, cy = mid ? m.y + m.vy * T / 3 : m.y + ry * A + 1.5, cz = mid ? m.z + m.vz * T / 3 : m.z + rz * A + fz * A * 0.75;
    m.g = { t: 0, T, x0: m.x, y0: m.y, z0: m.z, cx, cy, cz, rx, ry, rz, A, px, py, pz };
    // launch velocity = the curve's starting tangent, slowed (the eased curve starts at 0.35 of full speed)
    m.vx = 3 * (cx - m.x) / T * 0.35; m.vy = 3 * (cy - m.y) / T * 0.35; m.vz = 3 * (cz - m.z) / T * 0.35;
  }
  private foeNear(x: number, y: number, z: number, r: number) {
    let best: Enemy | null = null, bd = r;
    for (const e of this.foes) { if (e.dead || inert(e)) continue; const d = Math.hypot(e.x - x, this.aimHeight(e) - y, e.z - z); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  aimHeight(e: Enemy) { return (e.alt ?? 0) + (e.kind === 'drone' ? 2.2 : e.kind === 'boss' ? 3.2 : e.kind === 'crawler' ? 1.2 : 1.7); }
  /** 0.24.0: the best foe inside a cone round the crosshair (yaw + elevation from the chest), nearer and more central first. */
  pickLock(p: Player, yaw: number, pitch: number, cone: number, skip: Enemy[] = []): Enemy | null {
    const W = this.world; let best: Enemy | null = null, bs = 1e9; const range = this.imm?.overwatch ? 70 : 56;
    for (const e of this.foes) {
      if (e.dead || e.kind === 'crate' || skip.includes(e)) continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz); if (d > range) continue;
      const dy = Math.abs(angDiff(Math.atan2(dx, dz), yaw)), dp = Math.abs(Math.atan2(this.aimHeight(e) - 1.9 - p.y, Math.max(2, d)) - pitch);
      const off = Math.hypot(dy, dp * 1.15); if (off > cone + Math.min(0.35, 1.4 / Math.max(4, d))) continue; // close foes are big on screen: a wider window
      const sc = (off + 0.05) * (8 + d) * (e.rank >= 2 ? 0.8 : 1) * (e === p.lock ? 0.75 : 1);
      if (sc < bs && (d < 14 || e.alt || W.lineClear(p.x, p.z, e.x, e.z))) { bs = sc; best = e; }
    }
    return best;
  }
  /** 0.24.0: the next foe to the left (-1) or right (+1) of the held lock, as seen from the pilot. */
  switchLock(p: Player, dir: number) {
    const from = p.lock ? Math.atan2(p.lock.x - p.x, p.lock.z - p.z) : p.aimYaw; let best: Enemy | null = null, bs = 1e9;
    for (const e of this.foes) {
      if (e.dead || e.kind === 'crate' || e === p.lock) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z); if (d > 56) continue;
      const da = angDiff(Math.atan2(e.x - p.x, e.z - p.z), from) * -1; // screen right = negative yaw delta here
      if (Math.sign(da) !== dir || Math.abs(da) > 1.6) continue;
      const sc = Math.abs(da) * 30 + d * 0.3; if (sc < bs && (d < 14 || e.alt || this.world.lineClear(p.x, p.z, e.x, e.z))) { bs = sc; best = e; }
    }
    if (best) { p.lock = best; p.mech.glint(); audio.play('tick', 0.8, 1.5); }
    return !!best;
  }
  private aiGunship(e: Enemy, dt: number, dist: number, p: { x: number; z: number; dead: boolean }) {
    const dr = e.drone!; let tx = 0, tz = 0, want = ST.id === 'jungle' ? 9.5 : 15; // under the jungle canopy, not lost in it
    e.diveCd = (e.diveCd ?? 4) - dt;
    if (e.dive && e.dive > 0) {
      e.dive -= dt; want = 4.2;
      const gx = (e.diveX ?? p.x) - e.x, gz = (e.diveZ ?? p.z) - e.z, gl = Math.hypot(gx, gz) || 1;
      tx = (gx / gl) * 26; tz = (gz / gl) * 26;
      e.fireCd -= dt;
      if ((e.alt ?? 0) < 8 && e.fireCd <= 0 && dist < 34) {
        e.fireCd = 0.11;
        const a = Math.atan2(p.x - e.x, p.z - e.z) + (Math.random() - 0.5) * 0.1, y0 = (e.alt ?? 0) + 1.4, t = Math.max(0.08, dist / 38);
        this.bullets.push({ x: e.x, y: y0, z: e.z, vx: Math.sin(a) * 38, vz: Math.cos(a) * 38, vy: (1.7 - y0) / t, life: 1.3, dmg: 7 * e.dmgMul, mine: false, col: 0xff8040, len: 1.3, w: 0.34 });
        if (Math.random() < 0.5) { this.fx.muzzle(e.x + Math.sin(a), y0, e.z + Math.cos(a), Math.sin(a), Math.cos(a), 0xff8040); audio.from(e.x, y0, e.z).play('foeShot', 0.3, 1.45); }
      }
      if (e.dive <= 0) e.diveCd = 5 + this.r() * 3;
    } else if (e.aggro && !p.dead) {
      e.orbit += dt * 0.55 * e.strafe * e.spdMul;
      const R = 22, gx = p.x + Math.sin(e.orbit) * R - e.x, gz = p.z + Math.cos(e.orbit) * R - e.z, gl = Math.hypot(gx, gz) || 1, sp = Math.min(17, gl * 1.6);
      tx = (gx / gl) * sp; tz = (gz / gl) * sp;
      e.misCd -= dt;
      if (e.misCd <= 0 && dist < 45) { e.misCd = 6 + this.r() * 3; this.chat?.missiles(); for (let i = 0; i < 2; i++) this.missiles.push({ x: e.x, y: (e.alt ?? 0), z: e.z, vx: (i ? 4 : -4), vy: -2, vz: 0, life: 4, dmg: 30 * e.dmgMul, mine: false, target: null, arm: 0.3, speed: 10, turn: 2.6, trailT: 0, big: false }); }
      if (e.diveCd <= 0 && dist < 40) {
        // line up a run straight over the pilot and out the far side
        e.dive = 2.4; const a = Math.atan2(p.x - e.x, p.z - e.z); e.diveX = p.x + Math.sin(a) * 26; e.diveZ = p.z + Math.cos(a) * 26; e.fireCd = 0.5;
        audio.from(e.x, e.alt ?? 10, e.z).play('dash', 0.6, 0.7);
      }
    } else { e.orbit += dt * 0.5; tx = Math.cos(e.orbit) * 4; tz = -Math.sin(e.orbit) * 4; }
    e.alt = (e.alt ?? want) + (want - (e.alt ?? want)) * Math.min(1, dt * (e.dive && e.dive > 0 ? 1.8 : 0.9));
    this.moveFrame(e, dt, tx, tz, e.dive && e.dive > 0 ? 4 : 2);
    const hx = e.vx, hz = e.vz; e.yaw = e.dive && e.dive > 0 && Math.hypot(hx, hz) > 2 ? Math.atan2(hx, hz) : Math.atan2(p.x - e.x, p.z - e.z);
    dr.root.rotation.y = e.yaw; dr.root.rotation.z = Math.max(-0.5, Math.min(0.5, -(hx * Math.cos(e.yaw) - hz * Math.sin(e.yaw)) * 0.03));
    dr.animate(dt, this.t + e.id, e.vx, e.vz, e.yaw);
  }
  private aiCrawler(e: Enemy, dt: number, dist: number) {
    if (e.sniper) { this.level.aiSniper(e, dt, dist); return; }
    const p = this.nearestPlayer(e.x, e.z), c = e.crawler!;
    dist = Math.hypot(p.x - e.x, p.z - e.z);
    let tx = 0, tz = 0;
    const toP = Math.atan2(p.x - e.x, p.z - e.z);
    if (e.aggro && !p.dead) {
      if (dist > 34) { tx = Math.sin(toP) * 4 * e.spdMul; tz = Math.cos(toP) * 4 * e.spdMul; }
      else if (dist < 16) { tx = -Math.sin(toP) * 3; tz = -Math.cos(toP) * 3; }
      e.shellCd -= dt;
      if (e.shellCd <= 0 && dist < 52) {
        e.shellCd = 4.2 / e.spdMul + this.r();
        // lob a shell where the player is heading; a red ring marks the landing spot
        this.shells.push({ x: p.x + p.vx * 1.1, z: p.z + p.vz * 1.1, t: 0, max: 1.6, dmg: 105 * e.dmgMul, r: 4.5 }); this.chat?.shells();
        c.root.updateMatrixWorld(true); c.barrel.getWorldPosition(v3);
        this.fx.muzzle(v3.x + Math.sin(toP) * 2, v3.y + 0.4, v3.z + Math.cos(toP) * 2, Math.sin(toP), Math.cos(toP), 0xffa040);
        for (let i = 0; i < 4; i++) this.fx.smoke.emit(v3.x + Math.sin(toP) * 2, v3.y + 0.4, v3.z + Math.cos(toP) * 2, Math.sin(toP) * 3, 1, Math.cos(toP) * 3, 1.4, 1, 3, 0x9a9090, 0x5a5560, 0.7, 1.5);
        audio.from(v3.x, v3.y, v3.z).play('boom', 0.35, 1.6); this.shake = Math.max(this.shake, 0.12); c.recoil = 1;
      }
    }
    this.moveFrame(e, dt, tx, tz, 2);
    const sp = Math.hypot(e.vx, e.vz);
    if (sp > 0.5) { const d = angDiff(Math.atan2(e.vx, e.vz), e.yaw); e.yaw += Math.sign(d) * Math.min(Math.abs(d), 1.5 * dt); if (Math.random() < 0.4) { const sx = Math.cos(e.yaw), sz = -Math.sin(e.yaw), bx = -Math.sin(e.yaw), bz = -Math.cos(e.yaw); for (const s of [-1.3, 1.3]) this.world.marks.add(e.x + sx * s + bx * 1.6, e.z + sz * s + bz * 1.6, e.x + sx * s + bx * 2.0, e.z + sz * s + bz * 2.0, 0.7, 0.5); } }
    c.root.rotation.y = e.yaw;
    c.turret.rotation.y = angDiff(toP, e.yaw);
    c.barrel.rotation.x = -0.5;
    c.animate(dt);
  }

  damage(e: Enemy, dmg: number, melee = false, mis = false) {
    if (e.dead) return;
    if (!e.aggro) this.alert(e);
    if (e.shield > 0 && e.shieldMesh) shieldHit(e.shieldMesh, this.p.x - e.x, 1.2, this.p.z - e.z, this.t);
    if (e.shield > 0 && e.misOnly && !mis) { if (Math.random() < 0.3) { this.fx.sparks(e.x, 3, e.z, 3, 0xff8060); audio.from(e.x, 2, e.z).play('shield', 0.6, 1 + Math.random() * 0.2); } return; }
    if (e.shield > 0) { audio.from(e.x, 2, e.z).play('shield', 0.5, 0.9 + Math.random() * 0.2); const s = Math.min(e.shield, dmg * (melee ? 1.5 : 1)); e.shield -= s; dmg -= s; if (e.shield <= 0) { if (e.kind === 'boss' || e.rank >= 1) this.chat?.shieldDown(); const sc = e.shieldMesh ? ((e.shieldMesh.material as THREE.ShaderMaterial).uniforms?.uCol?.value as THREE.Color | undefined)?.getHex() ?? 0x80c0ff : 0x80c0ff; this.fx.shatter(e.x, 2, e.z, e.radius * 2.1, sc); this.fx.sparks(e.x, 2, e.z, 16, 0x80c0ff); audio.play('zap'); audio.play('fizz', 0.5, 1.4); this.shake = Math.max(this.shake, 0.3); } if (dmg <= 0) return; }
    e.hp -= dmg;
    e.mech?.hit(); e.drone?.hit(); e.crawler?.hit();
    if (e.hp <= 0 && melee) { this.hitstop = Math.max(this.hitstop, 0.11); this.fx.hitStars(e.x, 2.2, e.z, 10); }
    if (e.hp <= 0) this.kill(e);
  }
  private kill(e: Enemy) {
    if (e.kind !== 'crate' && e.kind !== 'gen') this.chat?.kill(!!this.p2 && !this.p2.dead && Math.random() < 0.4);
    const p = this.p;
    e.dead = true; e.hp = 0;
    for (const q of this.players) if (q.lock === e) q.lock = null;
    if (e.kind === 'crate') {
      this.fx.sparks(e.x, 1, e.z, 12); audio.from(e.x, 1, e.z).play('clank'); if (e.crate) this.scene.remove(e.crate);
      this.drop(e.x, e.z, 2 + Math.floor(this.r() * 2), 1, true);
      if (this.r() < 0.5) this.addLoot(e.x, e.z - 1.5, 'weapon', 2, undefined, this.arms.roll());
      return;
    }
    if (e.kind === 'gen') {
      this.fx.explode(e.x, 1.5, e.z, 1.8); audio.from(e.x, 1.5, e.z).play('boom'); this.shake = Math.max(this.shake, 0.5);
      if (e.crate) { e.crate.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && /core/.test(m.name)) m.visible = false; }); e.crate.rotation.z = 0.15; }
      this.world.scorch.add(e.x, e.z, 6, this.r() * 6); this.world.fires.push({ x: e.x, y: 2, z: e.z, s: 1 });
      this.gainXp(e.xp);
      const left = this.foes.filter(o => o.kind === 'gen' && !o.dead).length;
      if (left > 0) this.ev.banner('GENERATOR DOWN', `${left} LEFT`);
      else this.openOutpost();
      return;
    }
    this.kills++; this.p.mech.setKills(this.kills);
    const size = e.kind === 'boss' ? 2.6 : e.kind === 'elite' ? 1.6 : e.kind === 'crawler' ? 1.4 : e.kind === 'drone' ? 0.7 : 1.1;
    this.fx.death(e.x, (e.alt ?? 0) + (e.kind === 'drone' ? 2.2 : 1.4), e.z, size, () => { this.shake = Math.max(this.shake, 0.25 * size); });
    this.world.scorch.add(e.x, e.z, 5 * size, this.r() * 6);
    audio.from(e.x, 1.5, e.z).play('boom', Math.min(1, 0.6 + size * 0.2), e.kind === 'drone' ? 1.3 : 1);
    if (e.kind !== 'drone') this.fx.after(0.35, () => audio.from(e.x, 1, e.z).play('collapse', Math.min(1, 0.5 + size * 0.2), size > 1.5 ? 0.85 : 1));
    this.shake = Math.max(this.shake, 0.3 * size);
    if (e.mods.includes('VOLATILE')) { setTimeout(() => { this.fx.explode(e.x, 1, e.z, 2.2); audio.from(e.x, 1, e.z).play('boom'); for (const q of this.players) if (Math.hypot(q.x - e.x, q.z - e.z) < 8) this.hurtPlayer(160, e.x, e.z, q); }, 900); this.fx.flashLight(e.x, 2, e.z, 0xff3030, 8, 0.9); }
    // wreck: frames kneel and burn; drones and crawlers fall apart
    if (e.mech) { this.breakOff(e); e.mech.wreck(); if (e.ring) e.ring.visible = false; if (e.shieldMesh) e.shieldMesh.visible = false; this.wrecks.push(e.mech.root); }
    else if (e.drone) { this.scene.remove(e.drone.root); }
    else if (e.crawler) { e.crawler.burnt(); this.wrecks.push(e.crawler.root); }
    while (this.wrecks.length > 16) { const w = this.wrecks.shift()!; this.scene.remove(w); }
    // experience and repair charge
    this.gainXp(e.xp);
    for (const q of this.players) {
      q.repairPts += e.kind === 'boss' ? 30 : e.rank === 2 ? 12 : e.rank === 1 ? 3 : 1;
      while (q.repairPts >= 10) { q.repairPts -= 10; if (q.repairs < 3) { q.repairs++; if (q === p) this.ev.pickup('REPAIR CHARGE', 'refilled from salvage', '#7dff9a'); } }
    }
    // loot
    const r = this.r();
    if (e.rank === 2) this.level.aces++;
    if (e.duel) this.level.duelKilled(e);
    if (e.kind === 'boss') this.drop(e.x, e.z, 5, 2, false, true);
    else if (e.rank === 2) { this.drop(e.x, e.z, 3, 2); this.addLoot(e.x + 1.5, e.z + 1.5, 'weapon', 2, undefined, this.arms.roll()); }
    else if (e.rank === 1) { if (r < 0.7) this.drop(e.x, e.z, 1 + (r < 0.25 ? 1 : 0), 1); if (this.r() < 0.1) this.addLoot(e.x, e.z + 1.5, 'weapon', 2, undefined, this.arms.roll()); }
    else if (r < 0.22) this.drop(e.x, e.z, 1, 0);
    if (e.kind === 'boss') this.bossDown(e);
  }
  private gainXp(x: number) {
    const p = this.p; p.xp += x;
    if (p.level >= LEVEL_MAX) { p.xp = 0; return; }
    while (p.xp >= p.xpNext && p.level < LEVEL_MAX) {
      p.xp -= p.xpNext; p.level++; p.recalc(); p.ap = Math.min(p.maxAp, p.ap + p.maxAp * 0.3);
      if (this.p2) { const q = this.p2; q.level = p.level; q.recalc(); q.ap = Math.min(q.maxAp, q.ap + q.maxAp * 0.3); }
      this.ev.levelUp(p.level); audio.stinger('levelup');
      for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.28; this.fx.stars.emit(p.x + Math.sin(a) * 2, 0.5, p.z + Math.cos(a) * 2, Math.sin(a) * 2, 6, Math.cos(a) * 2, 0.9, 1, 0.4, 0xffe080, 0xffa020, 1, 1.5, -4); }
    }
    this.ev.persist?.();
  }
  private bossDown(e: Enemy) {
    this.bossDead = true; this.ev.boss(false);
    for (let i = 1; i < 6; i++) setTimeout(() => { this.fx.explode(e.x + (Math.random() - 0.5) * 6, 2, e.z + (Math.random() - 0.5) * 6, 1.4); audio.play('boom', 0.8); this.shake = 0.6; }, i * 280);
    // the commander's escape pod streaks away
    setTimeout(() => { this.missiles.push({ x: e.x, y: 3, z: e.z, vx: 0, vy: 30, vz: -6, life: 2.5, dmg: 0, mine: true, target: null, arm: 99, speed: 30, turn: 0, trailT: 0, big: true }); }, 900);
    this.ev.radio('kroll', [ST.boss.down]);
    setTimeout(() => this.ev.radio('okafor', ST.txt.okaforDown, { join: true }), 4200);
    // finish off the escort
    for (const o of this.foes) if (!o.dead && o.pack === e.pack) this.damage(o, 99999);
    audio.song('end');
  }
  drop(x: number, z: number, n: number, minGrade: Grade, cache = false, boss = false) {
    const p = this.p;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + this.r(), d = 1.5 + this.r() * 2.5;
      const lx = x + Math.sin(a) * d, lz = z + Math.cos(a) * d;
      const r = this.r();
      if (!boss && (r < 0.22 || (cache && r < 0.5))) { this.addLoot(lx, lz, r < 0.11 ? 'repair' : 'ammo', 0); continue; }
      let g: Grade = minGrade;
      const u = this.r();
      if (boss && i === 0) g = 3; else if (u < 0.08 && minGrade >= 1) g = 3; else if (u < 0.3 && minGrade >= 1) g = 2; else if (u < 0.55) g = Math.max(minGrade, 1) as Grade;
      this.addLoot(lx, lz, 'part', g, rollPart(this.r, g, p.level));
    }
  }
  addLoot(x: number, z: number, kind: Loot['kind'], grade: Grade, part?: Part, sub?: Sub) {
    if (this.world.blocked(x, z, 0.5)) { x = this.p.x + (this.r() - 0.5) * 2; z = this.p.z + (this.r() - 0.5) * 2; }
    const l: Loot = { id: this.nextId++, x, z, kind, grade, part, t: 0, sub, label: kind === 'ammo' ? 'Ammunition' : kind === 'repair' ? 'Repair Cell' : kind === 'flare' ? 'Halcyon Flare' : kind === 'weapon' ? SUB_INFO[sub!].name : part!.name };
    if (kind === 'weapon') {
      l.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.45, 12, 8, 1, true), glowMat(0x60d8ff, 0.42)); l.beam.position.set(x, 6, z); this.scene.add(l.beam);
      l.obj = this.arms.model(sub!); if (l.obj) { l.obj.position.set(x, 1.4, z); this.scene.add(l.obj); }
      audio.play('rare', 0.6, 1.2); this.loot.push(l); return;
    }
    if (kind === 'flare') { l.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.35, 10, 8, 1, true), glowMat(0xff7a30, 0.5)); l.beam.position.set(x, 5, z); this.scene.add(l.beam); }
    if (kind === 'part' && grade >= 1) {
      l.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, grade >= 2 ? 14 : 5, 8, 1, true), glowMat(GRADE_HEX[grade], grade >= 2 ? 0.45 : 0.3));
      l.beam.position.set(x, grade >= 2 ? 7 : 2.5, z); this.scene.add(l.beam);
    }
    if (grade >= 2) audio.play('rare', 0.7);
    this.loot.push(l);
  }
  private updateLoot(dt: number) {
    for (const l of this.loot) {
      l.t += dt;
      const p = l.kind === 'weapon' || l.kind === 'flare' ? this.p : this.nearestPlayer(l.x, l.z);
      const d = Math.hypot(l.x - p.x, l.z - p.z);
      // a little pop as it lands, then a glint on the sand
      const y = l.t < 0.4 ? Math.sin((l.t / 0.4) * Math.PI) * 2 : 0;
      if (Math.random() < dt * 4) this.fx.glow.emit(l.x, 0.3 + y, l.z, 0, 0.4, 0, 0.5, 0.9, 0.3, GRADE_HEX[l.grade], 0x406080, 0.8);
      if (l.obj) { l.obj.position.set(l.x, 1.4 + y + Math.sin(this.t * 2.2 + l.id) * 0.15, l.z); l.obj.rotation.y += dt * 1.4; if (Math.random() < dt * 5) this.fx.glow.emit(l.x, 0.4, l.z, 0, 1.2, 0, 0.7, 0.8, 0.2, 0xb8f0ff, 0x3070ff, 0.9); }
      if (l.kind !== 'part') { if (Math.random() < dt * 3) this.fx.glow.emit(l.x, 0.3, l.z, 0, 0.6, 0, 0.6, 0.8, 0.2, l.kind === 'ammo' ? 0xffc060 : 0x7dff9a, 0x406040, 0.9); }
      this.fx.rings.add(l.x, 0.08, l.z, 1.4, 1.4, 0, l.kind === 'weapon' ? 0x60d8ff : GRADE_HEX[l.grade] ?? 0xffffff, 0.35 + Math.sin(this.t * 5) * 0.15);
      if (l.t > 0.4 && d < 5 && !p.dead) { l.x += (p.x - l.x) * Math.min(1, dt * 6); l.z += (p.z - l.z) * Math.min(1, dt * 6); }
      if (l.t > 0.4 && d < 2.2 && !p.dead) this.pick(l, p);
    }
    this.loot = this.loot.filter(l => { if (l.t < 0) { if (l.beam) this.scene.remove(l.beam); if (l.obj) this.scene.remove(l.obj); return false; } return true; });
  }
  private pick(l: Loot, p: Player = this.p) {
    l.t = -1;
    if (l.kind === 'weapon') { this.arms.give(l.sub!); return; }
    if (l.kind === 'ammo') { p.reserve = Math.min(1440, p.reserve + 270); p.missiles = Math.min(60, p.missiles + 12); const sp = this.arms.topUp(); audio.play('reload'); this.ev.pickup('AMMUNITION', '+270 rounds · +12 missiles' + (sp ? ` · +1 ${SUB_INFO[this.arms.kind!].short}` : ''), '#ffc060'); return; }
    if (l.kind === 'flare') { this.level.pickFlare(); return; }
    if (l.kind === 'repair') { if (p.repairs < 3) p.repairs++; else p.ap = Math.min(p.maxAp, p.ap + p.maxAp * 0.25); audio.play('pickup'); this.ev.pickup('REPAIR CELL', p.repairs < 3 ? '+1 repair charge' : 'armour patched', '#7dff9a'); return; }
    const part = l.part!, cur = p.parts[part.slot];
    this.found++;
    const col = GRADE_COL[part.grade];
    if (this.prof) {
      // 0.15.0: parts worth keeping go to the hangar for good; a better one is fitted at once as well
      const pr = this.prof, better = !cur || part.power > cur.power;
      if (better || part.grade >= 1) {
        const before = pr.scrap, k = keep(pr, part); this.scrap += pr.scrap - before; pr.scrap = before;
        if (k) {
          if (better) { pr.fit[part.slot] = k.id; this.kit = kitFit(pr); for (const q of this.players) { q.parts[part.slot] = part; q.recalc(); applyKit(q.mech, this.kit); } }
          audio.play(part.grade >= 2 ? 'rare' : better ? 'pickup' : 'clank', better ? 1 : 0.6);
          this.ev.pickup(part.name.toUpperCase(), better ? `${part.slot} FITTED · KEPT IN THE HANGAR` : 'SENT TO THE HANGAR', col);
          this.ev.persist?.(); return;
        }
      }
      this.scrap += scrapValue(part);
      audio.play('clank', 0.6);
      this.ev.pickup(part.name.toUpperCase(), `stripped for ${scrapValue(part)} scrap (yours is better)`, '#9a9aa8');
      this.ev.persist?.(); return;
    }
    if (!cur || part.power > cur.power) {
      for (const q of this.players) { q.parts[part.slot] = part; q.recalc(); }
      audio.play(part.grade >= 2 ? 'rare' : 'pickup');
      this.ev.pickup(part.name.toUpperCase(), `${part.slot} FITTED${cur ? ' · replaces ' + cur.name : ''}`, ['#e8e4dc', '#7fb4ff', '#ffd84a', '#ff8a3a'][part.grade]);
    } else {
      this.scrap += 1 + part.grade * 3;
      audio.play('clank', 0.6);
      this.ev.pickup(part.name.toUpperCase(), `stripped for scrap (yours is better)`, '#9a9aa8');
    }
  }

  // ------------------------------------------------------------------ rounds, missiles, shells
  private updateBullets(dt: number) {
    const p = this.p, W = this.world, q2 = this.p2;
    for (const b of this.bullets) {
      const ox = b.x, oz = b.z;
      b.x += b.vx * dt; b.z += b.vz * dt; b.life -= dt; if (b.vy) b.y += b.vy * dt;
      if (b.vy && b.mine && b.y < W.groundY(b.x, b.z) - 0.1) { b.life = 0; const bl = Math.hypot(b.vx, b.vz) || 1; this.fx.impact(b.x, W.groundY(b.x, b.z) + 0.2, b.z, b.vx / bl, b.vz / bl); if (b.splash) this.burst(b); continue; } // 0.24.0: shots aimed low hit the ground
      if (W.solid(b.x, b.y, b.z)) { b.life = 0; if (b.splash) this.burst(b); this.imm.hit(b.x, b.z, b.mine ? b.dmg : b.dmg * 0.5); const bl = Math.hypot(b.vx, b.vz) || 1; this.fx.impact(b.x, b.y, b.z, b.vx / bl, b.vz / bl); if (Math.random() < 0.3) audio.from(b.x, b.y, b.z).play('rico', 0.8, 0.8 + Math.random() * 0.5); continue; } // 0.18.0: rounds whine off the rock
      if (b.life <= 0 && b.splash) this.burst(b);
      else if (b.life <= 0 && b.mine && Math.random() < 0.5) { const bl = Math.hypot(b.vx, b.vz) || 1; this.fx.impact(b.x, 0.3, b.z, b.vx / bl, b.vz / bl); audio.from(b.x, 0.3, b.z).play('puff', 0.7, 0.8 + Math.random() * 0.4); }
      if (b.mine) {
        for (const e of this.foes) {
          if (e.dead || Math.abs(e.z - b.z) > 6) continue;
          if (segDist(ox, oz, b.x, b.z, e.x, e.z) < e.radius + (e.kind === 'drone' ? 0.4 : 0.2) && this.vHit(b, e)) { this.damage(e, b.dmg); if (b.splash) this.burst(b, e); if (b.fx === 'swift') { const bl = Math.hypot(b.vx, b.vz) || 1; this.fx.needleHit(b.x, b.y, b.z, b.vx / bl, b.vz / bl); } else this.fx.hitStars(b.x, b.y, b.z, 2); if (e.shield <= 0) { const bl = Math.hypot(b.vx, b.vz) || 1; this.fx.spray(b.x, b.y, b.z, -b.vx / bl, -b.vz / bl, 2 + (Math.random() < 0.5 ? 1 : 0), 0xffd080, 1.1); } audio.from(b.x, b.y, b.z).play('hit', 0.5); if (e.shield <= 0 && e.kind !== 'drone') audio.from(b.x, b.y, b.z).play('armour', 0.8, 0.85 + Math.random() * 0.35); b.life = 0; break; }
        }
      } else if (!p.dead && !b.whiz && segDist(ox, oz, b.x, b.z, p.x, p.z) < 4.5 && segDist(ox, oz, b.x, b.z, p.x, p.z) >= 1.25) { b.whiz = true; audio.from(b.x, b.y, b.z).play('whizz', 0.9, 0.85 + Math.random() * 0.3); if (this.level.hitWalker(ox, oz, b)) b.life = 0; // 0.18.0: a near miss cracks past the cockpit
      } else if (!p.dead && segDist(ox, oz, b.x, b.z, p.x, p.z) < 1.25) { this.hurtPlayer(b.dmg, b.x - b.vx, b.z - b.vz); this.fx.hitStars(b.x, b.y, b.z, 2); b.life = 0; }
      else if (q2 && !q2.dead && segDist(ox, oz, b.x, b.z, q2.x, q2.z) < 1.25) { this.hurtPlayer(b.dmg, b.x - b.vx, b.z - b.vz, q2); this.fx.hitStars(b.x, b.y, b.z, 2); b.life = 0; }
      else if (this.level.hitWalker(ox, oz, b)) b.life = 0;
      // tracer: a glowing streak along the flight
      const a = Math.atan2(b.vx, b.vz);
      if (b.fx === 'bastion') {
        // 0.21.2: a fat glowing shell: red-orange body, yellow-hot nose, embers shed behind
        this.fx.streaks.add(b.x - Math.sin(a) * b.len * 0.5, b.y, b.z - Math.cos(a) * b.len * 0.5, b.w * 1.1, b.len, a, 0xff5a18, 3.0);
        this.fx.streaks.add(b.x - Math.sin(a) * b.len * 0.2, b.y + 0.02, b.z - Math.cos(a) * b.len * 0.2, b.w * 0.55, b.len * 0.45, a, 0xffe090, 3.6);
        this.fx.streaks.add(b.x, b.y, b.z, b.w * 3.4, b.w * 3.4, 0, 0xff8a30, 1.8);
        if (Math.random() < 0.7) this.fx.shellTrail(b.x, b.y, b.z, Math.sin(a), Math.cos(a));
      } else if (b.fx === 'swift') {
        // 0.21.2: a thin cyan needle with a white core and a diamond head
        this.fx.streaks.add(b.x - Math.sin(a) * b.len * 0.5, b.y, b.z - Math.cos(a) * b.len * 0.5, b.w * 0.8, b.len * 1.25, a, 0x40e8d0, 3.2);
        this.fx.streaks.add(b.x - Math.sin(a) * b.len * 0.4, b.y + 0.02, b.z - Math.cos(a) * b.len * 0.4, b.w * 0.25, b.len, a, 0xeafffc, 3.4);
        this.fx.streaks.add(b.x, b.y, b.z, b.w * 1.6, b.w * 1.6, Math.PI / 4, 0x9ffff0, 2.4);
      } else {
        this.fx.streaks.add(b.x - Math.sin(a) * b.len * 0.5, b.y, b.z - Math.cos(a) * b.len * 0.5, b.w, b.len, a, b.col, 3.2);
        if (b.mine) this.fx.streaks.add(b.x - Math.sin(a) * b.len * 0.35, b.y + 0.02, b.z - Math.cos(a) * b.len * 0.35, b.w * 0.3, b.len * 0.7, a, 0xfff0c8, 3.4); // 0.18: white-gold core
        this.fx.streaks.add(b.x, b.y, b.z, b.w * 2.6, b.w * 2.6, 0, b.col, 1.6);
      }
    }
    this.bullets = this.bullets.filter(b => b.life > 0);
  }
  private updateMissiles(dt: number) {
    const p = this.p, W = this.world;
    for (const m of this.missiles) {
      m.life -= dt; m.arm -= dt;
      m.speed = Math.min(m.big ? 40 : (m.mine ? 40 : 30), m.speed + dt * 50);
      // steer: climb out, then curve in on the target
      let tx: number, ty: number, tz: number;
      const tg = m.mine ? (m.target && !m.target.dead ? m.target : null) : null;
      if (m.big) { tx = m.x; ty = m.y + 10; tz = m.z - 10; }
      else if (m.mine) { if (tg) { tx = tg.x; ty = (tg.alt ?? 0) + (tg.kind === 'drone' ? 2.2 : 1.6); tz = tg.z; } else { tx = m.x + m.vx; ty = 1.6; tz = m.z + m.vz; } }
      else { const tp = this.nearestPlayer(m.x, m.z); tx = tp.x; ty = 1.6; tz = tp.z; }
      const dx = tx - m.x, dy = ty - m.y, dz = tz - m.z, dl = Math.hypot(dx, dy, dz) || 1;
      let arrived = false;
      if (m.g && m.target && m.target.dead) { // its target died: pick the nearest foe and bend onto it, else fly on
        const nt = this.foeNear(m.x, m.y, m.z, 40);
        if (nt) { m.target = nt; this.planGuided(m, null, 0, 1, true); } else { m.g = undefined; m.target = null; m.arm = 0; m.life = Math.min(m.life, 1.2); }
      }
      if (m.g && dt > 0) {
        // 0.25.0 guided arc: eased so it leaves the pod slowly and whips in fast at the end
        const g = m.g; g.t += dt;
        const u0 = Math.min(1, g.t / g.T), u = 0.35 * u0 + 0.65 * u0 * u0, w = 1 - u;
        const tg2 = m.target && !m.target.dead ? m.target : null;
        const X3 = tg2 ? tg2.x : g.px!, Y3 = tg2 ? this.aimHeight(tg2) : g.py!, Z3 = tg2 ? tg2.z : g.pz!;
        const ex = X3 + g.rx * g.A * 0.45, ey = Y3 + 1.5 + g.A * 0.12 * Math.max(0, g.ry), ez = Z3 + g.rz * g.A * 0.45;
        let nx = w * w * w * g.x0 + 3 * w * w * u * g.cx + 3 * w * u * u * ex + u * u * u * X3;
        let ny = w * w * w * g.y0 + 3 * w * w * u * g.cy + 3 * w * u * u * ey + u * u * u * Y3;
        let nz = w * w * w * g.z0 + 3 * w * w * u * g.cz + 3 * w * u * u * ez + u * u * u * Z3;
        if (m.kind === 'swarm') { m.wob = (m.wob ?? 0) + dt * 14; const a = Math.sin(Math.PI * u0) * 0.8; nx += Math.cos(m.wob) * a * g.rz; nz -= Math.cos(m.wob) * a * g.rx; ny += Math.sin(m.wob) * a; }
        ny = Math.max(0.4, ny);
        m.vx = (nx - m.x) / dt; m.vy = (ny - m.y) / dt; m.vz = (nz - m.z) / dt;
        arrived = u0 >= 1;
      } else if (m.arm <= 0) {
        const cur = new THREE.Vector3(m.vx, m.vy, m.vz).normalize(), want = new THREE.Vector3(dx / dl, dy / dl, dz / dl);
        const ang = cur.angleTo(want), step = Math.min(1, (m.turn * dt) / Math.max(ang, 1e-4));
        cur.lerp(want, step).normalize();
        m.vx = cur.x * m.speed; m.vy = cur.y * m.speed; m.vz = cur.z * m.speed;
      } else { m.vy -= (m.kind === 'rocket' ? 1.2 : 6) * dt; }
      if (m.kind === 'swarm' && m.arm <= 0 && !m.g) { m.wob = (m.wob ?? 0) + dt * 16; const w = Math.sin(m.wob) * 9, sp = Math.hypot(m.vx, m.vz) || 1; m.vx += (-m.vz / sp) * w * dt * 6; m.vz += (m.vx / sp) * w * dt * 6; m.vy += Math.cos(m.wob) * 6 * dt; } // corkscrew
      m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
      m.trailT -= dt;
      while (m.trailT <= 0) { m.trailT += 0.016; const k = m.trailT / 0.016, tx2 = m.x - m.vx * 0.016 * k, ty2 = m.y - m.vy * 0.016 * k, tz2 = m.z - m.vz * 0.016 * k; if (m.kind === 'rocket') this.fx.rocketTrail(tx2, ty2, tz2); else if (m.kind === 'swarm') this.fx.swarmTrail(tx2, ty2, tz2); else this.fx.trail(tx2, ty2, tz2, m.big, m, m.style ?? 0); }
      // guided missiles fly their arc over rock (they never clip the canyon wall by accident); free ones still hit the ground
      let boom = m.life <= 0 || arrived || (!m.g && ((m.y < 3 && W.solid(m.x, m.y, m.z)) || m.y < 0.2));
      if (!m.big) {
        if (m.mine) { for (const e of this.foes) { if (e.dead || e.kind === 'crate' && !tg) continue; if (Math.hypot(e.x - m.x, e.z - m.z) < e.radius + 0.6 && Math.abs(m.y - this.aimHeight(e)) < (e.kind === 'boss' ? 4.5 : 2.4) && (!m.g || e === m.target || m.g.t > m.g.T * 0.5)) { boom = true; break; } } }
        else if (m.y < 4 && this.players.some(q => !q.dead && Math.hypot(q.x - m.x, q.z - m.z) < 1.6)) boom = true;
      }
      if (boom) {
        m.life = 0;
        if (m.big) continue;
        const R = m.kind === 'rocket' ? 3.4 : m.kind === 'swarm' ? 2.0 : 2.8;
        if (m.kind === 'rocket') { this.fx.explode(m.x, Math.max(0.5, m.y), m.z, 0.75, false); this.fx.flak(m.x, Math.max(0.5, m.y), m.z, 2.2); audio.from(m.x, m.y, m.z).play('boom', 0.5, 1.3); }
        else if (m.kind === 'swarm') { this.fx.swarmPop(m.x, Math.max(0.5, m.y), m.z); audio.from(m.x, m.y, m.z).play('pop', 0.5, 1.5); }
        else { this.fx.explode(m.x, Math.max(0.5, m.y), m.z, 0.55, false); if (m.style === 1) this.fx.flashLight(m.x, m.y + 0.5, m.z, 0xff5a30, 6, 0.12); audio.from(m.x, m.y, m.z).play('pop', 0.7); }
        this.imm.blast(m.x, m.z, R - 0.3, m.dmg);
        if (m.mine) { for (const e of this.foes) { if (e.dead) continue; const d = Math.hypot(e.x - m.x, e.z - m.z); if (d < R + e.radius) { this.damage(e, m.dmg * (d < e.radius + 0.8 ? 1 : 0.5), false, true); this.fx.hitStars(e.x, 2, e.z, 3); } } }
        else for (const q of this.players) if (Math.hypot(q.x - m.x, q.z - m.z) < 3) this.hurtPlayer(m.dmg, m.x - m.vx, m.z - m.vz, q);
        this.shake = Math.max(this.shake, 0.15);
      }
    }
    this.missiles = this.missiles.filter(m => m.life > 0);
  }
  private updateShells(dt: number) {
    const p = this.p;
    for (const s of this.shells) {
      s.t += dt;
      const k = s.t / s.max;
      // the landing mark: a red ring that tightens, a glow at its heart
      const sc = s.mine ? 0x60c8ff : 0xff3020;
      this.fx.marks.add(s.x, 0.09, s.z, s.r * 2 * (1.4 - k * 0.4), s.r * 2 * (1.4 - k * 0.4), this.t, sc, 0.6 + k * 0.4);
      if (Math.random() < 0.5) this.fx.glow.emit(s.x, 0.2, s.z, 0, 0, 0, 0.1, 2 + k * 2, 1, sc, s.mine ? 0x2060ff : 0xff1000, 0.5 + k * 0.4);
      if (s.mine && s.max - s.t < 0.45) this.fx.incoming(s.x, 2 + (s.max - s.t) * 60, s.z);
      if (s.t >= s.max) {
        this.imm.blast(s.x, s.z, s.r, s.dmg); if (s.mine) this.fx.column(s.x, s.z); else this.fx.explode(s.x, 0.6, s.z, 1.2); this.world.scorch.add(s.x, s.z, 6, this.r() * 6); audio.from(s.x, 0.6, s.z).play('boom', 0.8);
        if (s.mine) { for (const e of this.foes) if (!e.dead && e.kind !== 'crate' && Math.hypot(e.x - s.x, e.z - s.z) < s.r + e.radius) this.damage(e, e.kind === 'boss' ? s.dmg * 0.4 : s.dmg, false, true); }
        else {
          for (const q of this.players) if (Math.hypot(q.x - s.x, q.z - s.z) < s.r) this.hurtPlayer(s.dmg, s.x, s.z, q);
          for (const e of this.foes) if (!e.dead && e.kind !== 'crawler' && e.kind !== 'boss' && Math.hypot(e.x - s.x, e.z - s.z) < s.r) this.damage(e, s.dmg * 0.5);
        }
        this.shake = Math.max(this.shake, 0.45);
      }
    }
    this.shells = this.shells.filter(s => s.t < s.max);
  }

  /** 0.18: a boost trench: a dark furrow with pale sand ridges thrown up either side (k = 1 straight, more on turns and skids). */
  private trench(x0: number, z0: number, x1: number, z1: number, k: number) {
    const W = this.world, dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, o = 0.2 * k;
    W.marks.add(x0, z0, x1, z1, 0.3 * k, 0.42, 0.05);
    for (const s of [-1, 1]) W.marks.add(x0 + nx * o * s, z0 + nz * o * s, x1 + nx * o * s, z1 + nz * o * s, 0.08 * k, 0.16, 0.5);
  }
  // ------------------------------------------------------------------ the zone's places
  private updateWorld(dt: number) {
    const p = this.p, W = this.world;
    let nf: { x: number; y: number; z: number; s: number } | null = null, nd = 40;
    for (const f of W.fires) if (Math.abs(f.z - p.z) < 60) { this.fx.burn(f.x, f.y, f.z, f.s); const d = Math.hypot(f.x - p.x, f.z - p.z); if (d < nd) { nd = d; nf = f; } }
    for (const f of W.flares) { const d = Math.hypot(f.x - p.x, f.z - p.z); if (d < nd) { nd = d; nf = { x: f.x, y: -1.2, z: f.z, s: 0.3 }; } }
    for (const f of this.wrecksLit) { const d = Math.hypot(f.x - p.x, f.z - p.z) * 0.8; if (d < nd) { nd = d; nf = f; } } // 0.18: a burning wreck lights the canyon round it
    this.wrecksLit.length = 0;
    for (let i = 0; i < W.flareSprites.length; i++) { const sp = W.flareSprites[i]; if (Math.abs(sp.position.z - p.z) > 60) continue; sp.scale.setScalar(1.1 + Math.sin(this.t * 23 + i * 7) * 0.2 + Math.random() * 0.25); if (Math.random() < 0.06) this.fx.smoke.emit(sp.position.x, 0.6, sp.position.z, 0.6, 1.2, 0, 2.5, 0.4, 1.6, 0xff9a80, 0x5a4a50, 0.35, 0.3, 0.1); }
    if (!this.fireLight) { this.fireLight = new THREE.PointLight(0xff7a30, 0, 16, 1.4); this.scene.add(this.fireLight); }
    if (nf) { this.fireLight.color.setHex(nf.y < 0 ? 0xff3a20 : 0xff7a30); this.fireLight.position.set(nf.x, Math.max(0.8, nf.y + 1.6), nf.z); this.fireLight.intensity = (5 + Math.sin(this.t * 17) * 1.2 + Math.sin(this.t * 7.3) * 1.5 + (Math.random() - 0.5) * 2.2) * Math.min(1.6, nf.s + 0.4); } else this.fireLight.intensity = 0;
    this.updateSetPieces(dt);
    this.updateAir(dt);
    // relay beacon
    const dw = Math.hypot(p.x - W.waypoint.x, p.z - W.waypoint.z);
    (W.beaconLight.material as THREE.MeshBasicMaterial).opacity = this.checkpoint ? 0.6 + Math.sin(this.t * 4) * 0.4 : 0.3;
    (W.wpRing.material as THREE.MeshBasicMaterial).opacity = this.checkpoint ? 0.15 : 0.3 + Math.sin(this.t * 3) * 0.15;
    if (!this.checkpoint && dw < 13 && !p.dead) this.level.startUplink();
    if (!this.checkpoint && !this.level.uplinkOn && W.progress(p.x, p.z) > 0.53 && !p.dead) {
      this.checkpoint = true; audio.play('chime'); this.ev.banner('RELAY BEACON LINKED', 'CHECKPOINT');
    }
    // extraction
    const de = Math.hypot(p.x - W.exit.x, p.z - W.exit.z);
    (W.exitBeam.material as THREE.MeshBasicMaterial).opacity = this.bossDead ? 0.22 + Math.sin(this.t * 3) * 0.08 : 0;
    (W.exitRing.material as THREE.MeshBasicMaterial).opacity = this.bossDead ? 0.6 + Math.sin(this.t * 5) * 0.3 : 0.15;
    if (this.bossDead && !this.cleared && de < 4.4 && !p.dead) { this.cleared = true; audio.play('chime'); this.ev.clear(); }
    // story beats along the route
    const prog = W.progress(p.x, p.z);
    if (prog > 0.03 && !this.flags.has('r1')) { this.flags.add('r1'); this.ev.radio('okafor', ['Contacts ahead. Directorate line frames and drones.', 'Lock on and they are yours: rifle, missiles, and the saber up close.']); }
    if (prog > 0.62 && !this.flags.has('r2')) { this.flags.add('r2'); const [a, b] = ST.txt.r2; this.ev.radio(a[0], [a[1]]); setTimeout(() => this.ev.radio(b[0], [b[1]], { join: true }), 3500); }
    if (prog > 0.84 && !this.bossSeen && !this.flags.has('r3')) { this.flags.add('r3'); this.ev.radio('okafor', [ST.txt.r3]); }
    this.status = this.level.status() || (this.bossDead ? (this.cleared ? '' : 'REACH THE EXTRACTION BEACON') : this.bossSeen ? `DESTROY '${ST.boss.short}'` : !this.outpostOpen && this.flags.has('outpost') ? 'DESTROY THE BARRIER GENERATORS' : this.checkpoint ? (this.outpostOpen ? 'FIND THE ENEMY COMMANDER' : ST.txt.push) : ST.txt.relay);
  }
  debris: { o: THREE.Object3D; vx: number; vy: number; vz: number; sx: number; sz: number; t: number }[] = [];
  /** A frame loses its head or an arm when it dies: the part flies off, lands, and keeps smoking. */
  private breakOff(e: Enemy) {
    const m = e.mech!; const parts = [m.head, this.r() < 0.5 ? m.armL : m.armR].filter(Boolean) as THREE.Object3D[];
    for (const part of parts) {
      if (this.r() < 0.35) continue;
      part.updateMatrixWorld(true); const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), ws = new THREE.Vector3(); part.matrixWorld.decompose(wp, wq, ws);
      part.parent?.remove(part); part.position.copy(wp); part.quaternion.copy(wq); part.scale.copy(ws); this.scene.add(part);
      const a = this.r() * 6.28, sp = 4 + this.r() * 5;
      this.debris.push({ o: part, vx: Math.sin(a) * sp, vy: 7 + this.r() * 5, vz: Math.cos(a) * sp, sx: (this.r() - 0.5) * 12, sz: (this.r() - 0.5) * 12, t: 0 });
    }
    while (this.debris.length > 24) { const d = this.debris.shift()!; this.scene.remove(d.o); }
  }
  private updateDebris(dt: number) {
    for (const d of this.debris) {
      if (d.t < 0) continue;
      d.t += dt; d.vy -= 22 * dt; d.o.position.x += d.vx * dt; d.o.position.y += d.vy * dt; d.o.position.z += d.vz * dt;
      d.o.rotation.x += d.sx * dt; d.o.rotation.z += d.sz * dt;
      if (Math.random() < 0.6) this.fx.smoke.emit(d.o.position.x, d.o.position.y, d.o.position.z, 0, 0.6, 0, 1.2, 0.5, 1.6, 0x3a3236, 0x201c22, 0.55, 0.4, 0.1);
      if (d.o.position.y < 0.35 && d.vy < 0) { d.o.position.y = 0.35; d.t = -1; this.fx.dust(d.o.position.x, d.o.position.z, 0, 0, 0.8); this.fx.sparks(d.o.position.x, 0.5, d.o.position.z, 4); this.world.fires.push({ x: d.o.position.x, y: 0.6, z: d.o.position.z, s: 0.45 }); if (this.world.fires.length > 90) this.world.fires.splice(40, 1); }
    }
  }
  mood = new THREE.Vector3(1, 1, 1); private fogMid = lin(new THREE.Color(), ST.fogMid); private fogEnd = lin(new THREE.Color(), ST.fogEnd);
  /** Floodlights, drifting dust, heat haze over fires, cloud time, and the grade and ash of each area. */
  private updateAir(dt: number) {
    const p = this.p, W = this.world;
    CLOUD_T.value = this.t;
    const og = W.outpostGate, near = Math.abs(p.z - og.z) < 70;
    W.floods.forEach((sl, i) => { sl.intensity = near ? 260 : 0; const a = this.t * 0.5 + i * 2.1; sl.target.position.set((og.x0 + og.x1) / 2 + Math.sin(a) * 16, 0, og.z + 18 + Math.cos(a * 0.7) * 12); });
    // wind dust streaming across the view (0.19: snow drift, mist, ash per operation; none on the moon)
    this.weather.update(dt, p.x, p.z, this.level?.storm ?? 0, this.t); WINDOW.t.value = this.t;
    if (ST.wind[0] && Math.random() < dt * (ST.weather === 'rain' ? 3 : 10)) { const x = p.x - 40 + Math.random() * 10, z = p.z + (Math.random() - 0.6) * 50; this.fx.smoke.emit(x, 0.4 + Math.random() * 1.5, z, 9 + Math.random() * 5, 0.2, (Math.random() - 0.5) * 1.5, 5 + Math.random() * 3, 2.5, 6, ST.wind[0], ST.wind[1], 0.09 + Math.random() * 0.06, 0.2, 0, (Math.random() - 0.5) * 0.4); }
    // heat haze rising over the nearest fires
    for (const f of W.fires) if (Math.abs(f.z - p.z) < 30 && Math.abs(f.x - p.x) < 40 && Math.random() < 0.15) this.fx.smoke.emit(f.x + (Math.random() - 0.5), f.y + 1.5, f.z, 0, 2.2, 0, 1.4, 0.8, 2.6, 0xfff0e0, 0x8a8a90, 0.06, 0.3, 0.05);
    // area moods: pale cool salt basin, rust canyon at the wreck field and outpost, ember Kiln
    const prog = W.progress(p.x, p.z), kiln = Math.max(0, Math.min(1, (prog - 0.84) / 0.05)), rust = Math.max(0, Math.min(1, (prog - 0.5) / 0.06)) * (1 - kiln);
    const dawn = this.imm?.dawn ?? 0, cov = this.imm?.cover ?? 0;
    const M = ST.tintMid, E = ST.tintEnd;
    const tx = 1 + rust * M[0] + kiln * E[0] + dawn * 0.04 - cov * 0.04, ty = 1 + rust * M[1] + kiln * E[1] - cov * 0.02, tz = 1 + rust * M[2] + kiln * E[2] - dawn * 0.05 + cov * 0.03;
    this.mood.x += (tx - this.mood.x) * Math.min(1, dt); this.mood.y += (ty - this.mood.y) * Math.min(1, dt); this.mood.z += (tz - this.mood.z) * Math.min(1, dt);
    { const fc = (this.scene.fog as THREE.Fog).color; lin(fc, ST.fog[0]); if (rust > 0) fc.lerp(this.fogMid, rust); if (kiln > 0) fc.lerp(this.fogEnd, kiln); }
    if (kiln > 0.2 && ST.endFx === 'steam' && Math.random() < dt * 14) { const x = p.x + (Math.random() - 0.5) * 50, z = p.z + (Math.random() - 0.5) * 36; if (W.distAt(x, z) < -2) this.fx.smoke.emit(x, 0.3, z, 0.6, 3 + Math.random() * 2, 0, 3.5, 1.5, 6, 0xe8f0ff, 0x8a98a8, 0.22, 0.3, 0.1); }
    if (kiln > 0.2 && ST.endFx === 'spores' && Math.random() < dt * 24) { const x = p.x + (Math.random() - 0.5) * 50, z = p.z + (Math.random() - 0.5) * 36; this.fx.glow.emit(x, 1 + Math.random() * 5, z, (Math.random() - 0.5) * 0.6, 0.3, (Math.random() - 0.5) * 0.6, 3, 0.3, 0.1, 0x9affc0, 0x30a060, 0.8); }
    if (kiln > 0.2 && ST.endFx === 'embers' && Math.random() < dt * 30) { const x = p.x + (Math.random() - 0.5) * 60, z = p.z + (Math.random() - 0.5) * 40; this.fx.stars.emit(x, 10 + Math.random() * 6, z, 1.5, -1.6, 0.3, 4, 0.12, 0.08, Math.random() < 0.3 ? 0xff8040 : 0x8a8480, 0x3a3436, 0.8, 2, -0.5, 1); }
  }
  outpostOpen = false; area = 0; fireLight: THREE.PointLight | null = null;
  private openOutpost() {
    if (this.outpostOpen) return; this.outpostOpen = true; this.level.outpostOpened();
    const g = this.world.outpostGate; g.closed = false;
    for (let x = g.x0; x <= g.x1; x += 4) this.fx.sparks(x, 2.5, g.z, 3, 0xff6040);
    this.fx.flashLight((g.x0 + g.x1) / 2, 3, g.z, 0xff5030, 12, 0.6); audio.play('zap'); audio.play('chime');
    this.ev.banner('BARRIER DOWN', ST.txt.barrier[0]);
    this.ev.radio('okafor', ST.txt.barrier[1]);
  }
  /** Gates fade in and out; the outpost brief, the Kiln lockdown, area names. */
  private updateSetPieces(dt: number) {
    const p = this.p, W = this.world;
    for (const g of W.gates) {
      g.fade += ((g.closed ? 1 : 0) - g.fade) * Math.min(1, dt * 4);
      g.mat.uniforms.uT.value = this.t; g.mat.uniforms.uA.value = g.fade;
      g.field.visible = g.fade > 0.02; (g.field.userData.line as THREE.Mesh).visible = g.fade > 0.02;
    }
    const og = W.outpostGate;
    if (!this.outpostOpen && p.z < og.z + 46 && !this.flags.has('outpost')) {
      this.flags.add('outpost'); this.ev.radio('okafor', ST.txt.outpost); audio.play('alarm', 0.5);
    }
    const ag = W.arenaGate;
    if (this.bossSeen && !this.bossDead && !ag.closed && p.z < ag.z - 4 && !p.dead) {
      ag.closed = true; this.ev.banner('LOCKDOWN', 'NO WAY BACK'); audio.play('alarm'); this.shake = Math.max(this.shake, 0.4);
      for (let x = ag.x0; x <= ag.x1; x += 4) this.fx.sparks(x, 0.5, ag.z, 2, 0xffa040);
    }
    if (this.bossDead && ag.closed) ag.closed = false;
    const prog = W.progress(p.x, p.z);
    while (this.area + 1 < AREAS.length && prog >= AREAS[this.area + 1][0]) { this.area++; this.ev.banner(AREAS[this.area][1], AREAS[this.area][2]); }
  }
  /** 0.21.0: the Bastion's cannon rounds burst: half damage to everything in the blast (the round's own target took the full hit). */
  private burst(b: Bullet, skip?: Enemy) {
    const r = b.splash ?? 0; if (!r) return;
    b.splash = 0;
    this.fx.explode(b.x, Math.max(0.6, b.y - 0.4), b.z, 0.45, false); this.fx.flak(b.x, Math.max(0.6, b.y - 0.4), b.z, r); this.fx.hitStars(b.x, b.y, b.z, 4); this.imm.blast(b.x, b.z, r * 0.8, b.dmg * 0.5);
    audio.from(b.x, b.y, b.z).play('pop', 0.6, 0.8);
    for (const e of this.foes) { if (e.dead || e === skip || e.kind === 'crate') continue; const d = Math.hypot(e.x - b.x, e.z - b.z); if (d < r + e.radius) this.damage(e, b.dmg * 0.5); }
  }
  /** 0.21.0: put the second frame in: a second pad's pilot, or the computer wingman. Parts and level are shared with P1's hangar. */
  addP2(cls: ClassDef, cpu: boolean) {
    if (this.p2) { this.scene.remove(this.p2.mech.root); this.p2 = null; }
    const p = this.p, q = new Player(cls);
    q.tag = cpu ? 'CPU' : 'P2'; q.cpu = cpu;
    q.level = p.level; q.xp = 0; q.parts = { ...p.parts }; q.recalc(); q.ap = q.maxAp; q.boost = q.boostCap; q.mag = q.magMax;
    q.x = p.x + 3.5; q.z = p.z + 2.5; q.yaw = q.aimYaw = p.yaw;
    if (this.kit) applyKit(q.mech, this.kit);
    this.scene.add(q.mech.root); this.p2 = q;
    return q;
  }
  /** Co-op upkeep: a tether so both frames stay on one screen, and rebooting a downed frame beside its partner. */
  private coop(dt: number) {
    const a = this.p, b = this.p2!, W = this.world;
    if (!a.dead && !b.dead) {
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), MAX = 34;
      if (b.cpu && d > 58) { // the wingman got stuck somewhere: it boosts back in beside P1
        b.x = a.x - Math.sin(a.yaw) * 4 + Math.cos(a.yaw) * 3; b.z = a.z - Math.cos(a.yaw) * 4 - Math.sin(a.yaw) * 3; W.collide(b, 1.3, b.y); b.vx = a.vx; b.vz = a.vz;
        this.fx.flashLight(b.x, 2, b.z, 0x70c0ff, 6, 0.3); for (let i = 0; i < 8; i++) this.fx.dust(b.x, b.z, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, 1);
      } else if (d > MAX) {
        const ux = dx / d, uz = dz / d, ex = d - MAX, ka = b.cpu ? 0 : 0.5, kb = 1 - ka;
        a.x += ux * ex * ka; a.z += uz * ex * ka; b.x -= ux * ex * kb; b.z -= uz * ex * kb;
        // take away the speed pulling them apart
        const va = a.vx * ux + a.vz * uz; if (va < 0 && ka) { a.vx -= ux * va; a.vz -= uz * va; }
        const vb = b.vx * ux + b.vz * uz; if (vb > 0) { b.vx -= ux * vb; b.vz -= uz * vb; }
        W.collide(a, 1.3, a.y); W.collide(b, 1.3, b.y);
      }
    }
    for (const p of this.players) {
      if (!p.dead || p.reviveT <= 0) continue;
      const mate = p === a ? b : a;
      if (mate.dead) continue;
      p.reviveT -= dt;
      if (p.reviveT <= 0) this.reboot(p, mate);
    }
  }
  private reboot(p: Player, mate: Player) {
    this.chat?.reboot(p);
    this.scene.remove(p.mech.root);
    p.mech = new Mech(p.cls.id, HERO); if (this.kit) applyKit(p.mech, this.kit); this.scene.add(p.mech.root); if (p === this.p) this.dropGhosts();
    let x = mate.x - Math.sin(mate.yaw) * 3.5, z = mate.z - Math.cos(mate.yaw) * 3.5;
    if (this.world.blocked(x, z, 1.5)) { x = mate.x; z = mate.z + 2; }
    p.x = x; p.z = z; p.y = this.world.groundY(x, z); p.vy = 0; p.air = false; p.vx = p.vz = 0; p.flipT = 0; p.dodgeT = 0; p.lungeT = 0; p.zipT = 0;
    p.dead = false; p.reviveT = 0; p.ap = p.maxAp * 0.6; p.boost = p.boostCap; p.overheat = 0; p.inv = 2.5; p.mag = p.magMax; p.lock = null; p.reloadT = 0;
    p.mech.root.position.set(p.x, p.y, p.z);
    this.ev.banner(`${p.tag} BACK ONLINE`, 'SYSTEMS REBOOTED · 60% ARMOUR');
    audio.play('chime', 0.7); audio.from(p.x, 2, p.z).play('dash', 0.8, 0.8);
    this.fx.flashLight(p.x, 4, p.z, 0x80e0ff, 10, 0.6);
    for (let i = 0; i < 14; i++) { const a2 = i / 14 * 6.28; this.fx.glow.emit(p.x, 1.2, p.z, Math.sin(a2) * 6, 1.5, Math.cos(a2) * 6, 0.4, 0.6, 0.2, 0xc0f0ff, 0x4090ff, 1, 3); }
  }
  /** Respawn at the relay beacon (or the landing zone) with a fresh frame. */
  respawn() {
    const p = this.p, W = this.world;
    this.scene.remove(p.mech.root);
    p.mech = new Mech(p.cls.id, HERO); if (this.kit) applyKit(p.mech, this.kit); this.scene.add(p.mech.root); this.dropGhosts();
    const at = this.checkpoint ? W.waypoint : W.start;
    p.x = at.x; p.z = at.z + 2; p.y = 0; p.vy = 0; p.air = false; p.flipT = 0; p.dodgeT = 0; p.mech.tilt = 0; p.vx = p.vz = 0; p.dead = false; p.ap = p.maxAp; p.repairs = 3; p.boost = p.boostCap; p.overheat = 0; p.inv = 2;
    p.mag = p.magMax; p.reserve = Math.max(p.reserve, 540); p.missiles = Math.max(p.missiles, 24); p.lock = null; p.lungeT = 0; p.reloadT = 0;
    if (this.p2) { const q = this.p2; this.scene.remove(q.mech.root); q.mech = new Mech(q.cls.id, HERO); if (this.kit) applyKit(q.mech, this.kit); this.scene.add(q.mech.root);
      q.x = p.x + 3.5; q.z = p.z + 2; q.y = 0; q.vy = 0; q.air = false; q.vx = q.vz = 0; q.flipT = 0; q.dodgeT = 0; q.lungeT = 0; q.zipT = 0; q.dead = false; q.reviveT = 0; q.ap = q.maxAp; q.repairs = 3; q.boost = q.boostCap; q.overheat = 0; q.inv = 2;
      q.mag = q.magMax; q.reserve = Math.max(q.reserve, 540); q.missiles = Math.max(q.missiles, 24); q.lock = null; q.reloadT = 0; }
    this.bullets = []; this.missiles = []; this.shells = []; this.arms.reset();
    for (const e of this.foes) if (!e.dead && !inert(e)) { e.aggro = false; e.hp = e.maxHp; e.lunge = 0; e.x = e.hx; e.z = e.hz; e.vx = e.vz = 0; }
    if (this.boss && !this.boss.dead) { this.bossSeen = false; this.boss.shield = 1200; this.boss.phase = 0; this.ev.boss(false); this.boss.hp = this.boss.maxHp; this.boss.x = this.boss.hx; this.boss.z = this.boss.hz; }
    W.arenaGate.closed = false; this.level.onRespawn();
    if (this.boss) this.boss.misOnly = false;
    this.fx.flashLight(p.x, 4, p.z, 0x80e0ff, 10, 0.8);
    for (let i = 0; i < 10; i++) this.fx.dust(p.x, p.z, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, 1.4);
  }
  nearestFoe(): [number, number] | null { const l = this.p.lock; if (!l) return null; const dx = l.x - this.p.x, dz = l.z - this.p.z, d = Math.hypot(dx, dz) || 1; return [dx / d, dz / d]; }
}

/** A painted night sky for the low shots of the opening: deep violet to navy, stars, a big pale moon. */
export function nightSky(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#070818'); gr.addColorStop(0.6, '#1a1838'); gr.addColorStop(1, '#3a2c4a');
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 380; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.6})`; const s = Math.random() < 0.08 ? 2 : 1; g.fillRect(Math.random() * 1024, Math.random() * 380, s, s); }
  const mx = 780, my = 120;
  const halo = g.createRadialGradient(mx, my, 30, mx, my, 160); halo.addColorStop(0, 'rgba(200,210,255,.35)'); halo.addColorStop(1, 'rgba(200,210,255,0)');
  g.fillStyle = halo; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = '#e8ecf6'; g.beginPath(); g.arc(mx, my, 52, 0, 7); g.fill();
  g.fillStyle = 'rgba(150,160,190,.5)'; for (const [x, y, r] of [[-14, -10, 12], [16, 8, 9], [-4, 20, 7], [20, -18, 6]]) { g.beginPath(); g.arc(mx + x, my + y, r, 0, 7); g.fill(); }
  // thin painted cloud bands
  for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(60,60,110,${0.25 + Math.random() * 0.2})`; g.beginPath(); g.ellipse(Math.random() * 1024, 150 + Math.random() * 200, 160 + Math.random() * 200, 8 + Math.random() * 10, 0, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function segDist(x0: number, z0: number, x1: number, z1: number, px: number, pz: number) {
  const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2)) : 0;
  return Math.hypot(x0 + dx * t - px, z0 + dz * t - pz);
}

/** Two thin arcs around a marked foe (veteran, ace, commander): reads as a lock-style marker, not a debug ring. */
function arcs(r0: number, r1: number) {
  const a = new THREE.RingGeometry(r0, r1, 20, 1, 0.35, 2.2), b = new THREE.RingGeometry(r0, r1, 20, 1, 0.35 + Math.PI, 2.2);
  return mergeGeometries([a, b])!;
}
