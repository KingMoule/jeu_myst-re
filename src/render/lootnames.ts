/**
 * Where the names of what lies on the ground go, in screen pixels. A lone drop wears its name over it; a heap gets one
 * short column above its pictures (beside them at the top of the screen), best rarity first, at most MAX_NAMES and then
 * "+n more", so that no name sits on another or on the pile. The one under the pointer is always among them. Pure: the
 * renderer measures and paints.
 */
export interface DropSpot {
  /** Its picture. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Where its name stands when it lies alone: the middle and the baseline. */
  nx: number;
  ny: number;
  /** How wide its name is; 0 for a drop that wears none (it is still part of the pile to keep clear of). */
  w: number;
  rarity: number;
  hovered: boolean;
}
/** A name's box; the text's middle is x + w / 2, its baseline y + BASELINE. `spot` -1: the "+n more" row. */
export interface NameRow {
  spot: number;
  more: number;
  x: number;
  y: number;
  w: number;
}
export const ROW_H = 14;
export const BASELINE = 10;
export const MAX_NAMES = 5;
const PITCH = ROW_H + 1;
const PAD = 6;

let root = new Int32Array(64);
const names: number[] = [];
const find = (i: number) => {
  while (root[i] !== i) i = root[i] = root[root[i]];
  return i;
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// the box being placed, and what it has run into (kept here so that a frame builds nothing)
let bx = 0, by = 0, bw = 0, bh = 0, hitTop = 0, hitFoot = 0;
/** Does the box sit on a picture or on a name already placed? Notes the top and the foot of what it hit. */
function blocked(spots: readonly DropSpot[], n: number, rows: readonly NameRow[], count: number): boolean {
  for (let i = 0; i < n; i++) {
    const s = spots[i];
    if (bx < s.x1 && bx + bw > s.x0 && by < s.y1 && by + bh > s.y0) return ((hitTop = s.y0), (hitFoot = s.y1), true);
  }
  for (let i = 0; i < count; i++) {
    const r = rows[i];
    if (bx < r.x + r.w && bx + bw > r.x && by < r.y + ROW_H && by + bh > r.y) return ((hitTop = r.y), (hitFoot = r.y + ROW_H), true);
  }
  return false;
}

const row = (rows: NameRow[], at: number, spot: number, more: number, x: number, y: number, w: number) => {
  const r = (rows[at] ??= { spot: 0, more: 0, x: 0, y: 0, w: 0 });
  ((r.spot = spot), (r.more = more), (r.x = x), (r.y = y), (r.w = w));
};

/** One heap: `head` is its root. Returns the new count of rows. */
function placeHeap(head: number, spots: readonly DropSpot[], n: number, rows: NameRow[], count: number, moreWidth: (k: number) => number, width: number, height: number): number {
  let left = Infinity, top = Infinity, right = -Infinity, foot = -Infinity;
  names.length = 0;
  for (let i = 0; i < n; i++) {
    if (find(i) !== head) continue;
    const s = spots[i];
    ((left = Math.min(left, s.x0)), (top = Math.min(top, s.y0)), (right = Math.max(right, s.x1)), (foot = Math.max(foot, s.y1)));
    if (!s.w) continue;
    // best first, the earlier of two alike before the later
    let k = names.length;
    names.push(i);
    while (k > 0 && spots[names[k - 1]].rarity < s.rarity) (names[k] = names[k - 1]), k--;
    names[k] = i;
  }
  if (!names.length) return count;
  if (names.length === 1) {
    const s = spots[names[0]];
    ((bw = s.w + PAD), (bh = ROW_H), (bx = s.nx - bw / 2), (by = s.ny - BASELINE));
    if (!blocked(spots, n, rows, count)) return (row(rows, count, names[0], 0, bx, by, bw), count + 1);
  }
  const shown = Math.min(MAX_NAMES, names.length), more = names.length - shown;
  for (let k = shown; k < names.length; k++) if (spots[names[k]].hovered) names[shown - 1] = names[k];
  const lines = shown + (more ? 1 : 0);
  bw = more ? moreWidth(more) : 0;
  for (let k = 0; k < shown; k++) bw = Math.max(bw, spots[names[k]].w);
  bw += PAD;
  bh = lines * PITCH - 1;
  // above the heap, climbing over whatever is there
  bx = clamp((left + right - bw) / 2, 0, Math.max(0, width - bw));
  by = top - 3 - bh;
  while (blocked(spots, n, rows, count)) by = hitTop - 1 - bh;
  if (by < 0) {
    // no room over it: at its right, else at its left, going down past what is there
    const above = by, mid = clamp((top + foot - bh) / 2, 0, Math.max(0, height - bh));
    let ok = false;
    for (let side = 0; side < 2 && !ok; side++) {
      bx = side ? left - 4 - bw : right + 4;
      if (bx < 0 || bx + bw > width) continue;
      by = mid;
      while (by + bh <= height && blocked(spots, n, rows, count)) by = hitFoot + 1;
      ok = by + bh <= height;
    }
    if (!ok) ((bx = clamp((left + right - bw) / 2, 0, Math.max(0, width - bw))), (by = above));
  }
  for (let k = 0; k < shown; k++) row(rows, count++, names[k], 0, bx, by + k * PITCH, bw);
  if (more) row(rows, count++, -1, more, bx, by + shown * PITCH, bw);
  return count;
}

/**
 * Lays the names of the first `n` spots into `rows` (reused from frame to frame) and returns how many there are. Drops
 * whose pictures lie within `link` of each other, or whose lone names would cross, are one heap.
 */
export function layoutNames(spots: readonly DropSpot[], n: number, rows: NameRow[], moreWidth: (k: number) => number, link: number, width: number, height: number): number {
  if (root.length < n) root = new Int32Array(n * 2);
  for (let i = 0; i < n; i++) root[i] = i;
  for (let i = 1; i < n; i++) {
    const a = spots[i];
    for (let j = 0; j < i; j++) {
      const b = spots[j];
      const near = Math.abs(a.x0 + a.x1 - b.x0 - b.x1) <= 2 * link && Math.abs(a.y0 + a.y1 - b.y0 - b.y1) <= 1.6 * link;
      const cross = a.w > 0 && b.w > 0 && Math.abs(a.nx - b.nx) < (a.w + b.w) / 2 + PAD && Math.abs(a.ny - b.ny) < ROW_H;
      if (near || cross) root[find(i)] = find(j);
    }
  }
  let count = 0;
  // the heap under the pointer first: it gets the nearest room
  let first = -1;
  for (let i = 0; i < n; i++) if (spots[i].hovered) first = find(i);
  if (first >= 0) count = placeHeap(first, spots, n, rows, count, moreWidth, width, height);
  for (let i = 0; i < n; i++) if (i !== first && find(i) === i) count = placeHeap(i, spots, n, rows, count, moreWidth, width, height);
  return count;
}

/** The spot whose name is at (x, y), or -1. */
export function nameAt(rows: readonly NameRow[], count: number, x: number, y: number): number {
  for (let i = 0; i < count; i++) {
    const r = rows[i];
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + ROW_H) return r.spot;
  }
  return -1;
}
