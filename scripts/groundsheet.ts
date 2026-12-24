/**
 * The ground of every land that has litter, without a browser (docs/design/look2.md): a patch of each, its usual ground
 * with a grain, and what lies on it (src/render/litter.ts). Look: the ground must stay ground.
 *
 *   npx vite-node scripts/groundsheet.ts [out.png]              every land
 *   npx vite-node scripts/groundsheet.ts marsh tundra [out.png]  only these, side by side
 *   npx vite-node scripts/groundsheet.ts cliff ... [out.png]     the same patches under a rock wall (debris2d.ts)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { hash2 } from '../src/core/rng';
import { paintDebris } from '../src/render/debris2d';
import { T } from '../src/game/world';
import { LANDS, paintLitter } from '../src/render/litter';
import { BASE_TILE_COLORS, COARSE_KIND, LOOK_NAMES, lookTileColor, type LookName } from '../src/render/realmlooks';
import { shade } from '../src/render/sprites';
import { png } from './lib/kitpng';

const args = process.argv.slice(2), out = args.find((a) => a.endsWith('.png')) ?? 'reports/ground.png';
const cliff = args.includes('cliff'), asked = args.filter((a) => a !== out && a !== 'cliff') as LookName[], looks = asked.length ? asked : (Object.keys(LANDS) as LookName[]);
const TW = 12, TH = 6, TS = 16, GAP = 3, PW = TW * TS, PH = TH * TS;
const cols = Math.min(looks.length, 4), W = cols * (PW + GAP) + GAP, H = Math.ceil(looks.length / cols) * (PH + GAP) + GAP;
const data = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < W * H; i++) data.set([0x15, 0x10, 0x0b, 255], i * 4);

looks.forEach((look, k) => {
  if (!LANDS[look]) throw new Error(`"${look}" is not a land with litter`);
  const left = GAP + (k % cols) * (PW + GAP), top = GAP + ((k / cols) | 0) * (PH + GAP), kind = COARSE_KIND[look];
  const rgb = parseInt(lookTileColor(LOOK_NAMES.indexOf(look), kind).slice(1), 16);
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < PW; x++) {
      const amt = (hash2(x >> 1, y >> 1, 5) - 0.5) * 0.12, o = ((top + y) * W + left + x) * 4;
      for (let c = 0; c < 3; c++) { const v = (rgb >> (16 - c * 8)) & 255; data[o + c] = amt < 0 ? v * (1 + amt) : v + (255 - v) * amt; }
    }
  // what the painters need of a canvas: a tone ('#rrggbb', '#rrggbbaa' blended over the ground, or shade()'s 'rgb()') and a pixel
  const ctx = {
    fillStyle: '' as CanvasRenderingContext2D['fillStyle'],
    fillRect(x: number, y: number) {
      const s = this.fillStyle as string, hex = s[0] === '#', a = hex && s.length > 7 ? parseInt(s.slice(7), 16) / 255 : 1, o = ((top + y) * W + left + x) * 4;
      const to = hex ? [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) : s.match(/\d+/g)!.map(Number);
      for (let c = 0; c < 3; c++) data[o + c] += (to[c] - data[o + c]) * a;
    },
  };
  // each land its own run of tiles, so no two patches share a layout; nothing lies below the patch's last row
  // (`cliff`: rock fills the top of the patch, one to three tiles deep, so its foot steps as the barrier's does)
  const rock = (x: number, y: number) => cliff && y < 1 + Math.floor(hash2(x >> 1, k, 9) * 3);
  const tile = (x: number, y: number) => (rock(x - k * 64, y) ? T.WALL : y < TH ? kind : T.ROAD);
  for (let y = 0; y < PH; y += 2)
    for (let x = 0; x < PW; x += 2) {
      if (!rock(x >> 4, y >> 4)) continue;
      // the wall's courses, as the renderer's tileAmt lays them
      const n = hash2(k * 1024 + x, y, 7), bx = ((x % 16) + (((y % 16) >> 2) % 2) * 4) % 8, foot = y % 16 >= 13 && !rock(x >> 4, (y >> 4) + 1);
      ctx.fillStyle = shade(BASE_TILE_COLORS[T.WALL], y % 4 === 0 || bx === 0 ? -0.35 : (n - 0.5) * 0.12 + 0.05);
      for (let i = 0; i < 4; i++) ctx.fillRect(x + (i & 1), y + (i >> 1));
      if (foot) { ctx.fillStyle = '#00000059'; for (let i = 0; i < 4; i++) ctx.fillRect(x + (i & 1), y + (i >> 1)); }
    }
  paintLitter(ctx, k * 64, 0, TW, tile, () => look);
  paintDebris(ctx, k * 64, 0, TW, tile, () => false);
  console.log(`row ${((k / cols) | 0) + 1}, ${(k % cols) + 1}: ${look}`);
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png({ data, w: W, h: H, ox: 0, oy: 0 }, 3));
console.log(out);
