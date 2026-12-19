// Dev-only: draw Realm 2.0 generation chunks (R1.2, game/realm/chunk.ts) to a PNG with the game's tile colours (the
// renderer's TILE_COLORS, copied: the renderer needs a DOM), a little per-tile shade, decor as dots (trees and pines
// green, rocks grey, reeds straw, dead trees brown, snow pines pale, flowers and crystals bright), gathering nodes as
// rimmed squares (logging green, mining orange, herbs pink, fishing cyan) and faint chunk borders. Prints timings.
//      npx vite-node scripts/realm2chunk.ts <cx> <cy> [--block n] [--px k] [--hub id] [out.png]
//   --block n: n x n chunks centred on (cx, cy) (default 1); --hub id: the 3 x 3 block round a hub (cx, cy ignored);
//   --px k: pixels per tile (default 6 for one chunk, 3 for a block). Default out: shots/r12_chunk_<cx>_<cy>[_<n>].png
import { mkdirSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import { deflateSync } from 'zlib';
import { REALM2_SEED } from '../src/data/realm2';
import { CHUNK, DECOR_KINDS, chunkLabels, realm2Chunk, type RealmChunk } from '../src/game/realm/chunk';
import { realm2Plan, warmRealm2 } from '../src/game/realm/plan';
import { T } from '../src/game/world';

const TILE_COLORS: Record<number, string> = {
  [T.GRASS]: '#4f7a3a',
  [T.DARKGRASS]: '#476f3a',
  [T.ROAD]: '#8a7552',
  [T.WATER]: '#2f6290',
  [T.DEEP]: '#20436e',
  [T.SAND]: '#c9b67e',
  [T.SWAMP]: '#4b5a37',
  [T.ASH]: '#5b514b',
  [T.SNOW]: '#e2e9ee',
  [T.FLOOR]: '#7c746a',
  [T.WALL]: '#4a4440',
  [T.BRIDGE]: '#8a6a40',
  [T.ICE]: '#b5d8ec',
  [T.LAVA]: '#d5502a',
};
const DECOR_COL: Record<string, [number, number, number]> = {
  tree: [36, 84, 30],
  pine: [30, 70, 40],
  bush: [70, 110, 50],
  rock: [130, 126, 120],
  reed: [190, 176, 100],
  deadtree: [92, 70, 50],
  snowpine: [70, 100, 90],
  flower: [230, 210, 90],
  crystal: [170, 220, 240],
};
const NODE_COL: Record<string, [number, number, number]> = {
  logging: [70, 200, 70],
  mining: [240, 150, 50],
  herbalism: [240, 110, 200],
  fishing: [80, 230, 240],
};

function writePng(out: string, img: Uint8Array, W: number, H: number): void {
  const crcT = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Uint8Array) => {
    let c = 0xffffffff;
    for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array) => {
    const b = new Uint8Array(12 + data.length);
    const dv = new DataView(b.buffer);
    dv.setUint32(0, data.length);
    b.set(Buffer.from(type, 'ascii'), 4);
    b.set(data, 8);
    dv.setUint32(8 + data.length, crc(b.subarray(4, 8 + data.length)));
    return b;
  };
  const raw = new Uint8Array(H * (W * 3 + 1));
  for (let y = 0; y < H; y++) raw.set(img.subarray(y * W * 3, (y + 1) * W * 3), y * (W * 3 + 1) + 1);
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, W);
  new DataView(ihdr.buffer).setUint32(4, H);
  ihdr.set([8, 2, 0, 0, 0], 8);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]));
}

const hex = (s: string): [number, number, number] => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const hubId = opt('--hub');
let n = Number(opt('--block') ?? (hubId ? 3 : 1));
const pxArg = opt('--px');
const seed = REALM2_SEED;
const tw = warmRealm2(seed);
console.log(`plan: ${tw.cached ? 'cached' : `cold ${tw.totalMs.toFixed(0)} ms`}`);
const plan = realm2Plan(seed);
let cx = Number(args[0] ?? 8);
let cy = Number(args[1] ?? 15);
if (hubId) {
  const h = plan.hub(hubId);
  if (!h) throw new Error(`no hub ${hubId}`);
  cx = Math.floor(h.x / CHUNK);
  cy = Math.floor(h.y / CHUNK);
  n = Math.max(n, 3);
}
const out = (hubId ? args[0] : args[2]) ?? `shots/r12_chunk_${hubId ?? `${cx}_${cy}`}${n > 1 ? `_${n}` : ''}.png`;
const K = Number(pxArg ?? (n > 1 ? 3 : 6));
const c0x = cx - (n >> 1);
const c0y = cy - (n >> 1);
const chunks: RealmChunk[] = [];
for (let j = 0; j < n; j++)
  for (let i = 0; i < n; i++) {
    const ccx = c0x + i;
    const ccy = c0y + j;
    const t0 = performance.now();
    chunkLabels(plan, ccx, ccy);
    const t1 = performance.now();
    const c = realm2Chunk(plan, ccx, ccy);
    const t2 = performance.now();
    realm2Chunk(plan, ccx, ccy);
    const t3 = performance.now();
    console.log(`chunk ${ccx},${ccy}: labels ${(t1 - t0).toFixed(1)} ms, cold ${(t2 - t0).toFixed(1)} ms, warm ${(t3 - t2).toFixed(1)} ms, ${c.nodes.length} nodes`);
    chunks.push(c);
  }
const W = n * CHUNK * K;
const img = new Uint8Array(W * W * 3);
const put = (px: number, py: number, c: readonly number[]) => {
  if (px < 0 || py < 0 || px >= W || py >= W) return;
  const k = (py * W + px) * 3;
  img[k] = Math.max(0, Math.min(255, c[0]));
  img[k + 1] = Math.max(0, Math.min(255, c[1]));
  img[k + 2] = Math.max(0, Math.min(255, c[2]));
};
for (const c of chunks) {
  const ox = (c.cx - c0x) * CHUNK * K;
  const oy = (c.cy - c0y) * CHUNK * K;
  for (let j = 0; j < CHUNK; j++)
    for (let i = 0; i < CHUNK; i++) {
      const k = j * CHUNK + i;
      const t = c.tiles[k];
      const base = hex(TILE_COLORS[t] ?? '#ff00ff');
      for (let py = 0; py < K; py++)
        for (let px = 0; px < K; px++) {
          const h = ((((i * 16 + px) * 374761393) ^ ((j * 16 + py) * 668265263)) >>> 0) % 1000 / 1000;
          let amt = (h - 0.5) * 0.12;
          if (t === T.FLOOR && (py === 0 || px === 0)) amt = -0.2;
          if (t === T.WALL && (py === 0 || px === 0)) amt = -0.3;
          if (t === T.BRIDGE && px === 0) amt = -0.3;
          const f = 1 + amt;
          put(ox + i * K + px, oy + j * K + py, [base[0] * f, base[1] * f, base[2] * f]);
        }
      const d = DECOR_KINDS[c.decor[k]];
      if (d) {
        const col = DECOR_COL[d];
        const r = K >= 5 ? 1 : 0;
        const mx = ox + i * K + (K >> 1);
        const my = oy + j * K + (K >> 1);
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) put(mx + dx, my + dy, col);
      }
    }
  for (const nd of c.nodes) {
    const i = nd.x - c.cx * CHUNK;
    const j = nd.y - c.cy * CHUNK;
    const col = NODE_COL[nd.def.skill] ?? [255, 255, 255];
    for (let py = 0; py < K; py++)
      for (let px = 0; px < K; px++) {
        const rim = px === 0 || py === 0 || px === K - 1 || py === K - 1;
        put(ox + i * K + px, oy + j * K + py, rim ? [20, 20, 20] : col);
      }
  }
  // faint chunk border
  for (let p = 0; p < CHUNK * K; p++) {
    for (const [px, py] of [[ox + p, oy], [ox, oy + p]]) {
      const k = (py * W + px) * 3;
      img[k] = img[k] * 0.7 + 255 * 0.3;
      img[k + 1] = img[k + 1] * 0.7 + 255 * 0.3;
      img[k + 2] = img[k + 2] * 0.7 + 255 * 0.3;
    }
  }
}
writePng(out, img, W, W);
console.log(`wrote ${out} (${W}x${W}): chunks ${c0x}..${c0x + n - 1}, ${c0y}..${c0y + n - 1}; regions ${[...new Set(chunks.flatMap((c) => [plan.regionAt(c.cx * 64 + 32, c.cy * 64 + 32)]))].map((r) => plan.regionName(r)).join(', ')}`);
