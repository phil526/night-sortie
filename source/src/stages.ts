// 0.19.0: six operations. The Dry Sea is the first; five more follow the Halcyon's war across very different
// ground: a polar ice shelf, a jungle river base, a ruined city round a colony-drop crater, the inside of a
// space colony, and the far side of the moon. Every stage keeps the same beats (relay checkpoint, landmark
// field with a storm, the outpost barrier, the commander's basin, extraction) but brings its own route,
// ground, walls, sky, light, weather, life, story and commander. Original settings, inspired by the kinds of
// places the classic real-robot anime fought over.
import type { Who } from './game';

export type Line = [Who, string];
export type Walls = 'rock' | 'ice' | 'trees' | 'city' | 'colony' | 'moon';
export type Weather = 'dust' | 'snow' | 'rain' | 'ash' | 'motes' | 'none';
export type Sky = 'night' | 'polar' | 'jungle' | 'city' | 'colony' | 'moon';
type RGB = [number, number, number];

export interface StageDef {
  id: string; title: string; sub: string; kana: string; op: string; blurb: string;
  seed: number; control: [number, number, number][]; areas: [number, string, string][]; kanaAreas: Record<string, string>;
  // the look
  walls: Walls; sky: Sky; weather: Weather;
  ground: { salt: RGB; sand: RGB; grit: RGB; k: number; sat: number };
  stone: number; rimC: number; brush: number; scrub: number; tone: number;
  fog: [number, number, number]; fogMid: number; fogEnd: number;
  hemi: [number, number, number]; sun: [number, number]; rim: [number, number]; dawn: number;
  tintMid: RGB; tintEnd: RGB;
  endFx: 'embers' | 'steam' | 'spores' | 'none'; lava: number; flare: number; scorch: number;
  storm: { name: string; sub: string; lines: string[]; c0: number; c1: number; fog: RGB };
  wind: [number, number]; // ground drift colours (0 = none)
  life: { birds: number; devils: number; cracks: number; clouds: boolean; lightning: boolean; scraps: boolean };
  grav: number;
  amb: { wind: number; whistle: number; hum: number; rumble: number; rain: number };
  // the people
  boss: { name: string; frame: string; short: string; label: string; tint: RGB; intro: string[]; down: string; wake: [string, string, string]; shield: string; alarm: string; duel: string };
  aces: string[];
  boxLabel: string; boxes: { t: number; secret?: 'crevice'; lines: Line[]; after?: Line[] }[];
  chatter: { t: number; lines: Line[] }[]; ledge: Record<string, Line[]>;
  secretNames: [string, string, string]; lm: [string, string, string, string];
  txt: {
    intro: Line[]; r2: Line[]; r3: string; outpost: string[]; barrier: [string, string[]];
    relay: string; push: string; uplink: string[]; escort: [string, string, string[]]; lost: string[]; cloud: Line[];
    hide: string; halcyon: string; wreckBox: string; okaforDown: string[];
  };
}

// The exit basin is the same in every stage (the commander's arena and the extraction beacon).
const END: [number, number, number][] = [[4, -690, 52], [0, -742, 16], [0, -770, 16]];

const DRY_SEA: StageDef = {
  id: 'drysea', title: 'THE DRY SEA', sub: 'OPERATION 1 · NIGHT DESERT', kana: 'ザ・ドライ・シー', op: 'OP 1',
  blurb: 'A salt desert between mesa cliffs. The first sortie fell here. Find out why, and take down the commander they call the Censer.',
  seed: 0,
  control: [[0, 30, 30], [-6, -30, 26], [-14, -80, 30], [18, -135, 40], [52, -190, 28], [58, -245, 30], [34, -300, 40], [-12, -350, 28], [-48, -405, 44], [-50, -465, 30], [-16, -520, 26], [22, -575, 32], [30, -630, 30], ...END],
  areas: [[0.0, 'THE LANDING FLATS', 'DRY SEA · SECTOR 1'], [0.2, 'RELAY RIDGE', 'DRY SEA · SECTOR 2'], [0.53, 'THE WRECK FIELD', 'WHERE THE FIRST SORTIE FELL'], [0.7, 'SABLE OUTPOST', 'DIRECTORATE GARRISON'], [0.86, 'THE KILN', "CENSER'S BASIN"]],
  kanaAreas: { 'THE DRY SEA': 'ザ・ドライ・シー', 'THE LANDING FLATS': 'ランディング・フラッツ', 'RELAY RIDGE': 'リレー・リッジ', 'THE WRECK FIELD': 'レック・フィールド', 'SABLE OUTPOST': 'セーブル・アウトポスト', 'THE KILN': 'ザ・キルン', 'VASHTI KROLL': 'ヴァシュティ・クロール' },
  walls: 'rock', sky: 'night', weather: 'dust',
  ground: { salt: [0.29, 0.30, 0.325], sand: [0.31, 0.29, 0.265], grit: [0.29, 0.275, 0.26], k: 1, sat: 0.55 },
  stone: 0xffffff, rimC: 0x9fb0d0, brush: 0xffffff, scrub: 1, tone: 1,
  fog: [0x10141f, 110, 230], fogMid: 0x15141a, fogEnd: 0x1d1415,
  hemi: [0x8090b0, 0x1c1c22, 0.2], sun: [0xccd4e8, 2.6], rim: [0x9fb8ff, 1.1], dawn: 0xffc49a,
  tintMid: [0.05, -0.01, -0.06], tintEnd: [0.12, -0.02, -0.14],
  endFx: 'embers', lava: 0xff5a10, flare: 0xff3a20, scorch: 0x000000,
  storm: { name: 'SANDSTORM', sub: 'RADAR RANGE HALVED · WATCH THE SWEEP', lines: ['Sandstorm rolling over the wrecks. You will be flying blind, Kestrel.', 'Trust the radar. Every sweep paints what is out there.'], c0: 0xc8a880, c1: 0x8a6a50, fog: [0.2, 0.15, 0.1] },
  wind: [0xb0a898, 0x6a6460],
  life: { birds: 0x030204, devils: 0xcab496, cracks: 0x2a2420, clouds: true, lightning: true, scraps: true },
  grav: 1,
  amb: { wind: 1, whistle: 1, hum: 1, rumble: 1, rain: 0 },
  boss: { name: 'VASHTI KROLL', frame: "HEAVY FRAME 'CENSER'", short: 'CENSER', label: 'VASHTI KROLL · DIRECTORATE', tint: [1, 1, 1],
    intro: ['A lone Kestrel, this deep in the Dry Sea?', 'Halcyon must be desperate. Let me end your sortie, Lieutenant.'],
    down: '...Not bad, Lieutenant. Remember the name Kroll.',
    wake: ['THE KILN WAKES', 'WATCH THE GLOWING VENTS', 'You want heat, Lieutenant? The whole basin is a furnace.'],
    shield: 'Hornets, swarm it! I will not lose to a single frame!', alarm: 'Intruder at the narrows! All units, wake up!',
    duel: 'One of my best is waiting for you, Lieutenant. Do try to make it interesting.' },
  aces: ['ASHEN BLADE', 'THE SALT WIDOW', 'HOLLOW LANCE', 'RED HERON'],
  boxLabel: 'RAVEN SQUADRON',
  boxes: [
    { t: 0.09, lines: [['box', 'RAVEN 4: Landing Flats, clear... no. Movement on the ridge. They knew we were coming.']], after: [['mira', 'A black box. This frame is one of ours.'], ['okafor', 'Raven Squadron. The first sortie. Pull every recorder you find, Kestrel.']] },
    { t: 0.15, secret: 'crevice', lines: [['box', 'RAVEN LEAD: Halcyon, the relay on the ridge is bait. Sable will hit whoever links it.'], ['box', 'RAVEN LEAD: Hold it for thirty seconds and the uplink is ours. Do not let them break it.']] },
    { t: 0.3, lines: [['box', 'RAVEN 2: Red lasers on the cliff edge. Snipers! Break, break...'], ['box', 'RAVEN 2: Leg is gone. Lead, go on without me.']], after: [['mira', 'Raven Two... that was Jun.']] },
    { t: 0.445, lines: [['box', 'RAVEN 3: Relay linked! Halcyon, do you copy?'], ['box', 'RAVEN 3: ...Nothing. They are jamming everything past the wrecks.']] },
    { t: 0.62, lines: [['box', 'RAVEN LEAD: The walker is down, the crew is alive. I am staying with them.'], ['box', "RAVEN LEAD: Kroll's frames are everywhere. If anyone hears this, keep the walker moving north."]] },
    { t: 0.785, lines: [['box', 'RAVEN LEAD: The outpost lamps see heat. Go cold. Walk, do not boost.'], ['box', 'RAVEN LEAD: ...She is here. The Censer. Tell Okafor I am sorry.']], after: [['mira', 'Captain Varga. I will finish it for you.']] },
  ],
  chatter: [
    { t: 0.05, lines: [['sable', 'Patrol Four to Outpost: something came down on the flats. Debris, probably.'], ['sable', 'Outpost: Check it anyway, Four.']] },
    { t: 0.36, lines: [['sable', 'Convoy Seven, ore run to the Kiln. Lights low. A Halcyon frame is loose on the ridge.']] },
    { t: 0.53, lines: [['sable', 'All units: the relay has been linked. Lady Kroll wants that frame in pieces.']] },
    { t: 0.7, lines: [['sable', 'Outpost watch: lamps sweeping. Heat only. Nothing boosts past us.']] },
    { t: 0.855, lines: [['sable', 'Kiln control: the Censer is on the field. Seal the basin when the Kestrel enters.']] },
  ],
  ledge: {
    'RELAY RIDGE': [['mira', 'Relay mast on the ridge. Snipers dug in all along the edge.']],
    'THE WRECK FIELD': [['mira', 'The wreck field... frames as far as I can see. It is the first sortie.'], ['okafor', 'A walker survived down there. Find it.']],
    'THE KILN': [['mira', 'Smoke over the basin. That is where she is.']],
  },
  secretNames: ['A HIDDEN CREVICE', "A SABLE SNIPER'S NEST", 'THE LAVA TUBE'], lm: ['RELAY', 'WRECK', 'KILN', 'EXTRACTION'],
  txt: {
    intro: [['okafor', 'Kestrel, Halcyon. You are down in the Dry Sea. The moon is up, so they see you as well as you see them.'], ['mira', 'Copy. Frame is green. Where is the relay?'], ['okafor', 'North, past the mesas. Link the relay beacon, then make for extraction. Directorate frames all along the route.']],
    r2: [['mira', 'Burning wrecks everywhere. Who fought here before us?'], ['okafor', 'Our first sortie. Nobody came back. Stay sharp.']],
    r3: 'Big heat signature in the basin ahead. Heavy frame.',
    outpost: ['Directorate barrier across the narrows.', 'Two generators feed it, on your side. Knock them both out.'],
    barrier: ['THE WAY NORTH IS OPEN', ['Barrier is down. The basin is past that outpost.', 'Whatever they are guarding, it is big.']],
    relay: 'LINK THE RELAY BEACON', push: 'PUSH NORTH THROUGH THE WRECK FIELD',
    uplink: ['Uplink complete. If your frame goes down, we will drop a fresh one here.', 'The extraction beacon is north, past the Wreck Field and their outpost. Their commander is waiting.'],
    escort: ['GET THE WALKER THROUGH THE WRECK FIELD', 'There is a frame moving in the wrecks. One of ours!', ['Salvage walker from the first sortie. It is carrying a supply cache.', 'Escort it through, Kestrel. Their patrols will go for it.']],
    lost: ['We lost the walker. Damn it.', 'Keep moving, Kestrel. Nothing more you can do for them.'],
    cloud: [['mira', 'Cloud over the moon. I can barely see the ground.'], ['okafor', 'Their eyes are as blind as yours. Use it.']],
    hide: 'INSIDE THE DUST DEVIL · THEY CANNOT SEE YOU',
    halcyon: "Halcyon passing over you. We'll light your way as far as the ridge.",
    wreckBox: 'BLACK BOX',
    okaforDown: ['Censer is down and the commander punched out. Extraction beacon is lit.', 'Get to the gold light, Kestrel. Halcyon is coming for you.'],
  },
};

const WHITE_SHELF: StageDef = {
  id: 'shelf', title: 'THE WHITE SHELF', sub: 'OPERATION 2 · POLAR ICE SHELF', kana: 'ザ・ホワイト・シェルフ', op: 'OP 2',
  blurb: 'A polar ice shelf under the aurora. The Directorate drills for reactor fuel beneath the ice at Depot Northwatch. Blizzards roll in off the pressure ridges.',
  seed: 2,
  control: [[0, 30, 34], [10, -30, 30], [26, -85, 36], [-10, -140, 46], [-46, -190, 30], [-52, -250, 34], [-20, -300, 44], [30, -350, 30], [56, -410, 48], [44, -470, 32], [8, -520, 28], [-24, -575, 34], [-28, -630, 30], ...END],
  areas: [[0.0, 'THE CALVING EDGE', 'WHITE SHELF · SECTOR 1'], [0.2, 'PRESSURE RIDGES', 'WHITE SHELF · SECTOR 2'], [0.53, 'THE ICEBOUND', 'A BREAKER SHIP FROZEN IN'], [0.7, 'DEPOT NORTHWATCH', 'DIRECTORATE FUEL DEPOT'], [0.86, 'THE BOREHOLE', "HOARFROST'S PIT"]],
  kanaAreas: { 'THE WHITE SHELF': 'ザ・ホワイト・シェルフ', 'THE CALVING EDGE': 'カービング・エッジ', 'PRESSURE RIDGES': 'プレッシャー・リッジ', 'THE ICEBOUND': 'ジ・アイスバウンド', 'DEPOT NORTHWATCH': 'デポ・ノースウォッチ', 'THE BOREHOLE': 'ザ・ボアホール', 'IVO OSK': 'イヴォ・オスク' },
  walls: 'ice', sky: 'polar', weather: 'snow',
  ground: { salt: [0.40, 0.47, 0.58], sand: [0.50, 0.535, 0.60], grit: [0.20, 0.21, 0.245], k: 1, sat: 0.25 },
  stone: 0xb8d0ec, rimC: 0xa8c8ff, brush: 0x6a8a8a, scrub: 0.6, tone: 1.02,
  fog: [0x1a2434, 95, 215], fogMid: 0x1c2a3a, fogEnd: 0x24303c,
  hemi: [0xa0b8d8, 0x2a3446, 0.32], sun: [0xd8e4ff, 2.2], rim: [0x9fc8ff, 1.0], dawn: 0xd0f0ff,
  tintMid: [-0.02, 0.01, 0.04], tintEnd: [0.02, 0.02, 0.02],
  endFx: 'steam', lava: 0x50c8ff, flare: 0xff3a20, scorch: 0x10141c,
  storm: { name: 'BLIZZARD', sub: 'RADAR RANGE HALVED · WATCH THE SWEEP', lines: ['Blizzard coming off the ridges. Visibility is gone, Kestrel.', 'Fly on the radar. Every sweep shows you who is out there.'], c0: 0xe8f0ff, c1: 0x9ab0c8, fog: [0.55, 0.6, 0.68] },
  wind: [0xe0ecff, 0x9aaac0],
  life: { birds: 0xdde6f0, devils: 0xe8f0ff, cracks: 0x8ab8e0, clouds: true, lightning: false, scraps: false },
  grav: 1,
  amb: { wind: 1.4, whistle: 1.6, hum: 1, rumble: 0.7, rain: 0 },
  boss: { name: 'IVO OSK', frame: "HEAVY FRAME 'HOARFROST'", short: 'HOARFROST', label: 'MARSHAL IVO OSK · DIRECTORATE', tint: [0.9, 2.3, 3.4],
    intro: ['You came all the way to the end of the world for a fuel depot, Lieutenant?', 'The cold takes everyone here eventually. I am only quicker.'],
    down: 'Pull me out! The ice is giving... Kroll will hear of this.',
    wake: ['THE BOREHOLE VENTS', 'WATCH THE STEAM VENTS', 'Feel that? The drill heads are venting. Stand still and you boil.'],
    shield: 'Wardens, on me! Lock the shield!', alarm: 'Contact at the depot fence! Sound the horn!',
    duel: 'My best blade is on the ice ahead. She does not miss in the snow.' },
  aces: ['WHITE WOLF', 'THE LONG WINTER', 'GLASS FANG', 'NORTHWIND'],
  boxLabel: 'CORMORANT FLIGHT',
  boxes: [
    { t: 0.09, lines: [['box', 'CORMORANT 2: Down on the shelf edge. The ice is cracking under the frame...']], after: [['mira', 'Another recorder. Cormorant Flight came this way.'], ['okafor', 'Our recon team. They went silent a week ago. Pull every box, Kestrel.']] },
    { t: 0.15, secret: 'crevice', lines: [['box', 'CORMORANT LEAD: The relay mast on the ridges still works. Link it and Halcyon can see the depot.'], ['box', 'CORMORANT LEAD: They will come for whoever links it. Hold it.']] },
    { t: 0.3, lines: [['box', 'CORMORANT 3: Snipers in the pressure ridges. White frames, we cannot see them until they fire.']], after: [['mira', 'White paint on white ice. Clever.']] },
    { t: 0.445, lines: [['box', 'CORMORANT 2: Relay is up! ...Halcyon? The storm is eating the signal.']] },
    { t: 0.62, lines: [['box', 'CORMORANT LEAD: There is a breaker ship frozen in the ice. The crew of our walker sheltered inside.'], ['box', 'CORMORANT LEAD: Get them moving before the depot patrol finds them.']] },
    { t: 0.785, lines: [['box', 'CORMORANT LEAD: They are pumping fuel straight up from under the shelf. Osk runs it.'], ['box', 'CORMORANT LEAD: Hoarfrost is at the borehole. Do not fight it near the vents.']], after: [['mira', 'Noted, Lead. Thank you.']] },
  ],
  chatter: [
    { t: 0.05, lines: [['sable', 'Northwatch to Patrol Two: something came down by the calving edge.'], ['sable', 'Patrol Two: Probably ice falling. Checking.']] },
    { t: 0.36, lines: [['sable', 'Fuel train Nine leaving the ridges for the borehole. A Halcyon frame is loose out here.']] },
    { t: 0.53, lines: [['sable', 'All units: the old relay is talking to the Halcyon. Marshal Osk wants it silent.']] },
    { t: 0.7, lines: [['sable', 'Depot watch: lamps on the fence. Heat stands out on the ice. Nothing boosts past us.']] },
    { t: 0.855, lines: [['sable', 'Borehole control: Hoarfrost is on the ice. Seal the pit when the Kestrel enters.']] },
  ],
  ledge: {
    'PRESSURE RIDGES': [['mira', 'Ridges of broken ice as far as I can see. The relay mast is up there.']],
    'THE ICEBOUND': [['mira', 'A whole ship, frozen into the shelf.'], ['okafor', 'Our walker is in there somewhere. Find it.']],
    'THE BOREHOLE': [['mira', 'Steam over the pit. That is the drill head.']],
  },
  secretNames: ['A CREVASSE', "A SNIPER'S ICE CAVE", 'THE BLUE ICE TUNNEL'], lm: ['RELAY', 'BREAKER SHIP', 'BOREHOLE', 'EXTRACTION'],
  txt: {
    intro: [['okafor', 'Kestrel, Halcyon. You are on the White Shelf. Minus forty out there, so watch your heat.'], ['mira', 'Copy. I can see the aurora from here. Where do I go?'], ['okafor', 'North over the ridges to the old relay mast. Link it, then the depot. Their marshal is at the borehole.']],
    r2: [['mira', 'There is a ship frozen into the ice. A whole breaker ship.'], ['okafor', 'Directorate breaker. It never made it home. Stay sharp in there.']],
    r3: 'Big heat signature in the pit ahead. Heavy frame, and it is not alone.',
    outpost: ['Barrier across the depot gate.', 'Two generators feed it, on your side of the fence. Knock them both out.'],
    barrier: ['THE DEPOT IS OPEN', ['Barrier is down. The borehole is past the depot.', 'Whatever comes up out of that pit, it is heavy.']],
    relay: 'LINK THE RELAY MAST', push: 'PUSH NORTH PAST THE FROZEN SHIP',
    uplink: ['Uplink complete. Lose your frame and we drop a fresh one here.', 'The extraction beacon is north, past the frozen ship and the depot. The marshal is waiting.'],
    escort: ['GET THE WALKER PAST THE FROZEN SHIP', 'There is a walker moving by the ship. It is Cormorant’s!', ['Salvage walker from the recon team. It is carrying a supply cache.', 'Escort it through, Kestrel. The depot patrol will go for it.']],
    lost: ['We lost the walker. Damn it.', 'Keep moving, Kestrel. Nothing more you can do for them.'],
    cloud: [['mira', 'Snow cloud over the moon. Everything has gone grey.'], ['okafor', 'Their sensors hate this weather too. Use it.']],
    hide: 'INSIDE THE SNOW DEVIL · THEY CANNOT SEE YOU',
    halcyon: 'Halcyon passing over you. We can cover you as far as the ridges.',
    wreckBox: 'FLIGHT RECORDER',
    okaforDown: ['Hoarfrost is down and Osk punched out. Extraction beacon is lit.', 'Get to the gold light, Kestrel. Halcyon is coming for you.'],
  },
};

const GREEN_DARK: StageDef = {
  id: 'jungle', title: 'THE GREEN DARK', sub: 'OPERATION 3 · JUNGLE RIVER DELTA', kana: 'ザ・グリーン・ダーク', op: 'OP 3',
  blurb: 'A drowned river delta under a black canopy. Somewhere upriver the Directorate hides a base inside a cave mouth. Rain never stops.',
  seed: 3,
  control: [[0, 30, 26], [14, -25, 22], [-8, -70, 26], [-40, -115, 30], [-30, -170, 24], [6, -215, 32], [40, -265, 26], [44, -320, 36], [12, -365, 24], [-30, -410, 40], [-44, -465, 28], [-14, -520, 24], [22, -575, 30], [26, -630, 28], ...END],
  areas: [[0.0, 'THE MUDBANKS', 'GREEN DARK · SECTOR 1'], [0.2, 'CANOPY ROAD', 'GREEN DARK · SECTOR 2'], [0.53, 'THE DROWNED FERRY', 'A RIVER CARRIER RUN AGROUND'], [0.7, 'SLUICE GATE', 'DIRECTORATE RIVER POST'], [0.86, 'THE CAVE MOUTH', "MANGROVE'S DEN"]],
  kanaAreas: { 'THE GREEN DARK': 'ザ・グリーン・ダーク', 'THE MUDBANKS': 'マッドバンクス', 'CANOPY ROAD': 'キャノピー・ロード', 'THE DROWNED FERRY': 'ドラウンド・フェリー', 'SLUICE GATE': 'スルース・ゲート', 'THE CAVE MOUTH': 'ザ・ケイブ・マウス', 'SELA TELLE': 'セラ・テル' },
  walls: 'trees', sky: 'jungle', weather: 'rain',
  ground: { salt: [0.075, 0.12, 0.115], sand: [0.15, 0.19, 0.115], grit: [0.135, 0.115, 0.095], k: 1, sat: 0.7 },
  stone: 0x8a9a80, rimC: 0x90e0b0, brush: 0x7ab070, scrub: 1.6, tone: 1,
  fog: [0x0c1612, 70, 170], fogMid: 0x0e1a14, fogEnd: 0x101a12,
  hemi: [0x6a8a78, 0x10140e, 0.32], sun: [0xb0d0c0, 1.7], rim: [0x8affc8, 0.7], dawn: 0xc8ffb0,
  tintMid: [-0.02, 0.02, -0.02], tintEnd: [0.0, 0.03, -0.04],
  endFx: 'spores', lava: 0x60ffb0, flare: 0xff3a20, scorch: 0x050806,
  storm: { name: 'MONSOON', sub: 'RADAR RANGE HALVED · WATCH THE SWEEP', lines: ['Monsoon cell right on top of you. You will see nothing, Kestrel.', 'Fly the radar. Every sweep paints what is out there.'], c0: 0x9ab0a8, c1: 0x4a5a54, fog: [0.12, 0.16, 0.14] },
  wind: [0x9ab0a0, 0x4a5a50],
  life: { birds: 0x020403, devils: 0xa8c0b4, cracks: 0x9ad0c0, clouds: true, lightning: true, scraps: false },
  grav: 1,
  amb: { wind: 0.5, whistle: 0, hum: 1, rumble: 0.8, rain: 1 },
  boss: { name: 'SELA TELLE', frame: "HEAVY FRAME 'MANGROVE'", short: 'MANGROVE', label: 'CAPTAIN SELA TELLE · DIRECTORATE', tint: [0.62, 1.7, 0.8],
    intro: ['So the Halcyon found our river. Clever little Kestrel.', 'Nobody walks out of the Green Dark. The jungle keeps them.'],
    down: 'My den... you have not seen the last of us.',
    wake: ['THE CAVE FLOODS', 'WATCH THE SPORE VENTS', 'Breathe deep, Lieutenant. The cave is waking up.'],
    shield: 'Hornets! Cover me, now!', alarm: 'Intruder on the river! Close the sluice!',
    duel: 'My hunter is waiting on the road ahead. She likes the rain.' },
  aces: ['THE HERON', 'BLACKWATER', 'VINE CUTTER', 'SILENT REED'],
  boxLabel: 'KINGFISHER FLIGHT',
  boxes: [
    { t: 0.09, lines: [['box', 'KINGFISHER 3: Down in the mud. Something big moved under the water...']], after: [['mira', 'A recorder. This frame is one of ours.'], ['okafor', 'Kingfisher Flight. They came looking for this base. Pull every box, Kestrel.']] },
    { t: 0.15, secret: 'crevice', lines: [['box', 'KINGFISHER LEAD: The relay tower on the canopy road still works. Link it.'], ['box', 'KINGFISHER LEAD: Hold it thirty seconds. They will come out of the trees.']] },
    { t: 0.3, lines: [['box', 'KINGFISHER 2: Sniper in the treetops! I cannot see the muzzle flash...']], after: [['mira', 'They shoot from the canopy. Watch the branches.']] },
    { t: 0.445, lines: [['box', 'KINGFISHER 3: Relay linked! Halcyon? ...the rain is killing the signal.']] },
    { t: 0.62, lines: [['box', 'KINGFISHER LEAD: Our walker made it to the ferry. The crew is hiding in the hull.'], ['box', 'KINGFISHER LEAD: Get them upriver before the patrol boats find them.']] },
    { t: 0.785, lines: [['box', 'KINGFISHER LEAD: The base is in the cave. They bring frames in by river, under the trees.'], ['box', 'KINGFISHER LEAD: Telle is there. Mangrove. Do not let it pin you in the water.']], after: [['mira', 'I will not, Lead.']] },
  ],
  chatter: [
    { t: 0.05, lines: [['sable', 'River Post to Patrol Six: something hit the mudbanks. Big splash.'], ['sable', 'Patrol Six: Probably a croc. Checking.']] },
    { t: 0.36, lines: [['sable', 'Supply column Three, moving up the canopy road. A Halcyon frame is in the trees.']] },
    { t: 0.53, lines: [['sable', 'All units: the relay is talking to the Halcyon. Captain Telle wants it cut.']] },
    { t: 0.7, lines: [['sable', 'Sluice watch: lamps on the water. Heat shows in the rain. Nothing boosts past us.']] },
    { t: 0.855, lines: [['sable', 'Cave control: Mangrove is in the water. Seal the mouth when the Kestrel enters.']] },
  ],
  ledge: {
    'CANOPY ROAD': [['mira', 'A road under the trees. The relay tower is up ahead.']],
    'THE DROWNED FERRY': [['mira', 'A river carrier, run aground and rusting.'], ['okafor', 'Our walker is near it. Find it.']],
    'THE CAVE MOUTH': [['mira', 'Lights inside the cave. That is the base.']],
  },
  secretNames: ['A HIDDEN CREEK', "A SNIPER'S TREEHOUSE", 'THE GLOWING GROTTO'], lm: ['RELAY', 'FERRY', 'CAVE', 'EXTRACTION'],
  txt: {
    intro: [['okafor', 'Kestrel, Halcyon. You are down in the Green Dark. Rain all night, so their eyes are as bad as yours.'], ['mira', 'Copy. It is so dark under these trees. Which way?'], ['okafor', 'Upriver. Link the relay tower on the canopy road, then find the cave. Their captain is waiting in it.']],
    r2: [['mira', 'A river carrier, run aground. Wrecks all round it.'], ['okafor', 'Kingfisher Flight. They got this far. Stay sharp.']],
    r3: 'Big heat signature in the cave mouth. Heavy frame.',
    outpost: ['Barrier across the sluice gate.', 'Two generators feed it, on your bank. Knock them both out.'],
    barrier: ['THE SLUICE IS OPEN', ['Barrier is down. The cave mouth is past the sluice.', 'Whatever lives in there, it is big.']],
    relay: 'LINK THE RELAY TOWER', push: 'PUSH UPRIVER PAST THE FERRY',
    uplink: ['Uplink complete. Lose your frame and we drop a fresh one here.', 'Extraction is upriver, past the ferry and the sluice. Their captain is waiting.'],
    escort: ['GET THE WALKER PAST THE FERRY', 'There is a frame moving by the ferry. One of ours!', ['Salvage walker from Kingfisher Flight. It is carrying a supply cache.', 'Escort it through, Kestrel. Their patrols will go for it.']],
    lost: ['We lost the walker. Damn it.', 'Keep moving, Kestrel. Nothing more you can do for them.'],
    cloud: [['mira', 'The rain just got heavier. I can barely see the river.'], ['okafor', 'So can they. Use it.']],
    hide: 'INSIDE THE MIST BANK · THEY CANNOT SEE YOU',
    halcyon: 'Halcyon passing over the canopy. We can see you as far as the road.',
    wreckBox: 'FLIGHT RECORDER',
    okaforDown: ['Mangrove is down and Telle punched out. Extraction beacon is lit.', 'Get to the gold light, Kestrel. Halcyon is coming for you.'],
  },
};

const FALLEN_CITY: StageDef = {
  id: 'city', title: 'FALLEN CITY', sub: 'OPERATION 4 · PORT CASTELLAN', kana: 'フォールン・シティ', op: 'OP 4',
  blurb: 'A harbour city where a broken colony came down. Ash falls on empty streets. The Directorate has made Ground Zero its fortress.',
  seed: 4,
  control: [[0, 30, 30], [0, -40, 28], [-20, -95, 34], [-24, -150, 30], [10, -200, 40], [16, -260, 30], [-18, -315, 36], [-20, -370, 30], [14, -425, 50], [18, -480, 34], [-10, -530, 28], [-12, -580, 32], [14, -635, 30], ...END],
  areas: [[0.0, 'HARBOUR ROAD', 'PORT CASTELLAN · DISTRICT 1'], [0.2, 'THE TRANSIT LINE', 'PORT CASTELLAN · DISTRICT 2'], [0.53, 'THE FRAGMENT', 'WHERE THE COLONY FELL'], [0.7, 'CIVIC BARRICADE', 'DIRECTORATE CHECKPOINT'], [0.86, 'GROUND ZERO', "GALLOWS' CRATER"]],
  kanaAreas: { 'FALLEN CITY': 'フォールン・シティ', 'HARBOUR ROAD': 'ハーバー・ロード', 'THE TRANSIT LINE': 'トランジット・ライン', 'THE FRAGMENT': 'ザ・フラグメント', 'CIVIC BARRICADE': 'シビック・バリケード', 'GROUND ZERO': 'グラウンド・ゼロ', 'AUGUST DRAY': 'オーガスト・ドレイ' },
  walls: 'city', sky: 'city', weather: 'ash',
  ground: { salt: [0.16, 0.16, 0.175], sand: [0.25, 0.24, 0.23], grit: [0.19, 0.18, 0.17], k: 1, sat: 0.3 },
  stone: 0xa8a4a0, rimC: 0xffb070, brush: 0x4a4a40, scrub: 0.8, tone: 1,
  fog: [0x1a1412, 90, 210], fogMid: 0x22160f, fogEnd: 0x2a1610,
  hemi: [0x8a7a70, 0x1a1410, 0.26], sun: [0xb8c0d8, 1.9], rim: [0xff9a50, 1.2], dawn: 0xffa070,
  tintMid: [0.05, 0.0, -0.05], tintEnd: [0.1, -0.01, -0.1],
  endFx: 'embers', lava: 0x60a8ff, flare: 0xff3a20, scorch: 0x000000,
  storm: { name: 'ASH STORM', sub: 'RADAR RANGE HALVED · WATCH THE SWEEP', lines: ['Ash cloud off the fragment. You will be flying blind, Kestrel.', 'Trust the radar. Every sweep paints what is out there.'], c0: 0x8a8480, c1: 0x3a3634, fog: [0.16, 0.14, 0.13] },
  wind: [0x9a948e, 0x4a4644],
  life: { birds: 0x020202, devils: 0x5a5250, cracks: 0x1a1a1c, clouds: true, lightning: false, scraps: true },
  grav: 1,
  amb: { wind: 0.7, whistle: 0.4, hum: 1, rumble: 1.2, rain: 0 },
  boss: { name: 'AUGUST DRAY', frame: "HEAVY FRAME 'GALLOWS'", short: 'GALLOWS', label: 'COLONEL AUGUST DRAY · DIRECTORATE', tint: [0.75, 1.5, 1.9],
    intro: ['This city died the night the colony fell. I made it useful again.', 'And now you come to bury it twice, Lieutenant?'],
    down: 'Take the crater, then. It was only ever a grave.',
    wake: ['THE CRATER BURNS', 'WATCH THE GAS VENTS', 'The ground here never stopped burning. Let me show you.'],
    shield: 'Hornets! Every one of you, on me!', alarm: 'Intruder at the barricade! Lights! Lights!',
    duel: 'My best is waiting in the ruins ahead. He knows every street.' },
  aces: ['IRON SAINT', 'THE UNDERTAKER', 'ASH COUNT', 'GREY MARE'],
  boxLabel: 'EVAC FLIGHT',
  boxes: [
    { t: 0.09, lines: [['box', 'EVAC 2: Harbour Road, taking fire. There are still people in the buildings...']], after: [['mira', 'A recorder. Halcyon colours.'], ['okafor', 'The evac flight. They came to get the last civilians out. Pull every box, Kestrel.']] },
    { t: 0.15, secret: 'crevice', lines: [['box', 'EVAC LEAD: The relay on the transit line still works. Link it and the Halcyon can see the city.'], ['box', 'EVAC LEAD: Hold it thirty seconds. They will come off the rooftops.']] },
    { t: 0.3, lines: [['box', 'EVAC 3: Snipers in the towers! Red lasers in every window...']], after: [['mira', 'Watch the windows.']] },
    { t: 0.445, lines: [['box', 'EVAC 2: Relay linked! Halcyon? ...Static. The fragment jams everything.']] },
    { t: 0.62, lines: [['box', 'EVAC LEAD: Our walker is by the fragment with a load of supplies. The crew is alive.'], ['box', 'EVAC LEAD: Get them north before Dray’s patrols find them.']] },
    { t: 0.785, lines: [['box', 'EVAC LEAD: The barricade lamps see heat. Go cold. Walk, do not boost.'], ['box', 'EVAC LEAD: Gallows is in the crater. Dray runs the whole city from there.']], after: [['mira', 'Then that is where I am going.']] },
  ],
  chatter: [
    { t: 0.05, lines: [['sable', 'Barricade to Patrol One: something landed on Harbour Road.'], ['sable', 'Patrol One: More falling debris. Checking.']] },
    { t: 0.36, lines: [['sable', 'Salvage convoy Five, moving down the transit line. A Halcyon frame is in the city.']] },
    { t: 0.53, lines: [['sable', 'All units: the relay is linked. Colonel Dray wants that frame in pieces.']] },
    { t: 0.7, lines: [['sable', 'Barricade watch: lamps sweeping the street. Heat only. Nothing boosts past us.']] },
    { t: 0.855, lines: [['sable', 'Crater control: Gallows is on the field. Seal the crater when the Kestrel enters.']] },
  ],
  ledge: {
    'THE TRANSIT LINE': [['mira', 'An empty city. The relay is on the transit line ahead.']],
    'THE FRAGMENT': [['mira', 'That is a piece of a space colony. It came down right here.'], ['okafor', 'Our walker is near it. Find it.']],
    'GROUND ZERO': [['mira', 'Fire in the crater. That is where Dray is.']],
  },
  secretNames: ['A BACK ALLEY', "A SNIPER'S ROOFTOP", 'THE FLOODED SUBWAY'], lm: ['RELAY', 'FRAGMENT', 'CRATER', 'EXTRACTION'],
  txt: {
    intro: [['okafor', 'Kestrel, Halcyon. You are down in Port Castellan. What is left of it.'], ['mira', 'Copy. Nobody lives here any more, do they?'], ['okafor', 'Not since the colony fell. Link the relay on the transit line, then make for the crater. Dray holds the city from there.']],
    r2: [['mira', 'That fragment... it is the size of a mountain.'], ['okafor', 'A piece of a colony. A city of people, dropped on a city of people. Stay sharp.']],
    r3: 'Big heat signature in the crater ahead. Heavy frame.',
    outpost: ['Directorate barrier across the avenue.', 'Two generators feed it, on your side. Knock them both out.'],
    barrier: ['THE AVENUE IS OPEN', ['Barrier is down. The crater is past that barricade.', 'Whatever they are guarding, it is big.']],
    relay: 'LINK THE RELAY BEACON', push: 'PUSH NORTH PAST THE FRAGMENT',
    uplink: ['Uplink complete. Lose your frame and we drop a fresh one here.', 'Extraction is north, past the fragment and the barricade. Dray is waiting.'],
    escort: ['GET THE WALKER PAST THE FRAGMENT', 'There is a frame moving in the ruins. One of ours!', ['Salvage walker from the evac flight. It is carrying a supply cache.', 'Escort it through, Kestrel. Their patrols will go for it.']],
    lost: ['We lost the walker. Damn it.', 'Keep moving, Kestrel. Nothing more you can do for them.'],
    cloud: [['mira', 'Smoke over the moon. The whole city has gone dark.'], ['okafor', 'Their eyes are as blind as yours. Use it.']],
    hide: 'INSIDE THE SMOKE · THEY CANNOT SEE YOU',
    halcyon: 'Halcyon passing over the city. We can cover you as far as the transit line.',
    wreckBox: 'FLIGHT RECORDER',
    okaforDown: ['Gallows is down and Dray punched out. Extraction beacon is lit.', 'Get to the gold light, Kestrel. Halcyon is coming for you.'],
  },
};

const CYLINDER: StageDef = {
  id: 'colony', title: 'THE CYLINDER', sub: 'OPERATION 5 · INSIDE VESPER COLONY', kana: 'ザ・シリンダー', op: 'OP 5',
  blurb: 'Inside Vesper, a space colony on its night cycle. Farms, orchards and towns curve up overhead. Glass windows to space run the length of the land.',
  seed: 5,
  control: [[0, 30, 34], [-10, -35, 32], [-26, -90, 38], [-10, -150, 44], [24, -205, 34], [36, -265, 36], [18, -320, 46], [-18, -370, 34], [-36, -430, 48], [-20, -485, 34], [12, -535, 30], [28, -590, 34], [20, -640, 32], ...END],
  areas: [[0.0, 'ORCHARD BLOCK', 'VESPER · LAND STRIP 2'], [0.2, 'THE FARM STRIP', 'VESPER · LAND STRIP 2'], [0.53, 'THE WINDOW BRIDGE', 'GLASS OVER OPEN SPACE'], [0.7, 'MIRROR CONTROL', 'DIRECTORATE GARRISON'], [0.86, 'THE CORE PLAZA', "LANTERN'S SQUARE"]],
  kanaAreas: { 'THE CYLINDER': 'ザ・シリンダー', 'ORCHARD BLOCK': 'オーチャード・ブロック', 'THE FARM STRIP': 'ファーム・ストリップ', 'THE WINDOW BRIDGE': 'ウィンドウ・ブリッジ', 'MIRROR CONTROL': 'ミラー・コントロール', 'THE CORE PLAZA': 'コア・プラザ', 'LIO VANCE': 'リオ・ヴァンス' },
  walls: 'colony', sky: 'colony', weather: 'motes',
  ground: { salt: [0.13, 0.19, 0.10], sand: [0.17, 0.23, 0.12], grit: [0.19, 0.155, 0.12], k: 1, sat: 0.75 },
  stone: 0x9a9890, rimC: 0xffd890, brush: 0x6aa860, scrub: 1.2, tone: 1,
  fog: [0x121a26, 100, 230], fogMid: 0x141a28, fogEnd: 0x1a1a24,
  hemi: [0x8090c0, 0x182018, 0.36], sun: [0xc0d0ff, 1.8], rim: [0xffd890, 0.9], dawn: 0xfff0c0,
  tintMid: [-0.02, 0.0, 0.04], tintEnd: [0.04, 0.02, -0.02],
  endFx: 'none', lava: 0xffd040, flare: 0xff3a20, scorch: 0x000000,
  storm: { name: 'SCHEDULED RAIN', sub: 'RADAR RANGE HALVED · WATCH THE SWEEP', lines: ['The colony weather just switched on. Rain, right on schedule.', 'Fly the radar, Kestrel. Every sweep paints what is out there.'], c0: 0xa8b4c8, c1: 0x5a6478, fog: [0.14, 0.16, 0.2] },
  wind: [0xc8d8a0, 0x6a7a58],
  life: { birds: 0x050505, devils: 0, cracks: 0, clouds: false, lightning: false, scraps: false },
  grav: 0.9,
  amb: { wind: 0.25, whistle: 0, hum: 1.4, rumble: 0.5, rain: 0 },
  boss: { name: 'LIO VANCE', frame: "HEAVY FRAME 'LANTERN'", short: 'LANTERN', label: 'COMMANDER LIO VANCE · DIRECTORATE', tint: [0.7, 1.9, 1.9],
    intro: ['Two million people live in this cylinder, Lieutenant. Mind where you shoot.', 'I mean to keep them. The Halcyon means to break them.'],
    down: 'Vesper is yours... for tonight.',
    wake: ['THE PLAZA LIGHTS UP', 'WATCH THE POWER CONDUITS', 'You want light? I control the sun in here.'],
    shield: 'Hornets! Shield me, now!', alarm: 'Intruder at mirror control! Wake the garrison!',
    duel: 'My best blade waits by the farms. Try not to trample the crops.' },
  aces: ['SUNDOWN', 'THE GARDENER', 'GLASS SAINT', 'LONG NOON'],
  boxLabel: 'VESPER CELL',
  boxes: [
    { t: 0.09, lines: [['box', 'VESPER CELL 4: If anyone finds this... the Directorate took the mirrors. They choose when it is day.']], after: [['mira', 'A recorder. Not ours. Colonists.'], ['okafor', 'The resistance in Vesper. They called us here. Pull every one you find, Kestrel.']] },
    { t: 0.15, secret: 'crevice', lines: [['box', 'VESPER CELL 1: The relay by the farms is ours. Link it and the Halcyon can hear us.'], ['box', 'VESPER CELL 1: They will come the moment it talks. Hold it.']] },
    { t: 0.3, lines: [['box', 'VESPER CELL 2: Snipers in the grain silos. Stay low in the crops.']], after: [['mira', 'Silos. Watch the silos.']] },
    { t: 0.445, lines: [['box', 'VESPER CELL 4: Relay linked! Halcyon, do you hear us? ...They are jamming.']] },
    { t: 0.62, lines: [['box', 'VESPER CELL 1: We hid a walker by the window bridge with food and parts for you.'], ['box', 'VESPER CELL 1: Please get it across before they find it.']] },
    { t: 0.785, lines: [['box', 'VESPER CELL 3: Mirror control sees heat. Go slow.'], ['box', 'VESPER CELL 3: Vance and the Lantern are in the core plaza. End this.']], after: [['mira', 'I will. I promise.']] },
  ],
  chatter: [
    { t: 0.05, lines: [['sable', 'Mirror Control to Patrol Two: the spaceport logged an unknown docking.'], ['sable', 'Patrol Two: Smugglers again. Checking the orchards.']] },
    { t: 0.36, lines: [['sable', 'Grain convoy Eight, moving down the farm strip. A Halcyon frame is inside the colony.']] },
    { t: 0.53, lines: [['sable', 'All units: the farm relay is talking. Commander Vance wants it silent.']] },
    { t: 0.7, lines: [['sable', 'Mirror watch: lamps on the road. Heat only. Nothing boosts past us.']] },
    { t: 0.855, lines: [['sable', 'Plaza control: the Lantern is on the square. Seal the plaza when the Kestrel enters.']] },
  ],
  ledge: {
    'THE FARM STRIP': [['mira', 'Look up... the land just keeps going, right over my head.'], ['okafor', 'Welcome to a colony, Lieutenant. The relay is ahead.']],
    'THE WINDOW BRIDGE': [['mira', 'There are stars under the road. That is open space down there.'], ['okafor', 'Do not stop on the glass. Find the walker.']],
    'THE CORE PLAZA': [['mira', 'Lights on the plaza. That is where Vance is.']],
  },
  secretNames: ['A HEDGE LANE', "A SNIPER'S SILO", 'THE SERVICE TUNNEL'], lm: ['RELAY', 'WINDOW', 'PLAZA', 'EXTRACTION'],
  txt: {
    intro: [['okafor', 'Kestrel, Halcyon. You are inside Vesper. The mirrors are shut, so it is night in here.'], ['mira', 'Copy. Gravity feels light. Where do I go?'], ['okafor', 'Along the land strip. Link the relay by the farms, then cross the window bridge. Vance holds the core plaza.']],
    r2: [['mira', 'There are wrecks on the bridge. And under them... stars.'], ['okafor', 'The window strip. Glass, then vacuum. Stay sharp.']],
    r3: 'Big heat signature on the plaza ahead. Heavy frame.',
    outpost: ['Directorate barrier across the road to the plaza.', 'Two generators feed it, on your side. Knock them both out.'],
    barrier: ['THE ROAD IS OPEN', ['Barrier is down. The plaza is past mirror control.', 'Whatever they are guarding, it is big.']],
    relay: 'LINK THE FARM RELAY', push: 'CROSS THE WINDOW BRIDGE',
    uplink: ['Uplink complete. Lose your frame and we drop a fresh one here.', 'Extraction is past the window bridge and mirror control. Vance is waiting.'],
    escort: ['GET THE WALKER OVER THE BRIDGE', 'There is a walker moving by the bridge. The colonists’ walker!', ['It is carrying a supply cache for us.', 'Escort it over, Kestrel. Their patrols will go for it.']],
    lost: ['We lost the walker. Damn it.', 'Keep moving, Kestrel. Nothing more you can do for them.'],
    cloud: [['mira', 'They dimmed the colony lights. It is pitch black.'], ['okafor', 'They are blind as well. Use it.']],
    hide: 'INSIDE THE SPRINKLER MIST · THEY CANNOT SEE YOU',
    halcyon: 'Halcyon is holding at the spaceport. Our shuttle will pass over you once.',
    wreckBox: 'RECORDING',
    okaforDown: ['The Lantern is down and Vance punched out. Extraction beacon is lit.', 'Get to the gold light, Kestrel. Our shuttle is coming for you.'],
  },
};

const MARE_NOCTIS: StageDef = {
  id: 'moon', title: 'MARE NOCTIS', sub: 'OPERATION 6 · LUNAR FAR SIDE', kana: 'マーレ・ノクティス', op: 'OP 6',
  blurb: 'The far side of the moon. Kroll has come back with a new frame to guard the mass driver that feeds the Directorate. Low gravity, black sky, no air.',
  seed: 6,
  control: [[0, 30, 36], [-16, -30, 32], [-30, -85, 40], [0, -140, 50], [36, -195, 34], [40, -255, 40], [10, -305, 50], [-30, -355, 34], [-44, -415, 52], [-26, -470, 36], [10, -520, 30], [30, -575, 38], [24, -630, 32], ...END],
  areas: [[0.0, 'THE TERMINATOR', 'MARE NOCTIS · SECTOR 1'], [0.2, 'CRATER CHAIN', 'MARE NOCTIS · SECTOR 2'], [0.53, 'THE FALLEN FREIGHTER', 'AN ORE SHIP THAT MISSED THE DRIVER'], [0.7, 'HELIOS MINE', 'DIRECTORATE MINING BASE'], [0.86, 'NOCTIS PIT', "THURIBLE'S CRATER"]],
  kanaAreas: { 'MARE NOCTIS': 'マーレ・ノクティス', 'THE TERMINATOR': 'ザ・ターミネーター', 'CRATER CHAIN': 'クレーター・チェーン', 'THE FALLEN FREIGHTER': 'フォールン・フレイター', 'HELIOS MINE': 'ヘリオス・マイン', 'NOCTIS PIT': 'ノクティス・ピット', 'VASHTI KROLL': 'ヴァシュティ・クロール' },
  walls: 'moon', sky: 'moon', weather: 'none',
  ground: { salt: [0.40, 0.40, 0.41], sand: [0.30, 0.30, 0.31], grit: [0.17, 0.17, 0.18], k: 1, sat: 0.08 },
  stone: 0x9a9a9e, rimC: 0x8aa8ff, brush: 0x5a5a5e, scrub: 0, tone: 1.03,
  fog: [0x020204, 150, 320], fogMid: 0x040406, fogEnd: 0x060404,
  hemi: [0x606878, 0x0a0a0c, 0.12], sun: [0xffffff, 3.4], rim: [0x8aa8ff, 0.8], dawn: 0xffffff,
  tintMid: [0.0, 0.0, 0.0], tintEnd: [0.04, 0.0, -0.03],
  endFx: 'none', lava: 0x80b0ff, flare: 0xff3a20, scorch: 0x000000,
  storm: { name: 'DUST FALL', sub: 'RADAR RANGE HALVED · WATCH THE SWEEP', lines: ['The mass driver just threw a load. Regolith is raining down on you.', 'Your sensors are swamped. Fly the radar, Kestrel.'], c0: 0x8a8a8e, c1: 0x3a3a3e, fog: [0.1, 0.1, 0.11] },
  wind: [0, 0],
  life: { birds: 0, devils: 0, cracks: 0xd0d0d4, clouds: false, lightning: false, scraps: false },
  grav: 0.42,
  amb: { wind: 0, whistle: 0, hum: 1.5, rumble: 1.2, rain: 0 },
  boss: { name: 'VASHTI KROLL', frame: "HEAVY FRAME 'THURIBLE'", short: 'THURIBLE', label: 'VASHTI KROLL · DIRECTORATE', tint: [1.15, 0.85, 0.85],
    intro: ['Lieutenant. I told you to remember my name.', 'There is no sky for your Halcyon to hide in up here. Only me.'],
    down: 'Again...? Next time, Lieutenant. There will be a next time.',
    wake: ['THE PIT IGNITES', 'WATCH THE THRUSTER VENTS', 'The Thurible burns hotter than the Censer ever did!'],
    shield: 'Hornets, swarm it! Not again, not twice!', alarm: 'Intruder at Helios! Every frame, now!',
    duel: 'My finest is waiting in the craters. She has never lost on the moon.' },
  aces: ['SELENE', 'THE LONG DARK', 'MOON WIDOW', 'PALE LANCE'],
  boxLabel: 'RAVEN SQUADRON',
  boxes: [
    { t: 0.09, lines: [['box', 'RAVEN 5: Raven Five... we were sent up here after the Dry Sea. No one told Halcyon.']], after: [['mira', 'Raven Squadron? Up here?'], ['okafor', 'Command never told us there was a second flight. Pull every box, Kestrel.']] },
    { t: 0.15, secret: 'crevice', lines: [['box', 'RAVEN 6: The relay on the crater rim still works. Link it and the Halcyon can see the base.'], ['box', 'RAVEN 6: They will drop on whoever links it. Hold it.']] },
    { t: 0.3, lines: [['box', 'RAVEN 5: Snipers on the crater rims. No air, no sound. You only see the flash.']], after: [['mira', 'Watch the rims.']] },
    { t: 0.445, lines: [['box', 'RAVEN 6: Relay linked! ...Halcyon is on the wrong side of the moon. Nobody can hear us.']] },
    { t: 0.62, lines: [['box', 'RAVEN 5: An ore freighter missed the driver and came down here. Our walker is in its shadow.'], ['box', 'RAVEN 5: Get it to the mine. The crew is running out of air.']] },
    { t: 0.785, lines: [['box', 'RAVEN 6: Kroll is here. A new frame. Bigger than the Censer.'], ['box', 'RAVEN 6: If you are hearing this... finish what Varga started.']], after: [['mira', 'That is the plan.']] },
  ],
  chatter: [
    { t: 0.05, lines: [['sable', 'Helios to Patrol Three: a drop pod came over the terminator.'], ['sable', 'Patrol Three: Copy. On our way.']] },
    { t: 0.36, lines: [['sable', 'Ore train Two, rolling to the mass driver. A Halcyon frame is on the surface.']] },
    { t: 0.53, lines: [['sable', 'All units: the rim relay is linked. Lady Kroll wants that frame in pieces. Again.']] },
    { t: 0.7, lines: [['sable', 'Helios watch: lamps on the haul road. Heat only. Nothing boosts past us.']] },
    { t: 0.855, lines: [['sable', 'Pit control: the Thurible is on the field. Seal the pit when the Kestrel enters.']] },
  ],
  ledge: {
    'CRATER CHAIN': [['mira', 'Craters inside craters. And the Earth, right there in the sky.']],
    'THE FALLEN FREIGHTER': [['mira', 'An ore ship, broken in half on the plain.'], ['okafor', 'The walker is near it. Find it.']],
    'NOCTIS PIT': [['mira', 'Engine glow in the pit. That is her.']],
  },
  secretNames: ['A RILLE', "A SNIPER'S RIM", 'THE LAVA TUBE'], lm: ['RELAY', 'FREIGHTER', 'PIT', 'EXTRACTION'],
  txt: {
    intro: [['okafor', 'Kestrel, Halcyon. You are down on the far side. Low gravity, so every hop goes a long way.'], ['mira', 'Copy. No air, no sound... just my own frame. Where to?'], ['okafor', 'Link the relay on the crater rim, then Helios Mine. Kroll is there. Finish it.']],
    r2: [['mira', 'An ore ship, broken in half. Wrecks everywhere round it.'], ['okafor', 'It missed the mass driver. So did everyone who came for it. Stay sharp.']],
    r3: 'Big heat signature in the pit ahead. That is the Thurible.',
    outpost: ['Directorate barrier across the haul road.', 'Two generators feed it, on your side. Knock them both out.'],
    barrier: ['THE HAUL ROAD IS OPEN', ['Barrier is down. The pit is past the mine.', 'She is waiting for you, Kestrel.']],
    relay: 'LINK THE RIM RELAY', push: 'PUSH ON PAST THE FREIGHTER',
    uplink: ['Uplink complete. Lose your frame and we drop a fresh one here.', 'Extraction is past the freighter and the mine. Kroll is waiting.'],
    escort: ['GET THE WALKER PAST THE FREIGHTER', 'There is a walker moving by the freighter. Raven’s!', ['Salvage walker. Its crew is low on air and it carries a supply cache.', 'Escort it through, Kestrel. Their patrols will go for it.']],
    lost: ['We lost the walker. Damn it.', 'Keep moving, Kestrel. Nothing more you can do for them.'],
    cloud: [['mira', 'The Earth just went behind the rim. It is black out here.'], ['okafor', 'Their eyes are as blind as yours. Use it.']],
    hide: 'INSIDE THE DUST · THEY CANNOT SEE YOU',
    halcyon: 'Halcyon passing over you. We can cover you as far as the craters.',
    wreckBox: 'BLACK BOX',
    okaforDown: ['The Thurible is down and Kroll punched out. Again.', 'Extraction beacon is lit. Get to the gold light, Kestrel.'],
  },
};

export const STAGES: StageDef[] = [DRY_SEA, WHITE_SHELF, GREEN_DARK, FALLEN_CITY, CYLINDER, MARE_NOCTIS];
/** The stage being played (set before a Game is built). */
export let ST: StageDef = DRY_SEA;
/** Named stretches of the stage, announced as the player enters them. */
export let AREAS = DRY_SEA.areas;
export function setStage(i: number) { ST = STAGES[Math.max(0, Math.min(STAGES.length - 1, i))] ?? DRY_SEA; AREAS = ST.areas; }
export const stageIndex = () => STAGES.indexOf(ST);
