// Ticket B1.2 (docs/design/realm-parties.md §4): src/game/realm/bandtrail.ts (§2.3).
import { describe, expect, it } from 'vitest';
import { mark, newTrail, placeOf, wayTo, type Trail } from '../src/game/realm/bandtrail';
import type { AgentState } from '../src/game/state';
import { FakeBodies } from './band-kit';

type Tile = [number, number];

/** A player's walk, corner to corner, one tile a step. */
function walked(...corners: Tile[]): Trail {
  const t = newTrail();
  let [x, y] = corners[0];
  mark(t, x, y);
  for (const [tx, ty] of corners.slice(1)) {
    while (x !== tx || y !== ty) mark(t, (x += Math.sign(tx - x)), (y += Math.sign(ty - y)));
  }
  return t;
}

/** Every step touches the last, on open ground, and none through a corner. */
function sound(from: Tile, path: Tile[], walls: Set<string>): boolean {
  let [px, py] = from;
  for (const [x, y] of path) {
    if (Math.max(Math.abs(x - px), Math.abs(y - py)) !== 1 || walls.has(`${x},${y}`)) return false;
    if (x !== px && y !== py && (walls.has(`${x},${py}`) || walls.has(`${px},${y}`))) return false;
    [px, py] = [x, y];
  }
  return true;
}

/** A mate at `from` among walls, its straight line as the realm's: none through a corner. */
function mate(from: Tile, walls: Tile[] = []) {
  const bodies = new FakeBodies();
  for (const w of walls) bodies.walls.add(`${w}`);
  const a = { x: from[0] + 0.5, y: from[1] + 0.5 } as AgentState;
  const straight = (to: Tile) => {
    const p = bodies.straight(a, to);
    return p && sound(from, p, bodies.walls) ? p : null;
  };
  const open = (x: number, y: number) => !bodies.walls.has(`${x},${y}`);
  return { walls: bodies.walls, straight, open };
}

describe('company: band-trail', () => {
  it('mark: the same tile is not written twice; a cut at 25 tiles, none at 24; a full ring keeps the last 64', () => {
    const t = newTrail();
    expect(mark(t, 0.1, 0.1)).toBe('on');
    expect(mark(t, 0.9, 0.5)).toBe('same');
    expect(t.n).toBe(1);
    expect(mark(t, 24.2, 0)).toBe('on');
    expect(t.n).toBe(2);
    expect(mark(t, 49.7, 0)).toBe('cut');
    expect([t.n, t.x[0], t.y[0]]).toEqual([1, 49, 0]);

    const ring = walked([0, 0], [99, 0]);
    expect(ring.n).toBe(100);
    expect([...ring.x].sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => 36 + i));
    expect(ring.x[99 % 64]).toBe(99);
    // (the oldest tile still held is walked to; one written over is not)
    const m = mate([36, 1], [[37, 1]]);
    expect(wayTo(ring, [36, 1], [97, 0], m.straight)?.at(-1)).toEqual([97, 0]);
    expect(wayTo(ring, [36, 1], [35, 0], () => null)).toBeNull();
  });

  it('placeOf: 2 and 4 behind, one a side on open ground, on the trail in a lane; a short trail', () => {
    const t = walked([0, 5], [9, 5]);
    expect(placeOf(t, 0, () => true)).toEqual([7, 6]);
    expect(placeOf(t, 1, () => true)).toEqual([5, 4]);
    expect(placeOf(t, 0, () => false)).toEqual([7, 5]);
    expect(placeOf(t, 1, () => false)).toEqual([5, 5]);

    const short = walked([0, 5], [1, 5]);
    expect(placeOf(short, 0, () => true)).toEqual([0, 5]);
    expect(placeOf(short, 1, () => true)).toEqual([0, 5]);

    // a diagonal heading: the sides are still straight beside the trail's tile
    const slant = walked([0, 0], [9, 9]);
    expect(placeOf(slant, 0, () => true)).toEqual([6, 7]);
    expect(placeOf(slant, 1, () => true)).toEqual([6, 5]);
  });

  it('wayTo: straight when it is clear', () => {
    const t = walked([0, 0], [0, 4], [8, 4]);
    const m = mate([0, 0]);
    const place = placeOf(t, 0, m.open);
    expect(wayTo(t, [0, 0], place, m.straight)).toEqual(m.straight(place));
  });

  it('wayTo: round a house along the trail', () => {
    const house: Tile[] = [];
    for (let x = 3; x <= 7; x++) for (let y = 1; y <= 5; y++) house.push([x, y]);
    const t = walked([1, 3], [1, 0], [9, 0], [9, 3]);
    const m = mate([1, 3], house);
    for (const i of [0, 1] as const) {
      const place = placeOf(t, i, m.open);
      expect(m.straight(place)).toBeNull();
      const way = wayTo(t, [1, 3], place, m.straight)!;
      expect(way.at(-1)).toEqual(place);
      expect(sound([1, 3], way, m.walls)).toBe(true);
    }
  });

  it('wayTo: over a bridge', () => {
    const water: Tile[] = [];
    for (let x = -5; x <= 20; x++) if (x !== 10) water.push([x, 3], [x, 4]);
    const t = walked([2, 0], [10, 0], [10, 7], [2, 7]);
    const m = mate([2, 0], water);
    const place = placeOf(t, 0, m.open);
    expect(m.straight(place)).toBeNull();
    const way = wayTo(t, [2, 0], place, m.straight)!;
    expect(way.at(-1)).toEqual(place);
    expect(way).toContainEqual([10, 3]);
    expect(way).toContainEqual([10, 4]);
    expect(sound([2, 0], way, m.walls)).toBe(true);
  });

  it('wayTo: never through a corner, each tile touches the last', () => {
    // a slant past three corners: the player's feet went x first, the other side of each step is shut
    const t = walked([0, 0], [3, 3], [8, 3]);
    const shut: Tile[] = [[0, 1], [1, 2], [2, 3], [2, 0]];
    const on = mate([0, 0], shut);
    const way = wayTo(t, [0, 0], [6, 3], on.straight)!;
    expect(way.slice(0, 4)).toEqual([[1, 0], [1, 1], [2, 1], [2, 2]]);
    expect(way.at(-1)).toEqual([6, 3]);
    expect(sound([0, 0], way, on.walls)).toBe(true);
    // and back down it, by the same tiles
    const back = mate([3, 3], shut);
    const down = wayTo(t, [3, 3], [0, 0], back.straight)!;
    expect(down.at(-1)).toEqual([0, 0]);
    expect(sound([3, 3], down, back.walls)).toBe(true);
    // a short jump left in the trail (under a cut) is still walked tile by tile
    const jump = newTrail();
    for (const [x, y] of [[0, 0], [0, 4], [6, 6], [7, 6], [8, 6]]) mark(jump, x, y);
    const hop = wayTo(jump, [0, 0], [6, 6], (to) => (to[0] || to[1] ? null : []))!;
    expect(hop.at(-1)).toEqual([6, 6]);
    expect(sound([0, 0], hop, new Set())).toBe(true);
  });

  it('wayTo: nothing of the trail in reach: null', () => {
    const t = walked([0, 0], [9, 0]);
    const around: Tile[] = [];
    for (let x = 19; x <= 21; x++) for (let y = 19; y <= 21; y++) if (x !== 20 || y !== 20) around.push([x, y]);
    const m = mate([20, 20], around);
    expect(wayTo(t, [20, 20], placeOf(t, 0, m.open), m.straight)).toBeNull();
    expect(wayTo(newTrail(), [20, 20], [5, 5], m.straight)).toBeNull();
  });
});
