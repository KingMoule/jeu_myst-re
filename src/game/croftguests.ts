import { RNG } from '../core/rng';
import { dist } from '../core/util';
import { CROP, CROPS, type CropDef } from '../data/crops';
import { MAT } from '../data/items';
import {
  LANE_DOING,
  ROUND_BACK_DOING,
  ROUND_DOING,
  ROUND_LINES,
  SEED_SOW_LINES,
  SEED_SWAP_LINES,
  STALL_BARTER_OFFER_LINES,
  STALL_DEAR_LINES,
  STALL_EMPTY_LINES,
  STALL_STOP_DOING,
} from '../data/homestead';
import { BARTER_RANGE, barterOffers } from './campbarter';
import { croftRoute, laneHome, laneWalk } from './croftlane';
import type { Game, Ref } from './game';
import { croftSay, homeRuntime, pickHost, stallSale, stallWants, storeRoom } from './homestead';
import { affinity, RIVAL } from './bonds';
import { SOLO_REF, actorOf, mine, refOf, type Actor } from './actor';
import type { AgentState } from './state';

/**
 * Adventurers × map 7: life on the croft lane.
 * - A guest waking at the croft camp (roadcamps.ts strikeCamp) walks over to the croft's gate stall before heading
 *   home: a short look (STALL_LOOK seconds) that may end in a real purchase (homestead.ts stallSale), then home down
 *   the lane to the town square.
 * - Growers off to tend the Tilled Field now and then go by way of the croft first (a grower's round): out along the
 *   road and up the lane to the gate, a look over the croft's beds and its stall, then back down the lane and on to
 *   the field.
 * Lines only on real moments (a sale, a price dearer than their belief, a bed really growing), on the croft's chat gap.
 * Runtime only: walkers carry task.ref CROFTWALK_REF (released on load and by the offline catch-up, which folds the
 * stall's trade into homestead.ts stallCoarse).
 *
 * Adventurers × map 8:
 * - Growers save a seed now and then from their commons harvest (Sim.doFarm -> saveSeed, at most SEED_KEEP of a kind,
 *   kept off the post), and a grower on a round may swap seed for the stall's produce: only when the stall's price
 *   suits their belief of the produce and the seed they part with is worth no more to them than what they take. The
 *   player's side counts the seed at the lower of the grower's belief and the General Goods price, so the stall gets
 *   at least its asking price in seed. The seed goes into the storehouse, the produce into the grower's bags; no gold
 *   moves (no ledger line), nothing is made.
 * - While the player stands by the stall, the guests looking it over linger (up to STALL_LINGER seconds) and trade
 *   through the campfire barter book (campbarter.ts, site STALL_SITE); a guest with goods to spare says so once.
 */

export const CROFTWALK_REF = 'croftwalk';
/** Seconds at the stall (guests) or at the gate looking over the beds (growers). */
export const STALL_LOOK: [number, number] = [4, 8];
export const ROUND_LOOK: [number, number] = [5, 10];
/** A grower setting off for the field goes by the croft this often; never more than ROUND_MAX at once. */
export const ROUND = { chance: 0.3, max: 2, level: 10 };
/** A walk that has not finished in this long (world seconds) simply ends. */
const WALK_FOR = 240;
/** Adventurers × map 8: seed a grower keeps from the commons rows (of each kind), and the odds (× the crop's seedBack). */
export const SEED_KEEP = 4;
export const SEED_SAVE = 0.25;
/** At most this much produce taken in one swap. */
export const SWAP_MAX = 3;
/** The barter book's site number for the gate stall (camps are 0 and up). */
export const STALL_SITE = -1;
/** Seconds a looker stays at the stall while the player stands by to barter. */
export const STALL_LINGER = 45;

interface Walk {
  kind: 'stall' | 'round';
  phase: 'out' | 'look' | 'back';
  at: number;
  /** S3.5b: whose croft they are off to, chosen as they set out; absent: nobody has one (a grower goes by all the same). */
  host?: Ref;
  /** Rounds: the field shift still to work once back down the lane (seconds). */
  farmFor: number;
  /** Map 8: the latest world time they stay at the stall while the player barters. */
  linger?: number;
}

interface CroftWalkRuntime {
  r: RNG;
  /** Map 8: the growers' seed saving, on its own stream (it never shifts the rounds' rolls). */
  seedR: RNG;
  walks: Map<string, Walk>;
  /** Counters (tests / curiosity). */
  stops: number;
  rounds: number;
  sales: number;
  swaps: number;
  /** Map 9: saved seed sown in the commons rows. */
  sown: number;
  /** Map 8: who has bartered with the player at the stall (their first trade bonds and gets a word). */
  bartered: Set<string>;
}

const RUNTIME = new WeakMap<Game, CroftWalkRuntime>();

export function croftWalkRuntime(g: Game): CroftWalkRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { r: new RNG((Math.floor(g.s.time) ^ 0x5a7e11) >>> 0), seedR: new RNG((Math.floor(g.s.time) ^ 0x5eed5a) >>> 0), walks: new Map(), stops: 0, rounds: 0, sales: 0, swaps: 0, sown: 0, bartered: new Set() };
    RUNTIME.set(g, rt);
    // a save made mid-walk comes back without it: they go about their day
    for (const a of g.s.agents) if (a.task.ref === CROFTWALK_REF) a.task = { kind: 'idle', until: 0 };
  }
  return rt;
}

/** Where a looker stands: in front of the gate stall (a tile beside the gate's apron), or null. */
export function stallStand(g: Game): [number, number] | null {
  const c = g.delve ? null : g.world.croft;
  if (!c) return null;
  const spots: [number, number][] = [
    [c.gx + 2, c.gy + 2],
    [c.gx + 1, c.gy + 2],
    [c.gx + 1, c.gy + 1],
    [c.gx + 3, c.gy + 2],
  ];
  for (const s of spots) if (g.world.walkable(s[0], s[1]) && !g.world.inCroft(s[0], s[1])) return s;
  return null;
}

function begin(g: Game, rt: CroftWalkRuntime, a: AgentState, w: Walk) {
  rt.walks.set(a.id, w);
  a.task = { kind: 'idle', ref: CROFTWALK_REF, until: g.now + WALK_FOR };
  const art = g.sim.rt.get(a.id);
  if (art) (art.target = null), (art.node = null), (art.think = 0);
}

/**
 * A croft camp guest, the fire struck at dawn: over to the gate stall for a look, then home down the lane. Needs the
 * claimed croft (the stall stands once it is) and the lane. True when they are on their way.
 */
export function stallStop(g: Game, a: AgentState): boolean {
  if (g.sim.isQuiet || !a.online || a.hp <= 0 || !croftRoute(g.world)) return false;
  const host = pickHost(g, a);
  if (!host) return false;
  const s = stallStand(g);
  const art = g.sim.rt.get(a.id);
  if (!s || !art) return false;
  const p = g.world.findPath(a.x, a.y, s[0], s[1], 2000);
  if (!p) return false;
  const rt = croftWalkRuntime(g);
  begin(g, rt, a, { kind: 'stall', phase: 'out', at: 0, farmFor: 0, host: host.ref });
  art.path = p;
  rt.stops++;
  return true;
}

/**
 * A grower setting off for the Tilled Field (Sim.chooseTask, task 'farm' for `farmFor` seconds) may go by way of the
 * croft: up the lane to the gate, a look, back down and on to the field. True when the farm task became the round.
 */
export function growerRound(g: Game, a: AgentState, farmFor: number): boolean {
  if (g.sim.isQuiet || g.delve || !a.online || !croftRoute(g.world)) return false;
  const rt = croftWalkRuntime(g);
  if (!rt.r.chance(ROUND.chance)) return false;
  let n = 0;
  for (const [id, w] of rt.walks) if (w.kind === 'round' && g.sim.byId(id)?.task.ref === CROFTWALK_REF) n++;
  if (n >= ROUND.max) return false;
  const s = stallStand(g);
  if (!s || !laneWalk(g, a, s)) return false;
  begin(g, rt, a, { kind: 'round', phase: 'out', at: 0, farmFor, host: pickHost(g, a)?.ref });
  rt.rounds++;
  return true;
}

const fill = (t: string, vars: Record<string, string | number>) => {
  for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
  return t;
};

/** At the stall: buy if the price suits (a real sale), else maybe a word on it. */
function lookAtStall(g: Game, rt: CroftWalkRuntime, a: AgentState, talk: boolean) {
  const h = mine(g).homestead;
  if (!h) return;
  const st = h.stall;
  if (st) {
    if (stallWants(a, st) && stallSale(g, a, rt.r, true) > 0) return void rt.sales++;
    if (talk && rt.r.chance(0.5)) croftSay(g, a, fill(rt.r.pick(STALL_DEAR_LINES), { p: g.p.name, crop: MAT[st.id]?.name ?? st.id, price: st.price }));
    return;
  }
  if (talk && rt.r.chance(0.3)) croftSay(g, a, fill(rt.r.pick(STALL_EMPTY_LINES), { p: g.p.name }));
}

/** A grower at the gate: a word on a bed really growing, and a look at the stall. */
function lookOverBeds(g: Game, rt: CroftWalkRuntime, a: AgentState) {
  const h = mine(g).homestead;
  if (!h) return;
  const bed = (h.garden ?? []).find((b) => b && CROP[b.crop]);
  if (bed && rt.r.chance(0.5)) croftSay(g, a, fill(rt.r.pick(ROUND_LINES), { p: g.p.name, crop: CROP[bed.crop].name }));
  if (seedSwap(g, a, true)) return;
  lookAtStall(g, rt, a, false);
}

// ------------------------------------------------------------------ Adventurers × map 8: seed for produce

/** A grower bags a commons harvest of `crop`: now and then they save a seed of it (Sim.doFarm). True when they did. */
export function saveSeed(g: Game, a: AgentState, crop: CropDef): boolean {
  const have = a.bag[crop.seed] ?? 0;
  if (have >= SEED_KEEP || !MAT[crop.seed]) return false;
  if (!croftWalkRuntime(g).seedR.chance(crop.seedBack * SEED_SAVE)) return false;
  a.bag[crop.seed] = have + 1;
  return true;
}

/** Seed a grower keeps rather than sells (Sim.doTrade: what they hold, up to SEED_KEEP; never bought toward). */
export function seedKeep(a: AgentState, needs: Record<string, number>) {
  for (let i = 0; i < CROPS.length; i++) {
    const id = CROPS[i].seed;
    const q = a.bag[id];
    if (q > 0) needs[id] = Math.max(needs[id] ?? 0, Math.min(q, SEED_KEEP));
  }
}

export interface SeedSwap {
  seed: string;
  /** Seeds the grower leaves. */
  q: number;
  /** Produce they take off the stall. */
  n: number;
}

/** The swap this grower would make at the stall now (the most produce, then the least seed), or null. */
export function seedSwapFor(g: Game, a: AgentState): SeedSwap | null {
  const st = mine(g).homestead?.stall;
  if (!st || a.hp <= 0) return null;
  const want = a.beliefs[st.id] ?? MAT[st.id]?.baseValue ?? 0;
  // the stall's price must suit what they believe the produce worth
  if (!(st.price <= want)) return null;
  let best: SeedSwap | null = null;
  for (const c of CROPS) {
    const have = a.bag[c.seed] ?? 0;
    if (have < 1 || !MAT[c.seed]) continue;
    const own = a.beliefs[c.seed] ?? MAT[c.seed].baseValue;
    // the player's side: never more than the General Goods would ask for the seed
    const worth = Math.min(own, c.seedPrice);
    if (!(worth > 0)) continue;
    const n = Math.min(st.n, SWAP_MAX, Math.floor((have * worth) / st.price));
    if (n < 1) continue;
    const q = Math.ceil((n * st.price) / worth);
    // their side: the seed they part with is worth no more to them than the produce they take
    if (q > have || q * own > n * want || storeRoom(g, c.seed) < q) continue;
    if (!best || n > best.n || (n === best.n && q < best.q)) best = { seed: c.seed, q, n };
  }
  return best;
}

/** A real swap at the stall: the seed into the storehouse, the produce into the grower's bags. True when it happened. */
export function seedSwap(g: Game, a: AgentState, live: boolean): boolean {
  const h = mine(g).homestead;
  const st = h?.stall;
  const sw = h && st ? seedSwapFor(g, a) : null;
  if (!h || !st || !sw) return false;
  a.bag[sw.seed] -= sw.q;
  if (a.bag[sw.seed] <= 0) delete a.bag[sw.seed];
  h.store[sw.seed] = (h.store[sw.seed] ?? 0) + sw.q;
  const crop = st.id;
  st.n -= sw.n;
  if (st.n <= 0) delete h.stall;
  a.bag[crop] = (a.bag[crop] ?? 0) + sw.n;
  croftWalkRuntime(g).swaps++;
  // Map 9: the stall's swaps all told (saved), and offline ones told once back
  const t = (h.swapped ??= { n: 0, seed: 0, times: 0 });
  t.n += sw.n;
  t.seed += sw.q;
  t.times++;
  if (!live) {
    const aw = (homeRuntime(g).awaySwaps ??= { times: 0, seed: 0 });
    aw.times++;
    aw.seed += sw.q;
  }
  if (live && !g.sim.isQuiet) {
    const vars = { p: g.p.name, q: sw.q, seed: MAT[sw.seed].name, n: sw.n, crop: MAT[crop].name };
    g.system(fill('{who} swapped {q} {seed} for {n} {crop} at your gate stall (the seed is in your storehouse).', { ...vars, who: a.name }), '#cfe8b0');
    croftSay(g, a, fill(croftWalkRuntime(g).r.pick(SEED_SWAP_LINES), vars));
  }
  g.emit('homestead');
  return true;
}

// ------------------------------------------------------------------ Adventurers × map 9: growers sow saved seed

/** A grower sows saved seed this often (per harvest roll) when they hold at least SOW_MIN of a kind. */
export const SEED_SOW = 0.25;
/** They always keep one back for the stall. */
export const SOW_MIN = 2;

/**
 * A seasoned grower bagging a commons harvest (Sim.doFarm, and the coarse farm offline) may first sow a saved seed of
 * a crop they can grow: the seed is used up and that row yields the crop (one more than an unsown row: the caller adds
 * it). Rolled on the seed stream. Returns the crop sown, or null.
 */
export function sowSaved(g: Game, a: AgentState, level: number, live: boolean): CropDef | null {
  let pick: CropDef | null = null;
  for (let i = 0; i < CROPS.length; i++) {
    const c = CROPS[i];
    if (c.level > level || (a.bag[c.seed] ?? 0) < SOW_MIN) continue;
    if (!pick || (a.beliefs[c.id] ?? MAT[c.id].baseValue) > (a.beliefs[pick.id] ?? MAT[pick.id].baseValue)) pick = c;
  }
  if (!pick) return null;
  const rt = croftWalkRuntime(g);
  if (!rt.seedR.chance(SEED_SOW)) return null;
  if (--a.bag[pick.seed] <= 0) delete a.bag[pick.seed];
  rt.sown++;
  if (live && !g.sim.isQuiet && rt.seedR.chance(0.15)) {
    a.lastChat = g.now;
    g.sim.queueLine(a.name, fill((rt.seedR.pick(SEED_SOW_LINES), g.sim.chatter.own(SEED_SOW_LINES)), { crop: pick.name, seed: MAT[pick.seed].name }), rt.seedR.range(0.6, 1.6));
  }
  return pick;
}

// ------------------------------------------------------------------ Adventurers × map 8: barter at the stall

const playerAtStall = (g: Game): boolean => {
  const s = stallStand(g);
  return !!s && !g.delve && dist(g.p.x, g.p.y, s[0] + 0.5, s[1] + 0.5) <= BARTER_RANGE;
};

/** Whose croft is this walk to? (S3.5b: nobody's is the solo player's; undefined: they have left the game.) */
const hostOf = (g: Game, w: Walk): Actor | undefined => actorOf(g, w.host ?? SOLO_REF);

/** Lookers at the acting player's gate stall right now (guests and growers standing there), for the barter book. */
export function stallBarterers(g: Game): AgentState[] {
  const rt = RUNTIME.get(g);
  const out: AgentState[] = [];
  if (!rt) return out;
  for (const [id, w] of rt.walks) {
    if (w.phase !== 'look' || (w.host ?? SOLO_REF) !== refOf(g)) continue;
    const a = g.sim.byId(id);
    if (a && a.online && a.hp > 0 && a.task.ref === CROFTWALK_REF) out.push(a);
  }
  return out;
}

/**
 * Adventurers × map 9: the player clicked this adventurer. A looker at the stall (not a rival) waits a little longer
 * for the player to come over and barter (never past their linger). True when they are a looker: the click barters.
 */
export function holdStallLooker(g: Game, a: AgentState): boolean {
  const w = RUNTIME.get(g)?.walks.get(a.id);
  if (!w || w.phase !== 'look' || (w.host ?? SOLO_REF) !== refOf(g) || !a.online || a.hp <= 0 || a.task.ref !== CROFTWALK_REF || affinity(a, refOf(g)) <= RIVAL) return false;
  w.at = Math.max(w.at, Math.min(w.linger ?? 0, g.now + 15));
  return true;
}

/** A guest just come to the stall with the player standing by: a word on what they would trade (real goods). */
function offerBarter(g: Game, rt: CroftWalkRuntime, a: AgentState) {
  if (!playerAtStall(g)) return;
  const sells = barterOffers(g, [a]).sells;
  if (!sells.length || !rt.r.chance(0.6)) return;
  croftSay(g, a, fill(rt.r.pick(STALL_BARTER_OFFER_LINES), { p: g.p.name, mat: MAT[sells[0].mat].name }));
}

/** A croft walker's idle step (task.ref CROFTWALK_REF, from Sim.updateAgent). */
export function croftWalkAct(g: Game, a: AgentState) {
  const rt = RUNTIME.get(g);
  const w = rt?.walks.get(a.id);
  const art = g.sim.rt.get(a.id);
  if (!rt || !w || !art) {
    a.task = { kind: 'idle', until: 0 };
    return;
  }
  if (art.path.length) return;
  const host = hostOf(g, w);
  // S3.5b: the owner acts (their stall, their beds, their gate); gone from the game, the walk ends where they stand
  if (!host) return finish(g, rt, a, w);
  g.withActor(host, () => walkStep(g, rt, a, w));
}

function walkStep(g: Game, rt: CroftWalkRuntime, a: AgentState, w: Walk) {
  if (w.phase === 'out') {
    w.phase = 'look';
    w.at = g.now + rt.r.range(...(w.kind === 'stall' ? STALL_LOOK : ROUND_LOOK));
    w.linger = g.now + STALL_LINGER;
    if (w.kind === 'stall') {
      lookAtStall(g, rt, a, true);
      offerBarter(g, rt, a);
    } else lookOverBeds(g, rt, a);
    // the croft window's stall shows who is there to barter with
    if (playerAtStall(g)) g.emit('homestead');
    return;
  }
  if (w.phase === 'look') {
    if (g.now < w.at) return;
    // the player standing by to barter: they stay a while longer (never past the linger)
    if (g.now < (w.linger ?? 0) && playerAtStall(g)) {
      w.at = g.now + 1;
      return;
    }
    w.phase = 'back';
    if (playerAtStall(g)) g.emit('homestead');
    // home down the lane (or, with no way onto it, the walk simply ends where they stand)
    if (!laneHome(g, a)) finish(g, rt, a, w);
    return;
  }
  finish(g, rt, a, w);
}

function finish(g: Game, rt: CroftWalkRuntime, a: AgentState, w: Walk) {
  rt.walks.delete(a.id);
  a.task = w.kind === 'round' && w.farmFor > 0 ? { kind: 'farm', until: g.now + w.farmFor } : { kind: 'idle', until: 0 };
}

/** What the profile and the hover tag say a croft walker is doing, or null. */
export function croftWalkDoing(g: Game, a: AgentState): string | null {
  if (a.task.ref !== CROFTWALK_REF) return null;
  const w = RUNTIME.get(g)?.walks.get(a.id);
  if (!w) return null;
  if (w.kind === 'stall') return w.phase === 'back' ? LANE_DOING : STALL_STOP_DOING;
  return w.phase === 'back' ? ROUND_BACK_DOING : ROUND_DOING;
}

/** Offline catch-up: nobody walks the lane in the coarse sim (the stall's trade is folded into stallCoarse). */
export function croftWalkCoarse(g: Game) {
  const rt = RUNTIME.get(g);
  if (!rt || !rt.walks.size) return;
  for (const [id, w] of rt.walks) {
    const a = g.sim.byId(id);
    if (a && a.task.ref === CROFTWALK_REF) a.task = w.kind === 'round' ? { kind: 'farm', until: g.now + w.farmFor } : { kind: 'idle', until: 0 };
  }
  rt.walks.clear();
}
