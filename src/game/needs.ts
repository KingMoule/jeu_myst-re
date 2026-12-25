import { RNG } from '../core/rng';
import { BASE, MAT, type Item } from '../data/items';
import { ZONES } from '../data/monsters';
import { RECIPES, craftedIlvl, type Recipe } from '../data/recipes';
import { levelForXp, type SkillId } from '../data/skills';
import { SOLO_REF, actorOf, isPlayerRef, refOf } from './actor';
import { adjustBond } from './bonds';
import { agentKnowsRecipe, qtyName, type HandInResult } from './contracts';
import { countMat, removeMat } from './inventory';
import { itemValue, makeItem, tierForIlvl } from './loot';
import { avgPrice, bestAsk } from './market';
import { LATE_IDS } from '../data/aims';
import { UNDERCROFT_IDS } from './cuttings';
import { isBroken } from './repair';
import { notAsked } from './bookfolk';
import { absentGoods, craftInputWants, isMason } from './sim';
import type { AgentState, GameState } from './state';
import type { Game } from './game';

/**
 * Needs v1 (docs/design/population2.md §6, ticket N7): adventurers pin what they really lack on the Contract Board.
 * A need is made only from the poster's own state (an outgrown piece of gear, an empty food bag before a hunt, a
 * crafter's missing input) and only when the market cannot cover it. The poster pays from
 * their own purse when it is filled: a transfer, never minted gold (no ledger line; the money supply is unchanged).
 * Other adventurers and the player fill needs; an unfilled one raises its pay 10% every 20 minutes, up to double, and
 * the board calls a shortage once one runs high. Every need names the hub where it is filled (v1: the town board).
 */

/**
 * (No stone kind: crags are cut with the Stonewright skill itself, so a mason never lacks stone they could not cut;
 * the rare raw-stone shortfall posts as inputs.)
 */
export type NeedKind = 'gear' | 'supplies' | 'inputs';

export interface Need {
  id: number;
  kind: NeedKind;
  /** Poster (agent id) and their name (kept for the board once they leave). */
  by: string;
  name: string;
  /** Where it is filled (HUB_NAMES key). */
  hub: string;
  /** Goods needs: the material and how many. */
  mat?: string;
  qty?: number;
  /** Gear needs: the base and the lowest item level that helps; `old` is the outgrown piece's item level. */
  base?: string;
  minIlvl?: number;
  old?: number;
  /** The real reason: the recipe output (inputs), the hunting ground (supplies), the outgrown piece (gear). */
  why?: string;
  /** Pay when posted (the current pay grows with time, needPay). */
  pay0: number;
  postedAt: number;
  expiresAt: number;
  /** Set once the board has called a shortage for it. */
  short?: boolean;
  /**
   * A quest role's Need (quests.ts, the quest id): reserved for the player. Adventurers leave it, it never expires or
   * comes down on its own while its poster is in the realm, and it does not count against the board's room; the quest
   * runner takes it down when the role moves on.
   */
  q?: string;
  /** S3.4b: whose quest it is, by ref; missing: the solo player's (`isReserved`, `roleNeed`). */
  to?: string;
}

/** A filled need, as the board remembers it. */
export interface NeedLog {
  t: number;
  name: string;
  title: string;
  /** Who filled it. */
  by: string;
  /** A player filled it: true for the solo player, else their ref (S3.4b). */
  you?: true | string;
  gold: number;
}

export interface NeedsState {
  open: Need[];
  nextId: number;
  log: NeedLog[];
  /** Lifetime counters (diag). */
  posted: number;
  bySim: number;
  byPlayer: number;
  expired: number;
  /** Withdrawn: the poster left, found it elsewhere, or could no longer pay. */
  gone: number;
  /** Gold moved poster -> filler, and the summed seconds from posting to filling. */
  gold: number;
  wait: number;
  kinds: Partial<Record<NeedKind, number>>;
  /** Needs filled, per kind (diag; optional in saves before it existed). */
  fills?: Partial<Record<NeedKind, number>>;
}

export const NEED_KINDS: NeedKind[] = ['gear', 'supplies', 'inputs'];
/** Notices the board holds, and per adventurer. */
export const NEED_CAP = 6;
export const NEEDS_PER_AGENT = 2;
export const NEED_LIFE = 4 * 3600;
/** Pay rises by RAISE_STEP every RAISE_EVERY seconds unfilled, up to RAISE_CAP times the posted pay. */
export const RAISE_EVERY = 1200;
export const RAISE_STEP = 0.1;
export const RAISE_CAP = 2;
/** The board calls a shortage when a need pays this much over its posted pay. */
export const SHORTAGE_AT = 1.5;
/** One online adventurer looks at what they lack about every POST_EVERY seconds of world time. */
export const POST_EVERY = 45;
/** Chance per open need per 5 s that an adventurer who can fill it does (doubled for a notice in shortage). */
export const LOOK_P = 0.006;
/** What the player earns from one need: at most PLAYER_PAY_MUL x the posted pay, and never more than PLAYER_PAY_MAX. */
export const PLAYER_PAY_MUL = 1.5;
export const PLAYER_PAY_MAX = 600;
/** Premium over the going price a poster offers for goods. */
export const PREMIUM = 1.25;
/** Opinion a poster gains of the player who filled their need. */
export const PLAYER_BOND = 5;
export const SIM_BOND = 2;
export const LOG_CAP = 4;
export const NEED_HUB = 'town';
export const HUB_NAMES: Record<string, string> = { town: `the ${ZONES[0].name} board` };
export const NEED_LABEL: Record<NeedKind, string> = { gear: 'Commission', supplies: 'Supplies', inputs: 'Inputs' };
const SHORT_COLOR = '#ffad5a';

const FOODS = ['food_minnow', 'food_trout', 'food_pike', 'food_glow'];
const HEAL_POTIONS = ['pot_heal_1', 'pot_heal_2', 'pot_heal_3', 'pot_heal_4'];
const GEAR_SLOTS = ['weapon', 'offhand', 'head', 'chest', 'legs', 'hands', 'feet'] as const;
const lv = (a: AgentState, s: SkillId) => levelForXp(a.xp[s] ?? 0);

/**
 * The needs' own random stream, seeded from the realm (runtime only): posting and filling never draw from the sim's
 * rng, so every other system's rolls stay as they were.
 */
const streams = new WeakMap<Game, RNG>();
export function needsRng(g: Game): RNG {
  let r = streams.get(g);
  if (!r) streams.set(g, (r = new RNG((g.s.seed ^ 0x6e656564) >>> 0)));
  return r;
}

/** The forge's and workbench's gear recipes by base (the pieces a commission can be made from). */
let gearBook: Map<string, Recipe[]> | null = null;
function gearRecipes(base: string): Recipe[] {
  if (!gearBook) {
    gearBook = new Map();
    for (const r of RECIPES) {
      if (!r.outGear || r.patron || !(r.id.startsWith('smith_') || r.id.startsWith('wood_'))) continue;
      const l = gearBook.get(r.outGear.base) ?? [];
      l.push(r);
      gearBook.set(r.outGear.base, l);
    }
  }
  return gearBook.get(base) ?? [];
}

export function newNeeds(): NeedsState {
  return { open: [], nextId: 1, log: [], posted: 0, bySim: 0, byPlayer: 0, expired: 0, gone: 0, gold: 0, wait: 0, kinds: {} };
}

/** The board's needs (created lazily: older saves have none). */
export function ensureNeeds(s: GameState): NeedsState {
  const C = s.contracts;
  if (!C.needs || typeof C.needs !== 'object' || !Array.isArray(C.needs.open)) C.needs = newNeeds();
  return C.needs;
}

/** The pay multiplier a need has reached: +10% per 20 minutes unfilled, at most double. */
export function needMul(n: Need, now: number): number {
  return Math.min(RAISE_CAP, 1 + RAISE_STEP * Math.floor(Math.max(0, now - n.postedAt) / RAISE_EVERY));
}

export function needPay(n: Need, now: number): number {
  return Math.round(n.pay0 * needMul(n, now));
}

/** What the player is paid (and the poster pays them): the rising pay, capped (adventurers keep the full 2x). */
export function playerPay(n: Need, now: number): number {
  return Math.min(needPay(n, now), Math.round(n.pay0 * PLAYER_PAY_MUL), PLAYER_PAY_MAX);
}

export function needTitle(n: Need): string {
  if (n.kind === 'gear') return `${BASE[n.base!]?.name ?? 'Gear'}, item level ${n.minIlvl}+`;
  return qtyName(n.mat!, n.qty!);
}

export function hubName(hub: string): string {
  return HUB_NAMES[hub] ?? HUB_NAMES[NEED_HUB];
}

/** The going price of a material, as a poster reckons it. */
function unitPrice(g: Game, id: string): number {
  const base = MAT[id].baseValue;
  return Math.max(base * 0.8, avgPrice(g.s.market, id, g.now, 7200) || base);
}

/** Can the market cover it at a fair price? Then there is no need to post. */
function buyable(g: Game, id: string, unit: number): boolean {
  const ask = bestAsk(g.s.market, id);
  return !!ask && ask.price <= unit * 1.15;
}

function zoneFor(cl: number): string {
  let z = ZONES[1];
  for (const x of ZONES) if (x.id > 0 && cl >= x.minLevel) z = x;
  return z.name;
}

function goods(g: Game, a: AgentState, kind: NeedKind, mat: string, qty: number, why: string): Need | null {
  const pay0 = Math.max(5, Math.round(qty * unitPrice(g, mat) * PREMIUM));
  if (!(a.gold >= pay0 * RAISE_CAP + 50)) return null;
  return { id: 0, kind, by: a.id, name: a.name, hub: NEED_HUB, mat, qty, why, pay0, postedAt: g.now, expiresAt: g.now + NEED_LIFE };
}

/** A fighter out of the food or draughts the vendor does not sell, and nobody has on the book. */
function suppliesNeed(g: Game, a: AgentState): Need | null {
  const cl = lv(a, 'combat');
  const tier = Math.min(4, Math.max(1, tierForIlvl(cl)));
  const food = FOODS[tier - 1];
  const pot = HEAL_POTIONS[tier - 1];
  // (minnows and trout are always on the General Goods shelf: no shortage of those)
  const id = tier >= 3 && (a.bag[food] ?? 0) < 3 ? food : a.gold > 150 && !(a.bag[pot] ?? 0) ? pot : null;
  if (!id || buyable(g, id, unitPrice(g, id))) return null;
  return goods(g, a, 'supplies', id, id === food ? 6 : 3, g.chunked ? 'the road' : zoneFor(cl)); // (R2-live: the realm has other lands)
}

/** A crafter's input (a mason's stone too) they hold too little of and nobody sells at a fair price. */
function inputsNeed(g: Game, r: RNG, a: AgentState, open: Need[]): Need | null {
  const want: Record<string, number> = {};
  craftInputWants(a, g.s.market, g.now, undefined, want, {}, {}, absentGoods(g));
  const shut = notAsked(g);
  let best: string | null = null;
  let bestV = 0;
  for (const id in want) {
    const have = a.bag[id] ?? 0;
    if (!MAT[id] || shut.has(id) || UNDERCROFT_IDS.includes(id) || LATE_IDS.includes(id) || have * 2 >= want[id] || open.some((n) => n.by === a.id && n.mat === id)) continue;
    const unit = unitPrice(g, id);
    if (buyable(g, id, unit)) continue;
    const v = (want[id] - have) * unit * r.range(0.7, 1.3);
    if (v > bestV) (best = id), (bestV = v);
  }
  if (!best) return null;
  // the real reason: the best thing they can make with it
  let rc: Recipe | null = null;
  for (const x of RECIPES) {
    if (x.level > (rc?.level ?? -1) && x.inputs.some((i) => i.id === best) && lv(a, x.skill) >= x.level && agentKnowsRecipe(a, x)) rc = x;
  }
  if (!rc) return null;
  const why = rc.outMat ? MAT[rc.outMat.id].name : rc.name;
  const qty = Math.max(2, Math.min(12, want[best] - (a.bag[best] ?? 0)));
  return goods(g, a, 'inputs', best, qty, why);
}

/** A fighter whose piece has fallen 8+ levels behind them, with nothing fit for sale: a commission for a new one. */
function gearNeed(g: Game, r: RNG, a: AgentState): Need | null {
  const cl = lv(a, 'combat');
  const minIlvl = cl - 3;
  if (cl < 10 || minIlvl > 62) return null;
  const k0 = r.int(0, GEAR_SLOTS.length - 1);
  for (let k = 0; k < GEAR_SLOTS.length; k++) {
    const it = a.gear[GEAR_SLOTS[(k0 + k) % GEAR_SLOTS.length]];
    if (!it || it.ilvl > cl - 8) continue;
    const book = gearRecipes(it.base);
    if (!book.some((x) => craftedIlvl(x.outGear!.tier, 99) >= minIlvl)) continue;
    if (g.s.market.listings.some((l) => l.item.base === it.base && l.item.ilvl >= minIlvl && l.item.ilvl - 4 <= cl && l.price <= a.gold)) continue;
    // priced like a fair magic piece of that level (a reference made on its own seed: the sim's rng is not drawn)
    const ref = makeItem(new RNG((g.s.seed ^ Math.imul(minIlvl + 1, 2654435761) ^ it.base.length) >>> 0), it.base, tierForIlvl(minIlvl), minIlvl + 2, 1);
    const pay0 = Math.max(40, Math.round((itemValue(ref) * 1.1) / 5) * 5);
    if (!(a.gold >= pay0 * RAISE_CAP + 100)) continue;
    return { id: 0, kind: 'gear', by: a.id, name: a.name, hub: NEED_HUB, base: it.base, minIlvl, old: it.ilvl, why: it.name, pay0, postedAt: g.now, expiresAt: g.now + NEED_LIFE };
  }
  return null;
}

/** What this adventurer lacks right now, if anything (from their real state). */
export function needFor(g: Game, r: RNG, a: AgentState, open: Need[] = ensureNeeds(g.s).open): Need | null {
  const p = a.personality;
  const fighter = p === 'grinder' || p === 'hunter' || p === 'casual';
  const maker = p === 'crafter' || p === 'merchant' || p === 'hunter' || isMason(a);
  const fight = () => {
    if (open.some((n) => n.by === a.id && n.kind === 'gear')) return suppliesNeed(g, a);
    return (r.chance(0.5) && gearNeed(g, r, a)) || suppliesNeed(g, a);
  };
  const okSupplies = (n: Need | null) => (n && (n.kind === 'gear' || !open.some((o) => o.by === a.id && o.mat === n.mat)) ? n : null);
  if (fighter && maker) return r.chance(0.5) ? okSupplies(fight()) ?? inputsNeed(g, r, a, open) : inputsNeed(g, r, a, open) ?? okSupplies(fight());
  if (fighter) return okSupplies(fight());
  if (maker) return inputsNeed(g, r, a, open);
  return null;
}

/** The shared realm's board: one in so many adventurers is asked at a look, and so many at most. */
const ASK_ONE_IN = 40;
const ASK_MOST = 20;
/** ...the board holds so many notices for one good, and the realm's own leave a new one to the players for this long (seconds). */
const ONE_GOOD = 2;
const FIRST_LOOK = 1200;

/** Pin a need on the board (assigns its id). */
export function postNeed(g: Game, n: Need, announce: boolean, r: RNG = needsRng(g)): Need {
  const N = ensureNeeds(g.s);
  n.id = N.nextId++;
  N.open.push(n);
  N.posted++;
  N.kinds[n.kind] = (N.kinds[n.kind] ?? 0) + 1;
  if (announce && r.chance(0.5)) g.say(n.name, postLine(g, n), 'trade');
  return n;
}

function postLine(g: Game, n: Need): string {
  const pay = `${playerPay(n, g.now)}g`;
  const at = hubName(n.hub);
  switch (n.kind) {
    case 'gear':
      return `My ${n.why} has fallen behind me. Paying ${pay} for a ${needTitle(n)}, the Need is up at ${at}.`;
    case 'supplies':
      return `Out of ${MAT[n.mat!].name} before I head back to ${n.why}. ${pay} for ${needTitle(n)} at ${at}.`;
    default:
      return `Short of ${MAT[n.mat!].name} for my ${n.why}. Paying ${pay} for ${needTitle(n)} at ${at}.`;
  }
}

/**
 * The realm's: a notice its poster can no longer pay comes down (nobody brings goods to an empty purse). Judged live and
 * at the realm's start (`dropBroke`), not over the coarse hours, where a purse empties and fills from step to step.
 */
const broke = (g: Game, a: AgentState, n: Need): boolean => g.chunked && !(a.gold >= playerPay(n, g.now));

/** Every notice nobody could be paid for, down (the realm's start: the hours before it have emptied some purses). */
export function dropBroke(g: Game) {
  const N = ensureNeeds(g.s);
  for (let i = N.open.length - 1; i >= 0; i--) {
    const a = g.sim.byId(N.open[i].by);
    if (!a || !broke(g, a, N.open[i])) continue;
    N.open.splice(i, 1);
    N.gone++;
  }
}

/** Has the poster covered it some other way? */
function settled(a: AgentState, n: Need): boolean {
  if (n.kind === 'gear') {
    const it = a.gear[BASE[n.base!].slot];
    return !!it && it.ilvl >= n.minIlvl!;
  }
  return (a.bag[n.mat!] ?? 0) >= n.qty!;
}

function remove(N: NeedsState, id: number): Need | null {
  const i = N.open.findIndex((x) => x.id === id);
  return i < 0 ? null : N.open.splice(i, 1)[0];
}

/** Move the pay from the poster to whoever filled it; null (and the notice comes down) if the poster cannot pay. */
function payOut(g: Game, n: Need, poster: AgentState, to: string): number | null {
  const N = ensureNeeds(g.s);
  const gold = isPlayerRef(to) ? playerPay(n, g.now) : needPay(n, g.now);
  if (!(poster.gold >= gold)) {
    remove(N, n.id);
    N.gone++;
    return null;
  }
  poster.gold -= gold;
  g.credit(to, gold, 'need');
  N.gold += gold;
  N.wait += Math.max(0, g.now - n.postedAt);
  const f = (N.fills ??= {});
  f[n.kind] = (f[n.kind] ?? 0) + 1;
  return gold;
}

function logFill(N: NeedsState, n: Need, now: number, by: string, gold: number, you?: true | string) {
  N.log.unshift({ t: now, name: n.name, title: needTitle(n), by, gold, ...(you ? { you } : {}) });
  if (N.log.length > LOG_CAP) N.log.length = LOG_CAP;
}

/** The forge or workbench recipe this crafter could make a fitting piece from, out of their own stock. */
export function agentGearFor(c: AgentState, n: Need, posterCl: number): Recipe | null {
  for (const x of gearRecipes(n.base!)) {
    if (!agentKnowsRecipe(c, x)) continue;
    const l = lv(c, x.skill);
    if (l < x.level + 4) continue;
    const il = craftedIlvl(x.outGear!.tier, l);
    if (il < n.minIlvl! || il - 4 > posterCl) continue;
    if (x.inputs.every((i) => (c.bag[i.id] ?? 0) >= i.qty)) return x;
  }
  return null;
}

const able: AgentState[] = [];
/** One adventurer who can fill the need does. Returns true if it was filled. */
export function agentFill(g: Game, r: RNG, n: Need, announce: boolean): boolean {
  const poster = g.sim.byId(n.by);
  if (!poster) return false;
  const pcl = lv(poster, 'combat');
  able.length = 0;
  for (const c of g.s.agents) {
    // (one out with a player on the realm neither fills nor posts: realm/band.ts)
    if (!c.online || c === poster || g.sim.band?.has(c)) continue;
    if (n.kind === 'gear' ? agentGearFor(c, n, pcl) : (c.bag[n.mat!] ?? 0) >= n.qty! * (c.personality === 'crafter' ? 2 : 1)) able.push(c);
  }
  if (!able.length) return false;
  const c = r.pick(able);
  able.length = 0;
  const gold = payOut(g, n, poster, c.id);
  if (gold === null) return false;
  const N = ensureNeeds(g.s);
  remove(N, n.id);
  let made: Item | null = null;
  if (n.kind === 'gear') {
    const x = agentGearFor(c, n, pcl)!;
    for (const i of x.inputs) {
      c.bag[i.id] -= i.qty;
      if (c.bag[i.id] <= 0) delete c.bag[i.id];
    }
    made = makeItem(r, n.base!, x.outGear!.tier, craftedIlvl(x.outGear!.tier, lv(c, x.skill)), 1, c.name);
    g.sim.grantXp(c, x.skill, x.xp);
    g.sim.receiveItem(poster, made);
  } else {
    c.bag[n.mat!] -= n.qty!;
    if (c.bag[n.mat!] <= 0) delete c.bag[n.mat!];
    poster.bag[n.mat!] = (poster.bag[n.mat!] ?? 0) + n.qty!;
  }
  N.bySim++;
  logFill(N, n, g.now, c.name, gold);
  g.sim.bonds.mutual(poster, c, SIM_BOND);
  g.sim.recordDeed(c, `Filled ${n.name}'s need for ${needTitle(n)} (${gold}g).`);
  if (announce) {
    const worn = !!made && poster.gear[BASE[n.base!].slot] === made;
    const what = made
      ? worn
        ? `The ${made.name} fits like it was made for me. It was.`
        : `I'll sell the ${made.name} on, but it was fairly made.`
      : `That's my ${n.kind === 'supplies' ? `pack full for ${n.why}` : `${n.why} back on the go`}.`;
    g.sim.queueLine(poster.name, `Thanks, ${c.name}! ${what}`, r.range(1, 3));
  }
  return true;
}

/** The least valuable piece in the player's bags that fills a gear need (and the poster can wear). */
export function playerGearCandidate(g: Game, n: Need): { i: number; item: Item } | null {
  const poster = g.sim.byId(n.by);
  const cl = poster ? lv(poster, 'combat') : 0;
  let best: { i: number; item: Item; v: number } | null = null;
  g.p.inv.forEach((e, i) => {
    if (!e || e.kind !== 'item') return;
    const it = e.item;
    if (it.base !== n.base || it.ilvl < n.minIlvl! || it.ilvl - 4 > cl || isBroken(it)) return;
    const v = itemValue(it);
    if (!best || v < best.v) best = { i, item: it, v };
  });
  return best;
}

/** Is this quest role's Need another player's? (Then only they may fill it, and only their quest takes it down.) */
const isReserved = (n: Need, me: string): boolean => !!n.q && (n.to ?? SOLO_REF) !== me;

/** Can the player fill it from their bags right now? */
export function playerCanFill(g: Game, n: Need): boolean {
  return n.kind === 'gear' ? !!playerGearCandidate(g, n) : countMat(g.p.inv, n.mat!) >= n.qty!;
}

/** The player fills a need from their bags: the goods go to the poster, the pay comes from the poster's purse. */
export function playerFill(g: Game, id: number): HandInResult {
  const N = ensureNeeds(g.s);
  const n = N.open.find((x) => x.id === id);
  const poster = n && g.sim.byId(n.by);
  const me = refOf(g);
  if (!n || !poster || isReserved(n, me) || (!n.q && n.expiresAt <= g.now)) return 'gone';
  const cand = n.kind === 'gear' ? playerGearCandidate(g, n) : null;
  if (n.kind === 'gear' ? !cand : countMat(g.p.inv, n.mat!) < n.qty!) return 'missing';
  const gold = payOut(g, n, poster, me);
  if (gold === null) {
    g.emit('contracts');
    return 'gone';
  }
  remove(N, n.id);
  let worn = false;
  if (cand) {
    g.p.inv[cand.i] = null;
    g.sim.receiveItem(poster, cand.item);
    worn = poster.gear[BASE[n.base!].slot] === cand.item;
  } else {
    removeMat(g.p.inv, n.mat!, n.qty!);
    poster.bag[n.mat!] = (poster.bag[n.mat!] ?? 0) + n.qty!;
  }
  N.byPlayer++;
  logFill(N, n, g.now, g.p.name, gold, me === SOLO_REF ? true : me);
  adjustBond(poster, me, PLAYER_BOND);
  g.toast(`Need filled for ${n.name}: +${gold}g`, '#ffd47a');
  // (a quest role's Need: the runner's own thanks and what the holder does next, quests.ts)
  if (!n.q) g.sim.queueLine(poster.name, thanksLine(g, poster, n, cand?.item, worn), needsRng(g).range(1.5, 4), 'whisper');
  g.emit('inv');
  g.emit('contracts');
  const what = cand ? cand.item.base : n.mat!;
  g.act('contract', what, 1, 'need');
  g.act('give', what, cand ? 1 : n.qty!, poster.id);
  return 'ok';
}

/** The poster's whisper to the player: thanks and one real detail of what the need was for. */
export function thanksLine(g: Game, a: AgentState, n: Need, item?: Item, worn = false): string {
  const p = g.p.name;
  switch (n.kind) {
    case 'gear':
      return worn
        ? `Thank you, ${p}. The ${item!.name} is on already; my old ${BASE[n.base!].name.toLowerCase()} was item level ${n.old}.`
        : `Thank you, ${p}. I'll trade the ${item?.name ?? 'piece'} on, but it covers my repairs for a while.`;
    case 'supplies':
      return `${p}, you're a lifesaver. ${n.qty} ${MAT[n.mat!].name} means I can head back to ${n.why} tonight, level ${lv(a, 'combat')} and hungry for more.`;
    default:
      return `Thank you, ${p}! That ${MAT[n.mat!].name} gets my ${n.why} going again.`;
  }
}

/**
 * The board's upkeep and the realm's part in it, live (dt = 5 s market ticks, announce) and offline (dt = the coarse
 * step, quiet): notices come down when expired, withdrawn or covered; the board calls a shortage once a need's pay has
 * risen far; adventurers who carry what a need asks fill it; one online adventurer about every POST_EVERY seconds looks
 * at what they lack and pins a need. Cheap: at most NEED_CAP notices, one scan of the adventurers per look.
 */
export function needsTick(g: Game, dt: number, announce: boolean, r: RNG = needsRng(g)) {
  const N = ensureNeeds(g.s);
  const now = g.now;
  const n0 = N.open.length;
  let changed = false;
  for (let i = N.open.length - 1; i >= 0; i--) {
    const n = N.open[i];
    const a = g.sim.byId(n.by);
    // (a quest role's stays while its player is in the game; an absent player's runs out like any other)
    if (n.q && a && !(announce && broke(g, a, n)) && (now < n.expiresAt || actorOf(g, n.to ?? SOLO_REF))) continue;
    if (!a || now >= n.expiresAt || settled(a, n) || (announce && broke(g, a, n))) {
      N.open.splice(i, 1);
      if (a && now >= n.expiresAt) N.expired++;
      else N.gone++;
      changed = true;
      continue;
    }
    if (!n.short && needMul(n, now) >= SHORTAGE_AT) {
      n.short = true;
      changed = true;
      if (announce) g.say('', `Shortage at ${hubName(n.hub)}: nobody has answered ${n.name}'s Need for ${needTitle(n)}, and the pay is up by half.`, 'event', SHORT_COLOR);
    }
  }
  const p = (LOOK_P * dt) / 5;
  for (let i = N.open.length - 1; i >= 0; i--) {
    const n = N.open[i];
    // (a realm of many has somebody with the goods at hand at once: the players get the first look)
    if (n && g.chunked && now - n.postedAt < FIRST_LOOK) continue;
    if (n && !n.q && r.chance(Math.min(1, n.short ? p * 2 : p)) && agentFill(g, r, n, announce)) changed = true;
  }
  for (let k = dt / POST_EVERY; k > 0; k--) {
    if (boardCount(N) >= NEED_CAP || !(k >= 1 || r.chance(k))) continue;
    const ags = g.s.agents;
    if (!ags.length) break;
    // (a realm of many: more are asked, until one lacks something; in the solo game one, as ever)
    for (let asks = g.chunked ? Math.min(ASK_MOST, Math.ceil(ags.length / ASK_ONE_IN)) : 1; asks > 0; asks--) {
      const a = ags[r.int(0, ags.length - 1)];
      if (!a.online || g.sim.band?.has(a)) continue;
      let mine = 0;
      for (const n of N.open) if (n.by === a.id && !n.q) mine++;
      if (mine >= NEEDS_PER_AGENT) continue;
      const n = needFor(g, r, a, N.open);
      if (!n || (g.chunked && N.open.filter((o) => !o.q && o.mat === n.mat && o.base === n.base).length >= ONE_GOOD)) continue;
      postNeed(g, n, announce, r);
      changed = true;
      break;
    }
  }
  if (changed || N.open.length !== n0) g.emit('contracts');
}

/** Notices on the board that count against its room (a quest role's reserved Need does not). */
function boardCount(N: NeedsState): number {
  let k = 0;
  for (const n of N.open) if (!n.q) k++;
  return k;
}

/**
 * A quest role's Need (quests.ts): adventurer `a` pins `qty` of `mat` on the board, reserved for the player, for
 * `why`. The pay is the board's usual goods pay. Null when they could not pay it (another adventurer is asked then).
 * No rng: the runner draws none.
 */
export function postRoleNeed(g: Game, a: AgentState, quest: string, mat: string, qty: number, why: string): Need | null {
  const pay0 = Math.max(5, Math.round(qty * unitPrice(g, mat) * PREMIUM));
  if (!(a.gold >= pay0) || !MAT[mat]) return null;
  const n: Need = { id: 0, kind: 'inputs', by: a.id, name: a.name, hub: NEED_HUB, mat, qty, why, pay0, postedAt: g.now, expiresAt: g.now + NEED_LIFE, q: quest, ...(refOf(g) === SOLO_REF ? {} : { to: refOf(g) }) };
  postNeed(g, n, false);
  g.emit('contracts');
  return n;
}

/** The reserved Need a quest role of player `me` (a ref; the UI's own player by default) has on the board, if any. */
export function roleNeed(s: GameState, quest: string, me: string = SOLO_REF): Need | undefined {
  return s.contracts.needs?.open.find((n) => n.q === quest && !isReserved(n, me));
}

/** Take the acting player's quest role's reserved Need down (the role moved on, or the step is done another way). */
export function withdrawRoleNeed(g: Game, quest: string): boolean {
  const N = g.s.contracts.needs;
  if (!N) return false;
  const i = N.open.findIndex((n) => n.q === quest && !isReserved(n, refOf(g)));
  if (i < 0) return false;
  N.open.splice(i, 1);
  N.gone++;
  g.emit('contracts');
  return true;
}

/** The pay a role holder can offer for a role's goods (their purse must hold it). */
export function rolePay(g: Game, mat: string, qty: number): number {
  return Math.max(5, Math.round(qty * unitPrice(g, mat) * PREMIUM));
}

/** Diag: requests posted and filled, by whom, how fast, and the gold that moved (ledger-neutral). */
export function needsDigest(s: GameState) {
  const N = s.contracts.needs ?? newNeeds();
  const filled = N.bySim + N.byPlayer;
  return { posted: N.posted, bySim: N.bySim, byPlayer: N.byPlayer, expired: N.expired, gone: N.gone, open: N.open.length, gold: Math.round(N.gold), meanFillMin: filled ? Math.round(N.wait / filled / 6) / 10 : 0, kinds: N.kinds, fills: N.fills ?? {} };
}

const num = (v: any) => typeof v === 'number' && Number.isFinite(v);
/** Repair the saved needs on load (all optional): malformed notices are dropped, counters reset to numbers. */
export function sanitizeNeeds(raw: any) {
  const C = raw?.contracts;
  if (!C || typeof C !== 'object' || C.needs === undefined) return;
  const N = C.needs;
  if (!N || typeof N !== 'object') {
    delete C.needs;
    return;
  }
  const seen = new Set<number>();
  let room = NEED_CAP;
  const roles = new Set<string>();
  N.open = Array.isArray(N.open)
    ? N.open
        .filter((n: any) => {
          if (!n || typeof n !== 'object' || !NEED_KINDS.includes(n.kind) || typeof n.by !== 'string' || typeof n.name !== 'string') return false;
          if (![n.id, n.pay0, n.postedAt, n.expiresAt].every(num) || n.pay0 <= 0 || seen.has(n.id)) return false;
          if (n.kind === 'gear' ? !BASE[n.base] || !num(n.minIlvl) : !MAT[n.mat] || !num(n.qty) || n.qty <= 0) return false;
          seen.add(n.id);
          if (typeof n.hub !== 'string' || !HUB_NAMES[n.hub]) n.hub = NEED_HUB;
          if (n.q !== undefined && (typeof n.q !== 'string' || n.q.length > 48)) delete n.q;
          if (n.to !== undefined && (!n.q || !isPlayerRef(n.to))) delete n.to;
          // the board's room (a quest role's reserved Need is not counted: at most one per quest and player)
          const role = `${n.q}|${n.to ?? ''}`;
          if (n.q) return !roles.has(role) && !!roles.add(role);
          return room-- > 0;
        })
    : [];
  const top = N.open.reduce((m: number, n: Need) => Math.max(m, n.id), 0);
  if (!Number.isInteger(N.nextId) || N.nextId <= top) N.nextId = top + 1;
  N.log = Array.isArray(N.log) ? N.log.filter((l: any) => l && num(l.t) && typeof l.name === 'string' && typeof l.title === 'string' && typeof l.by === 'string' && num(l.gold)).slice(0, LOG_CAP) : [];
  for (const k of ['posted', 'bySim', 'byPlayer', 'expired', 'gone', 'gold', 'wait']) if (!num(N[k]) || N[k] < 0) N[k] = 0;
  for (const rec of ['kinds', 'fills']) {
    if (rec === 'fills' && N.fills === undefined) continue;
    if (!N[rec] || typeof N[rec] !== 'object') N[rec] = {};
    for (const k of Object.keys(N[rec])) if (!NEED_KINDS.includes(k as NeedKind) || !num(N[rec][k])) delete N[rec][k];
  }
}
