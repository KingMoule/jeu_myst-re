import type { RNG } from '../core/rng';
import { BOOK_RECARVE } from '../data/itembook';
import { AFFIXES, type AffixDef, type Item, type Rarity, type StatId } from '../data/items';
import { craftedIlvl } from '../data/recipes';
import { TALISMAN, TALISMANS, type TalismanDef } from '../data/talismans';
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
const VIRTUE_WORDS: Partial<Record<StatId, string>> = { hp: 'grit', gatherYield: 'plenty', xpGain: 'insight', lifeOnHit: 'thirst', dmgPct: 'fury', critDmg: 'bite', regen: 'mending', gatherSpeed: 'quickness', moveSpeed: 'swiftness', crit: 'menace', magicFind: 'tribute', atkSpeed: 'haste' };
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

/**
 * A pattern's virtue at item level `ilvl` for a roll `q`: a trophy of the strong (`mul`, Talismanry 2) carves it
 * stronger, never past the affix's own cap.
 */
export function patternVirtue(t: TalismanDef, ilvl: number, q: number): number {
  const v = virtueValue(t.virtue, ilvl, q);
  if (!t.mul || t.mul === 1) return v;
  const def = AFFIX_OF.get(t.virtue)!;
  const m = Math.min(def.cap ?? Infinity, v * t.mul);
  return m < 10 ? Math.round(m * 10) / 10 : Math.round(m);
}

/** Spread of a carve's virtue around the carver's strength. */
const VIRTUE_SPREAD = 0.2;

/** The virtue a carver of level `lvl` can expect from a pattern: [lowest, highest] value. */
export function virtueRange(t: TalismanDef, lvl: number): [number, number] {
  const ilvl = craftedIlvl(t.tier, lvl);
  const s = virtueStrength(lvl, t.level);
  return [patternVirtue(t, ilvl, s - VIRTUE_SPREAD / 2), patternVirtue(t, ilvl, s + VIRTUE_SPREAD / 2)];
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
  it.affixes = [{ stat: t.virtue, value: patternVirtue(t, ilvl, q) }, ...it.affixes.filter((a) => a.stat !== t.virtue)].slice(0, n);
  it.virtue = t.virtue;
  it.name = t.name;
  return it;
}

// ---- Re-carving (Talismanry 2) -------------------------------------------------------------------------------------

/**
 * At the Lodge a carver can work a trophy of the strong into a finished talisman to draw more of its virtue out: the
 * virtue always rises (a fresh carve at the carver's strength plus the trophy's push, or one notch), never past the
 * pattern's best (a perfect carve) and at most RECARVE_MAX times. Each one costs a trophy and a fee that grows with
 * the item level and every earlier re-carve: a gold sink (ledger 'recarve').
 */
export const RECARVE_MAX = 3;
/** The trophies a re-carve takes, and how far each pushes the roll above the carver's strength. */
export const RECARVE_TROPHIES: Record<string, number> = { champion_fang: 0.15, tyrant_horn: 0.4, ...BOOK_RECARVE };

/** The pattern a talisman was carved from (names survive Reforge, Inscribe and Ascend). */
export function patternOf(it: Item): TalismanDef | undefined {
  if (!it.virtue) return undefined;
  return TALISMANS.find((t) => t.name === it.name && t.base === it.base && t.virtue === it.virtue) ?? TALISMANS.find((t) => t.base === it.base && t.virtue === it.virtue);
}

/** The best a talisman's virtue can be pushed to: a perfect carve of its pattern at its item level. */
export function virtueCeiling(t: TalismanDef, ilvl: number): number {
  return patternVirtue(t, ilvl, 1);
}

/** Gold a re-carve costs. */
export function recarveCost(it: Item): number {
  return Math.round((40 + it.ilvl * 5) * (1 + (it.recarves ?? 0)));
}

/** Why this talisman cannot be re-carved now (null if it can). */
export function recarveBlock(it: Item, lvl: number, gold: number, trophies: number): string | null {
  const t = patternOf(it);
  if (!t) return 'Not a talisman';
  const v = it.affixes.find((a) => a.stat === t.virtue);
  if (!v) return 'Its virtue is gone';
  if (lvl < t.level) return `Needs Talismanry ${t.level}`;
  if ((it.recarves ?? 0) >= RECARVE_MAX) return 'Re-carved as far as it goes';
  if (v.value >= virtueCeiling(t, it.ilvl)) return 'Its virtue is fully drawn out';
  if (trophies < 1) return 'No trophy to carve in';
  if (gold < recarveCost(it)) return 'Not enough gold';
  return null;
}

/** Re-carve a talisman's virtue with a trophy (checks are the caller's: recarveBlock). Returns [before, after]. */
export function recarve(r: RNG, it: Item, lvl: number, trophy: string): [number, number] {
  const t = patternOf(it)!;
  const v = it.affixes.find((a) => a.stat === t.virtue)!;
  const before = v.value;
  const q = virtueStrength(lvl, t.level) + (RECARVE_TROPHIES[trophy] ?? 0) + (r.next() - 0.5) * VIRTUE_SPREAD;
  const notch = before < 10 ? 0.1 : 1;
  const after = Math.min(virtueCeiling(t, it.ilvl), Math.max(patternVirtue(t, it.ilvl, q), Math.round((before + notch) * 10) / 10));
  v.value = after;
  it.recarves = (it.recarves ?? 0) + 1;
  return [before, after];
}
