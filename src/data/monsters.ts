export type MonsterShape = 'slime' | 'beast' | 'humanoid' | 'imp' | 'golem' | 'wraith' | 'toad' | 'boss' | 'colossus' | 'horror';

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
  { id: 4, name: 'Frostmourn Wastes', minLevel: 43, maxLevel: 62, ground: 'snow', desc: 'A white silence at the edge of the map.' },
];

export const MONSTERS: MonsterDef[] = [
  // Greenwood
  { id: 'moss_slime', name: 'Moss Slime', shape: 'slime', color: '#6fbf4a', accent: '#3d7a28', zone: 1, levelOffset: 0, hpMul: 0.8, dmgMul: 0.7, speed: 1.4, aggro: 0, drops: [{ id: 'essence', chance: 0.04, min: 1, max: 1 }] },
  { id: 'boar', name: 'Thornback Boar', shape: 'beast', color: '#7a5236', accent: '#d9d0b0', zone: 1, levelOffset: 3, hpMul: 1.1, dmgMul: 1.0, speed: 2.4, aggro: 0, drops: [{ id: 'hide', chance: 0.5, min: 1, max: 2 }] },
  { id: 'wolf', name: 'Grey Wolf', shape: 'beast', color: '#8a8a90', accent: '#efe9dc', zone: 1, levelOffset: 7, hpMul: 1.0, dmgMul: 1.2, speed: 3.0, aggro: 5, drops: [{ id: 'hide', chance: 0.6, min: 1, max: 2 }] },
  { id: 'bandit', name: 'Hedge Bandit', shape: 'humanoid', color: '#5a4a3a', accent: '#a33', zone: 1, levelOffset: 10, hpMul: 1.2, dmgMul: 1.1, speed: 2.3, aggro: 5, drops: [{ id: 'hide', chance: 0.2, min: 1, max: 1 }] },
  // Mirefen
  { id: 'toad', name: 'Bloated Mire Toad', shape: 'toad', color: '#7d8b3c', accent: '#d7c35a', zone: 2, levelOffset: 0, hpMul: 1.2, dmgMul: 0.9, speed: 1.6, aggro: 3, drops: [{ id: 'hide', chance: 0.4, min: 1, max: 2 }] },
  { id: 'lurker', name: 'Bog Lurker', shape: 'wraith', color: '#3f5a4a', accent: '#9fe0a0', zone: 2, levelOffset: 5, hpMul: 1.0, dmgMul: 1.2, speed: 2.4, aggro: 5, drops: [{ id: 'essence', chance: 0.35, min: 1, max: 2 }] },
  { id: 'husk', name: 'Rotting Husk', shape: 'humanoid', color: '#6b6f4a', accent: '#c9c08a', zone: 2, levelOffset: 10, hpMul: 1.4, dmgMul: 1.1, speed: 1.8, aggro: 4, drops: [{ id: 'essence', chance: 0.45, min: 1, max: 2 }] },
  // Ashen Reach
  { id: 'imp', name: 'Cinder Imp', shape: 'imp', color: '#d9502b', accent: '#ffd27a', zone: 3, levelOffset: 0, hpMul: 0.9, dmgMul: 1.3, speed: 3.0, aggro: 6, ranged: true, drops: [{ id: 'cinder', chance: 0.3, min: 1, max: 1 }] },
  { id: 'golem', name: 'Ash Golem', shape: 'golem', color: '#5d5a57', accent: '#ff7a3d', zone: 3, levelOffset: 6, hpMul: 2.0, dmgMul: 1.2, speed: 1.5, aggro: 4, drops: [{ id: 'cinder', chance: 0.5, min: 1, max: 2 }], size: 1.3 },
  { id: 'raider', name: 'Ashen Raider', shape: 'humanoid', color: '#3a3330', accent: '#ff7a3d', zone: 3, levelOffset: 11, hpMul: 1.3, dmgMul: 1.3, speed: 2.6, aggro: 6, drops: [{ id: 'cinder', chance: 0.25, min: 1, max: 1 }] },
  // Frostmourn
  { id: 'wraith', name: 'Frost Wraith', shape: 'wraith', color: '#bfe6ff', accent: '#5a8fd1', zone: 4, levelOffset: 0, hpMul: 1.0, dmgMul: 1.4, speed: 2.8, aggro: 6, ranged: true, drops: [{ id: 'frost_shard', chance: 0.3, min: 1, max: 1 }] },
  { id: 'troll', name: 'Rime Troll', shape: 'golem', color: '#8fb6c9', accent: '#e8f6ff', zone: 4, levelOffset: 7, hpMul: 2.2, dmgMul: 1.3, speed: 1.8, aggro: 5, drops: [{ id: 'frost_shard', chance: 0.5, min: 1, max: 2 }], size: 1.4 },
  { id: 'stalker', name: 'Snow Stalker', shape: 'beast', color: '#e8eef2', accent: '#6a7d8a', zone: 4, levelOffset: 13, hpMul: 1.2, dmgMul: 1.5, speed: 3.4, aggro: 7, drops: [{ id: 'frost_shard', chance: 0.3, min: 1, max: 1 }, { id: 'hide', chance: 0.5, min: 1, max: 3 }] },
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
