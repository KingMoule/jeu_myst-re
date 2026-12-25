/**
 * "Show me the way" on a page of the Marchbook (docs/design/wiki2.md §4): what the gold arrow looks for. The page's alone
 * (`pageGoals.look`): nothing is saved or sent. The arrow leads to the nearest of its kind that this page has in sight.
 */
import { MAT, NODE_DEF } from '../data/items';
import { STATION_NAMES, type StationId } from '../data/recipes';
import { TRAP_TIERS } from '../data/trapping';
import { clayCut } from './kiln';
import { findTarget, type GoalTarget, type Look, type MarkerSpot } from './goalmarker';
import type { Game } from './game';

const has = <T extends object>(o: T, k: string): boolean => Object.hasOwn(o, k);

/** What a button's `node:<key>` or `station:<id>` looks for; null: nothing the world has. */
export function lookOf(arg: string): Look | null {
  const at = arg.indexOf(':');
  const kind = arg.slice(0, at), key = arg.slice(at + 1);
  if (kind === 'station') return has(STATION_NAMES, key) ? { key: arg, name: STATION_NAMES[key as StationId], spec: { station: key as StationId } } : null;
  if (kind !== 'node') return null;
  // (a bank and a warren are no nodes: `lookSpots` finds them)
  if (key.startsWith('clay_')) return has(MAT, key) ? { key: arg, name: MAT[key].name, spec: { spot: key } } : null;
  const trap = key.startsWith('warren_') && TRAP_TIERS.find((t) => key === `warren_${t.critter}`);
  if (trap) return { key: arg, name: trap.name, spec: { spot: key } };
  return has(NODE_DEF, key) ? { key: arg, name: NODE_DEF[key].name, spec: { node: key } } : null;
}

/** The marker's spots with the nearest bank or warren the look asks for; the list as it is for anything else. */
export function lookSpots(g: Pick<Game, 'world' | 'p'>, look: Look | null, spots: readonly MarkerSpot[]): readonly MarkerSpot[] {
  if (!look || !('spot' in look.spec)) return spots;
  const kind = look.spec.spot;
  const at: { x: number; y: number }[] = kind.startsWith('clay_')
    ? g.world.nodes.flatMap((n) => {
        const c = clayCut(g.world, n);
        return c?.clay === kind ? [c] : [];
      })
    : (g.world.warrens ?? []).filter((w) => TRAP_TIERS.some((t) => t.tier === w.tier && kind === `warren_${t.critter}`));
  return at.map((s) => ({ kind, x: s.x + 0.5, y: s.y + 0.5, label: look.name }));
}

/** The nearest of what is looked for; null: none in sight. */
export function lookTarget(g: Game, look: Look): GoalTarget | null {
  const { p, world: w } = g;
  return findTarget(look.spec, { px: p.x, py: p.y, nodes: w.nodes, stations: w.stations, stationAt: w.stationNear && ((id) => w.stationNear!(id, p.x, p.y)), monsters: [], spots: lookSpots(g, look, []) }, () => look.name);
}

/** This near (tiles) one is there. */
const THERE = 2.6;
/** Is it done with? One stands by it, or works one of its kind. */
export function lookOver(g: Game, look: Look): boolean {
  const a = g.action;
  if (a?.type === 'gather' && 'node' in look.spec && a.node.def.id === look.spec.node) return true;
  const t = lookTarget(g, look);
  return !!t && t.dist <= THERE;
}
