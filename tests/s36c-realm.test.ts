// S3.6c (docs/design/server-s3.md "Build plan S3.6c"): what a shared realm keeps over a restart (an open rift, answered omens, the
// outposts found), how much one player may leave on the book, and what forgetting a player takes out. On the solo map with a keeper.
import { describe, expect, it } from 'vitest';
import { OUTPOST_ID } from '../src/data/outpost';
import { RIFT_BOSSES } from '../src/data/monsters';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { forgetPlayer } from '../src/game/forget';
import { claimCroft, sendToPost } from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { ORDERS_FULL, PLAYER_ORDERS, listItem, ordersBy, placeOrder } from '../src/game/market';
import { makeItem } from '../src/game/loot';
import { OPS } from '../src/game/ops';
import { outpostFoundByAny, outpostTick, ensureOutpost } from '../src/game/outpost';
import { placesTick } from '../src/game/places';
import { marketBuy, marketSell } from '../src/game/playerops';
import { migrate, newGame, saveJson } from '../src/game/save';
import { SCALE_CAP } from '../src/game/shares';
import { SEED, as, fresh, openRift, withKeeper } from './s33b-kit';

/** The realm of `g` after a restart: the same GameState read back, a keeper, nobody in. */
function restarted(g: Game): Game {
  const g2 = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
  g2.r = new RNG(7);
  g2.wallClock = g.wallClock;
  const ch = newGame('Keeper', SEED).player;
  ch.x = ch.y = 1.5;
  g2.useKeeper(ch);
  return g2;
}
const rift = (g: Game) => (g.sim as unknown as { updateRift(): void }).updateRift();
const guardian = (g: Game) => (g.sim as unknown as { riftBoss: Game['monsters'][number] | null }).riftBoss!;

describe('S3.6c: a restart in the middle of a rift', () => {
  const open = () => {
    const t = withKeeper();
    t.g.s.rift.opensAt = t.g.now;
    rift(t.g);
    expect(t.g.s.rift.active).toBe(true);
    return t;
  };
  it('the guardian is where it was, as big and as hurt, with who hurt it; the next player grows it from its own health', () => {
    const { g, a, b } = open();
    const m = guardian(g);
    const own = m.maxHp;
    // two on it: grown for two (1 + 0.7), then wounded
    m.baseHp = own;
    m.maxHp = Math.round(own * 1.7);
    m.scaledFor = 2;
    m.hp = m.maxHp - 50;
    Object.assign(g.s.rift, { bossHp: m.hp, bossMaxHp: m.maxHp, contrib: { [a.ref]: 30, [b.ref]: 20 } });
    const g2 = restarted(g);
    rift(g2);
    const back = guardian(g2);
    expect(g2.s.rift.active).toBe(true);
    expect([back.name, back.maxHp, back.hp, back.baseHp, back.scaledFor]).toEqual([RIFT_BOSSES[g.s.rift.bossIdx].name, m.maxHp, m.maxHp - 50, own, 2]);
    expect([back.homeX, back.homeY]).toEqual([m.homeX, m.homeY]);
    expect([...back.contrib]).toEqual([[a.ref, 30], [b.ref, 20]]);
    expect(g2.monsters.filter((x) => x.boss && !x.dead && !x.worldBoss)).toHaveLength(1);
  });
  it('a bar nobody could have made is brought back to the most it can be; past its time, or with no guardian left, the rift closes', () => {
    const { g } = open();
    const own = guardian(g).maxHp;
    Object.assign(g.s.rift, { bossHp: own * 50, bossMaxHp: own * 50 });
    const g2 = restarted(g);
    rift(g2);
    expect(guardian(g2).maxHp).toBe(Math.round(own * (1 + 0.7 * (SCALE_CAP - 1))));
    for (const broken of [{ closesAt: g.now - 1 }, { bossHp: 0 }, { bossIdx: 99 }]) {
      const t = open();
      Object.assign(t.g.s.rift, broken);
      const g3 = restarted(t.g);
      rift(g3);
      expect(g3.s.rift.active).toBe(false);
    }
  });
  it('solo a reload still ends it', () => {
    const g = fresh();
    g.s.rift.opensAt = g.now;
    rift(g);
    const g2 = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    rift(g2);
    expect(g2.s.rift.active).toBe(false);
  });
});

describe('S3.6c: what the realm remembers', () => {
  it('omens: kept with the realm, repaired on load, never in a solo save', () => {
    const { g } = withKeeper();
    openRift(g, 'ar_beacon');
    placesTick(g, true);
    expect(Object.keys(g.s.omens!)).toContain('ar_beacon');
    const s = JSON.parse(saveJson(g.s));
    const good = s.omens.ar_beacon;
    s.omens = { ar_beacon: good, nowhere: ['x', 1], mf_shrine: 'x', ar_forge: [3, 0], ww_harp: ['k', -1] };
    expect(migrate(s).omens).toEqual({ ar_beacon: good });
    const none = JSON.parse(saveJson(g.s));
    none.omens = [];
    expect('omens' in migrate(none)).toBe(false);

    const solo = fresh();
    openRift(solo, 'ar_beacon');
    placesTick(solo, true);
    expect('omens' in solo.s).toBe(false);
  });
  it('an outpost one player found stays known to the realm when they leave, and after a restart; it is nobody else\'s find', () => {
    const { g, a, b } = withKeeper();
    expect(outpostFoundByAny(g)).toBe(false);
    ensureOutpost(b.mine).found.push(OUTPOST_ID);
    outpostTick(g, true);
    g.removeActor(b.id);
    expect(outpostFoundByAny(g)).toBe(true);
    expect(a.mine.outpost?.found ?? []).toEqual([]);
    expect(outpostFoundByAny(restarted(g))).toBe(true);

    const solo = fresh();
    ensureOutpost(solo.s).found.push(OUTPOST_ID);
    outpostTick(solo, true);
    expect(solo.s.outpost!.known).toBeUndefined();
  });
});

describe('S3.6c: 40 orders waiting per player', () => {
  it('the next one that would wait is refused, with words, and nothing is taken; one that is filled at once goes through; the other player has their own 40', () => {
    const { g, a, b } = withKeeper();
    g.s.market.orders.length = 0;
    as(g, a, () => {
      g.p.gold = 100_000;
      addMat(g.p.inv, 'log_pine', 60);
      for (let i = 0; i < PLAYER_ORDERS; i++) expect(marketSell(g, 'log_pine', 50, 1)).toEqual([0, 1]);
      const had = g.p.gold;
      expect(marketSell(g, 'log_pine', 50, 5)).toEqual([-1, 0]);
      expect(marketBuy(g, 'log_oak', 2, 5)).toBe(-2);
      expect([countMat(g.p.inv, 'log_pine'), g.p.gold, ordersBy(g.s.market, a.ref).length]).toEqual([20, had, PLAYER_ORDERS]);
    });
    as(g, b, () => {
      g.p.gold = 1000;
      expect(marketBuy(g, 'log_pine', 9, 3)).toBe(0);
    });
    as(g, a, () => {
      expect(marketSell(g, 'log_pine', 9, 5)).toEqual([-1, 0]); // (only 3 of the 5 would be bought)
      expect(marketSell(g, 'log_pine', 9, 3)).toEqual([3, 3]);
    });
    const buy = OPS.marketBuy as unknown as { ok(r: unknown): unknown; msg(r: unknown): unknown };
    const sell = OPS.marketSell as unknown as typeof buy;
    expect([buy.ok(-2), buy.msg(-2), buy.ok(-1), buy.msg(-1), buy.ok(0)]).toEqual(['refused', ORDERS_FULL, 'gold', undefined, null]);
    expect([sell.ok([-1, 0]), sell.msg([-1, 0]), sell.ok(null), sell.msg(null), sell.ok([0, 5])]).toEqual(['refused', ORDERS_FULL, 'missing', undefined, null]);
  });
  it('the croft\'s carter leaves on the rack what the book has no room for, and says why', () => {
    const { g, a } = withKeeper();
    const toasts: string[] = [];
    g.on('toast', (x: string) => toasts.push(x));
    g.s.market.orders.length = 0;
    const c = g.world.croft!;
    a.ch.x = c.bx + 4.5;
    a.ch.y = c.by + 4.5;
    a.ch.gold = 50_000;
    as(g, a, () => {
      expect(claimCroft(g)).toBe(true);
      addMat(g.p.inv, 'log_pine', 60);
      for (let i = 0; i < PLAYER_ORDERS; i++) marketSell(g, 'log_pine', 50, 1);
      a.mine.homestead!.ready = { food_minnow: 12 };
      toasts.length = 0;
      expect(sendToPost(g)).toEqual({ sold: 0, listed: 0, gold: 0 });
      expect([a.mine.homestead!.ready, toasts]).toEqual([{ food_minnow: 12 }, [ORDERS_FULL]]);
      g.s.market.orders.length = 0;
      expect(sendToPost(g).listed).toBe(12);
    });
  });
  it('solo there is no limit', () => {
    const g = fresh();
    addMat(g.p.inv, 'log_pine', 60);
    for (let i = 0; i < PLAYER_ORDERS + 5; i++) expect(marketSell(g, 'log_pine', 5000, 1)).toEqual([0, 1]);
  });
});

describe('S3.6c: a player forgotten', () => {
  it('nothing in the realm\'s save says their ref any more; what is the others\' is untouched; twice is the same as once; never one who is in', () => {
    const { g, a, b } = withKeeper();
    const s = g.s;
    const m = s.market;
    const ref = b.ref;
    expect(() => forgetPlayer(g, ref)).toThrow();
    placeOrder(m, g.settlement, g.now, ref, 'sell', 'log_oak', 900, 4);
    placeOrder(m, g.settlement, g.now, ref, 'buy', 'log_oak', 0.5, 10);
    placeOrder(m, g.settlement, g.now, `sponsor:${ref}`, 'sell', 'log_oak', 901, 2);
    placeOrder(m, g.settlement, g.now, a.ref, 'sell', 'log_oak', 902, 3);
    listItem(m, g.now, ref, 'Bryn', makeItem(g.r, 'sword', 1, 5, 1), 77);
    s.sponsorCargo = { mat: 'log_oak', qty: 3, by: ref };
    const c = s.contracts.open;
    c.length = 0;
    c.push({ id: 901, patron: 'the Quartermaster', mat: 'log_oak', qty: 5, gold: 40, skill: 'logging', xp: 60, postedAt: g.now, expiresAt: g.now + 9000, forYou: true, to: ref } as never);
    s.agents[0].bonds = { [ref]: 30, [a.ref]: 10 };
    s.rift.contrib = { [ref]: 5, [a.ref]: 6 };
    g.removeActor(b.id);
    (m.away ??= {})[ref] ??= { gold: 12, mats: {}, items: [] } as never;
    g.loot.push({ owner: ref } as never);
    g.monsters[0].contrib.set(ref, 3);
    expect(saveJson(s)).toContain(`"${ref}"`);

    forgetPlayer(g, ref);
    const once = saveJson(s);
    expect(once).not.toContain(`${ref}"`);
    expect(ordersBy(m, a.ref)).toHaveLength(1);
    expect(s.contracts.open).toMatchObject([{ id: 901 }]);
    expect('forYou' in s.contracts.open[0]).toBe(false);
    expect(s.sponsorCargo).toBeUndefined();
    expect(s.agents[0].bonds).toEqual({ [a.ref]: 10 });
    expect(s.rift.contrib).toEqual({ [a.ref]: 6 });
    expect(g.loot.some((l) => l.owner === ref) || g.monsters[0].contrib.has(ref)).toBe(false);
    forgetPlayer(g, ref);
    expect(saveJson(s)).toBe(once);
  });
});
