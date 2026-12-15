export type MonsterShape = 'slime' | 'beast' | 'humanoid' | 'imp' | 'golem' | 'wraith' | 'toad' | 'boss' | 'colossus' | 'horror' | 'brute';

/**
 * How a kind fights beyond "walk up and hit": `pack` kin within earshot join the fight when one is struck;
 * `skittish` ones bolt at low health and come back a little mended; `ambush` ones lie hidden until someone steps
 * close, then strike first and hard; `shield` ones guard their front except right after they swing; `mend` ones
 * channel heals on wounded kin; `burrow` ones dive underground and burst out next to their quarry; `leap` ones mark
 * their quarry's spot on the ground and crash down on it a moment later; `scorch` ones leave a trail of embers that
 * catch after a breath and burn whoever stands in them, and dart through their quarry to lay one under its feet;
 * `hurl` ones heave a boulder overhead while a lane through their quarry's spot lights up on the ground, then send it
 * rolling down the lane: whoever is still in it is flattened (step out to the side).
 */
export type MonsterBehavior = 'pack' | 'skittish' | 'ambush' | 'shield' | 'mend' | 'burrow' | 'leap' | 'scorch' | 'hurl';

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
  drops: { id: string; chance: number; min: number; max: number }[];
  size?: number;
  behavior?: MonsterBehavior;
  /** Only found at monster camps (never placed by the world's ordinary spawners). */
  campOnly?: boolean;
  /** A camp-only kind that also prowls the Hollow Stair (dungeon.ts; Monsters 5.1). */
  stair?: boolean;
  /**
   * Monsters 5.2: a camp-only kind that also roams the open wilds of its zone: this share (0..1) of the zone's
   * ordinary spawners deep enough for it field it instead (world.ts placeSpawners, a stable roll per spot).
   */
  wilds?: number;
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
  { id: 'moss_slime', name: 'Moss Slime', shape: 'slime', color: '#6fbf4a', accent: '#3d7a28', zone: 1, levelOffset: 0, hpMul: 0.8, dmgMul: 0.7, speed: 1.4, aggro: 0, behavior: 'scorch', drops: [{ id: 'essence', chance: 0.04, min: 1, max: 1 }] },
  { id: 'boar', name: 'Thornback Boar', shape: 'beast', color: '#7a5236', accent: '#d9d0b0', zone: 1, levelOffset: 3, hpMul: 1.1, dmgMul: 1.0, speed: 2.4, aggro: 0, behavior: 'skittish', drops: [{ id: 'hide', chance: 0.5, min: 1, max: 2 }] },
  { id: 'wolf', name: 'Grey Wolf', shape: 'beast', color: '#8a8a90', accent: '#efe9dc', zone: 1, levelOffset: 7, hpMul: 1.0, dmgMul: 1.2, speed: 3.0, aggro: 5, behavior: 'pack', drops: [{ id: 'hide', chance: 0.6, min: 1, max: 2 }] },
  { id: 'bandit', name: 'Hedge Bandit', shape: 'humanoid', color: '#5a4a3a', accent: '#a33', zone: 1, levelOffset: 10, hpMul: 1.2, dmgMul: 1.1, speed: 2.3, aggro: 5, behavior: 'shield', drops: [{ id: 'hide', chance: 0.2, min: 1, max: 1 }] },
  { id: 'thicket_whelp', name: 'Thicket Whelp', shape: 'beast', color: '#6b5a34', accent: '#b8d07a', zone: 1, levelOffset: 4, hpMul: 0.8, dmgMul: 0.9, speed: 3.0, aggro: 5, behavior: 'pack', campOnly: true, drops: [{ id: 'hide', chance: 0.4, min: 1, max: 1 }], size: 0.8 },
  // Mirefen
  { id: 'toad', name: 'Bloated Mire Toad', shape: 'toad', color: '#7d8b3c', accent: '#d7c35a', zone: 2, levelOffset: 0, hpMul: 1.2, dmgMul: 0.9, speed: 1.6, aggro: 3, behavior: 'burrow', drops: [{ id: 'hide', chance: 0.4, min: 1, max: 2 }] },
  { id: 'lurker', name: 'Bog Lurker', shape: 'wraith', color: '#3f5a4a', accent: '#9fe0a0', zone: 2, levelOffset: 5, hpMul: 1.0, dmgMul: 1.2, speed: 2.4, aggro: 5, behavior: 'ambush', drops: [{ id: 'essence', chance: 0.35, min: 1, max: 2 }] },
  { id: 'husk', name: 'Rotting Husk', shape: 'humanoid', color: '#6b6f4a', accent: '#c9c08a', zone: 2, levelOffset: 10, hpMul: 1.4, dmgMul: 1.1, speed: 1.8, aggro: 4, behavior: 'pack', drops: [{ id: 'essence', chance: 0.45, min: 1, max: 2 }] },
  { id: 'mud_gulper', name: 'Mud Gulper', shape: 'toad', color: '#4b4a30', accent: '#9bd06a', zone: 2, levelOffset: 6, hpMul: 1.3, dmgMul: 1.1, speed: 1.8, aggro: 4, behavior: 'ambush', campOnly: true, drops: [{ id: 'hide', chance: 0.35, min: 1, max: 2 }, { id: 'essence', chance: 0.15, min: 1, max: 1 }], size: 1.1 },
  // Monsters 5.0: drops and strength mirror the Bog Lurker it replaced in the Gulper Wallow (the camp's economy is unchanged)
  { id: 'fen_leaper', name: 'Fen Leaper', shape: 'toad', color: '#5e7a52', accent: '#e8d36a', zone: 2, levelOffset: 6, hpMul: 1.0, dmgMul: 1.2, speed: 2.2, aggro: 5, behavior: 'leap', campOnly: true, stair: true, drops: [{ id: 'essence', chance: 0.35, min: 1, max: 2 }], size: 0.9 },
  { id: 'fen_tender', name: 'Fen Tender', shape: 'wraith', color: '#4f6b5a', accent: '#c8f0a0', zone: 2, levelOffset: 7, hpMul: 0.9, dmgMul: 0.8, speed: 2.0, aggro: 5, ranged: true, behavior: 'mend', campOnly: true, drops: [{ id: 'essence', chance: 0.4, min: 1, max: 2 }], size: 0.9 },
  // Ashen Reach
  { id: 'imp', name: 'Cinder Imp', shape: 'imp', color: '#d9502b', accent: '#ffd27a', zone: 3, levelOffset: 0, hpMul: 0.9, dmgMul: 1.3, speed: 3.0, aggro: 6, ranged: true, behavior: 'skittish', drops: [{ id: 'cinder', chance: 0.3, min: 1, max: 1 }] },
  { id: 'golem', name: 'Ash Golem', shape: 'golem', color: '#5d5a57', accent: '#ff7a3d', zone: 3, levelOffset: 6, hpMul: 2.0, dmgMul: 1.2, speed: 1.5, aggro: 4, behavior: 'ambush', drops: [{ id: 'cinder', chance: 0.5, min: 1, max: 2 }], size: 1.3 },
  { id: 'raider', name: 'Ashen Raider', shape: 'humanoid', color: '#3a3330', accent: '#ff7a3d', zone: 3, levelOffset: 11, hpMul: 1.3, dmgMul: 1.3, speed: 2.6, aggro: 6, behavior: 'pack', drops: [{ id: 'cinder', chance: 0.25, min: 1, max: 1 }] },
  { id: 'ember_skulk', name: 'Ember Skulk', shape: 'imp', color: '#7a2e24', accent: '#ffb35a', zone: 3, levelOffset: 4, hpMul: 0.85, dmgMul: 1.2, speed: 3.3, aggro: 6, ranged: true, behavior: 'skittish', campOnly: true, drops: [{ id: 'cinder', chance: 0.3, min: 1, max: 1 }], size: 0.9 },
  // Monsters 5.0: drops and strength mirror the Cinder Imp it replaced in the Cinder Den
  { id: 'kindlehound', name: 'Kindlehound', shape: 'beast', color: '#4a2a22', accent: '#ff8a3d', zone: 3, levelOffset: 3, hpMul: 0.9, dmgMul: 1.3, speed: 2.8, aggro: 6, behavior: 'scorch', campOnly: true, drops: [{ id: 'cinder', chance: 0.3, min: 1, max: 1 }], size: 0.9 },
  // Monsters 5.1: drops and strength mirror the Ember Skulk whose place it takes in some of the Cinder Den's musters
  { id: 'slagheaver', name: 'Slagheaver', shape: 'brute', color: '#4b3b33', accent: '#ff9a3d', zone: 3, levelOffset: 4, hpMul: 0.85, dmgMul: 1.2, speed: 2.1, aggro: 6, behavior: 'hurl', campOnly: true, wilds: 0.12, drops: [{ id: 'cinder', chance: 0.3, min: 1, max: 1 }], size: 1.1 },
  { id: 'cinder_mole', name: 'Cinder Mole', shape: 'beast', color: '#4a3a34', accent: '#ff8a3d', zone: 3, levelOffset: 5, hpMul: 1.1, dmgMul: 1.2, speed: 2.6, aggro: 5, behavior: 'burrow', campOnly: true, drops: [{ id: 'cinder', chance: 0.35, min: 1, max: 1 }, { id: 'hide', chance: 0.3, min: 1, max: 1 }], size: 0.85 },
  // The Whitewold
  { id: 'wraith', name: 'Frost Wraith', shape: 'wraith', color: '#bfe6ff', accent: '#5a8fd1', zone: 4, levelOffset: 0, hpMul: 1.0, dmgMul: 1.4, speed: 2.8, aggro: 6, ranged: true, behavior: 'mend', drops: [{ id: 'frost_shard', chance: 0.3, min: 1, max: 1 }] },
  { id: 'troll', name: 'Rime Troll', shape: 'golem', color: '#8fb6c9', accent: '#e8f6ff', zone: 4, levelOffset: 7, hpMul: 2.2, dmgMul: 1.3, speed: 1.8, aggro: 5, behavior: 'leap', drops: [{ id: 'frost_shard', chance: 0.5, min: 1, max: 2 }], size: 1.4 },
  { id: 'stalker', name: 'Snow Stalker', shape: 'beast', color: '#e8eef2', accent: '#6a7d8a', zone: 4, levelOffset: 13, hpMul: 1.2, dmgMul: 1.5, speed: 3.4, aggro: 7, behavior: 'ambush', drops: [{ id: 'frost_shard', chance: 0.3, min: 1, max: 1 }, { id: 'hide', chance: 0.5, min: 1, max: 3 }] },
  { id: 'drift_lurker', name: 'Drift Lurker', shape: 'beast', color: '#c9d6e3', accent: '#3d5a78', zone: 4, levelOffset: 8, hpMul: 1.2, dmgMul: 1.5, speed: 3.2, aggro: 5, behavior: 'ambush', campOnly: true, drops: [{ id: 'frost_shard', chance: 0.3, min: 1, max: 1 }, { id: 'hide', chance: 0.4, min: 1, max: 2 }] },
  // Monsters 5.1: drops and strength mirror the Drift Lurker whose place it takes in some of the Rime Lair's musters
  { id: 'snowheaver', name: 'Snowheaver', shape: 'brute', color: '#dfe8ee', accent: '#6f93b3', zone: 4, levelOffset: 8, hpMul: 1.2, dmgMul: 1.5, speed: 2.3, aggro: 5, behavior: 'hurl', campOnly: true, wilds: 0.12, drops: [{ id: 'frost_shard', chance: 0.3, min: 1, max: 1 }, { id: 'hide', chance: 0.4, min: 1, max: 2 }], size: 1.15 },
  { id: 'rime_bulwark', name: 'Rime Bulwark', shape: 'golem', color: '#7d97a8', accent: '#d8f0ff', zone: 4, levelOffset: 9, hpMul: 1.7, dmgMul: 1.1, speed: 1.7, aggro: 5, behavior: 'shield', campOnly: true, drops: [{ id: 'frost_shard', chance: 0.45, min: 1, max: 2 }], size: 1.15 },
];

export const MONSTER: Record<string, MonsterDef> = Object.fromEntries(MONSTERS.map((m) => [m.id, m]));

/** Rift bosses, scaled to the zone where the rift opens. */
export const RIFT_BOSSES = [
  { name: 'The Hungering Maw', color: '#7a1f5c', accent: '#ff4fd8' },
  { name: 'Veyr, Who Walks Twice', color: '#2a1f5c', accent: '#8a7dff' },
  { name: 'Gorrath the Unmade', color: '#4a2a1a', accent: '#ff9f1a' },
  { name: 'Sister Hollowbone', color: '#d8d0c0', accent: '#ff3d6e' },
  { name: 'The Ninth Bell', color: '#3a4a5a', accent: '#a6e4ff' },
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
  call: ['Heading out to clear the {camp} in {zone}. Coming?', 'The {camp} is still standing. Time somebody knocked it down.', '{leader} has had that {camp} long enough. Clearing it now.'],
  clear: ['{camp} cleared! {leader} kept a decent stash.', 'That {leader} hit hard, but the {camp} is ours.', 'Cleared the {camp}. They will be back, they always are.'],
};
