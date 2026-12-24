/**
 * Sheets of item icons without a browser (docs/design/look2.md): look at the picture before you ship the item.
 *
 *   npx vite-node scripts/iconsheet.ts [out.png]                    every shape, in its own material
 *   npx vite-node scripts/iconsheet.ts items [out.png]              every item of the game that has a picture (lists the others)
 *   npx vite-node scripts/iconsheet.ts named [out.png]              every named piece of gear, base by base, the plain one first
 *   npx vite-node scripts/iconsheet.ts signs [out.png]              the interface's own signs, then the attunements
 *   npx vite-node scripts/iconsheet.ts 'fang/drop+ember#c04030' ... these looks, big, each with its colour at the end
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { PATTERN } from '../src/data/itembook';
import { BASES, MATERIALS } from '../src/data/items';
import { GEAR_TINT } from '../src/render/icons/gearshapes';
import { IC, paintIcon, readLook } from '../src/render/icons/kit';
import { lookOf } from '../src/render/icons/looks';
import { NAMED } from '../src/render/icons/namedlooks';
import { SHAPES } from '../src/render/icons/shapes';
import { ATTUNE, SIGNS } from '../src/ui/kit/signs';
import { png } from './lib/kitpng';

const args = process.argv.slice(2), out = args.find((a) => a.endsWith('.png')) ?? 'reports/icons.png', asks = args.filter((a) => a !== out && !['items', 'named', 'signs'].includes(a));
const HUES = ['#c98a5a', '#8d8d95', '#6fae5a', '#4d82ec', '#d8643a', '#d8d2ff', '#e8cf8a', '#a6e4ff'];
const cells: [name: string, look: string, color: string][] = [];
if (asks.length) for (const a of asks) { const i = a.lastIndexOf('#') > a.lastIndexOf('~') + 1 ? a.lastIndexOf('#') : a.length; cells.push([a, a.slice(0, i), a.slice(i) || HUES[0]]); }
else if (args.includes('items')) for (const d of [...MATERIALS, ...BASES]) { const l = lookOf(d); if (l) cells.push([d.id, l, 'color' in d ? d.color : GEAR_TINT[d.leather ? 'leather' : d.wood ? 'wood' : 'metal'][2]]); else console.log('no picture yet:', d.id, d.icon); }
else if (args.includes('named')) for (const b of BASES) {
  const tint = GEAR_TINT[b.leather ? 'leather' : b.wood ? 'wood' : 'metal'], own = NAMED.filter((n) => n.base === b.id);
  cells.push([b.id, lookOf(b)!, tint[2]]);
  for (const n of own) cells.push([n.id, n.look, tint[PATTERN[n.id]?.tier ?? 2]]);
  while (cells.length % 12) cells.push(['', '', '']);
}
else if (args.includes('signs')) for (const [id, look] of Object.entries({ ...SIGNS, ...ATTUNE })) cells.push([id, look, HUES[0]]);
else Object.keys(SHAPES).forEach((n, i) => cells.push([n, n, HUES[i % HUES.length]], [`${n} 2`, n, HUES[(i + 3) % HUES.length]]));

const named = args.includes('named'), up = named ? 5 : !asks.length ? 3 : asks.length > 16 ? 4 : 10, box = IC + 3, cols = named ? 12 : Math.min(asks.length || 16, 16), W = cols * box, H = Math.ceil(cells.length / cols) * box;
const data = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < W * H; i++) { const x = i % W % box, y = ((i / W) | 0) % box, rim = !x || !y ? 0 : 1; data.set(rim ? [0x15, 0x10, 0x0b, 255] : [0x3a, 0x2c, 0x1c, 255], i * 4); }
cells.forEach(([name, text, color], k) => {
  if (!text) return;
  const look = readLook(text);
  if (!look) throw new Error(`"${text}" (${name}) is not a look`);
  paintIcon(look, color, name).forEach((c, i) => { if (c >= 0) data.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], ((((k / cols) | 0) * box + 2 + ((i / IC) | 0)) * W + (k % cols) * box + 2 + (i % IC)) * 4); });
  console.log(`row ${((k / cols) | 0) + 1}, ${(k % cols) + 1}: ${name}  ${text}`);
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png({ data, w: W, h: H, ox: 0, oy: 0 }, up));
console.log(out);
