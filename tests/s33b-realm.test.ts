// S3.3b the realm's side of places: the cairn's stones, adventurers' visits, the offline stones. docs/design/
// server-s3.md "Build plan S3.3b" §4 "Cairn stones", "Adventurers' visits". Staging: tests/s33b-kit.ts.
import { describe, expect, it } from 'vitest';
import { BEACON_LINES, BEACON_LIT, HARP_LINES, HARP_STAGES, LANTERN_LINES, LANTERN_STAGES } from '../src/data/places';
import type { Game } from '../src/game/game';
import { PLACE_REF, cairnStones, ensurePlaces, placeStage, placeVisitAct, placesCoarse, placesRuntime, placesSimTick, usePlace } from '../src/game/places';
import type { AgentState } from '../src/game/state';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import { as, fresh, heard, second, site, standBy, witness } from './s33b-kit';

/** The first adventurer on the open tile next to place `id` (where a player would stand). */
function visitor(g: Game, id: string): AgentState {
  const w = witness(g, id);
  const s = site(g, id);
  const [x, y] = g.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
  w.x = x + 0.5;
  w.y = y + 0.5;
  return w;
}

/** One arrival of `w` at place `id`, on a visit. */
function visit(g: Game, w: AgentState, id: string) {
  const s = site(g, id);
  placesRuntime(g).done.delete(w.id);
  g.sim.rt.get(w.id)!.path = [];
  w.task = { kind: 'idle', ref: PLACE_REF, until: g.now + 99, tx: s.x, ty: s.y };
  placeVisitAct(g, w);
}

/** Everything `w` says over 40 visits to `id`. */
function said(g: Game, w: AgentState, id: string): string[] {
  const out: string[] = [];
  (g.sim as any).queueLine = (_n: string, t: string) => out.push(t);
  for (let i = 0; i < 40; i++) {
    placesRuntime(g).nextChatAt = 0;
    visit(g, w, id);
  }
  return out;
}

/** b has brought `id` to `stage`, a has not: the line is `done` while b is in the game, `not` once b has left. */
function linesFollowAnyPlayer(id: string, stage: number, done: readonly string[], not: readonly string[]) {
  const g = fresh();
  const a = g.actor;
  const b = second(g);
  (ensurePlaces(b.mine).n ??= {})[id] = stage;
  expect(as(g, a, () => placeStage(g, id))).toBe(0);
  expect(as(g, b, () => placeStage(g, id))).toBe(stage);
  const w = visitor(g, id);
  const before = said(g, w, id);
  expect(before.length).toBeGreaterThan(0);
  for (const line of before) expect(done).toContain(line);
  g.removeActor('bryn');
  const after = said(g, w, id);
  expect(after.length).toBeGreaterThan(0);
  for (const line of after) expect(not).toContain(line);
}

describe('S3.3b the cairn and the adventurers\' visits stay the realm\'s', () => {
  it('a and b each lay a stone on the same realm day: "stone" for both, then "done" for both; cairnStones is 2 read as a, as b; g.s.places.stones 2, b.mine.places.stones 0; b\'s toast says "(2 now)"', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    standBy(g, a, 'gw_cairn');
    const s = standBy(g, b, 'gw_cairn');
    const out = heard(g);
    expect(as(g, a, () => usePlace(g, s))).toBe('stone');
    expect(as(g, b, () => usePlace(g, s))).toBe('stone');
    expect(as(g, a, () => usePlace(g, s))).toBe('done');
    expect(as(g, b, () => usePlace(g, s))).toBe('done');
    expect(as(g, a, () => cairnStones(g))).toBe(2);
    expect(as(g, b, () => cairnStones(g))).toBe(2);
    expect(g.s.places!.stones).toBe(2);
    expect(b.mine.places!.stones).toBe(0);
    expect(out.filter((h) => h.ref === b.ref && h.text.includes('(2 now)'))).toHaveLength(1);
  });

  it('an adventurer\'s stone (witness at gw_cairn with task { kind: "idle", ref: PLACE_REF, until: now + 99, tx, ty }, their sim.rt path [], placeVisitAct): stones +1, no player\'s found, seen or d changes', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const w = visitor(g, 'gw_cairn');
    const own = () => [a, b].map((p) => JSON.stringify([p.mine.places?.found ?? [], p.mine.places?.seen ?? [], p.mine.places?.d ?? {}]));
    const before = own();
    const stones = cairnStones(g);
    as(g, b, () => visit(g, w, 'gw_cairn'));
    expect(placesRuntime(g).done.get(w.id)).toBe('gw_cairn');
    expect(cairnStones(g)).toBe(stones + 1);
    expect(own()).toEqual(before);
    expect(b.mine.places?.stones ?? 0).toBe(0);
  });

  it('placesCoarse(g, 3600) lays 6 stones on g.s.places with two players in the game, none in b.mine', () => {
    const g = fresh();
    const b = second(g);
    const stones = cairnStones(g);
    as(g, b, () => placesCoarse(g, 3600));
    expect(g.s.places!.stones).toBe(stones + 6);
    expect(b.mine.places?.stones ?? 0).toBe(0);
  });

  it('an adventurer at the beacon speaks of it lit when any player in the game lit it: b.mine has ar_beacon at BEACON_LIT, a has not: over 40 visits (rt.done.delete, rt.nextChatAt = 0, g.sim.queueLine replaced by a collector) every line is from BEACON_LINES.lit; after removeActor("bryn") every line is from BEACON_LINES.cold', () => {
    linesFollowAnyPlayer('ar_beacon', BEACON_LIT, BEACON_LINES.lit, BEACON_LINES.cold);
  });

  it('the same for the Windharp (HARP_LINES.whole / broken) and the Stilt Lantern (LANTERN_LINES.lit / dark)', () => {
    linesFollowAnyPlayer('ww_harp', HARP_STAGES, HARP_LINES.whole, HARP_LINES.broken);
    linesFollowAnyPlayer('mf_lantern', LANTERN_STAGES, LANTERN_LINES.lit, LANTERN_LINES.dark);
  });

  it('visits go on while one player is below the Stair (b.rt.delve = {} as never): with rt.nextVisitAt = 0 and idle adventurers in town (as tests/firsthours2.test.ts "adventurers at the places"), placesSimTick raises rt.visits; with a and b both below it does not', () => {
    const g = fresh();
    g.sim.catchUp(1800);
    const a = g.actor;
    const b = second(g);
    const on = g.s.agents.filter((x) => x.online);
    expect(on.length).toBeGreaterThan(0);
    const rt = placesRuntime(g);
    const tryVisit = () => {
      for (const x of on) {
        x.task = { kind: 'idle', until: g.now + 9999 };
        g.sim.rt.get(x.id)!.path = [];
        x.x = TOWN_X + 0.5;
        x.y = TOWN_Y + 0.5;
      }
      rt.nextVisitAt = 0;
      const n = rt.visits;
      placesSimTick(g);
      return rt.visits - n;
    };
    b.rt.delve = {} as never;
    expect(tryVisit()).toBe(1);
    // the acting player below, the other above: still one player up
    b.rt.delve = null;
    a.rt.delve = {} as never;
    expect(tryVisit()).toBe(1);
    b.rt.delve = {} as never;
    expect(tryVisit()).toBe(0);
  });
});
