/**
 * Pictures of the town kit without a browser or a graphics card: a sheet of one type at all its sizes and storeys, in
 * four looks, on town ground. It is the classic view's drawing, very near the 3D one (no shadows, no perspective).
 *
 *   npx vite-node scripts/kitpreview.ts <type> [out.png]      e.g. hall
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { drawFlat } from '../src/render/kit2d';
import { buildKit, type KitSpec, type KitType, type Storeys } from '../src/render/three/kit/kit';
import { homeLook, LOOKS, type LookName } from '../src/render/three/kit/looks';
import { KIT_DEFS } from '../src/render/three/kit/types';
import { ground, png } from './lib/kitpng';

const type = process.argv.slice(2).find((a) => a in KIT_DEFS) as KitType | undefined, out = process.argv.slice(2).find((a) => a.endsWith('.png')) ?? `shots/kit-${type}.png`;
if (!type) throw new Error(`which type? ${Object.keys(KIT_DEFS).join(' ')}`);
const def = KIT_DEFS[type], names = Object.keys(LOOKS) as LookName[], [f, z] = ground(40, { tile: () => 'yard', streets: [] });
let x = 1, y = 6, n = 0, tall = 0;
for (const s of Object.keys(def.hides).map(Number) as Storeys[]) for (const [w, h] of def.sizes) for (const service of [false, true]) {
  if (x + w > 39) { x = 1; y += tall + 5; tall = 0; }
  if (y + h > 39) break;
  const spec: KitSpec = { type, look: n % 2 ? LOOKS[names[(n * 5) % names.length]] : homeLook('wellside', n), seed: n + 1, service, opt: { storeys: s } }, k = buildKit(spec, w, h);
  console.log(`${w}x${h} storeys ${s} seed ${n + 1}${service ? ' service' : ''}: ${k.vertices} vertices (at most ${def.max}), glow ${k.glowVertices}, hides ${k.hides().toFixed(2)} (at most ${def.hides[s]})`);
  f.ox = x * 16; f.oy = y * 16;
  drawFlat(k, f, z);
  x += w + 1; tall = Math.max(tall, h); n++;
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png(f, 2));
console.log(out);
