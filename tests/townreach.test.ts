// Where a tally is hunted and where a parcel goes (docs/design/town/people.md §8, slice B2), on the realm's real plan.
import { beforeAll, describe, expect, it } from 'vitest';
import { buildHarnessWorld, harnessRealm, type RealmGameWorld } from '../src/game/realm/harness';
import { huntsFrom, postsFrom, type Lair } from '../src/game/realm/townreach';
import { bagFee, parcelFee, tallyGold, tallyLevel, type HuntRow } from '../src/game/townkit';

const world = buildHarnessWorld(harnessRealm()) as RealmGameWorld;
const { big } = world;
const { plan } = big;
const town = world.towns![0];
let hunts: Record<string, HuntRow[]>;

beforeAll(() => {
  const regions = plan.regions();
  const districts = plan.districts();
  const from = plan.node(town.plan.hub)!;
  const ends: [number, number, number][] = [];
  for (const n of plan.routes().nodes) {
    const way = !n.open ? null : n.index === from.index ? { legs: [] } : big.roads.route(from.index, n.index);
    let len = 0;
    for (const { points } of way?.legs ?? []) for (let i = 1; i < points.length; i++) len += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    if (way) ends.push([n.x, n.y, len]);
  }
  const lairs: Lair[] = [];
  for (let y = 0; y < 4096; y += 64)
    for (let x = 0; x < 4096; x += 64)
      for (const s of big.spawnersIn(x, y, x + 64, y + 64)) {
        const d = districts[plan.districtAt(s.x, s.y)];
        if (s.kind !== 'elite' && d && !d.pocket && regions[s.region].woven) lairs.push({ id: s.def.id, level: s.level, x: s.x, y: s.y, d: d.index });
      }
  hunts = huntsFrom(lairs, (x, y) => Math.min(...ends.map(([a, b, len]) => len + Math.hypot(a - x, b - y))), (d) => plan.regionName(districts[d].region));
}, 60_000);

const kindsAt = (lv: number) => Object.keys(hunts).filter((id) => hunts[id].some((r) => r[3] <= lv && lv <= r[4]));

describe('the hunts', () => {
  it('every level from 1 to 57 has a kind to hunt, the beasts of the open lands and no named one', () => {
    for (let lv = 1; lv <= 57; lv++) expect(kindsAt(lv).length, `level ${lv}`).toBeGreaterThan(0);
    expect(Object.keys(hunts).length).toBe(26);
    expect(kindsAt(50)).toEqual(['cairnback', 'golem', 'imp', 'sootshell']);
    expect(hunts.wat_coppersmile).toBeUndefined();
  });
  it('a row is kept only where it is the nearest for some level; the whole weighs under 4 kB', () => {
    for (const rows of Object.values(hunts)) for (const r of rows) expect(Array.from({ length: 99 }, (_, i) => i + 1).some((lv) => rows.find((x) => x[3] <= lv && lv <= x[4]) === r)).toBe(true);
    expect(JSON.stringify(hunts).length).toBeLessThan(4000);
    expect(hunts.bandit[0]).toEqual(['Briarholt', 987, 1077, 21, 27, 465]);
  });
  it('the pay: 80 g at level 20, 200 at 50, and no more than 216 however strong one is', () => {
    // (the level that three kinds serve: 53 until the cairnbacks of the kilns, a third kind to 54)
    expect([1, 20, 50, 53, 54, 90].map((combat) => tallyGold(tallyLevel(hunts, combat)))).toEqual([4, 80, 200, 212, 216, 216]);
    expect(tallyLevel(undefined, 20)).toBe(0);
  });
});

describe('the posts', () => {
  it('the seven open hubs, by road, with the level of the hardest land on the way', () => {
    expect(postsFrom(big, town).map(([id, , , , road, lv]) => [id, road, lv, parcelFee(road), bagFee(road)])).toEqual([
      ['hollin_cross', 388, 13, 41, 20], ['sallowmere', 676, 8, 64, 32], ['sallowmere_stockade', 890, 15, 81, 40], ['scorchwell', 912, 30, 83, 41],
      ['lampwrights_landing', 1224, 16, 108, 54], ['beaconhold', 1678, 24, 144, 72], ['gullwick', 1776, 24, 152, 76],
    ]);
  });
});
