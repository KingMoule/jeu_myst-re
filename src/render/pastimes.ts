// What adventurers at rest in the starting town do with themselves: sit on their own pack, warm their hands at a fire,
// lean on a wall, show each other a find, read a notice, stretch. A picture only: the sim tells who stands where, and
// nothing here is rolled, saved or sent (two players may see the same person at different things).
//
// Who rests, and where: on the shared realm the tiles of the drawn town's meeting spots (`TownPlan.meet`; the counters'
// lines are not among them), in the solo town whoever idles there. Never a player, nor anybody in this player's company.
// The renderer asks `spotAt` then `at` for one who stands still, draws picture `r.frame` of them (figures.ts) and bends it
// by `bear`. One record a person, made once; no list is made in a frame.
import { hash2 } from '../core/rng';
import type { TownPlan, XY } from '../data/towns/types';
import type { Game } from '../game/game';
import type { AgentState } from '../game/state';
import { residentsTown } from '../game/townkit';
import { T } from '../game/world';
import { grow, type Pose } from './bodylang';
import { BACKED, BACK_CHEERING, CHEERING, LEANING, PERCHED, READING, SEATED, SHOWING, SITTING, STRETCHING, SUPPING, WARMING } from './figures';
import { fromMatrix } from './sprites';

export type Pastime = 'stand' | 'look' | 'show' | 'warm' | 'sit' | 'ground' | 'lean' | 'read' | 'stretch'
  // on a seat of the town's; before the notice board, and an arm out to it; at the Hearth's table: at ease, eating, a cup up
  | 'bench' | 'board' | 'point' | 'table' | 'sup' | 'cup';
const FRAME: Record<Pastime, number> = { stand: 0, look: 0, show: SHOWING, warm: WARMING, sit: PERCHED, ground: SITTING, lean: LEANING, read: READING, stretch: STRETCHING, bench: SEATED, board: 0, point: SHOWING, table: SEATED, sup: SUPPING, cup: CHEERING };
/** Seconds each lasts, from and to. */
const LASTS: Record<Pastime, readonly [number, number]> = { stand: [4, 9], look: [5, 9], show: [5, 9], warm: [14, 34], sit: [30, 75], ground: [30, 75], lean: [18, 45], read: [9, 20], stretch: [2.4, 2.4], bench: [40, 100], board: [7, 16], point: [2.2, 3.6], table: [3, 8], sup: [6, 12], cup: [2.4, 3.6] };
/** Their hands are free for their weapon and shield only while they just stand. */
export const handsFree = (k: Pastime) => k === 'stand' || k === 'look';
export const seated = (k: Pastime) => k === 'sit' || k === 'ground' || k === 'bench' || atTable(k);
const atTable = (k: Pastime) => k === 'table' || k === 'sup' || k === 'cup';

/** Somewhere to sit that stands there already: a bench, a step, a low wall, a place at a table. */
export interface Seat {
  /** No two sit on one: whoever came first has it. */
  id: number;
  /** From the middle of the tile they stand on to where they are drawn sitting, and how high up (a wall: their feet hang behind it). */
  dx: number;
  dy: number;
  up?: number;
  /** They face away from us. */
  back?: boolean;
  /** The Hearth's supper: which way the table's middle is. */
  table?: 1 | -1;
}

/** What a tile offers one who rests on it. */
export interface Spot {
  /** The way to a fire within reach (tiles across; its row matters little), NaN: none. */
  fire: number;
  /** Something to lean on: to their left (-1), right (1), behind them (2), nothing (0). */
  wall: -1 | 0 | 1 | 2;
  seat?: Seat;
  /** The way to the notice board they stand before (tiles across). */
  board?: number;
}

export interface Rest {
  /** Their own number: no two keep the same time. */
  n: number;
  x: number;
  y: number;
  kind: Pastime;
  from: number;
  until: number;
  face: 1 | -1;
  /** Whom they turn to. */
  mate: Rest | null;
  /** What they have done so far (a count), and which find is in their hand. */
  turns: number;
  find: number;
  /** How far from their tile's middle they are drawn (eased), and are to be. */
  ox: number;
  oy: number;
  tx: number;
  ty: number;
  wall: Spot['wall'];
  /** What they sit on, while they do. */
  seat: Seat | null;
  seen: number;
  listed: boolean;
}

/** One who arrives stands a moment first (s, from and to). */
const ARRIVES = [1.2, 4] as const;
/** Two this near (tiles), and beside rather than behind each other, may turn to each other. */
const NEAR = 2.3;
const BESIDE = 0.6;
const FIRE_REACH = 2.3;
const AWAY = 0.5;
const WAY = 0.3;

/**
 * Fire baskets by the meeting spots, in tiles from the starting town's middle: on grass and yard beside the paving, where
 * nobody is sent to stand. Lit from dusk to dawn, and all day in winter. The second is the Hearth's: away while the supper is laid.
 */
export const FIRES: readonly XY[] = [[2, -22], [-3, 18], [7, 25], [6, 28], [-29, 26]];
const HEARTH_FIRE = 1;
/** How far from a meeting spot's middle one may stand (realm/folk.ts `MEET_R`). */
const MEET_R = 2;

/** Is this tile, counted from the town's middle, one of a meeting spot's? */
export function atMeeting(plan: TownPlan, dx: number, dy: number): boolean {
  for (const id in plan.meet) if (Math.abs(plan.meet[id][0] - dx) <= MEET_R && Math.abs(plan.meet[id][1] - dy) <= MEET_R) return true;
  return false;
}

/**
 * The town's own seats beside the tiles where people rest, by that tile (from the town's middle): what stands there, not
 * something set down for them. A thing that moves in the plan or the kit moves here (tests/pastimes.test.ts looks).
 * - the hedge school's bench, on Linen Lane; the sawyers' bench by the Workbench;
 * - the yard wall behind the Hearth: over it, their back to us;
 * - the Ledger Steps: every tile of the two upper ones, looking down them, the lower ones between the upper.
 */
export const TOWN_SEATS: ReadonlyMap<string, Seat> = new Map<string, Seat>([
  ['-25,24', { id: 1, dx: -0.55, dy: -0.12 }],
  ['9,14', { id: 2, dx: -0.1, dy: -0.72 }],
  ['-7,17', { id: 3, dx: -0.2, dy: 0.42, up: 0.2, back: true }],
  ...[-22, -21].flatMap((y, j) => [-2, -1, 0, 1].map((x, i): [string, Seat] => [`${x},${y}`, { id: 4 + j * 4 + i, dx: j * 0.4 - 0.2, dy: 0.2 }])),
]);

/** From the notice board's middle, one who reads it stands this near it (tiles across), on the rows before it. */
const BOARD_REACH = 1.6;
function boardFrom(bx: number, by: number, w: number, x: number, y: number): number | undefined {
  const d = bx + w / 2 - (x + 0.5);
  return (y === by + 1 || y === by) && Math.abs(d) <= BOARD_REACH ? d : undefined;
}

/** What there is to do on tile (x, y) of `g`'s world, or null: it is no place to rest. `lit`: the fires burn. */
export function spotOn(g: Game, x: number, y: number, lit: boolean, supper: boolean): Spot | null {
  const w = g.world;
  const town = residentsTown(g);
  let fire = NaN;
  let seat: Seat | undefined, board: number | undefined;
  if (town) {
    const dx = x - town.x, dy = y - town.y;
    seat = TOWN_SEATS.get(`${dx},${dy}`);
    const b = town.plan.props.find((p) => p.id === 'contract_board')?.rect;
    if (b) board = boardFrom(b[0], b[1], b[2], dx, dy);
    if (!seat && board === undefined && !atMeeting(town.plan, dx, dy)) return null;
    if (lit)
      for (let i = 0; i < FIRES.length; i++) {
        if (i === HEARTH_FIRE && supper) continue;
        const fx = FIRES[i][0] - dx, fy = FIRES[i][1] - dy;
        if (Math.hypot(fx, fy) <= FIRE_REACH) fire = fx;
      }
  } else if (w.towns || !w.inTown(x, y)) return null;
  else {
    const b = w.stations?.find((s) => s.id === 'contracts');
    if (b) board = boardFrom(b.bx, b.by, b.w, x, y);
  }
  const stands = (ax: number, ay: number) => {
    const t = w.tile(ax, ay);
    return !w.walkable(ax, ay) && t !== T.WATER && t !== T.DEEP;
  };
  return { fire, wall: stands(x, y - 1) ? 2 : stands(x + 1, y) ? 1 : stands(x - 1, y) ? -1 : 0, seat, board };
}

export class Pastimes {
  private readonly rests = new WeakMap<object, Rest>();
  /** Those at rest in view: seen this frame or a moment ago. */
  private readonly here: Rest[] = [];
  private spots = new Map<number, Spot | null>();
  private asked: Game | null = null;
  private lit = false;
  private supper = false;
  calm = false;

  /** A frame begins, at `t` of the picture's seconds. */
  frame(t: number, lit: boolean, supper: boolean, calm: boolean) {
    this.calm = calm;
    if (lit !== this.lit || supper !== this.supper) {
      this.lit = lit;
      this.supper = supper;
      this.spots.clear();
    }
    let n = 0;
    for (const r of this.here) {
      if (t - r.seen < AWAY && t >= r.seen) this.here[n++] = r;
      else r.listed = false;
    }
    this.here.length = n;
  }

  /** Where they stand, as a place to rest (kept by tile). */
  spotAt(g: Game, a: AgentState): Spot | null {
    // (in the solo town they stand where their errand is, too: only who has none rests, and no company or gathering waits for)
    if (!g.world.towns && (a.task.kind !== 'idle' || a.task.ref)) return null;
    const x = Math.floor(a.x), y = Math.floor(a.y), k = y * g.world.mapW + x;
    if (g !== this.asked || this.spots.size > 600) ((this.asked = g), this.spots.clear());
    let s = this.spots.get(k);
    if (s === undefined) this.spots.set(k, (s = spotOn(g, x, y, this.lit, this.supper)));
    return s;
  }

  /** The one resting at (x, y) this frame, at something of their own. `seed` (0..1) is theirs, `dt` the frame's seconds. */
  at(o: object, seed: number, x: number, y: number, spot: Spot, t: number, dt: number): Rest {
    const r = this.rests.get(o) ?? this.meet(o);
    if (r.n < 0) r.n = Math.floor(seed * 1e6);
    const back = !(t - r.seen < AWAY && t >= r.seen);
    r.x = x;
    r.y = y;
    // `walked` saw them on their way here: they have just come. Else they come into view in the middle of something.
    const came = back && r.until === 0;
    r.seen = t;
    if (!r.listed) ((r.listed = true), this.here.push(r));
    if (came) this.take(r, 'stand', t, ARRIVES[0] + (ARRIVES[1] - ARRIVES[0]) * this.roll(r));
    else if (back) {
      this.next(r, spot, t);
      r.until = t + (r.until - t) * (0.15 + 0.85 * this.roll(r));
      r.from = t - 9;
      this.giveWay(r, spot);
      r.ox = r.tx;
      r.oy = r.ty;
      // (the yard laid or cleared under them, too: what they sat on is no longer theirs)
    } else if (t >= r.until || (r.seat ? r.seat !== spot.seat : !!spot.seat?.table && r.kind !== 'stand') || (r.kind === 'look' && r.mate && t - r.mate.seen > AWAY)) this.next(r, spot, t);
    this.giveWay(r, spot);
    this.ease(r, dt);
    return r;
  }

  /** How far from their tile this one is drawn; null: never seen at rest. */
  readonly aside = (o: object): Rest | null => this.rests.get(o) ?? null;

  private meet(o: object): Rest {
    const r: Rest = { n: -1, x: 0, y: 0, kind: 'stand', from: -9, until: -9, face: 1, mate: null, turns: 0, find: 0, ox: 0, oy: 0, tx: 0, ty: 0, wall: 0, seat: null, seen: -9, listed: false };
    this.rests.set(o, r);
    return r;
  }

  /**
   * They are not at rest (they walk, fight, work): what is left of a lean against a wall is let go of. Null: nothing. Who is
   * first seen so is known from then on, or they would be on their seat at one bound as they arrive.
   */
  walked(o: object, dt: number): Rest | null {
    const r = this.rests.get(o) ?? this.meet(o);
    r.until = 0;
    r.seen = -9;
    r.kind = 'stand';
    r.mate = null;
    r.seat = null;
    r.tx = r.ty = 0;
    this.ease(r, dt);
    return r.ox || r.oy ? r : null;
  }

  private ease(r: Rest, dt: number) {
    if (r.ox === r.tx && r.oy === r.ty) return;
    const k = Math.min(1, dt * 7);
    r.ox += (r.tx - r.ox) * k;
    r.oy += (r.ty - r.oy) * k;
    if (Math.abs(r.ox - r.tx) + Math.abs(r.oy - r.ty) < 0.01) ((r.ox = r.tx), (r.oy = r.ty));
  }

  private roll(r: Rest): number {
    return hash2(r.n, r.turns++, 0x51ed);
  }

  private take(r: Rest, kind: Pastime, t: number, lasts: number) {
    r.kind = kind;
    r.from = t;
    r.until = t + lasts;
    r.tx = r.ty = 0;
    r.wall = 0;
    r.seat = null;
  }

  /** Has somebody else this seat? */
  private taken(r: Rest, seat: Seat): boolean {
    for (const o of this.here) if (o !== r && o.seat === seat) return true;
    return false;
  }
  /** Two on one tile, and the other has its seat: this one stands away from it, or one would be drawn in the other. */
  private giveWay(r: Rest, { seat }: Spot) {
    if (!seat || r.seat || r.kind === 'lean') return;
    const other = this.taken(r, seat);
    r.tx = other ? (seat.dx > 0 ? -WAY : WAY) : 0;
    r.ty = other ? (seat.dy > 0 ? -WAY : WAY) : 0;
  }
  private sit(r: Rest, seat: Seat) {
    r.seat = seat;
    r.tx = seat.dx;
    r.ty = seat.dy;
    if (seat.table) r.face = seat.table;
  }

  /** The nearest of those at rest beside them; `free`: only one with nothing better to do. */
  private beside(r: Rest, free: boolean): Rest | null {
    let best: Rest | null = null, bd = NEAR;
    for (const o of this.here) {
      if (o === r || Math.abs(o.x - r.x) < BESIDE || (free && o.kind !== 'stand' && o.kind !== 'read')) continue;
      const d = Math.hypot(o.x - r.x, o.y - r.y);
      if (d < bd) ((bd = d), (best = o));
    }
    return best;
  }

  private next(r: Rest, spot: Spot, t: number) {
    const was = r.kind;
    const listener = this.beside(r, true);
    const fire = !Number.isNaN(spot.fire);
    const seat = spot.seat && !this.taken(r, spot.seat) ? spot.seat : null;
    const kind = seat?.table ? supping(this.roll(r), was) : pick(this.roll(r), was, spot, !!listener, this.calm, !!seat);
    const [a, b] = LASTS[kind];
    this.take(r, kind, t, a + (b - a) * this.roll(r));
    const mate = kind === 'show' ? listener : this.beside(r, false);
    r.mate = mate;
    // to the fire, to whom they are with, or a side of their own
    const own = r.n % 2 ? 1 : -1;
    r.face = fire && Math.abs(spot.fire) > 0.3 && kind !== 'show' && kind !== 'lean' ? (spot.fire < 0 ? -1 : 1) : mate ? (mate.x < r.x ? -1 : 1) : own;
    if (seat && (kind === 'bench' || atTable(kind))) {
      this.sit(r, seat);
      // a cup raised is raised with whoever sits beside them
      if (kind === 'cup' && mate?.seat?.table && mate.kind !== 'cup') {
        const s = mate.seat;
        this.take(mate, 'cup', t, r.until - t + 0.3 * this.roll(mate));
        this.sit(mate, s);
      }
    }
    if (kind === 'board' || kind === 'point') r.face = spot.board! < 0 ? -1 : 1;
    if (kind === 'lean') {
      r.wall = spot.wall;
      if (spot.wall === 2) r.ty = -0.26;
      else ((r.tx = 0.2 * spot.wall), (r.face = spot.wall === 1 ? -1 : 1));
    }
    if (kind === 'show' && mate) {
      r.find = Math.floor(this.roll(r) * FINDS.length);
      this.take(mate, 'look', t, r.until - t + 0.4 + this.roll(mate));
      mate.mate = r;
      mate.face = r.x < mate.x ? -1 : 1;
    }
  }
}

/** The same at the Hearth's table: they eat, sit back a moment, now and then raise their cup. */
export const supping = (u: number, was: Pastime): Pastime => (was === 'sup' ? (u < 0.4 ? 'cup' : 'table') : 'sup');

/** What next, by chance `u` (0..1): by what the place offers, and never the same twice but to stand. */
export function pick(u: number, was: Pastime, spot: Spot, company: boolean, calm: boolean, seat = false): Pastime {
  // (a seat is taken as soon as it is free, and left for a moment only)
  if (seat && was !== 'bench') return 'bench';
  const fire = !Number.isNaN(spot.fire);
  const w = (k: Pastime): number => {
    if ((k === was && k !== 'stand') || (was === 'bench' && (k === 'sit' || k === 'ground'))) return 0;
    switch (k) {
      case 'stand': return 1.6;
      case 'read': return spot.board === undefined ? 1.2 : 0;
      case 'board': return spot.board === undefined ? 0 : 9;
      case 'point': return spot.board === undefined ? 0 : was === 'board' ? 7 : 0;
      case 'stretch': return calm ? 0 : 0.8;
      case 'sit': return was === 'ground' || spot.board !== undefined ? 0 : 2.6;
      // (on the bare ground only by a fire or a wall: not in the middle of a street)
      case 'ground': return was === 'sit' ? 0 : fire ? 2 : spot.wall === 2 ? 1 : 0;
      case 'lean': return spot.wall ? 3 : 0;
      case 'warm': return fire ? 6 : 0;
      case 'show': return company ? 3.4 : 0;
      default: return 0;
    }
  };
  let sum = 0;
  for (const k of KINDS) sum += w(k);
  let at = u * sum;
  for (const k of KINDS) if ((at -= w(k)) < 0) return k;
  return 'stand';
}
const KINDS: readonly Pastime[] = ['stand', 'read', 'stretch', 'sit', 'ground', 'lean', 'warm', 'show', 'board', 'point'];

/** Which picture of them, at `t`: a spoon goes up and down (held at the mouth with reduced motion). */
export function restFrame(r: Rest, t = 0, calm = true): number {
  if (r.seat?.back) return r.kind === 'cup' ? BACK_CHEERING : BACKED;
  if (r.kind === 'sup' && !calm && Math.sin(t * 2.4 + r.n * 0.37) < -0.1) return SEATED;
  return FRAME[r.kind];
}

/** Bends the pose they breathe in (`p`) to what they are at. With reduced motion only what they hold still in is left. */
export function bear(r: Rest, t: number, p: Pose, calm: boolean): Pose {
  const f = r.face, s = r.n * 0.37;
  if (seated(r.kind)) p.lean = 0;
  if (r.kind === 'lean' && r.wall !== 2) p.lean = 0.1 * r.wall;
  if (r.kind === 'warm' || r.kind === 'read') p.lean += 0.045 * f;
  if (r.seat?.up) p.lift += r.seat.up;
  if (calm) return p;
  const age = t - r.from;
  if (r.kind === 'warm') {
    // (now and then they rub their hands)
    if (Math.sin(t * 0.7 + s) > 0.4) p.lean += 0.014 * Math.sin(t * 11);
  } else if (r.kind === 'show') p.lean += f * (0.03 + 0.03 * Math.sin(t * 2.6 + s));
  else if (r.kind === 'sup') {
    // down to the bowl and up again (all there is to see of it from behind)
    grow(p, -0.035 * Math.max(0, -Math.sin(t * 2.4 + s)));
  } else if (r.kind === 'cup') p.lean += 0.03 * Math.sin(t * 5 + s);
  else if (r.kind === 'point') p.lean += f * (0.03 + 0.02 * Math.sin(t * 4 + s));
  else if (r.kind === 'board') {
    // up and down the notices
    p.lean += f * 0.025 * Math.sin(t * 0.8 + s);
  } else if (r.kind === 'look') {
    // a nod
    p.lean += 0.05 * f;
    grow(p, -0.045 * Math.max(0, Math.sin(t * 2.3 + s)) ** 6);
  } else if (r.kind === 'stretch') grow(p, 0.08 * Math.sin(Math.PI * Math.min(1, Math.max(0, age / LASTS.stretch[0]))));
  // from one thing to the next: a short dip
  if (age >= 0 && age < 0.22) grow(p, -0.11 * (1 - age / 0.22));
  return p;
}

// ------------------------------------------------------------------------------------------------ the pictures
/** What is shown round: a lump of ore, a cut stone, a fish, a sprig, a ring. */
const FINDS: readonly { rows: string[]; pal: Record<string, string> }[] = [
  { rows: ['.gG..', 'gGgsg', 'sggGs', '.sss.'], pal: { g: '#d4854a', G: '#ffc890', s: '#7a7078' } },
  { rows: ['.WB..', 'WBBb.', 'BBbb.', '.Bb..'], pal: { W: '#e8fbff', B: '#4fc4ee', b: '#2a7cb8' } },
  { rows: ['.ss..f', 'sSSsff', 'essss.', '.ss.ff'], pal: { s: '#8fb2c8', S: '#d8ecf6', f: '#5f86a2', e: '#22303c' } },
  { rows: ['.p.p.', 'pyply', '.pgp.', '..g..', '..g..'], pal: { p: '#e08ad0', y: '#ffe07a', l: '#e08ad0', g: '#5a9a48' } },
  { rows: ['.rr..', '.rR..', 'g..g.', 'g..g.', '.gg..'], pal: { r: '#e0483a', R: '#ffb0a0', g: '#f0c654' } },
];
export const FIND_KINDS = FINDS.length;
export function findSprite(i: number): HTMLCanvasElement {
  const f = FINDS[i % FINDS.length];
  return fromMatrix(`find:${i % FINDS.length}`, f.rows, f.pal, 'rgba(20,14,10,0.9)');
}

const BASKET = ['k.K.k.K.k', 'kKkKkKkKk', '.kckckck.', '..kkkkk..', '...i.i...', '..i...i..', '.ii...ii.'];
const FIRE_ROWS: string[][] = [
  ['....f....', '..f.F.f..', '..FfWFf..', '.fFWWWFf.', ...BASKET],
  ['...f..f..', '..fF.fF..', '..fFWF...', '.fFWWFFf.', ...BASKET],
  // (out: ash and charred ends)
  ['.........', '.........', '..l...l..', '.aLlaLla.', ...BASKET],
];
/** A fire basket on three legs, its two flickers, and `out`. */
export function fireSprite(frame: number, out: boolean): HTMLCanvasElement {
  const i = out ? 2 : frame & 1;
  return fromMatrix(`prop:meetfire:${i}`, FIRE_ROWS[i], { f: '#ff8a2a', F: '#ffc04a', W: '#fff2c8', k: '#3a322c', K: '#6a5a4c', i: '#2a2420', c: out ? '#54483e' : '#ff7a2c', l: '#4a3c30', L: '#6e5a44', a: '#8a8580' });
}

/** What the renderer lends (its `croftHost`). */
export interface FireHost {
  readonly t: number;
  readonly night: number;
  draw(spr: HTMLCanvasElement, x: number, y: number): void;
  shadow(x: number, y: number, r: number): void;
  light(x: number, y: number, h: number, k: number, fire: boolean): void;
}

/** The fires of the starting town, for the frame's y-sorted list: the same objects every frame. */
export class MeetingFires {
  private things: { x: number; y: number; f: () => void }[] = [];
  private ox = NaN;
  private oy = NaN;
  private lit = false;

  drawables(list: { y: number; f: () => void }[], g: Game, host: FireHost, lit: boolean, supper: boolean, inView: (x: number, y: number) => boolean) {
    const town = residentsTown(g);
    if (!town) return;
    this.lit = lit;
    if (town.x !== this.ox || town.y !== this.oy) {
      this.ox = town.x;
      this.oy = town.y;
      this.things = FIRES.map(([dx, dy], i) => {
        const x = town.x + dx + 0.5, y = town.y + dy + 0.7;
        const f = () => {
          host.shadow(x, y, 0.8);
          host.draw(fireSprite(Math.floor(host.t * 6 + i * 1.7), !this.lit), x, y);
          if (this.lit) host.light(x, y - 0.05, 0.55, 0.85 + 0.12 * Math.sin(host.t * 7 + i * 2), true);
        };
        return { x, y, f };
      });
    }
    for (let i = 0; i < this.things.length; i++) if (!(supper && i === HEARTH_FIRE) && inView(this.things[i].x, this.things[i].y)) list.push(this.things[i]);
  }
}
