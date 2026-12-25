// Save diet 2, second slice: the stored save writes what adventurers remember (price beliefs, the vendor's glut, their
// calling) as rows (save.ts storedJson, MEM_FIELD). Lossless, read beside every older save, and harmless to a build that
// does not know the rows.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LATE_IDS } from '../src/data/aims';
import { MAT, MATERIALS } from '../src/data/items';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { SAVE_KEY, exportSave, importSave, loadGame, migrate, newGame, packSave, saveGame, saveJson, setSaveStorage, storedJson, unpackSave } from '../src/game/save';
import type { AgentState, GameState } from '../src/game/state';

const SEED = 1216;
const load = (json: string) => migrate(JSON.parse(json));
const memory = (s: GameState) => JSON.stringify(s.agents.map((a) => [a.id, a.beliefs, a.vend, a.spec]));

/** A state (its clock at 1000) whose adventurers remember this. */
function minds(...of: Record<string, unknown>[]): GameState {
  const s = newGame('Rows', SEED);
  s.time = 1000;
  s.savedAt = 1;
  s.agents = of.map((m, i) => ({ id: 'a' + (i + 1), name: 'Ada', xp: {}, beliefs: {}, bag: {}, gold: 1, hp: 9, gear: {}, ...m })) as unknown as GameState['agents'];
  return s;
}
/** What a load gives from the stored save must be what it gives from the plain one. */
function same(s: GameState): AgentState[] {
  const was = JSON.stringify(s);
  const [plain, stored] = [saveJson(s), storedJson(s)];
  expect(JSON.stringify(s)).toBe(was);
  expect(saveJson(load(stored))).toBe(saveJson(load(plain)));
  return load(stored).agents;
}
const spec = (more: Record<string, unknown> = {}) => ({ f: 87204.14186112316, g: 3045.8578492983906, c: 0, t: 5e-324, since: 12, d: 900, ...more });
const [A, B] = MATERIALS.map((m) => m.id);

afterEach(() => setSaveStorage(null));

describe('memory rows', () => {
  it('a realm comes back byte for byte, smaller, and plays on exactly as from the plain save', () => {
    const g = new Game(newGame('Rows', SEED), SEED);
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
    g.s.savedAt = 1;
    const s = g.s;
    const stored = storedJson(s);
    const raw = JSON.parse(stored);
    expect(raw.agents.every((a: any) => typeof a.memRows[0] === 'string')).toBe(true);
    const [a, b] = [load(saveJson(s)), load(stored)];
    expect(JSON.stringify(b.agents.map((x) => [x.vend, x.spec]))).toBe(JSON.stringify(s.agents.map((x) => [x.vend, x.spec])));
    expect(saveJson(b)).toBe(saveJson(a));
    expect(storedJson(b)).toBe(stored);
    // (against the same save with its memory plain)
    const plain = JSON.parse(saveJson(s)).agents.reduce((t: number, x: any) => t + JSON.stringify([x.beliefs, x.vend, x.spec]).length, 0);
    expect(raw.agents.reduce((t: number, x: any) => t + JSON.stringify(x.memRows).length, 0)).toBeLessThan(plain * 0.65);
    const play = (x: GameState) => {
      const q = new Game(x, SEED);
      q.sim.catchUp(2 * 3600, { step: 600 });
      return saveJson(q.s);
    };
    expect(play(b)).toBe(play(a));
  }, 60000);

  it('every size of belief survives as its 4 digits', () => {
    const r = new RNG(7);
    const some = () => Object.fromEntries(MATERIALS.map((m) => [m.id, (1 + r.next() * 9) * 10 ** (Math.floor(r.next() * 36) - 18)]));
    const edges = [1, 9.999, 9.9995, 9.99949, 1000, 999.95, 0.1, 0.3, 1e-19, 9.999e25, 1.0005, 123456789, 2.5e22];
    same(minds(...Array.from({ length: 40 }, () => ({ beliefs: some() })), { beliefs: Object.fromEntries(edges.map((v, i) => [MATERIALS[i].id, v])) }));
    // holes, a zero, a short list; and what does not fit the text stays a number row
    same(minds({ beliefs: { [B]: 3 } }, { beliefs: { [A]: 0, [B]: 2 } }));
    for (const v of [-1, 1e-30, 1e40]) {
      const s = minds({ beliefs: { [A]: v, [B]: 2 } });
      expect(JSON.parse(storedJson(s)).agents[0].beliefs).toEqual([v, 2]);
      same(s);
    }
    same(minds({ beliefs: { nothing_known: 4 } }, { beliefs: { [A]: 'x' } }));
  });

  it('vend and spec come back whole, in order, whatever they carry', () => {
    const vend = { t: 5, l: { '#gear': 16.311707581671808, [B]: 1.0000000000000002, [A]: 3, gone_good: 2 } };
    const held = { [B]: 26, [A]: 1 };
    const s = minds({ vend, spec: spec({ held }) }, { vend: { t: 0, l: {} }, spec: spec({ held: {}, was: 'fighter', wasAs: 'miner', at: 7 }) }, { spec: spec() }, { spec: spec({ was: 'fighter', wasAs: 'miner', at: 7, held }) }, { vend });
    const back = same(s);
    expect(JSON.stringify(back.map((a) => [a.vend, a.spec]))).toBe(JSON.stringify(s.agents.map((a) => [a.vend, a.spec])));
    for (const v of [null, 5, 'x', [], {}, { t: 1 }, { t: 1, l: null }, { l: { [A]: 1 }, t: 1 }, { t: NaN, l: {} }, { t: 1, l: { [A]: NaN } }, { t: 1, l: { [A]: 2 }, more: 1 }]) same(minds({ vend: v }));
    const { f, ...headless } = spec();
    for (const v of [null, 5, 'x', [], {}, headless, { ...headless, f }, spec({ d: NaN }), spec({ held: null }), spec({ held: { [A]: 'x' } }), spec({ later: { a: [1] } }), spec({ was: undefined, at: undefined })]) same(minds({ spec: v }));
  });

  it('the written form is pinned (players hold saves in it)', () => {
    const raw = JSON.parse(storedJson(minds({ beliefs: { [A]: 10.846031035202072, [B]: 0 }, vend: { t: 5, l: { '#gear': 2.5, [B]: 4 } }, spec: spec({ held: { [B]: 26 }, was: 'fighter' }) }, {})));
    expect(raw.agents[0]).toMatchObject({ beliefs: {}, vend: 0, spec: 0 });
    // (10.85 is 1085 x 10^-2: 2 + 20 * 9000 + 85 = 180087, in base 93)
    expect(raw.agents[0].memRows).toEqual(['5nH  !', [5, '#gear', 2.5, 1, 4], [87204.14186112316, 3045.8578492983906, 0, 5e-324, 12, 900, [1, 26], { was: 'fighter' }]]);
    expect(raw.agents[1]).not.toHaveProperty('memRows');
    expect(Number.isInteger(raw.memKeys)).toBe(true);
  });

  it('a damaged row never stops the load nor costs another adventurer anything', () => {
    const whole = { beliefs: { [A]: 7, [B]: 8 }, vend: { t: 5, l: { [A]: 2 } }, spec: spec({ held: { [A]: 3 } }) };
    const s = minds(whole, whole);
    const json = storedJson(s);
    const other = JSON.stringify(load(json).agents[1]);
    const rows = JSON.parse(json).agents[0].memRows as any[];
    const bad: unknown[] = [null, 0, 'x', {}, [], [null, null, null], [{}, 'x', {}], ['é\n', [], []], [rows[0].slice(0, 4), rows[1].slice(0, 2), rows[2].slice(0, 3)], ['~~~~~~', [5, 9999, 1, -1, 2, null, 3], rows[2]]];
    for (const at of [1, 2]) for (let i = 0; i < rows[at].length; i++) for (const v of [null, {}, [], 'x', -1]) bad.push(rows.map((r, n) => (n === at ? r.map((x: unknown, j: number) => (j === i ? v : x)) : r)));
    for (const b of bad) {
      const raw = JSON.parse(json);
      raw.agents[0].memRows = b;
      const t = migrate(raw);
      expect(JSON.stringify(t.agents[1])).toBe(other);
      const a = t.agents[0];
      expect(a).not.toHaveProperty('memRows');
      for (const m of MATERIALS) expect(a.beliefs[m.id]).toBeGreaterThan(0);
      if (a.vend) for (const v of [a.vend.t, ...Object.values(a.vend.l)]) expect(Number.isFinite(v)).toBe(true);
      if (a.spec) for (const k of ['f', 'g', 'c', 't', 'since', 'd'] as const) expect(Number.isFinite(a.spec[k])).toBe(true);
      expect(saveJson(load(storedJson(t)))).toBe(saveJson(load(saveJson(t))));
    }
  });

  it('after an older build: what it began anew stays, the rest is read; rows of another list of goods are not', () => {
    const s = minds({ beliefs: { [A]: 7 }, vend: { t: 5, l: { [A]: 2 } }, spec: spec() });
    const older = () => {
      const raw = JSON.parse(storedJson(s));
      const a = raw.agents[0];
      a.beliefs = MATERIALS.map(() => 5); // (it fills every belief, and drops what it cannot read)
      delete a.vend;
      a.spec = spec({ f: 1 });
      return raw;
    };
    const t = migrate(older());
    expect(t.agents[0].beliefs[A]).toBe(5);
    expect(t.agents[0].vend).toEqual({ t: 5, l: { [A]: 2 } });
    expect(t.agents[0].spec!.f).toBe(1);
    expect(t).not.toHaveProperty('memKeys');
    const moved = older();
    moved.matKeys = [B, A, ...moved.matKeys.slice(2)];
    expect(migrate(moved).agents[0].vend).toBeUndefined();
  });

  it('saveGame stores rows, loadGame reads them; a backup code and the realm document stay plain', () => {
    const kept = new Map<string, string>();
    setSaveStorage({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) });
    const s = load(saveJson(minds({ beliefs: { [A]: 7 }, vend: { t: 5, l: { [A]: 2 } }, spec: spec() })));
    expect(saveGame(s)).toBe(true);
    expect(unpackSave(kept.get(SAVE_KEY)!)).toContain('memRows');
    expect(memory(loadGame()!)).toBe(memory(s));
    expect(saveJson(s)).not.toMatch(/memRows|memKeys/);
    expect(memory(importSave(exportSave(s)))).toBe(memory(s));
  });

  it('a save packed by v0.222.0 (before these rows) loads with the memory that version read, and moves to rows', () => {
    const fx = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v0222-memory.json'), 'utf8')) as { memory: string; utf16: string };
    const packed = Buffer.from(fx.utf16, 'base64').toString('utf16le');
    const json = unpackSave(packed);
    expect(json).toContain('gearRows');
    expect(json).not.toContain('memRows');
    const s = load(json);
    expect(s.agents.length).toBe(8);
    // (that version did not know Kilncraft's goods: each is believed at its worth, and the rest is what it read)
    const known = structuredClone(s);
    for (const a of known.agents)
      for (const id of LATE_IDS) {
        expect(a.beliefs[id], id).toBe(MAT[id].baseValue);
        delete a.beliefs[id];
      }
    expect(createHash('sha1').update(memory(known)).digest('hex')).toBe(fx.memory);
    // (what the rows save, on the goods that version knew: every later good adds its own few characters)
    expect(packSave(storedJson(known)).length).toBeLessThan(packed.length);
    const now = packSave(storedJson(s));
    expect(saveJson(load(unpackSave(now)))).toBe(saveJson(load(json)));
  });
});
