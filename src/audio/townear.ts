/**
 * What is heard of a hand-drawn town (docs/design/town/layout.md) from where the player stands, read from its plan and
 * from who is really there, a few times a second. The rule of the game holds here too: nothing sounds that is not there.
 *  - the Rinse (the gutter's tiles) runs all day, fuller in the Greyrun; the Bridge Gate's leaf creaks in the gusts until
 *    its hinges are mended (the residents' mark);
 *  - the forge rings with Hilde's own hammer (the swing one sees) or an adventurer's at the counter, and each of the other
 *    workplaces sounds of its trade while somebody works there; keys and the pestle follow the one who holds them;
 *  - the market is as loud as the people standing in it are many, the Hearth as its guests are, most of all at supper;
 *  - doors open as the residents come out at dawn and close behind them as they go home; the washing and the stalls' cloths
 *    snap in the gusts of a dry day;
 *  - birds sing in the plan's own trees, most at dawn; crickets in its grass at night; its lamps catch one by one at dusk
 *    (those that burn), and the bell in its frame has never missed a dusk.
 * Loudness falls with distance, walls between dull and soften (`wallsBetween`), and what lies south of the player, behind
 * whoever looks north into the picture, is a shade duller. Fills one reused `TownEar`; the sounds are townsound.ts's.
 * On ground without a plan (the solo game, every other hub) it says `on: false` and changes nothing.
 */
import type { TownPlan, XY } from '../data/towns/types';
import type { Game } from '../game/game';
import { CELL_EDGE, CELL_PLOT, GROUNDS, insideTown, townOf, type Town } from '../game/realm/town';
import { DUSK_AT, NIGHT_AT } from '../game/realm/townsfolk';
import { seasonAt } from '../game/seasons';
import type { AgentState } from '../game/state';
import type { PlannedTown } from '../game/worldlike';
import { othersOf } from '../net/folkview';
import { LOOK_NAMES } from '../render/realmlooks';
import { lampBurns, type TownMarks } from '../render/townmarks';
import type { Resident, Residents } from '../render/townsfolk';
import { stepKind, type AmbienceSpec } from './ambience';
import type { StepKind } from './calls';
import type { Hearing } from './hearing';
import { spot, type Spot } from './placed';
import { panToward } from './realm';

/** The town is listened to this many tiles outside its walls too (only the bell carries further than its streets). */
export const TOWN_REACH = 24;
/** Full loudness within `near` tiles of a thing, nothing past `far`. */
export const REACH = {
  water: [1, 9],
  forge: [2.5, 26],
  inn: [3, 17],
  market: [5, 26],
  gate: [4, 24],
  bell: [8, 120],
  bird: [3, 34],
  lamp: [2, 16],
  hammer: [3, 32],
  saw: [2.5, 17],
  scrape: [2.5, 15],
  brew: [1.5, 9],
  chisel: [2.5, 19],
  pestle: [1.5, 10],
  keys: [1.5, 11],
  pot: [1.5, 8],
  door: [2, 18],
  cloth: [2, 13],
} as const satisfies Record<string, readonly [number, number]>;

/** The trades heard one stroke at a time, where somebody works at them. */
export const TRADES = ['hammer', 'saw', 'scrape', 'brew', 'chisel', 'pestle', 'keys', 'pot'] as const;
export type Trade = (typeof TRADES)[number];
export interface Job {
  /** How many are at it. */
  n: number;
  at: Spot;
}
/** The service whose counter makes that sound when an adventurer crafts there. */
const BENCHES: readonly [service: string, trade: Trade][] = [['forge', 'hammer'], ['workbench', 'saw'], ['tannery', 'scrape'], ['alembic', 'brew'], ['mason_yard', 'chisel']];

export interface TownEar {
  /** In earshot of a planned town, and inside its walls. */
  on: boolean;
  inside: boolean;
  /** Where the day is, 0..1 (render/daylight.ts); the rain, the snow. */
  phase: number;
  night: number;
  rain: boolean;
  snow: boolean;
  /** How closed in by houses the spot is, 0 (a square, the Slack) .. 1 (a lane). */
  roofs: number;
  water: Spot;
  /** The forge's fire: up while anyone works there. */
  forge: Spot;
  /** Hilde at her anvil: the hammer heard is the one seen. Null when she is elsewhere. */
  smith: Resident | null;
  inn: Spot;
  /** People at the Hearth, and how much of a supper it is (0..1). */
  guests: number;
  supper: number;
  /** People in the market. */
  buyers: number;
  gate: Spot;
  /** Creaks a second of the gate's leaf in calm air (0: mended). */
  creak: number;
  jobs: Record<Trade, Job>;
  /** The nearest grass (crickets); v 0 when there is none about. */
  green: Spot;
  /** The nearest cloth on a line or over a stall. */
  cloth: Spot;
  /** A wall with eaves right by, and on which side (rain). */
  eaves: Spot;
  /** Set by a scan, taken by the sound: the bell is due, and the lamps that just caught (indices in the plan). */
  ring: boolean;
  lit: number[];
  /** Residents who just came out of their door or went in (plan's offsets): `n` of `doors` are new. */
  doorN: number;
  doors: { x: number; y: number; shut: boolean }[];
  // ---- where this is heard from (townsound.ts places its birds and lamps with `hearAt`)
  town: Town | null;
  /** The player, in the plan's offsets (a tile's middle is .5). */
  x: number;
  y: number;
}

export function newTownEar(): TownEar {
  const jobs = {} as Record<Trade, Job>;
  for (const k of TRADES) jobs[k] = { n: 0, at: spot() };
  return {
    on: false, inside: false, phase: 0, night: 0, rain: false, snow: false, roofs: 0, water: spot(), forge: spot(), smith: null, inn: spot(), guests: 0, supper: 0,
    buyers: 0, gate: spot(), creak: 0, jobs, green: spot(), cloth: spot(), eaves: spot(), ring: false, lit: [], doorN: 0, doors: [0, 1, 2].map(() => ({ x: 0, y: 0, shut: false })), town: null, x: 0, y: 0,
  };
}

// ------------------------------------------------------------------ the plan's own things, found once
interface Things {
  gutters: XY[];
  cloths: XY[];
  trees: XY[];
  market: XY | null;
  hearth: XY | null;
  bell: XY | null;
  /** The gate that has leaves to creak: the middle of its opening. */
  leaf: XY | null;
  benches: { trade: Trade; door: XY }[];
}
const THINGS = new WeakMap<TownPlan, Things>();
export function thingsOf(plan: TownPlan): Things {
  let t = THINGS.get(plan);
  if (t) return t;
  const doorOf = (service: string) => plan.plots.find((p) => p.service === service)?.door ?? null;
  const middle = (kind: string): XY[] => plan.props.filter((p) => p.kind === kind).map((p) => [p.rect[0] + (p.rect[2] - 1) / 2, p.rect[1] + (p.rect[3] - 1) / 2]);
  const gutters: XY[] = [];
  plan.rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (plan.legend[row[i]] === 'gutter') gutters.push([i + plan.origin[0], j + plan.origin[1]]);
  });
  // the market is the ground between the Trading Post's door and the stalls
  const post = doorOf('market');
  const ground = post ? [post, ...middle('stall')] : [];
  const leaf = middle('leaf')[0];
  const far2 = (a: XY, b: XY) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const mean = (k: 0 | 1) => ground.reduce((s, p) => s + p[k], 0) / ground.length;
  t = {
    gutters,
    cloths: [...middle('washing'), ...middle('stall')],
    trees: [...middle('oak'), ...middle('tree')],
    market: ground.length ? [mean(0), mean(1)] : null,
    hearth: doorOf('hearth'),
    bell: middle('bell')[0] ?? null,
    leaf: leaf ? (plan.gates.map((g) => g.at).sort((a, b) => far2(a, leaf) - far2(b, leaf))[0] ?? null) : null,
    benches: BENCHES.flatMap(([service, trade]) => {
      const door = doorOf(service);
      return door ? [{ trade, door }] : [];
    }),
  };
  THINGS.set(plan, t);
  return t;
}

// ------------------------------------------------------------------ pure rules
/** Houses (and the town's wall) that stand between two spots of the plan: how many are crossed, 3 at most. */
export function wallsBetween(town: Town, ax: number, ay: number, bx: number, by: number): number {
  const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2);
  let n = 0;
  let was = 0;
  for (let i = 1; i < steps && n < 3; i++) {
    const c = town.cell(Math.floor(ax + ((bx - ax) * i) / steps), Math.floor(ay + ((by - ay) * i) / steps));
    const wall = c >= CELL_PLOT ? c : c >= CELL_EDGE && c < CELL_EDGE + 16 ? CELL_EDGE : 0;
    if (wall && wall !== was) n++;
    was = wall;
  }
  return n;
}

/** What `walls` leave of a sound's loudness (it finds its way over the roofs: never all of it). */
export const throughWalls = (walls: number): number => 0.62 ** walls;

/** The low-pass (Hz) of what arrives: closeness 0..1, walls between, and whether it comes from behind (south). */
export function brightness(c: number, walls: number, behind: number): number {
  return Math.max(260, 900 * (12000 / 900) ** c * 0.42 ** walls * (1 - 0.35 * behind));
}

/** How a thing (dx, dy) tiles away is heard past `walls` walls, full within `near` tiles and not at all past `far`. */
export function heard(dx: number, dy: number, [near, far]: readonly [number, number], walls: number, out: Spot): Spot {
  const d = Math.sqrt(dx * dx + dy * dy);
  if (!(d < far)) {
    out.v = 0;
    return out;
  }
  const c = d <= near ? 1 : (far - d) / (far - near);
  out.v = c * c * throughWalls(walls);
  out.hz = brightness(c, walls, d > 1 ? Math.max(0, dy / d) : 0);
  out.pan = panToward(dx, d);
  return out;
}

/** How a thing at (x, y) of the plan (a tile's middle) is heard from where the player stands. */
export function hearAt(ear: TownEar, x: number, y: number, reach: readonly [number, number], out: Spot): Spot {
  const dx = x - ear.x;
  const dy = y - ear.y;
  // (the walls are only counted for what is in reach)
  const near = !!ear.town && dx * dx + dy * dy < reach[1] * reach[1];
  return heard(near ? dx : Infinity, dy, reach, near ? wallsBetween(ear.town!, ear.x, ear.y, x, y) : 0, out);
}

/** Birdsong a second: the dawn's chorus, a few through the day, a last one or two at dusk, none at night. */
export function birdRate(phase: number, rain: boolean, snow: boolean): number {
  // (dawn begins at 0.93, before the sunrise at 0; the chorus is over by mid-morning)
  const p = phase >= 0.93 ? phase - 1 : phase;
  let r = 0;
  if (p < 0) r = 0.75 * Math.min(1, (p + 0.07) / 0.03);
  else if (p < 0.12) r = 0.75 - (0.6 * p) / 0.12;
  else if (p < 0.55) r = 0.15;
  else if (p < 0.66) r = (0.25 * (0.66 - p)) / 0.11;
  return r * (rain ? 0.2 : 1) * (snow ? 0.35 : 1);
}

/** How much of a supper it is at the Hearth: little by day, full from the dusk, then a late table that thins out. */
export function supperAt(phase: number): number {
  if (phase < 0.52) return 0.35;
  if (phase < 0.58) return 0.35 + (0.65 * (phase - 0.52)) / 0.06;
  if (phase < 0.76) return 1;
  if (phase < 0.93) return 1 - (0.55 * (phase - 0.76)) / 0.17;
  return 0.35 + 0.1 * ((1 - phase) / 0.07);
}

/** How full `n` people make a room or a square sound where `full` is a crowd. One alone makes no murmur. */
export const fullness = (n: number, full: number): number => (n < 2 ? 0 : Math.min(1, Math.sqrt((n - 1) / (full - 1))));
/** A full market, a full Hearth. */
export const MARKET_FULL = 16;
export const INN_FULL = 9;

/** The dark (0..1) at which lamp `i` catches: each its own moment, over a good minute of the dusk. */
export const lampAt = (i: number): number => 0.2 + 0.32 * (((i * 7919 + 13) % 101) / 101);

/** Creaks a second of the gate's leaf in calm air, by its mark: one hinge, rusty hinges, mended. */
export const creakRate = (stage: number | undefined): number => (stage === 0 ? 0.09 : stage === 1 ? 0.035 : 0);

/** What a footstep falls on in a planned town (its plan knows the paving the map's tiles do not), else by the tile. */
export function groundStep(g: Game, x: number, y: number): StepKind {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  for (const t of g.world.towns ?? []) {
    const kind = GROUNDS[townOf(t.plan.hub)?.ground(tx - t.x, ty - t.y) ?? 0];
    if (kind === 'earth' || kind === 'yard') return 'earth';
    if (kind === 'gravel') return 'gravel';
    if (kind === 'gutter') return 'wet';
    if (kind === 'plank') return 'wood';
    if (kind === 'grass' || kind === 'bed') return 'grass';
    if (kind === 'cobble' || kind === 'sett' || kind === 'steps') return 'stone';
  }
  return stepKind(g.world.tile(tx, ty), g.world.lookAt ? LOOK_NAMES[g.world.lookAt(tx, ty)] : undefined);
}

/**
 * The bed under a town's sounds: the open air between houses, softer in a lane and at night. Its small sounds are placed
 * by townsound.ts, so none is left here but the drizzle's near drops.
 */
export function townBed(spec: AmbienceSpec, ear: TownEar): AmbienceSpec {
  if (!ear.on || !ear.inside) return spec;
  const { patter } = spec.events;
  spec.freq = (430 - 120 * ear.roofs) * (ear.snow ? 0.8 : 1);
  spec.q = 0.5;
  spec.gain = 0.27 * (1 - 0.3 * ear.roofs) * (1 - 0.35 * ear.night) * (ear.snow ? 0.85 : 1);
  spec.gust = 0.3;
  spec.events = {};
  if (patter) spec.events.patter = patter;
  return spec;
}

// ------------------------------------------------------------------ the scan
export interface TownNow {
  /** Where the day is (daylight.ts dayPhase) and how dark it is, as the picture shows them. */
  phase: number;
  night: number;
  /** The residents as this frame draws them (renderer.residents). */
  residents: Pick<Residents, 'list' | 'marks'>;
}

/** Tiles round a counter where one stands to work at it. */
const AT_BENCH = 3;
/** The market's half width and half height, the Hearth's yard (townview.ts HEARTH_R). */
const MARKET_W = 9;
const MARKET_H = 5.5;
const YARD = 5;
/** Tiles looked at round the player for roofs, eaves and grass. */
const ABOUT = 7;

/** The planned town in earshot of (x, y), or null. */
export function townNear(g: Game, x: number, y: number): PlannedTown | null {
  for (const t of g.world.towns ?? []) {
    const town = townOf(t.plan.hub);
    if (town && insideTown(town, x - t.x - 0.5, y - t.y - 0.5, TOWN_REACH)) return t;
  }
  return null;
}

/**
 * Fill `ear` from the game, right after `scanRealm` filled `h` (whose market, steps, lute and rain it sets right for the
 * town). Reads only.
 */
export function scanTown(g: Game, h: Hearing, ear: TownEar, now: TownNow): void {
  const at = g.delve ? null : townNear(g, h.x, h.y);
  const town = at ? townOf(at.plan.hub)! : null;
  const met = ear.on && ear.town === town;
  const wasPhase = ear.phase;
  const wasNight = ear.night;
  ear.phase = now.phase;
  ear.night = now.night;
  ear.town = town;
  ear.on = !!at;
  ear.smith = null;
  if (!at || !town) {
    ear.inside = false;
    ear.ring = false;
    ear.lit.length = ear.doorN = 0;
    return;
  }
  const { plan } = town;
  const things = thingsOf(plan);
  const season = seasonAt(g.now).def.id;
  ear.x = h.x - at.x;
  ear.y = h.y - at.y;
  ear.inside = insideTown(town, ear.x - 0.5, ear.y - 0.5);
  ear.rain = h.rain;
  ear.snow = season === 'stillwhite';
  about(ear, town);
  // ---- water, cloth: the nearest tile of each
  nearest(ear, things.gutters, REACH.water, ear.water);
  nearest(ear, things.cloths, REACH.cloth, ear.cloth);
  // ---- who is where
  ear.guests = ear.buyers = 0;
  for (const k of TRADES) ear.jobs[k].n = 0;
  const [mx, my] = things.market ?? [Infinity, 0];
  const [ix, iy] = things.hearth ?? [Infinity, 0];
  const count = (x: number, y: number) => {
    if (Math.abs(x - mx) <= MARKET_W && Math.abs(y - my) <= MARKET_H) ear.buyers++;
    if (Math.abs(x - ix) <= YARD && Math.abs(y - iy) <= YARD) ear.guests++;
  };
  const body = (a: AgentState) => {
    const x = a.x - at.x - 0.5;
    const y = a.y - at.y - 0.5;
    if (!a.online || x < town.box[0] || x > town.box[2] || y < town.box[1] || y > town.box[3]) return;
    count(x, y);
    if (a.task.kind !== 'craft') return;
    const rt = g.sim.rt.get(a.id);
    if (!rt || rt.path.length || rt.target || rt.node) return;
    for (const b of things.benches) if (Math.abs(x - b.door[0]) <= AT_BENCH && Math.abs(y - b.door[1]) <= AT_BENCH) ear.jobs[b.trade].n++;
  };
  for (const a of g.s.agents) body(a);
  for (const a of othersOf(g)) body(a);
  // ---- doors: who was indoors at the last look and is not now, or the other way round (not at a look after a while away)
  const gone = now.phase - wasPhase;
  const kept = met && gone >= 0 && gone <= 0.004;
  ear.doorN = 0;
  for (const r of now.residents.list) {
    const was = OUT.get(r);
    if (was === r.out) continue;
    OUT.set(r, r.out);
    if (!kept || was === undefined || ear.doorN === ear.doors.length) continue;
    const e = ear.doors[ear.doorN++];
    e.x = r.x - at.x;
    e.y = r.y - at.y;
    e.shut = !r.out;
  }
  let forge: XY | null = null;
  for (const b of things.benches) {
    const j = ear.jobs[b.trade];
    if (j.n) place(ear, b.door, REACH[b.trade], j.at);
    if (b.trade === 'hammer') forge = b.door;
  }
  const smiths = ear.jobs.hammer.n;
  for (const r of now.residents.list) {
    if (!r.out) continue;
    const x = r.x - at.x - 0.5;
    const y = r.y - at.y - 0.5;
    count(x, y);
    if (r.moving) continue;
    const seat = plan.seats[r.body.key];
    const work = !!seat && (seat.work.some((p) => still(p, x, y)) || still(seat.rain, x, y));
    const { tool } = r.body;
    if (tool === 'hammer' && work) {
      ear.smith = r;
      hearAt(ear, x + 0.5, y + 0.5, REACH.hammer, ear.jobs.hammer.at);
    } else if (tool === 'pestle' && work) hold(ear, 'pestle', x, y);
    // (at dusk the clerk tries the locks, one door after the other; by day the ring only stirs now and then)
    else if (tool === 'keys') hold(ear, 'keys', x, y, now.phase >= DUSK_AT && now.phase < NIGHT_AT ? 3 : 1);
    else if (tool === 'ladle' && work) hold(ear, 'pot', x, y);
  }
  ear.forge.v = 0;
  if (forge && (smiths || ear.smith)) place(ear, forge, REACH.forge, ear.forge);
  // ---- the Hearth and the market
  ear.supper = supperAt(now.phase);
  ear.inn.v = 0;
  if (things.hearth && ear.guests > 1) place(ear, things.hearth, REACH.inn, ear.inn);
  h.postD = Infinity;
  h.postDx = h.busy = 0;
  if (things.market && ear.buyers > 1) {
    const s = hearAt(ear, mx + 0.5, my + 0.5, REACH.market, SPARE);
    h.postDx = mx + 0.5 - ear.x;
    h.postD = Math.hypot(h.postDx, my + 0.5 - ear.y);
    // (realm.ts lets the bustle fall with distance itself: here only what the walls take)
    h.busy = s.v > 0 ? fullness(ear.buyers, MARKET_FULL) * throughWalls(wallsBetween(town, ear.x, ear.y, mx + 0.5, my + 0.5)) : 0;
  }
  // nobody plays the lute to an empty yard
  if (ear.guests < 2) h.hearthD = Infinity;
  // ---- the gate's leaf
  ear.creak = things.leaf ? creakRate(now.residents.marks.gate) : 0;
  ear.gate.v = 0;
  if (ear.creak && things.leaf) place(ear, things.leaf, REACH.gate, ear.gate);
  // ---- what one hears underfoot and overhead
  for (let i = 0; i < h.stepN; i++) h.stepKinds[i] = groundStep(g, h.steppers[i]!.x, h.steppers[i]!.y);
  h.roofs = ear.inside ? Math.min(1, 0.25 + ear.roofs) : 0;
  h.eavesPan = ear.eaves.v > 0 ? ear.eaves.pan : 0;
  // ---- the dusk: the bell, then the lamps (a jump of the clock, a tab shown again: what was missed stays missed)
  if (!kept) {
    ear.ring = false;
    ear.lit.length = 0;
    return;
  }
  if (things.bell && wasPhase < DUSK_AT && now.phase >= DUSK_AT) ear.ring = true;
  // (the dark comes slowly: a step is a clock that was set, not a dusk)
  if (now.night > wasNight && now.night - wasNight < 0.02) lightLamps(ear, plan, now.residents.marks, wasNight);
}
const SPARE = spot();
/** Who was out of doors at the last look. */
const OUT = new WeakMap<object, boolean>();
function nearest(ear: TownEar, list: readonly XY[], reach: readonly [number, number], out: Spot) {
  let best = Infinity;
  let near: XY | null = null;
  for (const p of list) {
    const d = (p[0] + 0.5 - ear.x) ** 2 + (p[1] + 0.5 - ear.y) ** 2;
    if (d < best) (best = d), (near = p);
  }
  out.v = 0;
  if (near) place(ear, near, reach, out);
}

const place = (ear: TownEar, p: XY, reach: readonly [number, number], out: Spot) => hearAt(ear, p[0] + 0.5, p[1] + 0.5, reach, out);
const still = (p: XY, x: number, y: number) => Math.abs(p[0] - x) < 0.6 && Math.abs(p[1] - y) < 0.6;
function hold(ear: TownEar, trade: Trade, x: number, y: number, n = 1) {
  const j = ear.jobs[trade];
  j.n = n;
  hearAt(ear, x + 0.5, y + 0.5, REACH[trade], j.at);
}

function lightLamps(ear: TownEar, plan: TownPlan, marks: TownMarks, was: number) {
  for (let i = 0; i < plan.lamps.length; i++) {
    const at = lampAt(i);
    if (was < at && ear.night >= at && lampBurns(plan, i, marks.lamps)) ear.lit.push(i);
  }
}

/** The houses, the eaves and the grass round the player. */
function about(ear: TownEar, town: Town) {
  const px = Math.floor(ear.x);
  const py = Math.floor(ear.y);
  let sum = 0;
  let all = 0;
  let eaves = Infinity;
  let green = Infinity;
  let ex = 0;
  let gx = 0;
  let gy = 0;
  for (let dy = -ABOUT; dy <= ABOUT; dy++)
    for (let dx = -ABOUT; dx <= ABOUT; dx++) {
      const d2 = dx * dx + dy * dy;
      if (d2 > ABOUT * ABOUT) continue;
      const c = town.cell(px + dx, py + dy);
      const w = 1 / (1 + 0.25 * d2);
      all += w;
      if (c >= CELL_PLOT) {
        sum += w;
        if (d2 < eaves) (eaves = d2), (ex = dx);
      } else if (c < CELL_EDGE && d2 < green && (GROUNDS[c] === 'grass' || GROUNDS[c] === 'bed')) (green = d2), (gx = px + dx), (gy = py + dy);
    }
  // (a third of the ground about under roofs is a narrow lane already)
  ear.roofs = Math.min(1, (3 * sum) / all);
  ear.eaves.v = eaves <= 9 ? 1 : 0;
  ear.eaves.pan = panToward(ex * 3, 1);
  ear.green.v = 0;
  if (green < Infinity) hearAt(ear, gx + 0.5, gy + 0.5, [1, 12], ear.green);
}
