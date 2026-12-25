// Which row of the item book a maker has in mind (src/game/bookfolk.ts bookMind; docs/design/items2.md §1.2).
import { expect, it } from 'vitest';
import { BOOK_IDS, BOOK_RECIPES } from '../src/data/itembook';
import { MAT } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import { AIM_FED, bookMind, bookReady, shutHere } from '../src/game/bookfolk';
import { Game } from '../src/game/game';
import { placeOrder } from '../src/game/market';
import { newGame } from '../src/game/save';

// (the choice was once the greatest of weight times a die: whatever took a light one of thirty rows never sold)
it("the makers' choice comes round to every row that pays, and most to those near their skill", () => {
  const a = new Game(newGame('Wick', 5117), 5117).sim.agents[0];
  a.bag = {};
  for (const k in a.xp) a.xp[k as keyof typeof a.xp] = xpForLevel(52);
  const worth = (id: string) => MAT[id].baseValue;
  const n: Record<string, number> = {};
  for (let t = 0; t < 6000; t++) {
    const r = bookMind(a, t * 7200, false, true, worth);
    if (r) n[r.id] = (n[r.id] ?? 0) + 1;
  }
  const shut = shutHere(false);
  const pays = BOOK_RECIPES.filter((r) => r.level >= 40 && r.level <= 52 && !AIM_FED.includes(r) && !r.inputs.some((i) => shut.has(i.id))).filter(
    (r) => r.outGear || r.inputs.reduce((s, i) => s + worth(i.id) * i.qty, 0) <= 0.8 * worth(r.outMat!.id) * r.outMat!.qty,
  );
  expect(pays.length).toBeGreaterThan(15);
  expect(pays.filter((r) => !(n[r.id] > 10)).map((r) => r.id)).toEqual([]);
  expect(n.pat_windbow ?? 0).toBeLessThan(n.pat_snowcuirass / 5);
});

// (whoever held rime shards and a block for other work boiled salt for ever, and two pinches in three went to the shop)
it('a good of the book made of older goods only waits while a batch of theirs is in the bag or on the book', () => {
  const book = new Set(BOOK_IDS);
  const loose = BOOK_RECIPES.filter((r) => r.outMat && book.has(r.outMat.id) && !r.inputs.some((i) => book.has(i.id)));
  expect(loose.map((r) => r.id)).toContain('brew_rimesalt');
  const g = new Game(newGame('Wick', 5117), 5117);
  const a = g.sim.agents[0];
  const unsold = (g.sim as unknown as { unsold(x: typeof a, name: string): boolean }).unsold;
  for (const k in a.xp) a.xp[k as keyof typeof a.xp] = xpForLevel(60);
  for (const r of loose) {
    const out = r.outMat!;
    a.bag = Object.fromEntries(r.inputs.map((i) => [i.id, i.qty * 9]));
    a.beliefs[out.id] = 3 * MAT[out.id].baseValue;
    expect(bookReady(a, unsold)?.id).toBe(r.id);
    a.bag[out.id] = out.qty;
    expect(bookReady(a, unsold)?.id).not.toBe(r.id);
    delete a.bag[out.id];
    placeOrder(g.s.market, g.settlement, g.now, a.id, 'sell', out.id, 9 * MAT[out.id].baseValue, 1);
    expect([r.id, unsold(a, out.id), bookReady(a, unsold)?.id === r.id]).toEqual([r.id, true, false]);
  }
});
