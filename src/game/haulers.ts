import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { MAT } from '../data/items';
import { HAUL_DOING, HAUL_LINES, SCORCH_ASH_GOODS, SCORCH_ID, SCORCH_SHORT, SCORCH_TOWN_GOODS } from '../data/outpost';
import { baseM, factorBuy, factorNext, factorSell, mNow } from './factor';
import type { Game } from './game';
import { free } from './hunters';
import { MARKET_TAX, bestAsk, placeOrder } from './market';
import type { AgentState } from './state';
import { TOWN_X, TOWN_Y, type Station } from './world';

/**
 * Outpost 2, haulers (docs/design/outpost2.md section 4): adventurers who trade at Scorchwell's Factor's Counter.
 * - Now and then a Reach-level adventurer idling in town with gold to spare weighs the road: road goods in its bag the
 *   factor pays well for (outbound), Reach goods the factor sells well under the town's going price (inbound). If a
 *   lane beats HAUL_MARGIN it walks out, sells and buys at the counter through the same factorSell/factorBuy as the
 *   player (so the board's drift moves for everyone and the purse pays them), walks home and puts the haul on the
 *   town's book (the ordinary trade at the post).
 * - Per unit it only buys while the town's price after tax still beats the factor's ask by UNIT_MARGIN, and only sells
 *   while the factor pays UNIT_MARGIN over what it believes the good is worth: a few haulers saturate a lane, the board
 *   eases back, no round trip makes gold (factor.ts prices buy and sell a step apart).
 * - Offline (Sim.catchUp): one haul per COARSE_HAUL_EVERY seconds of absence, resolved on the spot.
 * - Lines only on real departures, trades at the counter, a lane found dried up, and walks home, rate-limited realm-wide.
 *
 * Nothing saved: the stays are runtime; the trades land in the saved port (factor.ts) and the agents' gold and bags.
 */

/** Task ref of an adventurer on a haul (sim.ts hands their idle steps to this file). */
export const HAUL_REF = 'haul';
/** Hauls from this Combat level (the Ashen Reach's band) and this much gold. */
export const HAUL_LEVEL = 27;
export const HAUL_GOLD = 300;
/** Gold a hauler keeps back from buying. */
const KEEP_GOLD = 150;
/** A lane is worth the walk at this margin (the first unit, before the town's tax: the panel's floor). */
export const HAUL_MARGIN = 0.2;
/** Each further unit must still clear this margin (after tax, inbound; over belief, outbound). */
export const UNIT_MARGIN = 0.05;
/** Units carried each way at most. */
export const HAUL_MAX = 10;
/** Road goods of their own they keep (potions, food, snares they need themselves). */
const KEEP_OWN = 6;
/** Realm-wide seconds between two adventurers weighing a haul (live). */
export const HAUL_GAP: [number, number] = [240, 480];
/** Offline: one haul per this many seconds of absence. */
export const COARSE_HAUL_EVERY = 3600;
const CHAT_GAP = 90;
/** Adventurers in town who weigh a haul at each look. */
const WEIGH = 4;
/** A trip given up after this long (s). */
const TRIP_FOR = 1500;

const ASH = SCORCH_ASH_GOODS.filter((id) => !!MAT[id]);
const TOWN = SCORCH_TOWN_GOODS.filter((id) => !!MAT[id]);

/** Road goods bought off the town book to carry out: the good, the units, the least the factor must pay a unit. */
interface Cargo {
  good: string;
  n: number;
  floor: number;
}

interface Haul {
  phase: 'out' | 'home';
  cargo: Cargo | null;
  /** The good carried out, and the good carried home. */
  out: string | null;
  home: string | null;
  n: number;
}

interface HaulRuntime {
  r: RNG;
  nextAt: number;
  nextChatAt: number;
  coarse: number;
  hauls: Map<string, Haul>;
  /** Counters (tests, curiosity): trips set off, units bought and sold at the counter, gold both ways, lanes dry. */
  trips: number;
  bought: number;
  sold: number;
  spent: number;
  got: number;
  dry: number;
  coarseHauls: number;
}

const RUNTIME = new WeakMap<Game, HaulRuntime>();

export function haulRuntime(g: Game): HaulRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { r: new RNG((Math.floor(g.s.time) ^ 0x4a01ed) >>> 0), nextAt: g.now + 120, nextChatAt: 0, coarse: 0, hauls: new Map(), trips: 0, bought: 0, sold: 0, spent: 0, got: 0, dry: 0, coarseHauls: 0 };
    RUNTIME.set(g, rt);
  }
  return rt;
}

const COUNTERS = new WeakMap<object, Station | null>();
/** Scorchwell's Factor's Counter, or null (no such site in this world, or below in the Stair). */
function counter(g: Game): Station | null {
  if (g.delve) return null;
  let st = COUNTERS.get(g.world);
  if (st === undefined) COUNTERS.set(g.world, (st = g.world.stations.find((s) => s.site === SCORCH_ID && s.id === 'scorch_factor') ?? null));
  return st;
}

const fill = (t: string, vars: Record<string, string | number>) => {
  for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
  return t;
};

function say(g: Game, rt: HaulRuntime, a: AgentState, kind: keyof typeof HAUL_LINES, vars: Record<string, string | number>) {
  if (g.sim.isQuiet || !a.online || g.now < rt.nextChatAt) return;
  rt.nextChatAt = g.now + CHAT_GAP;
  a.lastChat = g.now;
  g.sim.queueLine(a.name, fill((rt.r.pick(HAUL_LINES[kind]), g.sim.chatter.own(HAUL_LINES[kind], true)), { o: SCORCH_SHORT, ...vars }), rt.r.range(0.5, 2));
}

/** What the adventurer thinks a good is worth (its belief, else the town's going price). */
const worth = (a: AgentState, good: string, town: number) => (a.beliefs[good] > 0 ? Math.min(a.beliefs[good], town * 1.5) : town);

/** The road good in the bag the factor pays best for, over HAUL_MARGIN, or null. */
function outLane(g: Game, a: AgentState): string | null {
  let best: string | null = null;
  let top = HAUL_MARGIN;
  for (const good of TOWN) {
    if ((a.bag[good] ?? 0) <= KEEP_OWN) continue;
    const q = factorNext(g, good);
    const k = q.sell / worth(a, good, q.town) - 1;
    if (k >= top) ((top = k), (best = good));
  }
  return best;
}

/** The Reach good the factor sells furthest under the town's price, over HAUL_MARGIN, or null. */
function inLane(g: Game, a: AgentState): string | null {
  if (a.gold < HAUL_GOLD) return null;
  let best: string | null = null;
  let top = HAUL_MARGIN;
  for (const good of ASH) {
    const q = factorNext(g, good);
    const k = Math.min(q.town, worth(a, good, q.town)) / q.buy - 1;
    if (k >= top) ((top = k), (best = good));
  }
  return best;
}

/** The Reach good whose price the board has pushed furthest up (a lane hauled flat), or null. */
function driedLane(g: Game): string | null {
  let best: string | null = null;
  let top = 0.05;
  for (const good of ASH) {
    const d = mNow(g.s, good) - baseM(good);
    if (d > top) ((top = d), (best = good));
  }
  return best;
}

/**
 * In town, before setting out: the road good whose cheapest ask on the town book the factor out there beats by
 * HAUL_MARGIN, bought off the book with the hauler's own gold (an ordinary trade: the sellers are paid, the tax taken).
 */
function stock(g: Game, a: AgentState): Cargo | null {
  const purse = Math.max(0, a.gold - KEEP_GOLD);
  if (purse < HAUL_GOLD / 2) return null;
  const m = g.s.market;
  let best: string | null = null;
  let top = 1 + HAUL_MARGIN;
  for (const good of TOWN) {
    const ask = bestAsk(m, good, a.id);
    if (!ask) continue;
    const k = factorNext(g, good).sell / ask.price;
    if (k >= top) ((top = k), (best = good));
  }
  if (!best) return null;
  const bid = factorNext(g, best).sell;
  const limit = Math.floor((bid / (1 + HAUL_MARGIN)) * 10) / 10;
  const qty = Math.min(HAUL_MAX, Math.floor(purse / limit));
  if (qty < 1) return null;
  const had = a.bag[best] ?? 0;
  a.gold -= limit * qty;
  placeOrder(m, g.settlement, g.now, a.id, 'buy', best, limit, qty, false);
  const n = (a.bag[best] ?? 0) - had;
  return n > 0 ? { good: best, n, floor: Math.ceil(limit * (1 + UNIT_MARGIN)) } : null;
}

/**
 * At the counter: sell the road goods, buy the Reach goods (each unit while it still clears UNIT_MARGIN). Returns what
 * went either way.
 */
function trade(g: Game, rt: HaulRuntime, a: AgentState, cargo: Cargo | null): { sold: number; soldGood: string | null; soldAt: number; bought: number; good: string | null; at: number; town: number } {
  const res = { sold: 0, soldGood: null as string | null, soldAt: 0, bought: 0, good: null as string | null, at: 0, town: 0 };
  const og = cargo?.good ?? outLane(g, a);
  if (og) {
    const q = factorNext(g, og);
    // the cargo bought for the road (what it cost, a margin on top), else their own spare (what they think it's worth)
    const floor = cargo ? cargo.floor : Math.ceil(worth(a, og, q.town) * (1 + UNIT_MARGIN));
    const n0 = cargo ? Math.min(cargo.n, a.bag[og] ?? 0) : Math.min(HAUL_MAX, (a.bag[og] ?? 0) - KEEP_OWN);
    const g0 = a.gold;
    const n = factorSell(g, og, n0, SCORCH_ID, a, floor);
    if (n) {
      Object.assign(res, { sold: n, soldGood: og, soldAt: Math.round((a.gold - g0) / n) });
      rt.sold += n;
      rt.got += a.gold - g0;
    }
  }
  const ig = inLane(g, a);
  if (ig) {
    const q = factorNext(g, ig);
    const cap = Math.floor((Math.min(q.town, worth(a, ig, q.town)) * (1 - MARKET_TAX)) / (1 + UNIT_MARGIN));
    const g0 = a.gold;
    const afford = Math.max(0, a.gold - KEEP_GOLD);
    const n = factorBuy(g, ig, Math.min(HAUL_MAX, Math.floor(afford / q.buy)), SCORCH_ID, a, cap);
    if (n) {
      Object.assign(res, { bought: n, good: ig, at: Math.round((g0 - a.gold) / n), town: Math.round(q.town) });
      rt.bought += n;
      rt.spent += g0 - a.gold;
    }
  }
  return res;
}

/** From sim.update (live): now and then a Reach-level adventurer idling in town weighs a haul and sets off. */
export function haulSimTick(g: Game) {
  const st = counter(g);
  if (!st || g.sim.isQuiet) return;
  const rt = haulRuntime(g);
  if (g.now < rt.nextAt) return;
  rt.nextAt = g.now + rt.r.range(HAUL_GAP[0], HAUL_GAP[1]);
  for (const [id] of rt.hauls) {
    const a = g.sim.byId(id);
    if (!a || !a.online || a.task.ref !== HAUL_REF) rt.hauls.delete(id);
  }
  // one look at the realm's idle hands in town (no per-frame work: once a few minutes), then a few of them weigh it
  const cand: AgentState[] = [];
  for (const a of g.s.agents) {
    if (!a.online || a.hp <= 0 || a.task.kind !== 'idle' || rt.hauls.has(a.id)) continue;
    if (!free(g, a) || !g.world.inTown(a.x, a.y) || g.sim.combatLevel(a) < HAUL_LEVEL) continue;
    cand.push(a);
  }
  let a: AgentState | null = null;
  let out: string | null = null;
  let home: string | null = null;
  let flat: AgentState | null = null;
  let cargo: Cargo | null = null;
  for (let k = 0; k < WEIGH && cand.length; k++) {
    const i = rt.r.int(0, cand.length - 1);
    const b = cand[i];
    cand[i] = cand[cand.length - 1];
    cand.pop();
    out = outLane(g, b);
    home = inLane(g, b);
    if (out || home || (cargo = stock(g, b))) {
      if (cargo) out = cargo.good;
      a = b;
      break;
    }
    if (!flat && b.gold >= HAUL_GOLD) flat = b;
  }
  if (!a) {
    // the board has been hauled flat: one who had the gold says so (a real look at the real board)
    const d = flat && driedLane(g);
    if (flat && d) {
      rt.dry++;
      say(g, rt, flat, 'dry', { mat: MAT[d].name });
    }
    return;
  }
  if (!g.sim.walk(a, st.x, st.y) && !g.sim.walk(a, st.x, st.y + 1)) return;
  a.task = { kind: 'idle', ref: HAUL_REF, until: g.now + TRIP_FOR, tx: st.x, ty: st.y };
  if (!out && !cargo && home) {
    // the Reach lane is open: take a load of road goods along if the book has some cheap enough
    cargo = stock(g, a);
    if (cargo) out = cargo.good;
  }
  rt.hauls.set(a.id, { phase: 'out', cargo, out, home, n: 0 });
  rt.trips++;
  if (out) say(g, rt, a, 'depart', { mat: MAT[out].name });
}

/** An adventurer's idle step on a haul (task.ref HAUL_REF): walk out, trade at the counter, walk home, then trade in town. */
export function haulAct(g: Game, a: AgentState) {
  const st = counter(g);
  const art = g.sim.rt.get(a.id);
  const rt = haulRuntime(g);
  const h = rt.hauls.get(a.id);
  if (!st || !art || !h) {
    rt.hauls.delete(a.id);
    a.task = { kind: 'idle', until: 0 };
    return;
  }
  if (art.path.length || art.think > 0) return;
  if (h.phase === 'out') {
    if (dist(a.x, a.y, st.x + 0.5, st.y + 0.5) > 3) {
      art.think = 3;
      if (!g.sim.walk(a, st.x, st.y) && !g.sim.walk(a, st.x, st.y + 1)) (rt.hauls.delete(a.id), (a.task = { kind: 'idle', until: 0 }));
      return;
    }
    const t = trade(g, rt, a, h.cargo);
    h.cargo = null;
    if (t.sold) say(g, rt, a, 'sold', { n: t.sold, mat: MAT[t.soldGood!].name, price: t.soldAt });
    if (t.bought) say(g, rt, a, 'bought', { n: t.bought, mat: MAT[t.good!].name, price: t.at, town: t.town });
    h.phase = 'home';
    h.home = t.good;
    h.n = t.bought;
    art.think = rt.r.range(3, 8);
    if (!g.sim.walk(a, TOWN_X, TOWN_Y)) (rt.hauls.delete(a.id), (a.task = { kind: 'idle', until: 0 }));
    return;
  }
  if (!g.world.inTown(a.x, a.y)) {
    art.think = 3;
    if (!g.sim.walk(a, TOWN_X, TOWN_Y)) (rt.hauls.delete(a.id), (a.task = { kind: 'idle', until: 0 }));
    return;
  }
  // home: the haul goes on the town's book (the ordinary trade at the post)
  rt.hauls.delete(a.id);
  if (h.home && h.n) say(g, rt, a, 'home', { n: h.n, mat: MAT[h.home].name });
  a.task = { kind: 'trade', until: g.now + 120 };
}

/** What the profile and the hover tag say a hauler is doing, or null. */
export function haulDoing(g: Game, a: AgentState): string | null {
  if (a.task.ref !== HAUL_REF) return null;
  const h = RUNTIME.get(g)?.hauls.get(a.id);
  if (!h) return null;
  if (h.phase === 'home') return h.home ? fill(HAUL_DOING.home, { mat: MAT[h.home].name }) : 'Walking home from ' + SCORCH_SHORT;
  const st = counter(g);
  if (st && dist(a.x, a.y, st.x + 0.5, st.y + 0.5) <= 3) return HAUL_DOING.trade;
  return h.out ? fill(HAUL_DOING.outWith, { mat: MAT[h.out].name }) : HAUL_DOING.out;
}

/** Offline catch-up: a haul now and then, resolved on the spot (the goods go on the town book with their next trade). */
export function haulCoarse(g: Game, step: number) {
  if (!counter(g)) return;
  const rt = haulRuntime(g);
  rt.coarse += step;
  while (rt.coarse >= COARSE_HAUL_EVERY) {
    rt.coarse -= COARSE_HAUL_EVERY;
    // one random online Reach-level adventurer with gold (a few tries, no scan of the whole realm)
    const ags = g.s.agents;
    if (!ags.length) return;
    for (let k = 0; k < 6; k++) {
      const a = ags[rt.r.int(0, ags.length - 1)];
      if (!a.online || g.sim.combatLevel(a) < HAUL_LEVEL) continue;
      const t = trade(g, rt, a, outLane(g, a) ? null : stock(g, a));
      if (t.sold || t.bought) rt.coarseHauls++;
      break;
    }
  }
}
