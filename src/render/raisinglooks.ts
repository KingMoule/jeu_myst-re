import { hash2 } from '../core/rng';
import type { Game } from '../game/game';
import { crewSpot, haulSpots, heave, heaveNo, hoisted, tug } from '../game/raising';
import { ROPE_HANDS, type HaulSpot } from '../game/ropes';
import { seasonSave, type SeasonRaise } from '../game/seasonsave';
import { seasonSite } from '../game/worksite';
import { ropersOf } from '../net/folkview';
import type { CroftHost } from './homestead';
import { SEASON_PAL, type Badge, type Drawable, type InView } from './seasonlooks';
import { fromMatrix } from './sprites';
import type { VoxelOpts } from './three/voxel';

/**
 * A raising as it is drawn (docs/design/works2.md section 7): sheer-legs before the work, the course climbing in its sling heave by heave,
 * a rope from their head to each team and to the player who holds one, dust and a thud on the beat, a cloud as it goes up. Read
 * from what a page knows (the raising, who stands at which place), so solo and the realm draw it alike. The work itself: seasonlooks.ts.
 */
const NONE: Drawable[] = [];
const PX = 1 / 16;

// ---- the pictures, painted once
const LEGS_W = 46;
const LEGS_H = 46;
/** Two spars that cross under a lashing, a lantern at the head. */
function legsRows(): string[] {
  const rows = Array.from({ length: LEGS_H }, () => Array<string>(LEGS_W).fill('.'));
  const mid = LEGS_W / 2;
  for (let y = 0; y < LEGS_H; y++) {
    const off = Math.round(((y - 5) / (LEGS_H - 6)) * (mid - 3));
    const ring = y > 12 && y % 11 === 0;
    for (const [side, cols] of [[-1, 'Ww'], [1, 'wv']] as const)
      for (let i = 0; i < 2; i++) {
        const x = mid - 1 + side * off + i;
        if (x >= 0 && x < LEGS_W) rows[y][x] = ring ? 'r' : cols[i];
      }
  }
  const put = (x: number, y: number, s: string) => [...s].forEach((c, i) => c !== '.' && (rows[y][x + i] = c));
  put(mid - 3, 4, 'rrrrrr');
  put(mid - 2, 5, 'rrrr');
  put(mid - 3, 6, 'rrrrrr');
  return rows.map((r) => r.join(''));
}
/** What hangs in the sling, by the stage it is for: dressed stone, beams, the crown's own piece in its cloth. */
const COURSES: readonly (readonly string[])[] = [
  ['......rr......', '....rr..rr....', '..rr......rr..', 'SSSrSSsSSSrSSs', 'SssrskSssSrssk', 'sskrkksskkrkkd', 'SSsrSSSSsSrSSs', 'skkrsskkkkrkkd'],
  ['......rr......', '....rr..rr....', '..rr......rr..', 'PPPrPPPPPPrPPP', 'pppnppppppnppp', 'WWWrWWWWWWrWWW', 'wwwrwwwwwwrwww', 'vvvvvvvvvvvvvv'],
  ['......rr......', '....rrBBrr....', '..rr.BBBB.rr..', '..YYYrYYrYYy..', '.YYyYrYyrYyyy.', '.YxxxrxxrxxxY.', '.YYyyrYyrYyyy.', 'WWWWWWWWWWWWWw'],
];
const COURSE_W = 14;
/** The lift of the course: how high its foot may come, in pixels. */
const LIFT = 27;
/** The rope's head: the lashing, in pixels over the ground. */
const HEAD = LEGS_H - 5;

const LEGS_VOX: VoxelOpts = { maxHalf: 1, flat: true };
const COURSE_VOX: VoxelOpts = { maxHalf: 4, flat: true, air: true };
const ROPE_VOX: VoxelOpts = { maxHalf: 1, flat: true, ao: false, crease: false, air: true };
const legsPic = () => fromMatrix('raising:legs', legsRows, SEASON_PAL);
const bare = (n: number, w: number): string[] => Array.from({ length: n }, () => '.'.repeat(w));

const COURSE_PICS: HTMLCanvasElement[][] = [[], [], []];
/** The course `up` pixels off the ground, with its rope to the head. */
const coursePic = (kind: number, up: number): HTMLCanvasElement =>
  (COURSE_PICS[kind][up] ??= fromMatrix(
    `raising:course:${kind}:${up}`,
    () => [...Array.from({ length: Math.max(0, HEAD - up - COURSES[kind].length) }, () => '......rr......'), ...COURSES[kind], ...bare(up, COURSE_W)],
    SEASON_PAL,
  ));
const BEADS: HTMLCanvasElement[] = [];
/** A bit of rope, its height in steps of two pixels. */
const beadPic = (step: number): HTMLCanvasElement => (BEADS[step] ??= fromMatrix(`raising:rope:${step}`, () => ['rr', 'pp', ...bare(step * 2, 2)], SEASON_PAL, 'rgba(0,0,0,0)'));

// ---- the frame's own state, filled in anew: nothing is made while it runs
const TEAMS = 6;
const PER_TEAM = 4;
/** Other players' ropes, one each (a realm has sixteen seats); the last rope is this page's own player's. */
const MATES = 15;
const OWN = TEAMS + MATES;
const ROPES = OWN + 1;
const HANDS = 9;
let host: CroftHost;
let cx = 0;
let cy = 0;
let up = 0;
let kind = 0;
let pull = 0;
/** Hands on each rope from the work outwards: x, y of each. */
const handX = new Float32Array(ROPES * PER_TEAM);
const handY = new Float32Array(ROPES * PER_TEAM);
const hands = new Uint8Array(ROPES);

/** A run of rope from (x0, y0, h0) to (x1, y1, h1), heights in pixels; it sags by `sag` pixels. */
function run(x0: number, y0: number, h0: number, x1: number, y1: number, h1: number, sag: number) {
  const n = Math.max(2, Math.ceil(Math.max(Math.hypot(x1 - x0, y1 - y0), Math.abs(h1 - h0) * PX) / 0.12));
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const h = h0 + (h1 - h0) * k - sag * 4 * k * (1 - k);
    const step = Math.max(0, Math.round(h / 2));
    // (what the step leaves over is made good on the ground in 2D, where up is only further up the page)
    host.draw(beadPic(step), x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + (host.three ? 0 : (step * 2 - h) * PX), ROPE_VOX);
  }
}
const LEGS: Drawable = {
  y: 0,
  f() {
    host.draw(coursePic(kind, up), cx, cy, COURSE_VOX);
    host.draw(legsPic(), cx, cy + 0.12, LEGS_VOX);
    if (host.night > 0.05) host.light(cx, cy + 0.2, 1.3, (host.three ? 0.4 : 0.9) * host.night, false);
  },
};
const LINES: Drawable[] = Array.from({ length: ROPES }, (_, rope) => ({
  y: 0,
  f() {
    let x = cx;
    let y = cy + 0.12;
    let h = HEAD;
    for (let i = 0; i < hands[rope]; i++) {
      const j = rope * PER_TEAM + i;
      run(x, y, h, handX[j], handY[j], HANDS, i ? 0 : 5 * (1 - pull));
      x = handX[j];
      y = handY[j];
      h = HANDS;
    }
  },
}));
const SHOWN: Drawable[] = [];
/** While the player is at the work of a raising: does `hides` say so of the feet of anyone who hauls? (2D: a roof before the ropes turns see-through for them all, as for the player.) */
export function hidesHands(hides: (x: number, y: number) => boolean): boolean {
  if (!SHOWN.length || !near) return false;
  for (let rope = 0; rope < ROPES; rope++)
    for (let j = 0; j < hands[rope]; j++) if (hides(handX[rope * PER_TEAM + j], handY[rope * PER_TEAM + j])) return true;
  return false;
}
/** The player stands within reach of the ropes this frame. */
let near = false;
/** How many have hold of a rope this frame. */
let there = 0;
/** One at (x, y) by place `s` has hold of its rope; the ropes are filled from the work outwards. */
function hold(s: HaulSpot, x: number, y: number) {
  if (hands[s.rope] >= PER_TEAM) return;
  const j = s.rope * PER_TEAM + hands[s.rope]++;
  handX[j] = x - s.dx * 0.25;
  handY[j] = y - s.dy * 0.25;
  there++;
}
/** A player at (x, y) with a rope to themselves. */
function alone(rope: number, x: number, y: number) {
  hands[rope] = 1;
  handX[rope * PER_TEAM] = x;
  handY[rope * PER_TEAM] = y;
  there++;
}

// ---- the beat, heard and seen once
let last: SeasonRaise | null = null;
let lastGame: Game | null = null;
let beat = -1;
/** How far off the thud of the course is still heard, in tiles. */
const HEARD = 10;

function dust(g: Game, n: number, wide: number, salt: number, big: boolean) {
  for (let i = 0; i < n; i++) g.addFx('stonedust', cx + (hash2(i, salt, 7177) - 0.5) * wide, cy + (hash2(i, salt, 7178) - 0.6) * 0.9, big ? '#d8ccb0!' : '#cbbf9f');
}

/** Each frame, right after `drawSeasonWork`. */
export function drawRaising(g: Game, h: CroftHost, inView: InView, _badge: Badge): Drawable[] {
  SHOWN.length = 0;
  if (g.delve) return NONE;
  const w = seasonSave(g);
  const r = w?.raise ?? null;
  if (!r && !last) return NONE;
  const at = seasonSite(g);
  if (!w || !at || !inView(at.x, at.y)) {
    last = null;
    return NONE;
  }
  host = h;
  cx = at.x + 0.5;
  cy = at.y + (h.three ? 0.5 : 0.8) + 0.72;
  const heard = Math.hypot(g.p.x - cx, g.p.y - cy) < HEARD;
  if (!r) {
    // it went up this very frame
    if (lastGame === g) {
      dust(g, 14, 3.4, Math.floor(last!.at), true);
      if (heard) g.emit('sfx', 'kilnlog');
    }
    last = null;
    return NONE;
  }
  if (last !== r || lastGame !== g) {
    last = r;
    lastGame = g;
    beat = heaveNo(r, g.now);
  }
  pull = heave(r, g.now);
  up = Math.min(LIFT, Math.round(hoisted(r, g.now) * (LIFT - 4) + pull * 4));
  kind = w.ready > w.raised ? Math.min(2, w.raised) : 1;

  // who has hold of what
  hands.fill(0);
  there = 0;
  if (g.chunked) {
    // the realm's residents have the first places, and the nearest on each rope
    const spots = haulSpots(g);
    const back = tug(r, g.now);
    for (let k = 0; k < ROPE_HANDS.length && k < spots.length; k++) {
      const s = spots[k];
      const w = g.residentAt(ROPE_HANDS[k]);
      if (w && !w.moving && Math.hypot(w.x - s.x, w.y - s.y) < 0.1) hold(s, s.x + s.dx * back, s.y + s.dy * back);
    }
  }
  for (let i = 0; i < r.crew.length; i++) {
    const s = crewSpot(g, i);
    const a = g.sim.byId(r.crew[i]);
    if (s && a && a.online && a.hp > 0 && Math.hypot(a.x - s.x, a.y - s.y) <= 0.9) hold(s, a.x, a.y);
  }
  const mates = ropersOf(g);
  for (let i = 0; i < mates.length && i < MATES; i++) alone(TEAMS + i, mates[i].x, mates[i].y);
  near = Math.hypot(g.p.x - cx, g.p.y - cy) < 6;
  if (near && r.ropes.includes(g.actor.ref)) alone(OWN, g.p.x, g.p.y);

  // the end of each heave: the course settles in its sling
  const n = heaveNo(r, g.now);
  if (n !== beat) {
    beat = n;
    if (n > 0 && there > 0) {
      if (n % 2 === 0) dust(g, 2, 1.6, n, false);
      if (heard && n % 2 === 0) g.emit('sfx', 'kilnlog');
    }
  }

  LEGS.y = at.y + 0.5 + 0.86;
  SHOWN.push(LEGS);
  for (let rope = 0; rope < ROPES; rope++) {
    if (!hands[rope]) continue;
    const d = LINES[rope];
    d.y = Math.max(LEGS.y, handY[rope * PER_TEAM + hands[rope] - 1]) + 0.02;
    SHOWN.push(d);
  }
  return SHOWN;
}
