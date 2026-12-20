// S3.3a: outposts per player (outpost.ts, caravans.ts; the worked example of the plan's patterns P1-P4).
// docs/design/server-s3.md "Build plan S3.3". Solo is pinned by tests/s33-save.test.ts and simhash; these pin two players.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { charOf, mine, newPlayerWorld, type Actor } from '../src/game/actor';
import { ensureOutpost, outpostFound, outpostHaunts, outpostRuntime, outpostSeen, outpostTally, outpostTick, respawnPoint } from '../src/game/outpost';
import { scorchRoute, slotZone, toScorch } from '../src/game/caravans';
import { OUTPOST_ID, SCORCH_ID } from '../src/data/outpost';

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

  it('seen before found: b sees the palisade from 12 tiles (pinned), a does not; the "outpost" event fires once per player', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const o = g.world.outpost!;
    let n = 0;
    const emit = g.emit.bind(g);
    g.emit = (ev: string, ...args: any[]) => {
      if (ev === 'outpost') n++;
      emit(ev, ...args);
    };
    put(g, b, o.gx + 0.5, o.gy + 5.5);
    outpostTick(g, true);
    expect(as(g, b, () => outpostSeen(g))).toBe(true);
    expect(as(g, b, () => outpostFound(g))).toBe(false);
    expect(as(g, a, () => outpostSeen(g))).toBe(false);
    expect(n).toBe(1);
    // again: nothing new for b, still nothing for a
    outpostTick(g, true);
    expect(n).toBe(1);
    // a comes into sight too: their own event, once
    put(g, a, o.gx + 0.5, o.gy + 5.5);
    outpostTick(g, true);
    outpostTick(g, true);
    expect(as(g, a, () => outpostSeen(g))).toBe(true);
    expect(n).toBe(2);
  });

  it('the welcome (lore line, toast, rare sfx) is told to the finder only: g.say/system/toast spied, called inside withActor(finder)', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const o = g.world.outpost!;
    const sys: string[] = [];
    const toasts: string[] = [];
    const sfx: string[] = [];
    const system = g.system.bind(g);
    const toast = g.toast.bind(g);
    const emit = g.emit.bind(g);
    g.system = (text: string, color?: string) => {
      if (!text.startsWith('Goal complete')) sys.push(g.actor.id);
      system(text, color);
    };
    g.toast = (text: string, color?: string) => {
      if (text.includes('found!')) toasts.push(g.actor.id);
      toast(text, color);
    };
    g.emit = (ev: string, ...args: any[]) => {
      if (ev === 'sfx' && args[0] === 'rare') sfx.push(g.actor.id);
      emit(ev, ...args);
    };
    put(g, b, o.fx + 0.5, o.fy + 1.5);
    outpostTick(g, true);
    expect(sys).toEqual([b.id]);
    expect(toasts).toEqual([b.id]);
    expect(sfx).toEqual([b.id]);
    expect(as(g, a, () => outpostFound(g))).toBe(false);
    // a second look in the same place tells nothing more
    outpostTick(g, true);
    expect(sys).toEqual([b.id]);
    expect(toasts).toEqual([b.id]);
  });

  it('respawnPoint: a fallen b wakes by the fire of an outpost b found, never one only a found (as b: respawnPoint(g).where)', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const o = g.world.outpost!;
    // only a walks in; then both stand at the fire (a fall nearer to it than to town)
    put(g, a, o.fx + 0.5, o.fy + 1.5);
    outpostTick(g, true);
    put(g, b, o.fx + 0.5, o.fy + 1.5);
    expect(as(g, a, () => respawnPoint(g).where)).not.toBe('Brindlehollow');
    expect(as(g, b, () => respawnPoint(g).where)).toBe('Brindlehollow');
    // b walks in too: now b wakes there as well
    g.s.time += 1;
    outpostTick(g, true);
    expect(as(g, b, () => outpostFound(g))).toBe(true);
    expect(as(g, b, () => respawnPoint(g).where)).toBe(as(g, a, () => respawnPoint(g).where));
    expect(as(g, b, () => respawnPoint(g).where)).not.toBe('Brindlehollow');
  });

  it('the "outpost" goal completes per player: after outpostTick, a has goal "outpost" in goalsDone, b (mire done, not found) does not', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const o = g.world.outpost!;
    charOf(g, a).goalsDone.push('mire');
    charOf(g, b).goalsDone.push('mire');
    put(g, a, o.fx + 0.5, o.fy + 1.5);
    outpostTick(g, true);
    expect(charOf(g, a).goalsDone).toContain('outpost');
    expect(charOf(g, b).goalsDone).not.toContain('outpost');
  });

  it('outpostTick throttles once per realm tick: two calls 0.1 s apart (force false) look once; with every player below the Stair (a.rt.delve set for all) nothing is pinned', () => {
    const g = fresh();
    const b = second(g);
    const o = g.world.outpost!;
    outpostTick(g, true);
    // b moves inside, but the realm half has just looked: same instant, nothing yet
    put(g, b, o.fx + 0.5, o.fy + 1.5);
    outpostTick(g);
    expect(as(g, b, () => outpostFound(g))).toBe(false);
    g.s.time += 0.1;
    outpostTick(g);
    expect(as(g, b, () => outpostFound(g))).toBe(false);
    g.s.time += 0.3;
    outpostTick(g);
    expect(as(g, b, () => outpostFound(g))).toBe(true);
    // below the Stair (every player's run set): nothing is pinned
    const h = fresh();
    const c = second(h);
    put(h, h.actor, o.fx + 0.5, o.fy + 1.5);
    put(h, c, o.fx + 0.5, o.fy + 1.5);
    for (const x of h.roster) x.rt.delve = {} as any;
    outpostTick(h, true);
    expect(as(h, h.actor, () => outpostSeen(h))).toBe(false);
    expect(as(h, c, () => outpostSeen(h))).toBe(false);
    expect(h.s.outpost?.found ?? []).toEqual([]);
  });

  it('realmSite: the adventurers\' stockade stays open while one of two players is below', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const agent = g.s.agents[0];
    outpostRuntime(g).stays.set(agent.id, { phase: 'rest', base: g.now + 600 });
    a.rt.delve = {} as never;
    b.rt.delve = null;
    expect(outpostHaunts(g, agent, g.world.spawners)).not.toBeNull();
    b.rt.delve = {} as never;
    expect(outpostHaunts(g, agent, g.world.spawners)).toBeNull();
    a.rt.delve = null;
    b.rt.delve = null;
  });

  it('P4: toScorch(g, slot) on a zone-3 slot is true once ANY player found Scorchwell (b only), false when none did (quietScorch is module-private)', () => {
    let g = fresh();
    for (let seed = 3304; !scorchRoute(g.world) && seed <= 3320; seed++) g = fresh(seed);
    expect(scorchRoute(g.world)).toBeTruthy();
    const b = second(g);
    let slot = 0;
    while (slotZone(slot) !== 3) slot++;
    expect(toScorch(g, slot)).toBe(false);
    ensureOutpost(b.mine).found.push(SCORCH_ID);
    expect(toScorch(g, slot)).toBe(true);
    // other turns stay as they were
    for (let s = 0; s < 27; s++) if (slotZone(s) !== 3) expect(toScorch(g, s)).toBe(false);
    // and a, who never found it, has not
    expect(as(g, g.actor, () => outpostFound(g, SCORCH_ID))).toBe(false);
  });

  it('a second actor joining with a saved PlayerWorld (outpost.found = [OUTPOST_ID]) keeps it: outpostFound as them is true, the GameState untouched', () => {
    const g = fresh();
    const before = JSON.stringify(g.s);
    const ch = newGame('Cara', SEED).player;
    const cara = g.addActor('cara', 'p:Cara', ch, { outpost: { seen: [OUTPOST_ID], found: [OUTPOST_ID], tally: 0 } });
    expect(as(g, cara, () => outpostFound(g))).toBe(true);
    expect(as(g, cara, () => outpostSeen(g))).toBe(true);
    expect(as(g, g.actor, () => outpostFound(g))).toBe(false);
    expect(JSON.stringify(g.s)).toBe(before);
  });

  it('newPlayerWorld() is {} and addActor without a world gives each joiner its own object (two joiners: two objects, neither the GameState)', () => {
    expect(newPlayerWorld()).toEqual({});
    expect(newPlayerWorld()).not.toBe(newPlayerWorld());
    const g = fresh();
    const b = second(g, 'Bryn');
    const c = second(g, 'Cara');
    expect(b.mine).toEqual({});
    expect(c.mine).toEqual({});
    expect(b.mine).not.toBe(c.mine);
    expect(b.mine).not.toBe(g.s);
    expect(c.mine).not.toBe(g.s);
  });
});
