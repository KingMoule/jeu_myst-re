/**
 * The look of Kilncraft (docs/design/skills-next.md, ticket 1.5): the clay cuts on the banks, the brick kiln of the solo
 * Mason's Yard, the glow and smoke of the player's own fire. Drawn from renderer.ts in both views.
 */
import { hash2 } from '../core/rng';
import { CUT_HOLDS, CUT_REFILL, type ClayId } from '../data/kiln';
import { KILN_OPEN } from '../data/kilnopen';
import { clayCut, type ClayCut } from '../game/kiln';
import { T } from '../game/world';
import type { GameWorld } from '../game/worldlike';
import { fromMatrix, shade } from './sprites';

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// ------------------------------------------------------------------------------------------------ the clay cuts
const clayLook = (base: string, hi: string) => ({
  hi, // the wet edge that catches the light
  top: base,
  low: shade(base, -0.16),
  riser: shade(base, -0.4),
  foot: shade(base, -0.56),
});
type ClayLook = ReturnType<typeof clayLook>;
const CLAY: Readonly<Record<ClayId, ClayLook>> = { clay_red: clayLook('#a9573c', '#dc9468'), clay_blue: clayLook('#6f879c', '#a9c0cc') };

/** Pixels of a tile, and of a block of the ground's art (the grid the cut is drawn on). */
const TILE = 16;
const BLOCK = 2;
/** A cut reaches this many tiles round its own. */
export const CUT_REACH = 2;
/** Blocks from the water to the lip at the middle, and from the middle to either end along the shore. */
const DEEP = 10;
const HALF = 9;
const SEED = 6151;

type Ground = Pick<GameWorld, 'tile' | 'walkable'>;
type CutWorld = Pick<GameWorld, 'walkable' | 'zoneAt' | 'nodeOn'>;
const isWater = (w: Ground, cut: ClayCut, x: number, y: number) => {
  if (x === cut.node.x && y === cut.node.y) return true;
  const t = w.tile(x, y);
  return t === T.WATER || t === T.DEEP;
};
/** Ground a cut may open: the bank's own, not what people laid on it. */
const isBank = (w: Ground, cut: ClayCut, x: number, y: number) => {
  if (x === cut.x && y === cut.y) return true;
  const t = w.tile(x, y);
  return t !== T.ROAD && t !== T.FLOOR && t !== T.BRIDGE && w.walkable(x, y);
};

/**
 * Every block of a cut, in world blocks (8 a tile): `q`, blocks in from the lip (0: the lip itself; under 0: outside it,
 * down to -3); `d`, blocks from the water (0 at its edge, -1 in it); `l`, blocks along the shore from the middle. The
 * lip keeps its distance from the water, so it follows the shore round a corner, and comes down to it at both ends.
 */
function eachBlock(w: Ground, cut: ClayCut, f: (bx: number, by: number, q: number, d: number, l: number) => void) {
  const N = TILE / BLOCK;
  const across = cut.node.x !== cut.x; // the water lies east or west: the shore runs north to south
  const R = CUT_REACH;
  const wet: [number, number][] = [];
  for (let y = -R - 1; y <= R + 1; y++) for (let x = -R - 1; x <= R + 1; x++) if (isWater(w, cut, cut.x + x, cut.y + y)) wet.push([(cut.x + x) * N, (cut.y + y) * N]);
  for (let ty = cut.y - R; ty <= cut.y + R; ty++)
    for (let tx = cut.x - R; tx <= cut.x + R; tx++) {
      const water = isWater(w, cut, tx, ty);
      if (!water && !isBank(w, cut, tx, ty)) continue;
      for (let by = ty * N; by < (ty + 1) * N; by++)
        for (let bx = tx * N; bx < (tx + 1) * N; bx++) {
          const l = across ? by - (cut.y + 0.5) * N + 0.5 : bx - (cut.x + 0.5) * N + 0.5;
          // the outline wavers in bites of a spade's width
          const bite = hash2(Math.floor((across ? by : bx) / 4), across ? cut.x : cut.y, SEED);
          // (round an inlet the shore turns back on itself: the cut stays before its own water)
          const out = across ? (cut.node.x > cut.x ? bx - (cut.x + 1) * N : cut.x * N - 1 - bx) : cut.node.y > cut.y ? by - (cut.y + 1) * N : cut.y * N - 1 - by;
          if (!water && out > 1) continue;
          const end = Math.abs(l) / (HALF + (bite - 0.5) * 2);
          if (end > 1.35) continue;
          const lip = Math.round((DEEP + (bite - 0.5) * 2.4) * (1 - end ** 3));
          let d = Infinity;
          for (const [x, y] of wet) d = Math.min(d, Math.hypot(Math.max(x - bx, bx - (x + N - 1), 0), Math.max(y - by, by - (y + N - 1), 0)));
          d = water ? -1 : Math.round(d) - 1;
          if (d >= lip + 3) continue;
          f(bx, by, lip - 1 - d, d, l);
        }
    }
}

/** The cut's own colours by block in from the lip: the wet edge, then two steps down, each a riser and a tread; beyond, the foot. */
const BANDS: readonly (keyof ClayLook)[] = ['hi', 'riser', 'top', 'top', 'riser', 'low', 'low', 'riser'];

/**
 * A clay cut painted into the ground's own art (Renderer.buildChunk, both views): the bank opened from the lip down to
 * the water in steps, its foot dark and wet, crumbs of clay round it. (ox, oy): the canvas's corner in world pixels.
 */
export function paintCut(ctx: CanvasRenderingContext2D, w: Ground, cut: ClayCut, ox: number, oy: number): void {
  const c = CLAY[cut.clay];
  const across = cut.node.x !== cut.x;
  eachBlock(w, cut, (bx, by, q, d, l) => {
    const n = hash2(bx, by, SEED + 1);
    let col: string | undefined;
    if (d < 0) {
      // clay clouding the shallows at its foot
      if (Math.abs(l) > HALF * 0.8 || n > 0.4) return;
      const near = across ? Math.min(Math.abs(bx + 1 - cut.x * 8), Math.abs(bx - (cut.x + 1) * 8)) : Math.min(Math.abs(by + 1 - cut.y * 8), Math.abs(by - (cut.y + 1) * 8));
      if (near > 2) return;
      col = c.low;
      ctx.globalAlpha = 0.45;
    } else if (q < 0) {
      // crumbs thrown up on the bank, thinning out
      if (n > (q === -1 ? 0.2 : 0.09)) return;
      col = n < 0.05 ? c.riser : c.top;
    } else {
      const band = d === 0 ? 'foot' : (BANDS[q] ?? 'foot');
      col = c[band];
      if (band === 'hi' && n > 0.8) col = c.top;
      else if (band === 'foot' && n > 0.9) col = c.hi; // a glint of water
      else if ((q === 3 || q === 6) && Math.floor(l + 40) % 7 < 2 && hash2(Math.floor((l + 40) / 7), q, SEED + cut.x) < 0.65) col = c.riser; // where a spade bit
    }
    ctx.fillStyle = col;
    ctx.fillRect(bx * BLOCK - ox, by * BLOCK - oy, BLOCK, BLOCK);
    ctx.globalAlpha = 1;
  });
}

/** What is left in a cut: 0 full, 1 half (partly dug, or filling again), 2 dug out. `emptyFor`: seconds since it was. */
export const cutState = (left: number, emptyFor: number): 0 | 1 | 2 => (left <= 0 ? (emptyFor < CUT_REFILL / 2 ? 2 : 1) : left <= CUT_HOLDS / 2 ? 1 : 0);

/** The overlay's side, in tiles: its middle is the middle of the cut's tile. */
export const HOLLOW = CUT_REACH * 2 + 1;
/** Screen-size pixels to one of the hollow's, so it stays crisp under the 3D view's filtering. */
const FINE = 4;

/**
 * The hollow a digger leaves, laid over the painted cut: the treads gone dark and deep, water seeping into the lower
 * one; `half`: one side only. Only ever darkens, so it needs no night of its own.
 */
export function cutHollow(w: Ground, cut: ClayCut, half: boolean): HTMLCanvasElement {
  const c = makeCanvas(HOLLOW * TILE * FINE, HOLLOW * TILE * FINE);
  const ctx = c.getContext('2d')!;
  const u = BLOCK * FINE;
  const x0 = (cut.x - CUT_REACH) * (TILE / BLOCK);
  const y0 = (cut.y - CUT_REACH) * (TILE / BLOCK);
  eachBlock(w, cut, (bx, by, q, d, l) => {
    if (q < 1 || d < 1 || (half && l > 0)) return;
    const n = hash2(bx, by, SEED + 2);
    const seep = q >= 4 && Math.abs(l) < HALF * 0.7;
    ctx.fillStyle = seep ? (n > 0.93 ? 'rgba(170,195,205,0.55)' : 'rgba(26,36,44,0.72)') : q === 1 ? 'rgba(18,9,6,0.7)' : `rgba(24,12,8,${n < 0.3 ? 0.5 : 0.6})`;
    ctx.fillRect((bx - x0) * u, (by - y0) * u, u, u);
  });
  return c;
}

/** Cut clay stacked by the lip, waiting to be carried off: where, from the middle of the cut's tile, along the shore and in from it. */
export const CLODS: readonly (readonly [number, number])[] = [[-0.62, 0.42], [0.66, 0.36]];
const CLOD_ROWS = ['.hhh..', 'hbbbl.', 'bbbblh', 'brbbll'];
export const clodSprite = (clay: ClayId): HTMLCanvasElement =>
  fromMatrix(`clod:${clay}`, CLOD_ROWS, () => ({ h: CLAY[clay].hi, b: CLAY[clay].top, l: CLAY[clay].low, r: CLAY[clay].riser }));

/** The tiles a cut keeps clear of bushes, reeds, flowers and grass: its own, its ends' and the one stepped from. `f` gets each. */
export function cutTiles(cut: ClayCut, f: (x: number, y: number) => void): void {
  const [ix, iy] = [cut.x - cut.node.x, cut.y - cut.node.y];
  for (let k = -1; k <= 1; k++) for (let i = 0; i <= 1; i++) f(cut.x + ix * i + iy * k, cut.y + iy * i + ix * k);
}

/** Is tile (x, y) ground a cut keeps clear (`cutTiles`)? For one tile at a time; `ready` leaves unmade ground unasked. */
export function onCutGround(w: CutWorld, x: number, y: number, ready?: (x: number, y: number) => boolean): boolean {
  if (!KILN_OPEN) return false;
  let on = false;
  const hit = (tx: number, ty: number) => void (on ||= tx === x && ty === y);
  for (let dy = -2; dy <= 2 && !on; dy++)
    for (let dx = -2; dx <= 2 && !on; dx++) {
      if (ready && !ready(x + dx, y + dy)) continue;
      const n = w.nodeOn(x + dx, y + dy);
      const cut = n && clayCut(w, n);
      if (cut) cutTiles(cut, hit);
    }
  return on;
}

/** East, west, south, north, then the corners: where a post steps to. */
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;

/**
 * Where a signpost on tile (x, y) stands to the eye: its own tile, or one tile on when a clay cut has that ground.
 * A matter of drawing only: the world's decor keeps its tile, so nothing that rolls dice reads a moved post.
 */
export function postSpot(w: CutWorld, x: number, y: number): readonly [number, number] {
  if (onCutGround(w, x, y))
    for (const [dx, dy] of STEPS) if (w.walkable(x + dx, y + dy) && !w.nodeOn(x + dx, y + dy) && !onCutGround(w, x + dx, y + dy)) return [x + dx, y + dy];
  return [x, y];
}

// ------------------------------------------------------------------------------------------------ the yard's kiln
const BRICK = '#9a5a40';
const BRICK_HI = shade(BRICK, 0.2);
const BRICK_LOW = shade(BRICK, -0.25);
const MORTAR = shade(BRICK, -0.42);
const ARCH = shade(BRICK, 0.34);
const SOOT_DARK = '#2a140e';
/** The dome's rows from the top: [left, width] in a kiln 11 wide. */
const DOME: readonly (readonly [number, number])[] = [[3, 5], [2, 7], [1, 9], [1, 9], [0, 11], [0, 11], [0, 11], [0, 11], [0, 11], [0, 11]];

/** The middle of the mouth from the kiln's foot's left corner, in facade pixels. */
export const KILN_MOUTH = { x: 5.5, y: -1.5 } as const;

/** The domed kiln on the solo yard's facade, 11 x 10 px, its foot's left corner at (x, y) of the facade's canvas. */
export function drawYardKiln(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const top = y - DOME.length;
  const put = (dx: number, dy: number, w: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + dx, top + dy, w, 1);
  };
  DOME.forEach(([l, w], r) => {
    put(l, r, w, BRICK);
    put(l, r, 1, BRICK_HI);
    put(l + w - 2, r, 2, BRICK_LOW);
  });
  // brick courses, their joints staggered
  for (const r of [3, 6]) put(1, r, 9, MORTAR);
  for (const [dx, r] of [[4, 1], [7, 2], [3, 4], [8, 5], [2, 7], [9, 8]] as const) put(dx, r, 1, MORTAR);
  put(0, 9, 11, MORTAR);
  // the mouth, 3 px, under a ring of pale headers
  put(4, 5, 3, ARCH);
  put(3, 6, 1, ARCH);
  put(7, 6, 1, ARCH);
  put(5, 6, 1, SOOT_DARK);
  for (let r = 7; r < 10; r++) {
    put(3, r, 1, ARCH);
    put(7, r, 1, ARCH);
    put(4, r, 3, SOOT_DARK);
  }
}

// ------------------------------------------------------------------------------------------------ the fire
/** The five paints of a fire, dull to white, and the colours' lower edges in thirds of a degree (kilnfire.ts `wordAt`). */
const PAINT = ['#5a2018', '#c83a28', '#f07828', '#ffd070', '#fff6e0'] as const;
const HALO = ['150,50,30', '230,75,45', '255,140,50', '255,210,115', '255,240,215'] as const;
const band = (heat: number) => (heat < 40 * 3 ? 0 : heat < 56 * 3 ? 1 : heat < 72 * 3 ? 2 : heat <= 88 * 3 ? 3 : 4);
/** What the fire casts round it: redder than the fire itself, or grass takes a yellow light for green. */
const CAST = ['#a8381c', '#d8481e', '#ff6a24', '#ff7c30', '#ff9850'] as const;
/** The CSS colour of a fire's light at this heat (the 3D view's lamp at the mouth). */
export const kilnLight = (heat: number): string => CAST[band(heat)];

const discs = new Map<string, HTMLCanvasElement>();
/** A soft round light, painted once a colour: `mid` its strength a third of the way out. */
function disc(rgb: string, mid: number): HTMLCanvasElement {
  let c = discs.get(rgb);
  if (c) return c;
  discs.set(rgb, (c = makeCanvas(64, 64)));
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${rgb},0.9)`);
  gr.addColorStop(0.35, `rgba(${rgb},${mid})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  return c;
}
/** Firelight lying on the ground before the mouth, wide and low (tiles), and its strength by the fire and the night. */
export const HEARTH = { w: 4.4, h: 1.9 } as const;
export const hearthDisc = () => disc('255,132,48', 0.42);
export const hearthGlow = (heat: number, night: number, t: number): number => Math.min(1, 0.4 + heat / 400) * (0.3 + 0.4 * night) * (0.94 + Math.sin(t * 7.3) * 0.04 + Math.sin(t * 17.1) * 0.02);

const PUFFS = 6;

/** The mouth's glow (by `heat`, thirds of a degree); (sx, sy): the mouth on the screen; `t`: seconds; `wide`: how many of the yard kiln's mouths wide the hearth is. */
export function drawKilnFire(ctx: CanvasRenderingContext2D, sx: number, sy: number, s: number, heat: number, t: number, wide = 1): void {
  if (heat <= 0) return;
  const b = band(heat);
  const k = Math.min(1, heat / 300);
  const u = (s / 16) * wide;
  const flick = 0.88 + Math.sin(t * 9) * 0.08 + Math.sin(t * 23) * 0.04;
  const alpha = ctx.globalAlpha;
  const op = ctx.globalCompositeOperation;
  const r = s * (0.45 + 0.55 * k);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = (0.25 + 0.4 * k) * flick;
  // on the wall only, down to its foot: the ground has its own light (hearthDisc)
  const cut = (r + 1.5 * u) / (r * 2);
  ctx.drawImage(disc(HALO[b], 0.3), 0, 0, 64, 64 * cut, sx - r, sy - r, r * 2, r * 2 * cut);
  ctx.globalCompositeOperation = op;
  ctx.globalAlpha = alpha;
  // the mouth itself over its own halo, so it keeps its colour, with a brighter heart that stirs
  ctx.fillStyle = PAINT[b];
  ctx.fillRect(sx - 1.5 * u, sy - 1.5 * u, 3 * u, 3 * u);
  ctx.fillRect(sx - 0.5 * u, sy - 2.5 * u, u, u);
  ctx.fillStyle = PAINT[Math.min(PAINT.length - 1, b + 1)];
  ctx.fillRect(sx - 0.5 * u, sy + (Math.sin(t * 7) > 0 ? -0.5 : 0) * u, u, 1.5 * u);
}

/**
 * Classic 2D's smoke off the dome (the 3D view burns a chimney there): small ragged puffs on the art's own pixels, the
 * wind (kilnfire.ts kilnWind) bending them more the higher they have risen; `night` greys them.
 */
export function drawKilnSmoke(ctx: CanvasRenderingContext2D, sx: number, sy: number, s: number, heat: number, wind: number, t: number, night: number): void {
  const u = s / 16;
  const alpha = ctx.globalAlpha;
  const k = Math.min(1, heat / 300);
  ctx.fillStyle = night > 0.5 ? '#6c6a72' : '#b9b4ae';
  for (let i = 0; i < PUFFS; i++) {
    const ph = (t * 0.32 + i / PUFFS) % 1;
    const x = sx + Math.round(wind * ph * ph * 5 + Math.sin(t * 1.3 + i * 2.1) * ph * 1.5) * u;
    const y = sy - Math.round(9 + ph * 17) * u;
    ctx.globalAlpha = 0.6 * (1 - ph) * Math.min(1, ph * 6) * (0.5 + 0.5 * k);
    // 2 px young, 3 then 4 px old, its corners off
    const n = ph < 0.25 ? 2 : ph < 0.6 ? 3 : 4;
    if (n === 2) ctx.fillRect(x - u, y - u, 2 * u, 2 * u);
    else {
      const h = Math.floor(n / 2);
      ctx.fillRect(x - h * u, y - (h - 1) * u, n * u, (n - 2) * u);
      ctx.fillRect(x - (h - 1) * u, y - h * u, (n - 2) * u, u);
      ctx.fillRect(x - (h - 1) * u, y + (n - 1 - h) * u, (n - 2) * u, u);
    }
  }
  ctx.globalAlpha = alpha;
}
