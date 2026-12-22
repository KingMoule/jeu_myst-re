// Realm 2.0 R1.1c (docs/design/map2.md §2, §4.1, §5 L2, §8): the plan API wired onto the geography and the lands.
// The "done" column: woven hubs reachable on open edges, every woven start touches T2 two ways, all hubs reachable once
// all is woven, bands rise along routes (shortcuts and pockets apart), hubs and crossings stay in their lands, roads
// leave their land only at a crossing and wet their feet only at a crossing or a ford, no road runs ruler-straight or
// climbs over the cap, roads keep to low and gentle ground, every beacon site chains back to a root, sealed lands stay
// sealed, works open in order; lookups agree with lands.ts; a golden hash, a cached build budget, exact maths.
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { REALM2_BEACONS, REALM2_CROSSINGS, REALM2_HUBS, REALM2_POCKETS, REALM2_REGIONS, REALM2_SEED, REALM2_SKETCH, REALM2_WORKS, type RegionId } from '../src/data/realm2';
import { sketchRegion } from '../src/game/realm/lands';
import { FORD_W, RealmCore, RealmPlan, SLOPE_CAP, realm2Core, realm2Plan, warmRealm2, type RouteEdge, type RouteNode } from '../src/game/realm/plan';
import { densify, longestStraightRun } from './realm2shape';

const SEED = REALM2_SEED;
const plan = realm2Plan(SEED);
const ALL: RegionId[] = REALM2_REGIONS.map((r) => r.id);
const allWoven = () => new RealmPlan({ seed: SEED, mapW: 2048, mapH: 2048, chunk: 64, genVersion: 1 }, { woven: ALL });
const ri = (id: RegionId) => plan.regions().find((r) => r.id === id)!.index;
const tierOf = (r: number) => plan.regions()[r].band[0];
/** Tiles round a crossing where a road may stand in any land it joins (its zone: 3 nodes of 8 tiles, plus a node of rounding). */
const REACH = 32;
const { nodes, edges } = plan.routes();
const ends = (e: RouteEdge): RouteNode[] => [nodes[e.ai], nodes[e.bi]];
const nearCrossing = (e: RouteEdge, x: number, y: number, land?: number) =>
  ends(e).some((n) => n.kind === 'crossing' && Math.abs(n.x - x) <= REACH && Math.abs(n.y - y) <= REACH && (land === undefined || n.joins.includes(land)));
/** The land a road edge keeps to: the land of its end that is not a crossing. */
const homeOf = (e: RouteEdge) => ends(e).find((n) => n.kind !== 'crossing')!.region;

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
  for (const e of p.routes().edges) {
    add(Math.round(e.len * 16));
    add(Math.round(e.cost * 16));
    for (const [x, y] of e.points) add(x), add(y);
  }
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
    for (const b of REALM2_BEACONS) expect(all.routeBetween('sallowmere', b.id), b.id).not.toBeNull();
  });

  it('each woven start touches a T2 land two ways', () => {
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
    const { nodes: an, edges: ae } = all.routes();
    // inside a land, every district road joins a district to one before it in road order: the band never falls
    for (const e of ae) {
      const [a, b] = [an[e.ai], an[e.bi]];
      if (a.kind !== 'district' || b.kind !== 'district') continue;
      const [lo, hi] = [all.districts().find((d) => d.id === a.id)!, all.districts().find((d) => d.id === b.id)!];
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
      const outside = ae
        .filter((e) => e.crossing === def.entry && an[e.ai].kind !== 'hub' && an[e.bi].kind !== 'hub')
        .map((e) => (an[e.ai].kind === 'crossing' ? an[e.bi] : an[e.ai]))
        .filter((n) => n.region !== r.index && n.band);
      expect(outside.length, def.entry).toBeGreaterThan(0);
      for (const n of outside) expect(n.band![0], `${n.id} -> ${first.id}`).toBeLessThanOrEqual(first.band[0]);
    }
  });

  it('pockets break the band rule as intended', () => {
    for (const p of REALM2_POCKETS) {
      const d = plan.districts().find((x) => x.id === p.id)!;
      const site = plan.lands.pockets().find((x) => x.id === p.id)!;
      expect(d.pocket).toBe(true);
      expect(plan.districtAt(site.x, site.y)).toBe(d.index);
      expect(plan.districtAt(d.centre[0], d.centre[1]), `${p.id} route node in its disc`).toBe(d.index);
      expect(plan.waterAt(d.centre[0], d.centre[1]), `${p.id} route node dry`).toBe('');
      expect(plan.bandAt(site.x, site.y)).toEqual(p.band);
      expect(plan.districtAt(site.x + p.radius + 4, site.y)).not.toBe(d.index);
      // the district under it: the pocket's band lies wholly above (a dangerous cave) or below (a calm hollow)
      const host = plan.districts()[plan.core.regularDistrictAt(site.x, site.y)];
      expect(host.region, p.id).toBe(d.region);
      expect(p.band[0] > host.band[1] || p.band[1] < host.band[0], `${p.id} ${p.band} in ${host.id} ${host.band}`).toBe(true);
    }
    expect(plan.districts().find((d) => d.id === 'stillwater_hollow')!.band[1]).toBeLessThan(plan.regions()[ri('K')].band[0]);
  });

  it('routeBetween, pointAlong and travelTime agree; travel costs come from length and climb', () => {
    const legs = plan.routeBetween('brindlehollow', 'hollin_cross')!;
    expect(legs[0].from).toBe('brindlehollow');
    expect(legs[legs.length - 1].to).toBe('hollin_cross');
    for (let i = 1; i < legs.length; i++) expect(legs[i].from).toBe(legs[i - 1].to);
    expect(legs.some((l) => l.edge.crossing === 'brindle_bridge' || l.edge.crossing === 'old_span')).toBe(true);
    const cost = legs.reduce((s, l) => s + l.cost, 0);
    const len = legs.reduce((s, l) => s + l.len, 0);
    expect(plan.travelTime('brindlehollow', 'hollin_cross')).toBeCloseTo(cost / 4.4, 6);
    expect(cost).toBeGreaterThan(len);
    // map2 §2.1 asks about 2.5 min on foot; lands.ts stands the two hubs nearer the Brindle Bridge (1.7 min straight)
    expect(cost / 4.4 / 60).toBeGreaterThan(1.25);
    expect(cost / 4.4 / 60).toBeLessThan(4);
    for (const l of legs) {
      const a = plan.node(l.from)!;
      const b = plan.node(l.to)!;
      expect(plan.pointAlong(l, 0)).toEqual([a.x, a.y]);
      expect(plan.pointAlong(l, l.len)).toEqual([b.x, b.y]);
      expect(plan.pointAlong(l, -5)).toEqual([a.x, a.y]);
      const [mx, my] = plan.pointAlong(l, l.len / 2);
      expect(Number.isFinite(mx) && Number.isFinite(my)).toBe(true);
    }
    // a climb costs: every edge's cost is its length plus what it climbs, fords and boards
    for (const e of edges) expect(e.cost, `${e.a}-${e.b}`).toBeGreaterThanOrEqual(e.len);
    expect(edges.some((e) => e.cost > e.len * 1.2)).toBe(true);
    expect(plan.travelTime('brindlehollow', 'harpstead')).toBe(Infinity);
    expect(plan.routeBetween('brindlehollow', 'harpstead', true)).not.toBeNull();
  });
});

describe('realm2 plan: roads', () => {
  it('roads leave their land only at a crossing (barriers and land borders alike)', () => {
    let samples = 0;
    for (const e of edges) {
      const home = homeOf(e);
      const pts = densify(e.points, 2);
      for (let i = 0; i < pts.length; i += 2) {
        const [x, y] = [Math.round(pts[i]), Math.round(pts[i + 1])];
        const r = plan.regionAt(x, y);
        samples++;
        if (r === home) continue;
        expect(nearCrossing(e, x, y, r < 0 ? undefined : r), `${e.a}-${e.b} in ${r < 0 ? 'the sea' : plan.regions()[r].id} at ${x},${y}`).toBe(true);
        if (r >= 0 && plan.barrierBetween(home, r)) expect(e.crossing, `${e.a}-${e.b} over a barrier at ${x},${y}`).toBeTruthy();
      }
    }
    expect(samples).toBeGreaterThan(15000);
    // the rules were bent for no road beyond a steeper slope, and only for a few
    for (const e of edges) expect(e.relax, `${e.a}-${e.b}`).toBeLessThanOrEqual(3);
    expect(edges.filter((e) => e.relax > 0).length).toBeLessThanOrEqual(2);
  });

  it('roads meet water only at a crossing or a ford, and ford only narrow rivers', () => {
    let fords = 0;
    for (const e of edges) {
      for (const f of e.fords) expect(f.width, `${e.a}-${e.b} ford at ${f.x},${f.y}`).toBeLessThanOrEqual(FORD_W);
      fords += e.fords.length;
      const pts = densify(e.points, 1);
      for (let i = 0; i < pts.length; i += 2) {
        const [x, y] = [Math.round(pts[i]), Math.round(pts[i + 1])];
        if (nearCrossing(e, x, y)) continue;
        expect(plan.lakeAt(x, y), `${e.a}-${e.b} in a lake at ${x},${y}`).toBe(-1);
        if (plan.riverAt(x, y) >= 0) expect(e.fords.some((f) => Math.abs(f.x - x) <= 12 && Math.abs(f.y - y) <= 12), `${e.a}-${e.b} wades at ${x},${y}`).toBe(true);
      }
    }
    expect(fords).toBeGreaterThan(10);
  });

  it('no road runs ruler-straight: never 80 tiles within a tile of one line', () => {
    let worst = 0;
    for (const e of edges) {
      const run = longestStraightRun(densify(e.points, 1), 1, 3);
      expect(run.len, `${e.a}-${e.b} from ${run.x0.toFixed(0)},${run.y0.toFixed(0)} to ${run.x1.toFixed(0)},${run.y1.toFixed(0)}`).toBeLessThan(80);
      worst = Math.max(worst, run.len);
    }
    expect(worst).toBeGreaterThan(30);
    // and they wind: longer roads run 1.05-2.5 times the straight way between their ends
    const wind = edges
      .filter((e) => {
        const [a, b] = [e.points[0], e.points[e.points.length - 1]];
        return (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) > 200 * 200;
      })
      .map((e) => {
        const [a, b] = [e.points[0], e.points[e.points.length - 1]];
        return e.len / Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));
      })
      .sort((a, b) => a - b);
    expect(wind.length).toBeGreaterThan(20);
    expect(wind[0]).toBeGreaterThan(1.05);
    expect(wind[wind.length >> 1]).toBeGreaterThan(1.15);
    expect(wind[wind.length - 1]).toBeLessThan(2.5);
  });

  it('roads never climb over the slope cap and keep to low, gentle ground', () => {
    const core = plan.core;
    let grade = 0;
    let n = 0;
    let rel = 0;
    for (const e of edges) {
      const pts = densify(e.points, 8);
      for (let i = 2; i < pts.length; i += 2) {
        const d = Math.sqrt((pts[i] - pts[i - 2]) * (pts[i] - pts[i - 2]) + (pts[i + 1] - pts[i - 1]) * (pts[i + 1] - pts[i - 1]));
        if (d < 4) continue;
        const s = Math.abs(core.bilEl(pts[i], pts[i + 1]) - core.bilEl(pts[i - 2], pts[i - 1])) / d;
        expect(s, `${e.a}-${e.b} at ${pts[i].toFixed(0)},${pts[i + 1].toFixed(0)}`).toBeLessThanOrEqual(SLOPE_CAP);
        grade += s;
        rel += core.relativeHeight(pts[i], pts[i + 1]);
        n++;
      }
    }
    // against the land: the ground's own slope and height above its surroundings, sampled every 16 tiles
    let slope = 0;
    let lrel = 0;
    let m = 0;
    for (let y = 4; y < 2048; y += 16)
      for (let x = 4; x < 2048; x += 16) {
        if (plan.regionAt(x, y) < 0) continue;
        slope += plan.slopeAt(x, y);
        lrel += core.relativeHeight(x, y);
        m++;
      }
    expect(grade / n, 'roads climb gently').toBeLessThan((0.5 * slope) / m);
    expect(rel / n, 'roads keep to valleys and saddles').toBeLessThan((0.7 * lrel) / m);
  });
});

describe('realm2 plan: lands, hubs and crossings', () => {
  it('hubs and crossings stand in their lands', () => {
    for (const h of plan.hubs()) {
      let own = 0;
      let all = 0;
      for (let dy = -h.safe; dy < h.safe; dy += 4)
        for (let dx = -h.safe; dx < h.safe; dx += 4) {
          const r = plan.regionAt(h.x + dx, h.y + dy);
          all++;
          if (r === h.region) own++;
          else expect(r, `${h.id} stamp reaches into ${r >= 0 ? plan.regions()[r].id : ''} at ${h.x + dx},${h.y + dy}`).toBe(-1);
        }
      expect(own / all, h.id).toBeGreaterThan(0.8);
      expect(plan.regionAt(h.x, h.y), h.id).toBe(h.region);
      expect(plan.safeAt(h.x, h.y)).toBe(h.woven);
      expect(plan.nearestHub(h.x + 3, h.y - 2, true)!.id).toBe(h.id);
    }
    // every crossing has each land it joins within reach, and those are lands the sketch has it join
    for (const c of REALM2_CROSSINGS) {
      const n = plan.node(c.id)!;
      expect(n.joins.length, c.id).toBeGreaterThanOrEqual(2);
      const near = new Set<number>();
      for (let dy = -40; dy <= 40; dy += 4) for (let dx = -40; dx <= 40; dx += 4) near.add(plan.regionAt(n.x + dx, n.y + dy));
      for (const r of n.joins) {
        expect(near.has(r), `${c.id} ${plan.regions()[r].id}`).toBe(true);
        expect(plan.lands.crossings().find((x) => x.id === c.id)!.joins, c.id).toContain(plan.regions()[r].id);
      }
    }
    // once a crossing's road to a district leaves the crossing's reach, it stands in that district's land
    let checked = 0;
    for (const e of edges) {
      const [a, b] = ends(e);
      const cross = a.kind === 'crossing' ? a : b.kind === 'crossing' ? b : null;
      const other = cross === a ? b : a;
      if (!cross || other.kind !== 'district') continue;
      const pts = densify(e.points, 1);
      for (let i = 0; i < pts.length; i += 2) {
        const [x, y] = [Math.round(pts[i]), Math.round(pts[i + 1])];
        if (Math.abs(x - cross.x) <= REACH && Math.abs(y - cross.y) <= REACH) continue;
        expect(plan.regionAt(x, y), `${cross.id} -> ${other.id} at ${x},${y}`).toBe(other.region);
        checked++;
        break;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('every beacon site stands in its land and chains back to a root (the Old Beacon; Beaconhold once the Unwatched is woven)', () => {
    for (const b of REALM2_BEACONS) {
      const n = plan.node(b.id)!;
      expect(n.region, b.id).toBe(sketchRegion(b.at[0], b.at[1]));
      expect(plan.regionAt(n.x, n.y), b.id).toBe(n.region);
      expect(plan.waterAt(n.x, n.y), b.id).toBe('');
    }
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

  it('generation chunks: sea, land and barrier cells, and their main land', () => {
    expect(plan.chunkOf(0, 0)).toBe(0);
    expect(plan.chunkOf(2047, 2047)).toBe(1023);
    expect(plan.cellAt(5, 5).kind).toBe('sea');
    const bh = plan.hub('brindlehollow')!;
    expect(plan.cellAt(bh.x, bh.y).region).toBe(bh.region);
    expect(plan.cellAt(bh.x, bh.y).ch).toBe('A');
    let barrier = 0;
    let land = 0;
    for (let c = 0; c < 1024; c++) {
      const cell = plan.cellAt((c % 32) * 64, (c >> 5) * 64);
      if (cell.kind === 'barrier') barrier++, expect(cell.barrier, String(c)).not.toBe('');
      if (cell.kind === 'land') land++;
    }
    expect(barrier).toBeGreaterThan(40);
    expect(land).toBeGreaterThan(200);
    expect(plan.barrierBetween(ri('A'), ri('E'))).toBe(true);
    expect(plan.barrierBetween(ri('A'), ri('B'))).toBe(false);
    expect(plan.borderFeature(ri('H'), ri('K'))).toBe('crest');
  });
});

describe('realm2 plan: lookups', () => {
  it('lookups are deterministic and order-free (golden hash); a fresh build lays the same roads', () => {
    const a = fingerprint(plan);
    expect(fingerprint(realm2Plan(SEED))).toBe(a);
    // (re-pinned for the road join: Brindlehollow's eight roads go through its gates; tests/townroads.test.ts says what else moved: nothing;
    // and once more for the wall's last line: against v0.214.4, 8 of 149 roads, no point further than 55 tiles from the hub)
    expect(a).toBe('a4728669');
    // the same tiles asked backwards give the same answers
    const fresh = realm2Plan(SEED);
    for (let y = 2040; y >= 0; y -= 37)
      for (let x = 2040; x >= 0; x -= 41) {
        expect(fresh.districtAt(x, y)).toBe(plan.districtAt(x, y));
        expect(fresh.regionAt(x, y)).toBe(plan.regionAt(x, y));
      }
    // a second core over the same lands (no cache) lays every road the same
    const again = new RealmCore(SEED, 1);
    expect(again.edges.length).toBe(edges.length);
    again.edges.forEach((e, i) => expect(e.points, `${e.a}-${e.b}`).toEqual(edges[i].points));
    expect(() => realm2Core(SEED, 2)).toThrow();
  });

  it('district lookups agree with lands.ts tile by tile (the uniform-square shortcut changes nothing)', () => {
    let n = 0;
    for (let y = 3; y < 2048; y += 13)
      for (let x = 5; x < 2048; x += 11) {
        expect(plan.core.regularDistrictAt(x, y), `${x},${y}`).toBe(plan.lands.districtAt(x, y));
        n++;
      }
    expect(n).toBeGreaterThan(25000);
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

  it('one build per seed: a cached plan costs a copy, and lookups stay within budget', () => {
    // the cold build (geography, lands, roads) is measured by scripts/realm2map.ts; here only the cache and lookups
    const warm = warmRealm2(SEED);
    expect(warm.cached).toBe(true);
    const t0 = performance.now();
    const p = realm2Plan(SEED);
    expect(performance.now() - t0).toBeLessThan(25);
    expect(p.timings.cached).toBe(true);
    expect(p.core).toBe(plan.core);
    // its own state: weaving one plan leaves the other alone
    p.weave('F');
    expect(p.isWoven('F')).toBe(true);
    expect(plan.isWoven('F')).toBe(false);
    expect(plan.node('causeway')!.open).toBe(false);
    // lookups (CI margin x3 on the ~14 ms a chunk measured locally: lands.ts asks the ground near borders and rivers)
    const t = performance.now();
    let s = 0;
    for (let k = 0; k < 24; k++) {
      const ox = 64 * (3 + k);
      const oy = 64 * (4 + ((k * 7) % 24));
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) s += p.regionAt(ox + x, oy + y) + p.districtAt(ox + x, oy + y) + p.bandAt(ox + x, oy + y)[0];
    }
    expect(s).toBeGreaterThan(0);
    expect((performance.now() - t) / 24).toBeLessThan(45);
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
      for (const e of edges) if (nodes[e.ai].region === r.index || nodes[e.bi].region === r.index) expect(e.open).toBe(false);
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
