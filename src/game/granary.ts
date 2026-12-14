import { RNG } from '../core/rng';
import { CROP } from '../data/crops';
import { MAT } from '../data/items';
import type { Game } from './game';
import { countMat, removeMat } from './inventory';
import type { AgentState, GameState } from './state';

/**
 * Granary Orders: the town's kitchens and storehouses pin crop orders on the post by the Tilled Field.
 * Orders never expire and never cost anything. The player gets a quiet head start on each fresh order; after that,
 * any adventurer who walks into the trading post with the goods may fill it instead (and a new one is posted).
 * Rewards are gold (ledger "granary"), Cultivation xp and a few seeds. Crops handed in leave the economy (a sink).
 */

export interface CropOrder {
  id: number;
  patron: string;
  mat: string;
  qty: number;
  gold: number;
  xp: number;
  /** Seeds handed over with the payment. */
  seeds: { id: string; qty: number };
  postedAt: number;
}

export interface GranaryState {
  open: CropOrder[];
  nextId: number;
  /** World time when the next order may be posted. */
  nextAt: number;
  /** Orders filled by anyone. */
  filled: number;
  /** Orders the player filled. */
  byPlayer: number;
}

export const GRANARY_MAX = 3;
/** World seconds a fresh order is left for the player before adventurers may fill it. */
export const PLAYER_HEAD_START = 1800;
/** World seconds between postings (min, max). */
const POST_GAP: [number, number] = [600, 1200];

export const GRANARY_PATRONS = [
  'the Brindlehollow Granary',
  'the Low Lantern inn',
  "Widow Pell's bakehouse",
  "the Wardens' mess hall",
  'the hedge-school kitchen',
  "Miller Osgood's stores",
  'the riverside soup line',
];

/** What may be ordered: crops, plus a couple of hearth goods made from them. `min`: Cultivation level the board wants. */
export const GRANARY_GOODS: { mat: string; crop: string; w: number; qty: [number, number]; level: number }[] = [
  { mat: 'crop_hearthroot', crop: 'crop_hearthroot', w: 5, qty: [8, 16], level: 1 },
  { mat: 'crop_moonbarley', crop: 'crop_moonbarley', w: 3, qty: [6, 12], level: 15 },
  { mat: 'crop_cinderpepper', crop: 'crop_cinderpepper', w: 2, qty: [4, 8], level: 30 },
  { mat: 'crop_frostgourd', crop: 'crop_frostgourd', w: 1.5, qty: [3, 6], level: 45 },
  { mat: 'food_rootstew', crop: 'crop_hearthroot', w: 1.5, qty: [3, 6], level: 1 },
  { mat: 'food_harvestpie', crop: 'crop_moonbarley', w: 1, qty: [2, 4], level: 15 },
];

export function newGranary(): GranaryState {
  return { open: [], nextId: 1, nextAt: 0, filled: 0, byPlayer: 0 };
}

const GOOD = (mat: string) => GRANARY_GOODS.find((x) => x.mat === mat);

/** Lazily create the board (old saves have none). Cheap: the full repair runs on load (repairGranary). */
export function ensureGranary(s: GameState): GranaryState {
  const b = s.granary;
  if (b && typeof b === 'object' && Array.isArray(b.open)) return b;
  return (s.granary = newGranary());
}

/** Repair a loaded board: damaged entries are dropped, broken counters reset. */
export function repairGranary(s: GameState): GranaryState {
  const b = ensureGranary(s);
  b.open = b.open
    .filter((o: any) => o && typeof o === 'object' && GOOD(o.mat) && MAT[o.mat] && Number.isInteger(o.qty) && o.qty > 0 && Number.isFinite(o.gold) && o.gold >= 0 && Number.isFinite(o.postedAt))
    .slice(0, GRANARY_MAX)
    .map((o) => ({
      ...o,
      xp: Number.isFinite(o.xp) ? o.xp : 0,
      // a damaged seed count (string, huge, fractional) falls back to what an order normally pays
      seeds: o.seeds && MAT[o.seeds.id] && Number.isInteger(o.seeds.qty) && o.seeds.qty > 0 && o.seeds.qty <= 10 ? o.seeds : { id: CROP[GOOD(o.mat)!.crop].seed, qty: 1 },
      patron: typeof o.patron === 'string' ? o.patron : GRANARY_PATRONS[0],
    }));
  for (const k of ['nextId', 'nextAt', 'filled', 'byPlayer'] as const) if (!Number.isFinite(b[k])) b[k] = k === 'nextId' ? 1 : 0;
  // ids must be unique positive integers (a NaN id made the order impossible to fill and broke the next id)
  const valid = (o: CropOrder, i: number) => Number.isInteger(o.id) && o.id > 0 && b.open.findIndex((x) => x.id === o.id) === i;
  b.nextId = Math.max(Math.floor(b.nextId), 1 + Math.max(0, ...b.open.filter(valid).map((o) => o.id)));
  b.open = b.open.map((o, i) => (valid(o, i) ? o : { ...o, id: b.nextId++ }));
  return b;
}

/** Build one order. The board always keeps something within reach of the player's Cultivation level. */
export function makeOrder(r: RNG, id: number, now: number, playerLevel: number, open: CropOrder[]): CropOrder {
  const reachable = open.some((o) => CROP[GOOD(o.mat)!.crop].level <= playerLevel);
  // mostly near the player's reach, sometimes one tier above as something to look forward to
  const pool = GRANARY_GOODS.filter((x) => (reachable ? x.level <= Math.max(15, playerLevel + 15) : x.level <= playerLevel) && !open.some((o) => o.mat === x.mat));
  const list = pool.length ? pool : GRANARY_GOODS.slice(0, 1);
  let roll = r.next() * list.reduce((s, x) => s + x.w, 0);
  let good = list[0];
  for (const x of list) if ((roll -= x.w) <= 0) {
    good = x;
    break;
  }
  const qty = r.int(good.qty[0], good.qty[1]);
  const crop = CROP[good.crop];
  const base = MAT[good.mat].baseValue;
  // pays well above what the goods fetch from the vendor, a bit above their book value
  const gold = Math.round(qty * base * r.range(1.4, 1.7));
  // xp per unit: a share of a harvest's worth (cooked goods carry more crop in them)
  const perUnit = good.mat === good.crop ? crop.xp * 0.12 : crop.xp * 0.3;
  return { id, patron: r.pick(GRANARY_PATRONS), mat: good.mat, qty, gold, xp: Math.round(qty * perUnit), seeds: { id: crop.seed, qty: r.int(1, 3) }, postedAt: now };
}

/** Post new orders when there is room and the time has come. Returns true when the board changed. */
export function tickGranary(g: Game, r: RNG): boolean {
  const b = ensureGranary(g.s);
  if (b.open.length >= GRANARY_MAX || g.now < b.nextAt) return false;
  b.open.push(makeOrder(r, b.nextId++, g.now, g.level('cultivation'), b.open));
  b.nextAt = g.now + r.range(POST_GAP[0], POST_GAP[1]);
  return true;
}

export function canFill(g: Game, o: CropOrder): boolean {
  return countMat(g.p.inv, o.mat) >= o.qty;
}

/** The player hands in an order (from the Tilled Field panel). */
export function fillOrder(g: Game, id: number): boolean {
  const b = ensureGranary(g.s);
  const o = b.open.find((x) => x.id === id);
  if (!o) return false;
  if (!g.nearStation('field', 6)) return (g.toast('The order post stands at the Tilled Field.', '#ff8080'), false);
  if (!canFill(g, o)) return (g.toast(`You need ${o.qty} ${MAT[o.mat].name}.`, '#ff8080'), false);
  removeMat(g.p.inv, o.mat, o.qty);
  b.open.splice(b.open.indexOf(o), 1);
  b.filled++;
  b.byPlayer++;
  g.credit('player', o.gold, 'granary');
  g.ledger('in', 'granary', o.gold);
  g.addXp('cultivation', o.xp);
  // seeds that do not fit in the bags go to the market mailbox (never lost)
  const seeds = o.seeds.qty;
  g.giveMat('player', o.seeds.id, seeds);
  // the next order follows soon after one is filled
  b.nextAt = Math.min(b.nextAt, g.now + 120);
  g.toast(`Order filled: +${o.gold}g${seeds ? `, +${seeds} ${MAT[o.seeds.id].name}` : ''}`, '#ffd700');
  g.system(`You filled ${o.patron}'s order for ${o.qty} ${MAT[o.mat].name} (+${o.gold}g, +${o.xp} Cultivation xp).`, '#c8e07a');
  g.emit('inv');
  g.emit('field');
  return true;
}

/**
 * An adventurer at the trading post fills an order from their bag, once the player's head start is over.
 * Returns the filled order so the caller can tell the realm about it.
 */
export function agentFillGranary(g: Game, a: AgentState): CropOrder | null {
  const b = ensureGranary(g.s);
  const o = b.open.find((x) => g.now - x.postedAt >= PLAYER_HEAD_START && (a.bag[x.mat] ?? 0) >= x.qty);
  if (!o) return null;
  a.bag[o.mat] -= o.qty;
  if (a.bag[o.mat] <= 0) delete a.bag[o.mat];
  a.gold += o.gold;
  g.ledger('in', 'granary', o.gold);
  b.open.splice(b.open.indexOf(o), 1);
  b.filled++;
  return o;
}
