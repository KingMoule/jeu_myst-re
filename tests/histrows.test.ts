// Save diet 2, third slice: the stored save writes the Trading Post's price series as text (save.ts storedJson,
// HIST_FIELD). Lossless, read beside every older save, and harmless to a build that does not know the rows.
import { afterEach, describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/data/items';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { SAVE_KEY, exportSave, importSave, loadGame, migrate, newGame, saveGame, saveJson, setSaveStorage, storedJson, unpackSave } from '../src/game/save';
import type { GameState, Trade } from '../src/game/state';

const SEED = 1216;
const load = (json: string) => migrate(JSON.parse(json));
const [A, B, C] = MATERIALS.map((m) => m.id);
const b = (t: number, p: number, q: number): Trade => ({ t, p, q });

/** A state (its clock at 1000) whose Trading Post has seen these trades. */
function traded(history: Record<string, unknown>): GameState {
  const s = newGame('Rows', SEED);
  s.time = 1000;
  s.savedAt = 1;
  s.market.history = history as GameState['market']['history'];
  return s;
}
/** The stored save must load as the plain one does, and write itself again; gives back the loaded series. */
function same(s: GameState): Record<string, Trade[]> {
  const was = JSON.stringify(s);
  const [plain, stored] = [saveJson(s), storedJson(s)];
  expect(JSON.stringify(s)).toBe(was);
  const t = load(stored);
  expect(saveJson(t)).toBe(saveJson(load(plain)));
  expect(saveJson(load(storedJson(t)))).toBe(saveJson(t));
  return t.market.history;
}
/** The stored save as v0.227.0 wrote it: the same rows but for the price series. */
function before(s: GameState): string {
  const raw = JSON.parse(storedJson(s));
  raw.market = JSON.parse(saveJson(s)).market;
  return JSON.stringify(raw);
}

afterEach(() => setSaveStorage(null));

describe('price series rows', () => {
  it('a realm comes back byte for byte, much smaller, and plays on exactly as from the older save', () => {
    const g = new Game(newGame('Rows', SEED), SEED);
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
    for (let i = 0; i < 1200; i++) g.update(0.1 + (i % 7) * 0.0123); // (live trades: times with a long fraction)
    g.s.savedAt = 1;
    const series = Object.values(g.s.market.history);
    expect(series.some((h) => h.some((x) => String(x.t).length > 12))).toBe(true);
    const stored = storedJson(g.s);
    const older = before(g.s);
    const rows = JSON.parse(stored).market.histRows;
    expect(Object.values(rows).every((r) => typeof r === 'string')).toBe(true);
    expect(JSON.stringify(rows).length).toBeLessThan(JSON.stringify(g.s.market.history).length * 0.35);
    const [x, y] = [load(older), load(stored)];
    expect(JSON.stringify(y.market)).toBe(JSON.stringify(g.s.market));
    expect(saveJson(y)).toBe(saveJson(x));
    expect(storedJson(y)).toBe(stored);
    const play = (s: GameState) => {
      const q = new Game(s, SEED);
      q.sim.catchUp(2 * 3600, { step: 600 });
      return saveJson(q.s);
    };
    expect(play(y)).toBe(play(x));
  }, 60000);

  it('every time, price and quantity survives to the last bit', () => {
    const r = new RNG(7);
    for (let n = 0; n < 60; n++) {
      let t = 10 ** (r.next() * 9);
      const h = Array.from({ length: 80 }, () => b((t += r.next() * 10 ** (r.next() * 5)), Math.round(10 ** (r.next() * 9)) / 100, Math.floor(10 ** (r.next() * 6))));
      const s = traded({ [A]: h });
      s.time = t;
      if (n < 50) expect(typeof JSON.parse(storedJson(s)).market.histRows[A]).toBe('string');
      expect(same(s)[A]).toEqual(h);
    }
    const edges = [b(0, 0, 0), b(0, 0.01, 1), b(1.0000000000000002, 46, 46), b(1.9999999999999998, 45.77, 47), b(12, 0.29, 2208), b(12, 1.15, 2209), b(524287.99999999994, 9999999.99, Number.MAX_SAFE_INTEGER)];
    const s = traded({ [A]: edges });
    s.time = 524288; // (a bucket later than the clock is damage)
    expect(same(s)[A]).toEqual(edges);
  });

  it('what does not fit the text is written as it is, and the materials keep their order', () => {
    const fits = [b(5, 2, 1)];
    for (const h of [[b(9, 2, 1), b(5, 2, 1)], [b(5, 2.001, 1)], [b(5, -2, 1)], [b(-5, 2, 1)], [b(5, 2, 1.5)], [b(5, 2, -1)], [{ p: 2, t: 5, q: 1 }], [{ ...b(5, 2, 1), more: 1 }], [b(1e-9, 2, 1)]]) {
      const s = traded({ [C]: fits, [A]: h, [B]: fits });
      expect(JSON.parse(storedJson(s)).market.histRows[A]).toEqual(h);
      expect(JSON.stringify(same(s))).toBe(JSON.stringify(s.market.history));
    }
    // (broken in memory already: as from the plain save)
    for (const h of [[], null, 5, 'x', {}, [null], [5], [b(NaN, 2, 1)], [b(5, NaN, 1), b(6, 2, 1)], [{ t: '5', p: 2, q: 1 }], [{ t: 5 }]]) expect(Object.keys(same(traded({ [B]: fits, [A]: h })))[0]).toBe(B);
    for (const m of [undefined, null, {}, [], 5]) same(Object.assign(traded({}), { market: m }));
    expect(JSON.parse(storedJson(traded({}))).market).not.toHaveProperty('histRows');
  });

  it('the written form is pinned (players hold saves in it)', () => {
    const raw = JSON.parse(storedJson(traded({ [B]: [b(3, 0.1, 1), b(4.25, 0.05, 2), b(4.25, 0.05, 50)] })));
    expect(raw.market.history).toEqual({});
    // 3 s, no fraction (12), up 10 (20), 1 | 1 s and one piece (5), a quarter of 2^19 (15 14 35), down 5 (9), 2 | 0 s and
    // one piece (1), the same, no step (0), 50 (47 + 4, then 1)
    expect(raw.market.histRows).toEqual({ [B]: '-5!' + '&0/D*#' + '!0/D T!' });
    expect(load(JSON.stringify(raw)).market.history).toEqual({ [B]: [b(3, 0.1, 1), b(4.25, 0.05, 2), b(4.25, 0.05, 50)] });
  });

  it('a damaged or unknown series is empty, the others are whole', () => {
    const h = [b(700, 12.5, 60), b(733.1234567, 11.2, 3), b(790, 14, 1)];
    const json = storedJson(traded({ [A]: h, [B]: h }));
    const text: string = JSON.parse(json).market.histRows[A];
    const bad: unknown[] = [null, 5, {}, [], '', [null], 'é', text + '~', text + '!', text + '!!', '~'.repeat(400), text.replace(/^./, '"'), text.slice(0, -1), text.slice(1, 3)];
    for (const v of bad) {
      const raw = JSON.parse(json);
      raw.market.histRows[A] = v;
      raw.market.histRows.gone_good = text;
      const t = migrate(raw);
      expect(t.market.history, String(v)).toEqual({ [B]: h });
      expect(t.market).not.toHaveProperty('histRows');
    }
    // cut or changed anywhere: never a number no reader could use, never a stop
    for (let i = 0; i < text.length; i++)
      for (const v of [text.slice(0, i), text.slice(0, i) + '~' + text.slice(i + 1), text.slice(0, i) + '\\' + text.slice(i + 1)]) {
        const raw = JSON.parse(json);
        raw.market.histRows[A] = v;
        const t = migrate(raw);
        expect(t.market.history[B]).toEqual(h);
        for (const x of t.market.history[A] ?? []) for (const n of [x.t, x.p, x.q]) expect(Number.isFinite(n) && n >= 0).toBe(true);
      }
    for (const rows of [null, 5, 'x', []]) {
      const raw = JSON.parse(json);
      raw.market.histRows = rows;
      expect(migrate(raw).market.history).toEqual({});
    }
  });

  it('after an older build: what it recorded goes behind the rows', () => {
    const raw = JSON.parse(storedJson(traded({ [A]: [b(700, 2, 1), b(800, 3, 1)], [B]: [b(900, 4, 1)] })));
    raw.time = 2000;
    raw.market.history = { [C]: [b(1500, 9, 1)], [A]: [b(1600, 5, 2)], [B]: [b(100, 6, 1)] };
    // (a series that goes back in time is not the rows' sequel: the older build's own stays)
    expect(migrate(raw).market.history).toEqual({ [A]: [b(700, 2, 1), b(800, 3, 1), b(1600, 5, 2)], [B]: [b(100, 6, 1)], [C]: [b(1500, 9, 1)] });
  });

  it('saveGame stores rows, loadGame reads them; a backup code and the realm document stay plain', () => {
    const kept = new Map<string, string>();
    setSaveStorage({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) });
    const h = { [A]: [b(700.123456789, 2.5, 1), b(800, 3, 1)] };
    const s = traded(h);
    expect(saveGame(s)).toBe(true);
    expect(unpackSave(kept.get(SAVE_KEY)!)).toContain('histRows');
    expect(loadGame()!.market.history).toEqual(h);
    expect(saveJson(s)).not.toContain('histRows');
    expect(importSave(exportSave(s)).market.history).toEqual(h);
  });
});
