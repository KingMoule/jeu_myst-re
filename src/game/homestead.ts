import { RNG } from '../core/rng';
import { BOONS, MAT } from '../data/items';
import {
  ADMIRE_AWAY,
  ADMIRE_COARSE_EVERY,
  ADMIRE_GAP,
  ADMIRE_REACH,
  CHARM_STALL,
  CHARM_VISIT,
  CISTERN_HEAD,
  DECOR,
  DECOR_PADS,
  DECOR_PLACED,
  FEATHER_CAP,
  FEATHER_EGGS,
  HENRUN_CAP,
  HENRUN_RATE,
  UPGRADE,
  UPGRADES,
  type DecorDef,
  type UpgradeId,
  CLAIM_COST,
  CLAIM_LORE,
  CROFT_NAME,
  GARDEN_BEDS,
  GUEST_DOING,
  LANE_DOING,
  GUEST_LINES,
  COOP_CAP,
  COOP_COST,
  COOP_LEVEL,
  COOP_PECK,
  COOP_SECS,
  COOP_SPOT,
  COOP_VISIT_LINES,
  COOP_XP,
  HIVE_BLOOM,
  HIVE_CAP,
  HIVE_COST,
  HIVE_LEVEL,
  HIVE_SECS,
  HIVE_SPOT,
  HIVE_VISIT_LINES,
  HIVE_WAX,
  HIVE_XP,
  HOMEFIRE,
  HOME_DOING,
  HOME_LINES,
  POST_AWAY_QUEST,
  POST_BIG,
  POST_GAP,
  POST_LINES,
  RACK_SECS,
  RACK_SIZE,
  REST_MULS,
  SMOKE_BY_RAW,
  SMOKE_RECIPES,
  SMOKE_XP,
  STALL_COARSE_EVERY,
  STALL_EXTRA,
  STALL_GAP,
  STALL_LINES,
  STALL_MAX,
  STALL_REACH,
  STALL_REACH_REALM,
  STORE_KINDS,
  STORE_STACK,
  STRUCT,
  STRUCTS,
  STRUCT_MAX,
  KEEPSAKE,
  KEEPSAKES,
  TROPHIES,
  TROPHY_SLOTS,
  TROPHY_XP,
  VISIT_GAP,
  structMax,
  type HomeStructId,
  type SmokeRecipe,
  type TrophyId,
  type WallPiece,
} from '../data/homestead';
import { CURIO_IDS, SHELF_SLOTS } from '../data/lore';
import { CROP, CROP_BY_SEED, CROPS, SHADE_CROPS, type CropDef } from '../data/crops';
import { RECIPES } from '../data/recipes';
import { levelForXp } from '../data/skills';
import { DAY_CYCLE_MS, dayPhase } from '../render/daylight';
import { SOLO_REF, actorOf, mine, refOf, someMine, type Actor, type PlayerWorld } from './actor';
import { FRIEND, GIFT_COOLDOWN, GIFT_MIN, affinity } from './bonds';
import type { Game, Ref } from './game';
import { articleFor } from '../data/questboard';
import { growth, rollHarvest, sownAt } from './farming';
import { cropLore, playerFieldLore } from './lore';
import { noteGot, noteHarvest, noteHaul } from './spoils';
import { free } from './hunters';
import { addMat, canAddMat, countMat, removeMat } from './inventory';
import { ORDERS_FULL, avgPrice, bestBid, orderBlocked, placeOrder } from './market';
import { QUEST_COLOR, countingStep } from './quests';
import { realmDay, untilNextDay } from './ruins';
import type { AgentState, GameState, PlotState, Stats } from './state';
import type { CroftSite } from './world';
import { laneHome, laneWalk } from './croftlane';
import { seedSwap } from './croftguests';
import { campAtCroft } from './roadcamps';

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
 * Saved (optional, created by the claim, repaired by migrate): `GameState.homestead`; S3.5b: in the shared realm a croft each, in the
 * player's own world. All of this module goes through `mine(g)`; what the realm does at the crofts runs once per owner, who acts
 * (`eachCroft`, `hostOf`). The rest is runtime.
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
  /** Adventurers × map 9 (optional): seed swaps at the gate stall all told (produce given, seed left in the store). */
  swapped?: { n: number; seed: number; times: number };
  /** Homestead 3 (optional): the beehive, once set up: combs waiting and the real time (ms) the current one started. */
  hive?: { at: number; combs: number };
  /** Homestead 3 (optional): combs taken from the hive all told. */
  honey?: number;
  /** Homestead 3 (optional): friends who stayed the night by the hearth. */
  guests?: number;
  /**
   * Homestead 4 (optional): the hen coop, once built: eggs waiting and the real time (ms) the current one started.
   * Homestead 5 (optional inside it): feathers waiting in the straw, and `odd` an egg laid since the last feather.
   */
  coop?: { at: number; eggs: number; feathers?: number; odd?: number };
  /** Homestead 4 (optional): eggs collected from the coop all told. */
  eggs?: number;
  /** Homestead 5 (optional): the croft upgrades built (UPGRADES ids, once each). */
  up?: UpgradeId[];
  /** Homestead 5 (optional): the decoration on each spot (index = DECOR_PADS index; null or absent: bare). */
  decor?: (string | null)[];
  /** Homestead 5 (optional): times passers-by stopped to admire the croft (live and, counted, while away). */
  admired?: number;
  /**
   * Quests Q5 (optional): the wall as the player hung it (trophy and keepsake ids, in hook order), once they swapped
   * a piece; absent, the wall hangs the first earned it has room for. Free hooks still take earned pieces in order.
   */
  wall?: string[];
  /**
   * S3.5b (a player of the shared realm only, never solo): the realm's time when this document was written, so what the croft
   * did without them is counted once, as they join (`crofterJoins`, which takes it off again).
   */
  left?: number;
}

/** Seconds a visitor has to walk home down the croft lane before the visit simply ends. */
const LEAVE_FOR = 90;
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
export function ensureHomestead(s: PlayerWorld): HomesteadSave | undefined {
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
    else h.lv[k as HomeStructId] = Math.min(structMax(k as HomeStructId), Math.floor(v));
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
    if (!st || typeof st !== 'object' || !stallGood(st.id) || !fin(st.n) || st.n < 1 || !fin(st.price) || st.price <= 0) delete h.stall;
    else ((st.n = Math.min(STALL_MAX, Math.floor(st.n))), (st.price = Math.max(1, Math.round(st.price))));
  }
  if (h.sold !== undefined && !(h.sold && fin(h.sold.n) && fin(h.sold.gold) && h.sold.n >= 0 && h.sold.gold >= 0)) delete h.sold;
  if (h.swapped !== undefined && !(h.swapped && fin(h.swapped.n) && fin(h.swapped.seed) && fin(h.swapped.times) && h.swapped.n >= 0 && h.swapped.seed >= 0 && h.swapped.times >= 0)) delete h.swapped;
  // Homestead 3 (all optional)
  if (h.hive !== undefined) {
    const hv = h.hive;
    if (!hv || typeof hv !== 'object' || !fin(hv.at) || !fin(hv.combs)) delete h.hive;
    else {
      hv.combs = Math.max(0, Math.min(HIVE_CAP, Math.floor(hv.combs)));
      if (hv.at > Date.now() + 86400_000) hv.at = Date.now();
    }
  }
  if (h.honey !== undefined) h.honey = fin(h.honey) && h.honey > 0 ? Math.floor(h.honey) : 0;
  if (h.guests !== undefined) h.guests = fin(h.guests) && h.guests > 0 ? Math.floor(h.guests) : 0;
  // Homestead 5 (all optional): the upgrades first (the hen run sets the coop's cap)
  if (h.up !== undefined) {
    const raw: unknown[] = Array.isArray(h.up) ? h.up : [];
    h.up = UPGRADES.map((u) => u.id).filter((id) => raw.includes(id));
    if (!h.up.length) delete h.up;
  }
  if (h.decor !== undefined) {
    if (!Array.isArray(h.decor)) delete h.decor;
    else {
      h.decor = h.decor.slice(0, DECOR_PADS.length).map((d) => (typeof d === 'string' && DECOR[d] ? d : null));
      if (!h.decor.some((d) => d)) delete h.decor;
    }
  }
  if (h.admired !== undefined) h.admired = fin(h.admired) && h.admired > 0 ? Math.floor(h.admired) : 0;
  // Homestead 4 (all optional)
  if (h.coop !== undefined) {
    const co = h.coop;
    if (!co || typeof co !== 'object' || !fin(co.at) || !fin(co.eggs)) delete h.coop;
    else {
      co.eggs = Math.max(0, Math.min(coopCap(h), Math.floor(co.eggs)));
      if (co.at > Date.now() + 86400_000) co.at = Date.now();
      // Homestead 5's feathers (optional: absent on older coops)
      if (co.feathers !== undefined) {
        if (fin(co.feathers) && co.feathers >= 1) co.feathers = Math.min(FEATHER_CAP, Math.floor(co.feathers));
        else delete co.feathers;
      }
      if (co.odd !== undefined && !(fin(co.odd) && co.odd >= 1 && co.odd < FEATHER_EGGS)) delete co.odd;
      else if (co.odd !== undefined) co.odd = Math.floor(co.odd);
    }
  }
  if (h.eggs !== undefined) h.eggs = fin(h.eggs) && h.eggs > 0 ? Math.floor(h.eggs) : 0;
  // Quests Q5 (optional): known pieces once each, no more than the biggest wall holds
  if (h.wall !== undefined) {
    const raw: unknown[] = Array.isArray(h.wall) ? h.wall : [];
    h.wall = [...new Set(raw.filter((x): x is string => typeof x === 'string' && !!WALL_PIECE[x]))].slice(0, TROPHY_SLOTS[TROPHY_SLOTS.length - 1]);
    if (!h.wall.length) delete h.wall;
  }
  if (h.left !== undefined && !fin(h.left)) delete h.left;
  return h;
}

// ------------------------------------------------------------------ queries

const croftOf = (g: Game): CroftSite | null => (g.delve ? null : g.world.croft ?? null);
export const homestead = (g: Game): HomesteadSave | undefined => mine(g).homestead;
export const isClaimed = (g: Game): boolean => !!mine(g).homestead;
export const structLevel = (g: Game, id: HomeStructId): number => mine(g).homestead?.lv[id] ?? 0;
/** The homestead's level: the sum of its structures' levels (0..12). */
export function homeLevel(w: PlayerWorld): number {
  let n = 0;
  for (const id of IDS) n += w.homestead?.lv[id] ?? 0;
  return n;
}
/**
 * Q11c, S3.5b: the owner of the croft being looked at, if it is one's own: the acting player, once they have claimed one (the solo
 * player: always, as before). Its stall's sales are their deeds for a quest, and a quest that needs a croft of one's own
 * (`needs.croft`) is offered to them alone.
 */
export const croftOwner = (g: Game): Actor | undefined => (mine(g).homestead || g.actor.ref === SOLO_REF ? g.actor : undefined);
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
  if (mine(g).homestead) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  if (g.p.gold < CLAIM_COST) return (g.toast(`The claim costs ${CLAIM_COST} gold.`, '#ff8080'), false);
  g.p.gold -= CLAIM_COST;
  g.ledger('out', 'homestead', CLAIM_COST);
  mine(g).homestead = { at: g.now, lv: {}, store: {}, ready: {}, visits: 0 };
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
  return l >= structMax(id) ? null : STRUCT[id].levels[l];
}

/** A material in hand for building at the croft: the bags and the storehouse. */
export function haveForBuild(g: Game, id: string): number {
  return countMat(g.p.inv, id) + (mine(g).homestead?.store[id] ?? 0);
}

/** Why the next level can't be built now ('' when it can). */
export function buildBlock(g: Game, id: HomeStructId): string {
  if (!mine(g).homestead) return 'Claim the croft first.';
  const nx = nextLevel(g, id);
  if (!nx) return 'Fully built.';
  if (g.p.gold < nx.gold) return `Needs ${nx.gold} gold.`;
  const short = nx.mats.find((m) => haveForBuild(g, m.id) < m.qty);
  if (short) return `Needs ${short.qty} ${MAT[short.id].name}.`;
  return '';
}

/** Take a material for building: from the bags first, then the storehouse. */
function takeForBuild(g: Game, id: string, qty: number) {
  const h = mine(g).homestead!;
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
  const h = mine(g).homestead;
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
  const h = mine(g).homestead;
  const cap = storeKinds(g);
  if (!h || !cap || !MAT[id]) return 0;
  if (h.store[id]) return STORE_STACK - h.store[id];
  return Object.keys(h.store).length < cap ? STORE_STACK : 0;
}

/** Put up to `qty` of a material from the bags into the storehouse. Returns how many went in. */
export function storeMat(g: Game, id: string, qty = Infinity): number {
  const h = mine(g).homestead;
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
  const h = mine(g).homestead;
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
  const h = mine(g).homestead;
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
  const h = mine(g).homestead;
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
  const h = mine(g).homestead;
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
  const h = mine(g).homestead;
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
  const bid = bestBid(m, id, refOf(g));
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
  const h = mine(g).homestead;
  if (!h || !nearCroft(g)) return out;
  settleRack(h, nowMs);
  const before = g.p.gold;
  let kept = false;
  for (const [id, qty] of Object.entries(h.ready)) {
    if (orderBlocked(g, 'sell', id, carterPrice(g, id), qty)) {
      kept = true; // (S3.6c: it waits on the rack)
      continue;
    }
    const f = placeOrder(g.s.market, g.settlement, g.now, refOf(g), 'sell', id, carterPrice(g, id), qty);
    out.sold += f;
    out.listed += qty - f;
    delete h.ready[id];
  }
  out.gold = g.p.gold - before;
  if (kept) g.toast(ORDERS_FULL, '#ff8080');
  if (out.sold + out.listed === 0) return (kept || g.toast('Nothing is ready yet.', '#cccccc'), out);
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
export const homefireToday = (g: Game): boolean => mine(g).homestead?.rest === realmDay(g.now);
export const homefireIn = (g: Game): number => untilNextDay(g.now);

/** Rest by the cottage's hearth: Homefire, once a realm day. */
export function homefire(g: Game): boolean {
  const h = mine(g).homestead;
  if (!h) return false;
  if (!structLevel(g, 'cottage')) return (g.toast('Build the cottage first.', '#ff8080'), false);
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  if (homefireToday(g)) return (g.toast('You have rested at your hearth today.', '#cccccc'), false);
  const id = homefireBoon(homeLevel(mine(g)))!;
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

/**
 * Has the player earned this trophy (from their real records)? S3.5b: here and below, `s.player` is the acting player and `w` their
 * own world (`mine(g)`: the GameState itself in the solo game and on a page).
 */
export function trophyEarned(s: GameState, id: TrophyId, w: PlayerWorld = s): boolean {
  const p = s.player;
  const st = p.stats;
  switch (id) {
    case 'tusk':
      return !!w.places?.found.includes('gw_den');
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

/** Every piece a wall can hang, by id: the trophies, then the quests' keepsakes (Q5). */
const WALL_PIECES: WallPiece[] = [...TROPHIES, ...KEEPSAKES];
export const WALL_PIECE: Record<string, WallPiece> = Object.fromEntries(WALL_PIECES.map((w) => [w.id, w]));

/** Has the player earned this keepsake (its quest claimed)? */
export function keepsakeEarned(s: GameState, id: string): boolean {
  const k = KEEPSAKE[id];
  return !!k && !!s.player.quests?.d.includes(k.quest);
}
/** Has the player earned this piece for the wall (a trophy or a keepsake)? */
export const pieceEarned = (s: GameState, id: string, w: PlayerWorld = s): boolean => (KEEPSAKE[id] ? keepsakeEarned(s, id) : !!WALL_PIECE[id] && trophyEarned(s, id as TrophyId, w));

/** The wall's hooks at its level. */
export const wallSlots = (w: PlayerWorld): number => TROPHY_SLOTS[w.homestead?.lv.trophywall ?? 0] ?? 0;
/** "a Rift Shard", "an Old Hinge", but "The Fourth Rubbing", "Tib's Pencil" and "Elite Pelts" as they are. */
export const aTrophy = (name: string): string => (/^(an?|the) |'s |s$/i.test(name) ? name : `${articleFor(name)} ${name}`);

/**
 * What hangs on the wall: the pieces the player hung (`wall`, once they swapped one) that are earned, then the other
 * earned pieces in their usual order (trophies, then keepsakes), as many as the wall has hooks.
 */
export function mountedTrophies(s: GameState, w: PlayerWorld = s): WallPiece[] {
  const slots = wallSlots(w);
  if (!slots) return [];
  const out: WallPiece[] = [];
  const chosen = w.homestead?.wall;
  if (chosen) for (const id of chosen) if (out.length < slots && pieceEarned(s, id, w)) out.push(WALL_PIECE[id]);
  for (const t of WALL_PIECES) {
    if (out.length >= slots) break;
    if ((!chosen || !chosen.includes(t.id)) && pieceEarned(s, t.id, w)) out.push(t);
  }
  return out;
}

/**
 * Swap a piece on the wall for one that is earned but not hung (Quests Q5: keepsakes and trophies compete for the
 * hooks). The wall keeps the player's order from then on. True when done.
 */
export function swapMount(g: Game, outId: string, inId: string): boolean {
  const h = mine(g).homestead;
  if (!h?.lv.trophywall) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  const now = mountedTrophies(g.s, mine(g)).map((t) => t.id);
  const i = now.indexOf(outId);
  if (i < 0 || now.includes(inId) || !pieceEarned(g.s, inId, mine(g))) return false;
  now[i] = inId;
  // the one taken down goes to the end of the player's order (a bigger wall hangs it again first)
  h.wall = [...now, outId];
  g.system(`You take down the ${WALL_PIECE[outId].name} and hang the ${WALL_PIECE[inId].name} in its place.`, '#e8d8a8');
  g.emit('homestead');
  g.recalc();
  return true;
}

/** Game.recalc: the trophies on the wall make every lesson land a little easier. */
export function applyHomestead(st: Stats, s: GameState, w: PlayerWorld = s): Stats {
  if (!w.homestead?.lv.trophywall) return st;
  st.xpGain += mountedTrophies(s, w).length * TROPHY_XP;
  return st;
}

// ------------------------------------------------------------------ visitors

/** S3.5b: what every croft of a Game shares: the dice, the pace of the talk, and the visitors on their way (by adventurer). */
interface HomeRealm {
  r: RNG;
  nextChatAt: number;
  /** Visitors who already looked round this visit; those walking home down the croft lane (Adventurers × map 6). */
  done: Set<string>;
  leaving: Set<string>;
  /** Whose croft an adventurer set out for (a ref). */
  host: Map<string, Ref>;
}

/** One owner's croft (S3.5b: by `Actor`, so a player who leaves takes it along). `r`, `nextChatAt`, `done`, `leaving`: the realm's. */
interface HomeRuntime extends Omit<HomeRealm, 'host'> {
  /** The gate stall: the next live look (world time) and the offline seconds banked toward the next coarse one. */
  stallAt: number;
  stallCoarse: number;
  /** Homestead 3: the last post notice (world time), stall sales made while away (told on return), tonight's guest. */
  postAt: number;
  away?: { id: string; n: number; gold: number };
  /** Adventurers × map 9: seed swaps made at the stall while the player was away (told at the first live tick back). */
  awaySwaps?: { times: number; seed: number };
  guest?: { id: string; until: number };
  /** Homestead 5: the next live look at the decorations by a passer-by (world time), offline seconds banked toward the
   * next counted one, and admirers counted while away (told at the first live tick back). */
  admireAt: number;
  admireCoarse: number;
  awayAdmired?: number;
  nextAt: number;
  coarse: number;
  /** Counters (tests / curiosity). */
  sent: number;
  arrivals: number;
  gifts: number;
}
const REALM = new WeakMap<Game, HomeRealm>();
const RUNTIME = new WeakMap<Actor, HomeRuntime>();

function homeRealm(g: Game): HomeRealm {
  let k = REALM.get(g);
  if (!k) REALM.set(g, (k = { r: new RNG((Math.floor(g.s.time) ^ 0x40e57d) >>> 0), nextChatAt: 0, done: new Set(), leaving: new Set(), host: new Map() }));
  return k;
}

function runtimeOf(g: Game, a: Actor): HomeRuntime {
  let rt = RUNTIME.get(a);
  if (!rt) {
    const k = homeRealm(g);
    rt = {
      r: k.r,
      done: k.done,
      leaving: k.leaving,
      get nextChatAt() { return k.nextChatAt; },
      set nextChatAt(t: number) { k.nextChatAt = t; },
      nextAt: g.now + 90, stallAt: g.now + 20, stallCoarse: 0, admireAt: g.now + 40, admireCoarse: 0, postAt: 0, coarse: 0, sent: 0, arrivals: 0, gifts: 0,
    };
    RUNTIME.set(a, rt);
  }
  return rt;
}

/** The acting player's croft at run time. */
export function homeRuntime(g: Game): HomeRuntime {
  g.stray();
  return runtimeOf(g, g.actor);
}

const hasCroft = (w: PlayerWorld): boolean => !!w.homestead;

/** Run `fn` as every player in the game who has a croft, in join order (S3.5b: the crofts' part of a realm phase). */
function eachCroft(g: Game, fn: () => void) {
  if (!g.world.croft || !someMine(g, hasCroft)) return;
  for (const a of g.roster.slice()) if (a.mine.homestead) g.withActor(a, fn);
}

/** S3.5b: the player whose croft `a` is visiting, if they are in the game (a visit from before a reload: the solo player's). */
export function hostOf(g: Game, a: AgentState): Actor | undefined {
  const host = actorOf(g, homeRealm(g).host.get(a.id) ?? SOLO_REF);
  return host?.mine.homestead ? host : undefined;
}

/** S3.5b: whose croft would `a` look in at? The one of theirs they are fondest of, among the owners in the game (a tie: who joined first). */
export function pickHost(g: Game, a: AgentState): Actor | undefined {
  let best: Actor | undefined;
  for (const x of g.roster) if (x.mine.homestead && !x.rt.delve && (!best || affinity(a, x.ref) > affinity(a, best.ref))) best = x;
  return best;
}

/** A walkable tile of the yard (inside the fence, off the structures), or null. */
function yardTile(g: Game, c: CroftSite, r: RNG): [number, number] | null {
  for (let k = 0; k < 10; k++) {
    const x = c.bx + 1 + r.int(0, c.w - 3);
    const y = c.by + 3 + r.int(0, c.h - 5);
    // visitors keep off the garden beds
    if (GARDEN_BEDS.some((b) => b.x === x - c.bx && b.y === y - c.by)) continue;
    if (HIVE_SPOT.x === x - c.bx && HIVE_SPOT.y === y - c.by) continue;
    if (COOP_SPOT.x === x - c.bx && COOP_SPOT.y === y - c.by) continue;
    // Homestead 5: nor stand on the decorations' spots or the upgrades
    if (offLimits(x - c.bx, y - c.by)) continue;
    if (g.world.walkable(x, y)) return [x, y];
  }
  return null;
}

/**
 * From sim.update (live only): now and then an adventurer fond of the player (warm or better; friends three times as
 * often) idling in town walks out to the croft. Nothing happens before the claim or while nothing is built.
 */
export function homesteadSimTick(g: Game) {
  if (!g.sim.isQuiet) eachCroft(g, () => croftTick(g));
}

/** One owner's croft, live (they act). */
function croftTick(g: Game) {
  const c = croftOf(g);
  if (!c) return;
  stallTick(g, c);
  awayReport(g);
  admireTick(g, c);
  // (S3.5b: on the shared realm's map nobody walks out to visit yet: its adventurers' bodies are realm/folk.ts's)
  if (g.chunked || !homeLevel(mine(g))) return;
  const rt = homeRuntime(g);
  guestTick(g, rt);
  if (g.now < rt.nextAt) return;
  // Homestead 5: a charming croft draws its friends out more often
  rt.nextAt = g.now + rt.r.range(VISIT_GAP[0], VISIT_GAP[1]) / charmVisitMul(mine(g).homestead);
  const cand: { a: AgentState; w: number }[] = [];
  for (const a of g.s.agents) {
    if (!a.online || a.hp <= 0 || a.task.kind !== 'idle' || !g.world.inTown(a.x, a.y) || !free(g, a)) continue;
    const v = affinity(a, refOf(g));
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
  // out along the road and up the croft lane (straight across the grass when the world has no lane)
  if (!t || !(laneWalk(g, a, t) || g.sim.walk(a, t[0], t[1]))) return;
  a.task = { kind: 'idle', ref: HOME_REF, until: g.now + 300, tx: t[0], ty: t[1] };
  rt.done.delete(a.id);
  rt.leaving.delete(a.id);
  homeRealm(g).host.set(a.id, refOf(g));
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

/** A croft line from `a`, on the croft's realm-wide chat gap (croftguests.ts shares it). */
export function croftSay(g: Game, a: AgentState, text: string) {
  say(g, homeRuntime(g), a, text);
}

/** A line about something really standing at the croft (null when nothing fits). */
export function visitLine(g: Game, r: RNG): string | null {
  const h = mine(g).homestead;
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
  if (h.coop) opts.push(...COOP_VISIT_LINES.slice(0, h.coop.eggs ? 2 : 1).map((t) => fill(t, { p, n: h.coop!.eggs })));
  if (h.hive) opts.push(...HIVE_VISIT_LINES.slice(0, h.hive.combs ? 2 : 1).map((t) => fill(t, { p, n: h.hive!.combs })));
  const mounts = mountedTrophies(g.s, mine(g));
  if (mounts.length) {
    const tr = mounts[Math.floor(r.next() * mounts.length)];
    opts.push(...HOME_LINES.trophywall.map((t) => fill(t.replace('a {t}', aTrophy(tr.name)), { p, s: name('trophywall'), t: tr.name, n: mounts.length })));
  }
  // Homestead 5: the decorations standing at the croft
  const dec = placedDecor(h);
  if (dec.length) {
    const d = dec[Math.floor(r.next() * dec.length)];
    opts.push(...d.lines.map((t) => fill(t, { p, d: d.name })));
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
  const h = mine(g).homestead;
  if (!h || !h.lv.storehouse || affinity(a, refOf(g)) < GIFT_MIN || g.now < (a.giftAt ?? 0) || !rt.r.chance(0.35)) return false;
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

/** A visitor's idle step (task.ref HOME_REF), at the croft they set out for; its owner gone from the game, the visit ends. */
export function homeVisitAct(g: Game, a: AgentState) {
  const host = hostOf(g, a);
  if (!host) return void (a.task.until = 0);
  g.withActor(host, () => visitStep(g, a));
}

/** Walk out through the gate, look round once, linger, move on (the owner acts). */
function visitStep(g: Game, a: AgentState) {
  const c = croftOf(g);
  const art = g.sim.rt.get(a.id);
  if (!c || !art || !mine(g).homestead) {
    a.task.until = 0;
    return;
  }
  const rt = homeRuntime(g);
  // time to go: at dusk maybe a night by the croft camp's fire (roadcamps.ts), else home down the lane
  if (rt.done.has(a.id) && !rt.leaving.has(a.id) && rt.guest?.id !== a.id && g.now >= a.task.until - 1.5) {
    if (campAtCroft(g, a)) return;
    rt.leaving.add(a.id);
    // (without a lane the visit simply ends where they stand, as before)
    if (laneHome(g, a)) a.task.until = g.now + LEAVE_FOR;
    return;
  }
  if (art.path.length) return;
  // home down the lane: the visit ends on the town square
  if (rt.leaving.delete(a.id)) return void (a.task.until = 0);
  if (!g.world.inCroft(a.x, a.y)) {
    if (art.think > 0) return;
    art.think = 3;
    const t = yardTile(g, c, rt.r);
    if (!t || !g.sim.walk(a, t[0], t[1])) a.task.until = 0;
    return;
  }
  if (rt.guest?.id === a.id) {
    // tonight's guest settles on a blanket by the cottage and stays put till morning
    const bx = c.bx + GUEST_SPOT.x;
    const by = c.by + GUEST_SPOT.y;
    if (art.think <= 0 && (Math.floor(a.x) !== bx || Math.floor(a.y) !== by)) {
      art.think = 4;
      g.sim.walk(a, bx, by);
    }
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
  const h = mine(g).homestead!;
  h.visits++;
  h.last = { name: a.name, t: g.now };
  a.task.until = g.now + rt.r.range(12, 30);
  if (maybeGuest(g, rt, a)) return void g.emit('homestead');
  if (!leaveGift(g, rt, a)) {
    const line = visitLine(g, rt.r);
    if (line) say(g, rt, a, line);
  }
  g.emit('homestead');
}

/** What the profile and the hover tag say a visitor is doing, or null. */
export function homeDoing(g: Game, a: AgentState): string | null {
  if (a.task.ref !== HOME_REF || !g.world.croft) return null;
  const host = hostOf(g, a);
  return host && RUNTIME.get(host)?.guest?.id === a.id ? GUEST_DOING : homeRealm(g).leaving.has(a.id) ? LANE_DOING : HOME_DOING;
}

/** Offline catch-up: friends keep stopping by (counted only: no lines, no gifts). */
export function homesteadCoarse(g: Game, step: number) {
  eachCroft(g, () => croftCoarse(g, step));
}

/** One owner's croft, `step` seconds without them (they act). */
function croftCoarse(g: Game, step: number) {
  const h = mine(g).homestead;
  if (!h) return;
  stallCoarse(g, step);
  admireCoarse(g, step);
  // (S3.5b: nobody visits on the shared realm's map yet, so nobody is counted)
  if (g.chunked || !homeLevel(mine(g))) return;
  const rt = homeRuntime(g);
  // Homestead 5: charm brings friends by more often while the player is away too
  rt.coarse += step * charmVisitMul(h);
  if (rt.coarse < COARSE_VISIT_EVERY) return;
  const n = Math.floor(rt.coarse / COARSE_VISIT_EVERY);
  rt.coarse -= n * COARSE_VISIT_EVERY;
  h.visits += n;
}

/** S3.5b: at most this many realm seconds of an absence count for the stall and its passers-by (a day). */
export const AWAY_MAX = 86400;

/**
 * S3.5b: the acting player has just joined the shared realm (`Game.addActor`): their croft's time without them, from the moment
 * their document was written (`left`), is counted once, as a solo catch-up counts it: the stall sells to the adventurers' purses as
 * they are now. Told at the first tick (`awayReport`). The rack, the hive, the coop and the beds go by the wall clock: nothing to do.
 */
export function crofterJoins(g: Game) {
  const h = mine(g).homestead;
  if (!h || h.left === undefined) return;
  const gone = Math.min(AWAY_MAX, g.now - h.left);
  delete h.left;
  if (g.world.croft && gone > 0) croftCoarse(g, gone);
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
  const h = mine(g).homestead;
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
  const shaded = hasUpgrade(mine(g).homestead, 'shadecover');
  const out = CROPS.filter((c) => c.level <= l && haveForBuild(g, c.seed) > 0);
  // ML3: the deep cuttings join the list once the beds are shaded
  if (shaded) for (const c of SHADE_CROPS) if (c.level <= l && haveForBuild(g, c.seed) > 0) out.push(c);
  return out;
}

/** Sow a seed (from the bags, then the storehouse) in an empty bed. */
export function sowBed(g: Game, i: number, seedId: string, nowMs = g.wallClock()): boolean {
  const h = mine(g).homestead;
  const c = CROP_BY_SEED[seedId];
  if (!h || !c || i < 0 || i >= GARDEN_BEDS.length) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  const beds = (h.garden ??= []);
  if (beds[i]) return false;
  if (c.shade && !hasUpgrade(h, 'shadecover')) return (g.toast(`${c.name} needs shade: build the Shade Cover over the beds first.`, '#ff8080'), false);
  if (g.level('cultivation') < c.level) return (g.toast(`Requires Cultivation level ${c.level}`, '#ff8080'), false);
  if (haveForBuild(g, seedId) < 1) return (g.toast(`You have no ${MAT[seedId].name}.`, '#ff8080'), false);
  settleHive(h, nowMs);
  settleCoop(h, nowMs);
  takeForBuild(g, seedId, 1);
  while (beds.length <= i) beds.push(null);
  // Homestead 5: with the rain cistern a bed starts a quarter of the way grown
  beds[i] = { crop: c.id, at: sownAt(g, c, nowMs) - (hasUpgrade(h, 'cistern') ? CISTERN_HEAD * c.grow * 1000 : 0) };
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
  const h = mine(g).homestead;
  const p = h?.garden?.[i];
  if (!h || !p) return 0;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), 0);
  const c = CROP[p.crop];
  if (!c) return ((h.garden![i] = null), 0);
  if (growth(p, nowMs) < 1) return 0;
  const hv = rollHarvest(g, c);
  const q = hv.q;
  if (!canAddMat(g.p.inv, c.id, q)) return (g.toast('Your bags are full!', '#ff7070'), 0);
  addMat(g.p.inv, c.id, q);
  settleHive(h, nowMs);
  settleCoop(h, nowMs);
  h.garden![i] = null;
  let seed = 0;
  noteHarvest(g, c.id);
  if (g.r.chance(hv.seedBack)) {
    noteHaul(g, c.id, c.seed, 1);
    noteGot(g, c.seed, 1);
    if (canAddMat(g.p.inv, c.seed, 1)) {
      addMat(g.p.inv, c.seed, 1);
      seed = 1;
    }
  }
  h.grown = (h.grown ?? 0) + 1;
  g.p.stats.gathered += q;
  const cr = croftOf(g);
  const b = GARDEN_BEDS[i];
  if (cr) g.float(cr.bx + b.x + 0.5, cr.by + b.y - 0.2, `+${q} ${c.name}${seed ? ' +1 seed' : ''}`, MAT[c.id].color);
  g.addXp('cultivation', hv.xp);
  playerFieldLore(g, cropLore(c.id), 1, cr ? cr.bx + b.x : g.p.x, cr ? cr.by + b.y : g.p.y);
  g.act('harvest', c.id, q);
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
export const STALL_GOODS: string[] = [...CROPS.map((c) => c.id), ...STALL_EXTRA];
function stallGood(id: string): boolean {
  return !!CROP[id] || STALL_EXTRA.includes(id);
}

/** The price the stall suggests for a crop: the going rate at the Trading Post (whole gold, at least 1). */
export function stallSuggest(g: Game, id: string): number {
  const avg = avgPrice(g.s.market, id, g.now, 3600);
  return Math.max(1, Math.round(avg > 0 ? avg : MAT[id]?.baseValue ?? 1));
}

/** Put up to `qty` of a crop on the stall (bags first, then the storehouse). Returns how many went up. */
export function stockStall(g: Game, id: string, qty = Infinity, price?: number): number {
  const h = mine(g).homestead;
  if (!h || !stallGood(id)) return 0;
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
  const st = mine(g).homestead?.stall;
  if (!st || !fin(price)) return false;
  st.price = Math.max(1, Math.min(1e6, Math.round(price)));
  g.emit('homestead');
  return true;
}

/** Take what is left on the stall back into the bags. Returns how many came back. */
export function clearStall(g: Game): number {
  const h = mine(g).homestead;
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
  const h = mine(g).homestead;
  const st = h?.stall;
  if (!h || !st || !stallWants(a, st)) return 0;
  const belief = a.beliefs[st.id] ?? MAT[st.id].baseValue;
  const want = r.int(1, 3) + Math.floor(Math.min(1, belief / st.price - 1) * 6);
  const n = Math.min(st.n, want, Math.floor(a.gold / st.price));
  if (n <= 0) return 0;
  const gold = n * st.price;
  a.gold -= gold;
  a.bag[st.id] = (a.bag[st.id] ?? 0) + n;
  g.credit(refOf(g), gold, 'stall');
  st.n -= n;
  h.sold = { n: (h.sold?.n ?? 0) + n, gold: (h.sold?.gold ?? 0) + gold };
  const id = st.id;
  const price = st.price;
  if (st.n <= 0) delete h.stall;
  if (live && !g.sim.isQuiet) {
    g.system(`${a.name} bought ${n} ${MAT[id].name} at your gate stall (+${gold}g).`, '#ffd700');
    const rt = homeRuntime(g);
    say(g, rt, a, fill((r.pick(STALL_LINES), g.sim.chatter.own(STALL_LINES)), { p: g.p.name, crop: MAT[id].name, n, price }));
    const c = croftOf(g);
    if (c) g.float(c.gx + 2.5, c.gy + 0.6, `+${gold}g`, '#ffd700');
    postNotice(g, rt, a, id, n, gold, !h.stall);
  } else if (!live) {
    // offline: the sales are told at the first live tick back (homesteadSimTick)
    const aw = (homeRuntime(g).away ??= { id, n: 0, gold: 0 });
    aw.id = id;
    aw.n += n;
    aw.gold += gold;
  }
  g.act('sell', id, n, 'stall'); // (Q11c H1: the sale is its owner's deed; S3.5b: they act)
  g.emit('homestead');
  return n;
}

/** Live: now and then someone passing near the gate (or visiting) looks over the stall. */
function stallTick(g: Game, c: CroftSite) {
  const st = mine(g).homestead?.stall;
  if (!st) return;
  const rt = homeRuntime(g);
  if (g.now < rt.stallAt) return;
  rt.stallAt = g.now + rt.r.range(STALL_GAP[0], STALL_GAP[1]);
  const gx = c.gx + 0.5;
  const gy = c.gy + 1;
  // (S3.5b: the shared realm's capital is wider than the solo town, and its folk keep to their streets: word of a stall reaches further)
  const reach = g.chunked ? STALL_REACH_REALM : STALL_REACH;
  const cand = g.s.agents.filter((a) => a.online && a.task.kind !== 'fight' && a.task.kind !== 'rift' && Math.hypot(a.x - gx, a.y - gy) <= reach && stallWants(a, st));
  // Homestead 5: a charming croft makes passers-by likelier to stop
  if (!cand.length || !rt.r.chance(Math.min(0.9, 0.6 + CHARM_STALL * croftCharm(mine(g).homestead)))) return;
  stallSale(g, cand[Math.floor(rt.r.next() * cand.length)], rt.r, true);
}

/** Offline: the realm's passers-by keep stopping at the stall (counted on the save; no lines). */
function stallCoarse(g: Game, step: number) {
  const st = mine(g).homestead?.stall;
  if (!st || !g.s.agents.length) return;
  const rt = homeRuntime(g);
  rt.stallCoarse += step;
  while (rt.stallCoarse >= STALL_COARSE_EVERY && mine(g).homestead?.stall) {
    rt.stallCoarse -= STALL_COARSE_EVERY;
    const a = g.s.agents[Math.floor(rt.r.next() * g.s.agents.length)];
    // Adventurers × map 9: a grower with saved seed swaps it for the produce when that suits them (as on a live round)
    if (seedSwap(g, a, false)) continue;
    stallSale(g, a, rt.r, false);
  }
}

// ------------------------------------------------------------------ Homestead 3: stall sales told at the post

/**
 * A real sale at the stall, told at the Trading Post: when the buyer cleared the basket, or carried off a good
 * armful (no more than one notice every POST_GAP realm seconds).
 */
function postNotice(g: Game, rt: HomeRuntime, a: AgentState, id: string, n: number, gold: number, soldOut: boolean) {
  if (g.sim.isQuiet || g.now < rt.postAt || (!soldOut && n < POST_BIG)) return;
  rt.postAt = g.now + POST_GAP;
  const t = fill(rt.r.pick(soldOut ? POST_LINES.soldout : POST_LINES.big), { p: g.p.name, who: a.name, crop: MAT[id].name, n, gold });
  g.say('Trading Post', t, 'event', '#e8d8a8');
}

/** Back from away: what the stall sold meanwhile (real coarse sales), told once. */
function awayReport(g: Game) {
  const rt = homeRuntime(g);
  const ad = rt.awayAdmired;
  if (ad !== undefined) {
    rt.awayAdmired = undefined;
    if (ad > 0) g.system(fill(ADMIRE_AWAY, { n: ad, s: ad === 1 ? '' : 's' }), '#e8d8a8');
  }
  const sw = rt.awaySwaps;
  if (sw) {
    rt.awaySwaps = undefined;
    if (sw.times > 0) g.system(`While you were away, growers swapped seed for your stall's produce ${sw.times} time${sw.times === 1 ? '' : 's'} (${sw.seed} seed in your storehouse).`, '#cfe8b0');
  }
  const aw = rt.away;
  if (!aw) return;
  rt.away = undefined;
  if (!(aw.n > 0) || !MAT[aw.id]) return;
  g.system(fill(POST_LINES.away[0], { crop: MAT[aw.id].name, n: aw.n, gold: aw.gold }), '#ffd700');
  // they counted for a quest's step that is not done yet (a step they finished has said so itself)
  const q = countingStep(g, 'sell', aw.id, 'stall');
  if (q) g.system(fill(POST_AWAY_QUEST, { quest: q.title, have: q.have, need: q.need }), QUEST_COLOR);
}

// ------------------------------------------------------------------ Homestead 3: a guest who stays the night

/** Where tonight's guest rolls out a blanket: the yard in front of the cottage (tiles from the fence's corner). */
export const GUEST_SPOT = { x: 6, y: 3 };
/** The night (wall clock, as the light of the day: render/daylight.ts) during which a friend may stay. */
const NIGHT_FROM = 0.7;
const NIGHT_TO = 0.96;
export const isNight = (nowMs: number): boolean => {
  const ph = dayPhase(nowMs);
  return ph >= NIGHT_FROM && ph < NIGHT_TO;
};
/** Seconds of night left (0 by day). */
const nightLeft = (nowMs: number): number => (isNight(nowMs) ? ((NIGHT_TO - dayPhase(nowMs)) * DAY_CYCLE_MS) / 1000 : 0);

/** Tonight's guest at the croft (their agent id and the realm time they wake), or undefined. */
export const croftGuest = (g: Game) => RUNTIME.get(g.actor)?.guest;

/** A friend who arrives after dark, with a hearth to sleep by, may stay till morning (one guest a night). */
function maybeGuest(g: Game, rt: HomeRuntime, a: AgentState): boolean {
  if (rt.guest || !structLevel(g, 'cottage') || affinity(a, refOf(g)) < FRIEND) return false;
  const left = nightLeft(g.wallClock());
  if (left < 30 || !rt.r.chance(0.6)) return false;
  rt.guest = { id: a.id, until: g.now + left };
  a.task.until = g.now + left + 30;
  say(g, rt, a, fill(rt.r.pick(GUEST_LINES.night), { p: g.p.name }));
  return true;
}

/** The guest wakes at dawn (a thank-you, counted), or slips off if something called them away. */
function guestTick(g: Game, rt: HomeRuntime) {
  const gu = rt.guest;
  if (!gu) return;
  const a = g.s.agents.find((x) => x.id === gu.id);
  if (!a || !a.online || a.hp <= 0 || a.task.ref !== HOME_REF) return void (rt.guest = undefined);
  if (g.now < gu.until) return;
  rt.guest = undefined;
  const h = mine(g).homestead!;
  h.guests = (h.guests ?? 0) + 1;
  a.task.until = g.now + rt.r.range(4, 10);
  rt.nextChatAt = 0;
  say(g, rt, a, fill(rt.r.pick(GUEST_LINES.morning), { p: g.p.name }));
  g.emit('homestead');
}

// ------------------------------------------------------------------ Homestead 3: the beehive

const sownBeds = (h: HomesteadSave): number => (h.garden ?? []).filter((b) => b && CROP[b.crop]).length;
/** Real seconds the bees take per comb with this many beds sown. */
export const hiveSecs = (beds: number): number => HIVE_SECS / (1 + HIVE_BLOOM * beds);

/** Move the combs filled by real time `nowMs` into the hive (pure on the save). The bees rest while it is full. */
export function settleHive(h: HomesteadSave, nowMs: number) {
  const hv = h.hive;
  if (!hv) return;
  if (nowMs < hv.at || hv.combs >= HIVE_CAP) return void (hv.at = nowMs);
  const per = hiveSecs(sownBeds(h)) * 1000;
  const k = Math.min(HIVE_CAP - hv.combs, Math.floor((nowMs - hv.at) / per));
  if (k <= 0) return;
  hv.combs += k;
  hv.at = hv.combs >= HIVE_CAP ? nowMs : hv.at + k * per;
}

export interface HiveView {
  combs: number;
  cap: number;
  /** Seconds to the next comb (0 when full), and per comb now. */
  nextIn: number;
  secs: number;
  beds: number;
}

export function hiveView(g: Game, nowMs = g.wallClock()): HiveView | null {
  const h = mine(g).homestead;
  if (!h?.hive) return null;
  settleHive(h, nowMs);
  const secs = hiveSecs(sownBeds(h));
  const full = h.hive.combs >= HIVE_CAP;
  return { combs: h.hive.combs, cap: HIVE_CAP, secs, beds: sownBeds(h), nextIn: full ? 0 : Math.max(0, secs - (nowMs - h.hive.at) / 1000) };
}

/** Why the hive can't be set up now ('' when it can). */
export function hiveBlock(g: Game): string {
  const h = mine(g).homestead;
  if (!h) return 'Claim the croft first.';
  if (h.hive) return 'The hive is set up.';
  if (g.level('cultivation') < HIVE_LEVEL) return `Needs Cultivation ${HIVE_LEVEL}.`;
  if (g.p.gold < HIVE_COST.gold) return `Needs ${HIVE_COST.gold} gold.`;
  const short = HIVE_COST.mats.find((m) => haveForBuild(g, m.id) < m.qty);
  if (short) return `Needs ${short.qty} ${MAT[short.id].name}.`;
  return '';
}

/** Set up the hive beside the garden (gold and materials spent: sinks); the dawnpetals lure a swarm in. */
export function setupHive(g: Game, nowMs = g.wallClock()): boolean {
  const h = mine(g).homestead;
  if (!h) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  const why = hiveBlock(g);
  if (why) return (g.toast(why, '#ff8080'), false);
  g.p.gold -= HIVE_COST.gold;
  g.ledger('out', 'homestead', HIVE_COST.gold);
  for (const m of HIVE_COST.mats) takeForBuild(g, m.id, m.qty);
  h.hive = { at: nowMs, combs: 0 };
  const c = croftOf(g);
  if (c) {
    g.addFx('levelup', c.bx + HIVE_SPOT.x + 0.5, c.by + HIVE_SPOT.y + 0.5);
    g.float(c.bx + HIVE_SPOT.x + 0.5, c.by + HIVE_SPOT.y - 0.6, 'Beehive!', '#ffcf6a', true);
  }
  g.system(`You set a straw skep on a stand beside the garden at ${CROFT_NAME}, a few dawnpetals in its mouth. By evening a swarm has moved in.`, '#e8d8a8');
  g.toast('Beehive set up!', '#ffcf6a');
  g.emit('sfx', 'levelup');
  g.emit('gold');
  g.emit('inv');
  g.emit('homestead');
  g.checkGoals();
  return true;
}

/** Take the combs into the bags (Cultivation xp each; some come with beeswax). Returns combs taken. */
export function takeHoney(g: Game, nowMs = g.wallClock()): number {
  const h = mine(g).homestead;
  if (!h?.hive) return 0;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), 0);
  settleHive(h, nowMs);
  const hv = h.hive;
  if (!hv.combs) return (g.toast('The bees are still at work.', '#cccccc'), 0);
  const wasFull = hv.combs >= HIVE_CAP;
  const left = addMat(g.p.inv, 'honeycomb', hv.combs);
  const n = hv.combs - left;
  if (n <= 0) return (g.toast('Your bags are full!', '#ff7070'), 0);
  let wax = 0;
  for (let k = 0; k < n; k++) if (g.r.chance(HIVE_WAX)) wax++;
  if (wax) wax -= addMat(g.p.inv, 'beeswax', wax);
  hv.combs = left;
  // a full hive restarts its clock now (the bees rested); otherwise the comb in progress keeps its time
  if (wasFull) hv.at = nowMs;
  h.honey = (h.honey ?? 0) + n;
  g.p.stats.gathered += n;
  g.addXp('cultivation', n * HIVE_XP);
  const c = croftOf(g);
  if (c) g.float(c.bx + HIVE_SPOT.x + 0.5, c.by + HIVE_SPOT.y - 0.4, `+${n} honeycomb${wax ? ` +${wax} wax` : ''}`, MAT.honeycomb.color);
  g.act('harvest', 'honeycomb', n);
  g.emit('sfx', 'gather', 'herbalism');
  g.emit('inv');
  g.emit('homestead');
  g.checkGoals();
  return n;
}

// ------------------------------------------------------------------ Homestead 4: the hen coop

/** Real seconds the hens take per egg with this many beds sown (Homestead 5: faster with the hen run). */
export const coopSecs = (beds: number, run = false): number => COOP_SECS / (1 + COOP_PECK * beds) / (run ? HENRUN_RATE : 1);
/** Eggs the straw holds (more with the hen run). */
export const coopCap = (h: HomesteadSave): number => (h.up?.includes('henrun') ? HENRUN_CAP : COOP_CAP);

/**
 * Move the eggs laid by real time `nowMs` into the straw (pure on the save). The hens stop while it is full.
 * Homestead 5: every FEATHER_EGGS eggs laid leave a feather in the straw too (up to FEATHER_CAP).
 */
export function settleCoop(h: HomesteadSave, nowMs: number) {
  const co = h.coop;
  if (!co) return;
  const cap = coopCap(h);
  if (nowMs < co.at || co.eggs >= cap) return void (co.at = nowMs);
  const per = coopSecs(sownBeds(h), !!h.up?.includes('henrun')) * 1000;
  const k = Math.min(cap - co.eggs, Math.floor((nowMs - co.at) / per));
  if (k <= 0) return;
  co.eggs += k;
  co.at = co.eggs >= cap ? nowMs : co.at + k * per;
  const laid = (co.odd ?? 0) + k;
  const f = Math.floor(laid / FEATHER_EGGS);
  if (laid % FEATHER_EGGS) co.odd = laid % FEATHER_EGGS;
  else delete co.odd;
  if (f > 0) co.feathers = Math.min(FEATHER_CAP, (co.feathers ?? 0) + f);
}

export interface CoopView {
  eggs: number;
  cap: number;
  /** Homestead 5: feathers waiting in the straw. */
  feathers: number;
  /** Seconds to the next egg (0 when full), and per egg now. */
  nextIn: number;
  secs: number;
  beds: number;
  /** Homestead 5: the hen run is built. */
  run: boolean;
}

export function coopView(g: Game, nowMs = g.wallClock()): CoopView | null {
  const h = mine(g).homestead;
  if (!h?.coop) return null;
  settleCoop(h, nowMs);
  const run = !!h.up?.includes('henrun');
  const secs = coopSecs(sownBeds(h), run);
  const cap = coopCap(h);
  const full = h.coop.eggs >= cap;
  return { eggs: h.coop.eggs, cap, feathers: h.coop.feathers ?? 0, secs, beds: sownBeds(h), run, nextIn: full ? 0 : Math.max(0, secs - (nowMs - h.coop.at) / 1000) };
}

/** Why the coop can't be built now ('' when it can). */
export function coopBlock(g: Game): string {
  const h = mine(g).homestead;
  if (!h) return 'Claim the croft first.';
  if (h.coop) return 'The coop is built.';
  if (g.level('cultivation') < COOP_LEVEL) return `Needs Cultivation ${COOP_LEVEL}.`;
  if (g.p.gold < COOP_COST.gold) return `Needs ${COOP_COST.gold} gold.`;
  const short = COOP_COST.mats.find((m) => haveForBuild(g, m.id) < m.qty);
  if (short) return `Needs ${short.qty} ${MAT[short.id].name}.`;
  return '';
}

/** Build the coop in the yard's corner (gold and materials spent: sinks); the hearthroot tempts a few hens in. */
export function buildCoop(g: Game, nowMs = g.wallClock()): boolean {
  const h = mine(g).homestead;
  if (!h) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  const why = coopBlock(g);
  if (why) return (g.toast(why, '#ff8080'), false);
  g.p.gold -= COOP_COST.gold;
  g.ledger('out', 'homestead', COOP_COST.gold);
  for (const m of COOP_COST.mats) takeForBuild(g, m.id, m.qty);
  h.coop = { at: nowMs, eggs: 0 };
  const c = croftOf(g);
  if (c) {
    g.addFx('levelup', c.bx + COOP_SPOT.x + 0.5, c.by + COOP_SPOT.y + 0.5);
    g.float(c.bx + COOP_SPOT.x + 0.5, c.by + COOP_SPOT.y - 0.6, 'Hen coop!', '#f0e2c4', true);
  }
  g.system(`You knock a little coop together in the corner of the yard at ${CROFT_NAME} and scatter chopped hearthroot in front of it. Three speckled hens wander in from the meadow and stay.`, '#e8d8a8');
  g.toast('Hen coop built!', '#f0e2c4');
  g.emit('sfx', 'levelup');
  g.emit('gold');
  g.emit('inv');
  g.emit('homestead');
  g.checkGoals();
  return true;
}

/** Collect the eggs into the bags (Cultivation xp each). Returns eggs collected. */
export function collectEggs(g: Game, nowMs = g.wallClock()): number {
  const h = mine(g).homestead;
  if (!h?.coop) return 0;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), 0);
  settleCoop(h, nowMs);
  const co = h.coop;
  if (!co.eggs && !co.feathers) return (g.toast('Nothing in the straw yet.', '#cccccc'), 0);
  const wasFull = co.eggs >= coopCap(h);
  const left = addMat(g.p.inv, 'croft_egg', co.eggs);
  const n = co.eggs - left;
  // Homestead 5: the feathers in the straw come too
  const fl = co.feathers ? addMat(g.p.inv, 'hen_feather', co.feathers) : 0;
  const nf = (co.feathers ?? 0) - fl;
  if (n <= 0 && nf <= 0) return (g.toast('Your bags are full!', '#ff7070'), 0);
  co.eggs = left;
  if (fl > 0) co.feathers = fl;
  else delete co.feathers;
  // a full coop restarts its clock now; otherwise the egg on the way keeps its time
  if (wasFull && n > 0) co.at = nowMs;
  h.eggs = (h.eggs ?? 0) + n;
  g.p.stats.gathered += n + nf;
  if (n > 0) g.addXp('cultivation', n * COOP_XP);
  const c = croftOf(g);
  if (c) g.float(c.bx + COOP_SPOT.x + 0.5, c.by + COOP_SPOT.y - 0.4, `${n ? `+${n} egg${n === 1 ? '' : 's'}` : ''}${n && nf ? ' ' : ''}${nf ? `+${nf} feather${nf === 1 ? '' : 's'}` : ''}`, MAT.croft_egg.color);
  if (n > 0) g.act('harvest', 'croft_egg', n);
  noteGot(g, 'hen_feather', nf);
  g.emit('sfx', 'gather', 'herbalism');
  g.emit('inv');
  g.emit('homestead');
  g.checkGoals();
  return n;
}

// ------------------------------------------------------------------ Homestead 5: croft upgrades

/** Is this upgrade built at the croft? */
export const hasUpgrade = (h: HomesteadSave | undefined, id: UpgradeId): boolean => !!h?.up?.includes(id);

/** Why an upgrade can't be built now ('' when it can). */
export function upgradeBlock(g: Game, id: UpgradeId): string {
  const h = mine(g).homestead;
  const u = UPGRADE[id];
  if (!h) return 'Claim the croft first.';
  if (!u) return 'Unknown.';
  if (hasUpgrade(h, id)) return 'Built.';
  if (u.needs === 'coop' && !h.coop) return 'Build the hen coop first.';
  if (g.level('cultivation') < u.level) return `Needs Cultivation ${u.level}.`;
  if (g.p.gold < u.gold) return `Needs ${u.gold} gold.`;
  const short = u.mats.find((m) => haveForBuild(g, m.id) < m.qty);
  if (short) return `Needs ${short.qty} ${MAT[short.id].name}.`;
  return '';
}

/** Build an upgrade in place (gold and materials spent: sinks). The coop settles at the old pace first. */
export function buildUpgrade(g: Game, id: UpgradeId, nowMs = g.wallClock()): boolean {
  const h = mine(g).homestead;
  const u = UPGRADE[id];
  if (!h || !u) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  const why = upgradeBlock(g, id);
  if (why) return (g.toast(why, '#ff8080'), false);
  if (id === 'henrun') settleCoop(h, nowMs);
  g.p.gold -= u.gold;
  g.ledger('out', 'homestead', u.gold);
  for (const m of u.mats) takeForBuild(g, m.id, m.qty);
  h.up = UPGRADES.map((x) => x.id).filter((x) => x === id || h.up?.includes(x));
  const c = croftOf(g);
  if (c) {
    g.addFx('levelup', c.bx + u.spot.x + 0.5, c.by + u.spot.y + 0.5);
    g.float(c.bx + u.spot.x + 0.5, c.by + u.spot.y - 0.6, `${u.name}!`, '#ffcf6a', true);
  }
  g.system(`You build the ${u.name} at ${CROFT_NAME}. ${u.does}`, '#e8d8a8');
  g.toast(`${u.name} built!`, '#ffcf6a');
  g.emit('sfx', 'levelup');
  g.emit('gold');
  g.emit('inv');
  g.emit('homestead');
  g.checkGoals();
  return true;
}

// ------------------------------------------------------------------ Homestead 5: decorations and charm

/** The decorations standing at the croft, by spot (null: bare). */
export function decorSpots(h: HomesteadSave | undefined): (DecorDef | null)[] {
  return DECOR_PADS.map((_, i) => {
    const id = h?.decor?.[i];
    return id ? DECOR[id] ?? null : null;
  });
}
/** Each kind of decoration standing, once. */
export function placedDecor(h: HomesteadSave | undefined): DecorDef[] {
  const out: DecorDef[] = [];
  for (const id of h?.decor ?? []) if (id && DECOR[id] && !out.includes(DECOR[id])) out.push(DECOR[id]);
  return out;
}
/** The croft's charm: each kind of decoration standing counts once. */
export function croftCharm(h: HomesteadSave | undefined): number {
  let n = 0;
  for (const d of placedDecor(h)) n += d.charm;
  return n;
}
/** How much more often friends call (1 with no charm). */
export const charmVisitMul = (h: HomesteadSave | undefined): number => 1 + CHARM_VISIT * croftCharm(h);

/** Yard tiles (from the fence's corner) visitors keep off: the decorations' spots and the upgrades. */
const OFF_LIMITS = new Set([...DECOR_PADS.map((p) => p.x * 100 + p.y), ...UPGRADES.map((u) => u.spot.x * 100 + u.spot.y)]);
const offLimits = (rx: number, ry: number): boolean => OFF_LIMITS.has(rx * 100 + ry);

/** Why a decoration can't be set up on a spot now ('' when it can). */
export function decorBlock(g: Game, id: string, pad: number): string {
  const h = mine(g).homestead;
  const d = DECOR[id];
  if (!h) return 'Claim the croft first.';
  if (!d || pad < 0 || pad >= DECOR_PADS.length) return 'Unknown.';
  if (h.decor?.[pad] === id) return 'It stands there already.';
  if (g.p.gold < d.gold) return `Needs ${d.gold} gold.`;
  const short = d.mats.find((m) => haveForBuild(g, m.id) < m.qty);
  if (short) return `Needs ${short.qty} ${MAT[short.id].name}.`;
  return '';
}

/**
 * Build a decoration on a spot (gold and goods spent: sinks). A decoration already standing there is broken up for
 * kindling (nothing comes back).
 */
export function placeDecor(g: Game, id: string, pad: number): boolean {
  const h = mine(g).homestead;
  const d = DECOR[id];
  if (!h || !d) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  const why = decorBlock(g, id, pad);
  if (why) return (g.toast(why, '#ff8080'), false);
  g.p.gold -= d.gold;
  g.ledger('out', 'homestead', d.gold);
  for (const m of d.mats) takeForBuild(g, m.id, m.qty);
  const list = (h.decor ??= []);
  while (list.length < DECOR_PADS.length) list.push(null);
  list[pad] = id;
  const c = croftOf(g);
  const sp = DECOR_PADS[pad];
  if (c) {
    g.addFx('levelup', c.bx + sp.x + 0.5, c.by + sp.y + 0.5);
    g.float(c.bx + sp.x + 0.5, c.by + sp.y - 0.6, `${d.name}!`, '#ffcf6a', true);
  }
  g.system(fill(DECOR_PLACED, { d: d.name, where: sp.name }), '#e8d8a8');
  g.emit('sfx', 'levelup');
  g.emit('gold');
  g.emit('inv');
  g.emit('homestead');
  g.checkGoals();
  return true;
}

/** Swap what stands on two spots (free: carried across the yard). */
export function moveDecor(g: Game, from: number, to: number): boolean {
  const h = mine(g).homestead;
  if (!h?.decor || from === to || from < 0 || to < 0 || from >= DECOR_PADS.length || to >= DECOR_PADS.length || !h.decor[from]) return false;
  if (!nearCroft(g)) return (g.toast(`Walk out to ${CROFT_NAME} first.`, '#ff8080'), false);
  while (h.decor.length < DECOR_PADS.length) h.decor.push(null);
  [h.decor[from], h.decor[to]] = [h.decor[to], h.decor[from]];
  g.emit('homestead');
  return true;
}

/**
 * Live: now and then someone passing the croft's gate (on the lane, at the stall, on a grower's round) stops to look the
 * decorations over and says so: a real passer-by, a decoration really standing. Counted on the save. One scan of the
 * agents every ADMIRE_GAP realm seconds (cheap).
 */
function admireTick(g: Game, c: CroftSite) {
  const h = mine(g).homestead;
  if (!h?.decor) return;
  const rt = homeRuntime(g);
  if (g.now < rt.admireAt) return;
  rt.admireAt = g.now + rt.r.range(ADMIRE_GAP[0], ADMIRE_GAP[1]);
  const dec = placedDecor(h);
  if (!dec.length) return;
  const gx = c.gx + 0.5;
  const gy = c.gy + 1;
  const R2 = ADMIRE_REACH * ADMIRE_REACH;
  let pick: AgentState | null = null;
  let seen = 0;
  // reservoir pick: one passer-by among those near the gate, no array built
  for (const a of g.s.agents) {
    if (!a.online || a.hp <= 0 || a.task.kind === 'fight' || a.task.kind === 'rift' || a.task.ref === HOME_REF) continue;
    const dx = a.x - gx;
    const dy = a.y - gy;
    if (dx * dx + dy * dy > R2) continue;
    if (rt.r.next() * ++seen < 1) pick = a;
  }
  if (!pick || !rt.r.chance(0.5)) return;
  const d = dec[Math.floor(rt.r.next() * dec.length)];
  h.admired = (h.admired ?? 0) + 1;
  say(g, rt, pick, fill(rt.r.pick(d.lines), { p: g.p.name, d: d.name }));
  g.emit('homestead');
}

/** Offline: passers-by keep stopping to admire the decorations (counted only; told once on return). */
function admireCoarse(g: Game, step: number) {
  const h = mine(g).homestead;
  if (!h?.decor || !placedDecor(h).length) return;
  const rt = homeRuntime(g);
  rt.admireCoarse += step;
  if (rt.admireCoarse < ADMIRE_COARSE_EVERY) return;
  const n = Math.floor(rt.admireCoarse / ADMIRE_COARSE_EVERY);
  rt.admireCoarse -= n * ADMIRE_COARSE_EVERY;
  h.admired = (h.admired ?? 0) + n;
  rt.awayAdmired = (rt.awayAdmired ?? 0) + n;
}
