/**
 * The Keeping Pool's look (game/keepingpool.ts): a leaning hauling frame of bog oak (a standing sprite: a voxel model
 * in 3D) over a round eye of black peat water (a ground mark). One sprite pixel is 1/16 tile, anchored bottom centre.
 */
import { MAT } from '../data/items';
import type { PlaceDef } from '../data/places';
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

// SKELETON (ticket W1.1 draws the final piece, spec "Look"): a plain frame with its rope, right in every state.
export function poolRows(rope: PoolRope, frame: number): string[] {
  const W = 17;
  const H = 22;
  const g = Array.from({ length: H }, () => new Array<string>(W).fill('.'));
  for (let y = 2; y < H; y++) for (const x of [2, 14]) g[y][x] = 'b';
  for (let x = 1; x < 16; x++) g[2][x] = 'B';
  if (rope === 'slack') for (let y = 3; y < 8; y++) for (let x = 7; x < 10; x++) g[y][x] = 'r';
  else for (let y = 3; y < H; y++) g[y][8 + (rope === 'tug' && (y + frame) % 4 < 2 ? 1 : 0)] = 'r';
  return g.map((r) => r.join(''));
}

export function poolSprite(rope: PoolRope, frame: number): HTMLCanvasElement {
  const f = rope === 'tug' ? frame & 1 : 0;
  return fromMatrix(`place:pool:${rope}:${f}`, () => poolRows(rope, f), { b: '#4a3626', B: '#6a4e34', r: '#c8b080' });
}

/** The sprite standing at the pool right now (`t`: seconds). */
export const poolPiece = (g: Game, site: PlaceSite, t: number) => poolSprite(poolRope(g, site.id), Math.floor(t * 6 + site.x));

/**
 * The black water under the frame, a ground mark (Renderer.onGround): (sx, sy) its centre and (rx, ry) its radii on
 * the canvas `ctx`, `t` seconds. SKELETON: a flat dark ellipse.
 */
export function drawPoolGround(ctx: CanvasRenderingContext2D, sx: number, sy: number, rx: number, ry: number, rope: PoolRope, t: number) {
  void rope;
  void t;
  ctx.save();
  ctx.fillStyle = 'rgba(16,12,8,0.85)';
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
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
  if (!st.next) return [def.name, `${def.hint} · wants ${poolWants()}`, live];
  return [def.name, `Click to sink ${matList(st.next.put)} (comes up as ${MAT[st.next.out.id].name})`, live];
}
