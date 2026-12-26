/**
 * Where the one goal marker points in this world, for the scene's arrow and the realm's map alike: the spec, the world's
 * marks of it and what only a walk of the world can tell (a bank of clay, a lair).
 */
import { FIRST_LAND } from '../data/firstlands';
import { MONSTER } from '../data/monsters';
import { NODE_DEF } from '../data/items';
import type { Game } from './game';
import { canReach, findTarget, pageGoals, type GoalTarget, type GoalTargetSpec, type MarkerSpot } from './goalmarker';
import { withClay } from './kiln';
import { lookSpots } from './look';
import { markerSpots } from './places';
import { markerSpec } from './quests';

/** The marker to show now, or null: none asked for, turned off in the settings, or down a delve. */
export const shownMarker = (g: Game): { key: string; spec?: GoalTargetSpec } | null => (!g.delve && (pageGoals.way || pageGoals.look || g.s.settings.goalMarker !== false) ? markerSpec(g) : null);

/** The spots with the nearest known lair of the kind a `haunt` spec asks for (GameWorld.hauntNear); as they are for any other. */
export function withHaunt(g: Pick<Game, 'world' | 'p'>, spec: GoalTargetSpec, spots: readonly MarkerSpot[]): readonly MarkerSpot[] {
  if (!('haunt' in spec)) return spots;
  const at = g.world.hauntNear?.(spec.haunt, g.p.x, g.p.y);
  return at ? [...spots, { kind: `haunt:${spec.haunt}`, x: at.x + 0.5, y: at.y + 0.5, label: MONSTER[spec.haunt]?.name ?? spec.haunt }] : spots;
}

/** The spots with the first land the spec asks for, when its ground sleeps (only that one is looked up: a look makes its chunk). */
function withLand(g: Pick<Game, 'world'>, spec: GoalTargetSpec, spots: readonly MarkerSpot[]): readonly MarkerSpot[] {
  const land = 'spot' in spec ? FIRST_LAND[spec.spot] : undefined;
  if (!land || spots.some((s) => s.kind === land.id)) return spots;
  const at = g.world.placeSpot?.(land.id);
  return at ? [...spots, { kind: land.id, x: at.x + 0.5, y: at.y + 0.5, label: land.name }] : spots;
}

export function markerTarget(g: Game, spec: GoalTargetSpec): GoalTarget | null {
  const w = g.world;
  const { x: px, y: py } = g.p;
  return findTarget(
    spec,
    {
      px,
      py,
      nodes: w.nodes,
      stations: w.stations,
      stationAt: w.stationNear && ((id) => w.stationNear!(id, px, py)),
      monsters: g.monsters,
      spots: lookSpots(g, pageGoals.way ? null : pageGoals.look, withHaunt(g, spec, withClay(g, spec, withLand(g, spec, markerSpots(w))))),
      zoneAt: (x, y) => (w.farZoneAt ? w.farZoneAt(x, y) : w.zoneAt(x, y)),
      landAt: w.landAt && ((x, y) => w.landAt!(x, y)),
      mapW: w.mapW,
      mapH: w.mapH,
      reach: (x, y) => canReach(w, x, y),
    },
    (id) => NODE_DEF[id]?.name ?? id,
  );
}
