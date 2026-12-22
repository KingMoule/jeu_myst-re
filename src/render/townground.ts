/**
 * A town's plan (src/data/towns) turned into what the ground's painter asks for (townsurface.ts): the surface of each
 * world tile, and the streets as smooth lines. Worked out once per plan and kept; asking for a tile allocates nothing.
 *
 * The gutter is a run of tiles in the grid and a smooth line on the ground, a thin street of its own.
 *
 * The plan says nothing of two things, and both are read off its grid. Under a house lies `yard`; under a prop or the
 * town's edge, the commonest ground around it. A street is laid with the commonest ground along its middle line, and one of steps with plain setts (ruling A11).
 */
import type { Ground, Street, TownPlan, XY } from '../data/towns/types';
import { FADE, lineDistance, smoothLine, type StreetEnd, type Surface, type TownGround, type TownStreet } from './townsurface';

/** How wide a gutter is painted, in tiles. */
const GUTTER = 0.8;
/** Whether (x, y) lies inside a closed line. */
function within(o: readonly XY[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) if (o[i][1] > y !== o[j][1] > y && x < ((o[j][0] - o[i][0]) * (y - o[i][1])) / (o[j][1] - o[i][1]) + o[i][0]) c = !c;
  return c;
}

const PAVED: ReadonlySet<Surface> = new Set<Surface>(['sett', 'steps', 'cobble', 'plank']);
/** What a street may be laid with, the harder first: a tie goes to the harder. */
const STREET: readonly Surface[] = ['sett', 'cobble', 'gravel', 'plank', 'earth'];
/** The same for the ground around a prop, where any surface may be met. */
const AROUND: readonly Surface[] = ['sett', 'steps', 'cobble', 'gutter', 'gravel', 'plank', 'earth', 'yard', 'worn', 'bed', 'grass'];

/** The surface met most often in `found`, of those in `order`; on a tie the one that comes first there. */
function commonest(found: readonly (Surface | null | undefined)[], order: readonly Surface[]): Surface | null {
  let best: Surface | null = null, most = 0;
  for (const s of order) {
    let n = 0;
    for (const f of found) if (f === s) n++;
    if (n > most) (best = s), (most = n);
  }
  return best;
}

interface Laid {
  /** One a tile of the grid, row after row; null: the land's own ground. */
  cells: readonly (Surface | null)[];
  /** 1 where a house or the town's edge stands: weeds grow at its foot. */
  built: Uint8Array;
  /** One a street of the plan, in its order. */
  surfaces: readonly Surface[];
  /** The streets' lines, in offsets, and how they end. */
  lines: readonly XY[][];
  ends: readonly (readonly [StreetEnd, StreetEnd])[];
  /** The gutters' lines, in offsets. */
  gutters: readonly XY[][];
  /** The last answer given, and where the hub stood for it. */
  last?: { x: number; y: number; ground: TownGround };
}

/** Runs of touching `mark` tiles as lines through their middles (offsets), from one end to the other. */
function runs(plan: TownPlan, mark: Ground): { tiles: XY[]; line: XY[] }[] {
  const left = new Map<string, XY>(), out: { tiles: XY[]; line: XY[] }[] = [], [ox, oy] = plan.origin;
  plan.rows.forEach((r, j) => [...r].forEach((c, i) => { if (plan.legend[c] === mark) left.set(`${i + ox},${j + oy}`, [i + ox, j + oy]); }));
  // straight neighbours first, so that a corner is followed tile by tile
  const ways = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  const next = ([x, y]: XY) => { for (const [a, b] of ways) { const n = left.get(`${x + a},${y + b}`); if (n) return n; } return undefined; };
  const beside = ([x, y]: XY) => ways.filter(([a, b]) => left.has(`${x + a},${y + b}`)).length;
  while (left.size) {
    let at: XY | undefined = [...left.values()].reduce((a, b) => (beside(b) < beside(a) ? b : a));
    const line: XY[] = [];
    while (at) { left.delete(`${at[0]},${at[1]}`); line.push(at); at = next(at); }
    // one tile in two is enough to draw it, and takes the stairs out of a slant
    if (line.length > 1) out.push({ tiles: line, line: line.filter((_, i) => i % 2 === 0 || i === line.length - 1) });
  }
  return out;
}

/** A gutter's line drawn out at both ends to the well, the house or the wall it comes from and goes to, when one is near. */
function outwards(line: XY[], stands: (x: number, y: number) => boolean): XY[] {
  const go = (e: XY, p: XY): XY[] => {
    const l = Math.hypot(e[0] - p[0], e[1] - p[1]) || 1, ux = (e[0] - p[0]) / l, uy = (e[1] - p[1]) / l;
    for (let d = 0.5; d <= 3; d += 0.25) if (stands(e[0] + ux * d, e[1] + uy * d)) return [[e[0] + ux * d, e[1] + uy * d]];
    return [];
  };
  return [...go(line[0], line[1]), ...line, ...go(line[line.length - 1], line[line.length - 2])];
}

function lay(plan: TownPlan): Laid {
  const gutters = runs(plan, 'gutter'), ran = new Set(gutters.flatMap((g) => g.tiles.map(([x, y]) => `${x},${y}`)));
  const W = plan.rows[0].length, H = plan.rows.length, [ox, oy] = plan.origin, plots = new Set(plan.plots.map((p) => p.key));
  /** The grid's own word: a surface, null for the land's (and off the grid), nothing under a plot, a prop or an edge. */
  const said = (i: number, j: number): Surface | null | undefined => {
    const c = plan.rows[j]?.[i];
    if (c === undefined) return null;
    const g = plan.legend[c];
    if (g === 'gutter' && ran.has(`${i + ox},${j + oy}`)) return undefined;
    return g === 'own' || g === 'water' ? null : typeof g === 'string' ? g : undefined;
  };
  /** The commonest surface on the square ring `r` tiles out from (i, j). */
  const ring = (i: number, j: number, r: number) => {
    const found: (Surface | null | undefined)[] = [];
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (Math.max(Math.abs(x), Math.abs(y)) === r) found.push(said(i + x, j + y));
    return commonest(found, AROUND);
  };
  const cells: (Surface | null)[] = [], built = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const c = plan.rows[j][i], s = said(i, j);
    if (plots.has(c) || typeof plan.legend[c] === 'object') built[j * W + i] = 1;
    // the wall's outer foot stands on the land's own ground
    if (typeof plan.legend[c] === 'object' && !within(plan.outline, i + ox, j + oy)) cells.push(null);
    else cells.push(s !== undefined ? s : plots.has(c) ? 'yard' : (ring(i, j, 1) ?? ring(i, j, 2) ?? 'yard'));
  }
  /** Read along the tiles whose middle is within half a tile of the line (in the plan, a tile's middle is its offset). */
  const along = ({ line }: Street): Surface => {
    const xs = line.map((p) => p[0]), ys = line.map((p) => p[1]), found: (Surface | null | undefined)[] = [];
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
      for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) if (lineDistance(line, x, y) <= 0.5) { const s = said(x - ox, y - oy); found.push(s === 'steps' ? 'sett' : s); }
    return commonest(found, STREET) ?? 'earth';
  };
  const surfaces = plan.streets.map(along), lines: XY[][] = plan.streets.map((s) => s.line.map(([x, y]) => [x, y] as const));
  const paved = (x: number, y: number) => { const c = cells[(Math.round(y) - oy) * W + Math.round(x) - ox]; return !!c && PAVED.has(c); };
  // how each paved street ends, asked of the plan's own tiles
  const ends = plan.streets.map((s, i) => [0, 1].map((last): StreetEnd => {
    const line = lines[i], n = line.length - 1, [ex, ey] = line[last ? n : 0];
    // a track that stops in the open, just outside a gate
    if (!PAVED.has(surfaces[i])) return plan.gates.some((g) => g.out[0] === ex && g.out[1] === ey) ? 'fade' : 'round';
    const [px, py] = line[last ? n - 1 : 1], l = Math.hypot(ex - px, ey - py) || 1, ux = (ex - px) / l, uy = (ey - py) / l;
    const meets = (f: (j: number) => boolean) => plan.streets.some((t, j) => j !== i && f(j) && lineDistance(t.line, ex, ey) < t.width / 2 + 0.4);
    if (meets((j) => surfaces[j] === surfaces[i])) return 'round';
    // past its own rounded tiles there is other paving: it runs straight up to it
    let other = 0;
    for (const side of [-0.3, 0, 0.3]) if (paved(ex + ux * (s.width / 2 + 0.8) - uy * s.width * side, ey + uy * (s.width / 2 + 0.8) + ux * s.width * side)) other++;
    if (other > 1 || meets((j) => PAVED.has(surfaces[j]))) { line[last ? n : 0] = [ex + ux * 0.5, ey + uy * 0.5]; return 'cut'; }
    return 'fray';
  }) as [StreetEnd, StreetEnd]);
  // the grid's tiles follow a street in stairs: its line draws it better, so under it they take the soft ground beside it (setts and steps would creep out along the street)
  const under = new Uint8Array(W * H);
  plan.streets.forEach((s, i) => {
    if (PAVED.has(surfaces[i])) for (let j = 0; j < H; j++) for (let q = 0; q < W; q++) if (cells[j * W + q] === surfaces[i] && surfaces[i] !== 'sett' && lineDistance(s.line, q + ox, j + oy) <= s.width / 2 + 0.75) under[j * W + q] = 1;
  });
  // a flight of steps ends square, a tile past its line at most: what is drawn on down the street in cobble would come to a point
  const flights = plan.streets.flatMap((s, i) => (surfaces[i] === 'sett' ? [s.line] : []));
  const flight = (x: number, y: number) => flights.some((l) => [l[0], l[l.length - 1]].every(([ex, ey], k) => {
    const [px, py] = k ? l[l.length - 2] : l[1], d = Math.hypot(ex - px, ey - py) || 1;
    return ((x - ex) * (ex - px) + (y - ey) * (ey - py)) / d <= 1;
  }));
  if (flights.length) for (let j = 0; j < H; j++) for (let q = 0; q < W; q++) if (cells[j * W + q] === 'steps' && !flight(q + ox, j + oy)) (cells[j * W + q] = 'cobble'), (under[j * W + q] = 1);
  for (let left = true; left; ) {
    left = false;
    const now: [number, Surface | null][] = [];
    for (let at = 0; at < under.length; at++) if (under[at]) {
      const x = at % W, near = [x ? at - 1 : -1, x < W - 1 ? at + 1 : -1, at - W, at + W].find((b) => b >= 0 && b < under.length && !under[b] && !PAVED.has(cells[b]!));
      if (near !== undefined) now.push([at, cells[near] ?? (within(plan.outline, x + ox, Math.floor(at / W) + oy) ? 'yard' : null)]);
    }
    for (const [at, s] of now) (cells[at] = s), (under[at] = 0), (left = true);
  }
  // a paved tile outside the walls that no street covers would lie there as a round spot: the road's earth instead
  for (let j = 0; j < H; j++) for (let q = 0; q < W; q++) if (PAVED.has(cells[j * W + q]!) && !within(plan.outline, q + ox, j + oy) && !plan.streets.some((s) => lineDistance(s.line, q + ox, j + oy) <= s.width / 2)) cells[j * W + q] = null;
  // where a track is lost in the grass, the grass is the land's own
  plan.streets.forEach((s, i) => ends[i].forEach((end, last) => {
    if (end !== 'fade') return;
    const [ex, ey] = s.line[last ? s.line.length - 1 : 0];
    for (let j = 0; j < H; j++) for (let q = 0; q < W; q++) if (cells[j * W + q] === surfaces[i] && Math.hypot(q + ox - ex, j + oy - ey) < FADE + s.width / 2 && !within(plan.outline, q + ox, j + oy)) cells[j * W + q] = null;
  }));
  // a gutter comes from a house, a wall or a solid thing such as the well
  const stands = (x: number, y: number) => built[(Math.round(y) - oy) * W + Math.round(x) - ox] === 1 || plan.props.some(({ solid, rect: [a, b, w, h] }) => solid && Math.round(x) >= a && Math.round(x) < a + w && Math.round(y) >= b && Math.round(y) < b + h);
  return { cells, built, surfaces, lines, ends, gutters: gutters.map((g) => outwards(g.line, stands)) };
}

const known = new WeakMap<TownPlan, Laid>();

/** The ground of a planned town whose hub's middle is the world tile `at`. */
export function townGround(plan: TownPlan, at: XY): TownGround {
  let laid = known.get(plan);
  if (!laid) known.set(plan, (laid = lay(plan)));
  const [ax, ay] = at;
  if (laid.last?.x === ax && laid.last.y === ay) return laid.last.ground;
  const { cells, built, surfaces, lines, ends, gutters } = laid, W = plan.rows[0].length, H = plan.rows.length, x0 = ax + plan.origin[0], y0 = ay + plan.origin[1];
  // the painter counts a tile's middle half a tile in from its corner, the plan counts it at the offset itself
  /** Whether a path runs through grass for half its length or more: then grass grows in it too. */
  const greenBeside = (s: TownPlan['streets'][number]) => {
    let grass = 0, all = 0;
    const line = smoothLine(s.line, 4);
    for (let i = 0; i + 1 < line.length; i++) {
      const [x, y] = line[i], dx = line[i + 1][0] - x, dy = line[i + 1][1] - y, l = Math.hypot(dx, dy) || 1, r = s.width / 2 + 0.9;
      for (const q of [-r, r]) { const px = Math.round(x - (dy / l) * q) - plan.origin[0], py = Math.round(y + (dx / l) * q) - plan.origin[1]; all++; if (px >= 0 && px < W && cells[py * W + px] === 'grass') grass++; }
    }
    return grass * 2 >= all;
  };
  const streets: TownStreet[] = plan.streets.map((s, i) => ({ line: smoothLine(lines[i].map(([x, y]) => [ax + x + 0.5, ay + y + 0.5])), width: s.width, surface: surfaces[i], ends: ends[i], tiled: surfaces[i] === 'sett', green: surfaces[i] === 'earth' && greenBeside(s) }));
  for (const line of gutters) streets.push({ line: smoothLine(line.map(([x, y]) => [ax + x + 0.5, ay + y + 0.5])), width: GUTTER, surface: 'gutter' });
  const ground: TownGround = {
    tile(x, y) {
      const i = x - x0, j = y - y0;
      return i < 0 || j < 0 || i >= W || j >= H ? null : cells[j * W + i];
    },
    built(x, y) {
      const i = x - x0, j = y - y0;
      return i >= 0 && j >= 0 && i < W && j < H && built[j * W + i] === 1;
    },
    streets,
  };
  laid.last = { x: ax, y: ay, ground };
  return ground;
}
