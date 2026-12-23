// S3.4: solo trade, the mailbox, contracts and the play data never change (docs/design/server-s3.md "Build plan
// S3.4a" §1). The v1 fixture (a real save) is loaded and played through every rule S3.4a and S3.4b touch: orders that
// fill at once, rest, fill in parts, are cancelled; full bags and the mailbox; gear listed, bought and taken down; a
// request, a gear order, the Moot's order, an adventurer's need, a jewel bought off the player for an order; a fight, a
// craft and a drink for the play data; a reload; the economy snapshot. Pinned by what the script printed before the
// first S3.4 edit (S3.3b on main v0.205.1). LEDGER (every faucet and sink, the tax, the money supply) and SCRIPT (the
// market without its price history, the contracts, the purse, bags, xp and counters, the play data, every line and toast)
// are always checked; LIVE (S34_LIVE=1 only: any later ticket that touches the sim moves it) is the whole save after two
// hours away and three live minutes with the player's orders and listing on the book. A failure on this branch means
// solo changed: never re-pin to pass.
import './before-kiln'; // the pins are older than Kilncraft
import './before-walks'; // the pins are older than the first walks (haunts that changed places, a goal)
import { oldWords } from './before-names';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { agentJewelHandIn, grandDeliver, playerGearHandIn, playerHandIn, type GearContract } from '../src/game/contracts';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply, takeSnapshot } from '../src/game/history';
import { countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { buyListing, placeOrder } from '../src/game/market';
import { playerFill, postNeed, type Need } from '../src/game/needs';
import { buyGearListing, cancelMyOrder, claimMailbox, delistMine, listGear, marketBuy, marketSell } from '../src/game/playerops';
import { migrate, saveJson, unpackSave } from '../src/game/save';

const FIXED = 1797000000000;
const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

/** A Game on `s` with seeded rolls, whose every line and toast goes to `log`. */
function start(s: Game['s'], log: string[]): Game {
  const g = new Game(s, 3411);
  g.r = new RNG(3411);
  g.wallClock = () => FIXED;
  g.invuln = 1e9;
  g.on('chat', (m: { from: string; text: string; kind: string }) => log.push(`${m.kind}|${m.from}|${m.text}`));
  g.on('toast', (t: string) => log.push(oldWords(`!${t}`)));
  return g;
}

/** The scripted solo session. */
function play(log: string[]): Game {
  let g = start(migrate(JSON.parse(unpackSave(packed))), log);
  const r = new RNG(34);
  const note = (what: string, v: unknown) => log.push(`${what}=${JSON.stringify(v)}`);
  const m = () => g.s.market;
  const [a, b] = g.s.agents;
  a.gold = b.gold = 5000;
  g.p.gold = 4000;
  g.p.inv = g.p.inv.map(() => null);
  /** An adventurer's order against the book. */
  const agent = (id: string, side: 'buy' | 'sell', mat: string, price: number, qty: number, rest = false) => placeOrder(m(), g.settlement, g.now, id, side, mat, price, qty, rest);
  // the goods of the script off the book first: only the script's orders meet
  m().orders = m().orders.filter((o) => !['log_ash', 'hide', 'ore_iron'].includes(o.mat));

  // sell: resting, filled in two parts; then at once into a resting bid
  g.giveMat('player', 'log_ash', 30);
  note('rest', marketSell(g, 'log_ash', 9.5, 20));
  note('part', agent(a.id, 'buy', 'log_ash', 12, 8));
  note('rest of it', agent(b.id, 'buy', 'log_ash', 9.5, 20));
  agent(a.id, 'buy', 'log_ash', 8, 6, true);
  note('hit', marketSell(g, 'log_ash', 7, 10));
  // buy: at once (better than the limit: a refund), resting, filled, cancelled in part
  agent(b.id, 'sell', 'hide', 3, 10, true);
  note('buy', marketBuy(g, 'hide', 4.05, 25));
  note('fill', agent(a.id, 'sell', 'hide', 2, 9));
  note('cancel', m().orders.filter((o) => o.owner === 'player').map((o) => [o.mat, o.qty, cancelMyOrder(g, o.id)]));
  note('not mine', cancelMyOrder(g, m().orders[0].id));
  note('poor', marketBuy(g, 'hide', 1e6, 1));
  // gear: listed, bought by an adventurer, taken down, one bought by the player
  for (let i = 0; i < 3; i++) g.giveItem('player', makeItem(r, 'sword', 1, 8 + i, 1));
  const slot = () => g.p.inv.findIndex((e) => e?.kind === 'item');
  const l1 = listGear(g, slot(), 77)!;
  a.gold -= l1.price;
  note('sold', !!buyListing(m(), g.settlement, l1.id, a.id));
  const l2 = listGear(g, slot(), 60)!;
  note('delist', [delistMine(g, l2.id), delistMine(g, m().listings[0]?.id ?? -1)]);
  m().listings.push({ id: m().nextId++, seller: b.id, sellerName: b.name, item: makeItem(r, 'helm', 1, 9, 2), price: 55, created: g.now });
  note('bought', !!buyGearListing(g, m().listings[m().listings.length - 1].id));
  // full bags: goods and gear bought wait in the mailbox, then are claimed
  agent(b.id, 'sell', 'ore_iron', 5, 12, true);
  g.p.inv = g.p.inv.map((e) => e ?? { kind: 'item', item: makeItem(r, 'ring', 0, 4, 0) });
  note('full', marketBuy(g, 'ore_iron', 6, 12));
  g.giveItem('player', makeItem(r, 'boots', 1, 7, 1));
  note('mail', [m().mailbox.gold, m().mailbox.mats, m().mailbox.items.length]);
  g.p.inv = g.p.inv.map((e, i) => (i < 6 ? null : e));
  claimMailbox(g);
  note('claimed', [countMat(g.p.inv, 'ore_iron'), m().mailbox.items.length]);
  g.p.inv = g.p.inv.map(() => null);

  // contracts: a request (missing, then handed in twice), a gear order, the Moot's order, a need
  const C = g.s.contracts;
  for (let i = 0; i < 2 && C.open.length; i++) {
    const c = C.open[0];
    note('missing', playerHandIn(g, c.id));
    g.giveMat('player', c.mat, c.qty);
    note('request', [playerHandIn(g, c.id), playerHandIn(g, c.id)]);
  }
  const order = (base: string, id: number): GearContract => ({ id, patron: 'the Bellfounders', base, minIlvl: 1, minRarity: 1, gold: 900, skill: 'combat', xp: 120, postedAt: g.now, expiresAt: g.now + 5000 });
  C.gear = [order('axe', 901), order('ring', 902)];
  g.giveItem('player', makeItem(r, 'axe', 1, 9, 1));
  note('gear', playerGearHandIn(g, 901));
  const ring = makeItem(r, 'ring', 0, 9, 2);
  g.giveItem('player', ring);
  m().listings = m().listings.filter((l) => l.item.base !== 'ring');
  listGear(g, slot(), 120);
  a.gold = 5000;
  note('jewel', agentJewelHandIn(g, a, 902, true));
  for (const line of C.grand?.lines ?? []) {
    g.giveMat('player', line.mat, line.qty);
    note('grand', grandDeliver(g, line.mat));
  }
  const need: Need = { id: 0, kind: 'inputs', by: b.id, name: b.name, hub: 'town', mat: 'hide', qty: 5, why: 'Boots', pay0: 60, postedAt: g.now, expiresAt: g.now + 9000 };
  postNeed(g, need, false);
  g.giveMat('player', 'hide', 5);
  note('need', playerFill(g, need.id));

  // the play data: a hunt, a hurt, a drink; two updates of time
  const mob = g.monsters.find((x) => !x.dead && !x.boss && !x.elite)!;
  g.hitMonster(mob, 3, 'player');
  g.hitMonster(mob, 1e6, 'player');
  g.addXp('mining', 40);
  g.invuln = 0;
  g.hurtPlayer(4, 1, 'a test');
  g.invuln = 1e9;
  // the snapshot of the realm's coin, and a reload
  takeSnapshot(g.s);
  note('snap', g.s.history!.snaps[g.s.history!.snaps.length - 1].supply);
  g = start(migrate(JSON.parse(saveJson(g.s))), log);
  return g;
}

/** Two hours away and three live minutes with the player's bargains on the book: adventurers fill them. */
function live(g: Game, log: string[]) {
  const r = new RNG(35);
  g.p.gold += 3000;
  for (const [mat, qty, price] of [['ore_copper', 40, 1], ['log_pine', 40, 1], ['fish_trout', 20, 2], ['bar_iron', 15, 60]] as const) {
    g.giveMat('player', mat, qty);
    marketSell(g, mat, price, qty);
  }
  for (const [mat, qty, price] of [['hide', 30, 9], ['essence', 10, 30], ['ore_iron', 10, 1]] as const) marketBuy(g, mat, price, qty);
  g.sim.catchUp(2 * 3600);
  g.giveItem('player', makeItem(r, 'cuirass', 3, 30, 3));
  listGear(g, g.p.inv.findIndex((e) => e?.kind === 'item'), 5);
  for (let i = 0; i < 1800; i++) {
    // an adventurer trades at the post every second
    if (i % 10 === 0) {
      const a = g.s.agents[(i / 10) % g.s.agents.length];
      a.online = true;
      a.gold += 200;
      g.sim.tradeAtPost(a);
    }
    g.update(0.1);
  }
}

let rnd = 12345;
beforeAll(() => {
  vi.useFakeTimers({ now: FIXED, toFake: ['Date'] });
  vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('S3.4 solo trade, contracts and play data keep their bytes', () => {
  it('a scripted session over the book, the mailbox, contracts and the play data: the same ledger, the same state, the same lines as before', () => {
    rnd = 12345;
    const log: string[] = [];
    const g = play(log);
    // the script really went through it all
    for (const s of ['rest=[0,20]', 'part=8', 'rest of it=12', 'hit=[6,10]', 'buy=10', 'fill=9', 'not mine=false', 'poor=-1', 'sold=true', 'delist=[true,false]', 'bought=true', 'full=12', 'claimed=[12,0]', 'request=["ok","gone"]', 'gear="ok"', 'jewel=true', 'grand="done"', 'need="ok"']) expect(log, s).toContain(s);
    expect(log.some((l) => /bought your \[/.test(l))).toBe(true);
    const L = ledgerTotals(g.s);
    const round = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 100) / 100]));
    expect({ in: round(g.s.ledger.goldIn), out: round(g.s.ledger.goldOut), tax: g.s.market.taxCollected, gin: L.gin, gout: L.gout, supply: moneySupply(g.s) }).toEqual(LEDGER);
    const { history: _h, ...market } = g.s.market;
    const p = g.p;
    const state = [market, g.s.contracts, p.gold, p.inv, p.xp, p.stats, g.s.tele?.p, log];
    expect(sha1(JSON.stringify(state))).toBe(SCRIPT);
    if (!process.env.S34_LIVE) return;
    live(g, log);
    expect(log.some((l) => /bought your \[.*\] for 5g\./.test(l))).toBe(true);
    expect([sha1(saveJson(g.s)), sha1(log.join('\n')), sha1(JSON.stringify(g.s.ledger))]).toEqual(LIVE);
  }, 120000);
});

// pinned before the first S3.4 edit (da16ed4)
const LEDGER = {
  in: { 'camp cache': 41, contracts: 3639, 'monster gold': 633, vendor: 189 },
  out: { upkeep: 66.89 },
  tax: 192.43599999999998,
  gin: 4502,
  gout: 259.32476691630586,
  supply: 194731.704566417,
};
// (monster lore: one new line, a toast from a real new event, the first Thornback Boar of the session: '!📜 A new page in your notes:
// Thornback Boar.'. Without it the old pin d072af00 holds: no die, gold, bag or drop moved)
const SCRIPT = 'd8564326d2c663651318e5604ff4117031bdbc21';
const LIVE = ['1809d02502e582d7a5eb8f7566567e4b9a22b434', '6876d1d379bed70efbdac14ab8a6ed930c28cade', '62ddbfdd3f11ecf32a082cdb184471b59978d69b'];
