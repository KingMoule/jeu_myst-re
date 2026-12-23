/**
 * Road camps (game/roadcamps.ts): a small fire on a ring of stones, the cold ring it leaves at dawn, the bedrolls
 * laid round it (ground marks) and the campers' poses (sitting up, lying down), as pixel-art matrices: voxel models
 * in 3D, crisp sprites in classic 2D. One sprite pixel is 1/16 tile; anchors are the bottom centre.
 */
import type { Game } from '../game/game';
import { CAMP_BADGE, CAMP_COLOR } from '../data/roadcamps';
import { SEATS, coldRings, roadCamps, seatPos } from '../game/roadcamps';
import type { CroftHost } from './homestead';
import { nightInk } from './nightink';
import { fromMatrix, shade, type Palette } from './sprites';
import type { VoxelOpts } from './three/voxel';

type Drawable = { y: number; f: () => void };

const THIN: VoxelOpts = { maxHalf: 1 };
const FIRE_PAL = { f: '#ff8a2a', F: '#ffc04a', W: '#fff2c8', L: '#7c5e3c', l: '#543e28', s: '#5e5a54', S: '#86827a', k: '#2a2420', K: '#4a3e36', a: '#8a8580' };

/** The flames over the stones, two flicker frames. */
const FLAMES = [
  ['....f.....', '...fF..f..', '..fFWf.F..', '..FWWFfF..', '..fFWWFf..'],
  ['.....f....', '..f..Ff...', '..F.fWFf..', '..FfFWWF..', '..fFWWFf..'],
];
const STONES = ['.sLlFFlLs.', 'sSsLlLlsSs', '.sSssssSs.'];
/** Logs laid ready (not lit yet) and the charred ring left at dawn. */
const LAID = ['...L..l...', '..lLLlL...', '.sLlLlLls.', 'sSsLlLlsSs', '.sSssssSs.'];
const COLD = ['.s.kKkk.s.', 'sSskaKaksS', '.sSssssSs.'];

export function campfireRows(frame: number): string[] {
  return [...FLAMES[frame & 1], ...STONES];
}
export function ringRows(lit: 'laid' | 'cold'): string[] {
  return lit === 'laid' ? LAID : COLD;
}

export function campfireSprite(frame: number): HTMLCanvasElement {
  return fromMatrix(`prop:campfire:${frame & 1}`, () => campfireRows(frame), FIRE_PAL);
}
export function ringSprite(kind: 'laid' | 'cold'): HTMLCanvasElement {
  return fromMatrix(`prop:campring:${kind}`, () => ringRows(kind), FIRE_PAL);
}

/** Sitting cross-legged on a bedroll (front view, three pixels shorter than standing). */
export const SIT_ROWS = [
  '......hhhh......',
  '.....hhhhhh.....',
  '.....hssssh.....',
  '.....sesses.....',
  '.....ssssss.....',
  '......ssss......',
  '....tttttttt....',
  '...tTttccttTt...',
  '...stTtbbtTts...',
  '..spppppppppps..',
  '.BBpp......ppBB.',
];
/** Asleep: the head on a rolled pillow, the rest under a blanket (head to the left; flipped to face the fire). */
export const LIE_ROWS = [
  '..hhh...........',
  '.hhhhh..uuuuuu..',
  '.hssss.uuUuuuuu.',
  'whsessuuuuuUuuuu',
  'wwwssuuuUuuuuuuu',
  '.wwwwwuuuuuuuuuu',
];

/** A camper sitting up or lying down, in their own colours (a helm tints the hair as standing). */
export function poseSprite(kind: 'sit' | 'lie', tunic: string, hair: string, skin: string, flip: boolean, helm?: string): HTMLCanvasElement {
  const pal = (): Palette => ({
    h: helm ?? hair,
    s: skin,
    e: '#1a1410',
    t: tunic,
    T: shade(tunic, -0.3),
    c: shade(tunic, 0.35),
    b: '#3a2a1a',
    p: '#4a3c30',
    B: '#2a1c12',
    u: shade(tunic, -0.15),
    U: shade(tunic, 0.2),
    w: '#d8cdb0',
  });
  return fromMatrix(`hum-${kind}:${tunic}:${hair}:${skin}:${helm}`, kind === 'sit' ? SIT_ROWS : LIE_ROWS, pal, 'rgba(20,14,10,0.9)', flip);
}

/** Bedroll wool by seat. */
const WOOL: [number, number, number][] = [[122, 74, 58], [63, 90, 120], [90, 106, 56], [106, 74, 104]];

/**
 * Under feet (the ground layer; the 3D decal): a scorched patch under each fire, cold or lit, and the bedrolls laid
 * round a lit one, a pillow at the end away from the fire. One mark per fire (`mark` takes each one's painter), so two
 * camps at the edges of the view stay two small patches of the 3D ground layer. `night`: see nightInk.
 */
export function roadCampMarks(g: Game, toScreen: (x: number, y: number) => [number, number], inView: (x: number, y: number) => boolean, mark: (paint: (ctx: CanvasRenderingContext2D) => void) => void, night = 0) {
  const quad = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => {
    const a = toScreen(x0, y0);
    const b = toScreen(x1, y0);
    const c = toScreen(x1, y1);
    const d = toScreen(x0, y1);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(c[0], c[1]);
    ctx.lineTo(d[0], d[1]);
    ctx.closePath();
  };
  const scorch = (ctx: CanvasRenderingContext2D, x: number, y: number, k: number) => {
    const [cx, cy] = toScreen(x, y);
    const [ex] = toScreen(x + 0.55, y);
    const [, ey] = toScreen(x, y + 0.36);
    ctx.fillStyle = `rgba(${nightInk(30, 22, 16, night)},${0.45 * k})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.abs(ex - cx), Math.abs(ey - cy), 0, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const r of coldRings(g)) {
    const x = r.site.x + 0.5;
    const y = r.site.y + 0.5;
    if (!inView(x, y)) continue;
    // the patch fades out with the ring
    mark((ctx) => scorch(ctx, x, y + 0.2, Math.max(0, Math.min(1, (r.until - g.now) / 120))));
  }
  for (const c of roadCamps(g)) {
    if (!inView(c.x, c.y)) continue;
    mark((ctx) => {
      ctx.save();
      scorch(ctx, c.x, c.y + 0.2, 1);
      for (const k of c.lit ? c.seats.values() : []) {
        const [sx, sy] = seatPos(c, k);
        const by = sy - 0.02;
        const right = SEATS[k][0] > 0;
        quad(ctx, sx - 0.48, by - 0.2, sx + 0.48, by + 0.2);
        const [wr, wg, wb] = WOOL[k] ?? WOOL[0];
        ctx.fillStyle = `rgb(${nightInk(wr, wg, wb, night, 1)})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(20,14,10,0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
        // a fold across it, and the pillow at the far end from the fire
        quad(ctx, sx - 0.05, by - 0.2, sx + 0.02, by + 0.2);
        ctx.fillStyle = `rgba(${nightInk(255, 240, 210, night, 1)},0.18)`;
        ctx.fill();
        const px = right ? sx + 0.22 : sx - 0.44;
        quad(ctx, px, by - 0.16, px + 0.22, by + 0.16);
        ctx.fillStyle = `rgb(${nightInk(216, 205, 176, night, 1)})`;
        ctx.fill();
      }
      ctx.restore();
    });
  }
}

/** The fires (lit, laid ready or left cold) in view, with their light, a wisp from a fresh cold ring and a badge. */
export function roadCampDrawables(g: Game, host: CroftHost, inView: (x: number, y: number) => boolean, badge: (text: string, x: number, y: number, color: string) => void): Drawable[] {
  if (g.delve) return [];
  const camps = roadCamps(g);
  const cold = coldRings(g);
  if (!camps.length && !cold.length) return [];
  const out: Drawable[] = [];
  for (const c of camps) {
    if (!inView(c.x, c.y)) continue;
    const ay = c.y + 0.3;
    out.push({
      y: ay,
      f: () => {
        if (!c.lit) return host.draw(ringSprite('laid'), c.x, ay, THIN);
        host.draw(campfireSprite(Math.floor(host.t * 6 + c.x * 3)), c.x, ay, THIN);
        host.light(c.x, ay - 0.05, 0.4, 1, true);
        if (Math.hypot(g.p.x - c.x, g.p.y - c.y) < 10) badge(CAMP_BADGE, c.x, c.y - 1.5, CAMP_COLOR);
      },
    });
  }
  for (const r of cold) {
    const x = r.site.x + 0.5;
    const y = r.site.y + 0.8;
    if (!inView(x, y)) continue;
    out.push({
      y,
      f: () => {
        host.draw(ringSprite('cold'), x, y, THIN);
        // just put out: a thin wisp of smoke still rises (3D)
        if (g.now - r.at < 90) host.smoke(x, y - 0.1, 0.2);
      },
    });
  }
  return out;
}
