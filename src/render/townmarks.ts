// The three marks of a town as they are drawn (docs/design/town/people.md §5): how far each is mended. The gate's leaves
// and the stalls' cloth are the kit's (three/kit/dress.ts `staged`); the lamps are the game's own, and the rule of which
// burn is here. Plain data, no drawing.
import type { MarkId } from '../data/townsfolk';
import type { TownPlan } from '../data/towns/types';
import type { Stage } from '../game/townkit';

/** Each mark's stage. One left out is drawn as a town without residents shows it. */
export type TownMarks = Readonly<Partial<Record<MarkId, Stage>>>;
export const NO_MARKS: TownMarks = Object.freeze({});

const NEEDS = new WeakMap<TownPlan, Uint8Array>();

/**
 * The stage each lamp of the plan needs to burn: 0 always (the nearest to a service's door, which its keeper tends; the last one, the green one, which is not
 * the town's), 1 worn, 2 sound. A third of the town's own lamps (the plan's, less the green one) needs 2: "one in three is
 * dark", those farthest from each other, so that no street goes black.
 */
export function lampNeeds(plan: TownPlan): Uint8Array {
  let need = NEEDS.get(plan);
  if (need) return need;
  NEEDS.set(plan, (need = new Uint8Array(plan.lamps.length)));
  const own = plan.lamps.length - 1, doors = plan.plots.flatMap((p) => (p.service && p.door ? [p.door] : []));
  need.fill(1, 0, own);
  for (const [x, y] of doors) {
    let at = 0, near = Infinity;
    for (let i = 0; i < own; i++) { const d = Math.hypot(x - plan.lamps[i][0], y - plan.lamps[i][1]); if (d < near) (near = d), (at = i); }
    if (near < Infinity) need[at] = 0;
  }
  const dark: number[] = [];
  while (dark.length < Math.floor(own / 3)) {
    let best = -1, far = -1;
    for (let i = 0; i < own; i++) {
      if (need[i] !== 1) continue;
      const [x, y] = plan.lamps[i], d = Math.min(...(dark.length ? dark.map((j) => plan.lamps[j]) : [plan.arrive]).map(([a, b]) => Math.hypot(a - x, b - y)));
      if (d > far) (far = d), (best = i);
    }
    if (best < 0) break;
    need[best] = 2;
    dark.push(best);
  }
  return need;
}
/** Whether a lamp (its index in the plan) burns; with no stage they all do. */
export const lampBurns = (plan: TownPlan, i: number, stage: Stage | undefined): boolean => stage === undefined || lampNeeds(plan)[i] <= stage;
