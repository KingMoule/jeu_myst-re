// The residents' answers about gear and the road (docs/design/town/people.md §2, §6, ticket P4). `linus` and its tests
// (townanswers-trade.test.ts) are the worked example; `setTownWire(g, {...})` stages what the server would tell.
import { describe, expect, it } from 'vitest';
import { MAT, NODE_DEFS, SLOTS, type Item, type Slot } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { QUESTS } from '../src/data/quests';
import { xpForLevel, type SkillId } from '../src/data/skills';
import { RNG } from '../src/core/rng';
import { townAnswer } from '../src/game/townanswers';
import { TOO_STRONG, beltOf, wantsOf } from '../src/game/townanswers/common';
import { beastRows, bowlPart, groundRows, lacksOf } from '../src/game/townanswers/road';
import { beltPlan, nextPiece } from '../src/game/townanswers/gear';
import type { Contract } from '../src/game/contracts';
import { GOALS } from '../src/game/goals';
import { OPS } from '../src/game/ops';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { itemPower, makeItem } from '../src/game/loot';
import { ensureNeeds } from '../src/game/needs';
import { newQuestSave, type QuestRun } from '../src/game/quests';
import { playerRepairCost, playerRepairables } from '../src/game/repair';
import { realmDay } from '../src/game/ruins';
import { newGame } from '../src/game/save';
import { setTownWire, type GroundRow, type TownWire } from '../src/game/townkit';

/** A quiet game: nobody's orders or gear on the Post, an empty board, empty bags, nothing worn, no goal left, a full purse. */
function fresh(): Game {
  const g = new Game(newGame('Wren', 7), 7);
  g.s.contracts.open = [];
  ensureNeeds(g.s).open = [];
  g.s.market.orders = [];
  g.s.market.listings = [];
  g.p.inv.fill(null);
  g.p.stash.fill(null);
  g.p.equip = {};
  g.p.goalsDone = GOALS.map((x) => x.id);
  g.p.gold = 10_000;
  return g;
}
/** Every goal done but this one: it is the one the panel shows. */
const goal = (g: Game, id: string): void => void (g.p.goalsDone = GOALS.map((x) => x.id).filter((x) => x !== id));
const quest = (g: Game, id: string, s: number): void => void (g.p.quests = { ...newQuestSave(), a: { [id]: { s, c: 0, t: g.now } as QuestRun } });
const level = (g: Game, skill: SkillId, n: number): void => void (g.p.xp[skill] = xpForLevel(n));
const piece = (base: string, ilvl: number, tier = 1): Item => makeItem(new RNG(ilvl), base, tier, ilvl, 0);
const BASE_OF: Record<Slot, string> = { weapon: 'sword', offhand: 'shield', head: 'helm', chest: 'cuirass', legs: 'greaves', hands: 'gauntlets', feet: 'boots', ring: 'ring', amulet: 'amulet' };
/** Every slot filled at an item level no recipe reaches. */
const dress = (g: Game, ilvl = 70): void => {
  for (const s of SLOTS) g.p.equip[s] = piece(BASE_OF[s], ilvl);
};
const list = (g: Game, id: number, item: Item, price: number, seller = 'a1'): void => void g.s.market.listings.push({ id, seller, sellerName: 'Bram', item, price, created: g.now });
const ask = (g: Game, id: number, mat: string, price: number, qty: number, owner = 'a1'): void => void g.s.market.orders.push({ id, owner, side: 'sell', mat, price, qty, created: g.now });
const wire = (g: Game, over: Partial<TownWire>): void => setTownWire(g, { beasts: [], pot: [0, []], marks: [], heads: 0, news: [], fair: {}, ...over });
const notice = (g: Game, id: number, mat: string, qty: number): void => {
  const c: Contract = { id, patron: 'the Quartermaster', mat, qty, gold: 100, skill: 'smithing', xp: 10, postedAt: g.now, expiresAt: g.now + 3600 };
  g.s.contracts.open.push(c);
};

describe('Hilde Toll: what should I wear next?', () => {
  const card = (g: Game) => townAnswer(g, 'smith', g.now);
  /** A game whose Combat level lets them put on anything here. */
  const seasoned = (): Game => {
    const g = fresh();
    level(g, 'combat', 90);
    return g;
  };

  it('an empty slot comes before a poor piece, and among pieces the lowest item level first', () => {
    const g = seasoned();
    g.p.gold = 1000;
    g.p.equip.weapon = piece('sword', 1);
    g.p.equip.offhand = piece('shield', 70);
    list(g, 1, piece('sword', 20), 10);
    list(g, 2, piece('helm', 5), 10);
    expect(nextPiece(g)).toMatchObject({ slot: 'head', worn: null, listing: { id: 2 } });
    expect(card(g).facts.emptySlot).toEqual({ slot: 'head' });
    dress(g);
    g.p.equip.weapon = piece('sword', 30);
    g.p.equip.head = piece('helm', 25);
    list(g, 3, piece('sword', 60), 10);
    list(g, 4, piece('helm', 60), 10);
    expect(nextPiece(g)).toMatchObject({ slot: 'head', listing: { id: 4 } });
    const worn = g.p.equip.head!;
    expect(card(g).rows[0]).toEqual({
      id: 'wear:4', icon: expect.any(String), text: `${g.s.market.listings[3].item.name} · 10g`,
      sub: `Head · ${itemPower(g.s.market.listings[3].item)} power, yours has ${itemPower(worn)}`, act: { label: 'Show it', op: 'show', args: ['listing', 4] },
    });
    expect(card(g).facts).toMatchObject({ weakest: { item: worn.name }, better: { price: '10g' } });
  });

  it('a listing 1 gold over the purse is never offered; the next best one is', () => {
    const g = seasoned();
    g.p.gold = 100;
    list(g, 1, piece('sword', 40), 101);
    list(g, 2, piece('sword', 20), 100);
    list(g, 3, piece('sword', 10), 5);
    expect(nextPiece(g).listing?.id).toBe(2);
    g.p.gold = 101;
    expect(nextPiece(g).listing?.id).toBe(1);
  });

  it("the player's own listing is never offered; a bow is not offered to somebody who wields a sword", () => {
    const g = seasoned();
    g.p.gold = 1000;
    dress(g);
    g.p.equip.weapon = piece('sword', 65);
    list(g, 1, piece('sword', 80), 10, 'player');
    list(g, 2, piece('bow', 80), 10);
    expect(nextPiece(g).listing).toBeUndefined();
    delete g.p.equip.weapon;
    expect(nextPiece(g).listing?.id).toBe(2);
  });

  it('a slot nothing betters is passed over for the next one; none at all: no row but repairs, `nothing`', () => {
    const g = seasoned();
    g.p.gold = 1000;
    dress(g);
    g.p.equip.ring = piece('ring', 65);
    expect(card(g).rows).toEqual([]);
    expect(card(g).facts.nothing).toEqual({});
    list(g, 1, piece('helm', 80), 10);
    expect(nextPiece(g)).toMatchObject({ slot: 'head', listing: { id: 1 } });
  });

  it('a recipe 3 levels too high: the button is there with what it needs; 6 too high: no row', () => {
    const g = seasoned();
    dress(g);
    g.p.equip.weapon = piece('sword', 10);
    level(g, 'smithing', 13);
    const row = card(g).rows[0];
    expect(row).toMatchObject({ id: 'make:smith_sword_2', text: 'Iron sword', sub: 'at the Forge · 2 Iron Bars', act: { label: 'Make it', op: 'show', args: ['recipe', 'smith_sword_2'] }, why: 'Needs Smithing 16. You have 13.' });
    expect(card(g).facts.make).toBeUndefined();
    level(g, 'smithing', 10);
    expect(card(g).rows).toEqual([]);
  });

  it('inputs short: "You lack 3 Iron Bars."; there: no `why`, the fact `make`', () => {
    const g = seasoned();
    dress(g);
    g.p.equip.legs = piece('greaves', 10);
    level(g, 'smithing', 20);
    expect(card(g).rows[0]).toMatchObject({ id: 'make:smith_greaves_2', why: 'You lack 3 Iron Bars.' });
    addMat(g.p.inv, 'bar_iron', 3);
    expect(card(g).rows[0].why).toBeUndefined();
    expect(card(g).facts.make).toEqual({ item: 'Iron greaves' });
  });

  it('worn gear: Repair all with its cost; too poor: the two sums in `why`', () => {
    const g = seasoned();
    dress(g);
    g.p.equip.head!.dur = 5;
    g.p.equip.ring!.dur = 40;
    const cost = playerRepairCost(g, playerRepairables(g));
    g.p.gold = cost;
    const row = card(g).rows[0];
    expect(row).toEqual({ id: 'repair', icon: '🔨', text: 'Repair everything', sub: '2 pieces worn', act: { label: `Repair all · ${cost}g`, op: 'townRepair', args: [cost], cost } });
    expect(card(g).facts.worn).toEqual({ item: g.p.equip.head!.name });
    g.p.gold = cost - 0.5;
    expect(card(g).rows[0].why).toBe(`You have ${cost - 1} gold. This is ${cost}.`);
  });

  it('only what can be equipped now: a locked piece, bought or made, has no button', () => {
    const g = fresh();
    g.p.gold = 1000;
    dress(g, 10);
    level(g, 'combat', 10);
    level(g, 'smithing', 30);
    level(g, 'woodcraft', 30);
    list(g, 1, piece('helm', 15), 10);
    // (a piece of item level 15 asks Combat 11; every recipe above what is worn asks more than 10)
    expect(nextPiece(g).listing).toBeUndefined();
    expect(nextPiece(g).recipe).toBeUndefined();
    expect(card(g).rows).toEqual([]);
    expect(card(g).facts).toMatchObject({ notYet: {} });
    expect(card(g).facts.nothing).toBeUndefined();
    level(g, 'combat', 11);
    expect(nextPiece(g)).toMatchObject({ slot: 'head', listing: { id: 1 } });
    expect(card(g).facts.notYet).toBeUndefined();
    level(g, 'combat', 90);
    expect(nextPiece(g).recipe).toBeDefined();
  });

  it("the gate's row and facts come with what the town told", () => {
    const g = seasoned();
    wire(g, { marks: [['gate', 14, 0, []]] });
    addMat(g.p.inv, 'bar_iron', 2);
    expect(card(g).mark).toMatchObject({ text: "The gate's hinges: 14 of 48 bars", act: { label: 'Give 2' } });
    expect(card(g).facts.gateBroken).toEqual({ n: 34 });
  });
});

describe('Dorcas Venn: am I ready to leave?', () => {
  const card = (g: Game) => townAnswer(g, 'apothecary', g.now);
  const meals = (g: Game) => addMat(g.p.inv, 'food_minnow', 10);

  it('4 draughts carried: six bought, the cheapest first, the total rounded up', () => {
    const g = fresh();
    meals(g);
    g.p.gold = 1000;
    addMat(g.p.inv, 'pot_heal_1', 4);
    wire(g, { fair: { pot_heal_1: 20 } });
    ask(g, 1, 'pot_heal_1', 24, 10);
    ask(g, 2, 'pot_heal_1', 19.5, 3);
    expect(beltPlan(g)).toMatchObject({ qty: 6, total: 131, halves: [{ have: 4, lack: 6, buys: [['pot_heal_1', 19.5, 3], ['pot_heal_1', 24, 3]] }, { lack: 0 }] });
    expect(card(g).rows).toEqual([
      { id: 'belt:draught', icon: MAT.pot_heal_1.icon, text: '6 Mending Tonics', sub: 'You carry 4 of 10 · 131g' },
      { id: 'belt:meal', icon: MAT.food_minnow.icon, text: 'Meals enough', sub: 'You carry 10' },
      { id: 'belt:fill', icon: '🎒', text: 'All of it, bought for you', act: { label: 'Fill my belt · 131g', op: 'townBelt', args: [131], cost: 131 } },
    ]);
    expect(card(g).facts.short).toEqual({ n: 6 });
  });

  it('an ask over 1.25 x fair, over 3 x base, over General Goods: each alone is left out of the sum', () => {
    const g = fresh();
    wire(g, { fair: { pot_heal_1: 16 } });
    ask(g, 1, 'pot_heal_1', 20, 2);
    ask(g, 2, 'pot_heal_1', 20.1, 5);
    expect(beltPlan(g).halves[0]).toMatchObject({ buys: [['pot_heal_1', 20, 2]], short: 'dear' });
    wire(g, { fair: { pot_heal_1: 100, food_minnow: 20 } });
    g.s.market.orders = [];
    ask(g, 3, 'pot_heal_1', 48, 1);
    ask(g, 4, 'pot_heal_1', 49, 5);
    ask(g, 5, 'food_minnow', 14, 1);
    ask(g, 6, 'food_minnow', 15, 5);
    expect(beltPlan(g).halves.map((h) => h.buys)).toEqual([[['pot_heal_1', 48, 1]], [['food_minnow', 14, 1]]]);
    expect(beltPlan(g).total).toBe(62);
    expect(card(g).rows[0].sub).toBe('You carry 0 of 10 · 48g for 1 · the rest at foolish prices');
  });

  it('no fair price yet: base value stands in', () => {
    const g = fresh();
    ask(g, 1, 'pot_heal_1', 20, 1);
    ask(g, 2, 'pot_heal_1', 20.1, 1);
    expect(beltPlan(g).halves[0].buys).toEqual([['pot_heal_1', 20, 1]]);
  });

  it('an empty book: honest rows, no button, `noSeller`; only dear ones: `foolish`', () => {
    const g = fresh();
    expect(card(g).rows.map((r) => [r.id, r.sub, r.act])).toEqual([
      ['belt:draught', 'You carry 0 of 10 · nobody is selling any', undefined],
      ['belt:meal', 'You carry 0 of 10 · nobody is selling any', undefined],
    ]);
    expect(card(g).facts.noSeller).toEqual({});
    addMat(g.p.inv, 'pot_heal_1', 10);
    expect(card(g).facts.noSeller).toEqual({});
    g.p.inv.fill(null);
    ask(g, 1, 'pot_heal_1', 9999, 5);
    expect(card(g).rows[0].sub).toBe('You carry 0 of 10 · the rest at foolish prices');
    expect(card(g).facts.foolish).toEqual({});
    g.s.market.orders = [];
    ask(g, 2, 'pot_heal_1', 10, 3);
    expect(card(g).rows[0].sub).toBe('You carry 0 of 10 · 30g for 3 · nobody sells the rest');
  });

  it('ten of each: `ready`, no button', () => {
    const g = fresh();
    meals(g);
    addMat(g.p.inv, 'pot_heal_1', 12);
    const m = card(g);
    expect(m.rows.map((r) => [r.text, r.sub])).toEqual([['Draughts enough', 'You carry 12'], ['Meals enough', 'You carry 10']]);
    expect(m.rows.every((r) => !r.act)).toBe(true);
    expect(m.facts.ready).toEqual({});
  });

  it('a short purse buys what it covers: the row says it is a part, and the op buys exactly that', () => {
    const g = fresh();
    meals(g);
    ask(g, 1, 'pot_heal_1', 8.4, 10);
    g.p.gold = 40.7;
    expect(beltPlan(g)).toMatchObject({ qty: 4, total: 34, part: true });
    expect(card(g).rows[0].sub).toBe('You carry 0 of 10 · 34g for 4');
    expect(card(g).rows[2]).toEqual({ id: 'belt:fill', icon: '🎒', text: 'What your purse covers', act: { label: 'Fill my belt · 34g', op: 'townBelt', args: [34], cost: 34 } });
    expect(card(g).facts.short).toEqual({ n: 10 });
    expect(OPS.townBelt.run(g, 34)).toBe('ok');
    expect([countMat(g.p.inv, 'pot_heal_1'), Math.round(g.p.gold * 10) / 10]).toEqual([4, 7.1]);
  });

  it('draughts first, and in a half the most healing for the gold first', () => {
    const g = fresh();
    level(g, 'combat', 16);
    ask(g, 1, 'pot_heal_2', 40, 10);
    ask(g, 2, 'pot_heal_1', 12, 20);
    ask(g, 3, 'food_trout', 16, 10);
    // all of it: 10 draughts at 40 and 10 trout
    expect(beltPlan(g)).toMatchObject({ qty: 20, total: 560, part: false });
    g.p.gold = 100;
    expect(beltPlan(g)).toMatchObject({ qty: 8, total: 96, halves: [{ buys: [['pot_heal_1', 12, 8]], short: 'purse' }, { buys: [], short: 'purse' }] });
    expect(card(g).rows.slice(0, 2).map((r) => r.sub)).toEqual(['You carry 0 of 10 · 96g for 8', 'You carry 0 of 10']);
    g.p.gold = 200;
    expect(beltPlan(g)).toMatchObject({ qty: 15, total: 200, halves: [{ buys: [['pot_heal_1', 12, 10]] }, { buys: [['food_trout', 16, 5]], short: 'purse' }] });
  });

  it('a purse that covers not one: the whole basket, with both sums in `why`; full bags: `why`', () => {
    const g = fresh();
    meals(g);
    ask(g, 1, 'pot_heal_1', 8.4, 10);
    g.p.gold = 8;
    expect(card(g).rows[2]).toMatchObject({ text: 'All of it, bought for you', why: 'You have 8 gold. This is 84.' });
    g.p.gold = 84;
    expect(card(g).rows[2].why).toBeUndefined();
    for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] ??= { kind: 'mat', id: 'log_pine', qty: 1000 };
    expect(card(g).rows[2].why).toBe('Your bags are full.');
  });

  it('what is in the Vault is counted, and every fitting meal, sold by her or not', () => {
    const g = fresh();
    addMat(g.p.inv, 'pot_heal_1', 2);
    addMat(g.p.stash, 'pot_heal_1', 5);
    addMat(g.p.inv, 'food_rootstew', 3);
    addMat(g.p.stash, 'food_hearthbake', 4);
    ask(g, 1, 'pot_heal_1', 10, 10);
    ask(g, 2, 'food_minnow', 6, 10);
    expect(beltPlan(g)).toMatchObject({ qty: 6, total: 48, halves: [{ have: 7, vault: 5, lack: 3 }, { have: 7, vault: 4, lack: 3 }] });
    expect(card(g).rows.map((r) => r.sub ?? r.act!.label)).toEqual(['You have 7 of 10, 5 in your Vault · 30g', 'You have 7 of 10, 4 in your Vault · 18g', 'Fill my belt · 48g']);
    addMat(g.p.stash, 'pot_heal_1', 3);
    addMat(g.p.stash, 'food_hearthbake', 3);
    expect(card(g).rows.map((r) => r.sub)).toEqual(['You have 10, 8 in your Vault', 'You have 10, 7 in your Vault']);
    expect(card(g).facts.inVault).toEqual({});
    expect(card(g).facts.ready).toBeUndefined();
  });

  it("the player's own orders are never bought; the tier below fills what the first cannot", () => {
    const g = fresh();
    level(g, 'combat', 16);
    addMat(g.p.inv, 'food_trout', 10);
    ask(g, 1, 'pot_heal_2', 10, 10, 'player');
    ask(g, 2, 'pot_heal_2', 40, 1);
    ask(g, 3, 'pot_heal_1', 12, 20);
    expect(beltPlan(g).halves[0]).toMatchObject({ mat: 'pot_heal_2', buys: [['pot_heal_2', 40, 1], ['pot_heal_1', 12, 9]] });
    expect(beltPlan(g).halves[0].short).toBeUndefined();
  });
});

/** The realm's four named beasts. */
const BEASTS = Object.values(MONSTER).filter((m) => m.regional).map((m) => m.id).slice(0, 4);
const title = (i: number) => MONSTER[BEASTS[i]].regional!.title;
/** Four beasts in mixed states, seen by a player of Combat 14: fallen close by, up but too strong, due, up near my level. */
function beasts(g: Game, state: (0 | 1 | 2)[] = [0, 1, 2, 1], levels = [14, 20, 30, 9], roads = [10, 20, 900, 147]): void {
  level(g, 'combat', 14);
  wire(g, {
    beasts: BEASTS.map((id, i) => [id, state[i]]),
    haunts: Object.fromEntries(BEASTS.map((id, i) => [id, [g.p.x + 50, g.p.y, levels[i], roads[i]] as [number, number, number, number]])),
  });
}

describe('the gate wardens: what is out there?', () => {
  const card = (g: Game) => townAnswer(g, 'gate_wardens', g.now);

  it('up and near my level, due back, other up; the fallen only in beastRows', () => {
    const g = fresh();
    beasts(g);
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
    const beast = (i: number) => `beast:${BEASTS[i]}`;
    expect(ids(beastRows(g))).toEqual([3, 2, 1, 0].map(beast));
    expect(ids(card(g).rows)).toEqual([3, 2, 1].map(beast));
    expect(card(g).facts).toMatchObject({ up: { beast: title(3), dir: 'east', far: 'Not far' }, due: { beast: title(2) } });
    expect(card(g).facts.clear).toBeUndefined();
    // five levels off is still near; inside one rank the nearest by road comes first
    beasts(g, [1, 1, 1, 1], [19, 20, 9, 8], [300, 20, 147, 10]);
    expect(ids(beastRows(g))).toEqual([2, 0, 3, 1].map(beast));
  });

  it('no field of any row holds a time, whatever the state', () => {
    const g = fresh();
    beasts(g);
    for (const r of beastRows(g)) {
      expect(Object.keys(r).filter((k) => k !== 'danger').sort()).toEqual(r.state ? ['act', 'icon', 'id', 'state', 'sub', 'text'] : ['icon', 'id', 'state', 'sub', 'text']);
      expect(r.sub).toMatch(/^Lv \d+ · (Down for now\.|. \d+ tiles by road)$/u);
    }
  });

  it('more than 5 levels over you: marked, the pin allowed; the first row so: `danger` in place of `up`', () => {
    const g = fresh();
    // Combat 14: 19 is within reach, 20 is not
    beasts(g, [1, 1, 0, 0], [20, 19, 30, 9], [10, 20, 30, 40]);
    expect(beastRows(g).map((r) => [r.id, r.danger, !!r.act])).toEqual([
      [`beast:${BEASTS[1]}`, undefined, true],
      [`beast:${BEASTS[0]}`, TOO_STRONG, true],
      [`beast:${BEASTS[2]}`, TOO_STRONG, false],
      [`beast:${BEASTS[3]}`, undefined, false],
    ]);
    expect(card(g).facts.up).toMatchObject({ beast: title(1) });
    expect(card(g).facts.danger).toBeUndefined();
    for (const state of [1, 2] as const) {
      beasts(g, [state, 0, 0, 0], [20, 19, 30, 9]);
      expect(card(g).facts.danger).toEqual({ beast: title(0) });
      expect(card(g).facts.up).toBeUndefined();
    }
  });

  it('a fallen beast has no button; a pinned one says Unpin', () => {
    const g = fresh();
    beasts(g);
    const last = beastRows(g)[3];
    expect([last.act, last.sub]).toEqual([undefined, 'Lv 14 · Down for now.']);
    const act = beastRows(g)[0].act!;
    expect(act).toEqual({ label: 'Pin the way', op: 'pin', args: [g.p.x + 50, g.p.y, title(3), 9, 9] });
    Object.defineProperty(g.world, 'guide', { configurable: true, value: { pin: { ground: true, x: g.p.x + 50, y: g.p.y } } });
    expect(beastRows(g)[0].act).toEqual({ label: 'Unpin', op: 'unpin', args: [] });
    delete (g.world as { guide?: unknown }).guide;
  });

  it('all fallen: `clear`; my name on the last fall: `mine`', () => {
    const g = fresh();
    wire(g, { beasts: [[BEASTS[0], 0]], news: [{ id: 1, t: g.now, kind: 'beast', at: BEASTS[0], what: title(0), who: ['Wren'] }] });
    expect(card(g).rows).toEqual([]);
    expect(card(g).facts).toMatchObject({ clear: {}, mine: { beast: title(0) } });
  });

  it('no wire: no row, and an hour line is still true', () => {
    const g = fresh();
    const m = card(g);
    expect(m.rows).toEqual([]);
    expect(m.facts.hour).toEqual({});
    expect(m.facts.clear).toBeUndefined();
  });
});

describe('Kit Arley: where do I find it?', () => {
  const card = (g: Game) => townAnswer(g, 'courier', g.now);
  const gathered = new Set(NODE_DEFS.map((n) => n.yields));
  const stocked = (g: Game) => void (g.p.stash = Object.keys(MAT).map((id) => ({ kind: 'mat' as const, id, qty: 999 })));

  it('lacksOf: a quest before a notice before a recipe, each once; bars become the ore they are made of', () => {
    const g = fresh();
    // any quest step that asks for something a node gives (a riddle's once all its hints are out: `p`)
    const mat = (() => {
      for (const d of QUESTS)
        for (let s = 0; s < d.steps.length; s++) {
          g.p.quests = { ...newQuestSave(), a: { [d.id]: { s, c: 0, t: g.now, p: 1e9 } as QuestRun } };
          const w = wantsOf(g, g.now).find((x) => !x.quiet && gathered.has(x.mat));
          if (w) return w.mat;
        }
      throw new Error('no quest asks for a gathered good');
    })();
    notice(g, 1, 'bar_iron', 4);
    notice(g, 2, mat, 2000);
    const lacks = lacksOf(g, g.now);
    const asked = wantsOf(g, g.now).filter((w) => w.kind === 'quest' && gathered.has(w.mat)).map((w) => w.mat);
    expect(lacks.slice(0, asked.length + 1)).toEqual([...asked, 'ore_iron']);
    expect(lacks.indexOf('log_pine')).toBeGreaterThan(asked.length);
    expect(lacks).not.toContain('bar_iron');
    expect(lacks).toContain('log_pine');
    expect(new Set(lacks).size).toBe(lacks.length);
    expect(lacks.length).toBeLessThanOrEqual(8);
  });

  it('a ground row says the district, the way and the level, and its pin leads to the point', () => {
    const g = fresh();
    notice(g, 1, 'log_oak', 4);
    wire(g, { grounds: { log_oak: [['Briarholt', g.p.x + 100, g.p.y, [13, 17], 392]] } });
    expect(groundRows(g, 'log_oak')).toEqual([
      { id: 'ground:log_oak:0', icon: MAT.log_oak.icon, text: 'Briarholt', sub: expect.stringMatching(/^. 392 tiles by road · Lv 13-17$/u), act: { label: 'Pin the way', op: 'pin', args: [g.p.x + 100, g.p.y, 'Briarholt', 13, 17] }, danger: 'Too strong for you yet' },
    ]);
    expect(card(g).rows.map((r) => r.text)).toEqual([`${MAT.log_oak.name} · Briarholt`]);
  });

  it("an aim's good is found where its node's plain good is, and the row names the node", () => {
    const g = fresh();
    notice(g, 1, 'resin_pine', 4);
    wire(g, { grounds: { log_pine: [['Lowwood', g.p.x + 9, g.p.y, [1, 4], 100]] } });
    expect(lacksOf(g, g.now)).toContain('resin_pine');
    expect(groundRows(g, 'resin_pine')).toMatchObject([{ id: 'ground:resin_pine:0', text: 'Lowwood', sub: expect.stringMatching(/^Pine Tree · . 100 tiles by road · Lv 1-4$/u), act: { op: 'pin' } }]);
    expect(card(g).rows[0].text).toBe('Pine Resin · Lowwood');
    expect(card(g).facts.found).toMatchObject({ mat: 'resin_pine', dir: 'east' });
    wire(g, { grounds: {} });
    expect(card(g).facts.nowhere).toEqual({ mat: 'resin_pine' });
  });

  it('six levels too high: `hard`; no ground: `nowhere`; nothing lacking: `nothing`', () => {
    const g = fresh();
    notice(g, 1, 'log_oak', 4);
    const ground = (lo: number): void => wire(g, { grounds: { log_oak: [['Briarholt', g.p.x, g.p.y + 9, [lo, lo + 4], 100]] } });
    ground(7);
    expect(card(g).facts.hard).toEqual({ mat: 'log_oak', dir: 'south' });
    ground(6);
    expect(card(g).facts.found).toEqual({ mat: 'log_oak', dir: 'south', far: 'Not far' });
    wire(g, { grounds: {} });
    expect(card(g).facts.nowhere).toEqual({ mat: 'log_oak' });
    stocked(g);
    expect(card(g).facts.nothing).toEqual({});
  });

  it('grounds too hard come last; of one good, a ground within reach is shown before a nearer one', () => {
    const g = fresh();
    notice(g, 1, 'log_oak', 4);
    notice(g, 2, 'ore_iron', 4);
    const oak: GroundRow = ['Briarholt', g.p.x, g.p.y + 9, [7, 11], 100];
    wire(g, { grounds: { log_oak: [oak], ore_iron: [['Redcut', g.p.x + 9, g.p.y, [6, 9], 200]] } });
    expect(wantsOf(g, g.now).map((w) => w.mat)).toEqual(['log_oak', 'ore_iron']);
    expect(card(g).rows.map((r) => [r.id, (r as { danger?: string }).danger])).toEqual([['ground:ore_iron:0', undefined], ['ground:log_oak:0', TOO_STRONG]]);
    expect(card(g).facts.found).toEqual({ mat: 'ore_iron', dir: 'east', far: 'A fair walk' });
    expect(card(g).facts.hard).toBeUndefined();
    wire(g, { grounds: { log_oak: [oak, ['Lowwood', g.p.x - 9, g.p.y, [3, 6], 400]] } });
    expect(card(g).rows.map((r) => [r.id, r.text])).toEqual([['ground:log_oak:1', 'Oak Log · Lowwood']]);
    expect(card(g).facts.found).toEqual({ mat: 'log_oak', dir: 'west', far: 'A long road' });
  });

  it('what the current goal needs comes first; on level-1 ground `goal` takes the place of `found`', () => {
    const g = fresh();
    goal(g, 'chop');
    notice(g, 1, 'log_oak', 4);
    const grounds = (lo: number): void =>
      wire(g, { grounds: { log_oak: [['Briarholt', g.p.x, g.p.y + 9, [3, 6], 100]], log_pine: [['Lowwood', g.p.x + 9, g.p.y, [lo, lo + 3], 40]] } });
    grounds(1);
    expect(lacksOf(g, g.now).slice(0, 2)).toEqual(['log_pine', 'log_oak']);
    expect(card(g).rows.map((r) => r.text)).toEqual(['Pine Log · Lowwood', 'Oak Log · Briarholt']);
    expect(card(g).facts.goal).toEqual({ mat: 'log_pine', dir: 'east', far: 'Not far' });
    expect(card(g).facts.found).toBeUndefined();
    grounds(2);
    expect(card(g).facts.found).toEqual({ mat: 'log_pine', dir: 'east', far: 'Not far' });
    expect(card(g).facts.goal).toBeUndefined();
    // too hard: last, goal or not
    grounds(7);
    expect(card(g).rows.map((r) => r.text)).toEqual(['Oak Log · Briarholt', 'Pine Log · Lowwood']);
    // five pine logs, wherever they are: the goal lacks nothing
    addMat(g.p.stash, 'log_pine', 6);
    expect(lacksOf(g, g.now)[0]).toBe('log_oak');
  });

  it("the First Course's blocks are looked for as the fieldstone they are cut from", () => {
    const g = fresh();
    goal(g, 'firstcourse');
    notice(g, 1, 'log_oak', 4);
    expect(lacksOf(g, g.now).slice(0, 2)).toEqual(['st_fieldstone', 'log_oak']);
    addMat(g.p.inv, 'blk_field', 10);
    expect(lacksOf(g, g.now)[0]).toBe('log_oak');
  });

  it('before the snapshot told the grounds: no row, only the hour', () => {
    const g = fresh();
    notice(g, 1, 'log_oak', 4);
    const m = card(g);
    expect(m.rows).toEqual([]);
    expect(Object.keys(m.facts)).not.toContain('nowhere');
    expect(m.facts.hour).toEqual({});
  });
});

describe("Mother Ressa: what's in the pot?", () => {
  const card = (g: Game) => townAnswer(g, 'innkeeper', g.now);

  it('412 points: 17 bowls; 23: empty, with a reason on the button', () => {
    const g = fresh();
    wire(g, { pot: [412, ['Bram', 'Ash']] });
    const m = card(g);
    expect(m.rows[0]).toEqual({ id: 'pot:eat', icon: '🍲', text: '17 bowls in the pot', sub: '+3 health a second for 20 minutes', act: { label: 'Eat a bowl', op: 'potEat', args: [] } });
    expect(m.rows[2]).toEqual({ id: 'pot:by', icon: '📜', text: 'On the slate: Bram, Ash' });
    expect(m.facts.bowls).toEqual({ n: 17 });
    wire(g, { pot: [23, []] });
    expect(card(g).rows[0]).toMatchObject({ text: 'The pot is empty', why: 'Nothing in it yet.' });
    expect(card(g).rows).toHaveLength(2);
    expect(card(g).facts.empty).toEqual({});
  });

  it("today's bowl eaten: the reason says how long until the next", () => {
    const g = fresh();
    g.s.time = 2 * 86400 - (5 * 3600 + 12 * 60);
    wire(g, { pot: [412, []] });
    g.p.town = { bowl: realmDay(g.now) };
    expect(card(g).rows[0].why).toBe('You have had yours today. The next in 5h 12m.');
    expect(card(g).facts.had).toEqual({});
    expect(card(g).facts.bowls).toBeUndefined();
  });

  it('a full pot: the row says so, with no button, whatever is carried', () => {
    const g = fresh();
    wire(g, { pot: [960, []] });
    const full = { id: 'pot:give', icon: '🐟', text: 'The pot is full. Not one fish more.' };
    expect(card(g).rows[1]).toEqual(full);
    addMat(g.p.inv, 'fish_minnow', 30);
    expect(card(g).rows[1]).toEqual(full);
  });

  it('puts in the cheapest good nobody asked for, ten at most, no more than there is room for', () => {
    const g = fresh();
    expect(card(g).rows[1]).toMatchObject({ text: 'Fish, crops, a plain meal', act: { label: 'Put in', op: 'potGive', args: ['', 0] }, why: 'You carry none to spare.' });
    // (ten of the fifteen meals are the belt)
    addMat(g.p.inv, 'food_minnow', 15);
    addMat(g.p.inv, 'fish_minnow', 30);
    notice(g, 1, 'fish_minnow', 6);
    expect(card(g).rows[1]).toEqual({ id: 'pot:give', icon: MAT.fish_minnow.icon, text: '10 Raw Minnows', sub: 'makes a bowl', act: { label: 'Put in', op: 'potGive', args: ['fish_minnow', 10] } });
    wire(g, { pot: [950, []] });
    expect(card(g).rows[1]).toMatchObject({ sub: 'makes half a bowl', act: { args: ['fish_minnow', 4] } });
    notice(g, 2, 'fish_minnow', 24);
    wire(g, { pot: [0, []] });
    expect(card(g).rows[1].act!.args).toEqual(['food_minnow', 5]);
  });

  it('less than a bowl is said as a plain fraction, whatever the number', () => {
    const words = [1, 3, 6, 8, 9, 12, 14, 15, 16, 18, 20, 21, 23.5].map(bowlPart);
    expect(words).toEqual(['a few spoonfuls', 'about a quarter of a bowl', 'a quarter of a bowl', 'a third of a bowl', 'about a third of a bowl', 'half a bowl', 'about half a bowl', 'about two thirds of a bowl', 'two thirds of a bowl', 'three quarters of a bowl', 'about three quarters of a bowl', 'nearly a bowl', 'nearly a bowl']);
  });
});

describe('the belt, and what is never given away', () => {
  const ressa = (g: Game) => townAnswer(g, 'innkeeper', g.now).rows[1];
  const awnings = (g: Game) => {
    wire(g, { marks: [['awnings', 40, 1, []]] });
    return townAnswer(g, 'trader', g.now).mark!;
  };

  it('the belt: ten of the best fitting draughts and ten of the best fitting meals in the bags', () => {
    const g = fresh();
    addMat(g.p.inv, 'pot_heal_1', 4);
    addMat(g.p.inv, 'food_minnow', 8);
    addMat(g.p.inv, 'food_glow', 5);
    addMat(g.p.stash, 'food_glow', 5);
    expect([...beltOf(g)]).toEqual([['pot_heal_1', 4], ['food_glow', 5], ['food_minnow', 5]]);
    // Ressa: three minnows are over the belt
    expect(ressa(g).act!.args).toEqual(['food_minnow', 3]);
    // at Combat 46 a Grilled Minnow no longer fits
    level(g, 'combat', 46);
    expect([...beltOf(g)]).toEqual([['food_glow', 5]]);
  });

  it("the current goal's goods: neither the pot nor a mark is offered them", () => {
    const g = fresh();
    goal(g, 'fish');
    addMat(g.p.inv, 'fish_minnow', 12);
    expect(ressa(g).act!.args).toEqual(['fish_minnow', 7]);
    goal(g, 'talisman');
    addMat(g.p.inv, 'hide', 9);
    expect(awnings(g).act).toEqual({ label: 'Give 7', op: 'markGive', args: ['awnings', 7] });
    g.p.inv.fill(null);
    addMat(g.p.inv, 'hide', 2);
    expect(awnings(g)).toMatchObject({ act: { args: ['awnings', 0] }, why: 'You carry none to spare.' });
    g.p.inv.fill(null);
    expect(awnings(g).why).toBe('You carry no Rough Hides.');
  });

  it("a quest's goods: neither the pot nor a mark is offered them", () => {
    const g = fresh();
    wire(g, { marks: [['gate', 0, 0, []]] });
    quest(g, 'q_threefold', 0);
    addMat(g.p.inv, 'bar_iron', 3);
    expect(townAnswer(g, 'smith', g.now).mark!.act).toEqual({ label: 'Give 2', op: 'markGive', args: ['gate', 2] });
    quest(g, 'q_drowned_asks', 0);
    addMat(g.p.inv, 'fish_pike', 3);
    expect(ressa(g).act!.args).toEqual(['fish_pike', 2]);
  });
});

describe('the answers only read', () => {
  it('change nothing, and give the same answer twice', () => {
    const g = fresh();
    g.p.gold = 500;
    dress(g);
    g.p.equip.head!.dur = 5;
    ask(g, 1, 'pot_heal_1', 10, 20);
    beasts(g);
    addMat(g.p.inv, 'fish_minnow', 30);
    const before = JSON.stringify(g.s);
    for (const seat of ['smith', 'apothecary', 'gate_wardens', 'courier', 'innkeeper'] as const) expect(townAnswer(g, seat, g.now)).toEqual(townAnswer(g, seat, g.now));
    expect(JSON.stringify(g.s)).toBe(before);
  });
});
