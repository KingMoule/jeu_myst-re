// Pell's scales (docs/design/town/people.md §8, ticket B2-6). The riddles are the game's own (data/quests.ts, data/questtown.ts, notices.ts).
import { beforeAll, describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { PLACE } from '../src/data/places';
import { QUEST, QUESTS, REALM_QUEST, type Fact, type QuestDef } from '../src/data/quests';
import { TOWN_QUESTS } from '../src/data/questtown';
import { PERSON } from '../src/data/townsfolk';
import { xpForLevel } from '../src/data/skills';
import { mine } from '../src/game/actor';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { weekRiddle } from '../src/game/notices';
import { OPS, opArgs, opAt, type OpDef } from '../src/game/ops';
import { ensurePlaces } from '../src/game/places';
import { abandon, accept } from '../src/game/quests';
import { RUIN_DAY, realmDay } from '../src/game/ruins';
import { exportSave, importSave } from '../src/game/save';
import { WEIGH_COST, WEIGH_MAT } from '../src/game/townkit';
import { PLACES_AT_LARGE, weigh, weighLists, weighable, weighed, type Guess } from '../src/game/weigh';
import { peopled } from './r2live-kit';

beforeAll(() => {
  for (const d of TOWN_QUESTS) {
    if (!QUESTS.includes(d)) QUESTS.push(d);
    QUEST[d.id] = REALM_QUEST[d.id] = d;
  }
});

const riddle = (facts: Fact[]): QuestDef => ({ id: 'q_test_scales', kind: 'riddle', title: 'Scales', giver: { tale: true }, band: [1, 9], steps: [], reward: {}, journal: '', facts });
const guess = (place = '', part = '', item = ''): Guess => ({ place, part, item });
const LIGHT = guess('The Old Lookout', 'Dusk', 'Tallow Taper');
const WRONG = guess("Wayfarer's Cairn", 'Night', 'Pine Log');
/** The names a riddle's own facts give, the first of each weighed kind. */
const own = (def: QuestDef): Guess => {
  const v = (kind: Fact['kind']) => def.facts?.find((f) => f.kind === kind)?.v ?? '';
  return guess(v('place'), v('part'), v('item'));
};

/** The capital, the Questbook open, "A Light Owed" running, empty bags. */
function town() {
  const g = peopled(0);
  g.monsters.length = 0;
  g.p.goalsDone = ['gear'];
  g.p.xp.combat = xpForLevel(12);
  g.p.inv.fill(null);
  g.p.stash.fill(null);
  expect(accept(g, 'q_light_owed')).toBe(true);
  const hall = g.world.stations.find((s) => s.id === PERSON.registrar.station)!;
  [g.p.x, g.p.y] = [hall.x + 0.5, hall.y + 0.5];
  return g;
}
/** As server/realm.ts `runOp`: null when done, else the refusal code. */
function op(g: Game, ...raw: unknown[]): string | null {
  const def = OPS.weigh as OpDef;
  const args = opArgs(def, raw, g);
  if (!args) return 'bad';
  if (!opAt(def, g)) return 'range';
  return def.ok!(def.run(g, ...args));
}
const ask = (g: Game, x: Guess, quest = 'q_light_owed') => op(g, quest, x.place, x.part, x.item);
const snap = (g: Game) => JSON.stringify([g.p.inv, g.p.town, g.s.ledger.matOut, g.p.gold]);
const nextDay = (g: Game) => void (g.s.time = (realmDay(g.now) + 1) * RUIN_DAY + 1);

describe('weighed', () => {
  it('a riddle of a place, a part and an item: each of the 27 combinations of right, wrong and unnamed gives the right count, and `all` only for the three right', () => {
    const def = riddle([{ kind: 'place', v: 'The Old Lookout' }, { kind: 'part', v: 'Dusk' }, { kind: 'item', v: 'Tallow Taper' }]);
    const places = ['The Old Lookout', "Wayfarer's Cairn", ''];
    const parts = ['Dusk', 'Night', ''];
    const items = ['Tallow Taper', 'Pine Log', ''];
    let n = 0;
    for (let a = 0; a < 3; a++)
      for (let b = 0; b < 3; b++)
        for (let c = 0; c < 3; c++, n++) {
          const right = [a, b, c].filter((x) => x === 0).length;
          expect(weighed(def, guess(places[a], parts[b], items[c])), `${a}${b}${c}`).toEqual({ right, all: right === 3 });
        }
    expect(n).toBe(27);
  });

  it('q_light_owed: Dusk is one fact though asked for twice; Linus is never weighed: the lookout, Dusk and the taper are 3 and all', () => {
    const def = QUEST.q_light_owed;
    expect(weighed(def, LIGHT)).toEqual({ right: 3, all: true });
    expect(weighed(def, guess('', 'Dusk'))).toEqual({ right: 1, all: false });
    expect(weighed(def, guess('Linus Thrupp', 'Linus Thrupp', 'Linus Thrupp'))).toEqual({ right: 0, all: false });
  });

  it('a riddle with two places: either name is right; a riddle with no item: a place and a part right are all', () => {
    const two = QUEST.q_sleepers_count;
    for (const place of ['A Weighted Page', 'Hollow Stair']) expect(weighed(two, guess(place))).toEqual({ right: 1, all: true });
    const bare = riddle([{ kind: 'place', v: 'The Old Lookout' }, { kind: 'part', v: 'Dusk' }, { kind: 'who', v: 'Linus Thrupp' }]);
    expect(weighed(bare, guess('The Old Lookout', 'Dusk'))).toEqual({ right: 2, all: true });
    expect(weighed(bare, LIGHT)).toEqual({ right: 2, all: true });
    expect(weighed(bare, guess('The Old Lookout', '', 'Tallow Taper'))).toEqual({ right: 1, all: false });
  });

  it('every riddle of QUESTS, TOWN_QUESTS and the week can be found: naming its own facts gives all', () => {
    const g = peopled(0);
    const weeks = Array.from({ length: 60 }, (_, w) => weekRiddle(g, w)?.def).filter((d): d is QuestDef => !!d);
    expect(weeks.length).toBeGreaterThan(20);
    const riddles = [...new Set([...QUESTS, ...TOWN_QUESTS])].filter((d) => d.kind === 'riddle');
    expect(riddles.length).toBeGreaterThan(5);
    for (const d of [...riddles, ...weeks]) {
      const kinds = new Set(d.facts!.map((f) => f.kind).filter((k) => k === 'place' || k === 'part' || k === 'item'));
      expect(kinds.size, d.id).toBeGreaterThan(0);
      expect(weighed(d, own(d)), d.id).toEqual({ right: kinds.size, all: true });
    }
  });
});

describe('the op', () => {
  it('the first of the day is free, the second takes 2 Dim Essence (matOut.weigh + 2 x base value), with 1 in the bags "missing" and nothing changes; the next day free again', () => {
    const g = town();
    const before = g.s.ledger.matOut?.weigh ?? 0;
    expect(ask(g, WRONG)).toBeNull();
    expect(g.p.town!.weigh).toEqual({ day: realmDay(g.now), said: ['q_light_owed', 0, 0] });
    expect(g.s.ledger.matOut?.weigh ?? 0).toBe(before);

    addMat(g.p.inv, WEIGH_MAT, 1);
    const short = snap(g);
    // (right or wrong, the same refusal)
    for (const x of [LIGHT, WRONG]) expect(ask(g, x)).toBe('missing');
    expect(snap(g)).toBe(short);

    addMat(g.p.inv, WEIGH_MAT, 4);
    expect(ask(g, LIGHT)).toBeNull();
    expect(countMat(g.p.inv, WEIGH_MAT)).toBe(3);
    expect(g.s.ledger.matOut!.weigh).toBe(before + WEIGH_COST * MAT[WEIGH_MAT].baseValue);
    expect(g.p.town!.weigh!.said).toEqual(['q_light_owed', 3, 1]);
    expect(ask(g, WRONG)).toBeNull();
    expect(countMat(g.p.inv, WEIGH_MAT)).toBe(1);
    expect(g.s.ledger.matOut!.weigh).toBe(before + 2 * WEIGH_COST * MAT[WEIGH_MAT].baseValue);

    // a restart gives no second free one
    g.p.town = importSave(exportSave(g.s)).player.town;
    expect(g.p.town!.weigh).toEqual({ day: realmDay(g.now), said: ['q_light_owed', 0, 0] });
    expect(ask(g, LIGHT)).toBe('missing');

    nextDay(g);
    expect(ask(g, LIGHT)).toBeNull();
    expect(countMat(g.p.inv, WEIGH_MAT)).toBe(1);
    expect(g.p.town!.weigh).toEqual({ day: realmDay(g.now), said: ['q_light_owed', 3, 1] });
  });

  it('what is sent and saved is [quest, count, 0 or 1]: the record holds none of the facts\' names, whatever was named', () => {
    const g = town();
    const names = QUEST.q_light_owed.facts!.map((f) => f.v);
    const places = [LIGHT.place, WRONG.place, ''];
    const parts = [LIGHT.part, WRONG.part, ''];
    const items = [LIGHT.item, WRONG.item, ''];
    for (const place of places)
      for (const part of parts)
        for (const item of items) {
          if (!place && !part && !item) continue;
          g.p.town = undefined;
          expect(ask(g, guess(place, part, item))).toBeNull();
          const right = [place === LIGHT.place, part === LIGHT.part, item === LIGHT.item].filter(Boolean).length;
          expect(g.p.town).toEqual({ weigh: { day: realmDay(g.now), said: ['q_light_owed', right, right === 3 ? 1 : 0] } });
          const sent = JSON.stringify(g.p.town);
          for (const v of names) expect(sent).not.toContain(v);
        }
  });

  it('a quest that is not running, is no riddle, or is ready to claim: "none"; three empty names: "bad"', () => {
    const g = town();
    addMat(g.p.inv, WEIGH_MAT, 2);
    expect(weighable(g).map((d) => d.id)).toEqual(['q_light_owed']);
    expect(ask(g, LIGHT)).toBeNull();
    // (the free one is spent: a refusal from here would show in the bags)
    const refused = (code: string, run: () => string | null) => {
      const was = snap(g);
      expect(run()).toBe(code);
      expect(snap(g)).toBe(was);
    };
    refused('bad', () => ask(g, guess()));
    refused('bad', () => weigh(g, 'q_light_owed', undefined as unknown as Guess));
    refused('bad', () => weigh(g, 'q_light_owed', { place: 7, part: null, item: {} } as unknown as Guess));
    refused('none', () => ask(g, LIGHT, 'q_red_hour'));
    for (const id of ['', 'constructor', '__proto__', 'q_nobody']) refused('none', () => weigh(g, id, LIGHT));

    g.p.quests!.a.q_bread_bristles = { s: 0, c: 0, t: 0 };
    expect(weighable(g).map((d) => d.id)).toEqual(['q_light_owed']);
    refused('none', () => ask(g, LIGHT, 'q_bread_bristles'));

    g.p.quests!.a.q_light_owed.s = QUEST.q_light_owed.steps.length;
    expect(weighable(g)).toEqual([]);
    refused('none', () => ask(g, LIGHT));

    g.p.quests!.a.q_light_owed.s = 0;
    expect(abandon(g, 'q_light_owed')).toBe(true);
    refused('none', () => ask(g, LIGHT));
  });
});

describe('weighLists', () => {
  it('the places that are no one spot are always listed; with every place found, every riddle\'s place is there', () => {
    const g = town();
    expect(weighLists(g).places).toEqual(expect.arrayContaining(['Old-realm ruins', 'Hollow Stair']));
    ensurePlaces(mine(g)).found.push(...Object.keys(PLACE));
    const { places } = weighLists(g);
    const weeks = Array.from({ length: 60 }, (_, w) => weekRiddle(g, w)?.def).filter((d): d is QuestDef => !!d);
    const asked = new Set([...QUESTS, ...TOWN_QUESTS, ...weeks].flatMap((d) => d.facts ?? []).filter((f) => f.kind === 'place').map((f) => f.v));
    for (const v of asked) expect(places, v).toContain(v);
    for (const v of PLACES_AT_LARGE) expect(asked).toContain(v);
  });
  it('a place not found yet is not listed, though it is the riddle\'s; the hours are the four, in order; no list holds a name twice', () => {
    const g = town();
    let lists = weighLists(g);
    expect(lists.places).not.toContain(PLACE.gw_lookout.name);
    expect(lists.places).toContain('Guild Hall');
    expect(lists.items).not.toContain(MAT.gift_taper.name);
    expect(lists.parts).toEqual(['Dawn', 'Day', 'Dusk', 'Night']);

    // (three pages of one name)
    ensurePlaces(mine(g)).found.push('gw_lookout', 'ww_page_a', 'ww_page_b');
    addMat(g.p.inv, 'gift_taper', 1);
    addMat(g.p.stash, 'gift_taper', 1);
    addMat(g.p.stash, 'log_pine', 1);
    g.s.market.history.hide = [{ t: g.now, p: 5, q: 1 }];
    g.s.market.history.log_pine = [{ t: g.now, p: 5, q: 1 }];
    lists = weighLists(g);
    expect(lists.places).toContain(PLACE.gw_lookout.name);
    expect(lists.places).toContain(PLACE.ww_page_a.name);
    for (const id of ['gift_taper', 'log_pine', 'hide']) expect(lists.items).toContain(MAT[id].name);
    for (const list of [lists.places, lists.parts, lists.items]) expect(new Set(list).size).toBe(list.length);
    expect(lists.places).not.toContain('');
  });
});
