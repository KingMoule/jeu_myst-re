import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { lookPrice } from '../src/game/playerops';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { migrate, newGame, exportSave, importSave } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { MAT, MATERIALS } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { addMat, bagSize, countMat, freeSlots } from '../src/game/inventory';
import { INV_SIZE, type AgentState } from '../src/game/state';
import { REP_TIERS, repOf } from '../src/game/contracts';
import { avgPrice, lastPrice } from '../src/game/market';
import { makeItem, randomDrop } from '../src/game/loot';
import { enterDelve, leaveDelve } from '../src/game/dungeon';
import {
  GATHER_KINDS,
  GATHER_LEAD,
  GATHER_LEN,
  SPONSOR_COOLDOWN,
  SPONSOR_FEE,
  SPONSOR_REP,
  SPONSOR_TIER,
  currentGathering,
  openGathering,
  playerGive,
  sponsorBlock,
  sponsorGathering,
  tickGatherings,
} from '../src/game/gatherings';

const SEED = 1414;
const TRUSTED = REP_TIERS[SPONSOR_TIER].at;

// every realm here is fully pinned: parts of the sim read Math.random and the wall clock
beforeEach(() => {
  const rr = new RNG(14);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
const roundTrip = (g: Game, seed = SEED) => new Game(migrate(JSON.parse(JSON.stringify(g.s))), seed);

function badNumbers(v: unknown, path = 's', out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, out, seen);
  }
  return out;
}
/** Gold in the realm minus the ledger's net flow: constant unless gold appears or vanishes unrecorded. */
const drift = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  expect(g.p.gold).toBeGreaterThanOrEqual(-1e-6);
  expect(bagSize(g.p.inv)).toBe(INV_SIZE); // (the slots: what a beast leaves lies in the pouch behind them, items2.md, and takes none)
  for (const e of g.p.inv) if (e?.kind === 'mat') expect(e.qty, e.id).toBeGreaterThan(0);
  for (const a of g.s.agents) {
    expect(a.gold, a.name).toBeGreaterThanOrEqual(-1e-6);
    for (const [k, v] of Object.entries(a.bag)) {
      expect(MAT[k], k).toBeTruthy();
      expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
    }
  }
  const m = g.s.market;
  for (const o of m.orders) {
    expect(o.qty, `order ${o.id}`).toBeGreaterThan(0);
    expect(o.price, `order ${o.id}`).toBeGreaterThan(0);
    expect(MAT[o.mat]).toBeTruthy();
  }
  expect(new Set(m.orders.map((o) => o.id)).size).toBe(m.orders.length);
  for (const o of m.orders) expect(o.id).toBeLessThan(m.nextId);
  for (const l of m.listings) expect(l.price).toBeGreaterThan(0);
  for (const [k, v] of Object.entries(m.mailbox.mats)) expect(v, `mailbox ${k}`).toBeGreaterThan(0);
  expect(m.mailbox.gold).toBeGreaterThanOrEqual(0);
  // a crossed book would mean a trade that never happened
  for (const mat of MATERIALS) {
    const bids = m.orders.filter((o) => o.mat === mat.id && o.side === 'buy');
    const asks = m.orders.filter((o) => o.mat === mat.id && o.side === 'sell');
    if (!bids.length || !asks.length) continue;
    const hi = Math.max(...bids.map((o) => o.price));
    const lo = Math.min(...asks.map((o) => o.price));
    if (hi >= lo) {
      // only allowed when the crossing orders share an owner (no self-trading)
      const hb = bids.filter((o) => o.price >= lo).map((o) => o.owner);
      const la = asks.filter((o) => o.price <= hi).map((o) => o.owner);
      expect(hb.every((o) => la.every((x) => x === o)), `${mat.id} crossed ${hi} >= ${lo}`).toBe(true);
    }
  }
  expect(new Set(g.s.agents.map((a) => a.id)).size).toBe(g.s.agents.length);
}
function clearGathering(g: Game) {
  g.s.contracts.gathering = undefined;
  g.s.contracts.gatherNextAt = g.s.time + 99999;
}
function fighters(g: Game, n: number): AgentState[] {
  const out: AgentState[] = [];
  for (const a of g.s.agents) {
    if (out.length >= n) break;
    if (a.personality !== 'grinder' && a.personality !== 'hunter') continue;
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.quitAt = g.now + 9e6;
    a.x = g.p.x + out.length * 0.5;
    a.y = g.p.y + 2;
    a.hp = g.sim.stats(a).maxHp;
    a.task = { kind: 'fight', until: g.now + 9999 };
    out.push(a);
  }
  return out;
}
function rareItem(seed: number) {
  const r = new RNG(seed);
  const b = randomDrop(r, 10, 0);
  return makeItem(r, b.base, 1, 10, 2);
}
const itemsOf = (g: Game) => g.p.inv.filter((e) => e?.kind === 'item').length;

describe('QA14: sponsored gatherings', () => {
  it('refused without standing or gold (nothing taken), then the fee is one ledger sink', () => {
    const g = fresh();
    tickGatherings(g, 5, false);
    clearGathering(g);
    g.p.gold = 5000;
    // no standing
    expect(sponsorGathering(g, 'pell').ok).toBe(false);
    // one point short of Trusted
    g.s.contracts.rep = { pell: TRUSTED - 1 };
    expect(sponsorGathering(g, 'pell').ok).toBe(false);
    // Trusted but one coin short
    g.s.contracts.rep = { pell: TRUSTED };
    g.p.gold = SPONSOR_FEE - 1;
    expect(sponsorGathering(g, 'pell').ok).toBe(false);
    expect(g.p.gold).toBe(SPONSOR_FEE - 1);
    expect(g.s.ledger.goldOut.sponsorship ?? 0).toBe(0);
    expect(g.s.contracts.sponsored ?? 0).toBe(0);
    expect(g.s.contracts.sponsorAt).toBeUndefined();
    // unknown patron
    g.p.gold = 5000;
    expect(sponsorGathering(g, 'nobody').ok).toBe(false);
    // exactly the fee works and the books balance
    g.p.gold = SPONSOR_FEE;
    const L0 = drift(g);
    expect(sponsorGathering(g, 'pell').ok).toBe(true);
    expect(g.p.gold).toBe(0);
    expect(g.s.ledger.goldOut.sponsorship).toBe(SPONSOR_FEE);
    expect(drift(g)).toBeCloseTo(L0, 6);
    sane(g);
  });

  it('cooldown and the announced gathering survive save/load; offline catch-up closes it once and pays standing', () => {
    const g = fresh();
    tickGatherings(g, 5, false);
    clearGathering(g);
    g.s.contracts.rep = { wynna: TRUSTED };
    g.p.gold = 3000;
    expect(sponsorGathering(g, 'wynna').ok).toBe(true);
    const G = currentGathering(g.s)!;
    // a save mid-announcement keeps everything, and a reload cannot double-sponsor
    const h = roundTrip(g);
    const H = currentGathering(h.s)!;
    expect(H.sponsor).toBe('player');
    expect(H.id).toBe(G.id);
    expect(h.s.contracts.sponsorAt).toBe(g.s.contracts.sponsorAt);
    expect(sponsorBlock(h, 'wynna')).not.toBe('');
    expect(sponsorGathering(h, 'wynna').ok).toBe(false);
    expect(h.p.gold).toBe(3000 - SPONSOR_FEE);
    // away for 2 hours: it opened and closed during the catch-up, exactly once
    const rep0 = repOf(h.s, 'wynna');
    const n0 = h.s.contracts.gatherings ?? 0;
    const d0 = drift(h);
    h.sim.catchUp(2 * 3600, { step: 600 });
    const log = h.s.contracts.gatherLog!.filter((l) => l.sponsor === h.p.name);
    expect(log.length).toBe(1);
    expect((h.s.contracts.gatherings ?? 0) - n0).toBeGreaterThanOrEqual(1);
    expect(repOf(h.s, 'wynna')).toBeGreaterThanOrEqual(rep0 + SPONSOR_REP);
    // still cooling down (4h) after 2h away; the cooldown is world time, so another 2h+ away lifts it
    expect(h.s.time - h.s.contracts.sponsorAt!).toBeLessThan(SPONSOR_COOLDOWN);
    expect(sponsorGathering(h, 'wynna').ok).toBe(false);
    expect(drift(h)).toBeCloseTo(d0, 3);
    sane(h);
    const k = roundTrip(h);
    k.sim.catchUp(2.5 * 3600, { step: 600 });
    expect(k.s.time - k.s.contracts.sponsorAt!).toBeGreaterThanOrEqual(SPONSOR_COOLDOWN);
    // a natural gathering may be announced right now; wait for it to pass
    for (let i = 0; i < 20 && currentGathering(k.s); i++) k.sim.catchUp(1200, { step: 600 });
    if (!currentGathering(k.s)) {
      k.p.gold = SPONSOR_FEE;
      expect(sponsorBlock(k, 'wynna')).toBe('');
      expect(sponsorGathering(k, 'wynna').ok).toBe(true);
      expect(k.s.contracts.sponsored).toBe(2);
      expect(k.s.ledger.goldOut.sponsorship).toBe(2 * SPONSOR_FEE);
    }
    sane(k);
  }, 60000);

  it('a sponsor below ground: the gathering still closes once and the player is not counted as a guest', () => {
    const g = fresh();
    tickGatherings(g, 5, false);
    clearGathering(g);
    g.s.contracts.rep = { ressa: TRUSTED };
    g.p.gold = 1000;
    expect(sponsorGathering(g, 'ressa').ok).toBe(true);
    const G = currentGathering(g.s)!;
    enterDelve(g, 1, 99);
    // nobody sponsors from below (the delve floor has no Contract Board to gather by)
    expect(sponsorBlock(g, 'ressa')).not.toBe('');
    for (let t = 0; t < GATHER_LEAD + GATHER_LEN + 30; t += 1) g.update(1);
    expect(G.done).toBe(true);
    expect(G.came).not.toContain('player');
    expect(g.s.contracts.gatherLog!.filter((l) => l.sponsor === g.p.name).length).toBe(1);
    leaveDelve(g);
    sane(g);
  }, 60000);
});

describe('QA14: prized gifts', () => {
  it('the player crafts a Tallow Taper at the Workbench and gives it for 8 standing a unit, capped per gathering', () => {
    const g = fresh();
    tickGatherings(g, 5, false);
    clearGathering(g);
    const patron = Object.keys(GATHER_KINDS).find((p) => GATHER_KINDS[p].special === 'gift_taper')!;
    expect(patron).toBeTruthy();
    const rcp = RECIPE.wood_gift_taper;
    g.p.xp[rcp.skill] = xpForLevel(rcp.level);
    g.recalc();
    for (const i of rcp.inputs) addMat(g.p.inv, i.id, i.qty * 4);
    const st = g.world.station(rcp.station);
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
    g.craftStart(rcp.id, 4);
    expect(g.action?.type).toBe('craft');
    for (let t = 0; t < rcp.time * 4 + 2; t += 0.1) g.update(0.1);
    const made = countMat(g.p.inv, 'gift_taper');
    expect(made).toBe(4);
    // sponsor the host, walk to the gathering when it opens, give
    g.s.contracts.rep = { [patron]: TRUSTED };
    g.p.gold = 2000;
    expect(sponsorGathering(g, patron).ok).toBe(true);
    const G = currentGathering(g.s)!;
    expect(playerGive(g, 'gift_taper').ok).toBe(false); // not open yet
    g.s.time = G.at;
    tickGatherings(g, 5, false);
    expect(openGathering(g.s)).toBe(G);
    g.p.x = G.x + 0.5;
    g.p.y = G.y + 0.5;
    const rep0 = repOf(g.s, patron);
    const d0 = drift(g);
    const r = playerGive(g, 'gift_taper');
    expect(r.ok).toBe(true);
    expect(countMat(g.p.inv, 'gift_taper')).toBe(0);
    expect(G.by.player).toBe(4);
    expect(r.rep).toBeGreaterThan(0);
    // attending (+ the gift) is recorded as standing; thanks gold goes through the ledger
    expect(repOf(g.s, patron)).toBeGreaterThanOrEqual(rep0 + r.rep!);
    expect(drift(g)).toBeCloseTo(d0, 6);
    // giving again with empty bags is refused, nothing changes
    expect(playerGive(g, 'gift_taper').ok).toBe(false);
    expect(G.by.player).toBe(4);
    sane(g);
  });
});

describe('QA14: party loot rolls with the player', () => {
  it('many rolls: every item lands exactly once (player bags, mailbox when full, or a partymate)', () => {
    const g = fresh();
    const group = fighters(g, 3);
    const P = g.sim.parties;
    const p = P.form(group)!;
    expect(p).toBeTruthy();
    P.sendInvite(p);
    expect(P.acceptInvite()).toBe(true);
    // fill the player's bags so a win goes to the mailbox
    for (let i = 0; i < INV_SIZE; i++) if (!g.p.inv[i]) g.p.inv[i] = { kind: 'mat', id: MATERIALS[i % MATERIALS.length].id, qty: 1 };
    expect(freeSlots(g.p.inv)).toBe(0);
    const mail0 = g.s.market.mailbox.items.length;
    const inv0 = itemsOf(g);
    const wins: string[] = [];
    g.on('partyRoll', (w: string) => wins.push(w));
    const seen = new Set<unknown>();
    const recv = vi.spyOn(g.sim, 'receiveItem').mockImplementation((_a, it) => {
      expect(seen.has(it)).toBe(false);
      seen.add(it);
    });
    for (let i = 0; i < 40; i++) {
      for (const a of group) {
        a.hp = g.sim.stats(a).maxHp;
        a.online = true;
      }
      (g.sim as any).partyLoot(group[i % 3], rareItem(100 + i));
    }
    expect(wins.length).toBe(40);
    const pw = wins.filter((w) => w === 'player').length;
    expect(pw).toBeGreaterThan(0);
    expect(itemsOf(g)).toBe(inv0);
    expect(g.s.market.mailbox.items.length - mail0).toBe(pw);
    expect(recv).toHaveBeenCalledTimes(40 - pw);
    for (const it of g.s.market.mailbox.items.slice(mail0)) expect(seen.has(it)).toBe(false);
    sane(g);
  });

  it('the player does not roll for overworld finds while below ground', () => {
    const g = fresh();
    const group = fighters(g, 2);
    const P = g.sim.parties;
    const p = P.form(group)!;
    P.sendInvite(p);
    expect(P.acceptInvite()).toBe(true);
    enterDelve(g, 1, 7);
    // below, the player "stands" at the stair's entrance during the overworld upkeep: put the finder right there
    const rolls: { ref: string }[][] = [];
    g.on('partyRoll', (_w: string, _it: unknown, r: { ref: string }[]) => rolls.push(r));
    for (let i = 0; i < 10; i++) {
      for (const a of group) {
        a.x = g.p.x;
        a.y = g.p.y;
        a.hp = g.sim.stats(a).maxHp;
      }
      P.lootRoll(group[0], rareItem(300 + i));
    }
    for (const r of rolls) expect(r.map((x) => x.ref)).not.toContain('player');
    leaveDelve(g);
  });

  it('offline catch-up with the player in a party: the party ends, nothing is lost, books balance', () => {
    const g = fresh();
    g.sim.catchUp(1800, { step: 600 });
    const group = fighters(g, 3);
    const P = g.sim.parties;
    const p = P.form(group)!;
    P.sendInvite(p);
    expect(P.acceptInvite()).toBe(true);
    for (let i = 0; i < 200; i++) g.update(0.25);
    const d0 = drift(g);
    const h = roundTrip(g); // parties are runtime-only: a reload has none
    expect(h.sim.parties.playerParty).toBeNull();
    g.sim.catchUp(3 * 3600, { step: 600 });
    expect(g.sim.parties.playerParty).toBeNull();
    for (let i = 0; i < 400; i++) g.update(0.25);
    expect(drift(g)).toBeCloseTo(d0, 2);
    sane(g);
  }, 60000);
});

describe('QA14: a fresh player\'s first half hour', () => {
  it('chops, fights, visits the post and fishes: goals progress, numbers stay finite, books balance', () => {
    const g = fresh();
    const d0 = drift(g);
    const goldOk: number[] = [];
    const pine = g.world.nodes.filter((n) => n.def.id === 'tree_pine');
    const pond = g.world.nodes.filter((n) => n.def.skill === 'fishing' && n.def.level <= 1);
    const near = <T extends { x: number; y: number }>(xs: T[]) => xs.slice().sort((a, b) => Math.hypot(a.x - g.p.x, a.y - g.p.y) - Math.hypot(b.x - g.p.x, b.y - g.p.y));
    for (let s = 0; s < 1800; s++) {
      const done = g.p.goalsDone;
      if (!g.action && !g.path.length) {
        if (!done.includes('chop')) {
          const n = near(pine).find((n) => n.charges > 0);
          if (n) g.startGather(n);
        } else if (!done.includes('slime')) {
          const m = near(g.monsters.filter((m) => !m.dead && m.level <= 3 && !m.boss))[0];
          if (m) g.action = { type: 'attack', monster: m } as any;
        } else if (!done.includes('post')) {
          const st = g.world.station('market');
          g.action = { type: 'station', station: st } as any;
          g.walkTo(st.x, st.y);
          if (g.nearStation('market', 3)) lookPrice(g, 'log_pine');
        } else if (!done.includes('fish')) {
          const n = near(pond).find((n) => n.charges > 0);
          if (n) g.startGather(n);
        }
      }
      if (g.p.hp < g.stats.maxHp * 0.4) g.quickEat();
      for (let i = 0; i < 4; i++) g.update(0.25);
      goldOk.push(g.p.gold);
    }
    expect(goldOk.every(Number.isFinite)).toBe(true);
    expect(g.p.goalsDone).toContain('chop');
    expect(g.p.goalsDone).toContain('slime');
    expect(g.p.goalsDone).toContain('post');
    expect(new Set(g.p.goalsDone).size).toBe(g.p.goalsDone.length);
    expect(g.p.stats.kills).toBeGreaterThanOrEqual(3);
    for (const v of Object.values(g.p.xp)) expect(Number.isFinite(v) && v >= 0).toBe(true);
    for (const m of MATERIALS) {
      expect(Number.isFinite(lastPrice(g.s.market, m.id)), m.id).toBe(true);
      expect(Number.isFinite(avgPrice(g.s.market, m.id, g.now)), m.id).toBe(true);
    }
    expect(drift(g)).toBeCloseTo(d0, 2);
    sane(g);
  }, 60000);
});

describe('QA14: a long realm', () => {
  it('a day of realm: book invariants, escrow and ledger balanced, save -> load -> save is stable', () => {
    const g = fresh(4141);
    const d0 = drift(g);
    g.sim.catchUp(12 * 3600, { step: 600 });
    for (let i = 0; i < 800; i++) g.update(0.25);
    g.sim.catchUp(12 * 3600, { step: 600 });
    for (let i = 0; i < 400; i++) g.update(0.25);
    sane(g);
    expect(drift(g)).toBeCloseTo(d0, 0);
    // save -> load -> save
    const a = exportSave(g.s);
    const s1 = importSave(a);
    const b = exportSave(s1);
    expect(b).toBe(a);
    const h = new Game(s1, 4141);
    const c = exportSave(h.s);
    const k = new Game(importSave(c), 4141);
    expect(exportSave(k.s)).toBe(c);
    sane(k);
  }, 120000);
});
