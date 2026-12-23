// S3.4a with a keeper (the server's realm phases): the adventurers trade with every player's orders, in the game or away,
// and no line of the market reads the acting player. docs/design/server-s3.md "Build plan S3.4a" §4. Pattern:
// tests/s33b-keeper.test.ts; staging: withKeeper() of tests/s33b-kit.ts, tests/s34-kit.ts.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { KEEPER_REF, SOLO_REF, charOf, type Actor } from '../src/game/actor';
import { BOND, affinity } from '../src/game/bonds';
import { agentJewelHandIn, type GearContract } from '../src/game/contracts';
import type { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { LISTING_TAX } from '../src/game/market';
import { listGear, marketSell } from '../src/game/playerops';
import { as, heard, withKeeper } from './s33b-kit';
import { bargains, clearBook, drift, inRealm, leave, purse, rejoin, stock, tradeAtPost } from './s34-kit';

/** Two players and a keeper, both players' bargains on a book cleared of those goods. */
function stage() {
  const s = withKeeper();
  clearBook(s.g, 'ore_copper', 'log_pine', 'fish_trout', 'hide', 'essence');
  bargains(s.g, s.a);
  bargains(s.g, s.b);
  return s;
}

/**
 * `ticks` x g.update(0.1) with the next adventurer at the post every 10 ticks, `b` leaving at `leaveAt` and back at
 * `backAt`. Their actor at the end (a new one), and what the realm held for them just before they came back.
 */
function play(g: Game, b: Actor, ticks: number, leaveAt: number, backAt: number) {
  let actor = b;
  let gone: ReturnType<typeof leave> | undefined;
  let held: { sales: number } | undefined;
  for (let i = 0; i < ticks; i++) {
    if (i === leaveAt) {
      // (their first bargains may all be gone by now: something of theirs is on the book when they leave)
      g.withActor(actor, () => {
        addMat(g.p.inv, 'log_pine', 50);
        marketSell(g, 'log_pine', 1, 50);
      });
      gone = leave(g, actor);
    }
    if (i === backAt) {
      held = g.s.market.away?.[gone!.ref];
      actor = rejoin(g, gone!);
      actor.rt.invuln = 1e9;
    }
    if (i % 10 === 0) tradeAtPost(g, i / 10);
    g.update(0.1);
  }
  return { b: actor, held };
}

/** A stack that runs through the market's code. */
const MARKET_CODE = /game[\\/](market|mail|telemetry)\.ts|onTrade|noteTrade|tellSeller|rivalPrice|onPlayerUndercut|moneySupply|takeSnapshot/;

function longRun() {
  const s = stage();
  const { g } = s;
  const said = heard(g);
  const d0 = drift(g);
  const bad: string[] = [];
  g.onStray = () => {
    const st = new Error().stack ?? '';
    if (MARKET_CODE.test(st)) bad.push(st);
  };
  // (whole stacks: a read deep under a market function would be cut off at the default 10 frames)
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 60;
  try {
    const end = play(g, s.b, 1200, 600, 900);
    return { ...s, ...end, said, d0, bad };
  } finally {
    Error.stackTraceLimit = limit;
    g.onStray = null;
  }
}

/** The 1200 updates of the first two tests, played once. */
let shared: ReturnType<typeof longRun> | undefined;
const theRun = () => (shared ??= longRun());

describe("S3.4a the keeper and the market", () => {
  it("1200 g.update(0.1) with an adventurer trading at the post every 10 ticks in a realm phase (tradeAtPost(g, i / 10), bargains of a and of b on the book first), b leaving at 600 and back at 900: no stray whose stack has game/market.ts, game/mail.ts, game/telemetry.ts, onTrade, noteTrade, tellSeller, rivalPrice, onPlayerUndercut, moneySupply or takeSnapshot; g.strayP > 0", () => {
    const { g, held, bad } = theRun();
    // (not an idle absence: something was sold for b while they were away)
    expect(held?.sales).toBeGreaterThan(0);
    // the hook did run (the keeper's realm phases do read the acting player elsewhere), and none came from the market
    expect(g.strayP).toBeGreaterThan(0);
    expect(bad[0] ?? '').toBe('');
    expect(bad).toEqual([]);
  }, 120000);

  it("over the same run: drift(g) moves by less than 1e-3, both a's and b's gear listings were sold with 'bought your [' heard once by each seller's ref, k.mine is {}, no adventurer has a bond with '~keeper', g.s.market.away is undefined at the end", () => {
    const { g, a, b, k, said, d0 } = theRun();
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1e-3);
    expect(g.s.market.listings.filter((l) => l.seller === a.ref || l.seller === b.ref)).toEqual([]);
    const sold = said.filter((l) => l.text.includes('bought your ['));
    expect(sold.map((l) => l.ref).sort()).toEqual([a.ref, b.ref].sort());
    expect(k.mine).toEqual({});
    expect(g.s.agents.filter((w) => w.bonds && KEEPER_REF in w.bonds)).toEqual([]);
    expect(g.s.market.away).toBeUndefined();
  }, 120000);

  it("a rival of b's undercuts b, not a: w.bonds = { [b.ref]: -60 }, b's ask at 10: rivalPrice(w, 'log_ash', 11, ask, 1) in a realm phase is 9.7 and for an adventurer without that grudge 11; onPlayerUndercut(x, b.ref) moves affinity(x, b.ref) by BOND.playerUndercut and affinity(x, 'player') by 0; g.strayP unchanged", () => {
    const { g, a, b } = withKeeper();
    clearBook(g, 'log_ash');
    purse(g, b, 0, { log_ash: 5 });
    as(g, b, () => marketSell(g, 'log_ash', 10, 5));
    const ask = g.s.market.orders.find((o) => o.owner === b.ref && o.mat === 'log_ash')!;
    expect(ask).toMatchObject({ side: 'sell', price: 10 });
    const [w, v, x] = g.s.agents;
    w.bonds = { [b.ref]: -60 };
    v.bonds = {};
    x.bonds = {};
    const s0 = g.strayP;
    const bonds = g.sim.bonds;
    expect(inRealm(g, () => bonds.rivalPrice(w, 'log_ash', 11, ask, 1))).toBe(9.7);
    expect(inRealm(g, () => bonds.rivalPrice(v, 'log_ash', 11, ask, 1))).toBe(11);
    // a's ask at the same price is nothing to them
    expect(inRealm(g, () => bonds.rivalPrice(w, 'log_ash', 11, { owner: a.ref, price: 10 }, 1))).toBe(11);
    const toB = affinity(x, b.ref);
    const toA = affinity(x, SOLO_REF);
    inRealm(g, () => bonds.onPlayerUndercut(x, b.ref));
    expect(affinity(x, b.ref) - toB).toBe(BOND.playerUndercut);
    expect(affinity(x, SOLO_REF) - toA).toBe(0);
    expect(g.strayP).toBe(s0);
  });

  it("an adventurer selling at the post who finds b's ask far under their belief resents b: affinity(w, b.ref) is BOND.playerUndercut, no bond with a nor the keeper", () => {
    const { g, b } = withKeeper();
    clearBook(g, 'log_ash');
    purse(g, b, 0, { log_ash: 5 });
    as(g, b, () => marketSell(g, 'log_ash', 5, 5));
    const w = g.s.agents[0];
    stock(w, 0, { log_ash: 5000 });
    w.beliefs.log_ash = 40;
    w.bonds = {};
    w.online = true;
    inRealm(g, () => g.sim.tradeAtPost(w));
    expect(g.s.market.orders.some((o) => o.owner === w.id && o.mat === 'log_ash' && o.side === 'sell')).toBe(true);
    expect(affinity(w, b.ref)).toBe(BOND.playerUndercut);
    expect(affinity(w, SOLO_REF)).toBe(0);
    expect(KEEPER_REF in w.bonds!).toBe(false);
  });

  it("a jewel of b's bought for an order in a realm phase (contracts.gear = one ring order, only b's ring listed, agentJewelHandIn): true, b alone hears '... bought your [<ring>] for 120g to fill an order for the Bellfounders.' and 'Sold: ...'; with b away: true, nobody hears it, away[b.ref].gold is 120 * (1 - LISTING_TAX)", () => {
    const listed = () => {
      const s = withKeeper();
      const { g, b } = s;
      g.s.market.listings = [];
      purse(g, b, 0);
      const ring = makeItem(new RNG(3), 'ring', 0, 9, 2);
      g.giveItem(b.ref, ring);
      expect(as(g, b, () => listGear(g, g.p.inv.findIndex((e) => e?.kind === 'item'), 120))).not.toBeNull();
      const order: GearContract = { id: 902, patron: 'the Bellfounders', base: 'ring', minIlvl: 1, minRarity: 1, gold: 900, skill: 'combat', xp: 120, postedAt: g.now, expiresAt: g.now + 5000 };
      g.s.contracts.gear = [order];
      const [w] = g.s.agents;
      stock(w, 5000);
      return { ...s, ring, w };
    };
    const sale = (l: { text: string }) => l.text.includes('bought your [') || l.text.startsWith('Sold:');

    const here = listed();
    const said = heard(here.g);
    expect(inRealm(here.g, () => agentJewelHandIn(here.g, here.w, 902, true))).toBe(true);
    expect(said.filter(sale)).toEqual([
      { ref: here.b.ref, text: `${here.w.name} bought your [${here.ring.name}] for 120g to fill an order for the Bellfounders.` },
      { ref: here.b.ref, text: `Sold: ${here.ring.name} (+${Math.round(120 * (1 - LISTING_TAX))}g)` },
    ]);

    const gone = listed();
    leave(gone.g, gone.b);
    const quiet = heard(gone.g);
    expect(inRealm(gone.g, () => agentJewelHandIn(gone.g, gone.w, 902, true))).toBe(true);
    expect(quiet.filter(sale)).toEqual([]);
    expect(gone.g.s.market.away?.[gone.b.ref]?.gold).toBeCloseTo(120 * (1 - LISTING_TAX), 6);
  });

  it("the run of 600 updates (b leaving at 300, back at 450) twice gives the same JSON of [g.s.market, b.mine, b's character without its 'created' stamp]", () => {
    const run = () => {
      const s = stage();
      const { b } = play(s.g, s.b, 600, 300, 450);
      const { created: _created, ...ch } = charOf(s.g, b);
      return JSON.stringify([s.g.s.market, b.mine, ch]);
    };
    const first = run();
    expect(run()).toBe(first);
    // (not an empty document: the book traded and b's play data is in it)
    const [market, mine] = JSON.parse(first);
    expect(Object.keys(market.history).length).toBeGreaterThan(0);
    expect(mine.tele).toBeDefined();
  }, 120000);
});
