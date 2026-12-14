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
  /** A personal commission from a patron who trusts the player: only the player may deliver it. */
  forYou?: boolean;
}

/** One material line of the weekly grand contract. */
export interface GrandLine {
  mat: string;
  qty: number;
  got: number;
}

/** The Town Moot's weekly grand order: several goods, delivered piecemeal, one big reward. */
export interface GrandContract {
  /** World-time week index this order belongs to. */
  week: number;
  lines: GrandLine[];
  gold: number;
  /** Guaranteed material reward on completion. */
  reward: { mat: string; qty: number }[];
  /** Reputation granted with every patron on completion. */
  rep: number;
  done: boolean;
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
  /** Player reputation points per patron id (missing = 0; filled lazily for older saves). */
  rep?: Record<string, number>;
  /** The current weekly grand contract (rolled over lazily). */
  grand?: GrandContract;
  /** Grand contracts the player completed. */
  grandsDone?: number;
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
  // commission-only goods (patrons ask these of people they trust)
  { mat: 'pot_heal_2', skill: 'alchemy', unitXp: 30 },
  { mat: 'pot_bark', skill: 'alchemy', unitXp: 40 },
  { mat: 'log_ash', skill: 'logging', unitXp: 70 },
  { mat: 'ore_cobalt', skill: 'mining', unitXp: 78 },
  { mat: 'fish_pike', skill: 'fishing', unitXp: 62 },
  { mat: 'herb_emberthistle', skill: 'herbalism', unitXp: 72 },
  { mat: 'bar_cobalt', skill: 'smithing', unitXp: 80 },
  { mat: 'plank_ash', skill: 'woodcraft', unitXp: 75 },
  { mat: 'food_pike', skill: 'cooking', unitXp: 60 },
  { mat: 'cinder', skill: 'combat', unitXp: 50 },
  { mat: 'pot_heal_3', skill: 'alchemy', unitXp: 90 },
  { mat: 'pot_ward', skill: 'alchemy', unitXp: 100 },
  { mat: 'pot_wrath', skill: 'alchemy', unitXp: 110 },
  { mat: 'log_iron', skill: 'logging', unitXp: 140 },
  { mat: 'ore_star', skill: 'mining', unitXp: 155 },
  { mat: 'fish_glow', skill: 'fishing', unitXp: 128 },
  { mat: 'herb_rimebell', skill: 'herbalism', unitXp: 145 },
  { mat: 'bar_star', skill: 'smithing', unitXp: 160 },
  { mat: 'plank_iron', skill: 'woodcraft', unitXp: 150 },
  { mat: 'food_glow', skill: 'cooking', unitXp: 120 },
  { mat: 'frost_shard', skill: 'combat', unitXp: 100 },
  { mat: 'pot_heal_4', skill: 'alchemy', unitXp: 180 },
  { mat: 'pot_sage', skill: 'alchemy', unitXp: 220 },
];

/**
 * Townsfolk who post requests. Each prefers some kinds of goods (`wants`); once they trust the player
 * they also send personal commissions for finer goods (`special`, gated by reputation tier).
 */
export interface Patron {
  id: string;
  name: string;
  wants: string[];
  special: string[];
}

export const PATRONS: Patron[] = [
  { id: 'quartermaster', name: 'the Quartermaster', wants: ['log_pine', 'log_oak', 'hide', 'bar_copper', 'food_minnow', 'food_trout'], special: ['pot_heal_2', 'food_pike', 'log_ash', 'pot_heal_3', 'food_glow', 'log_iron', 'pot_heal_4'] },
  { id: 'wynna', name: 'Wynna of the Lamp-House', wants: ['log_pine', 'plank_pine', 'fish_minnow', 'essence'], special: ['pot_bark', 'herb_emberthistle', 'cinder', 'herb_rimebell', 'frost_shard', 'pot_sage'] },
  { id: 'haldric', name: 'Cooper Haldric', wants: ['plank_pine', 'plank_oak', 'log_oak', 'bar_iron'], special: ['pot_bark', 'plank_ash', 'log_ash', 'plank_iron', 'log_iron'] },
  { id: 'wardens', name: 'the Wall Wardens', wants: ['ore_copper', 'ore_iron', 'bar_copper', 'bar_iron', 'hide'], special: ['pot_heal_2', 'ore_cobalt', 'bar_cobalt', 'pot_ward', 'ore_star', 'bar_star', 'pot_heal_4'] },
  { id: 'ressa', name: 'Mother Ressa\'s Kitchen', wants: ['fish_minnow', 'fish_trout', 'food_minnow', 'food_trout'], special: ['pot_heal_2', 'fish_pike', 'food_pike', 'fish_glow', 'food_glow'] },
  { id: 'bellfounders', name: 'the Bellfounders', wants: ['ore_copper', 'bar_copper', 'ore_iron'], special: ['pot_bark', 'ore_cobalt', 'bar_cobalt', 'ore_star', 'bar_star'] },
  { id: 'pell', name: 'Archivist Pell', wants: ['essence', 'hide', 'plank_oak'], special: ['pot_bark', 'cinder', 'pot_wrath', 'herb_emberthistle', 'frost_shard', 'pot_sage'] },
];

export const PATRON_BY_NAME: Record<string, Patron> = Object.fromEntries(PATRONS.map((p) => [p.name, p]));

/** Reputation tiers: points needed, reward bonus for the player, highest commission tier unlocked. */
export const REP_TIERS: { name: string; at: number; bonus: number; maxGoodTier: number; color: string }[] = [
  { name: 'Stranger', at: 0, bonus: 0, maxGoodTier: 0, color: '#a0a0a0' },
  { name: 'Familiar', at: 40, bonus: 0.05, maxGoodTier: 2, color: '#9fd08a' },
  { name: 'Trusted', at: 140, bonus: 0.1, maxGoodTier: 3, color: '#7ab8ff' },
  { name: 'Honoured', at: 360, bonus: 0.15, maxGoodTier: 4, color: '#ffcf6a' },
];

/** Reputation earned per delivery, by the tier of the goods. */
const REP_BY_GOOD_TIER = [0, 10, 14, 22, 34];

export const WEEK = 7 * 86400;
export const GRAND_PATRON = 'the Town Moot';

const GOOD = Object.fromEntries(CONTRACT_GOODS.map((x) => [x.mat, x]));

export function newContracts(): ContractsState {
  return { open: [], nextId: 1, nextAt: 0, fulfilled: 0, byPlayer: 0, rep: {}, grandsDone: 0 };
}

export function repOf(s: GameState, patronId: string): number {
  return s.contracts.rep?.[patronId] ?? 0;
}

export function repTier(points: number): number {
  let t = 0;
  for (let i = 0; i < REP_TIERS.length; i++) if (points >= REP_TIERS[i].at) t = i;
  return t;
}

export function patronTier(s: GameState, patronName: string): number {
  const p = PATRON_BY_NAME[patronName];
  return p ? repTier(repOf(s, p.id)) : 0;
}

/** What the player is paid for a contract (patron reputation bonus included). Agents get `c.gold`. */
export function playerReward(s: GameState, c: Contract): number {
  return Math.round(c.gold * (1 + REP_TIERS[patronTier(s, c.patron)].bonus));
}

/** Adds reputation; returns the new tier if it went up, else -1. */
export function addRep(s: GameState, patronId: string, pts: number): number {
  const rep = (s.contracts.rep ??= {});
  const before = repTier(rep[patronId] ?? 0);
  rep[patronId] = (rep[patronId] ?? 0) + pts;
  const after = repTier(rep[patronId]);
  return after > before ? after : -1;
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
  // a patron who trusts the player may instead send a personal commission for finer goods
  const ptier = repTier(repOf(s, patron.id));
  if (ptier > 0) {
    const r2 = new RNG((s.seed * 374761393 + id * 668265263 + 0xc0de) >>> 0);
    const pool = patron.special.filter((m) => MAT[m].tier <= REP_TIERS[ptier].maxGoodTier);
    if (pool.length && r2.chance(0.15 + 0.1 * ptier)) {
      // favour the finest goods the player is trusted with
      const top = pool.filter((m) => MAT[m].tier === Math.max(...pool.map((x) => MAT[x].tier)));
      const mat = r2.chance(0.5) ? r2.pick(top) : r2.pick(pool);
      return { ...priced(s, r2, id, patron.name, mat, now, 3600, 7200), forYou: true };
    }
  }
  const mat = r.pick(patron.wants);
  return priced(s, r, id, patron.name, mat, now, 1800, 3600);
}

/** Request value bands by goods tier (gold worth of goods asked for). */
const VALUE_BAND: [number, number][] = [
  [0, 0],
  [60, 140],
  [120, 260],
  [280, 520],
  [520, 900],
];

function priced(s: GameState, r: RNG, id: number, patron: string, mat: string, now: number, minLife: number, maxLife: number): Contract {
  const good = GOOD[mat];
  const tier = Math.min(4, MAT[mat].tier);
  const base = MAT[mat].baseValue;
  const [lo, hi] = VALUE_BAND[tier];
  const target = r.range(lo, hi) / base;
  const step = target >= 15 ? 5 : 1;
  const qty = Math.max(tier >= 3 ? 2 : 3, Math.min(40, Math.round(target / step) * step));
  const gold = Math.round(refPrice(s, mat) * qty * r.range(1.2, 1.45));
  const xp = Math.round(good.unitXp * qty * 0.5);
  return { id, patron, mat, qty, gold, skill: good.skill, xp, postedAt: now, expiresAt: now + r.range(minLife, maxLife) };
}

/** Deterministic grand order for a world-time week: two tier-2 lines and one tier-3 line. */
export function makeGrand(s: GameState, week: number): GrandContract {
  const r = new RNG((s.seed * 2246822519 + week * 3266489917 + 0x6a4d) >>> 0);
  const t2 = CONTRACT_GOODS.filter((x) => MAT[x.mat].tier === 2);
  const t3 = CONTRACT_GOODS.filter((x) => MAT[x.mat].tier === 3);
  const picks: string[] = [];
  const skills = new Set<string>();
  const pickFrom = (pool: typeof CONTRACT_GOODS) => {
    for (let i = 0; i < 20; i++) {
      const g = r.pick(pool);
      if (picks.includes(g.mat) || (skills.has(g.skill) && i < 15)) continue;
      picks.push(g.mat);
      skills.add(g.skill);
      return;
    }
  };
  pickFrom(t2);
  pickFrom(t2);
  pickFrom(t3);
  let value = 0;
  const lines = picks.map((mat) => {
    const base = MAT[mat].baseValue;
    const raw = r.range(300, 520) / base;
    const step = raw >= 15 ? 5 : 1;
    const qty = Math.max(3, Math.round(raw / step) * step);
    value += base * qty;
    return { mat, qty, got: 0 };
  });
  return {
    week,
    lines,
    gold: Math.round((value * r.range(1.25, 1.4)) / 10) * 10,
    reward: [{ mat: 'mote_radiant', qty: 1 }],
    rep: 20,
    done: false,
  };
}

export function grandEndsAt(gc: GrandContract): number {
  return (gc.week + 1) * WEEK;
}

export function contractTitle(c: Contract): string {
  return qtyName(c.mat, c.qty);
}

export function qtyName(mat: string, qty: number): string {
  return `${qty} ${MAT[mat].name}${qty > 1 && !MAT[mat].name.endsWith('s') ? 's' : ''}`;
}

/** Expire old requests and post new ones. Returns expired contracts. */
export function tickContracts(s: GameState): Contract[] {
  const C = s.contracts;
  const now = s.time;
  const expired = C.open.filter((c) => c.expiresAt <= now);
  if (expired.length) C.open = C.open.filter((c) => c.expiresAt > now);
  const week = Math.floor(now / WEEK);
  if (!C.grand || C.grand.week !== week) C.grand = makeGrand(s, week);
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
  const gold = playerReward(s, c);
  removeMat(g.p.inv, c.mat, c.qty);
  take(s, id);
  s.contracts.byPlayer++;
  g.credit('player', gold, 'contract');
  g.ledger('in', 'contracts', gold);
  g.addXp(c.skill, c.xp);
  g.toast(`Contract fulfilled: +${gold}g, +${c.xp} ${SKILL_BY_ID[c.skill].name} xp`, '#ffd47a');
  g.say('', `${g.p.name} fulfilled ${c.patron}'s ${c.forYou ? 'commission' : 'request'} for ${contractTitle(c)}.`, 'event', '#e8c87a');
  const patron = PATRON_BY_NAME[c.patron];
  if (patron) {
    const up = addRep(s, patron.id, REP_BY_GOOD_TIER[Math.min(4, MAT[c.mat].tier)] ?? 10);
    if (up > 0) {
      const t = REP_TIERS[up];
      g.toast(`${capital(patron.name)} now regards you as ${t.name}.`, t.color);
      g.system(`${capital(patron.name)} now regards you as ${t.name}: +${Math.round(t.bonus * 100)}% contract rewards from them${t.maxGoodTier ? `, commissions up to tier ${t.maxGoodTier}` : ''}.`, t.color);
    }
  }
  g.emit('inv');
  g.emit('contracts');
  return 'ok';
}

/** A simulated adventurer delivers a request they can cover. Returns true if done. */
export function agentHandIn(g: Game, a: AgentState, id: number, announce: boolean): boolean {
  const s = g.s;
  const c = s.contracts.open.find((x) => x.id === id);
  if (!c || c.forYou || (a.bag[c.mat] ?? 0) < c.qty) return false;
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
    if (c.forYou || !r.chance(p)) continue;
    const able = g.s.agents.filter((a) => a.online && (a.bag[c.mat] ?? 0) >= c.qty);
    if (!able.length) continue;
    if (agentHandIn(g, r.pick(able), c.id, announce)) n++;
  }
  return n;
}

function capital(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export type GrandResult = 'ok' | 'done' | 'missing' | 'none';

/** Deliver as much of one grand-contract line as the player carries. Completes the order when all lines are full. */
export function grandDeliver(g: Game, mat: string): GrandResult {
  const s = g.s;
  const gc = s.contracts.grand;
  if (!gc || gc.done || s.time >= grandEndsAt(gc)) return 'none';
  const line = gc.lines.find((l) => l.mat === mat);
  if (!line || line.got >= line.qty) return 'none';
  const n = Math.min(countMat(g.p.inv, mat), line.qty - line.got);
  if (n <= 0) return 'missing';
  removeMat(g.p.inv, mat, n);
  line.got += n;
  const good = GOOD[mat];
  const xp = Math.round((good?.unitXp ?? 10) * n * 0.4);
  if (good) g.addXp(good.skill, xp);
  g.emit('inv');
  g.emit('contracts');
  if (gc.lines.some((l) => l.got < l.qty)) {
    g.toast(`Delivered ${qtyName(mat, n)} to the grand contract (+${xp} xp).`, '#e8c87a');
    return 'ok';
  }
  gc.done = true;
  s.contracts.grandsDone = (s.contracts.grandsDone ?? 0) + 1;
  s.contracts.fulfilled++;
  g.credit('player', gc.gold, 'contract');
  g.ledger('in', 'contracts', gc.gold);
  for (const rw of gc.reward) g.giveMat('player', rw.mat, rw.qty);
  for (const p of PATRONS) addRep(s, p.id, gc.rep);
  const extra = gc.reward.map((rw) => qtyName(rw.mat, rw.qty)).join(', ');
  g.toast(`Grand contract complete: +${gc.gold}g, ${extra}!`, '#ffd47a');
  g.say('', `${g.p.name} completed ${GRAND_PATRON}'s grand contract for the week. The bells ring for them.`, 'event', '#ffd47a');
  return 'done';
}
