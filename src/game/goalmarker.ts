// Onboarding marker: where in the world the current guided goal points (a node to gather, a monster, a town station).
// Pure: everything it needs comes in as plain data, so it is easy to test and cheap to call a few times a second.
import { GOAL_ORDER, type Goal } from './goals';

/** What a goal points at in the world: a spot is one of MarkerWorld.spots by kind (a place, a warren, the Stair). */
export type GoalTargetSpec = { node: string } | { station: string } | { monster: true } | { spot: string };

/** Goals with a meaningful world target. Goals not listed here (levels, gold, gear slots...) show no marker. */
export const GOAL_TARGETS: Record<string, GoalTargetSpec> = {
  chop: { node: 'tree_pine' },
  slime: { monster: true },
  post: { station: 'market' },
  fish: { node: 'fish_minnow' },
  cook: { station: 'hearth' },
  herbs: { node: 'herb_dawnpetal' },
  brew: { station: 'alembic' },
  mine: { node: 'rock_copper' },
  smelt: { station: 'forge' },
  disenchant: { station: 'runestone' },
  repair: { station: 'vendor' },
  sell: { station: 'vendor' },
  plank: { station: 'workbench' },
  lore: { node: 'tree_pine' },
  lookout: { spot: 'gw_lookout' },
  cache: { spot: 'gw_cache' },
  seeds: { station: 'field' },
  snare: { spot: 'warren' },
  cairn: { spot: 'gw_cairn' },
  rootgrubber: { spot: 'gw_den' },
  stair: { spot: 'stair' },
  talisman: { station: 'lodge' },
  tan: { station: 'tannery' },
  satchel: { station: 'tannery' },
  firstcourse: { station: 'yard' },
  ferryman: { spot: 'mf_skiff' },
  lantern: { spot: 'mf_lantern' },
  embers: { spot: 'ar_forge' },
  beacon: { spot: 'ar_beacon' },
  outpost: { spot: 'outpost' },
  claim: { station: 'homestead' },
  raise: { station: 'homestead' },
  kitchen: { station: 'homestead' },
};

/** A marked spot in the world for goals that point at no node, station or monster. */
export interface MarkerSpot {
  kind: string;
  x: number;
  y: number;
  label: string;
}

/** The goal the goals panel shows: the first one along the guided path not done whose prerequisite is done. */
export function currentGoal(done: readonly string[]): Goal | undefined {
  return GOAL_ORDER.find((x) => !done.includes(x.id) && (!x.requires || done.includes(x.requires)));
}

export interface MarkerWorld {
  px: number;
  py: number;
  nodes: readonly { x: number; y: number; charges: number; def: { id: string } }[];
  stations: readonly { id: string; name: string; x: number; y: number }[];
  monsters: readonly { x: number; y: number; dead: boolean; boss: boolean; elite?: unknown; level: number; name: string }[];
  /** Places, warrens, the Hollow Stair's mouth... (centre of their tile). Optional. */
  spots?: readonly MarkerSpot[];
}

export interface GoalTarget {
  x: number;
  y: number;
  kind: 'node' | 'station' | 'monster' | 'spot';
  label: string;
  /** The node kind, station id or spot kind it points at ('' for monsters). */
  ref: string;
  /** Distance from the player, in tiles. */
  dist: number;
}

/** Nearest matching target for a goal, or null when the goal has none (or nothing matches right now). */
export function findGoalTarget(goalId: string | undefined, w: MarkerWorld, nodeName: (id: string) => string = (id) => id): GoalTarget | null {
  return findTarget(goalId ? GOAL_TARGETS[goalId] : undefined, w, nodeName);
}

/** Nearest match for a target spec (a guided goal's, or a pinned quest step's mark: quests.ts `markerSpec`). */
export function findTarget(spec: GoalTargetSpec | undefined, w: MarkerWorld, nodeName: (id: string) => string = (id) => id): GoalTarget | null {
  if (!spec) return null;
  const d = (x: number, y: number) => Math.hypot(x - w.px, y - w.py);
  if ('station' in spec) {
    const st = w.stations.find((s) => s.id === spec.station);
    if (!st) return null;
    const x = st.x + 0.5, y = st.y + 0.5;
    return { x, y, kind: 'station', label: st.name, ref: st.id, dist: d(x, y) };
  }
  if ('spot' in spec) {
    let best: GoalTarget | null = null;
    for (const p of w.spots ?? []) {
      if (p.kind !== spec.spot) continue;
      const dd = d(p.x, p.y);
      if (!best || dd < best.dist) best = { x: p.x, y: p.y, kind: 'spot', label: p.label, ref: p.kind, dist: dd };
    }
    return best;
  }
  if ('node' in spec) {
    let best: GoalTarget | null = null;
    let bestScore = Infinity;
    for (const n of w.nodes) {
      if (n.def.id !== spec.node) continue;
      const x = n.x + 0.5, y = n.y + 0.5;
      const dd = d(x, y);
      // a depleted node still counts, but a ready one a bit further away wins
      const score = dd + (n.charges > 0 ? 0 : 12);
      if (score < bestScore) (bestScore = score), (best = { x, y, kind: 'node', label: nodeName(n.def.id), ref: n.def.id, dist: dd });
    }
    return best;
  }
  // monsters: the nearest ordinary one; weaker ones count as a little closer
  let best: GoalTarget | null = null;
  let bestScore = Infinity;
  for (const m of w.monsters) {
    if (m.dead || m.boss || m.elite) continue;
    const dd = d(m.x, m.y);
    const score = dd + m.level * 1.5;
    if (score < bestScore) (bestScore = score), (best = { x: m.x, y: m.y, kind: 'monster', label: m.name, ref: '', dist: dd });
  }
  return best;
}

/**
 * Where to put an off-screen arrow: the point where the ray from (cx, cy) along (dx, dy) leaves the rectangle
 * inset by `pad` inside a w x h screen. Returns null for a zero direction.
 */
export function edgePoint(cx: number, cy: number, dx: number, dy: number, w: number, h: number, pad: number): [number, number] | null {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const ux = dx / len, uy = dy / len;
  const x0 = pad, y0 = pad, x1 = w - pad, y1 = h - pad;
  const cxc = Math.min(x1, Math.max(x0, cx)), cyc = Math.min(y1, Math.max(y0, cy));
  let t = Infinity;
  if (ux > 0) t = Math.min(t, (x1 - cxc) / ux);
  if (ux < 0) t = Math.min(t, (x0 - cxc) / ux);
  if (uy > 0) t = Math.min(t, (y1 - cyc) / uy);
  if (uy < 0) t = Math.min(t, (y0 - cyc) / uy);
  return [cxc + ux * t, cyc + uy * t];
}

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * Slides a point back along the ray from (cx, cy) until it clears every rectangle (HUD panels), keeping `margin`
 * pixels away. Returns the first clear spot walking outward that stays before the first blocked one.
 */
export function avoidRects(cx: number, cy: number, ex: number, ey: number, rects: readonly Rect[], margin: number): [number, number] {
  const hit = (x: number, y: number) => rects.some((r) => x > r.x - margin && x < r.x + r.w + margin && y > r.y - margin && y < r.y + r.h + margin);
  if (!hit(ex, ey)) return [ex, ey];
  const len = Math.hypot(ex - cx, ey - cy);
  const steps = Math.max(1, Math.ceil(len / 4));
  let best: [number, number] = [cx, cy];
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    const x = cx + (ex - cx) * k, y = cy + (ey - cy) * k;
    if (hit(x, y)) break;
    best = [x, y];
  }
  return best;
}
