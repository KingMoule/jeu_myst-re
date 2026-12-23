// The Trading Post's list (src/ui/marketgroups.ts): whatever the book takes is on it.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/data/items';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { marketSell } from '../src/game/playerops';
import { newGame } from '../src/game/save';
import { MARKET_GROUPS } from '../src/ui/marketgroups';

/** Goods that stay out of the list on purpose, with the reason. None today: the book takes every material. */
const LEFT_OUT: Record<string, string> = {};

describe("the Trading Post's list", () => {
  const listed = MARKET_GROUPS.flatMap(([, ids]) => ids);
  it('every material stands in one group, once, and nothing else does', () => {
    expect(MATERIALS.map((m) => m.id).filter((id) => !listed.includes(id) && !(id in LEFT_OUT))).toEqual([]);
    expect([...listed].sort()).toEqual([...new Set(MATERIALS.map((m) => m.id))].filter((id) => !(id in LEFT_OUT)).sort());
  });
  it('the book takes each of them from the bags', () => {
    const g = new Game(newGame('T', 4242), 4242);
    for (const id of listed) {
      g.p.inv.fill(null);
      addMat(g.p.inv, id, 1);
      expect(marketSell(g, id, 1e6, 1), id).toEqual([0, 1]);
      expect(countMat(g.p.inv, id), id).toBe(0);
    }
  });
});
