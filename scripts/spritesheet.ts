/**
 * Sheets of the game's standing sprites without a browser (docs/design/look2.md): every creature, tree and stone as the
 * classic view draws it, and what its 3D model costs in triangles (what is seen of it
 * and what casts its shadow together: all that a frame draws of it).
 *
 *   npx vite-node scripts/spritesheet.ts [beasts|nature|all] [out.png]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { png } from './lib/kitpng';
import './lib/nocanvas';
import { MONSTERS } from '../src/data/monsters';
import { lookOfMonster, monsterSprite, spritePixels } from '../src/render/sprites';
import { voxelModel } from '../src/render/three/voxel';
import { NATURE } from './lib/nature';

const args = process.argv.slice(2), out = args.find((a) => a.endsWith('.png')) ?? 'reports/sprites.png', what = args.find((a) => !a.endsWith('.png')) ?? 'all';
const list: [string, HTMLCanvasElement][] = [];
if (what !== 'nature') for (const m of MONSTERS) for (const f of [0, 1]) list.push([`${m.id} ${f}`, monsterSprite(lookOfMonster(m.id, m.shape), m.color, m.accent, f, f === 1)]);
if (what !== 'beasts') list.push(...NATURE());
const COLS = 14, box = 30, H = Math.ceil(list.length / COLS) * box, W = COLS * box, data = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < W * H; i++) data.set([0x55, 0x82, 0x3c, 255], i * 4);
let sum = 0;
list.forEach(([name, c], k) => {
  const px = spritePixels(c)!, tris = voxelModel(c).getIndex()!.count / 3, ox = (k % COLS) * box + ((box - c.width) >> 1), oy = ((k / COLS) | 0) * box + box - 1 - c.height;
  sum += tris;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const o = (y * c.width + x) * 4, q = ((oy + y) * W + ox + x) * 4, a = px.data[o + 3] / 255;
    if (a && oy + y >= 0 && ox + x >= 0) for (let i = 0; i < 3; i++) data[q + i] = data[q + i] * (1 - a) + px.data[o + i] * a;
  }
  console.log(`row ${((k / COLS) | 0) + 1}, ${(k % COLS) + 1}: ${name}  ${tris} triangles`);
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png({ data, w: W, h: H, ox: 0, oy: 0 }, 3));
console.log(`${out}: ${list.length} pictures, ${sum} triangles in all`);
