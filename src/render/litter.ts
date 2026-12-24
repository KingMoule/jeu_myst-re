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
  leavesDark: { pal: { a: '#80703a', b: '#6c5c32', c: '#8b7b42' }, rows: ['.aa.......', '..a...c...', '......cc..', '..........', '.b......a.', '.bb....aa.', '....c.....'] },
  twig: { pal: { t: '#6b4a30', T: '#8a6442' }, rows: ['........T', '.T....Tt.', '..tT.t...', '...ttt...', '.tt......', 't........'] },
  twigDry: { pal: { t: '#645637', T: '#7a6a44' }, rows: ['........T', '.T....Tt.', '..tT.t...', '...ttt...', '.tt......', 't........'] },
  pebbles: { pal: { r: '#8a857c', d: '#625d58', R: '#a8a297' }, rows: ['.Rr....', 'rrrd...', '.dd..Rr', '.....dd', '..R....', '..d....'] },
  daisies: { pal: { w: '#b5c49b', y: '#c0a856', g: '#4d7f38' }, rows: ['.w......', 'wyw..g..', '.w....w.', '.g...wyw', '......w.', '..g.....'] },
  bluebells: { pal: { b: '#6f7fc0', B: '#93a2d8', g: '#477a38' }, rows: ['.B....', '.b.B..', 'g..b.B', 'g.g..b', '..g.g.'] },
  straw: { pal: { a: '#91904f', b: '#807f45' }, rows: ['......aa..', '....aa....', '..aa...bb.', 'aa...bb...', '...bb...aa', '.bb...aa..'] },
  fern: { pal: { g: '#507c3d', G: '#30552a' }, rows: ['......g.g', '....g.gG.', '....ggG..', '..g.gGggg', '..ggG....', '.ggGgg...', '.G.......'] },
  caps: { pal: { c: '#8c6a46', s: '#958b6c' }, rows: ['.ccc.....', '..s......', '......cc.', '......s..', '.cc......', '.s.......'] },
  needles: { pal: { n: '#735a39', m: '#634f35' }, rows: ['n.......m.', 'n....n..m.', '..m..n....', '..m.....n.', '.....m..n.', '.n...m....', '.n.......m'] },
  cone: { pal: { c: '#5d5034', C: '#72603f' }, rows: ['.c.', 'cCc', 'CcC', '.c.'] },
  heather: { pal: { l: '#8a6c7e', d: '#705767' }, rows: ['.l........', 'd.l.d.....', '.d.d......', '..........', '.......l..', '.....l.d.l', '......d.d.'] },
  duckweed: { pal: { a: '#627d3e', b: '#738f49' }, rows: ['.a.......', 'aab...a..', '.....ab..', '..b......', '....a..ab', 'a.......a', '...ba....'] },
  reedstub: { pal: { t: '#8e8a5a', s: '#6f6e3e', d: '#4e5230' }, rows: ['....t..', '.t..s..', '.s..s.t', '.s.ts.s', '.d.sd.d', '...d...'] },
  // (a tone with an alpha is the ground itself, darkened or paled: for a mark that lies on more than one ground)
  puddle: { pal: { w: '#0c1c2430', L: '#a8c0c438' }, rows: ['..wwww..', 'wwwwLwww', '.www.ww.'] },
  bones: { pal: { b: '#958968', B: '#80755a' }, rows: ['b.......', '.bb.....', '...b..B.', '.....B..', '.b..B...'] },
  bonesSand: { pal: { b: '#e0d2a8', B: '#b7a476' }, rows: ['b.......', '.bb.....', '...b..B.', '.....B..', '.b..B...'] },
  shells: { pal: { p: '#dbcd9f', c: '#b4a174' }, rows: ['.p.......', '.......p.', '.........', '..cc.....', '.c.......', '..c....p.'] },
  wrack: { pal: { w: '#8f8452', W: '#a09362' }, rows: ['ww........', '..Ww......', '....w.....', '.....wwW..', '...W....w.', '.........w'] },
  pebblesCold: { pal: { r: '#85888499', d: '#54585480', R: '#a2a6a099' }, rows: ['.Rr....', 'rrrd...', '.dd..Rr', '.....dd', '..R....', '..d....'] },
  pebblesSand: { pal: { r: '#ab9d78', d: '#948764', R: '#c0b28c' }, rows: ['.Rr....', 'rrrd...', '.dd..Rr', '.....dd', '..R....', '..d....'] },
  ripple: { pal: { r: '#c1a76b' }, rows: ['..rrr.......', '.r...rr.rrr.', '............', '............', '.....rrr....', 'rr.rr...rrr.'] },
  cracks: { pal: { k: '#00000034', K: '#00000020' }, rows: ['K.........', '.kk.......', '...k....K.', '....kk.k..', '......k...', '......k...', '.......kK.'] },
  cracksDeep: { pal: { k: '#0000004e', K: '#00000032' }, rows: ['K.........', '.kk.......', '...k....K.', '....kk.k..', '......k...', '......k...', '.......kK.'] },
  cracksSalt: { pal: { k: '#bfbbac', K: '#cac7b9' }, rows: ['K.........', '.kk.......', '...k....K.', '....kk.k..', '......k...', '......k...', '.......kK.'] },
  cracksIce: { pal: { k: '#a9c1d3', K: '#bacedd' }, rows: ['K.........', '.kk.......', '...k....K.', '....kk.k..', '......k...', '......k...', '.......kK.'] },
  cinders: { pal: { k: '#00000048', K: '#00000028', r: '#84483a' }, rows: ['k.......K.', '...K......', '........k.', '.kk.......', '.....r....', '..........', 'K....k....'] },
  cindersDeep: { pal: { k: '#00000066', K: '#00000040', r: '#9a503a' }, rows: ['k.......K.', '...K......', '........k.', '.kk.......', '.....r....', '..........', 'K....k....'] },
  tracks: { pal: { d: '#aebdcc' }, rows: ['.......d..', '.........d', '....d.....', '......d...', '.d........', '...d......'] },
  drift: { pal: { s: '#8ca8c25c', S: '#8ca8c230' }, rows: ['..SSSSS..', '.SsssssS.', 'Ss.....sS'] },
  driftSnow: { pal: { s: '#86a2bc84', S: '#86a2bc4c' }, rows: ['..SSSSS..', '.SsssssS.', 'Ss.....sS'] },
  lichen: { pal: { g: '#7e8a7290', G: '#8c977e90' }, rows: ['..g.g...', '.ggG.g..', 'g.G.....', '....gg.g', '.g.gGg..', '...g....'] },
});
export type StampName = keyof typeof STAMPS;

/** What a land leaves lying: the share of its tiles that have something, then each stamp and its weight. */
export interface Land { share: number; lies: readonly (readonly [StampName, number])[] }
export const LANDS: Partial<Record<LookName, Land>> = {
  meadow: { share: 0.18, lies: [['clover', 4], ['daisies', 2], ['pebbles', 1]] },
  woods: { share: 0.24, lies: [['leaves', 4], ['twig', 2], ['clover', 2], ['bluebells', 1], ['pebbles', 1]] },
  steppe: { share: 0.16, lies: [['pebbles', 2], ['straw', 4], ['twigDry', 1]] },
  scrub: { share: 0.18, lies: [['pebbles', 3], ['twigDry', 3], ['straw', 2]] },
  forest: { share: 0.26, lies: [['leavesDark', 3], ['twigDry', 2], ['fern', 3], ['caps', 1]] },
  thicket: { share: 0.26, lies: [['fern', 4], ['leavesDark', 3], ['caps', 1]] },
  pinewood: { share: 0.24, lies: [['needles', 5], ['cone', 2], ['twig', 1]] },
  heath: { share: 0.22, lies: [['heather', 5], ['pebbles', 1]] },
  moor: { share: 0.18, lies: [['heather', 2], ['pebbles', 2], ['straw', 2]] },
  marsh: { share: 0.22, lies: [['duckweed', 4], ['reedstub', 2], ['puddle', 2]] },
  bog: { share: 0.22, lies: [['puddle', 3], ['bones', 1], ['twigDry', 2]] },
  reeds: { share: 0.2, lies: [['reedstub', 4], ['puddle', 2]] },
  beach: { share: 0.14, lies: [['shells', 3], ['wrack', 2], ['pebblesSand', 2]] },
  dunes: { share: 0.12, lies: [['ripple', 5], ['bonesSand', 1]] },
  saltflat: { share: 0.16, lies: [['cracksSalt', 5]] },
  ash: { share: 0.18, lies: [['cinders', 4], ['cracks', 3], ['bones', 1]] },
  cinder: { share: 0.2, lies: [['cindersDeep', 4], ['cracksDeep', 3]] },
  slag: { share: 0.2, lies: [['cracksDeep', 3], ['cindersDeep', 3]] },
  snow: { share: 0.1, lies: [['tracks', 2], ['driftSnow', 4]] },
  frost: { share: 0.12, lies: [['cracksIce', 3], ['drift', 2]] },
  tundra: { share: 0.18, lies: [['pebblesCold', 3], ['lichen', 3], ['drift', 1]] },
  rock: { share: 0.18, lies: [['pebbles', 4], ['cracks', 2], ['lichen', 2]] },
};
/** Ground that keeps litter (never a road, a floor, water or lava). */
export const KEEPS: ReadonlySet<number> = new Set([T.GRASS, T.DARKGRASS, T.SWAMP, T.ASH, T.SNOW, T.SAND]);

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
