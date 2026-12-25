// Goods a save holds that this build does not know (src/game/aside.ts): never lost, never met by the game, back when known.
import { describe, expect, it } from 'vitest';
import { MAT, MATERIALS, type InvEntry, type Item } from '../src/data/items';
import { Game } from '../src/game/game';
import { known } from '../src/game/aside';
import { bagSize, countMat, isPouched } from '../src/game/inventory';
import { exportSave, migrate, newGame, saveJson } from '../src/game/save';
import { sortBags } from '../src/game/playerops';
import { pouched } from '../src/data/itembook';

const SEED = 4242;
const mat = (id: string, qty: number, pouch?: 1): InvEntry => ({ kind: 'mat', id, qty, ...(pouch && { pouch }) });
const sword = (base: string): Item => ({ uid: 'u1', base, tier: 1, ilvl: 1, rarity: 1, affixes: [], dmg: 3, armor: 0, hp: 0, name: 'A blade' }) as unknown as Item;
/** A new save after `put`, read again the way a stored one is. */
const reload = (put: (p: ReturnType<typeof newGame>['player']) => void, from = newGame('Wick', SEED)) => {
  put(from.player);
  return migrate(JSON.parse(saveJson(from, true)));
};
/** `run` in a build that knows `id` too (as `like`). */
const knowing = (id: string, like: string, run: () => void) => {
  MAT[id] = { ...MAT[like], id };
  try {
    run();
  } finally {
    delete MAT[id];
  }
};

describe('goods this build does not know', () => {
  it('loads with them out of the bags, the Vault and the gear, and every slot can be sold, sorted, eaten and stored', () => {
    const s = reload((p) => {
      p.inv[0] = mat('ore_copper', 5);
      p.inv[1] = mat('zz_later', 7);
      p.inv[2] = { kind: 'item', item: sword('zz_blade') };
      p.stash[3] = mat('zz_later', 2);
      p.equip.head = sword('zz_hat');
    });
    expect(s.player.inv.filter(Boolean).every(known)).toBe(true);
    expect(s.player.stash.filter(Boolean).every(known)).toBe(true);
    expect(s.player.equip.head).toBeUndefined();
    const g = new Game(s, SEED);
    g.stashDepositMats();
    g.stashWithdraw(0);
    g.quickEat();
    sortBags(g);
    const size = g.p.inv.length;
    for (let i = 0; i < size; i++) (g.useConsumable(i), g.equip(i), g.sellToVendor(i, true));
    expect(Number.isFinite(g.p.gold)).toBe(true);
    expect(g.s.player.aside).toHaveLength(4);
  });

  it('they ride along in every save and come back to the bags in a build that knows them', () => {
    let s = reload((p) => ((p.inv[1] = mat('zz_later', 7)), (p.stash[3] = mat('zz_later', 2))));
    for (let i = 0; i < 3; i++) s = migrate(JSON.parse(saveJson(s, i % 2 === 0)));
    expect(exportSave(s).length).toBeGreaterThan(0);
    expect(countMat(s.player.inv, 'zz_later')).toBe(0);
    knowing('zz_later', 'ore_copper', () => {
      const back = migrate(JSON.parse(saveJson(s, true)));
      expect(countMat(back.player.inv, 'zz_later')).toBe(9);
      expect(back.player.aside).toBeUndefined();
      // (and once only)
      expect(countMat(migrate(JSON.parse(saveJson(back, true))).player.inv, 'zz_later')).toBe(9);
    });
  });

  it('with no room in the bags they go to the Vault, and with none there they wait', () => {
    const full = (list: (InvEntry | null)[]) => list.fill(mat('ore_copper', 1000));
    knowing('zz_later', 'ore_copper', () => {
      const vault = reload((p) => (full(p.inv), (p.aside = [mat('zz_later', 40)])));
      expect(countMat(vault.player.stash, 'zz_later')).toBe(40);
      const none = reload((p) => (full(p.inv), full(p.stash), (p.aside = [mat('zz_later', 40)])));
      expect(none.player.aside).toEqual([mat('zz_later', 40)]);
      none.player.inv[4] = null;
      const room = migrate(JSON.parse(saveJson(none, true)));
      expect(countMat(room.player.inv, 'zz_later')).toBe(40);
      expect(room.player.aside).toBeUndefined();
    });
  });

  it('leaves no hole in the pouch, and the size of the bags as it was', () => {
    const own = MATERIALS.filter((m) => pouched(m.id)).slice(0, 2).map((m) => m.id);
    expect(own).toHaveLength(2);
    let size = 0;
    const s = reload((p) => {
      size = bagSize(p.inv);
      p.inv.push(mat(own[0], 3, 1), mat('zz_part', 5, 1), mat(own[1], 4, 1));
    });
    expect(bagSize(s.player.inv)).toBe(size);
    expect(s.player.inv.slice(size).map((e) => isPouched(e))).toEqual([true, true]);
    expect(s.player.aside).toEqual([mat('zz_part', 5, 1)]);
  });

  it('what is no good at all is dropped, and a damaged store of them never breaks the load', () => {
    const s = reload((p) => {
      p.inv.splice(0, 6, 7 as never, 'x' as never, mat('ore_copper', NaN), mat('ore_copper', -3), {} as never, mat('ore_copper', 2));
      p.aside = 'broken' as never;
    });
    expect(s.player.inv.slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(countMat(s.player.inv, 'ore_copper')).toBe(2);
    expect(s.player.aside).toBeUndefined();
    const huge = reload((p) => (p.aside = [mat('ore_copper', 1e300), null as never, { kind: 'charm', sort: 3 } as never]));
    expect(huge.player.aside).toHaveLength(2);
    expect(countMat(huge.player.inv, 'ore_copper')).toBe(0);
  });

  it('a sound save is left exactly as it was', () => {
    const s = newGame('Wick', SEED);
    s.player.inv[0] = mat('ore_copper', 5);
    s.player.equip.weapon = sword('sword');
    const was = JSON.stringify([s.player.inv, s.player.stash]);
    const back = migrate(JSON.parse(saveJson(s, true)));
    expect(JSON.stringify([back.player.inv, back.player.stash])).toBe(was);
    expect('aside' in back.player).toBe(false);
  });

  it('sold in play all the same, a good without a price stays where it is', () => {
    const g = new Game(newGame('Wick', SEED), SEED);
    g.p.inv[0] = mat('zz_later', 7);
    const gold = g.p.gold;
    expect(() => g.sellToVendor(0, true)).not.toThrow();
    expect(g.p.inv[0]).toEqual(mat('zz_later', 7));
    expect(g.p.gold).toBe(gold);
  });

  it('in an adventurer\'s bag: dropped, and the realm plays on (it priced them and threw)', () => {
    const from = newGame('Wick', SEED);
    new Game(from, SEED).sim.catchUp(3600);
    from.agents.forEach((a) => (a.bag = { ...a.bag, zz_later: 9, ore_copper: 4 }));
    const s = migrate(JSON.parse(saveJson(from, true)));
    expect(s.agents.length).toBeGreaterThan(0);
    for (const a of s.agents) {
      expect(a.bag.zz_later).toBeUndefined();
      expect(a.bag.ore_copper).toBe(4);
    }
    const g = new Game(s, SEED);
    expect(() => {
      g.sim.catchUp(4 * 3600);
      for (let i = 0; i < 20 * 20; i++) g.update(0.05);
    }).not.toThrow();
  });
});
