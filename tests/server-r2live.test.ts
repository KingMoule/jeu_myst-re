// R2-live W1.3 (docs/design/r2-live.md §7): the server's realm with adventurers: begun, saved, brought back, closed.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { GOALS } from '../src/game/goals';
import { makeItem } from '../src/game/loot';
import { newMailbox } from '../src/game/mail';
import { MARKET_TAX, listItem } from '../src/game/market';
import { Sim } from '../src/game/sim';
import type { AgentState } from '../src/game/state';
import { startServer } from '../server/app';
import { defaultConfig, loadConfig } from '../server/config';
import type { RealmHost } from '../server/realm';
import type { Seats } from '../server/seats';
import { BRYN, WICK, as, doc, open, put, viewer } from './s36-kit';

const dirs: string[] = [];
const dir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-r2-'))), dirs[dirs.length - 1]);
afterEach(() => {
  vi.restoreAllMocks();
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});

const cents = (n: number) => Math.round(n * 100) / 100;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const ticks = (h: RealmHost, n: number) => {
  for (let i = 0; i < n; i++) h.tick();
};
/** At the capital's Trading Post (its stations are there once the player's ground has woken). */
const atMarket = (h: RealmHost, pid: string) => {
  ticks(h, 20);
  const post = h.world.stations.find((s) => s.id === 'market')!;
  put(h, pid, post.x, post.y);
};
/** What the adventurers and the book are, to the hundredth of a coin. */
const realmOf = (h: RealmHost) => {
  const s = h.game.s;
  return copy({
    agents: s.agents.map((a) => ({ id: a.id, name: a.name, gold: cents(a.gold), bag: a.bag, gear: a.gear })),
    orders: s.market.orders,
    listings: s.market.listings,
    agentCounter: s.agentCounter,
  });
};
/** All of the realm that is worth something, to the last digit. */
const wholeOf = (h: RealmHost) => {
  const s = h.game.s;
  return copy({ time: s.time, agents: s.agents.map((a) => [a.id, a.gold, a.bag, a.gear, a.xp]), orders: s.market.orders, listings: s.market.listings, ledger: s.ledger, guilds: s.guilds?.list.map((x) => [x.id, x.bank]) });
};
/** What moves as adventurers live. */
const lives = (agents: AgentState[]) => JSON.stringify(agents.map((a) => [a.id, a.gold, a.xp, a.bag, a.online, a.toggleAt, a.kills]));
/** What a character has and is owed. */
const owned = (h: RealmHost, pid: string) => as(h, pid, (g) => copy([g.p.gold, g.p.inv, g.p.stash, g.p.equip, g.actor.mine.mailbox ?? null]));
/** A purse, bags, a vault, a full mailbox, and an order each way that nobody will meet. */
const stock = (h: RealmHost, pid: string) => {
  as(h, pid, (g) => {
    g.p.gold = 1234.56;
    g.p.inv[0] = { kind: 'mat', id: 'log_ash', qty: 50 };
    g.p.stash[0] = { kind: 'mat', id: 'hide', qty: 7 };
    g.p.stash[1] = { kind: 'item', item: makeItem(new RNG(5), 'staff', 2, 15, 1) };
    g.actor.mine.mailbox = { ...newMailbox(), gold: 77.5, mats: { ore_iron: 3 }, items: [makeItem(new RNG(9), 'bow', 1, 9, 1)] };
  });
  expect(h.op(pid, 'marketSell', ['log_ash', 100_000, 30])).toEqual({ err: null });
  expect(h.op(pid, 'marketBuy', ['ore_iron', 0.1, 10])).toEqual({ err: null });
};

describe('R2-live: the host', () => {
  it('a host that is not asked for adventurers has none', async () => {
    const o = await open(dir());
    expect(o.host.game.s.agents.length).toBe(0);
    expect(o.host.game.sim.folk).toBeNull();
    o.host.tick();
    expect(o.errors).toEqual([]);
    await o.close();
  });

  it('folk: 40 peoples a new realm once; its status says how many there are, are online and are live', async () => {
    const people = vi.spyOn(Sim.prototype, 'people');
    const o = await open(dir(), { folk: 40 });
    const g = o.host.game;
    const online = () => g.s.agents.filter((a) => a.online);
    // (40 seeded, and room for a quarter more: the six quiet hours may bring arrivals)
    const all = g.s.agents.length;
    expect(all).toBeGreaterThanOrEqual(40);
    expect(all).toBeLessThanOrEqual(50);
    expect(online().length).toBeGreaterThan(0);
    expect(online().length).toBeLessThan(all);
    expect(o.lines).toContain(`realm realm2: ${all} adventurers (${online().length} online)`);
    expect(o.host.status().folk).toEqual({ all, online: online().length, live: 0, errors: 0 });
    // (who is live is the bodies' word)
    const near = online()[0];
    const live = vi.spyOn(g.sim.folk!, 'live').mockImplementation((a) => a === near);
    expect(o.host.status().folk.live).toBe(1);
    live.mockRestore();
    ticks(o.host, 40);
    expect(people).toHaveBeenCalledTimes(1);
    expect(o.errors).toEqual([]);
    // what they owe at a counter is paid before the last save, which cannot hold it
    const order: string[] = [];
    const [pay, save] = [g.sim.folk!.payAll.bind(g.sim.folk), o.host.save.bind(o.host)];
    g.sim.folk!.payAll = () => (order.push('pay'), pay());
    o.host.save = (why) => (order.push(`save ${why}`), save(why));
    await o.close();
    expect(order).toEqual(['pay', 'save close']);
  });

  it('a restart keeps them: same ids, names, gold to the last hundredth, bags, gear, orders and listings (whole wealth equal); nobody is seeded again', async () => {
    const d = dir();
    const o = await open(d, { folk: 40 });
    const g = o.host.game;
    ticks(o.host, 400);
    const a = g.s.agents[0];
    listItem(g.s.market, g.now, a.id, a.name, makeItem(new RNG(3), 'bow', 1, 9, 1), 500);
    const before = realmOf(o.host);
    expect(before.orders.length).toBeGreaterThan(0);
    expect(before.agents.some((x) => Object.keys(x.bag).length)).toBe(true);
    expect(before.agents.some((x) => Object.keys(x.gear).length)).toBe(true);
    await o.close();

    const people = vi.spyOn(Sim.prototype, 'people');
    const back = await open(d, { folk: 40 });
    expect(realmOf(back.host)).toEqual(before);
    expect(people).not.toHaveBeenCalled();
    expect(back.host.status().folk.all).toBe(before.agents.length);
    expect(back.errors).toEqual([]);
    await back.close();
  });

  it('a stop with work still owed at the counters: it is booked before the save, by the ledger, and all comes back as the stop left it, a player\'s own things too', async () => {
    const d = dir();
    const o = await open(d, { folk: 80 });
    const h = o.host;
    const g = h.game;
    await h.join(WICK, 'Wick');
    atMarket(h, WICK);
    stock(h, WICK);
    const mine = owned(h, WICK);
    // (every fourth adventurer in the realm owes a visit to the Post and an hour's work)
    const f = g.sim.folk!;
    const owing = g.sim.online().filter((a, i) => i % 4 === 0 && f.body(a));
    expect(owing.length).toBeGreaterThan(3);
    for (const a of owing) (['craft', 'trade', 'self'] as const).forEach((kind) => f.owe(a, kind));
    const sum = (r: Record<string, number>) => Object.values(r).reduce((n, v) => n + v, 0);
    const hands = () => {
      const { agents, market: m, guilds, ledger } = g.s;
      const held = agents.reduce((n, a) => n + a.gold, 0) + m.orders.reduce((n, x) => n + (x.side === 'buy' ? x.price * x.qty : 0), 0) + (guilds?.list ?? []).reduce((n, x) => n + x.bank, 0);
      return held + m.taxCollected - sum(ledger.goldIn) + sum(ledger.goldOut);
    };
    const [running, coins] = [wholeOf(h), hands()];
    await o.close();
    const closed = wholeOf(h);
    expect(closed.agents).not.toEqual(running.agents);
    expect(Math.abs(hands() - coins)).toBeLessThan(0.01);

    const back = await open(d, { folk: 80 });
    expect(wholeOf(back.host)).toEqual(closed);
    await back.host.join(WICK);
    expect(owned(back.host, WICK)).toEqual(mine);
    expect(wholeOf(back.host)).toEqual(closed);
    expect([...o.errors, ...back.errors]).toEqual([]);
    await back.close();
  });

  it('killed after a save the realm went on under: the realm and its player are of the one moment that save began', async () => {
    const d = dir();
    const o = await open(d, { folk: 80 });
    const h = o.host;
    await h.join(WICK, 'Wick');
    atMarket(h, WICK);
    stock(h, WICK);
    const [moment, mine] = [wholeOf(h), owned(h, WICK)];
    const saving = h.save('test');
    // (while it is written: they trade, the player too)
    for (const a of h.game.sim.online()) h.game.sim.payOwed(a, 'trade', 1);
    expect(h.op(WICK, 'claimMailbox', [])).toEqual({ err: null });
    expect(h.op(WICK, 'marketSell', ['log_ash', 100_000, 5])).toEqual({ err: null });
    ticks(h, 40);
    await saving;
    expect(wholeOf(h).agents).not.toEqual(moment.agents);
    expect(owned(h, WICK)).not.toEqual(mine);
    // the power is cut: the folder as it is on the disk now
    const cut = dir();
    cpSync(d, cut, { recursive: true });
    await o.close();

    const back = await open(cut, { folk: 80 }, { isAlive: () => false });
    expect(wholeOf(back.host)).toEqual(moment);
    await back.host.join(WICK);
    expect(owned(back.host, WICK)).toEqual(mine);
    await back.close();
  });

  it('an S3.6 realm saved without adventurers is peopled at its next start; its players keep everything', async () => {
    const d = dir();
    const o = await open(d);
    const h = o.host;
    await h.join(WICK, 'Wick');
    await h.join(BRYN, 'Bryn');
    atMarket(h, WICK);
    as(h, WICK, (g) => {
      g.p.gold = 1234.56;
      g.p.inv[0] = { kind: 'mat', id: 'log_ash', qty: 50 };
      g.p.inv[1] = { kind: 'item', item: makeItem(new RNG(5), 'staff', 2, 15, 1) };
      g.p.stash[0] = { kind: 'mat', id: 'hide', qty: 7 };
    });
    // (prices nobody will meet, so that what is theirs on the book stays there)
    expect(h.op(WICK, 'marketSell', ['log_ash', 100_000, 30])).toEqual({ err: null });
    expect(h.op(WICK, 'marketBuy', ['ore_iron', 0.1, 10])).toEqual({ err: null });
    expect(h.op(WICK, 'listGear', [1, 900_000])).toEqual({ err: null });
    const mine = [owned(h, WICK), owned(h, BRYN)];
    const book = copy([h.game.s.market.orders, h.game.s.market.listings]);
    expect([book[0].length, book[1].length]).toEqual([2, 1]);
    await o.close();

    const back = await open(d, { folk: 40 });
    const g = back.host.game;
    expect(g.s.agents.length).toBeGreaterThanOrEqual(40);
    await back.host.join(WICK);
    await back.host.join(BRYN);
    expect([owned(back.host, WICK), owned(back.host, BRYN)]).toEqual(mine);
    expect([g.s.market.orders.filter((x) => x.owner.startsWith('p:')), g.s.market.listings.filter((x) => x.seller.startsWith('p:'))]).toEqual(book);
    expect(back.errors).toEqual([]);
    await back.close();
  });

  it('saved with adventurers and started with folk: 0: they are kept in the save, nobody ticks, nothing is sent; folk: 40 again: they are back', async () => {
    const d = dir();
    const o = await open(d, { folk: 40 });
    const kept = realmOf(o.host);
    const all = lives(o.host.game.s.agents);
    await o.close();

    const off = await open(d, { folk: 0 });
    expect(off.host.game.sim.folk).toBeNull();
    ticks(off.host, 600);
    expect(lives(off.host.game.s.agents)).toBe(all);
    expect(off.host.status().folk).toEqual({ all: kept.agents.length, online: 0, live: 0, errors: 0 });
    await off.host.join(WICK, 'Wick');
    const silent = viewer(off.host, WICK).snap() as unknown as { fk?: unknown; gs: Record<string, unknown> };
    expect(silent.fk).toBeUndefined();
    expect(Object.keys(silent.gs).filter((k) => k === 'folk' || /^m[ohl]\./.test(k))).toEqual([]);
    await off.host.leave(WICK);
    await off.close();

    const people = vi.spyOn(Sim.prototype, 'people');
    const on = await open(d, { folk: 40 });
    expect(realmOf(on.host)).toEqual(kept);
    expect(people).not.toHaveBeenCalled();
    ticks(on.host, 600);
    expect(lives(on.host.game.s.agents)).not.toBe(all);
    expect(on.host.status().folk.online).toBeGreaterThan(0);
    await on.host.join(WICK);
    expect((viewer(on.host, WICK).snap() as unknown as { gs: Record<string, unknown> }).gs.folk).toBeDefined();
    expect(on.errors).toEqual([]);
    await on.close();
  });

  it('peopling that throws: one error line, the realm runs without adventurers, its save is not touched by half a population', async () => {
    const real = Sim.prototype.catchUp;
    let half = { agents: 0, orders: 0 };
    vi.spyOn(Sim.prototype, 'catchUp').mockImplementation(function (this: Sim, seconds: number) {
      real.call(this, seconds); // (the whole of the seeding, then the throw: there is all of it to take back)
      const { s } = (this as unknown as { g: RealmHost['game'] }).g;
      half = { agents: s.agents.length, orders: s.market.orders.length };
      throw new Error('boom');
    });
    const d = dir();
    const o = await open(d, { folk: 40 });
    expect(half.agents).toBeGreaterThanOrEqual(40);
    expect(half.orders).toBeGreaterThan(0);
    expect(o.lines.filter((l) => l.startsWith('error'))).toEqual(['error: realm realm2: its adventurers could not begin: boom']);
    expect(o.host.state).toBe('running');
    expect(o.host.game.sim.folk).toBeNull();
    ticks(o.host, 200);
    await o.host.join(WICK, 'Wick');
    expect(o.host.status().folk).toEqual({ all: 0, online: 0, live: 0, errors: 0 });
    await o.host.leave(WICK);
    await o.host.save('test');
    const { world } = (await o.storage.readDoc<{ world: { agents: unknown[]; market: { orders: unknown[]; listings: unknown[] } } }>(doc('state')))!.doc;
    expect([world.agents, world.market.orders, world.market.listings]).toEqual([[], [], []]);
    await o.close();
  });

  it('peopling that throws on a realm that already ran: every order, listing, contract, guild and the clock are as they were', async () => {
    const d = dir();
    const old = await open(d, {});
    const m = old.host.game.s.market;
    await old.host.join(WICK, 'Wick');
    m.orders.push({ id: 9001, owner: WICK, side: 'sell', mat: 'log_pine', price: 7, qty: 3, created: old.host.game.now } as never);
    await old.host.leave(WICK);
    await old.host.save('test');
    await old.close();
    const read = async (o: Awaited<ReturnType<typeof open>>) => {
      const s = o.host.game.s as unknown as Record<string, unknown>;
      return JSON.stringify(Object.keys(s).filter((k) => k !== 'player').sort().map((k) => [k, s[k]]));
    };
    const plain = await open(d, { loop: false });
    const want = await read(plain);
    expect(plain.host.game.s.market.orders).toHaveLength(1);
    await plain.close();
    const real = Sim.prototype.catchUp;
    vi.spyOn(Sim.prototype, 'catchUp').mockImplementation(function (this: Sim, seconds: number) {
      real.call(this, seconds);
      throw new Error('boom');
    });
    const o = await open(d, { folk: 40, loop: false });
    expect(o.host.game.sim.folk).toBeNull();
    expect(await read(o)).toBe(want);
    await o.close();
  });

  it('an adventurer\'s error never counts as a failed tick, never strikes a player, and is reported once', async () => {
    const o = await open(dir(), { folk: 40 });
    await o.host.join(WICK, 'Wick');
    const hit: AgentState[] = [];
    vi.spyOn(Sim.prototype as unknown as { coarseStep(a: AgentState): void }, 'coarseStep').mockImplementation((a) => {
      hit.push(a);
      throw new Error('boom');
    });
    expect(() => ticks(o.host, 1200)).not.toThrow();
    expect(hit.length).toBeGreaterThan(1);
    expect(hit.map((a) => a.online)).not.toContain(true);
    expect(o.errors.map((e) => (e as Error).message)).toEqual(['boom']);
    expect(o.lines.filter((l) => l.includes('boom'))).toEqual(['error: realm adventurer: boom']);
    expect(o.host.status().folk.errors).toBe(1);
    const seat = (o.host as unknown as { seats: Seats }).seats.in.get(WICK)!;
    expect(Object.values(seat.strikes).filter(Boolean)).toEqual([]);
    expect(o.host.seated(WICK)).toBe(true);
    await o.close();
  });

  it('a player joins, trades with an adventurer\'s order and leaves: gold and goods of realm and player add up but for the tax', async () => {
    const d = dir();
    const o = await open(d, { folk: 40 });
    const h = o.host;
    const g = h.game;
    await h.join(WICK, 'Wick');
    atMarket(h, WICK);
    /** The adventurers' orders of one side, the best first. */
    const theirs = (side: 'buy' | 'sell') =>
      g.s.market.orders
        .filter((x) => x.side === side && g.sim.byId(x.owner))
        .sort((a, b) => (side === 'sell' ? a.price - b.price : b.price - a.price));
    expect([theirs('sell').length > 0, theirs('buy').length > 0]).toEqual([true, true]);
    const ask = copy(theirs('sell')[0]);
    const bid = copy(theirs('buy').find((x) => x.mat !== ask.mat)!);
    as(h, WICK, (x) => {
      x.p.gold = 100_000;
      x.p.inv[0] = { kind: 'mat', id: bid.mat, qty: 1 };
      x.p.goalsDone = GOALS.map((goal) => goal.id); // (no reward of a first trade: the only coin that moves is the trade's)
    });
    /** All the coin and all the goods: the adventurers', the player's, the book's and the mail's. */
    const total = (host: RealmHost) =>
      as(host, WICK, (x) => {
        let gold = x.p.gold;
        const mats: Record<string, number> = {};
        const add = (id: string, q: number) => void (mats[id] = (mats[id] ?? 0) + q);
        for (const a of x.s.agents) {
          gold += a.gold;
          for (const [id, q] of Object.entries(a.bag)) add(id, q);
        }
        for (const e of [...x.p.inv, ...x.p.stash]) if (e?.kind === 'mat') add(e.id, e.qty);
        for (const order of x.s.market.orders) order.side === 'buy' ? (gold += order.price * order.qty) : add(order.mat, order.qty);
        for (const box of [x.actor.mine.mailbox, ...Object.values(x.s.market.away ?? {})]) {
          if (!box) continue;
          gold += box.gold;
          for (const [id, q] of Object.entries(box.mats)) add(id, q);
        }
        return { gold: cents(gold), mats: Object.entries(mats).filter(([, q]) => q).sort() };
      });
    const before = total(h);
    const taxed = g.s.market.taxCollected;
    const purse = g.sim.byId(ask.owner)!.gold;

    expect(h.op(WICK, 'marketBuy', [ask.mat, ask.price, 1])).toEqual({ err: null });
    expect(g.sim.byId(ask.owner)!.gold).toBeCloseTo(purse + ask.price * (1 - MARKET_TAX), 6);
    expect(h.op(WICK, 'marketSell', [bid.mat, bid.price, 1])).toEqual({ err: null });
    const tax = g.s.market.taxCollected - taxed;
    expect(tax).toBeCloseTo((ask.price + bid.price) * MARKET_TAX, 6);
    const after = total(h);
    expect(after.mats).toEqual(before.mats);
    expect(before.gold - after.gold).toBeCloseTo(tax, 1);

    await h.leave(WICK);
    await o.close();
    const back = await open(d, { folk: 40 });
    await back.host.join(WICK);
    expect(total(back.host)).toEqual(after);
    expect([...o.errors, ...back.errors]).toEqual([]);
    await back.close();
  });

  it('config: folk is 800 by default, HM_FOLK=0 turns it off, anything not a whole number from 0 to 1000 is refused at start', async () => {
    const home = dir();
    const load = (env: Record<string, string> = {}) => loadConfig({ env, argv: [], home, appRoot: join(home, 'app'), cwd: home });
    expect(load().config.folk).toBe(800);
    expect(load({ HM_FOLK: '0' }).config.folk).toBe(0);
    expect(load({ HM_FOLK: '1000' }).config.folk).toBe(1000);
    for (const bad of ['1001', '-1', '2.5', 'many']) expect(() => load({ HM_FOLK: bad }), bad).toThrow(/folk/i);
    // (and the server hands it to the realm it begins)
    const config = { ...defaultConfig(home, join(home, 'app')), port: 0, buildDir: join(home, 'none'), dataDir: join(home, 'data'), realm: true, folk: 12 };
    const app = await startServer(config, { log: () => {}, deps: { realm: { warm: 'none', loop: false } } });
    await app.realmReady;
    const { all } = app.realm!.status().folk; // (12, and a quarter more at most)
    expect(all).toBeGreaterThanOrEqual(12);
    expect(all).toBeLessThanOrEqual(15);
    await app.close();
  });
});
