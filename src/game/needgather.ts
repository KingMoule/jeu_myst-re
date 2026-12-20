import { NODE_DEFS, type GatherNodeDef } from '../data/items';
import { RECIPES, type Recipe } from '../data/recipes';
import { levelForXp } from '../data/skills';
import type { AgentState, GameState } from './state';

/**
 * Needs follow-up (sim critic): a crafter who pinned an inputs Need on the board (needs.ts: they lack a craft's input
 * and the market cannot cover it) and has the gathering skill for that input leans toward going out to gather it.
 * One bounded pull on the live task choice (Sim.chooseTask) and a node preference in doGather; nothing saved (the
 * hint lives in the runtime), the offline catch-up is untouched. The pull ends when the Need comes down (the bag holds
 * the quantity: needs.ts settled), expires or is filled by someone else.
 */

/** Added to the gather weight of the task roll (the personality weights sum to about 1): bounded, never a certainty. */
export const NEED_GATHER_PULL = 0.3;
/** Only these skills are ever sent for (the masons' crags are left out: a mason never lacks stone they could cut). */
const NEED_GATHER_SKILLS = new Set(['logging', 'mining', 'fishing', 'herbalism']);

/** The node a raw material grows on (the lowest-level one), or none for a made or found good. Built once. */
const NODE_FOR = new Map<string, GatherNodeDef>();
for (const d of NODE_DEFS) {
  if (!NEED_GATHER_SKILLS.has(d.skill)) continue;
  const o = NODE_FOR.get(d.yields);
  if (!o || d.level < o.level) NODE_FOR.set(d.yields, d);
}

/** The recipes that make a material (for a Need on a made good: its raw inputs are what they go out for). Built once. */
const MAKES = new Map<string, Recipe[]>();
for (const r of RECIPES) {
  if (!r.outMat || !r.inputs.some((i) => NODE_FOR.has(i.id))) continue;
  const l = MAKES.get(r.outMat.id) ?? [];
  l.push(r);
  MAKES.set(r.outMat.id, l);
}

export function gatherNodeFor(mat: string): GatherNodeDef | undefined {
  return NODE_FOR.get(mat);
}

const canWork = (a: AgentState, d: GatherNodeDef) => levelForXp(a.xp[d.skill]) >= d.level;

/**
 * The raw input this adventurer would go and gather for their own open inputs Need, if any: one they still lack and
 * whose node their gathering level can work. The Need's own material when it is raw; for a made good (a crafter's
 * leather, a smith's bar), a raw input of a recipe they can make it with. Cheap: a walk over the board's few open
 * needs and a material's handful of recipes, no allocation.
 */
/** The Need the last non-null needGatherWant answered for (its id), read right after the call. */
let wantNeed = 0;
export function lastWantNeed(): number {
  return wantNeed;
}

export function needGatherWant(s: GameState, a: AgentState): GatherNodeDef | null {
  const open = s.contracts?.needs?.open;
  if (!open) return null;
  for (let i = 0; i < open.length; i++) {
    const n = open[i];
    if (n.by !== a.id || n.kind !== 'inputs' || n.q || !n.mat) continue;
    const short = (n.qty ?? 0) - (a.bag[n.mat] ?? 0);
    if (short <= 0) continue;
    const d = NODE_FOR.get(n.mat);
    if (d) {
      if (canWork(a, d)) return (wantNeed = n.id), d;
      continue;
    }
    const rs = MAKES.get(n.mat);
    if (!rs) continue;
    for (let k = 0; k < rs.length; k++) {
      const r = rs[k];
      if (levelForXp(a.xp[r.skill]) < r.level) continue;
      const crafts = Math.ceil(short / r.outMat!.qty);
      for (let j = 0; j < r.inputs.length; j++) {
        const x = r.inputs[j];
        const nd = NODE_FOR.get(x.id);
        if (nd && canWork(a, nd) && (a.bag[x.id] ?? 0) < x.qty * crafts) return (wantNeed = n.id), nd;
      }
    }
  }
  return null;
}
