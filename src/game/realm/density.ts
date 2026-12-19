// Realm 2.0 R1.3 diagnostics (tests/realm2content.test.ts, scripts/realm2density.ts): content per 100 walkable tiles,
// by node tier, in the solo world and in a sample of the server realm's chunks, measured the same way: the walkable
// ground reached from the edges and roads (solo: its reach), outside towns and hub walls, the sealed land left out.
// Not used by the game itself.
import { REALM2_REGIONS } from '../../data/realm2';
import { T, type World } from '../world';
import { CHUNK, chunkWalkable, type RealmChunk } from './chunk';
import { tierOfBand } from './content';
import type { RealmPlan } from './plan';

export interface DensityRow {
  /** Walkable tiles measured. */
  area: number;
  /** Trees, veins and herbs. */
  nodes: number;
  /** Ordinary haunts (a land's signature monster included). */
  spawners: number;
  nests: number;
  hurlers: number;
  warrens: number;
  camps: number;
  crags: number;
  fishing: number;
}

const empty = (): DensityRow => ({ area: 0, nodes: 0, spawners: 0, nests: 0, hurlers: 0, warrens: 0, camps: 0, crags: 0, fishing: 0 });

/** Counts to per 100 tiles. */
function per100(r: DensityRow): DensityRow {
  const out = { ...r };
  for (const k of Object.keys(r) as (keyof DensityRow)[]) if (k !== 'area') out[k] = r.area ? (r[k] * 100) / r.area : 0;
  return out;
}

const nodeKey = (skill: string): keyof DensityRow => (skill === 'fishing' ? 'fishing' : skill === 'stonewright' ? 'crags' : 'nodes');

/** The solo world's densities by zone (= tier 1-4). */
export function soloDensity(w: World): DensityRow[] {
  const W = 200;
  const rows = [0, 1, 2, 3, 4].map(empty);
  for (let i = 0; i < W * W; i++) {
    const z = w.zone[i];
    if (z && w.reach[i] && w.walkable(i % W, (i / W) | 0)) rows[z].area++;
  }
  const zone = (x: number, y: number) => w.zone[y * W + x];
  for (const n of w.nodes) rows[zone(n.x, n.y)][nodeKey(n.def.skill)]++;
  for (const s of w.spawners) rows[zone(s.x, s.y)][s.def.behavior === 'hurl' ? 'hurlers' : s.def.nests ? 'nests' : 'spawners']++;
  for (const x of w.warrens) rows[zone(x.x, x.y)].warrens++;
  for (const x of w.camps) rows[zone(x.x, x.y)].camps++;
  return rows.map(per100);
}

export interface RealmDensity {
  /** Per tier (1-4), the lands before the line. */
  tiers: DensityRow[];
  /** Per tier, the frontier lands (nodes x1.5). */
  frontier: DensityRow[];
  /** Per land (counts, not per 100). */
  lands: DensityRow[];
}

/** The server realm's densities over the given chunks. */
export function realm2Density(plan: RealmPlan, chunks: readonly RealmChunk[]): RealmDensity {
  const tiers = [0, 1, 2, 3, 4].map(empty);
  const frontier = [0, 1, 2, 3, 4].map(empty);
  const lands = REALM2_REGIONS.map(empty);
  const ds = plan.districts();
  const hubs = plan.hubs().map((h) => ({ x: h.x, y: h.y, r: (h.kind === 'capital' ? 34 : h.kind === 'outpost' ? 9 : 12) + 3 }));
  const inWall = (x: number, y: number) => hubs.some((h) => (x - h.x) * (x - h.x) + (y - h.y) * (y - h.y) < h.r * h.r);
  for (const c of chunks) {
    // reached walkable ground: flood from the border portals and the roads
    const reach = new Uint8Array(CHUNK * CHUNK);
    const q: number[] = [];
    for (let k = 0; k < CHUNK * CHUNK; k++) {
      const i = k % CHUNK;
      const j = (k / CHUNK) | 0;
      const edge = i === 0 || j === 0 || i === CHUNK - 1 || j === CHUNK - 1;
      if ((edge || c.tiles[k] === T.ROAD || c.tiles[k] === T.BRIDGE) && chunkWalkable(c, i, j)) ((reach[k] = 1), q.push(k));
    }
    for (let h = 0; h < q.length; h++) {
      const k = q[h];
      const i = k % CHUNK;
      const j = (k / CHUNK) | 0;
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= CHUNK || jj >= CHUNK) continue;
        const v = jj * CHUNK + ii;
        if (!reach[v] && chunkWalkable(c, ii, jj)) ((reach[v] = 1), q.push(v));
      }
    }
    const rowAt = (x: number, y: number): [DensityRow, DensityRow] | null => {
      const lab = c.district[(y - c.cy * CHUNK) * CHUNK + x - c.cx * CHUNK];
      if (!lab) return null;
      const d = ds[lab - 1];
      const role = REALM2_REGIONS[d.region].role;
      if (role === 'sealed') return null;
      const t = tierOfBand(d.band[0]);
      return [role === 'frontier' ? frontier[t] : tiers[t], lands[d.region]];
    };
    for (let k = 0; k < CHUNK * CHUNK; k++) {
      const x = c.cx * CHUNK + (k % CHUNK);
      const y = c.cy * CHUNK + ((k / CHUNK) | 0);
      if (!reach[k] || inWall(x, y)) continue;
      const r = rowAt(x, y);
      if (r) (r[0].area++, r[1].area++);
    }
    const add = (x: number, y: number, key: keyof DensityRow) => {
      const r = rowAt(x, y);
      if (r) (r[0][key]++, r[1][key]++);
    };
    for (const n of c.nodes) add(n.x, n.y, nodeKey(n.def.skill));
    for (const s of c.spawners) if (s.kind !== 'elite') add(s.x, s.y, s.kind === 'hurler' ? 'hurlers' : s.kind === 'nest' ? 'nests' : 'spawners');
    for (const w of c.warrens) add(w.x, w.y, 'warrens');
    for (const cp of c.camps) add(cp.x, cp.y, 'camps');
  }
  return { tiers: tiers.map(per100), frontier: frontier.map(per100), lands };
}
