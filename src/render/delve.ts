/** Drawing for the Hollow Stair: the entrance structure, floor props (stairs, chest) and the darkness below. */
import type { Game } from '../game/game';
import { DELVE_NAME, DT_FLOOR, DT_ROCK, DT_WALL, biomeLabel, delveEntrance } from '../game/dungeon';

export { DT_FLOOR, DT_WALL };
export const DELVE_TILE_COLORS: Record<number, string> = {
  [DT_FLOOR]: '#3b3833',
  [DT_WALL]: '#24201d',
  [DT_ROCK]: '#0b0a0a',
};

type W2S = (x: number, y: number) => [number, number];
export interface Drawable {
  x: number;
  y: number;
  f: () => void;
}

/** A stone stairwell dropping into the dark. */
function pit(ctx: CanvasRenderingContext2D, sx: number, sy: number, s: number, rim: string, glow: string | null, t: number) {
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.ellipse(sx, sy, s * 0.95, s * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#050405';
  ctx.beginPath();
  ctx.ellipse(sx, sy + s * 0.05, s * 0.72, s * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  // steps spiralling down
  ctx.fillStyle = '#5a534c';
  for (let i = 0; i < 4; i++) ctx.fillRect(sx - s * (0.55 - i * 0.1), sy - s * (0.25 - i * 0.13), s * (0.4 - i * 0.07), s * 0.07);
  if (glow) {
    const a = 0.35 + Math.sin(t * 3) * 0.12;
    const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 1.3);
    gr.addColorStop(0, glow.replace('A', String(a)));
    gr.addColorStop(1, glow.replace('A', '0'));
    ctx.fillStyle = gr;
    ctx.fillRect(sx - s * 1.3, sy - s * 1.3, s * 2.6, s * 2.6);
  }
}

function label(ctx: CanvasRenderingContext2D, text: string, sx: number, sy: number, s: number, color = '#d9c2ff') {
  ctx.font = `bold ${Math.round(8 + s * 0.28)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(text, sx, sy);
  ctx.fillStyle = color;
  ctx.fillText(text, sx, sy);
}

export function delveDrawables(g: Game, ctx: CanvasRenderingContext2D, w2s: W2S, s: number, t: number): Drawable[] {
  const out: Drawable[] = [];
  const run = g.delve;
  if (!run) {
    const [ex, ey] = delveEntrance(g.world);
    out.push({
      x: ex + 0.5,
      y: ey + 0.2,
      f: () => {
        const [sx, sy] = w2s(ex + 0.5, ey + 0.5);
        pit(ctx, sx, sy, s, '#6e665c', 'rgba(170,120,255,A)', t);
        // two leaning standing stones
        ctx.fillStyle = '#7d756a';
        ctx.fillRect(sx - s * 1.05, sy - s * 1.25, s * 0.22, s * 1.2);
        ctx.fillRect(sx + s * 0.83, sy - s * 1.3, s * 0.22, s * 1.25);
        ctx.fillStyle = '#9a8fd6';
        ctx.fillRect(sx - s * 0.98, sy - s * 0.95, s * 0.08, s * 0.08);
        ctx.fillRect(sx + s * 0.9, sy - s * 1.0, s * 0.08, s * 0.08);
        label(ctx, 'The Hollow Stair', sx, sy - s * 1.45, s);
      },
    });
    return out;
  }
  const f = run.floor;
  const [ux, uy] = f.start;
  out.push({
    x: ux + 0.5,
    y: uy + 0.2,
    f: () => {
      const [sx, sy] = w2s(ux + 0.5, uy + 0.5);
      ctx.fillStyle = '#6a6258';
      for (let i = 0; i < 4; i++) ctx.fillRect(sx - s * 0.5 + i * s * 0.04, sy + s * 0.3 - i * s * 0.2, s * (1 - i * 0.08), s * 0.16);
      const gr = ctx.createRadialGradient(sx, sy - s * 0.5, 0, sx, sy - s * 0.5, s * 1.4);
      gr.addColorStop(0, 'rgba(255,240,200,0.35)');
      gr.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(sx - s * 1.4, sy - s * 1.9, s * 2.8, s * 2.8);
      label(ctx, 'Way up', sx, sy - s * 0.75, s, '#ffe6a8');
    },
  });
  const [dx, dy] = f.stairs;
  out.push({
    x: dx + 0.5,
    y: dy + 0.2,
    f: () => {
      const [sx, sy] = w2s(dx + 0.5, dy + 0.5);
      pit(ctx, sx, sy, s, '#4a443d', run.stairsOpen ? 'rgba(170,120,255,A)' : null, t);
      if (!run.stairsOpen) {
        // a warden's seal
        ctx.strokeStyle = `rgba(200,140,255,${0.55 + Math.sin(t * 4) * 0.2})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sx, sy + s * 0.05, s * 0.6, s * 0.34, 0, 0, Math.PI * 2);
        ctx.moveTo(sx - s * 0.42, sy - s * 0.18);
        ctx.lineTo(sx + s * 0.42, sy + s * 0.28);
        ctx.moveTo(sx + s * 0.42, sy - s * 0.18);
        ctx.lineTo(sx - s * 0.42, sy + s * 0.28);
        ctx.stroke();
      }
      label(ctx, run.stairsOpen ? `Down to depth ${run.depth + 1}` : 'Sealed stair', sx, sy - s * 0.8, s);
    },
  });
  const [cx, cy] = f.chest;
  out.push({
    x: cx + 0.5,
    y: cy + 0.6,
    f: () => {
      const [sx, sy] = w2s(cx + 0.5, cy + 0.7);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, s * 0.45, s * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6b4423';
      ctx.fillRect(sx - s * 0.4, sy - s * 0.45, s * 0.8, s * 0.45);
      ctx.fillStyle = run.chestOpened ? '#1a120c' : '#7d532c';
      ctx.fillRect(sx - s * 0.4, sy - s * (run.chestOpened ? 0.75 : 0.7), s * 0.8, s * (run.chestOpened ? 0.12 : 0.27));
      ctx.fillStyle = '#d9b44a';
      ctx.fillRect(sx - s * 0.4, sy - s * 0.47, s * 0.8, s * 0.05);
      if (!run.chestOpened) {
        ctx.fillRect(sx - s * 0.06, sy - s * 0.5, s * 0.12, s * 0.14);
        const gl = 0.25 + Math.sin(t * 2.5) * 0.1;
        const gr = ctx.createRadialGradient(sx, sy - s * 0.3, 0, sx, sy - s * 0.3, s);
        gr.addColorStop(0, `rgba(255,215,120,${gl})`);
        gr.addColorStop(1, 'rgba(255,215,120,0)');
        ctx.fillStyle = gr;
        ctx.fillRect(sx - s, sy - s * 1.3, s * 2, s * 2);
      }
    },
  });
  return out;
}

/** Darkness below: a pool of light around the player, torches punching warm holes. */
export function drawDelveDark(g: Game, ctx: CanvasRenderingContext2D, w2s: W2S, s: number, t: number, cw: number, ch: number) {
  const [px, py] = w2s(g.p.x, g.p.y - 0.4);
  const biome = g.delve?.floor.biome;
  const rad = s * ((biome?.mod.id === 'lightless' ? 4.2 : 7.5) + Math.sin(t * 5) * 0.08);
  const gr = ctx.createRadialGradient(px, py, s * 1.5, px, py, rad);
  gr.addColorStop(0, 'rgba(4,3,8,0)');
  gr.addColorStop(1, `rgba(4,3,8,${biome?.mod.id === 'lightless' ? 0.92 : 0.78})`);
  ctx.fillStyle = gr;
  ctx.fillRect(px - cw * 2, py - ch * 2, cw * 4, ch * 4);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const d of g.world.decor) {
    if (d.kind !== 'lamp') continue;
    const [sx, sy] = w2s(d.x + 0.5, d.y - 0.3);
    if (sx < -200 || sy < -200 || sx > cw + 200 || sy > ch + 200) continue;
    const r = s * (2.4 + Math.sin(t * 7 + d.x) * 0.12);
    const tg = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
    const tc = biome?.def.torch ?? '255,150,60';
    tg.addColorStop(0, `rgba(${tc},0.28)`);
    tg.addColorStop(1, `rgba(${tc},0)`);
    ctx.fillStyle = tg;
    ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
  }
  ctx.restore();
  label(ctx, `${DELVE_NAME[0].toUpperCase()}${DELVE_NAME.slice(1)} · depth ${g.delve?.depth ?? 0}`, cw / 2, 64, s * 1.4);
  if (biome) label(ctx, biomeLabel(biome), cw / 2, 64 + Math.round(10 + s * 0.45), s * 0.95, biome.mod.id === 'none' ? '#b9a8d8' : '#ffcf8a');
}
