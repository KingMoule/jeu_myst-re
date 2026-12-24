import { BASE, MAT, type Item, type MaterialDef, type Slot } from '../data/items';
import { ITEMS } from '../data/itembook';
import { whenKiln } from '../data/kilnopen';
import { removeMat } from './inventory';
import type { RNG } from '../core/rng';
import type { Game } from './game';
import { refOf } from './actor';

/**
 * Gear durability & repairs — a gold sink that grows with the gear you wear.
 * Items store `dur` (current durability) only once they have been worn; a missing field means "full",
 * so old saves need no migration. At 0 an item is Broken: it stays equipped but gives no stats.
 * Repair gold is destroyed (ledger key `repair`).
 */

/** Durability lost by every equipped item on death (fraction of max). */
export const DEATH_WEAR = 0.1;
/** Wear on the weapon per kill, and on one random worn piece per hit taken (absolute points). */
export const KILL_WEAR = 0.2;
export const HIT_WEAR = 0.06;

export function maxDurability(it: Item): number {
  return 50 + Math.floor(it.ilvl * 0.8) + it.tier * 5;
}

export function durability(it: Item): number {
  return durabilityOf(it, maxDurability(it));
}
/** An item's durability, its max already known. */
function durabilityOf(it: Item, max: number): number {
  const d = it.dur;
  if (d === undefined || !Number.isFinite(d)) return max;
  return Math.max(0, Math.min(max, d));
}

export function isBroken(it: Item): boolean {
  return it.dur !== undefined && it.dur <= 0;
}

/** Wear an item by `amount` points. Returns true if this broke it. */
export function wearItem(it: Item, amount: number): boolean {
  if (amount <= 0) return false;
  const before = durability(it);
  if (before <= 0) return false;
  it.dur = Math.max(0, before - amount);
  return it.dur <= 0;
}

/** Wear every equipped item by a fraction of its max. Returns the items that broke. */
export function wearAll(equip: Partial<Record<Slot, Item>>, frac: number): Item[] {
  const broke: Item[] = [];
  for (const it of Object.values(equip)) if (it && wearItem(it, maxDurability(it) * frac)) broke.push(it);
  return broke;
}

/** Wear one random equipped item (a blow landing somewhere). Returns it if it broke. */
export function wearRandom(r: RNG, equip: Partial<Record<Slot, Item>>, amount: number): Item | null {
  // (perf 3e: counted, then the same pick walked to, without building the worn list; for-in visits the slots in
  // Object.values' order)
  let n = 0;
  for (const k in equip) if (equip[k as Slot]) n++;
  if (!n) return null;
  let at = Math.floor(r.next() * n);
  let it: Item | undefined;
  for (const k in equip) {
    const x = equip[k as Slot];
    if (x && at-- === 0) {
      it = x;
      break;
    }
  }
  return wearItem(it!, amount) ? it! : null;
}

/** Gold to fully restore one item. Scales with item level, rarity and how much is missing. */
export function repairCost(it: Item): number {
  const max = maxDurability(it);
  const missing = max - durability(it);
  if (missing <= 0.01) return 0;
  const full = (4 + it.ilvl * 0.8) * (1 + it.rarity * 0.45);
  return Math.max(1, Math.ceil(full * (missing / max)));
}

export function repairAllCost(items: Iterable<Item>): number {
  let c = 0;
  for (const it of items) c += repairCost(it);
  return c;
}

/**
 * Back to full: no durability stored (perf 3f: cleared rather than deleted. Deleting the field turned every repaired
 * item into a slow dictionary-mode object in V8, and the sim reads items everywhere; JSON leaves an undefined field
 * out, so saves are byte for byte the same).
 */
export function restore(it: Item) {
  if (it.dur !== undefined) it.dur = undefined;
}

export function lowestDurFrac(equip: Partial<Record<Slot, Item>>): number {
  let m = 1;
  // (perf 3e: for-in rather than Object.values, and each piece's max worked out once: asked for every online
  // adventurer on every offline step)
  for (const k in equip) {
    const it = equip[k as Slot];
    if (!it) continue;
    const max = maxDurability(it);
    m = Math.min(m, durabilityOf(it, max) / max);
  }
  return m;
}

/**
 * Coarse agent repair: spend at most 30% of their purse (never bankrupts anyone).
 * Restores items cheapest-per-point first, partially if the budget runs out. Returns gold spent.
 */
export function agentRepair(gear: Partial<Record<Slot, Item>>, gold: number): number {
  let budget = Math.max(0, gold * 0.3);
  let spent = 0;
  const items = Object.values(gear).filter((x): x is Item => !!x && repairCost(x) > 0);
  items.sort((a, b) => durability(a) / maxDurability(a) - durability(b) / maxDurability(b));
  for (const it of items) {
    const c = repairCost(it);
    if (c <= budget) {
      budget -= c;
      spent += c;
      restore(it);
    } else if (budget >= 1) {
      const frac = budget / c;
      const max = maxDurability(it);
      it.dur = Math.min(max, durability(it) + (max - durability(it)) * frac);
      spent += budget;
      budget = 0;
    }
  }
  return spent;
}

// ---------------------------------------------------------------- mending kits (ML2)

/** The mending kits, by id (materials with `mend`). */
export const KIT_IDS: string[] = ['kit_mend_1', 'kit_mend_2', 'kit_mend_3', ...whenKiln(['kit_mend_0']), ...ITEMS.flatMap((e) => (e.mend ? [e.id] : []))];

/** Whether a piece is of the kit's own kind (metal plate, leather, or arms: weapons and shields). */
function kitBest(it: Item, best: NonNullable<MaterialDef['mend']>['best']): boolean {
  const b = BASE[it.base];
  if (!b) return false;
  if (best === 'leather') return !!b.leather;
  if (best === 'arms') return b.slot === 'weapon' || b.slot === 'offhand';
  return !b.leather && !b.wood && b.slot !== 'ring' && b.slot !== 'amulet';
}

/** The kit that suits this gear best (most pieces of its own kind; ties to the rivet pouch). */
export function kitFor(gear: Partial<Record<Slot, Item>>): string {
  let best = KIT_IDS[0];
  let n = -1;
  for (const id of KIT_IDS) {
    let c = 0;
    for (const k in gear) {
      const it = gear[k as Slot];
      if (it && kitBest(it, MAT[id].mend!.best)) c++;
    }
    if (c > n) ((n = c), (best = id));
  }
  return best;
}

/** Durability points a kit gives back to one piece (0 when it is whole). */
export function kitMendPoints(it: Item, mend: NonNullable<MaterialDef['mend']>): number {
  const max = maxDurability(it);
  const missing = max - durability(it);
  if (missing <= 0.01) return 0;
  return Math.min(missing, (max * (kitBest(it, mend.best) ? mend.bestPct : mend.pct)) / 100);
}

/** What a kit would save in smith's gold on this gear (what its mending is worth). */
export function kitValue(gear: Partial<Record<Slot, Item>>, kitId: string): number {
  const mend = MAT[kitId]?.mend;
  if (!mend) return 0;
  let v = 0;
  for (const k in gear) {
    const it = gear[k as Slot];
    if (!it) continue;
    const pts = kitMendPoints(it, mend);
    if (pts > 0) v += ((4 + it.ilvl * 0.8) * (1 + it.rarity * 0.45) * pts) / maxDurability(it);
  }
  return v;
}

/** Mend worn gear with a kit (the kit itself is not touched here). Returns the durability points restored. */
export function applyKit(gear: Partial<Record<Slot, Item>>, kitId: string): number {
  const mend = MAT[kitId]?.mend;
  if (!mend) return 0;
  let total = 0;
  for (const k in gear) {
    const it = gear[k as Slot];
    if (!it) continue;
    const pts = kitMendPoints(it, mend);
    if (pts <= 0) continue;
    total += pts;
    const d = durability(it) + pts;
    if (d >= maxDurability(it) - 0.01) restore(it);
    else it.dur = d;
  }
  return total;
}

/** A kit used up: a material sink, counted at base value (ledger `matOut.kits`). */
export function ledgerKit(g: Game, kitId: string) {
  const L = (g.s.ledger.matOut ??= {});
  L.kits = (L.kits ?? 0) + (MAT[kitId]?.baseValue ?? 0);
}

/** The player uses a mending kit from the bags on their equipped gear. Returns true when it mended something. */
export function useKit(g: Game, slot: number): boolean {
  const e = g.p.inv[slot];
  if (!e || e.kind !== 'mat' || !MAT[e.id]?.mend) return false;
  const id = e.id;
  if (kitValue(g.p.equip, id) <= 0) {
    g.toast('Your gear needs no mending.', '#cccccc');
    return false;
  }
  const pts = applyKit(g.p.equip, id);
  removeMat(g.p.inv, id, 1);
  ledgerKit(g, id);
  g.recalc();
  g.float(g.p.x, g.p.y - 1, `${MAT[id].name}: +${Math.round(pts)} durability`, MAT[id].color);
  g.emit('sfx', 'gather', 'mining');
  g.emit('inv');
  g.emit('equip');
  return true;
}

// ---------------------------------------------------------------- player

function announceBroken(g: Game, broke: Item[]) {
  if (!broke.length) return;
  g.recalc();
  for (const it of broke) g.system(`Your [${it.name}] has broken! Repair it at General Goods in town.`, '#ff7070');
  g.toast('Gear broken!', '#ff7070');
  g.emit('equip');
}

/** Player gear wear: 'death' (every piece), 'hit' (one random piece), 'kill' (weapon). */
export function playerWear(g: Game, kind: 'death' | 'hit' | 'kill') {
  const eq = g.p.equip;
  let broke: Item[] = [];
  if (kind === 'death') broke = wearAll(eq, DEATH_WEAR);
  else if (kind === 'hit') {
    const it = wearRandom(g.r, eq, HIT_WEAR);
    if (it) broke = [it];
  } else if (eq.weapon && wearItem(eq.weapon, KILL_WEAR)) broke = [eq.weapon];
  announceBroken(g, broke);
}

/** Every item the player owns that needs mending (equipped first, then bags). */
export function playerRepairables(g: Game): Item[] {
  const out: Item[] = [];
  for (const it of Object.values(g.p.equip)) if (it && repairCost(it) > 0) out.push(it);
  for (const e of g.p.inv) if (e?.kind === 'item' && repairCost(e.item) > 0) out.push(e.item);
  return out;
}

/** What the player pays to mend `items` (guild hall discounts included). */
export function playerRepairCost(g: Game, items: Iterable<Item>): number {
  const c = repairAllCost(items);
  return c > 0 ? Math.max(1, Math.ceil(c * (g.sim?.guilds.repairMult(refOf(g)) ?? 1))) : 0;
}

export function playerRepairAll(g: Game): number {
  if (!g.nearStation('vendor', 3.5)) {
    g.toast('Repairs are done at General Goods in town.', '#ff8080');
    return 0;
  }
  return repairEverything(g);
}

/** All of it mended for the gold it costs, wherever the caller allows it (General Goods above; Hilde: op `townRepair`). */
export function repairEverything(g: Game): number {
  const items = playerRepairables(g);
  const cost = playerRepairCost(g, items);
  if (cost <= 0) {
    g.toast('Nothing needs repairing.');
    return 0;
  }
  if (g.p.gold < cost) {
    g.toast('Not enough gold', '#ff8080');
    return 0;
  }
  g.p.gold -= cost;
  g.ledger('out', 'repair', cost);
  for (const it of items) restore(it);
  g.p.stats.repairs = (g.p.stats.repairs ?? 0) + 1;
  g.recalc();
  g.float(g.p.x, g.p.y - 1, `-${cost}g`, '#ffb347');
  g.emit('gold');
  g.emit('inv');
  g.emit('equip');
  return cost;
}
