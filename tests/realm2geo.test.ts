// Realm 2.0 R1.1a (docs/design/map2.md, "Owner direction restated"): the geography alone, before any land is cut
// from it. A continent that is not a square (land share, a long broken coast, clear of the frame), relief and climate
// that vary (snow only on the top peaks, no biome everywhere), and water that behaves (rivers only fall and reach the
// sea or a lake, several river systems, a winding main river), all deterministic and in exact maths.
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { GEO_LAND_BIOMES, GEO_MARGIN, type GeoBiome, RealmGeo, realm2Geo } from '../src/game/realm/geo';
import { riverStraightness, seaMargins } from './realm2shape';

const SEEDS = [1337, 4242];
const geos = SEEDS.map((s) => realm2Geo(s));
const S = 2048;
/** No river stretch longer than this (tiles) within a tile of a straight line. */
const RIVER_STRAIGHT = 100;
/** The sea margins of the four sides spread over at least this many tiles. */
const MARGIN_SPREAD = 40;

/** Land on a 4-tile sample grid: share of the frame and the coast's length (4-connected edges) over sqrt(area). */
function outline(g: RealmGeo): { share: number; ratio: number } {
  const st = 4;
  const n = S / st;
  const land = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) land[j * n + i] = g.landnessAt(i * st, j * st) > 0 ? 1 : 0;
  let area = 0;
  let edges = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      area += land[k];
      if (i + 1 < n && land[k] !== land[k + 1]) edges++;
      if (j + 1 < n && land[k] !== land[k + n]) edges++;
    }
  return { share: area / (n * n), ratio: (edges * st) / Math.sqrt(area * st * st) };
}

/** Land biome shares on an 8-tile sample grid. */
function biomeShares(g: RealmGeo): Map<GeoBiome, number> {
  const c = new Map<GeoBiome, number>();
  let land = 0;
  for (let y = 4; y < S; y += 8)
    for (let x = 4; x < S; x += 8) {
      const b = g.biomeAt(x, y);
      if (b === 'sea' || b === 'lake' || b === 'river') continue;
      land++;
      c.set(b, (c.get(b) ?? 0) + 1);
    }
  for (const [b, v] of c) c.set(b, v / land);
  return c;
}

function fingerprint(g: RealmGeo): string {
  let h = 0x811c9dc5;
  const add = (v: number) => {
    h = Math.imul(h ^ (v & 0xffff), 16777619) >>> 0;
    h = Math.imul(h ^ (v >>> 16), 16777619) >>> 0;
  };
  const all: GeoBiome[] = ['sea', 'lake', 'river', ...GEO_LAND_BIOMES];
  for (let y = 3; y < S; y += 32)
    for (let x = 5; x < S; x += 32) {
      add(Math.floor(g.elevationAt(x, y) * 1e6) >>> 0);
      add(all.indexOf(g.biomeAt(x, y)));
      add(Math.floor(g.moistureAt(x, y) * 1e6));
      add(Math.floor(g.heatAt(x, y) * 1e6));
    }
  for (const r of g.rivers()) for (const [x, y] of r.points) add(Math.floor(x * 64) ^ Math.floor(y * 64));
  return h.toString(16);
}

describe('realm2 geography: the continent', () => {
  it('land covers 50-70% of the frame', () => {
    // R1.1 critic fixes: 55% of a square frame with a sea margin all round could only be a squarish slab (the land
    // filled ~85% of its box); at ~51% the continent sits in its sea with bays and uneven margins.
    for (const g of geos) {
      const { share } = outline(g);
      expect(share, `seed ${g.seed}`).toBeGreaterThan(0.5);
      expect(share, `seed ${g.seed}`).toBeLessThan(0.7);
    }
  });

  it('the coast is long and broken: perimeter over sqrt(area) > 8 (a square 4, the rejected plan 5.2-6.2)', () => {
    // Measured the same way (4-tile grid, 4-connected edges): a square scores 4.0, a disc 4.5, and the rejected
    // land-first plan (realm2/r11-base, seeds 1337/4242/7) 5.2-6.2. This geography scores 10-12.5 over 16 seeds.
    for (const g of geos) expect(outline(g).ratio, `seed ${g.seed}`).toBeGreaterThan(8);
  });

  it('not cropped to a square: the sea margin differs from side to side', () => {
    // mean distance from each frame edge to the main body; the square R1.1b layout spread 14-33 tiles over its sides
    for (const g of geos) {
      const m = seaMargins(g);
      const v = [m.n, m.e, m.s, m.w];
      expect(Math.max(...v) - Math.min(...v), `seed ${g.seed} ${v.map((a) => a.toFixed(0)).join('/')}`).toBeGreaterThan(MARGIN_SPREAD);
    }
  });

  it('no land within the frame margin, and the shelf keeps islets offshore', () => {
    for (const g of geos) {
      let near = 0;
      for (let a = 0; a < S; a++)
        for (let b = 0; b < GEO_MARGIN; b++) if (g.isLand(a, b) || g.isLand(a, S - 1 - b) || g.isLand(b, a) || g.isLand(S - 1 - b, a)) near++;
      expect(near, `seed ${g.seed}`).toBe(0);
      // islets: land pieces apart from the main body
      const n = 256;
      const land = new Uint8Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) land[j * n + i] = g.isLand(i * 8 + 4, j * 8 + 4) ? 1 : 0;
      const seen = new Uint8Array(n * n);
      const sizes: number[] = [];
      for (let k0 = 0; k0 < n * n; k0++) {
        if (!land[k0] || seen[k0]) continue;
        let size = 0;
        const q = [k0];
        seen[k0] = 1;
        while (q.length) {
          const k = q.pop()!;
          size++;
          const i = k % n;
          const j = (k / n) | 0;
          for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]])
            if (a >= 0 && b >= 0 && a < n && b < n && land[b * n + a] && !seen[b * n + a]) (seen[b * n + a] = 1), q.push(b * n + a);
        }
        sizes.push(size);
      }
      sizes.sort((a, b) => b - a);
      expect(sizes[0] / sizes.reduce((s, v) => s + v, 0), `seed ${g.seed} main body`).toBeGreaterThan(0.9);
      expect(sizes.length - 1, `seed ${g.seed} islets`).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('realm2 geography: relief and climate', () => {
  it('mountain ranges curve and branch', () => {
    for (const g of geos) {
      const rs = g.ranges();
      expect(rs.filter((r) => r.parent < 0).length, `seed ${g.seed}`).toBeGreaterThanOrEqual(2);
      expect(rs.length, `seed ${g.seed}`).toBeGreaterThanOrEqual(5);
      expect(rs.filter((r) => r.parent >= 0).length, `seed ${g.seed} branches`).toBeGreaterThanOrEqual(2);
      // the longest range bends away from its chord
      const main = [...rs].sort((a, b) => b.points.length - a.points.length)[0];
      const [ax, ay] = main.points[0];
      const [bx, by] = main.points[main.points.length - 1];
      const ch = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      let dev = 0;
      for (const [x, y] of main.points) dev = Math.max(dev, Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / ch);
      expect(dev / ch, `seed ${g.seed}`).toBeGreaterThan(0.04);
    }
  });

  it('snow only on the top few percent; no biome over 45% of the land; many biomes', () => {
    for (const g of geos) {
      const sh = biomeShares(g);
      expect(sh.get('snow') ?? 0, `seed ${g.seed}`).toBeGreaterThan(0.003);
      expect(sh.get('snow') ?? 0, `seed ${g.seed}`).toBeLessThan(0.04);
      for (const [b, v] of sh) expect(v, `seed ${g.seed} ${b}`).toBeLessThan(0.45);
      expect(sh.size, `seed ${g.seed}`).toBeGreaterThanOrEqual(10);
    }
  });

  it('snow lies on the heights, the south is warmer than the north, heat spreads over 0..1', () => {
    for (const g of geos) {
      let snowE = 0;
      let snowN = 0;
      let landE = 0;
      let landN = 0;
      let tN = 0;
      let cN = 0;
      let tS = 0;
      let cS = 0;
      let hLo = 1;
      let hHi = 0;
      for (let y = 4; y < S; y += 16)
        for (let x = 4; x < S; x += 16) {
          if (!g.isLand(x, y)) continue;
          const e = g.elevationAt(x, y);
          landE += e;
          landN++;
          if (g.biomeAt(x, y) === 'snow') (snowE += e), snowN++;
          if (y < S / 2) (tN += g.temperatureAt(x, y)), cN++;
          else (tS += g.temperatureAt(x, y)), cS++;
          const h = g.heatAt(x, y);
          hLo = Math.min(hLo, h);
          hHi = Math.max(hHi, h);
        }
      expect(snowE / snowN, `seed ${g.seed}`).toBeGreaterThan(3 * (landE / landN));
      expect(tS / cS - tN / cN, `seed ${g.seed}`).toBeGreaterThan(0.2);
      expect(hLo).toBeLessThan(0.05);
      expect(hHi).toBeGreaterThan(0.95);
    }
  });
});

describe('realm2 geography: water', () => {
  it('every river only falls, and ends in the sea, its lake, or on a river no higher than itself', () => {
    for (const g of geos) {
      const rs = g.rivers();
      expect(rs.length).toBeGreaterThan(20);
      for (const r of rs) {
        const tag = `seed ${g.seed} river ${r.index}`;
        let rises = 0;
        for (let i = 1; i < r.z.length; i++) if (r.z[i] > r.z[i - 1]) rises++;
        expect(rises, tag).toBe(0);
        // the water lies on its bed: the ground along it is never above it
        let dry = 0;
        for (let i = 0; i < r.points.length; i++) if (g.elevationAt(r.points[i][0], r.points[i][1]) > r.z[i] + 1e-9) dry++;
        expect(dry, tag).toBe(0);
        const [ex, ey] = r.points[r.points.length - 1];
        if (r.end === 'sea') expect(g.landnessAt(ex, ey), tag).toBeLessThanOrEqual(0);
        else if (r.end === 'lake') expect(g.lakeAt(ex, ey), tag).toBe(r.lake);
        else {
          const p = rs[r.into];
          let a = 0;
          let zj = p.z[p.z.length - 1];
          for (let k = 0; k + 1 < p.points.length; k++) {
            const sl = Math.hypot(p.points[k + 1][0] - p.points[k][0], p.points[k + 1][1] - p.points[k][1]);
            if (a + sl >= r.join) {
              zj = p.z[k + 1];
              break;
            }
            a += sl;
          }
          expect(r.z[r.z.length - 1], tag).toBeGreaterThanOrEqual(zj);
        }
        // and the chain reaches the sea (lakes pass their water on through their outlets)
        let i = r.index;
        for (let steps = 0; ; steps++) {
          expect(steps, tag).toBeLessThan(400);
          const q = rs[i];
          if (q.end === 'sea') break;
          if (q.end === 'river') i = q.into;
          else {
            const o = g.lakes()[q.lake].outlet;
            if (o < 0) break;
            i = o;
          }
        }
      }
    }
  });

  it('at least 3 river systems reach the sea; lakes lie in basins, under their surface', () => {
    for (const g of geos) {
      const systems = new Set(g.rivers().filter((r) => r.end === 'sea' && r.length >= 150).map((r) => r.system));
      expect(systems.size, `seed ${g.seed}`).toBeGreaterThanOrEqual(3);
      expect(g.lakes().length, `seed ${g.seed}`).toBeGreaterThanOrEqual(1);
      for (const l of g.lakes()) {
        expect(g.lakeAt(l.x, l.y), `seed ${g.seed} lake ${l.index}`).toBe(l.index);
        expect(g.elevationAt(l.x, l.y)).toBeLessThan(l.surface);
      }
    }
  });

  it('no river runs straight: no stretch over RIVER_STRAIGHT tiles stays within a tile of one line', () => {
    // measured (1 tile, gaps up to 3): R1.1b 127-136 tiles (grid-straight reaches on even slopes and the great
    // valley's straight legs); now 65-90
    for (const g of geos) {
      const run = riverStraightness(g, 1, 3);
      expect(run.len, `seed ${g.seed} river ${run.river} at ${run.x0.toFixed(0)},${run.y0.toFixed(0)}`).toBeLessThan(RIVER_STRAIGHT);
    }
  });

  it('the main river winds: length over the distance from its spring to its mouth > 1.3', () => {
    for (const g of geos) {
      const m = g.mainRiver()!;
      expect(m, `seed ${g.seed}`).not.toBeNull();
      const [ax, ay] = m.points[0];
      const [bx, by] = m.points[m.points.length - 1];
      const d = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      expect(m.length, `seed ${g.seed}`).toBeGreaterThan(800);
      expect(m.length / d, `seed ${g.seed}`).toBeGreaterThan(1.3);
      expect(g.landnessAt(bx, by)).toBeLessThanOrEqual(0);
    }
  });

  it('marshes lie in wet lowlands', () => {
    for (const g of geos) {
      let n = 0;
      let wet = 0;
      for (let y = 4; y < S; y += 8)
        for (let x = 4; x < S; x += 8)
          if (g.biomeAt(x, y) === 'marsh') {
            n++;
            if (g.moistureAt(x, y) > 0.5) wet++;
          }
      expect(n, `seed ${g.seed}`).toBeGreaterThan(50);
      expect(wet / n, `seed ${g.seed}`).toBeGreaterThan(0.8);
    }
  });
});

describe('realm2 geography: build', () => {
  it('is deterministic, and the seed matters', () => {
    const a = fingerprint(geos[0]);
    expect(fingerprint(realm2Geo(SEEDS[0]))).toBe(a);
    expect(fingerprint(geos[1])).not.toBe(a);
    // the golden layout of seed 1337: exact maths gives the same map on every engine (a change here is a new map)
    expect(a).toBe('671063c2');
  });

  it('builds within budget (about 150-400 ms here; CI margin x3)', () => {
    expect(Math.min(...geos.map((g) => g.buildMs))).toBeLessThan(1200);
  });

  it('uses exact maths only', () => {
    const src = readFileSync('src/game/realm/geo.ts', 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(src).not.toMatch(/Math\.(sin|cos|tan|asin|acos|atan2?|hypot|pow|exp|expm1|log\w*|cbrt|random)\b/);
    expect(src).not.toMatch(/\*\*/);
    expect(src).not.toMatch(/Date\.now/);
  });
});

describe('the one reading the districts make of a tile', () => {
  it('says the height and the water that the separate questions say, whatever was asked before', () => {
    for (const seed of SEEDS) {
      const g = realm2Geo(seed);
      const wrong: string[] = [];
      const seen = { sea: 0, river: 0, lake: 0, dry: 0 };
      // tiles and points between tiles, over all the land; the same point asked again after another one
      const spots: [number, number][] = [];
      for (let y = 3; y < S; y += 13) for (let x = 5; x < S; x += 13) spots.push([x, y], [x + 0.37, y + 0.81]);
      for (const r of g.rivers()) for (const [x, y] of r.points) spots.push([x, y], [x + 2.5, y - 1.5]);
      for (const [x, y] of spots) {
        const e = g.wayAt(x, y);
        const wet = g.wayWet;
        const land = g.landnessAt(x, y);
        g.landnessAt(x + 1, y);
        const river = g.riverAt(x, y) >= 0;
        const lake = g.lakeAt(x, y) >= 0;
        if (e !== g.elevationAt(x, y) || wet !== (river || lake) || land !== g.landnessAt(x, y)) wrong.push(`${x},${y}`);
        seen[land <= 0 ? 'sea' : river ? 'river' : lake ? 'lake' : 'dry']++;
      }
      expect(wrong).toEqual([]);
      expect(Math.min(...Object.values(seen))).toBeGreaterThan(50);
    }
  });
});
