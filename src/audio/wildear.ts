/**
 * What is heard of the open lands from where the player stands, read from the ground and what grows on it a few times a
 * second (sounds: wildsound.ts). Nothing sounds that is not there:
 *  - a river runs, the sea breaks and still water laps from the side it lies on, softer and duller the further off;
 *  - trees rustle as thick as they stand, and birds and owls sing from trees that are there; frogs sit in the wet;
 *  - the bed under it all is the mean of the looks about (reeds, heath, slag...), so one land gives way to the next as
 *    one walks, and the barer the ground the harder the wind blows over it (`Hearing.open`, realm.ts).
 * The ground is looked at in rings, close by tile by tile and further out ever more thinly, on points that stay put as
 * one walks (nothing flickers), and only where it is in memory already. Inside a town's walls the lands fall silent but
 * for the water, which comes over them. The solo game has no looks: its zones and tiles stand in for them.
 */
import type { Game } from '../game/game';
import { seasonAt } from '../game/seasons';
import { T } from '../game/world';
import type { GameWorld } from '../game/worldlike';
import { LOOK_NAMES, type LookName } from '../render/realmlooks';
import type { AmbienceSpec } from './ambience';
import type { Hearing } from './hearing';
import { spot, type Spot } from './placed';
import { groundStep, heard, wallsBetween, type TownEar } from './townear';

/** Full loudness within `near` tiles, nothing past `far`. */
export const WILD_REACH = {
  river: [1.5, 27],
  sea: [3, 40],
  still: [1, 10],
  bird: [2, 30],
  owl: [4, 40],
  knock: [3, 40],
  frog: [1.5, 24],
  heron: [6, 44],
  gull: [4, 44],
  cricket: [1, 13],
  stones: [2, 15],
} as const satisfies Record<string, readonly [number, number]>;

/** A spot something calls from (tiles east and south of the player), and a number of its own. */
export interface Perch {
  dx: number;
  dy: number;
  id: number;
}
export const PERCHES = 8;
export interface Perches {
  n: number;
  at: Perch[];
}
const perches = (): Perches => ({ n: 0, at: Array.from({ length: PERCHES }, () => ({ dx: 0, dy: 0, id: 0 })) });

export interface WildEar {
  /** Above ground. */
  on: boolean;
  /** Outside every wall: else only the water is heard. */
  wild: boolean;
  phase: number;
  night: number;
  rain: boolean;
  snow: boolean;
  river: Spot;
  sea: Spot;
  still: Spot;
  /** How thick the wood is, 0..1, and the share of its trees that are pines. */
  trees: number;
  pines: number;
  /** How much of the ground about is wet, bare of trees, by the sea (0..1). */
  wet: number;
  open: number;
  /** The mean bed of the ground about. */
  bed: { freq: number; q: number; gain: number; gust: number };
  /** Trees that hold a bird, wet spots that hold a frog, patches of grass. */
  singers: Perches;
  frogs: Perches;
  grass: Perches;
  /** The nearest old stones (a ruin, a ring). */
  stones: Spot;
}

export function newWildEar(): WildEar {
  return {
    on: false, wild: false, phase: 0, night: 0, rain: false, snow: false, river: spot(), sea: spot(), still: spot(), trees: 0, pines: 0, wet: 0, open: 0,
    bed: { freq: 650, q: 0.55, gain: 0.38, gust: 0.6 }, singers: perches(), frogs: perches(), grass: perches(), stones: spot(),
  };
}

// ------------------------------------------------------------------ the looks
/** A look's bed (ambience.ts: band-passed noise at freq, q, gain, and how much it swells in the gusts), how bare it is, how wet. */
type Ground = readonly [freq: number, q: number, gain: number, gust: number, open: number, wet?: number];
export const GROUND: Record<Exclude<LookName, 'sea' | 'lake' | 'river'>, Ground> = {
  meadow: [560, 0.5, 0.3, 0.5, 0.5],
  steppe: [700, 0.5, 0.33, 0.7, 0.75],
  scrub: [650, 0.5, 0.33, 0.6, 0.6],
  woods: [480, 0.55, 0.32, 0.45, 0.4],
  forest: [400, 0.55, 0.33, 0.35, 0.3],
  pinewood: [430, 0.6, 0.35, 0.5, 0.35],
  thicket: [360, 0.6, 0.33, 0.25, 0.25],
  heath: [760, 0.55, 0.35, 0.8, 0.8],
  moor: [700, 0.6, 0.37, 0.9, 0.9],
  tundra: [880, 0.8, 0.39, 1, 0.95],
  rock: [300, 0.7, 0.36, 0.9, 1],
  snow: [950, 0.9, 0.4, 1, 1],
  frost: [900, 0.9, 0.39, 0.9, 0.8],
  beach: [520, 0.5, 0.31, 0.5, 0.75],
  dunes: [620, 0.5, 0.32, 0.8, 0.8],
  saltflat: [820, 0.6, 0.33, 0.8, 0.95],
  marsh: [320, 0.7, 0.33, 0.25, 0.5, 1],
  reeds: [420, 0.6, 0.31, 0.5, 0.55, 1],
  bog: [260, 0.7, 0.35, 0.2, 0.45, 1],
  ash: [170, 0.8, 0.44, 0.35, 0.7],
  cinder: [150, 0.8, 0.45, 0.3, 0.65],
  slag: [160, 0.9, 0.43, 0.4, 0.75],
};
/** The solo game's zones as looks (its town keeps its own bed). */
const ZONE_LOOK: readonly (keyof typeof GROUND)[] = ['meadow', 'woods', 'marsh', 'ash', 'snow'];
const GROUNDS = LOOK_NAMES.map((l) => (GROUND as Partial<Record<LookName, Ground>>)[l]);
const SEA = LOOK_NAMES.indexOf('sea');
const RIVER = LOOK_NAMES.indexOf('river');

/** Trunks on this share of the ground make the thickest wood (a light one has half as many, a meadow a tenth). */
const THICK = 0.27;
const TREE = 1;
const PINE = 2;
const REED = 3;
/** (A dead tree holds no leaf and no bird.) */
const KIND: Partial<Record<string, number>> = { tree: TREE, pine: PINE, snowpine: PINE, reed: REED };

/** The solo map's decor by tile, laid out once for each list the world has had. */
const SOLO = new WeakMap<object, Uint8Array>();
function decorOf(w: GameWorld, x: number, y: number): number {
  if (w.decorAt) return KIND[w.decorAt(x, y)] ?? 0;
  let a = SOLO.get(w.decor);
  if (!a) {
    SOLO.set(w.decor, (a = new Uint8Array(w.mapW * w.mapH)));
    for (const d of w.decor) a[w.idx(d.x, d.y)] = KIND[d.kind] ?? 0;
  }
  return x < 0 || y < 0 || x >= w.mapW || y >= w.mapH ? 0 : a[w.idx(x, y)];
}

// ------------------------------------------------------------------ the rings
/** [step, from, to]: tiles between two points looked at, and the ring of tiles they fill. */
const RINGS: readonly (readonly [number, number, number])[] = [[1, 0, 4], [2, 4, 13], [3, 13, 27], [5, 27, 40]];
/** The ground this far out makes the bed, the wood and the wind. */
const ABOUT = 13;

/** A tile's own number (the same every time one comes by). */
const own = (x: number, y: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 4;
function perch(p: Perches, dx: number, dy: number, id: number) {
  if (p.n < PERCHES) {
    const s = p.at[p.n++];
    s.dx = dx;
    s.dy = dy;
    s.id = id;
  }
}

/** Look round (px, py): what `ear` says of the ground, before the walls. Reads only what is in memory. */
function lookAbout(w: GameWorld, px: number, py: number, ear: WildEar, water: Waters) {
  let sum = 0;
  let trees = 0;
  let pines = 0;
  let wet = 0;
  let open = 0;
  let [freq, q, gain, sway] = [0, 0, 0, 0];
  ear.singers.n = ear.frogs.n = ear.grass.n = 0;
  water.river.d = water.sea.d = water.still.d = Infinity;
  for (const [step, from, to] of RINGS) {
    const x0 = Math.ceil((px - to) / step) * step;
    const y0 = Math.ceil((py - to) / step) * step;
    for (let y = y0; y <= py + to; y += step)
      for (let x = x0; x <= px + to; x += step) {
        const dx = x + 0.5 - px;
        const dy = y + 0.5 - py;
        const d2 = dx * dx + dy * dy;
        if (d2 < from * from || d2 >= to * to || (w.ready && !w.ready(x, y))) continue;
        const tile = w.tile(x, y);
        const look = w.lookAt ? w.lookAt(x, y) : -1;
        if (tile === T.WATER || tile === T.DEEP) {
          const at = look === RIVER ? water.river : look === SEA ? water.sea : water.still;
          if (d2 < at.d) (at.d = d2), (at.dx = dx), (at.dy = dy);
          continue;
        }
        if (from >= ABOUT && ear.singers.n >= PERCHES) continue;
        const grown = decorOf(w, x, y);
        const id = own(x, y);
        if ((grown === TREE || grown === PINE) && id % 3 === 0) perch(ear.singers, dx, dy, id);
        if (from >= ABOUT) continue;
        const g = look >= 0 ? GROUNDS[look] : GROUND[tile === T.SAND ? 'beach' : ZONE_LOOK[w.zoneAt(x, y)] ?? 'woods'];
        if (!g) continue;
        const k = (step * step) / (1 + d2 / 40);
        sum += k;
        if (grown === TREE || grown === PINE) trees += k;
        if (grown === PINE) pines += k;
        const damp = tile === T.SWAMP || grown === REED;
        if (g[5] || damp) wet += k;
        if (damp && id % 5 === 0) perch(ear.frogs, dx, dy, id);
        if ((tile === T.GRASS || tile === T.DARKGRASS) && id % 5 === 1) perch(ear.grass, dx, dy, id);
        freq += k * g[0];
        q += k * g[1];
        gain += k * g[2];
        sway += k * g[3];
        open += k * g[4];
      }
  }
  if (!sum) return;
  ear.trees = Math.min(1, trees / sum / THICK);
  ear.pines = trees ? pines / trees : 0;
  ear.wet = wet / sum;
  // (trees break the wind, whatever the ground they stand on)
  ear.open = (open / sum) * (1 - 0.6 * ear.trees);
  ear.bed.freq = freq / sum;
  ear.bed.q = q / sum;
  ear.bed.gain = gain / sum;
  ear.bed.gust = sway / sum;
}

interface Nearest {
  /** Squared distance (Infinity: none about). */
  d: number;
  dx: number;
  dy: number;
}
type Waters = Record<'river' | 'sea' | 'still', Nearest>;
const nearest = (): Nearest => ({ d: Infinity, dx: 0, dy: 0 });
const WATERS: Waters = { river: nearest(), sea: nearest(), still: nearest() };

/** Tiles round the middle of a planned town where its walls, and not its safe ground, say what is town. */
const PLANNED = 80;

/**
 * Fill `ear` from the game, after `scanRealm` filled `h` and `scanTown` the town's (whose walls stand between). Sets how
 * bare the ground is and what the adventurers near tread on, in `h`. Reads only.
 */
export function scanWild(g: Game, h: Hearing, town: TownEar, ear: WildEar, now: { phase: number; night: number }): void {
  const w = g.world;
  ear.on = !h.delve;
  ear.phase = now.phase;
  ear.night = now.night;
  if (!ear.on) return;
  ear.rain = h.rain;
  ear.snow = seasonAt(g.now).def.id === 'stillwhite';
  ear.wild = !(town.on ? town.inside : h.settled && !w.towns?.some((t) => Math.abs(t.x - h.x) < PLANNED && Math.abs(t.y - h.y) < PLANNED));
  lookAbout(w, h.x, h.y, ear, WATERS);
  for (const k of ['river', 'sea', 'still'] as const) {
    const { d, dx, dy } = WATERS[k];
    const walls = town.town && d < WILD_REACH[k][1] ** 2 ? wallsBetween(town.town, town.x, town.y, town.x + dx, town.y + dy) : 0;
    heard(d < Infinity ? dx : Infinity, dy, WILD_REACH[k], walls, ear[k]);
  }
  ear.stones.v = 0;
  if (!ear.wild) return;
  let best: number = WILD_REACH.stones[1];
  for (const list of [w.ruins, w.rings])
    for (const s of list) {
      const dx = s.x + 0.5 - h.x;
      const dy = s.y + 0.5 - h.y;
      const d = Math.hypot(dx, dy);
      if (d < best) (best = d), heard(dx, dy, WILD_REACH.stones, 0, ear.stones);
    }
  h.open = ear.open;
  if (w.lookAt) for (let i = 0; i < h.stepN; i++) h.stepKinds[i] = groundStep(g, h.steppers[i]!.x, h.steppers[i]!.y);
}

/** The bed of the open lands; what calls or drips from a place of its own is wildsound.ts's, the rest stays. */
export function wildBed(spec: AmbienceSpec, ear: WildEar): AmbienceSpec {
  if (!ear.on || !ear.wild) return spec;
  const { crackle, drip, patter } = spec.events;
  spec.freq = ear.bed.freq * (ear.snow ? 0.8 : 1);
  spec.q = ear.bed.q;
  spec.gain = ear.bed.gain * (1 - 0.25 * ear.night) * (ear.snow ? 0.85 : 1);
  spec.gust = ear.bed.gust;
  spec.events = {};
  if (crackle) spec.events.crackle = 0.5 * crackle;
  if (drip) spec.events.drip = drip;
  if (patter) spec.events.patter = patter;
  return spec;
}
