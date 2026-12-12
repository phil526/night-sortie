// Sound. 0.13.0: recorded effects and an OVA score made with Higgsfield (tools/audio/process.py) play first;
// the synth effects (the PALAX toolkit) and the step-sequencer score are the fallback and the CLASSIC sound set.
import { type Buf, SR, amp, decay, drive, fade, filt, fm, grains, mix, noise, norm, osc, pluck, rng, slide, clang, comb } from './palaxdsp';
import { CHIME_LEVEL, menuChime, menuTick } from './chimes';
import { RECS } from './recs';
import MUSIC_META from './music.json';
import { ST } from '../stages';

const done = (x: Buf, peak = 0.9) => fade(norm(filt(x, 'hp', 30), peak), 0.001, 0.02);

function makeSfx(): Record<string, Buf> {
  const r = rng(77);
  return {
    shot: done(mix([amp(filt(noise(0.09, r), 'bp', slide(3200, 900, 0.03), 1.2), decay(0.025)), 0.9], [amp(osc(0.08, slide(900, 160, 0.02), 'sq'), decay(0.018)), 0.35]), 0.55),
    shotBig: done(mix([amp(filt(noise(0.16, r), 'lp', slide(5000, 600, 0.05)), decay(0.05)), 1], [amp(osc(0.14, slide(300, 60, 0.04), 'saw'), decay(0.05)), 0.5]), 0.7),
    foeShot: done(amp(fm(0.16, slide(1400, 500, 0.08), 1.5, decay(0.05)), decay(0.06)), 0.35),
    foeRing: done(amp(fm(0.4, slide(300, 700, 0.15), 2.01, decay(0.15)), pluck(0.01, 0.15)), 0.45),
    hit: done(mix([amp(filt(noise(0.05, r), 'hp', 2500), decay(0.01)), 0.6], [amp(osc(0.05, 1800, 'tri'), decay(0.012)), 0.4]), 0.4),
    clank: done(comb(amp(clang(0.25, 520, [1, 2.7, 5.4], 0.05, r), decay(0.06)), 0.004, 0.4), 0.45),
    boom: done(drive(mix([amp(filt(noise(1.4, r, 'brown'), 'lp', slide(1800, 120, 0.3)), pluck(0.004, 0.35)), 1], [amp(osc(0.8, slide(110, 32, 0.25)), pluck(0.002, 0.3)), 0.8], [grains(1.2, 40, r, { from: 0.05, f0: 800, f1: 4000 }), 0.25]), 1.6), 0.95),
    pop: done(mix([amp(filt(noise(0.3, r), 'lp', slide(3000, 400, 0.08)), decay(0.07)), 1], [grains(0.3, 14, r, { f0: 1500, f1: 6000 }), 0.4]), 0.7),
    roll: done(amp(filt(noise(0.25, r, 'pink'), 'bp', slide(600, 2400, 0.15), 1.5), pluck(0.04, 0.08)), 0.4),
    hurt: done(drive(mix([amp(osc(0.25, slide(420, 120, 0.12), 'saw'), decay(0.08)), 0.7], [amp(filt(noise(0.2, r), 'lp', 1500), decay(0.05)), 0.6]), 2), 0.75),
    pulse: done(mix([amp(osc(0.9, slide(80, 900, 0.25), 'saw'), pluck(0.01, 0.25)), 0.4], [amp(filt(noise(0.9, r), 'bp', slide(400, 4000, 0.3), 2), pluck(0.02, 0.3)), 0.7], [amp(osc(0.9, 60), pluck(0.002, 0.2)), 0.6]), 0.85),
    surge: done(mix([amp(fm(1.8, slide(60, 220, 0.6), 3.01, slide(8, 1, 0.8)), pluck(0.05, 0.7)), 0.8], [amp(filt(noise(1.8, r), 'bp', slide(300, 6000, 0.8), 1.5), pluck(0.3, 0.6)), 0.6], [grains(1.8, 80, r, { f0: 2000, f1: 9000 }), 0.3]), 0.95),
    zap: done(amp(mix([osc(0.2, slide(2400, 300, 0.05), 'sq'), 0.4], [filt(noise(0.2, r), 'hp', 3000), 0.6]), decay(0.06)), 0.5),
    pickup: done(mix([amp(osc(0.3, 880, 'tri'), pluck(0.002, 0.08)), 0.6], [amp(osc(0.3, 1320, 'tri'), (t: number) => (t > 0.07 ? Math.exp(-(t - 0.07) / 0.1) : 0)), 0.6], [amp(osc(0.3, 1760, 'tri'), (t: number) => (t > 0.14 ? Math.exp(-(t - 0.14) / 0.1) : 0)), 0.5]), 0.6),
    door: done(mix([amp(filt(noise(0.9, r, 'brown'), 'lp', 500), pluck(0.05, 0.3)), 1], [amp(clang(0.9, 120, [1, 2.3, 4.1], 0.4, r), pluck(0.01, 0.3)), 0.4]), 0.7),
    alarm: done(amp(mix([osc(0.8, (t: number) => (Math.floor(t * 6) % 2 ? 660 : 880), 'sq'), 0.5]), (t: number) => Math.min(1, t * 30) * Math.max(0, 1 - t / 0.8)), 0.35),
    lift: done(mix([amp(osc(1.6, slide(60, 240, 0.8), 'saw'), pluck(0.3, 0.8)), 0.5], [amp(filt(noise(1.6, r, 'pink'), 'lp', slide(300, 2000, 0.8)), pluck(0.3, 0.8)), 0.6]), 0.7),
    bite: done(mix([amp(clang(0.15, 900, [1, 1.7, 3.1], 0.03, r), decay(0.04)), 0.7], [amp(filt(noise(0.1, r), 'bp', 2000), decay(0.02)), 0.6]), 0.55),
    charge: done(amp(osc(0.8, slide(200, 900, 0.5), 'saw'), (t: number) => Math.min(1, t * 3) * (t < 0.75 ? 1 : 0)), 0.35),
    spawn: done(amp(fm(0.5, slide(200, 1200, 0.3), 1.5, 2), pluck(0.2, 0.2)), 0.3),
    missile: done(mix([amp(filt(noise(0.7, r, 'pink'), 'bp', slide(900, 3000, 0.2), 1.2), pluck(0.02, 0.25)), 1], [amp(osc(0.5, slide(200, 90, 0.2), 'saw'), decay(0.12)), 0.3]), 0.55),
    saber: done(mix([amp(osc(0.4, slide(180, 520, 0.08), 'saw'), pluck(0.03, 0.12)), 0.6], [amp(filt(noise(0.4, r), 'bp', slide(2000, 600, 0.1), 2), pluck(0.02, 0.1)), 0.7], [amp(fm(0.4, 110, 2, 3), pluck(0.02, 0.15)), 0.4]), 0.7),
    slash: done(drive(mix([amp(filt(noise(0.3, r), 'hp', 1800), decay(0.05)), 0.8], [amp(osc(0.3, slide(900, 120, 0.05), 'saw'), decay(0.06)), 0.6], [amp(clang(0.3, 640, [1, 2.4, 4.7], 0.05, r), decay(0.06)), 0.5]), 1.5), 0.8),
    reload: done(mix([amp(clang(0.12, 1100, [1, 2.1, 3.3], 0.02, r), decay(0.02)), 0.8], [amp(clang(0.2, 700, [1, 1.9, 3.7], 0.03, r), (t: number) => (t > 0.1 ? Math.exp(-(t - 0.1) / 0.03) : 0)), 0.9]), 0.5),
    lock: done(mix([amp(osc(0.5, 1500, 'sq'), (t: number) => ((t < 0.05 || (t > 0.1 && t < 0.15)) ? 1 : 0)), 0.3], [amp(osc(0.5, 2200, 'sq'), (t: number) => (t > 0.24 && t < 0.46 ? 1 : 0)), 0.32]), 0.32),
    fizz: done(amp(filt(noise(0.22, r), 'bp', 3200, 0.8), (t: number) => Math.max(0, 1 - t / 0.22) * (0.6 + 0.4 * Math.sin(t * 900))), 0.3),
    dash: done(amp(filt(noise(0.35, r, 'pink'), 'bp', slide(500, 2600, 0.12), 1.4), pluck(0.01, 0.1)), 0.5),
    rare: done(mix([amp(osc(0.9, 988, 'tri'), pluck(0.002, 0.3)), 0.6], [amp(osc(0.9, 1480, 'tri'), (t: number) => (t > 0.1 ? Math.exp(-(t - 0.1) / 0.3) : 0)), 0.6], [amp(osc(0.9, 1976, 'sin' as any), (t: number) => (t > 0.2 ? Math.exp(-(t - 0.2) / 0.35) : 0)), 0.5]), 0.6),
    levelup: done(mix([amp(osc(1.2, 523, 'sq'), pluck(0.01, 0.2)), 0.3], [amp(osc(1.2, 659, 'sq'), (t: number) => (t > 0.1 ? Math.exp(-(t - 0.1) / 0.2) : 0)), 0.3], [amp(osc(1.2, 784, 'sq'), (t: number) => (t > 0.2 ? Math.exp(-(t - 0.2) / 0.25) : 0)), 0.3], [amp(osc(1.2, 1047, 'sq'), (t: number) => (t > 0.3 ? Math.exp(-(t - 0.3) / 0.4) : 0)), 0.35]), 0.6),
    thud: done(mix([amp(osc(0.5, slide(90, 30, 0.1)), pluck(0.003, 0.15)), 1], [amp(filt(noise(0.5, r, 'brown'), 'lp', 600), pluck(0.003, 0.15)), 0.8]), 0.9),
    // the opening: the catapult's rising whine and slam, the OVA title stab (a bright brass-like chord)
    catapult: done(drive(mix([amp(osc(1.6, slide(90, 1100, 1.3), 'saw'), (t: number) => Math.min(1, t * 3) * (t < 1.3 ? 1 : Math.exp(-(t - 1.3) / 0.08))), 0.45], [amp(filt(noise(1.6, r, 'pink'), 'bp', slide(300, 5000, 1.3), 1.2), (t: number) => Math.min(1, t * 2) * (t < 1.3 ? 1 : Math.exp(-(t - 1.3) / 0.1))), 0.6], [amp(filt(noise(1.6, r, 'brown'), 'lp', 900), (t: number) => (t > 1.3 ? Math.exp(-(t - 1.3) / 0.2) : 0)), 1.2]), 1.4), 0.8),
    sting: done(drive(mix([amp(osc(2.2, 220, 'saw'), pluck(0.004, 1.1)), 0.35], [amp(osc(2.2, 277.2, 'saw'), pluck(0.004, 1.0)), 0.3], [amp(osc(2.2, 329.6, 'saw'), pluck(0.004, 1.0)), 0.3], [amp(osc(2.2, 440, 'sq'), pluck(0.004, 0.8)), 0.18], [amp(osc(2.2, 110, 'tri'), pluck(0.004, 1.4)), 0.5], [amp(filt(noise(2.2, r), 'hp', 4000), pluck(0.002, 0.6)), 0.12]), 1.3), 0.7),
    boot: done(mix([amp(osc(0.6, slide(220, 880, 0.5), 'sq'), pluck(0.01, 0.4)), 0.18], [amp(osc(0.6, 60), pluck(0.01, 0.5)), 0.4]), 0.4),
    // 0.9.0: the zone's ambience one-shots
    creak: done(comb(amp(mix([clang(2.2, 95, [1, 1.47, 2.31, 3.9], 0.9, r), 0.8], [filt(noise(2.2, r, 'brown'), 'lp', 400), 0.4]), (t: number) => Math.min(1, t * 2.5) * Math.exp(-t / 0.9) * (0.7 + 0.3 * Math.sin(t * 23))), 0.012, 0.5), 0.5),
    pa: done(mix([amp(osc(1.6, 784, 'tri'), (t: number) => (t < 0.45 ? Math.exp(-t / 0.3) : 0)), 0.5], [amp(osc(1.6, 622, 'tri'), (t: number) => (t > 0.4 && t < 1 ? Math.exp(-(t - 0.4) / 0.35) : 0)), 0.5], [amp(filt(noise(1.6, r), 'bp', (t: number) => 700 + Math.sin(t * 37) * 300 + Math.sin(t * 11) * 200, 4), (t: number) => (t > 0.9 ? Math.min(1, (t - 0.9) * 8) * (0.5 + 0.5 * Math.sin(t * 19)) * Math.max(0, 1 - (t - 0.9) / 0.7) : 0)), 0.6]), 0.4),
    bubble: done(mix([amp(osc(0.35, slide(180, 50, 0.1)), pluck(0.005, 0.12)), 0.8], [amp(filt(noise(0.35, r, 'brown'), 'lp', 600), pluck(0.01, 0.15)), 0.6]), 0.5),
    flap: done(amp(filt(noise(0.9, r, 'pink'), 'bp', 1400, 1.2), (t: number) => Math.max(0, Math.sin(t * 60)) * Math.exp(-t / 0.35)), 0.4),
    thunder: done(drive(mix([amp(filt(noise(4, r, 'brown'), 'lp', slide(900, 90, 0.8)), (t: number) => Math.min(1, t * 6) * Math.exp(-t / 1.4) * (0.6 + 0.4 * Math.sin(t * 9))), 1], [amp(osc(4, slide(60, 30, 1.5)), pluck(0.1, 1.2)), 0.5]), 1.4), 0.85),
    crunch: done(amp(mix([filt(noise(0.18, r), 'hp', 2500), 0.8], [grains(0.18, 18, r, { f0: 1500, f1: 5000 }), 0.6]), decay(0.05)), 0.4),
    flyby: done(mix([amp(filt(noise(6, r, 'pink'), 'lp', (t: number) => 300 + 900 * Math.exp(-Math.pow((t - 2.6) / 1.2, 2))), (t: number) => Math.exp(-Math.pow((t - 2.6) / 1.6, 2))), 1], [amp(osc(6, (t: number) => 55 * (1.06 - 0.12 / (1 + Math.exp(-(t - 2.6) * 2))), 'saw'), (t: number) => Math.exp(-Math.pow((t - 2.6) / 1.5, 2))), 0.35]), 0.8),
    // 0.18.0: radio key-up squelch and key-down click, the spotted swell, the ace stinger
    squelch: done(mix([amp(filt(noise(0.16, r), 'bp', slide(2600, 1200, 0.1), 1.4), (t: number) => Math.min(1, t * 200) * Math.exp(-t / 0.05)), 0.9], [amp(osc(0.16, 1150, 'sq'), (t: number) => (t < 0.035 ? 1 : 0)), 0.25]), 0.5),
    rclick: done(mix([amp(osc(0.05, 1800, 'sq'), (t: number) => (t < 0.008 ? 1 : 0)), 0.5], [amp(filt(noise(0.05, r), 'hp', 3000), decay(0.008)), 0.6]), 0.4),
    swell: done(mix([amp(filt(noise(1.3, r, 'pink'), 'bp', slide(400, 5200, 1.1), 1.1), (t: number) => Math.pow(Math.min(1, t / 1.1), 2.2) * (t < 1.12 ? 1 : Math.exp(-(t - 1.12) / 0.05))), 0.8], [amp(osc(1.3, slide(110, 220, 1.1), 'saw'), (t: number) => Math.pow(Math.min(1, t / 1.1), 2) * (t < 1.12 ? 1 : Math.exp(-(t - 1.12) / 0.12))), 0.35], [amp(osc(1.3, slide(55, 55, 1)), (t: number) => (t > 1.1 ? Math.exp(-(t - 1.1) / 0.15) : 0)), 0.9]), 0.8),
    stingAce: done(drive(mix([amp(osc(1.6, 207.7, 'saw'), pluck(0.004, 0.7)), 0.35], [amp(osc(1.6, 293.7, 'saw'), pluck(0.004, 0.7)), 0.3], [amp(osc(1.6, 311.1, 'saw'), pluck(0.004, 0.7)), 0.28], [amp(osc(1.6, 103.8, 'sq'), pluck(0.004, 0.9)), 0.3], [amp(filt(noise(1.6, r), 'hp', 5000), pluck(0.002, 0.5)), 0.2]), 1.6), 0.8),
    // 0.18.0 mech weight and surface hits (synth; recorded takes can replace any of them later)
    servoLoop: (() => { const x = mix([amp(osc(2, (t: number) => 520 + 40 * Math.sin(t * 3.14 * 3), 'saw'), 0.5), 1], [amp(filt(noise(2, r), 'bp', 1900, 4), 1), 0.5], [amp(osc(2, (t: number) => 1040 + 80 * Math.sin(t * 3.14 * 3), 'sq'), 1), 0.12]); return norm(filt(filt(x, 'bp', 900, 0.9), 'hp', 200), 0.6); })(),
    sand: done(mix([amp(filt(noise(0.22, r, 'pink'), 'bp', 900, 0.7), pluck(0.01, 0.1)), 0.9], [grains(0.2, 22, r, { f0: 1800, f1: 5200 }), 0.45], [amp(osc(0.15, slide(70, 40, 0.08)), pluck(0.003, 0.08)), 0.5]), 0.55),
    land: done(mix([amp(clang(1.1, 140, [1, 1.53, 2.37, 3.6], 0.5, r), (t: number) => Math.min(1, t * 40) * Math.exp(-t / 0.35) * (0.7 + 0.3 * Math.sin(t * 31))), 0.6], [amp(filt(noise(1.1, r), 'hp', 3500), (t: number) => (t > 0.18 ? Math.min(1, (t - 0.18) * 20) * Math.exp(-(t - 0.18) / 0.32) : 0)), 0.45], [amp(osc(0.4, slide(80, 35, 0.15)), pluck(0.003, 0.2)), 0.8]), 0.7),
    heavyStep: done(mix([amp(osc(0.5, slide(65, 28, 0.15)), pluck(0.004, 0.22)), 1], [amp(filt(noise(0.5, r, 'brown'), 'lp', 420), pluck(0.004, 0.2)), 0.9], [amp(clang(0.4, 210, [1, 1.9, 3.1], 0.06, r), decay(0.05)), 0.25]), 0.85),
    armour: done(comb(amp(clang(0.3, 1250, [1, 2.76, 5.4, 8.9], 0.06, r), decay(0.05)), 0.003, 0.35), 0.4),
    rico: done(mix([amp(osc(0.35, slide(3800, 1400, 0.3), 'tri'), (t: number) => Math.min(1, t * 300) * Math.exp(-t / 0.12)), 0.6], [amp(filt(noise(0.06, r), 'hp', 4000), decay(0.01)), 0.6]), 0.4),
    puff: done(amp(filt(noise(0.25, r, 'pink'), 'lp', slide(2200, 500, 0.1)), pluck(0.004, 0.09)), 0.45),
    whizz: done(amp(filt(noise(0.35, r), 'bp', slide(4200, 1400, 0.3), 3), (t: number) => Math.pow(Math.sin(Math.min(1, t / 0.3) * Math.PI), 2)), 0.45),
    lowAp: done(mix([amp(osc(0.36, 1320, 'sq'), (t: number) => (t < 0.12 ? 1 : 0)), 0.5], [amp(osc(0.36, 990, 'sq'), (t: number) => (t > 0.18 && t < 0.3 ? 1 : 0)), 0.5]), 0.3),
    tick: menuTick(), chime: menuChime(),
  };
}

const VOL: Record<string, number> = { servoLoop: 0.12, sand: 0.2, land: 0.5, heavyStep: 0.55, armour: 0.16, rico: 0.2, puff: 0.18, whizz: 0.3, lowAp: 0.28, squelch: 0.24, rclick: 0.12, swell: 0.45, stingAce: 0.4, creak: 0.35, pa: 0.3, bubble: 0.25, flap: 0.3, thunder: 0.55, crunch: 0.18, flyby: 0.6, missile: 0.35, saber: 0.45, slash: 0.5, reload: 0.4, dash: 0.35, rare: 0.5, levelup: 0.45, thud: 0.6, shot: 0.22, shotBig: 0.3, foeShot: 0.22, foeRing: 0.3, hit: 0.2, clank: 0.25, boom: 0.7, pop: 0.45, roll: 0.3, hurt: 0.55, pulse: 0.6, surge: 0.75, zap: 0.35, pickup: 0.45, door: 0.4, alarm: 0.35, lift: 0.5, bite: 0.4, charge: 0.35, spawn: 0.18, tick: CHIME_LEVEL.tick, chime: CHIME_LEVEL.chime };

/** Levels of the recordings (all were peak-levelled to the same height, so these set the mix). Matched to the loudness of the synth sound each replaces (measured, not listened to). */
const REC_VOL: Record<string, number> = { shot: 0.18, missile: 0.22, boom: 0.64, pop: 0.25, slash: 0.6, hit: 0.1, reload: 0.2, dash: 0.22, thud: 0.48, step: 0.22, foeShot: 0.09, hurt: 0.37, crunch: 0.2, flyby: 0.44, catapult: 0.5, surge: 1.2, door: 0.34, boostOn: 0.2, railCharge: 0.31, rail: 0.54, bazooka: 0.35, harpoon: 0.3, reel: 0.22, bits: 0.1, shield: 0.15, collapse: 0.4, jetLoop: 0.14 };
/** 0.18.0: synth loops hold() may play when no recording replaces them. */
const SYNTH_HOLD = new Set(['servoLoop']);
/** 0.18.0: how much of each big sound the canyon walls throw back. */
const ECHO: Record<string, number> = { boom: 0.5, pop: 0.35, collapse: 0.45, bazooka: 0.4, rail: 0.4, shotBig: 0.35, missile: 0.25, foeShot: 0.2, thunder: 0.4, thud: 0.2 };
/** Most copies of one recording sounding at once (rifle fire, foe shots). */
const MAX_VOICES = 5;

export class Audio {
  ctx: AudioContext | null = null;
  private bufs: Record<string, AudioBuffer> = {};
  private sfxGain!: GainNode; private musGain!: GainNode;
  sfxVol = 0.8; musVol = 0.6;
  private last: Record<string, number> = {};
  private music: Music | null = null;
  private rec: Record<string, AudioBuffer> = {}; private live: Record<string, number> = {};
  private recMusic: RecMusic | null = null;
  /** RECORDED (Higgsfield) or CLASSIC (synth) sound set; OPTIONS > SOUND SET. */
  recorded = true;
  // 0.18.0 positional sound: the game sets `ear` (world point -> screen pan and distance from the frame); `from()` places the next play()
  ear: ((x: number, y: number, z: number) => { pan: number; dist: number }) | null = null;
  private pos: [number, number, number] | null = null;
  private echoIn!: GainNode; private musMix!: GainNode; private musLp!: BiquadFilterNode;
  /** The next play() happens at this world point: panned by where it is on screen, quieter and duller far away, with a canyon echo for big sounds. */
  from(x: number, y: number, z: number) { this.pos = [x, y, z]; return this; }

  /** Must run inside a user gesture the first time. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.sfxGain = this.ctx.createGain(); this.sfxGain.connect(this.ctx.destination);
      this.musGain = this.ctx.createGain();
      // 0.18.0: music goes through a mix gain (adaptive intensity) and a low-pass (muffled when paused)
      this.musMix = this.ctx.createGain(); this.musLp = this.ctx.createBiquadFilter(); this.musLp.type = 'lowpass'; this.musLp.frequency.value = 20000; this.musLp.Q.value = 0.5;
      this.musGain.connect(this.musMix); this.musMix.connect(this.musLp); this.musLp.connect(this.ctx.destination);
      // the canyon echo: two slapbacks off the walls, darker each time
      { const c = this.ctx; this.echoIn = c.createGain(); const d1 = c.createDelay(1), d2 = c.createDelay(1), lp = c.createBiquadFilter(), fb = c.createGain(), out = c.createGain();
        d1.delayTime.value = 0.29; d2.delayTime.value = 0.47; lp.type = 'lowpass'; lp.frequency.value = 1500; fb.gain.value = 0.3; out.gain.value = 0.55;
        this.echoIn.connect(lp); lp.connect(d1); lp.connect(d2); d1.connect(fb); fb.connect(lp); d1.connect(out); d2.connect(out); out.connect(this.sfxGain); }
      this.setVol(this.sfxVol, this.musVol);
      const raw = makeSfx();
      for (const [k, b] of Object.entries(raw)) { const ab = this.ctx.createBuffer(1, b.length, SR); ab.copyToChannel(b as Float32Array<ArrayBuffer>, 0); this.bufs[k] = ab; }
      this.music = new Music(this.ctx, this.musGain);
      this.recMusic = new RecMusic(this.ctx, this.musGain, (n) => { if (this.recorded) this.music?.play(n); });
      this.recMusic.fetchAll();
      // recorded effects: decoded in the background, each one replaces its synth version as it arrives
      const ctx = this.ctx;
      for (const [k, b64] of Object.entries(RECS)) {
        const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        try { const pr = ctx.decodeAudioData(u.buffer, (ab) => { this.rec[k] = ab; }, () => {}); if (pr && pr.catch) pr.catch(() => {}); } catch { /* old Safari */ }
      }
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }
  setVol(s: number, m: number) { this.sfxVol = s; this.musVol = m; if (this.ctx) { this.sfxGain.gain.value = s; this.musGain.gain.value = m * 0.5; } }
  play(name: string, vol = 1, rate = 1, pan = 0) {
    const at = this.pos; this.pos = null;
    if (!this.ctx) return;
    const rec = this.recorded ? this.rec[name] : undefined, buf = rec ?? this.bufs[name];
    if (!buf) return;
    const now = this.ctx.currentTime;
    if (this.last[name] && now - this.last[name] < 0.03) return; // no machine-gun stacking
    if (rec && (this.live[name] ?? 0) >= MAX_VOICES) return;
    this.last[name] = now;
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
    if (rec) { this.live[name] = (this.live[name] ?? 0) + 1; s.onended = () => { this.live[name]--; }; }
    const g = this.ctx.createGain(); g.gain.value = (rec ? REC_VOL[name] ?? 0.4 : VOL[name] ?? 0.4) * vol;
    let node: AudioNode = g, first: AudioNode = g, dist = 0;
    if (at && this.ear) { const e = this.ear(at[0], at[1], at[2]); pan = e.pan * 0.85; dist = e.dist; g.gain.value *= Math.max(0.06, Math.min(1, 1.15 - dist / 95)); }
    if (dist > 28) { const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(450, 9000 * Math.exp(-(dist - 28) / 22)); lp.connect(g); first = lp; } // far explosions arrive muffled
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); node = p; }
    s.connect(first); node.connect(this.sfxGain); s.start();
    if (at && ECHO[name] && this.echoIn) { const eg = this.ctx.createGain(); eg.gain.value = g.gain.value * ECHO[name] * (0.6 + Math.min(1, dist / 40)); node.connect(eg); eg.connect(this.echoIn); }
  }
  /** A held, looping recording (the jets while boosting): its level follows `level` (0 = silent). */
  private holds: Record<string, { g: GainNode; s: AudioBufferSourceNode; rate: number }> = {};
  hold(name: string, level: number, rate = 1) {
    if (!this.ctx) return;
    let h = this.holds[name];
    const rb = this.recorded ? this.rec[name] : undefined, synth = !rb && !!this.bufs[name] && SYNTH_HOLD.has(name), buf = rb ?? (synth ? this.bufs[name] : undefined);
    if (!h) {
      if (!buf || level <= 0) return;
      const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; const g = this.ctx.createGain(); g.gain.value = 0;
      s.connect(g); g.connect(this.sfxGain); s.start(); h = this.holds[name] = { g, s, rate: 1 };
    }
    const lv = buf ? level * (rb ? REC_VOL[name] ?? 0.4 : VOL[name] ?? 0.4) : 0;
    h.g.gain.setTargetAtTime(lv, this.ctx.currentTime, lv > h.g.gain.value ? 0.04 : 0.15);
    if (Math.abs(rate - h.rate) > 0.01) { h.rate = rate; h.s.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.1); }
  }
  /** Switch between the recorded and the classic (synth) sound set. */
  setRecorded(on: boolean) {
    if (on === this.recorded) return; this.recorded = on;
    for (const h of Object.values(this.holds)) h.g.gain.value = 0;
    const cur = this.songName === 'zone' ? this.areaSong : this.songName;
    if (on) { this.music?.play(null); this.recMusic?.play(cur); } else { this.recMusic?.play(null); this.music?.play(cur); }
  }
  private playSong(n: SongName | null, atBar = false) { if (this.recorded && this.recMusic) { this.music?.play(null); this.recMusic.play(n); } else this.music?.play(n, atBar); }
  /** 'zone' plays the current area's tune; area changes swap tunes on the next bar (crossfade when recorded). */
  private areaSong: SongName = 'zone'; private songName: SongName | null = null;
  song(name: SongName | null) { if (name !== 'zone' && name !== 'boss') this.mood('calm'); this.songName = name; this.playSong(name === 'zone' ? this.areaSong : name); }
  setArea(i: number) {
    const s = (['zone', 'ridge', 'wreck', 'outpost', 'kiln'] as SongName[])[Math.max(0, Math.min(4, i))];
    if (s === this.areaSong) return; this.areaSong = s;
    if (this.songName === 'zone') this.playSong(s, true);
    this.ambArea = i; this.ambLevels();
  }
  // ---- ambience: looping beds per area (wind, ridge whistle, generator hum, lava rumble) and one-shots
  private amb: Record<string, GainNode> = {}; private ambArea = 0; private ambOn = false; storm = 0;
  private ambStart() {
    const c = this.ctx!; const r = rng(91), L = (b: Buf) => { const ab = c.createBuffer(1, b.length, SR); ab.copyToChannel(b as Float32Array<ArrayBuffer>, 0); return ab; };
    const loopify = (x: Buf, xf: number) => { const n = Math.floor(xf * SR), o = x.slice(0, x.length - n); for (let i = 0; i < n; i++) { const k = i / n; o[i] = x[i] * k + x[x.length - n + i] * (1 - k); } return o; };
    const beds: Record<string, Buf> = {
      wind: loopify(norm(amp(filt(noise(8, r, 'pink'), 'bp', (t: number) => 380 + 140 * Math.sin(t * 0.785), 0.8), (t: number) => 0.6 + 0.4 * Math.sin(t * 0.785 * 2)), 0.8), 0.5),
      whistle: loopify(norm(amp(filt(noise(8, r), 'bp', (t: number) => 1500 + 300 * Math.sin(t * 1.57), 9), (t: number) => 0.4 + 0.6 * Math.pow(Math.sin(t * 0.785), 2)), 0.6), 0.5),
      hum: norm(mix([osc(2, 50), 0.6], [osc(2, 100), 0.35], [osc(2, 150, 'tri'), 0.2], [filt(noise(2, r), 'bp', 2400, 3), 0.05]), 0.5),
      rumble: loopify(norm(drive(filt(noise(6, r, 'brown'), 'lp', 130), 1.5), 0.8), 0.6),
      // 0.19: rain on leaves and water (the Green Dark)
      rain: loopify(norm(mix([filt(noise(6, r), 'hp', 1800), 0.7], [amp(filt(noise(6, r, 'pink'), 'bp', 600, 0.6), (t: number) => 0.6 + 0.4 * Math.sin(t * 1.05)), 0.5]), 0.7), 0.5),
    };
    for (const [k, b] of Object.entries(beds)) { const src = c.createBufferSource(); src.buffer = L(b); src.loop = true; const g = c.createGain(); g.gain.value = 0; src.connect(g); g.connect(this.sfxGain); src.start(); this.amb[k] = g; }
    this.ambOn = true; this.ambLevels();
  }
  ambience(on: boolean) { if (!this.ctx) return; if (on && !this.ambOn) this.ambStart(); this.ambPlaying = on; this.ambLevels(); }
  private ambPlaying = false;
  private ambLevels() {
    if (!this.ambOn || !this.ctx) return;
    const a = this.ambArea, on = this.ambPlaying ? 1 : 0, st = this.storm;
    const A = ST.amb, lv: Record<string, number> = { wind: ([0.5, 0.42, 0.35, 0.22, 0.12][a] + st * 0.6) * A.wind + (A.wind === 0 ? 0 : 0), whistle: (a === 1 ? 0.22 : 0) * A.whistle, hum: (a === 3 ? 0.3 : ST.walls === 'moon' ? 0.12 : ST.walls === 'colony' ? 0.08 : 0) * A.hum, rumble: (a === 4 ? 0.6 : 0) * A.rumble, rain: A.rain * (0.45 + st * 0.5) };
    for (const [k, g] of Object.entries(this.amb)) g.gain.setTargetAtTime((lv[k] ?? 0) * on * 0.35, this.ctx.currentTime, 0.8);
  }
  private ambT = 3;
  /** Random one-shots for the area (creaking wrecks, the outpost PA, lava pops). */
  ambTick(dt: number, storm: number) {
    if (!this.ambPlaying) return;
    if (Math.abs(storm - this.storm) > 0.05) { this.storm = storm; this.ambLevels(); }
    this.ambT -= dt; if (this.ambT > 0) return;
    const a = this.ambArea;
    if (a === 2) { this.play('creak', 0.6 + Math.random() * 0.4, 0.8 + Math.random() * 0.4, (Math.random() - 0.5) * 1.4); this.ambT = 3 + Math.random() * 5; }
    else if (a === 3) { this.play('pa', 0.8, 1, (Math.random() - 0.5) * 0.8); this.ambT = 16 + Math.random() * 10; }
    else if (a === 4) { this.play('bubble', 0.5 + Math.random() * 0.5, 0.7 + Math.random() * 0.6, (Math.random() - 0.5) * 1.6); this.ambT = 0.6 + Math.random() * 1.6; }
    else this.ambT = 4;
  }
  duck(on: boolean) { if (!this.ctx) return; const t = this.ctx.currentTime; this.musGain.gain.setTargetAtTime(on ? this.musVol * 0.32 : this.musVol * 0.5, t, 0.2); this.musLp.frequency.setTargetAtTime(on ? 520 : 20000, t, on ? 0.12 : 0.3); if (on && this.crackle) this.crackle.gain.setTargetAtTime(0, t, 0.05); } // 0.18.0: paused = muffled, as if heard through the cockpit wall
  // ---- 0.18.0 adaptive music: 'calm' (no one near), 'tense' (frames near that have not seen you: the score drops back and a heartbeat layer creeps in), 'fight'
  private moodNow = 'calm'; private tense: GainNode | null = null;
  mood(m: 'calm' | 'tense' | 'fight') {
    if (!this.ctx || m === this.moodNow) return; const prev = this.moodNow; this.moodNow = m;
    if (!this.tense) { const c = this.ctx, r = rng(31), n = 8, beat = (t: number) => { const ph = t % 1.0; return Math.exp(-ph / 0.08) + 0.6 * (ph > 0.24 ? Math.exp(-(ph - 0.24) / 0.08) : 0); };
      const b = norm(mix([amp(osc(n, 48), beat), 1], [amp(filt(noise(n, r, 'brown'), 'lp', 140), beat), 0.6], [amp(filt(noise(n, r), 'bp', (t: number) => 3200 + 600 * Math.sin(t * 0.785), 14), (t: number) => 0.5 + 0.5 * Math.sin(t * 0.785 * 2) * Math.sin(t * 40)), 0.22], [amp(osc(n, 98, 'tri'), (t: number) => 0.4 + 0.3 * Math.sin(t * 0.785)), 0.15]), 0.8);
      const ab = c.createBuffer(1, b.length, SR); ab.copyToChannel(b as Float32Array<ArrayBuffer>, 0); const src = c.createBufferSource(); src.buffer = ab; src.loop = true; this.tense = c.createGain(); this.tense.gain.value = 0; src.connect(this.tense); this.tense.connect(this.musGain); src.start(); }
    const t = this.ctx.currentTime;
    this.tense.gain.setTargetAtTime(m === 'tense' ? 0.55 : 0, t, m === 'tense' ? 1.2 : 0.25);
    this.musMix.gain.cancelScheduledValues(t); this.musMix.gain.setValueAtTime(this.musMix.gain.value, t);
    if (m === 'fight' && prev !== 'fight') { this.musMix.gain.linearRampToValueAtTime(1.15, t + 0.9); this.musMix.gain.setTargetAtTime(1, t + 1, 2); this.play('swell', 0.8); } // spotted: the score swells back in
    else this.musMix.gain.setTargetAtTime(m === 'tense' ? 0.55 : 0.9, t, m === 'tense' ? 1.0 : 1.5);
  }
  /** A stinger over the score (level-up, an ace): the music dips under it for a moment. */
  stinger(name: string, vol = 1) { if (!this.ctx) return; this.play(name, vol); const t = this.ctx.currentTime; this.musMix.gain.cancelScheduledValues(t); this.musMix.gain.setValueAtTime(this.musMix.gain.value, t); this.musMix.gain.linearRampToValueAtTime(0.4, t + 0.05); this.musMix.gain.setTargetAtTime(this.moodNow === 'tense' ? 0.55 : 1, t + 0.9, 0.4); }
  // ---- 0.18.0 radio: a crackle bed under every message, worse with low armour or near the Directorate jammers
  interf = 0; private crackle: GainNode | null = null; private radioOn = false; private popT = 0;
  radio(on: boolean) {
    if (!this.ctx) return;
    if (!this.crackle) { const c = this.ctx, r = rng(57), n = 4, out = new Float32Array(Math.floor(n * SR)); const h = norm(filt(noise(n, r), 'bp', 2400, 0.7), 0.25);
      for (let i = 0; i < out.length; i++) out[i] = h[i] * (0.5 + 0.5 * Math.sin(i / SR * 9.3)) + (r() < 0.0009 ? (r() - 0.5) * 1.6 : 0);
      const b = filt(out as unknown as Buf, 'hp', 600); const ab = c.createBuffer(1, b.length, SR); ab.copyToChannel(b as Float32Array<ArrayBuffer>, 0); const src = c.createBufferSource(); src.buffer = ab; src.loop = true; this.crackle = c.createGain(); this.crackle.gain.value = 0; src.connect(this.crackle); this.crackle.connect(this.sfxGain); src.start(); }
    if (on === this.radioOn) return; this.radioOn = on;
    this.play(on ? 'squelch' : 'rclick', on ? 0.9 + this.interf * 0.4 : 1, on ? 1 : 0.9);
    this.crackle.gain.setTargetAtTime(on ? 0.05 + this.interf * 0.14 : 0, this.ctx.currentTime, 0.04);
  }
  /** Called each frame while a message shows: interference adds pops and dropouts. */
  radioTick(dt: number) {
    if (!this.ctx || !this.radioOn || !this.crackle) return;
    this.crackle.gain.setTargetAtTime(0.05 + this.interf * 0.14, this.ctx.currentTime, 0.2);
    this.popT -= dt; if (this.interf > 0.15 && this.popT <= 0) { this.popT = 0.25 + Math.random() * (1.6 - this.interf); this.play('fizz', 0.15 + this.interf * 0.35, 0.8 + Math.random() * 0.8, (Math.random() - 0.5) * 0.4); }
  }
  update() { this.music?.schedule(); }
  /** Prefetches the recorded score (compressed; decoded only when a tune is wanted). */
  preload() { this.recMusic?.fetchAll(); }
  // ---------------------------------------------------------------- 0.21.2: recorded voice lines (ElevenLabs), heard over the radio
  private vRaw: Record<string, Promise<ArrayBuffer | null>> = {}; private vBuf: Record<string, AudioBuffer> = {}; private vSrc: AudioBufferSourceNode | null = null; private vIn: AudioNode | null = null; private vTok = 0;
  voiceOn = true;
  voicePrefetch(file: string) { if (!this.vRaw[file]) this.vRaw[file] = fetch(`voice/${file}.mp3`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null); }
  voiceStop() { this.vTok++; if (this.vSrc) { try { this.vSrc.stop(); } catch { /* already stopped */ } this.vSrc = null; } }
  async voicePlay(file: string, vol = 1) {
    if (!this.ctx || !this.voiceOn) return;
    this.voiceStop(); const tok = this.vTok; this.voicePrefetch(file);
    let b: AudioBuffer | undefined = this.vBuf[file];
    if (!b) { const raw = await this.vRaw[file]; if (!raw || tok !== this.vTok) return; try { b = await this.ctx.decodeAudioData(raw.slice(0)); } catch { return; } const keys = Object.keys(this.vBuf); if (keys.length > 40) delete this.vBuf[keys[0]]; this.vBuf[file] = b; }
    if (tok !== this.vTok || !this.ctx) return;
    const c = this.ctx;
    if (!this.vIn) { // radio voice: band-limited, a touch of drive, a presence lift
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 260;
      const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1900; pk.gain.value = 4; pk.Q.value = 0.8;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4600;
      const ws = c.createWaveShaper(); const cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; cv[i] = Math.tanh(x * 1.6) / Math.tanh(1.6); } ws.curve = cv;
      const g = c.createGain(); g.gain.value = 1.15;
      hp.connect(pk); pk.connect(lp); lp.connect(ws); ws.connect(g); g.connect(this.sfxGain); this.vIn = hp;
    }
    const src = c.createBufferSource(); src.buffer = b; const g = c.createGain(); g.gain.value = vol; src.connect(g); g.connect(this.vIn); src.start(); this.vSrc = src;
    const t = c.currentTime; this.musGain.gain.setTargetAtTime(this.musVol * 0.3, t, 0.08);
    src.onended = () => { if (this.vSrc === src) { this.vSrc = null; this.musGain.gain.setTargetAtTime(this.musVol * 0.5, c.currentTime, 0.4); } };
  }
}

// --------------------------------------------------------------------- music
export type SongName = 'title' | 'zone' | 'ridge' | 'wreck' | 'outpost' | 'kiln' | 'boss' | 'end';
interface Song { bpm: number; root: number; prog: number[][]; bass: number[]; arp: number[]; drums: string; lead?: number[]; pad: number }
const SONGS: Record<SongName, Song> = {
  // root in MIDI; prog = chord tones (semitones over root) per bar; bass and arp = 16-step patterns (index into chord, -1 rest)
  title: { bpm: 84, root: 45, prog: [[0, 3, 7, 10], [-4, 0, 3, 7], [-7, -3, 0, 5], [-2, 2, 5, 9]], bass: [0, -1, -1, -1, -1, -1, 0, -1, -1, -1, -1, -1, 1, -1, -1, -1], arp: [0, 2, 1, 3, 2, 1, 3, 2, 0, 2, 1, 3, 2, 3, 1, 2], drums: 'k...............k.......s.......', pad: 0.5 },
  zone: { bpm: 112, root: 40, prog: [[0, 3, 7, 10], [0, 3, 7, 10], [-4, 0, 3, 7], [-2, 2, 5, 10]], bass: [0, -1, 0, 0, -1, 0, -1, 0, 0, -1, 0, 0, -1, 1, -1, 0], arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 3, 2, 1, 0], drums: 'k...h.s.k.k.h.s.k...h.s.k..kh.ss', lead: [12, -1, -1, 10, -1, 7, -1, -1, 10, -1, 12, -1, 15, -1, 14, -1], pad: 0.35 },
  // one tune per area of the zone: brisker on the ridge, hollow in the wrecks, tense at the outpost, heavy in the Kiln
  ridge: { bpm: 118, root: 42, prog: [[0, 3, 7, 10], [-2, 2, 5, 9], [-4, 0, 3, 7], [-5, -1, 2, 7]], bass: [0, 0, -1, 0, 0, -1, 0, 1, 0, 0, -1, 0, 1, -1, 2, 1], arp: [0, 2, 1, 3, 0, 2, 1, 3, 1, 3, 2, 0, 1, 3, 2, 0], drums: 'k.h.s.h.k.hks.h.k.h.s.h.kkh.s.hs', lead: [7, -1, 10, -1, 12, -1, -1, 10, 7, -1, 5, -1, 3, -1, 5, -1], pad: 0.32 },
  wreck: { bpm: 96, root: 40, prog: [[0, 3, 7, 10], [1, 5, 8, 12], [-2, 2, 5, 9], [0, 3, 7, 10]], bass: [0, -1, -1, -1, -1, -1, 0, -1, -1, -1, 1, -1, -1, -1, -1, -1], arp: [0, -1, 2, -1, 1, -1, 3, -1, 2, -1, 1, -1, 0, -1, -1, -1], drums: 'k.......s.......k.....k.s.......', pad: 0.55 },
  outpost: { bpm: 124, root: 41, prog: [[0, 3, 6, 10], [0, 3, 6, 10], [-1, 3, 6, 9], [1, 4, 8, 11]], bass: [0, -1, 0, -1, 0, -1, 0, 0, 0, -1, 0, -1, 1, -1, 1, 1], arp: [0, 3, 0, 3, 1, 3, 1, 3, 2, 3, 2, 3, 1, 3, 1, 3], drums: 'k.h.k.h.s.h.k.h.k.h.k.h.s.h.s.hh', pad: 0.3 },
  kiln: { bpm: 128, root: 38, prog: [[0, 3, 7, 10], [1, 4, 8, 13], [0, 3, 7, 10], [-2, 1, 5, 8]], bass: [0, 0, -1, 0, 1, -1, 0, 0, -1, 0, 2, -1, 1, 0, -1, 0], arp: [0, 1, 2, 1, 3, 1, 2, 1, 0, 1, 2, 1, 3, 2, 1, 2], drums: 'k..hs..hk.khs..hk..hs..hk.khs.ss', lead: [12, -1, -1, 13, -1, 12, -1, 10, -1, -1, 8, -1, 7, -1, -1, -1], pad: 0.3 },
  boss: { bpm: 140, root: 38, prog: [[0, 3, 6, 10], [0, 3, 6, 10], [1, 4, 8, 11], [-1, 3, 6, 9]], bass: [0, 0, 1, 0, 0, 1, 0, 2, 0, 0, 1, 0, 3, 2, 1, 0], arp: [0, 3, 1, 3, 2, 3, 1, 3, 0, 3, 1, 3, 2, 3, 2, 1], drums: 'k.hsk.hsk.hsk.ssk.hsk.hsk.hskkss', lead: [12, -1, 15, -1, 13, -1, 12, -1, 10, -1, 12, -1, 6, -1, 7, -1], pad: 0.25 },
  end: { bpm: 76, root: 45, prog: [[0, 4, 7, 11], [-3, 0, 4, 9], [-5, -1, 2, 7], [-7, -3, 0, 5]], bass: [0, -1, -1, -1, -1, -1, -1, -1, 1, -1, -1, -1, -1, -1, -1, -1], arp: [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 2, 1], drums: '................................', pad: 0.6 },
};

class Music {
  private song: Song | null = null; private name: SongName | null = null;
  private step = 0; private next = 0;
  private bus: GainNode; private noiseBuf: AudioBuffer;
  constructor(private ctx: AudioContext, out: GainNode) {
    this.bus = ctx.createGain(); this.bus.gain.value = 0.9;
    // a little echo for the 80s/90s anime sound
    const dl = ctx.createDelay(1); dl.delayTime.value = 0.33; const fb = ctx.createGain(); fb.gain.value = 0.28; const wet = ctx.createGain(); wet.gain.value = 0.25;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    this.bus.connect(out); this.bus.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(wet); wet.connect(out);
    const n = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate); const d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noiseBuf = n;
  }
  private pending: SongName | null = null;
  play(name: SongName | null, atBar = false) {
    if (name === this.name) { this.pending = null; return; }
    if (atBar && this.song && name) { this.pending = name; return; }
    this.pending = null;
    this.name = name; this.song = name ? SONGS[name] : null; this.step = 0; this.next = this.ctx.currentTime + 0.1;
  }
  schedule(): void {
    const s = this.song; if (!s) return;
    const spb = 60 / s.bpm / 4;
    while (this.next < this.ctx.currentTime + 0.2) {
      if (this.pending && this.step % 16 === 0) { const n = this.pending; this.pending = null; this.name = n; this.song = SONGS[n]; this.step = 0; return this.schedule(); }
      this.tick(s, this.step, this.next, spb);
      this.next += spb; this.step++;
    }
  }
  private note(t: number, midi: number, dur: number, type: OscillatorType, vol: number, cutoff = 3000, attack = 0.005) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff * 0.3), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(f); f.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dur + 0.05);
  }
  private drum(t: number, k: string) {
    const c = this.ctx;
    if (k === 'k') { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 0.32); return; }
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; const f = c.createBiquadFilter(), g = c.createGain();
    if (k === 's') { f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8; g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); }
    else { f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); }
    src.connect(f); f.connect(g); g.connect(this.bus); src.start(t); src.stop(t + 0.25);
  }
  private tick(s: Song, step: number, t: number, spb: number) {
    const bar = Math.floor(step / 16) % s.prog.length, i = step % 16;
    const chord = s.prog[bar];
    if (i === 0) for (const n of chord) this.note(t, s.root + 24 + n, spb * 16, 'sawtooth', 0.035 * s.pad / 0.35, 1400, 0.4);
    const b = s.bass[i]; if (b >= 0) this.note(t, s.root + chord[b % chord.length] - (chord[b % chord.length] > 6 ? 12 : 0), spb * 1.8, 'sawtooth', 0.16, 900);
    const a = s.arp[i]; if (a >= 0) this.note(t, s.root + 24 + chord[a % chord.length] + (step % 32 >= 16 ? 12 : 0), spb * 0.9, 'square', 0.035, 2600);
    if (s.lead && (Math.floor(step / 64) % 2 === 1)) { const l = s.lead[i]; if (l >= 0) this.note(t, s.root + 24 + l, spb * 3, 'sawtooth', 0.05, 3200, 0.02); }
    const d = s.drums[(step % 32)]; if (d && d !== '.') this.drum(t, d);
  }
}

export const audio = new Audio();

// --------------------------------------------------------------- recorded music
// The Higgsfield score: one MP3 per tune in music/ beside the page, fetched compressed and decoded only when
// wanted (a decoded minute of stereo is ~20 MB, too much to keep all eight on an iPad). Loops between whole bars.
const META = MUSIC_META as Record<string, { loopStart: number; loopEnd: number }>;
class RecMusic {
  private raw: Record<string, Promise<ArrayBuffer | null>> = {};
  private dec: { name: string; buf: AudioBuffer }[] = [];
  private cur: { name: SongName; s: AudioBufferSourceNode; g: GainNode } | null = null;
  private want: SongName | null = null; private failed = new Set<string>();
  constructor(private ctx: AudioContext, private out: GainNode, private fallback: (n: SongName) => void) {}
  private fetchOne(n: string) {
    if (!this.raw[n]) this.raw[n] = fetch(`music/${n}.mp3`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    return this.raw[n];
  }
  fetchAll() { for (const n of Object.keys(META)) this.fetchOne(n); }
  private async buffer(n: string): Promise<AudioBuffer | null> {
    const hit = this.dec.find(d => d.name === n); if (hit) return hit.buf;
    const ab = await this.fetchOne(n); if (!ab) return null;
    const buf = await new Promise<AudioBuffer | null>((res) => { try { const pr = this.ctx.decodeAudioData(ab.slice(0), (b) => res(b), () => res(null)); if (pr && pr.catch) pr.catch(() => res(null)); } catch { res(null); } });
    if (!buf) return null;
    this.dec.push({ name: n, buf }); if (this.dec.length > 2) this.dec.shift();
    return buf;
  }
  play(n: SongName | null) {
    this.want = n;
    if (n && this.cur?.name === n) return;
    const t = this.ctx.currentTime;
    if (!n) { this.stop(t, 1.0); return; }
    if (this.failed.has(n)) { this.stop(t, 0.5); this.fallback(n); return; }
    this.buffer(n).then((buf) => {
      if (this.want !== n || this.cur?.name === n) return;
      if (!buf) { this.failed.add(n); this.stop(this.ctx.currentTime, 0.5); this.fallback(n); return; }
      const now = this.ctx.currentTime, m = META[n];
      this.stop(now, 1.4);
      const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true;
      if (m && m.loopEnd > m.loopStart + 4 && m.loopEnd <= buf.duration + 0.06) { s.loopStart = m.loopStart; s.loopEnd = Math.min(m.loopEnd, buf.duration); }
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, now + (this.cur ? 1.2 : 0.3));
      s.connect(g); g.connect(this.out); s.start(now);
      this.cur = { name: n, s, g };
    });
  }
  private stop(t: number, fade: number) {
    const c = this.cur; if (!c) return; this.cur = null;
    c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(c.g.gain.value, t); c.g.gain.linearRampToValueAtTime(0, t + fade);
    try { c.s.stop(t + fade + 0.05); } catch { /* already stopped */ }
  }
}
