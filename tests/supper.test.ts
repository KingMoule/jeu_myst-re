// The supper at dusk (docs/design/town/people.md §8, ticket B2-5). `peopled(20)`; the bodies' side is a stub: g.sim.folk.sup = (ids, until) => ...
import { describe, expect, it } from 'vitest';
import { POT_BOON } from '../src/data/townsfolk';
import { SOLO_REF } from '../src/game/actor';
import { realmDay } from '../src/game/ruins';
import { holdSupper, noteGiver, serveSupper, supperWords, type SupperFolk } from '../src/game/supper';
import { BOWL, SUPPER_KEPT, residentsTown, type SupperWire } from '../src/game/townkit';
import { markGive, newTown } from '../src/game/townwork';
import { peopled } from './r2live-kit';
import { FakeBand } from './band-kit';

const DOOR = { x: 500.5, y: 600.5 };

/** Twenty adventurers, all online in the middle of the town; an empty town record; what `sup` was told. */
function supper() {
  const g = peopled(20);
  const t = residentsTown(g)!;
  for (const a of g.s.agents) Object.assign(a, { online: true, x: t.x, y: t.y });
  const sent: [string[], number][] = [];
  (g.sim.folk as unknown as SupperFolk).sup = (ids, until) => void sent.push([[...ids], until]);
  const town = (g.s.town = newTown());
  const agents = g.s.agents;
  const give = (n: number) => agents.slice(0, n).forEach((a) => noteGiver(town, a.id, a.name));
  const toasts: string[] = [];
  g.on('toast', (text: string) => toasts.push(text));
  /** The player gave, stands `far` tiles from the door and has not eaten. */
  const atDoor = (far = 10) => {
    Object.assign(g.p, { x: DOOR.x + far, y: DOOR.y });
    noteGiver(town, SOLO_REF, g.p.name);
  };
  return { g, t, town, agents, sent, give, toasts, atDoor };
}

describe('who gave', () => {
  it('each once, in the order they gave; the 41st pushes the first off; a gift to a mark is not noted', () => {
    const town = newTown();
    noteGiver(town, 'a1', 'Ann');
    noteGiver(town, 'p:bo', 'Bo');
    noteGiver(town, 'a1', 'Ann');
    expect(town.supper!.givers).toEqual([['a1', 'Ann'], ['p:bo', 'Bo']]);
    for (let i = 3; i <= SUPPER_KEPT + 1; i++) noteGiver(town, `a${i}`, `N${i}`);
    expect(town.supper!.givers).toHaveLength(SUPPER_KEPT);
    expect(town.supper!.givers[0]).toEqual(['p:bo', 'Bo']);
    expect(town.supper!.givers[SUPPER_KEPT - 1]).toEqual([`a${SUPPER_KEPT + 1}`, `N${SUPPER_KEPT + 1}`]);

    const marked = newTown();
    expect(markGive(marked, 'gate', 3, 'Ann', false, 1)).toBe(3);
    expect(marked.supper).toBeUndefined();
  });

  it('a damaged record is put right, never thrown', () => {
    const town = newTown();
    town.supper = { dusk: NaN, givers: [null, ['a1'], ['a2', 'Bea']] } as never;
    noteGiver(town, 'a3', 'Cid');
    expect(town.supper).toEqual({ dusk: -1, givers: [['a2', 'Bea'], ['a3', 'Cid']] });
    town.supper = 'soup' as never;
    noteGiver(town, 'a3', 'Cid');
    expect(town.supper).toEqual({ dusk: -1, givers: [['a3', 'Cid']] });
  });
});

describe('holdSupper', () => {
  it('24 bowls: look 2, 12 guests of 15 givers; 23: look 1, 6 guests; 4: look 0, 2 guests; 0 bowls and no giver: { at, look: 0, names: [] }, nobody is sent', () => {
    const { g, town, give, sent } = supper();
    give(15);
    let dusk = 0;
    for (const [bowls, look, guests] of [[24, 2, 12], [23, 1, 6], [4, 0, 2]] as const) {
      town.pot.pts = bowls * BOWL;
      const s = holdSupper(g, ++dusk, 1000)!;
      expect([s.look, sent.at(-1)![0].length, s.names.length]).toEqual([look, guests, Math.min(guests, 6)]);
    }
    delete town.supper;
    town.pot.pts = 0;
    sent.length = 0;
    expect(holdSupper(g, ++dusk, 1000)).toEqual({ at: 1000, look: 0, names: [] });
    expect(sent).toEqual([]);
    expect(holdSupper(g, dusk, 1000)).toBeNull();
  });

  it("players in the game come first; a giver offline, out of town or out with a player is neither sent nor named; six names at most; sup gets adventurers' ids only and at + 300", () => {
    const { g, town, agents, give, sent } = supper();
    town.pot.pts = 24 * BOWL;
    give(10);
    noteGiver(town, 'p:gone', 'Gone');
    noteGiver(town, SOLO_REF, g.p.name);
    agents[0].online = false;
    agents[1].x += 1000;
    g.sim.band = new FakeBand(agents[2]);
    const s = holdSupper(g, 1, 1000)!;
    expect(s.names).toEqual([g.p.name, ...agents.slice(3, 8).map((a) => a.name)]);
    expect(sent).toEqual([[agents.slice(3, 10).map((a) => a.id), 1300]]);
  });

  it('the same Dusk again (a restart): null; the next: held; a gift between the start and the reading is of this supper', () => {
    const { g, town, give, toasts, atDoor } = supper();
    town.pot.pts = 5 * BOWL;
    give(1);
    expect(holdSupper(g, 7, 1000)).not.toBeNull();
    g.s.town = JSON.parse(JSON.stringify(town));
    expect(holdSupper(g, 7, 1000)).toBeNull();
    expect(holdSupper(g, 6, 1000)).toBeNull();
    Object.assign(g.p, { x: DOOR.x, y: DOOR.y });
    noteGiver(g.s.town!, SOLO_REF, g.p.name);
    serveSupper(g, DOOR);
    expect(toasts).toHaveLength(1);
    atDoor();
    expect(holdSupper(g, 8, 3000)).not.toBeNull();
  });
});

describe('serveSupper', () => {
  it("a player who gave, 10 tiles from the door, no bowl today: 24 points leave the pot, bowl = today, the boon lasts 2400 s; 11 tiles: nothing; who had today's bowl: nothing, and their boon keeps its end", () => {
    const { g, town, toasts, atDoor } = supper();
    town.pot.pts = 3 * BOWL;
    atDoor(11);
    serveSupper(g, DOOR);
    expect([town.pot.pts, g.p.town, toasts]).toEqual([3 * BOWL, undefined, []]);

    atDoor();
    serveSupper(g, DOOR);
    expect([town.pot.pts, g.p.town]).toEqual([2 * BOWL, { bowl: realmDay(g.now) }]);
    expect(g.p.tonics).toEqual([{ id: POT_BOON, until: g.now + 2400 }]);
    expect(toasts).toEqual(['You put in, and you came. Your bowl lasts forty minutes.']);

    g.p.tonics = [{ id: POT_BOON, until: g.now + 50 }];
    atDoor();
    serveSupper(g, DOOR);
    expect([town.pot.pts, toasts.length]).toEqual([2 * BOWL, 1]);
    expect(g.p.tonics).toEqual([{ id: POT_BOON, until: g.now + 50 }]);
  });

  it('an empty pot: no bowl, no toast; after it the givers are empty and dusk is kept', () => {
    const { g, town, toasts, give, atDoor } = supper();
    town.pot.pts = BOWL - 1;
    give(2);
    atDoor();
    holdSupper(g, 4, 1000);
    serveSupper(g, DOOR);
    expect([town.pot.pts, g.p.town, toasts]).toEqual([BOWL - 1, undefined, []]);
    expect(town.supper).toEqual({ dusk: 4, givers: [] });
  });

  it('three Dusks in one realm day with a gift at each: one bowl', () => {
    const { g, town, atDoor } = supper();
    town.pot.pts = 5 * BOWL;
    g.s.time = 86_400;
    for (let dusk = 1; dusk <= 3; dusk++) {
      atDoor();
      holdSupper(g, dusk, g.now);
      serveSupper(g, DOOR);
      g.s.time += 2160;
    }
    expect(town.pot.pts).toBe(4 * BOWL);
  });
});

describe('supperWords (slots of 12 s, a Dusk that began at 1003)', () => {
  const names = ['A', 'B', 'C', 'D', 'E'];
  const said = (s: SupperWire | undefined, from = 1056, to = 1128) => Array.from({ length: (to - from) / 12 + 1 }, (_, i) => supperWords(s, from + 12 * i, 12));

  it('5 names: nothing before 1068; the slot of 1068 table (1, 2), 1080 table (3, 4), 1092 one (5), 1104 full / half / small by the look, then null', () => {
    const read = [null, { table: { who: 'A', who2: 'B' } }, { table: { who: 'C', who2: 'D' } }, { one: { who: 'E' } }];
    for (const [look, word] of [[2, 'full'], [1, 'half'], [0, 'small']] as const) expect(said({ at: 1003, look, names })).toEqual([...read, { [word]: {} }, null, null]);
  });

  it('no name: the slot of 1068 says the evening; no supper: null; no line names a guest twice', () => {
    expect(said({ at: 1003, look: 0, names: [] })).toEqual([null, { small: {} }, null, null, null, null, null]);
    expect(said(undefined).every((f) => f === null)).toBe(true);
    const six = said({ at: 1003, look: 2, names: [...names, 'F'] }).flatMap((f) => Object.values(f ?? {}).flatMap((slots) => Object.values(slots!)));
    expect(six).toEqual([...names, 'F']);
  });
});
