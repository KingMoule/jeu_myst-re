// The residents' words about their eight quests (docs/design/town/quests2.md §4, §7, ticket T5): when each trigger comes
// true, what is said after a press, and the names the town writes down. The quests here are small made-up ones under the
// real ids: their rows are data of their own, and nothing below rests on them.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hash2 } from '../src/core/rng';
import { QUEST, QUESTS, REALM_QUEST, type QuestDef } from '../src/data/quests';
import { VALE_QUESTS } from '../src/data/questvale';
import { VALE2_QUESTS } from '../src/data/questvale2';
import { FAR_QUESTS } from '../src/data/questfar';
import { WEB_QUESTS } from '../src/data/questweb';
import { LINES, type Bank } from '../src/data/townlines';
import { PERSON, type SeatId } from '../src/data/townsfolk';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { OPS, opArgs, type OpDef } from '../src/game/ops';
import { abandon, accept, claim, newQuestSave, questStatus } from '../src/game/quests';
import { realmDay } from '../src/game/ruins';
import { exportSave, newGame } from '../src/game/save';
import { townAnswer } from '../src/game/townanswers';
import { fill, greet, type Memory } from '../src/game/townvoice';
import { SHOW_MS, deskOf } from '../src/ui/townsfolk';
import { peopled } from './r2live-kit';

const EIGHT: [id: string, seat: SeatId, steps: number][] = [
  ['q_no_name', 'courier', 2], ['q_fair_day', 'trader', 6], ['q_old_patient', 'apothecary', 2], ['q_left_over', 'vault_clerk', 7],
  ['q_twenty_three', 'innkeeper', 1], ['q_truer_note', 'smith', 7], ['q_three_answers', 'registrar', 3], ['q_tibs_list', 'gate_wardens', 8],
];

const made = (id: string, seat: SeatId, steps: number): QuestDef => ({
  id, kind: 'chain', title: id, giver: { person: seat }, band: [1, 9],
  steps: Array.from({ length: steps }, () => ({ text: 'Look.', sys: 'hearth', goal: { act: 'use', id: 'gw_lookout', n: 1 }, mark: 'none' }) as QuestDef['steps'][number]),
  reward: { gold: 10 }, journal: 'Done.',
});
const MADE = EIGHT.map((x) => made(...x));
/** Ressa's one step: an answer among others, at Night, with a stew in hand. */
MADE[4].steps = [{
  text: 'Who is the place for?', sys: 'hearth', goal: { act: 'talk', id: 'innkeeper', n: 1, extra: 'here' },
  choices: [{ id: 'baby', label: 'The baby.' }, { id: 'here', label: 'The one who was here.' }],
  when: { part: ['Night'] }, holding: [{ id: 'food_rootstew', qty: 1 }], take: true, miss: { answer: 'No.', time: 'Later.', items: 'Nothing.' }, mark: 'none',
}];
/** One given at a station, not by a person. */
const PLAIN: QuestDef = { ...made('q_test_plain', 'trader', 1), giver: { station: 'hearth' } };

const before = { list: [...QUESTS], one: new Map<string, [QuestDef | undefined, QuestDef | undefined]>() };
beforeAll(() => {
  // (without the threads' quests and those round the walls, which the same people offer: tests/questweb.test.ts, questvale.test.ts)
  const all = [...MADE, PLAIN];
  // (first in the list: a resident offers theirs before any other of their own)
  QUESTS.splice(0, QUESTS.length, ...all, ...before.list.filter((d) => ![...all, ...WEB_QUESTS, ...VALE_QUESTS, ...VALE2_QUESTS, ...FAR_QUESTS].some((x) => x.id === d.id)));
  for (const d of all) {
    before.one.set(d.id, [QUEST[d.id], REALM_QUEST[d.id]]);
    QUEST[d.id] = REALM_QUEST[d.id] = d;
  }
});
afterAll(() => {
  QUESTS.splice(0, QUESTS.length, ...before.list);
  for (const [id, [solo, realm]] of before.one) {
    if (solo) QUEST[id] = solo;
    else delete QUEST[id];
    if (realm) REALM_QUEST[id] = realm;
    else delete REALM_QUEST[id];
  }
});

const T0 = 1_800_000_000_000;
const atPhase = (phase: number) => T0 + Math.round(((phase - dayPhase(T0) + 1) % 1) * DAY_CYCLE_MS);
const NOON = atPhase(0.3);
const NIGHT = atPhase(0.8);

function town(seat: SeatId) {
  const g = peopled(0);
  g.monsters.length = 0;
  g.wallClock = () => NOON;
  g.p.goalsDone = ['gear'];
  g.p.xp.combat = xpForLevel(12);
  g.p.inv.fill(null);
  const at = g.residentAt(PERSON[seat].bodies[0].key)!;
  [g.p.x, g.p.y] = [at.x, at.y];
  return g;
}
const card = (g: Game, seat: SeatId) => townAnswer(g, seat, g.now);
/** The quest triggers that are true on a seat's card. */
const told = (g: Game, seat: SeatId) => Object.keys(card(g, seat).facts).filter((t) => t.startsWith('q_'));
const mem = (): Memory => ({ last: [], once: [] });
const bank = (seat: SeatId, trigger: string) => (LINES[seat] as Record<string, Bank>)[trigger];
/** A trigger's variants as the card prints them. */
const words = (seat: SeatId, trigger: string, g: Game) => bank(seat, trigger).says.split(' / ').map((v) => fill(v, {}, g.p.name)!);
/** What they say on opening, with the card's own facts. */
const open = (g: Game, seat: SeatId, m = mem(), now = 0, day = realmDay(g.now), hash = 0) => greet(seat, card(g, seat).facts, m, now, day, g.p.name, hash);
/** The quest row's button, pressed on the card (no server between: the op runs at once). */
let pageMs = 0;
const press = (g: Game, seat: SeatId, i = 0) => {
  const desk = deskOf(g, seat);
  desk.reply = undefined;
  desk.ask(card(g, seat).quest!, i, (pageMs += 1000));
  return desk.reply as { did: string; slots?: object } | undefined;
};
const ready = (g: Game, id: string) => {
  expect(accept(g, id)).toBe(true);
  g.p.quests!.a[id].s = QUEST[id].steps.length;
};
const claimOp = (g: Game, id: string) => {
  const def = OPS.questClaim as OpDef;
  return def.ok!(def.run(g, ...opArgs(def, [id], g)!));
};

describe('each of the eight: ask, end, done', () => {
  for (const [id, seat] of EIGHT)
    it(id, () => {
      const g = town(seat);
      expect(card(g, seat).quest!.acts[0]).toMatchObject({ op: 'questAccept', args: [id] });
      expect(told(g, seat)).toEqual([`${id}_ask`]);
      expect(open(g, seat)).toEqual(words(seat, `${id}_ask`, g)[0]);

      expect(accept(g, id)).toBe(true);
      expect(told(g, seat)).toEqual([]);
      g.p.quests!.a[id].s = QUEST[id].steps.length;
      expect(told(g, seat)).toEqual([]);

      const reply = press(g, seat)!;
      expect([questStatus(g, id), reply.did]).toEqual(['done', `${id}_end`]);
      expect(greet(seat, { [reply.did]: {} }, mem(), 0, 1, g.p.name, 0, reply.did)).toEqual(words(seat, `${id}_end`, g)[0]);
      expect(g.s.town!.thanks![id]).toEqual({ n: 1, names: [g.p.name] });

      expect(told(g, seat)).toEqual([`${id}_done`]);
      // both of the two, in among everything else that is true of them: a second word in the same minute is their hook
      const two = words(seat, `${id}_done`, g).map((l) => JSON.stringify(l));
      const said = new Set<string>();
      const m = mem();
      for (let day = 1; day <= 24; day++) {
        const at = day * 1_000_000;
        // (the card's own hash, no dice; the habit's variant waits for a day whose first line was not one)
        for (const k of [0, 1]) said.add(JSON.stringify(open(g, seat, m, at + k * 1000, day, (hash2(day, k, 0) * 0x100000000) >>> 0)));
      }
      for (const line of two) expect(said).toContain(line);
    });

  it('nothing is said of a quest neither offered, taken nor done', () => {
    for (const [, seat] of EIGHT) {
      const g = town(seat);
      g.p.xp.combat = 0;
      g.p.goalsDone = [];
      expect(told(g, seat), seat).toEqual([]);
    }
  });
});

describe("Tib's list, a step at a time", () => {
  const id = 'q_tibs_list';
  const seat = 'gate_wardens';
  it('the line of the last step done, one at a time, each once; none before the first or after the last', () => {
    const g = town(seat);
    accept(g, id);
    const m = mem();
    for (let s = 0; s <= 8; s++) {
      g.p.quests!.a[id].s = s;
      const on = s >= 1 && s <= 7;
      expect(told(g, seat), `step ${s}`).toEqual(on ? [`${id}_${s}`] : []);
      if (!on) continue;
      expect(open(g, seat, m, s * 1_000_000)).toEqual(words(seat, `${id}_${s}`, g)[0]);
      expect(open(g, seat, m, s * 1_000_000 + 100_000)).not.toEqual(words(seat, `${id}_${s}`, g)[0]);
    }
  });
  it('set aside, no step is spoken of', () => {
    const g = town(seat);
    accept(g, id);
    g.p.quests!.a[id].s = 3;
    abandon(g, id);
    expect(told(g, seat)).toEqual([`${id}_ask`]);
  });
});

describe("Ressa's answer", () => {
  const id = 'q_twenty_three';
  const seat = 'innkeeper';
  it('the quest\'s own words for a wrong one, a wrong hour or empty hands, hers when it is taken', () => {
    const g = town(seat);
    accept(g, id);
    const run = () => g.p.quests!.a[id].s;
    // (what the card is told, `Game.toast` with its speaker)
    const heard: unknown[][] = [];
    g.on('toast', (...a: unknown[]) => void (a[2] && heard.push([a[0], a[2], a[3]])));
    expect([press(g, seat, 0), run()]).toEqual([undefined, 0]);
    expect([press(g, seat, 1), run()]).toEqual([undefined, 0]);
    g.wallClock = () => NIGHT;
    expect([press(g, seat, 1), run()]).toEqual([undefined, 0]);
    expect(heard).toEqual(['No.', 'Nothing.', 'Nothing.'].map((t) => [t, seat, id]));
    addMat(g.p.inv, 'food_rootstew', 1);
    expect([press(g, seat, 0), run()]).toEqual([undefined, 0]);
    expect([press(g, seat, 1)?.did, run()]).toEqual([`${id}_yes`, 1]);
    expect(greet(seat, { [`${id}_yes`]: {} }, mem(), 0, 1, g.p.name, 0, `${id}_yes`)).toEqual(words(seat, `${id}_yes`, g)[0]);
    expect(press(g, seat)!.did).toBe(`${id}_end`);
  });
  it("the same on a realm's page, where the answer comes later than the press", () => {
    const g = town(seat);
    accept(g, id);
    g.wallClock = () => NIGHT;
    addMat(g.p.inv, 'food_rootstew', 1);
    g.remoteOp = () => 'ok';
    const desk = deskOf(g, seat);
    const yes = (t: number) => {
      g.emit('op', 'townTalk', true, undefined, undefined, 0);
      desk.tick(t);
    };
    desk.ask(card(g, seat).quest!, 0, 1000);
    expect(desk.reply).toBeUndefined();
    yes(1100);
    desk.tick(1100 + SHOW_MS);
    expect(desk.reply).toBeUndefined();
    desk.ask(card(g, seat).quest!, 1, 5000);
    // (the realm's state arrives, then its yes)
    g.p.quests!.a[id].s = 1;
    yes(5100);
    expect(desk.reply).toEqual({ did: `${id}_yes`, slots: {} });
  });
});

describe('the town writes the name down', () => {
  it('once a claim, however often the op comes', () => {
    const g = town('courier');
    ready(g, 'q_no_name');
    expect(claimOp(g, 'q_no_name')).toBeNull();
    expect(claimOp(g, 'q_no_name')).toBe('refused');
    expect(claim(g, 'q_no_name')).toBe(false);
    expect(g.s.town!.thanks).toEqual({ q_no_name: { n: 1, names: [g.p.name] } });
  });
  it("not for a quest that is no resident's", () => {
    const g = town('trader');
    ready(g, PLAIN.id);
    expect(claim(g, PLAIN.id)).toBe(true);
    expect(g.s.town?.thanks).toBeUndefined();
  });
  it('never in the solo game', () => {
    const solo = new Game(newGame('T', 4242), 4242);
    solo.p.goalsDone = ['gear'];
    solo.p.quests = { ...newQuestSave(), a: { q_no_name: { s: 2, c: 0, t: 0 } } };
    const town0 = JSON.stringify(solo.s.town);
    expect(claim(solo, 'q_no_name')).toBe(true);
    expect(JSON.stringify(solo.s.town)).toBe(town0);
    expect(exportSave(solo.s)).not.toContain('thanks');
  });
});
