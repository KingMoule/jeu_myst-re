// Dev-only: draw the Realm 2.0 plan (map2 R1.1) to a PNG to eyeball it: ground by biome with hill shading, the sea,
// lakes, the Sallowrun and its streams, land borders (dark) and district borders (faint), roads (open solid, closed
// dashed grey), hubs, crossings, beacon sites and pockets. Unwoven lands are hazed.
// Run: npx vite-node scripts/realm2map.ts [seed] [out.png] [tiles per pixel]   (default 1337, shots/r11_realm2map.png, 2)
// Geography only (R1.1a, game/realm/geo.ts): hill shading, the sea by depth, lakes, rivers, marshes, biome colours,
// snow; no lands, no roads:
//      npx vite-node scripts/realm2map.ts --geo [seed] [out.png] [tiles per pixel]   (default shots/r11a_geo_<seed>.png)
//      add --crop x0,y0,size to draw only that square of tiles (for close looks).
// The lands found in it (R1.1b, game/realm/lands.ts): land borders (dark), district borders (faint), land letters,
// hubs (red; starts white-ringed), crossings (yellow on a river, orange on a crest or scarp, pale on a land road, red
// when not found), pockets (violet rings), and the score with any failing constraint:
//      npx vite-node scripts/realm2map.ts --lands [seed] [out.png] [tiles per pixel]   (default REALM2_SEED, shots/r11b_lands_<seed>.png)
import { mkdirSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import { deflateSync } from 'zlib';
import { realm2Geo, type GeoBiome, type RealmGeo } from '../src/game/realm/geo';
import { realm2Lands, type LandBiome } from '../src/game/realm/lands';
import { REALM2_SEED } from '../src/data/realm2';
import { realm2Plan, type Biome } from '../src/game/realm/plan';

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

function planMap(): void {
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
  writePng(out, img, W, W);
  console.log(
    `seed ${seed}: plan ${plan.buildMs.toFixed(1)} ms, ${nodes.length} nodes, ${edges.length} edges, ${plan.streams().length} streams; ` +
      `${W}x${W} drawn in ${drawMs.toFixed(0)} ms -> ${out}`,
  );
}

/** The geography drawn (hill shading, the sea by depth, lakes, rivers, biomes) on a square of tiles. */
function geoImage(
  geo: RealmGeo,
  cx: number,
  cy: number,
  span: number,
  K: number,
  look?: (b: GeoBiome, x: number, y: number) => LandBiome,
): { img: Uint8Array; W: number } {
  const W = Math.floor(span / K);
  const img = new Uint8Array(W * W * 3);
  const COL: Record<LandBiome, readonly number[]> = {
    reeds: [178, 176, 96],
    bog: [96, 100, 66],
    thicket: [38, 74, 44],
    saltflat: [232, 226, 210],
    dunes: [216, 196, 146],
    ash: [124, 118, 112],
    cinder: [128, 70, 50],
    slag: [82, 88, 100],
    frost: [212, 220, 226],
    sea: [40, 74, 118],
    lake: [74, 124, 168],
    river: [62, 112, 168],
    beach: [222, 208, 160],
    marsh: [112, 132, 92],
    meadow: [156, 182, 104],
    steppe: [194, 186, 122],
    scrub: [186, 164, 110],
    woods: [110, 156, 82],
    forest: [62, 112, 62],
    pinewood: [58, 94, 76],
    heath: [152, 124, 122],
    moor: [132, 136, 106],
    tundra: [176, 176, 156],
    rock: [142, 134, 126],
    snow: [242, 244, 248],
  };
  const elev = new Float32Array(W * W);
  const bio: LandBiome[] = new Array(W * W);
  const land = new Float32Array(W * W);
  for (let py = 0; py < W; py++)
    for (let px = 0; px < W; px++) {
      const k = py * W + px;
      const x = cx + px * K;
      const y = cy + py * K;
      elev[k] = geo.elevationAt(x, y);
      const gb = geo.biomeAt(x, y);
      bio[k] = look ? look(gb, x, y) : gb;
      land[k] = geo.landnessAt(x, y);
    }
  const put = (k: number, c: readonly number[]) => {
    img[k * 3] = Math.max(0, Math.min(255, c[0]));
    img[k * 3 + 1] = Math.max(0, Math.min(255, c[1]));
    img[k * 3 + 2] = Math.max(0, Math.min(255, c[2]));
  };
  // light from the north-west, a little from above
  const lx = -0.55;
  const ly = -0.55;
  const lz = 0.63;
  const zScale = 1900 / K;
  for (let py = 0; py < W; py++)
    for (let px = 0; px < W; px++) {
      const k = py * W + px;
      const b = bio[k];
      let c = COL[b].slice();
      if (b === 'sea') {
        const depth = Math.min(1, Math.max(0, -land[k] / 220));
        const shelf = Math.max(0, 1 - -land[k] / 26);
        c = [c[0] + 46 * (1 - depth) + 24 * shelf, c[1] + 56 * (1 - depth) + 26 * shelf, c[2] + 48 * (1 - depth) + 18 * shelf];
      } else if (b !== 'lake' && b !== 'river') {
        const e = elev[k];
        const ex = (elev[py * W + Math.min(W - 1, px + 1)] - elev[py * W + Math.max(0, px - 1)]) * zScale;
        const ey = (elev[Math.min(W - 1, py + 1) * W + px] - elev[Math.max(0, py - 1) * W + px]) * zScale;
        const nl = Math.sqrt(ex * ex + ey * ey + 4);
        const lam = (-ex * lx - ey * ly + 2 * lz) / nl;
        const shade = Math.max(0.45, Math.min(1.3, 0.35 + 0.95 * lam));
        const tint = 0.9 + 0.22 * Math.min(1, Math.max(0, e));
        c = c.map((v) => v * shade * tint);
        if ((b === 'marsh' || b === 'bog' || b === 'reeds') && ((px * 7 + py * 13) % 5 === 0 || (px + py * 3) % 7 === 0)) c = c.map((v) => v * 0.8);
        if (b === 'cinder' && (px * 5 + py * 11) % 9 === 0) c = [c[0] * 1.5 + 40, c[1] * 0.9, c[2] * 0.6];
        // a thin dark coastline
        const ns = [k - 1, k + 1, k - W, k + W];
        if (ns.some((n) => n >= 0 && n < W * W && bio[n] === 'sea')) c = c.map((v) => v * 0.62);
      }
      put(k, c);
    }
  // rivers drawn as lines at least a pixel wide (the per-tile water is thinner than a pixel at 2 tiles a pixel)
  for (const r of geo.rivers()) {
    for (let i = 0; i + 1 < r.points.length; i++) {
      const [ax, ay] = r.points[i];
      const [bx, by] = r.points[i + 1];
      const hw = Math.max(0.55, (r.width[i] + r.width[i + 1]) / 2 / K);
      const x0 = Math.floor((Math.min(ax, bx) - cx) / K - hw - 1);
      const x1 = Math.ceil((Math.max(ax, bx) - cx) / K + hw + 1);
      const y0 = Math.floor((Math.min(ay, by) - cy) / K - hw - 1);
      const y1 = Math.ceil((Math.max(ay, by) - cy) / K + hw + 1);
      for (let py = Math.max(0, y0); py <= Math.min(W - 1, y1); py++)
        for (let px = Math.max(0, x0); px <= Math.min(W - 1, x1); px++) {
          const qx = cx + px * K;
          const qy = cy + py * K;
          const dx = bx - ax;
          const dy = by - ay;
          const l2 = dx * dx + dy * dy;
          let t = l2 > 0 ? ((qx - ax) * dx + (qy - ay) * dy) / l2 : 0;
          t = Math.max(0, Math.min(1, t));
          const d = Math.hypot(ax + dx * t - qx, ay + dy * t - qy) / K;
          const cov = Math.max(0, Math.min(1, hw + 0.5 - d));
          if (cov <= 0) continue;
          const k = py * W + px;
          if (bio[k] === 'sea') continue;
          const col = COL.river;
          for (let ch = 0; ch < 3; ch++) img[k * 3 + ch] = img[k * 3 + ch] * (1 - cov) + col[ch] * cov;
        }
    }
  }
  return { img, W };
}

function geoMap(args: string[]): void {
  const crop = args.indexOf('--crop');
  let cx = 0;
  let cy = 0;
  let span = 2048;
  if (crop >= 0) {
    [cx, cy, span] = args[crop + 1].split(',').map(Number);
    args.splice(crop, 2);
  }
  const seed = Number(args[0] ?? 1337);
  const out = args[1] ?? `shots/r11a_geo_${seed}.png`;
  const K = Number(args[2] ?? (crop >= 0 ? 1 : 2));
  const t0 = performance.now();
  const geo = realm2Geo(seed);
  const buildMs = performance.now() - t0;
  const { img, W } = geoImage(geo, cx, cy, span, K);
  writePng(out, img, W, W);
  let landN = 0;
  const count: Partial<Record<GeoBiome, number>> = {};
  for (let y = 0; y < 2048; y += 8)
    for (let x = 0; x < 2048; x += 8) {
      const b = geo.biomeAt(x, y);
      if (b !== 'sea') landN++;
      count[b] = (count[b] ?? 0) + 1;
    }
  const total = 256 * 256;
  const main = geo.mainRiver();
  const sin = main ? main.length / Math.hypot(main.points[0][0] - main.points[main.points.length - 1][0], main.points[0][1] - main.points[main.points.length - 1][1]) : 0;
  console.log(
    `seed ${seed}: geo ${buildMs.toFixed(0)} ms (self ${geo.buildMs.toFixed(0)}); land ${((100 * landN) / total).toFixed(1)}%; ` +
      `${geo.rivers().length} rivers, ${geo.rivers().filter((r) => r.end === 'sea' && r.into < 0).length} mouths, ${geo.lakes().length} lakes, ${geo.ranges().length} ranges; ` +
      `main river ${main ? main.length.toFixed(0) : '-'} tiles, sinuosity ${sin.toFixed(2)}\n  ` +
      Object.entries(count)
        .filter(([b]) => b !== 'sea')
        .sort((a, b) => b[1] - a[1])
        .map(([b, v]) => `${b} ${((100 * v) / landN).toFixed(1)}%`)
        .join(', ') +
      ` -> ${out}`,
  );
}

// 3 x 5 letters for the land labels
const FONT: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101',
};

function landsMap(args: string[]): void {
  const crop = args.indexOf('--crop');
  let cx = 0;
  let cy = 0;
  let span = 2048;
  if (crop >= 0) {
    [cx, cy, span] = args[crop + 1].split(',').map(Number);
    args.splice(crop, 2);
  }
  const seed = Number(args[0] ?? REALM2_SEED);
  const out = args[1] ?? `shots/r11b_lands_${seed}.png`;
  const K = Number(args[2] ?? (crop >= 0 ? 1 : 2));
  const t0 = performance.now();
  const geo = realm2Geo(seed);
  const geoMs = performance.now() - t0;
  const lands = realm2Lands(seed, geo);
  const { img, W } = geoImage(geo, cx, cy, span, K, (b, x, y) => lands.landBiome(lands.landAt(x, y), b, x, y));
  const t1 = performance.now();
  const dis = new Int16Array(W * W);
  for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) dis[py * W + px] = lands.districtAt(cx + px * K, cy + py * K);
  const ds = lands.districts();
  const landOf = (d: number) => (d < 0 ? -1 : ds[d].land.charCodeAt(0));
  const put = (px: number, py: number, c: readonly number[], a = 1) => {
    if (px < 0 || py < 0 || px >= W || py >= W) return;
    const k = (py * W + px) * 3;
    for (let ch = 0; ch < 3; ch++) img[k + ch] = Math.max(0, Math.min(255, img[k + ch] * (1 - a) + c[ch] * a));
  };
  // land borders dark and two pixels wide, district borders faint
  for (let py = 0; py + 1 < W; py++)
    for (let px = 0; px + 1 < W; px++) {
      const k = py * W + px;
      if (dis[k] < 0) continue;
      const ns = [k + 1, k + W];
      if (ns.some((n) => dis[n] >= 0 && landOf(dis[n]) !== landOf(dis[k]))) {
        put(px, py, [20, 16, 14], 0.92);
        put(px + 1, py, [20, 16, 14], 0.5);
        put(px, py + 1, [20, 16, 14], 0.5);
      } else if (ns.some((n) => dis[n] >= 0 && dis[n] !== dis[k])) put(px, py, [250, 244, 226], 0.4);
    }
  const dot = (x: number, y: number, r: number, c: readonly number[]) => {
    const qx = Math.round((x - cx) / K);
    const qy = Math.round((y - cy) / K);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 1) put(qx + dx, qy + dy, c);
  };
  const ring = (x: number, y: number, r: number, c: readonly number[]) => {
    const qx = Math.round((x - cx) / K);
    const qy = Math.round((y - cy) / K);
    for (let dy = -r - 1; dy <= r + 1; dy++)
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 <= (r + 1) * (r + 1) && d2 >= (r - 1) * (r - 1)) put(qx + dx, qy + dy, c, 0.85);
      }
  };
  const text = (x: number, y: number, s: string, scale: number, c: readonly number[]) => {
    const qx = Math.round((x - cx) / K) - Math.floor((s.length * 4 * scale) / 2);
    const qy = Math.round((y - cy) / K) - Math.floor((5 * scale) / 2);
    for (let n = 0; n < s.length; n++) {
      const f = FONT[s[n]];
      if (!f) continue;
      for (let j = 0; j < 5; j++)
        for (let i = 0; i < 3; i++)
          if (f[j * 3 + i] === '1')
            for (let b = -1; b <= scale; b++) for (let a = -1; a <= scale; a++) put(qx + n * 4 * scale + i * scale + a, qy + j * scale + b, [16, 12, 10], 0.5);
      for (let j = 0; j < 5; j++)
        for (let i = 0; i < 3; i++)
          if (f[j * 3 + i] === '1') for (let b = 0; b < scale; b++) for (let a = 0; a < scale; a++) put(qx + n * 4 * scale + i * scale + a, qy + j * scale + b, c);
    }
  };
  for (const p of lands.pockets()) ring(p.x, p.y, Math.max(3, Math.round(p.radius / K)), [214, 80, 220]);
  for (const c of lands.crossings()) {
    const ok = c.feature === 'none' || c.found !== 'none';
    dot(c.x, c.y, 5, [20, 16, 14]);
    dot(c.x, c.y, 3, !ok ? [255, 40, 40] : c.feature === 'none' ? [236, 222, 190] : c.found === 'river' ? [255, 224, 64] : [255, 150, 40]);
  }
  for (const h of lands.hubs()) {
    dot(h.x, h.y, h.start ? 9 : 7, [20, 16, 14]);
    dot(h.x, h.y, h.start ? 7 : 5, h.start ? [255, 255, 255] : [236, 60, 48]);
    if (h.start) dot(h.x, h.y, 4, [236, 60, 48]);
  }
  const big = Math.max(2, Math.round(6 / K));
  for (const l of lands.lands()) text(l.x, l.y, l.id, big, [255, 250, 236]);
  writePng(out, img, W, W);
  const r = lands.report;
  console.log(
    `seed ${seed}: geo ${geoMs.toFixed(0)} ms, lands ${lands.buildMs.toFixed(0)} ms (${lands.cells().length} cells; ${Object.entries(lands.phaseMs).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}), drawn ${(performance.now() - t1).toFixed(0)} ms -> ${out}\n` +
      `  score ${r.score.toFixed(2)} (${Object.entries(r.parts)
        .map(([k, v]) => `${k} ${v.toFixed(2)}`)
        .join(', ')})\n` +
      `  travel: Brindlehollow to Hollin Cross ${lands.travelMinutes().capitalToHollin.toFixed(1)} min, to Scorchwell ${lands.travelMinutes().capitalToScorchwell.toFixed(1)} min\n` +
      `  ${r.fails.length ? 'FAILS:\n    ' + r.fails.join('\n    ') : 'every hard constraint passes'}`,
  );
  for (const l of lands.lands())
    console.log(
      `  ${l.id} ${l.name.padEnd(18)} ${(l.area / 1000).toFixed(0).padStart(4)}k tiles, ${l.cells.length} cells, top ${l.topBiome} ${(100 * l.topShare).toFixed(0)}%, ` +
        `cold ${l.cold.toFixed(2)} wet ${l.wet.toFixed(2)} heat ${l.heat.toFixed(2)} high ${l.high.toFixed(2)}; touches ${l.neighbours.join('')}`,
    );
  for (const p of lands.pairs())
    console.log(`  ${p.a}-${p.b}: ${p.total} steps (none ${p.steps[0]}, river ${p.steps[1]}, crest ${p.steps[2]}, steep ${p.steps[3]}; system ${p.system})`);
  for (const c of lands.crossings()) console.log(`  ${c.id.padEnd(16)} ${c.joins.join('/').padEnd(6)} ${c.feature.padEnd(6)} found ${c.found.padEnd(6)} at ${c.x.toFixed(0)},${c.y.toFixed(0)}`);
}

const argv = process.argv.slice(2);
if (argv[0] === '--geo') geoMap(argv.slice(1));
else if (argv[0] === '--lands') landsMap(argv.slice(1));
else planMap();
