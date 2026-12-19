import { describe, expect, it } from 'vitest';
import { BENEFACTOR_DAILY, BENEFACTOR_DAY, BENEFACTOR_MAX, WORK, WORKS_CHAT } from '../src/data/works';
import { Game } from '../src/game/game';
import type { Guild } from '../src/game/guilds';
import { bookDepth, lastPrice, placeOrder } from '../src/game/market';
import { migrate, newGame } from '../src/game/save';
import { isMason } from '../src/game/sim';
import type { AgentState } from '../src/game/state';
import { benefactorRoom, benefactorTick, ensureWorks, laidOn, lowestOpenWork } from '../src/game/works';

const SEED = 5150;

function game() {
  const g = new Game(newGame('Patron', SEED), SEED);
  g.s.market.orders.length = 0;
  return g;
}

/** A non-mason adventurer with a fat purse. */
function patron(g: Game): AgentState {
  const a = g.sim.agents.find((x) => !isMason(x))!;
  a.gold = 5000;
  delete a.bag.blk_field;
  delete a.bag.blk_slate;
  return a;
}

/** The player puts `q` blocks on the book at `p` (the escrow is the goods, taken here by never holding them). */
const ask = (g: Game, mat: string, p: number, q: number) => placeOrder(g.s.market, g.settlement, g.now, 'player', 'sell', mat, p, q);

/** Gold held by the player, every adventurer and every guild bank. */
const goldInRealm = (g: Game) => g.p.gold + g.sim.agents.reduce((t, a) => t + a.gold, 0) + (g.s.guilds?.list ?? []).reduce((t, gd) => t + gd.bank, 0);

describe('ML5 Benefactors', () => {
  it('a rich adventurer buys blocks off the book, lays them in their name, and only tax leaves the realm', () => {
    const g = game();
    const a = patron(g);
    expect(lowestOpenWork(g.s)!.id).toBe('wk_brindle_way');
    ask(g, 'blk_field', 12, 4);
    ask(g, 'blk_field', 14, 10);
    const gold0 = goldInRealm(g);
    const tax0 = g.s.market.taxCollected;
    const said: string[] = [];
    const n = benefactorTick(g, a, null, (t) => said.push(t));
    expect(n).toBe(BENEFACTOR_MAX);
    expect(laidOn(g.s, 'wk_brindle_way')).toBe(BENEFACTOR_MAX);
    expect(g.s.works!.marks.wk_brindle_way[0]).toEqual([a.name, BENEFACTOR_MAX]);
    expect(a.bag.blk_field ?? 0).toBe(0);
    expect(g.s.ledger.matOut!.works).toBe(BENEFACTOR_MAX * 9);
    // the dearer ask was reached: the block's price rose
    expect(lastPrice(g.s.market, 'blk_field')).toBeGreaterThan(12);
    expect(bookDepth(g.s.market, 'blk_field', 'sell')).toBe(14 - BENEFACTOR_MAX);
    const tax = g.s.market.taxCollected - tax0;
    expect(tax).toBeGreaterThan(0);
    expect(goldInRealm(g)).toBeCloseTo(gold0 - tax, 6);
    // one line, from the real lay
    expect(said.length).toBe(1);
    expect(WORKS_CHAT.gift.some((l) => said[0] === l.replace('{work}', 'Brindle Waystone').replace('{n}', String(BENEFACTOR_MAX)))).toBe(true);
  });

  it('leaves dear asks alone and buys nothing with no block on the book', () => {
    const g = game();
    const a = patron(g);
    expect(benefactorTick(g, a, null, null)).toBe(0);
    ask(g, 'blk_field', 60, 10);
    const gold = a.gold;
    expect(benefactorTick(g, a, null, null)).toBe(0);
    expect(a.gold).toBe(gold);
    expect(laidOn(g.s, 'wk_brindle_way')).toBe(0);
  });

  it('is capped per realm day, resets the next day, and the cap survives a save round-trip', () => {
    const g = game();
    const a = patron(g);
    ask(g, 'blk_field', 10, 200);
    let laid = 0;
    for (let i = 0; i < 10; i++) laid += benefactorTick(g, a, null, null);
    expect(laid).toBe(BENEFACTOR_DAILY);
    expect(benefactorRoom(g)).toBe(0);
    const back = migrate(JSON.parse(JSON.stringify(g.s)));
    ensureWorks(back);
    expect(back.works!.benef).toEqual(g.s.works!.benef);
    g.s.time += BENEFACTOR_DAY;
    expect(benefactorRoom(g)).toBe(BENEFACTOR_DAILY);
    expect(benefactorTick(g, a, null, null)).toBe(BENEFACTOR_MAX);
  });

  it('the lowest open course comes first: a finished footing sends gifts to the other work', () => {
    const g = game();
    const a = patron(g);
    ensureWorks(g.s).laid.wk_brindle_way = WORK.wk_brindle_way.courses[0];
    expect(lowestOpenWork(g.s)!.id).toBe('wk_fen_footing');
    ask(g, 'blk_slate', 30, 10);
    expect(benefactorTick(g, a, null, null)).toBe(BENEFACTOR_MAX);
    expect(laidOn(g.s, 'wk_fen_footing')).toBe(BENEFACTOR_MAX);
  });

  it('a guild grant: the bank pays, the giver keeps their purse', () => {
    const g = game();
    const a = patron(g);
    a.gold = 10;
    const gd = { tag: 'OAK', bank: 4000, members: [a.id] } as unknown as Guild;
    ask(g, 'blk_field', 11, 10);
    const said: string[] = [];
    expect(benefactorTick(g, a, gd, (t) => said.push(t))).toBe(BENEFACTOR_MAX);
    expect(a.gold).toBe(10);
    expect(gd.bank).toBeCloseTo(4000 - 11 * BENEFACTOR_MAX, 6);
    expect(said[0]).toContain('<OAK>');
  });

  it('the sim: rich non-masons at the post give over time, masons never do through this path', () => {
    const g = game();
    ask(g, 'blk_field', 12, 400);
    for (const a of g.sim.agents) a.gold = Math.max(a.gold, 3000);
    const masons = new Set(g.sim.agents.filter(isMason).map((a) => a.name));
    for (let i = 0; i < 60; i++) for (const a of g.sim.agents) if (!isMason(a)) g.sim.tradeAtPost(a);
    const marks = g.s.works?.marks.wk_brindle_way ?? [];
    expect(laidOn(g.s, 'wk_brindle_way')).toBeGreaterThan(0);
    expect(laidOn(g.s, 'wk_brindle_way')).toBeLessThanOrEqual(BENEFACTOR_DAILY);
    expect(marks.every(([n]) => !masons.has(n))).toBe(true);
  });

  it('the offline catch-up gives too (coarsely, through the post)', () => {
    const g = game();
    ask(g, 'blk_field', 12, 400);
    for (const a of g.sim.agents) a.gold = Math.max(a.gold, 3000);
    g.sim.catchUp(6 * 3600);
    expect(g.s.works?.benef?.[1] ?? 0).toBeGreaterThan(0);
  });
});
