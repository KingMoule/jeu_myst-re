// Onboarding marker: where in the world the current guided goal points (a node to gather, a monster, a town station).
// Pure: everything it needs comes in as plain data, so it is easy to test and cheap to call a few times a second.
import { GOAL_ORDER, REALM_CLOSED_GOALS, goalOpen, goalText, type Goal } from './goals';
import { KILN_OPEN } from '../data/kilnopen';
import { MONSTER, ZONES } from '../data/monsters';
import { unstirred } from './wild/cairn';
import type { Station } from './world';
import type { GameWorld } from './worldlike';
import type { PlayerAction } from './game';

/**
 * What a goal points at in the world: a spot is one of MarkerWorld.spots by kind (a place, a warren, the Stair); a
 * zone is a whole land (a quest step's 'zone' mark: "somewhere in the Mirefen"), pointed at only from outside it; on a
 * chunked realm, only its `lands` of those families. A haunt is where a kind of monster lives: the nearest one about, else
 * the lair the spots give for it (`haunt:<kind>`, haunts.ts).
 */
export type GoalTargetSpec = { node: string } | { station: string } | { monster: true; near?: string } | { spot: string } | { haunt: string } | { zone: number[]; lands?: readonly string[] };

/** Goals with a meaningful world target. Goals not listed here (levels, gold, gear slots...) show no marker. */
export const GOAL_TARGETS: Record<string, GoalTargetSpec> = {
  chop: { node: 'tree_pine' },
  slime: { monster: true, near: 'tree_pine' },
  post: { station: 'market' },
  fish: { node: 'fish_minnow' },
  cook: { station: 'hearth' },
  herbs: { node: 'herb_dawnpetal' },
  brew: { station: 'alembic' },
  quaff: { monster: true, near: 'tree_pine' },
  steel: { monster: true, near: 'tree_pine' },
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
  // the nearest red cut (kiln.ts withClay offers it), else the Kiln
  ...(KILN_OPEN && { fire: { spot: 'clay' } }),
};

/** What a goal's work uses up, and the node that gives it: with none of it left, the marker leads there and not to the bench. */
export const GOAL_FEEDS: Readonly<Record<string, { needs: readonly [mat: string, qty: number]; or?: readonly [mat: string, qty: number]; node: string }>> = {
  plank: { needs: ['log_pine', 2], node: 'tree_pine' },
  cook: { needs: ['fish_minnow', 1], node: 'fish_minnow' },
  brew: { needs: ['herb_dawnpetal', 2], node: 'herb_dawnpetal' },
  smelt: { needs: ['ore_copper', 2], or: ['bar_copper', 2], node: 'rock_copper' },
};

/** A marked spot in the world for goals that point at no node, station or monster. */
export interface MarkerSpot {
  kind: string;
  x: number;
  y: number;
  label: string;
}

/** A service asked for at a town's fingerpost (ui/fingerpost.ts): its station's id and tile (the door or stand). */
export interface Way {
  station: Station['id'];
  x: number;
  y: number;
}

/** What a page of the Marchbook shows the way to (game/look.ts): `key` the button's own, `name` as it is told. */
export interface Look {
  key: string;
  name: string;
  spec: GoalTargetSpec;
}

/**
 * What the page plays on, for the goals panel (it asks with no realm in hand): set by the realm world it builds. And the
 * way the fingerpost or the Marchbook is showing (one at a time), which the marker follows before any goal (page only:
 * never saved, never sent).
 */
export const pageGoals: { realm: boolean; way: Way | null; look: Look | null } = { realm: false, way: null, look: null };

/**
 * The goal the goals panel shows: the first one along the guided path not done whose prerequisite is done. On the
 * server's realm (`realm`) the goals its world cannot give yet are passed over (goals.ts REALM_CLOSED_GOALS).
 */
export function currentGoal(done: readonly string[], realm = pageGoals.realm): Goal | undefined {
  const x = GOAL_ORDER.find((q) => !done.includes(q.id) && goalOpen(q, done, realm));
  return x && goalText(x, realm);
}

/** How far along the path they are, as the goals panel counts it: on the realm only what its world can give. */
export function goalCount(done: readonly string[], realm = pageGoals.realm): { done: number; of: number } {
  const all = realm ? GOAL_ORDER.filter((q) => !REALM_CLOSED_GOALS.has(q.id)) : GOAL_ORDER;
  return { done: realm ? all.filter((q) => done.includes(q.id)).length : done.length, of: all.length };
}

/** Seconds in the realm after which a character has arrived: a first connection is sent its first view well before. */
const ARRIVING_S = 2;
/**
 * Is this character arriving for the first time (the realm's page greets them as one)? Asked of the first view a page is
 * sent: they have done nothing and spent no time there yet, so the greeting comes once, whatever device they return on.
 */
export const justArrived = (p: { goalsDone: readonly string[]; stats: { gathered: number; kills: number; deaths: number; playSeconds: number } }): boolean =>
  p.stats.playSeconds < ARRIVING_S && !p.goalsDone.length && !p.stats.gathered && !p.stats.kills && !p.stats.deaths;

export interface MarkerWorld {
  px: number;
  py: number;
  nodes: readonly { x: number; y: number; charges: number; def: { id: string } }[];
  stations: readonly { id: string; name: string; x: number; y: number }[];
  /** A chunked realm: the station `id` to point at, its hub met or not (GameWorld.stationNear); asked instead of `stations`. */
  stationAt?: (id: string) => { id: string; name: string; x: number; y: number } | null;
  monsters: readonly { x: number; y: number; dead: boolean; boss: boolean; elite?: unknown; level: number; name: string; heaped?: boolean; upAt?: number }[];
  /** Places, warrens, the Hollow Stair's mouth... (centre of their tile). Optional. */
  spots?: readonly MarkerSpot[];
  /** The zone of a tile (for 'zone' specs; without it they find nothing). */
  zoneAt?: (x: number, y: number) => number;
  /** A chunked realm: the land of a tile by name (GameWorld.landAt), for a 'zone' spec with `lands` and its label. */
  landAt?: (x: number, y: number) => string;
  /** Map size in tiles, for the 'zone' search (default 200 x 200). */
  mapW?: number;
  mapH?: number;
  /** Can the node on this tile be walked up to (`canReach`)? Without it every node counts. */
  reach?: (x: number, y: number) => boolean;
}

/** A node on this tile can be walked up to: it stands in an open land (a realm has closed ones), beside a tile to stand on. */
export const canReach = (w: Pick<GameWorld, 'approachTile' | 'hazeAt'>, x: number, y: number): boolean => !w.hazeAt?.(x, y) && !!w.approachTile(x, y, x, y + 1);

/** Tiles farther a ready node may be than a depleted one and still be the one pointed at. */
const EMPTY_WALK = 40;

/** Grid step (tiles) of the 'zone' search, and how far inside the land the arrow aims (so it reads "into"). */
const ZONE_STEP = 3;
const ZONE_DEPTH = 4;

export interface GoalTarget {
  x: number;
  y: number;
  kind: 'node' | 'station' | 'monster' | 'spot' | 'zone';
  label: string;
  /** The node kind, station id or spot kind it points at ('' for monsters; the zone id for a zone). */
  ref: string;
  /** Distance from the player, in tiles. */
  dist: number;
}

/**
 * May the marker rest: they are at the very thing it asks for. The blow at the beast, the work at a node that still gives, the dig at
 * the bank, the place being opened with them beside it, the service's door reached. Else it stays, however near they stand.
 */
export function markerQuiet(t: Pick<GoalTarget, 'kind' | 'ref' | 'x' | 'y'>, action: PlayerAction | null, px: number, py: number): boolean {
  const near = (r: number) => Math.hypot(t.x - px, t.y - py) < r;
  switch (t.kind) {
    case 'monster':
      return action?.type === 'attack';
    case 'node':
      return action?.type === 'gather' && action.node.def.id === t.ref && action.node.charges > 0;
    case 'station':
      return near(2.6);
    case 'spot':
      return (action?.type === 'dig' && t.ref.startsWith('clay')) || ((action?.type === 'place' || action?.type === 'snare') && near(2.3));
    default:
      return false;
  }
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
    const st = w.stationAt ? w.stationAt(spec.station) : w.stations.find((s) => s.id === spec.station);
    // a world with no kiln of its own has it in the Mason's Yard (as `nearStation('kiln')` does)
    if (!st) return spec.station === 'kiln' ? findTarget({ station: 'yard' }, w, nodeName) : null;
    const x = st.x + 0.5, y = st.y + 0.5;
    return { x, y, kind: 'station', label: st.name, ref: st.id, dist: d(x, y) };
  }
  if ('zone' in spec) return findZone(spec.zone, w, spec.lands);
  if ('haunt' in spec) {
    const name = MONSTER[spec.haunt]?.name;
    let near: GoalTarget | null = null;
    for (const m of w.monsters) {
      if (m.dead || m.elite || m.name !== name) continue;
      const dd = d(m.x, m.y);
      if (!near || dd < near.dist) near = { x: m.x, y: m.y, kind: 'monster', label: m.name, ref: '', dist: dd };
    }
    return near ?? findTarget({ spot: `haunt:${spec.haunt}` }, w, nodeName);
  }
  if ('spot' in spec) {
    let best: GoalTarget | null = null;
    for (const p of w.spots ?? []) {
      if (p.kind !== spec.spot) continue;
      const dd = d(p.x, p.y);
      if (!best || dd < best.dist) best = { x: p.x, y: p.y, kind: 'spot', label: p.label, ref: p.kind, dist: dd };
    }
    // no cut offered: on to the Kiln
    return best ?? (spec.spot === 'clay' ? findTarget({ station: 'kiln' }, w, nodeName) : null);
  }
  if ('node' in spec) {
    let best: GoalTarget | null = null;
    let bestScore = Infinity;
    for (const n of w.nodes) {
      if (n.def.id !== spec.node) continue;
      const x = n.x + 0.5, y = n.y + 0.5;
      const dd = d(x, y);
      // a depleted node still counts, but a ready one that is a short walk away wins (it takes about a minute to come back)
      const score = dd + (n.charges > 0 ? 0 : EMPTY_WALK);
      // (asked last, of the few that would win)
      if (score < bestScore && (!w.reach || w.reach(n.x, n.y))) (bestScore = score), (best = { x, y, kind: 'node', label: nodeName(n.def.id), ref: n.def.id, dist: dd });
    }
    return best;
  }
  // monsters: the nearest ordinary one; weaker ones count as a little closer
  let best: GoalTarget | null = null;
  let bestScore = Infinity;
  for (const m of w.monsters) {
    if (m.dead || m.boss || m.elite || unstirred(m) || (spec.near && !m.name.includes('Slime'))) continue; // (a goal that says slimes: never the wolf beside them)
    const dd = d(m.x, m.y);
    const score = dd + m.level * 1.5;
    if (score < bestScore) (bestScore = score), (best = { x: m.x, y: m.y, kind: 'monster', label: m.name, ref: '', dist: dd });
  }
  // (none in sight, as from inside a realm's town, where only what is close is known: where they live)
  if (!best && spec.near) {
    const home = findTarget({ node: spec.near }, w);
    return home && { ...home, kind: 'monster', label: 'Slimes', ref: '' };
  }
  return best;
}

/** A town's gate, in world tiles: the middle of the opening and the point outside where its road joins. */
export interface MarkerGate {
  x: number;
  y: number;
  out: readonly [x: number, y: number];
  /** Walled up: never pointed at. */
  shut?: boolean;
}

/** This near the gate (tiles) the arrow lets go of it and points at the target again. */
const GATE_NEAR = 3;

/**
 * A target beyond a town's wall, seen from inside: the arrow leads to the open gate that makes the way shortest (to the
 * gate, then from its road's point to the target), under the target's own name. The target itself from near that gate or
 * outside, and when the world tells no gates or walls.
 */
export function throughGate(target: GoalTarget, px: number, py: number, gates?: readonly MarkerGate[], inTown?: (x: number, y: number) => boolean): GoalTarget {
  if (!gates || !inTown || !inTown(px, py) || inTown(target.x, target.y)) return target;
  let best: MarkerGate | undefined;
  let bestWay = Infinity;
  for (const g of gates) {
    if (g.shut) continue;
    const way = Math.hypot(g.x + 0.5 - px, g.y + 0.5 - py) + Math.hypot(target.x - g.out[0] - 0.5, target.y - g.out[1] - 0.5);
    if (way < bestWay) (bestWay = way), (best = g);
  }
  if (!best) return target;
  const x = best.x + 0.5, y = best.y + 0.5;
  const dist = Math.hypot(x - px, y - py);
  return dist <= GATE_NEAR ? target : { ...target, x, y, dist };
}

/** The land's name as a place ("the Mirefen", "Brindlehollow"): ZONES names, with "the" for a bare one. */
export function zoneLabel(z: number): string {
  const n = ZONES[z]?.name ?? 'the wilds';
  return /^the /i.test(n) || z === 0 ? n : `the ${n}`;
}

/** A realm's land as a place in a sentence ("the Mirefen", "Brindle Vale"). */
export const landLabel = (name: string): string => (/^(the |sallowmere levels|mirefen|wrackline|ashen reach|kilnback ridges|whitewold|clinkerlands)/i.test(name) ? `the ${name.replace(/^the /i, '')}` : name);

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * A 'zone' target: null while the player stands in one of the zones (the step is somewhere around them, the marker
 * keeps quiet), else the nearest point a few tiles inside the nearest of them (a coarse grid search, at most ~6.4k looks).
 */
function findZone(zones: readonly number[], w: MarkerWorld, lands?: readonly string[]): GoalTarget | null {
  const at = w.zoneAt, land = w.landAt;
  const meant = (x: number, y: number) => zones.includes(at!(x, y)) && (!lands || !land || lands.includes(land(x, y)));
  if (!at || !zones.length || meant(w.px, w.py)) return null;
  const W = w.mapW ?? 200, H = w.mapH ?? 200;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && meant(x, y);
  // a bigger map gets a coarser grid: never more than ~80 x 80 looks
  const step = Math.max(ZONE_STEP, Math.ceil(Math.max(W, H) / 80));
  let best: GoalTarget | null = null;
  let edge: GoalTarget | null = null;
  for (let y = step / 2; y < H; y += step)
    for (let x = step / 2; x < W; x += step) {
      if (!inside(x, y)) continue;
      const dd = Math.hypot(x - w.px, y - w.py);
      const t: GoalTarget = { x, y, kind: 'zone', label: cap(land ? landLabel(land(x, y)) : zoneLabel(at(x, y))), ref: String(at(x, y)), dist: dd };
      if (!edge || dd < edge.dist) edge = t;
      // aim a little way in: the ground ZONE_DEPTH tiles further along the same ray is still this land
      const k = (dd + ZONE_DEPTH) / (dd || 1);
      if ((!best || dd < best.dist) && inside(w.px + (x - w.px) * k, w.py + (y - w.py) * k)) best = t;
    }
  const t = best ?? edge;
  // the distance is to the land's edge, not to the aim point
  return t && edge ? { ...t, dist: edge.dist } : t;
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

/** Is a point of the screen under one of the rectangles (HUD panels), or within `margin` pixels of one? */
export function covered(x: number, y: number, rects: readonly Rect[], margin: number): boolean {
  return rects.some((r) => x > r.x - margin && x < r.x + r.w + margin && y > r.y - margin && y < r.y + r.h + margin);
}

/**
 * Slides a point back along the ray from (cx, cy) until it clears every rectangle (HUD panels), keeping `margin`
 * pixels away. Returns the first clear spot walking outward that stays before the first blocked one.
 */
export function avoidRects(cx: number, cy: number, ex: number, ey: number, rects: readonly Rect[], margin: number): [number, number] {
  if (!covered(ex, ey, rects, margin)) return [ex, ey];
  const len = Math.hypot(ex - cx, ey - cy);
  const steps = Math.max(1, Math.ceil(len / 4));
  let best: [number, number] = [cx, cy];
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    const x = cx + (ex - cx) * k, y = cy + (ey - cy) * k;
    if (covered(x, y, rects, margin)) break;
    best = [x, y];
  }
  return best;
}
