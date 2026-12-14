import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { bindIds, newId, nextIdSeq } from '../src/core/util';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { migrate, newGame } from '../src/game/save';
import { MAT } from '../src/data/items';
import { REP_TIERS } from '../src/game/contracts';
import { bestAsk, bestBid, cancelOrder, expireOrders, newMarket, placeOrder, type Settlement } from '../src/game/market';
import { MAT_ROLL_GAP, ROLE_TUNE } from '../src/game/parties';
import { makeItem } from '../src/game/loot';
import { DAY_CYCLE_MS, DAY_KEYS, dayPhase, daylight, lerpHex } from '../src/render/daylight';
import { INV_SIZE, type AgentState } from '../src/game/state';
import {
  AGENT_SPONSOR_GOLD,
  AGENT_SPONSOR_SINK,
  SPONSOR_COOLDOWN,
  SPONSOR_FEE,
  SPONSOR_TIER,
  agentSponsor,
  currentGathering,
  maybeAgentSponsor,
  sponsorBlock,
  sponsorName,
  sponsorWait,
  tickGatherings,
} from '../src/game/gatherings';

const SEED = 1616;
const TRUSTED = REP_TIERS[SPONSOR_TIER].at;

beforeEach(() => {
  const rr = new RNG(16);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
const roundTrip = (g: Game, seed = SEED) => new Game(migrate(JSON.parse(JSON.stringify(g.s))), seed);
const drift = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function badNumbers(v: unknown, path = 's', out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, out, seen);
  }
  return out;
}
/** Every item uid anywhere in the state. */
function uids(v: unknown, out: string[] = [], seen = new Set<unknown>()): string[] {
  if (!v || typeof v !== 'object' || seen.has(v)) return out;
  seen.add(v);
  const o = v as Record<string, unknown>;
  if (typeof o.uid === 'string') out.push(o.uid);
  for (const k in o) uids(o[k], out, seen);
  return out;
}
function crossedBetweenOwners(orders: { mat: string; side: string; price: number; owner: string }[]): string[] {
  const bad: string[] = [];
  for (const mat of new Set(orders.map((o) => o.mat))) {
    const bids = orders.filter((o) => o.mat === mat && o.side === 'buy');
    const asks = orders.filter((o) => o.mat === mat && o.side === 'sell');
    for (const b of bids) for (const a of asks) if (b.price >= a.price && b.owner !== a.owner) bad.push(`${mat} ${b.owner}@${b.price} >= ${a.owner}@${a.price}`);
  }
  return bad;
}
function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  expect(g.p.gold).toBeGreaterThanOrEqual(-1e-6);
  expect(g.p.hp).toBeGreaterThan(0);
  expect(g.p.inv.length).toBe(INV_SIZE);
  for (const e of g.p.inv) if (e?.kind === 'mat') expect(e.qty, e.id).toBeGreaterThan(0);
  for (const a of g.s.agents) {
    expect(a.gold, a.name).toBeGreaterThanOrEqual(-1e-6);
    for (const [k, v] of Object.entries(a.bag)) {
      expect(MAT[k], k).toBeTruthy();
      expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
      expect(Number.isInteger(v), `${a.name} ${k}=${v}`).toBe(true);
    }
  }
  const m = g.s.market;
  for (const o of m.orders) {
    expect(o.qty, `order ${o.id}`).toBeGreaterThan(0);
    expect(o.price, `order ${o.id}`).toBeGreaterThan(0);
    expect(MAT[o.mat]).toBeTruthy();
  }
  expect(new Set(m.orders.map((o) => o.id)).size).toBe(m.orders.length);
  expect(crossedBetweenOwners(m.orders)).toEqual([]);
  const ids = uids(g.s);
  expect(new Set(ids).size, 'item uids are unique').toBe(ids.length);
}
function clearGathering(g: Game) {
  g.s.contracts.gathering = undefined;
  g.s.contracts.gatherNextAt = g.s.time + 99999;
}
function patrons(g: Game, n: number, patron = 'wynna'): AgentState[] {
  const out = g.s.agents.slice(0, n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = g.now + 9e6;
    a.quitAt = g.now + 9e6;
    a.gold = AGENT_SPONSOR_GOLD + 1000;
    a.patronRep = { ...(a.patronRep ?? {}), [patron]: TRUSTED + 20 };
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
describe('QA16: contracts 7.0 (adventurer sponsors)', () => {
  it('the shared cooldown survives a reload: neither the player nor anyone else sponsors again early', () => {
    const g = fresh();
    tickGatherings(g, 5, false);
    clearGathering(g);
    const [a] = patrons(g, 3);
    agentSponsor(g, a, 'wynna', false);
    const at = g.s.contracts.agentSponsorAt!;
    const h = roundTrip(g);
    expect(h.s.contracts.agentSponsorAt).toBe(at);
    expect(currentGathering(h.s)!.sponsor).toBe(a.id);
    clearGathering(h);
    h.s.contracts.rep = { pell: TRUSTED };
    h.p.gold = 5000;
    expect(sponsorBlock(h, 'pell')).not.toBe('');
    expect(maybeAgentSponsor(h, 1e9, true)).toBeNull();
    h.s.time = at + SPONSOR_COOLDOWN;
    expect(sponsorWait(h.s)).toBe(0);
    expect(sponsorBlock(h, 'pell')).toBe('');
  });

  it('a sponsor who leaves the realm before the end is still named, earns nothing, and nothing breaks', () => {
    const g = fresh();
    tickGatherings(g, 5, false);
    clearGathering(g);
    const [a, b] = patrons(g, 2);
    agentSponsor(g, a, 'wynna', false);
    const G = currentGathering(g.s)!;
    const d0 = drift(g);
    (g.sim as any).removeAgent(a);
    expect(g.sim.byId(a.id)).toBeFalsy();
    expect(sponsorName(g, G)).toBe(a.name);
    // a reload keeps the name too
    const h = roundTrip(g);
    const H = currentGathering(h.s)!;
    expect(sponsorName(h, H)).toBe(a.name);
    h.s.time = H.ends;
    tickGatherings(h, 5, false);
    expect(H.done).toBe(true);
    expect(h.s.contracts.gatherLog![0].sponsor).toBe(a.name);
    expect(h.chat.some((m) => m.text.includes(`Raise a cup to ${a.name}`))).toBe(true);
    expect(h.sim.byId(b.id)).toBeTruthy();
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1e-6);
  });

  it('damaged sponsor fields are repaired on load: a timestamp in the future does not block sponsoring forever', () => {
    const g = fresh();
    g.s.time = 50_000;
    const raw = JSON.parse(JSON.stringify(g.s));
    raw.contracts.sponsorAt = 1e12;
    raw.contracts.agentSponsorAt = 'soon';
    raw.contracts.agentSponsored = -3;
    const h = new Game(migrate(raw), SEED);
    expect(h.s.contracts.agentSponsorAt).toBeUndefined();
    expect(h.s.contracts.agentSponsored).toBe(0);
    expect(h.s.contracts.sponsorAt!).toBeLessThanOrEqual(h.s.time);
    expect(sponsorWait(h.s)).toBeLessThanOrEqual(SPONSOR_COOLDOWN);
    expect(badNumbers(h.s)).toEqual([]);
  });

  it('over a day and a half of catch-up in chunks, sponsorships are spaced by the cooldown and paid through the ledger', () => {
    const g = fresh();
    patrons(g, 8);
    const times: number[] = [];
    let last = g.s.contracts.agentSponsored ?? 0;
    for (let i = 0; i < 18; i++) {
      g.sim.catchUp(3 * 3600, { step: 600 });
      const n = g.s.contracts.agentSponsored ?? 0;
      if (n > last) times.push(g.s.contracts.agentSponsorAt!);
      expect(n - last).toBeLessThanOrEqual(1); // 3h < 4h cooldown: at most one per chunk
      last = n;
      // keep the sponsors able (a test top-up: the ledger drift is not checked here)
      for (const a of g.s.agents.slice(0, 8)) a.gold = Math.max(a.gold, AGENT_SPONSOR_GOLD + 100);
    }
    expect(times.length).toBeGreaterThan(0);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(SPONSOR_COOLDOWN);
    expect(g.s.ledger.goldOut[AGENT_SPONSOR_SINK] ?? 0).toBe(last * SPONSOR_FEE);
    expect(badNumbers(g.s)).toEqual([]);
  }, 60000);
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA16: the order book', () => {
  it('a fuzzed book of many owners never stays crossed between owners and conserves gold and goods', () => {
    const r = new RNG(1616);
    const m = newMarket();
    const owners = ['player', 'a1', 'a2', 'a3', 'a4'];
    const gold: Record<string, number> = {};
    const goods: Record<string, number> = {};
    const s: Settlement = {
      credit: (o, x) => (gold[o] = (gold[o] ?? 0) + x),
      giveMat: (o, _mat, q) => (goods[o] = (goods[o] ?? 0) + q),
      giveItem: () => {},
    };
    let paidIn = 0;
    let goodsIn = 0;
    const mats = ['ore_copper', 'wood_pine', 'frost_shard'].filter((x) => MAT[x]);
    expect(mats.length).toBeGreaterThan(1);
    for (let i = 0; i < 4000; i++) {
      const o = r.pick(owners);
      const mat = r.pick(mats);
      const side = r.chance(0.5) ? 'buy' : 'sell';
      const price = Math.round(r.range(5, 15) * 37) / 37; // awkward prices: rounding paths
      const qty = r.int(1, 6);
      if (side === 'buy') {
        gold[o] = (gold[o] ?? 0) - price * qty;
        paidIn += price * qty;
      } else {
        goods[o] = (goods[o] ?? 0) - qty;
        goodsIn += qty;
      }
      placeOrder(m, s, i, o, side, mat, price, qty, r.chance(0.85));
      expect(crossedBetweenOwners(m.orders)).toEqual([]);
      if (r.chance(0.05) && m.orders.length) cancelOrder(m, s, r.pick(m.orders).id);
      if (i % 500 === 499) expireOrders(m, s, i + 99999);
      for (const mat2 of mats) for (const ow of owners) {
        const b = bestBid(m, mat2, ow);
        const a = bestAsk(m, mat2, ow);
        if (b) expect(b.owner).not.toBe(ow);
        if (a) expect(a.owner).not.toBe(ow);
      }
    }
    for (const o of m.orders) {
      expect(o.qty).toBeGreaterThan(0);
      expect(Number.isInteger(o.qty)).toBe(true);
      expect(Math.round(o.price * 10)).toBeCloseTo(o.price * 10, 6);
    }
    expect(new Set(m.orders.map((o) => o.id)).size).toBe(m.orders.length);
    // conservation: escrowed gold = returned + tax + what still rests on the book; same for goods
    const goldBack = Object.values(gold).reduce((t, x) => t + x, 0) + paidIn;
    const restingGold = m.orders.filter((o) => o.side === 'buy').reduce((t, o) => t + o.price * o.qty, 0);
    expect(goldBack + m.taxCollected + restingGold).toBeCloseTo(paidIn, 4);
    const goodsBack = Object.values(goods).reduce((t, x) => t + x, 0) + goodsIn;
    const restingGoods = m.orders.filter((o) => o.side === 'sell').reduce((t, o) => t + o.qty, 0);
    expect(goodsBack + restingGoods).toBe(goodsIn);
  });

  it('one owner crossing themselves does not shield their order from others, at equal prices too', () => {
    const m = newMarket();
    const got: Record<string, number> = {};
    const s: Settlement = { credit: () => {}, giveMat: (o, _m, q) => (got[o] = (got[o] ?? 0) + q), giveItem: () => {} };
    placeOrder(m, s, 0, 'a1', 'buy', 'ore_copper', 10, 2);
    placeOrder(m, s, 1, 'a1', 'sell', 'ore_copper', 10, 2); // skips own bid, rests
    expect(m.orders.length).toBe(2);
    expect(placeOrder(m, s, 2, 'a2', 'sell', 'ore_copper', 10, 1)).toBe(1); // fills against a1's bid
    expect(got.a1).toBe(1);
    expect(placeOrder(m, s, 3, 'a3', 'buy', 'ore_copper', 10, 3)).toBe(2); // takes a1's ask, rests 1
    expect(crossedBetweenOwners(m.orders)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA16: parties 3.0', () => {
  function party(n: number) {
    const g = fresh(3301);
    const out: AgentState[] = [];
    for (const a of g.s.agents) {
      if (out.length >= n) break;
      if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
      a.online = true;
      a.toggleAt = g.now + 99999;
      a.x = g.p.x + out.length * 0.5;
      a.y = g.p.y + 2;
      a.task = { kind: 'fight', until: g.now + 9999 };
      out.push(a);
    }
    const p = g.sim.parties.form(out)!;
    return { g, p, P: g.sim.parties, group: out };
  }

  it('a rare stack won by the player with full bags goes to the mailbox: nothing lost', () => {
    const { g, p, P, group } = party(2);
    P.sendInvite(p);
    expect(P.acceptInvite()).toBe(true);
    // bags full of other things
    for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] = { kind: 'mat', id: 'food_minnow', qty: 999 } as any;
    let won = 0;
    for (let i = 0; i < 40 && !won; i++) {
      p.matRollAt = -999;
      const w = P.matRoll(group[0], 'frost_shard', 2);
      if (w === 'player') {
        g.giveMat('player', 'frost_shard', 2);
        won++;
      }
    }
    expect(won).toBe(1);
    expect(g.s.market.mailbox.mats.frost_shard).toBe(2);
  });

  it('the mender never overheals, skips the dead and the offline; a fallen warden hands the role on', () => {
    const { g, p, P } = party(3);
    const mender = [...p.roles].find(([, r]) => r === 'mender')![0];
    const others = p.members.filter((id) => id !== mender).map((id) => g.sim.byId(id)!);
    const [x, y] = others;
    const mx = g.sim.stats(x).maxHp;
    // the most hurt is dead: skipped; the other one, nearly full, is healed only up to max
    y.hp = 0;
    x.hp = mx * 0.84;
    p.mendAt = 0;
    p.tauntAt = 1e9;
    (P as any).roleEffects(p);
    expect(y.hp).toBe(0);
    expect(x.hp).toBeLessThanOrEqual(mx);
    expect(x.hp).toBeGreaterThan(mx * 0.84);
    // offline: skipped
    x.hp = mx * 0.3;
    x.online = false;
    p.mendAt = 0;
    (P as any).roleEffects(p);
    expect(x.hp).toBe(mx * 0.3);
    x.online = true;
    // the warden falls: someone else holds the line
    const warden = [...p.roles].find(([, r]) => r === 'warden')![0];
    P.onDeath(g.sim.byId(warden)!, 'Grey Wolf');
    if (P.partyOf(mender)) {
      const left = [...p.roles.values()];
      expect(left.filter((r) => r === 'warden').length).toBe(1);
      expect(p.roles.has(warden)).toBe(false);
    }
    expect(P.roleOf(warden)).toBeNull();
    expect(P.takenMul(warden)).toBe(1);
  });

  it('striker damage applies to the player only above ground, and every multiplier is modest', () => {
    const { g, p, P } = party(2);
    P.sendInvite(p);
    P.acceptInvite();
    for (const id of p.members) {
      expect(P.dmgMul(id)).toBeGreaterThanOrEqual(1);
      expect(P.dmgMul(id)).toBeLessThanOrEqual(ROLE_TUNE.strikerDmg);
      expect(P.takenMul(id)).toBeGreaterThanOrEqual(ROLE_TUNE.wardenTaken);
      expect(P.takenMul(id)).toBeLessThanOrEqual(1);
    }
    (g as any).delve = {};
    expect(P.dmgMul('player')).toBe(1);
    expect(P.takenMul('player')).toBe(1);
    (g as any).delve = null;
    expect(P.dmgMul('nobody')).toBe(1);
    expect(MAT_ROLL_GAP).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA16: daylight', () => {
  const HEX = /^#[0-9a-f]{6}$/;
  it('every phase gives finite, bounded light and valid colours; any clock value maps into [0, 1)', () => {
    for (let t = -1; t <= 2; t += 0.0037) {
      const d = daylight(t);
      for (const k of ['sun', 'sunX', 'sunY', 'hemi', 'night'] as const) expect(Number.isFinite(d[k]), `${k}@${t}`).toBe(true);
      for (const k of ['sunColor', 'sky', 'ground', 'fog'] as const) expect(d[k]).toMatch(HEX);
      expect(d.night).toBeGreaterThanOrEqual(0);
      expect(d.night).toBeLessThanOrEqual(1);
      expect(d.sun).toBeGreaterThan(0.5);
      expect(d.sunY).toBeGreaterThan(0); // the sun never sets below the ground plane
    }
    for (const ms of [0, 1, DAY_CYCLE_MS - 1, DAY_CYCLE_MS, -1, -DAY_CYCLE_MS * 3 - 5, 1_765_000_000_000, Number.MAX_SAFE_INTEGER]) {
      const p = dayPhase(ms);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(1);
    }
    expect(daylight(1.25)).toEqual(daylight(0.25));
    expect(daylight(-0.75)).toEqual(daylight(0.25));
  });

  it('keyframes are hit exactly, are sorted, and colours interpolate channel by channel', () => {
    for (let i = 1; i < DAY_KEYS.length; i++) expect(DAY_KEYS[i][0]).toBeGreaterThan(DAY_KEYS[i - 1][0]);
    for (const [t, k] of DAY_KEYS) {
      const d = daylight(t);
      expect(d.sun).toBeCloseTo(k.sun, 9);
      expect(d.sky).toBe(k.sky);
      expect(d.night).toBeCloseTo(k.night, 9);
    }
    expect(lerpHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(lerpHex('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(lerpHex('#000000', '#ff0080', 0.5)).toBe('#800040');
    expect(lerpHex('#0000ff', '#00ff00', 0.5)).toBe('#008080');
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA16: seeded item ids', () => {
  it('ids count on in the realm, survive reloads unique, and never collide with old-style ids', () => {
    const g = fresh();
    const sword = g.p.equip.weapon!;
    expect(sword.uid).toBe('it_1');
    const a = makeItem(g.r, 'sword', 1, 1, 0);
    const b = makeItem(g.r, 'sword', 1, 1, 0);
    expect(a.uid).not.toBe(b.uid);
    g.p.inv[5] = { kind: 'item', item: a } as any;
    g.p.inv[6] = { kind: 'item', item: b } as any;
    const h = roundTrip(g);
    const c = makeItem(h.r, 'sword', 1, 1, 0);
    expect([sword.uid, a.uid, b.uid]).not.toContain(c.uid);
    // a lost counter is rebuilt from the ids already in the realm
    const raw = JSON.parse(JSON.stringify(h.s));
    delete raw.idSeq;
    raw.player.inv[7] = { kind: 'item', item: { ...c } };
    const k = new Game(migrate(raw), SEED);
    const d = makeItem(k.r, 'sword', 1, 1, 0);
    expect([sword.uid, a.uid, b.uid, c.uid]).not.toContain(d.uid);
    // old-style ids (clock + random, no underscore) never look like the new ones
    bindIds(null);
    const old = newId('it');
    expect(old).not.toContain('_');
    expect(nextIdSeq({ x: { uid: old }, y: [{ uid: 'it_z' }] })).toBe(36);
    bindIds(k.s);
  });

  it('newGame (also called by migrate for defaults) does not steal the running realm\'s counter', () => {
    const g = fresh();
    const seq = g.s.idSeq!;
    newGame('Other', 5);
    migrate(JSON.parse(JSON.stringify(g.s)));
    const it = makeItem(g.r, 'sword', 1, 1, 0);
    expect(it.uid).toBe(`it_${seq.toString(36)}`);
    expect(g.s.idSeq).toBe(seq + 1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('QA16: two days of realm', () => {
  it('invariants hold through live play and catch-up; save -> load -> save is byte-identical; same seed, same realm (ids too)', () => {
    const run = () => {
      const rr = new RNG(16);
      vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
      const g = fresh(4242);
      patrons(g, 4);
      const d0 = drift(g);
      g.sim.catchUp(20 * 3600, { step: 900 });
      for (let i = 0; i < 600; i++) g.update(0.25);
      g.sim.catchUp(24 * 3600, { step: 900 });
      for (let i = 0; i < 600; i++) g.update(0.25);
      return { g, d0 };
    };
    const { g, d0 } = run();
    sane(g);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1);
    expect(g.s.agents.length).toBeGreaterThan(10);
    const a = JSON.stringify(g.s);
    const g2 = new Game(migrate(JSON.parse(a)), 4242);
    expect(JSON.stringify(g2.s)).toBe(a);
    const b = run().g;
    expect(JSON.stringify(b.s)).toBe(a);
  }, 90000);
});
