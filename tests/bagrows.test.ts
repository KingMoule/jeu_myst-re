// Save diet 3: the stored save writes the adventurers' bags as pairs of numbers and the prices of the economy's snapshots as text
// (save.ts storedJson, BAG_FIELD and SNAP_FIELD), both by places in a list of goods of their own (`rowKeys`). Lossless, read
// beside every older save, and nothing is lost by a build that does not know the rows.
import { afterEach, describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/data/items';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import type { EconSnap } from '../src/game/history';
import { SAVE_KEY, exportSave, importSave, loadGame, migrate, newGame, saveGame, saveJson, setSaveStorage, storedJson, unpackSave } from '../src/game/save';
import type { GameState } from '../src/game/state';

const SEED = 1216;
const load = (json: string) => migrate(JSON.parse(json));
const IDS = MATERIALS.map((m) => m.id);
const [A, B, C, D] = IDS;
const snap = (t: number, prices: unknown): EconSnap => ({ t, supply: 5, faucet: 1, sink: 2, index: 1.5, prices: prices as Record<string, number> });

/** A state (its clock at 1000) with adventurers who carry these bags and an economy with these snapshots. */
function state(bags: unknown[], snaps: EconSnap[] = []): GameState {
  const s = newGame('Rows', SEED);
  s.time = 1000;
  s.savedAt = 1;
  s.agents = bags.map((bag, i) => ({ id: 'a' + (i + 1), name: 'Ada', xp: {}, beliefs: {}, bag, gold: 1, hp: 9, gear: {} })) as unknown as GameState['agents'];
  s.history = { snaps, nextAt: 1200, lastIn: 3, lastOut: 4 };
  return s;
}
/** The stored save must load as the plain one does, to the byte, and write itself again. */
function same(s: GameState): GameState {
  const was = JSON.stringify(s);
  const [plain, stored] = [saveJson(s), storedJson(s)];
  expect(JSON.stringify(s)).toBe(was);
  const t = load(stored);
  expect(JSON.stringify(t)).toBe(JSON.stringify(load(plain)));
  expect(saveJson(load(storedJson(t)))).toBe(saveJson(t));
  expect(JSON.stringify(t)).not.toMatch(/bagRow|snapRows|rowKeys/);
  return t;
}
const bags = (s: GameState) => s.agents.map((a) => a.bag);
const prices = (s: GameState) => s.history!.snaps.map((x) => x.prices);

afterEach(() => setSaveStorage(null));

describe('bag and snapshot rows', () => {
  it('a realm of many days comes back whole, smaller, and plays on exactly as from the plain save', () => {
    const g = new Game(newGame('Rows', SEED), SEED);
    for (let i = 0; i < 48; i++) g.sim.catchUp(2 * 3600, { step: 1800 }); // (a snapshot each time)
    for (let i = 0; i < 600; i++) g.update(0.1);
    g.s.savedAt = 1;
    const stored = storedJson(g.s);
    const raw = JSON.parse(stored);
    expect(raw.agents.filter((a: any) => a.bagRow).length).toBeGreaterThan(100);
    expect(raw.agents.every((a: any) => !Object.keys(a.bag).length)).toBe(true);
    expect(raw.history.snapRows.length).toBeGreaterThan(2 * 12);
    const [x, y] = [load(saveJson(g.s)), load(stored)];
    expect(JSON.stringify(bags(y))).toBe(JSON.stringify(bags(g.s))); // (the order of the goods too)
    expect(y.history).toEqual(g.s.history);
    // all of the state: only beliefs are rounded, as ever
    const bare = (s: GameState) => JSON.parse(JSON.stringify(s, (k, v) => (k === 'beliefs' ? undefined : v)));
    const [had, has] = [bare(g.s), bare(y)];
    for (const k of Object.keys(had)) expect(has[k], k).toEqual(had[k]);
    expect(JSON.stringify(y) === JSON.stringify(x)).toBe(true);
    expect(storedJson(y) === stored).toBe(true);
    const len = (v: unknown) => JSON.stringify(v).length;
    const plain = JSON.parse(saveJson(g.s));
    expect(len(raw.agents.map((a: any) => a.bagRow))).toBeLessThan(len(plain.agents.map((a: any) => a.bag)) * 0.55);
    expect(len(raw.history)).toBeLessThan(len(plain.history) * 0.6);
    const play = (s: GameState) => {
      const q = new Game(s, SEED);
      q.sim.catchUp(2 * 3600, { step: 600 });
      return saveJson(q.s);
    };
    expect(play(y) === play(x)).toBe(true);
  }, 90000);

  it('any bag survives: whole counts of materials as pairs, every other bag as it is', () => {
    const row = (s: GameState) => JSON.parse(storedJson(s)).agents[0];
    const fits = { [C]: 3, [A]: 1, [IDS[IDS.length - 1]]: Number.MAX_SAFE_INTEGER };
    expect(row(state([fits]))).toMatchObject({ bag: {}, bagRow: [2, 3, 0, 1, IDS.length - 1, Number.MAX_SAFE_INTEGER] });
    expect(JSON.stringify(bags(same(state([fits, {}, { [B]: 2 }]))))).toBe(JSON.stringify([fits, {}, { [B]: 2 }]));
    for (const odd of [{ [A]: 2, gone_good: 4 }, { [B]: 1.5, [A]: 2 }, { [A]: 2 ** 60 }]) {
      expect(row(state([odd]))).toMatchObject({ bag: odd });
      expect(row(state([odd]))).not.toHaveProperty('bagRow');
      const { gone_good: _, ...known } = odd as Record<string, number>; // (written as it is; a good this build does not know is dropped on opening: tests/aside.test.ts)
      expect(bags(same(state([odd, fits])))).toEqual([known, fits]);
    }
    // (broken in memory already: as from the plain save)
    for (const bad of [{ [A]: 0, [B]: 2 }, { [A]: -1, [B]: 2 }, { [A]: NaN }, { [A]: 'x', [B]: 2 }, { [A]: null }, { [A]: undefined, [B]: 1 }, null, undefined]) same(state([bad, fits]));
  });

  it('any price survives: tenths of any size as text, a snapshot with a finer one as its number row', () => {
    const r = new RNG(7);
    const some = (at: Record<string, number> = {}) => {
      const p: Record<string, number> = {};
      for (const id of IDS) if (r.chance(0.8)) p[id] = r.chance(0.6) && at[id] ? at[id] : Math.round(10 ** (r.next() * 3) * 10) / 10;
      return p;
    };
    const snaps: EconSnap[] = [];
    for (let i = 0; i < 30; i++) snaps.push(snap(100 + i * 10 + (i % 2) / 3, some(snaps[i - 1]?.prices)));
    snaps[9].prices[A] = 1234.56;
    for (const [i, v] of [0.1, 1000.1, 1234.5, 99999.9, 123456789.1, 4.6, 9007199254.7].entries()) snaps[12 + i].prices[IDS[i * 3]] = v;
    snaps[20].prices[IDS[IDS.length - 1]] = 0.1 + 0.2;
    const raw = JSON.parse(storedJson(state([], snaps)));
    expect(raw.history.snapRows.length).toBe(28 * 2);
    expect(raw.history.snaps.map((x: any) => Array.isArray(x.prices)).reduce((n: number, x: boolean) => n + +x, 0)).toBe(2);
    expect(prices(same(state([], snaps)))).toEqual(snaps.map((x) => x.prices));
    // nothing traded, all alike, a good that is gone from one to the next, a time twice, another key, no map at all
    const p = { [A]: 1, [C]: 9999 };
    for (const list of [[{}, p, {}, p], [p, p, p], [p, { [C]: 1 }, { [A]: 1 }, { [B]: 0 }], [p, { gone_good: 2 }, p], [p, { [A]: NaN }, p]]) {
      const s = state([], list.map((x, i) => snap(10 + i, x)));
      expect(prices(same(s))).toEqual(prices(load(saveJson(s))));
    }
    expect(prices(same(state([], [snap(10, p), snap(10, { [A]: 2 }), snap(5, { [A]: 3 })])))).toEqual([p, { [A]: 2 }, { [A]: 3 }]);
    for (const x of [null, undefined, 5, 'x', [1, 2]]) same(state([], [snap(10, p), snap(11, x), snap(12, p)]));
    for (const h of [undefined, null, {}, { snaps: 5 }, { snaps: [] }]) same(Object.assign(state([]), { history: h }));
  });

  it('the written form is pinned (players hold saves in it)', () => {
    const s = state([{ [B]: 4 }], [snap(100, { [A]: 10.8, [C]: 0 }), snap(200, { [A]: 10.8, [B]: 5, [C]: 0 }), snap(300, { [A]: 10.8, [B]: 5 })]);
    const raw = JSON.parse(storedJson(s));
    expect(raw.agents[0].bagRow).toEqual([1, 4]);
    expect(raw.rowKeys).toEqual(IDS);
    expect(raw.history.snaps.map((x: any) => x.prices)).toEqual([{}, {}, {}]);
    // 10.8 is 1080 x 10^-2: 2 + 20 * 9000 + 80 = 180082, in base 93 20 76 34 (5nC), a hole as before (P), a zero (1) |
    // one as before, 5 is 5000 x 10^-3: 175002, 20 21 69 (56g), one as before | two as before (Q), then holes
    expect(raw.history.snapRows).toEqual([100, '5nCP  !', 200, 'P56gP', 300, 'Q']);
    // (1234.5: the mark (Onr, digits 46 76 80), its tenths 12345 lowest first in 46s: 47 + 17, 47 + 38, 5)
    expect(JSON.parse(storedJson(state([], [snap(100, { [B]: 1234.5, [C]: 7 })]))).history.snapRows[1].slice(0, 7)).toBe('POnrbw&');
    // a save in that form, whatever the encoder does later
    const kept = { ...JSON.parse(saveJson(state([{}], s.history!.snaps.map((x) => ({ ...x, prices: {} }))))), rowKeys: [A, B, C] };
    kept.agents[0].bagRow = [1, 4];
    kept.history.snapRows = [100, '5nCP  !', 200, 'P56gP', 300, 'Q'];
    const t = migrate(kept);
    expect(bags(t)).toEqual([{ [B]: 4 }]);
    expect(prices(t)).toEqual(prices(s));
  });

  it('goods added anywhere in the list since: every place still names its own good', () => {
    const s = state([{ [C]: 3, [A]: 1 }], [snap(100, { [A]: 2, [D]: 7 }), snap(200, { [A]: 2, [B]: 1, [D]: 7 })]);
    // the same save as a build with another list wrote it: D where A is today, A where D is
    const raw = JSON.parse(storedJson(s));
    raw.rowKeys = raw.matKeys = [D, B, C, A];
    raw.memKeys = 1;
    raw.agents[0].bagRow = [2, 3, 3, 1];
    raw.history.snapRows = JSON.parse(storedJson(state([], [snap(100, { [D]: 2, [A]: 7 }), snap(200, { [D]: 2, [B]: 1, [A]: 7 })]))).history.snapRows;
    const t = migrate(raw);
    expect(bags(t)).toEqual(bags(s));
    expect(prices(t)).toEqual(prices(s));
  });

  it('after an older build: what is in the bag since is added, thinned snapshots cost the others nothing, its own list changes nothing', () => {
    const s = state([{ [A]: 5, [B]: 2 }, { [C]: 1 }], [snap(100, { [A]: 1, [B]: 9 }), snap(200, { [A]: 1, [B]: 8 }), snap(300, { [A]: 1, [B]: 8, [C]: 4 })]);
    const raw = JSON.parse(storedJson(s));
    // (it writes empty maps as empty rows, a list of its own with its mark, and drops, merges and adds snapshots)
    raw.matKeys = [...raw.matKeys].reverse();
    raw.memKeys = 12345;
    raw.agents[0].bag = { [D]: 7, [A]: 3, [B]: null };
    raw.history.snaps = [{ ...raw.history.snaps[1], faucet: 2, prices: [] }, { ...raw.history.snaps[2], prices: [] }, { ...snap(400, null), prices: [null, 6] }];
    const t = migrate(raw);
    expect(bags(t)).toEqual([{ [A]: 8, [B]: 2, [D]: 7 }, { [C]: 1 }]);
    expect(prices(t)).toEqual([{ [A]: 1, [B]: 8 }, { [A]: 1, [B]: 8, [C]: 4 }, { [IDS[IDS.length - 2]]: 6 }]);
    expect(t.history!.snaps[0].faucet).toBe(2);
    expect(JSON.stringify(t)).not.toMatch(/bagRow|snapRows|rowKeys/);
  });

  it('a damaged row never stops the load nor costs another anything', () => {
    const p = { [A]: 12.5, [B]: 3, [D]: 4321.5 };
    const s = state([{ [A]: 7, [B]: 8 }, { [C]: 5 }], [snap(100, p), snap(200, { ...p, [B]: 4 }), snap(300, { ...p, [C]: 6 })]);
    const json = storedJson(s);
    const sane = (t: GameState) => {
      for (const m of [...bags(t), ...prices(t)]) for (const v of Object.values(m)) expect(Number.isFinite(v) && v >= 0).toBe(true);
      expect(saveJson(load(storedJson(t)))).toBe(saveJson(load(saveJson(t))));
      return t;
    };
    const with_ = (f: (raw: any) => void) => {
      const raw = JSON.parse(json);
      f(raw);
      return sane(migrate(raw));
    };
    const bad = [null, 5, 'x', {}, [], [null], [[]], -1, 1.5, 1e9, '__proto__', 'length', '\u00e9\n', '~'.repeat(400)];
    for (const v of bad) {
      expect(bags(with_((raw) => (raw.agents[0].bagRow = v)))).toEqual([{}, { [C]: 5 }]);
      for (let i = 0; i < 4; i++) {
        const t = with_((raw) => (raw.agents[0].bagRow[i] = v));
        expect(t.agents[1].bag).toEqual({ [C]: 5 });
        expect(t.agents[0].bag[i < 2 ? B : A]).toBe(i < 2 ? 8 : 7); // (the other pair is whole)
      }
      for (const at of [0, 1, 2, 3, 4, 5]) {
        const t = with_((raw) => (raw.history.snapRows[at] = v));
        expect(t.history!.snaps.length).toBe(3);
        if (at > 1) expect(prices(t)[0]).toEqual(p);
      }
      const t = with_((raw) => (raw.history.snapRows = v));
      expect(bags(t)).toEqual(bags(s));
      with_((raw) => (raw.rowKeys = v));
      with_((raw) => (raw.rowKeys[1] = v));
      with_((raw) => (raw.history.snaps[1] = v));
    }
    expect(bags(with_((raw) => raw.agents[0].bagRow.pop()))).toEqual([{ [A]: 7 }, { [C]: 5 }]);
    const text: string = JSON.parse(json).history.snapRows[1];
    for (let i = 0; i < text.length; i++) for (const x of ['', '~', '\\', ' ']) with_((raw) => (raw.history.snapRows[1] = text.slice(0, i) + x + text.slice(i + 1)));
  });

  it('saveGame stores rows, loadGame reads them; a backup code and the realm document stay plain', () => {
    const kept = new Map<string, string>();
    setSaveStorage({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) });
    const s = state([{ [A]: 7 }], [snap(100, { [B]: 3 })]);
    expect(saveGame(s)).toBe(true);
    expect(unpackSave(kept.get(SAVE_KEY)!)).toMatch(/bagRow.*snapRows.*rowKeys/);
    for (const t of [loadGame()!, importSave(exportSave(s))]) {
      expect(bags(t)).toEqual([{ [A]: 7 }]);
      expect(prices(t)).toEqual([{ [B]: 3 }]);
    }
    expect(saveJson(s)).not.toMatch(/bagRow|snapRows|rowKeys/);
  });
});
