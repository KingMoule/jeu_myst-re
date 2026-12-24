import type { RNG } from '../core/rng';
import { BASE, type InvEntry, type Item, type Rarity, type StatId } from '../data/items';
import { LEATHER_PATTERN, PACK, PACK_STEP, type LeatherPatternDef, type PackDef } from '../data/leather';
import { craftedIlvl } from '../data/recipes';
import { bagSize } from './inventory';
import { itemName, makeItem } from './loot';
import { virtueStrength, virtueValue } from './talismanry';

/**
 * Leatherwork (the Tannery): light gear stitched from cured leather. A leather piece is ordinary armour of its tier
 * with one twist, its cut's grain: a fixed affix it always carries first (so it is never plain: Uncommon at least).
 * How much of the grain the tanner works in is their mastery, not luck, on the same curve as a talisman's virtue (30%
 * at the pattern's level, full 20 levels above it). Enchanting's Reforge rerolls the other affixes but leaves the
 * grain (enchanting.ts). Packs (data/leather.ts PACKS) make the player's bags bigger, a row at a time.
 */

/** The leather pattern a recipe stitches, if it is one. */
export const leatherOf = (recipeId: string | number | undefined): LeatherPatternDef | undefined => (typeof recipeId === 'string' ? LEATHER_PATTERN[recipeId] : undefined);
/** The pack a recipe sews, if it is one. */
export const packOf = (recipeId: string | number | undefined): PackDef | undefined => (typeof recipeId === 'string' ? PACK[recipeId] : undefined);

/** Is this a piece of leather gear (stitched at the Tannery)? */
export const isLeather = (it: Item): boolean => !!BASE[it.base]?.leather;

/** Spread of a stitch's grain around the tanner's strength. */
const GRAIN_SPREAD = 0.2;

/** The grain a tanner of level `lvl` can expect from a pattern: [lowest, highest] value. */
export function grainRange(p: LeatherPatternDef, lvl: number): [number, number] {
  const ilvl = craftedIlvl(p.tier, lvl);
  const s = virtueStrength(lvl, p.level);
  return [virtueValue(p.grain, ilvl, s - GRAIN_SPREAD / 2), virtueValue(p.grain, ilvl, s + GRAIN_SPREAD / 2)];
}

/**
 * Stitch a leather piece: the pattern's base at the item level its tier and the tanner's Leatherwork give (like any
 * crafted gear), with its rarity's usual number of affixes, the first being the cut's grain (a rolled affix of the
 * same stat gives way to it), never Common. Named like any gear, so its first word is the grain's ("Elusive Miretan
 * Jerkin").
 */
export function makeLeather(r: RNG, p: LeatherPatternDef, lvl: number, rarity: Rarity, crafter?: string): Item {
  const ilvl = craftedIlvl(p.tier, lvl);
  const it = makeItem(r, p.base, p.tier, ilvl, (rarity < 1 ? 1 : rarity) as Rarity, crafter);
  const q = virtueStrength(lvl, p.level) + (r.next() - 0.5) * GRAIN_SPREAD;
  const n = Math.max(1, it.affixes.length);
  it.affixes = [{ stat: p.grain, value: virtueValue(p.grain, ilvl, q) }, ...it.affixes.filter((a) => a.stat !== p.grain)].slice(0, n);
  it.grain = p.grain;
  it.name = itemName(r, it);
  return it;
}

/** The grain's word for a stat (chat lines). */
const GRAIN_WORDS: Partial<Record<StatId, string>> = { crit: 'a keen eye', gatherYield: "a skinner's touch", moveSpeed: 'a quick step', evasion: 'evasion' };
export const grainLabel = (s: StatId): string => GRAIN_WORDS[s] ?? 'grain';

/** Can the player sew this pack now? null when yes, else why not (bags already that big, or the pack before first). */
export function packBlock(inv: readonly (InvEntry | null)[], p: PackDef): string | null {
  const size = bagSize(inv);
  if (size >= p.bags) return 'Already sewn';
  if (size < p.bags - PACK_STEP) return `Needs bags of ${p.bags - PACK_STEP} slots first`;
  return null;
}

/** Sew a pack on: the bags grow to its size (never shrink). Returns the slots added. */
export function sewPack(inv: (InvEntry | null)[], p: PackDef): number {
  const size = bagSize(inv);
  const add = Math.max(0, p.bags - size);
  inv.splice(size, 0, ...new Array<null>(add).fill(null)); // (before the pouch)
  return add;
}
