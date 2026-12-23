// What somebody wears as one whole number, for the realm's wire (folkwire.ts): only what is seen of it, so a page draws
// an adventurer or another player in their own plates (render/figures.ts). Sent with the row that names them, and again
// when it changes. DOM-free.
//   bits 0-3 head, 4-6 its rarity, 7-10 chest, 11-13 its rarity, 14-17 legs, 18-21 hands, 22-25 feet: a piece is its
//   tier + 1, 8 more if it is leather, 0 for none; 26-28 the shield's tier + 1 (0: none), 29-31 its rarity
import { RNG } from '../../core/rng';
import { BASE, type Item, type Rarity, type Slot } from '../../data/items';
import { makeItem } from '../loot';

type Worn = Partial<Record<Slot, Item>>;

/** Each worn slot: where its piece and (if it shows) its rarity are, what it is made as on a page: metal, leather. */
const PIECES: [slot: Slot, at: number, rarityAt: number, metal: string, leather: string][] = [
  ['head', 0, 4, 'helm', 'lth_hood'],
  ['chest', 7, 11, 'cuirass', 'lth_jerkin'],
  ['legs', 14, -1, 'greaves', 'greaves'],
  ['hands', 18, -1, 'gauntlets', 'lth_gloves'],
  ['feet', 22, -1, 'boots', 'lth_boots'],
];
const LEATHER = 8;
const SHIELD = 26;
const SHIELD_RARITY = 29;
const tierOf = (it: Item) => Math.max(0, Math.min(4, it.tier)) + 1;
const rarityOf = (it: Item) => Math.max(0, Math.min(5, it.rarity));

export function wornCode(gear: Worn): number {
  let c = 0;
  for (const [slot, at, rarityAt] of PIECES) {
    const it = gear[slot];
    if (!it) continue;
    c |= (tierOf(it) + (BASE[it.base]?.leather ? LEATHER : 0)) << at;
    if (rarityAt >= 0) c |= rarityOf(it) << rarityAt;
  }
  const off = gear.offhand;
  if (off?.base === 'shield') c |= (tierOf(off) << SHIELD) | (rarityOf(off) << SHIELD_RARITY);
  return c >>> 0;
}

/** A plain piece that looks the part (its rarity is a colour here: no affix is rolled for it). */
function piece(base: string, tier: number, rarity: number): Item {
  const it = makeItem(new RNG(1), base, Math.max(0, Math.min(4, tier - 1)), 1, 0);
  it.rarity = Math.min(5, rarity) as Rarity;
  return it;
}

/** The pieces a code tells of, onto `gear`. */
export function wear(gear: Worn, code: number): void {
  const bits = (at: number, n: number) => (code >>> at) & ((1 << n) - 1);
  for (const [slot, at, rarityAt, metal, leather] of PIECES) {
    const v = bits(at, 4);
    if (v) gear[slot] = piece(v > LEATHER ? leather : metal, v > LEATHER ? v - LEATHER : v, rarityAt < 0 ? 0 : bits(rarityAt, 3));
  }
  if (bits(SHIELD, 3)) gear.offhand = piece('shield', bits(SHIELD, 3), bits(SHIELD_RARITY, 3));
}
