/**
 * Litter (docs/design/look2.md): what lies on the ground of each land: clover, fallen leaves, pebbles, twigs, shells,
 * cinders. Small stamps painted into the ground's own cached picture, so both views have them and the frame pays
 * nothing. Where one lies is a pure function of its tile. A stamp stays inside its tile (never cut at a chunk's edge)
 * and stays QUIET: it must never pass for a thing to pick up, so no outline, no shine, and tones near the ground's.
 */
import { hash2 } from '../core/rng';
import { T } from '../game/world';
import type { LookName } from './realmlooks';

/** One sprite pixel of a stamp; at most 12 by 10. */
export interface Stamp { rows: readonly string[]; pal: Readonly<Record<string, string>> }
const stamps = <K extends string>(all: Record<K, Stamp>) => all;
export const STAMPS = stamps({
  clover: { pal: { g: '#5f9440', d: '#3f6d30' }, rows: ['.g..g...', 'gdggdg..', '.g..g.g.', '..g..gdg', '.gdg..g.', '..g.....'] },
  leaves: { pal: { a: '#a8743a', b: '#8a5a30', c: '#b98f42' }, rows: ['aa......c.', '.ab....cc.', '......b...', '...cc.....', 'b...c..aa.', 'bb......b.'] },
  twig: { pal: { t: '#6b4a30', T: '#8a6442' }, rows: ['........T', '.T....Tt.', '..tT.t...', '...ttt...', '.tt......', 't........'] },
  pebbles: { pal: { r: '#8a857c', d: '#625d58', R: '#a8a297' }, rows: ['.Rr....', 'rrrd...', '.dd..Rr', '.....dd', '..R....', '..d....'] },
  daisies: { pal: { w: '#e6e2cf', y: '#d9b04a', g: '#4d7f38' }, rows: ['.w......', 'wyw..g..', '.w....w.', '.g...wyw', '......w.', '..g.....'] },
  bluebells: { pal: { b: '#6f7fc0', B: '#93a2d8', g: '#477a38' }, rows: ['.B....', '.b.B..', 'g..b.B', 'g.g..b', '..g.g.'] },
});
export type StampName = keyof typeof STAMPS;

/** What a land leaves lying: the share of its tiles that have something, then each stamp and its weight. */
export interface Land { share: number; lies: readonly (readonly [StampName, number])[] }
export const LANDS: Partial<Record<LookName, Land>> = {
  meadow: { share: 0.2, lies: [['clover', 4], ['daisies', 3], ['pebbles', 1]] },
  woods: { share: 0.24, lies: [['leaves', 4], ['twig', 2], ['clover', 2], ['bluebells', 1], ['pebbles', 1]] },
};
/** Ground that keeps litter (never a road, a floor, water or lava). */
const KEEPS: ReadonlySet<number> = new Set([T.GRASS, T.DARKGRASS, T.SWAMP, T.ASH, T.SNOW, T.SAND]);

const SEED = 8821;
export interface Lying { stamp: StampName; dx: number; dy: number; flip: boolean }
/** What lies on tile (x, y) of a land, if anything. */
export function litterAt(look: LookName, t: number, x: number, y: number): Lying | null {
  const land = LANDS[look];
  if (!land || !KEEPS.has(t) || hash2(x, y, SEED) >= land.share) return null;
  let sum = 0;
  for (const [, n] of land.lies) sum += n;
  let r = hash2(x, y, SEED + 1) * sum, stamp = land.lies[0][0];
  for (const [s, n] of land.lies) { stamp = s; if ((r -= n) < 0) break; }
  const { rows } = STAMPS[stamp];
  return { stamp, dx: Math.floor(hash2(x, y, SEED + 2) * (17 - rows[0].length)), dy: Math.floor(hash2(x, y, SEED + 3) * (17 - rows.length)), flip: hash2(x, y, SEED + 4) < 0.5 };
}

/** Paints a chunk's litter over its ground: `n` tiles a side from tile (x0, y0), 16 pixels a tile. */
export function paintLitter(ctx: Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect'>, x0: number, y0: number, n: number, tile: (x: number, y: number) => number, look: (x: number, y: number) => LookName) {
  for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) {
    const l = litterAt(look(x, y), tile(x, y), x, y);
    if (!l) continue;
    const { rows, pal } = STAMPS[l.stamp];
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = row[l.flip ? row.length - 1 - i : i];
        if (c === '.') continue;
        ctx.fillStyle = pal[c];
        ctx.fillRect((x - x0) * 16 + l.dx + i, (y - y0) * 16 + l.dy + j, 1, 1);
      }
    });
  }
}
/** The lands of the solo map, by zone. */
export const soloLook = (zone: number): LookName => (['meadow', 'woods', 'marsh', 'ash', 'snow'] as const)[zone] ?? 'woods';
