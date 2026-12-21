// S3.3a: with a keeper (the server's realm phases), the S3.3a systems' per-player halves run as each player and read
// nothing of the keeper. docs/design/server-s3.md "Build plan S3.3" §3 W2.1. Keeper setup as tests/s31b-tick.test.ts.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { charOf, mine, someMine, type Actor } from '../src/game/actor';
import { MOON_BOON, isFullMoonNight } from '../src/game/ruins';
import { ruinWalkRuntime } from '../src/game/ruinwalks';
import { DAY_CYCLE_MS } from '../src/render/daylight';

const SEED = 3305;
const FIXED = 1797000000000;

/** The first full-moon night at or after FIXED (its Night part), as tests/s33-save.test.ts. */
function moonNight(): number {
  let day = FIXED - (FIXED % DAY_CYCLE_MS);
  while (!isFullMoonNight(day + 0.8 * DAY_CYCLE_MS)) day += DAY_CYCLE_MS;
  return day + 0.8 * DAY_CYCLE_MS;
}

/** A game with a keeper (realm phases run as it, never a player) and two players: a (solo actor) and b, on a full-moon night. */
function withKeeper() {
  const g = new Game(newGame('Wick', SEED), SEED);
  const ch = newGame('Bryn', SEED).player;
  ch.x = g.p.x;
  ch.y = g.p.y;
  const b = g.addActor('bryn', 'p:Bryn', ch);
  const kch = newGame('Keeper', SEED).player;
  kch.x = 1.5;
  kch.y = 1.5;
  const k = g.useKeeper(kch);
  const ms = moonNight();
  g.wallClock = () => ms;
  ruinWalkRuntime(g).clock = () => ms;
  return { g, a: g.actor, b, k };
}

const put = (g: Game, a: Actor, x: number, y: number) => {
  const c = charOf(g, a);
  c.x = x;
  c.y = y;
};

/** a in Sallowmere, b in the first ring, nothing able to engage either; then `ticks` x g.update(0.1). */
function run(g: Game, a: Actor, b: Actor, ticks = 300) {
  const o = g.world.outpost!;
  const ring = g.world.rings[0];
  put(g, a, o.fx + 0.5, o.fy + 1.5);
  put(g, b, ring.x + 0.5, ring.y + 0.5);
  a.rt.invuln = b.rt.invuln = 1e9;
  for (let i = 0; i < ticks; i++) g.update(0.1);
  return o;
}

describe('S3.3 the keeper and the per-player halves', () => {
  it('keeper + two players (a in Sallowmere, b in a ring on a full-moon night): 300 g.update(0.1) ticks; a has the outpost found in g.s, b the moon boon in b.mine; the keeper\'s own PlayerWorld stays {}', () => {
    const { g, a, b, k } = withKeeper();
    expect(isFullMoonNight(g.wallClock())).toBe(true);
    const o = run(g, a, b);
    // a found Sallowmere: in the GameState (solo storage), not in b's world
    expect(g.s.outpost?.found).toContain(o.id);
    expect(b.mine.outpost?.found ?? []).not.toContain(o.id);
    // b received the moon boon in their own world; a (outside every ring) did not
    expect(b.mine.ruins?.moon).toBeTypeOf('number');
    expect(g.s.ruins?.moon).toBeUndefined();
    expect(charOf(g, b).tonics?.some((t) => t.id === MOON_BOON)).toBe(true);
    expect(charOf(g, a).tonics?.some((t) => t.id === MOON_BOON) ?? false).toBe(false);
    // the keeper read and wrote nothing of its own
    expect(k.mine).toEqual({});
    expect(k.mine).not.toBe(g.s);
    // the realm's helper sees b's boon and a's outpost without acting
    expect(someMine(g, (w) => w.ruins?.moon !== undefined)).toBe(true);
    expect(someMine(g, (w) => !!w.outpost?.found?.includes(o.id))).toBe(true);
  });

  it('no stray read comes from ruins.ts, outpost.ts or realm/explored.ts over those ticks (g.onStray collects new Error().stack; none matches /ruins\\.ts|outpost\\.ts|explored\\.ts/)', () => {
    const { g, a, b } = withKeeper();
    const bad: string[] = [];
    let all = 0;
    g.onStray = () => {
      all++;
      const st = new Error().stack ?? '';
      if (/ruins\.ts|outpost\.ts|explored\.ts/.test(st)) bad.push(st);
    };
    run(g, a, b);
    // the hook did run (the keeper's realm phases do read the acting player elsewhere), and none came from S3.3a code
    expect(all).toBeGreaterThan(0);
    expect(bad.length === 0 ? '' : bad[0]).toBe('');
    expect(bad).toEqual([]);
  });

  it('mine(g) read while a realm phase runs is a stray: with (g as unknown as { realmPhase: boolean }).realmPhase = true, one mine(g) read adds 1 to g.strayP; someMine(g, ...) adds 0 (reset realmPhase to false after)', () => {
    const { g } = withKeeper();
    const gg = g as unknown as { realmPhase: boolean };
    const s0 = g.strayP;
    gg.realmPhase = true;
    try {
      void mine(g);
      expect(g.strayP).toBe(s0 + 1);
      someMine(g, () => true);
      someMine(g, (w) => w.ruins !== undefined);
      expect(g.strayP).toBe(s0 + 1);
    } finally {
      gg.realmPhase = false;
    }
    // outside a realm phase a read is no stray
    void mine(g);
    expect(g.strayP).toBe(s0 + 1);
  });
});
