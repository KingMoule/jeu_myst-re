// Realm 2.0 R1.8 (docs/design/map2.md §6 "World map", §7): what the big world's map shows, DOM-free so it is tested
// headless. The base is drawn from the plan alone (never a chunk): a coarse field (one sample every FIELD_STEP tiles:
// land or water, region, district, look, height) built a slice at a time, the region labels' anchors, the zoom stops,
// the hub cards' words, the Beacon Line's links, the unwoven lands' works and the danger of a band against a level.
// The canvas and the DOM are realmmap.ts's. Loaded with the realm (lazy): the solo bundle never carries it.
import { toEnd } from '../core/util';
import { MAT } from '../data/items';
import { REALM2_CROSSINGS, REALM2_WORKS, type RegionId } from '../data/realm2';
import type { BeaconInfo, HubInfo, RealmPlan, RegionInfo } from '../game/realm/plan';
import type { Band } from '../game/worldlike';
import { dangerOf, LOOK_NAMES } from '../render/realmlooks';

/** Samples on the field's side, and tiles between two samples (2048 / 256). */
export const FIELD_N = 256;
export const FIELD_STEP = 8;

/** Water at a field sample. */
export const W_LAND = 0;
export const W_SEA = 1;
export const W_LAKE = 2;
export const W_RIVER = 3;

/** The plan's base, sampled: what the parchment and the fallback colours are drawn from. */
export interface MapField {
  n: number;
  step: number;
  /** Region index, -1 for the sea. */
  region: Int8Array;
  district: Int16Array;
  water: Uint8Array;
  /** realmlooks LOOK_NAMES index (255: none). */
  look: Uint8Array;
  /** Elevation (the plan's units, about -1..1). */
  elev: Float32Array;
}

/** The plan as the map reads it (RealmPlan; a stub in tests). */
export type MapPlan = Pick<RealmPlan, 'regionAt' | 'districtAt' | 'waterAt' | 'biomeAt' | 'elevationAt'>;

/**
 * The field, a row at a time: yields the share done after each row, returns the field. The map's owner runs it in
 * slices of a few milliseconds (about 0.2 s of work for the whole realm), so opening the map never stalls a frame.
 */
export function* buildField(plan: MapPlan, n = FIELD_N): Generator<number, MapField> {
  const step = (FIELD_N * FIELD_STEP) / n;
  const f: MapField = { n, step, region: new Int8Array(n * n), district: new Int16Array(n * n), water: new Uint8Array(n * n), look: new Uint8Array(n * n), elev: new Float32Array(n * n) };
  const lookIx = new Map<string, number>(LOOK_NAMES.map((l, i) => [l, i]));
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const x = i * step + step / 2;
      const y = j * step + step / 2;
      const w = plan.waterAt(x, y);
      f.water[k] = w === 'sea' ? W_SEA : w === 'lake' ? W_LAKE : w === 'river' ? W_RIVER : W_LAND;
      f.region[k] = w === 'sea' ? -1 : plan.regionAt(x, y);
      f.district[k] = f.region[k] < 0 ? -1 : plan.districtAt(x, y);
      f.look[k] = lookIx.get(plan.biomeAt(x, y)) ?? 255;
      f.elev[k] = plan.elevationAt(x, y);
    }
    yield (j + 1) / n;
  }
  return f;
}

/** Run a field build to the end (tests, and a page without frames to spare). */
export function fieldNow(plan: MapPlan, n = FIELD_N): MapField {
  const it = buildField(plan, n);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/**
 * Where to write each region's name: the sample deepest inside it (a two-pass chamfer distance to its border or the
 * sea), and clear of the points in `avoid` (the hubs), so a name sits in the land's heart. Index by region; null if none.
 */
export function regionAnchors(f: MapField, regions: number, avoid: readonly { x: number; y: number }[] = []): ({ x: number; y: number; depth: number } | null)[] {
  const n = f.n;
  const d = new Float32Array(n * n);
  const INF = 1e9;
  for (let k = 0; k < n * n; k++) {
    const i = k % n;
    const j = (k / n) | 0;
    const r = f.region[k];
    const edge = r < 0 || i === 0 || j === 0 || i === n - 1 || j === n - 1 || f.region[k - 1] !== r || f.region[k + 1] !== r || f.region[k - n] !== r || f.region[k + n] !== r;
    d[k] = r < 0 ? 0 : edge ? 1 : INF;
  }
  const S = Math.SQRT2;
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      d[k] = Math.min(d[k], d[k - 1] + 1, d[k - n] + 1, d[k - n - 1] + S, d[k - n + 1] + S);
    }
  for (let j = n - 2; j > 0; j--)
    for (let i = n - 2; i > 0; i--) {
      const k = j * n + i;
      d[k] = Math.min(d[k], d[k + 1] + 1, d[k + n] + 1, d[k + n + 1] + S, d[k + n - 1] + S);
    }
  const out: ({ x: number; y: number; depth: number } | null)[] = Array.from({ length: regions }, () => null);
  for (let k = 0; k < n * n; k++) {
    const r = f.region[k];
    if (r < 0 || r >= regions) continue;
    const cur = out[r];
    const x = ((k % n) + 0.5) * f.step;
    const y = (((k / n) | 0) + 0.5) * f.step;
    // deep inside, and clear of the hubs (their own names sit there)
    let near = Infinity;
    for (const a of avoid) near = Math.min(near, Math.hypot(a.x - x, a.y - y) / f.step);
    const score = Math.min(d[k], near * 0.7);
    if (!cur || score > cur.depth) out[r] = { x, y, depth: score };
  }
  return out;
}

/**
 * The lines between labels of the field (marching squares over its samples, tile coordinates): each 2 x 2 cell joins
 * the middles of its sides where the labels differ (two: a segment; three or four: each to the cell's middle), so a
 * border runs smooth at 45 degrees instead of in steps. `skipNeg`: no line along a label below 0 (the sea's edge is
 * the coast's line, drawn once). Returns x0, y0, x1, y1 per segment.
 */
export const borderSegments = (f: MapField, labelOf: (k: number) => number, skipNeg = false): Float32Array => toEnd(borderSteps(f, labelOf, skipNeg));
/** The same, some rows at a time. */
export function* borderSteps(f: MapField, labelOf: (k: number) => number, skipNeg = false): Generator<void, Float32Array> {
  const n = f.n;
  const s = f.step;
  const out: number[] = [];
  const lab = new Int32Array(n * n);
  for (let k = 0; k < n * n; k++) lab[k] = labelOf(k);
  const mids: number[] = [];
  for (let j = 0; j < n - 1; j++) {
    if (j % 32 === 0) yield;
    for (let i = 0; i < n - 1; i++) {
      const a = lab[j * n + i];
      const b = lab[j * n + i + 1];
      const c = lab[(j + 1) * n + i + 1];
      const d = lab[(j + 1) * n + i];
      if (a === b && b === c && c === d) continue;
      const x0 = (i + 0.5) * s;
      const y0 = (j + 0.5) * s;
      mids.length = 0;
      const edge = (p: number, q: number, mx: number, my: number) => {
        if (p === q || (skipNeg && (p < 0 || q < 0))) return;
        mids.push(mx, my);
      };
      edge(a, b, x0 + s / 2, y0);
      edge(b, c, x0 + s, y0 + s / 2);
      edge(d, c, x0 + s / 2, y0 + s);
      edge(a, d, x0, y0 + s / 2);
      if (mids.length === 4) out.push(mids[0], mids[1], mids[2], mids[3]);
      else if (mids.length > 4) for (let m = 0; m < mids.length; m += 2) out.push(mids[m], mids[m + 1], x0 + s / 2, y0 + s / 2);
    }
  }
  return Float32Array.from(out);
}

// ------------------------------------------------------------------ zoom

/** The three zooms (map2 §6): the whole realm, a land, the ground round you; the tiles each shows across its short side. */
export const ZOOM_SPANS = [0, 560, 170] as const;
export const ZOOM_NAMES = ['Realm', 'Land', 'Local'] as const;

/** Screen pixels a tile at each stop, for a view `minSide` pixels across its short side (stop 0 fits the realm). */
export function zoomScales(minSide: number, size = FIELD_N * FIELD_STEP): [number, number, number] {
  const fit = minSide / size;
  return [fit, Math.max(fit * 1.5, minSide / ZOOM_SPANS[1]), Math.max(fit * 3, minSide / ZOOM_SPANS[2])];
}

/** The detail drawn at a scale: 0 realm, 1 land, 2 local (switching a little before each stop). */
export function detailAt(scale: number, stops: readonly number[]): 0 | 1 | 2 {
  if (scale >= stops[2] * 0.6) return 2;
  if (scale >= stops[1] * 0.6) return 1;
  return 0;
}

/** The stop nearest a scale (in log terms), and the next one in or out. */
export function nearestStop(scale: number, stops: readonly number[]): number {
  let best = 0;
  for (let i = 1; i < stops.length; i++) if (Math.abs(Math.log(scale / stops[i])) < Math.abs(Math.log(scale / stops[best]))) best = i;
  return best;
}

// ------------------------------------------------------------------ words

export const bandText = (b: Band): string => (b[0] === b[1] ? `Lv ${b[0]}` : `Lv ${b[0]}-${b[1]}`);

/** Danger of a band for a level (map2 §7), with its word and colour: calm, fair, hard. */
export const DANGER = [
  { word: 'Calm', color: '#7fc46a', ink: '#3f7d3a' },
  { word: 'Fair', color: '#f0b440', ink: '#c88418' },
  { word: 'Hard', color: '#ff6a50', ink: '#c23a26' },
] as const;
export const dangerFor = (band: Band, level: number): 0 | 1 | 2 => dangerOf(band, level);

const SERVICE_NAMES: Record<string, string> = {
  alembic: 'Alembic',
  bank: 'Vault',
  board: 'Contract board',
  croft: 'Croft',
  factor: 'Factor',
  ferry: 'Ferry',
  field: 'Tilled field',
  forge: 'Forge',
  guild_hall: 'Guild hall',
  hearth: 'Hearth',
  jetty: 'Jetty',
  kiln: 'Kiln',
  lodge: 'Trophy lodge',
  market: 'Market',
  mason_yard: "Mason's yard",
  quartermaster: 'Quartermaster',
  tannery: 'Tannery',
  vendor: 'General goods',
  runestone: 'Runestone circle',
  ledger: 'Realm ledger',
  watchfire: 'Watchfire',
  well: 'Well',
  workbench: 'Workbench',
};
export const serviceName = (id: string): string => SERVICE_NAMES[id] ?? id.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const KIND_NAMES: Record<HubInfo['kind'], string> = { capital: 'Capital', village: 'Village', outpost: 'Outpost', fort: 'Fort' };

const itemName = (id: string): string => MAT[id]?.name ?? id.replace(/_/g, ' ');
const prettyId = (id: string): string => 'the ' + id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** What a hub card says (map2 §6 "Hub cards"): the hub, its band and danger, the road from you, services, needs. */
export interface HubCard {
  id: string;
  name: string;
  /** "Capital of Brindle Vale", "Village in Mirefen". */
  kind: string;
  land: string;
  band: string;
  danger: 0 | 1 | 2;
  woven: boolean;
  /** "Start hub" for the start picker's hubs. */
  start: boolean;
  services: string[];
  /** One line per resident who wants something. */
  needs: string[];
  /** Road from the player (null: no open road, or you are there). */
  road: { tiles: number; minutes: number } | null;
  here: boolean;
}

export function hubCard(plan: Pick<RealmPlan, 'regions' | 'districts'>, h: HubInfo, level: number, road: { tiles: number; minutes: number } | null, here: boolean, noEscorts = false): HubCard {
  const region = plan.regions()[h.region];
  const land = region?.name ?? 'the March';
  const needs: string[] = [];
  for (const r of h.residents) {
    if (r.need) needs.push(`${r.name}, ${r.trade}, asks for ${itemName(r.need)}`);
    else if (r.escort && !noEscorts) {
      const d = plan.districts().find((x) => x.id === r.escort);
      const where = d ? `${plan.regions()[d.region]?.name ?? 'the wilds'} (${bandText(d.band)})` : prettyId(r.escort);
      needs.push(`${r.name}, ${r.trade}, seeks an escort to ${where}`);
    }
  }
  return {
    id: h.id,
    name: h.name,
    kind: `${KIND_NAMES[h.kind]} ${h.kind === 'capital' ? 'of' : 'in'} ${land}`,
    land,
    band: bandText(h.band),
    danger: dangerFor(h.band, level),
    woven: h.woven,
    start: h.start,
    services: h.stations.map(serviceName),
    needs,
    road: here ? null : road,
    here,
  };
}

/** Road tiles to minutes of walking (map2 §2.1: 4.4 tiles/s), at least one. */
export const roadMinutes = (cost: number, speed = 4.4): number => Math.max(1, Math.round(cost / speed / 60));

// ------------------------------------------------------------------ unwoven lands and the Beacon Line

/** Ordinal words for the weaving order. */
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

/** An unwoven land on the map (map2 §2.7): its turn, its threshold work and how far along the work is. */
export interface UnwovenLand {
  region: number;
  id: RegionId;
  name: string;
  band: string;
  sealed: boolean;
  /** "Opens 1st", "Next to open", "Sealed". */
  turn: string;
  work: { id: string; name: string; goods: string[]; deed?: string; progress: number; available: boolean } | null;
}

/**
 * The unwoven lands and their works. `progress` gives a work's share filled (0..1): the realm's state (the server
 * keeps it); absent, a work shows as not begun.
 */
export function unwovenLands(plan: Pick<RealmPlan, 'regions' | 'works'>, progress?: (work: string) => number): UnwovenLand[] {
  const works = plan.works();
  const out: UnwovenLand[] = [];
  for (const r of plan.regions()) {
    if (r.woven) continue;
    const sealed = r.role === 'sealed';
    const w = works.find((x) => x.def.weaves === r.id) ?? null;
    const def = w?.def;
    const p = def ? Math.max(0, Math.min(1, progress?.(def.id) ?? 0)) : 0;
    out.push({
      region: r.index,
      id: r.id,
      name: r.name,
      band: bandText(r.band),
      sealed,
      turn: sealed ? 'Sealed' : w?.available ? 'Next to open' : `Opens ${ORD[r.order] ?? `${r.order}th`}`,
      work: def ? { id: def.id, name: def.name, goods: def.goods.map((g) => `${g.qty} ${itemName(g.id)}`), deed: def.deed, progress: p, available: !!w?.available } : null,
    });
  }
  return out.sort((a, b) => (a.sealed ? 99 : orderOf(plan.regions(), a.region)) - (b.sealed ? 99 : orderOf(plan.regions(), b.region)));
}
const orderOf = (rs: readonly RegionInfo[], i: number) => rs[i]?.order ?? 99;

/** A link of the Beacon Line's chain: from the site before to the site, and how it burns. */
export interface ChainLink {
  from: BeaconInfo;
  to: BeaconInfo;
  /** linked: both lit and chained to a root (the line holds); lit: the site burns but the chain is cut before it; cold. */
  state: 'linked' | 'lit' | 'cold';
}

export function chainLinks(line: readonly BeaconInfo[]): ChainLink[] {
  const by = new Map(line.map((b) => [b.id, b]));
  const out: ChainLink[] = [];
  for (const b of line) {
    const a = b.after ? by.get(b.after) : undefined;
    if (!a) continue;
    out.push({ from: a, to: b, state: b.linked && a.linked ? 'linked' : b.lit ? 'lit' : 'cold' });
  }
  return out;
}

/** The sites the line runs through (map2 §2.6): each linked site with no linked site after it. */
export function lineFront(line: readonly BeaconInfo[]): BeaconInfo[] {
  return line.filter((b) => b.linked && !line.some((c) => c.after === b.id && c.linked));
}

/** A crossing's words: its name, kind and guard; closed ones say what opens them. */
export function crossingText(id: string, open: boolean, level: number): { name: string; lines: string[]; danger: 0 | 1 | 2 | null } {
  const c = REALM2_CROSSINGS.find((x) => x.id === id);
  if (!c) return { name: prettyId(id), lines: [], danger: null };
  const kind = c.kind === 'ferry' ? 'A ferry' : c.kind === 'ford' ? 'A ford' : c.kind === 'stair' ? 'A cut stair' : c.kind === 'pass' ? 'A mountain pass' : c.kind === 'ladder' ? 'A ladder up the cliffs' : c.kind === 'road' ? 'A road over the border' : 'A bridge';
  const lines = [kind + (c.shortcut ? ', a dangerous shortcut' : '')];
  if (c.guard) lines.push(`Guarded: ${c.guard.note} (Lv ${c.guard.band[0]}+)`);
  if (!open) {
    const work = c.work ? REALM2_WORKS.find((w) => w.id === c.work) : REALM2_WORKS.find((w) => w.at === id);
    lines.push(work ? `Closed until the works are done: ${work.name}` : 'Closed: the road fades into the haze');
  }
  const name = c.name.replace(/^the /, 'The ');
  return { name, lines, danger: c.guard ? dangerFor(c.guard.band, level) : null };
}
