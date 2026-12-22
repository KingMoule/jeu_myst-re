import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { MAT } from '../data/items';
import { BARTER_BOUGHT_LINES, BARTER_SOLD_LINES } from '../data/camptales';
import { STALL_BARTER_BOUGHT_LINES, STALL_BARTER_SOLD_LINES } from '../data/homestead';
import { refOf } from './actor';
import { adjustBond, affinity, RIVAL } from './bonds';
import type { Game } from './game';
import { addMat, canAddMat, countMat, removeMat } from './inventory';
import { croftWalkRuntime, STALL_SITE, stallBarterers, stallStand } from './croftguests';
import { campNight, roadCamps, type RoadCamp } from './roadcamps';
import type { AgentState } from './state';

/**
 * Adventurers × map 5: campfire barter. Standing by a lit road camp, the player can trade goods directly with the
 * campers, each at their own belief: a camper sells from their bag a little over what they think it is worth and buys
 * what the player carries a little under it, out of part of their purse. Gold and goods only change hands between the
 * player and the camper (nothing is created or destroyed, so no ledger line); the trade feeds the camper's beliefs and
 * bond through Sim.onTrade like a market fill, and the camper speaks of it once per fire.
 *
 * Saved: nothing. Per-camp state lives on the runtime RoadCamp.
 */

/** The player must stand this close (tiles) to the fire to barter; a click this close to the fire opens it. */
export const BARTER_RANGE = 3.2;
export const BARTER_CLICK = 1.1;
/** A camper sells at belief × ASK and buys at belief × BID. */
export const BARTER_ASK = 1.12;
export const BARTER_BID = 0.88;
/** A camper sells at most half a stack it carries (they keep some for the road), at most this many per trade. */
export const BARTER_MAX_QTY = 10;
/** A camper spends at most this share of their purse on one trade. */
export const BARTER_PURSE = 0.4;
/** Rows of each list. */
const ROWS = 6;
/** Bond: a first trade at a fire (on top of the market's trade bond). */
export const BOND_BARTER = 1;

export interface BarterOffer {
  agent: AgentState;
  mat: string;
  /** Price per unit (whole gold). */
  unit: number;
  /** At most this many in one trade. */
  max: number;
}

export interface BarterBook {
  /** The fire (null at the croft's gate stall, site STALL_SITE: Adventurers × map 8). */
  camp: RoadCamp | null;
  /** Where (the camp's road, or the croft's gate stall) and the spot the player must stay near. */
  place: string;
  x: number;
  y: number;
  /** Who has already traded with the player here (their first trade bonds and gets a word). */
  bartered: Set<string>;
  /** What campers sell to the player. */
  sells: BarterOffer[];
  /** What campers would buy from the player. */
  buys: BarterOffer[];
}

const near = (g: Game, c: { x: number; y: number }, r: number) => dist(g.p.x, g.p.y, c.x, c.y) <= r;

/** Campers at a fire who can trade right now: online, by the fire, not rivals of the player. */
export function barterCampers(g: Game, c: RoadCamp): AgentState[] {
  const out: AgentState[] = [];
  for (const id of c.members) {
    const a = g.sim.byId(id);
    if (!a || !a.online || dist(a.x, a.y, c.x, c.y) > 3) continue;
    if (affinity(a, refOf(g)) <= RIVAL) continue;
    out.push(a);
  }
  return out;
}

/** A lit camp whose fire is near (wx, wy), for a click. */
export function campFireAt(g: Game, wx: number, wy: number): RoadCamp | null {
  if (g.delve || !campNight(g.wallClock())) return null;
  for (const c of roadCamps(g)) if (c.lit > 0 && dist(c.x, c.y, wx, wy) <= BARTER_CLICK) return c;
  return null;
}

/** The camp the player may barter at now (by its site), or null. */
export function barterCamp(g: Game, site: number): RoadCamp | null {
  if (g.delve) return null;
  const c = roadCamps(g).find((k) => k.site === site);
  if (!c || !(c.lit > 0) || !campNight(g.wallClock()) || !near(g, c, BARTER_RANGE)) return null;
  return barterCampers(g, c).length ? c : null;
}

/** What the campers at a fire offer and want (best prices first), or null when there is no barter here. */
export function barterBook(g: Game, site: number): BarterBook | null {
  if (site === STALL_SITE) return stallBook(g);
  const camp = barterCamp(g, site);
  if (!camp) return null;
  return { camp, place: camp.road, x: camp.x, y: camp.y, bartered: (camp.bartered ??= new Set()), ...barterOffers(g, barterCampers(g, camp)) };
}

/**
 * Adventurers × map 8: the same book at the croft's gate stall, with the guests (and growers) looking it over while
 * the player stands by (croftguests.ts stallBarterers). Null when nobody there will trade.
 */
function stallBook(g: Game): BarterBook | null {
  const s = stallStand(g);
  if (!s || g.delve || dist(g.p.x, g.p.y, s[0] + 0.5, s[1] + 0.5) > BARTER_RANGE) return null;
  const who = stallBarterers(g).filter((a) => affinity(a, refOf(g)) > RIVAL);
  if (!who.length) return null;
  return { camp: null, place: 'the gate stall', x: s[0] + 0.5, y: s[1] + 0.5, bartered: croftWalkRuntime(g).bartered, ...barterOffers(g, who) };
}

/** What these adventurers would sell the player and buy off them, each at their own belief (best first). */
export function barterOffers(g: Game, who: AgentState[]): { sells: BarterOffer[]; buys: BarterOffer[] } {
  const sells = new Map<string, BarterOffer>();
  const buys = new Map<string, BarterOffer>();
  for (const a of who) {
    for (const m in a.bag) {
      const have = a.bag[m];
      const b = a.beliefs[m];
      if (!MAT[m] || !(b > 0) || have < 2) continue;
      const unit = Math.max(1, Math.ceil(b * BARTER_ASK));
      const max = Math.min(BARTER_MAX_QTY, Math.floor(have / 2));
      const cur = sells.get(m);
      if (max >= 1 && (!cur || unit < cur.unit)) sells.set(m, { agent: a, mat: m, unit, max });
    }
    const held = new Set<string>();
    for (const e of g.p.inv) if (e && e.kind === 'mat' && MAT[e.id]) held.add(e.id);
    for (const m of held) {
      const b = a.beliefs[m];
      if (!(b > 0)) continue;
      const unit = Math.max(1, Math.floor(b * BARTER_BID));
      const max = Math.min(BARTER_MAX_QTY, countMat(g.p.inv, m), Math.floor((a.gold * BARTER_PURSE) / unit));
      const cur = buys.get(m);
      if (max >= 1 && (!cur || unit > cur.unit)) buys.set(m, { agent: a, mat: m, unit, max });
    }
  }
  const order = (l: BarterOffer[], by: (o: BarterOffer) => number) => l.sort((x, y) => by(y) - by(x) || (x.mat < y.mat ? -1 : 1)).slice(0, ROWS);
  return {
    sells: order([...sells.values()], (o) => MAT[o.mat].tier * 100 - o.unit / 1000),
    buys: order([...buys.values()], (o) => o.unit * o.max),
  };
}

export type BarterResult = 'ok' | 'gone' | 'gold' | 'room' | 'stock';

function afterTrade(g: Game, book: BarterBook, a: AgentState, mat: string, q: number, total: number, sold: boolean) {
  const first = !book.bartered.has(a.id);
  book.bartered.add(a.id);
  if (first) adjustBond(a, refOf(g), BOND_BARTER);
  g.emit('gold');
  g.emit('inv');
  if (first && !g.sim.isQuiet) {
    const r = new RNG((Math.floor(g.now * 7) ^ a.id.length ^ q) >>> 0);
    const line = r.pick(book.camp ? (sold ? BARTER_SOLD_LINES : BARTER_BOUGHT_LINES) : sold ? STALL_BARTER_SOLD_LINES : STALL_BARTER_BOUGHT_LINES);
    const vars: Record<string, string | number> = { p: g.p.name, q, mat: MAT[mat].name, gold: total };
    let t = line;
    for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
    a.lastChat = g.now;
    g.sim.queueLine(a.name, t, r.range(0.6, 1.6));
  }
}

/** Buy `q` of `mat` from camper `agentId` at the fire `site`, at their asking price. */
export function barterBuy(g: Game, site: number, agentId: string, mat: string, q: number): BarterResult {
  const book = barterBook(g, site);
  const o = book?.sells.find((x) => x.agent.id === agentId && x.mat === mat);
  if (!book || !o) return 'gone';
  q = Math.floor(q);
  if (!(q >= 1) || q > o.max) return 'stock';
  const total = o.unit * q;
  if (g.p.gold < total) return 'gold';
  if (!canAddMat(g.p.inv, mat, q)) return 'room';
  const a = o.agent;
  a.bag[mat] -= q;
  if (a.bag[mat] <= 0) delete a.bag[mat];
  addMat(g.p.inv, mat, q);
  g.p.gold -= total;
  a.gold += total;
  g.sim.onTrade(mat, o.unit, q, refOf(g), a.id);
  afterTrade(g, book, a, mat, q, total, true);
  g.act('buy', mat, q, book.camp ? 'barter' : 'stall');
  return 'ok';
}

/** Sell `q` of `mat` to camper `agentId` at the fire `site`, at their bid. */
export function barterSell(g: Game, site: number, agentId: string, mat: string, q: number): BarterResult {
  const book = barterBook(g, site);
  const o = book?.buys.find((x) => x.agent.id === agentId && x.mat === mat);
  if (!book || !o) return 'gone';
  q = Math.floor(q);
  if (!(q >= 1) || q > o.max) return 'stock';
  const total = o.unit * q;
  const a = o.agent;
  if (a.gold < total) return 'gold';
  if (!removeMat(g.p.inv, mat, q)) return 'stock';
  a.bag[mat] = (a.bag[mat] ?? 0) + q;
  a.gold -= total;
  g.p.gold += total;
  g.p.stats.goldEarned += total;
  g.sim.onTrade(mat, o.unit, q, a.id, refOf(g));
  afterTrade(g, book, a, mat, q, total, false);
  g.act('sell', mat, q, book.camp ? 'barter' : 'stall');
  return 'ok';
}
