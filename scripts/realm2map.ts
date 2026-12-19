// Dev-only: draw the Realm 2.0 map to a PNG to eyeball it. The plan (R1.1c, game/realm/plan.ts): the lands' looks with
// hill shading, land borders (barriers dark and thick, featureless borders thin) and district borders (faint), roads
// (open solid, trails dashed brown, closed dashed grey), hubs, crossings, beacon sites and pockets; unwoven lands hazed;
// prints build timings (cold and cached) and road measures:
//      npx vite-node scripts/realm2map.ts [--plan] [seed] [out.png] [tiles per pixel]   (default REALM2_SEED, shots/r11c_plan_<seed>.png, 2)
//      add --crop x0,y0,size to draw only that square of tiles (for close looks).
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
import { crossingFeature, realm2Lands, type LandBiome } from '../src/game/realm/lands';
import { REALM2_SEED } from '../src/data/realm2';
import { realm2Plan, SLOPE_CAP, warmRealm2 } from '../src/game/realm/plan';
import { densify, longestStraightRun } from '../tests/realm2shape';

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

/**
 * The plan (R1.1c, game/realm/plan.ts) over the lands' looks: land borders (barriers dark and thick, featureless
 * borders thinner), district borders faint, roads (open solid on a dark casing, trails dashed brown, closed dashed
 * grey), hubs (starts white-ringed), crossings (yellow on a river, orange on a crest or scarp, pale on a land road, grey
 * while closed), beacon sites (orange diamonds) and pockets (violet rings); unwoven lands hazed. Prints the build
 * timings (cold and cached) and the road measures (rules bent, longest straight run, steepest stretch, fords).
 */
function planMap(args: string[]): void {
  const crop = args.indexOf('--crop');
  let cx = 0;
  let cy = 0;
  let span = 2048;
  if (crop >= 0) {
    [cx, cy, span] = args[crop + 1].split(',').map(Number);
    args.splice(crop, 2);
  }
  const seed = Number(args[0] ?? REALM2_SEED);
  const out = args[1] ?? `shots/r11c_plan_${seed}.png`;
  const K = Number(args[2] ?? (crop >= 0 ? 1 : 2));
  const cold = warmRealm2(seed);
  const t0 = performance.now();
  const plan = realm2Plan(seed);
  const cachedMs = performance.now() - t0;
  const { img, W } = geoImage(plan.geo, cx, cy, span, K, (b, x, y) => plan.lands.landBiome(plan.regionAt(x, y), b, x, y));
  const t1 = performance.now();
  const dis = new Int16Array(W * W);
  for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) dis[py * W + px] = plan.districtAt(cx + px * K, cy + py * K);
  const ds = plan.districts();
  const regOf = (d: number) => (d < 0 ? -1 : ds[d].region);
  const put = (px: number, py: number, c: readonly number[], a = 1) => {
    if (px < 0 || py < 0 || px >= W || py >= W) return;
    const k = (py * W + px) * 3;
    for (let ch = 0; ch < 3; ch++) img[k + ch] = Math.max(0, Math.min(255, img[k + ch] * (1 - a) + c[ch] * a));
  };
  // unwoven lands under a haze
  for (let k = 0; k < W * W; k++) {
    const r = regOf(dis[k]);
    if (r >= 0 && !plan.isWoven(r)) put(k % W, Math.floor(k / W), [214, 210, 200], 0.38);
  }
  // borders: barriers dark and thick, featureless land borders thinner, districts faint
  for (let py = 0; py + 1 < W; py++)
    for (let px = 0; px + 1 < W; px++) {
      const k = py * W + px;
      if (dis[k] < 0) continue;
      const a = regOf(dis[k]);
      for (const n of [k + 1, k + W]) {
        if (dis[n] < 0 || dis[n] === dis[k]) continue;
        const b = regOf(dis[n]);
        if (a === b) put(px, py, [250, 244, 226], 0.35);
        else if (plan.barrierBetween(a, b)) {
          put(px, py, [18, 14, 12], 0.95);
          put(px + 1, py, [18, 14, 12], 0.6);
          put(px, py + 1, [18, 14, 12], 0.6);
        } else put(px, py, [40, 30, 24], 0.7);
      }
    }
  const seg = (x0: number, y0: number, x1: number, y1: number, c: readonly number[], w: number, dash = 0, a = 1) => {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / K));
    for (let i = 0; i <= n; i++) {
      if (dash && Math.floor(i / dash) % 2) continue;
      const x = Math.round((x0 + ((x1 - x0) * i) / n - cx) / K);
      const y = Math.round((y0 + ((y1 - y0) * i) / n - cy) / K);
      for (let dy = -w; dy <= w; dy++) for (let dx = -w; dx <= w; dx++) put(x + dx, y + dy, c, a);
    }
  };
  const { nodes, edges } = plan.routes();
  const wide = Math.max(1, Math.round(2 / K));
  for (const pass of [0, 1])
    for (const e of edges) {
      const trail = e.kind === 'trail';
      for (let i = 0; i + 1 < e.points.length; i++) {
        const [p, q] = [e.points[i], e.points[i + 1]];
        if (!e.open) {
          if (pass) seg(p[0], p[1], q[0], q[1], [190, 184, 172], 0, 3);
        } else if (trail) {
          if (pass) seg(p[0], p[1], q[0], q[1], [92, 60, 34], 0, 2);
        } else if (!pass) seg(p[0], p[1], q[0], q[1], [44, 32, 22], wide, 0, 0.75);
        else seg(p[0], p[1], q[0], q[1], [246, 228, 172], wide - 1);
      }
    }
  const dot = (x: number, y: number, r: number, c: readonly number[]) => {
    const qx = Math.round((x - cx) / K);
    const qy = Math.round((y - cy) / K);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 1) put(qx + dx, qy + dy, c);
  };
  const diamond = (x: number, y: number, r: number, c: readonly number[]) => {
    const qx = Math.round((x - cx) / K);
    const qy = Math.round((y - cy) / K);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.abs(dx) + Math.abs(dy) <= r) put(qx + dx, qy + dy, c);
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
  for (const n of nodes)
    if (n.kind === 'pocket') {
      const p = ds.find((d) => d.id === n.id)!;
      ring(n.x, n.y, Math.max(3, Math.round(Math.sqrt(p.areaTiles / 3.14159) / K)), [214, 80, 220]);
    }
  for (const n of nodes) {
    if (n.kind === 'beacon') diamond(n.x, n.y, 5, [20, 16, 14]), diamond(n.x, n.y, 3, n.open ? [255, 120, 24] : [150, 120, 100]);
    else if (n.kind === 'crossing') {
      const f = crossingFeature(n.id);
      dot(n.x, n.y, 5, [20, 16, 14]);
      dot(n.x, n.y, 3, !n.open ? [150, 150, 150] : f === 'none' ? [236, 222, 190] : f === 'river' ? [255, 224, 64] : [255, 150, 40]);
    }
  }
  for (const h of plan.hubs()) {
    dot(h.x, h.y, h.start ? 9 : 7, [20, 16, 14]);
    dot(h.x, h.y, h.start ? 7 : 5, h.start ? [255, 255, 255] : h.woven ? [236, 60, 48] : [160, 120, 120]);
    if (h.start) dot(h.x, h.y, 4, [236, 60, 48]);
  }
  const big = Math.max(2, Math.round(6 / K));
  for (const l of plan.lands.lands()) textAt(put, l.x - cx, l.y - cy, K, l.id, big, [255, 250, 236]);
  writePng(out, img, W, W);
  // the road measures
  let worst = { len: 0, at: '' };
  let steep = { s: 0, at: '' };
  let above = 0;
  let total = 0;
  let fords = 0;
  for (const e of edges) {
    total += e.len;
    fords += e.fords.length;
    const run = longestStraightRun(densify(e.points, 1), 1, 3);
    if (run.len > worst.len) worst = { len: run.len, at: `${e.a}-${e.b} ${run.x0.toFixed(0)},${run.y0.toFixed(0)}` };
    const pts = densify(e.points, 8);
    for (let i = 2; i < pts.length; i += 2) {
      const d = Math.sqrt((pts[i] - pts[i - 2]) * (pts[i] - pts[i - 2]) + (pts[i + 1] - pts[i - 1]) * (pts[i + 1] - pts[i - 1]));
      if (d < 4) continue;
      const s = Math.abs(plan.core.bilEl(pts[i], pts[i + 1]) - plan.core.bilEl(pts[i - 2], pts[i - 1])) / d;
      if (s > SLOPE_CAP) above += d;
      if (s > steep.s) steep = { s, at: `${e.a}-${e.b} ${pts[i].toFixed(0)},${pts[i + 1].toFixed(0)}` };
    }
  }
  const min = (a: string, b: string) => (plan.travelTime(a, b) / 60).toFixed(1);
  console.log(
    `seed ${seed}: cold build ${cold.totalMs.toFixed(0)} ms (geo ${cold.geoMs.toFixed(0)}, lands ${cold.landsMs.toFixed(0)}, roads and lookups ${cold.roadsMs.toFixed(0)})${cold.cached ? ' [was cached]' : ''}, ` +
      `cached plan ${cachedMs.toFixed(2)} ms; drawn ${(performance.now() - t1).toFixed(0)} ms -> ${out}\n` +
      `  ${nodes.length} nodes, ${edges.length} edges, ${total.toFixed(0)} tiles of road, ${fords} fords; roads by rules bent ${plan.core.relaxed.join('/')}\n` +
      `  longest straight run ${worst.len.toFixed(0)} tiles (${worst.at}); steepest ${steep.s.toFixed(4)}/tile (${steep.at}), ${((100 * above) / total).toFixed(1)}% of road over the ${SLOPE_CAP} cap\n` +
      `  minutes on foot: Brindlehollow to Hollin Cross ${min('brindlehollow', 'hollin_cross')}, to Scorchwell ${min('brindlehollow', 'scorchwell')}; ` +
      `Sallowmere to Lampwright's Landing ${min('sallowmere', 'lampwrights_landing')}; Gullwick to Hollin Cross ${min('gullwick', 'hollin_cross')}`,
  );
}

/** Land letters (3 x 5 font, dark halo) at a tile position relative to the image's corner. */
function textAt(put: (px: number, py: number, c: readonly number[], a?: number) => void, x: number, y: number, K: number, s: string, scale: number, c: readonly number[]): void {
  const qx = Math.round(x / K) - Math.floor((s.length * 4 * scale) / 2);
  const qy = Math.round(y / K) - Math.floor((5 * scale) / 2);
  for (let n = 0; n < s.length; n++) {
    const f = FONT[s[n]];
    if (!f) continue;
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 3; i++)
        if (f[j * 3 + i] === '1') for (let b = -1; b <= scale; b++) for (let a = -1; a <= scale; a++) put(qx + n * 4 * scale + i * scale + a, qy + j * scale + b, [16, 12, 10], 0.5);
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 3; i++) if (f[j * 3 + i] === '1') for (let b = 0; b < scale; b++) for (let a = 0; a < scale; a++) put(qx + n * 4 * scale + i * scale + a, qy + j * scale + b, c);
  }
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
else planMap(argv[0] === '--plan' ? argv.slice(1) : argv);
