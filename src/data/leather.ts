import { BASE, LEATHER_TIER_NAMES, type StatId } from './items';

/**
 * Leatherwork (the Tannery outside the north wall). Hides are cured into leather, one tannage a tier, each with its
 * curing agent from another trade: pine bark from the woods, oak liquor and mirewort from the fen, a smoulderfox
 * pelt in ashwood smoke, a rime shard's meltwater pressed under ironbark. Leather is stitched into light gear (about
 * half a smith's armour) and into packs that make room in the player's bags.
 *
 * Every leather piece carries its cut's **grain**, a fixed first affix (game/leatherwork.ts): a hood's keen eye, a
 * jerkin's evasion (the only way to slip blows), gloves' skinner's touch, treads' quick step. How much of it the tanner
 * works in grows with their Leatherwork above the pattern's level, like a talisman's virtue.
 * Recipe ids are content ids: never rename them.
 */

export interface LeatherTierDef {
  tier: number;
  /** Leatherwork level for the curing (and the tier's patterns, plus their offsets). */
  level: number;
  /** The leather (material id) this tier cures. */
  leather: string;
  /** What one curing takes (it makes one leather). */
  inputs: { id: string; qty: number }[];
  /** The bar a pair of treads is hobnailed with. */
  bar: string;
}

export const LEATHER_TIERS: LeatherTierDef[] = [
  { tier: 1, level: 1, leather: 'leather_barktan', inputs: [{ id: 'hide', qty: 2 }, { id: 'log_pine', qty: 1 }], bar: 'bar_copper' },
  { tier: 2, level: 15, leather: 'leather_miretan', inputs: [{ id: 'hide', qty: 2 }, { id: 'log_oak', qty: 1 }, { id: 'herb_mirewort', qty: 1 }], bar: 'bar_iron' },
  { tier: 3, level: 30, leather: 'leather_smoke', inputs: [{ id: 'hide', qty: 2 }, { id: 'trap_emberpelt', qty: 1 }, { id: 'log_ash', qty: 1 }], bar: 'bar_cobalt' },
  { tier: 4, level: 45, leather: 'leather_rime', inputs: [{ id: 'hide', qty: 2 }, { id: 'frost_shard', qty: 1 }, { id: 'log_iron', qty: 1 }], bar: 'bar_star' },
];

/** A cut: a leather base and the grain it always carries. */
export interface LeatherCutDef {
  base: string;
  grain: StatId;
  /** Leathers of the tier it takes. */
  leather: number;
  /** Thistlehog quills used as needles (gloves' fine seams). */
  quills?: number;
  /** Hobnails: a bar of the tier's metal. */
  bar?: boolean;
  /** Levels above the tier's curing level. */
  off: number;
  /** The grain in a word (chat lines, the Tannery's rows). */
  word: string;
  blurb: string;
}

export const LEATHER_CUTS: LeatherCutDef[] = [
  { base: 'lth_hood', grain: 'crit', leather: 2, off: 1, word: 'a keen eye', blurb: 'A deep hood that keeps the glare from your eyes: you see the opening first.' },
  { base: 'lth_gloves', grain: 'gatherYield', leather: 2, quills: 1, off: 3, word: "a skinner's touch", blurb: "Thin at the fingertips: a skinner's touch finds a second of everything." },
  { base: 'lth_boots', grain: 'moveSpeed', leather: 2, bar: true, off: 5, word: 'a quick step', blurb: 'Soft soles over hobnails: the road goes by quicker.' },
  { base: 'lth_jerkin', grain: 'evasion', leather: 4, off: 8, word: 'evasion', blurb: 'Light enough to twist in: now and then a blow finds only air.' },
];

/** A leather pattern: one cut at one tier (a Tannery recipe making gear). */
export interface LeatherPatternDef {
  /** Recipe id (station 'tannery', skill 'leatherwork'). */
  id: string;
  name: string;
  base: string;
  tier: number;
  level: number;
  xp: number;
  grain: StatId;
  inputs: { id: string; qty: number }[];
  cut: LeatherCutDef;
}

const XP_MUL = [0, 1, 2.6, 5.6, 11];

export const LEATHER_PATTERNS: LeatherPatternDef[] = [];
for (const T of LEATHER_TIERS)
  for (const c of LEATHER_CUTS) {
    const inputs = [{ id: T.leather, qty: c.leather }];
    if (c.quills) inputs.push({ id: 'trap_quill', qty: c.quills });
    if (c.bar) inputs.push({ id: T.bar, qty: 1 });
    LEATHER_PATTERNS.push({ id: `tan_${c.base.slice(4)}_${T.tier}`, name: `${LEATHER_TIER_NAMES[T.tier]} ${BASE[c.base].name}`, base: c.base, tier: T.tier, level: T.level + c.off, xp: Math.round(30 * XP_MUL[T.tier] * c.leather), grain: c.grain, inputs, cut: c });
  }
export const LEATHER_PATTERN: Record<string, LeatherPatternDef> = Object.fromEntries(LEATHER_PATTERNS.map((p) => [p.id, p]));

/** Curing recipes: one leather from hides and the tier's agent. */
export const curingXp = (tier: number) => Math.round(20 * XP_MUL[tier]);

/**
 * Packs (the player's own: adventurers keep their goods by the sack). Sewing one onto your pack makes your bags
 * `bags` slots big; each needs the one before it (bags of `bags - PACK_STEP` slots).
 */
export interface PackDef {
  id: string;
  name: string;
  level: number;
  xp: number;
  bags: number;
  inputs: { id: string; qty: number }[];
}
export const PACK_STEP = 8;
export const PACKS: PackDef[] = [
  { id: 'tan_pack_1', name: 'Hide Satchel', level: 2, xp: 60, bags: 48, inputs: [{ id: 'leather_barktan', qty: 6 }, { id: 'plank_pine', qty: 2 }] },
  { id: 'tan_pack_2', name: 'Miretan Pack', level: 20, xp: 300, bags: 56, inputs: [{ id: 'leather_miretan', qty: 8 }, { id: 'bar_iron', qty: 2 }] },
  { id: 'tan_pack_3', name: 'Smokecured Rucksack', level: 35, xp: 800, bags: 64, inputs: [{ id: 'leather_smoke', qty: 8 }, { id: 'bar_cobalt', qty: 2 }, { id: 'plank_ash', qty: 2 }] },
  { id: 'tan_pack_4', name: 'Rimecured Haversack', level: 50, xp: 1800, bags: 72, inputs: [{ id: 'leather_rime', qty: 8 }, { id: 'bar_star', qty: 2 }, { id: 'plank_iron', qty: 2 }] },
];
export const PACK: Record<string, PackDef> = Object.fromEntries(PACKS.map((p) => [p.id, p]));
