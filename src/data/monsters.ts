import { beastRows } from './itembook';

export type MonsterShape = 'slime' | 'beast' | 'humanoid' | 'imp' | 'golem' | 'wraith' | 'toad' | 'boss' | 'colossus' | 'horror' | 'brute' | 'bird' | 'crawler' | 'treeling' | 'serpent' | 'shell' | 'wisp' | 'ram' | 'captain' | 'urchin' | 'crab' | 'stag' | 'bear' | 'snapper' | 'pike' | 'moth' | 'newt' | 'salamander' | 'warlord' | 'hare' | 'brock' | 'cairn' | 'yoke';

/**
 * How a kind fights beyond "walk up and hit": `pack` kin within earshot join the fight when one is struck;
 * `skittish` ones bolt at low health and come back a little mended; `ambush` ones lie hidden until someone steps
 * close, then strike first and hard; `shield` ones guard their front except right after they swing; `mend` ones
 * channel heals on wounded kin; `burrow` ones dive underground and burst out next to their quarry; `leap` ones mark
 * their quarry's spot on the ground and crash down on it a moment later; `scorch` ones leave a trail of embers that
 * catch after a breath and burn whoever stands in them, and dart through their quarry to lay one under its feet;
 * `hurl` ones heave a boulder overhead while a lane through their quarry's spot lights up on the ground, then send it
 * rolling down the lane: whoever is still in it is flattened (step out to the side).
 * Monsters 6 (the Greenwood): `swoop` ones take wing in a fight (no blow reaches them up there), circle their quarry,
 * mark its spot on the ground and dive on it, then stay grounded a while (longer, and winded, after a miss); `web`
 * ones spit a glob at their quarry's spot that lands as a web: it slows whoever walks in it, and their bite is worse on
 * prey caught in their silk (walk out); `root` ones sleep as stumps until someone passes close, then wake with their
 * roots creeping in around them: whoever is still inside the ring when it closes is held fast for a moment.
 * Monsters 7 (the outer zones): `drag` ones churn a whirl of silt round themselves that pulls everyone in it toward their
 * jaws, then snap: walk out of the whirl (standing still, you are drawn in); `smoke` ones draw a breath and belch a bank
 * of choking smoke round themselves, and blows find them poorly while they stand in it: back out and let them come;
 * `split` ones crack when badly hurt and burst into two lesser halves when slain (the halves melt away if left alone).
 * Realm 2.0 (map2 §2.12, reusable by every land): `charge` ones paw the ground while a line marks their path, then run
 * it headlong, striking whoever is still in it, and stand stunned a while if the line ends on a rock or a trunk (step
 * aside; better, with something solid at your back); `rally` ones, at half health, sound a call for their kin (`rally`
 * on the def): a blow breaks the call, else their kin come running from the marked spots. Land C: `volley` ones curl up
 * while spokes light up round them (one through their quarry), then loose spines down every spoke (stand in a gap, or
 * out of reach; every third volley a second set fills the gaps a moment later: step onto a spent spoke); `surge` ones
 * drum up a wave that sweeps the ground from their quarry's side, breaking round them: shelter in the dry lee behind
 * them, or get clear to the side (every third, the backwash rolls back the other way: change sides). Land E: `sweep`
 * ones lower their head while an arc lights up in front of them, then sweep it: stand behind them, or out of reach;
 * `thorns` ones bristle (a flash), then for a while every close blow on them pricks the striker back: step off and
 * wait it out, or strike from afar. Land B: `shellup` ones shut their shell each time they have lost some health (a glint): blows
 * glance off it and it does not bite while shut; every third shutting of a fight it opens with a snap at everyone
 * close (a ring fills round it first: step out); `lunge` ones sink out of sight while ripples ring their quarry's spot,
 * then burst up through it: be out of the ripples when they break (every third, a wider ring).
 * Land D: `dust` ones shed a wide ring of clinging dust as they drift back, all but the pool of light under their lamp:
 * keep up with the lamp, or get out of the ring; `thrum` ones swell their throat, then a pulse rolls out over the ground
 * and throws back whoever it reaches, but it stops at anything solid: put a trunk or a rock between, or run clear.
 * Land G: `ringfire` ones run a circle round their quarry and the ground inside burns when they close it: stand in their
 * way to trip them, or get out of it; `banner` ones plant a banner under which blows on them and their kin land for
 * half: stand at its foot to pull it down, or draw them out from under it.
 * The wild between the towns (docs/design/wild2.md): `wary` ones put their ears up in turn and bolt, herd and all, from
 * whoever moves meanwhile; `pilfer` ones run for their hole with what they carry: cut them off; `cairn` ones are a heap of
 * stones by day, and hunt by night.
 */
export type MonsterBehavior = 'pack' | 'skittish' | 'ambush' | 'shield' | 'mend' | 'burrow' | 'leap' | 'scorch' | 'hurl' | 'swoop' | 'web' | 'root' | 'drag' | 'smoke' | 'split' | 'charge' | 'rally' | 'volley' | 'surge' | 'sweep' | 'thorns' | 'shellup' | 'lunge' | 'dust' | 'thrum' | 'ringfire' | 'banner' | 'wary' | 'pilfer' | 'cairn' | 'yoked';

/** A good a beast may leave. `own`: only players get the row (what gatherers bring; monster-lore.md §3.1). */
export interface DropRow {
  id: string;
  chance: number;
  min: number;
  max: number;
  own?: true;
  /** Of the item book (itembook.ts BookRow): rolled on dice of its own, for players and adventurers (game/bookdrops.ts). */
  late?: number;
}

export interface MonsterDef {
  id: string;
  name: string;
  shape: MonsterShape;
  color: string;
  accent: string;
  zone: number; // zone index
  levelOffset: number; // relative within zone
  hpMul: number;
  dmgMul: number;
  speed: number; // tiles/sec
  aggro: number; // tiles, 0 = passive
  ranged?: boolean;
  /** Its trade good first. */
  drops: DropRow[];
  /** One or two bases (items.ts DROP_BASES) its gear leans to (loot.ts LEAN). */
  lean?: string[];
  /** The unique of the general pool its elites may carry (a named beast: itself), for players. a signature unique (`regional`, data/uniques.ts) falls its own way (regionals.ts). */
  carry?: string;
  size?: number;
  behavior?: MonsterBehavior;
  /** Only found at monster camps (never placed by the world's ordinary spawners). */
  campOnly?: boolean;
  /** A camp-only kind that also prowls the Hollow Stair (dungeon.ts; Monsters 5.1). */
  stair?: boolean;
  /**
   * Monsters 6: a kind with haunts of its own (NESTS, placed by World.placeNests on their own stream), never by the
   * zone's ordinary spawners; it needs open sky and ground, so it never prowls the Hollow Stair either. Monsters 7's
   * outer kinds nest too (World.placeOuterNests, world gen step 21).
   */
  nests?: boolean;
  /**
   * Realm 2.0 (map2 §2.12): a kind of the server realm only. Such kinds live in REALM2_MONSTERS, never in MONSTERS, so
   * the solo world's spawners, nests, camps, the Hollow Stair and the adventurers' pools never meet them.
   */
  realm?: 'realm2';
  /** Realm 2.0: the land it belongs to (the map2 sketch letter, e.g. 'A' the Brindle Vale) and its level band there. */
  region?: string;
  band?: readonly [lo: number, hi: number];
  /** Of the wild between the towns (docs/design/wild2.md): haunts by realm/wildhaunts.ts, a trick from src/game/wild/. */
  wild?: true;
  /** Realm 2.0: a regional elite, unique and named (`title`; `name` is what it is, e.g. a hedge captain). */
  regional?: { title: string };
  /** `rally`: the kind its call brings in; `banner`: the kin its banner shields too (an id in MONSTER). */
  rally?: string;
  /** Realm 2.0: what the realm says of it, in a line (under its trick's hint when hovered). */
  lore?: string;
}

export interface ZoneDef {
  id: number;
  name: string;
  minLevel: number;
  maxLevel: number;
  ground: string;
  desc: string;
}

export const ZONES: ZoneDef[] = [
  { id: 0, name: 'Brindlehollow', minLevel: 1, maxLevel: 1, ground: 'town', desc: 'A walled market town. Safe.' },
  { id: 1, name: 'The Greenwood', minLevel: 1, maxLevel: 14, ground: 'grass', desc: 'Old forest around the town.' },
  { id: 2, name: 'Mirefen', minLevel: 13, maxLevel: 28, ground: 'swamp', desc: 'Reeking marsh. Things move under the water.' },
  { id: 3, name: 'The Ashen Reach', minLevel: 27, maxLevel: 44, ground: 'ash', desc: 'Burnt hills that still smoulder.' },
  { id: 4, name: 'The Whitewold', minLevel: 43, maxLevel: 62, ground: 'snow', desc: 'A white silence at the edge of the map.' },
];

export const MONSTERS: MonsterDef[] = [
  // Greenwood
  { id: 'moss_slime', name: 'Moss Slime', shape: 'slime', color: '#6fbf4a', accent: '#3d7a28', zone: 1, levelOffset: 0, hpMul: 0.8, dmgMul: 0.7, speed: 1.4, aggro: 0, behavior: 'scorch', drops: [{ id: 'essence', chance: 0.04, min: 1, max: 1 }, { id: 'herb_dawnpetal', chance: 0.06, min: 1, max: 1, own: true }, { id: 'seed_hearthroot', chance: 0.05, min: 1, max: 1, own: true }], lean: ['ring', 'amulet'] },
  { id: 'boar', name: 'Thornback Boar', shape: 'beast', color: '#7a5236', accent: '#d9d0b0', zone: 1, levelOffset: 3, hpMul: 1.1, dmgMul: 1.0, speed: 2.4, aggro: 0, behavior: 'skittish', drops: [{ id: 'hide', chance: 0.48, min: 1, max: 2 }, { id: 'trap_quill', chance: 0.08, min: 1, max: 1 }], lean: ['helm', 'cuirass'] },
  { id: 'wolf', name: 'Grey Wolf', shape: 'beast', color: '#8a8a90', accent: '#efe9dc', zone: 1, levelOffset: 7, hpMul: 1.0, dmgMul: 1.2, speed: 3.0, aggro: 5, behavior: 'pack', drops: [{ id: 'hide', chance: 0.65, min: 1, max: 2 }], lean: ['boots', 'greaves'] },
  { id: 'bandit', name: 'Hedge Bandit', shape: 'humanoid', color: '#5a4a3a', accent: '#a33', zone: 1, levelOffset: 10, hpMul: 1.2, dmgMul: 1.1, speed: 2.3, aggro: 5, behavior: 'shield', drops: [{ id: 'ore_copper', chance: 0.16, min: 1, max: 2, own: true }, { id: 'leather_barktan', chance: 0.07, min: 1, max: 1 }, { id: 'food_minnow', chance: 0.1, min: 1, max: 1 }, { id: 'snare_braided', chance: 0.015, min: 1, max: 1 }], lean: ['sword', 'shield'], carry: 'u_hearthstride' },
  { id: 'thicket_whelp', name: 'Thicket Whelp', shape: 'beast', color: '#6b5a34', accent: '#b8d07a', zone: 1, levelOffset: 4, hpMul: 0.8, dmgMul: 0.9, speed: 3.0, aggro: 5, behavior: 'pack', campOnly: true, drops: [{ id: 'hide', chance: 0.4, min: 1, max: 1 }, { id: 'herb_dawnpetal', chance: 0.08, min: 1, max: 1, own: true }], lean: ['gauntlets'], size: 0.8 },
  // Monsters 6: the Greenwood's own haunts (NESTS below), from the walls out to its far edge
  { id: 'bramblekite', name: 'Bramblekite', shape: 'bird', color: '#8a5a34', accent: '#e9d29a', zone: 1, levelOffset: 2, hpMul: 0.75, dmgMul: 1.0, speed: 2.6, aggro: 0, behavior: 'swoop', nests: true, drops: [{ id: 'kite_pinion', chance: 0.5, min: 1, max: 2 }, { id: 'trap_quill', chance: 0.07, min: 1, max: 1 }], lean: ['bow'], size: 0.8 },
  { id: 'mossweaver', name: 'Mossweaver', shape: 'crawler', color: '#4f6a3a', accent: '#e6e8d6', zone: 1, levelOffset: 5, hpMul: 0.95, dmgMul: 1.05, speed: 2.2, aggro: 3, behavior: 'web', nests: true, drops: [{ id: 'weaver_silk', chance: 0.5, min: 1, max: 2 }, { id: 'kite_pinion', chance: 0.05, min: 1, max: 1 }], lean: ['gauntlets'], size: 0.85 },
  { id: 'snagroot', name: 'Snagroot', shape: 'treeling', color: '#6b5034', accent: '#7fae4a', zone: 1, levelOffset: 8, hpMul: 1.4, dmgMul: 1.0, speed: 1.4, aggro: 0, behavior: 'root', nests: true, drops: [{ id: 'log_pine', chance: 0.5, min: 1, max: 2 }, { id: 'log_oak', chance: 0.15, min: 1, max: 1 }, { id: 'herb_dawnpetal', chance: 0.12, min: 1, max: 1, own: true }], lean: ['staff', 'axe'], carry: 'u_old_wren', size: 1.0 },
  // Mirefen
  { id: 'toad', name: 'Bloated Mire Toad', shape: 'toad', color: '#7d8b3c', accent: '#d7c35a', zone: 2, levelOffset: 0, hpMul: 1.2, dmgMul: 0.9, speed: 1.6, aggro: 3, behavior: 'burrow', drops: [{ id: 'hide', chance: 0.36, min: 1, max: 2 }, { id: 'herb_mirewort', chance: 0.05, min: 1, max: 1, own: true }, { id: 'fish_trout', chance: 0.05, min: 1, max: 1, own: true }], lean: ['helm', 'cuirass'] },
  { id: 'lurker', name: 'Bog Lurker', shape: 'wraith', color: '#3f5a4a', accent: '#9fe0a0', zone: 2, levelOffset: 5, hpMul: 1.0, dmgMul: 1.2, speed: 2.4, aggro: 5, behavior: 'ambush', drops: [{ id: 'essence', chance: 0.35, min: 1, max: 2 }, { id: 'mote_bright', chance: 0.03, min: 1, max: 1, own: true }], lean: ['ring', 'amulet'], carry: 'u_grieving_lantern' },
  { id: 'husk', name: 'Rotting Husk', shape: 'humanoid', color: '#6b6f4a', accent: '#c9c08a', zone: 2, levelOffset: 10, hpMul: 1.4, dmgMul: 1.1, speed: 1.8, aggro: 4, behavior: 'pack', drops: [{ id: 'essence', chance: 0.37, min: 1, max: 2 }, { id: 'ore_iron', chance: 0.1, min: 1, max: 2, own: true }, { id: 'bar_iron', chance: 0.02, min: 1, max: 1, own: true }, { id: 'seed_moonbarley', chance: 0.06, min: 1, max: 1, own: true }], lean: ['sword', 'axe'], carry: 'u_mournspike' },
  { id: 'mud_gulper', name: 'Mud Gulper', shape: 'toad', color: '#4b4a30', accent: '#9bd06a', zone: 2, levelOffset: 6, hpMul: 1.3, dmgMul: 1.1, speed: 1.8, aggro: 4, behavior: 'ambush', campOnly: true, drops: [{ id: 'hide', chance: 0.3, min: 1, max: 2 }, { id: 'trap_mirevole', chance: 0.16, min: 1, max: 1 }, { id: 'essence', chance: 0.08, min: 1, max: 1 }], lean: ['shield', 'gauntlets'], size: 1.1 },
  // Monsters 5.0: drops and strength mirror the Bog Lurker it replaced in the Gulper Wallow (the camp's economy is unchanged)
  { id: 'fen_leaper', name: 'Fen Leaper', shape: 'toad', color: '#5e7a52', accent: '#e8d36a', zone: 2, levelOffset: 6, hpMul: 1.0, dmgMul: 1.2, speed: 2.2, aggro: 5, behavior: 'leap', campOnly: true, stair: true, drops: [{ id: 'essence', chance: 0.27, min: 1, max: 2 }, { id: 'hide', chance: 0.18, min: 1, max: 1 }, { id: 'herb_mirewort', chance: 0.08, min: 1, max: 1, own: true }], lean: ['boots', 'greaves'], size: 0.9 },
  // Monsters 7: the Mirefen's own haunts (NESTS below), at the water's edge
  { id: 'siltcoil', name: 'Siltcoil', shape: 'serpent', color: '#6a5f34', accent: '#e0cf62', zone: 2, levelOffset: 4, hpMul: 1.15, dmgMul: 1.1, speed: 1.7, aggro: 4, behavior: 'drag', nests: true, drops: [{ id: 'coil_skin', chance: 0.46, min: 1, max: 1 }, { id: 'essence', chance: 0.3, min: 1, max: 2 }, { id: 'fish_pike', chance: 0.03, min: 1, max: 1, own: true }], lean: ['bow', 'gauntlets'], carry: 'u_bramblecoat', size: 1.05 },
  { id: 'fen_tender', name: 'Fen Tender', shape: 'wraith', color: '#4f6b5a', accent: '#c8f0a0', zone: 2, levelOffset: 7, hpMul: 0.9, dmgMul: 0.8, speed: 2.0, aggro: 5, ranged: true, behavior: 'mend', campOnly: true, drops: [{ id: 'essence', chance: 0.28, min: 1, max: 2 }, { id: 'herb_mirewort', chance: 0.15, min: 1, max: 2, own: true }, { id: 'mote_bright', chance: 0.01, min: 1, max: 1, own: true }], lean: ['staff', 'amulet'], size: 0.9 },
  // Ashen Reach
  { id: 'imp', name: 'Cinder Imp', shape: 'imp', color: '#d9502b', accent: '#ffd27a', zone: 3, levelOffset: 0, hpMul: 0.9, dmgMul: 1.3, speed: 3.0, aggro: 6, ranged: true, behavior: 'skittish', drops: [{ id: 'cinder', chance: 0.27, min: 1, max: 1 }, { id: 'herb_emberthistle', chance: 0.05, min: 1, max: 1, own: true }, { id: 'mote_bright', chance: 0.01, min: 1, max: 1, own: true }], lean: ['ring', 'amulet'] },
  { id: 'golem', name: 'Ash Golem', shape: 'golem', color: '#5d5a57', accent: '#ff7a3d', zone: 3, levelOffset: 6, hpMul: 2.0, dmgMul: 1.2, speed: 1.5, aggro: 4, behavior: 'ambush', drops: [{ id: 'cinder', chance: 0.46, min: 1, max: 2 }, { id: 'ore_cobalt', chance: 0.07, min: 1, max: 2, own: true }], lean: ['cuirass', 'shield'], carry: 'u_cairnward', size: 1.3 },
  { id: 'raider', name: 'Ashen Raider', shape: 'humanoid', color: '#3a3330', accent: '#ff7a3d', zone: 3, levelOffset: 11, hpMul: 1.3, dmgMul: 1.3, speed: 2.6, aggro: 6, behavior: 'pack', drops: [{ id: 'cinder', chance: 0.2, min: 1, max: 1 }, { id: 'leather_smoke', chance: 0.025, min: 1, max: 1 }, { id: 'food_pike', chance: 0.03, min: 1, max: 1 }, { id: 'pot_heal_3', chance: 0.008, min: 1, max: 1 }, { id: 'bar_cobalt', chance: 0.008, min: 1, max: 1, own: true }], lean: ['sword', 'axe'], carry: 'u_whisperwillow' },
  { id: 'ember_skulk', name: 'Ember Skulk', shape: 'imp', color: '#7a2e24', accent: '#ffb35a', zone: 3, levelOffset: 4, hpMul: 0.85, dmgMul: 1.2, speed: 3.3, aggro: 6, ranged: true, behavior: 'skittish', campOnly: true, drops: [{ id: 'cinder', chance: 0.24, min: 1, max: 1 }, { id: 'crop_cinderpepper', chance: 0.06, min: 1, max: 1, own: true }, { id: 'seed_cinderpepper', chance: 0.06, min: 1, max: 1, own: true }], lean: ['gauntlets', 'bow'], size: 0.9 },
  // Monsters 5.0: drops and strength mirror the Cinder Imp it replaced in the Cinder Den
  { id: 'kindlehound', name: 'Kindlehound', shape: 'beast', color: '#4a2a22', accent: '#ff8a3d', zone: 3, levelOffset: 3, hpMul: 0.9, dmgMul: 1.3, speed: 2.8, aggro: 6, behavior: 'scorch', campOnly: true, drops: [{ id: 'cinder', chance: 0.26, min: 1, max: 1 }, { id: 'trap_emberpelt', chance: 0.05, min: 1, max: 1 }], lean: ['boots', 'greaves'], size: 0.9 },
  // Monsters 5.1: drops and strength mirror the Ember Skulk whose place it takes in some of the Cinder Den's musters
  { id: 'slagheaver', name: 'Slagheaver', shape: 'brute', color: '#4b3b33', accent: '#ff9a3d', zone: 3, levelOffset: 4, hpMul: 0.85, dmgMul: 1.2, speed: 2.1, aggro: 6, behavior: 'hurl', campOnly: true, drops: [{ id: 'cinder', chance: 0.24, min: 1, max: 1 }, { id: 'ore_cobalt', chance: 0.1, min: 1, max: 1, own: true }], lean: ['helm', 'axe'], size: 1.1 },
  // Monsters 7: the Ashen Reach's own haunts (NESTS below)
  { id: 'sootshell', name: 'Sootshell', shape: 'shell', color: '#71533f', accent: '#ff8a3d', zone: 3, levelOffset: 5, hpMul: 1.5, dmgMul: 1.05, speed: 1.4, aggro: 4, behavior: 'smoke', nests: true, drops: [{ id: 'soot_scute', chance: 0.46, min: 1, max: 1 }, { id: 'cinder', chance: 0.3, min: 1, max: 2 }], lean: ['shield', 'helm'], carry: 'u_tallow_crown', size: 1.1 },
  { id: 'cinder_mole', name: 'Cinder Mole', shape: 'beast', color: '#4a3a34', accent: '#ff8a3d', zone: 3, levelOffset: 5, hpMul: 1.1, dmgMul: 1.2, speed: 2.6, aggro: 5, behavior: 'burrow', campOnly: true, drops: [{ id: 'hide', chance: 0.3, min: 1, max: 2 }, { id: 'cinder', chance: 0.3, min: 1, max: 1 }, { id: 'ore_cobalt', chance: 0.05, min: 1, max: 1, own: true }, { id: 'ore_iron', chance: 0.05, min: 1, max: 1, own: true }], lean: ['gauntlets', 'staff'], size: 0.85 },
  // The Whitewold
  { id: 'wraith', name: 'Frost Wraith', shape: 'wraith', color: '#bfe6ff', accent: '#5a8fd1', zone: 4, levelOffset: 0, hpMul: 1.0, dmgMul: 1.4, speed: 2.8, aggro: 6, ranged: true, behavior: 'mend', drops: [{ id: 'frost_shard', chance: 0.27, min: 1, max: 1 }, { id: 'herb_rimebell', chance: 0.03, min: 1, max: 1, own: true }, { id: 'mote_bright', chance: 0.03, min: 1, max: 1, own: true }], lean: ['amulet', 'staff'], carry: 'u_pale_sliver' },
  { id: 'troll', name: 'Rime Troll', shape: 'golem', color: '#8fb6c9', accent: '#e8f6ff', zone: 4, levelOffset: 7, hpMul: 2.2, dmgMul: 1.3, speed: 1.8, aggro: 5, behavior: 'leap', drops: [{ id: 'frost_shard', chance: 0.47, min: 1, max: 2 }, { id: 'log_iron', chance: 0.08, min: 1, max: 1, own: true }, { id: 'fish_glow', chance: 0.03, min: 1, max: 1, own: true }, { id: 'hide', chance: 0.06, min: 1, max: 3 }], lean: ['sword', 'axe'], carry: 'u_mournspike', size: 1.4 },
  { id: 'stalker', name: 'Snow Stalker', shape: 'beast', color: '#e8eef2', accent: '#6a7d8a', zone: 4, levelOffset: 13, hpMul: 1.2, dmgMul: 1.5, speed: 3.4, aggro: 7, behavior: 'ambush', drops: [{ id: 'hide', chance: 0.44, min: 1, max: 3 }, { id: 'frost_shard', chance: 0.32, min: 1, max: 1 }, { id: 'essence', chance: 0.07, min: 1, max: 1 }, { id: 'trap_rimedown', chance: 0.015, min: 1, max: 1 }], lean: ['bow', 'boots'], carry: 'u_hearthstride' },
  { id: 'drift_lurker', name: 'Drift Lurker', shape: 'beast', color: '#c9d6e3', accent: '#3d5a78', zone: 4, levelOffset: 8, hpMul: 1.2, dmgMul: 1.5, speed: 3.2, aggro: 5, behavior: 'ambush', campOnly: true, drops: [{ id: 'hide', chance: 0.4, min: 1, max: 2 }, { id: 'frost_shard', chance: 0.3, min: 1, max: 1 }, { id: 'fish_glow', chance: 0.04, min: 1, max: 1, own: true }], lean: ['boots', 'gauntlets'] },
  // Monsters 5.1: drops and strength mirror the Drift Lurker whose place it takes in some of the Rime Lair's musters
  { id: 'snowheaver', name: 'Snowheaver', shape: 'brute', color: '#dfe8ee', accent: '#6f93b3', zone: 4, levelOffset: 8, hpMul: 1.2, dmgMul: 1.5, speed: 2.3, aggro: 5, behavior: 'hurl', campOnly: true, drops: [{ id: 'frost_shard', chance: 0.27, min: 1, max: 1 }, { id: 'hide', chance: 0.35, min: 1, max: 2 }, { id: 'ore_star', chance: 0.05, min: 1, max: 1, own: true }], lean: ['helm', 'greaves'], carry: 'u_tallow_crown', size: 1.15 },
  // Monsters 7: the Whitewold's own haunts (NESTS below); its halves are made from it when it dies (behaviors.ts halfDef)
  { id: 'hoarwisp', name: 'Hoarwisp', shape: 'wisp', color: '#7fb4e6', accent: '#effbff', zone: 4, levelOffset: 6, hpMul: 0.9, dmgMul: 1.25, speed: 2.4, aggro: 5, behavior: 'split', nests: true, drops: [{ id: 'frost_shard', chance: 0.32, min: 1, max: 2 }, { id: 'herb_rimebell', chance: 0.035, min: 1, max: 1, own: true }, { id: 'mote_bright', chance: 0.05, min: 1, max: 1, own: true }], lean: ['ring'], carry: 'u_grieving_lantern', size: 0.95 },
  { id: 'rime_bulwark', name: 'Rime Bulwark', shape: 'golem', color: '#7d97a8', accent: '#d8f0ff', zone: 4, levelOffset: 9, hpMul: 1.7, dmgMul: 1.1, speed: 1.7, aggro: 5, behavior: 'shield', campOnly: true, drops: [{ id: 'frost_shard', chance: 0.4, min: 1, max: 2 }, { id: 'ore_star', chance: 0.06, min: 1, max: 1, own: true }, { id: 'bar_star', chance: 0.01, min: 1, max: 1, own: true }], lean: ['shield', 'cuirass'], size: 1.15 },
];

/**
 * Realm 2.0's own kinds (map2 §2.12: one signature monster and one regional elite per land), region-tagged. Not in
 * MONSTERS: nothing in the solo game places them; Realm 2.0's chunk content (R1.3) spawns them by `region` and `band`
 * (game/regionals.ts spawnRealm2). Content ids are immutable once released.
 */
export const REALM2_MONSTERS: MonsterDef[] = [
  // Land A, the Brindle Vale (band 1-12): its signature beast on the east bank and under the Fell, and its hedge captain
  { id: 'stonebrow_ram', name: 'Stonebrow Ram', shape: 'ram', color: '#d6c9a8', accent: '#aaa396', zone: 1, levelOffset: 6, hpMul: 1.3, dmgMul: 1.05, speed: 2.2, aggro: 4, behavior: 'charge', realm: 'realm2', region: 'A', band: [4, 12], drops: [{ id: 'hide', chance: 0.5, min: 1, max: 2 }, { id: 'st_fieldstone', chance: 0.3, min: 1, max: 2, own: true }], lean: ['helm', 'shield'], size: 1.2 },
  { id: 'wat_coppersmile', name: 'Hedge Captain', shape: 'captain', color: '#4e5a34', accent: '#d98a4a', zone: 1, levelOffset: 13, hpMul: 3.6, dmgMul: 1.3, speed: 2.4, aggro: 6, behavior: 'rally', rally: 'bandit', realm: 'realm2', region: 'A', band: [14, 14], regional: { title: 'Wat Coppersmile' }, drops: [{ id: 'hide', chance: 0.6, min: 1, max: 2 }, { id: 'ore_copper', chance: 0.5, min: 1, max: 3 }], carry: 'u_hearthstride', size: 1.3 },
  // Land C, Gullwick Shore (band 1-12, heath and sea cliffs): its signature urchin of the shingle and the cliff-foot
  // pools, and the old tide crab of its sea cliffs
  { id: 'shingle_urchin', name: 'Shingle Urchin', shape: 'urchin', color: '#5b3d63', accent: '#ead08a', zone: 1, levelOffset: 5, hpMul: 1.15, dmgMul: 1.0, speed: 1.7, aggro: 4, behavior: 'volley', realm: 'realm2', region: 'C', band: [4, 12], drops: [{ id: 'fish_minnow', chance: 0.45, min: 1, max: 2 }, { id: 'trap_quill', chance: 0.2, min: 1, max: 1 }, { id: 'essence', chance: 0.05, min: 1, max: 1 }], lean: ['ring'], size: 1.05 },
  { id: 'old_clatterjack', name: 'Tide Crab', shape: 'crab', color: '#b4543a', accent: '#f2dcae', zone: 1, levelOffset: 13, hpMul: 3.8, dmgMul: 1.25, speed: 2.0, aggro: 6, behavior: 'surge', realm: 'realm2', region: 'C', band: [14, 14], regional: { title: 'Old Clatterjack' }, drops: [{ id: 'fish_minnow', chance: 0.6, min: 1, max: 3 }, { id: 'ore_copper', chance: 0.5, min: 1, max: 3 }], carry: 'u_grieving_lantern', size: 1.45 },
  // Land E, Briarholt (band 13-28, oak and briar woods): its signature stag of the oakwood glades, and the old briar
  // bear of its thickets
  { id: 'hollin_stag', name: 'Hollin Stag', shape: 'stag', color: '#8a5a36', accent: '#e8dcb8', zone: 2, levelOffset: 8, hpMul: 1.2, dmgMul: 1.1, speed: 2.6, aggro: 4, behavior: 'sweep', realm: 'realm2', region: 'E', band: [16, 28], drops: [{ id: 'hide', chance: 0.6, min: 1, max: 2 }, { id: 'log_oak', chance: 0.2, min: 1, max: 1, own: true }, { id: 'herb_mirewort', chance: 0.1, min: 1, max: 1, own: true }], lean: ['boots', 'bow'], size: 1.3 },
  { id: 'hackthorn', name: 'Briar Bear', shape: 'bear', color: '#4a3424', accent: '#9bc25a', zone: 2, levelOffset: 15, hpMul: 3.8, dmgMul: 1.3, speed: 2.2, aggro: 6, behavior: 'thorns', realm: 'realm2', region: 'E', band: [30, 30], regional: { title: 'Hackthorn' }, drops: [{ id: 'hide', chance: 0.8, min: 2, max: 4 }, { id: 'essence', chance: 0.4, min: 1, max: 2 }], carry: 'u_bramblecoat', size: 1.5 },
  // Land B, the Sallowmere Levels (band 1-12, fen and delta): its signature snapper of the reed banks
  { id: 'reedback_snapper', name: 'Reedback Snapper', shape: 'snapper', color: '#5f6b3a', accent: '#c9d27a', zone: 1, levelOffset: 5, hpMul: 1.2, dmgMul: 1.05, speed: 1.6, aggro: 4, behavior: 'shellup', realm: 'realm2', region: 'B', band: [4, 12], drops: [{ id: 'hide', chance: 0.4, min: 1, max: 1 }, { id: 'fish_minnow', chance: 0.3, min: 1, max: 2 }, { id: 'herb_dawnpetal', chance: 0.12, min: 1, max: 1, own: true }], lean: ['shield'], size: 1.05 },
  // and the old delta pike of its channels
  { id: 'gristlejaw', name: 'Delta Pike', shape: 'pike', color: '#5d7468', accent: '#e8e0b0', zone: 1, levelOffset: 13, hpMul: 3.6, dmgMul: 1.25, speed: 2.4, aggro: 6, behavior: 'lunge', realm: 'realm2', region: 'B', band: [14, 14], regional: { title: 'Gristlejaw' }, drops: [{ id: 'fish_trout', chance: 0.6, min: 1, max: 3 }, { id: 'hide', chance: 0.5, min: 1, max: 2 }], size: 1.4, carry: 'u_undertooth' },
  // Land D, the Mirefen (band 13-28, fen): its signature moth, a lamp hung under its body, and the old drumming newt
  { id: 'lampmoth', name: 'Lampmoth', shape: 'moth', color: '#8f86a8', accent: '#ffe08a', zone: 2, levelOffset: 6, hpMul: 1.05, dmgMul: 1.1, speed: 2.4, aggro: 4, behavior: 'dust', realm: 'realm2', region: 'D', band: [16, 28], lore: 'Ferrymen used to steer by them. The fen kept the ferrymen.', drops: [{ id: 'weaver_silk', chance: 0.42, min: 1, max: 2 }, { id: 'essence', chance: 0.33, min: 1, max: 2 }, { id: 'mote_bright', chance: 0.05, min: 1, max: 1, own: true }], lean: ['amulet', 'staff'], size: 1.15 },
  { id: 'thrumgill', name: 'Drumming Newt', shape: 'newt', color: '#3f6f62', accent: '#f0a24a', zone: 2, levelOffset: 15, hpMul: 3.8, dmgMul: 1.25, speed: 2.0, aggro: 6, behavior: 'thrum', realm: 'realm2', region: 'D', band: [30, 30], regional: { title: 'Thrumgill' }, lore: 'On still nights Mirefen counts his beats. Nobody likes it when he stops.', drops: [{ id: 'essence', chance: 0.7, min: 1, max: 3 }, { id: 'hide', chance: 0.7, min: 1, max: 3 }], carry: 'u_mournspike', size: 1.5 },
  // Land G, the Ashen Reach (band 27-44, ash hills): its signature salamander, and the warlord of the raiders
  { id: 'ashrunner', name: 'Ashrunner', shape: 'salamander', color: '#3b3436', accent: '#ff8a3d', zone: 3, levelOffset: 8, hpMul: 1.15, dmgMul: 1.2, speed: 3.0, aggro: 5, behavior: 'ringfire', realm: 'realm2', region: 'G', band: [30, 44], lore: 'It never bites first. It draws a line round you and lets the hill do it.', drops: [{ id: 'cinder', chance: 0.42, min: 1, max: 2 }, { id: 'hide', chance: 0.38, min: 1, max: 2 }, { id: 'herb_emberthistle', chance: 0.06, min: 1, max: 2, own: true }], lean: ['boots', 'gauntlets'], size: 1.2 },
  { id: 'ashbanner_vell', name: 'Raider Warlord', shape: 'warlord', color: '#4a3a38', accent: '#d8482e', zone: 3, levelOffset: 19, hpMul: 3.8, dmgMul: 1.3, speed: 2.5, aggro: 6, behavior: 'banner', rally: 'raider', realm: 'realm2', region: 'G', band: [46, 46], regional: { title: 'Ashbanner Vell' }, lore: 'She has lost every fight she had without the banner. Both of them.', drops: [{ id: 'cinder', chance: 0.9, min: 2, max: 4 }, { id: 'ore_cobalt', chance: 0.6, min: 1, max: 3 }], carry: 'u_whisperwillow', size: 1.35 },
  // The wild between the towns (docs/design/wild2.md). Land C, the heath over the cliffs: the hares of the whins
  { id: 'whinhare', name: 'Whinhare', shape: 'hare', color: '#a58a5c', accent: '#f0e6cf', zone: 1, levelOffset: 5, hpMul: 0.7, dmgMul: 0.75, speed: 2.5, aggro: 0, behavior: 'wary', wild: true, realm: 'realm2', region: 'C', band: [4, 12], lore: 'It cannot see you. It can see you move, which it says is worse.', drops: [{ id: 'hide', chance: 0.42, min: 1, max: 1 }, { id: 'herb_dawnpetal', chance: 0.12, min: 1, max: 1, own: true }], lean: ['boots'], size: 0.8 },
  // land E, the deep wood: the badger with something in its jaws. Land H: the odd cairn
  { id: 'filchbrock', name: 'Filchbrock', shape: 'brock', color: '#6d675c', accent: '#ece4d0', zone: 2, levelOffset: 4, hpMul: 1.0, dmgMul: 1.15, speed: 2.2, aggro: 0, behavior: 'pilfer', wild: true, realm: 'realm2', region: 'E', band: [16, 28], lore: 'It is carrying something home. It has been carrying something home all its life.', drops: [{ id: 'hide', chance: 0.5, min: 1, max: 2 }, { id: 'herb_mirewort', chance: 0.1, min: 1, max: 1, own: true }], lean: ['gauntlets'], size: 0.95 },
  { id: 'cairnback', name: 'Cairnback', shape: 'cairn', color: '#7c7c79', accent: '#b9c4a0', zone: 3, levelOffset: 13, hpMul: 1.9, dmgMul: 1.35, speed: 1.7, aggro: 0, behavior: 'cairn', wild: true, realm: 'realm2', region: 'H', band: [40, 52], lore: 'By day it marks the way. By night it is the reason you need the way marked.', drops: [{ id: 'cinder', chance: 0.44, min: 1, max: 2 }, { id: 'st_fieldstone', chance: 0.3, min: 1, max: 2, own: true }, { id: 'ore_cobalt', chance: 0.08, min: 1, max: 1, own: true }], lean: ['shield'], carry: 'u_cairnward', size: 1.3 },
  // land G: two old draught beasts nobody ever came to unhitch
  { id: 'slagyoke', name: 'Slagyoke', shape: 'yoke', color: '#5b4a40', accent: '#9a8f86', zone: 3, levelOffset: 8, hpMul: 1.45, dmgMul: 1.2, speed: 2.1, aggro: 5, behavior: 'yoked', wild: true, realm: 'realm2', region: 'G', band: [30, 42], lore: 'They were hitched for a day of hauling. Nobody has come to say the day is over.', drops: [{ id: 'hide', chance: 0.5, min: 1, max: 3 }, { id: 'bar_cobalt', chance: 0.05, min: 1, max: 1, own: true }], lean: ['greaves'], size: 1.35 },
];

/**
 * One object shape for every kind (optional fields there, `undefined`): the monsters' tick reads a few fields of the kind
 * of each of thousands of monsters, and with a shape per set of fields every such read had to look for its place anew.
 */
const wholeKind = (d: MonsterDef): MonsterDef => {
  const w: { [K in keyof Required<MonsterDef>]: MonsterDef[K] } = {
    behavior: d.behavior, aggro: d.aggro, speed: d.speed, ranged: d.ranged, id: d.id, name: d.name, shape: d.shape, color: d.color, accent: d.accent,
    zone: d.zone, levelOffset: d.levelOffset, hpMul: d.hpMul, dmgMul: d.dmgMul, drops: d.drops, lean: d.lean, carry: d.carry, size: d.size,
    campOnly: d.campOnly, stair: d.stair, nests: d.nests, realm: d.realm, region: d.region, band: d.band, regional: d.regional, rally: d.rally, wild: d.wild, lore: d.lore,
  };
  return w as MonsterDef;
};
for (const list of [MONSTERS, REALM2_MONSTERS]) list.forEach((d, i) => (list[i] = wholeKind(d)));

// the item book's parts, after every older row of their beast
for (const d of [...MONSTERS, ...REALM2_MONSTERS]) if (beastRows(d.id).length) d.drops = [...d.drops, ...beastRows(d.id)];

export const MONSTER: Record<string, MonsterDef> = Object.fromEntries([...MONSTERS, ...REALM2_MONSTERS].map((m) => [m.id, m]));

/**
 * Monsters 6: the haunts of the kinds that nest (MonsterDef.nests), placed after everything else in the world (World
 * placeNests, own stream): `n` haunts each, at the levels `lo`..`hi` the distance from town gives, `max` alive at each.
 * `near`: how many of them may sit in the gentle ring just outside the walls (passive kinds only).
 */
export interface NestDef {
  id: string;
  lo: number;
  hi: number;
  n: number;
  max: number;
  near?: number;
}
export const NESTS: NestDef[] = [
  { id: 'bramblekite', lo: 2, hi: 8, n: 7, max: 2, near: 2 },
  { id: 'mossweaver', lo: 6, hi: 11, n: 6, max: 2 },
  { id: 'snagroot', lo: 9, hi: 14, n: 6, max: 2 },
  // Monsters 7: the outer zones' kinds (World.placeOuterNests, step 21: the zone's own level scale)
  { id: 'siltcoil', lo: 15, hi: 27, n: 6, max: 2 },
  { id: 'sootshell', lo: 29, hi: 43, n: 6, max: 2 },
  { id: 'hoarwisp', lo: 45, hi: 61, n: 6, max: 2 },
];
/**
 * Monsters 5.2: lone hurlers out in the open wilds, past the reach of their camps (World.placeOuterNests run again
 * for them, world gen step 24): on roomy ground (a lane needs space to step out of), deeper than the camp's level.
 */
export const HURLER_HAUNTS: NestDef[] = [
  { id: 'slagheaver', lo: 33, hi: 44, n: 5, max: 1 },
  { id: 'snowheaver', lo: 51, hi: 62, n: 5, max: 1 },
];
/** Share of a low-level adventurer's offline kills in the Greenwood that fall on its nesting kinds (Sim catch-up). */
export const NEST_SHARE = 0.2;
/** The same out in the Mirefen, the Ashen Reach and the Whitewold, where the haunts are fewer among more (Monsters 7). */
export const NEST_SHARE_OUTER = 0.12;
/** The catch-up's share of offline kills for a zone's nesting kinds. */
export const nestShare = (zone: number) => (zone === 1 ? NEST_SHARE : NEST_SHARE_OUTER);

/**
 * What a hovered monster's trick is, in a line (Renderer hover badge): how it fights, and how to answer it. Halves of
 * a split kind say so instead.
 */
export const BEHAVIOR_HINTS: Record<MonsterBehavior, string> = {
  pack: 'Hunts in packs: strike one and its kin come running',
  skittish: 'Skittish: bolts when badly hurt, comes back mended',
  ambush: 'Lies in wait and strikes first: scout ahead',
  shield: 'Guards its front: strike from behind or after it swings',
  mend: 'Mends its wounded kin: interrupt it, or fell it first',
  burrow: 'Burrows, then bursts out beside its quarry',
  leap: 'Leaps onto a marked ring: step out before it lands',
  scorch: 'Leaves embers that catch after a breath: step off them',
  hurl: 'Rolls boulders down a lit lane: step out to the side',
  swoop: 'Dives on a marked ring from the air: step out, strike it grounded',
  web: 'Spits slowing webs and bites harder in them: walk out',
  root: 'Its roots close round its feet: step back while they creep',
  drag: 'Its whirl drags you to its jaws: walk out of the silt',
  smoke: 'Belches choking smoke and hides in it: back off, let it come',
  split: 'Cracks when hurt, splits in two when slain',
  charge: 'Paws, then charges down a marked line: step aside, or let it meet a rock',
  rally: 'Sounds a horn for help when hurt: hit it hard to break the call',
  volley: 'Curls up and looses spines down lit spokes: stand between them',
  surge: 'Drums up a sweeping wave: shelter in the dry lee behind it',
  sweep: 'Lowers its antlers and sweeps the ground in front, sometimes rearing to sweep wide: stand behind it',
  thorns: 'Bristles with thorns that prick close blows back: step off until they fall, well off when its ring swells',
  lunge: 'Sinks out of sight while ripples ring your spot, then bursts up there: step out before they break',
  shellup: 'Shuts its shell each time it has been hurt enough, and blows glance off: wait it out, and step clear when its snap ring fills',
  dust: 'Drifts back shedding dust that clings and slows: keep up under its lamp, or get out of the ring',
  thrum: 'Swells its throat, then booms: put a trunk or a rock between you, or run clear of the pulse',
  ringfire: 'Runs a ring of fire round you: stand in its way to trip it, or get out before the ring closes',
  banner: 'Blows land for half under its banner: stand at the pole to pull it down, or draw it away',
  wary: 'Bolts from whatever moves while its ears are up: stand still until they drop. Struck grazing, it leaves more',
  pilfer: 'Runs for its hole with what it carries: stand in its way and it has to fight, unless there is a second hole. A find that gleams is gear',
  cairn: 'A heap of stones by day: blows half glance off, and enough of them get it up. Up, it stamps: step out of the ring',
  yoked: 'Runs with its mate, a chain taut between them: put something solid in its way',
};
export const HALF_HINT = 'Half of a whole: melts away if left alone';

/** Rift bosses, scaled to the zone where the rift opens. Their ids key what they left a player (game/spoils.ts). */
export const RIFT_BOSSES = [
  { id: 'rb_maw', name: 'The Hungering Maw', color: '#7a1f5c', accent: '#ff4fd8' },
  { id: 'rb_veyr', name: 'Veyr, Who Walks Twice', color: '#2a1f5c', accent: '#8a7dff' },
  { id: 'rb_gorrath', name: 'Gorrath the Unmade', color: '#4a2a1a', accent: '#ff9f1a' },
  { id: 'rb_hollowbone', name: 'Sister Hollowbone', color: '#d8d0c0', accent: '#ff3d6e' },
  { id: 'rb_bell', name: 'The Ninth Bell', color: '#3a4a5a', accent: '#a6e4ff' },
];

export function monsterStats(level: number, def: { hpMul: number; dmgMul: number }) {
  return {
    hp: Math.round((30 + level * 14 + Math.pow(level, 1.55) * 2.2) * def.hpMul),
    dmg: (3 + level * 1.6 + Math.pow(level, 1.3) * 0.35) * def.dmgMul,
    armor: Math.round(level * 1.6),
    xp: Math.round((12 + level * 7 + Math.pow(level, 1.6) * 0.8) * (def.hpMul * 0.5 + def.dmgMul * 0.5)),
    gold: Math.round(1 + level * 0.45 + Math.pow(level, 1.2) * 0.06),
  };
}

/** A kind of monster camp: who holds it, who leads it and what the leader kept in the cache. */
export interface CampKind {
  zone: number;
  name: string;
  members: string[];
  leader: string;
  leaderName: string;
  /** Banner cloth/trim colours. */
  cloth: string;
  trim: string;
  cache: { mat: string; min: number; max: number };
  /** Monsters 5.1: in some musters (camps.ts CAMP_ALT_CHANCE) the kind `id` holds the place of the member `slot`. */
  alt?: { slot: string; id: string };
}

export const CAMP_KINDS: CampKind[] = [
  { zone: 1, name: 'Briar Hideout', members: ['thicket_whelp', 'thicket_whelp', 'bandit'], leader: 'bandit', leaderName: 'Briar Captain', cloth: '#4a6a2a', trim: '#d9c27a', cache: { mat: 'hide', min: 2, max: 4 } },
  { zone: 2, name: 'Gulper Wallow', members: ['mud_gulper', 'fen_tender', 'fen_leaper'], leader: 'husk', leaderName: 'Bog Warden', cloth: '#3f5a3a', trim: '#9fe0a0', cache: { mat: 'essence', min: 2, max: 4 } },
  { zone: 3, name: 'Cinder Den', members: ['ember_skulk', 'cinder_mole', 'kindlehound'], leader: 'raider', leaderName: 'Ash Warlord', cloth: '#7a2a1a', trim: '#ffb35a', cache: { mat: 'cinder', min: 2, max: 4 }, alt: { slot: 'ember_skulk', id: 'slagheaver' } },
  { zone: 4, name: 'Rime Lair', members: ['drift_lurker', 'rime_bulwark', 'wraith'], leader: 'troll', leaderName: 'Old Rimeback', cloth: '#3d5a78', trim: '#e8f6ff', cache: { mat: 'frost_shard', min: 2, max: 4 }, alt: { slot: 'drift_lurker', id: 'snowheaver' } },
];
export const CAMP_KIND: Record<number, CampKind> = Object.fromEntries(CAMP_KINDS.map((k) => [k.zone, k]));

/** Chat lines from adventurers, each said on a real camp event. */
export const CAMP_LINES = {
  call: ['It was quieter in {zone} before the {camp}. Who wants it quiet again?', 'I can smell the {camp} from here. Going to do something about it.', '{leader} and the {camp}. I will take {leader}. Somebody take the rest.', 'One {camp}, one of me. I have seen worse sums. Not often.', 'Shield up, chin down. I am going for the {camp}.', 'Heading out to clear the {camp} in {zone}. Coming?', 'The {camp} is still standing. Time somebody knocked it down.', '{leader} has had that {camp} long enough. Clearing it now.', 'Off to the {camp}. {leader} and I have things to discuss.', 'The {camp} again? Fine. Boots on.', '{camp}, {zone}. Who has a spare hour and a sharp edge?', 'If {leader} asks, I am only passing the {camp}. Loudly.', 'Going for the {camp}. Bring food, bring friends, bring a second pair of boots.'],
  clear: ['The {camp} is down, and I still have both ears.', '{leader} did not see us coming. {leader} did not see much after that, either.', 'All quiet at the {camp}. You can walk through {zone} humming now.', 'That was the {camp}. Whoever took my left boot, I want it back.', 'The {camp} is gone. For now. Tell your cousins.', '{camp} cleared! {leader} kept a decent stash.', 'That {leader} hit hard, but the {camp} is ours.', 'Cleared the {camp}. They will be back, they always are.', 'No more {camp}. Mind the ashes.', '{leader} is down and the {camp} is very quiet.', 'The {camp} is empty. {leader} had terrible taste in chairs.', 'One {camp} fewer in {zone}. You are welcome.', 'We knocked, {leader} answered, that was the {camp}.', '{camp}: done. Somebody else can sweep.'],
};
