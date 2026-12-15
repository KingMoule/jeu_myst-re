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
  return fromMatrix(`caravan:${f}:${stripe}`, () => caravanRows(f), PAL(stripe), 'rgba(20,14,10,0.9)', flip);
}

/**
 * Caravans 2: a telegraphed ambush on the ground (under feet; in 3D on the decal layer): where each raider will rise,
 * the brush stirs in a dashed ring that fills as the moment comes, with a few blades of reed twitching in it.
 */
export function drawCaravanGround(
  ctx: CanvasRenderingContext2D,
  toScreen: (x: number, y: number) => [number, number],
  ry: (x: number, y: number, sy: number, r: number) => number,
  s: number,
  tele: { spots: [number, number][]; k: number },
  t: number,
  color: string,
  /** Caravans 3: rings grow at far zoom so the warning still reads (1 = the near size). */
  grow = 1,
) {
  const n = parseInt(color.slice(1), 16);
  const rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  ctx.save();
  tele.spots.forEach(([tx, ty], i) => {
    const [sx, sy] = toScreen(tx + 0.5, ty + 0.5);
    const R = 0.85 * grow;
    const rx = s * R;
    const rY = ry(tx + 0.5, ty + 0.5, sy, R);
    const pulse = 0.5 + 0.5 * Math.sin(t * 10 + i * 1.7);
    ctx.fillStyle = `rgba(${rgb},${0.16 + 0.12 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, rY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(${rgb},0.42)`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * tele.k, rY * tele.k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(${rgb},0.95)`;
    ctx.lineWidth = Math.max(2, s * 0.09);
    ctx.setLineDash([s * 0.18, s * 0.12]);
    ctx.lineDashOffset = -t * s * 0.6;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, rY, 0, 0, Math.PI * 2);
    ctx.stroke();
    // twitching reeds: three short strokes leaning one way then the other
    ctx.setLineDash([]);
    ctx.strokeStyle = `rgba(40,30,18,0.75)`;
    ctx.lineWidth = Math.max(1, s * 0.05);
    for (let k = -1; k <= 1; k++) {
      const lean = Math.sin(t * 14 + i * 2 + k * 1.3) * s * 0.08;
      const bx = sx + k * s * 0.16;
      ctx.beginPath();
      ctx.moveTo(bx, sy + rY * 0.2);
      ctx.lineTo(bx + lean, sy - rY * 0.55);
      ctx.stroke();
    }
  });
  ctx.restore();
}
