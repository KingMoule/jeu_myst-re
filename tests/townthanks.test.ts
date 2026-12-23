// "The town writes it down" (docs/design/town/ui.md §6, ticket T1a): who is thanked, what a save keeps of it, what the pages hear.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { buildHarnessWorld, harnessState } from '../src/game/realm/harness';
import { PROTO } from '../src/game/realm/wire';
import { migrate, newGame, saveJson } from '../src/game/save';
import { SAVE_VERSION } from '../src/game/state';
import { townWire, type TownSave } from '../src/game/townkit';
import { THANKS_LETTERS, THANKS_NAMES, THANKS_QUESTS, mendThanks, thank, thanksCount, thanksRows } from '../src/game/townthanks';
import { newTown, potGive } from '../src/game/townwork';
import { RealmView, bindGame } from '../src/net/realmview';
import type { RealmHost } from '../server/realm';
import { BRYN, WICK, layOut, open, v1, viewer } from './s36-kit';

const dirs: string[] = [];
const dir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-thanks-'))), dirs[dirs.length - 1]);
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** A realm save with `town` as given, through the disk and `migrate`. */
const load = (town: unknown) => {
  const s = newGame('Probe', 7) as any;
  if (town !== undefined) s.town = town;
  return migrate(JSON.parse(JSON.stringify(s)));
};
/** The eight quests of the reading cards (data/towncards.ts), then three more of the residents'. */
const EIGHT = ['q_no_name', 'q_old_patient', 'q_twenty_three', 'q_three_answers', 'q_fair_day', 'q_left_over', 'q_truer_note', 'q_tibs_list'];
const ELEVEN = [...EIGHT, 'q_gate_sticks', 'q_light_owed', 'q_looping_hand'];

/** Every quest with THANKS_NAMES names of `letters` letters. */
const full = (quests: string[], letters: number): TownSave => {
  const town = newTown();
  for (const q of quests) for (let k = 0; k < THANKS_NAMES; k++) thank(town, q, `Name ${k}`.padEnd(letters, 'x'));
  return town;
};

describe('who is thanked (townthanks.ts)', () => {
  it('a claim is counted and named: the record is made, ten leave n 10 and the last 8 names, newest first', () => {
    const town = newTown();
    expect(town.thanks).toBeUndefined();
    thank(town, 'q_no_name', 'Wick');
    expect(town.thanks).toEqual({ q_no_name: { n: 1, names: ['Wick'] } });
    for (let k = 2; k <= 10; k++) thank(town, 'q_no_name', `N${k}`);
    expect(town.thanks!.q_no_name).toEqual({ n: 10, names: ['N10', 'N9', 'N8', 'N7', 'N6', 'N5', 'N4', 'N3'] });
    expect(thanksCount(town)).toBe(10);
  });

  it('the same name again moves to the front and counts; a ninth name drops the last; an empty name counts and is not written', () => {
    const town = newTown();
    for (let k = 1; k <= 8; k++) thank(town, 'q_fair_day', `N${k}`);
    thank(town, 'q_fair_day', 'N4');
    expect(town.thanks!.q_fair_day).toEqual({ n: 9, names: ['N4', 'N8', 'N7', 'N6', 'N5', 'N3', 'N2', 'N1'] });
    thank(town, 'q_fair_day', 'N9');
    expect(town.thanks!.q_fair_day).toEqual({ n: 10, names: ['N9', 'N4', 'N8', 'N7', 'N6', 'N5', 'N3', 'N2'] });
    thank(town, 'q_fair_day', '');
    expect(town.thanks!.q_fair_day).toEqual({ n: 11, names: ['N9', 'N4', 'N8', 'N7', 'N6', 'N5', 'N3', 'N2'] });
    thank(town, 'q_no_name', '');
    expect(town.thanks!.q_no_name).toEqual({ n: 1, names: [] });
    expect([thanksCount(town), thanksCount(newTown()), thanksCount(undefined)]).toEqual([12, 0, 0]);
  });

  it('thanksRows: sorted by quest, copies; undefined for a town nobody thanked', () => {
    const town = newTown();
    expect(thanksRows(town)).toBeUndefined();
    town.thanks = {};
    expect(thanksRows(town)).toBeUndefined();
    thank(town, 'q_truer_note', 'Wick');
    thank(town, 'q_fair_day', 'Bryn');
    const rows = thanksRows(town)!;
    expect(rows).toEqual([
      ['q_fair_day', 1, ['Bryn']],
      ['q_truer_note', 1, ['Wick']],
    ]);
    rows[0][2].push('Nobody');
    rows[0][1] = 99;
    expect(town.thanks.q_fair_day).toEqual({ n: 1, names: ['Bryn'] });
  });

  it('a save round trip keeps them', () => {
    const s = newGame('Probe', 7) as any;
    s.town = full(ELEVEN, THANKS_LETTERS);
    thank(s.town, 'q_no_name', '');
    const back = migrate(JSON.parse(saveJson(s)));
    expect(back.town!.thanks).toEqual(s.town.thanks);
    expect(migrate(JSON.parse(saveJson(back))).town!.thanks).toEqual(s.town.thanks);
    expect(mendThanks(s.town.thanks)).toEqual(s.town.thanks);
  });

  it('an old save of the town without `thanks` loads as before, the version is what it was, and a solo save has no `town`', () => {
    const town = newTown();
    potGive(town, 'bread', 3, 'Wick');
    const back = load(town);
    expect(back.town).toEqual(copy(town));
    expect(back.town).not.toHaveProperty('thanks');
    expect(SAVE_VERSION).toBe(2);
    expect(load(undefined)).not.toHaveProperty('town');
    expect(JSON.parse(saveJson(newGame('Probe', 7)))).not.toHaveProperty('town');
  });

  it('what is no record, and what has nothing sound in it, leaves no `thanks` at all', () => {
    const junk: unknown[] = [undefined, null, 0, 5, NaN, -1, 1e99, '', 'x', 'y'.repeat(100_000), true, [], [1], [['q_no_name', 1, ['Wick']]], {}];
    junk.push({ q_no_name: null }, { q_no_name: 4 }, { q_no_name: 'x' }, { q_no_name: [1] }, { q_no_name: {} });
    junk.push({ q_no_name: { n: -3 } }, { q_no_name: { n: NaN, names: 'Wick' } }, { q_no_name: { n: 2.5, names: [1, null, ''] } });
    for (const bad of junk) {
      expect(mendThanks(bad), String(JSON.stringify(bad)).slice(0, 80)).toBeUndefined();
      expect(load({ ...newTown(), thanks: bad }).town).not.toHaveProperty('thanks');
    }
  });

  it('a damaged row is mended: names, then a count never under them', () => {
    const row = (r: unknown) => mendThanks({ q_no_name: r })?.q_no_name;
    expect(row({ names: ['Wick', 'Bryn'] })).toEqual({ n: 2, names: ['Wick', 'Bryn'] });
    expect(row({ n: 7, names: 4 })).toEqual({ n: 7, names: [] });
    for (const n of [-3, 2.5, 1, NaN, Infinity, 1e99, '9', null, {}, []]) expect(row({ n, names: ['Wick', 'Bryn'] }), String(n)).toEqual({ n: 2, names: ['Wick', 'Bryn'] });
    const exact = 'e'.repeat(THANKS_LETTERS);
    expect(row({ n: 30, names: [3, null, {}, ['Wick'], '', 'z'.repeat(200), 'z'.repeat(THANKS_LETTERS + 1), exact, 'Wick', 'Wick'] })).toEqual({ n: 30, names: [exact, 'Wick'] });
    const many = Array.from({ length: 500 }, (_, i) => `N${i}`);
    expect(row({ n: 600, names: many })).toEqual({ n: 600, names: many.slice(0, THANKS_NAMES) });
    expect(row({ n: 3, names: many })).toEqual({ n: THANKS_NAMES, names: many.slice(0, THANKS_NAMES) });
  });

  it('a key that is no quest goes, an unknown quest stays, 500 rows are cut to the most kept', () => {
    const sound = { n: 1, names: ['Wick'] };
    const was = JSON.parse(`{"__proto__":{"n":1,"names":["Wick"]},"constructor":{"n":1},"x":{"n":1},"q_":{"n":1},"Q_NO":{"n":1},"q_a b":{"n":1},"q_${'a'.repeat(41)}":{"n":1},"q_from_a_newer_server":{"n":1,"names":["Wick"]}}`);
    const got = mendThanks(was)!;
    expect(Object.keys(got)).toEqual(['q_from_a_newer_server']);
    expect(got.q_from_a_newer_server).toEqual(sound);
    expect(Object.getPrototypeOf(got)).toBe(Object.prototype);
    const rows = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`q_${i}`, sound]));
    expect(Object.keys(mendThanks(rows)!)).toHaveLength(THANKS_QUESTS);
    expect(Object.keys(load({ ...newTown(), thanks: rows }).town!.thanks!)).toHaveLength(THANKS_QUESTS);
  });
});

/** A page of `pid`'s (as tests/townwire.test.ts makes one): the host's view of them, and their own game bound to it. */
function pageOf(host: RealmHost, pid: string) {
  const view = new RealmView();
  view.apply({ t: 'welcome', d: { proto: PROTO, build: 'x', realm: { id: 'realm2', seed: 0, genVersion: 0 }, pid, hz: 20, sendHz: 10, time: host.game.now, wall: host.game.wallClock() } });
  const bind = () => {
    const cfg = host.config;
    const g = new Game(harnessState('Probe', cfg.seed), cfg.seed, cfg, buildHarnessWorld(cfg));
    bindGame(g, view, { send: () => {} } as never);
    view.onChange?.('snap');
    return g;
  };
  return { sent: viewer(host, pid), view, bind };
}
const townOfMsg = (m: Record<string, unknown>) => (m.gs as { town?: Record<string, unknown> } | undefined)?.town;

describe('the wire', () => {
  it('nobody thanked: no such part; one claim: heard whole once; a page that joins later and a restarted realm have it', async () => {
    const home = dir();
    await layOut(home, v1());
    let o = await open(home);
    await o.host.join(WICK, 'Wick');
    o.host.tick();
    const wick = pageOf(o.host, WICK);
    const first = copy(wick.sent.snap());
    expect(townOfMsg(first)).toBeDefined();
    expect(townOfMsg(first)).not.toHaveProperty('thanks');
    expect(townWire(o.host.game)).not.toHaveProperty('thanks');

    thank((o.host.game.s.town ??= newTown()), 'q_no_name', 'Wick');
    const heard: unknown[] = [];
    const listen = (seconds: number) => {
      for (let i = 0; i < (seconds * o.host.hz) / 2; i++) {
        const town = townOfMsg(wick.sent.frame());
        if (town && 'thanks' in town) heard.push(copy(town.thanks));
      }
    };
    listen(2);
    expect(heard).toEqual([[['q_no_name', 1, ['Wick']]]]);
    listen(60);
    expect(heard).toHaveLength(1);

    // somebody is added: whole again, once
    thank(o.host.game.s.town!, 'q_no_name', 'Bryn');
    listen(2);
    expect(heard[1]).toEqual([['q_no_name', 2, ['Bryn', 'Wick']]]);
    expect(heard).toHaveLength(2);

    await o.host.join(BRYN, 'Bryn');
    o.host.tick();
    const late = pageOf(o.host, BRYN);
    late.view.apply({ t: 'snap', d: copy(late.sent.snap()) as never });
    const g = late.bind();
    expect(townWire(g).thanks).toEqual(heard[1]);
    expect(copy(townWire(g).thanks)).toEqual(copy(townWire(o.host.game).thanks));
    expect(g.s.town).toBeUndefined();
    expect(o.errors).toEqual([]);
    await o.close();

    o = await open(home);
    expect(o.host.game.s.town!.thanks).toEqual({ q_no_name: { n: 2, names: ['Bryn', 'Wick'] } });
    await o.host.join(WICK, 'Wick');
    o.host.tick();
    expect(townWire(o.host.game).thanks).toEqual(heard[1]);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 120_000);

  it('bytes: what the walls cost when full, and nothing while nothing is new', async () => {
    const bytes = (town: TownSave) => JSON.stringify(thanksRows(town)).length;
    // the design's measure: the eight cards, names of 16 letters (the most a player's name has)
    expect(bytes(full(EIGHT, 16))).toBeLessThan(1600);
    // eleven quests, eight names of 24 letters each (the most a save keeps): 2,610 B, sent on joining and on a claim
    expect(bytes(full(ELEVEN, THANKS_LETTERS))).toBe(2610);

    const home = dir();
    await layOut(home, v1());
    const o = await open(home);
    await o.host.join(WICK, 'Wick');
    o.host.game.s.town = full(ELEVEN, THANKS_LETTERS);
    for (let i = 0; i < 2 * o.host.hz; i++) o.host.tick();
    const page = pageOf(o.host, WICK);
    expect(JSON.stringify(townOfMsg(page.sent.snap())!.thanks)).toHaveLength(2610);
    let sent = 0;
    for (let i = 0; i < (60 * o.host.hz) / 2; i++) {
      const town = townOfMsg(page.sent.frame());
      if (town && 'thanks' in town) sent += JSON.stringify(town.thanks).length;
    }
    expect(sent).toBe(0);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 120_000);
});
