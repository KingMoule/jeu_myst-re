/**
 * The ground of every land that has litter, without a browser (docs/design/look2.md): a patch of each, its usual ground
 * with a grain, and what lies on it (src/render/litter.ts). Look: the ground must stay ground.
 *
 *   npx vite-node scripts/groundsheet.ts [out.png]              every land
 *   npx vite-node scripts/groundsheet.ts marsh tundra [out.png]  only these, side by side
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { hash2 } from '../src/core/rng';
import { T } from '../src/game/world';
import { LANDS, paintLitter } from '../src/render/litter';
import { COARSE_KIND, LOOK_NAMES, lookTileColor, type LookName } from '../src/render/realmlooks';
import { png } from './lib/kitpng';

const args = process.argv.slice(2), out = args.find((a) => a.endsWith('.png')) ?? 'reports/ground.png';
const asked = args.filter((a) => a !== out) as LookName[], looks = asked.length ? asked : (Object.keys(LANDS) as LookName[]);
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
  // what paintLitter needs of a canvas: a tone ('#rrggbb', or '#rrggbbaa' blended over the ground) and a pixel
  const ctx = {
    fillStyle: '' as CanvasRenderingContext2D['fillStyle'],
    fillRect(x: number, y: number) {
      const s = this.fillStyle as string, a = s.length > 7 ? parseInt(s.slice(7), 16) / 255 : 1, o = ((top + y) * W + left + x) * 4;
      for (let c = 0; c < 3; c++) data[o + c] += (parseInt(s.slice(1 + c * 2, 3 + c * 2), 16) - data[o + c]) * a;
    },
  };
  // each land its own run of tiles, so no two patches share a layout; nothing lies below the patch's last row
  paintLitter(ctx, k * 64, 0, TW, (_, y) => (y < TH ? kind : T.ROAD), () => look);
  console.log(`row ${((k / cols) | 0) + 1}, ${(k % cols) + 1}: ${look}`);
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png({ data, w: W, h: H, ox: 0, oy: 0 }, 3));
console.log(out);
