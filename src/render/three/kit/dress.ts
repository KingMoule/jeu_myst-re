/**
 * A town's plan (src/data/towns) turned into bodies of the kit: which look, signs and marks each plot wears, the yards
 * and gardens between them, the gates and the lengths of wall. Plain data, no WebGL: kittown.ts builds and draws it.
 * Offsets are the plan's own (tiles from the hub's middle, a tile's corner); nothing here depends on a world's seed, so a
 * house looks the same on every realm and to everybody.
 */
import type { Edge as PlanEdge, Gate, Plot, Rect, TownPlan, XY } from '../../../data/towns/types';
import { hash2 } from '../../../core/rng';
import type { Add, KitLook, KitSpec, KitType } from './kit';
import { homeLook, LOOKS, type LookName } from './looks';
import { greatLeaf } from './props/gate';
import type { MarkId } from '../../../data/townsfolk';
import { NO_MARKS, type TownMarks } from '../../townmarks';

export interface TownBody {
  /** The plot, prop or gate it stands for; yards and gardens have their own. */
  id: string;
  x: number; y: number; w: number; h: number;
  spec: KitSpec;
  /** Turned about its middle by this angle (gates follow the wall): from south towards east, on top of `spec.turn`. */
  rot?: number;
  /** A house: it can hide the player, and its windows burn. */
  house?: boolean;
  /** It shows how far this mark is mended: `staged` dresses it, and it is drawn again when that changes. */
  mark?: MarkId;
}
export interface TownDress { bodies: TownBody[]; edges: { edge: PlanEdge; line: XY[] }[] }

/** What a service wears: its look, the mark on its sign, and what stands before it. */
const SERVICE: Record<string, { look: LookName; mark: string; add?: Add[]; door?: 'left' | 'right' }> = {
  market: { look: 'market', mark: '#d9584a' },
  vendor: { look: 'goods', mark: '#6fb07a', add: ['awning', 'counter', 'sign', 'stores'], door: 'left' },
  bank: { look: 'vault', mark: '#7ea6e6', add: [] },
  forge: { look: 'forge', mark: '#ef8a3a' },
  mason_yard: { look: 'mason', mark: '#d6cfc4', add: ['sign'] },
  kiln: { look: 'forge', mark: '#c4683f', add: ['sign', 'stores'] },
  workbench: { look: 'bench', mark: '#a9bd6c', add: ['sign', 'awning'] },
  tannery: { look: 'tannery', mark: '#c98a55', add: ['stores'] },
  hearth: { look: 'hearth', mark: '#efae4b' },
  alembic: { look: 'alembic', mark: '#6fd0b0', add: ['glass', 'sign', 'planter'] },
  guild_hall: { look: 'guild', mark: '#a58ae0', add: ['planter'] },
  lodge: { look: 'lodge', mark: '#d8b060', add: ['stores'] },
};
/** Houses of the capital that are no service and yet no plain home. */
const NAMED: Record<string, { look: LookName; add?: Add[] }> = {
  hall_of_records: { look: 'records', add: ['glass', 'hood'] },
  lamp_house: { look: 'lamp', add: ['lantern', 'planter'] },
  osgoods_stores: { look: 'stores', add: ['hoist', 'stores'] },
  bakehouse: { look: 'thatch', add: ['stores', 'planter'] },
  rune_keepers_hut: { look: 'thatch', add: ['ivy'] },
  hedge_school: { look: 'backs', add: ['glass', 'bench'] },
  stable: { look: 'barn' },
};
const BY_TYPE: Partial<Record<KitType, LookName>> = { barn: 'barn', loft: 'tannery', shed: 'barn', gatehouse: 'gate', tower: 'gate', hall: 'guild' };
const QUARTER: Record<string, LookName> = { Wellside: 'wellside', Downwind: 'downwind', 'The Backs': 'backs', Cartway: 'nosebag', 'The Slack': 'backs', Highside: 'nosebag' };

/** Props the kit has no body for: the game's own models stay (players know the ledger, the runestones and the field; a tree is the game's tree; a `leaf` only keeps the ground under a gate's leaf clear, the gate draws it). */
export const KEPT_PROPS: ReadonlySet<string> = new Set(['ledger', 'runestone', 'field', 'tree', 'leaf']);

/** A seed of its own for everything that has a name: rows added to a plan change no other house. */
export function seedOf(id: string): number {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return Math.floor(hash2(h & 0xffff, h >>> 16, 5) * 65536);
}
const known = (name: string | undefined): name is LookName => !!name && name in LOOKS;

/** What the building on a plot looks like. `n`: how many homes of its quarter come before it in the plan. */
export function plotSpec(p: Plot, n: number): KitSpec {
  const s = p.service ? SERVICE[p.service] : undefined, named = NAMED[p.id], by = BY_TYPE[p.type];
  const look: KitLook = known(p.look) ? LOOKS[p.look] : s ? LOOKS[s.look] : named ? LOOKS[named.look] : by ? LOOKS[by] : homeLook(QUARTER[p.quarter] ?? 'wellside', n);
  return { type: p.type, look, seed: seedOf(p.id), service: !!p.service, ...(p.service === 'kiln' && { kiln: true }), opt: { storeys: p.storeys, add: s?.add ?? named?.add, mark: s?.mark, door: s?.door } };
}

const inside = ([x, y, w, h]: Rect, a: number, b: number) => a >= x && b >= y && a < x + w && b < y + h;
const len = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The ground of `mark` tiles left between the houses, as fenced yards behind them and gardens on the beds. */
function grounds(plan: TownPlan): TownBody[] {
  const [ox, oy] = plan.origin, at = (x: number, y: number) => plan.legend[plan.rows[y - oy]?.[x - ox] ?? '.'];
  const taken: Rect[] = plan.props.map((p) => p.rect), out: TownBody[] = [];
  // nothing is put where somebody stands, waits or walks to a door
  const spots: XY[] = [
    plan.arrive, plan.muster, ...plan.lamps, ...Object.values(plan.meet), ...plan.plots.flatMap((p) => (p.door ? [p.door] : [])), ...plan.props.flatMap((p) => (p.stand ? [p.stand] : [])),
    ...Object.values(plan.seats).flatMap((s) => [...s.work, s.rain, ...s.dusk, ...(s.night ? [s.night] : [])]),
  ];
  const free = (r: Rect, kind: string) => {
    for (let y = r[1]; y < r[1] + r[3]; y++) for (let x = r[0]; x < r[0] + r[2]; x++) if (at(x, y) !== kind || taken.some((t) => inside(t, x, y))) return false;
    return !spots.some(([x, y]) => inside([r[0] - 1, r[1] - 1, r[2] + 2, r[3] + 2], x, y));
  };
  const put = (type: KitType, r: Rect) => { taken.push(r); const id = `${type}_${r[0]}_${r[1]}`; out.push({ id, x: r[0], y: r[1], w: r[2], h: r[3], spec: { type, look: LOOKS.wellside, seed: seedOf(id) } }); };
  for (const p of plan.plots) {
    if (p.type === 'tower' || p.type === 'gatehouse' || p.type === 'hall') continue;
    const [x, y, w] = p.rect, wide = Math.min(w, 6), [least, most] = p.type === 'row' ? [2, 3] : [2, 4];
    for (let d = most; d >= least; d--) if (free([x, y - d, wide, d], 'yard')) { put('yard', [x, y - d, wide, d]); break; }
  }
  plan.rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const x = ox + i, y = oy + j, bed = (a: number, b: number) => at(a, b) === 'bed' && !taken.some((t) => inside(t, a, b));
      if (!bed(x, y)) continue;
      let w = 1, h = 1;
      while (w < 12 && bed(x + w, y)) w++;
      down: while (h < 4) { for (let q = 0; q < w; q++) if (!bed(x + q, y + h)) break down; h++; }
      if (w >= 4 && h >= 2) put('garden', [x, y, w, h]); else taken.push([x, y, w, h]);
    }
  });
  return out;
}

/** The town's edge as lengths of one kind between its openings, and a gate in each opening. */
function ring(plan: TownPlan): { edges: TownDress['edges']; gates: TownBody[] } {
  const o = plan.outline, n = o.length, at = [0], [ox, oy] = plan.origin;
  for (let i = 0; i < n; i++) at.push(at[i] + len(o[i], o[(i + 1) % n]));
  const total = at[n];
  const point = (s: number): XY => {
    s = ((s % total) + total) % total;
    let i = 0;
    while (i < n - 1 && at[i + 1] <= s) i++;
    const a = o[i], b = o[(i + 1) % n], f = (s - at[i]) / (at[i + 1] - at[i] || 1);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  /** The kind of edge drawn in the grid nearest to a point: null where the town is open. */
  const kind = ([x, y]: XY): PlanEdge | null => {
    let best: PlanEdge | null = null, near = 2.6;
    for (let b = Math.round(y) - 2; b <= Math.round(y) + 2; b++) for (let a = Math.round(x) - 2; a <= Math.round(x) + 2; a++) {
      const g = plan.legend[plan.rows[b - oy]?.[a - ox] ?? '.'], d = Math.hypot(a - x, b - y);
      if (typeof g === 'object' && d < near) (near = d), (best = g.edge);
    }
    return best;
  };
  const gates: TownBody[] = [];
  // where each opening starts and ends along the line
  const cuts = plan.gates.map((g) => {
    let s = 0, near = Infinity;
    for (let q = 0; q < total; q += 0.1) { const d = len(point(q), g.at); if (d < near) (near = d), (s = q); }
    const reach = g.width / 2 + 0.15, go = (step: number) => { let q = s; while (Math.abs(q - s) < g.width + 3 && len(point(q), g.at) < reach) q += step; return q; };
    const from = go(-0.05), to = go(0.05);
    let a = point(from), b = point(to);
    // a walled-up gate in a wall that runs away from the camera would show its edge alone: the wall steps aside there,
    // so that the old arch turns a little towards whoever comes up the street
    if (g.shut && Math.abs(a[0] - b[0]) < Math.abs(a[1] - b[1])) {
      const away = Math.sign(g.out[0] - g.at[0]) * 1.1, first = a[1] < b[1];
      a = [a[0] + (first ? -away : away), a[1]];
      b = [b[0] + (first ? away : -away), b[1]];
    }
    gates.push(gate(g, a, b));
    return { from, to, a, b };
  }).sort((p, q) => p.from - q.from);
  const edges: TownDress['edges'] = [];
  const run = (from: number, to: number, a: XY, b: XY) => {
    const line: XY[] = [a];
    for (let turn = Math.floor(from / total) - 1; turn <= Math.floor(to / total) + 1; turn++) for (let i = 0; i < n; i++) { const s = at[i] + turn * total; if (s > from + 0.8 && s < to - 0.8) line.push(o[i]); }
    line.push(b);
    let part: XY[] = [], was: PlanEdge | null = null;
    for (let i = 0; i + 1 < line.length; i++) {
      const p = line[i], q = line[i + 1], k = kind([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
      if (k !== was) { if (was && part.length > 1) edges.push({ edge: was, line: part }); part = [p]; was = k; }
      part.push(q);
    }
    if (was && part.length > 1) edges.push({ edge: was, line: part });
  };
  if (!cuts.length) run(0, total, o[0], o[0]);
  cuts.forEach((c, i) => { const d = cuts[(i + 1) % cuts.length]; run(c.to, d.from + (i + 1 === cuts.length ? total : 0), c.b, d.a); });
  // from the plan's offsets (a tile's middle) to its corners
  return { edges: edges.map((e) => ({ ...e, line: e.line.map(([x, y]) => [x + 0.5, y + 0.5] as const) })), gates };
}
/** Gates whose leaf has not been mended yet: which one hangs askew (docs/design/town/people.md, the residents' marks). */
const BROKEN: ReadonlySet<string> = new Set(['bridge']);
/** The oak that is older than the town: the biggest tree in it. */
const GREAT_OAK = 'slack_oak';
/** How far great leaves stand open: enough aside to show their faces and hide no road, clear of the house beside the gate. */
const OPEN = 149;
/** The tiles under a gate's great leaves (offsets), or null for a gate too narrow for them, or one that looks north or south. */
export function leafTiles(b: TownBody): XY[] | null {
  const turn = b.spec.turn ?? 0, W = turn % 2 ? b.h : b.w;
  if (!(turn % 2) || W < 4.5) return null;
  const out = new Map<string, XY>(), rot = b.rot ?? 0, c = Math.cos(rot), s = Math.sin(rot);
  for (const i of [0, 1]) {
    const l = greatLeaf(W, 0.5, i, OPEN);
    for (let q = 0.2; q <= l.len; q += 0.1) {
      const u = l.x + l.dx * q, v = l.z + l.dz * q, x = (turn === 1 ? v : 1 - v) - b.w / 2, z = (turn === 1 ? W - u : u) - b.h / 2;
      const X = Math.floor(b.x + b.w / 2 + x * c + z * s), Y = Math.floor(b.y + b.h / 2 - x * s + z * c);
      out.set(`${X},${Y}`, [X, Y]);
    }
  }
  return [...out.values()];
}
/**
 * Hangs great leaves in a gate the plan gives a prop of kind `leaf`, where it lets nobody walk under them (that prop, the wall, a house's own ground):
 * elsewhere it keeps its small ones, folded back along the wall.
 */
function hangLeaves(plan: TownPlan, b: TownBody, mended: ReadonlySet<string>): TownBody {
  const under = b.spec.opt?.mark === 'shut' ? null : leafTiles(b), [ox, oy] = plan.origin, id = b.id.slice(5), turn = b.spec.turn ?? 0;
  const shut = (x: number, y: number) => typeof plan.legend[plan.rows[y - oy]?.[x - ox] ?? '.'] === 'object' || plan.plots.some((p) => inside(p.rect, x, y)) || plan.props.some((p) => p.solid && inside(p.rect, x, y));
  if (!under || !under.every(([x, y]) => shut(x, y)) || !plan.props.some((p) => p.kind === 'leaf' && under.some(([x, y]) => inside(p.rect, x, y)))) return b;
  return { ...b, spec: { ...b.spec, opt: { ...b.spec.opt, leaves: [OPEN, OPEN], sag: BROKEN.has(id) && !mended.has(id) ? (turn === 1 ? 1 : 0) : undefined } } };
}

/** A gate standing between two ends of the wall, its front to the land outside. */
function gate(g: Gate, a: XY, b: XY): TownBody {
  const w = len(a, b), cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
  let nx = -(b[1] - a[1]) / w, ny = (b[0] - a[0]) / w;
  if (nx * (g.out[0] - g.at[0]) + ny * (g.out[1] - g.at[1]) < 0) (nx = -nx), (ny = -ny);
  // quarter turns first (the lamp and the board look south whatever the gate does), then what is left over
  const angle = Math.atan2(nx, ny), turn = Math.round(angle / (Math.PI / 2)), rot = angle - (turn * Math.PI) / 2, odd = turn % 2 !== 0, W = odd ? 1 : w, H = odd ? w : 1;
  return { id: `gate_${g.id}`, x: cx + 0.5 - W / 2, y: cy + 0.5 - H / 2, w: W, h: H, rot, spec: { type: 'gateposts', look: LOOKS.gate, seed: seedOf(g.id), turn: ((turn + 4) % 4) as 0 | 1 | 2 | 3, opt: g.shut ? { mark: 'shut' } : undefined } };
}

/** How far a leaf left ajar stands open: a little less than the other, over the same tiles. */
const AJAR = 141;
/** A body of a mark (`TownBody.mark`) as its stage shows it; any other, or without a stage, as it is. */
export function staged(b: TownBody, marks: TownMarks): TownBody {
  const stage = b.mark && marks[b.mark];
  if (stage === undefined) return b;
  const opt = { ...b.spec.opt, stage };
  if (b.mark === 'gate') {
    const askew = b.spec.turn === 1 ? 1 : 0;
    opt.sag = stage ? undefined : askew;
    opt.leaves = stage === 1 ? (askew ? [OPEN, AJAR] : [AJAR, OPEN]) : [OPEN, OPEN];
  }
  return { ...b, spec: { ...b.spec, opt } };
}
const marked = (b: TownBody): TownBody => {
  const mark: MarkId | null = b.spec.type === 'stall' ? 'awnings' : b.spec.opt?.leaves && BROKEN.has(b.id.slice(5)) ? 'gate' : null;
  return mark ? { ...b, mark } : b;
};

/** Everything of a plan that the kit builds. `mended`: the gates (ids) whose hanging leaf has been put right. `marks`: how far the residents' marks are. */
export function dressTown(plan: TownPlan, mended: ReadonlySet<string> = new Set(), marks: TownMarks = NO_MARKS): TownDress {
  const homes = new Map<string, number>(), bodies: TownBody[] = [];
  for (const p of plan.plots) {
    const n = homes.get(p.quarter) ?? 0;
    if (!p.service) homes.set(p.quarter, n + 1);
    bodies.push({ id: p.id, x: p.rect[0], y: p.rect[1], w: p.rect[2], h: p.rect[3], spec: plotSpec(p, n), house: true });
  }
  for (const p of plan.props) if (!KEPT_PROPS.has(p.kind)) {
    const seed = seedOf(p.id);
    bodies.push({ id: p.id, x: p.rect[0], y: p.rect[1], w: p.rect[2], h: p.rect[3], spec: { type: p.kind as KitType, look: p.kind === 'stones' || p.kind === 'axle' ? LOOKS.wall : LOOKS.wellside, seed, service: !!p.service, ...(p.id === GREAT_OAK ? { opt: { great: true } } : {}) } });
  }
  const { edges, gates } = ring(plan);
  return { bodies: [...bodies, ...gates.map((b) => hangLeaves(plan, b, mended)), ...grounds(plan)].map((b) => staged(marked(b), marks)), edges };
}
