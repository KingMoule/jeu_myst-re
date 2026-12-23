// Company on the realm (docs/design/realm-parties.md §2.3): the player's own trail, so a mate can always walk where they
// walked. Pure, and no allocation as it is marked. Ticket B1.2.
import { BAND } from './bandkit';

/** The last BAND.trail tiles the player stood on, a ring: the newest is at `(n - 1) % BAND.trail`. `n`: written in all since the last cut. */
export interface Trail { x: Int32Array; y: Int32Array; n: number }

/** The tile `straight` is asked about, one for all: it only reads it. */
const TO: [number, number] = [0, 0];

export function newTrail(): Trail {
  return { x: new Int32Array(BAND.trail), y: new Int32Array(BAND.trail), n: 0 };
}

/**
 * The player stands at (x, y), any fraction: its tile is written if it is not the last one ('same'). More than BAND.jump
 * tiles from the last (a waking, a ferry): the trail begins anew there ('cut').
 */
export function mark(t: Trail, x: number, y: number): 'same' | 'on' | 'cut' {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  let how: 'on' | 'cut' = 'on';
  if (t.n) {
    const last = (t.n - 1) % BAND.trail;
    const dx = tx - t.x[last];
    const dy = ty - t.y[last];
    if (!dx && !dy) return 'same';
    if (dx * dx + dy * dy > BAND.jump * BAND.jump) {
      t.n = 0;
      how = 'cut';
    }
  }
  t.x[t.n % BAND.trail] = tx;
  t.y[t.n % BAND.trail] = ty;
  t.n++;
  return how;
}

/**
 * Where mate `i` belongs (§2.3 "Place"): 2 tiles behind the newest along the trail for the first, 4 for the second, one a
 * side of it when that tile is `open`, else on the trail itself. A short trail: its oldest tile. Tiles.
 */
export function placeOf(t: Trail, i: 0 | 1, open: (x: number, y: number) => boolean): [number, number] {
  const oldest = Math.max(0, t.n - BAND.trail);
  const s = t.n - 1 - (i ? 4 : 2);
  if (s < oldest) return [t.x[oldest % BAND.trail], t.y[oldest % BAND.trail]];
  const x = t.x[s % BAND.trail];
  const y = t.y[s % BAND.trail];
  // (a side is always an orthogonal neighbour, by a diagonal heading too: the step to it passes no corner)
  const dx = Math.sign(t.x[(s + 1) % BAND.trail] - x);
  const dy = Math.sign(t.y[(s + 1) % BAND.trail] - y);
  const side = i ? -1 : 1;
  const sx = x - dy * side;
  const sy = dy ? y : y + dx * side;
  return open(sx, sy) ? [sx, sy] : [x, y];
}

/**
 * The tiles from `from` to `place` (§2.3 "Way"): `straight` if it is clear; else straight to the newest tile of the trail that
 * can be reached so, and on along the trail (tiles that touch, never through a corner). Null: neither, the caller plans a path.
 */
export function wayTo(t: Trail, _from: [number, number], place: [number, number], straight: (to: [number, number]) => [number, number][] | null): [number, number][] | null {
  const clear = straight(place);
  if (clear) return clear;
  const k = spotOf(t, place);
  if (k < 0) return null;
  const oldest = Math.max(0, t.n - BAND.trail);
  for (let j = t.n - 1; j >= oldest; j--) {
    TO[0] = t.x[j % BAND.trail];
    TO[1] = t.y[j % BAND.trail];
    const out = straight(TO);
    if (!out) continue;
    const by = k > j ? 1 : -1;
    for (let s = j; s !== k; s += by) step(out, t, s % BAND.trail, (s + by) % BAND.trail, by > 0);
    if (t.x[k % BAND.trail] !== place[0] || t.y[k % BAND.trail] !== place[1]) out.push([place[0], place[1]]);
    return out;
  }
  return null;
}

/** Where on the trail `place` is left from: the newest tile that is it, or beside it. -1: nowhere. */
function spotOf(t: Trail, place: [number, number]): number {
  const oldest = Math.max(0, t.n - BAND.trail);
  const off = (s: number) => Math.abs(t.x[s % BAND.trail] - place[0]) + Math.abs(t.y[s % BAND.trail] - place[1]);
  for (let s = t.n - 1; s >= oldest; s--) {
    const d = off(s);
    if (d > 1) continue;
    return d && s > oldest && !off(s - 1) ? s - 1 : s;
  }
  return -1;
}

/**
 * The tiles from one of the trail to the next, orthogonal steps only. The player's feet move x then y (game.ts moveEntity),
 * so a diagonal of the trail is walked by that same tile: x first going on, y first going back.
 */
function step(out: [number, number][], t: Trail, a: number, b: number, on: boolean): void {
  let x = t.x[a];
  let y = t.y[a];
  const tx = t.x[b];
  const ty = t.y[b];
  while (x !== tx || y !== ty) {
    if (on && x !== tx) out.push([(x += Math.sign(tx - x)), y]);
    if (y !== ty) out.push([x, (y += Math.sign(ty - y))]);
    if (!on && x !== tx) out.push([(x += Math.sign(tx - x)), y]);
  }
}
