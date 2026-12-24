// QA of the solo game after v0.228.1 to v0.229.1: hunter's notes written before the beasts had goods of their own, a sure find with
// full bags, an absence through every kind of save, price rows damaged in a way that still reads, orders and listings for goods
// adventurers never bring in from a hunt, the two recipes at their edges, the carried uniques where they live, and nothing of the
// band in a solo game. The wall clock is pinned: nothing here depends on the day or load.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { beastAt } from '../src/data/beastlore';
import { MAT } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { RECIPE } from '../src/data/recipes';
import { UNIQUE } from '../src/data/uniques';
import { beastRank } from '../src/game/beastlore';
import { article } from '../src/game/wiki';
import { applyElite } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { mailboxOf } from '../src/game/mail';
import { avgPrice, listItem } from '../src/game/market';
import { OPS } from '../src/game/ops';
import { placeSite, rootgrubber, usePlace } from '../src/game/places';
import { cancelMyOrder, claimMailbox, delistMine, listGear, marketBuy, marketSell } from '../src/game/playerops';
import { exportSave, importSave, loadGame, migrate, newGame, saveGame, saveJson, setSaveStorage, storedJson } from '../src/game/save';

const SEED = 1234;
let kept: Map<string, string>;
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(1_798_000_000_000);
  kept = new Map();
  setSaveStorage({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) });
});
afterEach(() => {
  setSaveStorage(null);
  vi.restoreAllMocks();
});

function seeded(g: Game, seed = SEED): Game {
  g.r = new RNG(seed);
  g.sim.r = new RNG(seed + 1);
  return g;
}
const fresh = (seed = SEED) => seeded(new Game(newGame('Wren', seed), seed), seed);
/** The page closed and opened again: through the storage, as the browser does it. */
function reload(g: Game): Game {
  expect(saveGame(g.s)).toBe(true);
  return seeded(new Game(loadGame()!, SEED));
}
const away = (g: Game, seconds: number) => {
  g.sim.catchUp(seconds, { maxSeconds: seconds, step: 600 });
  g.update(0.05);
};
/** Every slot of the bags taken, by goods no test here counts. */
function fill(g: Game) {
  for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] ??= { kind: 'item', item: makeItem(new RNG(i + 1), 'sword', 1, 1, 0) };
}
function fell(g: Game, kind: string, level = 3, elite = false): Monster {
  const m = g.spawnLoose(MONSTER[kind], level, g.p.x + 1, g.p.y);
  if (elite) applyElite(m, ['swift'], 'X the Swift');
  m.contrib.set('player', m.maxHp);
  m.hp = 1;
  g.hitMonster(m, 1e6, 'player');
  return m;
}
const stand = (g: Game, station: string) => {
  const at = g.world.stations.find((s) => s.id === station)!;
  [g.p.x, g.p.y] = [at.x + 0.5, at.y + 1.5];
  g.invuln = 1e9;
};

describe('QA after v0.229.1', () => {
  it('notes kept before the new goods: rank, marks and what was seen stay; a new good is not told of until it falls', () => {
    const g = fresh();
    // a page of v0.228: every kind at its last rank, the goods of then known
    const before = { moss_slime: 'essence', bandit: 'hide', troll: 'frost_shard', golem: 'cinder', toad: 'hide' };
    for (const [k, good] of Object.entries(before)) {
      const at = beastAt(MONSTER[k]);
      (g.p.beasts ??= {})[k] = at[at.length - 1];
      ((g.p.beastSeen ??= {})[k] ??= {})[good] = 7;
    }
    (g.p.beasts!.husk = 3), delete g.p.beastDry;
    const h = seeded(new Game(migrate(JSON.parse(saveJson(g.s))), SEED));
    expect(h.p.beasts).toEqual(g.p.beasts);
    // (hedge bandits carry no hide any more: a good its kind no longer sheds leaves the page)
    const { bandit: _, ...stays } = g.p.beastSeen!;
    expect(MONSTER.bandit.drops.some((d) => d.id === 'hide')).toBe(false);
    expect(h.p.beastSeen).toEqual(stays);
    for (const k of [...Object.keys(before), 'husk']) expect(article(h, `beast.${k}`), k).toBeTruthy();
    for (const k of Object.keys(before)) expect(beastRank(h.p, k), k).toBe(4);
    const news = MONSTER.moss_slime.drops.filter((d) => d.id !== 'essence').map((d) => d.id);
    expect(news.length).toBeGreaterThan(0);
    const names = () => article(h, 'beast.moss_slime')!.spoils!.flatMap((t) => [...t.finds, ...t.before]).map((x) => x.id);
    expect(names()).toEqual(['essence']);
    h.invuln = 1e9;
    for (let i = 0; i < 1500 && !news.every((id) => h.p.spoils?.moss_slime?.[id]); i++) {
      fell(h, 'moss_slime');
      h.monsters.length = h.loot.length = h.floaters.length = 0;
    }
    for (const id of news) expect(names(), id).toContain(id);
    expect(h.p.beastSeen!.moss_slime).toEqual({ essence: 7 });
    const back = reload(h);
    expect(back.p.beastSeen).toEqual(h.p.beastSeen);
    expect(article(back, 'beast.moss_slime')).toEqual(article(h, 'beast.moss_slime'));
  });

  it('Old Rootgrubber with full bags: the find waits in the mail, once, through a save, a backup code and a claim without room', () => {
    let g = fresh();
    g.p.xp.combat = 9000;
    fill(g);
    const full = JSON.stringify(g.p.inv);
    const den = placeSite(g, 'gw_den')!;
    const [x, y] = g.world.approachTile(den.x, den.y, den.x, den.y + 3)!;
    [g.p.x, g.p.y] = [x + 0.5, y + 0.5];
    const wake = () => (usePlace(g, den), rootgrubber(g)!);
    const kill = (m: Monster) => (m.contrib.set('player', m.maxHp), (m.hp = 1), g.hitMonster(m, 1e6, 'player'));
    kill(wake());
    expect(JSON.stringify(g.p.inv)).toBe(full);
    expect(mailboxOf(g).items.length).toBe(1);
    const find = JSON.stringify(mailboxOf(g).items[0]);
    g = reload(g);
    expect(mailboxOf(g).items.map((i) => JSON.stringify(i))).toEqual([find]);
    g = seeded(new Game(importSave(exportSave(g.s))!, SEED));
    claimMailbox(g); // still no room
    expect(mailboxOf(g).items.map((i) => JSON.stringify(i))).toEqual([find]);
    g.p.inv[3] = null;
    claimMailbox(g);
    expect(mailboxOf(g).items).toEqual([]);
    expect(JSON.stringify((g.p.inv[3] as any).item)).toBe(find);
    // he pays no second time
    g.s.time += 1e5;
    [g.p.x, g.p.y] = [x + 0.5, y + 0.5];
    const again = wake();
    if (again) kill(again);
    expect(mailboxOf(g).items).toEqual([]);
  });

  it('eight hours away, then stored, exported and plain: the same realm from all three, and it lives on alike', () => {
    const g = fresh();
    away(g, 8 * 3600);
    expect(Object.keys(g.s.market.history).length).toBeGreaterThan(10);
    const plain = saveJson(migrate(JSON.parse(saveJson(g.s))));
    const stored = loadAfter(g);
    const code = importSave(exportSave(g.s))!;
    expect(saveJson(stored)).toBe(plain);
    expect(saveJson(code)).toBe(plain);
    const live = [stored, code].map((s) => {
      const h = seeded(new Game(s, SEED));
      away(h, 3600);
      return saveJson(h.s);
    });
    expect(live[0]).toBe(live[1]);
  }, 30_000);

  it('price rows that are no rows at all, and rows that still read but tell of days to come: prices stay sane and trade goes on', () => {
    const g = fresh();
    away(g, 4 * 3600);
    const json = storedJson(g.s);
    for (const bad of [null, 7, 'x', [], ['x'], { nope: 'x', __proto__x: 1 }]) {
      const raw = JSON.parse(json);
      raw.market.histRows = bad;
      const h = seeded(new Game(migrate(raw), SEED));
      expect(h.s.market.history).toEqual({});
      expect((h.s.market as any).histRows).toBeUndefined();
    }
    const id = Object.keys(g.s.market.history).sort((a, b) => g.s.market.history[b].length - g.s.market.history[a].length)[0];
    // one character of the first bucket's time changed, each way it can be: the text still reads
    let read = 0;
    const late: number[] = [];
    for (let c = 33; c < 127; c++) {
      const raw = JSON.parse(json);
      const text: string = raw.market.histRows[id];
      raw.market.histRows[id] = text[0] + text[1] + String.fromCharCode(c) + text.slice(3);
      const s = migrate(raw);
      const h = s.market.history[id];
      if (!h?.length) continue;
      read++;
      if (h.some((b) => b.t > s.time)) late.push(c);
    }
    expect(read).toBeGreaterThan(0);
    expect(late).toEqual([]);
    // a whole series moved past the clock would hold the average for good
    const raw = JSON.parse(json);
    raw.market.histRows[id] = [{ t: raw.time + 1e7, p: 99999, q: 1e6 }];
    const h = seeded(new Game(migrate(raw), SEED));
    away(h, 3600);
    expect(avgPrice(h.s.market, id, h.now)).toBeLessThan(MAT[id].baseValue * 50);
  }, 30_000);

  it('orders and a listing for goods of a beast\'s own: nothing lost or doubled over an absence and a reload', () => {
    let g = fresh();
    g.p.gold = 100_000;
    const own = ['herb_dawnpetal', 'mote_bright', 'seed_moonbarley', 'crop_cinderpepper'];
    const price = Object.fromEntries(own.map((id) => [id, Math.ceil(MAT[id].baseValue * 1.2)]));
    const has = (id: string) => countMat(g.p.inv, id) + (mailboxOf(g).mats[id] ?? 0);
    for (const id of own) expect(marketBuy(g, id, price[id], 10), id).toBeGreaterThanOrEqual(0);
    addMat(g.p.inv, 'herb_rimebell', 20);
    expect(marketSell(g, 'herb_rimebell', 9999, 20)).toEqual([0, 20]);
    g.p.inv[20] = { kind: 'item', item: makeItem(new RNG(9), 'sword', 1, 1, 1) };
    const listed = listGear(g, 20, 99_999)!;
    expect(listed).toBeTruthy();
    for (let i = 0; i < 1200; i++) g.sim.update(0.5);
    away(g, 6 * 3600);
    g = reload(g);
    away(g, 6 * 3600);
    const mine = () => g.s.market.orders.filter((o) => o.owner === 'player');
    let spent = 0;
    for (const id of own) {
      const rest = mine().filter((o) => o.mat === id).reduce((s, o) => s + o.qty, 0);
      expect(has(id) + rest, id).toBe(10);
      spent += has(id) * price[id];
    }
    for (const o of [...mine()]) expect(cancelMyOrder(g, o.id)).toBe(true);
    expect(mine()).toEqual([]);
    expect(has('herb_rimebell')).toBe(20);
    expect(delistMine(g, listed.id)).toBe(true);
    const gold = g.p.gold + mailboxOf(g).gold;
    expect(gold).toBeGreaterThanOrEqual(100_000 - spent - 1e-6);
    expect(Number.isFinite(gold)).toBe(true);
    // an unknown good is refused, and a listing of an adventurer's survives the trip
    expect(marketBuy(g, 'constructor', 5, 1)).toBe(-1);
    listItem(g.s.market, g.now, g.s.agents[0].id, g.s.agents[0].name, makeItem(new RNG(3), 'sword', 1, 1, 1), 50);
    const n = g.s.market.listings.length;
    expect(reload(g).s.market.listings.length).toBe(n);
  }, 30_000);

  it('the two recipes: exact costs, a batch that runs dry stops, and with full bags the goods go to the mail', () => {
    for (const id of ['tan_cure_coil', 'brew_shardphilter']) {
      const g = fresh();
      const r = RECIPE[id];
      const real = g.level.bind(g);
      vi.spyOn(g, 'level').mockImplementation((s) => (s === r.skill ? r.level : real(s)));
      vi.spyOn(g.r, 'chance').mockReturnValue(false); // (no materials saved)
      stand(g, r.station);
      g.p.inv.fill(null);
      g.p.stash.fill(null);
      const run = (n: number) => {
        g.craftStart(id, n);
        for (let i = 0; i < 1000 && g.action; i++) g.update(0.05);
        expect(g.action).toBeNull();
      };
      const out = r.outMat!;
      for (const i of r.inputs) addMat(g.p.inv, i.id, i.qty * 3);
      run(5); // three can be made
      expect(countMat(g.p.inv, out.id), id).toBe(out.qty * 3);
      for (const i of r.inputs) expect(countMat(g.p.inv, i.id), i.id).toBe(0);
      // one short: nothing starts, nothing is taken
      for (const i of r.inputs) addMat(g.p.inv, i.id, i.qty);
      g.takeCraftMat(r.inputs[0].id, 1);
      run(1);
      expect(countMat(g.p.inv, out.id)).toBe(out.qty * 3);
      for (const i of r.inputs.slice(1)) expect(countMat(g.p.inv, i.id)).toBe(i.qty);
      // no room for what comes out: the materials stay in use of their slots
      g.p.inv.fill(null);
      for (const i of r.inputs) addMat(g.p.inv, i.id, i.qty * 3);
      fill(g);
      run(1);
      expect(countMat(g.p.inv, out.id) + (mailboxOf(g).mats[out.id] ?? 0), id).toBe(out.qty);
      expect(mailboxOf(g).mats[out.id], id).toBe(out.qty);
      const back = reload(g);
      expect(mailboxOf(back).mats[out.id], id).toBe(out.qty);
    }
  });

  it('every unique carried in a solo realm falls from an elite of a kind and level that lives there', () => {
    const g = fresh();
    const left = new Set(Object.values(MONSTER).filter((d) => d.carry && !d.realm).map((d) => `${d.id}:${d.carry}`));
    expect(left.size).toBeGreaterThan(8);
    g.invuln = 1e9;
    for (const s of g.world.spawners) {
      const key = `${s.def.id}:${s.def.carry}`;
      if (!left.has(key) || s.level + 1 < UNIQUE[s.def.carry!].minIlvl) continue;
      for (let i = 0; i < 1000 && left.has(key); i++) {
        fell(g, s.def.id, s.level, true);
        if (g.loot.some((l) => l.entry?.kind === 'item' && l.entry.item.uniqueId === s.def.carry)) left.delete(key);
        g.monsters.length = g.loot.length = g.floaters.length = 0;
      }
    }
    expect([...left]).toEqual([]);
  }, 30_000);

  it('nothing of the band in solo: not in the sim, the orders, nor a save lived in for a day', () => {
    const g = fresh();
    expect(g.sim.band).toBeNull();
    away(g, 24 * 3600);
    for (let i = 0; i < 200; i++) g.update(0.1);
    for (const op of ['bandAsk', 'bandPart', 'bandSeen'] as const) expect((OPS as any)[op].run(g, op === 'bandAsk' ? 'x' : 0, 0), op).toBe('none');
    const raw = JSON.parse(saveJson(g.s));
    expect(Object.keys(raw.player).filter((k) => /band|company/i.test(k))).toEqual([]);
    expect(Object.keys(raw).filter((k) => /^band|company/i.test(k))).toEqual([]);
    expect(reload(g).sim.band).toBeNull();
  }, 30_000);
});

function loadAfter(g: Game) {
  expect(saveGame(g.s)).toBe(true);
  return loadGame()!;
}
