// Parcels (docs/design/town/people.md §8, ticket B2-4). `peopled(6)`; the posts by hand: POSTS = [['hollin_cross', 'Hollin Cross', 816, 1164, 388, 13],
// ['sallowmere', 'Sallowmere', 568, 1516, 676, 8], ['scorchwell', 'Scorchwell Redoubt', 1120, 912, 912, 30], ['gullwick', 'Gullwick', 1688, 980, 1776, 24]].
// GOLD(g) = the players' gold + the adventurers' + the escrow (`town.parcels`) + mail (`awayGold`) + ledger goldOut.parcels: it never changes.
import { beforeAll, describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/data/items';
import { QUEST, REALM_QUEST, type QuestDef } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { charOf } from '../src/game/actor';
import { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { TOWN_SENDER, carriedRow, parcelBar, parcelRows, parcelTake, parcelsTick, questBag, sendParcel } from '../src/game/parcels';
import { newQuestSave } from '../src/game/quests';
import { buildHarnessWorld, harnessRealm } from '../src/game/realm/harness';
import { realmDay } from '../src/game/ruins';
import { exportSave, importSave, migrate, newGame, saveJson } from '../src/game/save';
import type { AgentState, PlayerState } from '../src/game/state';
import { residentsTown, setTownWire, townWire, type ParcelSave, type PostRow } from '../src/game/townkit';
import { newTown } from '../src/game/townwork';
import { peopled } from './r2live-kit';

const POSTS: PostRow[] = [
  ['hollin_cross', 'Hollin Cross', 816, 1164, 388, 13],
  ['sallowmere', 'Sallowmere', 568, 1516, 676, 8],
  ['scorchwell', 'Scorchwell Redoubt', 1120, 912, 912, 30],
  ['gullwick', 'Gullwick', 1688, 980, 1776, 24],
];
const DAY = 86_400;
const post = (hub: string) => POSTS.find((p) => p[0] === hub)!;
const fee = (hub: string) => Math.round(10 + 0.08 * post(hub)[4]);

/** The posts told, the player at `level`, every adventurer offline, far from every post and well off. */
function ready(g: Game, level = 30) {
  setTownWire(g, { ...townWire(g), posts: POSTS });
  g.p.xp.combat = xpForLevel(level);
  const heard: string[] = [];
  const acts: string[] = [];
  g.on('toast', (t: string) => heard.push(t));
  g.on('act', (kind: string, id: string) => kind === 'haul' && acts.push(id));
  return { g, heard, acts };
}
function realm(level = 30) {
  const g = peopled(6);
  g.p.gold = 100;
  for (const a of g.s.agents) {
    g.sim.setOnline(a, false);
    [a.x, a.y, a.gold] = [0, 0, 1000];
  }
  return ready(g, level);
}

const rows = (g: Game): ParcelSave[] => g.s.town?.parcels ?? [];
const GOLD = (g: Game) =>
  g.roster.reduce((n, a) => n + charOf(g, a).gold, 0) +
  g.s.agents.reduce((n, a) => n + a.gold, 0) +
  rows(g).reduce((n, p) => n + p.gold, 0) +
  Object.values(g.s.market.away ?? {}).reduce((n, m) => n + m.gold, 0) +
  (g.s.ledger.goldOut.parcels ?? 0);
const ledger = (g: Game) => JSON.stringify([g.s.ledger.goldIn, g.s.ledger.goldOut]);

/** Kit's side until `a` has something to send (one minute in three): the new row. */
function send(g: Game, a: AgentState): ParcelSave {
  for (let i = 0; i < 60; i++, g.s.time += 60) if (sendParcel(g, a, POSTS)) return rows(g)[rows(g).length - 1];
  throw new Error('nothing sent in an hour');
}
/** No minute of an hour in which `a` sends. */
function never(g: Game, a: AgentState) {
  for (let i = 0; i < 60; i++, g.s.time += 60) expect(sendParcel(g, a, POSTS)).toBe(false);
}
/** A waiting parcel to `hub`, its fee out of an adventurer's purse. */
function waiting(g: Game, hub: string, a: AgentState = g.s.agents[0]): ParcelSave {
  const town = (g.s.town ??= newTown());
  const id = (town.sent = (town.sent ?? 0) + 1);
  a.gold -= fee(hub);
  const row: ParcelSave = { id, by: a.id, name: a.name, to: hub, gold: fee(hub), at: g.now };
  (town.parcels ??= []).push(row);
  return row;
}
/** The acting player stands `off` tiles east of a hub's muster. */
const stand = (g: Game, hub: string, off = 0) => void ([g.p.x, g.p.y] = [post(hub)[2] + off, post(hub)[3]]);
const home = (g: Game) => {
  const t = residentsTown(g)!;
  [g.p.x, g.p.y] = [t.x + t.plan.arrive[0], t.y + t.plan.arrive[1]];
};
const character = (level = 30): PlayerState => {
  const ch = newGame('Bob', 5).player;
  ch.xp.combat = xpForLevel(level);
  ch.gold = 0;
  return ch;
};

describe('handed over', () => {
  it('an adventurer with 600 g sends (when the hash says so) and has 536 after a Sallowmere parcel; with 599 never; a second one while theirs is in the rows: never', () => {
    const { g } = realm();
    const [a] = g.s.agents;
    a.gold = 599;
    never(g, a);
    a.gold = 600;
    const fnv = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 0x01000193), 0x811c9dc5) >>> 0;
    let sent = false;
    let refused = 0;
    for (let i = 0; i < 60 && !sent; i++, g.s.time += 60) {
      const says = fnv(`${a.id}|${Math.floor(g.now / 60)}`) % 3 === 0;
      sent = sendParcel(g, a, POSTS);
      expect(sent).toBe(says);
      if (!sent) refused++;
    }
    expect(sent).toBe(true);
    expect(refused).toBeLessThan(60);
    expect(a.gold).toBe(536);
    expect(rows(g)).toEqual([{ id: 1, by: a.id, name: a.name, to: 'sallowmere', gold: 64, at: expect.any(Number) }]);
    expect(g.s.town!.sent).toBe(1);
    a.gold = 5000;
    never(g, a);
    expect([a.gold, rows(g).length]).toEqual([5000, 1]);
  });
  it('over 300 arrivals (100 senders, 3 minutes, the rows emptied each time) between 80 and 120 send', () => {
    const { g } = realm();
    const senders = Array.from({ length: 100 }, (_, i) => ({ ...g.s.agents[0], id: `s${i}`, gold: 1000 }));
    let sent = 0;
    for (let minute = 0; minute < 3; minute++, g.s.time += 60)
      for (const a of senders) {
        if (sendParcel(g, a, POSTS)) sent++;
        if (g.s.town) g.s.town.parcels = [];
      }
    expect(sent).toBeGreaterThanOrEqual(80);
    expect(sent).toBeLessThanOrEqual(120);
  });
  it('the first goes to Sallowmere, 64 g (the lowest level on its road); the next two to two other posts; a fourth is not taken', () => {
    const { g } = realm();
    const [a, b, c, d] = g.s.agents;
    expect(send(g, a)).toMatchObject({ to: 'sallowmere', gold: 64 });
    send(g, b);
    send(g, c);
    const to = rows(g).map((p) => p.to);
    expect(new Set(to).size).toBe(3);
    expect(rows(g).map((p) => p.gold)).toEqual(to.map(fee));
    never(g, d);
    expect([d.gold, rows(g).length]).toEqual([1000, 3]);
    expect(parcelRows(g)).toEqual(rows(g).map((p) => [p.id, p.name, p.to, p.gold, Math.floor(p.at), 0, 0]));
    // (Sallowmere's is taken: the next is for it again)
    expect(parcelTake(g, rows(g)[0].id)).toBe('ok');
    expect(send(g, d).to).toBe('sallowmere');
  });
  it('GOLD is the same after each; nothing in goldIn or goldOut', () => {
    const { g } = realm();
    const [gold, books] = [GOLD(g), ledger(g)];
    for (const a of g.s.agents) {
      for (let i = 0; i < 10; i++, g.s.time += 60) {
        sendParcel(g, a, POSTS);
        expect(GOLD(g)).toBe(gold);
      }
    }
    expect(rows(g).length).toBe(3);
    expect(ledger(g)).toBe(books);
  });
});

describe('taken', () => {
  it('level 2 may take none; level 3 Sallowmere (8 <= 3 + 5); level 8 Hollin Cross; level 24 not Scorchwell ("locked"), level 25 yes', () => {
    const { g } = realm();
    for (const p of POSTS) waiting(g, p[0]);
    const bar = (level: number, hub: string) => {
      g.p.xp.combat = xpForLevel(level);
      return parcelBar(g, parcelRows(g).find((r) => r[2] === hub), g.now);
    };
    for (const p of POSTS) expect(bar(2, p[0])).toBe('locked');
    expect(parcelTake(g, 2)).toBe('locked');
    expect([rows(g)[1].who, g.p.town?.parcel]).toEqual([undefined, undefined]);
    expect(bar(3, 'sallowmere')).toBeNull();
    expect(bar(3, 'hollin_cross')).toBe('locked');
    expect(bar(8, 'hollin_cross')).toBeNull();
    expect(bar(24, 'scorchwell')).toBe('locked');
    expect(bar(25, 'scorchwell')).toBeNull();
    expect(parcelBar(g, undefined, g.now)).toBe('gone');
    expect(parcelTake(g, 99)).toBe('gone');
  });
  it('one at a time: "blocked"; the fourth of a day: "had"; the next realm day: 1 of 3 again; two players press on one row: the second gets "gone"', () => {
    const { g } = realm();
    const bob = g.addActor('bob', 'p:2', character());
    const first = waiting(g, 'sallowmere');
    const second = waiting(g, 'sallowmere');
    const gold = GOLD(g);
    expect(parcelTake(g, first.id)).toBe('ok');
    expect(g.withActor(bob, () => parcelTake(g, first.id))).toBe('gone');
    expect(first.who).toBe('player');
    expect(parcelTake(g, second.id)).toBe('blocked');
    expect(second.who).toBeUndefined();
    stand(g, 'sallowmere');
    parcelsTick(g, POSTS);
    for (const row of [second, waiting(g, 'sallowmere')]) {
      expect(parcelTake(g, row.id)).toBe('ok');
      parcelsTick(g, POSTS);
    }
    const fourth = waiting(g, 'sallowmere');
    expect(parcelTake(g, fourth.id)).toBe('had');
    expect([fourth.who, g.p.town!.parcel!.n]).toEqual([undefined, 3]);
    g.s.time = (realmDay(g.now) + 1) * DAY;
    expect(parcelTake(g, fourth.id)).toBe('ok');
    expect(g.p.town!.parcel).toEqual({ day: realmDay(g.now), n: 1, id: fourth.id });
    expect(GOLD(g)).toBe(gold);
  });
  it('the row keeps its `at`; the record is { day, n: 1, id }', () => {
    const { g } = realm();
    const row = send(g, g.s.agents[0]);
    const at = row.at;
    g.s.time += 500;
    expect(parcelTake(g, row.id)).toBe('ok');
    expect([row.at, row.who]).toEqual([at, 'player']);
    expect(g.p.town!.parcel).toEqual({ day: realmDay(g.now), n: 1, id: row.id });
    expect(carriedRow(g)).toEqual([row.id, row.name, 'sallowmere', 64, Math.floor(at), 1, 0]);
    // (a page has neither the realm's record nor the realm's ref: it reads what it was told, by the number)
    const told = parcelRows(g);
    setTownWire(g, { ...townWire(g), parcels: told });
    g.remoteOp = () => undefined;
    expect(carriedRow(g)).toEqual(told[0]);
    setTownWire(g, { ...townWire(g), parcels: [] });
    expect(carriedRow(g)).toBeUndefined();
  });
});

describe('brought, or not', () => {
  it('12 tiles from the muster: the row goes, the carrier has 64 g more, the act haul "sallowmere" is sent once, toast "Delivered to Sallowmere: 64 gold."; 13 tiles: nothing; a second tick: nothing', () => {
    const { g, heard, acts } = realm();
    const row = send(g, g.s.agents[0]);
    expect(parcelTake(g, row.id)).toBe('ok');
    // (bags full to the last slot: the fee goes to the purse)
    for (const m of MATERIALS) addMat(g.p.inv, m.id, 1);
    expect(g.p.inv.every(Boolean)).toBe(true);
    const gold = GOLD(g);
    stand(g, 'sallowmere', 13);
    parcelsTick(g, POSTS);
    expect([rows(g).length, g.p.gold, acts]).toEqual([1, 100, []]);
    stand(g, 'sallowmere', 12);
    const hp = g.p.hp;
    g.p.hp = 0;
    parcelsTick(g, POSTS);
    g.p.hp = hp;
    g.delve = {} as Game['delve'];
    parcelsTick(g, POSTS);
    g.delve = null;
    expect([rows(g).length, g.p.gold]).toEqual([1, 100]);
    parcelsTick(g, POSTS);
    expect([rows(g).length, g.p.gold, acts, heard]).toEqual([0, 164, ['sallowmere'], ['Delivered to Sallowmere: 64 gold.']]);
    expect(carriedRow(g)).toBeUndefined();
    parcelsTick(g, POSTS);
    expect([g.p.gold, acts.length, heard.length, GOLD(g)]).toEqual([164, 1, 1, gold]);
  });
  it('a death on the way, a logout and a new join, a save and a load of the realm: the parcel is still carried and is paid once', () => {
    const { g } = realm();
    const bob = g.addActor('bob', 'p:2', character());
    const row = send(g, g.s.agents[0]);
    const gold = GOLD(g);
    expect(g.withActor(bob, () => parcelTake(g, row.id))).toBe('ok');
    g.withActor(bob, () => g.playerDie('a boar'));
    parcelsTick(g, POSTS);
    expect([rows(g).length, g.withActor(bob, () => carriedRow(g))?.[0]]).toEqual([1, row.id]);
    const doc = JSON.stringify(bob.ch);
    g.removeActor('bob');
    parcelsTick(g, POSTS);
    expect([rows(g).length, GOLD(g)]).toEqual([1, gold]);

    const cfg = harnessRealm();
    const h = new Game(importSave(exportSave(g.s))!, 7, cfg, buildHarnessWorld(cfg));
    ready(h);
    expect(rows(h)).toEqual(rows(g));
    const back = h.addActor('bob', 'p:2', JSON.parse(doc) as PlayerState);
    expect(h.withActor(back, () => carriedRow(h))?.[0]).toBe(row.id);
    h.withActor(back, () => stand(h, 'sallowmere'));
    parcelsTick(h, POSTS);
    parcelsTick(h, POSTS);
    expect([rows(h).length, charOf(h, back).gold, GOLD(h)]).toEqual([0, 64, gold]);
  });
  it('86,400 s after Kit took it: the sender has the fee again, waiting or carried; the carrier hears it; a carrier who was away finds no parcel and may take one', () => {
    const { g, heard } = realm();
    const [a, b, c] = g.s.agents;
    const bob = g.addActor('bob', 'p:2', character());
    const gold = GOLD(g);
    const mine = send(g, a);
    const his = send(g, b);
    const lying = send(g, c);
    expect(parcelTake(g, mine.id)).toBe('ok');
    expect(g.withActor(bob, () => parcelTake(g, his.id))).toBe('ok');
    g.removeActor('bob');
    g.s.time = mine.at + DAY - 1;
    parcelsTick(g, POSTS);
    expect(rows(g).length).toBe(3);
    // (standing where it goes, too late)
    stand(g, mine.to);
    g.s.time = lying.at + DAY;
    parcelsTick(g, POSTS);
    expect([rows(g).length, a.gold, b.gold, c.gold, g.p.gold]).toEqual([0, 1000, 1000, 1000, 100]);
    expect(heard).toEqual(['The day is out. The parcel for Sallowmere went back.']);
    parcelsTick(g, POSTS);
    expect([a.gold, GOLD(g)]).toEqual([1000, gold]);
    const back = g.addActor('bob', 'p:2', bob.ch);
    g.withActor(back, () => {
      expect(carriedRow(g)).toBeUndefined();
      expect(parcelTake(g, send(g, a).id)).toBe('ok');
    });
    expect(GOLD(g)).toBe(gold);
  });
  it('the sender gone for good: the carrier is still paid; run out, goldOut.parcels has the fee', () => {
    const { g } = realm();
    const gold = GOLD(g);
    const first = waiting(g, 'sallowmere');
    first.by = 'a-nobody';
    expect(parcelTake(g, first.id)).toBe('ok');
    stand(g, 'sallowmere');
    parcelsTick(g, POSTS);
    expect([g.p.gold, g.s.ledger.goldOut.parcels]).toEqual([164, undefined]);
    const second = waiting(g, 'gullwick');
    second.by = 'a-nobody';
    g.s.time += DAY;
    parcelsTick(g, POSTS);
    parcelsTick(g, POSTS);
    expect([rows(g).length, g.s.ledger.goldOut.parcels, GOLD(g)]).toEqual([0, fee('gullwick'), gold]);
  });
  it('the record points at a row that is gone: carriedRow undefined, parcelBar null', () => {
    const { g } = realm();
    g.p.town = { parcel: { day: realmDay(g.now), n: 1, id: 999 } };
    waiting(g, 'sallowmere');
    expect(carriedRow(g)).toBeUndefined();
    expect(parcelBar(g, parcelRows(g)[0], g.now)).toBeNull();
  });
  it('a return bag: an adventurer with 600 g within 40 tiles of the post pays 32 g; it is in hand at once and does not count among the three; brought inside the town: +32 g, haul "brindlehollow"; nobody there: none', () => {
    const { g, heard, acts } = realm();
    const [a, near, far] = g.s.agents;
    const bring = () => {
      expect(parcelTake(g, waiting(g, 'sallowmere', a).id)).toBe('ok');
      stand(g, 'sallowmere');
      parcelsTick(g, POSTS);
    };
    const put = (s: AgentState, off: number, purse: number, online = true) => {
      g.sim.setOnline(s, online);
      [s.x, s.y, s.gold] = [post('sallowmere')[2] + off, post('sallowmere')[3], purse];
    };
    // nobody there: offline, too far, too poor
    put(near, 0, 600, false);
    put(far, 41, 600);
    bring();
    put(near, 0, 599);
    bring();
    expect([rows(g).length, near.gold, far.gold, carriedRow(g)]).toEqual([0, 599, 600, undefined]);
    // the nearest of two pays
    put(near, 10, 600);
    put(far, 40, 600);
    const gold = GOLD(g);
    const purse = g.p.gold;
    bring();
    expect([near.gold, far.gold, g.p.gold]).toEqual([568, 600, purse + 64]);
    const bag = { id: g.s.town!.sent!, by: near.id, name: near.name, to: 'brindlehollow', gold: 32, at: g.now, who: 'player', back: 1 };
    expect(rows(g)).toEqual([bag]);
    expect(carriedRow(g)?.[6]).toBe(1);
    expect(g.p.town!.parcel).toEqual({ day: realmDay(g.now), n: 3, id: bag.id });
    parcelsTick(g, POSTS);
    expect([rows(g).length, g.p.gold]).toEqual([1, purse + 64]);
    home(g);
    acts.length = 0;
    heard.length = 0;
    parcelsTick(g, POSTS);
    parcelsTick(g, POSTS);
    expect([rows(g).length, g.p.gold, acts, heard]).toEqual([0, purse + 96, ['brindlehollow'], ['Delivered to Brindlehollow: 32 gold.']]);
    expect(GOLD(g)).toBe(gold);
  });
  it('a damaged save: broken rows and records throw nothing and pay nothing twice', () => {
    const { g } = realm();
    const row = waiting(g, 'sallowmere');
    expect(parcelTake(g, row.id)).toBe('ok');
    const gold = GOLD(g);
    const damaged = JSON.parse(saveJson(g.s));
    damaged.town.parcels = [null, 4, { ...row }, { ...row }, { ...row, id: 'x' }, { ...row, id: 9, gold: -64 }];
    damaged.town.sent = 'many';
    const cfg = harnessRealm();
    const h = new Game(migrate(damaged), 7, cfg, buildHarnessWorld(cfg));
    ready(h);
    stand(h, 'sallowmere');
    parcelsTick(h, POSTS);
    parcelsTick(h, POSTS);
    expect([rows(h).length, h.p.gold, GOLD(h)]).toEqual([0, 164, gold]);
    for (const bad of [undefined, 'none', { parcels: 'none' }]) {
      const s = JSON.parse(saveJson(g.s));
      s.town = bad;
      s.player.town = { parcel: 'x' };
      const k = new Game(migrate(s), 7, cfg, buildHarnessWorld(cfg));
      ready(k);
      parcelsTick(k, POSTS);
      expect([parcelRows(k), carriedRow(k), parcelTake(k, 1), parcelTake(k, 0)]).toEqual([[], undefined, 'gone', 'gone']);
    }
  });
});

const HAUL: QuestDef = {
  id: 'q_test_haul', kind: 'chain', title: 'The Long Way', giver: { person: 'courier' }, band: [1, 9],
  steps: [{ text: 'Carry a bag to Gullwick.', sys: 'adventurers', goal: { act: 'haul', id: 'gullwick', n: 1 }, mark: 'none' }],
  reward: { gold: 10 }, journal: 'A bag went to Gullwick.',
};

describe('the town\'s own bag', () => {
  beforeAll(() => {
    QUEST[HAUL.id] = REALM_QUEST[HAUL.id] = HAUL;
  });
  const asked = (level = 5) => {
    const t = realm(level);
    t.g.p.quests = newQuestSave();
    t.g.p.quests.a[HAUL.id] = { s: 0, c: 0, t: t.g.now };
    return t;
  };
  it('a running step `haul gullwick` at level 5: questBag is "gullwick", parcelTake(0) gives a row { by: "town", gold: 0 }, `n` unchanged; it may be taken after the third of the day; brought: haul "gullwick" once, no gold, ledger as it was', () => {
    const { g, heard, acts } = asked();
    g.p.town = { parcel: { day: realmDay(g.now), n: 3, id: 77 } };
    const [gold, books] = [GOLD(g), ledger(g)];
    expect(questBag(g, g.now)).toBe('gullwick');
    expect(parcelTake(g, 0)).toBe('ok');
    expect(rows(g)).toEqual([{ id: 1, by: TOWN_SENDER, name: 'the town', to: 'gullwick', gold: 0, at: g.now, who: 'player' }]);
    expect(g.p.town!.parcel).toEqual({ day: realmDay(g.now), n: 3, id: 1 });
    expect([questBag(g, g.now), parcelTake(g, 0)]).toEqual([null, 'gone']);
    stand(g, 'gullwick');
    parcelsTick(g, POSTS);
    parcelsTick(g, POSTS);
    expect([rows(g).length, g.p.gold, acts, g.p.quests!.a[HAUL.id].s]).toEqual([0, 100, ['gullwick'], 1]);
    expect(heard).toContain('Delivered to Gullwick.');
    expect([GOLD(g), ledger(g), questBag(g, g.now)]).toEqual([gold, books, null]);
  });
  it('while a parcel for that hub waits that the player may take, or is carried: none; no such step: null, and parcelTake(0) is "gone"; run out: gone, nothing goes back, another may be taken', () => {
    const { g, heard } = asked();
    const row = waiting(g, 'gullwick');
    // (too hard for them yet: the town has its own)
    expect(questBag(g, g.now)).toBe('gullwick');
    g.p.xp.combat = xpForLevel(30);
    expect([questBag(g, g.now), parcelTake(g, 0)]).toEqual([null, 'gone']);
    expect(parcelTake(g, row.id)).toBe('ok');
    expect(questBag(g, g.now)).toBeNull();
    g.s.time += DAY;
    parcelsTick(g, POSTS);
    // one carried elsewhere: still one at a time
    expect(parcelTake(g, waiting(g, 'sallowmere').id)).toBe('ok');
    expect(parcelTake(g, 0)).toBe('blocked');
    expect(rows(g).length).toBe(1);
    g.s.time += DAY;
    parcelsTick(g, POSTS);

    const [gold, books] = [GOLD(g), ledger(g)];
    expect(parcelTake(g, 0)).toBe('ok');
    heard.length = 0;
    g.s.time += DAY;
    parcelsTick(g, POSTS);
    expect([rows(g).length, heard, GOLD(g), ledger(g)]).toEqual([0, ['The day is out. The parcel for Gullwick went back.'], gold, books]);
    expect([carriedRow(g), questBag(g, g.now), parcelTake(g, 0)]).toEqual([undefined, 'gullwick', 'ok']);
    delete g.p.quests!.a[HAUL.id];
    g.s.time += DAY;
    parcelsTick(g, POSTS);
    expect([questBag(g, g.now), parcelTake(g, 0), rows(g).length]).toEqual([null, 'gone', 0]);
  });
});

describe('a hundred parcels', () => {
  it('a third delivered, a third run out waiting, a third run out in hand, ten senders gone: GOLD is what it was, to the coin, and every id was used once', () => {
    const { g, acts } = realm();
    for (const a of g.s.agents) a.gold = 100_000;
    const gold = GOLD(g);
    const ids = new Set<number>();
    let paid = 0;
    let lost = 0;
    for (let i = 0; i < 100; i++) {
      const row = send(g, g.s.agents[i % g.s.agents.length]);
      ids.add(row.id);
      const gone = i % 10 === 9;
      if (gone) row.by = 'a-nobody';
      if (i % 3 !== 1) expect(parcelTake(g, row.id)).toBe('ok');
      if (i % 3 === 0) {
        stand(g, row.to);
        paid += row.gold;
      } else {
        stand(g, row.to, 100);
        g.s.time += DAY;
        if (gone) lost += row.gold;
      }
      parcelsTick(g, POSTS);
      expect([rows(g).length, GOLD(g)]).toEqual([0, gold]);
    }
    expect([ids.size, Math.max(...ids), g.s.town!.sent]).toEqual([100, 100, 100]);
    expect([g.p.gold, g.s.ledger.goldOut.parcels, acts.length]).toEqual([100 + paid, lost, 34]);
  });
});
