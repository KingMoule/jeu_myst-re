/**
 * What a gatherer is after at a node (docs/design/skills-next.md §4; rows: data/aims.ts). The player's choice is kept by
 * node kind in `p.aims`; an adventurer's is worked out each time.
 */
import { AIM_WEAR, NODE_AIMS, type NodeAim } from '../data/aims';
import { BOOK_AIMS } from '../data/itembook';
import { MAT, NODE_DEF, NODE_DEFS, type GatherNodeDef } from '../data/items';
import { BLUE_BANK } from '../data/kiln';
import { KILN_OPEN } from '../data/kilnopen';
import { levelForXp, type SkillId } from '../data/skills';
import type { Game } from './game';
import { countMat } from './inventory';
import type { AgentState, PlayerState } from './state';
import type { GatherNode } from './world';
import type { GameWorld } from './worldlike';

/** What one harvest gives. `level` is the one the speed bonus counts from (`Game.gatherTime`): the aim's own, not the node's. */
export interface Catch {
  yields: string;
  level: number;
  xp: number;
  time: number;
  /** What it takes and now and then uses up (AIM_WEAR). */
  gear?: string;
}

const plain = (def: GatherNodeDef): Catch => ({ yields: def.yields, level: def.level, xp: def.xp, time: def.time });
const caught = (aim: NodeAim): Catch => ({ yields: aim.id, level: aim.level, xp: aim.xp, time: aim.time, ...(aim.gear && { gear: aim.gear }) });

const NONE: readonly NodeAim[] = [];
const AT = new Map<string, NodeAim[]>();
/** The same at a shoal over blue clay, where some aims of the Trout Run are taken too. */
const AT_BLUE = new Map<string, NodeAim[]>();
const put = (at: Map<string, NodeAim[]>, node: string, aim: NodeAim) => {
  const rows = at.get(node);
  if (rows) rows.push(aim);
  else at.set(node, [aim]);
};
/** The node kind whose shoals may lie over blue clay. */
const SHOAL = 'fish_minnow';
for (const aim of [...NODE_AIMS].sort((a, b) => a.level - b.level)) {
  put(AT, aim.node, aim);
  if (aim.node === SHOAL || aim.blue) put(AT_BLUE, SHOAL, aim);
}

/** The aims of a node kind, by level (for the chips; the plain catch is not one of them); `blue`: it lies over blue clay (`blueWater`). None while closed. */
export function aimsAt(node: string, blue = false): readonly NodeAim[] {
  return (KILN_OPEN && ((blue && AT_BLUE.get(node)) || AT.get(node))) || NONE;
}

/** Does this water lie over blue clay: a Trout Run, any on fen ground (family 2), the one at BLUE_BANK? The slow fish of the runs keep to it. Pure. */
export function blueWater(world: Pick<GameWorld, 'zoneAt'>, node: Pick<GatherNode, 'x' | 'y' | 'def'>): boolean {
  return node.def.skill === 'fishing' && (node.def.tier === 2 || world.zoneAt(node.x, node.y) === 2 || (node.x === BLUE_BANK[0] && node.y === BLUE_BANK[1]));
}

/** The node kinds by their plain good. */
const NODE_OF: ReadonlyMap<string, GatherNodeDef> = new Map(NODE_DEFS.map((n) => [n.yields, n]));
/** The node an aim's good is taken at; undefined for a plain good, for what no node gives, and while closed. */
export function aimNode(good: string): GatherNodeDef | undefined {
  const aim = KILN_OPEN ? NODE_AIMS.find((a) => a.id === good) : undefined;
  return aim && NODE_DEF[aim.node];
}

/** What the player takes there: the kept aim if it is one of that water's, their level allows it and its gear is in the bags, else the plain catch. */
export function aimOf(p: Pick<PlayerState, 'aims' | 'xp' | 'inv'>, def: GatherNodeDef, blue = false): Catch {
  const id = p.aims?.[def.id];
  const aim = id ? aimsAt(def.id, blue).find((a) => a.id === id) : undefined;
  return aim && levelForXp(p.xp[def.skill]) >= aim.level && (!aim.gear || countMat(p.inv, aim.gear) > 0) ? caught(aim) : plain(def);
}

/**
 * Keeps the aim `id` for a node kind; its plain good forgets it. 'ok', 'bad' (no such node or aim, or closed), 'locked'
 * (level). Emits 'inv'. The op of the same name (ops.ts) checks no place, and no gear: it is asked for at each catch (`aimOf`).
 */
export function setAim(g: Game, node: string, id: string): string {
  const def = NODE_DEF[node];
  if (!KILN_OPEN || !def) return 'bad';
  if (id === def.yields) {
    if (g.p.aims) {
      delete g.p.aims[node];
      if (!Object.keys(g.p.aims).length) delete g.p.aims;
    }
  } else {
    const aim = aimsAt(node, true).find((a) => a.id === id);
    if (!aim) return 'bad';
    if (g.level(def.skill) < aim.level) return 'locked';
    (g.p.aims ??= {})[node] = id;
  }
  g.emit('inv');
  return 'ok';
}

/** Repairs a loaded `p.aims`: a node kind or an aim this build does not know goes; an empty one goes whole. */
export function aimsMend(p: PlayerState): void {
  const aims = p.aims;
  if (aims && typeof aims === 'object') {
    for (const [node, id] of Object.entries(aims)) if (!NODE_AIMS.some((a) => (a.node === node || (a.blue && node === SHOAL)) && a.id === id)) delete aims[node];
    if (Object.keys(aims).length) return;
  }
  delete p.aims;
}

/** The id hash of sim.ts `isMason`, on another quarter of the roll (no rng drawn, so old saves get theirs too). */
export function isChooser(id: string): boolean {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) % 4 === 0;
}

/** How far an aim's good must stand above the plain one before they change their work for it. */
const AIM_LEAD = 1.15;
/** How dear a good is to them: its price as they believe it against its worth (1: what it is worth). */
export const dearness = (a: AgentState, good: string): number => (a.beliefs[good] ?? MAT[good].baseValue) / MAT[good].baseValue;

/** What a second there brings them, at the prices they believe, a tenth of the gear counted. */
const worthOf = (a: AgentState, c: Catch): number => ((a.beliefs[c.yields] ?? MAT[c.yields].baseValue) - (c.gear ? AIM_WEAR * (a.beliefs[c.gear] ?? MAT[c.gear].baseValue) : 0)) / c.time;

/** The item book's steady goods (docs/design/items2.md §5.1): they go after one from so many levels above it. */
const STEADY: ReadonlySet<string> = new Set(BOOK_AIMS.map((x) => x.id));
const STEADY_OVER = 2;
/** ...and not while they still carry so many of it unsold, a stint's worth: a good nobody buys keeps the price they believe in, so the pile is the only sign that there is enough. */
const STEADY_HELD = 150;

/**
 * What an adventurer takes there. Whoever holds the gear of an aim (they bought it for that: `gearAim`) goes after it
 * while it brings more a second than the plain catch. Else one in four looks for what is wanted: of the aims their level allows, the good that is
 * dearest against its worth, when it stands above the plain one by AIM_LEAD (a tie: the lower level). While the plain
 * good itself is dear (over its worth) nobody leaves it. The others, whoever works on a notice (`errand`) and everybody
 * while closed take the plain catch. No dice.
 */
export function agentAim(a: AgentState, def: GatherNodeDef, errand = false): Catch {
  const aims = aimsAt(def.id);
  if (errand || !aims.length) return plain(def);
  const level = levelForXp(a.xp[def.skill] ?? 0);
  for (const aim of aims) {
    if (!aim.gear || aim.level > level || !(a.bag[aim.gear] > 0)) continue;
    const c = caught(aim);
    if (worthOf(a, c) > worthOf(a, plain(def))) return c;
  }
  if (!isChooser(a.id)) return plain(def);
  const own = dearness(a, def.yields);
  if (own > 1) return plain(def);
  let best: NodeAim | undefined;
  let most = own * AIM_LEAD;
  for (const aim of aims) {
    const steady = STEADY.has(aim.id);
    if (aim.level + (steady ? STEADY_OVER : 0) > level || aim.gear || (steady && a.bag[aim.id] > STEADY_HELD)) continue;
    const n = dearness(a, aim.id);
    if (n > most) (best = aim), (most = n);
  }
  return best ? caught(best) : plain(def);
}

const GEAR_AIMS: readonly NodeAim[] = NODE_AIMS.filter((x) => x.gear);
/** The gathering skills beside Fishing with an aim that wants gear. */
export const GEAR_SKILLS: readonly SkillId[] = [...new Set(GEAR_AIMS.map((x) => NODE_DEF[x.node].skill))].filter((k) => k !== 'fishing');
const GEARS: readonly string[] = [...new Set(GEAR_AIMS.map((x) => x.gear!))];
/** Which gear of an aim they hold, as one number: it moves when any is bought or lost (Sim.haul keeps an answer by it). */
export function gearHeld(a: AgentState): number {
  let held = 0;
  for (let i = 0; i < GEARS.length; i++) if (a.bag[GEARS[i]] > 0) held += 2 ** i;
  return held;
}
/**
 * The aim that wants gear an adventurer would be after with this skill, wherever it is taken: the one that brings the
 * most a second of those their level allows, when that is more than the plain catch of `def`, their best node, brings.
 * `held`: only one whose gear they hold. No dice.
 */
export function gearAim(a: AgentState, def: GatherNodeDef, held: boolean): NodeAim | undefined {
  let best: NodeAim | undefined;
  if (!KILN_OPEN || !GEAR_AIMS.some((x) => NODE_DEF[x.node].skill === def.skill)) return best;
  const level = levelForXp(a.xp[def.skill] ?? 0);
  let most = worthOf(a, plain(def));
  for (const aim of GEAR_AIMS) {
    if (aim.level > level || NODE_DEF[aim.node].skill !== def.skill || (held && !(a.bag[aim.gear!] > 0))) continue;
    const n = worthOf(a, caught(aim));
    if (n > most) (best = aim), (most = n);
  }
  return best;
}

/** The good an adventurer really brings home from the nodes of a plain good (their talk names that one). */
export function agentGood(a: AgentState, plainGood: string, errand = false): string {
  const def = NODE_OF.get(plainGood);
  return def ? agentAim(a, def, errand).yields : plainGood;
}
