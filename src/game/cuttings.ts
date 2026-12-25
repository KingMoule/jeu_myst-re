import { hash2 } from '../core/rng';
import { CUTTING_DEPTH, GLOOMROOT_DEPTH, SHADE_CROPS, cuttingChance } from '../data/crops';
import { MAT, UNDERCROFT_MATS } from '../data/items';
import { levelForXp } from '../data/skills';
import type { Game } from './game';
import { avgPrice, bestBid } from './market';
import type { AgentState } from './state';

/**
 * ML3 slice 2: adventurers and the Undercroft cuttings (docs/design/ml3-cuttings2.md). The whole loop, each step a real
 * exchange: deep delvers find spare cuttings (dungeon.ts agentDelve) and sell them on the post; seasoned growers buy one
 * and raise it under a shade cloth of their own; alchemists and cooks buy the crop (RECIPES: the usual input bids); deep
 * delvers buy the tonic and the stew and use them up below. Nothing here is saved: it all lives in the bags.
 */

/** Goods that came after the realm began: no starting-belief roll (sim.ts NO_START_ROLL). */
export const UNDERCROFT_IDS = UNDERCROFT_MATS.map((m) => m.id);
/** Of the cuttings a player would find on the same floors, the share an abstract run comes back with (they search less). */
export const AGENT_CUTTING_SHARE = 0.25;
/** Each packed good used on a deep run takes this much off every floor's risk. */
export const PACKED_EASE = 0.015;
/** Time in the rows it takes a grower to bring a cutting up, as a share of its growing time. */
const RAISE_SHARE = 1 / 6;
/** Cultivation xp for a raised cutting, as a share of the player's harvest xp. */
const RAISE_XP = 0.25;

/** The two goods delvers pack for the deep floors. */
export const STAIR_TONIC = 'pot_undercap';
export const STAIR_STEW = 'food_lanternstew';
/** Someone who has been down to the deep floors keeps those two for the Stair, not for an ordinary hunt. */
export const savesForStair = (a: AgentState): boolean => (a.deepest ?? 0) >= CUTTING_DEPTH;

const strHash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
};
const take = (a: AgentState, id: string) => {
  if (--a.bag[id] <= 0) delete a.bag[id];
};
const grows = (a: AgentState) => a.personality === 'gatherer' || a.personality === 'casual';
const fights = (a: AgentState) => a.personality === 'grinder' || a.personality === 'hunter' || a.personality === 'casual';

// ------------------------------------------------------------------ the delve (dungeon.ts agentDelve)
/** The run seed of an abstract delve: who led it and when. Hashed, so no rng stream is drawn. */
export const agentRunSeed = (g: Game, a: AgentState): number => (strHash(a.id) ^ Math.floor(g.now)) | 0;

/** The cuttings found on an abstract run whose wardens fell from floor `from` to `to`, shallowest first (pure). */
export function agentCuttings(runSeed: number, from: number, to: number): string[] {
  const out: string[] = [];
  for (let d = Math.max(from, CUTTING_DEPTH); d <= to; d++) {
    if (hash2(runSeed, d, 0x3c072) >= cuttingChance(d) * AGENT_CUTTING_SHARE) continue;
    out.push(d >= GLOOMROOT_DEPTH && hash2(runSeed, d, 0x91f4) < 0.4 ? 'seed_gloomroot' : 'seed_undercap');
  }
  return out;
}

/**
 * A run bound for the deep floors uses up one tonic and one stew, if anyone in the party packed them: the risk they take
 * off each floor (0 if none). A run that will hardly see the deep floors (simulateDelve's goal) leaves them packed.
 */
export function usePacked(party: AgentState[], start: number, cl: number): number {
  if (start < CUTTING_DEPTH && (cl - 2) / 3 < CUTTING_DEPTH) return 0;
  let ease = 0;
  for (const id of [STAIR_TONIC, STAIR_STEW]) {
    const m = party.find((x) => (x.bag[id] ?? 0) > 0);
    if (!m) continue;
    take(m, id);
    ease += PACKED_EASE;
  }
  return ease;
}

// ------------------------------------------------------------------ the post and the rows (sim.ts)
/** Of those who have been deep, one in this many swears by the tonic and the stew (stable per adventurer). */
const PACKER_ONE_IN = 3;
/** Nobody bids over this multiple of its worth for an Undercroft good (all of them nice-to-haves): Sim's priceCap. */
export const UNDERCROFT_CAP = 1.4;

/**
 * What an adventurer keeps, and bids for, of the Undercroft goods (Sim.tradeAtPost, after the crafters' input wants): a
 * delver who has been deep packs a tonic, and a stew from GLOOMROOT_DEPTH down; a seasoned grower a cutting or two of
 * each kind they can raise. Every bid on these goods, a brewer's for the crops too, is held to UNDERCROFT_CAP; the board's
 * Needs, which pay over the market, never ask for them (needs.ts inputsNeed).
 */
export function cuttingWants(g: Game, a: AgentState, needs: Record<string, number>, priceCap: Record<string, number>) {
  // (nobody delves on the shared realm yet, so no cutting can come up there: no bids that nothing could ever fill)
  if (g.chunked) {
    for (const id of UNDERCROFT_IDS) delete needs[id];
    return;
  }
  const deep = a.deepest ?? 0;
  if (fights(a) && deep >= CUTTING_DEPTH && a.gold > 1200 && (strHash(a.id) >>> 0) % PACKER_ONE_IN === 0) {
    needs[STAIR_TONIC] = Math.max(needs[STAIR_TONIC] ?? 0, 1);
    if (deep >= GLOOMROOT_DEPTH && a.gold > 1800) needs[STAIR_STEW] = Math.max(needs[STAIR_STEW] ?? 0, 1);
  }
  if (grows(a) && a.gold > 400) {
    const l = levelForXp(a.xp.cultivation);
    for (const c of SHADE_CROPS) if (l >= c.level) needs[c.seed] = Math.max(needs[c.seed] ?? 0, a.gold > 2000 ? 2 : 1);
  }
  for (const m of UNDERCROFT_MATS) if (needs[m.id] > 0) priceCap[m.id] = m.baseValue * UNDERCROFT_CAP;
}

/** Under this share of its worth (about what its ingredients are worth) a tonic is not worth steeping. */
const GLUT_AT = 0.7;
/**
 * Brewers leave the tonic alone while the delvers have all they want of it: it sells, and is bid for, under GLUT_AT of
 * its worth. (A bid nobody fills climbs with each visit, so the brewing starts again.) Rolls no dice.
 */
export function tonicGlut(g: Game): boolean {
  const m = g.s.market;
  const low = MAT[STAIR_TONIC].baseValue * GLUT_AT;
  return avgPrice(m, STAIR_TONIC, g.now, 7200) < low && (bestBid(m, STAIR_TONIC)?.price ?? 0) < low;
}

/**
 * A grower at work in the rows for `dt` seconds (Sim.doFarm, and the coarse farm offline) also sees to the cutting under
 * their shade cloth: when it comes up it is used up and its crop goes in the bag. One roll per cutting they hold (the
 * cloth covers them all). Returns the last crop raised (its id), or null.
 */
export function raiseCutting(g: Game, a: AgentState, dt: number): string | null {
  if (!grows(a)) return null;
  let up: string | null = null;
  for (const c of SHADE_CROPS) {
    if (!((a.bag[c.seed] ?? 0) > 0) || levelForXp(a.xp.cultivation) < c.level) continue;
    const r = g.sim.r;
    const p = Math.min(1, dt / (c.grow * RAISE_SHARE));
    let qty = 0;
    let n = 0;
    for (let left = a.bag[c.seed]; left > 0; left--) {
      if (!r.chance(p)) continue;
      take(a, c.seed);
      n++;
      qty += r.int(c.yield[0], c.yield[1]);
    }
    if (!n) continue;
    a.bag[c.id] = (a.bag[c.id] ?? 0) + qty;
    g.sim.grantXp(a, 'cultivation', Math.round(c.xp * RAISE_XP) * n);
    if (!g.sim.isQuiet && a.online && r.chance(0.6)) g.say(a.name, (r.pick(RAISED_LINES), g.sim.chatter.own(RAISED_LINES)).replace('{n}', String(qty)).replace('{c}', c.name), 'world');
    up = c.id;
  }
  return up;
}

/** Said by a delver who really came back up with a cutting: {c} = the cutting, {d} = the depth they reached. */
export const CUTTING_LINES = [
  'depth {d} on the Stair, and I came back up with an actual plant. {c}. it does not like the sun',
  'found this growing down there: {c}. wrapped it in a wet cloth and got out from depth {d}',
  '{c}, pried from between two flagstones. depth {d}, and my knife is ruined',
  'everybody brings back steel. I went to depth {d} and brought back {c}',
  '{c}, alive, from depth {d}. I held it like an egg all the way up',
];
/** Said by a grower whose cutting really came up: {n} = how many, {c} = the crop. */
export const RAISED_LINES = [
  'my shaded bed came up at last: {n} {c}',
  '{n} {c} out of the shaded bed. all it took was a shade cloth and a lot of patience',
  'pulled the shade cloth back and there they were: {n} {c}',
  '{n} {c} and not one ray of sun. I grow better in the dark myself',
  'out of the shade bed: {n} {c}. I lifted that cloth forty times to check. it did not help',
];
