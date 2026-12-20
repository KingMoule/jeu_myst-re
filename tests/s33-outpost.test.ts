// S3.3a: outposts per player (outpost.ts, caravans.ts; the worked example of the plan's patterns P1-P4).
// docs/design/server-s3.md "Build plan S3.3". Solo is pinned by tests/s33-save.test.ts and simhash; these pin two players.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { charOf, mine, type Actor } from '../src/game/actor';
import { outpostFound, outpostSeen, outpostTally, outpostTick } from '../src/game/outpost';

const SEED = 3303;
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

describe('S3.3 outposts per player', () => {
  // the worked example every two-player test of this plan follows: two actors, one acts, each reads their own
  it('one player walks into Sallowmere: found for them only; the other finds it later on their own; the tally stays the realm\'s', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const o = g.world.outpost!;
    expect(b.mine).not.toBe(g.s);
    expect(a.mine).toBe(g.s);
    // a walks in, b stays in town
    put(g, a, o.fx + 0.5, o.fy + 1.5);
    const tally = outpostTally(g);
    outpostTick(g, true);
    expect(as(g, a, () => outpostFound(g))).toBe(true);
    expect(as(g, b, () => outpostFound(g))).toBe(false);
    expect(as(g, b, () => outpostSeen(g))).toBe(false);
    // solo storage: a's flags are the GameState's own; b's live in b's PlayerWorld only
    expect(g.s.outpost?.found).toContain(o.id);
    expect(b.mine.outpost).toBeUndefined();
    // b walks in: found for b, a unchanged, one entry each
    put(g, b, o.fx + 0.5, o.fy + 1.5);
    outpostTick(g, true);
    expect(as(g, b, () => outpostFound(g))).toBe(true);
    expect(as(g, b, () => mine(g).outpost?.found)).toEqual([o.id]);
    expect(g.s.outpost?.found.filter((id) => id === o.id).length).toBe(1);
    // the realm's count of adventurers' visits is not a player's
    expect(outpostTally(g)).toBe(tally);
    expect(b.mine.outpost?.tally).toBe(0);
  });

  it.todo('seen before found: b sees the palisade from 12 tiles (pinned), a does not; the "outpost" event fires once per player');
  it.todo('the welcome (lore line, toast, rare sfx) is told to the finder only: g.say/system/toast spied, called inside withActor(finder)');
  it.todo('respawnPoint: a fallen b wakes by the fire of an outpost b found, never one only a found (as b: respawnPoint(g).where)');
  it.todo('the "outpost" goal completes per player: after outpostTick, a has goal "outpost" in goalsDone, b (mire done, not found) does not');
  it.todo('outpostTick throttles once per realm tick: two calls 0.1 s apart (force false) look once; with every player below the Stair (a.rt.delve set for all) nothing is pinned');
  it.todo('P4: toScorch(g, slot) on a zone-3 slot is true once ANY player found Scorchwell (b only), false when none did; quietScorch the reverse');
  it.todo('a second actor joining with a saved PlayerWorld (outpost.found = [OUTPOST_ID]) keeps it: outpostFound as them is true, the GameState untouched');
  it.todo('newPlayerWorld() is {} and addActor without a world gives each joiner its own object (two joiners: two objects, neither the GameState)');
});
