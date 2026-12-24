import { RNG } from '../core/rng';
import {
  AFFIXES,
  BASE,
  DROP_BASES,
  LEATHER_TIER_NAMES,
  RARITY_AFFIXES,
  TIER_NAMES,
  WOOD_TIER_NAMES,
  type Affix,
  type AffixDef,
  type Item,
  type Rarity,
  type Slot,
  type StatId,
} from '../data/items';
import { newId } from '../core/util';

const PREFIX_WORDS: Partial<Record<StatId, string>> = {
  dmgFlat: 'Cruel',
  dmgPct: 'Savage',
  hp: 'Stalwart',
  armor: 'Warded',
  atkSpeed: 'Swift',
  crit: 'Keen',
  critDmg: 'Brutal',
  lifeOnHit: 'Leeching',
  moveSpeed: 'Fleet',
  regen: 'Mending',
  goldFind: 'Gilded',
  magicFind: 'Fortunate',
  xpGain: 'Sage',
  gatherSpeed: 'Busy',
  gatherYield: 'Bountiful',
  craftSave: 'Thrifty',
  evasion: 'Elusive',
};
const SUFFIX_WORDS = ['of the Fox', 'of Embers', 'of the Deep', 'of Ruin', 'of the Bear', 'of Dawn', 'of Echoes', 'of the Hollow', 'of Thorns', 'of the Gale', 'of Ash', 'of Winter'];
const LEGEND_NAMES = ['Dawnsplitter', 'The Quiet Oath', 'Hollowheart', 'Graveward', 'Emberwake', 'Thornmother', 'Starfall', 'Widowmaker', 'The Last Lantern', 'Ninefold', 'Mirebane', 'Kingsbreath', 'Gloomcaller', 'Saltfang'];

export function affixValue(def: AffixDef, ilvl: number, roll: number): number {
  let v = (def.base + def.perIlvl * ilvl) * (0.7 + roll * 0.6);
  if (def.cap) v = Math.min(def.cap, v);
  return v < 10 ? Math.round(v * 10) / 10 : Math.round(v);
}

/** Roll rarity. magicFind is a % bonus. Higher source bonus (bosses) shifts upward. */
export function rollRarity(r: RNG, magicFind: number, bonus = 0): Rarity {
  const mf = 1 + magicFind / 100;
  const x = r.next();
  const t = [0.0006 * mf * (1 + bonus * 4), 0.006 * mf * (1 + bonus * 3), 0.045 * mf * (1 + bonus * 2), 0.2 * mf * (1 + bonus)];
  if (bonus >= 2 && x < 0.0004 * mf * bonus) return 5;
  if (x < t[0]) return 4;
  if (x < t[1]) return 3;
  if (x < t[2]) return 2;
  if (x < t[3]) return 1;
  return 0;
}

export function tierForIlvl(ilvl: number): number {
  return ilvl < 16 ? 1 : ilvl < 31 ? 2 : ilvl < 46 ? 3 : 4;
}

/** Perf 3f: the affixes a slot can roll, in AFFIXES order (static data; the same list for every item of the slot). */
const POOLS = new Map<string, AffixDef[]>();
export function affixPool(slot: string): AffixDef[] {
  let p = POOLS.get(slot);
  if (!p) POOLS.set(slot, (p = AFFIXES.filter((a) => !a.slots || a.slots.includes(slot as Slot))));
  return p;
}

/** A piece's own damage, armour and health, before its affixes: by its base, item level and rarity alone. */
export function baseNumbers(baseId: string, ilvl: number, rarity: Rarity): { dmg: number; armor: number; hp: number } {
  const base = BASE[baseId];
  const mul = 1 + ilvl * 0.18 + Math.pow(ilvl, 1.35) * 0.02;
  const rarityMul = 1 + rarity * 0.06;
  return {
    dmg: base.dmg ? Math.round(base.dmg * 4 * mul * rarityMul * (base.slot === 'weapon' ? 1 : 0.6)) : 0,
    armor: base.armor ? Math.round(base.armor * 3 * mul * rarityMul) : 0,
    hp: base.hp ? Math.round(base.hp * 10 * mul * rarityMul) : 0,
  };
}

export function makeItem(r: RNG, baseId: string, tier: number, ilvl: number, rarity: Rarity, crafter?: string): Item {
  const base = BASE[baseId];
  const { dmg, armor, hp } = baseNumbers(baseId, ilvl, rarity);
  const [mn, mx] = RARITY_AFFIXES[rarity];
  const count = r.int(mn, mx);
  const pool = affixPool(base.slot);
  const affixes: Affix[] = [];
  const used = new Set<StatId>();
  for (let i = 0; i < count && used.size < pool.length; i++) {
    let def = r.pick(pool);
    let guard = 0;
    while (used.has(def.stat) && guard++ < 30) def = r.pick(pool);
    if (used.has(def.stat)) break;
    used.add(def.stat);
    const roll = rarity >= 4 ? 0.4 + r.next() * 0.6 : r.next();
    affixes.push({ stat: def.stat, value: affixValue(def, ilvl, roll) * (rarity === 5 ? 1.25 : 1) });
  }
  const item: Item = { uid: newId('it'), base: baseId, tier, ilvl, rarity, affixes, dmg, armor, hp, name: '', crafter };
  item.name = itemName(r, item);
  return item;
}

export function itemName(r: RNG, item: Item): string {
  const base = BASE[item.base];
  const mat = base.slot === 'ring' || base.slot === 'amulet' ? '' : (base.wood ? WOOD_TIER_NAMES : base.leather ? LEATHER_TIER_NAMES : TIER_NAMES)[item.tier] + ' ';
  if (item.rarity >= 4) return r.pick(LEGEND_NAMES) + ', ' + mat + base.name;
  if (item.rarity === 0) return mat + base.name;
  const pre = item.affixes[0] ? PREFIX_WORDS[item.affixes[0].stat] + ' ' : '';
  const suf = item.rarity >= 2 ? ' ' + r.pick(SUFFIX_WORDS) : '';
  return pre + mat + base.name + suf;
}

/** How much more a kind's favoured bases weigh in its gear roll (MonsterDef.lean). */
export const LEAN = 3;

/** `lean`: the bases the beast favours. The same draws with or without it. */
export function randomDrop(r: RNG, ilvl: number, magicFind: number, bonus = 0, lean?: readonly string[]): Item {
  // (leather is only ever stitched at the Tannery: monsters drop the other bases, as they always have)
  const base = r.weighted(DROP_BASES, (b) => (b.slot === 'ring' || b.slot === 'amulet' ? 0.5 : 1) * (lean?.includes(b.id) ? LEAN : 1));
  const rarity = rollRarity(r, magicFind, bonus);
  const tier = base.slot === 'ring' || base.slot === 'amulet' ? 0 : tierForIlvl(ilvl);
  return makeItem(r, base.id, tier, ilvl, rarity);
}

/** A single number summarizing an item's power; used for AI decisions and pricing. */
/** How much one point of each affix stat is worth in item power (hoisted: itemPower runs in hot sim loops). */
export const POWER_WEIGHT: Partial<Record<StatId, number>> = { dmgFlat: 2.5, dmgPct: 1.6, hp: 0.35, armor: 1.2, atkSpeed: 2, crit: 2, critDmg: 0.6, lifeOnHit: 2, moveSpeed: 1, regen: 2.5, goldFind: 0.4, magicFind: 0.5, xpGain: 0.8, gatherSpeed: 0.6, gatherYield: 0.6, craftSave: 0.5, evasion: 3 };

export function itemPower(it: Item): number {
  let p = it.dmg * 2.2 + it.armor * 1.2 + it.hp * 0.35;
  for (const a of it.affixes) p += a.value * (POWER_WEIGHT[a.stat] ?? 1);
  // hand-made gear carries a power or a set bonus on top of its numbers
  if (it.uniqueId) p *= 1.35;
  else if (it.setId) p *= 1.2;
  return Math.round(p);
}

/** Estimated "fair" gold value. */
export function itemValue(it: Item): number {
  const pw = itemPower(it);
  return Math.max(5, Math.round(pw * 1.6 * Math.pow(1.9, it.rarity) + it.ilvl * 2));
}

/** What a vendor pays. Intentionally low: a floor, not a business. */
export function vendorPrice(it: Item): number {
  return Math.max(1, Math.round(itemValue(it) * 0.18));
}
