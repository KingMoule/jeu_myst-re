import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { exportSave, importSave, newGame } from '../src/game/save';
import { MAT, MATERIALS } from '../src/data/items';
import { OUTPOST_ID } from '../src/data/outpost';
import { ensureOutpost } from '../src/game/outpost';
import { AGENT_ORDER_TTL, MARKET_TAX, expireOrders, placeOrder } from '../src/game/market';
import { GOALS } from '../src/game/goals';
import {
  CV_SLOT,
  SPONSOR_REF,
  SPONSOR_SHARE,
  SPONSOR_WAIT,
  activeCaravan,
  caravanCoarse,
  caravanRuntime,
  cargoChoices,
  nextCaravan,
  sponsorBlock,
  sponsorCaravan,
  sponsorFee,
  sponsorOnBook,
  type Caravan,
} from '../src/game/caravans';

const SEED = 4242;

/** A realm that lived a while, the stockade found, cheap asks of the Greenwood goods on the post, no muster due soon. */
function realm(seed = SEED): Game {
  const g = new Game(newGame('Tester', seed), seed);
  g.sim.catchUp(4 * 3600, { step: 600 });
  ensureOutpost(g.s).found.push(OUTPOST_ID);
  // well clear of the next scheduled muster
  const slot = Math.floor(g.now / CV_SLOT) + 2;
  g.s.time = slot * CV_SLOT + 2;
  caravanRuntime(g).done = slot;
  const seller = g.s.agents[0].id;
  for (const m of MATERIALS) if (m.tier === 1 && m.baseValue > 0) placeOrder(g.s.market, g.settlement, g.now, seller, 'sell', m.id, Math.max(0.1, m.baseValue * 0.4), 30);
  g.p.gold = 5000;
  g.p.x = 30.5;
  g.p.y = 30.5;
  g.invuln = 1e9;
  return g;
}

/** Sponsor the best cargo on the board. */
function sponsor(g: Game): Caravan {
  const c = cargoChoices(g)[0];
  expect(c, 'a cargo on the board').toBeTruthy();
  const r = sponsorCaravan(g, c.mat);
  expect(typeof r).toBe('object');
  return r as Caravan;
}

const step = (g: Game, secs: number, dt = 0.25) => {
  for (let t = 0; t < secs; t += dt) g.update(dt);
};

/** Run the wagon (made unbreakable) until it unloads at the stockade. */
function toStockade(g: Game, cv: Caravan) {
  cv.hp = cv.maxHp = 1e9;
  for (let t = 0; t < 1500 && cv.phase !== 'trade' && cv.phase !== 'back'; t += 0.25) g.update(0.25);
  expect(cv.phase === 'trade' || cv.phase === 'back').toBe(true);
}

describe('Caravans 3: sponsoring a caravan', () => {
  it('needs the stockade found, and no wagon already out', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    expect(sponsorBlock(g)).toMatch(/Find/);
    const g2 = realm();
    expect(sponsorBlock(g2)).toBeNull();
    sponsor(g2);
    expect(sponsorBlock(g2)).toMatch(/still on the road/);
  });

  it('the cargo board offers town goods the realm values above their asks, never the fen goods', () => {
    const g = realm();
    const cs = cargoChoices(g);
    expect(cs.length).toBeGreaterThan(0);
    expect(cs.length).toBeLessThanOrEqual(3);
    for (const c of cs) {
      expect(c.ask).toBeLessThanOrEqual(c.cap);
      expect(c.qty).toBeGreaterThanOrEqual(4);
      expect(c.price).toBeGreaterThanOrEqual(Math.round(MAT[c.mat].baseValue * 0.85 * 10) / 10 - 0.05);
    }
    for (let k = 1; k < cs.length; k++) expect(cs[k - 1].net).toBeGreaterThanOrEqual(cs[k].net);
    // the best pick pays if every crate sells (cheap asks seeded at 0.4x worth)
    expect(cs[0].net).toBeGreaterThan(0);
    // never the fen's own goods (they come home the other way)
    const fen = new Set(g.world.nodes.filter((n) => g.world.zoneAt(n.x, n.y) === 2).map((n) => n.def.yields));
    for (const c of cs) expect(fen.has(c.mat)).toBe(false);
  });

  it('paying: the fee is a sink, the cargo is a trade with its sellers (no new gold), and the wagon musters for the stockade', () => {
    const g = realm();
    const seller = g.s.agents[0];
    const gold0 = g.p.gold;
    const sg0 = seller.gold;
    const in0 = { ...g.s.ledger.goldIn };
    const cv = sponsor(g);
    const sp = cv.sponsor!;
    expect(cv.dest).toBe('stockade');
    expect(sp.fee).toBe(sponsorFee());
    expect(cv.cargo).toEqual({ mat: sp.mat, qty: sp.qty });
    expect(g.p.gold).toBeCloseTo(gold0 - sp.fee - sp.cost, 4);
    expect(g.s.ledger.goldOut['caravan fee']).toBe(sp.fee);
    // the seller got the player's coin, less the post's fee; nothing new in the ledger for it
    expect(seller.gold - sg0).toBeCloseTo(sp.cost * (1 - MARKET_TAX), 3);
    expect(g.s.ledger.goldIn['caravan trade'] ?? 0).toBe(in0['caravan trade'] ?? 0);
    expect(activeCaravan(g)).toBe(cv);
  });

  it('safe at the stockade: the cargo goes up as the sponsor\'s orders, sales pay the player their share, the cut leaves; unsold crates come home', () => {
    const g = realm();
    const cv = sponsor(g);
    const sp = cv.sponsor!;
    // priced over any resting bid, so the crates rest on the book for the test
    sp.price = Math.round(MAT[sp.mat].baseValue * 2.5 * 10) / 10;
    toStockade(g, cv);
    const book = sponsorOnBook(g);
    const listed = book.reduce((n, b) => n + b.qty, 0);
    expect(g.p.stats.sponsored).toBe(1);
    expect(GOALS.find((x) => x.id === 'sponsor')!.check(g)).toBe(true);
    expect(g.chat.some((m) => m.text.includes('Your caravan reached'))).toBe(true);
    for (const b of book) expect(b.price).toBe(sp.price);
    expect(listed).toBeGreaterThan(0);
    // a buyer takes two crates
    const buyer = g.s.agents[1];
    buyer.gold += 1e4;
    const p0 = g.p.gold;
    const cut0 = g.s.ledger.goldOut['caravan goods'] ?? 0;
    const cheaper = g.s.market.orders.filter((o) => o.side === 'sell' && o.mat === sp.mat && o.owner !== SPONSOR_REF && o.price <= sp.price).reduce((n, o) => n + o.qty, 0);
    placeOrder(g.s.market, g.settlement, g.now, buyer.id, 'buy', sp.mat, sp.price, cheaper + 2);
    const gross = sp.price * 2 * (1 - MARKET_TAX);
    expect(g.p.gold - p0).toBeCloseTo(gross * SPONSOR_SHARE, 3);
    expect((g.s.ledger.goldOut['caravan goods'] ?? 0) - cut0).toBeCloseTo(gross * (1 - SPONSOR_SHARE), 3);
    expect(g.p.stats.sponsorGold).toBeGreaterThan(0);
    // the rest expires off the book and comes back to the mailbox
    const left = sponsorOnBook(g).reduce((n, b) => n + b.qty, 0);
    const mb0 = g.s.market.mailbox.mats[sp.mat] ?? 0;
    expireOrders(g.s.market, g.settlement, g.now + AGENT_ORDER_TTL + 5);
    expect(sponsorOnBook(g).length).toBe(0);
    expect((g.s.market.mailbox.mats[sp.mat] ?? 0) - mb0).toBe(left);
  });

  it('plundered before it unloads: the fee and the cargo are lost; the board waits a while before the next one', () => {
    const g = realm();
    const cv = sponsor(g);
    step(g, 45);
    cv.hp = 0;
    step(g, 1);
    expect(activeCaravan(g)).toBeNull();
    expect(sponsorOnBook(g).length).toBe(0);
    expect(g.chat.some((m) => m.text.includes('Your caravan was plundered: its cargo and the fee are lost.'))).toBe(true);
    expect(g.p.stats.sponsored ?? 0).toBe(0);
    expect(sponsorBlock(g)).toMatch(/resting their oxen/);
    g.s.time += SPONSOR_WAIT + 1;
    caravanRuntime(g).done = Math.max(caravanRuntime(g).done, Math.floor(g.now / CV_SLOT));
    const next = nextCaravan(g);
    if (next.at - g.now > 90) expect(sponsorBlock(g)).toBeNull();
  });

  it('turned back: the cargo comes home to the player', () => {
    const g = realm();
    const cv = sponsor(g);
    const sp = cv.sponsor!;
    step(g, 45);
    const have0 = g.p.inv.reduce((n, e) => n + (e?.kind === 'mat' && e.id === sp.mat ? e.qty : 0), 0) + (g.s.market.mailbox.mats[sp.mat] ?? 0);
    cv.turned = true;
    cv.phase = 'back';
    cv.sprung = cv.ambushes.length;
    cv.hp = cv.maxHp = 1e9;
    for (let t = 0; t < 600 && activeCaravan(g); t += 0.25) g.update(0.25);
    expect(activeCaravan(g)).toBeNull();
    const have = g.p.inv.reduce((n, e) => n + (e?.kind === 'mat' && e.id === sp.mat ? e.qty : 0), 0) + (g.s.market.mailbox.mats[sp.mat] ?? 0);
    expect(have - have0).toBe(sp.qty);
    expect(sponsorOnBook(g).length).toBe(0);
  });

  it('offline, a sponsored trip under way resolves: delivered on the book, or lost', () => {
    let delivered = 0;
    let lost = 0;
    for (const seed of [SEED, 7, 31337, 123456]) {
      const g = realm(seed);
      const cv = sponsor(g);
      step(g, 45);
      caravanCoarse(g);
      expect(activeCaravan(g)).toBeNull();
      if (g.chat.some((m) => m.text.includes('While you were away, your caravan reached'))) {
        delivered++;
        expect(g.p.stats.sponsored).toBe(1);
        expect(sponsorOnBook(g).length + (g.s.ledger.goldOut['caravan goods'] ? 1 : 0)).toBeGreaterThan(0);
      } else {
        lost++;
        expect(g.chat.some((m) => m.text.includes('While you were away, your caravan was plundered'))).toBe(true);
      }
      expect(cv.sponsor).toBeTruthy();
    }
    expect(delivered + lost).toBe(4);
  });

  it('a save keeps the sponsor\'s orders on the book, and their sales still pay the player after a reload', () => {
    const g = realm();
    const cv = sponsor(g);
    cv.sponsor!.price = Math.round(MAT[cv.sponsor!.mat].baseValue * 2.5 * 10) / 10;
    toStockade(g, cv);
    const book = sponsorOnBook(g);
    expect(book.length).toBeGreaterThan(0);
    const g2 = new Game(importSave(exportSave(g.s)), SEED);
    expect(sponsorOnBook(g2).length).toBe(book.length);
    const buyer = g2.s.agents[1];
    buyer.gold += 1e4;
    const p0 = g2.p.gold;
    const o = book[0];
    const cheaper = g2.s.market.orders.filter((x) => x.side === 'sell' && x.mat === o.mat && x.owner !== SPONSOR_REF && x.price <= o.price).reduce((n, x) => n + x.qty, 0);
    placeOrder(g2.s.market, g2.settlement, g2.now, buyer.id, 'buy', o.mat, o.price, cheaper + 1);
    expect(g2.p.gold).toBeGreaterThan(p0);
  });

  it('not enough gold: nothing is taken', () => {
    const g = realm();
    g.p.gold = 1;
    const c = cargoChoices(g)[0];
    expect(sponsorCaravan(g, c.mat)).toBe('gold');
    expect(g.p.gold).toBe(1);
    expect(activeCaravan(g)).toBeNull();
    expect(g.s.ledger.goldOut['caravan fee'] ?? 0).toBe(0);
  });
});
