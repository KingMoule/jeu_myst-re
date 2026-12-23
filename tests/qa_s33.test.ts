// QA S3.3a (PlayerWorld part 1): attacks beyond the swarm's tests. docs/design/server-s3.md "Build plan S3.3" §5.
// Three players and every search order, the realm's caravan road when the finder leaves, leaks after removeActor,
// eachPlayer's restore on a throw, a joiner's saved world, determinism with two actors, a keeper over 10 min.
import { createHash } from 'crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, saveJson } from '../src/game/save';
import { charOf, someMine, type Actor, type PlayerWorld } from '../src/game/actor';
import { MOON_BOON, isFullMoonNight, moonIndex, moonTick, realmDay, ruinKey, ruinSearched, searchRuin } from '../src/game/ruins';
import { agentSearchRuin, ruinWalkRuntime } from '../src/game/ruinwalks';
import { ensureOutpost, outpostFound, outpostTick, respawnPoint } from '../src/game/outpost';
import { caravanRuntime, scorchRoute, slotZone, startCaravan, toScorch } from '../src/game/caravans';
import { GOALS } from '../src/game/goals';
import { OUTPOST_ID, SCORCH_ID } from '../src/data/outpost';
import { DAY_CYCLE_MS } from '../src/render/daylight';

const SEED = 3307;
const FIXED = 1797000000000;
const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
const join = (g: Game, name: string, w?: PlayerWorld): Actor => {
  const ch = newGame(name, SEED).player;
  ch.x = g.p.x;
  ch.y = g.p.y;
  return g.addActor(name.toLowerCase(), `p:${name}`, ch, w);
};
const put = (g: Game, a: Actor, x: number, y: number) => {
  const c = charOf(g, a);
  c.x = x;
  c.y = y;
};
const as = <T,>(g: Game, a: Actor, fn: () => T): T => g.withActor(a, fn);
const boons = (g: Game, a: Actor) => (charOf(g, a).tonics ?? []).filter((t) => t.id === MOON_BOON).length;
function moonNight(): number {
  let day = FIXED - (FIXED % DAY_CYCLE_MS);
  while (!isFullMoonNight(day + 0.8 * DAY_CYCLE_MS)) day += DAY_CYCLE_MS;
  return day + 0.8 * DAY_CYCLE_MS;
}
const scorchGame = () => {
  let g = fresh();
  for (let s = SEED + 1; !scorchRoute(g.world) && s < SEED + 20; s++) g = fresh(s);
  expect(scorchRoute(g.world)).toBeTruthy();
  return g;
};

describe('QA S3.3a ruins with three players', () => {
  const orders = [[0, 1, 2], [2, 1, 0], [1, 0, 2], [1, 2, 0]];
  for (const order of orders)
    for (const picked of [false, true])
      it(`order ${order.join('')}, adventurer pick first: ${picked}`, () => {
        const g = fresh();
        const ps = [g.actor, join(g, 'Bryn'), join(g, 'Cara')];
        if (picked) expect(agentSearchRuin(g, g.s.agents[0], 0)).not.toBe('none');
        for (const p of ps) put(g, p, g.world.ruins[0].x + 0.5, g.world.ruins[0].y + 0.5);
        const res: string[] = [];
        for (const i of order) res[i] = as(g, ps[i], () => searchRuin(g, 0));
        // the first (solo) actor shares the realm's day with the adventurers; joiners never
        expect(res[0]).toBe(picked ? 'done' : res[1]);
        expect(['found', 'relic']).toContain(res[1]);
        expect(res[2]).toBe(res[1]); // the same pure roll for every searcher
        for (const p of ps) expect(as(g, p, () => searchRuin(g, 0))).toBe('done');
        for (const p of ps) expect(as(g, p, () => ruinSearched(g, 0))).toBe(true);
        expect(g.s.ruins!.n).toBe(picked ? 0 : 1);
        expect(ps[1].mine.ruins!.n).toBe(1);
        expect(ps[2].mine.ruins!.n).toBe(1);
        // joiners' worlds carry no realm field
        expect(ps[1].mine.ruins!.by).toBeUndefined();
        // next realm day: open again for each
        g.s.time += 86400;
        for (const p of ps) expect(as(g, p, () => ruinSearched(g, 0))).toBe(false);
      });
});

describe('QA S3.3a the moon with three players', () => {
  it('one moonrise line, a boon each in a ring, never twice; c below the Stair gets none until they are back', () => {
    const g = fresh();
    const [a, b, c] = [g.actor, join(g, 'Bryn'), join(g, 'Cara')];
    const ms = moonNight();
    g.wallClock = () => ms;
    let lines = 0;
    g.on('chat', (m: { text: string }) => void (m.text.includes('moon rises full') && lines++));
    const ring = g.world.rings[0];
    for (const p of [a, b, c]) put(g, p, ring.x + 0.5, ring.y + 0.5);
    c.rt.delve = {} as never;
    expect(moonTick(g, ms, true)).toBe(true);
    expect(moonTick(g, ms, true)).toBe(false);
    expect([boons(g, a), boons(g, b), boons(g, c)]).toEqual([1, 1, 0]);
    expect(c.mine.ruins).toBeUndefined();
    c.rt.delve = null;
    expect(moonTick(g, ms, true)).toBe(true);
    expect(boons(g, c)).toBe(1);
    expect(c.mine.ruins!.moon).toBe(moonIndex(ms));
    expect(lines).toBe(1);
    // everyone below: nothing at all, not even a line for a new moon
    for (const p of [a, b, c]) p.rt.delve = {} as never;
    let next = ms + DAY_CYCLE_MS;
    while (!isFullMoonNight(next) || moonIndex(next) === moonIndex(ms)) next += DAY_CYCLE_MS;
    expect(moonTick(g, next, true)).toBe(false);
    expect(lines).toBe(1);
    for (const p of [a, b, c]) p.rt.delve = null;
  });
});

describe('QA S3.3a outposts: found by a joiner only, then the joiner leaves', () => {
  it('caravans take the Scorchwell road once b found it, and still when b has left (S3.6c); a wagon already bound keeps its road', () => {
    const g = scorchGame();
    const a = g.actor;
    const b = join(g, 'Bryn');
    const far = g.world.outposts.find((o) => o.id === SCORCH_ID)!;
    put(g, b, far.fx + 0.5, far.fy + 1.5);
    outpostTick(g, true);
    expect(as(g, b, () => outpostFound(g, SCORCH_ID))).toBe(true);
    expect(as(g, a, () => outpostFound(g, SCORCH_ID))).toBe(false);
    expect(g.s.outpost?.found ?? []).not.toContain(SCORCH_ID);
    // respawn: b wakes at Scorchwell, a (never found it) in town, from the same spot
    put(g, a, far.fx + 0.5, far.fy + 3.5);
    put(g, b, far.fx + 0.5, far.fy + 3.5);
    expect(as(g, b, () => respawnPoint(g).where)).not.toBe('Brindlehollow');
    expect(as(g, a, () => respawnPoint(g).where)).toBe('Brindlehollow');
    let slot = 0;
    while (slotZone(slot) !== 3) slot++;
    expect(toScorch(g, slot)).toBe(true);
    // a wagon mustered now is bound for Scorchwell
    put(g, a, g.world.startAt?.x ?? 100.5, g.world.startAt?.y ?? 100.5);
    g.s.time = slot * 1800 + 1;
    const cv = startCaravan(g, slot);
    expect(cv?.dest).toBe('scorchwell');
    g.removeActor(b.id);
    expect(toScorch(g, slot)).toBe(true);
    expect(someMine(g, (w) => !!w.outpost?.found.includes(SCORCH_ID))).toBe(false);
    a.rt.invuln = 1e9;
    for (let i = 0; i < 600; i++) g.update(0.1);
    const live = caravanRuntime(g).cv;
    if (live) expect(live.dest).toBe('scorchwell');
  });

  it('the Sallowmere goal is the finder\'s: b completes it from their own world, a does not', () => {
    const g = fresh();
    const b = join(g, 'Bryn');
    const goal = GOALS.find((x) => x.id === 'outpost')!;
    ensureOutpost(b.mine).found.push(OUTPOST_ID);
    expect(as(g, b, () => goal.check(g))).toBe(true);
    expect(as(g, g.actor, () => goal.check(g))).toBe(false);
  });
});

describe('QA S3.3a a joiner with a saved PlayerWorld', () => {
  it('searched today, found Sallowmere, had this moon\'s boon: all kept; the GameState and the save untouched', () => {
    const g = fresh();
    const ms = moonNight();
    g.wallClock = () => ms;
    const before = saveJson(g.s);
    const key = ruinKey(g.world.ruins[0], 0);
    const w: PlayerWorld = {
      ruins: { d: { [key]: realmDay(g.now) }, dry: 2, n: 9, relics: 1, moon: moonIndex(ms) },
      outpost: { seen: [OUTPOST_ID], found: [OUTPOST_ID], tally: 0 },
      realm2: { explored: 'AAAA' },
    };
    const b = join(g, 'Bryn', w);
    expect(b.mine).toBe(w);
    put(g, b, g.world.ruins[0].x + 0.5, g.world.ruins[0].y + 0.5);
    expect(as(g, b, () => searchRuin(g, 0))).toBe('done');
    const ring = g.world.rings[0];
    put(g, b, ring.x + 0.5, ring.y + 0.5);
    moonTick(g, ms, true);
    expect(boons(g, b)).toBe(0);
    expect(as(g, b, () => outpostFound(g))).toBe(true);
    expect(as(g, g.actor, () => outpostFound(g))).toBe(false);
    expect(w.ruins!.n).toBe(9);
    // the solo save never carries a joiner's world (b's character is not in g.s either)
    const after = saveJson(g.s);
    expect(after.includes('Bryn')).toBe(false);
    expect(JSON.parse(after).ruins?.n ?? 0).toBe(JSON.parse(before).ruins?.n ?? 0);
  });
});

describe('QA S3.3a leaks and restores', () => {
  it('after removeActor nothing of the leaver\'s world is read or written by the realm', () => {
    const g = fresh();
    const ms = moonNight();
    g.wallClock = () => ms;
    ruinWalkRuntime(g).clock = () => ms;
    let touched = 0;
    let armed = false;
    const target: PlayerWorld = {};
    const w = new Proxy(target, {
      get: (t, k) => ((armed && touched++), Reflect.get(t, k)),
      set: (t, k, v) => ((armed && touched++), Reflect.set(t, k, v)),
    });
    const b = join(g, 'Bryn', w);
    put(g, b, g.world.outpost!.fx + 0.5, g.world.outpost!.fy + 1.5);
    outpostTick(g, true);
    expect(target.outpost?.found).toContain(OUTPOST_ID);
    g.removeActor(b.id);
    armed = true;
    const ring = g.world.rings[0];
    put(g, g.actor, ring.x + 0.5, ring.y + 0.5);
    g.actor.rt.invuln = 1e9;
    for (let i = 0; i < 400; i++) g.update(0.1);
    moonTick(g, ms, true);
    outpostTick(g, true);
    let slot = 0;
    while (slotZone(slot) !== 3) slot++;
    toScorch(g, slot);
    expect(touched).toBe(0);
    expect(g.roster.includes(b)).toBe(false);
  });

  it('eachPlayer restores the acting actor, its character and the realm-phase flag when the callback throws', () => {
    const g = fresh();
    const a = g.actor;
    const b = join(g, 'Bryn');
    const kch = newGame('Keeper', SEED).player;
    const k = g.useKeeper(kch);
    const gg = g as unknown as { realmPhase: boolean };
    for (const phase of [false, true]) {
      gg.realmPhase = phase;
      const pa = g.s.player;
      let seen = 0;
      expect(() =>
        g.eachPlayer(() => {
          seen++;
          if (g.actor === b) throw new Error('boom');
        }),
      ).toThrow('boom');
      expect(seen).toBe(2);
      expect(g.actor).toBe(a);
      expect(g.s.player).toBe(pa);
      expect(gg.realmPhase).toBe(phase);
    }
    gg.realmPhase = false;
    // as the keeper (a realm phase with a keeper): back to the keeper
    g.withActor(k, () => {
      expect(() => g.eachPlayer(() => { throw new Error('x'); })).toThrow('x');
      expect(g.actor).toBe(k);
      expect(g.s.player).toBe(kch);
      expect(gg.realmPhase).toBe(true);
    });
    expect(g.actor).toBe(a);
    expect(gg.realmPhase).toBe(false);
  });
});

describe('QA S3.3a determinism and the keeper over 10 minutes', () => {
  let rnd = 1;
  beforeAll(() => {
    vi.useFakeTimers({ now: FIXED, toFake: ['Date'] });
    vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
  });
  afterAll(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const run = (ticks: number) => {
    rnd = 1;
    const g = fresh();
    const b = join(g, 'Bryn');
    const ms = moonNight();
    g.wallClock = () => ms;
    ruinWalkRuntime(g).clock = () => ms;
    const kch = newGame('Keeper', SEED).player;
    kch.x = kch.y = 1.5;
    const k = g.useKeeper(kch);
    const bad: string[] = [];
    g.onStray = () => {
      const st = new Error().stack ?? '';
      if (/ruins\.ts|outpost\.ts|explored\.ts|caravans\.ts:24\d/.test(st)) bad.push(st);
    };
    const o = g.world.outpost!;
    const ring = g.world.rings[0];
    g.actor.rt.invuln = b.rt.invuln = 1e9;
    for (let i = 0; i < ticks; i++) {
      if (i === 0) (put(g, g.actor, ring.x + 0.5, ring.y + 0.5), put(g, b, o.fx + 0.5, o.fy + 1.5));
      if (i === ticks / 2) (put(g, b, ring.x + 0.5, ring.y + 0.5), put(g, g.actor, o.fx + 0.5, o.fy + 1.5));
      if (i % 1000 === 500) {
        const ri = Math.floor(i / 1000) % g.world.ruins.length;
        const r = g.world.ruins[ri];
        put(g, b, r.x + 0.5, r.y + 0.5);
        as(g, b, () => searchRuin(g, ri));
      }
      g.update(0.1);
    }
    const h = createHash('sha1').update(saveJson(g.s)).update(JSON.stringify(b.mine)).update(JSON.stringify(charOf(g, b))).digest('hex');
    return { g, b, k, h, bad };
  };

  it('a keeper and two players for 6000 ticks: no stray from S3.3a code, the keeper\'s world stays {}, both found what they walked into; the same seed twice gives the same bytes (1500 ticks)', () => {
    const r1 = run(6000);
    expect(r1.bad.length ? r1.bad[0] : '').toBe('');
    expect(r1.k.mine).toEqual({});
    expect(r1.g.s.outpost?.found).toContain(OUTPOST_ID);
    expect(r1.b.mine.outpost?.found).toContain(OUTPOST_ID);
    expect(r1.g.s.ruins?.moon).toBeTypeOf('number');
    expect(r1.b.mine.ruins?.moon).toBeTypeOf('number');
    expect(r1.b.mine.ruins?.n).toBeGreaterThan(0);
    expect(saveJson(r1.g.s).includes('~keeper')).toBe(false);
    // determinism with two actors and a keeper: the same seed twice, the same bytes
    expect(run(1500).h).toBe(run(1500).h);
  }, 120_000);
});
