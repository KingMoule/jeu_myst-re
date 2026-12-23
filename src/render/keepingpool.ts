/**
 * The Keeping Pool's look (game/keepingpool.ts): a leaning hauling frame of bog oak (a standing sprite: a voxel model
 * in 3D) over a round eye of black peat water (a ground mark). One sprite pixel is 1/16 tile, anchored bottom centre.
 */
import { MAT } from '../data/items';
import type { PlaceDef } from '../data/places';
import { mine } from '../game/actor';
import type { Game } from '../game/game';
import { matList, poolState, poolWants } from '../game/keepingpool';
import { untilNextDay } from '../game/ruins';
import type { PlaceSite } from '../game/world';
import { fromMatrix } from './sprites';

/** The rope: `slack` (empty: coiled on the arm), `down` (a bundle lies below), `tug` (ripe: something pulls it). */
export type PoolRope = 'slack' | 'down' | 'tug';
export const poolRope = (g: Game, id: string): PoolRope => {
  const st = poolState(g, id);
  return st.ripe ? 'tug' : st.sunk ? 'down' : 'slack';
};

/** The letters of `poolRows`: bog oak (`b`, its dark side `B`, the lit beam `L`), moss, rope, iron and the pulley. */
export const POOL_PAL: Record<string, string> = {
  b: '#4a3626', B: '#35261a', L: '#6e5236', m: '#5e7a3a', M: '#7a9a4a', r: '#c8b080', R: '#a08a5c', i: '#5a5e66', p: '#8a6a44',
};

/**
 * The hauling frame (17 x 23 px): a leaning gallows of bog oak with a pulley under its beam. `slack`: the rope coiled
 * on the right post, an iron hook hanging; `down`: the rope drops to the foot of the sprite; `tug`: the same rope,
 * bowing left and right with `frame` 0/1.
 */
export function poolRows(rope: PoolRope, frame: number): string[] {
  const W = 17;
  const H = 23;
  const g = Array.from({ length: H }, () => new Array<string>(W).fill('.'));
  const put = (c: string, ...at: (readonly [number, number])[]) => {
    for (const [x, y] of at) g[y][x] = c;
  };
  // the two posts, the right one shorter, so the frame leans
  for (let y = 3; y < H; y++) put('b', [2, y]), put('B', [3, y]);
  for (let y = 5; y < H; y++) put('b', [13, y]), put('B', [14, y]);
  // the crossbeam, from (1,3) down to (15,5), lit along its top
  for (let x = 1; x <= 15; x++) {
    const y = 3 + Math.round((x - 1) / 7);
    put('L', [x, y]);
    put('b', [x, y + 1]);
  }
  // a brace under each end of the beam
  put('B', [4, 8], [5, 7], [6, 6], [10, 6], [11, 7], [12, 8]);
  // moss on the beam's left end and at both feet
  put('M', [1, 2], [1, 21], [15, 21]);
  put('m', [2, 2], [3, 2], [0, 22], [1, 22], [15, 22], [16, 22]);
  // the pulley and its pin (the pin catches the light as the rope is tugged)
  for (let y = 6; y <= 8; y++) for (let x = 7; x <= 9; x++) put('p', [x, y]);
  const f = frame & 1;
  put(rope === 'tug' && f ? 'r' : 'i', [8, 7]);
  if (rope === 'slack') {
    for (let y = 10; y <= 13; y++) for (let x = 12; x <= 15; x++) put(y % 2 ? 'R' : 'r', [x, y]);
    put('r', [8, 9], [8, 10], [8, 11]);
    put('i', [8, 12], [9, 12]);
  } else {
    for (let y = 9; y < H; y++) put('r', [rope === 'tug' && y >= 12 ? (f ? 9 : 7) : 8, y]);
  }
  return g.map((r) => r.join(''));
}

export function poolSprite(rope: PoolRope, frame: number): HTMLCanvasElement {
  const f = rope === 'tug' ? frame & 1 : 0;
  return fromMatrix(`place:pool:${rope}:${f}`, () => poolRows(rope, f), POOL_PAL);
}

/** The sprite standing at the pool right now (`t`: seconds). */
export const poolPiece = (g: Game, site: PlaceSite, t: number) => poolSprite(poolRope(g, site.id), Math.floor(t * 6 + site.x));

/**
 * The black water under the frame, a ground mark (Renderer.onGround): (sx, sy) its centre and (rx, ry) its radii on
 * the canvas `ctx`, `t` seconds. A wet moss rim round black peat water; the water tells the rope's state (a drifting
 * glint, one slow ring, or quick rings and bubbles). The ground layer is unlit: `night` (0..1, 3D only; classic 2D tints
 * the whole view) sinks its peat brown to black under a small cold sheen.
 */
export function drawPoolGround(ctx: CanvasRenderingContext2D, sx: number, sy: number, rx: number, ry: number, rope: PoolRope, t: number, night = 0) {
  const disc = (fill: string, k: number, dx = 0, dy = 0) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(sx + dx, sy + dy, rx * k, ry * k, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  /** A ring spreading from the centre, `ph` 0..1 through its life. */
  const ring = (ph: number) => {
    const k = 0.1 + 0.6 * ph;
    ctx.strokeStyle = `rgba(176,170,140,${0.6 * (1 - ph)})`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * k, ry * k, 0, 0, Math.PI * 2);
    ctx.stroke();
  };
  ctx.save();
  const mix = (a: number, b: number) => Math.round(a + (b - a) * night);
  disc(`rgba(${mix(62, 22)},${mix(74, 32)},${mix(38, 26)},0.55)`, 1);
  disc(`rgba(${mix(14, 3)},${mix(11, 5)},${mix(8, 9)},${0.92 + 0.06 * night})`, 0.84);
  disc(`rgba(${mix(92, 58)},${mix(66, 78)},${mix(34, 112)},${0.35 - 0.15 * night})`, 0.5 - 0.2 * night, -0.2 * rx, -0.2 * ry);
  ctx.lineWidth = Math.max(1, rx * 0.025);
  if (rope === 'slack') {
    const a = (t * 0.35) % (Math.PI * 2);
    ctx.strokeStyle = 'rgba(200,196,170,0.28)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * 0.6, ry * 0.6, 0, a, a + 1.1);
    ctx.stroke();
  } else if (rope === 'down') {
    ring((t / 3) % 1);
  } else {
    for (let i = 0; i < 3; i++) {
      const age = (t + 3 - i) % 3;
      if (age < 1.2) ring(age / 1.2);
    }
    // bubbles rise and burst, three at a time
    for (let i = 0; i < 3; i++) {
      const ph = (t * 0.5 + i / 3) % 1;
      const r = Math.max(1, rx * 0.05 * (0.4 + ph));
      ctx.strokeStyle = `rgba(150,160,120,${0.7 * (1 - ph)})`;
      ctx.beginPath();
      ctx.ellipse(sx + Math.sin(i * 2.3 + 1) * rx * 0.45, sy + Math.cos(i * 1.7) * ry * 0.4, r, r * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** The hover badge over the pool: [title, line, line colour]. */
export function poolBadge(g: Game, site: PlaceSite, def: PlaceDef): [string, string, string] {
  const st = poolState(g, site.id);
  const live = '#cfc6b0';
  if (st.sunk) {
    const back = matList({ id: st.sunk.out.id, qty: st.qty });
    if (!st.days) return [def.name, `${def.spent} · back in ${Math.ceil(untilNextDay(g.now) / 3600)}h`, '#a8a090'];
    if (st.ripe) return [def.name, `Something is tugging the rope! Click to haul up ${back}, and whatever holds it`, '#ffb070'];
    return [def.name, `Click to haul up ${back}, or let it lie: it gains for ${st.sunk.out.qty.length} days`, live];
  }
  // The first click only looks: no promise of a sink before it.
  if (!mine(g).places?.found.includes(site.id)) return [def.name, `${def.hint} · wants ${poolWants()}`, live];
  if (!st.next) return [def.name, `${def.hint} · wants ${poolWants()}`, live];
  return [def.name, `Click to sink ${matList(st.next.put)} (comes up as ${MAT[st.next.out.id].name})`, live];
}
