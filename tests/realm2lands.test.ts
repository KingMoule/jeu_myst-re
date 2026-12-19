// Realm 2.0 R1.1b (docs/design/map2.md, "Owner direction restated"): the thirteen lands found in the geography of the
// pinned seed. Lands are whole, the sketch's topology holds (who touches whom, and the river, crest, scarp or gorge
// between them), no land is one biome, the three starts stand on gentle ground, every crossing stands on its feature,
// and the build is deterministic, in budget and in exact maths.
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { REALM2_CROSSINGS, REALM2_HUBS, REALM2_POCKETS, REALM2_REGIONS, REALM2_SEED } from '../src/data/realm2';
import { realm2Geo } from '../src/game/realm/geo';
import {
  EXTRA_MAX,
  FEATURE_SHARE,
  REALM2_TOPOLOGY,
  RealmLands,
  TOUCH_MIN,
  crossingJoins,
  featureAccepts,
  realm2Lands,
  type LandFeature,
} from '../src/game/realm/lands';
import { borderPoints, longestStraightRun, riverStraightness, seaMargins } from './realm2shape';

const lands = realm2Lands(REALM2_SEED);
const geo = lands.geo;
/** No land border stretch longer than this (tiles) within a tile of a straight line. */
const BORDER_STRAIGHT = 80;
/** Each land's look: shares of its tiles (every 16 tiles) by LandBiome, water aside. */
const looks = (() => {
  const per = new Map<string, Map<string, number>>(REALM2_REGIONS.map((r) => [r.id, new Map()]));
  for (let y = 4; y < 2048; y += 16)
    for (let x = 4; x < 2048; x += 16) {
      const r = lands.landAt(x, y);
      if (r < 0) continue;
      const b = lands.biomeAt(x, y);
      if (b === 'lake' || b === 'river') continue;
      const m = per.get(REALM2_REGIONS[r].id)!;
      m.set(b, (m.get(b) ?? 0) + 1);
    }
  for (const m of per.values()) {
    const all = [...m.values()].reduce((a, b) => a + b, 0);
    for (const [k, v] of m) m.set(k, v / all);
  }
  return per;
})();
const G = 8;
const GN = 257;
const idx = (id: string) => REALM2_REGIONS.findIndex((r) => r.id === id);

function fingerprint(l: RealmLands): string {
  let h = 0x811c9dc5;
  const add = (v: number) => {
    h = Math.imul(h ^ (v & 0xffff), 16777619) >>> 0;
    h = Math.imul(h ^ (v >>> 16), 16777619) >>> 0;
  };
  for (let k = 0; k < GN * GN; k += 7) add(l.districtNode[k] + 1);
  for (let y = 5; y < 2048; y += 64) for (let x = 3; x < 2048; x += 64) add(l.districtAt(x, y) + 1);
  for (const c of l.crossings()) add(Math.floor(c.x) * 4096 + Math.floor(c.y));
  for (const c of l.hubs()) add(Math.floor(c.x) * 4096 + Math.floor(c.y));
  for (const c of l.pockets()) add(Math.floor(c.x) * 4096 + Math.floor(c.y));
  return h.toString(16);
}

describe('realm2 lands: shape', () => {
  it('every land is whole: its mainland nodes form one 4-connected piece (islets aside)', () => {
    for (let r = 0; r < REALM2_REGIONS.length; r++) {
      const nodes: number[] = [];
      for (let k = 0; k < GN * GN; k++) if (lands.mainland[k] && lands.landNode[k] === r) nodes.push(k);
      expect(nodes.length, REALM2_REGIONS[r].id).toBeGreaterThan(0);
      const seen = new Set([nodes[0]]);
      const st = [nodes[0]];
      while (st.length) {
        const u = st.pop()!;
        const i = u % GN;
        for (const v of [i < GN - 1 ? u + 1 : -1, i > 0 ? u - 1 : -1, u + GN, u - GN])
          if (v >= 0 && v < GN * GN && !seen.has(v) && lands.mainland[v] && lands.landNode[v] === r) {
            seen.add(v);
            st.push(v);
          }
      }
      expect(seen.size, `land ${REALM2_REGIONS[r].id} in pieces`).toBe(nodes.length);
    }
  });

  it('tile lookups agree with the grid away from borders, and the sea has no land', () => {
    let same = 0;
    let n = 0;
    for (let k = 0; k < GN * GN; k += 3) {
      const x = (k % GN) * G;
      const y = Math.floor(k / GN) * G;
      if (!geo.isLand(x, y)) {
        expect(lands.landAt(x, y)).toBe(-1);
        continue;
      }
      if (!lands.mainland[k]) continue;
      n++;
      if (lands.landAt(x, y) === lands.landNode[k]) same++;
    }
    expect(same / n).toBeGreaterThan(0.97);
  });

  it('no land is more than 80% one biome', () => {
    for (const l of lands.lands()) expect(l.topShare, `${l.id} ${l.topBiome}`).toBeLessThanOrEqual(0.8);
    // and measured on tiles, not only on the grid
    const per = REALM2_REGIONS.map(() => new Map<string, number>());
    for (let y = 4; y < 2048; y += 16)
      for (let x = 4; x < 2048; x += 16) {
        const r = lands.landAt(x, y);
        if (r < 0) continue;
        const b = geo.biomeAt(x, y);
        if (b === 'lake' || b === 'river') continue;
        per[r].set(b, (per[r].get(b) ?? 0) + 1);
      }
    per.forEach((m, r) => {
      const all = [...m.values()].reduce((a, b) => a + b, 0);
      expect(Math.max(...m.values()) / all, REALM2_REGIONS[r].id).toBeLessThanOrEqual(0.8);
    });
    // and the land's own look
    for (const [id, look] of looks) {
      const top = Math.max(...look.values());
      expect(top, `${id} look`).toBeLessThanOrEqual(0.8);
    }
  });

  it('each land is nameable from the map: its own ground holds a good share of it', () => {
    // map2 §2.3 grounds: the fens in reeds, marsh and bog, Briarholt in thickets, the Wrackline in salt flats and
    // dunes, the ash lands in ash, cinders and slag, the snow lands in frost and snow, Gullwick in heath
    const want: [string, string[], number][] = [
      ['B', ['reeds', 'marsh'], 0.5],
      ['C', ['heath'], 0.35],
      ['D', ['bog', 'marsh'], 0.3],
      ['E', ['thicket'], 0.2],
      ['F', ['saltflat', 'dunes'], 0.25],
      ['G', ['ash', 'cinder'], 0.6],
      ['H', ['ash', 'frost', 'snow', 'rock'], 0.6],
      ['I', ['moor', 'frost'], 0.4],
      ['J', ['frost', 'snow'], 0.3],
      ['K', ['slag'], 0.2],
      ['L', ['frost', 'ash'], 0.4],
    ];
    for (const [id, kinds, min] of want) {
      const look = looks.get(id)!;
      const share = kinds.reduce((a, k) => a + (look.get(k) ?? 0), 0);
      expect(share, `${id} ${kinds.join('+')}`).toBeGreaterThanOrEqual(min);
    }
    // and no two neighbours wear the same top kind of ground
    for (const l of lands.lands()) {
      const top = (id: string) => [...looks.get(id)!].sort((a, b) => b[1] - a[1])[0][0];
      for (const n of l.neighbours) if (n !== 'M' && l.id !== 'M') expect(top(n), `${l.id}-${n}`).not.toBe(top(l.id));
    }
  });

  it('no border runs straight: no stretch over BORDER_STRAIGHT tiles stays within a tile of one line', () => {
    // land borders read every 2 tiles (gaps up to 3): R1.1b ran 106-138 tiles along grid rows, columns and diagonals
    // (cells grown four ways, the great valley's straight legs); now under 50
    const run = longestStraightRun(borderPoints((x, y) => lands.landAt(x, y), 2), 1, 3);
    expect(run.len, `at ${run.x0},${run.y0}-${run.x1},${run.y1}`).toBeLessThan(BORDER_STRAIGHT);
    const river = riverStraightness(geo, 1, 3);
    expect(river.len, `river ${river.river}`).toBeLessThan(100);
  });

  it('the pinned continent sits in its sea, not cropped to a square', () => {
    const m = seaMargins(geo);
    const v = [m.n, m.e, m.s, m.w];
    expect(Math.max(...v) - Math.min(...v), v.map((a) => a.toFixed(0)).join('/')).toBeGreaterThan(60);
  });

  it('family fit: snow lands cold or high, fens wet, ash lands on the heat field', () => {
    for (const l of lands.lands()) {
      const def = REALM2_REGIONS[l.index];
      if (def.role === 'sealed') continue;
      if (l.id === 'H' || l.id === 'L') expect(Math.max(l.heat, l.cold, l.high), l.id).toBeGreaterThanOrEqual(0.55);
      else if (def.family === 4) expect(Math.max(l.cold, l.high), l.id).toBeGreaterThanOrEqual(0.55);
      else if (def.family === 2) expect(l.wet, l.id).toBeGreaterThanOrEqual(0.55);
      else if (def.family === 3) expect(l.heat, l.id).toBeGreaterThanOrEqual(0.55);
    }
  });
});

describe('realm2 lands: the sketch topology', () => {
  const border = (a: string, b: string) => lands.pairs().find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));

  it('the sketch has 22 pairs, 20 required, with the Sallowrun, the Fell, the Kilnback, the Scald and the Ravel', () => {
    expect(REALM2_TOPOLOGY.length).toBe(22);
    expect(REALM2_TOPOLOGY.filter((t) => t.required).length).toBe(20);
    const f = (a: string, b: string) => REALM2_TOPOLOGY.find((t) => t.a === a && t.b === b)?.feature;
    expect(f('A', 'E')).toBe('river');
    expect(f('A', 'I')).toBe('crest');
    expect(f('G', 'H')).toBe('crest');
    expect(f('C', 'G')).toBe('cliff');
    expect(f('L', 'M')).toBe('gorge');
    expect(f('A', 'B')).toBe('none');
  });

  it('every required pair touches, and lands the sketch keeps apart meet at most at a corner', () => {
    for (const t of REALM2_TOPOLOGY) if (t.required) expect(border(t.a, t.b)?.total ?? 0, `${t.a}-${t.b}`).toBeGreaterThanOrEqual(TOUCH_MIN);
    for (const p of lands.pairs()) {
      if (REALM2_TOPOLOGY.some((t) => (t.a === p.a && t.b === p.b) || (t.a === p.b && t.b === p.a))) continue;
      expect(p.total, `${p.a}-${p.b} touch`).toBeLessThanOrEqual(EXTRA_MAX);
    }
  });

  it('the separating feature holds most of each pair border', () => {
    const names: LandFeature[] = ['none', 'river', 'crest', 'steep'];
    for (const t of REALM2_TOPOLOGY) {
      if (!t.required || t.feature === 'none') continue;
      const p = border(t.a, t.b)!;
      const ok = featureAccepts(t.feature);
      const on = names.reduce((s, f, i) => s + (ok.includes(f) ? p.steps[i] : 0), 0);
      expect(on / p.total, `${t.a}-${t.b} on ${t.feature}`).toBeGreaterThanOrEqual(FEATURE_SHARE);
    }
  });

  it('keeps the rough order of the sketch: lands well apart in it keep their sides', () => {
    for (const a of lands.lands())
      for (const b of lands.lands()) {
        if (Math.abs(b.tx - a.tx) > 260) expect(Math.sign(b.x - a.x), `${a.id}/${b.id} east-west`).toBe(Math.sign(b.tx - a.tx));
        if (Math.abs(b.ty - a.ty) > 260) expect(Math.sign(b.y - a.y), `${a.id}/${b.id} north-south`).toBe(Math.sign(b.ty - a.ty));
      }
  });

  it('every hard constraint of the search passes on the pinned seed', () => {
    expect(lands.report.fails).toEqual([]);
  });
});

describe('realm2 lands: sites', () => {
  it('the three starts stand on gentle ground in their own lands', () => {
    const starts = lands.hubs().filter((h) => h.start);
    expect(starts.map((h) => h.id).sort()).toEqual(['brindlehollow', 'gullwick', 'sallowmere']);
    for (const h of starts) {
      expect(h.gentle, h.id).toBeGreaterThanOrEqual(0.85);
      // on tiles: the stamp is dry land, gently sloped, in its land
      const half = h.size / 2;
      let ok = 0;
      let n = 0;
      for (let y = h.y - half; y <= h.y + half; y += 4)
        for (let x = h.x - half; x <= h.x + half; x += 4) {
          n++;
          if (!geo.waterAt(x, y) && geo.slopeAt(x, y) < 0.0025 && lands.landAt(x, y) === idx(h.land)) ok++;
        }
      expect(ok / n, h.id).toBeGreaterThan(0.85);
    }
    expect(geo.coastDistanceAt(lands.hubs().find((h) => h.id === 'gullwick')!.x, lands.hubs().find((h) => h.id === 'gullwick')!.y)).toBeLessThan(120);
  });

  it('every hub and pocket lies in its land', () => {
    expect(lands.hubs().length).toBe(REALM2_HUBS.length);
    for (const h of lands.hubs()) expect(lands.landAt(h.x, h.y), h.id).toBe(idx(h.land));
    expect(lands.pockets().length).toBe(REALM2_POCKETS.length);
    for (const p of lands.pockets()) expect(lands.landAt(p.x, p.y), p.id).toBe(idx(p.land));
  });

  it('every sketch crossing maps to one found crossing on its feature, between its lands', () => {
    expect(lands.crossings().map((c) => c.id)).toEqual(REALM2_CROSSINGS.map((c) => c.id));
    for (const c of lands.crossings()) {
      expect(c.joins, c.id).toEqual(crossingJoins(c.id));
      // on the border of (two of) its lands: both within 24 tiles
      const near = new Set<number>();
      for (let dy = -24; dy <= 24; dy += 4) for (let dx = -24; dx <= 24; dx += 4) near.add(lands.landAt(c.x + dx, c.y + dy));
      const joined = c.joins.filter((j) => near.has(idx(j)));
      expect(joined.length, `${c.id} between ${c.joins.join('/')}`).toBeGreaterThanOrEqual(2);
      if (c.feature === 'none') continue;
      expect(featureAccepts(c.feature), c.id).toContain(c.found);
      if (c.found === 'river') {
        // a river or lake within a few tiles
        let wet = false;
        for (let dy = -10; dy <= 10 && !wet; dy++) for (let dx = -10; dx <= 10 && !wet; dx++) if (geo.waterAt(c.x + dx, c.y + dy) && geo.waterAt(c.x + dx, c.y + dy) !== 'sea') wet = true;
        expect(wet, `${c.id} by water`).toBe(true);
      } else {
        // a pass or stair on high ground: above most of the land, or on a range's spine
        let spine = false;
        for (const r of geo.ranges()) for (const [x, y] of r.points) if ((x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) < 40 * 40) spine = true;
        const e = geo.elevationAt(c.x, c.y);
        expect(spine || e > 0.15 || geo.slopeAt(c.x, c.y) > 0.004, `${c.id} on the heights`).toBe(true);
      }
    }
  });

  it('districts: as many as the data says per land, each non-empty, in road order from the entry', () => {
    for (const def of REALM2_REGIONS) {
      const ds = lands.districts().filter((d) => d.land === def.id);
      expect(ds.length, def.id).toBe(def.districts.length);
      ds.forEach((d, i) => {
        expect(d.order).toBe(i);
        expect(d.id).toBe(`${def.id}${i + 1}`);
        expect(d.area, d.id).toBeGreaterThan(0);
        expect(d.band).toEqual(def.districts[i]);
      });
    }
    // a start's first district holds its hub
    for (const h of lands.hubs().filter((q) => q.start)) {
      const d = lands.districts()[lands.districtAt(h.x, h.y)];
      expect(d.order, h.id).toBe(0);
    }
  });
});

describe('realm2 lands: build', () => {
  it('is deterministic, and the golden layout holds', () => {
    const fresh = new RealmLands(realm2Geo(REALM2_SEED));
    const a = fingerprint(lands);
    expect(fingerprint(fresh)).toBe(a);
    // the golden layout of the pinned seed: exact maths gives the same lands on every engine (a change is a new map)
    expect(a).toBe('ffa5dfe');
  });

  it('builds within budget (about 500-800 ms here without the geography; CI margin x8, parallel CI runs reached 3.0 s), cached per seed', () => {
    expect(lands.buildMs).toBeLessThan(6000);
    expect(realm2Lands(REALM2_SEED)).toBe(lands);
  });

  it('uses exact maths only', () => {
    const src = readFileSync('src/game/realm/lands.ts', 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(src).not.toMatch(/Math\.(sin|cos|tan|asin|acos|atan2?|hypot|pow|exp|expm1|log\w*|cbrt|random)\b/);
    expect(src).not.toMatch(/\*\*/);
    expect(src).not.toMatch(/Date\.now/);
  });
});
