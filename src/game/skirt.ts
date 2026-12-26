/**
 * How a beast gets round something small in its way: a rock, a trunk, a hut, a short corner. A beast walks straight at what it
 * wants and slides along a wall only while it is not square to it; square to it, it used to stand there for good.
 *
 * No path finding: it puts one hand on the wall and follows it, from the middle of a tile to the middle of the next one (so it
 * never cuts a corner), until the way to its goal is clear, or until it is nearer its goal than where it met the wall (what
 * bounds this for a long wall or a deep corner: a number of tiles and of seconds). Then it goes straight again, as always.
 *
 * Not a die is thrown: the side is the one nearer the goal, and an even choice goes by the beast's id (two of a pack part, and
 * come round both ends). Bosses never do it, and what lives in a room of a delve stays in that room. The state is of the moment:
 * it is not saved, and no page is told of it (realm/wire.ts).
 */
import type { Game, Monster } from './game';
import { LEASH_R } from './shares';

/** Off for the tests whose pins are older than this (tests/before-skirt.ts). */
export const SKIRT = { on: true };

/** East, south, west, north. */
const DX = [1, 0, -1, 0] as const;
const DY = [0, 1, 0, -1] as const;
/** The most tiles and seconds along one wall, before it gives that side up. */
const MOST_TILES = 18;
const MOST_S = 10;
/** Having given up: how long it presses straight on before it tries the other side, and how long once both have failed. */
const REST_ONE = 1.5;
const REST_BOTH = 14;
/** It keeps to the side it took if it meets a wall again this soon after. */
const KEEP_S = 2.5;
/** With nothing to chase, only a beast this far from its home goes round things (the stroll about it is as it was). */
const AWAY = 4.5;
/** Not having stepped for this long (it bit, it leapt, it was held), it looks at things afresh. */
const STALE_S = 0.5;

/** What a beast keeps of the wall it is at. Made once for a beast, the first time it is stopped by one. */
export class Skirt {
  /** Whom it goes for ('': its home). */
  ref = '';
  active = false;
  /** The tile it left, the way it heads (0-3), and on which side of it the wall is (+1 or -1). */
  tx = 0;
  ty = 0;
  way = 0;
  hand = 1;
  /** Where it met the wall, and the first tile and heading it took (there again: it has been all the way round). */
  hitX = 0;
  hitY = 0;
  tx0 = 0;
  ty0 = 0;
  way0 = 0;
  tiles = 0;
  until = 0;
  /** When it last stepped; until when it does not try again; how many times running it gave up. */
  at = -99;
  rest = 0;
  fails = 0;
}

/** May it steer onto this tile? */
function open(g: Game, m: Monster, x: number, y: number, chasing: boolean): boolean {
  const w = g.world;
  if (!w.walkable(x, y) || w.safeAt(x + 0.5, y + 0.5)) return false;
  if (chasing) {
    // (never so far that the leash would call it off: half a tile short of it)
    const hx = x + 0.5 - m.homeX;
    const hy = y + 0.5 - m.homeY;
    if (hx * hx + hy * hy > (LEASH_R - 0.5) * (LEASH_R - 0.5)) return false;
  }
  const floor = g.delve?.floor;
  if (floor && floor.world === w) {
    // the room it lives in, and no other tile of the floor
    for (const r of floor.rooms) {
      if (m.homeX >= r.x && m.homeX < r.x + r.w && m.homeY >= r.y && m.homeY < r.y + r.h) return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
    }
    return false;
  }
  return true;
}

/** Is the straight way from the middle of this tile to there clear, with nothing to brush at a corner either? */
function clearWay(g: Game, x0: number, y0: number, x1: number, y1: number): boolean {
  const w = g.world;
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.4);
  let px = Math.floor(x0);
  let py = Math.floor(y0);
  for (let i = 1; i <= n; i++) {
    const x = Math.floor(x0 + ((x1 - x0) * i) / n);
    const y = Math.floor(y0 + ((y1 - y0) * i) / n);
    if (x === px && y === py) continue;
    if (!w.walkable(x, y)) return false;
    if (x !== px && y !== py && !(w.walkable(px, y) && w.walkable(x, py))) return false;
    px = x;
    py = y;
  }
  return true;
}

function giveUp(g: Game, s: Skirt) {
  s.active = false;
  s.fails++;
  s.rest = g.now + (s.fails % 2 ? REST_ONE : REST_BOTH);
}

/**
 * Its straight step of `step` tiles from (ox, oy) towards (gx, gy) was stopped, wholly or in part: from the next tick on it goes
 * round, if it is square to the wall (a slide along it is a way on) and may.
 */
export function meetWall(g: Game, m: Monster, gx: number, gy: number, ox: number, oy: number, step: number, ref: string) {
  if (!SKIRT.on || m.boss) return;
  let s = m.skirt;
  if (s && s.ref === ref && g.now < s.rest) return;
  if (Math.abs(m.x - ox) + Math.abs(m.y - oy) > step * 0.5) return;
  if (!ref && Math.hypot(m.x - m.homeX, m.y - m.homeY) < AWAY) return;
  const x = Math.floor(m.x);
  const y = Math.floor(m.y);
  if (!g.world.walkable(x, y)) return;
  // the side the wall is on: the axis it is held on, and of two the one it wants more
  const [dx, dy] = [gx - m.x, gy - m.y];
  const held = (w: number) => !g.world.walkable(x + DX[w], y + DY[w]);
  const [wx, wy] = [dx > 0 ? 0 : 2, dy > 0 ? 1 : 3];
  const wall = Math.abs(dx) >= Math.abs(dy) ? (held(wx) ? wx : wy) : held(wy) ? wy : wx;
  if (!held(wall)) return;
  if (!s) s = m.skirt = new Skirt();
  const same = s.ref === ref;
  if (!same) s.fails = 0;
  const chasing = !!ref;
  // (hand +1: the wall to its right as it goes)
  const [r, l] = [(wall + 3) % 4, (wall + 1) % 4];
  const [ro, lo] = [open(g, m, x + DX[r], y + DY[r], chasing), open(g, m, x + DX[l], y + DY[l], chasing)];
  let hand: number;
  if (same && s.fails % 2) hand = -s.hand;
  else if (same && g.now - s.at < KEEP_S) hand = s.hand;
  else if (ro !== lo) hand = ro ? 1 : -1;
  else {
    const far = (w: number) => Math.hypot(gx - (x + 0.5 + DX[w]), gy - (y + 0.5 + DY[w]));
    const by = far(r) - far(l);
    hand = Math.abs(by) < 0.25 ? (m.id % 2 ? 1 : -1) : by < 0 ? 1 : -1;
  }
  s.ref = ref;
  s.hand = hand;
  s.hitX = m.x;
  s.hitY = m.y;
  s.at = g.now;
  s.until = g.now + MOST_S;
  s.tiles = 0;
  // as if it came along the wall: the way on, the way off it, the way back
  s.way = (wall - hand + 4) % 4;
  if (!turn(g, m, s, x, y, chasing)) return giveUp(g, s);
  s.active = true;
  [s.tx0, s.ty0, s.way0] = [x, y, s.way];
}

/** In the middle of tile (x, y): the next tile along the wall, the hand's side first. False: nowhere to go. */
function turn(g: Game, m: Monster, s: Skirt, x: number, y: number, chasing: boolean): boolean {
  for (let i = 0; i < 4; i++) {
    const w = (s.way + (i === 0 ? s.hand : i === 1 ? 0 : i === 2 ? 4 - s.hand : 2) + 4) % 4;
    if (!open(g, m, x + DX[w], y + DY[w], chasing)) continue;
    s.way = w;
    s.tx = x;
    s.ty = y;
    return true;
  }
  return false;
}

/** A step of `step` tiles along the wall. False: it is not at one, or has done with it, and goes straight. */
export function alongWall(g: Game, m: Monster, s: Skirt, gx: number, gy: number, step: number, ref: string): boolean {
  if (!s.active) return false;
  if (s.ref !== ref || g.now - s.at > STALE_S) return (s.active = false);
  s.at = g.now;
  const x = Math.floor(m.x);
  const y = Math.floor(m.y);
  const nx = s.tx + DX[s.way];
  const ny = s.ty + DY[s.way];
  // (thrown, or it leapt: it is somewhere else)
  if (!((x === s.tx && y === s.ty) || (x === nx && y === ny))) return (s.active = false);
  const dx = nx + 0.5 - m.x;
  const dy = ny + 0.5 - m.y;
  const d = Math.hypot(dx, dy);
  const f = d > step ? step / d : 1;
  const [ox, oy] = [m.x, m.y];
  g.moveEntity(m, dx * f, dy * f);
  if (step > 0 && d > 1e-6 && m.x === ox && m.y === oy) return giveUp(g, s), true;
  if (d > step) return true;
  // in the middle of the next tile: straight on from here, or further along
  if (++s.tiles > MOST_TILES || g.now > s.until) return giveUp(g, s), true;
  const left = Math.hypot(gx - m.x, gy - m.y);
  const near = left < Math.hypot(gx - s.hitX, gy - s.hitY) - 0.3;
  if (clearWay(g, m.x, m.y, gx, gy) || (near && clearWay(g, m.x, m.y, m.x + ((gx - m.x) / left) * 1.2, m.y + ((gy - m.y) / left) * 1.2))) {
    s.active = false;
    s.fails = 0;
    return true;
  }
  if (!turn(g, m, s, nx, ny, !!ref) || (nx === s.tx0 && ny === s.ty0 && s.way === s.way0)) giveUp(g, s);
  return true;
}
