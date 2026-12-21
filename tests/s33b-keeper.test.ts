// S3.3b with a keeper (the server's realm phases): the places' player halves run as each player, the realm halves read
// no player. docs/design/server-s3.md "Build plan S3.3b" §3. Pattern: tests/s33-keeper.test.ts; staging: withKeeper().
import { describe, expect, it } from 'vitest';
import type { Actor } from '../src/game/actor';
import type { Game } from '../src/game/game';
import { placeOmen, placesRuntime, rootgrubber, usePlace } from '../src/game/places';
import { as, bossNear, heard, standBy, withKeeper } from './s33b-kit';

/** Two players and a keeper: a by the hollow stump (the solo actor), b by the cairn. */
function stage() {
  const s = withKeeper();
  standBy(s.g, s.a, 'gw_cache');
  standBy(s.g, s.b, 'gw_cairn');
  return s;
}

/** Player `b` wakes Old Rootgrubber (under level: the first click only warns). */
function wake(g: Game, b: Actor) {
  const den = standBy(g, b, 'gw_den');
  expect(as(g, b, () => usePlace(g, den))).toBe('warn');
  expect(as(g, b, () => usePlace(g, den))).toBe('wake');
}

/** `ticks` x g.update(0.1), an adventurer's visit due every 60 ticks. */
function visiting(g: Game, ticks: number) {
  const rt = placesRuntime(g);
  for (let i = 0; i < ticks; i++) {
    if (i % 60 === 0) rt.nextVisitAt = rt.nextWildAt = 0;
    g.update(0.1);
  }
}

describe('S3.3b the keeper and the places', () => {
  it('a by gw_cache, b by gw_cairn, bossNear(g, "gw_cairn"): 300 g.update(0.1): gw_cache seen in g.s.places only, gw_cairn in b.mine.places only; both have a live omen at gw_cairn (as each); the keeper\'s own world stays {}', () => {
    const { g, a, b, k } = stage();
    bossNear(g, 'gw_cairn');
    for (let i = 0; i < 300; i++) g.update(0.1);
    expect(g.s.places?.seen).toContain('gw_cache');
    expect(g.s.places?.seen).not.toContain('gw_cairn');
    expect(b.mine.places?.seen).toContain('gw_cairn');
    expect(b.mine.places?.seen).not.toContain('gw_cache');
    const oa = as(g, a, () => placeOmen(g, 'gw_cairn'));
    const ob = as(g, b, () => placeOmen(g, 'gw_cairn'));
    expect(oa).toMatchObject({ site: 'gw_cairn', kind: 'boss', endAt: 0 });
    expect(ob).toMatchObject({ site: 'gw_cairn', kind: 'boss', endAt: 0 });
    expect(oa).not.toBe(ob);
    expect(k.mine).toEqual({});
  });

  it('no stray read comes from places.ts over 1800 g.update(0.1) (g.onStray collects new Error().stack; none matches /game[\\\\/]places\\.ts/), with b having woken Old Rootgrubber, bossNear(g, "gw_cairn"), and rt.nextVisitAt = rt.nextWildAt = 0 every 60 ticks; rt.visits + rt.wildVisits > 0 and g.strayP > 0 at the end', () => {
    const { g, b } = stage();
    wake(g, b);
    standBy(g, b, 'gw_cairn');
    bossNear(g, 'gw_cairn');
    const bad: string[] = [];
    g.onStray = () => {
      const st = new Error().stack ?? '';
      if (/game[\\/]places\.ts/.test(st)) bad.push(st);
    };
    // (whole stacks: a read deep under a places function would be cut off at the default 10 frames)
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    try {
      visiting(g, 1800);
    } finally {
      Error.stackTraceLimit = limit;
    }
    const rt = placesRuntime(g);
    expect(rt.wakes).toBe(1);
    expect(rt.visits + rt.wildVisits).toBeGreaterThan(0);
    // the hook did run (the keeper's realm phases do read the acting player elsewhere), and none came from places.ts
    expect(g.strayP).toBeGreaterThan(0);
    expect(bad[0] ?? '').toBe('');
    expect(bad).toEqual([]);
  });

  it('Old Rootgrubber killed in a realm phase by an adventurer (g.hitMonster with an agent id inside (g as any).inRealm(() => ..., 0)) tells his waker b, not the keeper: heard() has the line for b\'s ref only', () => {
    const { g, b, k } = withKeeper();
    wake(g, b);
    const boar = rootgrubber(g)!;
    const said = heard(g);
    (g as any).inRealm(() => g.hitMonster(boar, 1e6, g.s.agents[0].id), 0);
    expect(boar.dead).toBe(true);
    expect(rootgrubber(g)).toBeNull();
    const told = said.filter((l) => l.text.includes("fell to someone else's blade"));
    expect(told.map((l) => l.ref)).toEqual([b.ref]);
    expect(b.mine.places?.found).not.toContain('gw_den');
    expect(k.mine).toEqual({});
  });

  it('the same staging twice (withKeeper pins the clock and the rolls) gives the same JSON of [g.s.places, b.mine.places] after 600 updates', () => {
    const run = () => {
      const { g, b } = stage();
      wake(g, b);
      const cairn = standBy(g, b, 'gw_cairn');
      expect(as(g, b, () => usePlace(g, cairn))).toBe('stone');
      bossNear(g, 'gw_cairn');
      visiting(g, 600);
      return JSON.stringify([g.s.places, b.mine.places]);
    };
    const first = run();
    expect(run()).toBe(first);
    // (not two empty documents: a's finds, b's stone and omen are in it)
    const [solo, joined] = JSON.parse(first);
    expect(solo.seen).toContain('gw_cache');
    expect(solo.stones).toBeGreaterThan(0);
    expect(joined.found).toContain('gw_cairn');
    expect(joined.om?.map((o: { site: string }) => o.site)).toContain('gw_cairn');
  });
});
