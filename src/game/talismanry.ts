import type { RNG } from '../core/rng';
import { AFFIXES, type AffixDef, type Item, type Rarity, type StatId } from '../data/items';
import { craftedIlvl } from '../data/recipes';
import { TALISMAN, type TalismanDef } from '../data/talismans';
import { affixValue, makeItem } from './loot';

/**
 * Talismanry (the Trophy Lodge): monster trophies carved into rings and amulets. A talisman is ordinary jewellery
 * (tier 0, like dropped rings and amulets) with one twist: it always carries its trophy's virtue, as the first of the
 * affixes its rarity allows (so a talisman is never plain: Uncommon at least). The virtue's strength is the carver's
 * mastery, not luck: it grows with their Talismanry above the pattern's level, so a veteran's Cinderheart Band burns
 * hotter than a novice's. Enchanting's Reforge rerolls the other affixes but leaves the virtue (enchanting.ts).
 */

const AFFIX_OF = new Map<StatId, AffixDef>(AFFIXES.map((a) => [a.stat, a]));

/** A virtue in a word (chat lines about a fresh carve). */
const VIRTUE_WORDS: Partial<Record<StatId, string>> = { hp: 'grit', gatherYield: 'plenty', xpGain: 'insight', lifeOnHit: 'thirst', dmgPct: 'fury', critDmg: 'bite', regen: 'mending', gatherSpeed: 'quickness', moveSpeed: 'swiftness' };
export const virtueLabel = (s: StatId): string => VIRTUE_WORDS[s] ?? 'virtue';

/** The talisman pattern a recipe carves, if it is one. */
export const talismanOf = (recipeId: string | number | undefined): TalismanDef | undefined => (typeof recipeId === 'string' ? TALISMAN[recipeId] : undefined);

/** How much of a trophy's virtue a carver draws out (0.15..1): 30% at the pattern's level, full 20 levels above it. */
export function virtueStrength(lvl: number, pattern: number): number {
  const s = 0.3 + 0.035 * (lvl - pattern);
  return Number.isFinite(s) ? Math.max(0.15, Math.min(1, s)) : 0.15;
}

/** A virtue's value at item level `ilvl` for a roll `q` (0..1), on the same scale as any rolled affix. */
export function virtueValue(stat: StatId, ilvl: number, q: number): number {
  return affixValue(AFFIX_OF.get(stat)!, ilvl, Math.max(0, Math.min(1, q)));
}

/** Spread of a carve's virtue around the carver's strength. */
const VIRTUE_SPREAD = 0.2;

/** The virtue a carver of level `lvl` can expect from a pattern: [lowest, highest] value. */
export function virtueRange(t: TalismanDef, lvl: number): [number, number] {
  const ilvl = craftedIlvl(t.tier, lvl);
  const s = virtueStrength(lvl, t.level);
  return [virtueValue(t.virtue, ilvl, s - VIRTUE_SPREAD / 2), virtueValue(t.virtue, ilvl, s + VIRTUE_SPREAD / 2)];
}

/** The rarity a carve comes out at: the crafting roll, but never Common (the virtue is an affix). */
export const talismanRarity = (rarity: Rarity): Rarity => (rarity < 1 ? 1 : rarity);

/**
 * Carve a talisman: the pattern's ring or amulet at the item level its tier and the carver's Talismanry give (like
 * crafted gear), with the rarity's usual number of affixes, the first of them being the trophy's virtue (a rolled
 * affix of the same stat gives way to it). Named after the pattern.
 */
export function makeTalisman(r: RNG, t: TalismanDef, lvl: number, rarity: Rarity, crafter?: string): Item {
  const ilvl = craftedIlvl(t.tier, lvl);
  const it = makeItem(r, t.base, 0, ilvl, talismanRarity(rarity), crafter);
  const q = virtueStrength(lvl, t.level) + (r.next() - 0.5) * VIRTUE_SPREAD;
  const n = Math.max(1, it.affixes.length);
  it.affixes = [{ stat: t.virtue, value: virtueValue(t.virtue, ilvl, q) }, ...it.affixes.filter((a) => a.stat !== t.virtue)].slice(0, n);
  it.virtue = t.virtue;
  it.name = t.name;
  return it;
}
