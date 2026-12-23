// Realm 2.0, Map 2.0 R1.1b (docs/design/map2.md, end note "Owner direction restated"): the thirteen lands found in
// the geography (geo.ts), never drawn onto it. The ground comes first; the sketch (data/realm2.ts) is read only as a
// topology: who borders whom, which feature lies between them, and roughly where each land sits.
//  1. Cells: the continent is cut into LAND_CELLS cells grown on the 8-tile geography grid from cost-farthest seeds
//     (relaxed twice), where a step costs more to climb or drop (crests, scarps), to enter a river or a lake (more for
//     a big river), or to change biome class; the sea is never crossed (islets join the nearest cell). Cell borders
//     therefore settle on rivers, crests, coasts and biome edges.
//  2. Lands: the cells are merged into the 13 lands. A first assignment reads the sketch through a warp that lays its
//     rows and columns over the continent by land share (a conditional quantile map, so the sketch bends with the
//     coast), then lands are made whole; a deterministic search (seeded runs of threshold accepting, then best-move
//     descent; a move gives one cell to a neighbouring land and never splits one) minimises a score: hard constraints
//     that fail (a fixed cost each), then the sketch topology (required touches, pairs kept apart, the feature on each
//     pair's border, one river system for the Sallowrun), the laid-over position and N/S/E/W order, sizes, family
//     fit, biome variety, coasts for the shore lands, three gentle starts and the §2.1 travel times.
//     The sketch's barriers map to the ground like this (REALM2_TOPOLOGY, derived from the sketch): `=` the Sallowrun:
//     a river or a lake on the border; `^` the Fell and the Kilnback Ridges: a crest (within CREST_R nodes of a range
//     spine, or ground in the top 28% by height) or a scarp; `!` the Scald: a scarp (a height step of STEEP_DE per
//     node) or a crest; `#` the Ravel, a gorge: a river, a crest or a scarp. A border holds its feature when
//     FEATURE_SHARE of its steps lie on it. Pairs touching on one sketch cell only (A-G, H-I) may touch or not.
//  3. Crossings where the separating feature narrows (bridges and fords at a small flow; the ferry takes a wide
//     reach) or dips (passes and stairs at the lowest crest), near the laid-over sketch mark; land roads on
//     featureless, gentle borders. Hubs on gentle ground near their sketch marks (starts weigh gentleness double;
//     Gullwick by the sea; the capital and Hollin Cross held near the Brindle Bridge for §2.1).
//  4. Districts per land in road order from its entry (cost-farthest seeds grown inside the land, relaxed, ordered by
//     cost from the entry), and pockets placed by their nature inside their land.
// Tile lookups read tile detail only at the end: between grid nodes of different districts each district's corners
// weigh in bilinearly, minus a river or a crest on the way to them, so borders are smooth and crisp along features.
// Pure and deterministic (the server realm pins one seed, REALM2_SEED, found by scripts/realm2seed.ts); **exact
// maths only** (same rule and scan as geo.ts).
import {
  REALM2_CROSSINGS,
  REALM2_HUBS,
  REALM2_POCKETS,
  REALM2_REGIONS,
  REALM2_SIZE,
  REALM2_SKETCH,
  type RegionId,
} from '../../data/realm2';
import { GEO_LAND_BIOMES, geoMix, realm2Geo, type GeoBiome, type RealmGeo } from './geo';

const S = REALM2_SIZE;
const G = 8;
const GN = S / G + 1;
const GNN = GN * GN;
const SK = 32;
const LN = REALM2_REGIONS.length;

/** Cells cut from the continent before merging (map2 R1.1b: about 40-60). */
export const LAND_CELLS = 56;
/** What lies between two lands on a border step. */
export type LandFeature = 'none' | 'river' | 'crest' | 'steep';
const F_NONE = 0;
const F_RIVER = 1;
const F_CREST = 2;
const F_STEEP = 3;
const FEATURES: readonly LandFeature[] = ['none', 'river', 'crest', 'steep'];
/** The sketch's barrier marks as features: the Sallowrun, the ridges, the Scald (cliffs), the Ravel (a gorge). */
export type SketchFeature = 'none' | 'river' | 'crest' | 'cliff' | 'gorge';

/**
 * The ground's look in a land: the geography's biome bent toward the land's own identity (map2 §2.3), so each land is
 * nameable from the map: reed fens and bogs, tangled thickets, salt flats and dunes, ash, cinders and slag, frost.
 */
export type LandBiome = GeoBiome | 'reeds' | 'bog' | 'thicket' | 'saltflat' | 'dunes' | 'ash' | 'cinder' | 'slag' | 'frost';
export const LAND_BIOMES_EXTRA: readonly LandBiome[] = ['reeds', 'bog', 'thicket', 'saltflat', 'dunes', 'ash', 'cinder', 'slag', 'frost'];

/** A pair of lands the sketch puts side by side, and what it puts between them. */
export interface TopologyPair {
  a: RegionId;
  b: RegionId;
  feature: SketchFeature;
  /** Sketch cells along their border: one-cell touches are optional (a corner of the sketch), the rest required. */
  votes: number;
  required: boolean;
}

/** The features a border may lie on to count as the sketch's feature. */
export function featureAccepts(f: SketchFeature): readonly LandFeature[] {
  if (f === 'river') return ['river'];
  if (f === 'crest') return ['crest', 'steep'];
  if (f === 'cliff') return ['steep', 'crest'];
  if (f === 'gorge') return ['river', 'crest', 'steep'];
  return [];
}

const ACCEPT: Record<SketchFeature, number> = {
  none: 0,
  river: 1 << F_RIVER,
  crest: (1 << F_CREST) | (1 << F_STEEP),
  cliff: (1 << F_STEEP) | (1 << F_CREST),
  gorge: (1 << F_RIVER) | (1 << F_CREST) | (1 << F_STEEP),
};

const REGION_INDEX = new Map<string, number>(REALM2_REGIONS.map((r, i) => [r.id, i]));
const BARRIERS = '=^!#';
const BAR_FEATURE: Record<string, SketchFeature> = { '=': 'river', '^': 'crest', '!': 'cliff', '#': 'gorge' };

/** The sketch read as regions per cell (markers resolved to the region of most of their four land neighbours). */
function sketchRegions(): Int8Array {
  const reg = new Int8Array(SK * SK).fill(-1);
  for (let y = 0; y < SK; y++) for (let x = 0; x < SK; x++) reg[y * SK + x] = REGION_INDEX.get(REALM2_SKETCH[y][x]) ?? -1;
  for (let y = 0; y < SK; y++)
    for (let x = 0; x < SK; x++) {
      const k = REALM2_SKETCH[y][x];
      if (k === '~' || BARRIERS.includes(k) || k === '+' || k === 'x' || reg[y * SK + x] >= 0) continue;
      const counts = new Map<number, number>();
      let best = -1;
      for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= SK || yy >= SK) continue;
        const r = REGION_INDEX.get(REALM2_SKETCH[yy][xx]) ?? -1;
        if (r < 0) continue;
        counts.set(r, (counts.get(r) ?? 0) + 1);
        if (best < 0 || counts.get(r)! > counts.get(best)!) best = r;
      }
      reg[y * SK + x] = best;
    }
  return reg;
}
const SKETCH_REG = sketchRegions();
/** The land (index into REALM2_REGIONS) a sketch cell stands for, markers resolved; -1 for sea, barriers and crossings. */
export function sketchRegion(cx: number, cy: number): number {
  return cx < 0 || cy < 0 || cx >= SK || cy >= SK ? -1 : SKETCH_REG[cy * SK + cx];
}
/** Sketch land cells (anything but sea) in the rows above each row: a CDF over rows. */
const SKETCH_ROWS = (() => {
  const t = new Float64Array(SK + 1);
  for (let y = 0; y < SK; y++) {
    let n = 0;
    for (let x = 0; x < SK; x++) if (REALM2_SKETCH[y][x] !== '~') n++;
    t[y + 1] = t[y] + n;
  }
  return t;
})();

function sketchAt(x: number, y: number): string {
  return x < 0 || y < 0 || x >= SK || y >= SK ? '~' : REALM2_SKETCH[y][x];
}
function barrierAt(x: number, y: number): string {
  const k = sketchAt(x, y);
  if (BARRIERS.includes(k)) return k;
  if (k === '+' || k === 'x') {
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const n = sketchAt(x + dx, y + dy);
      if (BARRIERS.includes(n)) return n;
    }
  }
  return '';
}

/** The sketch's topology: every pair of lands that touch in it, directly or across one barrier mark. */
function sketchTopology(): TopologyPair[] {
  const votes = new Map<string, Map<SketchFeature, number>>();
  const add = (a: number, b: number, f: SketchFeature) => {
    const key = a < b ? a * 16 + b : b * 16 + a;
    const k = String(key);
    if (!votes.has(k)) votes.set(k, new Map());
    const m = votes.get(k)!;
    m.set(f, (m.get(f) ?? 0) + 1);
  };
  for (let y = 0; y < SK; y++)
    for (let x = 0; x < SK; x++) {
      const X = SKETCH_REG[y * SK + x];
      if (X < 0) continue;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const x1 = x + dx;
        const y1 = y + dy;
        if (x1 >= SK || y1 >= SK) continue;
        const Y = SKETCH_REG[y1 * SK + x1];
        if (Y >= 0) {
          if (Y !== X) add(X, Y, 'none');
          continue;
        }
        const b = barrierAt(x1, y1);
        if (!b) continue;
        const x2 = x1 + dx;
        const y2 = y1 + dy;
        if (x2 >= SK || y2 >= SK) continue;
        const Z = SKETCH_REG[y2 * SK + x2];
        if (Z >= 0 && Z !== X) add(X, Z, BAR_FEATURE[b]);
      }
    }
  const out: TopologyPair[] = [];
  for (const [k, m] of votes) {
    const key = Number(k);
    let feature: SketchFeature = 'none';
    let total = 0;
    let best = -1;
    for (const [f, v] of m) {
      total += v;
      if (v > best || (v === best && f !== 'none')) (best = v), (feature = f);
    }
    out.push({ a: REALM2_REGIONS[key >> 4].id, b: REALM2_REGIONS[key & 15].id, feature, votes: total, required: total >= 2 });
  }
  out.sort((p, q) => (p.a + p.b < q.a + q.b ? -1 : 1));
  return out;
}

/** Map2's sketch as a topology (derived from REALM2_SKETCH): 22 pairs, 20 of them required (A-G, H-I optional). */
export const REALM2_TOPOLOGY: readonly TopologyPair[] = sketchTopology();

/** The lands a sketch crossing joins: the regions on either side of its mark (land roads: `at` and `to`). */
export function crossingJoins(id: string): RegionId[] {
  const def = REALM2_CROSSINGS.find((c) => c.id === id);
  if (!def) throw new Error(`no crossing ${id}`);
  const [x, y] = def.at;
  if (def.to) return [REALM2_REGIONS[SKETCH_REG[y * SK + x]].id, REALM2_REGIONS[SKETCH_REG[def.to[1] * SK + def.to[0]]].id];
  const out: RegionId[] = [];
  for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
    const xx = x + dx;
    const yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= SK || yy >= SK) continue;
    // (markers such as a beacon on the far side of a ridge crossing are already resolved to their region)
    const r = SKETCH_REG[yy * SK + xx];
    if (r >= 0 && !out.includes(REALM2_REGIONS[r].id)) out.push(REALM2_REGIONS[r].id);
  }
  return out;
}

/** The feature a sketch crossing stands on ('none' for land roads). */
export function crossingFeature(id: string): SketchFeature {
  const def = REALM2_CROSSINGS.find((c) => c.id === id)!;
  if (def.to) return 'none';
  return BAR_FEATURE[barrierAt(def.at[0], def.at[1])] ?? 'none';
}

// ---------------------------------------------------------------------------------------------------------------------

export interface LandCell {
  index: number;
  /** Grid nodes (x 64 tiles). */
  nodes: number;
  x: number;
  y: number;
  land: number;
}

export interface LandSite {
  index: number;
  id: RegionId;
  name: string;
  /** Area in tiles (grid estimate). */
  area: number;
  /** Centroid (tiles) and the sketch's target for it. */
  x: number;
  y: number;
  tx: number;
  ty: number;
  cells: readonly number[];
  /** Lands it shares a border with (>= TOUCH_MIN steps). */
  neighbours: readonly RegionId[];
  /** Share of its ground in its most common biome. */
  topBiome: GeoBiome;
  topShare: number;
  /** Mean ranks over the continent (0-1): cold (temperature, low = warm), wet (moisture), heat, height. */
  cold: number;
  wet: number;
  heat: number;
  high: number;
}

export interface HubSite {
  id: string;
  name: string;
  land: RegionId;
  x: number;
  y: number;
  start: boolean;
  size: number;
  /** Share of gentle dry ground under its stamp. */
  gentle: number;
}

export interface CrossingSite {
  id: string;
  name: string;
  kind: string;
  joins: readonly RegionId[];
  feature: SketchFeature;
  /** What the ground has there. */
  found: LandFeature;
  x: number;
  y: number;
  /** Bridges: the river's half-width there (tiles); passes: the crest's height there. */
  measure: number;
}

export interface DistrictSite {
  index: number;
  id: string;
  land: RegionId;
  /** 0-based road order in its land. */
  order: number;
  band: readonly [number, number];
  x: number;
  y: number;
  area: number;
}

export interface PocketSite {
  id: string;
  name: string;
  land: RegionId;
  x: number;
  y: number;
  radius: number;
  band: readonly [number, number];
}

export interface PairBorder {
  a: RegionId;
  b: RegionId;
  /** Border steps (8 tiles each) by feature: none, river, crest, steep. */
  steps: readonly number[];
  total: number;
  /** The river system most of its river steps lie on (-1 if none). */
  system: number;
}

export interface LandsReport {
  score: number;
  /** Hard constraints that fail, as readable lines (empty: every one passes). */
  fails: string[];
  /** Soft terms of the score. */
  parts: Record<string, number>;
}

// ---------------------------------------------------------------------------------------------------------------------

class Heap {
  private k: Float64Array;
  private v: Int32Array;
  size = 0;
  constructor(cap: number) {
    this.k = new Float64Array(cap);
    this.v = new Int32Array(cap);
  }
  clear(): void {
    this.size = 0;
  }
  push(key: number, val: number): void {
    if (this.size === this.k.length) {
      const k2 = new Float64Array(this.size * 2);
      const v2 = new Int32Array(this.size * 2);
      k2.set(this.k);
      v2.set(this.v);
      this.k = k2;
      this.v = v2;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p] < key || (this.k[p] === key && this.v[p] <= val)) break;
      this.k[i] = this.k[p];
      this.v[i] = this.v[p];
      i = p;
    }
    this.k[i] = key;
    this.v[i] = val;
  }
  topKey(): number {
    return this.k[0];
  }
  pop(): number {
    const top = this.v[0];
    const key = this.k[--this.size];
    const val = this.v[this.size];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && (this.k[c + 1] < this.k[c] || (this.k[c + 1] === this.k[c] && this.v[c + 1] < this.v[c]))) c++;
      if (this.k[c] > key || (this.k[c] === key && this.v[c] >= val)) break;
      this.k[i] = this.k[c];
      this.v[i] = this.v[c];
      i = c;
    }
    this.k[i] = key;
    this.v[i] = val;
    return top;
  }
}

class Rng {
  constructor(private s: number) {}
  next(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
}

const NB4 = [1, -1, GN, -GN];
const nx = (k: number) => k % GN;
const ny = (k: number) => (k / GN) | 0;

/** Step costs (in grid steps) of the cell growth: what makes borders settle on features. */
const UP = 110; // per unit of height climbed or dropped (a 0.4 ridge crossed both ways: ~90 steps)
const RIVER_IN = 14; // entering a river, plus up to RIVER_BIG on the largest
const RIVER_BIG = 30;
const LAKE_IN = 30;
const BIO_EDGE = 3;
/** Biome classes for the growth cost and the variety rule: water, wet, wooded, open, upland, high. */
const ALL_BIOMES: readonly GeoBiome[] = ['sea', 'lake', 'river', ...GEO_LAND_BIOMES];
const BIOME_CLASS: Record<GeoBiome, number> = {
  sea: 0, lake: 0, river: 0, marsh: 1, woods: 2, forest: 2, pinewood: 2, beach: 3, meadow: 3, steppe: 3, scrub: 3, heath: 4, moor: 4, tundra: 4, rock: 5, snow: 5,
};
/** Gentle ground: the largest height step to a neighbour node (8 tiles) at most this. */
const FLAT_DE = 0.012;
/** A border step is steep (a scarp) at this height step. */
const STEEP_DE = 0.06;
/** Nodes within this many nodes of a range spine are on its crest. */
const CREST_R = 2.5;
/** ...and any border through high ground (the top share of the land by height) runs over the heights. */
const CREST_HIGH = 0.72;
/** Two lands touch with at least this many border steps (8 tiles each); others may meet at a corner of at most EXTRA_MAX. */
export const TOUCH_MIN = 6;
export const EXTRA_MAX = 8;
/** A separating feature must hold this share of the pair's border. */
export const FEATURE_SHARE = 0.5;
/** How far a featureless border wanders inside its grid squares (noise weight against the bilinear corner weights). */
const BORDER_WANDER = 0.4;
/** Tile lookups wander up to about this many tiles on open ground, none within WANDER_CLEAR nodes of a feature. */
const WANDER = 11;
const WANDER_CLEAR = 4;
/** §2.1 at 4.4 tiles/s: Brindlehollow to Hollin Cross ~2.5 min, to Scorchwell ~6 min (road tiles). */
const ROAD_AE = 660;
const ROAD_AG = 1584;
/** Hubs held near a crossing (id, tiles) for the §2.1 travel times: Brindlehollow - Brindle Bridge - Hollin Cross. */
const HUB_ANCHOR: Record<string, readonly [string, number]> = {
  brindlehollow: ['brindle_bridge', 280],
  hollin_cross: ['brindle_bridge', 240],
};
/** Road length over straight distance between hubs (a winding road). */
const ROAD_WIND = 1.3;

const FAMILY_MIN = 0.55;
/** Each hard constraint that fails adds this to the score, so the search aims at them first. */
const FAIL_W = 6;
/** The search: seeded runs of threshold accepting, steps each, starting threshold (score units). */
const SEARCH_RUNS = 8;
const SEARCH_STEPS = 4000;
const SEARCH_T0 = 12;
/** Pairs of lands (index a * 13 + b, both ways): 2 required by the sketch, 1 allowed (a one-cell touch), 0 kept apart. */
const WANT_PAIR = new Uint8Array(LN * LN);
/** Pairs the Sallowrun runs between. */
const RIVER_PAIR = new Uint8Array(LN * LN);
for (const t of REALM2_TOPOLOGY) {
  const a = REGION_INDEX.get(t.a)!;
  const b = REGION_INDEX.get(t.b)!;
  WANT_PAIR[a * LN + b] = WANT_PAIR[b * LN + a] = t.required ? 2 : 1;
  if (t.feature === 'river') RIVER_PAIR[a * LN + b] = RIVER_PAIR[b * LN + a] = 1;
}

/** `told`: hears how far the geography and the lands are (0..1), after each phase. */
export function realm2Lands(seed: number, geo?: RealmGeo, told?: (done: number) => void): RealmLands {
  const hit = cache.get(seed >>> 0);
  if (hit) return hit;
  const g = geo && geo.seed === seed >>> 0 ? geo : realm2Geo(seed);
  told?.(0.55);
  const l = new RealmLands(g, true, told);
  cache.set(seed >>> 0, l);
  if (cache.size > 3) cache.delete(cache.keys().next().value as number);
  return l;
}
const cache = new Map<number, RealmLands>();

export class RealmLands {
  readonly geo: RealmGeo;
  readonly seed: number;
  /** Milliseconds this pass took (without the geography). */
  readonly buildMs: number;
  /** Per grid node: its cell (-1 sea), land (-1 sea), district (filled over the sea from the nearest land). */
  readonly cellNode: Int16Array;
  readonly landNode: Int8Array;
  readonly districtNode: Int16Array;
  /** Mainland nodes (the continent and any large piece; islets are 0). */
  readonly mainland: Uint8Array;
  report!: LandsReport;
  /** Milliseconds per build phase. */
  readonly phaseMs: Record<string, number> = {};

  private readonly el: Float64Array;
  private readonly water = new Uint8Array(GNN);
  private readonly crest = new Uint8Array(GNN);
  private readonly cls = new Uint8Array(GNN);
  private readonly bio = new Uint8Array(GNN);
  private readonly flat = new Uint8Array(GNN);
  private readonly sysNode = new Int16Array(GNN).fill(-1);
  private readonly coldR = new Float32Array(GNN);
  private readonly highR = new Float32Array(GNN);
  /** A slow seeded factor on every growth step (0.5..1.6): cells and districts grow in curves, not grid lines. */
  private readonly wobble = new Float32Array(GNN);
  /** How far tile lookups may wander from the grid here (0 near water and range crests, 1 on open ground). */
  private readonly wander = new Float32Array(GNN);
  private readonly heap = new Heap(1 << 16);

  private cellsList: LandCell[] = [];
  private nCells = 0;
  /** Cell pairs: [a, b, steps by feature x4, river steps per system...] */
  private cpA: number[] = [];
  private cpB: number[] = [];
  private cpF: number[][] = [];
  private cpSys: Map<number, number>[] = [];
  private cellNb: number[][] = [];
  // per-cell aggregates
  private cN!: Float64Array;
  private cX!: Float64Array;
  private cY!: Float64Array;
  private cCold!: Float64Array;
  private cWet!: Float64Array;
  private cHeat!: Float64Array;
  private cHigh!: Float64Array;
  private cCoast!: Float64Array;
  private cBio!: Float64Array;
  private cCap!: Float64Array;
  private cVil!: Float64Array;
  private cVilCoast!: Float64Array;
  // the sketch laid over the continent
  private rowCdf!: Float64Array;
  private bandCdf: Float64Array[] = [];
  private tgtX = new Float64Array(LN);
  private tgtY = new Float64Array(LN);
  private tgtA = new Float64Array(LN);
  private sat!: Int32Array;

  private assign!: Int8Array;
  private readonly scratch = new Float64Array(13 * LN + LN * ALL_BIOMES.length + LN * LN * 4);
  private readonly sysScratch = new Map<number, number>();
  private landsList: LandSite[] = [];
  private hubsList: HubSite[] = [];
  private crossingsList: CrossingSite[] = [];
  private districtsList: DistrictSite[] = [];
  private pocketsList: PocketSite[] = [];
  private pairsList: PairBorder[] = [];

  /** `full` false (the seed scan): lands, hubs and crossings only, no districts or pockets (no tile lookups). */
  constructor(geo: RealmGeo, readonly full = true, told?: (done: number) => void) {
    const t0 = performance.now();
    this.geo = geo;
    this.seed = geo.seed;
    this.el = geo.grid.elevation;
    this.cellNode = new Int16Array(GNN).fill(-1);
    this.landNode = new Int8Array(GNN).fill(-1);
    this.districtNode = new Int16Array(GNN).fill(-1);
    this.mainland = new Uint8Array(GNN);
    const lap = (name: string, f: () => void) => {
      const t = performance.now();
      f();
      this.phaseMs[name] = performance.now() - t;
      told?.(Math.min(1, 0.55 + 0.045 * Object.keys(this.phaseMs).length));
    };
    lap('fields', () => this.fields());
    lap('cells', () => this.growCells());
    lap('stats', () => this.cellStats());
    lap('layover', () => this.layOver());
    lap('search', () => this.search());
    lap('finish', () => this.finishLands());
    lap('crossings', () => this.placeCrossings());
    lap('hubs', () => this.placeHubs());
    if (full) {
      lap('districts', () => this.placeDistricts());
      this.wanderField();
      lap('pockets', () => this.placePockets());
    }
    this.report = this.evaluate(this.assign, true);
    this.checkSites();
    this.buildMs = performance.now() - t0;
  }

  // ---------------------------------------------------------------------------------------------- 0. node fields

  /** The wander field: 0 within WANDER_CLEAR nodes of water or a range crest, rising to 1 two nodes further out. */
  private wanderField(): void {
    const d = new Int16Array(GNN).fill(-1);
    const q: number[] = [];
    for (let k = 0; k < GNN; k++) if (this.water[k] || this.crest[k] || this.geo.grid.land[k] <= 0) (d[k] = 0), q.push(k);
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      if (d[u] >= WANDER_CLEAR + 2) continue;
      const i = nx(u);
      for (let e = 0; e < 4; e++) {
        if ((e === 0 && i === GN - 1) || (e === 1 && i === 0)) continue;
        const v = u + NB4[e];
        if (v < 0 || v >= GNN || d[v] >= 0) continue;
        d[v] = d[u] + 1;
        q.push(v);
      }
    }
    for (let k = 0; k < GNN; k++) {
      const v = d[k] < 0 ? WANDER_CLEAR + 2 : d[k];
      this.wander[k] = v <= WANDER_CLEAR ? 0 : v >= WANDER_CLEAR + 2 ? 1 : (v - WANDER_CLEAR) / 2;
    }
  }

  private fields(): void {
    const { land, river, lake } = this.geo.grid;
    const g = this.geo;
    // mainland: components of at least 2% of the land (and always the largest)
    const comp = new Int32Array(GNN).fill(-1);
    const sizes: number[] = [];
    const stack: number[] = [];
    for (let k = 0; k < GNN; k++) {
      if (land[k] <= 0 || comp[k] >= 0) continue;
      const id = sizes.length;
      let n = 0;
      comp[k] = id;
      stack.push(k);
      while (stack.length) {
        const c = stack.pop()!;
        n++;
        const i = nx(c);
        for (let d = 0; d < 4; d++) {
          if ((d === 0 && i === GN - 1) || (d === 1 && i === 0)) continue;
          const m = c + NB4[d];
          if (m < 0 || m >= GNN || land[m] <= 0 || comp[m] >= 0) continue;
          comp[m] = id;
          stack.push(m);
        }
      }
      sizes.push(n);
    }
    let total = 0;
    let big = 0;
    for (let i = 0; i < sizes.length; i++) {
      total += sizes[i];
      if (sizes[i] > sizes[big]) big = i;
    }
    for (let k = 0; k < GNN; k++) if (comp[k] >= 0 && (comp[k] === big || sizes[comp[k]] >= total * 0.02)) this.mainland[k] = 1;
    // the growth wobble: two octaves of value noise (about 110 and 40 tiles), so a border between two seeds over even
    // ground bends instead of running along a grid row or a diagonal
    const sw = geoMix(this.seed, 77);
    for (let k = 0; k < GNN; k++) {
      const x = nx(k) * G;
      const y = ny(k) * G;
      const v = 0.65 * jitter(x / 8, y / 8, sw) + 0.35 * jitter(x / 3, y / 3, sw + 1);
      const white = ((geoMix(sw + 2, k) >>> 0) / 4294967296) * 2 - 1;
      this.wobble[k] = 1.1 + 0.55 * v + 0.3 * white;
    }
    // water, biomes, river systems
    const rs = g.rivers();
    const lakes = g.lakes();
    const temps: number[] = [];
    const highs: number[] = [];
    for (let k = 0; k < GNN; k++) {
      if (land[k] <= 0) continue;
      if (river[k] >= 0) {
        this.water[k] = 1;
        this.sysNode[k] = rs[river[k]].system;
      } else if (lake[k] >= 0) {
        this.water[k] = 2;
        const o = lakes[lake[k]].outlet;
        this.sysNode[k] = o >= 0 ? rs[o].system : -1;
      }
      const x = nx(k) * G;
      const y = ny(k) * G;
      const b = g.biomeAt(x, y);
      this.bio[k] = ALL_BIOMES.indexOf(b);
      this.cls[k] = this.water[k] ? 0 : BIOME_CLASS[b];
      temps.push(g.grid.temperature[k]);
      highs.push(this.el[k]);
    }
    // ranks over the land (cold: 1 on the coldest node)
    temps.sort((a, b) => a - b);
    highs.sort((a, b) => a - b);
    const rank = (arr: number[], v: number) => {
      let lo = 0;
      let hi = arr.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (arr[m] < v) lo = m + 1;
        else hi = m;
      }
      return lo / arr.length;
    };
    for (let k = 0; k < GNN; k++) {
      if (land[k] <= 0) continue;
      this.coldR[k] = 1 - rank(temps, g.grid.temperature[k]);
      this.highR[k] = rank(highs, this.el[k]);
    }
    // crests: within CREST_R nodes of a range spine
    for (const r of g.ranges()) {
      const p = r.points;
      for (let i = 0; i + 1 < p.length; i++) {
        const [ax, ay] = [p[i][0] / G, p[i][1] / G];
        const [bx, by] = [p[i + 1][0] / G, p[i + 1][1] / G];
        const i0 = Math.max(0, Math.floor(Math.min(ax, bx) - CREST_R));
        const i1 = Math.min(GN - 1, Math.ceil(Math.max(ax, bx) + CREST_R));
        const j0 = Math.max(0, Math.floor(Math.min(ay, by) - CREST_R));
        const j1 = Math.min(GN - 1, Math.ceil(Math.max(ay, by) + CREST_R));
        const dx = bx - ax;
        const dy = by - ay;
        const l2 = dx * dx + dy * dy;
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            let t = l2 > 0 ? ((i - ax) * dx + (j - ay) * dy) / l2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = ax + dx * t - i;
            const ey = ay + dy * t - j;
            if (ex * ex + ey * ey <= CREST_R * CREST_R) this.crest[j * GN + i] = 1;
          }
      }
    }
    // gentle dry ground, and a summed-area table of it for stamp boxes
    for (let k = 0; k < GNN; k++) {
      if (land[k] <= 0 || this.water[k] || !this.mainland[k]) continue;
      const i = nx(k);
      let m = 0;
      for (let d = 0; d < 4; d++) {
        if ((d === 0 && i === GN - 1) || (d === 1 && i === 0)) continue;
        const q = k + NB4[d];
        if (q < 0 || q >= GNN) continue;
        if (land[q] <= 0) continue;
        const de = Math.abs(this.el[q] - this.el[k]);
        if (de > m) m = de;
      }
      if (m <= FLAT_DE && g.grid.coast[k] >= 12) this.flat[k] = 1;
    }
    this.sat = this.table((k) => this.flat[k]);
  }

  /** A summed-area table over the grid ((GN+1)^2). */
  private table(f: (k: number) => number): Int32Array {
    const W = GN + 1;
    const t = new Int32Array(W * W);
    for (let j = 0; j < GN; j++) {
      let row = 0;
      for (let i = 0; i < GN; i++) {
        row += f(j * GN + i);
        t[(j + 1) * W + i + 1] = t[j * W + i + 1] + row;
      }
    }
    return t;
  }

  private boxSum(t: Int32Array, i0: number, j0: number, i1: number, j1: number): number {
    const W = GN + 1;
    i0 = Math.max(0, i0);
    j0 = Math.max(0, j0);
    i1 = Math.min(GN - 1, i1);
    j1 = Math.min(GN - 1, j1);
    if (i1 < i0 || j1 < j0) return 0;
    return t[(j1 + 1) * W + i1 + 1] - t[j0 * W + i1 + 1] - t[(j1 + 1) * W + i0] + t[j0 * W + i0];
  }

  /** Share of a stamp of `side` tiles centred on node k that is gentle dry ground (in table t). */
  private stampShare(t: Int32Array, k: number, side: number): number {
    const r = Math.max(1, Math.round(side / G / 2));
    const i = nx(k);
    const j = ny(k);
    return this.boxSum(t, i - r, j - r, i + r, j + r) / ((2 * r + 1) * (2 * r + 1));
  }

  /** The growth cost of a step from node a to its neighbour b. */
  private stepCost(a: number, b: number): number {
    let c = (1 + UP * Math.abs(this.el[b] - this.el[a])) * this.wobble[b];
    const wb = this.water[b];
    if (wb !== this.water[a]) {
      if (wb === 1) {
        const f = this.geo.grid.flow[b];
        c += RIVER_IN + RIVER_BIG * Math.min(1, Math.sqrt(f / 2500));
      } else if (wb === 2) c += LAKE_IN;
    }
    if (this.cls[a] !== this.cls[b] && this.cls[a] && this.cls[b]) c += BIO_EDGE;
    return c;
  }

  /** What a border step between nodes a and b lies on. */
  private stepFeature(a: number, b: number): number {
    if (this.water[a] || this.water[b]) return F_RIVER;
    if (this.crest[a] || this.crest[b] || this.highR[a] >= CREST_HIGH || this.highR[b] >= CREST_HIGH) return F_CREST;
    if (Math.abs(this.el[a] - this.el[b]) >= STEEP_DE) return F_STEEP;
    return F_NONE;
  }

  // ---------------------------------------------------------------------------------------------- 1. cells

  /** Dijkstra from the given seeds over mainland nodes (labels into lab, costs into dist); `mask` limits it. */
  private grow(seeds: readonly number[], lab: Int16Array, dist: Float64Array, mask?: (k: number) => boolean, reset = true): void {
    const h = this.heap;
    h.clear();
    if (reset) {
      dist.fill(Infinity);
      lab.fill(-1);
    }
    seeds.forEach((s, i) => {
      if (s < 0) return;
      dist[s] = 0;
      lab[s] = reset ? i : lab[s];
      h.push(0, s);
    });
    while (h.size) {
      const d = h.topKey();
      const u = h.pop();
      if (d > dist[u]) continue;
      const i = nx(u);
      for (let e = 0; e < 4; e++) {
        if ((e === 0 && i === GN - 1) || (e === 1 && i === 0)) continue;
        const v = u + NB4[e];
        if (v < 0 || v >= GNN || !this.mainland[v] || (mask && !mask(v))) continue;
        const nd = d + this.stepCost(u, v);
        if (nd < dist[v]) {
          dist[v] = nd;
          lab[v] = lab[u];
          h.push(nd, v);
        }
      }
    }
  }

  private growCells(): void {
    const dist = new Float64Array(GNN).fill(Infinity);
    const lab = this.cellNode;
    lab.fill(-1);
    const seeds: number[] = [];
    // the first seed: the most inland node; then the node farthest (by cost) from every seed so far
    let first = -1;
    for (let k = 0; k < GNN; k++) if (this.mainland[k] && (first < 0 || this.geo.grid.coast[k] > this.geo.grid.coast[first])) first = k;
    let next = first;
    const h = this.heap;
    while (seeds.length < LAND_CELLS && next >= 0) {
      const id = seeds.length;
      seeds.push(next);
      dist[next] = 0;
      lab[next] = id;
      h.clear();
      h.push(0, next);
      while (h.size) {
        const d = h.topKey();
        const u = h.pop();
        if (d > dist[u]) continue;
        const i = nx(u);
        for (let e = 0; e < 4; e++) {
          if ((e === 0 && i === GN - 1) || (e === 1 && i === 0)) continue;
          const v = u + NB4[e];
          if (v < 0 || v >= GNN || !this.mainland[v]) continue;
          const nd = d + this.stepCost(u, v);
          if (nd < dist[v]) {
            dist[v] = nd;
            lab[v] = id;
            h.push(nd, v);
          }
        }
      }
      next = -1;
      let far = -1;
      for (let k = 0; k < GNN; k++) {
        if (!this.mainland[k]) continue;
        if (dist[k] > far) (far = dist[k]), (next = k);
      }
    }
    // relax twice: each seed moves to its cell's node nearest the cell's centroid
    for (let it = 0; it < 2; it++) {
      const sx = new Float64Array(seeds.length);
      const sy = new Float64Array(seeds.length);
      const sn = new Float64Array(seeds.length);
      for (let k = 0; k < GNN; k++) {
        const c = lab[k];
        if (c < 0) continue;
        sx[c] += nx(k);
        sy[c] += ny(k);
        sn[c]++;
      }
      const best = new Float64Array(seeds.length).fill(Infinity);
      for (let k = 0; k < GNN; k++) {
        const c = lab[k];
        if (c < 0) continue;
        const dx = nx(k) - sx[c] / sn[c];
        const dy = ny(k) - sy[c] / sn[c];
        const d = dx * dx + dy * dy + (this.water[k] ? 50 : 0);
        if (d < best[c]) (best[c] = d), (seeds[c] = k);
      }
      this.grow(seeds, lab, dist);
    }
    // drop empty labels and renumber in seed order
    const count = new Int32Array(seeds.length);
    for (let k = 0; k < GNN; k++) if (lab[k] >= 0) count[lab[k]]++;
    const remap = new Int16Array(seeds.length).fill(-1);
    let n = 0;
    for (let c = 0; c < seeds.length; c++) if (count[c] > 0) remap[c] = n++;
    for (let k = 0; k < GNN; k++) if (lab[k] >= 0) lab[k] = remap[lab[k]];
    this.nCells = n;
    // islets (and any land node not reached): the cell of the nearest labelled node, over the sea
    this.fillOver(lab, (k) => this.geo.grid.land[k] > 0);
  }

  /** Multi-source BFS: unlabelled nodes passing `want` take the label of the nearest labelled node (through any node). */
  private fillOver(lab: Int16Array | Int8Array, want: (k: number) => boolean): void {
    const q: number[] = [];
    const carry = new Int32Array(GNN).fill(-1);
    for (let k = 0; k < GNN; k++) if (lab[k] >= 0) (carry[k] = lab[k]), q.push(k);
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      const i = nx(u);
      for (let e = 0; e < 4; e++) {
        if ((e === 0 && i === GN - 1) || (e === 1 && i === 0)) continue;
        const v = u + NB4[e];
        if (v < 0 || v >= GNN || carry[v] >= 0) continue;
        // carried through the sea; only the nodes it wants take the label
        carry[v] = carry[u];
        if (want(v) && lab[v] < 0) lab[v] = carry[u];
        q.push(v);
      }
    }
  }

  private cellStats(): void {
    const n = this.nCells;
    const lab = this.cellNode;
    const land = this.geo.grid.land;
    this.cN = new Float64Array(n);
    this.cX = new Float64Array(n);
    this.cY = new Float64Array(n);
    this.cCold = new Float64Array(n);
    this.cWet = new Float64Array(n);
    this.cHeat = new Float64Array(n);
    this.cHigh = new Float64Array(n);
    this.cCoast = new Float64Array(n);
    this.cBio = new Float64Array(n * ALL_BIOMES.length);
    this.cCap = new Float64Array(n);
    this.cVil = new Float64Array(n);
    this.cVilCoast = new Float64Array(n);
    const pairIdx = new Map<number, number>();
    this.cellNb = Array.from({ length: n }, () => []);
    const { moisture, heat, coast } = this.geo.grid;
    for (let k = 0; k < GNN; k++) {
      const c = lab[k];
      if (c < 0 || land[k] <= 0) continue;
      const i = nx(k);
      const j = ny(k);
      this.cN[c]++;
      this.cX[c] += i * G;
      this.cY[c] += j * G;
      this.cCold[c] += this.coldR[k];
      this.cWet[c] += moisture[k];
      this.cHeat[c] += heat[k];
      this.cHigh[c] += this.highR[k];
      this.cBio[c * ALL_BIOMES.length + this.bio[k]]++;
      let shore = false;
      for (let e = 0; e < 4; e++) {
        if ((e === 0 && i === GN - 1) || (e === 1 && i === 0)) continue;
        const v = k + NB4[e];
        if (v < 0 || v >= GNN) continue;
        if (land[v] <= 0) shore = true;
        if (e === 1 || e === 3) continue; // each step once (east and south)
        const c2 = lab[v];
        if (c2 < 0 || c2 === c || land[v] <= 0) continue;
        const a = Math.min(c, c2);
        const b = Math.max(c, c2);
        const key = a * 4096 + b;
        let p = pairIdx.get(key);
        if (p === undefined) {
          p = this.cpA.length;
          pairIdx.set(key, p);
          this.cpA.push(a);
          this.cpB.push(b);
          this.cpF.push([0, 0, 0, 0]);
          this.cpSys.push(new Map());
          this.cellNb[a].push(b);
          this.cellNb[b].push(a);
        }
        const f = this.stepFeature(k, v);
        this.cpF[p][f]++;
        if (f === F_RIVER) {
          const s = this.sysNode[k] >= 0 ? this.sysNode[k] : this.sysNode[v];
          if (s >= 0) this.cpSys[p].set(s, (this.cpSys[p].get(s) ?? 0) + 1);
        }
      }
      if (shore) this.cCoast[c]++;
      // stamp sites: the best gentle box for the capital and for a village, and a village by the sea
      if (this.flat[k]) {
        const cap = this.stampShare(this.sat, k, 128);
        if (cap > this.cCap[c]) this.cCap[c] = cap;
        const vil = this.stampShare(this.sat, k, 40);
        if (vil > this.cVil[c]) this.cVil[c] = vil;
        if (coast[k] < 96 && vil > this.cVilCoast[c]) this.cVilCoast[c] = vil;
      }
    }
    for (let c = 0; c < n; c++) {
      this.cellNb[c].sort((a, b) => a - b);
      this.cellsList.push({ index: c, nodes: this.cN[c], x: this.cX[c] / Math.max(1, this.cN[c]), y: this.cY[c] / Math.max(1, this.cN[c]), land: -1 });
    }
  }

  // ---------------------------------------------------------------------------------------------- 2. lands

  /**
   * The sketch laid over the continent: a sketch row goes to the continent's row at the same share of the land from
   * the north, and a point in it to the place at the same share of that row's land from the west (rows smoothed over
   * a band). The sketch bends with the coast instead of standing on it as a square.
   */
  private layOver(): void {
    const ml = this.mainland;
    const rows = new Float64Array(GN);
    for (let k = 0; k < GNN; k++) if (ml[k]) rows[ny(k)]++;
    this.rowCdf = new Float64Array(GN + 1);
    for (let j = 0; j < GN; j++) this.rowCdf[j + 1] = this.rowCdf[j] + rows[j];
    const tot = this.rowCdf[GN];
    for (let j = 0; j <= GN; j++) this.rowCdf[j] /= tot;
    // per world row: the CDF of land along x over a band of rows (+-12 nodes)
    const B = 12;
    for (let j = 0; j < GN; j++) {
      const cdf = new Float64Array(GN + 1);
      for (let i = 0; i < GN; i++) {
        let c = 0;
        for (let jj = Math.max(0, j - B); jj <= Math.min(GN - 1, j + B); jj++) c += ml[jj * GN + i];
        cdf[i + 1] = cdf[i] + c;
      }
      const t = cdf[GN] || 1;
      for (let i = 0; i <= GN; i++) cdf[i] /= t;
      this.bandCdf.push(cdf);
    }
    // targets: each land's sketch cells, sampled 3 x 3, laid over; sizes count barrier cells (a river, a ridge) as
    // shared by the lands beside them, since in the world the mountains and banks belong to the lands
    let all = 0;
    const cnt = new Float64Array(LN);
    const share = new Float64Array(LN);
    for (let c = 0; c < SK * SK; c++) {
      const r = SKETCH_REG[c];
      const x0 = c % SK;
      const y0 = (c / SK) | 0;
      if (r < 0) {
        if (REALM2_SKETCH[y0][x0] === '~') continue;
        const near: number[] = [];
        for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
          const xx = x0 + dx;
          const yy = y0 + dy;
          if (xx < 0 || yy < 0 || xx >= SK || yy >= SK) continue;
          const q = SKETCH_REG[yy * SK + xx];
          if (q >= 0) near.push(q);
        }
        for (const q of near) share[q] += 1 / near.length;
        if (near.length) all++;
        continue;
      }
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++) {
          const [x, y] = this.sketchToWorld(x0 + (a + 0.5) / 3, y0 + (b + 0.5) / 3);
          this.tgtX[r] += x;
          this.tgtY[r] += y;
          cnt[r]++;
        }
      share[r]++;
      all++;
    }
    for (let r = 0; r < LN; r++) {
      this.tgtX[r] /= cnt[r];
      this.tgtY[r] /= cnt[r];
      this.tgtA[r] = share[r] / all;
    }
  }

  /** Inverse of a CDF over GN+1 knots at share u: a continuous position in nodes. */
  private static inv(cdf: Float64Array, u: number): number {
    let lo = 0;
    let hi = cdf.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (cdf[m] < u) lo = m;
      else hi = m;
    }
    const a = cdf[lo];
    const b = cdf[hi];
    return lo + (b > a ? (u - a) / (b - a) : 0) - 0.5;
  }

  /** A sketch position (cells, continuous) on the continent (tiles). */
  sketchToWorld(sx: number, sy: number): [number, number] {
    // share of sketch land north of sy, then of the row's land west of sx
    const r0 = Math.max(0, Math.min(SK - 1, Math.floor(sy)));
    const above = SKETCH_ROWS[r0] + (SKETCH_ROWS[r0 + 1] - SKETCH_ROWS[r0]) * Math.max(0, Math.min(1, sy - r0));
    const j = RealmLands.inv(this.rowCdf, above / SKETCH_ROWS[SK]);
    let west = 0;
    const n0 = SKETCH_ROWS[r0 + 1] - SKETCH_ROWS[r0];
    for (let x = 0; x < SK; x++) {
      if (REALM2_SKETCH[r0][x] === '~') continue;
      if (x + 1 <= sx) west++;
      else if (x < sx) west += sx - x;
    }
    const jj = Math.max(0, Math.min(GN - 1, Math.round(j)));
    const i = RealmLands.inv(this.bandCdf[jj], n0 ? west / n0 : 0.5);
    return [Math.max(0, Math.min(S - 1, i * G)), Math.max(0, Math.min(S - 1, j * G))];
  }

  private nodeAt(x: number, y: number): number {
    const i = Math.max(0, Math.min(GN - 1, Math.round(x / G)));
    const j = Math.max(0, Math.min(GN - 1, Math.round(y / G)));
    return j * GN + i;
  }

  /** First assignment by votes of the laid-over sketch, then every land made non-empty and contiguous. */
  private initialAssign(): Int8Array {
    const n = this.nCells;
    const votes = new Float64Array(n * LN);
    for (let c = 0; c < SK * SK; c++) {
      const r = SKETCH_REG[c];
      if (r < 0) continue;
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 4; b++) {
          const [x, y] = this.sketchToWorld((c % SK) + (a + 0.5) / 4, ((c / SK) | 0) + (b + 0.5) / 4);
          const k = this.nodeAt(x, y);
          const cell = this.cellNode[k];
          if (cell >= 0 && this.mainland[k]) votes[cell * LN + r]++;
        }
    }
    const asg = new Int8Array(n).fill(-1);
    for (let c = 0; c < n; c++) {
      let best = -1;
      for (let r = 0; r < LN; r++) if (votes[c * LN + r] > 0 && (best < 0 || votes[c * LN + r] > votes[c * LN + best])) best = r;
      asg[c] = best;
    }
    // unvoted cells: the land of the neighbour sharing the longest border
    for (let pass = 0; pass < n; pass++) {
      let changed = false;
      for (let c = 0; c < n; c++) {
        if (asg[c] >= 0) continue;
        let best = -1;
        let bl = -1;
        for (let p = 0; p < this.cpA.length; p++) {
          const o = this.cpA[p] === c ? this.cpB[p] : this.cpB[p] === c ? this.cpA[p] : -1;
          if (o < 0 || asg[o] < 0) continue;
          const len = this.cpF[p][0] + this.cpF[p][1] + this.cpF[p][2] + this.cpF[p][3];
          if (len > bl) (bl = len), (best = asg[o]);
        }
        if (best >= 0) (asg[c] = best), (changed = true);
      }
      if (!changed) break;
    }
    for (let c = 0; c < n; c++) if (asg[c] < 0) asg[c] = 0;
    this.repair(asg);
    return asg;
  }

  /** Keep each land's largest connected part, give the rest to neighbours; give every empty land a cell. */
  private repair(asg: Int8Array): void {
    const n = this.nCells;
    for (let round = 0; round < 4; round++) {
      // split lands: keep the biggest component
      for (let r = 0; r < LN; r++) {
        const comps = this.components(asg, r);
        if (comps.length <= 1) continue;
        comps.sort((a, b) => this.area(b) - this.area(a));
        for (let i = 1; i < comps.length; i++) for (const c of comps[i]) asg[c] = -1;
      }
      for (let pass = 0; pass < n; pass++) {
        let changed = false;
        for (let c = 0; c < n; c++) {
          if (asg[c] >= 0) continue;
          for (const o of this.cellNb[c])
            if (asg[o] >= 0) {
              asg[c] = asg[o];
              changed = true;
              break;
            }
        }
        if (!changed) break;
      }
      // empty lands: the free cell nearest the land's target whose land keeps a cell and stays whole
      for (let r = 0; r < LN; r++) {
        if (asg.includes(r)) continue;
        let best = -1;
        let bd = Infinity;
        for (let c = 0; c < n; c++) {
          const from = asg[c];
          if (from < 0 || this.count(asg, from) < 2) continue;
          asg[c] = -1;
          const ok = this.components(asg, from).length === 1;
          asg[c] = from;
          if (!ok) continue;
          const dx = this.cellsList[c].x - this.tgtX[r];
          const dy = this.cellsList[c].y - this.tgtY[r];
          if (dx * dx + dy * dy < bd) (bd = dx * dx + dy * dy), (best = c);
        }
        if (best >= 0) asg[best] = r;
      }
    }
  }

  private area(cells: number[]): number {
    let a = 0;
    for (const c of cells) a += this.cN[c];
    return a;
  }

  private count(asg: Int8Array, r: number): number {
    let n = 0;
    for (let c = 0; c < asg.length; c++) if (asg[c] === r) n++;
    return n;
  }

  /** Connected parts (by cell adjacency) of land r. */
  private components(asg: Int8Array, r: number): number[][] {
    const seen = new Uint8Array(asg.length);
    const out: number[][] = [];
    for (let c = 0; c < asg.length; c++) {
      if (asg[c] !== r || seen[c]) continue;
      const part = [c];
      seen[c] = 1;
      for (let h = 0; h < part.length; h++)
        for (const o of this.cellNb[part[h]])
          if (asg[o] === r && !seen[o]) {
            seen[o] = 1;
            part.push(o);
          }
      out.push(part);
    }
    return out;
  }

  /** Would land asg[c] stay connected without cell c? */
  private removable(asg: Int8Array, c: number): boolean {
    const r = asg[c];
    let start = -1;
    let total = 0;
    for (let o = 0; o < asg.length; o++)
      if (asg[o] === r && o !== c) {
        total++;
        if (start < 0) start = o;
      }
    if (total === 0) return false;
    const seen = new Uint8Array(asg.length);
    const st = [start];
    seen[start] = 1;
    let got = 1;
    while (st.length) {
      const u = st.pop()!;
      for (const o of this.cellNb[u])
        if (o !== c && asg[o] === r && !seen[o]) {
          seen[o] = 1;
          got++;
          st.push(o);
        }
    }
    return got === total;
  }

  /**
   * Deterministic search from the laid-over sketch: threshold accepting (an annealing that takes any move whose cost
   * rise is under a falling threshold, so it needs no exp) over single-cell moves to a neighbouring land that never
   * split a land, from a few seeded runs; then best-move descent from the best state found.
   */
  private search(): void {
    const start = this.initialAssign();
    let best = start.slice();
    let bestScore = this.evaluate(best, false).score;
    const rng = new Rng(geoMix(this.seed, 77));
    const n = start.length;
    for (let run = 0; run < SEARCH_RUNS; run++) {
      const a = (run % 2 === 0 ? start : best).slice();
      let cur = this.evaluate(a, false).score;
      for (let it = 0; it < SEARCH_STEPS; it++) {
        const T = SEARCH_T0 * (1 - it / SEARCH_STEPS);
        const c = rng.int(n);
        const nb = this.cellNb[c];
        const o = nb[rng.int(nb.length)];
        const from = a[c];
        const to = a[o];
        if (to === from || !this.removable(a, c)) continue;
        a[c] = to;
        const s = this.evaluate(a, false).score;
        if (s - cur < T * rng.next()) {
          cur = s;
          if (s < bestScore - 1e-9) {
            bestScore = s;
            best = a.slice();
          }
        } else a[c] = from;
      }
    }
    // best-move descent
    const asg = best;
    let score = bestScore;
    for (let it = 0; it < 200; it++) {
      let bs = score;
      let bc = -1;
      let br = -1;
      for (let c = 0; c < n; c++) {
        const from = asg[c];
        let tried = 1 << from;
        let ok = -1;
        for (const o of this.cellNb[c]) {
          const to = asg[o];
          if (tried & (1 << to)) continue;
          tried |= 1 << to;
          if (ok < 0) ok = this.removable(asg, c) ? 1 : 0;
          if (!ok) break;
          asg[c] = to;
          const s = this.evaluate(asg, false).score;
          asg[c] = from;
          if (s < bs - 1e-9) (bs = s), (bc = c), (br = to);
        }
      }
      if (bc < 0) break;
      asg[bc] = br;
      score = bs;
    }
    this.assign = asg;
  }

  /**
   * The score of an assignment of cells to lands (lower is better) and, when `full`, the hard constraints that fail.
   * Terms: topology (required touches, extra touches, the feature between each pair, one river system for the
   * Sallowrun), position against the laid-over sketch, the N/S/E/W order, sizes, family fit, biome variety, starts,
   * and §2.1 travel times.
   */
  evaluate(asg: Int8Array, full: boolean): LandsReport {
    const nb = ALL_BIOMES.length;
    const sc = this.scratch;
    sc.fill(0);
    const aN = sc.subarray(0, LN);
    const aX = sc.subarray(LN, 2 * LN);
    const aY = sc.subarray(2 * LN, 3 * LN);
    const aCold = sc.subarray(3 * LN, 4 * LN);
    const aWet = sc.subarray(4 * LN, 5 * LN);
    const aHeat = sc.subarray(5 * LN, 6 * LN);
    const aHigh = sc.subarray(6 * LN, 7 * LN);
    const aCoast = sc.subarray(7 * LN, 8 * LN);
    const aCap = sc.subarray(8 * LN, 9 * LN);
    const aVil = sc.subarray(9 * LN, 10 * LN);
    const aVilC = sc.subarray(10 * LN, 11 * LN);
    const cx = sc.subarray(11 * LN, 12 * LN);
    const cy = sc.subarray(12 * LN, 13 * LN);
    const aBio = sc.subarray(13 * LN, 13 * LN + LN * nb);
    const pf = sc.subarray(13 * LN + LN * nb, 13 * LN + LN * nb + LN * LN * 4);
    for (let c = 0; c < asg.length; c++) {
      const r = asg[c];
      aN[r] += this.cN[c];
      aX[r] += this.cX[c];
      aY[r] += this.cY[c];
      aCold[r] += this.cCold[c];
      aWet[r] += this.cWet[c];
      aHeat[r] += this.cHeat[c];
      aHigh[r] += this.cHigh[c];
      aCoast[r] += this.cCoast[c];
      for (let b = 0; b < nb; b++) aBio[r * nb + b] += this.cBio[c * nb + b];
      if (this.cCap[c] > aCap[r]) aCap[r] = this.cCap[c];
      if (this.cVil[c] > aVil[r]) aVil[r] = this.cVil[c];
      if (this.cVilCoast[c] > aVilC[r]) aVilC[r] = this.cVilCoast[c];
    }
    // land pair borders by feature
    const sysCount = this.sysScratch;
    sysCount.clear();
    const riverPair = RIVER_PAIR;
    for (let p = 0; p < this.cpA.length; p++) {
      const a = asg[this.cpA[p]];
      const b = asg[this.cpB[p]];
      if (a === b) continue;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const f = this.cpF[p];
      const o = (lo * LN + hi) * 4;
      pf[o] += f[0];
      pf[o + 1] += f[1];
      pf[o + 2] += f[2];
      pf[o + 3] += f[3];
      if (riverPair[lo * LN + hi]) for (const [s, v] of this.cpSys[p]) sysCount.set(s, (sysCount.get(s) ?? 0) + v);
    }
    const fails: string[] = [];
    let nFails = 0;
    const fail = (why: string) => {
      nFails++;
      if (full) fails.push(why);
    };
    const parts: Record<string, number> = {};
    const addp = (k: string, v: number) => (parts[k] = (parts[k] ?? 0) + v);
    const total = (a: number, b: number) => {
      const o = (Math.min(a, b) * LN + Math.max(a, b)) * 4;
      return pf[o] + pf[o + 1] + pf[o + 2] + pf[o + 3];
    };
    const want = WANT_PAIR;
    let riverSteps = 0;
    for (const t of REALM2_TOPOLOGY) {
      const a = REGION_INDEX.get(t.a)!;
      const b = REGION_INDEX.get(t.b)!;
      const e = total(a, b);
      if (t.required && e < TOUCH_MIN) {
        addp('touch', 30 * (1 - e / TOUCH_MIN) + 10);
        fail(`${t.a}-${t.b} do not touch (${e} steps)`);
      }
      if (t.feature !== 'none' && e > 0) {
        const o = (Math.min(a, b) * LN + Math.max(a, b)) * 4;
        let on = 0;
        for (let f = 1; f < 4; f++) if (ACCEPT[t.feature] & (1 << f)) on += pf[o + f];
        const share = on / e;
        if (t.feature === 'river') riverSteps += pf[o + 1];
        if (share < 0.7) addp('feature', (t.required ? 14 : 5) * (0.7 - share));
        if (share < FEATURE_SHARE && t.required) fail(`${t.a}-${t.b}: ${(100 * share).toFixed(0)}% of the border on ${t.feature} (< ${100 * FEATURE_SHARE}%)`);
      } else if (t.feature === 'none' && e > 0) {
        // a land road crosses no river or crest: a border that is mostly the Sallowrun is not a land road
        const o = (Math.min(a, b) * LN + Math.max(a, b)) * 4;
        const share = pf[o + 1] / e;
        if (share > 0.5) addp('feature', 3 * (share - 0.5));
      }
    }
    let topSys = 0;
    for (const v of sysCount.values()) if (v > topSys) topSys = v;
    if (riverSteps > 0) addp('sallowrun', 8 * (1 - topSys / riverSteps));
    for (let a = 0; a < LN; a++)
      for (let b = a + 1; b < LN; b++) {
        if (want[a * LN + b]) continue;
        const e = total(a, b);
        if (e > 2) addp('extra', 1.2 * (e - 2));
        if (e > EXTRA_MAX) fail(`${REALM2_REGIONS[a].id}-${REALM2_REGIONS[b].id} touch but the sketch keeps them apart (${e} steps)`);
      }
    // position, order and size
    let landTotal = 0;
    for (let r = 0; r < LN; r++) landTotal += aN[r];
    const span = S * 0.75;
    for (let r = 0; r < LN; r++) {
      if (aN[r] === 0) {
        addp('empty', 1000);
        fail(`${REALM2_REGIONS[r].id} is empty`);
        continue;
      }
      cx[r] = aX[r] / aN[r];
      cy[r] = aY[r] / aN[r];
      const dx = (cx[r] - this.tgtX[r]) / span;
      const dy = (cy[r] - this.tgtY[r]) / span;
      addp('position', 40 * (dx * dx + dy * dy));
      const share = aN[r] / landTotal;
      const t = this.tgtA[r];
      addp('size', 2.5 * (share / t + t / share - 2));
      if (share > 2.2 * t || share < t / 2.2) fail(`${REALM2_REGIONS[r].id} is ${(share / t).toFixed(2)}x its sketch size`);
    }
    for (let a = 0; a < LN; a++)
      for (let b = a + 1; b < LN; b++) {
        if (!aN[a] || !aN[b]) continue;
        const sdx = this.tgtX[b] - this.tgtX[a];
        const sdy = this.tgtY[b] - this.tgtY[a];
        const wdx = cx[b] - cx[a];
        const wdy = cy[b] - cy[a];
        // only clear relations: one land well east (or south) of the other in the laid-over sketch
        if (Math.abs(sdx) > 260 && sdx * wdx < 0) {
          addp('order', 4);
          fail(`${REALM2_REGIONS[a].id}/${REALM2_REGIONS[b].id} swapped east-west`);
        }
        if (Math.abs(sdy) > 260 && sdy * wdy < 0) {
          addp('order', 4);
          fail(`${REALM2_REGIONS[a].id}/${REALM2_REGIONS[b].id} swapped north-south`);
        }
      }
    // family fit, biome variety
    for (let r = 0; r < LN; r++) {
      if (!aN[r]) continue;
      const def = REALM2_REGIONS[r];
      const cold = aCold[r] / aN[r];
      const wet = aWet[r] / aN[r];
      const heat = aHeat[r] / aN[r];
      const high = aHigh[r] / aN[r];
      let fit = 1;
      let what = '';
      if (def.id === 'H' || def.id === 'L') (fit = Math.max(heat, cold, high)), (what = 'hot, cold or high');
      else if (def.family === 4) (fit = Math.max(cold, high)), (what = 'cold or high');
      else if (def.family === 2) (fit = wet), (what = 'wet');
      else if (def.family === 3) (fit = heat), (what = 'on the heat field');
      else (fit = Math.min(1, 1.6 - cold, 0.45 + wet)), (what = 'mild');
      const need = def.id === 'M' ? 0.45 : FAMILY_MIN;
      if (fit < need + 0.1) addp('family', 12 * (need + 0.1 - fit));
      // the Hushlands are terrain only until a later event opens them: their family is a wish, not a rule
      if (fit < need && def.role !== 'sealed') fail(`${def.id} is not ${what} (${fit.toFixed(2)} < ${need})`);
      let top = 0;
      let landB = 0;
      for (let b = 3; b < nb; b++) {
        landB += aBio[r * nb + b];
        if (aBio[r * nb + b] > top) top = aBio[r * nb + b];
      }
      const ts = landB ? top / landB : 0;
      if (ts > 0.7) addp('biome', 20 * (ts - 0.7));
      if (ts > 0.8) fail(`${def.id} is ${(100 * ts).toFixed(0)}% one biome`);
      if (def.id === 'C' || def.id === 'F') {
        const shore = aCoast[r] / Math.max(1, aN[r]);
        if (shore < 0.04) addp('coast', 40 * (0.04 - shore));
        if (shore < 0.015) fail(`${def.id} has no shore`);
      }
    }
    // starts on gentle ground (stamp boxes): the capital, and the two start villages (Gullwick by the sea)
    const startNeed: [string, Float64Array, number][] = [
      ['A', aCap, 0.85],
      ['B', aVil, 0.9],
      ['C', aVilC, 0.9],
    ];
    for (const [id, arr, need] of startNeed) {
      const r = REGION_INDEX.get(id)!;
      if (arr[r] < need) {
        addp('start', 20 * (need - arr[r]) + 2);
        fail(`no gentle start in ${id} (${arr[r].toFixed(2)} < ${need})`);
      }
    }
    // §2.1 travel: Brindlehollow to Hollin Cross, and on to Scorchwell (straight legs between land centres x the winding)
    const A = REGION_INDEX.get('A')!;
    const E = REGION_INDEX.get('E')!;
    const Gr = REGION_INDEX.get('G')!;
    const d = (a: number, b: number) => Math.sqrt((cx[a] - cx[b]) * (cx[a] - cx[b]) + (cy[a] - cy[b]) * (cy[a] - cy[b])) * ROAD_WIND;
    const ae = d(A, E) / ROAD_AE;
    const ag = (d(A, E) + d(E, Gr)) / ROAD_AG;
    addp('travel', 2 * (ae + 1 / ae - 2) + 2 * (ag + 1 / ag - 2));
    if (nFails) addp('fails', FAIL_W * nFails);
    let score = 0;
    for (const k in parts) score += parts[k];
    return { score, fails, parts };
  }

  private finishLands(): void {
    const asg = this.assign;
    for (let c = 0; c < this.nCells; c++) this.cellsList[c].land = asg[c];
    for (let k = 0; k < GNN; k++) if (this.cellNode[k] >= 0) this.landNode[k] = asg[this.cellNode[k]];
    const nb = ALL_BIOMES.length;
    for (let r = 0; r < LN; r++) {
      const cells: number[] = [];
      let n = 0;
      let x = 0;
      let y = 0;
      let cold = 0;
      let wet = 0;
      let heat = 0;
      let high = 0;
      const bio = new Float64Array(nb);
      for (let c = 0; c < this.nCells; c++) {
        if (asg[c] !== r) continue;
        cells.push(c);
        n += this.cN[c];
        x += this.cX[c];
        y += this.cY[c];
        cold += this.cCold[c];
        wet += this.cWet[c];
        heat += this.cHeat[c];
        high += this.cHigh[c];
        for (let b = 0; b < nb; b++) bio[b] += this.cBio[c * nb + b];
      }
      let top = 3;
      let landB = 0;
      for (let b = 3; b < nb; b++) {
        landB += bio[b];
        if (bio[b] > bio[top]) top = b;
      }
      const def = REALM2_REGIONS[r];
      this.landsList.push({
        index: r,
        id: def.id,
        name: def.name,
        area: n * G * G,
        x: n ? x / n : 0,
        y: n ? y / n : 0,
        tx: this.tgtX[r],
        ty: this.tgtY[r],
        cells,
        neighbours: [],
        topBiome: ALL_BIOMES[top],
        topShare: landB ? bio[top] / landB : 0,
        cold: n ? cold / n : 0,
        wet: n ? wet / n : 0,
        heat: n ? heat / n : 0,
        high: n ? high / n : 0,
      });
    }
    // pair borders (node steps) by feature
    const pf = new Map<number, { steps: number[]; sys: Map<number, number> }>();
    const land = this.geo.grid.land;
    for (let k = 0; k < GNN; k++) {
      const a = this.landNode[k];
      if (a < 0 || land[k] <= 0) continue;
      const i = nx(k);
      for (const e of [0, 2]) {
        if (e === 0 && i === GN - 1) continue;
        const v = k + NB4[e];
        if (v >= GNN || land[v] <= 0) continue;
        const b = this.landNode[v];
        if (b < 0 || b === a) continue;
        const key = Math.min(a, b) * 16 + Math.max(a, b);
        if (!pf.has(key)) pf.set(key, { steps: [0, 0, 0, 0], sys: new Map() });
        const p = pf.get(key)!;
        const f = this.stepFeature(k, v);
        p.steps[f]++;
        if (f === F_RIVER) {
          const s = this.sysNode[k] >= 0 ? this.sysNode[k] : this.sysNode[v];
          if (s >= 0) p.sys.set(s, (p.sys.get(s) ?? 0) + 1);
        }
      }
    }
    for (const [key, p] of [...pf].sort((a, b) => a[0] - b[0])) {
      const a = key >> 4;
      const b = key & 15;
      let sys = -1;
      let sv = 0;
      for (const [s, v] of p.sys) if (v > sv) (sv = v), (sys = s);
      const total = p.steps[0] + p.steps[1] + p.steps[2] + p.steps[3];
      this.pairsList.push({ a: REALM2_REGIONS[a].id, b: REALM2_REGIONS[b].id, steps: p.steps, total, system: sys });
      if (total >= TOUCH_MIN) {
        (this.landsList[a].neighbours as RegionId[]).push(REALM2_REGIONS[b].id);
        (this.landsList[b].neighbours as RegionId[]).push(REALM2_REGIONS[a].id);
      }
    }
    for (const l of this.landsList) (l.neighbours as RegionId[]).sort();
  }

  // ---------------------------------------------------------------------------------------------- 3. hubs, crossings

  private placeHubs(): void {
    const land = this.geo.grid.land;
    for (const def of REALM2_HUBS) {
      // its sketch cell and land
      let mx = -1;
      let my = -1;
      for (let y = 0; y < SK && mx < 0; y++) {
        const x = REALM2_SKETCH[y].indexOf(def.mark);
        if (x >= 0) (mx = x), (my = y);
      }
      const r = SKETCH_REG[my * SK + mx];
      const [tx, ty] = this.sketchToWorld(mx + 0.5, my + 0.5);
      const t = this.table((k) => (this.flat[k] && this.landNode[k] === r ? 1 : 0));
      const byWater = def.services.includes('ferry') || def.services.includes('jetty') || def.id === 'lampwrights_landing';
      let best = -1;
      let bs = -Infinity;
      let bg = 0;
      for (let k = 0; k < GNN; k++) {
        if (this.landNode[k] !== r || !this.flat[k] || land[k] <= 0) continue;
        const g = this.stampShare(t, k, def.size);
        const dx = (nx(k) * G - tx) / 400;
        const dy = (ny(k) * G - ty) / 400;
        let s = 3 * g - (dx * dx + dy * dy);
        if (def.start) s += 3 * g;
        // §2.1: the road from the capital to Hollin Cross runs over the Brindle Bridge (~2.5 min); both stand near it
        const anchor = HUB_ANCHOR[def.id];
        if (anchor) {
          const cr = this.crossingsList.find((c) => c.id === anchor[0])!;
          const ax = nx(k) * G - cr.x;
          const ay = ny(k) * G - cr.y;
          const over = Math.sqrt(ax * ax + ay * ay) - anchor[1];
          if (over > 0) s -= (over / 150) * (over / 150);
        }
        if (def.id === 'gullwick' && this.geo.grid.coast[k] > 96) s -= 4;
        if (byWater && def.id !== 'gullwick') s -= this.nearWater(k) ? 0 : 1;
        if (s > bs) (bs = s), (best = k), (bg = g);
      }
      if (best < 0) best = this.nodeAt(tx, ty);
      this.hubsList.push({
        id: def.id,
        name: def.name,
        land: REALM2_REGIONS[r].id,
        x: nx(best) * G,
        y: ny(best) * G,
        start: !!def.start,
        size: def.size,
        gentle: bg,
      });
    }
  }

  /** A river or lake node within 6 nodes (48 tiles). */
  private nearWater(k: number): boolean {
    const i = nx(k);
    const j = ny(k);
    for (let dj = -6; dj <= 6; dj++)
      for (let di = -6; di <= 6; di++) {
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= GN || jj >= GN) continue;
        if (this.water[jj * GN + ii]) return true;
      }
    return false;
  }

  private placeCrossings(): void {
    const land = this.geo.grid.land;
    const placed: CrossingSite[] = [];
    for (const def of REALM2_CROSSINGS) {
      const joins = crossingJoins(def.id);
      const feature = crossingFeature(def.id);
      const js = joins.map((j) => REGION_INDEX.get(j)!);
      const [tx, ty] = def.to
        ? this.sketchToWorld((def.at[0] + def.to[0]) / 2 + 0.5, (def.at[1] + def.to[1]) / 2 + 0.5)
        : this.sketchToWorld(def.at[0] + 0.5, def.at[1] + 0.5);
      const acc = ACCEPT[feature];
      let best = -1;
      let bestV = -1;
      let bs = Infinity;
      let bf = F_NONE;
      let bm = 0;
      for (let k = 0; k < GNN; k++) {
        const a = this.landNode[k];
        if (a < 0 || land[k] <= 0 || !js.includes(a)) continue;
        const i = nx(k);
        for (const e of [0, 2]) {
          if (e === 0 && i === GN - 1) continue;
          const v = k + NB4[e];
          if (v >= GNN || land[v] <= 0) continue;
          const b = this.landNode[v];
          if (b === a || !js.includes(b)) continue;
          // the first two joins must be the pair (a three-way crossing takes either of its pairs with the first)
          if (js.length > 2 && a !== js[0] && b !== js[0]) continue;
          const f = this.stepFeature(k, v);
          const dx = ((nx(k) + nx(v)) * 4 - tx) / 300;
          const dy = ((ny(k) + ny(v)) * 4 - ty) / 300;
          let s = dx * dx + dy * dy;
          let m = 0;
          if (feature === 'none') {
            if (f !== F_NONE) s += 3;
            s += 60 * Math.abs(this.el[k] - this.el[v]) + (this.flat[k] ? 0 : 0.3) + (this.flat[v] ? 0 : 0.3);
          } else {
            if (!(acc & (1 << f))) continue;
            if (f === F_RIVER) {
              // bridges where the river narrows (small flow), fords where it runs shallow; the ferry takes a wide reach
              const w = this.water[k] ? k : v;
              const flow = this.geo.grid.flow[w];
              m = Math.sqrt(flow);
              if (def.kind === 'ferry') s -= Math.min(1, m / 60) * 0.5;
              else s += Math.min(1, m / 60) * 0.5;
              if (this.water[w] === 2 && def.kind !== 'ferry') s += 0.6; // a lake is no place for a bridge
            } else {
              // passes and stairs where the crest dips
              m = Math.max(this.el[k], this.el[v]);
              s += 2.5 * m;
            }
          }
          for (const p of placed) {
            const ddx = (p.x - (nx(k) + nx(v)) * 4) / 160;
            const ddy = (p.y - (ny(k) + ny(v)) * 4) / 160;
            const q = ddx * ddx + ddy * ddy;
            if (q < 1) s += 2 * (1 - q);
          }
          if (s < bs) (bs = s), (best = k), (bestV = v), (bf = f), (bm = m);
        }
      }
      let x = tx;
      let y = ty;
      if (best >= 0) {
        x = (nx(best) + nx(bestV)) * 4;
        y = (ny(best) + ny(bestV)) * 4;
        if (bf === F_RIVER) {
          const w = this.water[best] ? best : bestV;
          x = nx(w) * G;
          y = ny(w) * G;
        } else if (bf === F_CREST || bf === F_STEEP) {
          const hi = this.el[best] >= this.el[bestV] ? best : bestV;
          x = nx(hi) * G;
          y = ny(hi) * G;
        }
      }
      const site: CrossingSite = {
        id: def.id,
        name: def.name,
        kind: def.kind,
        joins,
        feature,
        found: best >= 0 ? FEATURES[bf] : 'none',
        x,
        y,
        measure: bm,
      };
      if (best < 0) site.found = 'none';
      placed.push(site);
      this.crossingsList.push(site);
    }
  }

  // ---------------------------------------------------------------------------------------------- 4. districts, pockets

  private placeDistricts(): void {
    const dist = new Float64Array(GNN);
    const lab = new Int16Array(GNN);
    let nextId = 0;
    for (let r = 0; r < LN; r++) {
      const def = REALM2_REGIONS[r];
      const k = def.districts.length;
      const inLand = (q: number) => this.landNode[q] === r;
      // the entry: its start hub, or the crossing or land road it is entered by
      const hub = this.hubsList.find((h) => h.id === def.entry);
      const cr = this.crossingsList.find((c) => c.id === def.entry);
      let ex = this.landsList[r].x;
      let ey = this.landsList[r].y;
      if (hub) (ex = hub.x), (ey = hub.y);
      else if (cr) (ex = cr.x), (ey = cr.y);
      let entry = -1;
      let bd = Infinity;
      for (let q = 0; q < GNN; q++) {
        if (!inLand(q) || !this.mainland[q]) continue;
        const dx = nx(q) * G - ex;
        const dy = ny(q) * G - ey;
        const d2 = dx * dx + dy * dy + (this.water[q] ? 2000 : 0);
        if (d2 < bd) (bd = d2), (entry = q);
      }
      if (entry < 0) continue;
      // cost-farthest seeds from the entry, relaxed twice (the entry's seed stays put)
      const seeds = [entry];
      this.grow(seeds, lab, dist, inLand);
      while (seeds.length < k) {
        let far = -1;
        let fk = -1;
        for (let q = 0; q < GNN; q++) if (inLand(q) && dist[q] < Infinity && dist[q] > far) (far = dist[q]), (fk = q);
        if (fk < 0) break;
        seeds.push(fk);
        this.grow(seeds, lab, dist, inLand);
      }
      for (let it = 0; it < 3; it++) {
        const sx = new Float64Array(seeds.length);
        const sy = new Float64Array(seeds.length);
        const sn = new Float64Array(seeds.length);
        for (let q = 0; q < GNN; q++) {
          if (!inLand(q) || lab[q] < 0) continue;
          sx[lab[q]] += nx(q);
          sy[lab[q]] += ny(q);
          sn[lab[q]]++;
        }
        const best = new Float64Array(seeds.length).fill(Infinity);
        const nextSeeds = seeds.slice();
        for (let q = 0; q < GNN; q++) {
          const c = lab[q];
          if (!inLand(q) || c <= 0) continue;
          const dx = nx(q) - sx[c] / sn[c];
          const dy = ny(q) - sy[c] / sn[c];
          const d2 = dx * dx + dy * dy + (this.water[q] ? 50 : 0);
          if (d2 < best[c]) (best[c] = d2), (nextSeeds[c] = q);
        }
        for (let i = 0; i < seeds.length; i++) seeds[i] = nextSeeds[i];
        this.grow(seeds, lab, dist, inLand);
      }
      // road order: by cost from the entry to each district's seed
      const fromEntry = new Float64Array(GNN);
      const tmp = new Int16Array(GNN);
      this.grow([entry], tmp, fromEntry, inLand);
      const order = seeds.map((s, i) => i).sort((a, b) => fromEntry[seeds[a]] - fromEntry[seeds[b]] || a - b);
      const rank = new Int16Array(seeds.length);
      order.forEach((i, o) => (rank[i] = o));
      const area = new Float64Array(seeds.length);
      const sx = new Float64Array(seeds.length);
      const sy = new Float64Array(seeds.length);
      for (let q = 0; q < GNN; q++) {
        if (!inLand(q) || lab[q] < 0) continue;
        this.districtNode[q] = nextId + rank[lab[q]];
        area[rank[lab[q]]] += G * G;
        sx[rank[lab[q]]] += nx(q) * G;
        sy[rank[lab[q]]] += ny(q) * G;
      }
      for (let o = 0; o < seeds.length; o++)
        this.districtsList.push({
          index: nextId + o,
          id: `${def.id}${o + 1}`,
          land: def.id,
          order: o,
          band: def.districts[o],
          x: area[o] ? (sx[o] * G * G) / area[o] : 0,
          y: area[o] ? (sy[o] * G * G) / area[o] : 0,
          area: area[o],
        });
      nextId += seeds.length;
    }
    // islets and any node the growth missed: the nearest district (over the sea too, so lookups near the coast work)
    const land = this.geo.grid.land;
    this.fillOver(this.districtNode, (q) => land[q] > 0);
    const all = this.districtNode;
    const q: number[] = [];
    for (let k = 0; k < GNN; k++) if (all[k] >= 0) q.push(k);
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      const i = nx(u);
      for (let e = 0; e < 4; e++) {
        if ((e === 0 && i === GN - 1) || (e === 1 && i === 0)) continue;
        const v = u + NB4[e];
        if (v < 0 || v >= GNN || all[v] >= 0) continue;
        all[v] = all[u];
        q.push(v);
      }
    }
    // the land per node follows its district (islets included)
    for (let k = 0; k < GNN; k++) if (land[k] > 0) this.landNode[k] = REGION_INDEX.get(this.districtsList[all[k]].land)!;
  }

  private placePockets(): void {
    const land = this.geo.grid.land;
    const coast = this.geo.grid.coast;
    const capital = this.hubsList.find((h) => h.id === 'brindlehollow')!;
    for (const def of REALM2_POCKETS) {
      let mx = -1;
      let my = -1;
      for (let y = 0; y < SK && mx < 0; y++) {
        const x = REALM2_SKETCH[y].indexOf(def.mark);
        if (x >= 0) (mx = x), (my = y);
      }
      const r = SKETCH_REG[my * SK + mx];
      let [tx, ty] = this.sketchToWorld(mx + 0.5, my + 0.5);
      if (def.id === 'hollow_stair') [tx, ty] = [capital.x + 200, capital.y + 120];
      let best = -1;
      let bs = Infinity;
      for (let k = 0; k < GNN; k++) {
        if (this.landNode[k] !== r || land[k] <= 0 || this.water[k] || !this.mainland[k]) continue;
        const dx = (nx(k) * G - tx) / 250;
        const dy = (ny(k) * G - ty) / 250;
        let s = dx * dx + dy * dy;
        const b = ALL_BIOMES[this.bio[k]];
        // by its nature: caves and sea stairs at the waterline, the barrow in the wet, the quarry on rock, the hollow low and warm
        if (def.id === 'gull_caves' || def.id === 'sunken_steps') s += coast[k] < 40 ? 0 : 2;
        else if (def.id === 'drowned_barrow') s += b === 'marsh' ? 0 : this.nearWater(k) ? 0.5 : 2;
        else if (def.id === 'old_quarry') s += 3 * (1 - this.highR[k]);
        else if (def.id === 'stillwater_hollow') s += 2 * this.highR[k] + 2 * (1 - this.geo.grid.heat[k]);
        // never on another land's border: the disc fits in its land
        const rr = Math.ceil(def.radius / G);
        const i = nx(k);
        const j = ny(k);
        let out = 0;
        for (let dj = -rr; dj <= rr; dj += rr)
          for (let di = -rr; di <= rr; di += rr) {
            const ii = Math.max(0, Math.min(GN - 1, i + di));
            const jj = Math.max(0, Math.min(GN - 1, j + dj));
            const o = this.landNode[jj * GN + ii];
            if (o >= 0 && o !== r) out++;
          }
        s += out;
        if (s < bs) (bs = s), (best = k);
      }
      if (best < 0) best = this.nodeAt(tx, ty);
      this.pocketsList.push({ id: def.id, name: def.name, land: REALM2_REGIONS[r].id, x: nx(best) * G, y: ny(best) * G, radius: def.radius, band: def.band });
    }
  }

  /** Hard checks on the sites, added to the report: gentle starts, crossings found on their feature. */
  private checkSites(): void {
    const fails = this.report.fails;
    for (const h of this.hubsList) if (h.start && h.gentle < 0.85) fails.push(`start ${h.id} on rough ground (${h.gentle.toFixed(2)} gentle)`);
    for (const c of this.crossingsList) {
      if (c.feature === 'none') {
        if (this.geo.grid.land[this.nodeAt(c.x, c.y)] <= 0) fails.push(`land road ${c.id} not on land`);
        continue;
      }
      if (!(ACCEPT[c.feature] & (1 << FEATURES.indexOf(c.found)))) fails.push(`crossing ${c.id} found no ${c.feature} between ${c.joins.join('/')}`);
    }
  }

  // ---------------------------------------------------------------------------------------------- lookups

  cells(): readonly LandCell[] {
    return this.cellsList;
  }
  lands(): readonly LandSite[] {
    return this.landsList;
  }
  hubs(): readonly HubSite[] {
    return this.hubsList;
  }
  crossings(): readonly CrossingSite[] {
    return this.crossingsList;
  }
  districts(): readonly DistrictSite[] {
    return this.districtsList;
  }
  pockets(): readonly PocketSite[] {
    return this.pocketsList;
  }
  /** Borders between lands, by feature (grid steps of 8 tiles). */
  pairs(): readonly PairBorder[] {
    return this.pairsList;
  }
  /**
   * §2.1 estimates in minutes of walking (4.4 tiles/s): legs through the crossings a road takes, straight, x 1.2 for
   * the winding. Brindlehollow - Brindle Bridge - Hollin Cross (~2.5), on over the Cinder Road to Scorchwell (~6).
   */
  travelMinutes(): { capitalToHollin: number; capitalToScorchwell: number } {
    const at = (id: string): [number, number] => {
      const h = this.hubsList.find((q) => q.id === id) ?? this.crossingsList.find((q) => q.id === id)!;
      return [h.x, h.y];
    };
    const leg = (ids: string[]) => {
      let d = 0;
      for (let i = 1; i < ids.length; i++) {
        const [ax, ay] = at(ids[i - 1]);
        const [bx, by] = at(ids[i]);
        d += Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      }
      return (d * 1.2) / 4.4 / 60;
    };
    const ae = leg(['brindlehollow', 'brindle_bridge', 'hollin_cross']);
    return { capitalToHollin: ae, capitalToScorchwell: ae + leg(['hollin_cross', 'cinder_road', 'scorchwell']) };
  }

  /** The cell assignment the search settled on (cell index -> land index). */
  assignment(): Int8Array {
    return this.assign.slice();
  }

  /**
   * The district of a tile (index into `districts()`), -1 at sea. Between grid nodes of different districts each
   * district's corners weigh in bilinearly (so a border cuts smoothly across a grid square instead of stepping round
   * it), minus what it costs the tile to reach that corner over the ground (a river or lake crossed on the way, height
   * climbed above both ends: a crest), plus a little noise so featureless borders wander. Pure per tile.
   */
  districtAt(x: number, y: number): number {
    if (!this.geo.isLand(x, y)) return -1;
    // away from rivers, lakes and crests the lookup point wanders (up to WANDER tiles, a slow noise), so a border
    // that runs along a grid line over open ground swings across it instead of following it
    {
      const fx = x / G;
      const fy = y / G;
      const i0 = Math.max(0, Math.min(GN - 2, Math.floor(fx)));
      const j0 = Math.max(0, Math.min(GN - 2, Math.floor(fy)));
      const k = j0 * GN + i0;
      const w = this.wander;
      const tx = fx - i0;
      const ty = fy - j0;
      const a = w[k] + (w[k + 1] - w[k]) * tx;
      const b = w[k + GN] + (w[k + GN + 1] - w[k + GN]) * tx;
      const A = (a + (b - a) * ty) * WANDER;
      if (A > 0) {
        const s = this.seed + 31337;
        const qx = x + A * (jitter(x / 3.2, y / 3.2, s) + 0.4 * jitter(x / 1.1, y / 1.1, s + 2));
        const qy = y + A * (jitter(x / 3.2, y / 3.2, s + 1) + 0.4 * jitter(x / 1.1, y / 1.1, s + 3));
        if (this.geo.isLand(qx, qy)) {
          x = qx;
          y = qy;
        }
      }
    }
    const fx = x / G;
    const fy = y / G;
    const i0 = Math.max(0, Math.min(GN - 2, Math.floor(fx)));
    const j0 = Math.max(0, Math.min(GN - 2, Math.floor(fy)));
    const k = j0 * GN + i0;
    const dn = this.districtNode;
    const a = dn[k];
    if (a === dn[k + 1] && a === dn[k + GN] && a === dn[k + GN + 1]) return a;
    const wx = fx - i0;
    const wy = fy - j0;
    const corners = [k, k + 1, k + GN, k + GN + 1];
    const weights = [(1 - wx) * (1 - wy), wx * (1 - wy), (1 - wx) * wy, wx * wy];
    const here = this.geo.elevationAt(x, y);
    const wetHere = this.geo.riverAt(x, y) >= 0 || this.geo.lakeAt(x, y) >= 0;
    const labels: number[] = [];
    const vals: number[] = [];
    for (let c = 0; c < 4; c++) {
      const q = corners[c];
      const qx = nx(q) * G;
      const qy = ny(q) * G;
      const dx = qx - x;
      const dy = qy - y;
      // the way to the corner: water entered, and height climbed above both ends
      let top = here;
      let wet = false;
      for (let st = 1; st <= 3; st++) {
        const px = x + (dx * st) / 4;
        const py = y + (dy * st) / 4;
        const e = this.geo.elevationAt(px, py);
        if (e > top) top = e;
        if (!wetHere && !wet && (this.geo.riverAt(px, py) >= 0 || this.geo.lakeAt(px, py) >= 0)) wet = true;
      }
      const qe = this.el[q];
      const end = qe > here ? qe : here;
      let v = weights[c];
      if (top > end) v -= 30 * (top - end);
      if (wet) v -= 3;
      const L = dn[q];
      const at = labels.indexOf(L);
      if (at < 0) {
        labels.push(L);
        vals.push(v);
      } else vals[at] += v > 0 ? v : 0;
    }
    let best = -1;
    let bv = -Infinity;
    for (let i = 0; i < labels.length; i++) {
      const v = vals[i] + BORDER_WANDER * (jitter(x, y, labels[i] * 7919 + this.seed) + 0.45 * jitter(x * 3, y * 3, labels[i] * 104729 + this.seed));
      if (v > bv || (v === bv && labels[i] < best)) (bv = v), (best = labels[i]);
    }
    return best;
  }

  /** The ground's look on a tile: the geography's biome as its land wears it (see LandBiome). */
  biomeAt(x: number, y: number): LandBiome {
    const b = this.geo.biomeAt(x, y);
    if (b === 'sea' || b === 'lake' || b === 'river') return b;
    return this.landBiome(this.landAt(x, y), b, x, y);
  }

  /**
   * A geography biome `b` on a tile of land `r` (index into REALM2_REGIONS) as that land wears it. Pure per tile: two
   * slow noises (about 40 and 14 tiles) mix each land's kinds into patches, and a few cheap fields (heat, height, the
   * coast, moisture) place them.
   */
  landBiome(r: number, b: GeoBiome, x: number, y: number): LandBiome {
    if (r < 0 || b === 'sea' || b === 'lake' || b === 'river') return b;
    const n1 = jitter(x / 3, y / 3, this.seed + 4001) + 0.5 * jitter(x, y, this.seed + 4002);
    const g = this.geo;
    switch (REALM2_REGIONS[r].id) {
      case 'A': // meadows and old woods
        if (b === 'steppe' || b === 'scrub') return 'meadow';
        if (b === 'tundra' || b === 'moor') return 'heath';
        return b;
      case 'B': // low wet fen, the delta: open reeds, marsh in the wettest, meadow islands
        if (b === 'rock' || b === 'snow' || b === 'beach') return b;
        if (b === 'marsh' || g.moistureAt(x, y) > 0.62) return n1 > 0.45 ? 'reeds' : 'marsh';
        if (b === 'forest' || b === 'pinewood') return n1 > 0.2 ? 'woods' : 'reeds';
        return n1 > -0.25 ? 'reeds' : b === 'woods' ? 'woods' : 'meadow';
      case 'C': // heath and sea cliffs
        if (b === 'beach' || b === 'snow') return b;
        if (g.coastDistanceAt(x, y) < 40 && g.slopeAt(x, y) > 0.004) return 'rock';
        if (b === 'meadow' || b === 'steppe' || b === 'scrub' || b === 'moor' || b === 'tundra') return n1 > 0.55 ? 'meadow' : 'heath';
        if (b === 'forest' || b === 'pinewood') return n1 > 0 ? 'woods' : 'heath';
        return b;
      case 'D': // fen: black bog, pools of marsh, island oaks
        if (b === 'rock' || b === 'snow' || b === 'beach') return b;
        if (b === 'forest' || b === 'woods' || b === 'pinewood') return n1 > -0.3 ? 'woods' : 'bog';
        return n1 > 0.35 ? 'marsh' : n1 > -0.55 ? 'bog' : 'woods';
      case 'E': // deep tangled forest
        if (b === 'rock' || b === 'snow' || b === 'beach' || b === 'marsh') return b;
        if (b === 'forest' || b === 'pinewood') return n1 > -0.1 ? 'thicket' : 'forest';
        return n1 > 0.5 ? 'meadow' : n1 > -0.2 ? 'forest' : 'thicket';
      case 'F': // coast and salt flats
        if (b === 'rock' || b === 'snow') return b;
        if (b === 'beach') return 'dunes';
        if (g.coastDistanceAt(x, y) < 140 + 90 * n1 && g.elevationAt(x, y) < 0.06) return 'saltflat';
        if (b === 'forest' || b === 'pinewood' || b === 'woods') return n1 > 0.1 ? 'woods' : 'scrub';
        return n1 > 0.3 ? 'dunes' : 'scrub';
      case 'G': // smouldering ash hills: cinders where the heat runs high
        if (b === 'snow' || b === 'beach') return b;
        if (b === 'rock') return n1 > 0.2 ? 'cinder' : 'rock';
        if (g.heatAt(x, y) + 0.4 * n1 > 0.86) return 'cinder';
        if ((b === 'forest' || b === 'woods' || b === 'pinewood') && n1 > 0.25) return 'scrub';
        return 'ash';
      case 'H': // one long ridge valley: bare ridges, ash and snow
        if (b === 'snow' || b === 'rock' || b === 'beach') return b;
        if (b === 'tundra' || b === 'pinewood' || g.temperatureAt(x, y) < 0.3) return n1 > 0.25 ? 'frost' : n1 > -0.2 ? 'rock' : 'ash';
        // bare ridges, kiln-scorched ground between
        return n1 > 0.55 ? 'cinder' : n1 > -0.05 ? 'rock' : 'ash';
      case 'I': // upland moor, light snow
        if (b === 'snow' || b === 'rock' || b === 'beach' || b === 'marsh') return b;
        if (b === 'forest' || b === 'woods') return n1 > -0.2 ? 'pinewood' : 'moor';
        if (b === 'tundra') return n1 > 0.2 ? 'frost' : 'moor';
        return n1 > 0.5 ? 'heath' : n1 > -0.6 ? 'moor' : 'frost';
      case 'J': // deep snow
        if (b === 'rock' || b === 'beach') return b;
        if (b === 'snow') return 'snow';
        if (b === 'forest' || b === 'woods' || b === 'pinewood') return n1 > 0.3 ? 'frost' : 'pinewood';
        return n1 > -0.45 ? 'frost' : n1 > -0.7 ? 'snow' : 'tundra';
      case 'K': // slag fields
        if (b === 'snow' || b === 'beach') return b;
        if (b === 'rock') return 'rock';
        return n1 > -0.1 ? 'slag' : n1 > -0.6 ? 'ash' : 'rock';
      case 'L': // snow and ash over ruins
        if (b === 'snow' || b === 'rock' || b === 'beach') return b;
        return n1 > 0.05 ? 'frost' : n1 > -0.45 ? 'ash' : 'tundra';
      default: // the Hushlands: terrain only until opened
        return b;
    }
  }

  /** The land of a tile (index into REALM2_REGIONS), -1 at sea. */
  landAt(x: number, y: number): number {
    const d = this.districtAt(x, y);
    return d < 0 ? -1 : REGION_INDEX.get(this.districtsList[d].land)!;
  }
}

/** -1..1 value noise on a 14-tile lattice keyed by s (cheap, for border detail). */
function jitter(x: number, y: number, s: number): number {
  const fx = x / 14;
  const fy = y / 14;
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const tx = fx - i;
  const ty = fy - j;
  const h = (a: number, b: number) => ((geoMix(geoMix(a * 374761393 + s, b * 668265263), 1442695041) >>> 0) / 4294967296) * 2 - 1;
  const ux = tx * tx * (3 - 2 * tx);
  const uy = ty * ty * (3 - 2 * ty);
  const a = h(i, j) + (h(i + 1, j) - h(i, j)) * ux;
  const b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * ux;
  return a + (b - a) * uy;
}
