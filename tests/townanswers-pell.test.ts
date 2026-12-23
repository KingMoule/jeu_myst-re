// Pell in the town (docs/design/town/people.md §8, §10, ticket B2-13): where he stands, his card, his words, his bubble.
import { beforeAll, describe, expect, it } from 'vitest';
import { QUEST, QUESTS, REALM_QUEST } from '../src/data/quests';
import { TOWN_QUESTS } from '../src/data/questtown';
import { LINES, type Bank } from '../src/data/townlines';
import { SEATS, TOWNSFOLK } from '../src/data/townsfolk';
import { BRINDLEHOLLOW as plan } from '../src/data/towns/brindlehollow';
import type { XY } from '../src/data/towns/types';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { hearRiddle, townEvents } from '../src/render/townspeech';
import { addMat } from '../src/game/inventory';
import { OPS, opArgs, opAt, type OpDef } from '../src/game/ops';
import { accept } from '../src/game/quests';
import { townOf } from '../src/game/realm/town';
import { townWays } from '../src/game/realm/townways';
import { RUIN_DAY, realmDay } from '../src/game/ruins';
import { townAnswer } from '../src/game/townanswers';
import { pell, weighAct, weighReply } from '../src/game/townanswers/pell';
import { NEWS_LIFE, WEIGH_COST, WEIGH_MAT, type CardAct } from '../src/game/townkit';
import { greet } from '../src/game/townvoice';
import { peopled } from './r2live-kit';

beforeAll(() => {
  for (const d of TOWN_QUESTS) {
    if (!QUESTS.includes(d)) QUESTS.push(d);
    QUEST[d.id] = REALM_QUEST[d.id] = d;
  }
});

const T0 = 1_800_000_000_000;
const atPhase = (phase: number) => T0 + Math.round(((phase - dayPhase(T0) + 1) % 1) * DAY_CYCLE_MS);
const NOON = atPhase(0.3);
const NIGHT = atPhase(0.8);
const NOTHING = { place: '', part: '', item: '' };

function town(wall = NOON) {
  const g = peopled(0);
  g.monsters.length = 0;
  g.wallClock = () => wall;
  g.p.goalsDone = ['gear'];
  g.p.xp.combat = xpForLevel(12);
  g.p.inv.fill(null);
  return g;
}
/** The button as the server runs it: null done, else why not. */
function press(g: ReturnType<typeof town>, act: CardAct) {
  const def = OPS[act.op as 'weigh'] as OpDef;
  const args = opArgs(def, act.args, g);
  return !args ? 'bad' : !opAt(def, g) ? 'range' : def.ok!(def.run(g, ...args));
}

describe('his place', () => {
  const { work, rain, dusk } = plan.seats.registrar;
  const doors = [...plan.plots.flatMap((p) => (p.service && p.door ? [p.door] : [])), ...plan.props.flatMap((p) => (p.stand ? [p.stand] : []))];

  it('two tiles from every counter and stand; by Day and at Dusk off every way between the well, the gates and the counters', () => {
    const t = townOf(plan.hub)!;
    const from: XY[] = [plan.meet.well, plan.arrive, ...plan.gates.filter((g) => !g.shut).map((g): XY => [g.at[0], g.at[1]]), ...doors];
    const near = (p: XY, a: XY, b: XY) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
    };
    for (const at of [...work, rain, ...dusk]) for (const d of doors) expect(Math.max(Math.abs(d[0] - at[0]), Math.abs(d[1] - at[1])), `${at} ${d}`).toBeGreaterThanOrEqual(2);
    const least = new Map([...work, ...dusk].map((p) => [p, Infinity]));
    for (const a of from)
      for (const d of doors) {
        const mid: [number, number][] = [];
        townWays(t).lead(a[0], a[1], d[0], d[1], 0, 0, mid);
        const pts: XY[] = [a, ...mid, d];
        for (let i = 1; i < pts.length; i++) for (const [p, was] of least) least.set(p, Math.min(was, near(p, pts[i - 1], pts[i])));
      }
    for (const [p, d] of least) expect(d, `${p}`).toBeGreaterThan(0.8);
  });
  it('clicked and spoken to at noon; at home by Night, his desk open all the same', () => {
    const g = town();
    const at = g.residentAt('registrar')!;
    expect(g.residentUnder(at.x, at.y - 0.5)).toEqual({ seat: 'registrar', key: 'registrar' });
    [g.p.x, g.p.y] = [at.x, at.y + 2];
    expect(g.nearPerson('registrar')).toBe(true);
    g.wallClock = () => NIGHT;
    expect(g.residentAt('registrar')).toBeNull();
    const hall = g.world.stations.find((s) => s.id === TOWNSFOLK.registrar.station)!;
    [g.p.x, g.p.y] = [hall.x + 0.5, hall.y + 0.5];
    expect([g.nearSeat('registrar'), g.nearPerson('registrar')]).toEqual([true, false]);
  });
});

describe('his card', () => {
  it('nothing to weigh: no row, the honest line; a riddle that is done is still a riddle carried', () => {
    const g = town();
    expect(pell(g, g.now)).toMatchObject({ rows: [], facts: { noRiddle: {} } });
    const m = townAnswer(g, 'registrar', g.now);
    expect([m.name, m.question, m.station, m.quest?.id]).toEqual(['Archivist Pell', 'Am I close?', 'guildhall', 'q_light_owed']);
    accept(g, 'q_light_owed');
    g.p.quests!.a.q_light_owed.s = QUEST.q_light_owed.steps.length;
    expect(pell(g, g.now).rows).toEqual([]);
    expect(pell(g, g.now).facts).not.toHaveProperty('noRiddle');
  });
  it('a row a riddle with the last count and never a fact; free, then two Dim Essence, then free the next day', () => {
    const g = town();
    accept(g, 'q_light_owed');
    const hall = g.world.stations.find((s) => s.id === 'guildhall')!;
    [g.p.x, g.p.y] = [hall.x + 0.5, hall.y + 0.5];
    const guess = { place: 'The Old Lookout', part: 'Dusk', item: '' };
    expect(pell(g, g.now).rows).toEqual([{ id: 'weigh:q_light_owed', icon: '⚖️', text: 'A Light Owed: what do you make of it?' }]);
    expect(pell(g, g.now).facts).toHaveProperty('free');
    expect(weighAct(g, 'q_light_owed', NOTHING, g.now).why).toBe('Name a place, an hour or a thing first.');
    const first = weighAct(g, 'q_light_owed', guess, g.now);
    expect(first).toEqual({ act: { label: 'Weigh it', op: 'weigh', args: ['q_light_owed', 'The Old Lookout', 'Dusk', ''] } });
    expect(press(g, first.act)).toBeNull();

    const after = pell(g, g.now);
    expect(after.rows[0].sub).toBe('Last weighed: 2 are right, and there is more to find.');
    expect(after.facts).toMatchObject({ price: { qty: WEIGH_COST, mat: WEIGH_MAT } });
    expect(after.facts).not.toHaveProperty('free');
    for (const f of QUEST.q_light_owed.facts!) expect(JSON.stringify(after)).not.toContain(f.v);
    const second = weighAct(g, 'q_light_owed', guess, g.now);
    expect([second.act.label, second.why]).toEqual(['Weigh it · 2 Dim Essences', 'Another today costs 2 Dim Essences. You do not carry that.']);
    expect(press(g, second.act)).toBe('missing');
    addMat(g.p.inv, WEIGH_MAT, 2);
    expect(weighAct(g, 'q_light_owed', guess, g.now).why).toBeUndefined();
    expect(press(g, { ...second.act, args: ['q_light_owed', 'The Old Lookout', 'Dusk', 'Tallow Taper'] })).toBeNull();
    expect(pell(g, g.now).rows[0].sub).toBe('Last weighed: all of it is right.');
    g.s.time = (realmDay(g.now) + 1) * RUIN_DAY + 1;
    expect(weighAct(g, 'q_light_owed', guess, g.now).act.label).toBe('Weigh it');
  });
  it('the count in his words, and a title once', () => {
    const say = (right: number, all: 0 | 1) => {
      const { did, slots } = weighReply(right, all);
      return greet('registrar', { [did]: slots }, { last: [], once: [] }, 0, 1, 'Maelis', 0, did)[0].text;
    };
    expect([say(0, 0), say(1, 0), say(2, 0), say(2, 1)]).toEqual([
      'None of it, Maelis. Boldly done, all the same.', 'One is right. You looked pleased at the wrong moment.',
      '2 are right, Maelis. Note: I shall not say which.', 'All of it. The place is not in this room, so why are you?',
    ]);
    const g = town();
    accept(g, 'q_light_owed');
    Object.assign(g.p.quests!, { titles: ['Ringkeeper'], title: 'Ringkeeper' });
    const mem = { last: [], once: [] };
    const { facts } = pell(g, g.now);
    expect(greet('registrar', facts, mem, 0, 1, 'Maelis', 0)[0].text).toBe('Maelis, called Ringkeeper. Entered. The ink is good for a century.');
    expect(greet('registrar', facts, mem, 100_000, 1, 'Maelis', 0)[0].text).toContain('free');
  });
  it('every reply of his bank comes true somewhere', () => {
    const made = new Set(['all', 'some', 'one', 'none', 'title', 'noRiddle', 'closed', 'free', 'price', 'greyrun', 'hour', 'dusk']);
    // (his quest of quests2.md: the lines are in, ticket T5 makes them true)
    for (const part of ['ask', 'end', 'done']) made.add(`q_three_answers_${part}`);
    expect(Object.entries(LINES.registrar).filter(([, b]) => (b as Bank).kind === 'r').map(([t]) => t).sort()).toEqual([...made].sort());
    expect(SEATS[SEATS.length - 1]).toBe('registrar');
  });
});

describe('his bubble', () => {
  it('for ten minutes after the page hears that an adventurer answered the riddle, and never from an older one', () => {
    const g = town();
    const his = () => townEvents(g, g.now).filter((e) => e.tellers.some((t) => t.seat === 'registrar'));
    hearRiddle(g);
    hearRiddle(g);
    expect(his()).toEqual([]);
    g.emit('questRealm', 'other');
    expect(his()).toEqual([]);
    g.emit('questRealm', 'solve', 'week');
    expect(his()).toEqual([{ key: 'riddle', tellers: [{ seat: 'registrar', facts: { weekDone: {} } }] }]);
    g.s.time += NEWS_LIFE;
    expect(his()).toEqual([]);
  });
});
