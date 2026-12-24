import type { StatId } from './items';
import { BOOK_TALISMANS } from './itembook';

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
  /** A trophy of the strong (an elite's fang, a boss's horn) carves a stronger virtue: its value is multiplied. */
  mul?: number;
  /** A picture of its own, in the icon kit's words (docs/design/look2.md). */
  look?: string;
}

export const TALISMANS: TalismanDef[] = [
  { id: 'tal_hidebound', name: 'Hidebound Band', base: 'ring', level: 1, tier: 1, xp: 45, inputs: [{ id: 'hide', qty: 2 }], virtue: 'hp', trophy: 'Beast hide, braided tight: it holds you together.', look: 'braidring~#b98a58#7a5236' },
  { id: 'tal_quillspur', name: 'Quillspur Locket', base: 'amulet', level: 6, tier: 1, xp: 75, inputs: [{ id: 'trap_quill', qty: 3 }, { id: 'ore_copper', qty: 2 }], virtue: 'gatherYield', trophy: 'Thistlehog quills round a copper nugget: the wilds shed a little extra for you.', look: 'cordquills~#c9743e#8a6a48' },
  { id: 'tal_fenlight', name: 'Fenlight Locket', base: 'amulet', level: 15, tier: 2, xp: 160, inputs: [{ id: 'essence', qty: 3 }, { id: 'ore_iron', qty: 2 }], virtue: 'xpGain', trophy: 'Dim essence sealed in raw iron: it remembers every lesson its owner forgot.', look: 'cordcase~#8d9099#8fe0c0' },
  { id: 'tal_marrowgrip', name: 'Marrowgrip Band', base: 'ring', level: 20, tier: 2, xp: 200, inputs: [{ id: 'essence', qty: 2 }, { id: 'hide', qty: 2 }, { id: 'ore_iron', qty: 1 }], virtue: 'lifeOnHit', trophy: 'Hide cord soaked in essence: each blow you land feeds you a little.', look: 'braidring+spark~#8f7fd0#6a4a3a' },
  { id: 'tal_cinderheart', name: 'Cinderheart Band', base: 'ring', level: 30, tier: 3, xp: 350, inputs: [{ id: 'cinder', qty: 3 }, { id: 'ore_cobalt', qty: 1 }], virtue: 'dmgPct', trophy: 'A cinder core in a claw of raw cobalt: it never cools, and neither do you.', look: 'ringclaw~#4d82e6#ff7a2e' },
  { id: 'tal_foxfire', name: 'Foxfire Pendant', base: 'amulet', level: 35, tier: 3, xp: 410, inputs: [{ id: 'trap_emberpelt', qty: 2 }, { id: 'cinder', qty: 1 }, { id: 'ore_cobalt', qty: 1 }], virtue: 'critDmg', trophy: 'Smoulderfox fur around a cinder: your best blows burn deeper.', look: 'cordtail~#4d82e6#d8662c' },
  { id: 'tal_rimeheart', name: 'Rimeheart Pendant', base: 'amulet', level: 45, tier: 4, xp: 720, inputs: [{ id: 'frost_shard', qty: 2 }, { id: 'ore_star', qty: 1 }], virtue: 'regen', trophy: 'Two rime shards in a cradle of starmetal ore: wounds close as slowly and surely as ice.', look: 'cordshards+frost~#bcb3e6#a6e0ff' },
  { id: 'tal_featherhand', name: 'Featherhand Band', base: 'ring', level: 48, tier: 4, xp: 780, inputs: [{ id: 'trap_rimedown', qty: 2 }, { id: 'frost_shard', qty: 1 }, { id: 'ore_star', qty: 1 }], virtue: 'gatherSpeed', trophy: 'Rimeowl down bound to a rime shard: your hands go light and quick.', look: 'ringfeather~#a9c8e6#eef4fa' },
  // Monsters 6: Bramblekite pinions from the Greenwood (appended: pattern ids are content ids)
  { id: 'tal_kitewing', name: 'Kitewing Charm', base: 'amulet', level: 8, tier: 1, xp: 90, inputs: [{ id: 'kite_pinion', qty: 3 }, { id: 'ore_copper', qty: 1 }], virtue: 'moveSpeed', trophy: 'Three kite pinions fanned round a copper nugget: your feet remember the wind.', look: 'cordwing~#8a6a3c#b08a52' },
  // Talismanry 2: trophies of the strong carve a stronger virtue (elites drop the fang, bosses the horn)
  { id: 'tal_fangsworn', name: 'Fangsworn Band', base: 'ring', level: 24, tier: 3, xp: 300, inputs: [{ id: 'champion_fang', qty: 1 }, { id: 'essence', qty: 2 }, { id: 'ore_iron', qty: 1 }], virtue: 'crit', mul: 1.3, trophy: 'A champion\'s fang sealed in dim essence: it remembers exactly where to bite.', look: 'ringfang~#8c3038#efe4c4' },
  { id: 'tal_tyrantstorc', name: "Tyrant's Torc", base: 'amulet', level: 40, tier: 4, xp: 640, inputs: [{ id: 'tyrant_horn', qty: 1 }, { id: 'champion_fang', qty: 1 }, { id: 'ore_star', qty: 1 }], virtue: 'magicFind', mul: 1.5, trophy: 'A tyrant\'s horn bent round a champion\'s fang: the world still offers it tribute.', look: 'torc~#c98a3c#5a4636' },
  // Monsters 7: a Siltcoil's shed skin from the Mirefen (appended: pattern ids are content ids)
  { id: 'tal_coilgrip', name: 'Coilgrip Band', base: 'ring', level: 18, tier: 2, xp: 190, inputs: [{ id: 'coil_skin', qty: 3 }, { id: 'ore_iron', qty: 1 }], virtue: 'atkSpeed', trophy: 'Siltcoil skin wound three times round raw iron: your hand strikes again before the last blow lands.', look: 'coilring~#c9b04a#5f9a5a' },
];
/** Trophies of the strong (Talismanry 2): an elite's fang, a boss's horn. Material ids are content ids. */
export const ELITE_FANG = 'champion_fang';
export const BOSS_HORN = 'tyrant_horn';
/** Chance a fallen elite (camp leaders too) leaves its fang to whoever earned the kill. */
export const FANG_CHANCE = 0.35;
/** A boss's horn, on the boss's drop table (rift bosses; world bosses roll it too). */
export const HORN_DROP = { id: BOSS_HORN, chance: 0.3, min: 1, max: 1 };

// the item book's (their rows are the last of RECIPES)
TALISMANS.push(...BOOK_TALISMANS);

export const TALISMAN: Record<string, TalismanDef> = Object.fromEntries(TALISMANS.map((t) => [t.id, t]));
