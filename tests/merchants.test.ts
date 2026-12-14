import { describe, expect, it } from 'vitest';
import { Game, type ChatMsg } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { bestAsk, placeOrder } from '../src/game/market';
import {
  CORNER_BUDGET_CAP,
  CORNER_HOLD_TIME,
  CORNER_SELL_TIME,
  CORNER_BUY_TIME,
  DRIFT_COOLDOWN,
  DRIFT_MIN_TRACK,
  callingHistory,
  cornerable,
  ensureCorners,
  ensureSpec,
  merchantStories,
} from '../src/game/merchants';
import { agentProfile } from '../src/game/profile';
import { xpForLevel } from '../src/data/skills';
import { printIssue } from '../src/game/chronicle';

const SEED = 4242;
const game = () => new Game(newGame('Tester', SEED), SEED);

function goldTotal(g: Game) {
  const m = g.s.market;
  const escrow = m.orders.filter((o) => o.side === 'buy').reduce((s, o) => s + o.price * o.qty, 0);
  return g.p.gold + g.s.agents.reduce((s, a) => s + a.gold, 0) + escrow + m.taxCollected;
}

function setup() {
  const g = game();
  const m = g.s.market;
  m.orders = [];
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = g.now + 1e6;
  }
  const merch = g.s.agents.find((a) => a.personality === 'merchant') ?? g.s.agents[0];
  merch.personality = 'merchant';
  merch.online = true;
  merch.gold = 20000;
  merch.bag = {};
  const [s1, s2] = g.s.agents.filter((a) => a !== merch).slice(0, 2);
  for (const x of [s1, s2]) {
    x.online = true;
    x.gold = 500;
  }
  return { g, m, merch, s1, s2 };
}

/** Put a resting ask on the book for an agent (escrow = goods). */
function ask(g: Game, owner: string, mat: string, price: number, qty: number) {
  placeOrder(g.s.market, g.settlement, g.now, owner, 'sell', mat, price, qty);
}

describe('specialization drift', () => {
  it('a gatherer who lives off reselling becomes a trader, after enough time, once per cooldown', () => {
    const g = game();
    const a = g.s.agents.find((x) => x.personality === 'gatherer')!;
    for (const k of ['logging', 'fishing', 'herbalism', 'trapping', 'cultivation'] as const) a.xp[k] = 0;
    a.xp.mining = xpForLevel(30);
    const sp = ensureSpec(a, g.now);
    sp.t = 2000;
    sp.g = 300;
    // too early: not enough history yet
    expect(g.sim.merchants.checkDrift(a)).toBe(false);
    expect(a.personality).toBe('gatherer');
    g.s.time += DRIFT_MIN_TRACK + 1;
    sp.d = g.now;
    expect(g.sim.merchants.onLogin(a)).toBe(true);
    expect(a.personality).toBe('merchant');
    expect(a.spec!.was).toBe('gatherer');
    expect(callingHistory(a)).toBe('Once a miner, now a trader');
    expect(agentProfile(g, a).calling).toBe('Once a miner, now a trader');
    expect(a.deeds!.some((d) => d.text === 'Once a miner, became a trader.')).toBe(true);
    // cooldown: no flip-flopping right away
    sp.f = 1e5;
    expect(g.sim.merchants.checkDrift(a)).toBe(false);
    g.s.time += DRIFT_COOLDOWN + 1;
    expect(g.sim.merchants.checkDrift(a)).toBe(true);
    expect(a.personality).toBe('grinder');
  });

  it('no drift when income matches the calling, is mixed, or is too small', () => {
    const g = game();
    const a = g.s.agents.find((x) => x.personality === 'gatherer')!;
    const sp = ensureSpec(a, g.now - DRIFT_MIN_TRACK - 1);
    sp.since = g.now - DRIFT_MIN_TRACK - 1;
    Object.assign(sp, { f: 0, g: 5000, c: 0, t: 0 });
    expect(g.sim.merchants.checkDrift(a)).toBe(false);
    Object.assign(sp, { f: 1000, g: 0, c: 900, t: 1000 });
    expect(g.sim.merchants.checkDrift(a)).toBe(false);
    Object.assign(sp, { f: 0, g: 0, c: 0, t: 200 });
    expect(g.sim.merchants.checkDrift(a)).toBe(false);
    expect(a.personality).toBe('gatherer');
  });

  it('income is attributed from real trades: resale counts as trading, own goods by origin', () => {
    const { g, merch, s1 } = setup();
    ensureSpec(s1, g.now);
    ensureSpec(merch, g.now);
    // s1 sells gathered ore to merch
    s1.bag.ore_copper = 10;
    s1.bag.ore_copper -= 10;
    ask(g, s1.id, 'ore_copper', 5, 10);
    merch.gold -= 50;
    placeOrder(g.s.market, g.settlement, g.now, merch.id, 'buy', 'ore_copper', 5, 10);
    expect(s1.spec!.g).toBeCloseTo(50);
    expect(merch.spec!.held!.ore_copper).toBe(10);
    // merch resells to s1
    merch.bag.ore_copper -= 10;
    ask(g, merch.id, 'ore_copper', 8, 10);
    s1.gold -= 80;
    placeOrder(g.s.market, g.settlement, g.now, s1.id, 'buy', 'ore_copper', 8, 10);
    expect(merch.spec!.t).toBeCloseTo(80);
    expect(merch.spec!.held?.ore_copper).toBeUndefined();
  });
});

describe('market corners', () => {
  it('only T1-T3 raw/refined materials can be cornered', () => {
    expect(cornerable('ore_copper')).toBe(true);
    expect(cornerable('bar_cobalt')).toBe(true);
    expect(cornerable('ore_star')).toBe(false);
    expect(cornerable('rift_ember')).toBe(false);
  });

  it('lifecycle: buy up cheap asks, hold, relist at a markup, sell out for a profit', () => {
    const { g, m, merch, s1, s2 } = setup();
    const chat: ChatMsg[] = [];
    g.on('chat', (c: ChatMsg) => chat.push(c));
    s1.bag = {};
    ask(g, s1.id, 'ore_iron', 13, 30);
    ask(g, s1.id, 'ore_iron', 14, 20);
    ask(g, s2.id, 'ore_iron', 40, 5); // too pricey: left alone
    const before = goldTotal(g);
    const c = ensureCorners(g.s);
    c.nextAt = 0;
    g.sim.merchants.tick();
    const k = c.active!;
    expect(k).toBeTruthy();
    expect(k.by).toBe(merch.id);
    expect(k.budget).toBeLessThanOrEqual(CORNER_BUDGET_CAP);
    // the starting tick only plans; the next tick buys
    k.base = 13;
    g.sim.merchants.tick();
    expect(k.mat).toBe('ore_iron');
    expect(k.bought).toBe(50);
    expect(k.stock).toBe(50);
    expect(merch.bag.ore_iron ?? 0).toBe(0); // the stock is held off the bag
    expect(bestAsk(m, 'ore_iron')!.price).toBe(40);
    expect(chat.some((x) => x.text.includes('Iron Ore'))).toBe(true); // gossip from a bystander
    expect(goldTotal(g)).toBeCloseTo(before, 3);
    // hold
    g.s.time += CORNER_BUY_TIME + 1;
    g.sim.merchants.tick();
    expect(k.phase).toBe('hold');
    g.s.time += CORNER_HOLD_TIME + 1;
    g.sim.merchants.tick();
    expect(k.phase).toBe('sell');
    expect(k.listPrice).toBeGreaterThan(13 * 1.4);
    expect(k.listed).toBeGreaterThan(0);
    // a desperate buyer takes all the stock over a few relists
    for (let i = 0; i < 10 && c.active; i++) {
      const p = k.listPrice;
      const q = k.listed;
      s2.gold += p * q;
      s2.gold -= p * q;
      placeOrder(m, g.settlement, g.now, s2.id, 'buy', 'ore_iron', p, q);
      g.s.time += 61;
      g.sim.merchants.tick();
    }
    expect(c.active).toBeUndefined();
    const log = c.log[c.log.length - 1];
    expect(log.ok).toBe(true);
    expect(log.why).toBe('sold');
    expect(log.profit).toBeGreaterThan(0);
    expect(merch.deeds!.some((d) => d.text.startsWith('Cornered the Iron Ore market'))).toBe(true);
    expect(c.nextAt).toBeGreaterThan(g.now + 3600);
    // the Chronicle prints it
    const st = merchantStories(g.s, 0);
    expect(st.stories.some((x) => x.includes('Iron Ore'))).toBe(true);
    expect(st.lead!.kind).toBe('corner');
  });

  it('fails when cheap supply floods the post: the stock is dumped at a loss, announced', () => {
    const { g, m, merch, s1, s2 } = setup();
    const chat: ChatMsg[] = [];
    g.on('chat', (c: ChatMsg) => chat.push(c));
    ask(g, s1.id, 'log_oak', 11, 40);
    const c = ensureCorners(g.s);
    const k = g.sim.merchants.start(c, merch, 'log_oak');
    k.base = 11;
    g.sim.merchants.tick();
    expect(k.stock).toBe(40);
    g.s.time += CORNER_BUY_TIME + 1;
    g.sim.merchants.tick();
    expect(k.phase).toBe('hold');
    // the player and another gatherer flood the market
    ask(g, 'player', 'log_oak', 6, 30);
    ask(g, s2.id, 'log_oak', 7, 30);
    g.s.time += 10;
    g.sim.merchants.tick();
    expect(c.active).toBeUndefined();
    const log = c.log[c.log.length - 1];
    expect(log.ok).toBe(false);
    expect(log.why).toBe('flood');
    expect(log.profit).toBeLessThan(0);
    // dumped onto the book, not vanished
    expect(m.orders.some((o) => o.owner === merch.id && o.mat === 'log_oak' && o.qty === 40)).toBe(true);
    expect(chat.some((x) => x.kind === 'event' && x.text.includes('collapsed'))).toBe(true);
    expect(merchantStories(g.s, 0).lead!.kind).toBe('cornerFail');
    expect(merch.deeds!.some((d) => d.text.startsWith('Tried to corner Oak Log'))).toBe(true);
  });

  it('nobody pays the markup: the selling window runs out and the stock is dumped', () => {
    const { g, merch, s1 } = setup();
    ask(g, s1.id, 'fish_trout', 9, 30);
    const c = ensureCorners(g.s);
    const k = g.sim.merchants.start(c, merch, 'fish_trout');
    k.base = 9;
    g.sim.merchants.tick();
    g.s.time += CORNER_BUY_TIME + 1;
    g.sim.merchants.tick();
    g.s.time += CORNER_HOLD_TIME + 1;
    g.sim.merchants.tick();
    expect(k.phase).toBe('sell');
    g.s.time += CORNER_SELL_TIME + 1;
    g.sim.merchants.tick();
    expect(c.active).toBeUndefined();
    expect(c.log[c.log.length - 1].ok).toBe(false);
    expect(c.log[c.log.length - 1].why).toBe('stale');
  });

  it('bounded: one corner at a time, needs a rich merchant and real cheap supply; tiny corners are dropped', () => {
    const { g, merch, s1 } = setup();
    const c = ensureCorners(g.s);
    // no supply: no corner
    c.nextAt = 0;
    g.sim.merchants.tick();
    expect(c.active).toBeUndefined();
    expect(c.nextAt).toBeGreaterThan(g.now);
    // poor merchant: no corner
    ask(g, s1.id, 'ore_copper', 5, 40);
    merch.gold = 100;
    c.nextAt = 0;
    g.sim.merchants.tick();
    expect(c.active).toBeUndefined();
    // T4 supply is ignored
    merch.gold = 1e6;
    g.s.market.orders = [];
    ask(g, s1.id, 'ore_star', 60, 40);
    c.nextAt = 0;
    g.sim.merchants.tick();
    expect(c.active).toBeUndefined();
    // budget is capped even for the absurdly rich
    ask(g, s1.id, 'ore_copper', 5, 6);
    const k = g.sim.merchants.start(c, merch, 'ore_copper');
    expect(k.budget).toBe(CORNER_BUDGET_CAP);
    k.base = 5;
    g.sim.merchants.tick();
    expect(k.stock).toBe(6);
    // too little to matter: released quietly back to the bag, no story
    g.s.time += CORNER_BUY_TIME + 1;
    g.sim.merchants.tick();
    expect(c.active).toBeUndefined();
    expect(c.log.length).toBe(0);
    expect(merch.bag.ore_copper).toBe(6);
  });

  it('survives a save round trip, sanitizes junk, and catchUp stays finite with corners running', () => {
    const { g, merch, s1 } = setup();
    ask(g, s1.id, 'ore_iron', 13, 40);
    const c = ensureCorners(g.s);
    const k = g.sim.merchants.start(c, merch, 'ore_iron');
    k.base = 13;
    g.sim.merchants.tick();
    ensureSpec(merch, g.now).t = 123;
    const s2 = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(s2.corners!.active!.stock).toBe(40);
    expect(s2.agents.find((a) => a.id === merch.id)!.spec!.t).toBe(123);
    // junk is cleaned instead of spreading NaN
    const bad = JSON.parse(JSON.stringify(g.s));
    bad.corners.active.stock = 'x';
    bad.agents[0].spec = { f: NaN, g: 1, c: null, t: 2, since: 0, d: 0, held: { nope: 3, ore_copper: NaN } };
    const s3 = migrate(bad);
    expect(s3.corners!.active).toBeUndefined();
    expect(s3.agents[0].spec!.f).toBe(0);
    expect(s3.agents[0].spec!.held).toEqual({});
    // an old save without any of it loads fine
    const old = JSON.parse(JSON.stringify(newGame('Old', 7)));
    delete old.corners;
    const s4 = migrate(old);
    expect(s4.corners).toBeUndefined();
    const g2 = new Game(s2, SEED);
    for (const a of g2.s.agents) if (a.personality === 'merchant') a.gold = Math.max(a.gold, 6000);
    g2.sim.catchUp(3 * 86400, { step: 300 });
    const c2 = ensureCorners(g2.s);
    for (const a of g2.s.agents) {
      expect(Number.isFinite(a.gold)).toBe(true);
      for (const v of [a.spec?.f, a.spec?.g, a.spec?.c, a.spec?.t]) if (v !== undefined) expect(Number.isFinite(v)).toBe(true);
    }
    expect(c2.log.length).toBeGreaterThan(0);
    expect(c2.log.length).toBeLessThanOrEqual(6);
    for (const l of c2.log) expect(Number.isFinite(l.profit)).toBe(true);
    if (c2.active) expect(Number.isFinite(c2.active.stock) && c2.active.stock >= 0).toBe(true);
    // a chronicle issue prints without junk
    const iss = printIssue(g2, true);
    for (const t of [iss.headline, ...iss.stories]) expect(t).not.toMatch(/NaN|undefined|\{/);
  });
});
