import { RNG } from '../core/rng';
import { CROP } from '../data/crops';
import { MAT } from '../data/items';
import { LANE_DOING, ROUND_BACK_DOING, ROUND_DOING, ROUND_LINES, STALL_DEAR_LINES, STALL_EMPTY_LINES, STALL_STOP_DOING } from '../data/homestead';
import { croftRoute, laneHome, laneWalk } from './croftlane';
import type { Game } from './game';
import { croftSay, stallSale, stallWants } from './homestead';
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
 */

export const CROFTWALK_REF = 'croftwalk';
/** Seconds at the stall (guests) or at the gate looking over the beds (growers). */
export const STALL_LOOK: [number, number] = [4, 8];
export const ROUND_LOOK: [number, number] = [5, 10];
/** A grower setting off for the field goes by the croft this often; never more than ROUND_MAX at once. */
export const ROUND = { chance: 0.3, max: 2, level: 10 };
/** A walk that has not finished in this long (world seconds) simply ends. */
const WALK_FOR = 240;

interface Walk {
  kind: 'stall' | 'round';
  phase: 'out' | 'look' | 'back';
  at: number;
  /** Rounds: the field shift still to work once back down the lane (seconds). */
  farmFor: number;
}

interface CroftWalkRuntime {
  r: RNG;
  walks: Map<string, Walk>;
  /** Counters (tests / curiosity). */
  stops: number;
  rounds: number;
  sales: number;
}

const RUNTIME = new WeakMap<Game, CroftWalkRuntime>();

export function croftWalkRuntime(g: Game): CroftWalkRuntime {
  let rt = RUNTIME.get(g);
  if (!rt) {
    rt = { r: new RNG((Math.floor(g.s.time) ^ 0x5a7e11) >>> 0), walks: new Map(), stops: 0, rounds: 0, sales: 0 };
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
  if (g.sim.isQuiet || !a.online || a.hp <= 0 || !g.s.homestead || !croftRoute(g.world)) return false;
  const s = stallStand(g);
  const art = g.sim.rt.get(a.id);
  if (!s || !art) return false;
  const p = g.world.findPath(a.x, a.y, s[0], s[1], 2000);
  if (!p) return false;
  const rt = croftWalkRuntime(g);
  begin(g, rt, a, { kind: 'stall', phase: 'out', at: 0, farmFor: 0 });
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
  begin(g, rt, a, { kind: 'round', phase: 'out', at: 0, farmFor });
  rt.rounds++;
  return true;
}

const fill = (t: string, vars: Record<string, string | number>) => {
  for (const k in vars) t = t.split(`{${k}}`).join(String(vars[k]));
  return t;
};

/** At the stall: buy if the price suits (a real sale), else maybe a word on it. */
function lookAtStall(g: Game, rt: CroftWalkRuntime, a: AgentState, talk: boolean) {
  const h = g.s.homestead;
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
  const h = g.s.homestead;
  if (!h) return;
  const bed = (h.garden ?? []).find((b) => b && CROP[b.crop]);
  if (bed && rt.r.chance(0.5)) croftSay(g, a, fill(rt.r.pick(ROUND_LINES), { p: g.p.name, crop: CROP[bed.crop].name }));
  lookAtStall(g, rt, a, false);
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
  if (w.phase === 'out') {
    w.phase = 'look';
    w.at = g.now + rt.r.range(...(w.kind === 'stall' ? STALL_LOOK : ROUND_LOOK));
    if (w.kind === 'stall') lookAtStall(g, rt, a, true);
    else lookOverBeds(g, rt, a);
    return;
  }
  if (w.phase === 'look') {
    if (g.now < w.at) return;
    w.phase = 'back';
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
