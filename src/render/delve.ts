/**
 * Drawing for the Hollow Stair: the entrance, the floor's props (stairs up and down, the chest) and the darkness
 * below. Holes, seals and pools of light lie on the ground (the ground layer in 3D, under feet and walls); what stands
 * up (standing stones, the steps of the way up, the arch over the way down, the chest) is pixel sprites drawn through
 * the renderer's drawSprite, so the 3D view turns them into voxel models. Labels are 2D overlays.
 */
import type { Game } from '../game/game';
import { DELVE_NAME, DT_FLOOR, DT_ROCK, DT_WALL, biomeLabel, delveEntrance, delveLight } from '../game/dungeon';
import type { VoxelOpts } from './three/voxel';
import { ARCH_H, CHEST_HALF, CHEST_LID_BACK, STEPS, STEP_HALF, archSprite, chestBoxSprite, chestLidSprite, chestSprite, menhirSprite, sealSprite, stairwellSprite, stepSprite, stepY } from './delveprops';

export { DT_FLOOR, DT_WALL };
export const DELVE_TILE_COLORS: Record<number, string> = {
  [DT_FLOOR]: '#3b3833',
  [DT_WALL]: '#24201d',
  [DT_ROCK]: '#0b0a0a',
};

type W2S = (x: number, y: number) => [number, number];
/** World point `h` tiles above the ground -> screen (the 3D view projects it; classic 2D shifts it up). */
type W2SH = (x: number, y: number, h: number) => [number, number];
type InView = (x: number, y: number) => boolean;
export interface Drawable {
  y: number;
  f: () => void;
}

/** What the props need from the renderer. */
export interface PropHost {
  /** True in the 3D view: models are solid (the steps' treads are their own top faces, not painted). */
  readonly solid: boolean;
  /** A standing sprite with its feet at (x, y). `at`: the tile a click there acts on (it lights up under the cursor). */
  sprite(spr: HTMLCanvasElement, x: number, y: number, vox: VoxelOpts, at?: readonly [number, number]): void;
  /** A soft glow (2D overlay, added light) `h` tiles over (x, y): `rgb` "r,g,b", `k` strength, `r` radius in tiles. */
  glow(x: number, y: number, h: number, rgb: string, k: number, r: number): void;
  /** A real light in 3D (pooled lamp lights; nothing in classic 2D). */
  light(x: number, y: number, h: number, rgb: string, k: number): void;
}

const CHEST_VOX: VoxelOpts = { flat: true, maxHalf: CHEST_HALF };
const LID_VOX: VoxelOpts = { flat: true, maxHalf: 1 };
const STEP_VOX: VoxelOpts = { flat: true, maxHalf: STEP_HALF };
const ARCH_VOX: VoxelOpts = { flat: true, maxHalf: 3 };
const STONE_VOX: VoxelOpts = { maxHalf: 2 };
const VIOLET = '170,120,255';
/** The way up's daylight, falling from above. */
const DAYLIGHT = '255,236,196';
/** Where the steps of the way up start (their foot), below the start tile's top edge. */
const STEPS_FOOT = 0.6;
/** Where the gate stands behind the way down (its feet), from the stairwell tile's top edge: the hole's back rim. */
const GATE_BACK = 0.05;
/** The gate's rune: its height over the gate's feet (tiles). */
const RUNE_H = (ARCH_H - 4.5) / 16;
/** Heights (tiles) the labels float at over their tile. */
const LABEL_H = { entrance: 1.55, up: 1.3, down: ARCH_H / 16 + 0.35 };

/** The tiles the Stair's props stand on (in view checks). */
export function delveAnchors(g: Game): readonly (readonly [number, number])[] {
  const run = g.delve;
  if (!run) return [delveEntrance(g.world)];
  const f = run.floor;
  return [f.start, f.stairs, f.chest];
}

/** The violet light breathing out of an open way down. */
function pitGlow(ctx: CanvasRenderingContext2D, sx: number, sy: number, s: number, t: number) {
  const a = 0.35 + Math.sin(t * 3) * 0.12;
  const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 1.3);
  gr.addColorStop(0, `rgba(${VIOLET},${a.toFixed(3)})`);
  gr.addColorStop(1, `rgba(${VIOLET},0)`);
  ctx.fillStyle = gr;
  ctx.fillRect(sx - s * 1.3, sy - s * 1.3, s * 2.6, s * 2.6);
}

/**
 * The stairwell (the entrance above, or the floor's way down) in the ground art of the chunk at tile (x0, y0), `size`
 * tiles wide: it never changes, so it is painted once with the terrain, on its pixel grid and in its light.
 */
export function drawStairwell(g: Game, ctx: CanvasRenderingContext2D, x0: number, y0: number, size: number) {
  const [x, y] = g.delve ? g.delve.floor.stairs : delveEntrance(g.world);
  if (x < x0 - 2 || y < y0 - 2 || x > x0 + size + 1 || y > y0 + size + 1) return;
  const spr = stairwellSprite(!!g.delve);
  ctx.drawImage(spr, (x - x0) * 16 + 8 - spr.width / 2, (y - y0) * 16 + 8 - spr.height / 2);
}

function label(ctx: CanvasRenderingContext2D, text: string, sx: number, sy: number, s: number, color = '#d9c2ff') {
  ctx.font = `700 ${Math.round(8 + s * 0.28)}px 'Cut Line', sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(text, sx, sy);
  ctx.fillStyle = color;
  ctx.fillText(text, sx, sy);
}

/**
 * What moves on the ground: the glow of an open way down or the warden's seal over it (the stairwell itself is in the
 * ground art, `drawStairwell`), the chest's pool of gold light while it is shut and, in classic 2D (`flat`), its
 * contact shadow (3D has real shadows).
 */
export function delveGround(g: Game, ctx: CanvasRenderingContext2D, w2s: W2S, s: number, t: number, flat: boolean, inView: InView) {
  const run = g.delve;
  if (!run) {
    const [ex, ey] = delveEntrance(g.world);
    if (!inView(ex, ey)) return;
    const [sx, sy] = w2s(ex + 0.5, ey + 0.5);
    pitGlow(ctx, sx, sy, s, t);
    return;
  }
  const f = run.floor;
  const [dx, dy] = f.stairs;
  if (inView(dx, dy)) {
    const [sx, sy] = w2s(dx + 0.5, dy + 0.5);
    if (run.stairsOpen) pitGlow(ctx, sx, sy, s, t);
    else {
      // a warden's seal, on the pixel grid of the stairwell under it
      const spr = sealSprite();
      const [ax, ay] = w2s(dx + 0.5 - spr.width / 32, dy + 0.5 - spr.height / 32);
      const [bx, by] = w2s(dx + 0.5 + spr.width / 32, dy + 0.5 + spr.height / 32);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 0.75 + Math.sin(t * 4) * 0.2;
      ctx.drawImage(spr, ax, ay, bx - ax, by - ay);
      ctx.restore();
    }
  }
  const [cx, cy] = f.chest;
  if (inView(cx, cy)) {
    const [sx, sy] = w2s(cx + 0.5, cy + 0.7);
    if (flat) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, s * 0.5, s * 0.15, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!run.chestOpened) {
      const gl = 0.22 + Math.sin(t * 2.5) * 0.08;
      const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, s * 0.95);
      gr.addColorStop(0, `rgba(255,215,120,${gl.toFixed(3)})`);
      gr.addColorStop(1, 'rgba(255,215,120,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(sx - s, sy - s, s * 2, s * 2);
    }
  }
}

/** What stands up, y-sorted by the renderer (classic 2D draws them back to front; 3D just builds the models). */
export function delveProps(g: Game, t: number, host: PropHost, inView: InView): Drawable[] {
  const out: Drawable[] = [];
  const run = g.delve;
  if (!run) {
    const at = delveEntrance(g.world);
    const [ex, ey] = at;
    if (!inView(ex, ey)) return out;
    // two leaning standing stones keep the stairwell; a violet rune in each
    out.push({ y: ey + 0.45, f: () => host.sprite(menhirSprite(19, -1), ex + 0.5 - 0.94, ey + 0.45, STONE_VOX, at) });
    out.push({ y: ey + 0.45, f: () => host.sprite(menhirSprite(20, 1), ex + 0.5 + 0.94, ey + 0.45, STONE_VOX, at) });
    return out;
  }
  const f = run.floor;
  const [ux, uy] = f.start;
  if (inView(ux, uy)) {
    // the way up: stone steps climbing away from the viewer, daylight falling on them from somewhere far above
    const foot = uy + STEPS_FOOT;
    for (let i = 0; i < STEPS; i++) {
      const y = stepY(foot, i);
      out.push({ y, f: () => host.sprite(stepSprite(i, host.solid ? 0 : 3), ux + 0.5, y, STEP_VOX, f.start) });
    }
    const top = stepY(foot, STEPS - 1);
    out.push({
      y: top,
      f: () => {
        host.glow(ux + 0.5, top, 0.9, DAYLIGHT, 0.5 + Math.sin(t * 1.3) * 0.04, 1.5);
        host.light(ux + 0.5, top - 0.2, 1.6, DAYLIGHT, 0.6);
      },
    });
  }
  const [dx, dy] = f.stairs;
  if (inView(dx, dy)) {
    // the way down: a gate at the back of the stairwell; its rune smoulders until the warden falls, then burns bright
    const gy = dy + GATE_BACK;
    out.push({
      y: gy,
      f: () => {
        host.sprite(archSprite(run.stairsOpen), dx + 0.5, gy, ARCH_VOX, f.stairs);
        if (run.stairsOpen) host.light(dx + 0.5, dy + 0.5, 0.25, VIOLET, 0.75 + Math.sin(t * 3) * 0.1);
        host.glow(dx + 0.5, gy, RUNE_H, VIOLET, run.stairsOpen ? 0.6 : 0.25, 0.45);
      },
    });
  }
  const [cx, cy] = f.chest;
  if (inView(cx, cy)) {
    if (run.chestOpened) {
      // the lid thrown back behind the emptied box
      out.push({ y: cy + 0.7 - CHEST_LID_BACK, f: () => host.sprite(chestLidSprite(), cx + 0.5, cy + 0.7 - CHEST_LID_BACK, LID_VOX) });
      out.push({ y: cy + 0.7, f: () => host.sprite(chestBoxSprite(), cx + 0.5, cy + 0.7, CHEST_VOX) });
    } else
      out.push({
        y: cy + 0.7,
        f: () => {
          host.sprite(chestSprite(), cx + 0.5, cy + 0.7, CHEST_VOX, f.chest);
          host.glow(cx + 0.5, cy + 0.7, 0.45, '255,215,120', 0.3 + Math.sin(t * 2.5) * 0.1, 0.8);
        },
      });
  }
  return out;
}

/** The names over the stairs (2D overlay text): `w2s` projects a point `h` tiles above the ground. */
export function delveLabels(g: Game, ctx: CanvasRenderingContext2D, w2s: W2SH, s: number, inView: InView) {
  const run = g.delve;
  if (!run) {
    const [ex, ey] = delveEntrance(g.world);
    if (!inView(ex, ey)) return;
    const [sx, sy] = w2s(ex + 0.5, ey + 0.5, LABEL_H.entrance);
    return label(ctx, 'The Hollow Stair', sx, sy, s);
  }
  const f = run.floor;
  const [ux, uy] = f.start;
  if (inView(ux, uy)) {
    const [sx, sy] = w2s(ux + 0.5, stepY(uy + STEPS_FOOT, STEPS - 1), LABEL_H.up);
    label(ctx, 'Way up', sx, sy, s, '#ffe6a8');
  }
  const [dx, dy] = f.stairs;
  if (inView(dx, dy)) {
    const [sx, sy] = w2s(dx + 0.5, dy + GATE_BACK, LABEL_H.down);
    label(ctx, run.stairsOpen ? `Down to depth ${run.depth + 1}` : 'Sealed stair', sx, sy, s);
  }
}

/** Darkness below: a pool of light around the player, torches punching warm holes. */
export function drawDelveDark(g: Game, ctx: CanvasRenderingContext2D, w2s: W2S, s: number, t: number, cw: number, ch: number) {
  const [px, py] = w2s(g.p.x, g.p.y - 0.4);
  const biome = g.delve?.floor.biome;
  const rad = s * (delveLight(biome?.mod.id) + Math.sin(t * 5) * 0.08);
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
