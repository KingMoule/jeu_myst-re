import { RNG } from '../core/rng';
import { BOONS, MAT } from '../data/items';
import {
  CLAIM_COST,
  CLAIM_LORE,
  CROFT_NAME,
  GARDEN_BEDS,
  HOMEFIRE,
  HOME_DOING,
  HOME_LINES,
  RACK_SECS,
  RACK_SIZE,
  REST_MULS,
  SMOKE_BY_RAW,
  SMOKE_RECIPES,
  SMOKE_XP,
  STALL_COARSE_EVERY,
  STALL_GAP,
  STALL_LINES,
  STALL_MAX,
  STALL_REACH,
  STORE_KINDS,
  STORE_STACK,
  STRUCT,
  STRUCTS,
  STRUCT_MAX,
  TROPHIES,
  TROPHY_SLOTS,
  TROPHY_XP,
  VISIT_GAP,
  type HomeStructId,
  type SmokeRecipe,
  type TrophyDef,
  type TrophyId,
} from '../data/homestead';
import { CURIO_IDS, SHELF_SLOTS } from '../data/lore';
import { CROP, CROP_BY_SEED, CROPS, type CropDef } from '../data/crops';
import { RECIPES } from '../data/recipes';
import { levelForXp } from '../data/skills';
import { FRIEND, GIFT_COOLDOWN, GIFT_MIN, affinity } from './bonds';
import type { Game } from './game';
import { growth } from './farming';
import { free } from './hunters';
import { addMat, canAddMat, countMat, removeMat } from './inventory';
import { avgPrice, bestBid, placeOrder } from './market';
import { realmDay, untilNextDay } from './ruins';
import type { AgentState, GameState, PlotState, Stats } from './state';
import type { CroftSite } from './world';

/**
 * Homestead 1: Thistledown Croft (World.croft, data/homestead.ts), a fenced plot a short walk outside the walls.
 * - The claim: bought once (a gold sink). Before that the croft is overgrown, its claim-stake by the gate.
 * - Structures, built in place in three levels each from the real crafting loops (planks from the Workbench, bars
 *   from the Forge, hides and trophies from the hunt) plus gold (a sink, ledger `homestead`):
 *   - the storehouse holds materials by kind (no stacks), and building at the croft draws on it;
 *   - the smokehouse turns hung raw catches into food over real time while the player is away (capped by the rack:
 *     only what was hung gets smoked, and it waits; a share of the Hearth's Cooking xp when taken down); its food can
 *     go straight to the Trading Post's order book (a carter takes it), where the adventurers buy it as usual;
 *   - the cottage: rest inside the fence heals faster, and once a realm day its hearth gives Homefire (more xp for a
 *     while, stronger as the homestead grows);
 *   - the trophy wall hangs the player's real deeds (a slain colossus, a rift guardian, Old Rootgrubber...) and each
 *     trophy on it gives +1% xp.
 * - Adventurers fond of the player (bonds.ts) walk out to visit now and then (live play only), comment on what is
 *   really there, and a close friend may leave a few spare goods from their own bags in the storehouse. Offline the
 *   realm's visits are only counted.
 *
 * Homestead 2: the kitchen garden (GARDEN_BEDS in the yard: the player's own seeds grow there over real time, offline
 * too, like the Tilled Field's plots, and are harvested for Cultivation xp) and the gate stall (produce left by the gate
 * at the player's price; an adventurer passing by buys when the price is at or under what they believe it is worth: the
 * gold moves from their purse to the player's, the produce into their bags; nothing is made).
 *
 * Saved (optional, created by the claim, repaired by migrate): `GameState.homestead`. The rest is runtime.
 */

export interface HomesteadSave {
  /** World time the claim was bought. */
  at: number;
  /** Structure levels (absent: not built). */
  lv: Partial<Record<HomeStructId, number>>;
  /** The storehouse: material id -> quantity. */
  store: Record<string, number>;
  /** The smokehouse rack: what hangs there (portions still to smoke) and the real time (ms) the current one started. */
  rack?: { raw: string; n: number; at: number };
  /** Smoked portions waiting on the rack: food id -> quantity. */
  ready: Record<string, number>;
  /** Realm day of the last Homefire. */
  rest?: number;
  /** Adventurers' visits (live ones, and the realm's coarse count while the player was away). */
  visits: number;
  /** The last adventurer who walked out to visit (world time). */
  last?: { name: string; t: number };
  /** Curios set on the shelf under the trophy wall (lore.ts; one of each at most, in shelf order). Optional. */
  shelf?: string[];
  /** Homestead 2 (optional): the garden beds (index = GARDEN_BEDS index; null or absent: empty). */
  garden?: (PlotState | null)[];
  /** Homestead 2 (optional): harvests taken from the garden beds. */
  grown?: number;
  /** Homestead 2 (optional): the gate stall's produce, how many, and the player's price (gold each). */
  stall?: { id: string; n: number; price: number };
  /** Homestead 2 (optional): what the stall has sold all told, and what it paid. */
  sold?: { n: number; gold: number };
}

/** Task ref of an adventurer visiting the croft (sim.ts hands their idle steps to homeVisitAct). */
export const HOME_REF = 'homestead';
/** How far outside the fence (tiles) the player may stand and still work the croft's window. */
export const CROFT_REACH = 1.5;
/** Offline: one visit counted per this many world seconds (once something is built). */
export const COARSE_VISIT_EVERY = 2400;
const CHAT_GAP = 80;
/** Warm enough (bonds.ts) to walk out and visit; friends come three times as often. */
export const VISIT_WARM = 8;

const IDS = STRUCTS.map((s) => s.id);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Repair a loaded homestead (or leave none: unclaimed). */
export function ensureHomestead(s: GameState): HomesteadSave | undefined {
  const h = s.homestead as HomesteadSave | undefined;
  if (h === undefined) return undefined;
  if (!h || typeof h !== 'object' || Array.isArray(h)) {
    delete s.homestead;
    return undefined;
  }
  if (!fin(h.at)) h.at = 0;
  if (!h.lv || typeof h.lv !== 'object' || Array.isArray(h.lv)) h.lv = {};
  for (const k of Object.keys(h.lv)) {
    const v = (h.lv as Record<string, unknown>)[k];
    if (!IDS.includes(k as HomeStructId) || !fin(v) || v < 1) delete (h.lv as Record<string, unknown>)[k];
    else h.lv[k as HomeStructId] = Math.min(STRUCT_MAX, Math.floor(v));
  }
  const mats = (o: unknown, cap: number) => {
    const out: Record<string, number> = {};
    if (o && typeof o === 'object' && !Array.isArray(o))
      for (const [k, v] of Object.entries(o)) if (MAT[k] && fin(v) && v >= 1) out[k] = Math.min(cap, Math.floor(v));
    return out;
  };
  h.store = mats(h.store, STORE_STACK);
  h.ready = mats(h.ready, 1e6);
  // the storehouse never holds more kinds than its level allows (a damaged save keeps the first ones)
  const kinds = Object.keys(h.store);
  for (const k of kinds.slice(STORE_KINDS[h.lv.storehouse ?? 0])) delete h.store[k];
  if (h.rack !== undefined) {
    const r = h.rack;
    if (!r || typeof r !== 'object' || !SMOKE_BY_RAW[r.raw] || !fin(r.n) || r.n < 1 || !fin(r.at)) delete h.rack;
    else {
      r.n = Math.min(RACK_SIZE[STRUCT_MAX], Math.floor(r.n));
      // a timer saved far in the future would never finish: restart it now
      if (r.at > Date.now() + 86400_000) r.at = Date.now();
    }
  }
  if (h.rest !== undefined && !fin(h.rest)) delete h.rest;
  if (!(fin(h.visits) && h.visits >= 0)) h.visits = 0;
  h.visits = Math.floor(h.visits);
  if (h.last !== undefined && !(h.last && typeof h.last.name === 'string' && fin(h.last.t))) delete h.last;
  // the curio shelf: known curios once each, in shelf order, no more than the wall's shelf holds (only a damaged save
  // could hold more: the wall never shrinks)
  if (h.shelf !== undefined) {
    const raw: unknown[] = Array.isArray(h.shelf) ? h.shelf : [];
    h.shelf = CURIO_IDS.filter((id) => raw.includes(id)).slice(0, SHELF_SLOTS[h.lv.trophywall ?? 0] ?? 0);
    if (!h.shelf.length) delete h.shelf;
  }
  // Homestead 2 (all optional: older saves simply have none)
  if (h.garden !== undefined) {
    if (!Array.isArray(h.garden)) delete h.garden;
    else {
      h.garden = h.garden.slice(0, GARDEN_BEDS.length).map((b) => (b && typeof b === 'object' && CROP[b.crop] && fin(b.at) ? { crop: b.crop, at: b.at > Date.now() + 86400_000 ? Date.now() : b.at } : null));
    }
  }
  if (h.grown !== undefined) h.grown = fin(h.grown) && h.grown > 0 ? Math.floor(h.grown) : 0;
  if (h.stall !== undefined) {
    const st = h.stall;
    if (!st || typeof st !== 'object' || !CROP[st.id] || !fin(st.n) || st.n < 1 || !fin(st.price) || st.price <= 0) delete h.stall;
    else ((st.n = Math.min(STALL_MAX, Math.floor(st.n))), (st.price = Math.max(1, Math.round(st.price))));
  }
  if (h.sold !== undefined && !(h.sold && fin(h.sold.n) && fin(h.sold.gold) && h.sold.n >= 0 && h.sold.gold >= 0)) delete h.sold;
  return h;
}

// ------------------------------------------------------------------ queries

const croftOf = (g: Game): CroftSite | null => (g.delve ? null : g.world.croft ?? null);
export const homestead = (g: Game): HomesteadSave | undefined => g.s.homestead;
export const isClaimed = (g: Game): boolean => !!g.s.homestead;
export const structLevel = (g: Game, id: HomeStructId): number => g.s.homestead?.lv[id] ?? 0;
/** The homestead's level: the sum of its structures' levels (0..12). */
export function homeLevel(s: GameState): number {
  let n = 0;
  for (const id of IDS) n += s.homestead?.lv[id] ?? 0;
  return n;
}
/** Is the player at the croft (inside the fence, or just outside it)? */
export function nearCroft(g: Game): boolean {
  const c = croftOf(g);
  if (!c) return false;
  const p = g.p;
  return p.x >= c.bx - CROFT_REACH && p.x < c.bx + c.w + CROFT_REACH && p.y >= c.by - CROFT_REACH && p.y < c.by + c.h + CROFT_REACH;
}
/** A click on tile (tx, ty) opens the croft's window (its fence, the structures and their slots); its yard is walked. */
export function croftClickAt(g: Game, tx: number, ty: number): boolean {
  return !g.delve && g.world.inCroft(tx, ty) && !g.world.walkable(tx, ty);
}

/** Goal marker spot (goalmarker.ts): the croft's yard. */
export function croftSpot(g: Game): { x: number; y: number } | null {
  const st = g.world.stations.find((s) => s.id === 'homestead');
  return st ? { x: st.x + 0.5, y: st.y + 0.5 } : null;
}

// ------------------------------------------------------------------ the claim

export function claimCroft(g: Game): boolean {
  if (!croftOf(g)) return false;
  if (g.s.homestead) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  if (g.p.gold < CLAIM_COST) return (g.toast(`The claim costs ${CLAIM_COST} gold.`, '#ff8080'), false);
  g.p.gold -= CLAIM_COST;
  g.ledger('out', 'homestead', CLAIM_COST);
  g.s.homestead = { at: g.now, lv: {}, store: {}, ready: {}, visits: 0 };
  g.system(CLAIM_LORE, '#e8d8a8');
  g.toast(`${CROFT_NAME} is yours!`, '#ffcf6a');
  g.emit('sfx', 'rare');
  g.emit('gold');
  g.emit('homestead');
  g.checkGoals();
  return true;
}

// ------------------------------------------------------------------ building

/** What the next level of a structure costs (null at the top). */
export function nextLevel(g: Game, id: HomeStructId) {
  const l = structLevel(g, id);
  return l >= STRUCT_MAX ? null : STRUCT[id].levels[l];
}

/** A material in hand for building at the croft: the bags and the storehouse. */
export function haveForBuild(g: Game, id: string): number {
  return countMat(g.p.inv, id) + (g.s.homestead?.store[id] ?? 0);
}

/** Why the next level can't be built now ('' when it can). */
export function buildBlock(g: Game, id: HomeStructId): string {
  if (!g.s.homestead) return 'Claim the croft first.';
  const nx = nextLevel(g, id);
  if (!nx) return 'Fully built.';
  if (g.p.gold < nx.gold) return `Needs ${nx.gold} gold.`;
  const short = nx.mats.find((m) => haveForBuild(g, m.id) < m.qty);
  if (short) return `Needs ${short.qty} ${MAT[short.id].name}.`;
  return '';
}

/** Take a material for building: from the bags first, then the storehouse. */
function takeForBuild(g: Game, id: string, qty: number) {
  const h = g.s.homestead!;
  const fromBag = Math.min(qty, countMat(g.p.inv, id));
  if (fromBag > 0) removeMat(g.p.inv, id, fromBag);
  const rest = qty - fromBag;
  if (rest > 0) {
    h.store[id] -= rest;
    if (h.store[id] <= 0) delete h.store[id];
  }
}

/** Build (or raise) a structure one level: gold and materials are spent (sinks). */
export function build(g: Game, id: HomeStructId, nowMs = g.wallClock()): boolean {
  const h = g.s.homestead;
  if (!h || !STRUCT[id]) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  const why = buildBlock(g, id);
  if (why) return (g.toast(why, '#ff8080'), false);
  const nx = nextLevel(g, id)!;
  // the rack finishes what it smoked at the old pace before the new one takes over
  if (id === 'smokehouse') settleRack(h, nowMs);
  g.p.gold -= nx.gold;
  g.ledger('out', 'homestead', nx.gold);
  for (const m of nx.mats) takeForBuild(g, m.id, m.qty);
  h.lv[id] = (h.lv[id] ?? 0) + 1;
  const c = croftOf(g);
  if (c) {
    const sl = STRUCT[id].slot;
    const x = c.bx + sl.x + sl.w / 2;
    const y = c.by + sl.y + sl.h / 2;
    g.addFx('levelup', x, y);
    g.float(x, y - 1.2, `${nx.name}!`, '#ffcf6a', true);
  }
  g.system(`You raise the ${nx.name} at ${CROFT_NAME}. ${nx.does}`, '#e8d8a8');
  g.toast(`${nx.name} built!`, '#ffcf6a');
  g.emit('sfx', 'levelup');
  g.emit('gold');
  g.emit('inv');
  g.emit('homestead');
  if (id === 'trophywall') g.recalc();
  g.checkGoals();
  return true;
}

// ------------------------------------------------------------------ the storehouse

export const storeKinds = (g: Game): number => STORE_KINDS[structLevel(g, 'storehouse')];
/** How many more of a material the storehouse takes. */
export function storeRoom(g: Game, id: string): number {
  const h = g.s.homestead;
  const cap = storeKinds(g);
  if (!h || !cap || !MAT[id]) return 0;
  if (h.store[id]) return STORE_STACK - h.store[id];
  return Object.keys(h.store).length < cap ? STORE_STACK : 0;
}

/** Put up to `qty` of a material from the bags into the storehouse. Returns how many went in. */
export function storeMat(g: Game, id: string, qty = Infinity): number {
  const h = g.s.homestead;
  if (!h || !nearCroft(g)) return 0;
  const n = Math.min(qty, countMat(g.p.inv, id), storeRoom(g, id));
  if (!(n > 0)) return 0;
  removeMat(g.p.inv, id, n);
  h.store[id] = (h.store[id] ?? 0) + n;
  g.emit('inv');
  g.emit('homestead');
  return n;
}

/** Store every material in the bags that fits (kinds already kept first). Returns how many went in. */
export function storeAll(g: Game): number {
  const h = g.s.homestead;
  if (!h || !nearCroft(g) || !storeKinds(g)) return 0;
  const ids = [...new Set(g.p.inv.filter((e) => e?.kind === 'mat').map((e) => (e as { id: string }).id))];
  ids.sort((a, b) => +!h.store[a] - +!h.store[b]);
  let n = 0;
  for (const id of ids) n += storeMat(g, id);
  if (n) g.toast(`Stored ${n} goods.`, '#cfe8b0');
  else g.toast('Nothing fits in the storehouse.', '#cccccc');
  return n;
}

/** Take up to `qty` of a material from the storehouse into the bags. Returns how many came out. */
export function takeMat(g: Game, id: string, qty = Infinity): number {
  const h = g.s.homestead;
  if (!h || !nearCroft(g) || !h.store[id]) return 0;
  const want = Math.min(qty, h.store[id]);
  const left = addMat(g.p.inv, id, want);
  const n = want - left;
  if (n <= 0) return (g.toast('Your bags are full!', '#ff7070'), 0);
  h.store[id] -= n;
  if (h.store[id] <= 0) delete h.store[id];
  g.emit('inv');
  g.emit('homestead');
  return n;
}

// ------------------------------------------------------------------ the smokehouse

const HEARTH_XP: Record<string, number> = {};
for (const r of SMOKE_RECIPES) {
  const rc = RECIPES.find((x) => x.station === 'hearth' && !x.patron && x.outMat?.id === r.out);
  HEARTH_XP[r.out] = rc ? rc.xp / rc.outMat!.qty : 0;
}
/** Cooking xp for each portion of `out` taken down off the rack. */
export const smokeXp = (out: string): number => (HEARTH_XP[out] ?? 0) * SMOKE_XP;

/** Portions hung and waiting on the rack. */
export const readyCount = (h: HomesteadSave): number => Object.values(h.ready).reduce((t, v) => t + v, 0);

/** Move the portions smoked by real time `nowMs` from the hanging rack to the waiting ones (pure on the save). */
export function settleRack(h: HomesteadSave, nowMs: number) {
  const r = h.rack;
  const lv = h.lv.smokehouse ?? 0;
  if (!r || !lv) return;
  const rec = SMOKE_BY_RAW[r.raw];
  if (!rec) return void delete h.rack;
  if (nowMs < r.at) r.at = nowMs; // a clock set back: start over from now
  const per = RACK_SECS[lv] * 1000;
  const k = Math.min(r.n, Math.floor((nowMs - r.at) / per));
  if (k <= 0) return;
  h.ready[rec.out] = (h.ready[rec.out] ?? 0) + k;
  r.n -= k;
  r.at += k * per;
  if (r.n <= 0) delete h.rack;
}

export interface RackView {
  lv: number;
  size: number;
  secs: number;
  /** What hangs now, how many portions are left, and seconds to the next. */
  rec?: SmokeRecipe;
  hanging: number;
  nextIn: number;
  ready: { id: string; qty: number }[];
  /** Room left (portions): the rack holds what hangs and what waits. */
  room: number;
}

export function rackView(g: Game, nowMs = g.wallClock()): RackView | null {
  const h = g.s.homestead;
  const lv = structLevel(g, 'smokehouse');
  if (!h || !lv) return null;
  settleRack(h, nowMs);
  const r = h.rack;
  const per = RACK_SECS[lv];
  const ready = Object.entries(h.ready).map(([id, qty]) => ({ id, qty }));
  const hanging = r?.n ?? 0;
  return {
    lv,
    size: RACK_SIZE[lv],
    secs: per,
    rec: r ? SMOKE_BY_RAW[r.raw] : undefined,
    hanging,
    nextIn: r ? Math.max(0, per - (nowMs - r.at) / 1000) : 0,
    ready,
    room: Math.max(0, RACK_SIZE[lv] - hanging - readyCount(h)),
  };
}

/** Why a raw good can't be hung now ('' when it can, at least one portion). */
export function hangBlock(g: Game, raw: string, nowMs = g.wallClock()): string {
  const rec = SMOKE_BY_RAW[raw];
  const v = rackView(g, nowMs);
  if (!rec || !v) return 'Build a smokehouse first.';
  if (v.lv < rec.lvl) return `Needs a ${STRUCT.smokehouse.levels[rec.lvl - 1].name}.`;
  if (g.level('cooking') < rec.cook) return `Needs Cooking ${rec.cook}.`;
  if (v.rec && v.rec.raw !== raw) return `The rack is busy with ${MAT[v.rec.raw].name}.`;
  if (v.room <= 0) return 'The rack is full: take down what is ready.';
  if (haveForBuild(g, raw) < rec.per) return `You have no ${MAT[raw].name}.`;
  return '';
}

/** Hang up to `portions` of a raw good on the rack (from the bags, then the storehouse). Returns portions hung. */
export function hangRack(g: Game, raw: string, portions = Infinity, nowMs = g.wallClock()): number {
  const h = g.s.homestead;
  if (!h || !nearCroft(g)) return 0;
  const why = hangBlock(g, raw, nowMs);
  if (why) return (g.toast(why, '#ff8080'), 0);
  const rec = SMOKE_BY_RAW[raw];
  const v = rackView(g, nowMs)!;
  const n = Math.min(portions, v.room, Math.floor(haveForBuild(g, raw) / rec.per));
  if (!(n > 0)) return 0;
  takeForBuild(g, raw, n * rec.per);
  if (h.rack) h.rack.n += n;
  else h.rack = { raw, n, at: nowMs };
  g.toast(`Hung ${n * rec.per} ${MAT[raw].name} over the fire.`, '#ffc890');
  g.emit('inv');
  g.emit('homestead');
  return n;
}

/** Take down what is smoked (into the bags; Cooking xp for each portion). Returns portions taken. */
export function takeDown(g: Game, nowMs = g.wallClock()): number {
  const h = g.s.homestead;
  if (!h || !nearCroft(g)) return 0;
  settleRack(h, nowMs);
  let n = 0;
  let xp = 0;
  for (const [id, qty] of Object.entries(h.ready)) {
    const left = addMat(g.p.inv, id, qty);
    const got = qty - left;
    if (got <= 0) continue;
    n += got;
    xp += got * smokeXp(id);
    if (left > 0) h.ready[id] = left;
    else delete h.ready[id];
  }
  if (!n) {
    g.toast(readyCount(h) ? 'Your bags are full!' : 'Nothing is ready yet.', '#cccccc');
    return 0;
  }
  if (xp > 0) g.addXp('cooking', xp);
  const c = croftOf(g);
  const sl = STRUCT.smokehouse.slot;
  if (c) g.float(c.bx + sl.x + 1, c.by + sl.y - 0.5, `+${n} smoked`, '#ffc890');
  g.emit('sfx', 'gather', 'cooking');
  g.emit('inv');
  g.emit('homestead');
  g.checkGoals();
  return n;
}

/** The price a carter asks for a portion at the Trading Post: the best bid if one is up, else the going price. */
export function carterPrice(g: Game, id: string): number {
  const m = g.s.market;
  const bid = bestBid(m, id, 'player');
  const avg = avgPrice(m, id, g.now, 3600);
  const p = Math.max(bid?.price ?? 0, avg * 0.97, 0.1);
  return Math.round(p * 10) / 10;
}

/**
 * A carter takes what is smoked to the Trading Post: it goes up on the order book as the player's sell orders (the
 * same book as the town's), filled by the adventurers' bids as usual; what isn't bought rests there. Returns
 * { sold, listed, gold } (gold: what the sales paid, after the post's fee).
 */
export function sendToPost(g: Game, nowMs = g.wallClock()): { sold: number; listed: number; gold: number } {
  const out = { sold: 0, listed: 0, gold: 0 };
  const h = g.s.homestead;
  if (!h || !nearCroft(g)) return out;
  settleRack(h, nowMs);
  const before = g.p.gold;
  for (const [id, qty] of Object.entries(h.ready)) {
    const f = placeOrder(g.s.market, g.settlement, g.now, 'player', 'sell', id, carterPrice(g, id), qty);
    out.sold += f;
    out.listed += qty - f;
    delete h.ready[id];
  }
  out.gold = g.p.gold - before;
  if (out.sold + out.listed === 0) return (g.toast('Nothing is ready yet.', '#cccccc'), out);
  g.toast(out.sold ? `The carter sold ${out.sold} at the Trading Post${out.listed ? `, ${out.listed} wait on the book` : ''}.` : `The carter put ${out.listed} up for sale at the Trading Post.`, '#ffd700');
  g.emit('homestead');
  g.checkGoals();
  return out;
}

// ------------------------------------------------------------------ the cottage

/** Out of combat inside the fence: the regen multiplier the cottage gives (1 elsewhere). */
export function homeRestMul(g: Game): number {
  const c = croftOf(g);
  const lv = structLevel(g, 'cottage');
  if (!c || !lv) return 1;
  return g.world.inCroft(g.p.x, g.p.y) ? REST_MULS[lv] : 1;
}

/** The Homefire boon a homestead of this level gives. */
export function homefireBoon(level: number): string | null {
  let b: string | null = null;
  for (const t of HOMEFIRE) if (level >= t.from) b = t.boon;
  return b;
}
export const homefireToday = (g: Game): boolean => g.s.homestead?.rest === realmDay(g.now);
export const homefireIn = (g: Game): number => untilNextDay(g.now);

/** Rest by the cottage's hearth: Homefire, once a realm day. */
export function homefire(g: Game): boolean {
  const h = g.s.homestead;
  if (!h) return false;
  if (!structLevel(g, 'cottage')) return (g.toast('Build the cottage first.', '#ff8080'), false);
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  if (homefireToday(g)) return (g.toast('You have rested at your hearth today.', '#cccccc'), false);
  const id = homefireBoon(homeLevel(g.s))!;
  const b = BOONS[id];
  h.rest = realmDay(g.now);
  const list = (g.p.tonics ??= []).filter((t) => !t.id.startsWith('boon_home'));
  list.push({ id, until: g.now + b.buff.dur });
  g.p.tonics = list;
  g.recalc();
  g.p.hp = g.stats.maxHp;
  g.toast(`${b.icon} ${b.name}: +${b.buff.value}% xp for ${Math.round(b.buff.dur / 60)} min.`, b.color);
  g.system('You sit by your own fire a while, boots off, and set out again rested.', '#ffc890');
  g.emit('sfx', 'rare');
  g.emit('homestead');
  return true;
}

// ------------------------------------------------------------------ the trophy wall

/** Has the player earned this trophy (from their real records)? */
export function trophyEarned(s: GameState, id: TrophyId): boolean {
  const p = s.player;
  const st = p.stats;
  switch (id) {
    case 'tusk':
      return !!s.places?.found.includes('gw_den');
    case 'riftshard':
      return (st.rifts ?? 0) >= 1;
    case 'horn':
      return (st.worldBosses ?? 0) >= 1;
    case 'banner':
      return (st.camps ?? 0) >= 3;
    case 'pelts':
      return (st.eliteKills ?? 0) >= 10;
    case 'keystone':
      return (p.deepest ?? 0) >= 10;
    case 'relic':
      return (st.bestDrop ?? 0) >= 3;
    case 'virtue':
      return levelForXp(p.xp.talismanry ?? 0) >= 10;
    case 'skulls':
      return (st.kills ?? 0) >= 1000;
  }
  return false;
}

/** The trophies hung on the wall: the earned ones, in order, as many as its level mounts. */
export function mountedTrophies(s: GameState): TrophyDef[] {
  const slots = TROPHY_SLOTS[s.homestead?.lv.trophywall ?? 0] ?? 0;
  if (!slots) return [];
  const out: TrophyDef[] = [];
  for (const t of TROPHIES) {
    if (out.length >= slots) break;
    if (trophyEarned(s, t.id)) out.push(t);
  }
  return out;
}

/** Game.recalc: the trophies on the wall make every lesson land a little easier. */
export function applyHomestead(st: Stats, s: GameState): Stats {
  if (!s.homestead?.lv.trophywall) return st;
  st.xpGain += mountedTrophies(s).length * TROPHY_XP;
  return st;
}

// ------------------------------------------------------------------ visitors

interface HomeRuntime {
  r: RNG;
  /** The gate stall: the next live look (world time) and the offline seconds banked toward the next coarse one. */
  stallAt: number;
  stallCoarse: number;
  nextAt: number;
  nextChatAt: number;
  /** Visitors who already looked round this visit. */
  done: Set<string>;
  coarse: number;
  /** Counters (tests / curiosity). */
  sent: number;
  arrivals: number;
  gifts: number;
}
const RUNTIME = new WeakMap<Game, HomeRuntime>();

export function homeRuntime(g: Game): HomeRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { r: new RNG((Math.floor(g.s.time) ^ 0x40e57d) >>> 0), nextAt: g.now + 90, stallAt: g.now + 20, stallCoarse: 0, nextChatAt: 0, done: new Set(), coarse: 0, sent: 0, arrivals: 0, gifts: 0 };
    RUNTIME.set(g, rt);
  }
  return rt;
}

/** A walkable tile of the yard (inside the fence, off the structures), or null. */
function yardTile(g: Game, c: CroftSite, r: RNG): [number, number] | null {
  for (let k = 0; k < 10; k++) {
    const x = c.bx + 1 + r.int(0, c.w - 3);
    const y = c.by + 3 + r.int(0, c.h - 5);
    // visitors keep off the garden beds
    if (GARDEN_BEDS.some((b) => b.x === x - c.bx && b.y === y - c.by)) continue;
    if (g.world.walkable(x, y)) return [x, y];
  }
  return null;
}

/**
 * From sim.update (live only): now and then an adventurer fond of the player (warm or better; friends three times as
 * often) idling in town walks out to the croft. Nothing happens before the claim or while nothing is built.
 */
export function homesteadSimTick(g: Game) {
  const c = croftOf(g);
  if (!c || g.sim.isQuiet || !g.s.homestead) return;
  stallTick(g, c);
  if (!homeLevel(g.s)) return;
  const rt = homeRuntime(g);
  if (g.now < rt.nextAt) return;
  rt.nextAt = g.now + rt.r.range(VISIT_GAP[0], VISIT_GAP[1]);
  const cand: { a: AgentState; w: number }[] = [];
  for (const a of g.s.agents) {
    if (!a.online || a.hp <= 0 || a.task.kind !== 'idle' || !g.world.inTown(a.x, a.y) || !free(g, a)) continue;
    const v = affinity(a, 'player');
    if (v >= VISIT_WARM) cand.push({ a, w: v >= FRIEND ? 3 : 1 });
  }
  if (!cand.length) return;
  let roll = rt.r.next() * cand.reduce((t, x) => t + x.w, 0);
  let a = cand[cand.length - 1].a;
  for (const x of cand) if ((roll -= x.w) < 0) {
    a = x.a;
    break;
  }
  const t = yardTile(g, c, rt.r);
  if (!t || !g.sim.walk(a, t[0], t[1])) return;
  a.task = { kind: 'idle', ref: HOME_REF, until: g.now + 300, tx: t[0], ty: t[1] };
  rt.done.delete(a.id);
  rt.sent++;
}

const fill = (t: string, vars: Record<string, string | number>) => {
  for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
  return t;
};

function say(g: Game, rt: HomeRuntime, a: AgentState, text: string) {
  if (g.sim.isQuiet || !a.online || g.now < rt.nextChatAt) return;
  rt.nextChatAt = g.now + CHAT_GAP;
  a.lastChat = g.now;
  g.sim.queueLine(a.name, text, rt.r.range(0.5, 2));
}

/** A line about something really standing at the croft (null when nothing fits). */
export function visitLine(g: Game, r: RNG): string | null {
  const h = g.s.homestead;
  if (!h) return null;
  const opts: string[] = [];
  const p = g.p.name;
  const name = (id: HomeStructId) => STRUCT[id].levels[(h.lv[id] ?? 1) - 1].name;
  if (h.lv.storehouse) opts.push(...HOME_LINES.storehouse.map((t) => fill(t, { p, s: name('storehouse') })));
  if (h.lv.cottage) opts.push(...HOME_LINES.cottage.map((t) => fill(t, { p, s: name('cottage') })));
  if (h.lv.smokehouse) {
    const food = Object.keys(h.ready)[0] ?? (h.rack ? SMOKE_BY_RAW[h.rack.raw]?.out : undefined);
    if (food && MAT[food]) opts.push(...HOME_LINES.smokehouse.slice(0, 2).map((t) => fill(t, { p, food: MAT[food].name })));
    else opts.push(fill(HOME_LINES.smokehouse[2], { p, s: name('smokehouse') }));
  }
  const growing = (h.garden ?? []).find((b) => b && CROP[b.crop]);
  if (growing) opts.push(...HOME_LINES.garden.map((t) => fill(t, { p, crop: CROP[growing.crop].name })));
  const mounts = mountedTrophies(g.s);
  if (mounts.length) {
    const tr = mounts[Math.floor(r.next() * mounts.length)];
    opts.push(...HOME_LINES.trophywall.map((t) => fill(t, { p, s: name('trophywall'), t: tr.name, n: mounts.length })));
  }
  const shelf = h.lv.trophywall ? h.shelf ?? [] : [];
  if (shelf.length) {
    const c = MAT[shelf[Math.floor(r.next() * shelf.length)]];
    if (c) opts.push(...HOME_LINES.shelf.map((t) => fill(t, { p, c: c.name, n: shelf.length })));
  }
  opts.push(...HOME_LINES.plain.map((t) => fill(t, { p })));
  return opts[Math.floor(r.next() * opts.length)] ?? null;
}

/** A close friend leaves a few spare goods from their own bags in the storehouse (a gift: nothing is made). */
function leaveGift(g: Game, rt: HomeRuntime, a: AgentState): boolean {
  const h = g.s.homestead;
  if (!h || !h.lv.storehouse || affinity(a, 'player') < GIFT_MIN || g.now < (a.giftAt ?? 0) || !rt.r.chance(0.35)) return false;
  const spare = Object.keys(a.bag).filter((m) => MAT[m] && !MAT[m].heal && !MAT[m].buff && a.bag[m] >= 4 && storeRoom(g, m) > 0);
  if (!spare.length) return false;
  const m = spare[Math.floor(rt.r.next() * spare.length)];
  const q = Math.min(a.bag[m] - 1, storeRoom(g, m), rt.r.int(2, 6));
  if (q <= 0) return false;
  a.bag[m] -= q;
  if (a.bag[m] <= 0) delete a.bag[m];
  h.store[m] = (h.store[m] ?? 0) + q;
  a.giftAt = g.now + GIFT_COOLDOWN;
  rt.gifts++;
  g.system(`${a.name} left ${q} ${MAT[m].name} in your storehouse at ${CROFT_NAME}.`, '#cfe8b0');
  say(g, rt, a, fill(rt.r.pick(HOME_LINES.gift), { p: g.p.name, mat: MAT[m].name }));
  g.emit('homestead');
  return true;
}

/** A visitor's idle step (task.ref HOME_REF): walk out through the gate, look round once, linger, move on. */
export function homeVisitAct(g: Game, a: AgentState) {
  const c = croftOf(g);
  const art = g.sim.rt.get(a.id);
  if (!c || !art || !g.s.homestead) {
    a.task.until = 0;
    return;
  }
  if (art.path.length) return;
  const rt = homeRuntime(g);
  if (!g.world.inCroft(a.x, a.y)) {
    if (art.think > 0) return;
    art.think = 3;
    const t = yardTile(g, c, rt.r);
    if (!t || !g.sim.walk(a, t[0], t[1])) a.task.until = 0;
    return;
  }
  if (rt.done.has(a.id)) {
    // amble about the yard until it is time to go
    if (art.think > 0) return;
    art.think = rt.r.range(4, 9);
    const t = yardTile(g, c, rt.r);
    if (t) g.sim.walk(a, t[0], t[1]);
    return;
  }
  rt.done.add(a.id);
  rt.arrivals++;
  const h = g.s.homestead;
  h.visits++;
  h.last = { name: a.name, t: g.now };
  a.task.until = g.now + rt.r.range(12, 30);
  if (!leaveGift(g, rt, a)) {
    const line = visitLine(g, rt.r);
    if (line) say(g, rt, a, line);
  }
  g.emit('homestead');
}

/** What the profile and the hover tag say a visitor is doing, or null. */
export function homeDoing(g: Game, a: AgentState): string | null {
  return a.task.ref === HOME_REF && g.world.croft ? HOME_DOING : null;
}

/** Offline catch-up: friends keep stopping by (counted only: no lines, no gifts). */
export function homesteadCoarse(g: Game, step: number) {
  if (!g.world.croft || !g.s.homestead) return;
  stallCoarse(g, step);
  if (!homeLevel(g.s)) return;
  const rt = homeRuntime(g);
  rt.coarse += step;
  if (rt.coarse < COARSE_VISIT_EVERY) return;
  const n = Math.floor(rt.coarse / COARSE_VISIT_EVERY);
  rt.coarse -= n * COARSE_VISIT_EVERY;
  g.s.homestead.visits += n;
}

// ------------------------------------------------------------------ Homestead 2: the kitchen garden

export interface BedView {
  i: number;
  /** The bed's tile in the world. */
  x: number;
  y: number;
  plot: PlotState | null;
  crop?: CropDef;
  pct: number;
  ripe: boolean;
  /** Seconds to ripe. */
  left: number;
}

/** The garden beds and what grows in them (null before the claim or with no croft). */
export function gardenView(g: Game, nowMs = g.wallClock()): BedView[] | null {
  const c = croftOf(g);
  const h = g.s.homestead;
  if (!c || !h) return null;
  return GARDEN_BEDS.map((b, i) => {
    const plot = h.garden?.[i] ?? null;
    const crop = plot ? CROP[plot.crop] : undefined;
    const pct = plot ? growth(plot, nowMs) : 0;
    return { i, x: c.bx + b.x, y: c.by + b.y, plot, crop, pct, ripe: !!plot && pct >= 1, left: plot && crop ? Math.max(0, crop.grow - (nowMs - plot.at) / 1000) : 0 };
  });
}

/** Seeds the player could sow in the garden now (in the bags or the storehouse, level allowing). */
export function gardenSeeds(g: Game): CropDef[] {
  const l = g.level('cultivation');
  return CROPS.filter((c) => c.level <= l && haveForBuild(g, c.seed) > 0);
}

/** Sow a seed (from the bags, then the storehouse) in an empty bed. */
export function sowBed(g: Game, i: number, seedId: string, nowMs = g.wallClock()): boolean {
  const h = g.s.homestead;
  const c = CROP_BY_SEED[seedId];
  if (!h || !c || i < 0 || i >= GARDEN_BEDS.length) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  const beds = (h.garden ??= []);
  if (beds[i]) return false;
  if (g.level('cultivation') < c.level) return (g.toast(`Requires Cultivation level ${c.level}`, '#ff8080'), false);
  if (haveForBuild(g, seedId) < 1) return (g.toast(`You have no ${MAT[seedId].name}.`, '#ff8080'), false);
  takeForBuild(g, seedId, 1);
  while (beds.length <= i) beds.push(null);
  beds[i] = { crop: c.id, at: nowMs };
  g.addXp('cultivation', Math.round(c.xp * 0.1));
  g.emit('inv');
  g.emit('homestead');
  return true;
}

/** Sow the same seed in every empty bed. Returns how many were sown. */
export function sowAll(g: Game, seedId: string, nowMs = g.wallClock()): number {
  let n = 0;
  for (const b of gardenView(g, nowMs) ?? []) if (!b.plot && haveForBuild(g, seedId) > 0 && sowBed(g, b.i, seedId, nowMs)) n++;
  return n;
}

/** Harvest a ripe bed into the bags (Cultivation xp, sometimes a seed back). Returns the crops gathered. */
export function harvestBed(g: Game, i: number, nowMs = g.wallClock()): number {
  const h = g.s.homestead;
  const p = h?.garden?.[i];
  if (!h || !p) return 0;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), 0);
  const c = CROP[p.crop];
  if (!c) return ((h.garden![i] = null), 0);
  if (growth(p, nowMs) < 1) return 0;
  const bonus = g.r.chance(Math.min(0.5, (g.level('cultivation') - c.level) * 0.02)) ? 1 : 0;
  const q = g.r.int(c.yield[0], c.yield[1]) + bonus;
  if (!canAddMat(g.p.inv, c.id, q)) return (g.toast('Your bags are full!', '#ff7070'), 0);
  addMat(g.p.inv, c.id, q);
  h.garden![i] = null;
  let seed = 0;
  if (g.r.chance(c.seedBack) && canAddMat(g.p.inv, c.seed, 1)) {
    addMat(g.p.inv, c.seed, 1);
    seed = 1;
  }
  h.grown = (h.grown ?? 0) + 1;
  g.p.stats.gathered += q;
  const cr = croftOf(g);
  const b = GARDEN_BEDS[i];
  if (cr) g.float(cr.bx + b.x + 0.5, cr.by + b.y - 0.2, `+${q} ${c.name}${seed ? ' +1 seed' : ''}`, MAT[c.id].color);
  g.addXp('cultivation', c.xp);
  g.emit('sfx', 'gather', 'herbalism');
  g.emit('inv');
  g.emit('homestead');
  g.checkGoals();
  return q;
}

/** Harvest every ripe bed. Returns the crops gathered. */
export function harvestGarden(g: Game, nowMs = g.wallClock()): number {
  let n = 0;
  for (const b of gardenView(g, nowMs) ?? []) if (b.ripe) n += harvestBed(g, b.i, nowMs);
  return n;
}

// ------------------------------------------------------------------ Homestead 2: the gate stall

/** Produce the stall takes: the crops. */
export const STALL_GOODS: string[] = CROPS.map((c) => c.id);

/** The price the stall suggests for a crop: the going rate at the Trading Post (whole gold, at least 1). */
export function stallSuggest(g: Game, id: string): number {
  const avg = avgPrice(g.s.market, id, g.now, 3600);
  return Math.max(1, Math.round(avg > 0 ? avg : MAT[id]?.baseValue ?? 1));
}

/** Put up to `qty` of a crop on the stall (bags first, then the storehouse). Returns how many went up. */
export function stockStall(g: Game, id: string, qty = Infinity, price?: number): number {
  const h = g.s.homestead;
  if (!h || !CROP[id]) return 0;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), 0);
  if (h.stall && h.stall.id !== id) return (g.toast(`The stall is laid out with ${MAT[h.stall.id].name}.`, '#ff8080'), 0);
  const n = Math.min(qty, haveForBuild(g, id), STALL_MAX - (h.stall?.n ?? 0));
  if (!(n > 0)) return (g.toast(h.stall && h.stall.n >= STALL_MAX ? 'The stall is full.' : `You have no ${MAT[id].name}.`, '#cccccc'), 0);
  takeForBuild(g, id, n);
  if (h.stall) h.stall.n += n;
  else h.stall = { id, n, price: Math.max(1, Math.min(1e6, Math.round(price !== undefined && fin(price) ? price : stallSuggest(g, id)))) };
  g.toast(`${n} ${MAT[id].name} set out at the gate for ${h.stall.price}g each.`, '#cfe8b0');
  g.emit('inv');
  g.emit('homestead');
  return n;
}

/** Change the stall's price (whole gold, at least 1). */
export function setStallPrice(g: Game, price: number): boolean {
  const st = g.s.homestead?.stall;
  if (!st || !fin(price)) return false;
  st.price = Math.max(1, Math.min(1e6, Math.round(price)));
  g.emit('homestead');
  return true;
}

/** Take what is left on the stall back into the bags. Returns how many came back. */
export function clearStall(g: Game): number {
  const h = g.s.homestead;
  const st = h?.stall;
  if (!h || !st || !nearCroft(g)) return 0;
  const left = addMat(g.p.inv, st.id, st.n);
  const n = st.n - left;
  if (n <= 0) return (g.toast('Your bags are full!', '#ff7070'), 0);
  if (left > 0) st.n = left;
  else delete h.stall;
  g.emit('inv');
  g.emit('homestead');
  return n;
}

/** Would this adventurer buy from the stall: the price at or under what they believe it is worth, and coin for one? */
export function stallWants(a: AgentState, st: { id: string; price: number }): boolean {
  const belief = a.beliefs[st.id] ?? MAT[st.id]?.baseValue ?? 0;
  return a.hp > 0 && a.gold >= st.price && st.price <= belief;
}

/**
 * A real purchase at the stall: the adventurer pays the player from their own purse and carries the produce off
 * (a few for themselves, more the cheaper it is against their belief). Returns how many they took.
 */
export function stallSale(g: Game, a: AgentState, r: RNG, live: boolean): number {
  const h = g.s.homestead;
  const st = h?.stall;
  if (!h || !st || !stallWants(a, st)) return 0;
  const belief = a.beliefs[st.id] ?? MAT[st.id].baseValue;
  const want = r.int(1, 3) + Math.floor(Math.min(1, belief / st.price - 1) * 6);
  const n = Math.min(st.n, want, Math.floor(a.gold / st.price));
  if (n <= 0) return 0;
  const gold = n * st.price;
  a.gold -= gold;
  a.bag[st.id] = (a.bag[st.id] ?? 0) + n;
  g.credit('player', gold, 'stall');
  st.n -= n;
  h.sold = { n: (h.sold?.n ?? 0) + n, gold: (h.sold?.gold ?? 0) + gold };
  const id = st.id;
  const price = st.price;
  if (st.n <= 0) delete h.stall;
  if (live && !g.sim.isQuiet) {
    g.system(`${a.name} bought ${n} ${MAT[id].name} at your gate stall (+${gold}g).`, '#ffd700');
    const rt = homeRuntime(g);
    say(g, rt, a, fill(r.pick(STALL_LINES), { p: g.p.name, crop: MAT[id].name, n, price }));
    const c = croftOf(g);
    if (c) g.float(c.gx + 2.5, c.gy + 0.6, `+${gold}g`, '#ffd700');
  }
  g.emit('homestead');
  return n;
}

/** Live: now and then someone passing near the gate (or visiting) looks over the stall. */
function stallTick(g: Game, c: CroftSite) {
  const st = g.s.homestead?.stall;
  if (!st) return;
  const rt = homeRuntime(g);
  if (g.now < rt.stallAt) return;
  rt.stallAt = g.now + rt.r.range(STALL_GAP[0], STALL_GAP[1]);
  const gx = c.gx + 0.5;
  const gy = c.gy + 1;
  const cand = g.s.agents.filter((a) => a.online && a.task.kind !== 'fight' && a.task.kind !== 'rift' && Math.hypot(a.x - gx, a.y - gy) <= STALL_REACH && stallWants(a, st));
  if (!cand.length || !rt.r.chance(0.6)) return;
  stallSale(g, cand[Math.floor(rt.r.next() * cand.length)], rt.r, true);
}

/** Offline: the realm's passers-by keep stopping at the stall (counted on the save; no lines). */
function stallCoarse(g: Game, step: number) {
  const st = g.s.homestead?.stall;
  if (!st || !g.s.agents.length) return;
  const rt = homeRuntime(g);
  rt.stallCoarse += step;
  while (rt.stallCoarse >= STALL_COARSE_EVERY && g.s.homestead?.stall) {
    rt.stallCoarse -= STALL_COARSE_EVERY;
    const a = g.s.agents[Math.floor(rt.r.next() * g.s.agents.length)];
    stallSale(g, a, rt.r, false);
  }
}
