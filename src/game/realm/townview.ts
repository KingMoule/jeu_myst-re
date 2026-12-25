// The server's side of the residents (docs/design/town/people.md §7): what the town tells everybody (`TownWire`), made
// once a minute at most (a gift, a bowl and news at once), and the minute's tick of what it remembers. Server and tests
// only: it reads the realm's plan, so no page and no solo code may import it. The shapes are townkit's, the rules
// townwork.ts's.
//
// `prepareTown` once at the boot (it reads the open lands' ground: ~100 ms), `townTick` after every tick of the game
// (server/realm.ts), which does something once a second: the parcels, the supper, then the wire if anything changed. The wire is frozen, and a part of
// it that reads as before is the same object as before: a view sends the parts that are not (wire.ts `townChange`).
import { FAIR_MATS, MARK_IDS, type MarkId } from '../../data/townsfolk';
import type { XY } from '../../data/towns/types';
import { DAY_CYCLE_MS } from '../../render/daylight';
import { charOf } from '../actor';
import type { Game } from '../game';
import { avgPrice } from '../market';
import { parcelRows, parcelsTick } from '../parcels';
import { realmDay } from '../ruins';
import { seasonAt } from '../seasons';
import { holdSupper, serveSupper } from '../supper';
import { NEWS_KEEP, NEWS_LIFE, SUPPER_READ, bowlsIn, residentsTown, setTownWire, supperLook, type BeastState, type GroundRow, type HauntRow, type HuntRow, type PostRow, type SupperWire, type TownWire } from '../townkit';
import { markTurned } from '../townnews';
import { thanksCount, thanksRows } from '../townthanks';
import { fairStep, markWear, newTown, slateOf, stageOf } from '../townwork';
import { coursesDone } from '../works';
import type { PlannedTown } from '../worldlike';
import type { BigWorld } from './bigworld';
import { CHUNK } from './chunk';
import { CN } from './chunkstore';
import { duskRaising, raisingSpot } from './duskcrew';
import type { RealmGameWorld } from './harness';
import { huntsFrom, postsFrom, type Lair } from './townreach';
import { DUSK_AT, NIGHT_AT } from './townsfolk';

/** Grounds told of for one good. */
export const GROUNDS_MOST = 3;
/** So many of a good within CLOSE tiles of one another make a ground worth the walk (a district with fewer: any one of them). */
const GROUND_MIN = 3;
const CLOSE = 12;
/** A fallen beast is "due back" in its last ten minutes. */
export const DUE_S = 600;
/** At the Hearth: this near its door. */
export const HEARTH_R = 5;
/** `gather` for a Dusk is settled this long before it begins: a page hears of it once a second, and nobody moves by it sooner. */
export const DUSK_LEAD_MS = 5000;
/** The Waystone (data/works.ts), whose courses the town comes to see. */
const WAYSTONE = 'wk_brindle_way';

const bigOf = (g: Game): BigWorld | undefined => (g.world as Partial<RealmGameWorld>).big;

// ------------------------------------------------------------------------------------------------ grounds and haunts
interface Found {
  grounds: Record<string, GroundRow[]>;
  haunts: Record<string, HauntRow>;
  /** Where a tally is hunted and where a parcel goes (townreach.ts). */
  hunts: Record<string, HuntRow[]>;
  posts: PostRow[];
  /** The beasts' own spawners by the realm's id (chunk * 256 + n), as `savedTimers` names them. */
  lairs: [id: string, rid: number][];
}

const lengthOf = (pts: readonly (readonly [number, number])[]) => {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return len;
};

/** Everything the open lands hold for the town: one reading of their chunks, the pockets left out (as the adventurers' errands do). */
function readLands(big: BigWorld, town: PlannedTown): Found {
  const { plan } = big;
  const regions = plan.regions();
  const from = plan.node(town.plan.hub);
  const out: Found = { grounds: {}, haunts: {}, hunts: {}, posts: [], lairs: [] };
  if (!from) return out;
  // the tiles by road to every route node an open road reaches
  const ends: [x: number, y: number, len: number][] = [];
  for (const n of plan.routes().nodes) {
    const r = !n.open ? null : n.index === from.index ? { legs: [] } : big.roads.route(from.index, n.index);
    if (r) ends.push([n.x, n.y, r.legs.reduce((sum, leg) => sum + lengthOf(leg.points), 0)]);
  }
  // (as the road guide leads: by road to a route node, then across the ground)
  const road = (x: number, y: number) => {
    let best = Infinity;
    for (const [ex, ey, len] of ends) best = Math.min(best, len + Math.hypot(ex - x, ey - y));
    return best;
  };
  const open = (x: number, y: number) => big.walkable(x, y) || big.walkable(x, y + 1) || big.walkable(x + 1, y) || big.walkable(x - 1, y) || big.walkable(x, y - 1);
  // by district and good, where it stands
  const held = new Map<number, Map<string, [number, number][]>>();
  const packs: Lair[] = [];
  const districts = plan.districts();
  const chunks = new Set<number>();
  for (let y = 8; y < CN * CHUNK; y += 16)
    for (let x = 8; x < CN * CHUNK; x += 16) {
      const d = districts[plan.districtAt(x, y)];
      if (d && regions[d.region].woven) chunks.add(Math.floor(y / CHUNK) * CN + Math.floor(x / CHUNK));
    }
  for (const id of chunks) {
    const x0 = (id % CN) * CHUNK;
    const y0 = Math.floor(id / CN) * CHUNK;
    for (const n of big.nodesIn(x0, y0, x0 + CHUNK, y0 + CHUNK)) {
      const d = districts[plan.districtAt(n.x, n.y)];
      if (!d || d.pocket || !regions[d.region].woven || !open(n.x, n.y)) continue;
      let goods = held.get(d.index);
      if (!goods) held.set(d.index, (goods = new Map()));
      const list = goods.get(n.def.yields);
      if (list) list.push([n.x, n.y]);
      else goods.set(n.def.yields, [[n.x, n.y]]);
    }
    for (const s of big.spawnersIn(x0, y0, x0 + CHUNK, y0 + CHUNK)) {
      if (!regions[s.region].woven) continue;
      if (s.kind !== 'elite') {
        const d = districts[plan.districtAt(s.x, s.y)];
        if (d && !d.pocket) packs.push({ id: s.def.id, level: s.level, x: s.x, y: s.y, d: d.index });
        continue;
      }
      if (!s.def.regional) continue;
      out.haunts[s.def.id] = [s.x, s.y, s.level, Math.round(road(s.x, s.y))];
      out.lairs.push([s.def.id, s.idx]);
    }
  }
  for (const [index, goods] of held)
    for (const [mat, list] of goods) {
      const near = list.map(([x, y]) => ({ x, y, d: road(x, y) })).sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
      const at = near.find((p) => list.filter(([x, y]) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= CLOSE).length >= GROUND_MIN) ?? near[0];
      if (!Number.isFinite(at.d)) continue;
      const d = districts[index];
      (out.grounds[mat] ??= []).push([plan.regionName(d.region), at.x, at.y, [d.band[0], d.band[1]], Math.round(at.d)]);
    }
  for (const rows of Object.values(out.grounds)) {
    rows.sort((a, b) => a[4] - b[4] || a[2] - b[2] || a[1] - b[1]);
    if (rows.length > GROUNDS_MOST) rows.length = GROUNDS_MOST;
  }
  out.lairs.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  out.hunts = huntsFrom(packs, road, (d) => plan.regionName(districts[d].region));
  out.posts = postsFrom(big, town);
  return out;
}

const NONE: Found = { grounds: {}, haunts: {}, hunts: {}, posts: [], lairs: [] };
/** What the plan alone decides: in the snapshot only. */
const STILL = ['grounds', 'haunts', 'hunts', 'posts'] as const satisfies readonly (keyof TownWire & keyof Found)[];
function found(g: Game): Found {
  const st = stateOf(g);
  const big = bigOf(g);
  if (!st || !big) return NONE;
  // (a land woven in opens its ground: read again)
  const lands = big.plan.state().woven.join();
  if (st.lands !== lands) (st.lands = lands), (st.found = readLands(big, st.town)), (st.told = null);
  return st.found;
}

/** `TownWire.grounds`: by good, its open grounds in woven lands, nearest by road from the town first, 3 at most, a district once. Made once a realm. */
export const groundsOf = (g: Game): Record<string, GroundRow[]> => found(g).grounds;

/** `TownWire.haunts`: where each open land's named beast stands. Made once a realm. */
export const hauntsOf = (g: Game): Record<string, HauntRow> => found(g).haunts;

// ------------------------------------------------------------------------------------------------ the state
interface State {
  town: PlannedTown;
  hearth: XY;
  /** The woven lands `found` was read of ('' : not read yet). */
  lands: string;
  found: Found;
  wire: TownWire | null;
  /** The lands of STILL that are in the wire already (null: they are to be told). */
  told: Found | null;
  /** The minute last told, when the town last had its second, and what the wire was made of. */
  min: number;
  madeAt: number;
  seen: string;
  /** Which Dusk `gather` is of. */
  dusk: number;
  gather: XY | undefined;
  /** Marks whole at the server's start whose save does not say since which Dusk. */
  unknown: MarkId[];
  /** The Waystone's courses as last looked at (-1: not yet), and the day the last of them was finished (not saved: a restart forgets it). */
  courses: number;
  courseDay: number;
  /** The Dusk whose supper is on or over, whether it was held, what the pages are told of it, and when its names are read (Infinity: they were, or never will be). */
  supper: { dusk: number; held: boolean; wire?: SupperWire; readAt: number };
  /** After an error a part of the second is not tried before this. */
  rest: Record<Part, number>;
}
type Part = 'parcels' | 'supper' | 'wire';
const STATES = new WeakMap<Game, State | null>();

/** The realm's own (null: no town with residents here). */
function stateOf(g: Game): State | null {
  let st = STATES.get(g);
  if (st === undefined) {
    const town = bigOf(g) ? residentsTown(g) : null;
    st = town && {
      town, hearth: town.plan.plots.find((p) => p.service === 'hearth')?.door ?? town.plan.arrive, lands: '', found: NONE, wire: null, told: null,
      min: -1, madeAt: -Infinity, seen: '', dusk: NaN, gather: undefined, unknown: [], courses: -1, courseDay: NaN,
      supper: { dusk: NaN, held: false, readAt: Infinity }, rest: { parcels: -Infinity, supper: -Infinity, wire: -Infinity },
    };
    STATES.set(g, st);
  }
  return st;
}

/** Before anyone plays: the open lands are read and the first wire is made. Without it the wire has nothing of STILL,
 * and with no `posts` no parcel can be taken: it comes before the first page, op and tick. */
export function prepareTown(g: Game): void {
  const st = stateOf(g);
  if (!st) return;
  found(g);
  st.unknown = MARK_IDS.filter((id) => g.s.town?.marks[id].first !== undefined && g.s.town.marks[id].dusk === undefined);
  setTownWire(g, makeTownWire(g));
}

// ------------------------------------------------------------------------------------------------ the wire
const frozen = <T>(v: T): T => {
  if (typeof v === 'object' && v !== null && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v)) frozen(x);
  }
  return v;
};

/** What `gather` and the supper hang on: the last Dusk begun, or the next from DUSK_LEAD_MS before it (its number), and when it begins, in game time. */
function duskOf(g: Game): { n: number; at: number } {
  const wall = g.wallClock();
  const n = Math.floor((wall + DUSK_LEAD_MS) / DAY_CYCLE_MS - DUSK_AT);
  return { n, at: g.now - (wall - (n + DUSK_AT) * DAY_CYCLE_MS) / 1000 };
}

/** Beside the thing: the gate from inside, the stalls, the lamps by the well, the Waystone before the Mason's Yard. */
function placeOf(st: State, what: MarkId | 'waystone'): XY {
  const { plan } = st.town;
  if (what === 'gate') {
    const at = plan.gates.find((p) => p.id === 'bridge')?.at ?? plan.arrive;
    return [at[0] - 4 * Math.sign(at[0]), at[1]];
  }
  if (what === 'waystone') {
    const door = plan.plots.find((p) => p.service === 'mason_yard')?.door ?? plan.arrive;
    return [door[0], door[1] + 1];
  }
  return what === 'awnings' ? plan.meet.cartmarket : plan.meet.well;
}

/**
 * Where they all go on the Dusk that begins at game time `at`: the well on a season's first; beside a mark on the day of its
 * first mending (a worn one topped up moves nobody, or a few goods a day would), or the Waystone a course was laid on.
 * A mark finished once that Dusk was settled waits for the next, over a restart too (`MarkSave.dusk`).
 */
function gatherAt(g: Game, st: State, { n, at }: { n: number; at: number }): XY | undefined {
  if ((at - seasonAt(at).start) * 1000 < DAY_CYCLE_MS) return st.town.plan.meet.well;
  const day = realmDay(at);
  if (st.courseDay === day) return placeOf(st, 'waystone');
  const raised = raisingSpot(g, at);
  if (raised) return raised;
  const mended = MARK_IDS.find((id) => {
    const m = g.s.town?.marks[id];
    return m?.first === day && (m.dusk ?? n) < n;
  });
  return mended && placeOf(st, mended);
}

/** Writes on a mark made whole since the last look which Dusk was settled then; on one of no known date, the one that is on. */
function dateMarks(g: Game, st: State, dusk: { n: number; at: number }): void {
  for (const id of MARK_IDS) {
    const m = g.s.town?.marks[id];
    if (!m || m.first === undefined || m.dusk !== undefined) continue;
    if (!Number.isNaN(st.dusk)) m.dusk = st.dusk;
    else m.dusk = st.unknown.includes(id) && g.now >= dusk.at ? dusk.n : dusk.n - 1;
  }
}

function beastsOf(g: Game, st: State): [string, BeastState][] {
  const away = new Map((g.world as unknown as RealmGameWorld).savedTimers(undefined, g.now).elites);
  return st.found.lairs.map(([id, rid]) => {
    // (as the world finds a saved timer: by its number, else by its chunk)
    let back = away.get(rid);
    if (back === undefined) for (const [k, t] of away) if (k >> 8 === rid >> 8 && !st.found.lairs.some((l) => l[1] === k)) back = t;
    return [id, back === undefined ? 1 : back - g.now <= DUE_S ? 2 : 0];
  });
}

/** How many adventurers and players stand at the Hearth. */
function headsOf(g: Game, st: State): number {
  const x = st.town.x + st.hearth[0] + 0.5;
  const y = st.town.y + st.hearth[1] + 0.5;
  let n = 0;
  const count = (p: { x: number; y: number }) => void (Math.abs(p.x - x) <= HEARTH_R && Math.abs(p.y - y) <= HEARTH_R && n++);
  if (g.sim.folk) for (const a of g.sim.online()) count(a);
  for (const a of g.roster) count(charOf(g, a));
  return n;
}

/** The wire of now, frozen; the same object until something in it changed. `minute`: what is told once a minute is counted anew. */
export function makeTownWire(g: Game, minute = true): TownWire {
  const st = stateOf(g);
  if (!st) return { beasts: [], pot: [0, []], marks: [], heads: 0, news: [], fair: {} };
  const was = st.wire;
  const town = g.s.town ?? newTown();
  const news = (g.sim.folk?.news ?? []).filter((r) => g.now - r.t < NEWS_LIFE).slice(-NEWS_KEEP);
  const now: TownWire = {
    beasts: was && !minute ? was.beasts : beastsOf(g, st),
    pot: [Math.floor(town.pot.pts + 1e-6), slateOf(town, realmDay(g.now))],
    marks: MARK_IDS.map((id) => {
      const m = town.marks[id];
      const names = m.names.slice(0, 8).map(([name]) => name);
      return m.last ? [id, Math.floor(m.pts + 1e-6), stageOf(id, m.pts), names, m.last] : [id, Math.floor(m.pts + 1e-6), stageOf(id, m.pts), names];
    }),
    heads: was && !minute ? was.heads : headsOf(g, st),
    news: news.map((r) => ({ ...r, t: Math.round(r.t), who: r.who.slice() })),
    fair: was && !minute ? was.fair : Object.fromEntries(FAIR_MATS.filter((m) => town.fair[m] !== undefined).map((m) => [m, Math.round(town.fair[m] * 100) / 100])),
  };
  if (st.gather) now.gather = st.gather;
  if (town.parcels?.length) now.parcels = parcelRows(g);
  if (st.supper.wire) now.supper = st.supper.wire;
  const thanks = thanksRows(town);
  if (thanks) now.thanks = thanks;
  // (told before they were read, a page would take a good to grow nowhere)
  if (st.lands) for (const k of STILL) (now as unknown as Record<string, unknown>)[k] = st.found[k];
  let same = !!was && Object.keys(now).length === Object.keys(was).length;
  for (const k of was ? (Object.keys(now) as (keyof TownWire)[]) : []) {
    const known = st.told === st.found && (STILL as readonly string[]).includes(k);
    if (known || JSON.stringify(now[k]) === JSON.stringify(was![k])) (now as unknown as Record<string, unknown>)[k] = was![k];
    else same = false;
  }
  st.told = st.found;
  if (same) return was!;
  return (st.wire = frozen(now));
}

// ------------------------------------------------------------------------------------------------ the tick
/** The realm's minute in what the town remembers; nothing while it remembers nothing. */
function minuteOf(g: Game): void {
  const { town, market } = g.s;
  if (!town) return;
  // (a day nobody came to the realm has no wear)
  if (g.roster.length)
    for (const id of markWear(town, realmDay(g.now))) markTurned(g, id, 'worn');
  fairStep(town, (mat) => {
    const h = market.history[mat];
    return h?.length && h[h.length - 1].t >= g.now - 3600 ? avgPrice(market, mat, g.now) : undefined;
  });
}

/**
 * The evening at the Hearth: held as a Dusk begins (not in its lead), told until Night, its names read SUPPER_READ seconds in,
 * once. A server started in the midst of a Dusk holds it if nobody has (else it tells of the evening again, without a name), and
 * reads it if that hour has not gone by. A realm nobody ever gave in has no record of its town, and an evening makes none.
 */
function supperTick(g: Game, st: State): void {
  const { n, at } = duskOf(g);
  const s = st.supper;
  if (g.now < at || g.now >= at + ((NIGHT_AT - DUSK_AT) * DAY_CYCLE_MS) / 1000) return void (s.wire = undefined);
  if (s.dusk !== n) st.supper = { dusk: n, held: false, readAt: g.now < at + SUPPER_READ ? at + SUPPER_READ : Infinity };
  const eve = st.supper;
  if (!eve.held) {
    const began = Math.floor(at);
    const { town } = g.s;
    eve.wire = (town && holdSupper(g, n, began)) ?? { at: began, look: supperLook(bowlsIn(town?.pot.pts ?? 0)), names: [] };
    eve.held = true;
    duskRaising(g, began); // (after the supper: its guests are sat)
  }
  if (g.now < eve.readAt) return;
  eve.readAt = Infinity;
  serveSupper(g, { x: st.town.x + st.hearth[0] + 0.5, y: st.town.y + st.hearth[1] + 0.5 });
}

/** The minute's wear and prices, and a new wire when it is due. */
function wireTick(g: Game, st: State): void {
  const min = Math.floor(g.now / 60);
  const minute = min !== st.min;
  if (minute) {
    st.min = min;
    minuteOf(g);
    if (st.lands) found(g);
  }
  const { town } = g.s;
  const courses = coursesDone(g.s, WAYSTONE);
  if (st.courses >= 0 && courses > st.courses) st.courseDay = realmDay(g.now);
  st.courses = courses;
  const news = g.sim.folk?.news;
  let seen = `${town ? `${town.pot.pts} ${town.pot.by[0]} ${MARK_IDS.map((id) => town.marks[id].pts).join()}` : ''} ${news?.[news.length - 1]?.id ?? 0} ${courses} ${st.supper.wire?.at} ${thanksCount(town)}`;
  for (const p of town?.parcels ?? []) seen += ` ${p.id}${p.who ? 't' : ''}`;
  const dusk = duskOf(g);
  dateMarks(g, st, dusk);
  if (!minute && seen === st.seen && dusk.n === st.dusk) return;
  st.seen = seen;
  if (dusk.n !== st.dusk) (st.dusk = dusk.n), (st.gather = gatherAt(g, st, dusk));
  setTownWire(g, makeTownWire(g, minute));
}

const PARTS: readonly [Part, (g: Game, st: State) => void][] = [
  ['parcels', (g, st) => parcelsTick(g, st.found.posts)],
  ['supper', supperTick],
  ['wire', wireTick],
];

/**
 * After each tick of the realm's game (the keeper acting), once a second: the parcels, the supper, then the wire, which is new
 * once a minute, a second at most after a gift, a bowl, a mark, a parcel, a quest's thanks or a row of news, and as a Dusk is about to begin.
 * An error in one of the three rests that one a minute (the last wire stands), and is thrown on once the others are done (the
 * caller says it in the log).
 */
export function townTick(g: Game): void {
  const st = stateOf(g);
  if (!st || (g.now - st.madeAt < 1 && Math.floor(g.now / 60) === Math.floor(st.madeAt / 60))) return;
  st.madeAt = g.now;
  const errors: unknown[] = [];
  for (const [part, work] of PARTS) {
    if (g.now < st.rest[part]) continue;
    try {
      work(g, st);
    } catch (e) {
      st.rest[part] = g.now + 60;
      errors.push(e);
    }
  }
  if (errors.length > 1) throw new AggregateError(errors, errors.map((e) => (e as Error)?.message ?? e).join('; '));
  if (errors.length) throw errors[0];
}
