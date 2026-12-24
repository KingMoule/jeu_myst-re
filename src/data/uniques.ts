import type { StatId } from './items';

/**
 * Hand-made gear: Uniques (one-of-a-kind items with a special power) and Sets
 * (pieces that grow stronger together). IDs are immutable once released.
 */

export type PowerId =
  | 'nova' // every Nth hit releases a burst around the target
  | 'killMend' // kills heal a % of max health
  | 'killHaste' // move faster for a moment after a kill
  | 'thorns' // reflect a % of damage taken to the attacker
  | 'harvestEcho' // gathering has a chance to yield one more
  | 'executioner' // bonus damage against badly hurt enemies
  | 'lastStand' // take less damage while low on health
  | 'echoStrike' // hits have a chance to strike a second time
  | 'goldShower'; // kills have a chance to spill extra gold

export interface PowerDef {
  id: PowerId;
  /** Display text; {v} is the power's value. */
  text: string;
}

export const POWERS: Record<PowerId, PowerDef> = {
  nova: { id: 'nova', text: 'Every 5th hit releases a shockwave dealing {v}% of your damage to nearby foes' },
  killMend: { id: 'killMend', text: 'Kills restore {v}% of your maximum health' },
  killHaste: { id: 'killHaste', text: 'After a kill, move {v}% faster for 4 seconds' },
  thorns: { id: 'thorns', text: 'Melee attackers suffer {v}% of the damage they deal to you' },
  harvestEcho: { id: 'harvestEcho', text: '{v}% chance for a gathering action to yield one more' },
  executioner: { id: 'executioner', text: '+{v}% damage against enemies below 30% health' },
  lastStand: { id: 'lastStand', text: 'Take {v}% less damage while below 35% health' },
  echoStrike: { id: 'echoStrike', text: '{v}% chance for a hit to strike again at half strength' },
  goldShower: { id: 'goldShower', text: '{v}% chance for a kill to spill a purse of extra gold' },
};

export interface UniqueDef {
  id: string;
  name: string;
  base: string;
  /** Material tier used for implicit stats (0 for jewelry). */
  tier: number;
  /** Lowest item level this can drop at. */
  minIlvl: number;
  /** Fixed affixes; value scales with item level. `q` = quality of the roll (0..1). */
  affixes: { stat: StatId; q: number }[];
  power: PowerId;
  value: number;
  lore: string;
  /** Camp trophy: only an elite leader of that zone's camp carries it (never in the general drop pool). */
  campZone?: number;
  /** Landmark keepsake: given once by that place's story (game/places.ts), never in the general drop pool. */
  place?: string;
  /** Quest chase item: only a quest's reward chest (data/quests.ts ChestSpec) holds it, never the general drop pool. */
  quest?: string;
  /** A regional elite's signature: only that monster kind (its id) carries it (game/regionals.ts), never the general drop pool. */
  regional?: string;
  /** A picture of its own, in the icon kit's words (docs/design/look2.md). */
  look?: string;
}

export const UNIQUES: UniqueDef[] = [
  {
    id: 'u_mournspike', name: 'Mournspike', base: 'sword', tier: 2, minIlvl: 18,
    affixes: [{ stat: 'dmgPct', q: 0.9 }, { stat: 'atkSpeed', q: 0.7 }, { stat: 'lifeOnHit', q: 0.8 }],
    power: 'nova', value: 60, look: 'spike+soot~#6a5a8a#8a90a6',
    lore: 'Forged for a funeral that never ended. It still keeps the beat.',
  },
  {
    id: 'u_grieving_lantern', name: 'The Grieving Lantern', base: 'amulet', tier: 0, minIlvl: 12,
    affixes: [{ stat: 'hp', q: 0.9 }, { stat: 'regen', q: 0.8 }, { stat: 'xpGain', q: 0.6 }],
    power: 'killMend', value: 6, look: 'cordlantern~#6a7282#8fd0e8',
    lore: 'Its flame leans toward whatever has just died, and drinks.',
  },
  {
    id: 'u_hearthstride', name: 'Hearthstride', base: 'boots', tier: 1, minIlvl: 8,
    affixes: [{ stat: 'moveSpeed', q: 0.9 }, { stat: 'hp', q: 0.6 }, { stat: 'magicFind', q: 0.6 }],
    power: 'killHaste', value: 35, look: 'wingboot~#ff8a2e#7a4430',
    lore: 'Whoever wore these last was always in a hurry to get home.',
  },
  {
    id: 'u_bramblecoat', name: 'Bramblecoat', base: 'cuirass', tier: 2, minIlvl: 20,
    affixes: [{ stat: 'armor', q: 0.9 }, { stat: 'hp', q: 0.8 }, { stat: 'regen', q: 0.7 }],
    power: 'thorns', value: 30, look: 'thorncoat~#b03a5a#5a6a36',
    lore: 'Grown, not stitched. It does not like being touched.',
  },
  {
    id: 'u_old_wren', name: "Old Wren's Patient Hands", base: 'gauntlets', tier: 1, minIlvl: 6,
    affixes: [{ stat: 'gatherSpeed', q: 0.9 }, { stat: 'gatherYield', q: 0.7 }, { stat: 'craftSave', q: 0.6 }],
    power: 'harvestEcho', value: 20, look: 'openhand~#c98a4a#a8794e',
    lore: 'Old Wren never rushed a root, and the roots remembered.',
  },
  {
    id: 'u_pale_sliver', name: 'Sliver of the Pale Moon', base: 'ring', tier: 0, minIlvl: 28,
    affixes: [{ stat: 'crit', q: 0.9 }, { stat: 'dmgFlat', q: 0.8 }, { stat: 'dmgPct', q: 0.6 }],
    power: 'executioner', value: 50, look: 'ringcrescent~#9a9ec0#eceaff',
    lore: 'A shard of cold light that only shines on the dying.',
  },
  {
    id: 'u_cairnward', name: 'Cairnward', base: 'shield', tier: 3, minIlvl: 32,
    affixes: [{ stat: 'armor', q: 1 }, { stat: 'hp', q: 0.9 }],
    power: 'lastStand', value: 30, look: 'cairnshield+moss#6f7c8c',
    lore: 'Each stone on its face was laid by someone who refused to fall.',
  },
  {
    id: 'u_whisperwillow', name: 'Whisperwillow', base: 'bow', tier: 3, minIlvl: 30,
    affixes: [{ stat: 'dmgPct', q: 0.8 }, { stat: 'crit', q: 0.7 }, { stat: 'gatherSpeed', q: 0.5 }],
    power: 'echoStrike', value: 18, look: 'leafbow~#8fc05a#b8a878',
    lore: 'Every arrow it looses is followed by a softer one, like a rumour.',
  },
  {
    id: 'u_tallow_crown', name: 'Crown of the Tallow King', base: 'helm', tier: 3, minIlvl: 36,
    affixes: [{ stat: 'goldFind', q: 1 }, { stat: 'magicFind', q: 0.8 }, { stat: 'hp', q: 0.6 }],
    power: 'goldShower', value: 12, look: 'waxcrown~#efe2b0#c98a3c',
    lore: 'He ruled a kingdom of candles and melted with it. The gold stayed.',
  },
  // Camp trophies (Monsters 4.0): carried only by elite camp leaders (camps.ts).
  {
    id: 'u_briar_oath', name: 'The Briar Oath', base: 'shield', tier: 1, minIlvl: 6, campZone: 1,
    affixes: [{ stat: 'armor', q: 0.85 }, { stat: 'hp', q: 0.8 }, { stat: 'regen', q: 0.5 }],
    power: 'thorns', value: 18, look: 'thornshield~#4f8a3c#8a4a3a',
    lore: 'A good many hands have sworn on it. None of them kept the oath, but the thorns did.',
  },
  {
    id: 'u_wardens_moss', name: "Warden's Moss Grips", base: 'gauntlets', tier: 2, minIlvl: 14, campZone: 2,
    affixes: [{ stat: 'lifeOnHit', q: 0.85 }, { stat: 'hp', q: 0.7 }, { stat: 'regen', q: 0.8 }],
    power: 'killMend', value: 4, look: 'gauntlets+moss#6f8a5a',
    lore: 'Still damp. Whatever grows in them feeds on the fight, and shares.',
  },
  {
    id: 'u_warlords_coal', name: "Warlord's Last Coal", base: 'axe', tier: 3, minIlvl: 26, campZone: 3,
    affixes: [{ stat: 'dmgPct', q: 0.85 }, { stat: 'dmgFlat', q: 0.8 }, { stat: 'crit', q: 0.6 }],
    power: 'executioner', value: 35, look: 'twinaxe+ember#5a4a4a',
    lore: 'The blade never cooled after its first owner fell. It finishes what it starts.',
  },
  {
    id: 'u_rimeback_hide', name: 'Rimeback Hide', base: 'cuirass', tier: 4, minIlvl: 42, campZone: 4,
    affixes: [{ stat: 'armor', q: 0.95 }, { stat: 'hp', q: 0.9 }, { stat: 'regen', q: 0.6 }],
    power: 'lastStand', value: 28, look: 'hidecoat+frost#8fa3b4',
    lore: 'Frost still creeps across it at night, looking for the rest of the winter.',
  },
  // Landmark keepsakes (First hours 4): each given once by its landmark's story (game/places.ts), never dropped.
  {
    id: 'u_last_beacon', name: 'Ember of the Last Beacon', base: 'amulet', tier: 0, minIlvl: 34, place: 'ar_beacon',
    affixes: [{ stat: 'hp', q: 0.7 }, { stat: 'regen', q: 0.6 }, { stat: 'moveSpeed', q: 0.5 }],
    power: 'killHaste', value: 12, look: 'cordcage~#565a66#ff9a3a',
    lore: 'A coal sealed in an iron cage, not out yet and not about to be. It runs warm when trouble is near.',
  },
  {
    id: 'u_homeward_note', name: 'The Homeward Note', base: 'ring', tier: 0, minIlvl: 44, place: 'ww_harp',
    affixes: [{ stat: 'hp', q: 0.7 }, { stat: 'xpGain', q: 0.6 }, { stat: 'gatherSpeed', q: 0.5 }],
    power: 'lastStand', value: 12, look: 'wirering~#dfe4ee#b08a5a',
    lore: 'A loop of old wire bound in silver. In a whiteout it hums, very faintly, toward home.',
  },
  // Quest chase items (Q9): held only by their quest's reward chest, never in the general drop pool.
  {
    id: 'u_cobaltbough', name: 'Cobaltbough', base: 'staff', tier: 3, minIlvl: 30, quest: 'q_threefold',
    affixes: [{ stat: 'dmgPct', q: 0.85 }, { stat: 'crit', q: 0.6 }, { stat: 'atkSpeed', q: 0.6 }],
    power: 'nova', value: 45, look: 'boughstaff~#4d82e6#a89478',
    lore: 'Ash wood banded in three metals, quenched in one breath. It still remembers being a blade.',
  },
  {
    id: 'u_fenn_tally', name: "Fenn's Tally", base: 'ring', tier: 0, minIlvl: 44, quest: 'q_sleepers_count',
    affixes: [{ stat: 'hp', q: 0.85 }, { stat: 'regen', q: 0.7 }, { stat: 'xpGain', q: 0.7 }],
    power: 'lastStand', value: 25, look: 'bandring#c4a04a',
    lore: 'A plain ring, notched on the inside, once for each safe return. Whoever wears it counts their steps home, and gets there.',
  },
  // Regional signatures: carried only by that land's regional elite, never in the general drop pool.
  {
    id: 'u_undertooth', name: 'The Undertooth', base: 'amulet', tier: 0, minIlvl: 14, regional: 'gristlejaw',
    affixes: [{ stat: 'lifeOnHit', q: 0.8 }, { stat: 'crit', q: 0.7 }, { stat: 'hp', q: 0.6 }],
    power: 'echoStrike', value: 10, look: 'cordfang~#4a3a52#d8d0b0',
    lore: 'One long tooth on a cord, and very patient. The first bite is only how it finds you.',
  },
];
export const UNIQUE: Record<string, UniqueDef> = Object.fromEntries(UNIQUES.map((u) => [u.id, u]));

export interface SetBonus {
  /** Pieces needed. */
  n: number;
  stats: Partial<Record<StatId, number>>;
  power?: { id: PowerId; value: number };
}

export interface SetPieceDef {
  base: string;
  name: string;
  affixes: { stat: StatId; q: number }[];
  /** A picture of its own, in the icon kit's words (docs/design/look2.md). */
  look?: string;
}

export interface SetDef {
  id: string;
  name: string;
  /** Lowest item level pieces can drop at. */
  minIlvl: number;
  pieces: SetPieceDef[];
  bonuses: SetBonus[];
  lore: string;
}

export const SETS: SetDef[] = [
  {
    id: 's_wayfarer', name: "Wayfarer's Patchwork", minIlvl: 8,
    lore: 'Mended so many times that none of the original cloth remains.',
    pieces: [
      { base: 'helm', name: "Wayfarer's Brimmed Cap", affixes: [{ stat: 'gatherSpeed', q: 0.6 }, { stat: 'xpGain', q: 0.6 }], look: 'brimhat~#6a4a2c#9a7a4a' },
      { base: 'cuirass', name: "Wayfarer's Quilted Coat", affixes: [{ stat: 'hp', q: 0.7 }, { stat: 'gatherSpeed', q: 0.6 }], look: 'patchcoat~#d8c08a#6f7f5a' },
      { base: 'gauntlets', name: "Wayfarer's Knotted Mitts", affixes: [{ stat: 'gatherYield', q: 0.6 }, { stat: 'craftSave', q: 0.6 }], look: 'mitts~#6f7f5a#b8854a' },
      { base: 'boots', name: "Wayfarer's Road-Worn Boots", affixes: [{ stat: 'moveSpeed', q: 0.7 }, { stat: 'gatherSpeed', q: 0.5 }], look: 'roadboots~#8a9a6a#8a5f3c' },
    ],
    bonuses: [
      { n: 2, stats: { gatherSpeed: 12, moveSpeed: 5 } },
      { n: 4, stats: { gatherYield: 15, xpGain: 8 }, power: { id: 'harvestEcho', value: 10 } },
    ],
  },
  {
    id: 's_ashen_vigil', name: 'The Ashen Vigil', minIlvl: 16,
    lore: 'Worn by the watch that guarded a fire long after the town around it burned.',
    pieces: [
      { base: 'helm', name: 'Vigil Ashhelm', affixes: [{ stat: 'armor', q: 0.7 }, { stat: 'crit', q: 0.6 }], look: 'vigilhelm+soot~#ff9a3a#7c7a84' },
      { base: 'cuirass', name: 'Vigil Cinderplate', affixes: [{ stat: 'armor', q: 0.8 }, { stat: 'hp', q: 0.7 }], look: 'cuirass/flame+soot~#ff9a3a#7c7a84' },
      { base: 'greaves', name: 'Vigil Emberlegs', affixes: [{ stat: 'hp', q: 0.7 }, { stat: 'regen', q: 0.6 }], look: 'greaves+ember+soot#7c7a84' },
      { base: 'gauntlets', name: 'Vigil Sootgrips', affixes: [{ stat: 'dmgFlat', q: 0.7 }, { stat: 'atkSpeed', q: 0.6 }], look: 'gauntlets+soot+ember#6a6872' },
    ],
    bonuses: [
      { n: 2, stats: { hp: 60, armor: 20 } },
      { n: 4, stats: { dmgPct: 15, crit: 4 }, power: { id: 'killMend', value: 3 } },
    ],
  },
  {
    id: 's_gloamthread', name: 'Gloamthread Trinkets', minIlvl: 22,
    lore: 'Strung on a thread spun at dusk, when luck changes hands.',
    pieces: [
      { base: 'ring', name: 'Gloamthread Loop', affixes: [{ stat: 'magicFind', q: 0.7 }, { stat: 'goldFind', q: 0.6 }], look: 'knotring~#4a4468#b87ad8' },
      { base: 'amulet', name: 'Gloamthread Pendant', affixes: [{ stat: 'magicFind', q: 0.7 }, { stat: 'xpGain', q: 0.6 }], look: 'cordcrescent~#4a4468#b87ad8' },
      { base: 'boots', name: 'Gloamthread Slippers', affixes: [{ stat: 'magicFind', q: 0.6 }, { stat: 'moveSpeed', q: 0.6 }], look: 'slippers~#e8d8a0#7a5a9a' },
    ],
    bonuses: [
      { n: 2, stats: { magicFind: 15 } },
      { n: 3, stats: { goldFind: 20, xpGain: 8 }, power: { id: 'goldShower', value: 6 } },
    ],
  },
];
export const SET: Record<string, SetDef> = Object.fromEntries(SETS.map((s) => [s.id, s]));

export const UNIQUE_COLOR = '#f5d76e';
export const SET_COLOR = '#a6f04a';
