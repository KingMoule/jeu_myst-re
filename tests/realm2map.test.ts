// Realm 2.0 R1.8 (docs/design/map2.md §6 "World map", §9): the big world's map. The explored mask (128 bytes, one bit
// per generation chunk) fills as the character walks, rides in the save and survives a save round trip and a new Game;
// the solo game never writes it. The map's words and base, headless: the plan's field, the lands' name anchors, their
// borders, the zoom stops, hub cards, the unwoven lands with their works, the Beacon Line's links and crossings.
import { describe, expect, it } from 'vitest';
import { REALM2_SEED } from '../src/data/realm2';
import { Game } from '../src/game/game';
import { EXPLORE_BYTES, EXPLORE_CN, decodeMask, encodeMask, exploredCount, exploredMask, isExplored, markExplored } from '../src/game/realm/explored';
import { harnessRealm, harnessState } from '../src/game/realm/harness';
import { realm2Plan } from '../src/game/realm/plan';
import { migrate, newGame, saveJson } from '../src/game/save';
import type { GameState } from '../src/game/state';
import {
  W_LAND,
  W_SEA,
  borderSegments,
  chainLinks,
  crossingText,
  detailAt,
  fieldNow,
  hubCard,
  lineFront,
  nearestStop,
  regionAnchors,
  roadMinutes,
  unwovenLands,
  zoomScales,
  type MapField,
  type MapPlan,
} from '../src/ui/realmmapdata';

const DT = 1 / 30;
const chunkOf = (x: number, y: number) => Math.floor(y / 64) * EXPLORE_CN + Math.floor(x / 64);

describe('the explored mask (R1.8)', () => {
  it('is 128 bytes of base64, one bit a chunk, and marks the chunks within reach only when new', () => {
    const s = newGame('Mapper', 3);
    expect(s.realm2).toBeUndefined();
    // the middle of a chunk, a short reach: only that one
    expect(markExplored(s, 64 * 5 + 32, 64 * 7 + 32, 16)).toBe(true);
    let bits = exploredMask(s);
    expect(exploredCount(bits)).toBe(1);
    expect(isExplored(bits, 7 * 32 + 5)).toBe(true);
    expect(markExplored(s, 64 * 5 + 32, 64 * 7 + 32, 16)).toBe(false);
    // a corner reaches four
    expect(markExplored(s, 64 * 10, 64 * 10, 20)).toBe(true);
    bits = exploredMask(s);
    expect(exploredCount(bits)).toBe(5);
    for (const id of [9 * 32 + 9, 9 * 32 + 10, 10 * 32 + 9, 10 * 32 + 10]) expect(isExplored(bits, id)).toBe(true);
    // the field: base64 of 128 bytes, decoding to the same bits
    expect(atob(s.realm2!.explored!).length).toBe(EXPLORE_BYTES);
    expect([...decodeMask(s.realm2!.explored)]).toEqual([...bits]);
    expect(encodeMask(bits)).toBe(s.realm2!.explored);
    // the realm's edges clamp; a damaged field is an empty memory
    expect(markExplored(s, 0, 0)).toBe(true);
    expect(markExplored(s, 2047.9, 2047.9)).toBe(true);
    expect(isExplored(exploredMask(s), 1023)).toBe(true);
    expect(exploredCount(decodeMask('%%% not base64'))).toBe(0);
    expect(exploredCount(decodeMask(undefined))).toBe(0);
    // something else writing the field (a load) is read again
    s.realm2 = { explored: encodeMask(new Uint8Array(EXPLORE_BYTES)) };
    expect(exploredCount(exploredMask(s))).toBe(0);
  });

  it('fills as the character walks the harness, persists through a save round trip and a new Game', () => {
    const s = harnessState('Mapper', 7);
    const g = new Game(s, 7, harnessRealm());
    g.wallClock = () => 1_800_000_000_000;
    for (let i = 0; i < 10; i++) g.update(DT);
    const start = chunkOf(g.p.x, g.p.y);
    expect(isExplored(exploredMask(g.s), start)).toBe(true);
    const n0 = exploredCount(exploredMask(g.s));
    expect(n0).toBeGreaterThanOrEqual(1);
    expect(n0).toBeLessThanOrEqual(9); // (a reach of 48 tiles touches at most 3 x 3 chunks)
    // a ride by the road to Hollin Cross (teleports along it, a few ticks at each stop)
    const road = (g.world as unknown as { big: { roadBetween(a: string, b: string): { legs: { points: readonly (readonly [number, number])[] }[] } } }).big.roadBetween('brindlehollow', 'hollin_cross');
    const pts = road.legs.flatMap((l) => l.points);
    for (let i = 0; i < pts.length; i += 24) {
      g.p.x = pts[i][0] + 0.5;
      g.p.y = pts[i][1] + 0.5;
      g.path = [];
      for (let k = 0; k < 3; k++) g.update(DT);
    }
    const bits = exploredMask(g.s);
    const n1 = exploredCount(bits);
    expect(n1).toBeGreaterThan(n0 + 2);
    for (let i = 0; i < pts.length; i += 24) expect(isExplored(bits, chunkOf(pts[i][0], pts[i][1]))).toBe(true);
    // far ground stays unexplored
    expect(isExplored(bits, chunkOf(1900, 1900))).toBe(false);
    // the save: the field rides in the JSON and comes back through migrate; a new Game on it keeps it
    const back = migrate(JSON.parse(saveJson(g.s))) as GameState;
    expect(back.realm2?.explored).toBe(g.s.realm2!.explored);
    const g2 = new Game(back, 7, harnessRealm());
    expect(exploredCount(exploredMask(g2.s))).toBe(n1);
  }, 60_000);

  it('is never written by the solo game', () => {
    const s = newGame('Solo', 5);
    const g = new Game(s, 5);
    for (let i = 0; i < 60; i++) g.update(DT);
    expect(g.s.realm2).toBeUndefined();
    expect(JSON.parse(saveJson(g.s)).realm2).toBeUndefined();
  });
});

describe('the world map, headless (R1.8)', () => {
  const plan = realm2Plan(REALM2_SEED);

  it('samples the plan into a field, with names deep in each land and clear of its hubs', () => {
    const f = fieldNow(plan, 64);
    expect(f.n).toBe(64);
    expect(f.step).toBe(32);
    let sea = 0;
    let land = 0;
    for (let k = 0; k < 64 * 64; k++) {
      if (f.water[k] === W_SEA) {
        sea++;
        expect(f.region[k]).toBe(-1);
      } else if (f.water[k] === W_LAND) {
        land++;
        expect(f.region[k]).toBeGreaterThanOrEqual(0);
      }
    }
    expect(sea).toBeGreaterThan(500);
    expect(land).toBeGreaterThan(1000);
    const regions = plan.regions();
    const anchors = regionAnchors(f, regions.length, plan.hubs());
    for (const r of regions) {
      const a = anchors[r.index];
      expect(a, r.id).not.toBeNull();
      expect(plan.regionAt(a!.x, a!.y), r.id).toBe(r.index);
      for (const h of plan.hubs()) if (h.region === r.index) expect(Math.hypot(h.x - a!.x, h.y - a!.y), `${r.id} ${h.id}`).toBeGreaterThan(40);
    }
  });

  it('draws borders between labels as smooth segments', () => {
    // a 4 x 4 field: two labels split by a diagonal
    const n = 4;
    const f: MapField = { n, step: 8, region: new Int8Array(n * n), district: new Int16Array(n * n), water: new Uint8Array(n * n), look: new Uint8Array(n * n), elev: new Float32Array(n * n) };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) f.region[j * n + i] = i + j < 4 ? 0 : 1;
    const segs = borderSegments(f, (k) => f.region[k]);
    expect(segs.length % 4).toBe(0);
    expect(segs.length / 4).toBe(5);
    // every segment runs at 45 degrees (no steps)
    for (let i = 0; i < segs.length; i += 4) expect(Math.abs(Math.abs(segs[i + 2] - segs[i]) - Math.abs(segs[i + 3] - segs[i + 1]))).toBeLessThan(1e-6);
    // the sea's edge is left to the coast's line when asked
    const coastOnly = borderSegments(f, (k) => (f.region[k] ? -1 : 0), true);
    expect(coastOnly.length).toBe(0);
  });

  it('builds the field a row at a time from any plan', () => {
    const stub: MapPlan = {
      regionAt: (x) => (x < 1024 ? 0 : 1),
      districtAt: () => 0,
      waterAt: (x, y) => (y < 128 ? 'sea' : ''),
      biomeAt: () => 'meadow',
      elevationAt: () => 0.2,
    };
    const f = fieldNow(stub, 16);
    expect(f.region[0]).toBe(-1);
    expect(f.region[16 * 8 + 2]).toBe(0);
    expect(f.region[16 * 8 + 12]).toBe(1);
  });

  it('has three zoom stops, the detail switching a little before each', () => {
    const s = zoomScales(600);
    expect(s[0]).toBeCloseTo(600 / 2048);
    expect(s[1]).toBeCloseTo(600 / 560);
    expect(s[2]).toBeCloseTo(600 / 170);
    expect(detailAt(s[0], s)).toBe(0);
    expect(detailAt(s[1], s)).toBe(1);
    expect(detailAt(s[2], s)).toBe(2);
    expect(detailAt(s[1] * 0.65, s)).toBe(1);
    expect(nearestStop(s[1] * 1.2, s)).toBe(1);
    expect(nearestStop(s[2] * 3, s)).toBe(2);
    expect(nearestStop(s[0] * 0.5, s)).toBe(0);
    expect(roadMinutes(4.4 * 60 * 3)).toBe(3);
    expect(roadMinutes(10)).toBe(1);
  });

  it('says what a hub card says: band and danger, the road, services, residents asking', () => {
    const h = plan.hub('hollin_cross')!;
    const c = hubCard(plan, h, 1, { tiles: 392, minutes: 2 }, false);
    expect(c.name).toBe('Hollin Cross');
    expect(c.kind).toBe('Village in Briarholt');
    expect(c.band).toBe('Lv 13-17');
    expect(c.danger).toBe(2);
    expect(hubCard(plan, h, 15, null, false).danger).toBe(1);
    expect(hubCard(plan, h, 30, null, false).danger).toBe(0);
    expect(c.services).toEqual(expect.arrayContaining(['Forge', 'Workbench', 'Factor', 'Contract board']));
    expect(c.needs.some((n) => n.includes('Corvash') && n.includes('Iron Ore'))).toBe(true);
    expect(c.road).toEqual({ tiles: 392, minutes: 2 });
    const cap = hubCard(plan, plan.hub('brindlehollow')!, 1, null, true);
    expect(cap.kind).toBe('Capital of Brindle Vale');
    expect(cap.here).toBe(true);
    expect(cap.road).toBeNull();
    expect(cap.services).toEqual(expect.arrayContaining(['Market', 'Vault', 'Guild hall', "Mason's yard"]));
    // an escort need names where
    const stock = hubCard(plan, plan.hub('sallowmere_stockade')!, 1, null, false);
    expect(stock.needs.some((n) => n.includes('escort') && n.includes('Mirefen'))).toBe(true);
  });

  it('lists the unwoven lands in their order, with their works and progress', () => {
    const lands = unwovenLands(plan, (id) => (id === 'weave_F' ? 0.37 : id === 'weave_I' ? 2 : 0));
    expect(lands.map((l) => l.id)).toEqual(['F', 'I', 'K', 'J', 'L', 'M']);
    const f = lands[0];
    expect(f.turn).toBe('Next to open');
    expect(f.work?.name).toBe('Raise the Causeway');
    expect(f.work?.progress).toBeCloseTo(0.37);
    expect(f.work?.available).toBe(true);
    expect(f.work?.goods).toContain('400 Slate Block');
    expect(lands[1].turn).toBe('Opens 2nd');
    expect(lands[1].work?.progress).toBe(1);
    const m = lands.find((l) => l.id === 'M')!;
    expect(m.sealed).toBe(true);
    expect(m.turn).toBe('Sealed');
    expect(unwovenLands(plan)[0].work?.progress).toBe(0);
  });

  it('draws the Beacon Line as its chain: linked links, a lit site cut off, cold gaps, and its front', () => {
    const p = realm2Plan(REALM2_SEED);
    try {
      let links = chainLinks(p.line());
      expect(links.length).toBe(p.line().filter((b) => b.after).length);
      expect(links.every((l) => l.state === 'cold')).toBe(true);
      expect(lineFront(p.line())).toEqual([]);
      for (const b of ['old_beacon', 'notch_beacon', 'miners_cut']) p.setLit(b, true);
      p.setLit('east_watch', true);
      links = chainLinks(p.line());
      const st = (to: string) => links.find((l) => l.to.id === to)!.state;
      expect(st('notch_beacon')).toBe('linked');
      expect(st('miners_cut')).toBe('linked');
      expect(st('west_spur')).toBe('cold');
      expect(st('tally_stone')).toBe('cold');
      expect(st('east_watch')).toBe('lit');
      expect(lineFront(p.line()).map((b) => b.id)).toEqual(['miners_cut']);
    } finally {
      for (const b of ['old_beacon', 'notch_beacon', 'miners_cut', 'east_watch']) p.setLit(b, false);
    }
  });

  it('names crossings, their guards, and what opens a closed one', () => {
    const fell = crossingText('fellstair', false, 1);
    expect(fell.name).toBe('The Fellstair');
    expect(fell.lines.join(' ')).toContain('dangerous shortcut');
    expect(fell.lines.join(' ')).toContain('Lv 24+');
    expect(fell.lines.join(' ')).toContain('Closed until the works are done: Recut the Fellstair');
    expect(fell.danger).toBe(2);
    const bridge = crossingText('brindle_bridge', true, 1);
    expect(bridge.lines).toEqual(['A bridge']);
    expect(bridge.danger).toBeNull();
    expect(crossingText('scald_ladder', false, 50).lines.join(' ')).toContain('Closed until the works are done: The Scald Ladder');
  });
});
