import { MAT } from '../data/items';
import { FACTOR_SAYS, SCORCH_ASH_GOODS, SCORCH_ID, SCORCH_TOWN_GOODS } from '../data/outpost';
import type { Game } from './game';
import { addMat, canAddMat, countMat, removeMat } from './inventory';
import { avgPrice } from './market';
import type { AgentState, GameState } from './state';
import { refOf } from './actor';

/**
 * Outpost 2's trade: Scorchwell Redoubt's Factor's Counter keeps its own price board (docs/design/outpost2.md). For a
 * whitelist of goods it quotes `town going price x m[good]`: ash goods (what the Reach gives) round 0.80, town goods
 * (what the road brings) round 1.25.
 * - Each unit it sells pushes `m` up a step, each unit it buys pushes it down a step; `m` stays in [M_MIN, M_MAX] and
 *   eases back toward its base by M_EASE of the gap per in-game minute. The ease is worked out lazily from the time of
 *   the last trade (`at`), so quoting writes nothing and the offline catch-up needs no hook: the clock moves, the board
 *   settles.
 * - A unit is bought at the board's price before the step and sold at the price after it (bought prices round up, paid
 *   prices down): buying and selling back at once never makes gold.
 * - The factor's purse (no minting): sellers are paid from it, buyers pay into it. It is made (with its one-off float,
 *   ledger `outpost float`) on the first trade; past PURSE_CAP the surplus rides to town with the carts (ledger
 *   `outpost surplus`, a sink). An empty purse cannot pay.
 *
 * Saved: `GameState.outpost.ports[id]` (optional; repaired by ensurePorts through ensureOutpost).
 */

export interface PortSave {
  /** The factor's gold. */
  purse: number;
  /** Price multipliers that have drifted off their base, by good (a missing good sits at its base). */
  m: Record<string, number>;
  /** World time (s) the drift was last worked out at. */
  at: number;
  /** Gold the factor has paid out to sellers and taken from buyers (curiosity, play data). */
  paid?: number;
  took?: number;
}

export const PURSE_START = 4000;
export const PURSE_CAP = 12000;
export const M_ASH = 0.8;
export const M_TOWN = 1.25;
export const M_STEP = 0.01;
export const M_MIN = 0.6;
export const M_MAX = 1.5;
/**
 * Adventurers (haulers.ts) leave the purse a working float and room: they sell to it only while it keeps PURSE_FLOOR,
 * and buy from it only while it stays under PURSE_ROOF (the player alone may drain or fill it).
 */
export const PURSE_FLOOR = 1500;
export const PURSE_ROOF = 11000;
/** Share of the gap to base closed per in-game minute. */
export const M_EASE = 0.02;
/** The town's going price: the order book's volume-weighted average over this window (s). */
const TOWN_WINDOW = 3600;
/** How close to the counter (tiles) the player trades. */
export const FACTOR_RANGE = 4.5;

/** The outposts whose factor keeps its own board. */
export const PORT_IDS: readonly string[] = [SCORCH_ID];
const ASH = new Set(SCORCH_ASH_GOODS);
const TOWN = new Set(SCORCH_TOWN_GOODS);
/** Every good on the board, ash goods first. */
export const FACTOR_GOODS: readonly string[] = [...SCORCH_ASH_GOODS, ...SCORCH_TOWN_GOODS].filter((id) => !!MAT[id]);

/** A good's base multiplier on the board, or 0 when the factor does not trade it. */
export function baseM(good: string): number {
  return ASH.has(good) ? M_ASH : TOWN.has(good) && MAT[good] ? M_TOWN : 0;
}

const clampM = (v: number) => Math.min(M_MAX, Math.max(M_MIN, v));

/** Repair the saved ports (from ensureOutpost): unknown ports and goods dropped, numbers clamped. */
export function ensurePorts(s: GameState) {
  const o = s.outpost as { ports?: unknown } | undefined;
  if (!o || o.ports === undefined) return;
  if (!o.ports || typeof o.ports !== 'object' || Array.isArray(o.ports)) {
    delete o.ports;
    return;
  }
  const ports = o.ports as Record<string, unknown>;
  for (const id of Object.keys(ports)) {
    const p = ports[id] as Partial<PortSave> | null;
    if (!PORT_IDS.includes(id) || !p || typeof p !== 'object') {
      delete ports[id];
      continue;
    }
    p.purse = Number.isFinite(p.purse) ? Math.floor(Math.min(PURSE_CAP, Math.max(0, p.purse!))) : PURSE_START;
    const m: Record<string, number> = {};
    if (p.m && typeof p.m === 'object') for (const k of Object.keys(p.m)) if (baseM(k) && Number.isFinite(p.m[k])) m[k] = clampM(p.m[k]);
    p.m = m;
    p.at = Number.isFinite(p.at) ? Math.min(p.at!, s.time) : s.time;
    for (const k of ['paid', 'took'] as const) if (p[k] !== undefined && !(Number.isFinite(p[k]) && p[k]! >= 0)) delete p[k];
  }
}

/** The saved port, or undefined before its first trade. */
export function portSave(s: GameState, id = SCORCH_ID): PortSave | undefined {
  return (s.outpost as { ports?: Record<string, PortSave> } | undefined)?.ports?.[id];
}

/** The port, made with its float on first need (the outpost save must exist: the player has seen it). */
function port(g: Game, id: string): PortSave {
  const o = g.s.outpost ?? (g.s.outpost = { seen: [], found: [], tally: 0 });
  const ports = (o.ports ??= {});
  let p = ports[id];
  if (!p) {
    p = ports[id] = { purse: PURSE_START, m: {}, at: g.now };
    g.ledger('in', 'outpost float', PURSE_START);
  }
  return p;
}

/** A good's multiplier on the board right now (the drift eased since the last trade; writes nothing). */
export function mNow(s: GameState, good: string, id = SCORCH_ID): number {
  const base = baseM(good);
  const p = portSave(s, id);
  const m = p?.m[good];
  if (m === undefined) return base;
  const mins = Math.max(0, (s.time - p!.at) / 60);
  return base + (m - base) * Math.pow(1 - M_EASE, mins);
}

/** Bring the saved drift up to now (before a trade). */
function settle(p: PortSave, now: number) {
  const mins = (now - p.at) / 60;
  if (mins > 0) {
    const k = Math.pow(1 - M_EASE, mins);
    for (const good of Object.keys(p.m)) {
      const base = baseM(good);
      const v = base + (p.m[good] - base) * k;
      if (Math.abs(v - base) < 0.0005) delete p.m[good];
      else p.m[good] = v;
    }
  }
  p.at = now;
}

/** The town's going price for a good (the order book's average, its base value without trades). */
export function townPrice(g: Game, good: string): number {
  return Math.max(1, avgPrice(g.s.market, good, g.now, TOWN_WINDOW));
}

/** What the factor asks for one unit at multiplier m. */
const askAt = (town: number, m: number) => Math.max(1, Math.ceil(town * m - 1e-9));
/** What the factor pays for one unit at multiplier m. */
const bidAt = (town: number, m: number) => Math.max(1, Math.floor(town * m + 1e-9));

export interface Quote {
  good: string;
  /** Ash good (cheap here) or town good (dear here). */
  ash: boolean;
  town: number;
  m: number;
  base: number;
  /** What the next unit costs from the factor, and what the factor pays for the next unit. */
  buy: number;
  sell: number;
  /** In the player's bags. */
  have: number;
}

/** The board as it stands (the UI, tests). */
export function factorQuotes(g: Game, id = SCORCH_ID): Quote[] {
  const out: Quote[] = [];
  for (const good of FACTOR_GOODS) {
    const town = townPrice(g, good);
    const m = mNow(g.s, good, id);
    out.push({ good, ash: ASH.has(good), town, m, base: baseM(good), buy: askAt(town, m), sell: bidAt(town, clampM(m - M_STEP)), have: countMat(g.p.inv, good) });
  }
  return out;
}

/** The factor's purse as it stands (its float before the first trade). */
export function factorPurse(g: Game, id = SCORCH_ID): number {
  return portSave(g.s, id)?.purse ?? PURSE_START;
}

/** Is the player at that outpost's Factor's Counter? */
export function atFactor(g: Game, id = SCORCH_ID): boolean {
  return id === SCORCH_ID && !g.delve && g.nearStation('scorch_factor', FACTOR_RANGE);
}

/** Who trades at the counter: the player, or an adventurer standing at it (haulers.ts). */
export type FactorWho = 'player' | AgentState;

/**
 * The player (or an adventurer) buys up to `qty` units from the factor, unit by unit at the moving price. An
 * adventurer spends no more than `maxPrice` a unit (their own sense of a fair price). Returns the units bought.
 */
export function factorBuy(g: Game, good: string, qty: number, id = SCORCH_ID, who: FactorWho = 'player', maxPrice = Infinity): number {
  const me = who === 'player';
  if (!baseM(good) || qty < 1 || (me ? !atFactor(g, id) : id !== SCORCH_ID)) return 0;
  const p = port(g, id);
  settle(p, g.now);
  const town = townPrice(g, good);
  let n = 0;
  let spent = 0;
  while (n < qty) {
    const m = p.m[good] ?? baseM(good);
    const price = askAt(town, m);
    if (price > maxPrice || (!me && p.purse + spent + price > PURSE_ROOF)) break;
    if ((me ? g.p.gold : (who as AgentState).gold) < price) {
      if (!n && me) g.toast('Not enough gold', '#ff8080');
      break;
    }
    if (me && !canAddMat(g.p.inv, good, 1)) {
      if (!n) g.toast('Your bags are full!', '#ff7070');
      break;
    }
    if (me) {
      g.p.gold -= price;
      addMat(g.p.inv, good, 1);
    } else {
      (who as AgentState).gold -= price;
    }
    p.m[good] = clampM(m + M_STEP);
    spent += price;
    n++;
  }
  if (!n) return 0;
  if (!me) (who as AgentState).bag[good] = ((who as AgentState).bag[good] ?? 0) + n;
  p.took = (p.took ?? 0) + spent;
  p.purse += spent;
  if (p.purse > PURSE_CAP) {
    g.ledger('out', 'outpost surplus', p.purse - PURSE_CAP);
    p.purse = PURSE_CAP;
  }
  if (me) {
    g.float(g.p.x, g.p.y - 0.9, `-${spent}g`, '#ffcf6a');
    g.emit('inv');
    g.emit('gold');
    g.act('buy', good, n, 'factor');
  }
  g.emit('factor', id);
  return n;
}

/**
 * The player (or an adventurer) sells up to `qty` units to the factor, paid from its purse. An adventurer takes no
 * less than `minPrice` a unit. Returns the units sold.
 */
export function factorSell(g: Game, good: string, qty: number, id = SCORCH_ID, who: FactorWho = 'player', minPrice = 0): number {
  const me = who === 'player';
  if (!baseM(good) || qty < 1 || (me ? !atFactor(g, id) : id !== SCORCH_ID)) return 0;
  qty = Math.min(qty, me ? countMat(g.p.inv, good) : ((who as AgentState).bag[good] ?? 0));
  if (qty < 1) return 0;
  const p = port(g, id);
  settle(p, g.now);
  const town = townPrice(g, good);
  let n = 0;
  let got = 0;
  while (n < qty) {
    const m = clampM((p.m[good] ?? baseM(good)) - M_STEP);
    const price = bidAt(town, m);
    if (price < minPrice || (!me && p.purse - price < PURSE_FLOOR)) break;
    if (p.purse < price) {
      if (me) g.toast(FACTOR_SAYS.broke, '#ff8080');
      break;
    }
    p.purse -= price;
    p.m[good] = m;
    got += price;
    n++;
  }
  if (!n) return 0;
  p.paid = (p.paid ?? 0) + got;
  if (me) {
    removeMat(g.p.inv, good, n);
    g.credit(refOf(g), got, 'factor');
    g.float(g.p.x, g.p.y - 0.9, `+${got}g`, '#ffcf6a');
    g.emit('inv');
    g.act('sell', good, n, 'factor');
  } else {
    const a = who as AgentState;
    a.bag[good] -= n;
    if (a.bag[good] <= 0) delete a.bag[good];
    a.gold += got;
  }
  g.emit('factor', id);
  return n;
}

/** What the factor asks for the next unit of a good, and pays for the next unit (no trade; haulers.ts). */
export function factorNext(g: Game, good: string, id = SCORCH_ID): { buy: number; sell: number; town: number } {
  const town = townPrice(g, good);
  const m = mNow(g.s, good, id);
  return { buy: askAt(town, m), sell: bidAt(town, clampM(m - M_STEP)), town };
}

// ------------------------------------------------------------------ Caravans 4: the town caravan's turn at the counter

/** Units the caravan restocks of a short road good, and the most Reach goods it loads for town, per turn. */
export const CV_RESTOCK_MAX = 12;
export const CV_LOAD_MAX = 12;
/** Steps off base before the factor calls a good short (road goods) or in glut (Reach goods). */
const CV_STEPS = 2;

/** The road good the factor is shortest of (its `m` furthest above base) and the units that would bring it home, or null. */
export function factorShortage(g: Game, id = SCORCH_ID): { good: string; n: number } | null {
  if (!portSave(g.s, id)) return null;
  let best: string | null = null;
  let top = CV_STEPS * M_STEP - 1e-9;
  for (const good of SCORCH_TOWN_GOODS) {
    if (!MAT[good]) continue;
    const d = mNow(g.s, good, id) - M_TOWN;
    if (d > top) ((top = d), (best = good));
  }
  return best ? { good: best, n: Math.min(CV_RESTOCK_MAX, Math.round(top / M_STEP)) } : null;
}

/**
 * The caravan's road goods go on the factor's shelves: each unit pulls the good's `m` a step back toward its base (never
 * past it). No gold moves: the wagon bought them at the gate (caravans.ts). Returns the units that counted.
 */
export function factorRestock(g: Game, good: string, n: number, id = SCORCH_ID): number {
  const p = portSave(g.s, id);
  const base = baseM(good);
  if (!p || !base || !(n >= 1)) return 0;
  settle(p, g.now);
  let k = 0;
  while (k < n && (p.m[good] ?? base) > base + 1e-9) {
    const v = Math.max(base, (p.m[good] ?? base) - M_STEP);
    if (v - base < 0.0005) delete p.m[good];
    else p.m[good] = v;
    k++;
  }
  if (k) g.emit('factor', id);
  return k;
}

/** The Reach goods the factor holds too many of (`m` well under base), most glutted first, CV_LOAD_MAX units in all. */
export function factorGlut(g: Game, id = SCORCH_ID): { good: string; n: number }[] {
  if (!portSave(g.s, id)) return [];
  const out: { good: string; n: number; d: number }[] = [];
  for (const good of SCORCH_ASH_GOODS) {
    if (!MAT[good]) continue;
    const d = M_ASH - mNow(g.s, good, id);
    if (d > CV_STEPS * M_STEP - 1e-9) out.push({ good, n: Math.round(d / M_STEP), d });
  }
  out.sort((a, b) => b.d - a.d || a.good.localeCompare(b.good));
  let left = CV_LOAD_MAX;
  const res: { good: string; n: number }[] = [];
  for (const o of out) {
    if (left <= 0) break;
    const n = Math.min(left, o.n);
    left -= n;
    res.push({ good: o.good, n });
  }
  return res;
}

/**
 * The factor hands Reach goods from its stores to the caravan, to sell on the town's book for him: each unit pulls `m`
 * a step back up toward base (never past it). Returns the units loaded.
 */
export function factorConsign(g: Game, good: string, n: number, id = SCORCH_ID): number {
  const p = portSave(g.s, id);
  const base = baseM(good);
  if (!p || !base || !(n >= 1)) return 0;
  settle(p, g.now);
  let k = 0;
  while (k < n && (p.m[good] ?? base) < base - 1e-9) {
    const v = Math.min(base, (p.m[good] ?? base) + M_STEP);
    if (base - v < 0.0005) delete p.m[good];
    else p.m[good] = v;
    k++;
  }
  if (k) g.emit('factor', id);
  return k;
}

/** Game.credit hook: a buyer on the town's book paid for the factor's consigned goods: the gold rides back to his purse. */
export function factorProceeds(g: Game, gold: number, id = SCORCH_ID) {
  if (!(gold > 0) || !Number.isFinite(gold)) return;
  const p = port(g, id);
  p.purse += gold;
  if (p.purse > PURSE_CAP) {
    g.ledger('out', 'outpost surplus', p.purse - PURSE_CAP);
    p.purse = PURSE_CAP;
  }
  g.emit('factor', id);
}

/** Game.giveMat hook: consigned goods nobody bought (an expired order) go back on the factor's shelves. */
export function factorReturn(g: Game, mat: string, qty: number, id = SCORCH_ID) {
  const p = portSave(g.s, id);
  const base = baseM(mat);
  if (!p || !base || !(qty >= 1)) return;
  settle(p, g.now);
  p.m[mat] = clampM((p.m[mat] ?? base) - M_STEP * Math.floor(qty));
}
