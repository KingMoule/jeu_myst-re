// QA hunt over v0.245 to v0.250 (2026-12-24): old and damaged saves, the pouch through everything a player does with it, an absence and a
// reload, the item book's first two quests from offer to reward, and the encyclopedia's counts against what really fell.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { BOOK_MATS, pouched } from '../src/data/itembook';
import { MONSTER } from '../src/data/monsters';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { SOLO_REF } from '../src/game/actor';
import { applyElite } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { STACK_MAX, addMat, bagSize, countMat, freeSlots, isPouched } from '../src/game/inventory';
import { mailboxOf } from '../src/game/mail';
import { cancelMyOrder, claimMailbox, destroySlot, marketSell, sortBags } from '../src/game/playerops';
import { accept, claim, handOverTo, questStatus, tickQuests } from '../src/game/quests';
import { migrate, saveJson } from '../src/game/save';
import { fellFrom, haulKeys, haulOf } from '../src/game/spoils';
import { article, openArticles } from '../src/game/wiki';
import { SEED, hero, reload, standAt } from './questkit';

const PARTS = BOOK_MATS.map((m) => m.id).filter(pouched);
const at = (g: Game, id: string) => {
  const s = g.world.station(id as never);
  standAt(g, s.x, s.y + 1);
};
/** The bags keep their shape: the pouch is the tail, whole stacks of known goods, and the bag slots are as many as they were. */
function sound(g: Game, size: number, why = '') {
  const { inv } = g.p;
  expect(bagSize(inv), why).toBe(size);
  inv.forEach((e, i) => {
    expect(isPouched(e), `${why} slot ${i}`).toBe(i >= size);
    if (e?.kind === 'mat') expect(e.qty > 0 && e.qty <= STACK_MAX && Number.isInteger(e.qty) && !!MAT[e.id], `${why} slot ${i} ${JSON.stringify(e)}`).toBe(true);
  });
}
/** Every unit of a good that is the player's, wherever it lies. */
const owned = (g: Game, id: string) =>
  countMat(g.p.inv, id) + countMat(g.p.stash, id) + (mailboxOf(g).mats[id] ?? 0) + g.loot.reduce((n, l) => n + (l.entry?.kind === 'mat' && l.entry.id === id ? l.entry.qty : 0), 0);
const stuff = (g: Game) => {
  for (let i = 0; i < bagSize(g.p.inv); i++) g.p.inv[i] = { kind: 'mat', id: 'ore_copper', qty: STACK_MAX };
};
/** A save as a build before v0.245 wrote it. */
function older(g: Game): any {
  const raw = JSON.parse(saveJson(g.s));
  for (const k of ['felled', 'spoils', 'got', 'dry']) delete raw.player[k];
  delete raw.player.stats.pouch;
  return raw;
}
const beast = (g: Game, kind: string, o: Partial<Monster> = {}): Monster => {
  const m = Object.assign(g.spawnLoose(MONSTER[kind], 8, g.p.x, g.p.y), o);
  m.contrib.set(g.actor.ref, m.maxHp);
  return m;
};

describe('saves', () => {
  it('one from before the pouch opens, plays, and saves again', () => {
    const g = hero(12);
    g.p.stats.kills = 40;
    addMat(g.p.inv, 'hide', 7);
    const b = new Game(migrate(older(g)), SEED);
    expect(b.p.got).toMatchObject({ hide: 1 });
    expect([b.p.felled, b.p.spoils, b.p.dry]).toEqual([undefined, undefined, undefined]);
    b.killMonster(beast(b, 'moss_slime'), SOLO_REF);
    for (let i = 0; i < 20; i++) b.update(0.1);
    expect(haulOf(b.p, 'moss_slime')!.kills).toBe(1);
    for (const h of openArticles(b)) expect(article(b, h.id), h.id).toBeTruthy();
    const c = reload(b);
    expect(c.p.got, 'credited once').toEqual(b.p.got);
    expect(c.p.felled).toEqual(b.p.felled);
  });
  it('damaged spoils, misses and finds are mended, and the book still opens', () => {
    const bad: unknown[] = [null, 7, 'x', [], [1, 2], { nope: 1 }, { moss_slime: null, boar: [NaN, -1] }, { constructor: 5, __proto__: 3 }];
    const text = JSON.stringify(older(hero(12)));
    for (const felled of bad) for (const spoils of bad) for (const other of [undefined, null, 'x', { pt_boartusk: 'x' }, { constructor: 4 }]) {
      const raw = JSON.parse(text);
      Object.assign(raw.player, { felled, spoils, got: other, dry: other });
      const why = JSON.stringify([felled, spoils, other]);
      const p = migrate(raw).player;
      for (const k of haulKeys(p)) expect(haulOf(p, k), why).toBeTruthy();
      expect(() => fellFrom(p, 'hide'), why).not.toThrow();
      expect(Object.values(p.dry ?? {}).every((n) => Number.isFinite(n)), why).toBe(true);
    }
    const raw = older(hero(12));
    Object.assign(raw.player, { felled: 'x', spoils: [], got: 3, dry: { pt_boartusk: -4 } });
    const g = new Game(migrate(raw), SEED);
    g.killMonster(beast(g, 'boar'), SOLO_REF);
    expect(haulOf(g.p, 'boar')!.kills).toBe(1);
    for (const h of openArticles(g)) expect(article(g, h.id), h.id).toBeTruthy();
  });
});

describe('the pouch', () => {
  it('through six hundred sales, moves, sorts, deaths, finds and reloads: nothing lost, nothing doubled', () => {
    for (const seed of [1, 2, 3]) {
      let g = hero(20);
      g.p.stash = g.p.stash.map(() => null);
      g.p.inv = g.p.inv.map(() => null);
      const size = bagSize(g.p.inv);
      const r = new RNG(seed);
      const ids = [...PARTS.slice(0, 4), 'hide', 'ore_copper'];
      const want: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
      for (let k = 0; k < 600; k++) {
        const op = r.int(0, 10);
        const slot = r.int(0, g.p.inv.length - 1);
        const e = g.p.inv[slot];
        const id = ids[r.int(0, ids.length - 1)];
        const why = `seed ${seed} step ${k} op ${op} ${id} slot ${slot}`;
        if (op <= 2) {
          const n = r.int(1, 700);
          g.giveMat(SOLO_REF, id, n);
          want[id] += n;
        } else if (op === 3 && e?.kind === 'mat') {
          const all = r.chance(0.3);
          want[e.id] -= all ? countMat(g.p.inv, e.id) : e.qty;
          at(g, 'vendor');
          g.sellToVendor(slot, all);
        } else if (op === 4) g.stashDeposit(slot);
        else if (op === 5) g.stashWithdraw(r.int(0, g.p.stash.length - 1));
        else if (op === 6) r.chance(0.5) ? g.stashDepositMats() : (g.stashSort(), sortBags(g));
        else if (op === 7) claimMailbox(g);
        else if (op === 8 && e?.kind === 'mat' && r.chance(0.2)) (want[e.id] -= e.qty), destroySlot(g, slot);
        else if (op === 9) r.chance(0.5) ? g.playerDie('a test') : (g = reload(g));
        else if (op === 10) {
          const n = r.int(1, 50);
          want[id] += n;
          const l = { id: 1e6 + k, x: g.p.x, y: g.p.y, entry: { kind: 'mat' as const, id, qty: n }, gold: 0, expires: Infinity };
          if (!g.pickUp(l)) want[id] -= l.entry ? l.entry.qty : 0;
        }
        sound(g, size, why);
        for (const x of ids) expect(owned(g, x), `${why}: ${x}`).toBe(want[x]);
      }
    }
  });
  it('an order for a part taken back gives it back, bags full or not', () => {
    const g = hero(20);
    g.p.inv = g.p.inv.map(() => null);
    const id = PARTS[0];
    addMat(g.p.inv, id, 30);
    stuff(g);
    expect(marketSell(g, id, 1e6, 30)).toEqual([0, 30]);
    sound(g, bagSize(g.p.inv));
    expect(countMat(g.p.inv, id)).toBe(0);
    expect(cancelMyOrder(g, g.s.market.orders.find((o) => o.mat === id && o.price === 1e6)!.id)).toBe(true);
    claimMailbox(g);
    expect(owned(g, id)).toBe(30);
    expect(countMat(g.p.inv, id)).toBe(30);
  });
  it('a part on the ground is taken with full bags, also while the player walks to another drop', () => {
    const g = hero(20);
    stuff(g);
    g.monsters = [];
    g.loot = [];
    const id = PARTS[0];
    const { x, y } = g.p;
    g.dropLoot(x, y, { kind: 'mat', id, qty: 2 }, 0);
    g.update(0.05);
    expect(countMat(g.p.inv, id)).toBe(2);
    expect(freeSlots(g.p.inv)).toBe(0);
    g.dropLoot(x, y, { kind: 'mat', id, qty: 3 }, 0);
    g.dropLoot(x + 6, y, { kind: 'mat', id: 'hide', qty: 1 }, 0);
    g.action = { type: 'loot', loot: g.loot[1] };
    g.path = [[Math.floor(x) + 6, Math.floor(y)]] as never;
    g.update(0.05);
    expect(countMat(g.p.inv, id), 'it needs no room').toBe(5);
  });
  it('a craft takes from the pouch, then the Vault, exactly what the recipe asks', () => {
    const g = hero(20);
    g.p.inv = g.p.inv.map(() => null);
    const size = bagSize(g.p.inv);
    g.p.xp.smithing = xpForLevel(20);
    addMat(g.p.inv, 'pt_boartusk', 1);
    addMat(g.p.stash, 'pt_boartusk', 2, false);
    addMat(g.p.inv, 'fd_heartflint', 3);
    addMat(g.p.inv, 'bar_copper', 5);
    at(g, RECIPE.forge_paringhook.station);
    g.craftStart('forge_paringhook', 2);
    for (let i = 0; i < 400 && g.action; i++) g.update(0.1);
    expect(countMat(g.p.inv, 'tool_paringhook')).toBe(2);
    expect(['pt_boartusk', 'fd_heartflint', 'bar_copper'].map((id) => owned(g, id))).toEqual([1, 1, 3]);
    sound(g, size);
  });
});

describe('an absence', () => {
  it('leaves the pouch, the misses and the record as they were, and a reload after it too', () => {
    const g = hero(20);
    const id = PARTS[0];
    addMat(g.p.inv, id, 12);
    for (let i = 0; i < 25; i++) g.killMonster(beast(g, 'boar'), SOLO_REF);
    g.loot = [];
    const mark = () => JSON.stringify([g.p.inv.filter(isPouched), g.p.dry, g.p.felled, g.p.spoils, g.p.got]);
    const before = mark();
    g.sim.catchUp(8 * 3600, { step: 600 });
    expect(mark()).toBe(before);
    const b = reload(g);
    expect(JSON.stringify([b.p.inv.filter(isPouched), b.p.dry, b.p.felled, b.p.spoils, b.p.got])).toBe(before);
    for (let i = 0; i < 30; i++) b.update(0.1);
    for (const a of b.s.agents) for (const [k, n] of Object.entries(a.bag)) expect(Number.isFinite(n) && n >= 0 && !!MAT[k], `${a.name} ${k} ${n}`).toBe(true);
  }, 120_000);
});

describe('the first two quests of the item book', () => {
  /** Beasts of a kind until `n` of a good are in the bags. The kills it took. */
  const hunt = (g: Game, kind: string, id: string, n: number) => {
    let k = 0;
    for (; countMat(g.p.inv, id) < n; k++) {
      expect(k, `${id} never fell`).toBeLessThan(2000);
      g.p.hp = g.stats.maxHp;
      g.killMonster(beast(g, kind), SOLO_REF);
      for (const l of g.loot.splice(0)) g.pickUp(l);
    }
    return k;
  };
  it('The Hook by the Door, from offer to reward, with full bags and a reload at every step', () => {
    const id = 'q_hook_by_the_door';
    let g = hero(10);
    expect(questStatus(g, id)).not.toBe('available');
    g.p.xp.smithing = xpForLevel(9);
    expect(questStatus(g, id)).toBe('available');
    expect(accept(g, id)).toBe(true);
    const step = () => (tickQuests(g), (g = reload(g)), g.p.quests!.a[id].s);
    hunt(g, 'boar', 'pt_boartusk', 1);
    expect(step()).toBe(1);
    addMat(g.p.inv, 'fd_heartflint', 1);
    expect(step()).toBe(2);
    addMat(g.p.inv, 'bar_copper', 1);
    at(g, 'forge');
    g.craftStart('forge_paringhook', 1);
    for (let i = 0; i < 200 && g.action; i++) g.update(0.1);
    expect(step()).toBe(3);
    hunt(g, 'wolf', 'pt_wolfruff', 1);
    at(g, 'contracts');
    expect(handOverTo(g, id)).toBe(true);
    expect(countMat(g.p.inv, 'pt_wolfruff')).toBe(0);
    g = reload(g);
    expect(questStatus(g, id)).toBe('ready');
    const { gold } = g.p;
    const xp = g.p.xp.smithing;
    expect(claim(g, id)).toBe(true);
    expect(claim(g, id)).toBe(false);
    expect(g.p.gold).toBeGreaterThanOrEqual(gold + 90);
    expect(g.p.xp.smithing).toBeGreaterThan(xp);
    expect(questStatus(reload(g), id)).toBe('done');
  });
  it('Names in Tin, from offer to reward', () => {
    const id = 'q_names_in_tin';
    let g = hero(20);
    expect(accept(g, id)).toBe(true);
    const step = () => (tickQuests(g), (g = reload(g)), g.p.quests!.a[id].s);
    hunt(g, 'husk', 'pt_nametin', 4);
    expect(step()).toBe(1);
    addMat(g.p.inv, 'blk_slate', 2);
    expect(step()).toBe(2);
    const tins = countMat(g.p.inv, 'pt_nametin');
    expect(handOverTo(g, id), 'too far').not.toBe(true);
    at(g, 'guildhall');
    expect(handOverTo(g, id)).toBe(true);
    expect([countMat(g.p.inv, 'blk_slate'), countMat(g.p.inv, 'pt_nametin'), step()]).toEqual([0, tins, 3]);
    expect(handOverTo(g, id)).toBe(true);
    expect(countMat(g.p.inv, 'pt_nametin')).toBe(tins - 4);
    expect(questStatus(g, id)).toBe('ready');
    expect(claim(g, id)).toBe(true);
    expect(g.p.quests!.titles).toContain('Reader of Tins');
  });
});

describe('the encyclopedia', () => {
  it('counts every kill once and all that fell, for each beast of the first lands, elites apart', () => {
    const g = hero(20);
    g.monsters = [];
    for (const kind of ['moss_slime', 'boar', 'wolf', 'husk']) {
      const fell: Record<string, number> = {};
      for (let i = 0; i < 60; i++) {
        const m = beast(g, kind);
        if (i % 10 === 0) applyElite(m, ['hardened'], 'X the Stubborn');
        g.killMonster(m, SOLO_REF);
        for (const l of g.loot.splice(0)) if (l.entry?.kind === 'mat') fell[l.entry.id] = (fell[l.entry.id] ?? 0) + l.entry.qty;
      }
      const [plain, star] = [haulOf(g.p, kind)!, haulOf(g.p, `${kind}*`)!];
      expect([plain.kills, star.kills], kind).toEqual([54, 6]);
      const told: Record<string, number> = {};
      for (const h of [plain, star]) for (const f of h.finds) if (f.what === 'good') told[f.id] = (told[f.id] ?? 0) + f.qty;
      expect(told, kind).toEqual(fell);
      for (const f of plain.finds) expect(f.times <= plain.kills && f.first <= plain.kills, `${kind} ${f.id}`).toBe(true);
    }
  });
});
