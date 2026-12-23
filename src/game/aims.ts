/**
 * What a gatherer is after at a node (docs/design/skills-next.md §4; rows: data/aims.ts). The player's choice is kept by
 * node kind in `p.aims`; an adventurer's is worked out each time.
 */
import { NODE_AIMS, type NodeAim } from '../data/aims';
import { MAT, NODE_DEF, type GatherNodeDef } from '../data/items';
import { KILN_OPEN } from '../data/kilnopen';
import { levelForXp } from '../data/skills';
import type { Game } from './game';
import type { AgentState, PlayerState } from './state';

/** What one harvest gives. `level` is the one the speed bonus counts from (`Game.gatherTime`): the aim's own, not the node's. */
export interface Catch {
  yields: string;
  level: number;
  xp: number;
  time: number;
}

const plain = (def: GatherNodeDef): Catch => ({ yields: def.yields, level: def.level, xp: def.xp, time: def.time });
const caught = (aim: NodeAim): Catch => ({ yields: aim.id, level: aim.level, xp: aim.xp, time: aim.time });

const NONE: readonly NodeAim[] = [];
const AT = new Map<string, NodeAim[]>();
for (const aim of [...NODE_AIMS].sort((a, b) => a.level - b.level)) {
  const rows = AT.get(aim.node);
  if (rows) rows.push(aim);
  else AT.set(aim.node, [aim]);
}

/** The aims of a node kind, by level (for the chips; the plain catch is not one of them). None while closed. */
export function aimsAt(node: string): readonly NodeAim[] {
  return (KILN_OPEN && AT.get(node)) || NONE;
}

/** What the player takes there: the kept aim if it is one of that node's and their level allows it, else the plain catch. */
export function aimOf(p: Pick<PlayerState, 'aims' | 'xp'>, def: GatherNodeDef): Catch {
  const id = p.aims?.[def.id];
  const aim = id ? aimsAt(def.id).find((a) => a.id === id) : undefined;
  return aim && levelForXp(p.xp[def.skill]) >= aim.level ? caught(aim) : plain(def);
}

/**
 * Keeps the aim `id` for a node kind; its plain good forgets it. 'ok', 'bad' (no such node or aim, or closed), 'locked'
 * (level). Emits 'inv'. The op of the same name (ops.ts) checks no place.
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
    const aim = aimsAt(node).find((a) => a.id === id);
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
    for (const [node, id] of Object.entries(aims)) if (!NODE_AIMS.some((a) => a.node === node && a.id === id)) delete aims[node];
    if (Object.keys(aims).length) return;
  }
  delete p.aims;
}

/** The id hash of sim.ts `isMason`, on another quarter of the roll (no rng drawn, so old saves get theirs too). */
function isChooser(id: string): boolean {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) % 4 === 0;
}

/**
 * What an adventurer takes there. One in four takes, of the aims their level allows and the plain catch, the best
 * `a.beliefs[good] / time` (a tie: the plain catch, then the lower level); the others, whoever works on a notice (`errand`)
 * and everybody while closed, the plain catch. No dice.
 */
export function agentAim(a: AgentState, def: GatherNodeDef, errand = false): Catch {
  const aims = aimsAt(def.id);
  if (errand || !aims.length || !isChooser(a.id)) return plain(def);
  const level = levelForXp(a.xp[def.skill] ?? 0);
  const rate = (good: string, time: number) => (a.beliefs[good] ?? MAT[good].baseValue) / time;
  let best: NodeAim | undefined;
  let bestRate = rate(def.yields, def.time);
  for (const aim of aims) {
    if (aim.level > level) continue;
    const r = rate(aim.id, aim.time);
    if (r > bestRate) {
      best = aim;
      bestRate = r;
    }
  }
  return best ? caught(best) : plain(def);
}
