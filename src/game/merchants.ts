import { TRAP_TIERS } from '../data/trapping';
import type { RNG } from '../core/rng';
import { MAT, NODE_DEFS } from '../data/items';
import type { Personality } from '../data/names';
import { RECIPES } from '../data/recipes';
import { SKILLS, levelForXp } from '../data/skills';
import type { Game } from './game';
import { MARKET_TAX, avgPrice, bestAsk, cancelOrder, ordersFor, placeOrder } from './market';
import type { Sim } from './sim';
import type { AgentState, GameState } from './state';

/**
 * Callings & corners.
 * 1) Specialization drift: every adventurer keeps a decaying tally of where their gold really comes from
 *    (monster gold, selling what they gathered, selling what they crafted, reselling what they bought).
 *    After a day or more of evidence, someone who lives off a different calling than their own takes it up.
 * 2) Market corners: now and then the richest merchant online quietly buys up the cheap asks of one T1-T3
 *    material, sits on the stock, then relists it at a markup. If the post floods with cheap supply (other
 *    adventurers or the player) or nobody pays, they dump the stock at a loss. One corner at a time, capped budget,
 *    long cooldowns, and every coin moves through the order book (no new faucet).
 */

// ---------------------------------------------------------------- specialization drift
export type Calling = 'f' | 'g' | 'c' | 't';
export interface AgentSpec {
  /** Decayed gold earned per calling: fighting, gathering, crafting, trading (reselling). */
  f: number;
  g: number;
  c: number;
  t: number;
  /** Tracking start and last decay time. */
  since: number;
  d: number;
  /** Units bought on the market and not yet resold (bounded). */
  held?: Record<string, number>;
  /** Former calling, the noun it was known by, and when the change happened. */
  was?: Personality;
  wasAs?: string;
  at?: number;
}

export const DRIFT_MIN_TRACK = 86400;
export const DRIFT_COOLDOWN = 3 * 86400;
export const DRIFT_MIN_TOTAL = 600;
export const DRIFT_SHARE = 0.62;
const DRIFT_HALF = 3 * 86400;
const HELD_CAP = 10;
/**
 * Perf 4d: buyers' holdings ledgers onTrade last left settled (every value a finite number), with an upper bound on how
 * many lines they hold. The other writers only shrink or delete lines (a resale, a loaded save's repair on new
 * objects), so the bound only grows stale upward, and on a settled ledger a trade that grows a held line, or adds one
 * while there is room, leaves the trim pass nothing to do: it is skipped.
 */
const settledHeld = new WeakMap<Record<string, number>, number>();

const HOME: Record<Personality, Calling> = { grinder: 'f', hunter: 'f', casual: 'f', gatherer: 'g', crafter: 'c', merchant: 't' };
const TARGET: Record<Calling, Personality> = { f: 'grinder', g: 'gatherer', c: 'crafter', t: 'merchant' };
const GATHERED = new Set([...NODE_DEFS.map((n) => n.yields), ...TRAP_TIERS.map((t) => t.good)]);
const CRAFTED = new Set(RECIPES.filter((r) => r.outMat).map((r) => r.outMat!.id));
const SKILL_NOUN: Record<string, string> = {
  logging: 'woodcutter',
  mining: 'miner',
  fishing: 'fisher',
  herbalism: 'herbalist',
  trapping: 'trapper',
  smithing: 'smith',
  cooking: 'cook',
  woodcraft: 'woodworker',
  alchemy: 'alchemist',
  enchanting: 'enchanter',
  talismanry: 'carver',
  leatherwork: 'tanner',
};

/** What an adventurer would be called in their current trade ("miner", "trader", ...). */
export function callingNoun(a: AgentState): string {
  const p = a.personality;
  if (p === 'grinder') return 'fighter';
  if (p === 'hunter') return 'hunter';
  if (p === 'casual') return 'wanderer';
  if (p === 'merchant') return 'trader';
  const kind = p === 'gatherer' ? 'gathering' : 'crafting';
  let best = '';
  let bl = -1;
  for (const s of SKILLS) {
    if (s.kind !== kind) continue;
    const l = levelForXp(a.xp[s.id] ?? 0);
    if (l > bl) (bl = l), (best = s.id);
  }
  return SKILL_NOUN[best] ?? (p === 'gatherer' ? 'gatherer' : 'artisan');
}

const article = (w: string) => (/^[aeiou]/i.test(w) ? 'an' : 'a');
/** "Once a miner, now a trader" (profile line), or null if they never changed calling. */
export function callingHistory(a: AgentState): string | null {
  const sp = a.spec;
  if (!sp?.wasAs) return null;
  const now = callingNoun(a);
  return `Once ${article(sp.wasAs)} ${sp.wasAs}, now ${article(now)} ${now}`;
}

const fin = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function ensureSpec(a: AgentState, now: number): AgentSpec {
  const sp = (a.spec ??= { f: 0, g: 0, c: 0, t: 0, since: now, d: now });
  sp.f = Math.max(0, fin(sp.f));
  sp.g = Math.max(0, fin(sp.g));
  sp.c = Math.max(0, fin(sp.c));
  sp.t = Math.max(0, fin(sp.t));
  sp.since = fin(sp.since, now);
  sp.d = fin(sp.d, now);
  return sp;
}

/** Fix up a loaded save (called from migrate): drop malformed merchant data instead of letting NaN spread. */
export function sanitizeMerchants(raw: any) {
  for (const a of raw.agents ?? []) {
    if (a.spec === undefined) continue;
    if (!a.spec || typeof a.spec !== 'object') {
      delete a.spec;
      continue;
    }
    const now = fin(raw.time);
    const sp = ensureSpec(a, now);
    // times saved ahead of the world clock would freeze decay and drift for good
    sp.since = Math.min(sp.since, now);
    sp.d = Math.min(sp.d, now);
    if (sp.at !== undefined) sp.at = Number.isFinite(sp.at) ? Math.min(sp.at, now) : undefined;
    if (a.spec.held && typeof a.spec.held === 'object') {
      for (const k of Object.keys(a.spec.held)) if (!MAT[k] || !(a.spec.held[k] > 0)) delete a.spec.held[k];
    } else delete a.spec.held;
  }
  const c = raw.corners;
  if (c === undefined) return;
  if (!c || typeof c !== 'object') return void delete raw.corners;
  if (!Number.isFinite(c.nextAt)) c.nextAt = 0;
  if (!Array.isArray(c.log)) c.log = [];
  const k = c.active;
  if (k && (typeof k !== 'object' || !MAT[k.mat] || !['buy', 'hold', 'sell'].includes(k.phase) || ![k.stock, k.spent, k.bought, k.base, k.budget, k.until].every(Number.isFinite))) delete c.active;
  // secondary counters: reset rather than drop the corner (its stock is held off the bag)
  else if (k) for (const f of ['listed', 'listPrice', 'listAt', 'sold', 'revenue', 'start']) if (!Number.isFinite(k[f])) k[f] = f === 'start' ? fin(raw.time) : 0;
}

// ---------------------------------------------------------------- corners
export interface Corner {
  mat: string;
  /** Agent id and name (name kept for the story if they leave). */
  by: string;
  name: string;
  phase: 'buy' | 'hold' | 'sell';
  start: number;
  until: number;
  /** Gold set aside, gold spent, units bought. */
  budget: number;
  spent: number;
  bought: number;
  /** Units held off the book. */
  stock: number;
  /** Units resting on the book as asks, and their price. */
  listed: number;
  listPrice: number;
  listAt: number;
  /** Average price before the corner began. */
  base: number;
  sold: number;
  revenue: number;
  gossip?: boolean;
}
export interface CornerLog {
  t: number;
  name: string;
  mat: string;
  qty: number;
  profit: number;
  ok: boolean;
  /** Why it ended: sold out, flooded, or ran out of buyers. */
  why: 'sold' | 'flood' | 'stale';
}
export interface CornersSave {
  active?: Corner;
  nextAt: number;
  log: CornerLog[];
}

export const CORNER_BUDGET_CAP = 4000;
export const CORNER_BUDGET_SHARE = 0.3;
export const CORNER_MIN_GOLD = 2500;
export const CORNER_BUY_TIME = 1800;
export const CORNER_HOLD_TIME = 900;
export const CORNER_SELL_TIME = 3600;
/** Pause between two corners (one at a time, realm-wide). */
export const CORNER_COOLDOWN: [number, number] = [5 * 3600, 9 * 3600];
const CORNER_RETRY = 1200;
const CORNER_MIN_STOCK = 12;
/** Never hold more than this many units of one material. */
export const CORNER_MAX_STOCK = 250;
/** Asks are bought only up to this multiple of the pre-corner price. */
const CORNER_BUY_CAP = 1.3;
const CORNER_MARKUP: [number, number] = [1.55, 1.9];
const LOG_CAP = 6;
const CORNERABLE = /^(ore|bar|log|plank|fish|herb)_/;

export function cornerable(mat: string): boolean {
  const m = MAT[mat];
  return !!m && m.tier >= 1 && m.tier <= 3 && CORNERABLE.test(mat);
}

export function ensureCorners(s: GameState): CornersSave {
  const c = (s.corners ??= { nextAt: s.time + CORNER_RETRY, log: [] });
  if (!Array.isArray(c.log)) c.log = [];
  if (!Number.isFinite(c.nextAt)) c.nextAt = s.time + CORNER_RETRY;
  return c;
}

const GOSSIP_BUY = ['who is buying every {mat} on the post?? asks are empty', 'someone is hoovering up all the {mat}', 'tried to buy {mat}, nothing left under {price}g. weird', 'all the cheap {mat} vanished in like an hour'];
const RELIST = ['WTS {mat}, {price}g ea. I have plenty ;)', '{mat} for sale, {price}g each. only stock in town', 'need {mat}? {price}g. take it or leave it'];
const GOSSIP_RELIST = ['{name} bought out the {mat} and now wants {price}g each lol', 'so {name} is the one sitting on all the {mat}', 'not paying {name} {price}g for {mat}. I will mine it myself'];
const WIN = ['pleasure doing business', 'buy low, sell high. easy', 'thanks for the coin, realm'];
const LOSE_SELF = ['never again. {mat} can rot', 'ok that went badly', 'who flooded the {mat} market. was it you'];
const LOSE_GOSSIP = ['lol {name} tried to corner {mat} and got flooded', 'rip {name}, {mat} is cheap again', 'cheap {mat} again, thanks {name}'];
const DRIFT_LINES: Record<Personality, string[]> = {
  merchant: ['honestly the post pays more than {was} work ever did. trader now', 'buying and reselling beats being a {was}. call me a trader'],
  gatherer: ['gave up the {was} life. the veins and pools pay better', 'more coin from gathering than from being a {was}. switching'],
  crafter: ['I make more at the bench than I ever did as a {was}', 'crafting pays the bills now. retired {was}'],
  grinder: ['monster gold beats being a {was}. back to the blade', 'turns out I am a fighter, not a {was}'],
  hunter: [],
  casual: [],
};

export class Merchants {
  constructor(
    private g: Game,
    private sim: Sim,
    private r: RNG,
  ) {}

  private fill(t: string, vars: Record<string, string | number>) {
    for (const [k, v] of Object.entries(vars)) t = t.split(`{${k}}`).join(String(v));
    return t;
  }
  private speak(a: AgentState | undefined, lines: string[], vars: Record<string, string | number>, channel: 'world' | 'trade' = 'trade') {
    if (!a || !a.online || this.sim.isQuiet || !lines.length) return;
    a.lastChat = this.g.now;
    this.g.say(a.name, this.fill((this.r.pick(lines), this.sim.chatter.own(lines)), vars), channel);
  }
  private bystander(exclude: string): AgentState | undefined {
    const on = this.sim.online().filter((x) => x.id !== exclude);
    return on.length ? this.r.pick(on) : undefined;
  }

  // ------------------------------------------------------------ drift
  /** Real gold earned by an adventurer, attributed to a calling. */
  earn(a: AgentState, k: Calling, gold: number) {
    if (!(gold > 0) || !Number.isFinite(gold)) return;
    const sp = ensureSpec(a, this.g.now);
    sp[k] += gold;
  }

  /** Every order-book trade (live and offline). (Perf 3f: the sim passes the two adventurers it already looked up.) */
  onTrade(mat: string, price: number, q: number, buyer: string, seller: string, b = this.sim.byId(buyer), s = this.sim.byId(seller)) {
    const gross = price * q;
    if (!(gross > 0) || !Number.isFinite(gross)) return;
    if (b) {
      const h = (ensureSpec(b, this.g.now).held ??= {});
      // perf 4d: a settled ledger (see settledHeld) that keeps its count, or has room for a new line, has nothing to trim
      const old = h[mat];
      const known = settledHeld.get(h);
      const line = typeof old === 'number';
      if (known !== undefined && (line ? true : old === undefined && known < HELD_CAP)) {
        h[mat] = (old ?? 0) + q;
        if (!line) settledHeld.set(h, known + 1);
      } else {
        h[mat] = (old ?? 0) + q;
        // (perf 3e: counted in place; one over the cap, the usual case, drops the first smallest holding, exactly what
        // the stable sort below would drop; anything odd takes the sort)
        let n = 0;
        let low: string | undefined;
        let lv = Infinity;
        let odd = false;
        // (perf 3f: the key list rather than for-in, as in adjustBond)
        const ks = Object.keys(h);
        for (let i = 0; i < ks.length; i++) {
          const k = ks[i];
          n++;
          const x = h[k];
          if (!Number.isFinite(x)) odd = true;
          else if (x < lv) {
            lv = x;
            low = k;
          }
        }
        if (n === HELD_CAP + 1 && !odd && low !== undefined) delete h[low];
        else if (n > HELD_CAP) {
          const keys = Object.keys(h);
          keys.sort((x, y) => h[x] - h[y]);
          for (const k of keys.slice(0, keys.length - HELD_CAP)) delete h[k];
        }
        if (!odd) settledHeld.set(h, Math.min(n, HELD_CAP));
      }
    }
    if (s) {
      const sp = ensureSpec(s, this.g.now);
      const resold = Math.min(q, sp.held?.[mat] ?? 0);
      if (resold > 0) {
        sp.held![mat] -= resold;
        if (sp.held![mat] <= 0) delete sp.held![mat];
        this.earn(s, 't', price * resold);
      }
      const rest = (q - resold) * price;
      if (rest > 0) this.earn(s, CRAFTED.has(mat) ? 'c' : GATHERED.has(mat) ? 'g' : 'f', rest);
    }
    const k = ensureCorners(this.g.s).active;
    if (k && k.phase === 'sell' && seller === k.by && mat === k.mat) {
      const n = Math.min(q, k.listed);
      k.listed -= n;
      k.sold += n;
      k.revenue += price * n * (1 - MARKET_TAX);
    }
  }

  /** On login (live or offline): old tallies decay; a long, clear lean toward another calling changes it. */
  onLogin(a: AgentState): boolean {
    const now = this.g.now;
    const sp = ensureSpec(a, now);
    const f = Math.pow(0.5, Math.max(0, now - sp.d) / DRIFT_HALF);
    sp.f *= f;
    sp.g *= f;
    sp.c *= f;
    sp.t *= f;
    sp.d = now;
    return this.checkDrift(a);
  }

  checkDrift(a: AgentState): boolean {
    const now = this.g.now;
    const sp = ensureSpec(a, now);
    if (now - sp.since < DRIFT_MIN_TRACK || (sp.at !== undefined && now - sp.at < DRIFT_COOLDOWN)) return false;
    const total = sp.f + sp.g + sp.c + sp.t;
    if (total < DRIFT_MIN_TOTAL) return false;
    let best: Calling = 'f';
    for (const k of ['g', 'c', 't'] as Calling[]) if (sp[k] > sp[best]) best = k;
    if (sp[best] / total < DRIFT_SHARE || HOME[a.personality] === best) return false;
    const wasAs = callingNoun(a);
    const was = a.personality;
    a.personality = TARGET[best];
    const nowAs = callingNoun(a);
    sp.was = was;
    sp.wasAs = wasAs;
    sp.at = now;
    for (const k of ['f', 'g', 'c', 't'] as Calling[]) sp[k] *= 0.3;
    this.sim.recordDeed(a, `Once ${article(wasAs)} ${wasAs}, became ${article(nowAs)} ${nowAs}.`);
    this.speak(a, DRIFT_LINES[a.personality], { was: wasAs }, 'world');
    return true;
  }

  // ------------------------------------------------------------ corners
  /** Called every market tick (live) and each coarse step (offline). */
  tick() {
    const g = this.g;
    const s = g.s;
    const c = ensureCorners(s);
    const now = g.now;
    const k = c.active;
    if (!k) {
      if (now >= c.nextAt) this.tryStart(c);
      return;
    }
    const a = this.sim.byId(k.by);
    if (!a) {
      // the schemer left the realm: their stock leaves with them
      this.finish(c, k, undefined, 'stale');
      return;
    }
    // (out with a player on the realm: the scheme waits for them)
    if (this.sim.band?.has(a)) return;
    if (k.phase === 'buy') {
      if (a.online) this.buyUp(a, k);
      if (!k.gossip && k.bought >= 15) {
        k.gossip = true;
        this.speak(this.bystander(a.id), GOSSIP_BUY, { mat: MAT[k.mat].name, price: Math.round(k.base * 1.2) });
      }
      if (now >= k.until || k.budget - k.spent < k.base || k.bought >= CORNER_MAX_STOCK) {
        if (k.stock < CORNER_MIN_STOCK) {
          // not enough supply to matter: quietly keep what was bought
          this.release(a, k);
          c.active = undefined;
          c.nextAt = now + CORNER_RETRY * 3;
          return;
        }
        k.phase = 'hold';
        k.until = now + CORNER_HOLD_TIME;
      }
      return;
    }
    if (this.flooded(k)) return this.finish(c, k, a, 'flood');
    if (k.phase === 'hold') {
      if (now >= k.until) {
        k.phase = 'sell';
        k.until = now + CORNER_SELL_TIME;
        k.listAt = -1e9;
        this.relist(a, k);
        const p = Math.round(k.listPrice);
        this.speak(a, RELIST, { mat: MAT[k.mat].name, price: p });
        this.speak(this.bystander(a.id), GOSSIP_RELIST, { mat: MAT[k.mat].name, price: p, name: a.name }, 'world');
      }
      return;
    }
    // selling
    if (now - k.listAt >= 60 || this.sim.isQuiet) this.relist(a, k);
    if (k.stock + k.listed <= 0) return this.finish(c, k, a, 'sold');
    if (now >= k.until) return this.finish(c, k, a, 'stale');
  }

  /** Begin a corner if a rich merchant is around and some material has cheap supply to soak up. */
  private tryStart(c: CornersSave): Corner | null {
    const g = this.g;
    const now = g.now;
    const m = g.s.market;
    const rich = this.sim
      .online()
      .filter((x) => x.personality === 'merchant' && x.gold >= CORNER_MIN_GOLD)
      .sort((x, y) => y.gold - x.gold)[0];
    const fail = () => ((c.nextAt = now + CORNER_RETRY), null);
    if (!rich) return fail();
    const opts: { mat: string; base: number; cheap: number }[] = [];
    const mats = new Set(m.orders.filter((o) => o.side === 'sell' && cornerable(o.mat)).map((o) => o.mat));
    for (const mat of mats) {
      const base = avgPrice(m, mat, now, 7200);
      let cheap = 0;
      // (R2.1: the material's orders from the book's index, in book order, not the whole book once per material)
      for (const o of ordersFor(m, mat)) if (o.side === 'sell' && o.mat === mat && o.owner !== rich.id && o.price <= base * CORNER_BUY_CAP) cheap += o.qty;
      if (cheap >= CORNER_MIN_STOCK) opts.push({ mat, base, cheap });
    }
    if (!opts.length) return fail();
    const pick = this.r.weighted(opts, (o) => Math.sqrt(o.cheap * o.base));
    return this.start(c, rich, pick.mat);
  }

  start(c: CornersSave, a: AgentState, mat: string): Corner {
    const now = this.g.now;
    const base = Math.max(0.5, avgPrice(this.g.s.market, mat, now, 7200));
    const k: Corner = {
      mat,
      by: a.id,
      name: a.name,
      phase: 'buy',
      start: now,
      until: now + CORNER_BUY_TIME,
      budget: Math.floor(Math.min(CORNER_BUDGET_CAP, a.gold * CORNER_BUDGET_SHARE)),
      spent: 0,
      bought: 0,
      stock: 0,
      listed: 0,
      listPrice: 0,
      listAt: 0,
      base: Math.round(base * 100) / 100,
      sold: 0,
      revenue: 0,
    };
    c.active = k;
    return k;
  }

  /** Take every cheap ask from others, within the budget. Goods go into the corner's stock (off the bag). */
  buyUp(a: AgentState, k: Corner) {
    const g = this.g;
    const m = g.s.market;
    for (let i = 0; i < 25; i++) {
      const ask = bestAsk(m, k.mat);
      if (!ask || ask.owner === a.id || ask.price > k.base * CORNER_BUY_CAP) break;
      const left = Math.min(k.budget - k.spent, a.gold);
      const q = Math.min(ask.qty, Math.floor(left / ask.price), CORNER_MAX_STOCK - k.bought);
      if (q <= 0) break;
      const price = ask.price;
      const bag0 = a.bag[k.mat] ?? 0;
      a.gold -= price * q;
      const got = placeOrder(m, g.settlement, g.now, a.id, 'buy', k.mat, price, q, false);
      if (got <= 0) break;
      const moved = Math.min(got, (a.bag[k.mat] ?? 0) - bag0);
      a.bag[k.mat] = (a.bag[k.mat] ?? 0) - moved;
      if (a.bag[k.mat] <= 0) delete a.bag[k.mat];
      k.stock += moved;
      k.bought += got;
      k.spent += price * got;
    }
  }

  private costAvg(k: Corner) {
    return k.bought > 0 ? k.spent / k.bought : k.base;
  }

  /** Cheap supply from others piling up under the schemer's cost: the corner is broken. */
  private flooded(k: Corner): boolean {
    const lim = this.costAvg(k) * 0.9;
    let q = 0;
    for (const o of this.g.s.market.orders) if (o.side === 'sell' && o.mat === k.mat && o.owner !== k.by && o.price < lim) q += o.qty;
    return q >= Math.max(20, (k.stock + k.listed) * 0.8);
  }

  /** Pull resting asks back into the stock (so the agent's own market routine never reprices them). */
  private reclaim(a: AgentState, k: Corner) {
    const m = this.g.s.market;
    const mine = m.orders.filter((o) => o.owner === a.id && o.side === 'sell' && o.mat === k.mat);
    for (const o of mine) {
      const bag0 = a.bag[k.mat] ?? 0;
      cancelOrder(m, this.g.settlement, o.id);
      const back = Math.min(o.qty, (a.bag[k.mat] ?? 0) - bag0);
      a.bag[k.mat] -= back;
      if (a.bag[k.mat] <= 0) delete a.bag[k.mat];
      k.stock += back;
    }
    k.listed = 0;
  }

  /** Current asking price: starts at a markup and slides toward a thin margin as the selling window runs out. */
  askPrice(k: Corner): number {
    const cost = this.costAvg(k);
    const hi = Math.max(k.base * ((CORNER_MARKUP[0] + CORNER_MARKUP[1]) / 2), cost * 1.5);
    const lo = cost * 1.08;
    const f = Math.max(0, Math.min(1, 1 - (k.until - this.g.now) / CORNER_SELL_TIME));
    return Math.max(0.1, hi + (lo - hi) * f);
  }

  relist(a: AgentState, k: Corner) {
    const g = this.g;
    this.reclaim(a, k);
    if (k.stock <= 0) return;
    const price = Math.round(this.askPrice(k) * 10) / 10;
    const q = Math.min(k.stock, Math.max(5, Math.ceil(k.stock / 3)));
    k.stock -= q;
    k.listed = q;
    k.listPrice = price;
    k.listAt = g.now;
    // immediate fills are counted through onTrade (k.listed shrinks there)
    placeOrder(g.s.market, g.settlement, g.now, a.id, 'sell', k.mat, price, q);
  }

  /** Give the corner's remaining stock back to the agent's bag (their usual market routine sells it later). */
  private release(a: AgentState, k: Corner) {
    this.reclaim(a, k);
    if (k.stock > 0) a.bag[k.mat] = (a.bag[k.mat] ?? 0) + k.stock;
    k.stock = 0;
  }

  private finish(c: CornersSave, k: Corner, a: AgentState | undefined, why: CornerLog['why']) {
    const g = this.g;
    const now = g.now;
    const m = g.s.market;
    let left = 0;
    let dumpAt = 0;
    if (a) {
      this.reclaim(a, k);
      left = k.stock;
      k.stock = 0;
      if (left > 0) {
        // dump what is left just under the market (escrow is the corner's own stock)
        dumpAt = Math.max(0.1, Math.round(Math.min(avgPrice(m, k.mat, now, 1800), this.costAvg(k)) * 0.85 * 10) / 10);
        placeOrder(m, g.settlement, now, a.id, 'sell', k.mat, dumpAt, left);
      }
    }
    const profit = Math.round(k.revenue + left * dumpAt * (1 - MARKET_TAX) - k.spent);
    const ok = profit > 0;
    const log: CornerLog = { t: Math.round(now), name: k.name, mat: k.mat, qty: k.bought, profit, ok, why };
    c.log.push(log);
    if (c.log.length > LOG_CAP) c.log.splice(0, c.log.length - LOG_CAP);
    c.active = undefined;
    c.nextAt = now + this.r.range(CORNER_COOLDOWN[0], CORNER_COOLDOWN[1]);
    const mat = MAT[k.mat].name;
    if (a) {
      if (ok) this.sim.recordDeed(a, `Cornered the ${mat} market for ${profit}g profit.`);
      else this.sim.recordDeed(a, `Tried to corner ${mat} and ${profit < 0 ? `lost ${-profit}g` : 'barely broke even'}.`);
    }
    if (this.sim.isQuiet) return;
    if (ok) {
      const rest = left ? ` (the last ${left} went cheap)` : '';
      g.say('', `${k.name} cornered the ${mat} market: bought ${k.bought}, sold at a markup${rest}, and walked away ${profit}g richer.`, 'event', '#ffd700');
      this.speak(a, WIN, { mat }, 'trade');
    } else {
      const how = why === 'flood' ? 'the post flooded with cheap supply' : why === 'stale' && !a ? 'they left the realm' : 'nobody paid the markup';
      g.say('', `${k.name}'s grab on ${mat} collapsed — ${how}${left ? `; ${left} dumped at ${dumpAt}g` : ''}${profit < 0 ? ` (−${-profit}g)` : ''}.`, 'event', '#ff9a6a');
      this.speak(a, LOSE_SELF, { mat }, 'trade');
      this.speak(this.bystander(k.by), LOSE_GOSSIP, { mat, name: k.name }, 'world');
    }
  }
}

// ---------------------------------------------------------------- chronicle
/** Stories for the Realm Chronicle since time `from` (corners finished, callings changed). */
export function merchantStories(s: GameState, from: number): { stories: string[]; lead: { score: number; kind: 'corner' | 'cornerFail'; vars: Record<string, string | number> } | null } {
  const stories: string[] = [];
  let lead: ReturnType<typeof merchantStories>['lead'] = null;
  for (const l of s.corners?.log ?? []) {
    if (l.t < from || !MAT[l.mat]) continue;
    const mat = MAT[l.mat].name;
    if (l.ok) stories.push(`Corners — ${l.name} bought up ${l.qty} ${mat} and resold ${l.why === 'sold' ? 'it' : 'most of it'} at a markup, clearing ${l.profit}g.`);
    else stories.push(`Corners — ${l.name} tried to corner ${mat} but ${l.why === 'flood' ? 'cheap supply flooded the post' : 'buyers balked'}${l.profit < 0 ? `; the scheme cost ${-l.profit}g` : ''}.`);
    const score = 20 + Math.min(30, Math.abs(l.profit) / 40);
    if (!lead || score > lead.score) lead = { score, kind: l.ok ? 'corner' : 'cornerFail', vars: { Name: l.name, Mat: mat, gold: `${Math.abs(l.profit)}g` } };
  }
  const changed: string[] = [];
  for (const a of s.agents) {
    const d = a.deeds?.find((x) => x.t >= from && x.text.startsWith('Once '));
    if (d) changed.push(`${a.name} (${d.text.replace(/^Once (an? \w+), became (an? \w+)\.$/, '$1 → $2')})`);
  }
  if (changed.length) stories.push(`Callings — ${changed.slice(0, 3).join(', ')}${changed.length > 3 ? ` and ${changed.length - 3} more` : ''} took up a new trade.`);
  return { stories, lead };
}
