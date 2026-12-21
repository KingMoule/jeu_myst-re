// S3.4a what is each player's own: their mailbox and play data; the realm's coin counts every player. Plan:
// docs/design/server-s3.md "Build plan S3.4a" §2, §3. Staging: tests/s33b-kit.ts, tests/s34-kit.ts; pattern: the first test
// of tests/s34-away.test.ts.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { fmtGold } from '../src/core/util';
import { RECIPES, type Recipe } from '../src/data/recipes';
import { charOf } from '../src/game/actor';
import { ensureChronicle } from '../src/game/chronicle';
import { moneySupply, takeSnapshot } from '../src/game/history';
import { countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { mailboxOf, newMailbox } from '../src/game/mail';
import { MARKET_TAX } from '../src/game/market';
import { claimMailbox, marketSell } from '../src/game/playerops';
import { saveJson } from '../src/game/save';
import { as, fresh, heard, second, withKeeper } from './s33b-kit';
import { agentOrder, clearBook, fillBags, inRealm, leave, purse, rejoin, stock } from './s34-kit';

const sword = () => makeItem(new RNG(3), 'sword', 1, 9, 2);
const total = (t: Record<string, number>) => Object.values(t).reduce((n, v) => n + v, 0);

describe("S3.4a mailboxes, coin and play data per player", () => {
  it("full bags (fillBags): g.giveMat(b.ref, 'hide', 7) lands in b.mine.mailbox.mats, g.giveItem(b.ref, sword) in b.mine.mailbox.items with the 'Your bags are full' line to b's ref only; g.s.market.mailbox stays empty; the same for a lands in g.s.market.mailbox and b's is unchanged", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    fillBags(g, a);
    fillBags(g, b);
    const said = heard(g);
    const full = () => said.filter((l) => l.text.includes('Your bags are full'));
    const itB = sword();
    g.giveMat(b.ref, 'hide', 7);
    g.giveItem(b.ref, itB);
    expect(b.mine.mailbox?.mats).toEqual({ hide: 7 });
    expect(b.mine.mailbox?.items).toEqual([itB]);
    expect(full().map((l) => l.ref)).toEqual([b.ref]);
    expect(g.s.market.mailbox).toEqual(newMailbox());
    expect(countMat(charOf(g, b).inv, 'hide')).toBe(0);
    const before = structuredClone(b.mine.mailbox);
    const itA = sword();
    g.giveMat(a.ref, 'hide', 7);
    g.giveItem(a.ref, itA);
    expect(g.s.market.mailbox.mats).toEqual({ hide: 7 });
    expect(g.s.market.mailbox.items).toEqual([itA]);
    expect(full().map((l) => l.ref)).toEqual([b.ref, a.ref]);
    expect(b.mine.mailbox).toEqual(before);
  });

  it("claimMailbox as b empties b's mailbox only (both hold 3 hide): a's 3 stay in g.s.market.mailbox; then as a, a gets a's 3", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    fillBags(g, a);
    fillBags(g, b);
    g.giveMat(a.ref, 'hide', 3);
    g.giveMat(b.ref, 'hide', 3);
    purse(g, a, 0);
    purse(g, b, 0);
    expect(g.s.market.mailbox.mats).toEqual({ hide: 3 });
    expect(b.mine.mailbox?.mats).toEqual({ hide: 3 });
    as(g, b, () => claimMailbox(g));
    expect(countMat(charOf(g, b).inv, 'hide')).toBe(3);
    expect(b.mine.mailbox).toEqual(newMailbox());
    expect(g.s.market.mailbox.mats).toEqual({ hide: 3 });
    expect(countMat(charOf(g, a).inv, 'hide')).toBe(0);
    as(g, a, () => claimMailbox(g));
    expect(countMat(charOf(g, a).inv, 'hide')).toBe(3);
    expect(g.s.market.mailbox).toEqual(newMailbox());
    expect(countMat(charOf(g, b).inv, 'hide')).toBe(3);
  });

  it("mailboxOf(g) as a is g.s.market.mailbox itself and as b b.mine.mailbox; a solo game never gets g.s.mailbox nor g.s.market.away (keys absent from JSON.parse(saveJson(g.s)) and its market after 600 updates)", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    expect(as(g, a, () => mailboxOf(g))).toBe(g.s.market.mailbox);
    const mb = as(g, b, () => mailboxOf(g));
    expect(mb).toBe(b.mine.mailbox);
    expect(mb).not.toBe(g.s.market.mailbox);
    // solo, with something in the mailbox on the way
    const solo = fresh();
    expect(mailboxOf(solo)).toBe(solo.s.market.mailbox);
    fillBags(solo, solo.actor);
    solo.giveMat(solo.actor.ref, 'hide', 3);
    expect(solo.s.market.mailbox.mats).toEqual({ hide: 3 });
    for (let i = 0; i < 600; i++) solo.update(0.1);
    const saved = JSON.parse(saveJson(solo.s));
    expect(saved).not.toHaveProperty('mailbox');
    expect(saved.market).not.toHaveProperty('away');
  }, 120000);

  it("moneySupply(g.s, g) counts every player whoever acts: with a at 100, b at 40, b.mine.mailbox.gold 11 and away['p:Cara'].gold 7 it is moneySupply(g.s) + 51 as a, and the same number read as b; takeSnapshot(g.s, g).supply is it rounded", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    purse(g, a, 100);
    purse(g, b, 40);
    b.mine.mailbox = { ...newMailbox(), gold: 11 };
    g.s.market.away = { 'p:Cara': { gold: 7, mats: {}, items: [], sales: 1 } };
    const all = as(g, a, () => moneySupply(g.s, g));
    expect(all).toBeCloseTo(as(g, a, () => moneySupply(g.s)) + 51, 6);
    expect(as(g, b, () => moneySupply(g.s, g))).toBeCloseTo(all, 6);
    expect(takeSnapshot(g.s, g).supply).toBe(Math.round(all));
  });

  it("the realm's own books count every player: in a realm phase the due snapshot, the Chronicle's baseline and its Treasury line all say moneySupply(g.s, g)", () => {
    const { g, a, b } = withKeeper();
    purse(g, a, 1000);
    purse(g, b, 777000);
    const all = moneySupply(g.s, g);
    const h = g.s.history!;
    const c = ensureChronicle(g.s);
    h.nextAt = 0;
    c.base = undefined;
    inRealm(g, () => g.history.tick());
    expect(h.snaps[h.snaps.length - 1].supply).toBe(Math.round(all));
    expect(c.base!.supply).toBe(Math.round(all));
    // the next issue is due, over a period with coin in and out
    c.base!.t = -1;
    c.nextAt = 0;
    Object.assign(h.snaps[h.snaps.length - 1], { faucet: 5, sink: 3 });
    inRealm(g, () => g.history.tick());
    const line = c.issues[0].stories.find((t) => t.startsWith('Treasury'));
    expect(line?.endsWith(` to ${fmtGold(Math.round(all))}.`)).toBe(true);
    expect(c.base!.supply).toBe(Math.round(all));
  });

  it("crafted goods that do not fit wait in the crafter's own mailbox: b smelts copper with full bags: the bar is in b.mine.mailbox, g.s.market.mailbox stays empty", () => {
    const g = fresh();
    const b = second(g);
    fillBags(g, b);
    const rcp = RECIPES.find((r) => r.inputs.length === 1 && r.inputs[0].id === 'ore_copper' && r.outMat)!;
    as(g, b, () => (g as unknown as { finishCraft(r: Recipe): void }).finishCraft(rcp));
    expect(b.mine.mailbox?.mats).toEqual({ [rcp.outMat!.id]: rcp.outMat!.qty });
    expect(g.s.market.mailbox).toEqual(newMailbox());
  });

  it("play data: as b g.addXp('mining', 40): b.mine.tele.p.xp.mining is > 0 and g.s.tele?.p.xp.mining is undefined; a kill by b (g.hitMonster(m, 1e6, b.ref)) counts in b's kills and hits only", () => {
    const g = fresh();
    const b = second(g);
    b.rt.invuln = 1e9;
    as(g, b, () => g.addXp('mining', 40));
    expect(b.mine.tele?.p.xp.mining).toBeGreaterThan(0);
    expect(g.s.tele?.p.xp.mining).toBeUndefined();
    const m = g.monsters.find((x) => !x.dead && !x.boss && !x.elite)!;
    g.hitMonster(m, 1e6, b.ref);
    expect(m.dead).toBe(true);
    expect(b.mine.tele?.p.kills).toEqual({ [m.def.id]: 1 });
    expect(b.mine.tele?.p.hits).toBe(1);
    expect(g.s.tele?.p.kills ?? {}).toEqual({});
    expect(g.s.tele?.p.hits ?? 0).toBe(0);
  });

  it("play data over 300 g.update(0.1): p.time of a (g.s.tele) and of b (b.mine.tele) each sum to 30 within 1e-6 and each has 1 snap; the adventurers' time (tele.b.time) is on g.s only, b.mine.tele.b.time is {}", () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    a.rt.invuln = b.rt.invuln = 1e9;
    for (let i = 0; i < 300; i++) g.update(0.1);
    for (const T of [g.s.tele!, b.mine.tele!]) {
      expect(Math.abs(total(T.p.time) - 30)).toBeLessThan(1e-6);
      expect(T.p.snaps.length).toBe(1);
    }
    expect(total(g.s.tele!.b.time)).toBeGreaterThan(0);
    expect(b.mine.tele!.b.time).toEqual({});
  }, 120000);

  it("a market sale of b's counts in b's p.gold['market sale'] only, by the net paid; sold while away, it counts the same once b has joined", () => {
    const g = fresh();
    const b = second(g);
    clearBook(g, 'log_ash');
    purse(g, b, 0, { log_ash: 20 });
    const [w] = g.s.agents;
    stock(w, 1000);
    const net = 100 * (1 - MARKET_TAX);
    expect(as(g, b, () => marketSell(g, 'log_ash', 10, 10))).toEqual([0, 10]);
    expect(agentOrder(g, w, 'buy', 'log_ash', 10, 10)).toBe(10);
    expect(b.mine.tele?.p.gold['market sale']).toBeCloseTo(net, 6);
    expect(g.s.tele?.p.gold['market sale']).toBeUndefined();
    // the second half sells while b is away
    expect(as(g, b, () => marketSell(g, 'log_ash', 10, 10))).toEqual([0, 10]);
    const away = leave(g, b);
    expect(agentOrder(g, w, 'buy', 'log_ash', 10, 10)).toBe(10);
    expect(g.s.tele?.p.gold['market sale']).toBeUndefined();
    const back = rejoin(g, away);
    expect(back.mine.tele?.p.gold['market sale']).toBeCloseTo(2 * net, 6);
    expect(g.s.tele?.p.gold['market sale']).toBeUndefined();
  });

  it("a joiner with a saved PlayerWorld (leave, then rejoin) keeps their play data and mailbox: b.mine.tele.p.xp and b.mine.mailbox are deep-equal to before", () => {
    const g = fresh();
    const b = second(g);
    as(g, b, () => g.addXp('mining', 40));
    fillBags(g, b);
    g.giveMat(b.ref, 'hide', 3);
    g.giveItem(b.ref, sword());
    const xp = structuredClone(b.mine.tele!.p.xp);
    const mail = structuredClone(b.mine.mailbox!);
    expect(xp.mining).toBeGreaterThan(0);
    expect(mail.mats).toEqual({ hide: 3 });
    expect(mail.items.length).toBe(1);
    const back = rejoin(g, leave(g, b));
    expect(back.mine.tele?.p.xp).toEqual(xp);
    expect(back.mine.mailbox).toEqual(mail);
  });
});
