import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import { SNARE_CAP, SNARE_MAX, TRAP_TIERS } from '../src/data/trapping';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { addMat, countMat } from '../src/game/inventory';
import { placeOrder } from '../src/game/market';
import { migrate, newGame } from '../src/game/save';
import { FEST_GOAL, FEST_LEN, SEASON_LEN, activeFestival, agentOffer, ensureSeason, festivalGoods, seasonDef, seasonIndex } from '../src/game/seasons';
import { snareCatches, snareNext, snareSlots, snareViews, tendWarren, warrenTier } from '../src/game/trapping';
import { TOWN_X, TOWN_Y, type Warren } from '../src/game/world';
import { classifyGesture, pinchZoom, stickDir } from '../src/ui/touch';

const SEED = 8080;
const T0 = 1_800_000_000_000;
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
function standAt(g: Game, w: Warren) {
  const ap = g.world.approachTile(w.x, w.y, w.x, w.y + 1)!;
  g.p.x = ap[0] + 0.5;
  g.p.y = ap[1] + 0.5;
  g.path = [];
}
const nearest = (g: Game, tier = 1) =>
  g.world.warrens.filter((w) => w.tier === tier).sort((a, b) => Math.hypot(a.x - TOWN_X, a.y - TOWN_Y) - Math.hypot(b.x - TOWN_X, b.y - TOWN_Y));

describe('QA8: trapping', () => {
  it('new player: set → save → long catch-up → load → collect a full snare, partial progress kept', () => {
    const g = new Game(newGame('Trapper', SEED), SEED);
    const [w1, w2, w3] = nearest(g);
    standAt(g, w1);
    expect(tendWarren(g, w1.i, T0)).toBe('set');
    standAt(g, w2);
    expect(tendWarren(g, w2.i, T0)).toBe('set');
    // two slots at level 1
    standAt(g, w3);
    expect(tendWarren(g, w3.i, T0)).toBe('none');
    expect(g.p.snares!.length).toBe(2);
    const g2 = roundTrip(g);
    g2.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 3600 });
    expect(g2.p.snares!.map((s) => s.w)).toEqual([w1.i, w2.i]);
    const tier = warrenTier(w1);
    const later = T0 + 7 * 86400_000;
    expect(snareCatches(g2.p.snares![0], tier, later)).toBe(SNARE_CAP);
    expect(snareNext(g2.p.snares![0], tier, later)).toBe(0);
    standAt(g2, w1);
    const before = countMat(g2.p.inv, tier.good);
    expect(tendWarren(g2, w1.i, later)).toBe('collect');
    const got = countMat(g2.p.inv, tier.good) - before;
    expect(got).toBeGreaterThanOrEqual(SNARE_CAP * tier.yield[0]);
    expect(got).toBeLessThanOrEqual(SNARE_CAP * tier.yield[1] + 1);
    // a full snare restarts from now; then a partial one keeps its progress
    expect(g2.p.snares!.find((s) => s.w === w1.i)!.at).toBe(later);
    const half = later + tier.every * 1000 * 2.5;
    expect(tendWarren(g2, w1.i, half)).toBe('collect');
    expect(g2.p.snares!.find((s) => s.w === w1.i)!.at).toBe(later + tier.every * 1000 * 2);
    // lifting an empty snare frees the slot
    expect(tendWarren(g2, w1.i, later + tier.every * 1000 * 2.6)).toBe('lift');
    expect(g2.p.snares!.length).toBe(1);
    expect(badNumbers(g2.s)).toEqual([]);
  });

  it('a snare cannot be tended from afar, and full bags keep the catch in the snare', () => {
    const g = new Game(newGame('Far', SEED), SEED);
    const w = nearest(g)[0];
    expect(tendWarren(g, w.i, T0)).toBe('none'); // in town, far away
    standAt(g, w);
    expect(tendWarren(g, w.i, T0)).toBe('set');
    // fill every bag slot with something else
    for (let k = 0; k < 200 && addMat(g.p.inv, k % 2 ? 'ore_copper' : 'log_pine', 999) === 0; k++);
    const at = g.p.snares![0].at;
    expect(tendWarren(g, w.i, T0 + 3600_000)).toBe('none');
    expect(g.p.snares![0].at).toBe(at); // nothing lost
    expect(tendWarren(g, 99999, T0)).toBe('none');
  });

  it('damaged snares are repaired on load: junk, far-future timers, too many, stale warrens', () => {
    const g = new Game(newGame('Dmg', SEED), SEED);
    const raw = JSON.parse(JSON.stringify(g.s));
    const now = Date.now();
    raw.player.snares = [
      { w: 0, at: now + 400 * 86400_000 }, // clock jumped back / damaged: would never fill
      { w: 1, at: 'x' },
      { w: '2', at: now },
      null,
      { w: 3, at: now - 1000 },
      { w: 3, at: now - 5000 }, // duplicate
      { w: 4, at: now },
      { w: 5, at: now },
      { w: 6, at: now },
      { w: 7, at: now },
      { w: 8, at: now },
      { w: 9_999_999, at: now }, // warren gone after world-gen changes
    ];
    const s = migrate(raw);
    expect(s.player.snares!.length).toBeLessThanOrEqual(SNARE_MAX);
    const s0 = s.player.snares!.find((x) => x.w === 0)!;
    expect(s0.at).toBeLessThanOrEqual(Date.now());
    const g2 = new Game(s, SEED);
    expect(g2.p.snares!.every((x) => x.w < g2.world.warrens.length)).toBe(true);
    for (const v of snareViews(g2, now + 3600_000)) {
      expect(Number.isFinite(v.catches)).toBe(true);
      expect(v.catches).toBeGreaterThanOrEqual(0);
    }
    // the first snare fills normally from now on
    const v0 = snareViews(g2, Date.now() + 86400_000).find((v) => v.s.w === 0);
    if (v0) expect(v0.catches).toBe(SNARE_CAP);
  });

  it('snares above the slot count after load cannot grow further; lifting still works', () => {
    const g = new Game(newGame('Many', SEED), SEED);
    g.p.xp.trapping = xpForLevel(40);
    expect(snareSlots(g.p.xp.trapping)).toBe(SNARE_MAX);
    const ws = nearest(g).concat(g.world.warrens.filter((w) => w.tier !== 1));
    g.p.snares = ws.slice(0, SNARE_MAX).map((w) => ({ w: w.i, at: T0 }));
    g.p.xp.trapping = 0; // damaged xp: only 2 slots now
    const extra = g.world.warrens.find((w) => !g.p.snares!.some((s) => s.w === w.i) && w.tier === 1)!;
    standAt(g, extra);
    expect(tendWarren(g, extra.i, T0)).toBe('none');
    const first = g.world.warrens[g.p.snares![0].w];
    standAt(g, first);
    expect(tendWarren(g, first.i, T0 + 1000)).toBe('lift');
  });

  it('a warren whose tier is above your level still pays out a snare you already own (world-gen change)', () => {
    const g = new Game(newGame('Hi', SEED), SEED);
    const w4 = g.world.warrens.find((w) => w.tier === 4)!;
    g.p.snares = [{ w: w4.i, at: T0 }];
    standAt(g, w4);
    const tier = TRAP_TIERS[3];
    expect(tendWarren(g, w4.i, T0 + tier.every * 1000 * 3)).toBe('collect');
    expect(countMat(g.p.inv, tier.good)).toBeGreaterThanOrEqual(3);
    expect(badNumbers(g.p)).toEqual([]);
  });

  it('adventurers on trap lines for a long live run: no NaN, no negative bags, goods reach the market', () => {
    const g = new Game(newGame('Watch', SEED), SEED);
    for (const a of g.s.agents) {
      a.online = true;
      a.toggleAt = g.now + 1e7;
      a.xp.trapping = xpForLevel(5 + (a.id.length * 7) % 50);
      a.task = { kind: 'trap', until: g.now + 400 };
    }
    for (let i = 0; i < 1200; i++) g.update(0.5);
    const goods = TRAP_TIERS.map((t) => t.good);
    const held = g.s.agents.reduce((s, a) => s + goods.reduce((q, m) => q + (a.bag[m] ?? 0), 0), 0);
    const listed = g.s.market.orders.filter((o) => goods.includes(o.mat)).length;
    expect(held + listed).toBeGreaterThan(0);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.gold)).toBe(true);
      expect(a.gold).toBeGreaterThanOrEqual(0);
      for (const [m, q] of Object.entries(a.bag)) {
        expect(q, `${a.name} ${m}`).toBeGreaterThanOrEqual(0);
        expect(q, `${a.name} ${m}`).toBeLessThan(5000);
      }
    }
    expect(badNumbers(g.s.agents)).toEqual([]);
    expect(badNumbers(g.s.market)).toEqual([]);
  });

  it('long offline catch-up with trap goods: money supply matches the ledger, no runaway stocks', () => {
    const g = new Game(newGame('Away', SEED), SEED);
    for (const a of g.s.agents) a.xp.trapping = xpForLevel(30);
    const L0 = ledgerTotals(g.s);
    const drift0 = moneySupply(g.s) - (L0.gin - L0.gout);
    g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 1800 });
    const L = ledgerTotals(g.s);
    expect(Math.abs(moneySupply(g.s) - (L.gin - L.gout) - drift0)).toBeLessThan(2);
    for (const a of g.s.agents) for (const q of Object.values(a.bag)) expect(q).toBeLessThan(20000);
    expect(badNumbers(g.s)).toEqual([]);
  });

  it('player sells trap goods on the market; an old save without trap beliefs gets them on load', () => {
    const g = new Game(newGame('Sell', SEED), SEED);
    const raw = JSON.parse(JSON.stringify(g.s));
    for (const a of raw.agents) for (const t of TRAP_TIERS) delete a.beliefs[t.good];
    raw.agents[0].beliefs.trap_quill = 'NaN';
    const g2 = new Game(migrate(raw), SEED);
    for (const a of g2.s.agents) for (const t of TRAP_TIERS) expect(a.beliefs[t.good]).toBeGreaterThan(0);
    addMat(g2.p.inv, 'trap_quill', 20);
    const left = placeOrder(g2.s.market, g2.settlement, g2.now, 'player', 'sell', 'trap_quill', Math.max(1, Math.round(MAT.trap_quill.baseValue * 0.8)), 20);
    expect(left).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 600; i++) g2.update(0.5);
    expect(badNumbers(g2.s.market)).toEqual([]);
    expect(Number.isFinite(g2.p.gold)).toBe(true);
  });
});

describe('QA8: festivals across boundaries', () => {
  it('a festival open when the player leaves is closed once offline, rewards paid once', () => {
    const g = new Game(newGame('Fest', SEED), SEED);
    const idx = seasonIndex(g.now) + 1;
    g.s.time = idx * SEASON_LEN + 60; // just after a turn
    for (let i = 0; i < 3; i++) g.update(0.5);
    const f = activeFestival(g);
    expect(f).toBeTruthy();
    f!.pts = FEST_GOAL + 10;
    f!.by.player = 500;
    const sv = ensureSeason(g.s);
    const k0 = sv.keepsakes ?? 0;
    const g2 = roundTrip(g);
    g2.sim.catchUp(FEST_LEN + 3600, { maxSeconds: 2 * 86400, step: 1800 });
    const sv2 = ensureSeason(g2.s);
    expect(sv2.keepsakes).toBe(k0 + 1);
    expect(sv2.fest!.done).toBe(true);
    // the player's tonics arrive (bags or mail) — never twice
    const g3 = roundTrip(g2);
    g3.sim.catchUp(SEASON_LEN, { maxSeconds: 2 * 86400, step: 3600 });
    expect(ensureSeason(g3.s).keepsakes).toBe(k0 + 1);
    expect(badNumbers(g3.s)).toEqual([]);
  });

  it('damaged contributor tallies do not turn into strings or NaN', () => {
    const g = new Game(newGame('By', SEED), SEED);
    const idx = seasonIndex(g.now) + 1;
    g.s.time = idx * SEASON_LEN + 60;
    for (let i = 0; i < 3; i++) g.update(0.5);
    const f = activeFestival(g)!;
    const a = g.s.agents[0];
    (f.by as any)[a.id] = '10';
    (f.by as any).player = null;
    (f.by as any).x = 'junk';
    const g2 = roundTrip(g);
    const f2 = activeFestival(g2)!;
    const a2 = g2.s.agents[0];
    a2.personality = 'gatherer';
    const m = festivalGoods(seasonDef(f2.idx))[0];
    for (let k = 0; k < 30; k++) {
      a2.bag[m] = 500;
      agentOffer(g2, a2);
    }
    expect(typeof f2.by[a2.id]).toBe('number');
    expect(Number.isFinite(f2.pts)).toBe(true);
    for (const v of Object.values(f2.by)) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('QA8: touch gesture math', () => {
  it('stays finite on degenerate input', () => {
    expect(pinchZoom(2, NaN, 100)).toBe(2);
    expect(pinchZoom(2, 100, Infinity)).toBe(2);
    expect(pinchZoom(2, 100, 0)).toBe(2);
    expect(pinchZoom(2, 100, 1000)).toBe(4);
    expect(classifyGesture(0, 0, 0)).toBe('tap');
    expect(classifyGesture(3, 3, 600)).toBe('long');
    expect(classifyGesture(30, 0, 10)).toBe('drag');
    expect(stickDir(0, 0)).toEqual({ x: 0, y: 0 });
    const d = stickDir(30, 40);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
  });
});
