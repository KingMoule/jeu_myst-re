// Where the residents of a drawn town are at any moment (docs/design/town/people.md §4, §7): a pure function of the town's
// plan, the wall clock and the season. The server and every page ask it with the same clock, so nothing is sent and nothing
// ticks. Ticket P2. DOM-free; part of the page's bundle, and asked for every body every frame.
import { TOWN_BODIES, type SeatId } from '../../data/townsfolk';
import type { XY } from '../../data/towns/types';
import { DAY_CYCLE_MS, dayPhase } from '../../render/daylight';
import { TOWN_SITE, handSpot } from '../ropes';
import { cellBlocks, insideTown, type Town } from './town';
import { townWays } from './townways';

/** Tiles a second: about half an adventurer's pace. */
export const TOWNSFOLK_PACE = 2.2;
/** A resident sets out for the next part of the day this many seconds late at most (by a hash of the **seat**: the wardens go together). */
export const LATE_MOST = 40;
/** Where their three stretches start (`dayPhase`): Dawn and Day are one, then Dusk, then Night. As daylight.ts's parts. */
export const DAWN_AT = 0.93;
export const DUSK_AT = 0.55;
export const NIGHT_AT = 0.7;

export interface Whereabouts {
  /**
   * An offset from the hub's middle **tile** (x east, y south), in tiles, not whole while walking. A spot (x, y) of the plan is
   * (x, y) here: on the map its body stands at `hub.x + x + 0.5, hub.y + y + 0.5`, as an adventurer in the middle of a tile.
   */
  x: number;
  y: number;
  moving: boolean;
  /** The way they face: along the leg they walk; (0, 1), south, where they stand. */
  fx: number;
  fy: number;
  /** Indoors: not drawn, not clicked. (x, y) is their door. */
  home: boolean;
}

/** The stretches in their order here: Dawn and Day, Dusk, Night. */
const STARTS = [DAWN_AT, DUSK_AT, NIGHT_AT] as const;
const SECONDS = STARTS.map((from, k) => (((STARTS[(k + 1) % 3] - from + 1) % 1) * DAY_CYCLE_MS) / 1000);

/** The walk of one part of a stretch: its points (x, y, x, y...) and how far along the way each one lies. */
interface Leg {
  pts: number[];
  far: number[];
  fromHome: boolean;
  toHome: boolean;
}

/** A body's day as worked out once: how late it runs, and for each stretch the seconds of a part and the walk of each. */
interface Days {
  late: number;
  stretches: { part: number; legs: Leg[] }[];
}

/** By town, by body, then by gathering and weather. */
const DAYS = new WeakMap<Town, Map<string, Map<number, Days>>>();

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** The i-th tile round a gathering where somebody may stand: ring by ring from it, each ring row by row. */
function around(town: Town, at: XY, i: number): XY {
  const { plots, props } = town.plan;
  for (let r = 1; r <= 16; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = at[0] + dx;
        const y = at[1] + dy;
        const c = town.cell(x, y);
        if (c <= 0 || cellBlocks(c) || !insideTown(town, x, y)) continue;
        if (plots.some((p) => p.door?.[0] === x && p.door[1] === y) || props.some((p) => p.stand?.[0] === x && p.stand[1] === y)) continue;
        if (i-- === 0) return [x, y];
      }
  return at;
}

/** The way from one tile to the next by the town's own ways (none where they are the same). */
function walk(town: Town, from: XY, to: XY, fromHome: boolean, toHome: boolean): Leg {
  const points: [number, number][] = [];
  // (a place on a rope is no whole tile: the ways are asked between the tiles, and the last step is to the place itself)
  if (from[0] !== to[0] || from[1] !== to[1]) townWays(town).lead(Math.round(from[0]), Math.round(from[1]), Math.round(to[0]), Math.round(to[1]), 0, 0, points);
  points.push([to[0], to[1]]);
  const pts = [from[0], from[1]];
  const far = [0];
  let [px, py] = from;
  for (const [x, y] of points) {
    const d = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py));
    if (!d) continue;
    pts.push(x, y);
    far.push(far[far.length - 1] + d);
    px = x;
    py = y;
  }
  return { pts, far, fromHome, toHome };
}

function workOut(town: Town, key: string, wet: boolean, gather: XY | undefined): Days {
  const { plan } = town;
  const seat = plan.seats[key];
  const i = TOWN_BODIES.findIndex((b) => b.body.key === key);
  const late = hash(i < 0 ? key : TOWN_BODIES[i].seat) % (LATE_MOST + 1);
  const home = !seat.night;
  const night = home ? plan.plots.find((p) => p.key === seat.home)!.door! : wet ? seat.rain : seat.night!;
  const day = wet ? [seat.rain] : seat.work;
  // (at the season's work the hands have their places on its ropes, and the others keep their shops)
  const rope = handSpot(town, key, gather);
  const work = !!gather && gather[0] === TOWN_SITE[0] && gather[1] === TOWN_SITE[1];
  const dusk: readonly XY[] = rope ? [[rope.x - 0.5, rope.y - 0.5]] : gather && i >= 0 && !work ? [around(town, gather, i)] : seat.dusk;
  const spots = [day, dusk, [night]];
  const stretches = spots.map((list, k) => {
    const before = spots[(k + 2) % 3];
    let from = before[before.length - 1];
    const legs = list.map((to, n) => {
      const leg = walk(town, from, to, k === 0 && n === 0 && home, k === 2 && home);
      from = to;
      return leg;
    });
    return { part: (SECONDS[k] - late) / list.length, legs };
  });
  return { late, stretches };
}

function daysOf(town: Town, key: string, wet: boolean, gather: XY | undefined): Days {
  let bodies = DAYS.get(town);
  if (!bodies) DAYS.set(town, (bodies = new Map()));
  let kept = bodies.get(key);
  if (!kept) bodies.set(key, (kept = new Map()));
  // (a plan is 128 tiles at most: a number names the gathering, so asking makes nothing)
  const code = (gather ? ((gather[1] + 512) * 1024 + gather[0] + 512) * 2 : 0) + (wet ? 1 : 0);
  let days = kept.get(code);
  if (!days) kept.set(code, (days = workOut(town, key, wet, gather)));
  return days;
}

/**
 * Where a body is. `key`: a key of `plan.seats` (TownBody.key). `season`: `seasonAt(now).def.id`. `gather`: `TownWire.gather`.
 * `out`: written and returned when given (the renderer keeps one a body, so a frame makes no object).
 *
 * The day is a list of spots, worked out once per (town, key, season is 'greyrun', gather) and kept:
 * - **day** (DAWN_AT to DUSK_AT): `seat.work`, in the 'greyrun' `[seat.rain]` alone.
 * - **dusk** (DUSK_AT to NIGHT_AT): `seat.dusk`; with a `gather`, that point alone: body i of TOWN_BODIES stands on the i-th
 *   tile round it that is open, inside the outline, no door and no stand, looked for ring by ring from the first (never the
 *   point itself), each ring row by row. At the season's work (`TOWN_SITE`): the hands of ropes.ts at their places on the
 *   ropes (not whole tiles), everybody else at `seat.dusk` as on any evening.
 * - **night** (NIGHT_AT to DAWN_AT): `seat.night` (in the 'greyrun' `seat.rain`), else home: the `door` of the plot whose
 *   **key** is `seat.home`, then `home: true`.
 * A stretch of `n` spots and `T` seconds (DAY_CYCLE_MS) starts `late = hash(seat) % (LATE_MOST + 1)` seconds late, and is
 * parted in n: they set out for spot k at `late + k * (T - late) / n` of it, walk there at TOWNSFOLK_PACE, and stay. They set
 * out from where the part before left them (the last spot of the stretch before; when they were still walking there, from
 * that spot all the same: no leg of this plan is longer than its part). A spot equal to the one before is no walk.
 * The way: `townWays(town).lead(ax, ay, bx, by, 0, 0, points)` gives the points between two tiles, each in plain sight of the
 * one before (nothing in it: a straight line); walk the points one after the other. No other path search.
 * From indoors they step out of the door; `home` turns false as they set out, true as they arrive.
 *
 * Accepted jump: a season that turns in the middle of a stretch puts them at the new season's spot at once (once in three
 * days, two or three tiles for most). `gather` changes as a Dusk begins, when no spot of the stretch before depends on it.
 */
export function whereIs(town: Town, key: string, wallMs: number, season: string, gather?: XY, out?: Whereabouts): Whereabouts {
  const w = out ?? { x: 0, y: 0, moving: false, fx: 0, fy: 1, home: true };
  const days = daysOf(town, key, season === 'greyrun', gather);
  const t = dayPhase(wallMs);
  const k = t >= DUSK_AT && t < NIGHT_AT ? 1 : t >= NIGHT_AT && t < DAWN_AT ? 2 : 0;
  const { part, legs } = days.stretches[k];
  // seconds since they set out on this stretch's first walk (under 0: not yet)
  const since = (((t - STARTS[k] + 1) % 1) * DAY_CYCLE_MS) / 1000 - days.late;
  const n = since < 0 ? 0 : Math.min(legs.length - 1, Math.floor(since / part));
  const { pts, far, fromHome, toHome } = legs[n];
  const gone = (since - n * part) * TOWNSFOLK_PACE;
  const last = far.length - 1;
  w.moving = since >= 0 && gone < far[last];
  if (!w.moving) {
    const end = since < 0 ? 0 : last;
    w.x = pts[2 * end];
    w.y = pts[2 * end + 1];
    w.fx = 0;
    w.fy = 1;
    w.home = since < 0 ? fromHome : toHome;
    return w;
  }
  let i = 1;
  while (far[i] <= gone) i++;
  const len = far[i] - far[i - 1];
  const u = (gone - far[i - 1]) / len;
  const dx = pts[2 * i] - pts[2 * i - 2];
  const dy = pts[2 * i + 1] - pts[2 * i - 1];
  w.x = pts[2 * i - 2] + dx * u;
  w.y = pts[2 * i - 1] + dy * u;
  w.fx = dx / len;
  w.fy = dy / len;
  w.home = false;
  return w;
}

/**
 * The seat whose body is nearest to (x, y) (offsets, as `Whereabouts`), `r` tiles away at most, indoors ones left out; null:
 * nobody. For the click, on the page and on the server (a seat is looked for after a door tile, before a service's front row).
 */
export function seatNear(town: Town, x: number, y: number, r: number, wallMs: number, season: string, gather?: XY): SeatId | null {
  let found: SeatId | null = null;
  let best = r * r;
  for (const { seat, body } of TOWN_BODIES) {
    const w = whereIs(town, body.key, wallMs, season, gather, ASKED);
    const d = (w.x - x) * (w.x - x) + (w.y - y) * (w.y - y);
    if (w.home || d > best) continue;
    found = seat;
    best = d;
  }
  return found;
}
/** `seatNear`'s own, written for one body after the other. */
const ASKED: Whereabouts = { x: 0, y: 0, moving: false, fx: 0, fy: 1, home: true };
