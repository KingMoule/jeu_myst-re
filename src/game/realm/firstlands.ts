// The first lands' places on the shared realm's ground (docs/design/first-lands.md §2): each at its own spot, or the
// nearest that suits. The last step of a chunk's content, without a stream: nothing else of the chunk moves but the few
// small things a place's own tile and the ring round it clear away.
// Exact maths only (tests/realm2chunk.test.ts scans this file).
import { FIRST_LANDS, FIRST_LAND, FIRST_SHOALS, type FirstLand } from '../../data/firstlands';
import { NODE_DEFS } from '../../data/items';
import { T } from '../world';
import { FIRST_HUB } from './firsthaunts';
import type { ContentCtx } from './content';
import type { RealmPlan } from './plan';

const CH = 64;
/** How far from its spot a place may stand, a shoal may lie. */
const REACH = 14;
const SHOAL_REACH = 8;
/** The mean ground of a haunt this strong keeps farther off. */
const HARD = 10;

/** The chunk a first land (or a shoal, by its offset) belongs to: its spot's, wherever in it the thing then stands. */
export function firstLandChunk(plan: RealmPlan, id: string): [cx: number, cy: number] | null {
  const hub = plan.hub(FIRST_HUB);
  const def = FIRST_LAND[id];
  return hub && def ? [(hub.x + def.at[0]) >> 6, (hub.y + def.at[1]) >> 6] : null;
}

export function stampFirstLands(ctx: Pick<ContentCtx, 'plan' | 'c' | 'reach' | 'roads' | 'area' | 'onRoad'>): void {
  const { plan, c, reach, roads, area } = ctx;
  const hub = plan.hub(FIRST_HUB);
  if (!hub) return;
  const x0 = c.cx * CH;
  const y0 = c.cy * CH;
  const here = (at: readonly [number, number]) => (hub.x + at[0]) >> 6 === c.cx && (hub.y + at[1]) >> 6 === c.cy;
  const lands = FIRST_LANDS.filter((l) => here(l.at));
  const shoals = FIRST_SHOALS.filter(here);
  if (!lands.length && !shoals.length) return;

  const nodeAt = new Set(c.nodes.map((n) => (n.y - y0) * CH + n.x - x0));
  const walk = (k: number) => {
    const t = c.tiles[k];
    return !c.solid[k] && t !== T.WATER && t !== T.DEEP && t !== T.WALL && t !== T.LAVA;
  };
  const wet = (k: number) => c.tiles[k] === T.WATER || c.tiles[k] === T.DEEP;
  const near = (list: readonly { x: number; y: number }[], x: number, y: number, r: number) => list.some((a) => (a.x - x) * (a.x - x) + (a.y - y) * (a.y - y) < r * r);
  const districts = plan.districts();
  const suits = (def: FirstLand, i: number, j: number, by: FirstLand['by'] | null = def.by): boolean => {
    if (i < 4 || j < 4 || i >= CH - 4 || j >= CH - 4) return false;
    const k = j * CH + i;
    const d = districts[c.district[k] - 1];
    if (!area[k] || !d || (d.pocket && !def.sure) || d.region !== hub.region) return false;
    for (let b = -def.clear; b <= def.clear; b++)
      for (let a = -def.clear; a <= def.clear; a++) {
        const v = (j + b) * CH + i + a;
        if (!walk(v) || !reach[v] || roads[v] || nodeAt.has(v)) return false;
      }
    const x = x0 + i;
    const y = y0 + j;
    if (near(c.camps, x, y, 8) || near(c.sites, x, y, 6) || near(c.warrens, x, y, 2)) return false;
    if (near(c.spawners, x, y, 3.5) || near(c.spawners.filter((s) => s.level >= HARD), x, y, 6)) return false;
    if (!by) return true;
    const r = by === 'road' ? 6 : 4;
    for (let b = -r; b <= r; b++)
      for (let a = -r; a <= r; a++) {
        const ii = i + a;
        const jj = j + b;
        const inside = ii >= 0 && jj >= 0 && ii < CH && jj < CH;
        if (by === 'road' ? (inside ? roads[jj * CH + ii] : ctx.onRoad(x + a, y + b)) : inside && wet(jj * CH + ii)) return true;
      }
    return false;
  };
  /** The first tile, ring by ring from `at`, that passes `ok`. */
  const find = (at: readonly [number, number], most: number, ok: (i: number, j: number) => boolean): [number, number] | null => {
    const ai = hub.x + at[0] - x0;
    const aj = hub.y + at[1] - y0;
    for (let r = 0; r <= most; r++)
      for (let j = aj - r; j <= aj + r; j++)
        for (let i = ai - r; i <= ai + r; i++) {
          const dx = i < ai ? ai - i : i - ai;
          const dy = j < aj ? aj - j : j - aj;
          if ((dx > dy ? dx : dy) === r && i >= 0 && j >= 0 && i < CH && j < CH && ok(i, j)) return [i, j];
        }
    return null;
  };
  for (const def of lands) {
    let spot = find(def.at, REACH, (i, j) => suits(def, i, j));
    if (!spot && def.sure) spot = find(def.at, REACH, (i, j) => suits(def, i, j, null)) ?? find(def.at, CH, (i, j) => suits(def, i, j, null));
    if (!spot) continue; // (no such ground on this seed: what asks for it is not offered)
    const k = spot[1] * CH + spot[0];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) c.decor[k + b * CH + a] = 0;
    // (the hut is three tiles wide: `clear` 2 leaves a way round either end)
    for (const a of def.kind === 'hut' ? [-1, 0, 1] : [0]) (c.solid[k + a] = 1), (reach[k + a] = 0);
    const x = x0 + spot[0];
    const y = y0 + spot[1];
    c.sites.push({ id: def.id, kind: 'place', x, y, region: hub.region, ref: def.id, pieces: [[x, y]] });
  }
  const minnow = NODE_DEFS.find((d) => d.id === 'fish_minnow') ?? NODE_DEFS.find((d) => d.skill === 'fishing' && d.tier === 1)!;
  for (const at of shoals) {
    const spot = find(at, SHOAL_REACH, (i, j) => {
      const k = j * CH + i;
      if (i < 3 || j < 3 || i >= CH - 3 || j >= CH - 3 || c.tiles[k] !== T.WATER || nodeAt.has(k)) return false;
      return [k - 1, k + 1, k - CH, k + CH].some((b) => reach[b] === 1) && !near(c.nodes.filter((n) => n.def === minnow), x0 + i, y0 + j, 3);
    });
    if (!spot || c.nodes.length >= 255) continue;
    nodeAt.add(spot[1] * CH + spot[0]);
    c.nodes.push({ idx: c.id * 256 + c.nodes.length, def: minnow, x: x0 + spot[0], y: y0 + spot[1], charges: minnow.charges[1], respawnAt: 0, users: 0 });
  }
}
