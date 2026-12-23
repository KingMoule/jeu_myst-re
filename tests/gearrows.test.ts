// Save diet 2: the stored save writes what adventurers wear as rows (save.ts storedJson, GEAR_FIELD). Lossless, read
// beside every older save, and harmless to a build that does not know the rows.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { SAVE_KEY, exportSave, importSave, loadGame, migrate, newGame, packSave, saveGame, saveJson, setSaveStorage, storedJson, unpackSave } from '../src/game/save';
import type { Item } from '../src/data/items';
import type { GameState } from '../src/game/state';

const SEED = 1216;
const load = (json: string) => migrate(JSON.parse(json));
const worn = (s: GameState) => JSON.stringify(s.agents.map((a) => a.gear));

function realm(): Game {
  const g = new Game(newGame('Rows', SEED), SEED);
  g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
  return g;
}

/** A state whose one adventurer wears `gear`. */
function wearing(gear: unknown): GameState {
  const s = newGame('Rows', SEED);
  s.agents = [{ id: 'a1', name: 'Ada', xp: {}, beliefs: {}, bag: {}, gold: 1, hp: 9, gear }] as unknown as GameState['agents'];
  return s;
}
const back = (s: GameState) => load(storedJson(s)).agents[0].gear as Record<string, any>;

const sword = (more: Partial<Item> = {}): Item =>
  ({ uid: 'it_1', base: 'sword', tier: 2, ilvl: 20, rarity: 2, affixes: [{ stat: 'hp', value: 7.040000000000001 }, { stat: 'crit', value: 5 }], dmg: 30, armor: 0, hp: 0, name: 'Probe', ...more }) as Item;

afterEach(() => setSaveStorage(null));

describe('gear rows', () => {
  it('a realm comes back byte for byte, smaller, and plays on exactly as from the plain save', () => {
    const g = realm();
    g.s.savedAt = 1;
    const live = JSON.stringify(g.s);
    const plain = saveJson(g.s);
    const rows = storedJson(g.s);
    expect(JSON.stringify(g.s)).toBe(live); // writing never touches the live state
    expect(rows.length).toBeLessThan(plain.length * 0.92);
    const [a, b] = [load(plain), load(rows)];
    expect(worn(b)).toBe(JSON.stringify(g.s.agents.map((x) => x.gear)));
    expect(saveJson(b)).toBe(saveJson(a));
    expect(storedJson(b)).toBe(rows);
    const play = (s: GameState) => {
      const q = new Game(s, SEED);
      q.sim.catchUp(2 * 3600, { step: 600 });
      return saveJson(q.s);
    };
    expect(play(b)).toBe(play(a));
  }, 60000);

  it('keeps every field, their order and the order of the slots', () => {
    const gear = {
      ring: sword({ uid: 'it_2', base: 'ring', crafter: 'Bo', virtue: 'hp', dur: 87.49999999999984 }),
      weapon: sword(),
      head: sword({ uid: 'it_3', dur: 12, recarves: 2 }), // a field added after the first wear
      chest: sword({ uid: 'it_4', dur: 0 }), // broken stays broken
      legs: sword({ uid: 'it_5', dur: 1e-13 }), // and a hair above it stays whole
      feet: sword({ uid: 'it_6', affixes: [], later: { a: [1] } } as Partial<Item>), // a field of a build to come
    };
    expect(JSON.stringify(back(wearing(gear)))).toBe(JSON.stringify(gear));
    // mended: the field is there, undefined, and JSON leaves it out
    expect(back(wearing({ weapon: sword({ dur: undefined }) }))).toEqual({ weapon: sword() });
  });

  it('writes an item of another shape as it is', () => {
    const { name, ...nameless } = sword();
    const gear = { weapon: { name, ...nameless }, head: nameless, chest: sword({ affixes: [{ stat: 'hp', value: 3, tag: 1 }] as unknown as Item['affixes'] }) };
    expect(JSON.stringify(back(wearing(gear)))).toBe(JSON.stringify(gear));
    expect(back(wearing({}))).toEqual({});
  });

  it('the written form is pinned (players hold saves in it)', () => {
    const agent = JSON.parse(storedJson(wearing({ weapon: sword({ crafter: 'Bo', dur: 9.5 }) }))).agents[0];
    expect(agent.gear).toEqual({});
    expect(agent.gearRows).toEqual({ weapon: ['it_1', 'sword', 2, 20, 2, ['hp', 7.040000000000001, 'crit', 5], 30, 0, 0, 'Probe', 9.5, { crafter: 'Bo' }] });
  });

  it('a damaged row costs that piece only', () => {
    const raw = JSON.parse(storedJson(wearing({ weapon: sword(), head: sword(), chest: sword(), ring: sword() })));
    const rows = raw.agents[0].gearRows;
    rows.weapon = ['it_1'];
    rows.head[5] = null;
    rows.chest[5] = ['hp', 'x', 'crit', 5, 'hp'];
    const gear = migrate(raw).agents[0].gear as Record<string, Item>;
    expect(Object.keys(gear)).toEqual(['chest', 'ring']);
    expect(gear.chest.affixes).toEqual([{ stat: 'crit', value: 5 }]);
    for (const bad of [null, 5, []]) {
      const r = JSON.parse(storedJson(wearing({ weapon: sword() })));
      r.agents[0].gearRows = bad;
      expect(migrate(r).agents[0].gear).toEqual({});
    }
  });

  it('after an older build played on with the rows unread, the stronger piece of each slot stays', () => {
    const raw = JSON.parse(storedJson(wearing({ weapon: sword(), ring: sword({ uid: 'it_2' }) })));
    raw.agents[0].gear.weapon = sword({ uid: 'it_new' });
    const s = migrate(raw);
    expect(s.agents[0].gear).toEqual({ weapon: sword({ uid: 'it_new' }), ring: sword({ uid: 'it_2' }) });
    expect(s.agents[0]).not.toHaveProperty('gearRows');
    const weak = JSON.parse(storedJson(wearing({ weapon: sword() })));
    weak.agents[0].gear.weapon = sword({ uid: 'it_weak', dmg: 0 });
    expect(migrate(weak).agents[0].gear).toEqual({ weapon: sword() });
  });

  it('saveGame stores rows, loadGame reads them; a backup code stays plain', () => {
    const kept = new Map<string, string>();
    setSaveStorage({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) });
    const s = wearing({ weapon: sword({ dur: 3 }) });
    expect(saveGame(s)).toBe(true);
    expect(unpackSave(kept.get(SAVE_KEY)!)).toContain('gearRows');
    expect(loadGame()!.agents[0].gear).toEqual(s.agents[0].gear);
    expect(saveJson(s)).not.toContain('gearRows');
    expect(importSave(exportSave(s)).agents[0].gear).toEqual(s.agents[0].gear);
    // a stored save's own text imports as well
    expect(importSave(btoa(unescape(encodeURIComponent(storedJson(s))))).agents[0].gear).toEqual(s.agents[0].gear);
  });

  it('a save packed by v0.221.0 (before the rows) loads with the gear that version read, and moves to rows', () => {
    const fx = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v0221-gear.json'), 'utf8')) as { gear: string; utf16: string };
    const packed = Buffer.from(fx.utf16, 'base64').toString('utf16le');
    const json = unpackSave(packed);
    expect(json).not.toContain('gearRows');
    const s = load(json);
    expect(s.agents.length).toBe(12);
    expect(createHash('sha1').update(worn(s)).digest('hex')).toBe(fx.gear);
    const now = packSave(storedJson(s));
    expect(now.length).toBeLessThan(packed.length);
    expect(saveJson(load(unpackSave(now)))).toBe(saveJson(load(json)));
  });
});
