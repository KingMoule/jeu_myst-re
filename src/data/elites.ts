/** Elite monsters: rare affixed champions that roam the zones. Pure data. */

export type EliteModId = 'hardened' | 'swift' | 'vampiric' | 'frenzied' | 'volatile' | 'warded';

export interface EliteModDef {
  id: EliteModId;
  /** Short label shown under the elite's name. */
  label: string;
  desc: string;
  color: string;
  /** Epithets used for the elite's title when this modifier is the first one. */
  epithets: string[];
  hpMul?: number;
  dmgMul?: number;
  armorMul?: number;
  speedMul?: number;
  /** Multiplier on the attack interval (lower = faster). */
  atkMul?: number;
}

export const ELITE_MODS: EliteModDef[] = [
  { id: 'hardened', label: 'Ironhide', desc: 'Far more health and armor.', color: '#b8c4cc', epithets: ['Unyielding', 'Stone-Skinned', 'Unbroken'], hpMul: 1.5, armorMul: 1.7 },
  { id: 'swift', label: 'Quickened', desc: 'Moves and strikes faster.', color: '#7fe8ff', epithets: ['Restless', 'Flickering', 'Quick'], speedMul: 1.4, atkMul: 0.7 },
  { id: 'vampiric', label: 'Bloodbound', desc: 'Heals for part of the damage it deals.', color: '#ff4d6a', epithets: ['Thirsting', 'Red-Mawed', 'Leechborn'] },
  { id: 'frenzied', label: 'Frenzied', desc: 'Enrages when badly wounded.', color: '#ff9a3d', epithets: ['Raving', 'Wild-Eyed', 'Bloodmad'] },
  { id: 'volatile', label: 'Volatile', desc: 'Bursts violently when slain.', color: '#ffe066', epithets: ['Smouldering', 'Ruinous', 'Kindled'] },
  { id: 'warded', label: 'Runewarded', desc: 'Raises a shield that absorbs damage.', color: '#a98bff', epithets: ['Warded', 'Glyphbound', 'Veiled'] },
];

export const ELITE_MOD: Record<EliteModId, EliteModDef> = Object.fromEntries(ELITE_MODS.map((m) => [m.id, m])) as Record<EliteModId, EliteModDef>;

/** Chance a regular spawn becomes an elite. */
export const ELITE_CHANCE = 0.04;
/** Spawners below this level never produce elites (keep the very first steps gentle). */
export const ELITE_MIN_LEVEL = 3;

/** Base multipliers every elite gets, before modifiers. */
export const ELITE_BASE = { hpMul: 2.6, dmgMul: 1.3, xpMul: 4, goldMul: 3, sizeMul: 1.15, minAggro: 4 };

/** Loot: extra gear rolls, rarity bonus, and at least magic quality on the first piece. */
export const ELITE_LOOT = { items: 2, rarityBonus: 0.8, matMul: 2 };

export const ELITE_COLOR = '#5ef2c4';

const NAME_A = ['Grim', 'Thorn', 'Mur', 'Skar', 'Vel', 'Rot', 'Blight', 'Gloam', 'Brack', 'Hollow', 'Bristle', 'Gnarl', 'Sorrow', 'Old', 'Cinder', 'Mire'];
const NAME_B = ['maw', 'tooth', 'hide', 'claw', 'gut', 'spine', 'fang', 'back', 'eye', 'wick', 'jaw', 'horn', 'gristle', 'tusk'];

export function eliteFirstName(pick: <T>(a: readonly T[]) => T): string {
  return pick(NAME_A) + pick(NAME_B);
}

/** Lines a simulated adventurer may say after really killing an elite. {mob} = elite title, {kind} = base monster. */
export const ELITE_KILL_LINES = [
  '{mob} was very sure of itself. so was I, luckily', '{mob}! down! did ANYBODY see that', 'I have a bruise shaped like {mob}', '{mob} is done. can somebody carry me, or at least my bag', 'the last thing {mob} saw was my worst side', "I went in with a plan and came out with {mob}'s", 'it takes a while, a {kind} like {mob}. but it takes', 'one {mob}, slightly used, no returns', 'finally dropped {mob}',
  '{mob} is down, that {kind} was no joke',
  'anyone else seen {mob}? not anymore lol',
  'gg {mob}. took three foods but whatever',
  'killed an elite {kind}, {mob}. loot was decent',
  'RIP {mob}',
  '{mob}. bigger up close. smaller now',
  'somebody write it down: {mob}, by me',
  'so that is why nobody goes near {mob}. went',
  '{mob} had a plan. I had a bigger one',
  'I would like to sit down. {mob} is sitting down too, forever',
  'a {kind} with a name is still a {kind}. sorry, {mob}',
  '{mob} is finished and so are my knees',
  'who was scared of {mob}? me. I was. all done now',
  'cross {mob} off the wall',
  '{mob} hit first. I hit last',
  'told {mob} it was nothing personal. it took it personally',
  'the roads are one {kind} safer. bye, {mob}',
  'that was {mob}, that was loud, that is over',
  'if you hear cheering, that is me, about {mob}',
];
