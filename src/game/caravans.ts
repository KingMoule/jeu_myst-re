import type { GameWorld } from './worldlike';
import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { AMBUSH_COLOR, AXLE_COLOR, CARAVAN_COLOR, CARAVAN_LINES, CARAVAN_NAME, CARAVAN_ROUTE, CARAVAN_SAID, plural } from '../data/caravans';
import { BASES, MAT, type Item, type Rarity } from '../data/items';
import { ZONES, monsterStats, type MonsterDef } from '../data/monsters';
import { OUTPOST_ID, OUTPOST_NAME, OUTPOST_SHORT, SCORCH_ID, SCORCH_NAME, SCORCH_SHORT } from '../data/outpost';
import { factorConsign, factorGlut, factorRestock, factorShortage } from './factor';
import { MARKET_TAX, avgPrice, bestAsk, placeOrder, type Settlement } from './market';
import { makeItem, rollRarity, tierForIlvl } from './loot';
import { free } from './hunters';
import { outpostFound, outpostFoundByAny, outpostRoute, roadRoute } from './outpost';
import { postAftermath } from './aftermath';
import { SOLO_REF, actorOf, charOf, everyBelow, isPlayerRef, refOf, type Actor } from './actor';
import { setAside } from './aside';
import { countFor, mailboxOf, tellFor } from './mail';
import type { Game, Monster, Ref } from './game';
import type { AgentState } from './state';
// TODO(R1.4/R1.10): the road net and routes read solo World arrays (tiles, zone, reach); caravans move to the route graph
import { MAP_W, T, type World, soloMap } from './world';
import type { WorldLike } from './worldlike';

/**
 * Trade caravans: on a realm schedule (one per slot of world time, jittered like the world bosses) an ox-drawn wagon
 * musters at the town gate, buys a little cargo off the Trading Post, then rolls out along a road to the far end of a
 * wild zone and back. Monsters of the zones it crosses are drawn to it and a couple of raider packs fall on it on the
 * way. Whoever walks beside it when it rolls back through the gate shares the guards' pay (gold scaled to the zone,
 * plus a few goods of that zone). If its health runs out it is plundered: crates of goods spill on the road.
 *
 * Runtime only: nothing is saved (a save made mid-trip simply has no caravan; the schedule cursor restarts from the
 * current slot). Gold: guards' pay is a faucet (ledger `caravan`), the cargo bought at the gate pays sellers new gold
 * (ledger `caravan trade`) and the goods leave the realm with the wagon.
 *
 * Caravans 2:
 * - The Mirefen's turn of the rotation runs the outpost's road to Sallowmere Stockade instead of the fen's far end
 *   (when the world has one). The town cargo it bought at the gate goes up on the factor's book there (the town's
 *   book: one order book) as the caravan's sell orders, and the fen goods it loads go up on the Trading Post's book
 *   when it rolls home. Whoever buys them pays the caravan: that money leaves the realm (ledger out `caravan goods`).
 * - Ambushes are telegraphed: the oxen balk a few tiles short, the brush stirs where the pack will rise (ground marks)
 *   and it rises a few seconds later. Never on safe ground, nor close to the stockade or the croft.
 * - Hard pressed on the way out (under TURN_AT health with raiders on it) the drovers turn for home: half pay, no goods.
 * - The player's part counts fairly: time walked beside the rolling wagon plus their share of the damage dealt to its
 *   raiders (playerShare). A safe arrival pays them by that share (nothing below MIN_SHARE), wherever they stand, and
 *   may add a rare piece of gear; guards beside it are paid as before.
 * - Offline, each missed muster (and a trip under way) resolves coarsely: arrived (guards paid, stockade goods on the
 *   book) or plundered, by how many fit adventurers would have answered.
 *
 * Caravans 4 (docs/design/outpost2.md):
 * - The Ashen Reach's turn of the rotation runs the road to Scorchwell Redoubt (once the player has found it). At the
 *   gate the wagon buys the road good the factor is shortest of (his `m` furthest above base, factor.ts) and puts it
 *   on his shelves: each unit pulls that `m` a step back toward base. It loads the Reach goods he holds too many of
 *   (`m` well under base, pulled back up as they go) and lists them on the Trading Post's book for him (owner
 *   SCORCH_CV_REF): buyers' gold rides back to his purse (factorProceeds; no new gold), unsold crates go back on his
 *   shelves. Before the player has found the redoubt the Reach's turn runs its old far trip, and the factor's own
 *   convoy (scorchQuiet) restocks him quietly at the muster: the sim keeps his board alive either way.
 * - Cracked Axle (escort event, Scorchwell runs, AXLE_CHANCE once a trip): on the way out the wagon stops, a ring of
 *   stirring brush is telegraphed round it and two waves come within AXLE_TIME; the existing fair share pays for it.
 * - Offline, a missed Scorchwell turn restocks and consigns coarsely, like a stockade trip.
 *
 * S3.4c (docs/design/server-s3.md "Build plan S3.4c"): one wagon for every player. Shares, pay and lines are each player's, by
 * ref; a wagon a player pays for is theirs (`Sponsorship.by`), its crates on the book too (`sponsorOwner`). What comes for a
 * player who has left the game waits in the realm's mail (mail.ts) until they join.
 */

/** One caravan per slot of world time; the muster is jittered inside the slot. */
export const CV_SLOT = 1800;
export const CV_JITTER = 420;
/** Seconds the wagon waits at the gate for guards before rolling out. */
export const CV_MUSTER = 40;
/** Seconds it trades at the far end of the road before turning back. */
export const CV_TRADE = 10;
/** Tiles per second. */
export const CV_SPEED = 1.3;
/** Agent task ref marking "guarding the caravan" (task kind stays 'fight'). */
export const CARAVAN_REF = 'caravan';
/** Tiles from the wagon within which a guard counts as escorting at the arrival. */
export const ESCORT_RANGE = 9;
const MAX_ESCORTS = 5;
/** Path fractions (out leg) where a raider pack waits, and the return leg's one. */
const AMBUSH_OUT = [0.45, 0.85];
const AMBUSH_BACK = [0.5];
/** Seconds between the drovers' cudgel blows, and how long leftover raiders linger after the trip. */
const DROVER_EVERY = 1.6;
const LINGER = 40;

const JOIN: Record<string, number> = { hunter: 0.7, grinder: 0.55, casual: 0.55, merchant: 0.35, gatherer: 0.25, crafter: 0.2 };

/** Caravans 2: the stockade road's ambush points (out, back): short of the stockade, past the town. */
const STOCK_OUT = [0.42, 0.72];
const STOCK_BACK = [0.55];
/** Route tiles short of an ambush point at which it is telegraphed, and seconds before the pack rises. */
export const TELE_LEAD = 4;
export const TELE_TIME = 3.5;
/** On the way out, under this share of its health with raiders on it, the drovers turn for home. */
export const TURN_AT = 0.3;
/** The player's share of a trip below which a safe arrival pays them nothing. */
export const MIN_SHARE = 0.15;
/** How near the wagon (tiles) a player is told: the brush or the axle, a pack on it, it turning back, its crates (and that they spill). */
export const HEAR = { brush: 20, raiders: 14, turn: 16, crates: 16 };
/** Caravans 4: owner ref of the Scorchwell factor's consigned goods on the town book (Game.credit/giveMat route it). */
export const SCORCH_CV_REF = 'scorchcv';
/** Caravans 4: odds of a Cracked Axle on a Scorchwell run, where on the way out, how long the mend takes (s), when the
 * second wave comes (s after the crack), and the ring's radius (tiles). */
export const AXLE_CHANCE = 0.35;
const AXLE_AT = 0.58;
export const AXLE_TIME = 20;
const AXLE_WAVE2 = 10;
const AXLE_RING = 4;
/** Ambushes keep this far (tiles) from the stockade's centre and from Thistledown Croft's fence. */
const KEEP_OUTPOST = 12;
const KEEP_CROFT = 6;

export type CaravanPhase = 'muster' | 'out' | 'trade' | 'back';

/** A telegraphed ambush: the brush stirs at `spots` from `from`, and the pack rises there at `at`. */
export interface Telegraph {
  from: number;
  at: number;
  spots: [number, number][];
  def: MonsterDef;
  level: number;
  zone: number;
  /** Caravans 4: a Cracked Axle wave (does not count as one of the road's ambushes). */
  axle?: boolean;
}

export interface Caravan {
  slot: number;
  zone: number;
  level: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  phase: CaravanPhase;
  /** Road tiles from the gate to the far point (the way back walks it in reverse). */
  route: [number, number][];
  /** Index of the next route tile on the current leg. */
  i: number;
  /** World time the current phase ends (muster / trade). */
  until: number;
  face: number;
  /** Goods it carries home (destination zone materials). */
  goods: string[];
  raiders: Monster[];
  ambushes: number[];
  sprung: number;
  droverAt: number;
  lastHit: number;
  /** Escorts' last raider seen (for the chat). */
  mob: string;
  /** Caravans 2: 'stockade' runs the outpost road to Sallowmere Stockade and back; 'far' a zone's far end; Caravans 4:
   * 'scorchwell' the road to Scorchwell Redoubt. */
  dest: 'far' | 'stockade' | 'scorchwell';
  /** Town goods bought at the gate (a stockade trip unloads them at the factor), and the fen load it brings home. */
  cargo: { mat: string; qty: number } | null;
  load: { mat: string; qty: number }[];
  /** Turned back for town on the way out. */
  turned: boolean;
  /** The ambush the brush is telegraphing, if any (the wagon halts meanwhile). */
  tele: Telegraph | null;
  /** Seconds on the road, each player's seconds beside it, and damage dealt to its fallen raiders (each player's, by ref; all). */
  rolled: number;
  pNear: Record<Ref, number>;
  pDmg: Record<Ref, number>;
  raidDmg: number;
  /** Caravans 3: a trip the player called and paid for, carrying the cargo they chose (null on the realm's own trips). */
  sponsor?: Sponsorship | null;
  /** Caravans 4: a Cracked Axle waiting at route index `at` (out leg); `until` > 0 once cracked (mended then); waves sent. */
  axle?: { at: number; until: number; wave: number } | null;
}

/** Caravans 3: what the player put into a caravan they sponsored. */
export interface Sponsorship {
  mat: string;
  qty: number;
  /** The drovers' fee (gone for good) and what the cargo cost at the gate (paid to its sellers). */
  fee: number;
  cost: number;
  /** The price it goes up at on the factor's book. */
  price: number;
  /** S3.4c: who paid for it, by ref (missing: the solo player). */
  by?: Ref;
}

interface CaravanRuntime {
  done: number;
  cv: Caravan | null;
  tick: number;
  stragglers: { m: Monster; until: number }[];
  /** Live trips that arrived / were plundered since load (tests and curiosity); Caravans 2: unloads at the stockade, turns. */
  arrived: number;
  plundered: number;
  unloaded: number;
  turned: number;
  /** Caravans 2: trips resolved by the offline catch-up (arrived, plundered). */
  coarse: { arrived: number; plundered: number };
  /** Caravans 3: world time of the player's last sponsorship (runtime: a reload lifts the wait). */
  sponsorAt: number;
  /** Caravans 4: live unloads at Scorchwell, the factor's quiet convoys, Cracked Axles. */
  scorch: number;
  quiet: number;
  axles: number;
}

const RUNTIME = new WeakMap<Game, CaravanRuntime>();

export function caravanRuntime(g: Game): CaravanRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { done: Math.floor(g.now / CV_SLOT) - 1, cv: null, tick: 0, stragglers: [], arrived: 0, plundered: 0, unloaded: 0, turned: 0, coarse: { arrived: 0, plundered: 0 }, sponsorAt: -1e9, scorch: 0, quiet: 0, axles: 0 };
    // a slot whose muster is already well past is not replayed after a load
    if (g.now > slotStart(g.s.seed, rt.done + 1) + CV_MUSTER) rt.done++;
    RUNTIME.set(g, rt);
    for (const a of g.s.agents) if (a.task.ref === CARAVAN_REF) a.task = { kind: 'idle', until: 0 };
    // a sponsored wagon still on the road when the game closed is not replayed: its cargo comes home (fee kept)
    const sc = g.s.sponsorCargo;
    if (sc !== undefined) {
      delete g.s.sponsorCargo;
      const by = isPlayerRef(sc?.by) ? sc!.by : undefined;
      if (sc && typeof sc === 'object' && Number.isFinite(sc.qty) && sc.qty >= 1) {
        const qty = Math.floor(sc.qty);
        if (Object.hasOwn(MAT, sc.mat)) sponsorReturned(g, { mat: sc.mat, qty }, by, true);
        else if (typeof sc.mat === 'string') cargoAside(g, sc.mat, qty, by);
      }
    }
  }
  return rt;
}

/** Cargo that came home in a good this build does not know (a save from a newer one): it waits with its sender (aside.ts), or with the realm until they are back (mail.ts `collectAway`). */
function cargoAside(g: Game, mat: string, qty: number, by?: Ref) {
  const pa = actorOf(g, by ?? SOLO_REF);
  if (pa) g.withActor(pa, () => (setAside(g.p, [{ kind: 'mat', id: mat, qty }]), g.tellAside()));
  else if (by) g.giveMat(by, mat, qty);
}

const slotRng = (seed: number, slot: number) => new RNG((seed ^ Math.imul(slot + 7, 0x85ebca6b) ^ 0xca7a) >>> 0);

/** World time at which the caravan of a slot musters at the gate (deterministic for a world seed). */
export function slotStart(seed: number, slot: number): number {
  return slot * CV_SLOT + Math.floor(slotRng(seed, slot).range(60, CV_JITTER));
}

export const slotZone = (slot: number) => CARAVAN_ROUTE[((slot % CARAVAN_ROUTE.length) + CARAVAN_ROUTE.length) % CARAVAN_ROUTE.length];

/** The live caravan, if any. */
export function activeCaravan(g: Game): Caravan | null {
  return RUNTIME.get(g)?.cv ?? null;
}

/** The next caravan's muster time and destination (for the UI). */
export function nextCaravan(g: Game): { zone: number; at: number; stockade: boolean; scorch: boolean } {
  const rt = caravanRuntime(g);
  let slot = Math.max(rt.done + 1, Math.floor(g.now / CV_SLOT));
  while (slotStart(g.s.seed, slot) + CV_MUSTER < g.now) slot++;
  return { zone: slotZone(slot), at: slotStart(g.s.seed, slot), stockade: toStockade(g.world, slot), scorch: toScorch(g, slot) };
}

/** Caravans 2: the Mirefen's turn of the rotation runs the road to Sallowmere Stockade (when the world has one). */
export const toStockade = (w: GameWorld, slot: number): boolean => slotZone(slot) === 2 && !!stockadeRoute(w);

/** Caravans 4: the Ashen Reach's turn runs the road to Scorchwell Redoubt, once the player has found it. */
// (S3.3 P4: the realm's wagons take the road once any player has found Scorchwell; solo, the player)
export const toScorch = (g: Game, slot: number): boolean => slotZone(slot) === 3 && !!scorchRoute(g.world) && outpostFoundByAny(g, SCORCH_ID);
/** Caravans 4: a Reach turn the player has not opened yet (the redoubt unfound): the factor's own convoy restocks him. */
const quietScorch = (g: Game, slot: number): boolean => slotZone(slot) === 3 && !!scorchRoute(g.world) && !outpostFoundByAny(g, SCORCH_ID);

/** Where a caravan is bound, for the chat and its tag. */
export const caravanDest = (cv: Caravan): string => (cv.dest === 'stockade' ? OUTPOST_NAME : cv.dest === 'scorchwell' ? SCORCH_NAME : ZONES[cv.zone].name);

// ------------------------------------------------------------------ roads

interface RoadNet {
  /** Road distance from the gate per tile index (-1: not a road reached from town). */
  d: Int32Array;
  from: Int32Array;
}
const ROADS = new WeakMap<World, RoadNet>();

const isRoad = (w: WorldLike, x: number, y: number) => {
  const t = w.tile(x, y);
  return (t === T.ROAD || t === T.BRIDGE) && w.walkable(x, y);
};

/** Breadth-first walk of the road network from the town's gates (cached per world). */
function roadNet(w: World): RoadNet {
  let n = ROADS.get(w);
  if (n) return n;
  const N = w.tiles.length;
  const d = new Int32Array(N).fill(-1);
  const from = new Int32Array(N).fill(-1);
  const q: number[] = [];
  const W = MAP_W;
  for (let i = 0; i < N; i++) {
    const x = i % W;
    const y = (i / W) | 0;
    if (!isRoad(w, x, y)) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => w.inBounds(x + dx, y + dy) && w.zoneAt(x + dx, y + dy) === 0 && w.walkable(x + dx, y + dy))) {
      d[i] = 0;
      q.push(i);
    }
  }
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    const x = i % W;
    const y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!w.inBounds(nx, ny) || !isRoad(w, nx, ny)) continue;
      const j = w.idx(nx, ny);
      if (d[j] >= 0) continue;
      d[j] = d[i] + 1;
      from[j] = i;
      q.push(j);
    }
  }
  n = { d, from };
  ROADS.set(w, n);
  return n;
}

/** The road from the gate to a far point of `zone` (null when no road reaches it). */
export function caravanRoute(gw: GameWorld, zone: number, r: RNG): [number, number][] | null {
  const w = soloMap(gw);
  if (!w) return null;
  const net = roadNet(w);
  let max = 0;
  const cands: number[] = [];
  for (let i = 0; i < net.d.length; i++) if (net.d[i] > 0 && w.zone[i] === zone && w.reach[i]) (cands.push(i), (max = Math.max(max, net.d[i])));
  const far = cands.filter((i) => net.d[i] >= max * 0.85);
  if (!far.length) return null;
  let i = r.pick(far);
  const path: [number, number][] = [];
  const W = MAP_W;
  while (i >= 0) {
    path.push([i % W, (i / W) | 0]);
    i = net.from[i];
  }
  return path.reverse();
}

const STOCK_ROUTES = new WeakMap<GameWorld, [number, number][] | null>();
/**
 * Caravans 2: the outpost's road (outpost.ts, road-preferring) from the town's edge to the stockade's gate: it starts
 * on the last tile inside the walls, like the other trips at the gate, and stops in the gateway (the wagon unloads
 * there for the factor). Null without an outpost. Cached per world.
 */
export function stockadeRoute(w: GameWorld): [number, number][] | null {
  if (STOCK_ROUTES.has(w)) return STOCK_ROUTES.get(w)!;
  const r = outpostRoute(w);
  let out: [number, number][] | null = null;
  if (r && r.path.length) {
    const all: [number, number][] = [r.from, ...r.path];
    let s = 0;
    for (let k = 0; k < all.length; k++) if (w.zoneAt(all[k][0], all[k][1]) === 0) s = k;
    let e = all.length - 1;
    for (let k = s; k < all.length; k++)
      if (w.inOutpost(all[k][0] + 0.5, all[k][1] + 0.5)) {
        e = k;
        break;
      }
    out = e - s >= 12 ? all.slice(s, e + 1) : null;
  }
  STOCK_ROUTES.set(w, out);
  return out;
}

const SCORCH_ROUTES = new WeakMap<GameWorld, [number, number][] | null>();
/**
 * Caravans 4: the road (road-preferring, like the stockade's) from the town's edge to Scorchwell Redoubt's gateway:
 * from the last tile inside the walls to the first inside the redoubt. Null without the redoubt. Cached per world.
 */
export function scorchRoute(w: GameWorld): [number, number][] | null {
  if (SCORCH_ROUTES.has(w)) return SCORCH_ROUTES.get(w)!;
  const o = (w.outposts ?? []).find((c) => c.id === SCORCH_ID);
  const r = o ? roadRoute(w, w.idx(o.fx, o.fy + 2)) : null;
  let out: [number, number][] | null = null;
  if (o && r && r.path.length) {
    const all: [number, number][] = [r.from, ...r.path];
    let s = 0;
    for (let k = 0; k < all.length; k++) if (w.zoneAt(all[k][0], all[k][1]) === 0) s = k;
    let e = all.length - 1;
    for (let k = s; k < all.length; k++)
      if (w.outpostAt(all[k][0] + 0.5, all[k][1] + 0.5)?.id === SCORCH_ID) {
        e = k;
        break;
      }
    out = e - s >= 12 ? all.slice(s, e + 1) : null;
  }
  SCORCH_ROUTES.set(w, out);
  return out;
}

/** Wild ground an ambush may come from: not the town, the outposts or the croft, nor near them. */
function wildSpot(g: Game, x: number, y: number): boolean {
  const w = g.world;
  if (w.zoneAt(x, y) === 0 || w.safeAt(x, y)) return false;
  for (const o of w.outposts?.length ? w.outposts : w.outpost ? [w.outpost] : []) if (Math.hypot(x - (o.bx + o.w / 2), y - (o.by + o.h / 2)) < KEEP_OUTPOST) return false;
  const c = w.croft;
  return !(c && x > c.bx - KEEP_CROFT && x < c.bx + c.w + KEEP_CROFT && y > c.by - KEEP_CROFT && y < c.by + c.h + KEEP_CROFT);
}

/** The route index nearest to `f` of its length that lies on wild ground (an ambush point). */
export function ambushIndex(g: Game, route: [number, number][], f: number): number {
  const n = route.length;
  const i0 = Math.max(1, Math.min(n - 2, Math.floor(n * f)));
  for (let k = 0; k < n; k++)
    for (const i of k ? [i0 - k, i0 + k] : [i0]) if (i >= 1 && i <= n - 2 && wildSpot(g, route[i][0] + 0.5, route[i][1] + 0.5)) return i;
  return i0;
}

// ------------------------------------------------------------------ live

/** Hook from Game.worldTick. */
export function caravanTick(g: Game, dt: number) {
  const rt = caravanRuntime(g);
  if (rt.stragglers.length) {
    rt.stragglers = rt.stragglers.filter((s) => {
      if (s.m.dead) return false;
      if (g.now < s.until || isPlayerRef(s.m.target)) return true;
      s.m.dead = true; // they melt back into the wilds
      return false;
    });
  }
  const cv = rt.cv;
  if (cv) return liveCaravan(g, rt, cv, dt);
  if (everyBelow(g)) return;
  const cur = Math.floor(g.now / CV_SLOT);
  if (cur <= rt.done) return;
  const at = slotStart(g.s.seed, cur);
  if (g.now < at) return;
  rt.done = cur;
  if (g.now < at + CV_MUSTER) startCaravan(g, cur);
  if (quietScorch(g, cur)) scorchQuiet(g);
}

/** Muster a caravan for a slot at the gate. Returns it, or null if no road reaches its zone. */
export function startCaravan(g: Game, slot: number, sponsor: Sponsorship | null = null): Caravan | null {
  const rt = caravanRuntime(g);
  if (rt.cv) return null;
  const r = slotRng(g.s.seed ^ 0x51ed, slot);
  // Caravans 3: a sponsored wagon always runs the stockade road
  let zone = sponsor ? 2 : slotZone(slot);
  const stock = sponsor ? !!stockadeRoute(g.world) : toStockade(g.world, slot);
  if (sponsor && !stock) return null;
  const scorch = !sponsor && toScorch(g, slot);
  let route = stock ? stockadeRoute(g.world) : scorch ? scorchRoute(g.world) : caravanRoute(g.world, zone, r);
  if (!route || route.length < 12) (zone = 1), (route = caravanRoute(g.world, 1, r));
  if (!route || route.length < 12) return null;
  const level = zoneLevel(zone);
  const st = monsterStats(level, { hpMul: 1, dmgMul: 1 });
  const [x, y] = route[0];
  const goods = zoneGoods(g, zone);
  const dest = stock && zone === 2 ? 'stockade' : scorch && zone === 3 ? 'scorchwell' : 'far';
  const [outF, backF] = dest !== 'far' ? [STOCK_OUT, STOCK_BACK] : [AMBUSH_OUT, AMBUSH_BACK];
  const cv: Caravan = {
    slot,
    zone,
    level,
    x: x + 0.5,
    y: y + 0.5,
    hp: Math.round(st.dmg * 70),
    maxHp: Math.round(st.dmg * 70),
    phase: 'muster',
    route,
    i: 1,
    until: g.now + CV_MUSTER,
    face: 1,
    goods,
    raiders: [],
    ambushes: [...outF.map((f) => ambushIndex(g, route!, f)), ...backF.map((f) => -ambushIndex(g, route!, f))],
    sprung: 0,
    droverAt: 0,
    lastHit: -99,
    mob: 'raider',
    dest,
    cargo: null,
    load: dest === 'stockade' ? fenLoad(goods, r) : [],
    turned: false,
    tele: null,
    rolled: 0,
    pNear: {},
    pDmg: {},
    raidDmg: 0,
    sponsor,
    axle: dest === 'scorchwell' && r.chance(AXLE_CHANCE) ? { at: ambushIndex(g, route, AXLE_AT), until: 0, wave: 0 } : null,
  };
  rt.cv = cv;
  const where = caravanDest(cv);
  if (sponsor) {
    cv.cargo = { mat: sponsor.mat, qty: sponsor.qty };
    const by = sponsor.by ?? SOLO_REF;
    const ps = actorOf(g, by);
    // (said once for everyone: "your" only when nobody else is there to read it)
    const whose = ps && g.roster.length > 1 ? `${charOf(g, ps).name}'s` : 'your';
    g.say('', `A ${CARAVAN_NAME} is mustering at the gate on ${whose} coin, bound for ${where} with ${sponsor.qty} ${MAT[sponsor.mat].name}. Guards wanted! (Level ${level})`, 'event', CARAVAN_COLOR);
    g.eachPlayer(() => g.toast(CARAVAN_SAID.muster(where, refOf(g) === by), CARAVAN_COLOR));
  } else {
    g.say('', `A ${CARAVAN_NAME} is mustering at the gate, bound for ${where}. Guards wanted! (Level ${level})`, 'event', CARAVAN_COLOR);
    g.eachPlayer(() => g.toast(CARAVAN_SAID.muster(where), CARAVAN_COLOR));
    if (dest === 'scorchwell') {
      const short = factorShortage(g);
      if (short) buyCargo(g, cv, short.good, short.n);
    } else buyCargo(g, cv);
  }
  callEscorts(g, cv);
  return cv;
}

/** A caravan's level: the middle of its zone's band. */
const zoneLevel = (zone: number) => Math.round((ZONES[zone].minLevel + ZONES[zone].maxLevel) / 2);

/** What the stockade's reed-cutters and trappers send home with a wagon: two fen goods, a few of each. */
function fenLoad(goods: string[], r: RNG): { mat: string; qty: number }[] {
  const out: { mat: string; qty: number }[] = [];
  const pool = [...goods];
  for (let k = 0; k < 2 && pool.length; k++) out.push({ mat: pool.splice(r.int(0, pool.length - 1), 1)[0], qty: 4 + r.int(0, 3) });
  return out;
}

/**
 * Caravans 2: goods put up on the order book as the caravan's sell orders (the factor's book and the post's are one), at
 * their going price (never under 85% of their worth, nor over 2.5x). Bids at or over it fill at once; the rest rests
 * until it sells or expires (an unsold crate goes back to the factor's stores). Returns the units put up.
 */
export function listGoods(g: Game, mat: string, qty: number, owner: string = CARAVAN_REF, at = 0): number {
  const def = MAT[mat];
  if (!def || !(qty > 0)) return 0;
  const going = avgPrice(g.s.market, mat, g.now, 3600);
  const price = at > 0 ? at : Math.round(Math.max(def.baseValue * 0.85, Math.min(def.baseValue * 2.5, going)) * 10) / 10;
  placeOrder(g.s.market, g.settlement, g.now, owner, 'sell', mat, price, qty);
  return qty;
}

/** Game.credit hook: a buyer paid for the caravan's goods; the money goes home with the factor (a sink). */
export function caravanSale(g: Game, gold: number) {
  if (gold > 0 && Number.isFinite(gold)) g.ledger('out', 'caravan goods', gold);
}

/** Materials gathered in a zone (its gathering nodes' yields). */
function zoneGoods(g: Game, zone: number): string[] {
  const set = new Set<string>();
  for (const n of g.world.nodes) if (!n.quiet && g.world.zoneAt(n.x, n.y) === zone && MAT[n.def.yields]) set.add(n.def.yields);
  const out = [...set].sort();
  return out.length ? out : ['hide'];
}

/**
 * The wagon loads a little cargo off the Trading Post before leaving: it takes the cheapest asks of one town-side
 * material, never above 1.2x its worth. The sellers are paid new gold (ledger `caravan trade`); the goods leave.
 */
function buyCargo(g: Game, cv: Caravan, want?: string, n?: number) {
  const wants = zoneGoods(g, 1);
  const mat = want ?? wants[cv.slot % wants.length];
  const ask = bestAsk(g.s.market, mat);
  const cap = (MAT[mat]?.baseValue ?? 0) * 1.2;
  if (!ask || !(cap > 0) || ask.price > cap) return;
  const qty = n ?? 3 + cv.zone * 2;
  let refunded = 0;
  const s: Settlement = {
    credit: (o, gold, reason) => (o === CARAVAN_REF ? (refunded += gold) : g.settlement.credit(o, gold, reason)),
    giveMat: (o, m, q) => (o === CARAVAN_REF ? undefined : g.settlement.giveMat(o, m, q)),
    giveItem: (o, it) => g.settlement.giveItem(o, it),
    onTrade: (m, p, q, b, sl) => g.settlement.onTrade?.(m, p, q, b, sl),
  };
  const limit = Math.floor(cap * 10) / 10;
  const got = placeOrder(g.s.market, s, g.now, CARAVAN_REF, 'buy', mat, limit, qty, false);
  const spent = limit * qty - refunded;
  if (got > 0 && spent > 0) g.ledger('in', 'caravan trade', spent);
  if (got > 0) cv.cargo = { mat, qty: got };
}

function agentSay(g: Game, a: AgentState, lines: string[], vars: Record<string, string>, delay = 0) {
  if (g.sim.isQuiet || !a.online) return;
  let t = (g.sim.r.pick(lines), g.sim.chatter.own(lines));
  for (const k in vars) t = t.split(`{${k}}`).join(vars[k]);
  a.lastChat = g.now;
  if (delay > 0) g.sim.queueLine(a.name, t, delay);
  else g.say(a.name, t, 'world');
}

const escorts = (g: Game) => g.sim.agents.filter((a) => a.online && a.task.ref === CARAVAN_REF && a.task.kind === 'fight');

/** Can this adventurer guard the caravan? */
function fit(g: Game, a: AgentState, cv: Caravan) {
  return a.online && a.hp > 0 && g.sim.combatLevel(a) >= cv.level - 6 && free(g, a);
}

function assign(g: Game, a: AgentState) {
  a.task = { kind: 'fight', ref: CARAVAN_REF, until: g.now + 900 };
  const art = g.sim.rt.get(a.id);
  if (art) {
    art.target = null;
    art.node = null;
    art.path = [];
    art.think = 2;
  }
}

/** The muster call: fit adventurers within reach of the gate may come to guard. */
function callEscorts(g: Game, cv: Caravan) {
  const near = g.sim
    .online()
    .filter((a) => fit(g, a, cv) && dist(a.x, a.y, cv.x, cv.y) < 70)
    .sort((x, y) => dist(x.x, x.y, cv.x, cv.y) - dist(y.x, y.y, cv.x, cv.y));
  const joined: AgentState[] = [];
  for (const a of near) {
    if (joined.length >= MAX_ESCORTS - 1) break;
    if (g.sim.r.chance(JOIN[a.personality] ?? 0.3)) (assign(g, a), joined.push(a));
  }
  if (joined.length) agentSay(g, joined[0], CARAVAN_LINES.call, { zone: caravanDest(cv) }, g.sim.r.range(0.5, 2));
}

/** Hook from Sim.chooseTask: an adventurer picking a new task may join the guards while the wagon is near. */
export function caravanCall(g: Game, a: AgentState): boolean {
  const cv = RUNTIME.get(g)?.cv;
  if (!cv || cv.phase === 'back' || !fit(g, a, cv) || dist(a.x, a.y, cv.x, cv.y) > 40) return false;
  if (escorts(g).length >= MAX_ESCORTS) return false;
  if (!g.sim.r.chance((JOIN[a.personality] ?? 0.3) * 0.5)) return false;
  assign(g, a);
  return true;
}

/** Bank a fallen (or leftover) raider's damage taken: each player's and everyone's (playerShare). */
function bank(cv: Caravan, m: Monster) {
  for (const [k, v] of m.contrib) {
    cv.raidDmg += v;
    if (isPlayerRef(k)) cv.pDmg[k] = (cv.pDmg[k] ?? 0) + v;
  }
}

/**
 * The share player `ref` has in a trip, 0..1: the part of its time on the road they walked beside it, plus their part of
 * the damage dealt to its raiders (those still up included). Each player's is their own: shares are never split.
 */
export function playerShare(cv: Caravan, ref: Ref = SOLO_REF): number {
  let pd = cv.pDmg[ref] ?? 0;
  let all = cv.raidDmg;
  for (const m of cv.raiders)
    for (const [k, v] of m.contrib) {
      all += v;
      if (k === ref) pd += v;
    }
  const near = cv.rolled > 0 ? (cv.pNear[ref] ?? 0) / cv.rolled : 0;
  return Math.max(0, Math.min(1, near + (all > 0 ? pd / all : 0)));
}

/** Every player with a part in the trip, by ref: those in the game in join order, then those who left meanwhile. */
export function shareRefs(g: Game, cv: Caravan): Ref[] {
  const out = g.roster.map((a) => a.ref);
  const add = (r: Ref) => void (isPlayerRef(r) && !out.includes(r) && out.push(r));
  Object.keys(cv.pNear).forEach(add);
  Object.keys(cv.pDmg).forEach(add);
  for (const m of cv.raiders) for (const r of m.contrib.keys()) add(r);
  return out;
}

/** Is player `a` on guard: above ground, on their feet, within ESCORT_RANGE of the wagon? */
function onGuard(g: Game, a: Actor, cv: Caravan): boolean {
  const p = charOf(g, a);
  return !a.rt.delve && p.hp > 0 && dist(p.x, p.y, cv.x, cv.y) <= ESCORT_RANGE;
}

/** The players above ground less than `r` tiles from the wagon, in join order. */
function playersNear(g: Game, cv: Caravan, r: number): Actor[] {
  return g.roster.filter((a) => !a.rt.delve && dist(charOf(g, a).x, charOf(g, a).y, cv.x, cv.y) < r);
}

/** A toast to each of them. */
function toastNear(g: Game, cv: Caravan, r: number, text: string, color: string) {
  for (const a of playersNear(g, cv, r)) g.withActor(a, () => g.toast(text, color));
}

function liveCaravan(g: Game, rt: CaravanRuntime, cv: Caravan, dt: number) {
  const now = g.now;
  for (let k = cv.raiders.length - 1; k >= 0; k--) if (cv.raiders[k].dead) bank(cv, cv.raiders.splice(k, 1)[0]);
  if (cv.hp <= 0) return plunder(g, rt, cv);
  if (cv.phase !== 'muster' && dt > 0) {
    cv.rolled += dt;
    for (const a of g.roster) if (onGuard(g, a, cv)) cv.pNear[a.ref] = (cv.pNear[a.ref] ?? 0) + dt;
  }
  // move along the road
  if (cv.phase === 'muster' || cv.phase === 'trade') {
    if (now >= cv.until) {
      if (cv.phase === 'muster') {
        cv.phase = 'out';
        g.say('', `The caravan rolls out of the gate toward ${caravanDest(cv)}.`, 'event', CARAVAN_COLOR);
      } else {
        cv.phase = 'back';
        cv.i = cv.route.length - 2;
        if (cv.dest === 'stockade') g.say('', `The caravan leaves ${OUTPOST_NAME} for home, loaded with fen goods.`, 'event', CARAVAN_COLOR);
        else if (cv.dest === 'scorchwell') g.say('', `The caravan leaves ${SCORCH_NAME} for home${cv.load.length ? ', loaded with Reach goods' : ''}.`, 'event', CARAVAN_COLOR);
        else g.say('', `The caravan has traded in ${ZONES[cv.zone].name} and turns for home.`, 'event', CARAVAN_COLOR);
      }
    }
  } else {
    // the oxen won't walk into a fight: the wagon halts while raiders are on it, or while the brush ahead stirs
    const held = !!cv.tele || !!(cv.axle && cv.axle.until > 0) || cv.raiders.some((m) => !m.dead && m.target === CARAVAN_REF && dist(m.x, m.y, cv.x, cv.y) < 2.2);
    let step = held ? 0 : CV_SPEED * dt;
    while (step > 0) {
      const t = cv.route[cv.i];
      if (!t) break;
      const tx = t[0] + 0.5;
      const ty = t[1] + 0.5;
      const d = dist(cv.x, cv.y, tx, ty);
      if (Math.abs(tx - cv.x) > 0.05) cv.face = tx < cv.x ? -1 : 1;
      if (d > step) {
        cv.x += ((tx - cv.x) / d) * step;
        cv.y += ((ty - cv.y) / d) * step;
        break;
      }
      cv.x = tx;
      cv.y = ty;
      step -= d;
      cv.i += cv.phase === 'out' ? 1 : -1;
      if (cv.phase === 'out' && cv.i >= cv.route.length) {
        cv.phase = 'trade';
        cv.until = now + CV_TRADE;
        if (cv.dest === 'stockade') unload(g, rt, cv);
        else if (cv.dest === 'scorchwell') scorchUnload(g, rt, cv);
        break;
      }
      if (cv.phase === 'back' && cv.i < 0) return arrive(g, rt, cv);
    }
    // a few tiles short of the next ambush point the brush stirs (telegraphed); the pack rises a moment later
    const ax = cv.axle;
    if (cv.tele) {
      if (now >= cv.tele.at) {
        const t = cv.tele;
        cv.tele = null;
        if (!t.axle) cv.sprung++;
        ambush(g, cv, t);
      }
    } else if (ax && cv.phase === 'out') {
      // Caravans 4: the Cracked Axle: the wagon stops, two waves come for it while the drovers mend it
      if (!ax.until) {
        if (cv.i >= ax.at) crackAxle(g, cv, ax);
      } else if (now >= ax.until) mendAxle(g, cv);
      else if (ax.wave < 2 && now >= ax.until - AXLE_TIME + AXLE_WAVE2) (ax.wave++, axleWave(g, cv));
    }
    if (cv.tele || (cv.axle && cv.axle.until > 0)) {
      // (a telegraph or a mend under way: no other ambush starts meanwhile)
    } else if (cv.sprung < cv.ambushes.length) {
      const a = cv.ambushes[cv.sprung];
      if (a > 0 ? cv.phase === 'out' && cv.i >= a - TELE_LEAD : cv.phase === 'back' && cv.i <= -a + TELE_LEAD) telegraph(g, cv, Math.abs(a));
    }
    // hard pressed on the way out: the drovers turn for home
    if (cv.phase === 'out' && cv.hp < cv.maxHp * TURN_AT && cv.raiders.some((m) => !m.dead && m.target === CARAVAN_REF)) turnBack(g, rt, cv);
  }
  if (now < rt.tick) return;
  rt.tick = now + 1;
  drawIn(g, cv);
  keepEscorts(g, cv);
  drovers(g, cv);
}

/**
 * The brush stirs ahead: pick the local pack (the zone's nearest haunt to the ambush point, a little above its usual
 * strength: the far ambushes are the dangerous ones) and the tiles off the road it will rise from; the wagon halts
 * until it does. No wild ground there: no ambush.
 */
function telegraph(g: Game, cv: Caravan, at: number) {
  const w = g.world;
  const [ax, ay] = cv.route[Math.max(0, Math.min(cv.route.length - 1, at))];
  const z = w.zoneAt(ax, ay);
  const sps = z === 0 ? [] : w.spawners.filter((s) => w.zoneAt(s.x, s.y) === z && !s.def.campOnly && !s.def.nests);
  const spots: [number, number][] = [];
  if (sps.length) {
    const n = 2 + (cv.zone >= 3 ? 1 : 0) + (g.r.chance(0.4) ? 1 : 0);
    for (let k = 0; k < 60 && spots.length < n; k++) {
      const ang = g.r.range(0, Math.PI * 2);
      const d = g.r.range(2, 4.5);
      const x = Math.floor(ax + 0.5 + Math.cos(ang) * d);
      const y = Math.floor(ay + 0.5 + Math.sin(ang) * d);
      if (!w.inBounds(x, y) || !w.walkable(x, y) || w.zoneAt(x, y) !== z || !soloMap(w)?.reach[w.idx(x, y)] || !wildSpot(g, x + 0.5, y + 0.5)) continue;
      if (dist(x + 0.5, y + 0.5, cv.x, cv.y) < 2.5 || spots.some(([sx, sy]) => sx === x && sy === y)) continue;
      spots.push([x, y]);
    }
  }
  if (!spots.length) {
    cv.sprung++;
    return;
  }
  const sp = sps.reduce((a, b) => (dist(a.x, a.y, ax, ay) <= dist(b.x, b.y, ax, ay) ? a : b));
  cv.tele = { from: g.now, at: g.now + TELE_TIME, spots, def: sp.def, level: sp.level + 2, zone: z };
  toastNear(g, cv, HEAR.brush, CARAVAN_SAID.brush, AMBUSH_COLOR);
}

/** The telegraphed pack rises from the brush and falls on the wagon. */
function ambush(g: Game, cv: Caravan, t: Telegraph) {
  const { def, level, zone: z } = t;
  for (const [x, y] of t.spots) {
    const m = g.spawnLoose({ ...def, behavior: undefined }, level, x + 0.5, y + 0.5);
    m.target = CARAVAN_REF;
    cv.raiders.push(m);
  }
  cv.mob = def.name;
  g.say('', `${/^[aeiou]/i.test(def.name) ? 'An' : 'A'} ${def.name} pack falls on the caravan in ${ZONES[z].name}!`, 'event', '#ff9a6a');
  const es = escorts(g);
  if (es.length) agentSay(g, g.sim.r.pick(es), CARAVAN_LINES.ambush, { mobs: plural(def.name) }, g.sim.r.range(0.3, 1));
  toastNear(g, cv, HEAR.raiders, CARAVAN_SAID.raiders(plural(def.name)), '#ff9a6a');
}

/** Local monsters wandering close to the wagon smell the cargo. */
function drawIn(g: Game, cv: Caravan) {
  if (cv.phase === 'muster') return;
  for (const m of cv.raiders) {
    // raiders stay on it however far it rolls
    m.homeX = cv.x;
    m.homeY = cv.y;
    if (!m.target) m.target = CARAVAN_REF;
  }
  if (g.world.zoneAt(cv.x, cv.y) === 0) return;
  for (const m of g.monsters) {
    if (m.dead || m.target || m.boss || m.camp !== undefined || m.raid !== undefined || m.def.aggro <= 0) continue;
    if (dist(m.x, m.y, cv.x, cv.y) < 4.5 && g.r.chance(0.35)) m.target = CARAVAN_REF;
  }
}

/** Guards stay by the wagon and fight whatever goes for it (or for them). */
function keepEscorts(g: Game, cv: Caravan) {
  const es = escorts(g);
  es.forEach((a, k) => {
    const art = g.sim.rt.get(a.id);
    if (!art) return;
    art.think = 2;
    const cur = art.target;
    if (cur && !cur.dead && (cur.target === CARAVAN_REF || cur.target === a.id) && dist(cur.x, cur.y, cv.x, cv.y) < 12) return;
    let best: Monster | null = null;
    let bd = 10;
    for (const m of g.monsters) {
      if (m.dead || (m.target !== CARAVAN_REF && m.target !== a.id)) continue;
      const d = dist(m.x, m.y, cv.x, cv.y);
      if (d < bd) (bd = d), (best = m);
    }
    art.target = best;
    if (best) return;
    // walk alongside, each guard on their own side of the wagon
    const ang = (k / Math.max(1, es.length)) * Math.PI * 2 + cv.slot;
    const tx = Math.floor(cv.x + Math.cos(ang) * 1.8);
    const ty = Math.floor(cv.y + Math.sin(ang) * 1.8);
    if (dist(a.x, a.y, cv.x, cv.y) > 2.8 && (!art.path.length || g.sim.r.chance(0.3))) {
      if (!g.world.walkable(tx, ty) || !g.sim.walk(a, tx, ty)) g.sim.walk(a, Math.floor(cv.x), Math.floor(cv.y));
    }
  });
}

/** The drovers swing cudgels at whatever is on the wagon: slow, but an unguarded wagon is not helpless. */
function drovers(g: Game, cv: Caravan) {
  if (g.now < cv.droverAt) return;
  const m = cv.raiders.find((r) => !r.dead && dist(r.x, r.y, cv.x, cv.y) < 2.4);
  if (!m) return;
  cv.droverAt = g.now + DROVER_EVERY;
  const dmg = monsterStats(cv.level, { hpMul: 1, dmgMul: 1 }).hp * 0.07;
  m.hp -= dmg;
  m.flash = 0.12;
  if (m.hp <= 0) g.killMonster(m, CARAVAN_REF);
}

/** Hook from Game's monster attacks: a blow lands on the wagon. */
export function hurtCaravan(g: Game, dmg: number) {
  const cv = RUNTIME.get(g)?.cv;
  if (!cv || cv.hp <= 0 || !Number.isFinite(dmg) || dmg <= 0) return;
  cv.hp = Math.max(0, cv.hp - dmg);
  cv.lastHit = g.now;
}

/** Where monsters find the wagon (Game.posOf for the caravan ref). */
export function caravanPos(g: Game): { x: number; y: number } | null {
  const cv = RUNTIME.get(g)?.cv;
  return cv && cv.hp > 0 && cv.phase !== 'muster' ? cv : null;
}

/** On the way out, hard pressed: the drovers turn the wagon for home (no more ambushes; half pay, no goods). */
function turnBack(g: Game, rt: CaravanRuntime, cv: Caravan) {
  rt.turned++;
  cv.turned = true;
  cv.phase = 'back';
  cv.i = Math.max(0, cv.i - 1);
  cv.tele = null;
  cv.sprung = cv.ambushes.length;
  cv.axle = null;
  const where = caravanDest(cv);
  g.say('', `Hard pressed by ${plural(cv.mob)}, the caravan turns back for Brindlehollow short of ${where}!`, 'event', AMBUSH_COLOR);
  toastNear(g, cv, HEAR.turn, CARAVAN_SAID.turn, AMBUSH_COLOR);
  const es = escorts(g);
  if (es.length) agentSay(g, g.sim.r.pick(es), CARAVAN_LINES.turn, { mobs: plural(cv.mob), zone: where }, g.sim.r.range(0.4, 1.2));
}

/** A stockade trip at the gate: the town cargo goes up on the factor's book (the realm's one book). */
function unload(g: Game, rt: CaravanRuntime, cv: Caravan) {
  rt.unloaded++;
  const c = cv.cargo;
  const sp = cv.sponsor;
  const n = c ? (sp ? listGoods(g, c.mat, c.qty, sponsorOwner(sp.by ?? SOLO_REF), sp.price) : listGoods(g, c.mat, c.qty)) : 0;
  cv.cargo = null;
  g.say('', n && c ? `The caravan has reached ${OUTPOST_NAME}: ${n} ${MAT[c.mat].name} go up on the factor's book${sp ? ' for its sponsor' : ''}.` : `The caravan has reached ${OUTPOST_NAME} and loads fen goods for home.`, 'event', CARAVAN_COLOR);
  if (sp && n) sponsorDelivered(g, sp, n);
  const es = escorts(g).filter((a) => dist(a.x, a.y, cv.x, cv.y) < ESCORT_RANGE + 3);
  if (es.length) agentSay(g, g.sim.r.pick(es), CARAVAN_LINES.stockade, { zone: OUTPOST_SHORT }, g.sim.r.range(1, 2.5));
}

/**
 * Caravans 4: the wagon at Scorchwell's counter: its road goods go on the factor's shelves (his short good's `m` back
 * toward base) and the Reach goods he holds too many of come aboard for the town's book.
 */
function scorchUnload(g: Game, rt: CaravanRuntime, cv: Caravan) {
  rt.unloaded++;
  rt.scorch++;
  const c = cv.cargo;
  const n = c ? factorRestock(g, c.mat, c.qty) : 0;
  cv.cargo = null;
  for (const l of factorGlut(g)) {
    const k = factorConsign(g, l.good, l.n);
    if (k > 0) cv.load.push({ mat: l.good, qty: k });
  }
  const put = n && c ? `${n} ${MAT[c.mat].name} go on the factor's shelves` : "the factor's shelves want nothing from town today";
  const load = cv.load.map((l) => `${l.qty} ${MAT[l.mat].name}`).join(' and ');
  g.say('', `The caravan has reached ${SCORCH_NAME}: ${put}${load ? `; ${load} come aboard for the Trading Post` : ''}.`, 'event', CARAVAN_COLOR);
  const mat = n && c ? MAT[c.mat].name : cv.load.length ? MAT[cv.load[0].mat].name : '';
  const es = escorts(g).filter((a) => dist(a.x, a.y, cv.x, cv.y) < ESCORT_RANGE + 3);
  if (es.length && mat) agentSay(g, g.sim.r.pick(es), CARAVAN_LINES.scorch, { zone: SCORCH_SHORT, mat }, g.sim.r.range(1, 2.5));
}

/**
 * Caravans 4: the factor's own convoy (a Reach turn while the player has not found the redoubt, or a missed one
 * offline): it restocks his shortest road good and takes his Reach glut to the town's book, nothing said. Returns
 * the units moved both ways.
 */
export function scorchQuiet(g: Game): number {
  const rt = caravanRuntime(g);
  let moved = 0;
  const short = factorShortage(g);
  if (short) moved += factorRestock(g, short.good, short.n);
  for (const l of factorGlut(g)) {
    const k = factorConsign(g, l.good, l.n);
    if (k > 0) (listGoods(g, l.good, k, SCORCH_CV_REF), (moved += k));
  }
  if (moved) rt.quiet++;
  return moved;
}

/** Caravans 4: the Cracked Axle: the wagon stops on the road, the drovers mend it, the brush rings it (first wave). */
function crackAxle(g: Game, cv: Caravan, ax: { at: number; until: number; wave: number }) {
  ax.until = g.now + AXLE_TIME;
  ax.wave = 1;
  caravanRuntime(g).axles++;
  g.say('', `The caravan's axle cracks on the road to ${SCORCH_SHORT}! The drovers stop to mend it.`, 'event', AXLE_COLOR);
  toastNear(g, cv, HEAR.brush, CARAVAN_SAID.axle, AXLE_COLOR);
  const es = escorts(g).filter((a) => dist(a.x, a.y, cv.x, cv.y) < ESCORT_RANGE + 3);
  if (es.length) {
    const a = g.sim.r.pick(es);
    agentSay(g, a, CARAVAN_LINES.axle, {}, g.sim.r.range(0.4, 1.2));
    g.sim.recordDeed(a, `Held the ring round the caravan's cracked axle on the road to ${SCORCH_SHORT}.`);
  }
  axleWave(g, cv);
}

/** The axle is mended: the wagon rolls on. */
function mendAxle(g: Game, cv: Caravan) {
  cv.axle = null;
  g.say('', 'The drovers have the axle mended: the caravan rolls on.', 'event', CARAVAN_COLOR);
  const es = escorts(g).filter((a) => dist(a.x, a.y, cv.x, cv.y) < ESCORT_RANGE + 3);
  if (es.length) agentSay(g, g.sim.r.pick(es), CARAVAN_LINES.mended, {}, g.sim.r.range(0.5, 1.5));
}

/** One wave of the Cracked Axle: the brush stirs on a ring round the stopped wagon and the local pack rises there. */
function axleWave(g: Game, cv: Caravan) {
  const w = g.world;
  const z = w.zoneAt(cv.x, cv.y);
  const sps = z === 0 ? [] : w.spawners.filter((s) => w.zoneAt(s.x, s.y) === z && !s.def.campOnly && !s.def.nests);
  if (!sps.length) return;
  const n = 2 + (cv.zone >= 3 ? 1 : 0);
  const spots: [number, number][] = [];
  const a0 = g.r.range(0, Math.PI * 2);
  for (let k = 0; k < 24 && spots.length < n; k++) {
    // round the ring, opposite sides first (a step wider on the second pass)
    const ang = a0 + (((k % 12) >> 1) * Math.PI * 2) / 6 + (k % 2) * Math.PI + (k >= 12 ? Math.PI / 6 : 0);
    const rad = AXLE_RING + (k >= 12 ? 1 : 0);
    const x = Math.floor(cv.x + Math.cos(ang) * rad);
    const y = Math.floor(cv.y + Math.sin(ang) * rad);
    if (!w.inBounds(x, y) || !w.walkable(x, y) || !soloMap(w)?.reach[w.idx(x, y)] || !wildSpot(g, x + 0.5, y + 0.5)) continue;
    if (spots.some(([sx, sy]) => sx === x && sy === y)) continue;
    spots.push([x, y]);
  }
  if (!spots.length) return;
  const sp = sps.reduce((a, b) => (dist(a.x, a.y, cv.x, cv.y) <= dist(b.x, b.y, cv.x, cv.y) ? a : b));
  cv.tele = { from: g.now, at: g.now + TELE_TIME, spots, def: sp.def, level: sp.level + 1, zone: z, axle: true };
}

/** A rare piece of gear (rare at least): the caravan master's thanks now and then. */
function rareFind(r: RNG, ilvl: number, mf: number): Item {
  const base = r.weighted(BASES, (b) => (b.slot === 'ring' || b.slot === 'amulet' ? 0.5 : 1));
  const rarity = Math.max(2, rollRarity(r, mf, 1)) as Rarity;
  const tier = base.slot === 'ring' || base.slot === 'amulet' ? 0 : tierForIlvl(ilvl);
  return makeItem(r, base.id, tier, ilvl, rarity);
}

function endTrip(g: Game, rt: CaravanRuntime, cv: Caravan) {
  rt.cv = null;
  cv.tele = null;
  for (const m of g.monsters) if (!m.dead && m.target === CARAVAN_REF) m.target = null;
  for (const m of cv.raiders) if (!m.dead) rt.stragglers.push({ m, until: g.now + LINGER });
  for (const a of g.sim.agents)
    if (a.task.ref === CARAVAN_REF) {
      a.task.ref = undefined;
      a.task.until = 0;
    }
}

/** Guards' pay per head (gold) for a caravan of this level. */
export const guardPay = (level: number) => monsterStats(level, { hpMul: 1, dmgMul: 1 }).gold * 14;
/** The master's own rounding of a live trip's pay, a guard at a time: from a tenth less to a tenth more. */
export const PAY_ROUND = [0.9, 1.1] as const;
/** The far zone's goods each guard gets with it (units), and the crates a plundered wagon spills. */
export const guardGoods = (zone: number) => 2 + Math.min(3, zone);
export const spillCrates = (zone: number) => 3 + Math.min(3, zone);
/** A player's part of a guard's pay for their share of the trip (live, rounded by PAY_ROUND). */
export const sharePay = (pay: number, share: number) => pay * (0.25 + 0.75 * share);

/** The acting player has their pay for a trip: their quest hears of a trip brought home, and they are told. */
function paidLines(g: Game, cv: Caravan, gold: number, goods: string, share: number) {
  if (!cv.turned) g.act('caravan', cv.dest);
  g.say('', CARAVAN_SAID.paid(gold, goods, share), 'loot', CARAVAN_COLOR);
  g.toast(CARAVAN_SAID.home(gold, cv.turned), CARAVAN_COLOR);
}

function arrive(g: Game, rt: CaravanRuntime, cv: Caravan) {
  rt.arrived++;
  const zn = caravanDest(cv);
  // a turned-back wagon pays its guards half for bringing it home, and has no goods to share
  const pay = guardPay(cv.level) * (cv.turned ? 0.5 : 1);
  const guards = escorts(g).filter((a) => a.hp > 0 && dist(a.x, a.y, cv.x, cv.y) <= ESCORT_RANGE);
  const n = guards.length + g.roster.filter((a) => onGuard(g, a, cv)).length;
  const side = n ? `, ${n} guard${n === 1 ? '' : 's'} at its side` : '';
  if (cv.turned) g.say('', `The caravan limps back through the gate${side}, turned back short of ${zn}.`, 'event', CARAVAN_COLOR);
  if (cv.sponsor && cv.cargo) sponsorReturned(g, cv.cargo, cv.sponsor.by);
  else if (cv.dest === 'stockade' || cv.dest === 'scorchwell') {
    // the fen load (Caravans 4: the Scorchwell factor's consignment, sold for his purse) goes up on the Trading Post's book
    const owner = cv.dest === 'scorchwell' ? SCORCH_CV_REF : CARAVAN_REF;
    const put = cv.load.map((l) => ({ l, n: listGoods(g, l.mat, l.qty, owner) })).filter((x) => x.n > 0);
    const what = put.map((x) => `${x.n} ${MAT[x.l.mat].name}`).join(' and ');
    const whose = cv.dest === 'scorchwell' ? ` for ${SCORCH_SHORT}'s factor` : '';
    g.say('', `The caravan from ${zn} rolls through the gate${side}.${what ? ` ${what} go up on the Trading Post's book${whose}.` : ''}`, 'event', CARAVAN_COLOR);
  } else g.say('', `The caravan from ${zn} rolls through the gate${side}. ${zn} goods are in town.`, 'event', CARAVAN_COLOR);
  const good = cv.goods[cv.slot % cv.goods.length];
  const qty = cv.turned ? 0 : guardGoods(cv.zone);
  // each player's part: time beside it on the road and their share of the raiders' damage (wherever they stand now; one
  // who has left the game finds it all as they join)
  for (const ref of shareRefs(g, cv)) {
    const share = playerShare(cv, ref);
    if (share < MIN_SHARE) continue;
    const pa = actorOf(g, ref);
    const gold = Math.max(1, Math.round(sharePay(pay, share) * g.r.range(...PAY_ROUND)));
    g.credit(ref, gold, 'caravan');
    g.ledger('in', 'caravan', gold);
    if (qty) g.giveMat(ref, good, qty);
    if (!cv.turned) countFor(g, ref, 'caravans', 1);
    if (pa) g.withActor(pa, () => paidLines(g, cv, gold, qty ? `${qty} ${MAT[good].name}` : '', share));
    else tellFor(g, ref, CARAVAN_SAID.paidAway(gold, share));
    if (!cv.turned && g.r.chance(0.03 + 0.07 * share)) {
      const it = rareFind(g.r, cv.level + 2, pa ? pa.rt.stats.magicFind : 0);
      g.giveItem(ref, it);
      if (pa) g.withActor(pa, () => g.say('', CARAVAN_SAID.find(it.name), 'loot', CARAVAN_COLOR));
    }
    if (pa) g.withActor(pa, () => g.emit('gold'));
  }
  for (const a of guards) {
    const gold = Math.round(pay * g.sim.r.range(...PAY_ROUND));
    a.gold += gold;
    g.ledger('in', 'caravan', gold);
    if (qty) a.bag[good] = (a.bag[good] ?? 0) + qty;
    if (!cv.turned && g.sim.r.chance(0.04)) g.giveItem(a.id, rareFind(g.sim.r, cv.level + 2, 0));
    g.sim.recordDeed(a, cv.turned ? `Brought the caravan home, turned back short of ${zn}.` : `Guarded the caravan to ${zn} and back.`);
  }
  if (guards.length && !cv.turned) agentSay(g, g.sim.r.pick(guards), CARAVAN_LINES.arrive, { zone: zn }, g.sim.r.range(1, 3));
  endTrip(g, rt, cv);
}

/** What the wagon carries at the moment (its crates spill these): the town cargo out, the fen load (or zone goods) home. */
function cargoNow(cv: Caravan): string[] {
  if (cv.phase !== 'back' && cv.cargo) return [cv.cargo.mat];
  if (cv.phase === 'back' && cv.load.length && !cv.turned) return cv.load.map((l) => l.mat);
  return cv.goods;
}

function plunder(g: Game, rt: CaravanRuntime, cv: Caravan) {
  rt.plundered++;
  const spill = cargoNow(cv);
  const zn = ZONES[g.world.zoneAt(cv.x, cv.y)]?.name ?? 'the wilds';
  g.say('', `The caravan has been plundered by ${plural(cv.mob)} in ${zn}! Its crates spill across the road.`, 'event', '#ff7a5a');
  g.addFx('death', cv.x, cv.y, '#8a6a40');
  // the crates burst: goods on the ground for whoever is near
  const crates = spillCrates(cv.zone);
  const [first] = playersNear(g, cv, HEAR.crates);
  if (first) {
    for (let k = 0; k < crates; k++) {
      const id = spill[k % spill.length];
      const x = cv.x + g.r.range(-1.2, 1.2);
      const y = cv.y + g.r.range(-1, 1);
      // (a crate that would land where nobody can walk lies at the first one's feet)
      const at = g.world.walkable(Math.floor(x), Math.floor(y)) ? { x, y } : charOf(g, first);
      g.dropLoot(at.x, at.y, { kind: 'mat', id, qty: g.r.int(1, 2) }, 0);
    }
    toastNear(g, cv, HEAR.crates, CARAVAN_SAID.crates, '#ff7a5a');
  }
  if (cv.sponsor) sponsorLost(g, !!cv.cargo, cv.sponsor.by);
  const near = g.sim.agents.filter((a) => a.online && a.hp > 0 && dist(a.x, a.y, cv.x, cv.y) < 10);
  for (const a of near) {
    const id = spill[g.sim.r.int(0, spill.length - 1)];
    a.bag[id] = (a.bag[id] ?? 0) + 1;
    if (a.task.ref === CARAVAN_REF) g.sim.recordDeed(a, `Lost the caravan to ${plural(cv.mob)} in ${zn}.`);
  }
  const talkers = near.filter((a) => a.task.ref === CARAVAN_REF);
  const who = talkers.length ? talkers : near;
  if (who.length) agentSay(g, g.sim.r.pick(who), CARAVAN_LINES.plunder, { mobs: plural(cv.mob), zone: zn }, g.sim.r.range(1, 2.5));
  postAftermath(g, 'caravan', g.world.zoneAt(cv.x, cv.y), plural(cv.mob));
  endTrip(g, rt, cv);
}

/**
 * Hook from Sim.catchUp (each coarse step): a trip under way, then each muster missed meanwhile, resolves coarsely:
 * it arrives (guards paid as live, a stockade trip's goods put up on the book) or is plundered, the odds rising with
 * the guards who would have walked with it (a trip under way keeps its own guards and its damage). Nothing is said.
 */
export function caravanCoarse(g: Game) {
  const rt = caravanRuntime(g);
  const cv = rt.cv;
  if (cv) {
    for (const m of cv.raiders) bank(cv, m);
    for (const m of cv.raiders) m.dead = true;
    cv.raiders = [];
    coarseTrip(g, rt, cv.slot, cv);
    endTrip(g, rt, cv);
  }
  for (const s of rt.stragglers) s.m.dead = true;
  rt.stragglers = [];
  for (let k = 0; k < 400 && slotStart(g.s.seed, rt.done + 1) + CV_MUSTER <= g.now; k++) coarseTrip(g, rt, ++rt.done, null);
}

/** One trip, resolved coarsely (see caravanCoarse). */
function coarseTrip(g: Game, rt: CaravanRuntime, slot: number, cv: Caravan | null) {
  const sim = g.sim;
  const zone = cv?.zone ?? slotZone(slot);
  const stock = cv ? cv.dest === 'stockade' : toStockade(g.world, slot);
  const scorch = cv ? cv.dest === 'scorchwell' : toScorch(g, slot);
  if (!cv && quietScorch(g, slot)) scorchQuiet(g);
  const level = cv?.level ?? zoneLevel(zone);
  const zn = stock ? OUTPOST_NAME : scorch ? SCORCH_NAME : ZONES[zone].name;
  let guards: AgentState[];
  if (cv) guards = escorts(g).filter((a) => a.hp > 0);
  else {
    guards = [];
    const all = g.s.agents;
    const n = all.length;
    const at = n ? sim.r.int(0, n - 1) : 0;
    for (let k = 0; k < n && guards.length < MAX_ESCORTS - 1; k++) {
      const a = all[(at + k) % n];
      if (a.online && sim.combatLevel(a) >= level - 6 && sim.r.chance((JOIN[a.personality] ?? 0.3) * 0.5)) guards.push(a);
    }
  }
  const odds = Math.min(0.95, 0.3 + 0.16 * guards.length) * (cv ? Math.max(0.35, cv.hp / cv.maxHp) : 1);
  if (!sim.r.chance(odds)) {
    rt.coarse.plundered++;
    const sps = g.world.spawners.filter((s) => g.world.zoneAt(s.x, s.y) === zone && !s.def.campOnly && !s.def.nests);
    const mob = cv && cv.mob !== 'raider' ? cv.mob : sps.length ? sim.r.pick(sps).def.name : 'raider';
    for (const a of guards) sim.recordDeed(a, `Lost the caravan to ${plural(mob)} in ${ZONES[zone].name}.`);
    if (cv?.sponsor) sponsorLost(g, !!cv.cargo, cv.sponsor.by, true);
    postAftermath(g, 'caravan', zone, plural(mob));
    return;
  }
  rt.coarse.arrived++;
  const turned = !!cv?.turned;
  const pay = guardPay(level) * (turned ? 0.5 : 1);
  const goods = cv?.goods ?? zoneGoods(g, zone);
  const good = goods[slot % goods.length];
  const qty = turned ? 0 : guardGoods(zone);
  for (const a of guards) {
    const gold = Math.round(pay * sim.r.range(...PAY_ROUND));
    a.gold += gold;
    g.ledger('in', 'caravan', gold);
    if (qty) a.bag[good] = (a.bag[good] ?? 0) + qty;
    sim.recordDeed(a, turned ? `Brought the caravan home, turned back short of ${zn}.` : `Guarded the caravan to ${zn} and back.`);
  }
  if (stock && !turned) {
    // the town cargo at the factor (a trip still on its way out), then the fen load at the post
    const sp = cv?.sponsor;
    if (cv?.cargo && cv.phase !== 'back') {
      const n = sp ? listGoods(g, cv.cargo.mat, cv.cargo.qty, sponsorOwner(sp.by ?? SOLO_REF), sp.price) : listGoods(g, cv.cargo.mat, cv.cargo.qty);
      if (sp && n) sponsorDelivered(g, sp, n, true);
    }
    for (const l of cv?.load ?? fenLoad(goods, slotRng(g.s.seed ^ 0x51ed, slot))) listGoods(g, l.mat, l.qty);
  }
  if (scorch && !turned) {
    // Caravans 4: a trip still on its way out restocks the factor (its cargo; a missed turn, his shortage) and loads his
    // glut; the load goes up on the town's book for him
    if (!cv) scorchQuiet(g);
    else {
      if (cv.phase === 'out' || cv.phase === 'muster') {
        if (cv.cargo) factorRestock(g, cv.cargo.mat, cv.cargo.qty);
        for (const l of factorGlut(g)) cv.load.push({ mat: l.good, qty: factorConsign(g, l.good, l.n) });
      }
      for (const l of cv.load) if (l.qty > 0) listGoods(g, l.mat, l.qty, SCORCH_CV_REF);
    }
  }
  if (turned && cv?.sponsor && cv.cargo) sponsorReturned(g, cv.cargo, cv.sponsor.by, true);
  // a trip players were guarding when they stepped away still pays each their share
  for (const ref of cv ? shareRefs(g, cv) : []) {
    const share = playerShare(cv!, ref);
    if (share < MIN_SHARE) continue;
    const pa = actorOf(g, ref);
    const gold = Math.max(1, Math.round(sharePay(pay, share)));
    g.credit(ref, gold, 'caravan');
    g.ledger('in', 'caravan', gold);
    if (!turned) countFor(g, ref, 'caravans', 1);
    if (!turned && pa) g.withActor(pa, () => g.act('caravan', cv!.dest));
    tellFor(g, ref, CARAVAN_SAID.paidAway(gold, share), CARAVAN_COLOR);
  }
}

/** Chronicle line from the guards' deeds (real events, saved with the adventurers). */
export function caravanStories(g: Game, since: number): string[] {
  const home = new Set<string>();
  const lost = new Set<string>();
  for (const a of g.s.agents)
    for (const d of a.deeds ?? []) {
      if (d.t < since) continue;
      if (d.text.startsWith('Guarded the caravan to ')) home.add(`${Math.round(d.t / 60)}`);
      else if (d.text.startsWith('Lost the caravan to ')) lost.add(`${Math.round(d.t / 60)}`);
    }
  if (!home.size && !lost.size) return [];
  const parts: string[] = [];
  if (home.size) parts.push(`${home.size} guarded caravan${home.size === 1 ? '' : 's'} rolled home safe`);
  if (lost.size) parts.push(`${lost.size} ${lost.size === 1 ? 'was' : 'were'} plundered on the road`);
  return [`Caravans — ${parts.join('; ')}.`];
}

/** One line for the wagon's name tag. */
export function caravanLabel(g: Game, cv: Caravan): string {
  const zn = caravanDest(cv);
  const n = guardsNear(g, cv);
  const what = cv.phase === 'muster' ? `Mustering for ${zn}` : cv.phase === 'out' ? `Bound for ${zn}` : cv.phase === 'trade' ? (cv.dest === 'stockade' ? `Unloading at ${OUTPOST_SHORT}` : cv.dest === 'scorchwell' ? `Unloading at ${SCORCH_SHORT}` : `Trading in ${zn}`) : cv.turned ? 'Turned back' : 'Homeward';
  return `${what} · Lv ${cv.level} · ${n} guard${n === 1 ? '' : 's'}`;
}

/** Guards walking with the wagon (each player counted when beside it). */
export function guardsNear(g: Game, cv: Caravan): number {
  return escorts(g).filter((a) => dist(a.x, a.y, cv.x, cv.y) < ESCORT_RANGE + 3).length + playersNear(g, cv, ESCORT_RANGE).length;
}

/** The ambush the brush is telegraphing around the live caravan, and how far along (0..1), or null. */
export function caravanTelegraph(g: Game): { spots: [number, number][]; k: number } | null {
  const t = RUNTIME.get(g)?.cv?.tele;
  if (!t) return null;
  return { spots: t.spots, k: Math.max(0, Math.min(1, (g.now - t.from) / Math.max(0.01, t.at - t.from))) };
}

/** What an adventurer guarding the caravan is doing (profile, hover tag), or null. */
export function caravanDoing(g: Game, a: AgentState): string | null {
  const cv = RUNTIME.get(g)?.cv;
  return cv && a.task.ref === CARAVAN_REF ? `Guarding the caravan to ${caravanDest(cv)}` : null;
}

// ------------------------------------------------------------------ Caravans 3: sponsorship

/** Owner of the solo player's sponsored cargo on the book (Game.credit / giveMat route it to its player: `sponsorOf`). */
export const SPONSOR_REF = 'sponsor';
/** Owner of player `ref`'s sponsored cargo on the book: `sponsor` for the solo player (as ever), `sponsor:<ref>` for another. */
export const sponsorOwner = (ref: Ref): string => (ref === SOLO_REF ? SPONSOR_REF : `${SPONSOR_REF}:${ref}`);
/** Whose sponsored cargo an owner on the book stands for (a player's ref), or null for any other owner. */
export function sponsorOf(owner: string): Ref | null {
  if (owner === SPONSOR_REF) return SOLO_REF;
  const ref = owner.startsWith('sponsor:') ? owner.slice(SPONSOR_REF.length + 1) : null;
  return isPlayerRef(ref) ? ref : null;
}
/** The sponsor's part of each sale at the factor (the rest is the factor's and the drovers' cut: it leaves the realm). */
export const SPONSOR_SHARE = 0.8;
/** Most units a sponsored wagon carries, and how many cargo choices the board offers. */
export const SPONSOR_QTY = 16;
const SPONSOR_PICKS = 3;
/** The wagon buys at or under this share of the realm's belief (so a full sale clears the cut). */
const SPONSOR_CAP = 0.75;
/** World seconds between two sponsorships (one wagon at a time in any case). */
export const SPONSOR_WAIT = 900;
/** Seconds before a scheduled muster during which the drovers are busy with it. */
const SPONSOR_CLEAR = 90;

/** The drovers' fee for a wagon to the stockade (a gold sink). */
export function sponsorFee(): number {
  return Math.round(guardPay(zoneLevel(2)) * 0.35);
}

/** What the realm thinks a material is worth: the adventurers' mean belief, else its going price. */
function realmBelief(g: Game, mat: string): number {
  let t = 0;
  let n = 0;
  for (const a of g.s.agents) {
    const b = a.beliefs?.[mat];
    if (b > 0 && Number.isFinite(b)) (t += b), n++;
  }
  return n ? t / n : avgPrice(g.s.market, mat, g.now, 3600);
}

export interface CargoChoice {
  mat: string;
  /** The cheapest ask on the book, the realm's belief, and the price the cargo goes up at by the factor. */
  ask: number;
  belief: number;
  price: number;
  /** Units the wagon can buy at or under `cap`, and that cap. */
  qty: number;
  cap: number;
  /** Belief over ask: above 1, the realm wants it for more than it sells for. */
  need: number;
  /** What the cargo should cost off the cheapest asks, and the player's net if every crate sells (after fee and cut). */
  cost: number;
  net: number;
}

/**
 * The cargo board: goods on offer at the Trading Post that the realm values well above their cheapest asks (not the
 * fen's own goods, which go the other way), best expected returns first. The wagon buys at or under 3/4 of the realm's
 * belief (never above 1.5x worth) and puts them up at the factor at the belief (within 0.85x..2.5x worth).
 */
export function cargoChoices(g: Game): CargoChoice[] {
  const fen = new Set(zoneGoods(g, 2));
  const fee = sponsorFee();
  const own = sponsorOwner(refOf(g));
  const m = g.s.market;
  const seen = new Set<string>();
  const out: CargoChoice[] = [];
  for (const o of m.orders) {
    if (o.side !== 'sell' || seen.has(o.mat) || fen.has(o.mat)) continue;
    seen.add(o.mat);
    const def = MAT[o.mat];
    if (!def || !(def.baseValue > 0)) continue;
    const ask = bestAsk(m, o.mat, own);
    if (!ask) continue;
    const belief = realmBelief(g, o.mat);
    const cap = Math.floor(Math.min(def.baseValue * 1.5, belief * SPONSOR_CAP) * 10) / 10;
    if (!(cap > 0) || ask.price > cap) continue;
    // the cheapest asks first, up to a wagon's load
    const asks = m.orders.filter((x) => x.side === 'sell' && x.mat === o.mat && x.price <= cap && x.owner !== own).sort((a, b) => a.price - b.price);
    let qty = 0;
    let cost = 0;
    for (const x of asks) {
      const q = Math.min(SPONSOR_QTY - qty, x.qty);
      qty += q;
      cost += q * x.price;
      if (qty >= SPONSOR_QTY) break;
    }
    if (qty < 4) continue;
    const price = Math.round(Math.max(def.baseValue * 0.85, Math.min(def.baseValue * 2.5, belief)) * 10) / 10;
    const net = price * qty * (1 - MARKET_TAX) * SPONSOR_SHARE - cost - fee;
    out.push({ mat: o.mat, ask: ask.price, belief, price, qty, cap, need: belief / ask.price, cost: Math.round(cost * 10) / 10, net: Math.round(net) });
  }
  return out.sort((a, b) => b.net - a.net || b.need - a.need || a.mat.localeCompare(b.mat)).slice(0, SPONSOR_PICKS);
}

/** Why the player cannot sponsor a caravan right now (a short sentence), or null when they can. */
export function sponsorBlock(g: Game): string | null {
  if (!stockadeRoute(g.world)) return 'No road reaches the stockade.';
  if (!outpostFound(g, OUTPOST_ID)) return `Find ${OUTPOST_NAME} first.`;
  if (g.delve) return 'Not from the Hollow Stair.';
  const rt = caravanRuntime(g);
  if (rt.cv) return rt.cv.sponsor && (rt.cv.sponsor.by ?? SOLO_REF) === refOf(g) ? 'Your caravan is still on the road.' : 'The drovers are out with a caravan already.';
  if (g.now < rt.sponsorAt + SPONSOR_WAIT) return `The drovers are resting their oxen (${Math.ceil((rt.sponsorAt + SPONSOR_WAIT - g.now) / 60)} min).`;
  const next = nextCaravan(g);
  if (next.at - g.now < SPONSOR_CLEAR && next.at + CV_MUSTER > g.now) return 'A caravan is about to muster at the gate.';
  return null;
}

export type SponsorResult = Caravan | 'blocked' | 'gold' | 'cargo';

/**
 * Sponsor a caravan to the stockade carrying `mat`: the player pays the drovers' fee (ledger out `caravan fee`) and the
 * cargo, bought off the Trading Post's cheapest asks with their own gold (a trade: the sellers are paid, no new gold).
 * It musters at once, with the realm's usual call for guards.
 */
export function sponsorCaravan(g: Game, mat: string): SponsorResult {
  if (sponsorBlock(g)) return 'blocked';
  const c = cargoChoices(g).find((x) => x.mat === mat);
  if (!c) return 'cargo';
  const fee = sponsorFee();
  const escrow = Math.round(c.cap * c.qty * 10) / 10;
  if (g.p.gold < fee + escrow) return 'gold';
  g.p.gold -= fee + escrow;
  let back = 0;
  let got = 0;
  const me = refOf(g);
  const own = sponsorOwner(me);
  const by = me === SOLO_REF ? {} : { by: me };
  const s: Settlement = {
    credit: (o, gold, reason) => (o === own ? (back += gold) : g.settlement.credit(o, gold, reason)),
    giveMat: (o, m, q) => (o === own ? void (got += q) : g.settlement.giveMat(o, m, q)),
    giveItem: (o, it) => g.settlement.giveItem(o, it),
    onTrade: (m, p, q, b, sl) => g.settlement.onTrade?.(m, p, q, b, sl),
  };
  placeOrder(g.s.market, s, g.now, own, 'buy', mat, c.cap, c.qty, false);
  g.p.gold += back;
  const cost = Math.round((escrow - back) * 10) / 10;
  if (got <= 0) {
    // nothing filled after all: the fee comes back too
    g.p.gold += fee;
    g.emit('gold');
    return 'cargo';
  }
  const rt = caravanRuntime(g);
  const cv = startCaravan(g, Math.floor(g.now / CV_SLOT), { mat, qty: got, fee, cost, price: c.price, ...by });
  if (!cv) {
    // no road after all: undo (the goods go to the player's mailbox, the fee comes back)
    g.p.gold += fee;
    g.giveMat(refOf(g), mat, got);
    g.emit('gold');
    return 'blocked';
  }
  rt.sponsorAt = g.now;
  g.s.sponsorCargo = { mat, qty: got, ...by };
  g.ledger('out', 'caravan fee', fee);
  g.system(`You paid the drovers ${fee}g and ${fmtG(cost)} for ${got} ${MAT[mat].name}. Walk with your wagon: if raiders take it before ${OUTPOST_SHORT}, the cargo is lost.`, CARAVAN_COLOR);
  g.emit('gold');
  g.emit('inv');
  return cv;
}

const fmtG = (n: number) => `${Math.round(n * 10) / 10}g`;

// (the three ends of a sponsored wagon, told to the player who paid, `by`: now, or as they join if they have left the game)

/** The sponsored cargo went up on the factor's book. */
function sponsorDelivered(g: Game, sp: Sponsorship, n: number, away = false) {
  delete g.s.sponsorCargo;
  const by = sp.by ?? SOLO_REF;
  const pa = actorOf(g, by);
  countFor(g, by, 'sponsored', 1);
  tellFor(g, by, CARAVAN_SAID.delivered(away || !pa, OUTPOST_SHORT, `${n} ${MAT[sp.mat].name}`, fmtG(sp.price), SPONSOR_SHARE), CARAVAN_COLOR);
  if (pa) g.withActor(pa, () => g.toast(CARAVAN_SAID.reached(OUTPOST_SHORT), CARAVAN_COLOR));
}

/** A sponsored wagon turned back with its cargo: the goods come home to the player who paid. */
function sponsorReturned(g: Game, c: { mat: string; qty: number }, by: Ref = SOLO_REF, away = false) {
  delete g.s.sponsorCargo;
  g.giveMat(by, c.mat, c.qty);
  tellFor(g, by, CARAVAN_SAID.returned(away || !actorOf(g, by), OUTPOST_SHORT, `${c.qty} ${MAT[c.mat].name}`), CARAVAN_COLOR);
}

/** A sponsored wagon was plundered (`cargo`: before it unloaded). */
function sponsorLost(g: Game, cargo: boolean, by: Ref = SOLO_REF, away = false) {
  delete g.s.sponsorCargo;
  tellFor(g, by, CARAVAN_SAID.lost(away || !actorOf(g, by), cargo), AMBUSH_COLOR);
}

/** Game.credit hook: a buyer paid for player `ref`'s sponsored cargo at the factor; they get their share, the cut leaves. */
export function sponsorSale(g: Game, ref: Ref, gold: number) {
  if (!(gold > 0) || !Number.isFinite(gold)) return;
  const part = gold * SPONSOR_SHARE;
  g.credit(ref, part, 'caravan sale');
  g.ledger('out', 'caravan goods', gold - part);
  countFor(g, ref, 'sponsorGold', part);
}

/** Game.giveMat hook: player `ref`'s unsold sponsored cargo (an expired order) comes back to their own mailbox. */
export function sponsorUnsold(g: Game, ref: Ref, mat: string, qty: number) {
  if (!(qty > 0) || !MAT[mat]) return;
  const pa = actorOf(g, ref);
  if (pa) {
    return g.withActor(pa, () => {
      const { mats } = mailboxOf(g);
      mats[mat] = (mats[mat] ?? 0) + qty;
    });
  }
  g.giveMat(ref, mat, qty);
  tellFor(g, ref, CARAVAN_SAID.unsold(OUTPOST_SHORT, `${qty} ${MAT[mat].name}`));
}

/** The acting player's sponsored goods still on the book (units, by material). */
export function sponsorOnBook(g: Game): { mat: string; qty: number; price: number }[] {
  const own = sponsorOwner(refOf(g));
  return g.s.market.orders.filter((o) => o.owner === own && o.side === 'sell').map((o) => ({ mat: o.mat, qty: o.qty, price: o.price }));
}

/** Caravans 4: seconds until the live wagon's cracked axle is mended (0: rolling, or no crack). */
export function caravanAxleLeft(g: Game): number {
  const ax = RUNTIME.get(g)?.cv?.axle;
  return ax && ax.until > 0 ? Math.max(0, ax.until - g.now) : 0;
}
