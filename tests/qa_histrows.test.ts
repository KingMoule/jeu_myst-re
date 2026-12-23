// QA gate for the price series rows of the stored save (save.ts storedJson, `histRows`): a realm several days old, odd
// buckets against what a plain save keeps, damaged and swapped rows, a trip through a build that does not know the rows,
// the backup copy, a full storage, and the copies that must stay plain.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MATERIALS } from '../src/data/items';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { SAVE_KEY, exportSave, importSave, loadGame, migrate, newGame, saveGame, saveJson, setSaveStorage, storedJson, unpackSave } from '../src/game/save';
import type { GameState, Trade } from '../src/game/state';

const BACKUP_KEY = 'hollowmarch.save.backup'; // (save.ts keeps it to itself)
const SEED = 734;
const load = (json: string) => migrate(JSON.parse(json));
const [A, B, C] = MATERIALS.map((m) => m.id);
const b = (t: number, p: number, q: number): Trade => ({ t, p, q });
const hist = (s: GameState) => JSON.stringify(s.market.history);

function realm(days: number): Game {
  const g = new Game(newGame('Gate', SEED), SEED);
  for (let d = 0; d < days; d++) {
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
    for (let i = 0; i < 300; i++) g.update(0.05 + (i % 11) * 0.0137); // (live trades between the absences)
  }
  g.s.savedAt = 1;
  return g;
}
function traded(history: unknown, time = 1000): GameState {
  const s = newGame('Gate', SEED);
  s.time = time;
  s.savedAt = 1;
  s.market.history = history as GameState['market']['history'];
  return s;
}
/** What a load gives from the plain save and from the stored one. */
const both = (s: GameState) => [hist(load(saveJson(s))), hist(load(storedJson(s)))];

afterEach(() => {
  setSaveStorage(null);
  vi.restoreAllMocks();
});

describe('QA: price series rows', () => {
  it('four days: saved, loaded and saved again is the same text; the exported and realm copies stay plain; an older build and back loses and doubles nothing', () => {
    const g = realm(4);
    const stored = storedJson(g.s);
    const back = load(stored);
    expect(hist(back)).toBe(hist(g.s));
    expect(storedJson(back)).toBe(stored);
    expect(storedJson(load(storedJson(back)))).toBe(stored);
    expect(saveJson(back)).toBe(saveJson(load(saveJson(g.s))));
    expect(Object.values(JSON.parse(stored).market.histRows).every((r) => typeof r === 'string')).toBe(true);

    expect(saveJson(g.s)).not.toContain('histRows');
    expect(hist(importSave(exportSave(g.s)))).toBe(hist(g.s));
    expect(saveJson({ ...g.s, player: undefined, camps: undefined } as unknown as GameState)).not.toContain('histRows');

    // no trade is dated after the realm's clock, or an older build's first one would come before the rows' last
    for (const h of Object.values(g.s.market.history)) expect(h[h.length - 1].t).toBeLessThanOrEqual(g.s.time);

    // the older build: the field means nothing to it, stays on the market and goes into its saves (twice)
    let raw = JSON.parse(stored);
    const rows = raw.market.histRows;
    delete raw.market.histRows;
    const old = new Game(migrate(raw), SEED);
    old.sim.catchUp(3600, { step: 600 });
    for (let i = 0; i < 200; i++) old.update(0.1);
    const since = structuredClone(old.s.market.history);
    expect(Object.keys(since).length).toBeGreaterThan(3);
    raw = JSON.parse(saveJson(old.s));
    raw.market.histRows = rows;
    const now = migrate(raw);
    expect(now.market).not.toHaveProperty('histRows');
    let grown = 0;
    for (const id of new Set([...Object.keys(back.market.history), ...Object.keys(since)])) {
      const [was, later, h] = [back.market.history[id] ?? [], since[id] ?? [], now.market.history[id]];
      const all = [...was, ...later];
      expect(h, id).toEqual(all.slice(all.length - h.length)); // (only the oldest may be trimmed)
      if (h.length < all.length) expect(h.length).toBeGreaterThanOrEqual(80);
      for (let i = 1; i < h.length; i++) expect(h[i].t).toBeGreaterThanOrEqual(h[i - 1].t);
      if (was.length && later.length) grown++;
    }
    expect(grown).toBeGreaterThan(0);
    // and once more: nothing is put behind itself
    expect(hist(load(storedJson(now)))).toBe(hist(now));
  }, 90000);

  it('odd buckets come back exactly as a plain save keeps them', () => {
    const odd = [0, -0, 1, -1, 0.5, 0.1 + 0.2, 1 / 3, 2.675, 1.005, 0.07, 1e-7, 5e-324, 999.995, 1e9 + 0.01, 1e12, 1e15, 2 ** 53, 1e21, 1e300, NaN, Infinity, -Infinity, null, undefined, '5', true, {}, [], Math.PI, 123456.78901234567, 46, 47, 92, 93, 2208, 2209];
    for (const v of odd)
      for (const k of ['t', 'p', 'q'] as const) {
        const [plain, rows] = both(traded({ [A]: [b(10, 2, 1), { ...b(20, 3, 2), [k]: v }, b(30, 4, 3)], [B]: [{ ...b(1, 1, 1), [k]: v }] }));
        expect(rows, `${k} ${String(v)}`).toBe(plain);
      }
    const r = new RNG(11);
    const pick = () => odd[Math.floor(r.next() * odd.length)];
    for (let n = 0; n < 150; n++) {
      const h = Array.from({ length: 1 + Math.floor(r.next() * 120) }, (_, i) => (r.next() < 0.05 ? { t: pick(), p: pick(), q: pick() } : b(r.next() < 0.1 ? r.next() * 9999 : i * 7.3, Math.floor(r.next() * 1e6) / (r.next() < 0.1 ? 1000 : 100), Math.floor(r.next() * 99))));
      const [plain, rows] = both(traded({ [C]: h, [A]: [], [B]: h.slice().reverse() }, 9000));
      expect(rows).toBe(plain);
    }
  }, 60000);

  it('odd names never break a save or a load, nor cost a real material anything', () => {
    const h = [b(700, 2.5, 3)];
    for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', '', ' ', '7', '"\\', 'é\u2028\u{1f525}', '\ud800']) {
      for (const series of [h, [b(9, 2.001, 1)], []]) {
        const own = JSON.parse(`{${JSON.stringify(id)}:${JSON.stringify(series)},${JSON.stringify(A)}:${JSON.stringify(h)}}`);
        const t = load(storedJson(traded(own)));
        expect(t.market.history[A], id).toEqual(h);
        expect(Object.keys(t.market.history), id).toEqual([A]);
        // as rows, and beside them in an older build's own field
        const raw = JSON.parse(storedJson(traded({ [A]: h })));
        raw.market.histRows = JSON.parse(`{${JSON.stringify(id)}:"-5!",${JSON.stringify(A)}:${JSON.stringify(raw.market.histRows[A])}}`);
        raw.market.history = own;
        const u = migrate(raw);
        expect(u.market.history[B]).toBeUndefined();
        expect(({} as Record<string, unknown>)[A]).toBeUndefined();
        new Game(u, SEED).update(0.1);
        load(storedJson(u));
      }
    }
  });

  it('rows cut, swapped or changed cost only their own series, and the realm plays on', () => {
    const g = realm(1);
    const json = storedJson(g.s);
    const ids = Object.keys(g.s.market.history);
    const [x, y] = ids;
    const swapped = JSON.parse(json);
    [swapped.market.histRows[x], swapped.market.histRows[y]] = [swapped.market.histRows[y], swapped.market.histRows[x]];
    const sw = migrate(swapped).market.history;
    expect([sw[x], sw[y]]).toEqual([g.s.market.history[y], g.s.market.history[x]]);
    const r = new RNG(3);
    for (let n = 0; n < 60; n++) {
      const raw = JSON.parse(json);
      const text: string = raw.market.histRows[x];
      const [i, j] = [Math.floor(r.next() * text.length), Math.floor(r.next() * text.length)];
      raw.market.histRows[x] = [text.slice(0, i), text.slice(i), text.slice(0, i) + text.slice(i + 1), text.slice(0, i) + String.fromCharCode(32 + Math.floor(r.next() * 95)) + text.slice(i + 1), text.slice(0, i) + text.slice(j)][n % 5];
      const t = migrate(raw);
      for (const id of ids) if (id !== x) expect(t.market.history[id]).toEqual(g.s.market.history[id]);
      for (const o of t.market.history[x] ?? []) expect(Number.isFinite(o.t) && Number.isFinite(o.p) && o.p >= 0 && Number.isSafeInteger(o.q)).toBe(true);
      if (n < 5) new Game(t, SEED).sim.catchUp(1200, { step: 600 });
      expect(hist(load(storedJson(t)))).toBe(hist(t));
    }
  }, 60000);

  it('the backup copy and a full storage keep the series', () => {
    const kept = new Map<string, string>();
    let room = Infinity;
    setSaveStorage({
      getItem: (k) => kept.get(k) ?? null,
      setItem: (k, v) => {
        let used = v.length;
        for (const [id, w] of kept) if (id !== k) used += w.length;
        if (used > room) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
        kept.set(k, v);
      },
      removeItem: (k) => void kept.delete(k),
    });
    const one = traded({ [A]: [b(700.123456789, 2.5, 1)] });
    const two = traded({ [A]: [b(700.123456789, 2.5, 1), b(800, 3, 1)] });
    let sent = '';
    expect(saveGame(one)).toBe(true);
    expect(saveGame(two, (j) => (sent = j))).toBe(true);
    expect(hist(load(sent))).toBe(hist(two));
    expect(hist(loadGame()!)).toBe(hist(two));
    expect(JSON.parse(unpackSave(kept.get(BACKUP_KEY)!)).market.histRows).toBeDefined();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const good = kept.get(SAVE_KEY)!;
    kept.set(SAVE_KEY, good.slice(0, good.length >> 1));
    expect(hist(loadGame()!)).toBe(hist(one));
    kept.set(SAVE_KEY, good);
    // no room for two copies: the backup gives way
    const three = traded({ [A]: Array.from({ length: 300 }, (_, i) => b(i * 3.3, i / 100, i)), [B]: [b(1, 1, 1)] });
    room = Math.ceil(storedJson(three).length / 2) + 100;
    expect(saveGame(three)).toBe(true);
    expect(hist(loadGame()!)).toBe(hist(three));
    // no room at all: refused, the last save stands and the state in memory is untouched
    room = 10;
    const was = hist(three);
    expect(saveGame(three)).toBe(false);
    expect(hist(three)).toBe(was);
    expect(hist(loadGame()!)).toBe(was);
  });
});
