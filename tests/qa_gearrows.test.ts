// QA gate for the gear rows of the stored save (save.ts storedJson): every kind of item there is, damaged rows against
// what a plain save would have kept, live ticks after a load, the backup copy, the server's copy, and a trip through a build that does not
// know the rows.
import { itemPower } from '../src/game/loot';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BASES, type Item } from '../src/data/items';
import { UNIQUES } from '../src/data/uniques';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { itemName, makeItem } from '../src/game/loot';
import { makeUnique } from '../src/game/sets';
import { SAVE_KEY, exportSave, importSave, loadGame, migrate, newGame, saveGame, saveJson, setSaveStorage, storedJson, unpackSave } from '../src/game/save';
import type { GameState } from '../src/game/state';

const BACKUP_KEY = 'hollowmarch.save.backup'; // (save.ts keeps it to itself)
const SEED = 734;
const load = (json: string) => migrate(JSON.parse(json));
const gearOf = (s: GameState) => JSON.stringify(s.agents.map((a) => [a.id, a.gear]));

function realm(seconds = 86400): Game {
  const g = new Game(newGame('Gate', SEED), SEED);
  g.sim.catchUp(seconds, { maxSeconds: seconds, step: 600 });
  g.s.savedAt = 1;
  return g;
}
function wearing(gear: unknown): GameState {
  const s = newGame('Gate', SEED);
  s.savedAt = 1;
  s.agents = [{ id: 'a1', name: 'Ada', xp: {}, beliefs: {}, bag: {}, gold: 1, hp: 9, gear }] as unknown as GameState['agents'];
  return s;
}
/** What a load gives from the plain save and from the stored one. */
const both = (s: GameState) => [gearOf(load(saveJson(s))), gearOf(load(storedJson(s)))];

function shelf(): Map<string, string> {
  const kept = new Map<string, string>();
  setSaveStorage({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) });
  return kept;
}
afterEach(() => {
  setSaveStorage(null);
  vi.restoreAllMocks();
});

/** Every base at every rarity, every unique, each with a random set of the optional fields in a random order. */
function everyItem(): Item[] {
  const r = new RNG(99);
  const items: Item[] = [];
  for (const b of BASES)
    for (const rarity of [0, 1, 2, 3, 4] as Item['rarity'][]) {
      const it = makeItem(r, b.id, 1 + Math.floor(r.next() * 4), 1 + Math.floor(r.next() * 60), rarity, r.next() < 0.3 ? 'Zoé “the Ox” \u{1f525}\u2028' : undefined);
      it.name = itemName(r, it);
      items.push(it);
    }
  for (const u of UNIQUES) items.push(makeUnique(r, u, 30));
  const extras: [string, () => unknown][] = [
    ['dur', () => [0, 100, r.next() * 100, 1e-13, 5e-324, undefined][Math.floor(r.next() * 6)]],
    ['virtue', () => 'hp'],
    ['grain', () => 'armor'],
    ['recarves', () => 1 + Math.floor(r.next() * 3)],
    ['sockets', () => [{ gem: 'x', n: r.next() }, null]],
    ['attuned', () => ({ by: 'a1', at: r.next() * 1e9 })],
    ['7', () => 'a number for a name'],
  ];
  for (const it of items)
    for (const [k, v] of extras.map((e) => ({ e, at: r.next() })).sort((a, b) => a.at - b.at).map((x) => x.e)) if (r.next() < 0.35) (it as any)[k] = v();
  return items;
}

describe('QA: gear rows', () => {
  it('every base, rarity and unique, worn, mended and with fields to come, comes back byte for byte', () => {
    const items = everyItem();
    expect(items.length).toBeGreaterThan(80);
    const s = wearing(Object.fromEntries(items.map((it, i) => ['slot' + i, it])));
    const [plain, rows] = both(s);
    expect(rows).toBe(JSON.stringify([['a1', s.agents[0].gear]]));
    expect(rows).toBe(plain);
    const json = storedJson(s);
    expect(storedJson(load(json))).toBe(storedJson(load(storedJson(load(json)))));
  });

  it('an odd item is kept exactly as a plain save keeps it', () => {
    const it = makeItem(new RNG(3), BASES[0].id, 1, 5, 2);
    const odd: Record<string, unknown> = {
      uidNumber: { ...it, uid: 7 },
      uidNull: { ...it, uid: null },
      baseNull: { ...it, base: null },
      nan: { ...it, dmg: NaN, hp: Infinity },
      durNull: { ...it, dur: null },
      durNaN: { ...it, dur: NaN },
      durText: { ...it, dur: '5' },
      restNumber: { ...it, virtue: 3, dur: 4 },
      affixNaN: { ...it, affixes: [{ stat: 'hp', value: NaN }] },
      affixSwapped: { ...it, affixes: [{ value: 1, stat: 'hp' }] },
      affixNull: { ...it, affixes: [null] },
      noAffixes: { ...it, affixes: undefined },
      missing: { ...it, armor: undefined },
      empty: {},
    };
    for (const [k, v] of Object.entries(odd)) {
      const [plain, rows] = both(wearing({ weapon: v }));
      expect(rows, k).toBe(plain);
    }
  });

  it('any one damaged row never breaks the load, nor costs another adventurer or slot anything', () => {
    const r = new RNG(5);
    const worn = () => ({ weapon: makeItem(r, BASES[0].id, 1, 5, 2), chest: makeItem(r, BASES[1].id, 2, 9, 3) });
    const s = wearing(worn());
    s.agents.push({ ...s.agents[0], id: 'a2', gear: worn() } as GameState['agents'][0]);
    const json = storedJson(s);
    const row = JSON.parse(json).agents[0].gearRows.weapon as unknown[];
    const bad: unknown[] = [null, 0, 'x', [], {}, [[]], [null]];
    for (let n = 0; n < row.length; n++) bad.push(row.slice(0, n)); // cut short
    for (let n = 0; n < row.length; n++) for (const v of [null, {}, [], 'x', -1]) bad.push(row.map((x, i) => (i === n ? v : x)));
    for (const tail of [[null], ['x'], [5, null], [5, 5], [{ uid: 'other', dur: 2 }]]) bad.push([...row, ...tail]);
    for (const b of bad) {
      const raw = JSON.parse(json);
      raw.agents[0].gearRows.weapon = b;
      const t = migrate(raw);
      expect(t.agents.length).toBe(2);
      expect(JSON.stringify(t.agents[0].gear.chest)).toBe(JSON.stringify(s.agents[0].gear.chest));
      expect(JSON.stringify(t.agents[1].gear)).toBe(JSON.stringify(s.agents[1].gear));
      const uid = (t.agents[0].gear.weapon as Item | undefined)?.uid;
      expect(uid).not.toBe('other');
      load(storedJson(t));
    }
  });

  it('the player, the stash and the Trading Post are written as before', () => {
    const g = realm(6 * 3600);
    const r = new RNG(8);
    g.s.player.equip.chest = { ...makeItem(r, BASES[1].id, 2, 9, 3), dur: 3.3 };
    g.s.player.stash![0] = makeItem(r, BASES[0].id, 2, 9, 4) as never;
    const [a, b] = [JSON.parse(saveJson(g.s)), JSON.parse(storedJson(g.s))];
    const b0 = structuredClone(b);
    // (what they remember, their bags, the price series, their orders and the snapshots' prices have rows of their own: tests/memrows, bagrows, histrows and orderrows)
    for (const x of [a, b]) for (const ag of x.agents) for (const k of ['gear', 'gearRows', 'beliefs', 'vend', 'spec', 'memRows']) delete ag[k];
    expect(migrate(structuredClone(b0)).market.history).toEqual(a.market.history);
    delete b.memKeys;
    const back = migrate(structuredClone(b0));
    expect(back.agents.map((x) => x.bag)).toEqual(a.agents.map((x: { bag: object }) => x.bag));
    expect(back.history).toEqual(migrate(JSON.parse(saveJson(g.s))).history);
    for (const x of [a, b]) for (const ag of x.agents) for (const k of ['bag', 'bagRow']) delete ag[k];
    delete b.rowKeys;
    b.history = a.history;
    expect(migrate(structuredClone(b0)).market.orders).toEqual(a.market.orders);
    delete b.market.histRows;
    delete b.market.orderRows;
    a.market.orders = b.market.orders;
    a.market.history = {};
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(b.market.listings.length).toBeGreaterThan(0);
  }, 60000);

  it('live play after a load is the same, tick for tick, saved again and again on the way', () => {
    const live = realm().s;
    const [plain, rows] = [saveJson(live), storedJson(live)];
    vi.spyOn(Date, 'now').mockReturnValue(1_797_000_000_000);
    // (one after the other: games in one process share the id counter)
    const play = (json: string) => {
      const g = new Game(load(json), SEED);
      const seen: string[] = [];
      for (let i = 1; i <= 600; i++) {
        g.update(0.1);
        if (i % 100) continue;
        storedJson(g.s); // (an autosave must not touch the state)
        seen.push(createHash('sha1').update(JSON.stringify(g.s)).digest('hex'));
      }
      return seen;
    };
    const uninterrupted = play(plain);
    expect(play(rows)).toEqual(uninterrupted);
  }, 60000);

  it('the backup, the server\'s copy and an export of a loaded save hold all the gear', () => {
    const kept = shelf();
    const s = realm().s;
    const worn = gearOf(s);
    let sent = '';
    expect(saveGame(s, (json) => (sent = json))).toBe(true);
    expect(gearOf(load(unpackSave(sent)))).toBe(worn);
    const one = loadGame()!;
    expect(saveGame(one)).toBe(true);
    expect(gearOf(load(unpackSave(kept.get(BACKUP_KEY)!)))).toBe(worn);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    kept.set(SAVE_KEY, kept.get(SAVE_KEY)!.slice(0, 5000)); // a write cut short
    const two = loadGame()!;
    expect(gearOf(two)).toBe(worn);
    expect(atob(exportSave(two))).not.toContain('gearRows');
    expect(gearOf(importSave(exportSave(two)))).toBe(worn);
  }, 60000);

  it('a build that does not know the rows loads, plays and saves: the stronger piece of each slot stays', () => {
    const raw = JSON.parse(storedJson(realm().s));
    const was = new Map<string, Record<string, Item>>(migrate(structuredClone(raw)).agents.map((a) => [a.id, a.gear as Record<string, Item>]));
    // the older build: the field means nothing to it, stays on the adventurer and goes into its save
    const rows = new Map<string, unknown>(raw.agents.map((a: any) => [a.id, a.gearRows]));
    for (const a of raw.agents) delete a.gearRows;
    const old = new Game(migrate(raw), SEED);
    for (const a of old.s.agents) if (rows.get(a.id)) (a as any).gearRows = rows.get(a.id);
    old.sim.catchUp(3600, { step: 600 });
    const mid = new Map(old.s.agents.map((a) => [a.id, { ...a.gear } as Record<string, Item>]));
    const s = load(saveJson(old.s));
    let same = 0;
    for (const a of s.agents) {
      const gear = a.gear as Record<string, Item>;
      expect(a).not.toHaveProperty('gearRows');
      for (const [slot, it] of Object.entries(was.get(a.id) ?? {})) {
        const later = mid.get(a.id)?.[slot];
        expect(gear[slot]).toEqual(later && itemPower(later) >= itemPower(it) ? later : it);
        if (gear[slot].uid === it.uid) same++;
      }
    }
    expect(same).toBeGreaterThan(0);
  }, 60000);
});
