// 0.21.2: battle chatter. Mira (the Kestrel's pilot), Dex (the wingman) and Chief Okafor talk through the sortie:
// banter at the start, battle cries, damage calls, which way to go, and warnings for incoming enemies and hazards.
// Every line here is recorded (tools/voice); a line plays through the radio box only when it is quiet, except
// warnings, which cut to the front of the queue.
import type { Game, Enemy, Player, Who } from './game';

type L = [Who, string];
type Cat = keyof typeof LINES;
export const LINES = {
  startDuo: [
    [['dex', "Dex here, frame's warm. I've got your wing, Lieutenant."], ['mira', 'Stay close, Dex. We do this clean.']],
    [['dex', "Another night, another hot zone. You lead, I'll follow."], ['mira', 'Just keep up this time.'], ['dex', 'Ha! Yes, ma\'am.']],
    [['okafor', 'Halcyon to strike team. Two frames on the ground. Make it count.'], ['dex', 'Copy, Chief. Boots down and hungry.']],
    [['mira', 'Kestrel to Dex. Weapons free on my mark.'], ['dex', 'Locked and loaded. Just say the word.']],
    [['dex', 'You ever get used to the drop, Mira?'], ['mira', 'No. That\'s how you know you\'re still alive.']],
  ] as L[][],
  startSolo: [
    [['okafor', "You're on your own down there, Kestrel. Eyes open."], ['mira', 'Understood, Chief. Kestrel moving out.']],
    [['mira', 'Kestrel on the ground. Systems green.'], ['okafor', 'Good. The clock starts now.']],
  ] as L[][],
  contactAhead: [['mira', 'Contacts ahead!'], ['mira', 'Hostiles, dead ahead!'], ['dex', 'Bandits on the scope, up front!'], ['dex', 'Got movement ahead!'], ['okafor', 'Multiple contacts closing on your position!']] as L[],
  contactLeft: [['dex', 'Bogeys on the left!'], ['mira', 'Watch the left!'], ['okafor', 'Contacts, your left flank!']] as L[],
  contactRight: [['dex', 'Contacts on the right flank!'], ['mira', 'Right side, right side!'], ['okafor', 'Hostiles moving in on your right!']] as L[],
  contactBehind: [['dex', "They're behind us!"], ['mira', 'Check your six!'], ['okafor', 'Kestrel, they are coming up behind you!']] as L[],
  drones: [['dex', 'Drones inbound! Time to swat some flies!'], ['mira', 'Drones! Keep them off me!'], ['okafor', 'Drone swarm on radar.']] as L[],
  crawlers: [['okafor', 'Crawlers under the sand! Watch your footing!'], ['dex', "Something's moving under the ground!"]] as L[],
  elite: [['okafor', "Elite frame. Don't trade blows with it."], ['dex', "That one's an ace. Careful, Mira!"], ['mira', 'Heavy frame. This one is mine.']] as L[],
  sniper: [['okafor', 'Sniper laser! Break line of sight!'], ['mira', 'Sniper! Get behind cover!'], ['dex', 'Red laser! Sniper on the high ground!']] as L[],
  shielded: [['dex', "That one's shielded. Hit it hard!"], ['okafor', 'Shield on that frame. Saber cuts through it faster.']] as L[],
  shells: [['okafor', 'Incoming artillery! Get out of the red circles!'], ['dex', 'Shells inbound! Move, move!'], ['mira', 'Artillery! Scatter!']] as L[],
  missiles: [['mira', 'Missiles incoming!'], ['dex', 'Incoming missiles, break, break!'], ['okafor', 'Missile lock on you! Boost out of it!']] as L[],
  volatile: [['dex', 'Watch those fuel tanks. They go up big!'], ['okafor', 'Volatile tanks nearby. Use them, or stay clear.']] as L[],
  cryMira: [['mira', "Let's dance!"], ['mira', 'Here I come!'], ['mira', 'Eat this!'], ['mira', 'Not today!'], ['mira', "You're mine!"], ['mira', 'Get out of my sky!']] as L[],
  cryDex: [['dex', "Yeehaw! Light 'em up!"], ['dex', 'Bring it on!'], ['dex', 'Come get some!'], ['dex', 'Hammer down!'], ['dex', "Let's rock!"]] as L[],
  misMira: [['mira', 'Missiles away!'], ['mira', 'Fox three!']] as L[],
  misDex: [['dex', 'Rockets out!'], ['dex', 'Fire in the hole!']] as L[],
  sabMira: [['mira', 'Saber, now!'], ['mira', 'Too close, pal!']] as L[],
  sabDex: [['dex', "Up close and personal!"], ['dex', 'Hope you like the axe!']] as L[],
  killMira: [['mira', 'Target down.'], ['mira', 'Got him!'], ['mira', 'One less.'], ['dex', 'Good kill, Lieutenant!'], ['dex', 'Nice shooting, Mira!'], ['okafor', 'Good kill, Kestrel.']] as L[],
  killDex: [['dex', 'Splash one!'], ['dex', 'Scratch one!'], ['dex', "He's down!"], ['mira', 'Nice work, Dex.'], ['dex', "Now THAT'S how it's done!"]] as L[],
  clear: [['okafor', "Area's clear. Keep moving."], ['mira', 'Sector clear. Moving up.'], ['dex', 'All quiet... for now.']] as L[],
  hurtMira: [['mira', "I'm hit!"], ['mira', "Armor's taking a beating!"], ['mira', 'Agh! That one stung!']] as L[],
  lowMira: [['mira', 'Armor critical! I need repairs!'], ['okafor', 'Kestrel, your armor is critical. Use a repair!'], ['dex', 'Hang in there, Lieutenant! Patch up!']] as L[],
  hurtDex: [['dex', 'Taking fire!'], ['dex', "I'm hit, I'm hit!"], ['dex', "They're chewing up my armor!"]] as L[],
  lowDex: [['dex', "Dex here. I'm in bad shape!"], ['dex', "Armor's almost gone!"], ['mira', 'Dex, pull back! I\'ve got this!']] as L[],
  downDex: [['mira', "Dex is down! I'm covering him!"], ['okafor', 'Wingman down! Keep them off him until he reboots!']] as L[],
  downMira: [['dex', "Mira's down! I've got you, I've got you!"], ['okafor', 'Kestrel is down! Dex, hold the line!']] as L[],
  rebootDex: [['dex', 'Back online. Miss me?'], ['dex', "Systems up. Where were we?"]] as L[],
  rebootMira: [['mira', 'Systems back. Let\'s go!'], ['mira', "I'm up. Thanks, Dex."]] as L[],
  repair: [['mira', 'Patching up. Cover me.'], ['dex', 'Running repairs!']] as L[],
  navAhead: [['okafor', 'Objective is up ahead. Follow the marker.'], ['dex', "Marker's up ahead. Let's move."], ['okafor', "Keep moving, Kestrel. The objective won't come to you."]] as L[],
  navLeft: [['okafor', 'Your route bears left. Head that way.'], ['mira', 'Path goes left. Follow me.']] as L[],
  navRight: [['okafor', 'Your route bears right. Head that way.'], ['mira', 'Path goes right. With me, Dex.']] as L[],
  navBack: [['okafor', "You've gone past it, Kestrel. Turn around, the objective is behind you."]] as L[],
  boss: [['dex', "That's a big one. Okay. We can take her."], ['mira', "Let's bring her down, Dex."]] as L[],
  shieldDown: [['dex', "Shield's down! Hit it now!"], ['mira', 'Shield broken! Pour it on!']] as L[],
  noMissiles: [['mira', "I'm out of missiles!"], ['dex', 'Rack is empty!']] as L[],
  loot: [['dex', 'Ooh, spare parts. Grab that!'], ['okafor', 'Salvage on the ground. Pick it up, Kestrel.']] as L[],
};
/** Every line, for the recording script. */
export function allChatter(): L[] { const out: L[] = []; for (const v of Object.values(LINES)) for (const x of v as (L | L[])[]) { if (typeof x[0] === 'string') out.push(x as L); else for (const y of x as L[]) out.push(y); } return out; }

const GAP: Partial<Record<Cat, number>> = { contactAhead: 14, contactLeft: 14, contactRight: 14, contactBehind: 14, drones: 30, crawlers: 30, elite: 40, sniper: 25, shielded: 40, shells: 12, missiles: 14, volatile: 60, cryMira: 16, cryDex: 16, misMira: 20, misDex: 20, sabMira: 20, sabDex: 20, killMira: 9, killDex: 9, clear: 30, hurtMira: 10, lowMira: 18, hurtDex: 12, lowDex: 18, repair: 20, navAhead: 30, navLeft: 30, navRight: 30, navBack: 30, noMissiles: 30, loot: 45, shieldDown: 10 };
// 0.25.0: hazards may cut into a conversation; contact calls only play when the radio is free
const HAZARD = new Set<Cat>(['shells', 'missiles', 'sniper', 'lowMira', 'lowDex', 'downDex', 'downMira', 'boss', 'shieldDown']);
const CONTACT = new Set<Cat>(['contactAhead', 'contactLeft', 'contactRight', 'contactBehind', 'drones', 'crawlers', 'elite', 'shielded']);
const URGENT = new Set<Cat>(['contactAhead', 'contactLeft', 'contactRight', 'contactBehind', 'shells', 'missiles', 'sniper', 'lowMira', 'lowDex', 'downDex', 'downMira', 'boss', 'shieldDown']);

export class Chatter {
  private last: Partial<Record<Cat, number>> = {}; private lastAny = -99; private lastContact = -99; private navN = 0; private pick: Partial<Record<Cat, number>> = {};
  private t = 0; private stall = 0; private lastProg = 0; private fightT = 0; private quietT = 0; private seen = new Set<number>();
  constructor(private g: Game, private say: (who: Who, text: string, urgent: number) => boolean, private queue: (who: Who, text: string, first: boolean) => void) {}
  reset() { this.last = {}; this.lastAny = -99; this.lastContact = -99; this.navN = 0; this.t = 0; this.stall = 0; this.lastProg = 0; this.fightT = 0; this.quietT = 0; this.seen.clear(); }
  private duo() { return !!this.g.p2; }
  /** Says one line from a pool if its cooldown and the global gap allow; Dex's lines are skipped when flying solo. */
  line(cat: Cat, force = false): boolean {
    // 0.25.0: far fewer lines: small talk needs a long quiet spell, each kind of line its own longer cooldown
    const urgent = URGENT.has(cat), gap = urgent ? 4 : 14;
    if (!force && (this.t - this.lastAny < gap || this.t - (this.last[cat] ?? -99) < (GAP[cat] ?? 20) * (urgent ? 1.2 : 1.8))) return false;
    if (!force && CONTACT.has(cat) && this.t - this.lastContact < 22) return false; // one "contacts" call covers the next few packs
    let pool = (LINES[cat] as L[]).filter(l => this.duo() || l[0] !== 'dex');
    if (!this.duo()) pool = pool.filter(l => !/\bDex\b/.test(l[1]));
    if (!pool.length) return false;
    const i = ((this.pick[cat] ?? Math.floor(Math.random() * pool.length)) + 1 + Math.floor(Math.random() * Math.max(1, pool.length - 1))) % pool.length; this.pick[cat] = i;
    const [who, text] = pool[i];
    if (!this.say(who, text, HAZARD.has(cat) || force ? 2 : urgent ? 1 : 0)) return false;
    this.last[cat] = this.t; this.lastAny = this.t; if (CONTACT.has(cat)) this.lastContact = this.t; return true;
  }
  /** A two- or three-line exchange at the start of the sortie. */
  start() {
    const set = this.duo() ? LINES.startDuo : LINES.startSolo, ex = set[Math.floor(Math.random() * set.length)];
    ex.forEach(([w, t], i) => this.queue(w, t, i === 0)); // (queued as its own conversation, after the briefing and a quiet spell)
    this.lastAny = this.t;
  }
  // ---- hooks from the game
  alert(e: Enemy) {
    if (this.seen.has(e.pack) && e.pack >= 0) return; this.seen.add(e.pack);
    const p = this.g.p;
    if (e.kind === 'boss') { setTimeout(() => this.line('boss', true), 6500); return; }
    if (e.kind === 'drone' && Math.random() < 0.6 && this.line('drones')) return;
    if (e.kind === 'crawler' && this.line('crawlers')) return;
    if (e.rank >= 1 && e.kind === 'elite' && this.line('elite')) return;
    if (e.sniper && this.line('sniper')) return;
    if (e.shield > 0 && Math.random() < 0.5 && this.line('shielded')) return;
    // 0.23.0: ahead/left/right/behind as the view sees it (the top-down camera looks up -z; the chase camera turns)
    const dx = e.x - p.x, dz = e.z - p.z, vy = this.g.viewYaw, fx = Math.sin(vy), fz = Math.cos(vy);
    const al = dx * fx + dz * fz, sd = dx * -fz + dz * fx;
    const cat: Cat = al > Math.abs(sd) * 0.8 ? 'contactAhead' : -al > Math.abs(sd) ? 'contactBehind' : sd < 0 ? 'contactLeft' : 'contactRight';
    this.line(cat);
  }
  kill(byP2: boolean) { if (Math.random() < 0.22) this.line(byP2 ? 'killDex' : 'killMira'); }
  hurt(q: Player) { const k = q.ap / q.maxAp, me = q === this.g.p; if (k < 0.3) this.line(me ? 'lowMira' : 'lowDex'); else if (Math.random() < 0.15) this.line(me ? 'hurtMira' : 'hurtDex'); }
  down(q: Player) { this.line(q === this.g.p ? 'downMira' : 'downDex', true); }
  reboot(q: Player) { this.line(q === this.g.p ? 'rebootMira' : 'rebootDex', true); }
  shells() { this.line('shells'); }
  missiles() { this.line('missiles'); }
  volatile() { this.line('volatile'); }
  shieldDown() { this.line('shieldDown'); }
  fired(q: Player, what: 'gun' | 'mis' | 'sab') {
    const me = q === this.g.p; if (Math.random() > (what === 'gun' ? 0.01 : 0.18)) return;
    this.line(what === 'gun' ? (me ? 'cryMira' : 'cryDex') : what === 'mis' ? (me ? 'misMira' : 'misDex') : (me ? 'sabMira' : 'sabDex'));
  }
  repaired(q: Player) { if (Math.random() < 0.3) this.line('repair'); void q; }
  noMissiles() { this.line('noMissiles'); }
  loot() { if (Math.random() < 0.15) this.line('loot'); }
  update(dt: number) {
    this.t += dt; const g = this.g, p = g.p, W = g.world;
    if (p.dead) return;
    // fights: a battle cry soon after a fight starts, "clear" once it is over
    const near = g.foes.some(e => !e.dead && e.aggro && e.kind !== 'crate' && e.kind !== 'gen' && Math.hypot(e.x - p.x, e.z - p.z) < 40);
    if (near) { this.fightT += dt; this.quietT = 0; if (this.fightT > 1.5 && this.fightT < 1.5 + dt * 1.01 && this.t - this.lastAny > 20) this.line(Math.random() < 0.5 || !this.duo() ? 'cryMira' : 'cryDex'); }
    else { if (this.fightT > 6) { this.quietT += dt; if (this.quietT > 2.5) { this.line('clear'); this.fightT = 0; } } else this.fightT = 0; }
    // which way: if progress stalls for a while out of a fight, call the route
    const prog = W.progress(p.x, p.z);
    if (prog > this.lastProg + 0.004) { this.lastProg = prog; this.stall = 0; this.navN = 0; } else if (!near) this.stall += dt;
    // 0.25.0: the first route call after 24 s stalled, then they come further apart (no nagging)
    if (this.stall > 24 + this.navN * 20) {
      this.stall = 0; this.navN++;
      const obj = g.checkpoint ? W.exit : W.waypoint, ahead = W.routeAt(Math.min(1, prog + 0.03));
      const tx = g.checkpoint || Math.hypot(obj.x - p.x, obj.z - p.z) < 60 ? obj.x : ahead.x, tz = g.checkpoint || Math.hypot(obj.x - p.x, obj.z - p.z) < 60 ? obj.z : ahead.z;
      const dx = tx - p.x, dz = tz - p.z;
      this.line(dz > Math.abs(dx) * 1.2 ? 'navBack' : Math.abs(dx) > -dz * 0.9 ? (dx < 0 ? 'navLeft' : 'navRight') : 'navAhead');
    }
  }
}
