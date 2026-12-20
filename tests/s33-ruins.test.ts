// S3.3a: ruin searches and the full moon's boon per player (ruins.ts). docs/design/server-s3.md "Build plan S3.3" §3 W1.1.
// Two players on the solo map: follow the worked example in tests/s33-outpost.test.ts (fresh / second / put / as).
import { describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { charOf, type Actor } from '../src/game/actor';
import { MOON_BOON, isFullMoonNight, moonIndex, moonTick, realmDay, rollRuin, ruinSearched, searchRuin } from '../src/game/ruins';
import { agentSearchRuin } from '../src/game/ruinwalks';
import { embersView, placeSite } from '../src/game/places';
import { accept, questStatus } from '../src/game/quests';
import { GOAL_ORDER } from '../src/game/goals';
import { xpForLevel } from '../src/data/skills';
import { TALISMANS } from '../src/data/talismans';
import { makeTalisman } from '../src/game/talismanry';
import { RNG } from '../src/core/rng';
import { DAY_CYCLE_MS } from '../src/render/daylight';

const SEED = 3303;
const FIXED = 1797000000000;
const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
/** A second player on the solo map, with their own (fresh) PlayerWorld: `addActor`'s default. */
const second = (g: Game, name = 'Bryn') => {
  const ch = newGame(name, SEED).player;
  ch.x = g.p.x;
  ch.y = g.p.y;
  return g.addActor(name.toLowerCase(), `p:${name}`, ch);
};
const put = (g: Game, a: Actor, x: number, y: number) => {
  const c = charOf(g, a);
  c.x = x;
  c.y = y;
};
/** Ask `fn` as actor `a` (reads of the acting player's state). */
const as = <T,>(g: Game, a: Actor, fn: () => T): T => g.withActor(a, fn);

/** The first full-moon night at or after FIXED (its Night part). */
function moonNight(): number {
  let day = FIXED - (FIXED % DAY_CYCLE_MS);
  while (!isFullMoonNight(day + 0.8 * DAY_CYCLE_MS)) day += DAY_CYCLE_MS;
  return day + 0.8 * DAY_CYCLE_MS;
}

/** Stand actor `a` on ruin `i`. */
const atRuin = (g: Game, a: Actor, i: number) => {
  const site = g.world.ruins[i];
  put(g, a, site.x + 0.5, site.y + 0.5);
};
/** A ruin whose search today is a plain find (no relic) at a dry streak of 0. */
const plainRuin = (g: Game): number => {
  const day = realmDay(g.now);
  const i = g.world.ruins.findIndex((r, k) => !rollRuin(g.s.seed, k, day, r.z, 0).relic);
  expect(i).toBeGreaterThanOrEqual(0);
  return i;
};
const boons = (g: Game, a: Actor) => (charOf(g, a).tonics ?? []).filter((t) => t.id === MOON_BOON);

describe('S3.3 ruins per player', () => {
  it('two players search the same ruin on the same realm day: both find (gold, goods), each once; a second search by either is "done"', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const i = plainRuin(g);
    atRuin(g, a, i);
    atRuin(g, b, i);
    const goldA = charOf(g, a).gold;
    const goldB = charOf(g, b).gold;
    const ruinsIn = g.s.ledger.goldIn.ruins ?? 0;
    expect(as(g, a, () => searchRuin(g, i))).toBe('found');
    expect(as(g, b, () => searchRuin(g, i))).toBe('found');
    // the same pure roll (seed, site, day): the same gold for each
    const gain = rollRuin(g.s.seed, i, realmDay(g.now), g.world.ruins[i].z, 0);
    // the ledger counts every search: both finds are faucet gold
    expect((g.s.ledger.goldIn.ruins ?? 0) - ruinsIn).toBe(2 * gain.gold);
    expect(charOf(g, a).gold - goldA).toBe(gain.gold);
    expect(charOf(g, b).gold - goldB).toBe(gain.gold);
    expect(as(g, a, () => ruinSearched(g, i))).toBe(true);
    expect(as(g, b, () => ruinSearched(g, i))).toBe(true);
    // once each: a second search by either is "done" and pays nothing
    expect(as(g, a, () => searchRuin(g, i))).toBe('done');
    expect(as(g, b, () => searchRuin(g, i))).toBe('done');
    expect(charOf(g, a).gold - goldA).toBe(gain.gold);
    expect(charOf(g, b).gold - goldB).toBe(gain.gold);
  });

  it('solo storage: a\'s search writes g.s.ruins (d, n, dry); b\'s writes b.mine.ruins only; g.s.ruins.n unchanged by b', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const i = plainRuin(g);
    atRuin(g, a, i);
    atRuin(g, b, i);
    expect(b.mine).not.toBe(g.s);
    expect(b.mine.ruins).toBeUndefined();
    as(g, a, () => searchRuin(g, i));
    expect(g.s.ruins?.n).toBe(1);
    expect(g.s.ruins?.d[String(i)]).toBe(realmDay(g.now));
    expect(g.s.ruins?.dry).toBe(1);
    // b has written nothing yet
    expect(b.mine.ruins).toBeUndefined();
    as(g, b, () => searchRuin(g, i));
    expect(b.mine.ruins?.n).toBe(1);
    expect(b.mine.ruins?.d[String(i)]).toBe(realmDay(g.now));
    expect(g.s.ruins?.n).toBe(1);
    expect(g.s.ruins?.dry).toBe(1);
  });

  it('the dry streak is the searcher\'s own: after b\'s plain find b.mine.ruins.dry is 1 and g.s.ruins.dry unchanged', () => {
    const g = fresh();
    const b = second(g);
    const i = plainRuin(g);
    atRuin(g, b, i);
    expect(g.s.ruins?.dry ?? 0).toBe(0);
    expect(as(g, b, () => searchRuin(g, i))).toBe('found');
    expect(b.mine.ruins?.dry).toBe(1);
    expect(g.s.ruins?.dry ?? 0).toBe(0);
  });

  it('an adventurer\'s pick (agentSearchRuin) blocks the first player (solo rule: "picked over today by" toast) but never a joiner: b searches the same ruin and finds; g.s.ruins.by keeps the name', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const agent = g.s.agents[0];
    expect(agent).toBeTruthy();
    expect(agentSearchRuin(g, agent, 0)).not.toBe('none');
    expect(g.s.ruins?.by?.['0']).toBe(agent.name);
    atRuin(g, a, 0);
    atRuin(g, b, 0);
    const toast = vi.spyOn(g, 'toast');
    // the first (solo) actor shares the realm's day: closed
    expect(as(g, a, () => searchRuin(g, 0))).toBe('done');
    expect(toast.mock.calls.some((c) => String(c[0]).includes(`picked over today by ${agent.name}`))).toBe(true);
    // a joiner's own days never see the pick
    toast.mockClear();
    const res = as(g, b, () => searchRuin(g, 0));
    expect(['found', 'relic']).toContain(res);
    expect(toast.mock.calls.some((c) => String(c[0]).includes('picked over'))).toBe(false);
    expect(b.mine.ruins?.n).toBe(1);
    expect(g.s.ruins?.by?.['0']).toBe(agent.name);
  });

  it('embersView as b lists a zone-3 ruin b has not searched even though a searched it (ruinSearched per acting player)', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    // no rift on the embers: the view is capped at 3 lines and the ruin line must not fall off the end
    g.s.rift.active = false;
    g.s.rift.opensAt = g.now + 100000;
    const forge = placeSite(g, 'ar_forge')!;
    expect(forge).toBeTruthy();
    const zone3 = g.world.ruins.map((r, i) => ({ r, i })).filter((x) => x.r.z === 3);
    expect(zone3.length).toBeGreaterThan(0);
    for (const { i } of zone3) {
      atRuin(g, a, i);
      expect(as(g, a, () => searchRuin(g, i))).not.toBe('far');
    }
    for (const { i } of zone3) {
      expect(as(g, a, () => ruinSearched(g, i))).toBe(true);
      expect(as(g, b, () => ruinSearched(g, i))).toBe(false);
    }
    const viewA = as(g, a, () => embersView(g, forge));
    const viewB = as(g, b, () => embersView(g, forge));
    expect(viewB.length).toBe(viewA.length + 1);
    const ruinLine = (v: string[]) => v.some((l) => l.startsWith('Broken pillars glow'));
    expect(ruinLine(viewA)).toBe(false);
    expect(ruinLine(viewB)).toBe(true);
  });

  it('the full moon: a in a ring gets the Moonlit Vigil (tonic, g.s.ruins.moon = moonIndex), b elsewhere nothing; b walks in: b gets it (b.mine.ruins.moon), a not twice; moonTick returns true on each grant', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const ms = moonNight();
    g.wallClock = () => ms;
    const ring = g.world.rings[0];
    expect(ring).toBeTruthy();
    put(g, a, ring.x + 0.5, ring.y + 0.5);
    expect(moonTick(g, ms, true)).toBe(true);
    expect(boons(g, a).length).toBe(1);
    expect(g.s.ruins?.moon).toBe(moonIndex(ms));
    expect(boons(g, b).length).toBe(0);
    expect(b.mine.ruins?.moon).toBeUndefined();
    const until = boons(g, a)[0].until;
    // b walks in: b gets theirs, a's is not granted twice
    put(g, b, ring.x + 0.5, ring.y + 0.5);
    expect(moonTick(g, ms, true)).toBe(true);
    expect(boons(g, b).length).toBe(1);
    expect(b.mine.ruins?.moon).toBe(moonIndex(ms));
    expect(boons(g, a).length).toBe(1);
    expect(boons(g, a)[0].until).toBe(until);
    // nobody has anything left to receive
    expect(moonTick(g, ms, true)).toBe(false);
  });

  it('the moonrise line ("The moon rises full") is said once per moon for the realm, not once per player (g.system spied: one call with two players in rings)', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const ms = moonNight();
    g.wallClock = () => ms;
    const ring = g.world.rings[0];
    put(g, a, ring.x + 0.5, ring.y + 0.5);
    put(g, b, ring.x + 0.5, ring.y + 1.5);
    const sys = vi.spyOn(g, 'system');
    moonTick(g, ms, true);
    moonTick(g, ms, true);
    const rises = sys.mock.calls.filter((c) => String(c[0]).startsWith('The moon rises full'));
    expect(rises.length).toBe(1);
    // both players still got their own boon line
    expect(boons(g, a).length).toBe(1);
    expect(boons(g, b).length).toBe(1);
  });

  it('with every player below the Stair (rt.delve set on each actor) moonTick returns false and announces nothing; with one of two below, the other still gets the boon', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const ms = moonNight();
    g.wallClock = () => ms;
    const ring = g.world.rings[0];
    put(g, a, ring.x + 0.5, ring.y + 0.5);
    put(g, b, ring.x + 0.5, ring.y + 1.5);
    const sys = vi.spyOn(g, 'system');
    try {
      for (const x of g.roster) x.rt.delve = {} as never;
      expect(moonTick(g, ms, true)).toBe(false);
      expect(sys).not.toHaveBeenCalled();
      expect(boons(g, a).length).toBe(0);
      expect(boons(g, b).length).toBe(0);
      expect(g.s.ruins?.moon).toBeUndefined();
      expect(b.mine.ruins?.moon).toBeUndefined();
      // one of two below: the other (b) still gets the boon, the realm's line is said
      a.rt.delve = null;
      b.rt.delve = {} as never;
      expect(moonTick(g, ms, true)).toBe(true);
      expect(boons(g, a).length).toBe(1);
      expect(boons(g, b).length).toBe(0);
      expect(b.mine.ruins?.moon).toBeUndefined();
      expect(sys.mock.calls.some((c) => String(c[0]).startsWith('The moon rises full'))).toBe(true);
    } finally {
      for (const x of g.roster) x.rt.delve = null;
    }
  });

  it('ringQuestTick still runs per player: a player whose quest step seeks `use ring`, standing in a ring with a talisman, fires `act use ring` for themselves only (g.act spied with g.actor.id)', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    // b takes "Company for the Stones" (R4) and carves a talisman: the step now seeks `use ring`
    const R4 = 'q_ring_company';
    as(g, b, () => {
      const c = charOf(g, b);
      c.goalsDone = GOAL_ORDER.map((x) => x.id);
      c.xp.combat = xpForLevel(30);
      expect(questStatus(g, R4)).toBe('available');
      expect(accept(g, R4)).toBe(true);
      g.act('carve', 'ring', 1);
      c.equip.amulet = makeTalisman(new RNG(4), TALISMANS[0], 30, 1);
    });
    expect(charOf(g, b).quests!.a[R4].s).toBe(1);
    // a Night that is not a full moon: only the quest listens
    const ms = moonNight() + DAY_CYCLE_MS;
    expect(isFullMoonNight(ms)).toBe(false);
    g.wallClock = () => ms;
    const ring = g.world.rings[0];
    put(g, a, ring.x + 0.5, ring.y + 1.5);
    put(g, b, ring.x + 0.5, ring.y + 1.5);
    const seen: { who: string; act: string; id: string }[] = [];
    const real = g.act.bind(g);
    vi.spyOn(g, 'act').mockImplementation(((act: string, id: string, ...rest: never[]) => {
      seen.push({ who: g.actor.id, act, id });
      return (real as (...x: unknown[]) => unknown)(act, id, ...rest);
    }) as never);
    moonTick(g, ms, true);
    const uses = seen.filter((x) => x.act === 'use' && x.id === 'ring');
    expect(uses.map((x) => x.who)).toEqual([b.id]);
  });
});
