// The item book's format, whole: a shelf with one of everything (tests/fixtures/bookshelf.ts) in the real one's place, and
// what players and adventurers do with it. docs/design/items2.md, "How items are managed".
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/data/book/shelves', async () => ({ SHELVES: [(await import('./fixtures/bookshelf')).FIXTURE] }));
import { RNG } from '../src/core/rng';
import { BOOK_IDS, ITEM, ITEMS, PATTERN, beastRows, findRows, type BookRow } from '../src/data/itembook';
import { MAT, MATERIALS, type Item } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { RECIPE, RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { agentFinds, agentPart, agentSpoils, crewParts, farParts, playerFinds, playerPart, playerSpoils } from '../src/game/bookdrops';
import { bookMind, bookReady, bookWants, rowListed, shutHere } from '../src/game/bookfolk';
import { makePattern, pieceWorth } from '../src/game/bookgear';
import { makeContract, oddAsk, playerHandIn, tickContracts } from '../src/game/contracts';
import { applyOp } from '../src/game/enchanting';
import { Game, type Monster } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { itemValue } from '../src/game/loot';
import { migrate, newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { shelfFaults } from '../scripts/lib/bookrules';
import { build, realUses } from '../scripts/lib/itemgraph';
import { FIXTURE } from './fixtures/bookshelf';

const SEED = 5117;
const row = (beast: string): BookRow => beastRows(beast)[0];
let g: Game;
beforeEach(() => void (g = new Game(newGame('Wick', SEED), SEED)));
const wolf = (): Monster => g.monsters.find((m) => !m.dead && m.def.id === 'wolf' && !m.boss && !m.elite && !m.lurk)!;
/** `n` paid kills of a wolf: how many parts fell. */
const kills = (m: Monster, n: number, then?: (got: number) => void): number => {
  let all = 0;
  for (let i = 0; i < n; i++) {
    g.p.stats.kills++;
    const got = playerPart(g, m, row('wolf'), 1);
    all += got;
    then?.(got);
  }
  return all;
};
const agent = (level: Partial<Record<keyof AgentState['xp'], number>>, gold = 5000): AgentState => {
  const a = g.sim.agents[0];
  a.gold = gold;
  a.bag = {};
  for (const [k, l] of Object.entries(level)) a.xp[k as keyof AgentState['xp']] = xpForLevel(l!);
  return a;
};

describe('the feeds', () => {
  it('the fixture keeps to the rules, and the audit finds what each good is for', () => {
    expect(shelfFaults(FIXTURE)).toEqual([]);
    const { links, unread } = build();
    expect(unread).toEqual([]);
    for (const id of BOOK_IDS) expect([id, links[id].sources.length > 0, realUses(links[id]).length > 0]).toEqual([id, true, true]);
    expect(links.zz_bud.sources.map((s) => s.kind)).toEqual(['find', 'find', 'find', 'find']);
    expect(links.zz_crown.sources.map((s) => s.kind)).toEqual(['boss', 'boss', 'boss', 'boss']);
  });
  it('everything goes after the old rows of its table', () => {
    expect(MATERIALS.slice(-BOOK_IDS.length).map((m) => m.id)).toEqual(BOOK_IDS);
    const first = RECIPES.findIndex((r) => r.id.startsWith('zz_'));
    expect(RECIPES.slice(first).every((r) => r.id.startsWith('zz_'))).toBe(true);
    expect(MONSTER.wolf.drops.findIndex((d) => d.late)).toBe(MONSTER.wolf.drops.length - 1);
  });
  it('a rule broken is said in words', () => {
    const bad = { ...FIXTURE.goods![0], look: 'teapot', group: 'Teapots', from: [{ beast: 'dragon', odds: 2 }], ask: undefined };
    expect(shelfFaults({ goods: [bad] }).length).toBeGreaterThanOrEqual(4);
    expect(shelfFaults({ rows: [{ ...FIXTURE.rows![0], in: { zz_nothing: 1 } }] })[0]).toContain('zz_nothing');
  });
});

describe('own dice', () => {
  it('a kill draws the same old dice with the book as without', () => {
    const run = (book: boolean) => {
      const game = new Game(newGame('Wick', SEED), SEED);
      const m = game.monsters.find((x) => !x.dead && x.def.id === 'wolf' && !x.elite)!;
      if (!book) m.def = { ...m.def, drops: m.def.drops.filter((d) => !d.late) };
      for (let i = 0; i < 150; i++) game.rewardPlayerKill(m);
      return { dice: game.r.state, parts: game.loot.filter((l) => l.entry?.kind === 'mat' && l.entry.id === 'zz_tuft').length };
    };
    const [without, withBook] = [run(false), run(true)];
    expect(withBook.dice).toBe(without.dice);
    expect([without.parts, withBook.parts > 0]).toEqual([0, true]);
  });
  it('finds and adventurers\' parts draw none either', () => {
    const [a, b] = [g.r.state, g.sim.r.state];
    playerFinds(g, 'crag_field', 50, g.p.x, g.p.y);
    for (let i = 0; i < 50; i++) (agent({}).kills++, agentPart(g, g.sim.agents[0], row('wolf'), 1, 1), agentFinds(g, g.sim.agents[0], 'tree_pine', 1, i));
    expect([g.r.state, g.sim.r.state]).toEqual([a, b]);
  });
});

describe('a player\'s luck', () => {
  it('falls at about its odds, never a miss past the sure one', () => {
    let miss = 0;
    let worst = 0;
    const got = kills(wolf(), 6000, (n) => ((miss = n ? 0 : miss + 1), (worst = Math.max(worst, miss))));
    expect(worst).toBe(41); // (dry 42: 41 misses, then the sure one)
    expect(got / 6000).toBeGreaterThan(0.055);
    expect(got / 6000).toBeLessThan(0.08);
  });
  it('is kept in the save, and mended on load; an old save has none', () => {
    g.p.dry = { zz_tuft: 41 };
    const s = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(s.player.dry).toEqual({ zz_tuft: 41 });
    g = new Game(s, SEED);
    expect(kills(wolf(), 1)).toBe(1);
    expect(g.p.dry).toEqual({});
    for (const [bad, want] of [[{ zz_tuft: 'x', zz_gone: 3, zz_bud: 2 }, { zz_bud: 2 }], [{ zz_gone: 1 }, undefined], [7, undefined], [undefined, undefined]] as const) {
      const raw = JSON.parse(JSON.stringify(g.s));
      raw.player.dry = bad;
      expect(migrate(raw).player.dry).toEqual(want);
    }
  });
  it('a proud beast counts for five and leaves three times as many', () => {
    const m = wolf();
    m.elite = { affixes: [], name: 'X' } as unknown as Monster['elite'];
    let miss = 0;
    let worst = 0;
    const got = kills(m, 3000, (n) => ((miss = n ? 0 : miss + 1), (worst = Math.max(worst, miss))));
    expect(worst).toBeLessThanOrEqual(8);
    expect(got / 3000).toBeGreaterThan(0.18);
  });
  it('a tool doubles the parts of its land and wears out in the end; no other land\'s', () => {
    addMat(g.p.inv, 'zz_hook', 200);
    const got = kills(wolf(), 4000);
    expect(got / 4000).toBeGreaterThan(0.11);
    const used = 200 - countMat(g.p.inv, 'zz_hook');
    expect(used / got).toBeGreaterThan(0.02);
    expect(used / got).toBeLessThan(0.09);
  });
  it('finds come beside the harvest, and a boss leaves its own to the one it is due', () => {
    playerFinds(g, 'crag_field', 3, g.p.x, g.p.y);
    expect(countMat(g.p.inv, 'zz_bud')).toBeGreaterThan(0);
    const crowns = () => g.loot.filter((l) => l.entry?.kind === 'mat' && l.entry.id === 'zz_crown').length;
    for (let i = 0; i < 9; i++) (g.p.stats.kills++, playerSpoils(g, 'warden', g.p.x, g.p.y, 4));
    expect(crowns()).toBe(0); // (too shallow)
    for (let i = 0; i < 9; i++) (g.p.stats.kills++, playerSpoils(g, 'warden', g.p.x, g.p.y, 5));
    expect(crowns()).toBeGreaterThan(0);
  });
  it('a find that asks a level is not there, nor counted, below it', () => {
    playerFinds(g, 'warren_thistlehog', 60, g.p.x, g.p.y);
    expect([countMat(g.p.inv, 'zz_bud'), g.p.dry]).toEqual([0, undefined]);
    g.p.xp.trapping = xpForLevel(8);
    playerFinds(g, 'warren_thistlehog', 60, g.p.x, g.p.y);
    expect(countMat(g.p.inv, 'zz_bud')).toBeGreaterThan(1);
  });
  it('a place\'s own beast leaves what it always leaves', () => {
    g.p.stats.kills++;
    expect(playerPart(g, wolf(), row('gw_rootgrubber'), 1)).toBe(2);
    expect(g.p.dry).toBeUndefined();
  });
});

describe('patterns', () => {
  it('make named gear with a sure stat that Reforge and Ascend leave alone, and no talisman', () => {
    const r = new RNG(9);
    for (let i = 0; i < 40; i++) {
      const it = makePattern(r, PATTERN.zz_hood, 20, 0);
      expect([it.name, it.base, it.rarity, it.affixes[0].stat, it.virtue]).toEqual(['Test-Ruff Hood', 'lth_hood', 1, 'regen', undefined]);
      const sure = it.affixes[0].value;
      applyOp(r, 'reforge', it, 20);
      applyOp(r, 'ascend', it, 60);
      expect([it.name, it.affixes[0]]).toEqual(['Test-Ruff Hood', { stat: 'regen', value: sure }]);
    }
  });
});

describe('adventurers', () => {
  it('know what a plain piece sells for, near enough', () => {
    const r = new RNG(4);
    for (const id of ['zz_hood', 'zz_ramshield']) for (const l of [5, 25]) {
      let v = 0;
      for (let i = 0; i < 200; i++) v += itemValue(makePattern(r, PATTERN[id], l, 1)) / 200;
      expect([id, l, Math.abs(pieceWorth(RECIPE[id], l) / v - 1) < 0.2]).toEqual([id, l, true]);
    }
  });
  it('come by parts at a quarter of the odds, by finds and spoils at their own', () => {
    const a = agent({});
    let parts = 0;
    for (let i = 0; i < 20000; i++) (a.kills++, (parts += agentPart(g, a, row('wolf'), 1, 1)));
    expect(parts / 20000).toBeGreaterThan(0.012);
    expect(parts / 20000).toBeLessThan(0.018);
    agentFinds(g, a, 'tree_pine', 1600, 1);
    expect(a.bag.zz_bud).toBeGreaterThanOrEqual(10);
    expect(findRows('tree_pine')[0].agents).toBeCloseTo(1 / 160);
    for (let i = 0; i < 200; i++) (a.kills++, agentSpoils(g, a, 'wb_mossback'));
    expect(a.bag.zz_crown).toBeGreaterThan(5);
  });
  it('make the row they hold everything for, and keep one in mind to buy for', () => {
    const a = agent({ leatherwork: 12, smithing: 12 });
    expect(bookReady(a)).toBeUndefined();
    a.bag = { leather_barktan: 2, zz_tuft: 1 };
    expect(bookReady(a)?.id).toBe('zz_hood');
    const minds = new Set(Array.from({ length: 12 }, (_, i) => bookMind(a, i * 7200, false, false, (m) => MAT[m].baseValue)?.id));
    expect([...minds].some((id) => id && RECIPE[id].outGear)).toBe(true);
    expect(minds.has('zz_ramshield')).toBe(false); // (its part is the realm's)
    const unsold = Array.from({ length: 12 }, (_, i) => bookMind(a, i * 7200, false, false, (m) => MAT[m].baseValue, undefined, undefined, () => true)?.id);
    expect(unsold).not.toContain('zz_hood'); // (no second one while the first is on the board)
    expect(bookReady(a, () => true)?.id).not.toBe('zz_hood');
  });
  it('who clear a camp roll each beast\'s part once, at the player\'s odds, for one of them', () => {
    const a = agent({});
    g.sim.agents[1].bag = {};
    const m = wolf();
    let n = 0;
    for (let i = 0; i < 300; i++) {
      g.s.time += 1000;
      crewParts(g, [m, m, m], new Map([[a.id, 3], [g.sim.agents[1].id, 1]]));
    }
    n = (a.bag.zz_tuft ?? 0) + (g.sim.agents[1].bag.zz_tuft ?? 0);
    expect(n).toBeGreaterThan(30);
    expect(n).toBeLessThan(85);
    expect(a.bag.zz_tuft).toBeGreaterThan(g.sim.agents[1].bag.zz_tuft ?? 0);
  });
  it('far from every player, find the parts of the realm\'s own kinds among a land\'s kills, at their own rate', () => {
    const a = agent({});
    let kills = 0;
    for (let i = 0; i < 2000; i++) {
      a.kills += 40;
      kills += 40;
      farParts(g, a, 1, 12, 40, true);
    }
    const want = kills * 0.15 * 0.06 * 0.25;
    expect(a.bag.zz_deep).toBeGreaterThan(want * 0.8);
    expect(a.bag.zz_deep).toBeLessThan(want * 1.2);
    a.bag = {};
    for (let i = 0; i < 200; i++) (a.kills++, farParts(g, a, 1, 1, 40, true), farParts(g, a, 1, 12, 40, false));
    expect(a.bag.zz_deep).toBeUndefined(); // (too low for it; or not of this realm)
  });
  it('buy what is wanted when one is on sale, or when their purse is deep', () => {
    const a = agent({ combat: 12 }, 300);
    a.personality = 'hunter';
    const ask = (gold: number, sale: boolean) => {
      a.gold = gold;
      const needs: Record<string, number> = { food_rootstew: 3 };
      const cap: Record<string, number> = {};
      bookWants(a, 0, false, needs, cap, () => sale, () => 0, () => 0);
      return { needs, cap };
    };
    expect(ask(200, true).needs.zz_hook).toBeUndefined(); // (the purse)
    expect(ask(300, true).needs).toMatchObject({ zz_hook: 1, zz_pie: 2 });
    expect(ask(300, true).cap.zz_hook).toBe(72);
    expect(ask(300, true).needs.food_rootstew).toBeUndefined();
    a.xp.combat = xpForLevel(30);
    expect(ask(3000, true).needs.zz_hook).toBeUndefined(); // (too good for it now)
  });
  it('in four days they find, sell, make, wear and use up the book\'s goods, for sane prices', () => {
    const traded = new Set<string>();
    let hoods = 0;
    for (let d = 0; d < 4; d++) {
      g.sim.catchUp(24 * 3600);
      for (const id in g.s.market.history) if (ITEM[id] && g.s.market.history[id].length) traded.add(id);
      const worn = g.sim.agents.filter((a) => Object.values(a.gear).some((it) => (it as Item | null)?.name === 'Test-Ruff Hood')).length;
      hoods = Math.max(hoods, worn + g.s.market.listings.filter((l) => l.item.name === 'Test-Ruff Hood').length);
    }
    const held = new Set(g.sim.agents.flatMap((a) => Object.keys(a.bag).filter((id) => ITEM[id])));
    const seen = new Set([...held, ...traded]);
    expect([...ITEMS.map((e) => e.id)].filter((id) => !seen.has(id) && !shutHere(false).has(id) && !['zz_stove', 'zz_crown'].includes(id))).toEqual([]);
    expect(traded.size).toBeGreaterThanOrEqual(4);
    expect(hoods).toBeGreaterThan(0);
    for (const id of traded) for (const t of g.s.market.history[id] ?? []) expect([id, t.p, t.p <= 3 * ITEM[id].worth]).toEqual([id, t.p, true]);
    expect(seen.has('zz_deep')).toBe(false);
  }, 180_000);
});

describe('here and there', () => {
  it('what only the shared realm\'s beasts leave is not listed solo, nor the rows that take it; the colossus\' is shut there', () => {
    expect([...shutHere(false)]).toEqual(['zz_deep']);
    expect(shutHere(true).has('zz_deep')).toBe(false);
    expect([rowListed(RECIPE.zz_ramshield, false), rowListed(RECIPE.zz_ramshield, true), rowListed(RECIPE.zz_hood, false)]).toEqual([false, true, true]);
  });
});

describe('odd asks', () => {
  it('come about one notice in six, one at a time, at a plain ask\'s pay, and can be handed in', () => {
    const s = g.s;
    s.contracts.open = [];
    const odd = Array.from({ length: 600 }, (_, i) => oddAsk(s, i, 0)).filter((c) => !!c);
    expect(odd.length).toBeGreaterThan(60);
    expect(odd.length).toBeLessThan(150);
    for (const c of odd) {
      expect([c.mat, c.why, c.qty >= 2 && c.qty <= 3]).toEqual(['zz_tuft', 'for a wall that is cold', true]);
      expect(c.gold / (c.qty * 14)).toBeGreaterThan(1.1);
      expect(c.gold / (c.qty * 14)).toBeLessThan(1.6);
    }
    s.contracts.open = [odd[0]];
    expect(Array.from({ length: 100 }, (_, i) => oddAsk(s, i, 0)).every((c) => c === null)).toBe(true);
    // (a save keeps its reason)
    expect(migrate(JSON.parse(JSON.stringify(s))).contracts.open[0]).toMatchObject({ odd: true, why: odd[0].why });
    addMat(g.p.inv, 'zz_tuft', 3);
    const st = g.world.station('contracts');
    [g.p.x, g.p.y] = [st.x, st.y + 1];
    expect(playerHandIn(g, odd[0].id)).not.toBe('gone');
    expect(countMat(g.p.inv, 'zz_tuft')).toBe(3 - odd[0].qty);
  });
  it('leave every other notice as it was', () => {
    const s = newGame('T', SEED);
    for (let t = 0; t < 1500; t += 5) ((s.time = t), tickContracts(s));
    for (const c of s.contracts.open) if (!c.odd && !c.from) expect(c.mat).toBe(makeContract(s, c.id, 0).mat);
  });
});
