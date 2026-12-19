// Dev-only: draw the Realm 2.0 plan (map2 R1.1) to a PNG to eyeball it: lands tinted by district, district borders,
// the river, barrier cells, roads (open solid, closed grey), hubs, crossings, beacon sites and pockets.
// Run: npx vite-node scripts/realm2map.ts [seed] [out.png]   (default 1337, shots/r11_realm2map.png)
import { mkdirSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import { deflateSync } from 'zlib';
import { realm2Plan } from '../src/game/realm/plan';

const seed = Number(process.argv[2] ?? 1337);
const out = process.argv[3] ?? 'shots/r11_realm2map.png';
const plan = realm2Plan(seed);
const K = 2; // tiles per pixel
const W = plan.mapW / K;
const img = new Uint8Array(W * W * 3);
const PAL = [
  [150, 196, 110], [120, 160, 140], [170, 200, 150], [96, 132, 104], [70, 128, 70], [130, 170, 120], [150, 120, 100],
  [160, 150, 150], [190, 196, 205], [225, 232, 240], [120, 110, 105], [200, 205, 215], [110, 100, 120],
];
const put = (x: number, y: number, c: readonly number[]) => {
  if (x < 0 || y < 0 || x >= W || y >= W) return;
  const i = (y * W + x) * 3;
  img[i] = c[0];
  img[i + 1] = c[1];
  img[i + 2] = c[2];
};
const dist = new Int16Array(W * W);
for (let py = 0; py < W; py++)
  for (let px = 0; px < W; px++) {
    const x = px * K;
    const y = py * K;
    const r = plan.regionAt(x, y);
    const d = plan.districtAt(x, y);
    dist[py * W + px] = d;
    const cell = plan.cellAt(x, y);
    let c: number[];
    if (r < 0) c = [40, 70, 120];
    else {
      const info = plan.districts()[d];
      const f = info.pocket ? 0.55 : 0.78 + 0.07 * (info.order % 4);
      c = PAL[r].map((v) => Math.min(255, v * f));
      if (!plan.isWoven(r)) c = c.map((v) => (v + 235) / 2);
    }
    if (cell.kind === 'sea') c = c.map((v, k) => (v + [40, 70, 120][k]) / 2);
    if (cell.kind === 'barrier' && cell.barrier !== 'river') c = c.map((v) => v * 0.55);
    put(px, py, c);
  }
// district borders
for (let py = 0; py + 1 < W; py++)
  for (let px = 0; px + 1 < W; px++) {
    const d = dist[py * W + px];
    if (d !== dist[py * W + px + 1] || d !== dist[(py + 1) * W + px]) put(px, py, [30, 30, 30]);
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
const rv = plan.river();
for (let i = 0; i + 1 < rv.length; i++) line(rv[i][0], rv[i][1], rv[i + 1][0], rv[i + 1][1], [50, 110, 200], 2);
const { nodes, edges } = plan.routes();
for (const e of edges)
  for (let i = 0; i + 1 < e.points.length; i++) {
    const [a, b] = [e.points[i], e.points[i + 1]];
    if (e.open) line(a[0], a[1], b[0], b[1], e.kind === 'trail' ? [120, 90, 60] : [235, 215, 150], e.kind === 'trail' ? 0 : 1);
    else line(a[0], a[1], b[0], b[1], [150, 150, 150], 0, 3);
  }
const dot = (x: number, y: number, r: number, c: readonly number[]) => {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) put(Math.round(x / K) + dx, Math.round(y / K) + dy, c);
};
for (const n of nodes) {
  if (n.kind === 'hub') dot(n.x, n.y, 5, [255, 255, 255]), dot(n.x, n.y, 3, [200, 40, 40]);
  else if (n.kind === 'crossing') dot(n.x, n.y, 3, n.open ? [255, 220, 0] : [90, 90, 90]);
  else if (n.kind === 'beacon') dot(n.x, n.y, 3, [255, 120, 0]);
  else if (n.kind === 'pocket') dot(n.x, n.y, 3, [200, 60, 200]);
  else dot(n.x, n.y, 1, [20, 20, 20]);
}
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
console.log(`seed ${seed}: plan ${plan.buildMs.toFixed(1)} ms, ${nodes.length} nodes, ${edges.length} edges -> ${out}`);
