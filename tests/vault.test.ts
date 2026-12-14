import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { STASH_TAB_COST, STASH_TAB_SIZE } from '../src/game/state';
import { countMat } from '../src/game/inventory';
import { RNG } from '../src/core/rng';
import { makeItem } from '../src/game/loot';

describe('vault', () => {
  it('exists in town on a reachable tile', () => {
    const g = new Game(newGame('T'));
    const st = g.world.station('vault');
    expect(st).toBeTruthy();
    expect(g.world.walkable(st.x, st.y)).toBe(true);
  });

  it('deposits and withdraws materials and items, merging stacks', () => {
    const g = new Game(newGame('T'));
    const p = g.p;
    p.inv[3] = { kind: 'mat', id: 'log_pine', qty: 30 };
    p.inv[4] = { kind: 'mat', id: 'log_pine', qty: 20 };
    expect(g.stashDeposit(3)).toBe(true);
    expect(g.stashDeposit(4)).toBe(true);
    expect(countMat(p.stash, 'log_pine')).toBe(50);
    expect(p.stash.filter(Boolean).length).toBe(1);
    expect(countMat(p.inv, 'log_pine')).toBe(0);
    const it = makeItem(new RNG(1), 'sword', 1, 5, 2);
    p.inv[5] = { kind: 'item', item: it };
    g.stashDeposit(5);
    expect(p.inv[5]).toBeNull();
    const si = p.stash.findIndex((e) => e?.kind === 'item');
    expect(g.stashWithdraw(si)).toBe(true);
    expect(p.inv.some((e) => e?.kind === 'item' && e.item === it)).toBe(true);
    const mi = p.stash.findIndex((e) => e?.kind === 'mat');
    g.stashWithdraw(mi);
    expect(countMat(p.inv, 'log_pine')).toBe(50);
    expect(p.stash.every((e) => !e)).toBe(true);
  });

  it('store-all keeps food and refuses when full', () => {
    const g = new Game(newGame('T'));
    const p = g.p;
    p.inv[7] = { kind: 'mat', id: 'log_oak', qty: 5 };
    expect(g.stashDepositMats()).toBe(1);
    expect(countMat(p.inv, 'food_minnow')).toBe(5);
    p.stash.fill({ kind: 'item', item: makeItem(new RNG(2), 'sword', 1, 1, 0) });
    p.inv[8] = { kind: 'mat', id: 'log_pine', qty: 3 };
    expect(g.stashDeposit(8)).toBe(false);
    expect(countMat(p.inv, 'log_pine')).toBe(3);
  });

  it('sells extra tabs as a gold sink', () => {
    const g = new Game(newGame('T'));
    const p = g.p;
    p.gold = 100;
    expect(g.buyStashTab()).toBe(false);
    p.gold = STASH_TAB_COST[1] + 5;
    expect(g.buyStashTab()).toBe(true);
    expect(p.gold).toBe(5);
    expect(p.stashTabs).toBe(2);
    expect(p.stash.length).toBe(2 * STASH_TAB_SIZE);
    expect(g.s.ledger.goldOut.vault).toBe(STASH_TAB_COST[1]);
  });

  it('migrates a v1 save without a vault', () => {
    const old: any = JSON.parse(JSON.stringify(newGame('Old')));
    delete old.player.stash;
    delete old.player.stashTabs;
    const s = migrate(old);
    expect(s.player.stashTabs).toBe(1);
    expect(s.player.stash.length).toBe(STASH_TAB_SIZE);
    expect(() => new Game(s)).not.toThrow();
  });
});
