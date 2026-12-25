/**
 * The map of the solo world (M) in The Cut: the whole land printed as one block (cut/sheets/land.ts), its zones in two inks,
 * with what moves on it drawn over by the renderer (Renderer.drawMinimap). Cut once, the first time it is opened.
 */
import './panels/bigmap.css';
import { MAP_H, MAP_W, T, TOWN_X, TOWN_Y, type World } from '../game/world';
import { ZONES } from '../data/monsters';
import { dress } from './cut/sheets';
import { cutLand } from './cut/sheets/land';
import { worldmap } from './cut/sheets/worldmap';
import { winHead } from './kit/kit';

export const bigMapHtml = (): string => `<div class="bm-sheet frame" data-menu="worldmap">${winHead({ title: 'Map' })}<canvas id="bigmapc"></canvas></div>`;

const INKS = { soot: '#15120e', chalk: '#eef0e2', ink: '#8fbd5b', ink2: '#e0823c', deep: '#3f6a3a' };
let plates: { ink: keyof typeof INKS; d: Path2D }[] | null = null;
let sheet: HTMLCanvasElement | null = null;

/** Where each zone's name bends round the town: the middle of its letters, in turns from east, clockwise; the ink they take. */
const NAMES: [zone: number, at: number, ink: 'soot' | 'chalk'][] = [[1, 0.27, 'soot'], [2, 0.64, 'chalk'], [3, 0.36, 'soot']];
/** The outermost zone has only the corners: its name lies flat along the foot. */
const OUTER = 4;
/** A zone's name and its levels, cut into the land along the middle of its ring. */
function nameZones(ctx: CanvasRenderingContext2D, w: World, k: number, px: number): void {
  ctx.font = `400 ${px}px 'Cut Block', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'bevel';
  ctx.lineWidth = px * 0.34;
  const named = (id: number) => `${ZONES[id].name.replace(/^The /, '')} Lv ${ZONES[id].minLevel}-${ZONES[id].maxLevel}`.toUpperCase();
  // the ground is cleared round each letter, so no tree runs through a name
  const cut = (c: string, x: number, y: number, ink: string, ground: string) => {
    ctx.strokeStyle = ground;
    ctx.strokeText(c, x, y);
    ctx.fillStyle = ink;
    ctx.fillText(c, x, y);
  };
  for (const [id, at, ink] of NAMES) {
    const text = named(id), foot = at < 0.5, ground = INKS[id === 1 ? 'ink' : id === 2 ? 'deep' : 'ink2'];
    // how far out the ring lies there, over the turn the name takes
    let near = Infinity, far = 0;
    for (let r = 8; r < MAP_W; r += 1) {
      const x = Math.round(TOWN_X + Math.cos(at * 2 * Math.PI) * r), y = Math.round(TOWN_Y + Math.sin(at * 2 * Math.PI) * r);
      if (x < 3 || y < 3 || x > MAP_W - 4 || y > MAP_H - 4) break;
      if (w.zoneAt(x, y) === id) (near = Math.min(near, r)), (far = Math.max(far, r));
    }
    if (!far) continue;
    const R = ((near + far) / 2) * k;
    const wide = [...text].map((c) => ctx.measureText(c).width * 1.06), all = wide.reduce((a, b) => a + b, 0);
    let a = at * 2 * Math.PI + ((foot ? 1 : -1) * all) / 2 / R;
    [...text].forEach((c, i) => {
      a += ((foot ? -1 : 1) * wide[i]) / 2 / R;
      ctx.save();
      ctx.translate(TOWN_X * k + Math.cos(a) * R, TOWN_Y * k + Math.sin(a) * R);
      ctx.rotate(a + (foot ? -1 : 1) * (Math.PI / 2));
      cut(c, 0, 0, INKS[ink], ground);
      ctx.restore();
      a += ((foot ? -1 : 1) * wide[i]) / 2 / R;
    });
  }
  ctx.textAlign = 'left';
  cut(named(OUTER), px * 0.6, MAP_H * k - px * 0.9, INKS.soot, INKS.chalk);
}

/** The land at `size` pixels a side; the sea is the black that was never cut. */
function land(w: World, size: number): HTMLCanvasElement {
  if (sheet && sheet.width === size) return sheet;
  plates ??= cutLand({
    w: MAP_W, h: MAP_H, heart: [TOWN_X, TOWN_Y],
    zone: (x, y) => w.zoneAt(x, y),
    water: (x, y) => w.tile(x, y) === T.WATER || w.tile(x, y) === T.DEEP,
    road: (x, y) => w.tile(x, y) === T.ROAD || w.tile(x, y) === T.BRIDGE,
    wood: (x, y) => !!w.solid[w.idx(x, y)] && ![T.WATER, T.DEEP, T.FLOOR, T.WALL, T.LAVA].includes(w.tile(x, y)),
    fire: (x, y) => w.tile(x, y) === T.LAVA,
    roof: (x, y) => w.tile(x, y) === T.FLOOR || w.tile(x, y) === T.WALL,
  }).map((p) => ({ ink: p.ink, d: new Path2D(p.d) }));
  sheet = document.createElement('canvas');
  sheet.width = sheet.height = size;
  const ctx = sheet.getContext('2d')!;
  ctx.fillStyle = INKS.soot;
  ctx.fillRect(0, 0, size, size);
  ctx.scale(size / MAP_W, size / MAP_H);
  for (const p of plates) {
    ctx.fillStyle = INKS[p.ink];
    ctx.fill(p.d);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  nameZones(ctx, w, size / MAP_W, Math.round(size * 0.042));
  return sheet;
}

/** The map is open: its canvas takes the size it is shown at, and the land is laid (`draw`: the renderer's marks over it). */
export function layBigMap(el: HTMLElement, w: World | null, draw: (c: HTMLCanvasElement, land: HTMLCanvasElement | null) => void): void {
  const c = el.querySelector<HTMLCanvasElement>('#bigmapc')!;
  const size = Math.max(200, Math.round(c.clientWidth * (devicePixelRatio || 1)));
  if (c.width !== size) c.width = c.height = size;
  dress(el.querySelector<HTMLElement>('.bm-sheet')!, worldmap);
  draw(c, w && land(w, size));
}
