import { RNG } from '../core/rng';
import { MAT } from '../data/items';
import { SKILL_BY_ID, type SkillId } from '../data/skills';
import { countMat, removeMat } from './inventory';
import { avgPrice } from './market';
import type { AgentState, GameState } from './state';
import type { Game } from './game';

/**
 * Town Contracts: townsfolk post requests for low-tier goods on the Contract Board.
 * Anyone (player or simulated adventurer) holding the goods can fulfil one for gold + skill xp.
 * Rewards are a gold faucet ("contracts" in the ledger), priced a bit above market value.
 */

export interface Contract {
  id: number;
  patron: string;
  mat: string;
  qty: number;
  gold: number;
  skill: SkillId;
  xp: number;
  postedAt: number;
  expiresAt: number;
}

export interface ContractsState {
  open: Contract[];
  nextId: number;
  /** World time when the next request may be posted. */
  nextAt: number;
  /** Lifetime count of fulfilled requests (player + agents). */
  fulfilled: number;
  /** Requests the player fulfilled. */
  byPlayer: number;
}

export const MAX_CONTRACTS = 5;

/** What may be requested, which skill the reward trains and xp per unit delivered. */
export const CONTRACT_GOODS: { mat: string; skill: SkillId; unitXp: number }[] = [
  { mat: 'log_pine', skill: 'logging', unitXp: 12 },
  { mat: 'log_oak', skill: 'logging', unitXp: 32 },
  { mat: 'ore_copper', skill: 'mining', unitXp: 14 },
  { mat: 'ore_iron', skill: 'mining', unitXp: 36 },
  { mat: 'fish_minnow', skill: 'fishing', unitXp: 10 },
  { mat: 'fish_trout', skill: 'fishing', unitXp: 28 },
  { mat: 'bar_copper', skill: 'smithing', unitXp: 14 },
  { mat: 'bar_iron', skill: 'smithing', unitXp: 36 },
  { mat: 'plank_pine', skill: 'woodcraft', unitXp: 12 },
  { mat: 'plank_oak', skill: 'woodcraft', unitXp: 31 },
  { mat: 'food_minnow', skill: 'cooking', unitXp: 10 },
  { mat: 'food_trout', skill: 'cooking', unitXp: 26 },
  { mat: 'hide', skill: 'combat', unitXp: 9 },
  { mat: 'essence', skill: 'combat', unitXp: 22 },
];

/** Townsfolk who post requests. Each prefers some kinds of goods. */
export const PATRONS: { name: string; wants: string[] }[] = [
  { name: 'the Quartermaster', wants: ['log_pine', 'log_oak', 'hide', 'bar_copper', 'food_minnow', 'food_trout'] },
  { name: 'Wynna of the Lamp-House', wants: ['log_pine', 'plank_pine', 'fish_minnow', 'essence'] },
  { name: 'Cooper Haldric', wants: ['plank_pine', 'plank_oak', 'log_oak', 'bar_iron'] },
  { name: 'the Wall Wardens', wants: ['ore_copper', 'ore_iron', 'bar_copper', 'bar_iron', 'hide'] },
  { name: 'Mother Ressa\'s Kitchen', wants: ['fish_minnow', 'fish_trout', 'food_minnow', 'food_trout'] },
  { name: 'the Bellfounders', wants: ['ore_copper', 'bar_copper', 'ore_iron'] },
  { name: 'Archivist Pell', wants: ['essence', 'hide', 'plank_oak'] },
];

const GOOD = Object.fromEntries(CONTRACT_GOODS.map((x) => [x.mat, x]));

export function newContracts(): ContractsState {
  return { open: [], nextId: 1, nextAt: 0, fulfilled: 0, byPlayer: 0 };
}

/** Market reference price, clamped so the order book can't be used to inflate rewards. */
function refPrice(s: GameState, mat: string): number {
  const base = MAT[mat].baseValue;
  const avg = avgPrice(s.market, mat, s.time, 3600);
  return Math.min(base * 1.5, Math.max(base * 0.7, avg));
}

/** Deterministic request for a given id (seeded from the world seed + id). */
export function makeContract(s: GameState, id: number, now: number): Contract {
  const r = new RNG((s.seed * 2654435761 + id * 40503 + 0x51ed) >>> 0);
  const patron = r.pick(PATRONS);
  const mat = r.pick(patron.wants);
  const good = GOOD[mat];
  const tier = MAT[mat].tier;
  const base = MAT[mat].baseValue;
  // tier 1 requests are worth ~60-140g of goods, tier 2 ~120-260g
  const target = (tier === 1 ? r.range(60, 140) : r.range(120, 260)) / base;
  const step = target >= 15 ? 5 : 1;
  const qty = Math.max(3, Math.min(40, Math.round(target / step) * step));
  const gold = Math.round(refPrice(s, mat) * qty * r.range(1.2, 1.45));
  const xp = Math.round(good.unitXp * qty * 0.5);
  return { id, patron: patron.name, mat, qty, gold, skill: good.skill, xp, postedAt: now, expiresAt: now + r.range(1800, 3600) };
}

export function contractTitle(c: Contract): string {
  return `${c.qty} ${MAT[c.mat].name}${c.qty > 1 && !MAT[c.mat].name.endsWith('s') ? 's' : ''}`;
}

/** Expire old requests and post new ones. Returns expired contracts. */
export function tickContracts(s: GameState): Contract[] {
  const C = s.contracts;
  const now = s.time;
  const expired = C.open.filter((c) => c.expiresAt <= now);
  if (expired.length) C.open = C.open.filter((c) => c.expiresAt > now);
  let guard = 0;
  // the board never drops below 3 notices; the last couple trickle in over time
  while (C.open.length < MAX_CONTRACTS && (C.open.length < 3 || now >= C.nextAt) && guard++ < MAX_CONTRACTS) {
    const id = C.nextId++;
    C.open.push(makeContract(s, id, now));
    const r = new RNG((s.seed ^ (id * 7919)) >>> 0);
    C.nextAt = now + r.range(240, 600);
  }
  return expired;
}

function take(s: GameState, id: number): Contract | null {
  const i = s.contracts.open.findIndex((c) => c.id === id);
  if (i < 0) return null;
  const [c] = s.contracts.open.splice(i, 1);
  s.contracts.fulfilled++;
  return c;
}

export type HandInResult = 'ok' | 'missing' | 'gone';

/** The player hands in a contract from their bag. */
export function playerHandIn(g: Game, id: number): HandInResult {
  const s = g.s;
  const c = s.contracts.open.find((x) => x.id === id);
  if (!c || c.expiresAt <= s.time) return 'gone';
  if (countMat(g.p.inv, c.mat) < c.qty) return 'missing';
  removeMat(g.p.inv, c.mat, c.qty);
  take(s, id);
  s.contracts.byPlayer++;
  g.credit('player', c.gold, 'contract');
  g.ledger('in', 'contracts', c.gold);
  g.addXp(c.skill, c.xp);
  g.toast(`Contract fulfilled: +${c.gold}g, +${c.xp} ${SKILL_BY_ID[c.skill].name} xp`, '#ffd47a');
  g.say('', `${g.p.name} fulfilled ${c.patron}'s request for ${contractTitle(c)}.`, 'event', '#e8c87a');
  g.emit('inv');
  g.emit('contracts');
  return 'ok';
}

/** A simulated adventurer delivers a request they can cover. Returns true if done. */
export function agentHandIn(g: Game, a: AgentState, id: number, announce: boolean): boolean {
  const s = g.s;
  const c = s.contracts.open.find((x) => x.id === id);
  if (!c || (a.bag[c.mat] ?? 0) < c.qty) return false;
  a.bag[c.mat] -= c.qty;
  take(s, id);
  a.gold += c.gold;
  g.sim.grantXp(a, c.skill, c.xp);
  g.sim.recordDeed?.(a, `Fulfilled ${c.patron}'s request for ${contractTitle(c)}.`);
  g.ledger('in', 'contracts', c.gold);
  if (announce) g.say('', `${a.name} fulfilled ${c.patron}'s request for ${contractTitle(c)}.`, 'event', '#e8c87a');
  g.emit('contracts');
  return true;
}

/**
 * Let online adventurers who happen to carry the goods take requests.
 * `p` is the chance per open contract that someone looks at it this tick.
 */
export function agentsTakeContracts(g: Game, r: RNG, p: number, announce: boolean): number {
  let n = 0;
  for (const c of [...g.s.contracts.open]) {
    if (!r.chance(p)) continue;
    const able = g.s.agents.filter((a) => a.online && (a.bag[c.mat] ?? 0) >= c.qty);
    if (!able.length) continue;
    if (agentHandIn(g, r.pick(able), c.id, announce)) n++;
  }
  return n;
}
