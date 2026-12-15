import type { StatId } from './items';

/**
 * Talismanry: monster trophies (hides, essence, cinder cores, rime shards) and critter goods are carved at the Trophy
 * Lodge into rings and amulets, rough-set in raw ore (not smelted bars: a talisman keeps the stone's own shape).
 * Every talisman keeps its trophy's **virtue**, a fixed affix (the first of those its rarity allows); how much of
 * the virtue the carver draws out grows with their Talismanry above the pattern's level (game/talismanry.ts).
 * Recipe ids are content ids: never rename them.
 */
export interface TalismanDef {
  /** Recipe id (station 'lodge', skill 'talismanry'). */
  id: string;
  /** The finished talisman's name (shown as the item name). */
  name: string;
  base: 'ring' | 'amulet';
  /** Talismanry level needed. */
  level: number;
  /** Tier of the pattern: sets the item level with the carver's skill (like crafted gear). */
  tier: number;
  xp: number;
  inputs: { id: string; qty: number }[];
  /** The trophy's virtue: always on the talisman. */
  virtue: StatId;
  /** The trophy the virtue comes from (flavour line in the Lodge). */
  trophy: string;
}

export const TALISMANS: TalismanDef[] = [
  { id: 'tal_hidebound', name: 'Hidebound Band', base: 'ring', level: 1, tier: 1, xp: 45, inputs: [{ id: 'hide', qty: 2 }], virtue: 'hp', trophy: 'Beast hide, braided tight: it holds you together.' },
  { id: 'tal_quillspur', name: 'Quillspur Locket', base: 'amulet', level: 6, tier: 1, xp: 75, inputs: [{ id: 'trap_quill', qty: 3 }, { id: 'ore_copper', qty: 2 }], virtue: 'gatherYield', trophy: 'Thistlehog quills round a copper nugget: the wilds shed a little extra for you.' },
  { id: 'tal_fenlight', name: 'Fenlight Locket', base: 'amulet', level: 15, tier: 2, xp: 160, inputs: [{ id: 'essence', qty: 3 }, { id: 'ore_iron', qty: 2 }], virtue: 'xpGain', trophy: 'Dim essence sealed in raw iron: it remembers every lesson its owner forgot.' },
  { id: 'tal_marrowgrip', name: 'Marrowgrip Band', base: 'ring', level: 20, tier: 2, xp: 200, inputs: [{ id: 'essence', qty: 2 }, { id: 'hide', qty: 2 }, { id: 'ore_iron', qty: 1 }], virtue: 'lifeOnHit', trophy: 'Hide cord soaked in essence: each blow you land feeds you a little.' },
  { id: 'tal_cinderheart', name: 'Cinderheart Band', base: 'ring', level: 30, tier: 3, xp: 350, inputs: [{ id: 'cinder', qty: 3 }, { id: 'ore_cobalt', qty: 1 }], virtue: 'dmgPct', trophy: 'A cinder core in a claw of raw cobalt: it never cools, and neither do you.' },
  { id: 'tal_foxfire', name: 'Foxfire Pendant', base: 'amulet', level: 35, tier: 3, xp: 410, inputs: [{ id: 'trap_emberpelt', qty: 2 }, { id: 'cinder', qty: 1 }, { id: 'ore_cobalt', qty: 1 }], virtue: 'critDmg', trophy: 'Smoulderfox fur around a cinder: your best blows burn deeper.' },
  { id: 'tal_rimeheart', name: 'Rimeheart Pendant', base: 'amulet', level: 45, tier: 4, xp: 720, inputs: [{ id: 'frost_shard', qty: 2 }, { id: 'ore_star', qty: 1 }], virtue: 'regen', trophy: 'Two rime shards in a cradle of starmetal ore: wounds close as slowly and surely as ice.' },
  { id: 'tal_featherhand', name: 'Featherhand Band', base: 'ring', level: 48, tier: 4, xp: 780, inputs: [{ id: 'trap_rimedown', qty: 2 }, { id: 'frost_shard', qty: 1 }, { id: 'ore_star', qty: 1 }], virtue: 'gatherSpeed', trophy: 'Rimeowl down bound to a rime shard: your hands go light and quick.' },
  // Monsters 6: Bramblekite pinions from the Greenwood (appended: pattern ids are content ids)
  { id: 'tal_kitewing', name: 'Kitewing Charm', base: 'amulet', level: 8, tier: 1, xp: 90, inputs: [{ id: 'kite_pinion', qty: 3 }, { id: 'ore_copper', qty: 1 }], virtue: 'moveSpeed', trophy: 'Three kite pinions fanned round a copper nugget: your feet remember the bird that dropped them.' },
];
export const TALISMAN: Record<string, TalismanDef> = Object.fromEntries(TALISMANS.map((t) => [t.id, t]));
