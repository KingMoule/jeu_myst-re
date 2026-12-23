// The bar of docs/design/realm-parties.md §2.1 ("a running tally names somebody 80% of the time at 130 online, 60% at 90"), on
// real people. Here one seed, to catch a day nobody has a reason to come; the whole of it, with its numbers, by hand:
// DIAG=1 npx vitest run tests/band-bar.test.ts (800 people, the realm of v0.225.0, too)
import { afterEach, beforeEach, expect, it } from 'vitest';
import { SEEDS, open, shut, town } from './band-stage';

beforeEach(open);
afterEach(shut);
const ALL = !!process.env.DIAG;

/** Of a minute's looks at the card, one in five seconds, those that named somebody for the tally, by the player's level. */
function looks(seed: number, n: number, levels: readonly number[]) {
  const s = town(seed, levels[0], { n });
  const { g } = s;
  const why: Record<string, number> = {};
  const near = levels.map((lv) => {
    // (away from the card until the names of the last level are no longer good)
    [g.p.x, g.p.y] = [s.stand[0], s.stand[1] + 14];
    s.run(40, undefined, 0.2);
    s.level(lv);
    delete g.p.town;
    [g.p.x, g.p.y] = s.stand;
    if (s.op('tallyTake') !== 'ok') return NaN;
    let hits = 0;
    s.run(1);
    for (let i = 0; i < 12; i++) {
      s.run(5, undefined, 0.2);
      const o = s.told().offers.filter((x) => x.key === 'tally');
      if (o.length) hits++;
      for (const x of o) why[x.why] = (why[x.why] ?? 0) + 1;
    }
    return hits / 12;
  });
  return { online: g.sim.online().length, near, why, errors: s.errors };
}

for (const [name, n, bar] of [['130', 320, 0.8], ['90', 215, 0.6], ['320', 800, 0.8]] as const)
  it.runIf(ALL || n === 320)(`about ${name} online: a running tally names somebody ${bar * 100}% of the time`, () => {
    const seen = (ALL ? SEEDS : SEEDS.slice(0, 1)).map((seed) => looks(seed, n, ALL ? [5, 20, 40] : [20]));
    const all = seen.flatMap((x) => x.near);
    const mean = all.reduce((n, x) => n + x, 0) / all.length;
    if (ALL) console.log(name, mean.toFixed(2), JSON.stringify(seen.map((x) => [x.online, x.near.map((n) => +n.toFixed(2)), x.why])));
    expect(seen.flatMap((x) => x.errors)).toEqual([]);
    expect(mean).toBeGreaterThanOrEqual(bar);
  }, 300_000);
