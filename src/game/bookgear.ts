/**
 * Patterns (data/itembook.ts PatternEntry): named gear made of parts and finds. A pattern's piece is ordinary gear of its
 * base and tier with one stat that is always there, first of its affixes: its `grain`, as a leather piece's is, on the same
 * curve (`virtueStrength`: 30% at the pattern's level, full 20 levels above). Uncommon at least. It keeps its name and its
 * grain through Reforge, and is no talisman (`virtue`): the stone rings do not open to it.
 */
import type { RNG } from '../core/rng';
import { BOOK_TALISMANS, PATTERN, PATTERNS, type PatternEntry } from '../data/itembook';
import { BASE, MAT, type Item, type Rarity } from '../data/items';
import { craftedIlvl, type Recipe } from '../data/recipes';
import { TALISMAN } from '../data/talismans';
import { POWER_WEIGHT, makeItem } from './loot';
import { virtueStrength, virtueValue } from './talismanry';

export const patternPiece = (recipeId: string): PatternEntry | undefined => PATTERN[recipeId];

const SPREAD = 0.2;
const jewel = (base: string) => BASE[base].slot === 'ring' || BASE[base].slot === 'amulet';

/** The sure stat a maker of level `lvl` can expect: [lowest, highest]. */
export function patternRange(p: PatternEntry, lvl: number): [number, number] {
  const ilvl = craftedIlvl(p.tier, lvl);
  const s = virtueStrength(lvl, p.level);
  return [virtueValue(p.stat, ilvl, s - SPREAD / 2), virtueValue(p.stat, ilvl, s + SPREAD / 2)];
}

export function makePattern(r: RNG, p: PatternEntry, lvl: number, rarity: Rarity, crafter?: string): Item {
  const ilvl = craftedIlvl(p.tier, lvl);
  const it = makeItem(r, p.base, jewel(p.base) ? 0 : p.tier, ilvl, (rarity < 1 ? 1 : rarity) as Rarity, crafter);
  const n = Math.max(1, it.affixes.length);
  const value = virtueValue(p.stat, ilvl, virtueStrength(lvl, p.level) + (r.next() - 0.5) * SPREAD);
  it.affixes = [{ stat: p.stat, value }, ...it.affixes.filter((a) => a.stat !== p.stat)].slice(0, n);
  it.grain = p.stat;
  it.name = p.name;
  return it;
}

/** What its makers hold a pattern's piece to be worth, or a carving's of the book: this many times the goods in it, whatever a plain piece of its kind sells for (a ring of tier 4 sells for half of what a trophy is worth: nobody would set one). */
export const PATTERN_VALUE = 1.8;
const worthOf = (goods: readonly (readonly [string, number])[]) => PATTERN_VALUE * goods.reduce((s, [id, n]) => s + (MAT[id]?.baseValue ?? 0) * n, 0);
const VALUES = new Map([
  ...PATTERNS.map((p) => [`${p.base} ${p.name}`, worthOf(Object.entries(p.in))] as const),
  ...BOOK_TALISMANS.map((t) => [`${t.base} ${t.name}`, worthOf(t.inputs.map((i) => [i.id, i.qty] as const))] as const),
]);
/** The value of a pattern's piece to its maker, or a book carving's (undefined: neither). */
export const patternValue = (it: Pick<Item, 'base' | 'name' | 'grain' | 'virtue'>): number | undefined => (it.grain || it.virtue ? VALUES.get(`${it.base} ${it.name}`) : undefined);

const NAMED = new Set(PATTERNS.map((p) => `${p.base} ${p.name}`));
/** Does this piece keep its name at the Runestone Circle: a talisman, or a pattern's? */
export const keepsName = (it: Item): boolean => !!it.virtue || NAMED.has(`${it.base} ${it.name}`);

const WORTH = new Map<string, number>();
/** What a plain (Uncommon) piece of a gear row sells for by a maker of level `lvl`, near enough (loot.ts makeItem, itemPower, itemValue). No dice. */
export function pieceWorth(r: Recipe, lvl: number): number {
  const key = `${r.id} ${lvl}`;
  let v = WORTH.get(key);
  if (v !== undefined) return v;
  const b = BASE[r.outGear!.base];
  const ilvl = craftedIlvl(r.outGear!.tier, lvl);
  const mul = (1 + ilvl * 0.18 + Math.pow(ilvl, 1.35) * 0.02) * 1.06;
  const stat = PATTERN[r.id]?.stat ?? TALISMAN[r.id]?.virtue;
  const sure = stat ? virtueValue(stat, ilvl, virtueStrength(lvl, r.level)) : 0;
  const power = (b.dmg ?? 0) * 4 * mul * (b.slot === 'weapon' ? 1 : 0.6) * 2.2 + (b.armor ?? 0) * 3 * mul * 1.2 + (b.hp ?? 0) * 10 * mul * 0.35 + sure * (stat ? POWER_WEIGHT[stat] ?? 1 : 0);
  // (the random affix or two beside: a seventh more)
  v = Math.max(5, Math.round(power * 1.15 * 1.6 * 1.9 + ilvl * 2));
  WORTH.set(key, v);
  return v;
}
