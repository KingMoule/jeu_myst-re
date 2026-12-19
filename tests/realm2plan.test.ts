// Realm 2.0 R1.1 (docs/design/map2.md §10): the macro plan. The "done" column: woven hubs reachable on open edges,
// every woven start touches T2 two ways, all hubs reachable once all is woven, bands rise along routes (shortcuts and
// pockets apart), hubs and crossings stay in their lands and no land border jumps a barrier, every beacon site chains
// back to a root, plan budget, a golden hash, a forbidden-maths scan; sealed lands stay sealed. Plus the organic
// geography: borders off the sketch's grid, a broken coast, rivers that run downhill, lakes and streams.
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { REALM2_BEACONS, REALM2_CROSSINGS, REALM2_HUBS, REALM2_POCKETS, REALM2_REGIONS, REALM2_SKETCH, REALM2_WORKS, type RegionId } from '../src/data/realm2';
import { RealmPlan, realm2Plan, type RouteEdge } from '../src/game/realm/plan';

const SEED = 1337;
const plan = realm2Plan(SEED);
const ALL: RegionId[] = REALM2_REGIONS.map((r) => r.id);
const allWoven = () => new RealmPlan({ seed: SEED, mapW: 2048, mapH: 2048, chunk: 64, genVersion: 1 }, { woven: ALL });
const ri = (id: RegionId) => plan.regions().find((r) => r.id === id)!.index;
const tierOf = (r: number) => plan.regions()[r].band[0];

/** FNV-1a over a coarse sampled grid of every lookup, plus the route graph. */
function fingerprint(p: RealmPlan): string {
  let h = 0x811c9dc5;
  const add = (v: number) => {
    h = Math.imul(h ^ (v & 0xffff), 16777619) >>> 0;
    h = Math.imul(h ^ (v >>> 16), 16777619) >>> 0;
  };
  for (let y = 3; y < 2048; y += 16)
    for (let x = 5; x < 2048; x += 16) {
      add(p.regionAt(x, y) + 1);
      add(p.districtAt(x, y) + 1);
      add(p.bandAt(x, y)[0]);
    }
  for (const n of p.routes().nodes) add(n.x), add(n.y);
  for (const e of p.routes().edges) add(Math.round(e.len * 16));
  return h.toString(16);
}

describe('realm2 data', () => {
  it('the sketch is 32x32 and every authored place sits on its mark', () => {
    expect(REALM2_SKETCH).toHaveLength(32);
    for (const row of REALM2_SKETCH) expect(row).toHaveLength(32);
    for (const c of REALM2_CROSSINGS) if (!c.to) expect('+x', c.id).toContain(REALM2_SKETCH[c.at[1]][c.at[0]]);
    for (const b of REALM2_BEACONS.filter((b) => b.id !== 'old_beacon' && b.id !== 'beaconhold_lamp')) expect(REALM2_SKETCH[b.at[1]][b.at[0]], b.id).toBe('*');
    const stars = REALM2_SKETCH.join('').split('*').length - 1;
    expect(REALM2_BEACONS.filter((b) => REALM2_SKETCH[b.at[1]][b.at[0]] === '*')).toHaveLength(stars);
    for (const m of [...REALM2_HUBS.map((h) => h.mark), ...REALM2_POCKETS.map((p) => p.mark)]) expect(REALM2_SKETCH.join('').split(m).length - 1, m).toBe(1);
  });

  it('ids are unique and every reference resolves', () => {
    const ids = [...REALM2_HUBS, ...REALM2_CROSSINGS, ...REALM2_POCKETS, ...REALM2_BEACONS].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    const items = new Set(Object.keys(MAT));
    const districts = new Set(plan.districts().map((d) => d.id));
    for (const h of REALM2_HUBS) {
      expect(h.residents.length, h.id).toBeGreaterThanOrEqual(2);
      expect(h.residents.length, h.id).toBeLessThanOrEqual(3);
      for (const r of h.residents) {
        if (r.need) expect(items.has(r.need), `${r.name} needs ${r.need}`).toBe(true);
        if (r.haulTo) expect(REALM2_HUBS.some((x) => x.id === r.haulTo)).toBe(true);
        if (r.escort) expect(districts.has(r.escort), r.escort).toBe(true);
        expect(r.need || r.escort, r.name).toBeTruthy();
      }
    }
    for (const w of REALM2_WORKS) for (const g of w.goods) expect(items.has(g.id), `${w.id}: ${g.id}`).toBe(true);
    for (const r of REALM2_REGIONS) {
      for (let k = 1; k < r.districts.length; k++) expect(r.districts[k][0], `${r.id} bands rise in road order`).toBeGreaterThanOrEqual(r.districts[k - 1][0]);
      for (const t of r.seal?.thresholds ?? []) expect(REALM2_CROSSINGS.some((c) => c.id === t), t).toBe(true);
      if (r.seal?.work) expect(REALM2_WORKS.find((w) => w.id === r.seal!.work)?.weaves).toBe(r.id);
    }
    const opening = REALM2_REGIONS.filter((r) => r.seal && r.seal.order > 0).sort((a, b) => a.seal!.order - b.seal!.order);
    expect(opening.map((r) => r.id).join('')).toBe('FIKJL');
    for (let k = 1; k < opening.length; k++) expect(opening[k].seal!.notBefore).toBeGreaterThan(opening[k - 1].seal!.notBefore);
  });

  it('seven lands are woven at launch, the three starts among them', () => {
    expect(plan.regions().filter((r) => r.woven).map((r) => r.id).join('')).toBe('ABCDEGH');
    expect(plan.startHubs().map((h) => h.id)).toEqual(['brindlehollow', 'sallowmere', 'gullwick']);
  });
});

describe('realm2 plan: routes', () => {
  it('every woven hub is reachable from every start on open edges, and every hub once all is woven', () => {
    const woven = plan.hubs().filter((h) => h.woven);
    expect(woven.length).toBe(8);
    for (const s of plan.startHubs()) for (const h of woven) expect(plan.routeBetween(s.id, h.id), `${s.id} -> ${h.id}`).not.toBeNull();
    for (const h of plan.hubs().filter((h) => !h.woven)) expect(plan.routeBetween('brindlehollow', h.id), h.id).toBeNull();
    const all = allWoven();
    for (const h of all.hubs()) expect(all.routeBetween('brindlehollow', h.id), h.id).not.toBeNull();
    for (const d of all.districts()) expect(all.routeBetween('gullwick', d.id), d.id).not.toBeNull();
  });

  it('each woven start touches a T2 land two ways', () => {
    const { nodes, edges } = plan.routes();
    const t2 = (r: number) => r >= 0 && tierOf(r) === 13;
    for (const s of plan.startHubs()) {
      // walk the start lands (and the crossings between them), collect the crossings with an open road into T2
      const seen = new Set<number>([plan.node(s.id)!.index]);
      const q = [plan.node(s.id)!.index];
      const ways = new Set<string>();
      while (q.length) {
        const u = q.shift()!;
        for (const e of edges) {
          if (!e.open || (e.ai !== u && e.bi !== u)) continue;
          const v = nodes[e.ai === u ? e.bi : e.ai];
          if (nodes[u].kind === 'crossing' && t2(v.region)) ways.add(nodes[u].id);
          const startLand = v.kind === 'crossing' || (v.region >= 0 && plan.regions()[v.region].role === 'start');
          if (startLand && !seen.has(v.index)) seen.add(v.index), q.push(v.index);
        }
      }
      expect(ways.size, `${s.id}: ${[...ways]}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('bands rise along routes: road order inside a land, tiers across crossings, entries into first districts', () => {
    const all = allWoven();
    const { nodes, edges } = all.routes();
    // inside a land, every district road joins a district to one before it in road order: the band never falls
    for (const e of edges) {
      const [a, b] = [nodes[e.ai], nodes[e.bi]];
      if (a.kind !== 'district' || b.kind !== 'district') continue;
      const [lo, hi] = [all.districts()[all.districts().findIndex((d) => d.id === a.id)], all.districts()[all.districts().findIndex((d) => d.id === b.id)]];
      expect(lo.region).toBe(hi.region);
      expect(hi.order).toBeGreaterThan(lo.order);
      expect(hi.band[0], `${a.id} -> ${b.id}`).toBeGreaterThanOrEqual(lo.band[0]);
    }
    // across crossings (shortcuts left out), every land is first reached from a land of the same or a lower tier
    const reached = new Set<number>(all.regions().filter((r) => r.role === 'start').map((r) => r.index));
    for (let grew = true; grew; ) {
      grew = false;
      for (const c of REALM2_CROSSINGS) {
        if (c.shortcut) continue;
        const joins = all.node(c.id)!.joins;
        for (const from of joins)
          for (const to of joins)
            if (reached.has(from) && !reached.has(to) && tierOf(to) >= tierOf(from)) reached.add(to), (grew = true);
      }
    }
    expect(reached.size).toBe(13);
    // each land's entry rises: the district outside its entry crossing is no higher than its first district
    for (const r of all.regions()) {
      const def = REALM2_REGIONS[r.index];
      if (r.role === 'start') continue;
      const first = all.districts(r.id).find((d) => d.order === 0)!;
      const outside = edges
        .filter((e) => e.crossing === def.entry && nodes[e.ai].kind !== 'hub' && nodes[e.bi].kind !== 'hub')
        .map((e) => (nodes[e.ai].kind === 'crossing' ? nodes[e.bi] : nodes[e.ai]))
        .filter((n) => n.region !== r.index && n.band);
      expect(outside.length, def.entry).toBeGreaterThan(0);
      for (const n of outside) expect(n.band![0], `${n.id} -> ${first.id}`).toBeLessThanOrEqual(first.band[0]);
    }
  });

  it('pockets break the band rule as intended', () => {
    for (const p of REALM2_POCKETS) {
      const d = plan.districts().find((x) => x.id === p.id)!;
      expect(d.pocket).toBe(true);
      const [x, y] = d.centre;
      expect(plan.districtAt(x, y)).toBe(d.index);
      expect(plan.bandAt(x, y)).toEqual(p.band);
      expect(plan.districtAt(x + p.radius + 4, y)).not.toBe(d.index);
      // the district around it: the pocket's band lies wholly above (a dangerous cave) or below (a calm hollow)
      const host = plan.districts().find((h) => h.region === d.region && !h.pocket && h.index === plan.districtAt(x + p.radius + 6, y));
      const around = host ?? plan.districts().filter((h) => h.region === d.region && !h.pocket)[0];
      expect(p.band[0] > around.band[1] || p.band[1] < around.band[0], `${p.id} ${p.band} in ${around.id} ${around.band}`).toBe(true);
    }
    expect(plan.districts().find((d) => d.id === 'stillwater_hollow')!.band[1]).toBeLessThan(plan.regions()[ri('K')].band[0]);
  });

  it('routeBetween, pointAlong and travelTime agree', () => {
    const legs = plan.routeBetween('brindlehollow', 'hollin_cross')!;
    expect(legs[0].from).toBe('brindlehollow');
    expect(legs[legs.length - 1].to).toBe('hollin_cross');
    for (let i = 1; i < legs.length; i++) expect(legs[i].from).toBe(legs[i - 1].to);
    expect(legs.some((l) => l.edge.crossing === 'brindle_bridge' || l.edge.crossing === 'old_span')).toBe(true);
    const total = legs.reduce((s, l) => s + l.len, 0);
    expect(plan.travelTime('brindlehollow', 'hollin_cross')).toBeCloseTo(total / 4.4, 6);
    // map2 §2.1: about 2.5 min on foot; roads wind a little
    expect(total / 4.4 / 60).toBeGreaterThan(2);
    expect(total / 4.4 / 60).toBeLessThan(4);
    for (const l of legs) {
      const a = plan.node(l.from)!;
      const b = plan.node(l.to)!;
      expect(plan.pointAlong(l, 0)).toEqual([a.x, a.y]);
      expect(plan.pointAlong(l, l.len)).toEqual([b.x, b.y]);
      expect(plan.pointAlong(l, -5)).toEqual([a.x, a.y]);
      const [mx, my] = plan.pointAlong(l, l.len / 2);
      expect(Number.isFinite(mx) && Number.isFinite(my)).toBe(true);
    }
    expect(plan.travelTime('brindlehollow', 'harpstead')).toBe(Infinity);
    expect(plan.routeBetween('brindlehollow', 'harpstead', true)).not.toBeNull();
  });

  it('roads cross barriers only at their crossings', () => {
    const { nodes, edges } = plan.routes();
    const barrierCrossing = new Set(REALM2_CROSSINGS.filter((c) => !c.to).map((c) => c.id));
    for (const e of edges) {
      const ends = [nodes[e.ai], nodes[e.bi]].filter((n) => n.kind === 'crossing' && barrierCrossing.has(n.id));
      const [ex, ey] = ends[0] ? [ends[0].x, ends[0].y] : [-1, -1];
      const [fx, fy] = ends[1] ? [ends[1].x, ends[1].y] : [-1, -1];
      for (let i = 0; i + 1 < e.points.length; i++) {
        const [[x0, y0], [x1, y1]] = [e.points[i], e.points[i + 1]];
        expect(plan.crossesBarrier(x0, y0, x1, y1, ex, ey, fx, fy), `${e.a}-${e.b} at ${x0},${y0}`).toBe(false);
      }
    }
  });
});

/** Lands that share a land border in the sketch (any other pair meets only across a barrier or the sea). */
function landNeighbours(): Set<string> {
  const adj = new Set<string>();
  for (let c = 0; c < 1024; c++) {
    const a = plan.cellAt((c % 32) * 64, (c >> 5) * 64);
    for (const n of [c + 1, c + 32]) {
      if (n >= 1024 || (n === c + 1 && c % 32 === 31)) continue;
      const b = plan.cellAt((n % 32) * 64, (n >> 5) * 64);
      if (a.kind === 'land' && b.kind === 'land' && a.region !== b.region) adj.add(`${a.region},${b.region}`), adj.add(`${b.region},${a.region}`);
    }
  }
  return adj;
}

describe('realm2 plan: borders and geography', () => {
  it('hubs and crossings stand in their lands', () => {
    for (const h of plan.hubs()) {
      for (let dy = -h.safe; dy < h.safe; dy += 2)
        for (let dx = -h.safe; dx < h.safe; dx += 2) expect(plan.regionAt(h.x + dx, h.y + dy), h.id).toBe(h.region);
      expect(plan.safeAt(h.x, h.y)).toBe(h.woven);
      expect(plan.nearestHub(h.x + 3, h.y - 2, true)!.id).toBe(h.id);
    }
    // 40 tiles down each barrier crossing's road to a side district, the ground belongs to that district's land
    const { nodes, edges } = plan.routes();
    const barrierCrossing = new Set(REALM2_CROSSINGS.filter((c) => !c.to).map((c) => c.id));
    let checked = 0;
    for (const e of edges) {
      const [a, b] = [nodes[e.ai], nodes[e.bi]];
      const cross = a.kind === 'crossing' ? a : b.kind === 'crossing' ? b : null;
      const other = cross === a ? b : a;
      if (!cross || !barrierCrossing.has(cross.id) || other.kind !== 'district' || e.len < 60) continue;
      const leg = { edge: e, from: cross.id, to: other.id, len: e.len, kind: e.kind, reversed: cross === b };
      const [x, y] = plan.pointAlong(leg, 40);
      expect(plan.regionAt(Math.floor(x), Math.floor(y)), `${cross.id} -> ${other.id}`).toBe(other.region);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
    // a land road's gate stands on the border: both its lands within 32 tiles
    for (const c of REALM2_CROSSINGS.filter((c) => c.to)) {
      const n = plan.node(c.id)!;
      const near = new Set<number>();
      for (let dy = -32; dy <= 32; dy += 4) for (let dx = -32; dx <= 32; dx += 4) near.add(plan.regionAt(n.x + dx, n.y + dy));
      for (const r of n.joins) expect(near.has(r), `${c.id} ${r}`).toBe(true);
    }
  });

  it('lands meet over land only where the sketch lets them, and borders are not drawn on its grid', () => {
    const adj = landNeighbours();
    const K = 8;
    const W = 2048 / K;
    const reg = new Int16Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) reg[j * W + i] = plan.regionAt(i * K + 3, j * K + 3);
    let borders = 0;
    let onGrid = 0;
    for (let j = 0; j + 1 < W; j++)
      for (let i = 0; i + 1 < W; i++) {
        const k = j * W + i;
        for (const [n, dx, dy] of [
          [k + 1, 1, 0],
          [k + W, 0, 1],
        ]) {
          const [a, b] = [reg[k], reg[n]];
          if (a < 0 || b < 0 || a === b) continue;
          const [x0, y0, x1, y1] = [i * K + 3, j * K + 3, (i + dx) * K + 3, (j + dy) * K + 3];
          const across = plan.crossesBarrier(x0, y0, x1, y1);
          if (!adj.has(`${a},${b}`)) expect(across, `${a}|${b} meet on land at ${x0},${y0}`).toBe(true);
          if (across) continue;
          borders++;
          if (Math.floor(x0 / 64) !== Math.floor(x1 / 64) || Math.floor(y0 / 64) !== Math.floor(y1 / 64)) onGrid++;
        }
      }
    // a border drawn on the sketch's cell lines would straddle one every time; an organic one about one time in eight
    expect(borders).toBeGreaterThan(300);
    expect(onGrid / borders).toBeLessThan(0.25);
  });

  it('the coast is broken by bays, capes and inlets', () => {
    // on an 8-tile grid: the coast is longer than the sketch's stair-stepped one and almost nowhere on it
    const K = 8;
    let coast = 0;
    let sketch = 0;
    let onSketch = 0;
    const sea = (x: number, y: number) => plan.cellAt(x, y).kind === 'sea';
    for (let y = 0; y + K < 2048; y += K)
      for (let x = 0; x + K < 2048; x += K) {
        const a = plan.landnessAt(x, y) > 0;
        const s = sea(x, y);
        for (const [x1, y1] of [
          [x + K, y],
          [x, y + K],
        ]) {
          const sk = s !== sea(x1, y1);
          if (sk) sketch++;
          if (a === plan.landnessAt(x1, y1) > 0) continue;
          coast++;
          if (sk) onSketch++;
        }
      }
    expect(coast / sketch).toBeGreaterThan(1.15);
    expect(onSketch / coast).toBeLessThan(0.15);
  });

  it('rivers run downhill to the sea, streams to the sea, a lake or the Sallowrun', () => {
    const rv = plan.river();
    let low = Infinity;
    for (const [x, y] of rv) {
      if (plan.landnessAt(x, y) <= 0) break;
      const e = plan.elevationAt(x, y);
      expect(e, `Sallowrun at ${x},${y}`).toBeLessThan(low + 0.035);
      low = Math.min(low, e);
    }
    expect(plan.elevationAt(rv[0][0], rv[0][1])).toBeGreaterThan(low + 0.2);
    const streams = plan.streams();
    expect(streams.length).toBeGreaterThan(20);
    for (const s of streams) {
      const [sx, sy] = s.points[0];
      const [mx, my] = s.points[s.points.length - 1];
      expect(plan.elevationAt(sx, sy), `stream from ${sx},${sy}`).toBeGreaterThan(plan.elevationAt(mx, my) - 0.03);
    }
    let lake = 0;
    for (let y = 4; y < 2048; y += 16) for (let x = 4; x < 2048; x += 16) if (plan.waterAt(x, y) === 'lake') lake++;
    expect(lake).toBeGreaterThan(10);
  });

  it('biomes follow height and moisture: every family shows several grounds', () => {
    const seen = new Map<number, Set<string>>();
    for (let y = 8; y < 2048; y += 24)
      for (let x = 8; x < 2048; x += 24) {
        const f = plan.familyAt(x, y);
        if (!f || plan.waterAt(x, y)) continue;
        if (!seen.has(f)) seen.set(f, new Set());
        seen.get(f)!.add(plan.biomeAt(x, y));
      }
    expect(seen.size).toBe(4);
    for (const [f, set] of seen) expect(set.size, `family ${f}: ${[...set]}`).toBeGreaterThanOrEqual(3);
  });

  it('every beacon site chains back to a root (the Old Beacon; Beaconhold once the Unwatched is woven)', () => {
    const all = allWoven();
    for (const b of REALM2_BEACONS) all.setLit(b.id, true);
    const line = all.line();
    for (const b of line) expect(b.linked, b.id).toBe(true);
    expect(line.filter((b) => b.root).map((b) => b.id).sort()).toEqual(['beaconhold_lamp', 'old_beacon']);
    // at launch the Beaconhold lamp is no root; dousing the Notch cuts the whole Kilnback chain
    const p = realm2Plan(SEED);
    for (const b of REALM2_BEACONS) p.setLit(b.id, true);
    expect(p.line().find((b) => b.id === 'beaconhold_lamp')!.root).toBe(false);
    p.setLit('notch_beacon', false);
    const after = p.line();
    for (const id of ['west_spur', 'miners_cut', 'tally_stone', 'east_watch']) expect(after.find((b) => b.id === id)!.linked, id).toBe(false);
    expect(after.find((b) => b.id === 'old_beacon')!.linked).toBe(true);
  });
});

describe('realm2 plan: lookups', () => {
  it('lookups are deterministic and order-free (golden hash)', () => {
    const a = fingerprint(plan);
    expect(fingerprint(realm2Plan(SEED))).toBe(a);
    expect(a).toBe('3ca978f9');
    expect(fingerprint(realm2Plan(SEED + 1))).not.toBe(a);
    // the same tiles asked backwards give the same answers
    const fresh = realm2Plan(SEED);
    for (let y = 2040; y >= 0; y -= 37)
      for (let x = 2040; x >= 0; x -= 41) {
        expect(fresh.districtAt(x, y)).toBe(plan.districtAt(x, y));
        expect(fresh.regionAt(x, y)).toBe(plan.regionAt(x, y));
      }
  });

  it('every district has ground, and bands come from districts', () => {
    for (const d of plan.districts()) {
      expect(d.areaTiles, d.id).toBeGreaterThan(0);
      expect(plan.districtAt(d.centre[0], d.centre[1]), d.id).toBe(d.index);
      expect(plan.regionAt(d.centre[0], d.centre[1]), d.id).toBe(d.region);
    }
    expect(plan.districts().length).toBeGreaterThanOrEqual(60);
    expect(plan.bandAt(5, 5)).toEqual([0, 0]);
    expect(plan.regionAt(-1, 4)).toBe(-1);
    const bh = plan.hub('brindlehollow')!;
    expect(plan.bandAt(bh.x, bh.y)).toEqual([1, 4]);
    expect(plan.familyAt(bh.x, bh.y)).toBe(1);
    expect(plan.safeAt(bh.x + 70, bh.y)).toBe(false);
  });

  it('regionsForBand gives woven lands only', () => {
    const ids = (l: number) => plan.regionsForBand(l).map((r) => r.id).join('');
    expect(ids(5)).toBe('ABC');
    expect(ids(20)).toBe('DE');
    expect(ids(30)).toBe('G');
    expect(ids(48)).toBe('H');
    expect(ids(60)).toBe('H');
    expect(allWoven().regionsForBand(60).map((r) => r.id)).not.toContain('M');
  });

  it('the plan builds and answers within budget (map2 §11: plan < 100 ms; lookups a fifth of a 15 ms chunk)', () => {
    // CI margin x3 on the budgets; strict numbers are printed by scripts/realm2map.ts
    // CI margin on the budgets (x6: parallel CI runs slowed it to 315 ms on 2026-12-19); strict numbers: scripts/realm2map.ts
    const p = realm2Plan(SEED + 7);
    expect(Math.min(p.buildMs, realm2Plan(SEED + 8).buildMs)).toBeLessThan(600);
    const t = performance.now();
    let s = 0;
    for (let k = 0; k < 24; k++) {
      const ox = 64 * (3 + k);
      const oy = 64 * (4 + ((k * 7) % 24));
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) s += p.regionAt(ox + x, oy + y) + p.districtAt(ox + x, oy + y) + p.bandAt(ox + x, oy + y)[0];
    }
    expect(s).toBeGreaterThan(0);
    expect((performance.now() - t) / 24).toBeLessThan(9);
  });

  it('plan and data code use exact maths only', () => {
    for (const f of ['src/game/realm/plan.ts', 'src/data/realm2.ts']) {
      const src = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(src, f).not.toMatch(/Math\.(sin|cos|tan|asin|acos|atan2?|hypot|pow|exp|expm1|log\w*|cbrt|random)\b/);
      expect(src, f).not.toMatch(/\*\*/);
      expect(src, f).not.toMatch(/Date\.now/);
    }
  });
});

describe('realm2 plan: woven and sealed lands', () => {
  it('sealed and unwoven lands are reported so, their roads closed', () => {
    const m = plan.regions()[ri('M')];
    expect(m.role).toBe('sealed');
    expect(m.woven).toBe(false);
    expect(plan.node('threadbridge')!.open).toBe(false);
    for (const id of ['F', 'I', 'J', 'K', 'L'] as RegionId[]) {
      const r = plan.regions()[ri(id)];
      expect(r.woven, id).toBe(false);
      expect(r.order, id).toBeGreaterThan(0);
      for (const t of r.thresholds) expect(plan.node(t)!.open, `${id} ${t}`).toBe(false);
      for (const e of plan.routes().edges as RouteEdge[])
        if (plan.routes().nodes[e.ai].region === r.index || plan.routes().nodes[e.bi].region === r.index) expect(e.open).toBe(false);
    }
    expect(plan.node('scald_ladder')!.open).toBe(false);
    for (const id of ['brindle_bridge', 'old_span', 'ferrymans_bell', 'shore_road', 'strand_path', 'smokestair_s', 'cinder_notch_s']) expect(plan.node(id)!.open, id).toBe(true);
  });

  it('threshold works open the lands one at a time, in order', () => {
    const p = realm2Plan(SEED);
    const avail = () => p.works().filter((w) => w.available).map((w) => w.def.id).sort();
    expect(avail()).toEqual(['hollin_alembic', 'scald_ladder', 'weave_F']);
    p.build('weave_F');
    expect(p.isWoven('F')).toBe(true);
    expect(p.node('causeway')!.open).toBe(true);
    expect(p.node('salt_road')!.open).toBe(true);
    expect(avail()).toEqual(['hollin_alembic', 'scald_ladder', 'weave_I']);
    p.build('scald_ladder');
    expect(p.node('scald_ladder')!.open).toBe(true);
    expect(p.routeBetween('gullwick', 'saltcote')).not.toBeNull();
    p.build('weave_I');
    expect(p.node('heronford')!.open).toBe(true);
    expect(avail()).toContain('heronford_bridge');
    expect(p.regions()[ri('M')].woven).toBe(false);
  });
});
