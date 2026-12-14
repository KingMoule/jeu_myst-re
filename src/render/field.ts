import { hash2 } from '../core/rng';
import { CROP, CROPS } from '../data/crops';
import { PLOT_COUNT } from '../data/crops';
import { growthStage, plotsUnlocked } from '../game/farming';
import type { Game } from '../game/game';
import type { Station } from '../game/world';
import { cropSprite } from './sprites';

/** Tilled soil with furrows and a little fence (static: drawn into the terrain chunk cache). */
export function drawFieldSoil(ctx: CanvasRenderingContext2D, st: Station, ox: number, oy: number, TS: number) {
  const W = st.w * TS;
  const H = st.h * TS;
  ctx.fillStyle = '#5a3e26';
  ctx.fillRect(ox, oy, W, H);
  for (let x = 0; x < st.w; x++)
    for (let y = 0; y < st.h; y++) {
      const px = ox + x * TS;
      const py = oy + y * TS;
      ctx.fillStyle = x < 3 ? '#6b4a2c' : '#634428';
      ctx.fillRect(px + 1, py + 1, TS - 2, TS - 2);
      ctx.fillStyle = '#4a321e';
      for (let k = 0; k < 3; k++) ctx.fillRect(px + 2, py + 3 + k * 5, TS - 4, 1);
    }
  // a low fence on the short sides, with a gap between the player's rows and the commons
  ctx.fillStyle = '#8a6a40';
  ctx.fillRect(ox - 2, oy - 2, 2, H + 4);
  ctx.fillRect(ox + W, oy - 2, 2, H + 4);
  ctx.fillStyle = '#c9a070';
  ctx.fillRect(ox + 3 * TS - 1, oy - 3, 2, 4);
}

type Drawable = { y: number; f: () => void };

/** Crops on the field: the player's plots by real growth, the commons rows by the realm's rhythm. */
export function fieldDrawables(g: Game, draw: (spr: HTMLCanvasElement, x: number, y: number) => void): Drawable[] {
  const f = g.world.stations.find((s) => s.id === 'field');
  if (!f || g.delve) return [];
  const out: Drawable[] = [];
  const now = Date.now();
  const plots = g.p.plots ?? [];
  const open = plotsUnlocked(g.p.xp.cultivation ?? 0);
  for (let i = 0; i < Math.min(open, PLOT_COUNT); i++) {
    const p = plots[i];
    const c = p ? CROP[p.crop] : undefined;
    if (!p || !c) continue;
    const x = f.bx + (i % 3) + 0.5;
    const y = f.by + Math.floor(i / 3) + 1;
    const spr = cropSprite(growthStage(p, now), c.leaf, c.fruit);
    out.push({ y: y - 0.05, f: () => draw(spr, x, y - 0.1) });
  }
  // commons rows tended by other adventurers
  for (let cx = 3; cx < f.w; cx++)
    for (let cy = 0; cy < f.h; cy++) {
      const h = hash2(cx, cy, 77);
      const c = CROPS[Math.floor(h * 3)];
      const stage = Math.floor(g.now / 150 + h * 4) % 4;
      const x = f.bx + cx + 0.5;
      const y = f.by + cy + 1;
      const spr = cropSprite(stage, c.leaf, c.fruit);
      out.push({ y: y - 0.05, f: () => draw(spr, x, y - 0.1) });
    }
  return out;
}
