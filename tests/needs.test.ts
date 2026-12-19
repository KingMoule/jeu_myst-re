import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { affinity } from '../src/game/bonds';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { addItem, addMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import {
  RAISE_CAP,
  RAISE_EVERY,
  agentFill,
  ensureNeeds,
  needFor,
  needPay,
  needsDigest,
  needsTick,
  playerFill,
  playerPay,
  postNeed,
  type Need,
} from '../src/game/needs';
import { migrate, newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

const SEED = 4242;

beforeEach(() => {
  const rr = new RNG(42);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const fresh = () => new Game(newGame('Wren', SEED), SEED);
const roundTrip = (g: Game) => new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);

/** A level-20 grinder with gold, no draughts in the bag and none on the book: they need some. */
function hungryFighter(g: Game, i = 0): AgentState {
  const a = g.s.agents[i];
  a.personality = 'grinder';
  a.online = true;
  a.xp.combat = xpForLevel(20);
  a.gold = 5000;
  a.bag = {};
  g.s.market.orders = g.s.market.orders.filter((o) => !(o.side === 'sell' && o.mat === 'pot_heal_2'));
  return a;
}

function postSupplies(g: Game, a: AgentState): Need {
  const n = needFor(g, new RNG(1), a, []);
  expect(n).toBeTruthy();
  return postNeed(g, n!, false);
}

/** A level-30 fighter still swinging an item-level-10 sword, with nothing fit on the market. */
function outgrownSword(g: Game, i = 1): AgentState {
  const a = hungryFighter(g, i);
  a.xp.combat = xpForLevel(30);
  a.bag = { food_trout: 9, pot_heal_2: 3, pot_heal_3: 3 };
  for (const s of Object.keys(a.gear)) delete (a.gear as any)[s];
  a.gear.weapon = makeItem(new RNG(3), 'sword', 1, 10, 1);
  g.s.market.listings = [];
  return a;
}

describe('Needs v1 (N7)', () => {
  it('an adventurer posts a need from their real state, naming the hub, paid from their purse', () => {
    const g = fresh();
    const a = hungryFighter(g);
    const n = postSupplies(g, a);
    expect(n.kind).toBe('supplies');
    expect(n.mat).toBe('pot_heal_2');
    expect(n.hub).toBe('town');
    expect(n.by).toBe(a.id);
    expect(n.pay0).toBeGreaterThan(0);
    expect(ensureNeeds(g.s).open).toContain(n);
    // a stocked fighter has no such need
    a.bag.pot_heal_2 = 3;
    expect(needFor(g, new RNG(1), a, [])?.mat).not.toBe('pot_heal_2');

    const b = outgrownSword(g);
    let gear: Need | null = null;
    for (let k = 0; k < 20 && !gear; k++) gear = needFor(g, new RNG(k), b, []);
    expect(gear?.kind).toBe('gear');
    expect(gear!.base).toBe('sword');
    expect(gear!.old).toBe(10);
    expect(gear!.minIlvl).toBe(27);
  });

  it('the realm posts needs on its own and adventurers fill some of them', () => {
    const g = fresh();
    g.sim.catchUp(12 * 3600);
    const d = needsDigest(g.s);
    expect(d.posted).toBeGreaterThan(0);
    expect(d.bySim).toBeGreaterThan(0);
    expect(d.open).toBeLessThanOrEqual(6);
    for (const n of ensureNeeds(g.s).open) expect(g.sim.byId(n.by)).toBeTruthy();
  });

  it('another adventurer fills a goods need: the goods and the gold change hands', () => {
    const g = fresh();
    const a = hungryFighter(g);
    const n = postSupplies(g, a);
    for (const x of g.s.agents) if (x !== a) (x.online = false), delete x.bag.pot_heal_2;
    const b = g.s.agents[2];
    b.online = true;
    b.personality = 'gatherer';
    b.bag.pot_heal_2 = 5;
    const pay = needPay(n, g.now);
    const ga = a.gold;
    const gb = b.gold;
    expect(agentFill(g, new RNG(2), n, true)).toBe(true);
    expect(a.bag.pot_heal_2).toBe(3);
    expect(b.bag.pot_heal_2).toBe(2);
    expect(a.gold).toBeCloseTo(ga - pay);
    expect(b.gold).toBeCloseTo(gb + pay);
    const N = ensureNeeds(g.s);
    expect(N.open).not.toContain(n);
    expect(N.bySim).toBe(1);
    expect(N.log[0]).toMatchObject({ name: a.name, by: b.name, gold: pay });
  });

  it('a crafter forges a commission from their own stock, and the poster wears it', () => {
    const g = fresh();
    const a = outgrownSword(g);
    const r = new RNG(5);
    let n: Need | null = null;
    for (let k = 0; k < 20 && !n; k++) n = needFor(g, new RNG(k), a, []);
    postNeed(g, n!, false);
    for (const x of g.s.agents) if (x !== a) x.online = false;
    const c = g.s.agents[3];
    c.online = true;
    c.personality = 'crafter';
    c.xp.smithing = xpForLevel(40);
    const rc = RECIPES.find((x) => x.id === 'smith_sword_2')!;
    c.bag = {};
    for (const i of rc.inputs) c.bag[i.id] = i.qty;
    expect(agentFill(g, r, n!, false)).toBe(true);
    expect(a.gear.weapon!.ilvl).toBeGreaterThanOrEqual(27);
    expect(a.gear.weapon!.crafter).toBe(c.name);
    expect(Object.keys(c.bag).length).toBe(0);
  });

  it('the player fills a need: paid by the poster, a whisper with a real detail, a warmer opinion, the board updates', () => {
    const g = fresh();
    const a = hungryFighter(g);
    const n = postSupplies(g, a);
    expect(playerFill(g, n.id)).toBe('missing');
    addMat(g.p.inv, 'pot_heal_2', 3);
    const pay = playerPay(n, g.now);
    expect(pay).toBe(Math.min(n.pay0, 600));
    const gp = g.p.gold;
    const ga = a.gold;
    const op = affinity(a, 'player');
    expect(playerFill(g, n.id)).toBe('ok');
    expect(g.p.gold).toBeCloseTo(gp + pay);
    expect(a.gold).toBeCloseTo(ga - pay);
    expect(a.bag.pot_heal_2).toBe(3);
    expect(affinity(a, 'player')).toBeGreaterThan(op);
    const N = ensureNeeds(g.s);
    expect(N.open.find((x) => x.id === n.id)).toBeUndefined();
    expect(N.byPlayer).toBe(1);
    expect(N.log[0]).toMatchObject({ you: true, gold: pay });
    expect(playerFill(g, n.id)).toBe('gone');
    for (let i = 0; i < 20 * 6; i++) g.update(0.05);
    const w = g.chat.filter((m) => m.kind === 'whisper' && m.from === a.name && !(m as any).out);
    expect(w.length).toBe(1);
    expect(w[0].text).toContain(g.p.name);
    expect(w[0].text).toContain(n.why!);
  });

  it('the player hands a piece of gear to a commission; the poster wears it and remembers the old one', () => {
    const g = fresh();
    const a = outgrownSword(g);
    let n: Need | null = null;
    for (let k = 0; k < 20 && !n; k++) n = needFor(g, new RNG(k), a, []);
    postNeed(g, n!, false);
    const sword = makeItem(new RNG(9), 'sword', 2, 29, 1);
    addItem(g.p.inv, sword);
    expect(playerFill(g, n!.id)).toBe('ok');
    expect(a.gear.weapon).toBe(sword);
    for (let i = 0; i < 20 * 6; i++) g.update(0.05);
    const w = g.chat.find((m) => m.kind === 'whisper' && m.from === a.name);
    expect(w?.text).toContain('item level 10');
  });

  it('an unfilled need raises its pay 10% every 20 minutes, up to double, and the board calls a shortage', () => {
    const g = fresh();
    const a = hungryFighter(g);
    const n = postSupplies(g, a);
    const t0 = n.postedAt;
    expect(needPay(n, t0)).toBe(n.pay0);
    expect(needPay(n, t0 + RAISE_EVERY - 1)).toBe(n.pay0);
    expect(needPay(n, t0 + RAISE_EVERY)).toBe(Math.round(n.pay0 * 1.1));
    expect(needPay(n, t0 + 5 * RAISE_EVERY)).toBe(Math.round(n.pay0 * 1.5));
    expect(needPay(n, t0 + 10 * RAISE_EVERY)).toBe(Math.round(n.pay0 * RAISE_CAP));
    expect(needPay(n, t0 + 11 * RAISE_EVERY)).toBe(Math.round(n.pay0 * RAISE_CAP));
    // the player's pay stops at 1.5x and at 600g; adventurers keep the full 2x
    expect(playerPay(n, t0 + 10 * RAISE_EVERY)).toBe(Math.min(Math.round(n.pay0 * 1.5), 600));
    const big = { ...n, pay0: 900 };
    expect(needPay(big, t0 + 10 * RAISE_EVERY)).toBe(1800);
    expect(playerPay(big, t0 + 10 * RAISE_EVERY)).toBe(600);
    // no shortage yet; then 100 minutes on, the board calls one (once)
    for (const x of g.s.agents) if (x !== a) x.online = false;
    needsTick(g, 5, true, new RNG(3));
    expect(n.short).toBeFalsy();
    g.s.time = t0 + 5 * RAISE_EVERY;
    needsTick(g, 5, true, new RNG(3));
    expect(n.short).toBe(true);
    needsTick(g, 5, true, new RNG(4));
    expect(g.chat.filter((m) => m.text.startsWith('Shortage') && m.text.includes(a.name)).length).toBe(1);
    // past its life the notice comes down
    g.s.time = n.expiresAt;
    needsTick(g, 5, false, new RNG(3));
    expect(ensureNeeds(g.s).open).not.toContain(n);
  });

  it('gold is conserved: needs move gold between purses and never mint it', () => {
    const g = fresh();
    const drift = (m0: number, L0: { gin: number; gout: number }) => {
      const L1 = ledgerTotals(g.s);
      return Math.abs(moneySupply(g.s) - m0 - (L1.gin - L0.gin - (L1.gout - L0.gout)));
    };
    // the realm on its own, offline and live
    let m0 = moneySupply(g.s);
    let L0 = ledgerTotals(g.s);
    g.sim.catchUp(8 * 3600);
    for (let i = 0; i < 20 * 120; i++) g.update(0.05);
    expect(needsDigest(g.s).gold).toBeGreaterThan(0);
    expect(drift(m0, L0)).toBeLessThan(1e-3);
    // the player's fill
    const a = hungryFighter(g);
    const n = postSupplies(g, a);
    addMat(g.p.inv, 'pot_heal_2', 3);
    m0 = moneySupply(g.s);
    L0 = ledgerTotals(g.s);
    expect(playerFill(g, n.id)).toBe('ok');
    expect(drift(m0, L0)).toBeLessThan(1e-6);
    expect(g.s.ledger.goldIn.need).toBeUndefined();
  });

  it('saves: open needs survive a round trip; an old save without needs loads; bad notices are dropped', () => {
    const g = fresh();
    const a = hungryFighter(g);
    const n = postSupplies(g, a);
    const k = roundTrip(g);
    const kn = ensureNeeds(k.s).open.find((x) => x.id === n.id)!;
    expect(kn).toMatchObject({ kind: 'supplies', by: a.id, mat: 'pot_heal_2', pay0: n.pay0, hub: 'town' });

    const old = JSON.parse(JSON.stringify(g.s));
    delete old.contracts.needs;
    const o = new Game(migrate(old), SEED);
    expect(o.s.contracts.needs).toBeUndefined();
    expect(ensureNeeds(o.s).open).toEqual([]);
    for (let i = 0; i < 20 * 30; i++) o.update(0.05);
    needsTick(o, 3600, false);
    expect(ensureNeeds(o.s).nextId).toBeGreaterThanOrEqual(1);

    const bad = JSON.parse(JSON.stringify(g.s));
    bad.contracts.needs.open.push({ kind: 'nonsense', id: 99 }, { ...n, id: n.id }, { ...n, id: 50, mat: 'no_such_mat' });
    bad.contracts.needs.nextId = 0;
    bad.contracts.needs.gold = 'x';
    const s = migrate(bad);
    expect(s.contracts.needs!.open.map((x) => x.id)).toEqual([n.id]);
    expect(s.contracts.needs!.nextId).toBeGreaterThan(n.id);
    expect(s.contracts.needs!.gold).toBe(0);
  });
});
