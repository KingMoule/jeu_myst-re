/**
 * Steps and strikes worked out from one standing picture (docs/design/look2.md, L13), so that a creature drawn once still
 * lifts its feet, gathers itself before a blow and throws its weight into it. Pure functions on rows; every creature
 * faces right, so forward is to the right.
 */

/** The numbers a look's pictures are asked for by, past its walk (0, 1, 2) and the poses of its own (2, 3). */
export const GATHER = 7, STRIKE = 8, HURT = 9;

/** Heavy walkers drawn with one pair of feet: their steps are made here (the hoppers and the floaters have none). */
export const STEPPERS = new Set(['imp', 'golem', 'brute', 'troll', 'heaver', 'bulwark']);

const solid = (r: string) => /[^.]/.test(r);
/** The row after the lowest one with anything in it. */
const foot = (rows: readonly string[]) => rows.reduce((n, r, y) => (solid(r) ? y + 1 : n), 0);
/** A stretch of a row moved `by` pixels (what would leave the stretch or the picture stays put). */
function slide(part: string, by: number): string {
  if (by > 0 && part.endsWith('.')) return '.' + part.slice(0, -1);
  if (by < 0 && part.startsWith('.')) return part.slice(1) + '.';
  return part;
}

/** A step: the legs on one side (0 the rear, 1 the fore) swing forward with the foot off the ground, the others push back. */
export function step(rows: readonly string[], side: 0 | 1): string[] {
  const end = foot(rows), legs = rows.slice(end - 3, end);
  let a = Infinity, b = -1;
  for (const r of legs) for (let x = 0; x < r.length; x++) if (r[x] !== '.') ((a = Math.min(a, x)), (b = Math.max(b, x)));
  const mid = Math.ceil((a + b) / 2);
  return rows.map((r, y) => {
    if (y < end - 3 || y >= end) return r;
    const half = [r.slice(0, mid), r.slice(mid)].map((p, i) => (i !== side ? slide(p, -1) : y === end - 1 ? '.'.repeat(p.length) : slide(p, 1)));
    return half.join('');
  });
}

/** Gathered for a blow: the body a pixel lower on its legs. */
export function gather(rows: readonly string[]): string[] {
  const at = foot(rows) - 3;
  return at < 1 ? [...rows] : ['.'.repeat(rows[0].length), ...rows.slice(0, at), ...rows.slice(at + 1)];
}

/** Thrown into a blow: the top two pixels forward, the middle one, the feet planted (two columns of air on both sides). */
export function lunge(rows: readonly string[]): string[] {
  const top = rows.findIndex(solid), h = foot(rows) - top;
  return rows.map((r, y) => {
    const k = y >= top + h - 3 ? 0 : y < top + h / 3 ? 2 : y < top + h * 0.6 ? 1 : 0;
    return '.'.repeat(2 + k) + r + '.'.repeat(2 - k);
  });
}

/** The rows of picture `frame` of a look, from those of the picture it is made from (`from`). */
export function moved(look: string, rows: string[], frame: number): string[] {
  if (frame === GATHER) return gather(rows);
  if (frame === STRIKE) return lunge(rows);
  return STEPPERS.has(look) && (frame === 1 || frame === 2) ? step(rows, frame === 1 ? 0 : 1) : rows;
}
/** The picture that one is made from. */
export const from = (look: string, frame: number): number => (frame >= GATHER || (STEPPERS.has(look) && frame < 3) ? 0 : frame);
