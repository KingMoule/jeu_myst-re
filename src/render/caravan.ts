/**
 * The trade caravan's wagon (game/caravans.ts): a canvas-topped wagon drawn by a shaggy ox, as a pixel-art matrix so
 * it becomes a voxel model in 3D and stays a crisp sprite in classic 2D. Two wheel frames roll while it moves; the
 * anchor is the bottom centre (the wagon's middle on the road).
 */
import { fromMatrix, shade } from './sprites';

/** Wheel spokes for frame 0 / 1 (rows 10..12 of each wheel). */
const WHEEL = [
  ['.kKkKk.', '.kkKkk.', '..kkk..'],
  ['.kkKkk.', '.kKkKk.', '..kkk..'],
];

/** The wagon's pixel rows for wheel frame `f` (pure: testable without a canvas). Faces right. */
export function caravanRows(f: number): string[] {
  const w = WHEEL[f & 1];
  const wheels = (r: number) => `..${w[r]}...${w[r]}`.padEnd(20, '.');
  return [
    '....ccccccccccc.................',
    '...ccCcccsccccCcc...............',
    '..cccCcccsccccCccc..............',
    '..cccCcccsccccCccc..............',
    '..CccCcccsccccCccC..............',
    '..CCcCcccsccccCcCC..........h..h',
    '.gwwwwwwwwwwwwwwwww.........hOOh',
    '.wWWWWWWWWWWWWWWWWw..oooooooOeoO',
    '.wwwwwwwwwwwwwwwwwwyyooooooooOOO',
    '..Wkkkkk.....kkkkkW..oooooooOnO.',
    wheels(0) + '.OooooooO...',
    wheels(1) + '.O.O..O.O...',
    wheels(2) + '.O.O..O.O...',
    '....................' + '.H.H..H.H...',
  ];
}

const PAL = (stripe: string) => () => ({
  c: '#e9dfc4',
  C: '#c4b494',
  s: stripe,
  w: '#8a5a32',
  W: '#5e3c1f',
  g: '#c8a060',
  y: '#c8a060',
  k: '#3a2a1a',
  K: '#a88a58',
  o: '#7a5636',
  O: shade('#7a5636', -0.3),
  h: '#eadfc8',
  e: '#1a120c',
  n: '#c98a7a',
  H: '#2a1e14',
});

/** The wagon sprite: `frame` rolls the wheels, `flip` faces it left, `stripe` is the canvas's painted band. */
export function caravanSprite(frame: number, flip: boolean, stripe = '#b84a3a'): HTMLCanvasElement {
  const f = frame & 1;
  return fromMatrix(`caravan:${f}:${stripe}`, caravanRows(f), PAL(stripe), 'rgba(20,14,10,0.9)', flip);
}
