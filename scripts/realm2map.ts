// Dev-only: draw the Realm 2.0 plan (map2 R1.1) to a PNG to eyeball it: ground by biome with hill shading, the sea,
// lakes, the Sallowrun and its streams, land borders (dark) and district borders (faint), roads (open solid, closed
// dashed grey), hubs, crossings, beacon sites and pockets. Unwoven lands are hazed.
// Run: npx vite-node scripts/realm2map.ts [seed] [out.png] [tiles per pixel]   (default 1337, shots/r11_realm2map.png, 2)
import { mkdirSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import { deflateSync } from 'zlib';
import { realm2Plan, type Biome } from '../src/game/realm/plan';

const seed = Number(process.argv[2] ?? 1337);
const out = process.argv[3] ?? 'shots/r11_realm2map.png';
const K = Number(process.argv[4] ?? 2);
const plan = realm2Plan(seed);
const W = plan.mapW / K;
const img = new Uint8Array(W * W * 3);
const GROUND: Record<Biome, readonly number[]> = {
  sea: [38, 72, 118],
  lake: [64, 112, 160],
  river: [58, 104, 170],
  stream: [72, 122, 178],
  beach: [214, 202, 152],
  marsh: [104, 124, 86],
  meadow: [148, 178, 98],
  woods: [104, 150, 78],
  forest: [62, 112, 60],
  heath: [150, 138, 104],
  ashland: [146, 124, 104],
  emberwood: [112, 80, 62],
  moor: [146, 146, 116],
  snow: [232, 236, 242],
  rock: [128, 122, 116],
  chasm: [36, 28, 28],
};
const put = (x: number, y: number, c: readonly number[]) => {
  if (x < 0 || y < 0 || x >= W || y >= W) return;
  const i = (y * W + x) * 3;
  img[i] = Math.max(0, Math.min(255, c[0]));
  img[i + 1] = Math.max(0, Math.min(255, c[1]));
  img[i + 2] = Math.max(0, Math.min(255, c[2]));
};
const t0 = performance.now();
const elev = new Float32Array(W * W);
const reg = new Int16Array(W * W);
const dis = new Int16Array(W * W);
for (let py = 0; py < W; py++)
  for (let px = 0; px < W; px++) {
    const k = py * W + px;
    elev[k] = plan.elevationAt(px * K, py * K);
    reg[k] = plan.regionAt(px * K, py * K);
    dis[k] = plan.districtAt(px * K, py * K);
  }
for (let py = 0; py < W; py++)
  for (let px = 0; px < W; px++) {
    const k = py * W + px;
    const x = px * K;
    const y = py * K;
    const b = plan.biomeAt(x, y);
    let c = GROUND[b].slice();
    if (b === 'sea') {
      const depth = Math.min(1, -plan.landnessAt(x, y) / 160);
      c = c.map((v, i) => v + [30, 40, 40][i] * (1 - depth));
    } else if (b !== 'lake' && b !== 'river' && b !== 'stream') {
      // hill shade (light from the north-west) and a touch of height
      const e0 = elev[k];
      const ex = elev[py * W + Math.min(W - 1, px + 1)] - elev[py * W + Math.max(0, px - 1)];
      const ey = elev[Math.min(W - 1, py + 1) * W + px] - elev[Math.max(0, py - 1) * W + px];
      const shade = Math.max(0.5, Math.min(1.35, 1 + (ex + ey) * (60 / K)));
      c = c.map((v) => v * shade * (0.85 + 0.3 * Math.min(1, Math.max(0, e0))));
    }
    if (reg[k] >= 0 && !plan.isWoven(reg[k])) c = c.map((v) => v * 0.55 + 105);
    put(px, py, c);
  }
// borders: lands dark and thick, districts faint
for (let py = 1; py + 1 < W; py++)
  for (let px = 1; px + 1 < W; px++) {
    const k = py * W + px;
    if (reg[k] < 0) continue;
    const ns = [k + 1, k + W, k - 1, k - W];
    if (ns.some((n) => reg[n] >= 0 && reg[n] !== reg[k])) put(px, py, [24, 20, 18]);
    else if (ns.some((n) => dis[n] >= 0 && dis[n] !== dis[k])) {
      const i = k * 3;
      put(px, py, [img[i] * 0.78, img[i + 1] * 0.78, img[i + 2] * 0.78]);
    }
  }
const line = (x0: number, y0: number, x1: number, y1: number, c: readonly number[], w = 0, dash = 0) => {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / K));
  for (let i = 0; i <= n; i++) {
    if (dash && Math.floor(i / dash) % 2) continue;
    const x = Math.round((x0 + ((x1 - x0) * i) / n) / K);
    const y = Math.round((y0 + ((y1 - y0) * i) / n) / K);
    for (let dy = -w; dy <= w; dy++) for (let dx = -w; dx <= w; dx++) put(x + dx, y + dy, c);
  }
};
const { nodes, edges } = plan.routes();
for (const e of edges)
  for (let i = 0; i + 1 < e.points.length; i++) {
    const [a, b] = [e.points[i], e.points[i + 1]];
    if (!e.open) line(a[0], a[1], b[0], b[1], [168, 162, 150], 0, 3);
    else if (e.kind === 'trail') line(a[0], a[1], b[0], b[1], [96, 70, 44], 0, 2);
    else line(a[0], a[1], b[0], b[1], [232, 214, 160], 0);
  }
const dot = (x: number, y: number, r: number, c: readonly number[]) => {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 1) put(Math.round(x / K) + dx, Math.round(y / K) + dy, c);
};
for (const n of nodes) {
  if (n.kind === 'hub') dot(n.x, n.y, 6, [20, 16, 14]), dot(n.x, n.y, 4, n.open ? [236, 60, 48] : [150, 120, 120]);
  else if (n.kind === 'crossing') dot(n.x, n.y, 4, [20, 16, 14]), dot(n.x, n.y, 2, n.open ? [255, 224, 64] : [120, 120, 120]);
  else if (n.kind === 'beacon') dot(n.x, n.y, 3, [255, 136, 24]);
  else if (n.kind === 'pocket') dot(n.x, n.y, 3, [196, 70, 200]);
}
const drawMs = performance.now() - t0;
// PNG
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
const raw = new Uint8Array(W * (W * 3 + 1));
for (let y = 0; y < W; y++) raw.set(img.subarray(y * W * 3, (y + 1) * W * 3), y * (W * 3 + 1) + 1);
const ihdr = new Uint8Array(13);
new DataView(ihdr.buffer).setUint32(0, W);
new DataView(ihdr.buffer).setUint32(4, W);
ihdr.set([8, 2, 0, 0, 0], 8);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]));
console.log(
  `seed ${seed}: plan ${plan.buildMs.toFixed(1)} ms, ${nodes.length} nodes, ${edges.length} edges, ${plan.streams().length} streams; ` +
    `${W}x${W} drawn in ${drawMs.toFixed(0)} ms -> ${out}`,
);
