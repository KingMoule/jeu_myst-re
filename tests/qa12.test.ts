import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { migrate, newGame } from '../src/game/save';
import { ensureGranary, GRANARY_LOG_CAP, GRANARY_MAX, tickGranary } from '../src/game/granary';
import { SEASON_LEN, seasonAt, ensureSeason, keepsakesFree, weaveFlourish } from '../src/game/seasons';
import { activeRaid, raidRuntime, startRaid } from '../src/game/raids';
import { RNG } from '../src/core/rng';
import { fillOrder } from '../src/game/granary';
import { ensureChronicle, printIssue, tickChronicle } from '../src/game/chronicle';

const SEED = 1212;
let warmSave: string | null = null;
/** A realm one day in (simulated once, then cloned through a save round-trip). */
function warmed(): Game {
  if (!warmSave) {
    const g = new Game(newGame('Quill', SEED), SEED);
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
    warmSave = JSON.stringify(g.s);
  }
  return new Game(migrate(JSON.parse(warmSave)), SEED);
}
const roundTrip = (g: Game, mut?: (raw: any) => void) => {
  const raw = JSON.parse(JSON.stringify(g.s));
  mut?.(raw);
  return new Game(migrate(raw), SEED);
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
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  for (const a of g.s.agents) {
    for (const [k, v] of Object.entries(a.bag)) expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
    expect(a.gold, a.name).toBeGreaterThanOrEqual(0);
  }
  for (const it of g.p.inv) if (it && it.kind === 'mat') expect(it.qty).toBeGreaterThan(0);
  const b = ensureGranary(g.s);
  expect(b.open.length).toBeLessThanOrEqual(GRANARY_MAX);
  expect((b.log ?? []).length).toBeLessThanOrEqual(GRANARY_LOG_CAP);
  if (b.seasonal) expect(b.seasonal.season).toBe(seasonAt(g.now).idx);
  const ids = [b.seasonal?.id, ...b.open.map((o) => o.id)].filter((x) => x !== undefined);
  expect(new Set(ids).size).toBe(ids.length);
  expect(new Set(g.s.agents.map((a) => a.id)).size).toBe(g.s.agents.length);
  const oid = g.s.market.orders.map((o) => o.id);
  expect(new Set(oid).size).toBe(oid.length);
  for (const h of Object.values(g.s.market.history)) expect(h.length).toBeLessThanOrEqual(400);
  for (const o of g.s.market.orders) expect(o.qty).toBeGreaterThan(0);
}

describe('QA12: old saves and new optional fields', () => {
  it('a save without granary calls/log, season flair or keepsakes loads, plays and round-trips', () => {
    const g = warmed();
    const h = roundTrip(g, (raw) => {
      if (raw.granary) {
        delete raw.granary.seasonal;
        delete raw.granary.log;
        delete raw.granary.posted;
        delete raw.granary.nextSeasonalAt;
        delete raw.granary.seasonalFilled;
      }
      if (raw.season) {
        delete raw.season.flair;
        delete raw.season.keepsakes;
        if (raw.season.fest) delete raw.season.fest.warm;
      }
    });
    for (let t = 0; t < 120; t += 0.5) h.update(0.5);
    sane(h);
    expect(keepsakesFree(h.s)).toBe(0);
    expect(weaveFlourish(h).ok).toBe(false);
    const h2 = roundTrip(h);
    sane(h2);
  });

  it('damaged granary/season fields are repaired on load', () => {
    const g = warmed();
    const h = roundTrip(g, (raw) => {
      raw.granary = { open: [{ id: 'x', mat: 'crop_hearthroot', qty: 3, gold: 30, postedAt: 0 }, null], nextId: NaN, nextAt: 'soon', filled: 2, byPlayer: 0, log: 'oops', seasonal: { id: 1, mat: 'crop_moonbarley', qty: 4, gold: 99, postedAt: 0, season: 0.5 } };
      raw.season = { ...(raw.season ?? {}), keepsakes: -3, flair: { owned: ['sapwake', 'sapwake', 'nope', 7], worn: 'nope' } };
    });
    sane(h);
    const sv = ensureSeason(h.s);
    expect(sv.keepsakes).toBe(0);
    expect(sv.flair!.owned).toEqual(['sapwake']);
    expect(sv.flair!.worn).toBeUndefined();
    const b = ensureGranary(h.s);
    expect(b.seasonal).toBeNull();
    expect(b.log).toEqual([]);
    expect(b.open.length).toBe(1);
    expect(Number.isInteger(b.open[0].id)).toBe(true);
  });
});

describe('QA12: offline across seasons', () => {
  it('three and a half days offline: seasonal calls follow the season, logs stay bounded, money is accounted', () => {
    const g = warmed();
    const u0 = unaccounted(g);
    for (const days of [3.5]) {
      const before = seasonAt(g.now).idx;
      g.sim.catchUp(days * 86400, { maxSeconds: days * 86400, step: 1200 });
      expect(seasonAt(g.now).idx).toBeGreaterThan(before);
      sane(g);
      // the realm keeps living when the player returns
      for (let t = 0; t < 60; t += 0.5) g.update(0.5);
      sane(g);
      expect(g.sim.online().length).toBeGreaterThan(0);
    }
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(5);
    expect(ensureGranary(g.s).posted ?? 0).toBeGreaterThan(0);
  }, 90_000);

  it('a seasonal call from a past season is taken down on the first tick after load', () => {
    const g = warmed();
    const b = ensureGranary(g.s);
    tickGranary(g, new RNG(3));
    g.s.time = (seasonAt(g.now).idx + 1) * SEASON_LEN + 50;
    if (b.seasonal) b.seasonal.season = seasonAt(g.now).idx - 1;
    const h = roundTrip(g);
    tickGranary(h, new RNG(4));
    const s2 = ensureGranary(h.s).seasonal;
    if (s2) expect(s2.season).toBe(seasonAt(h.now).idx);
  });
});

describe('QA12: live play', () => {
  it('ten minutes live with forced warren raids keeps the realm sane and agents moving', () => {
    const g = warmed();
    const u0 = unaccounted(g);
    let raids = 0;
    const pos0 = new Map(g.s.agents.map((a) => [a.id, `${a.x.toFixed(1)},${a.y.toFixed(1)}`]));
    for (let t = 0; t < 600; t += 0.5) {
      if (!activeRaid(g) && t % 120 === 0 && startRaid(g)) raids++;
      g.update(0.5);
    }
    expect(raids).toBeGreaterThan(0);
    const rt = raidRuntime(g);
    expect(rt.repelled + rt.fled + (rt.raid ? 1 : 0)).toBeGreaterThanOrEqual(raids - 1);
    sane(g);
    const online = g.s.agents.filter((a) => a.online);
    const moved = online.filter((a) => pos0.get(a.id) !== `${a.x.toFixed(1)},${a.y.toFixed(1)}`);
    expect(moved.length).toBeGreaterThan(online.length * 0.4);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(5);
    // monsters list does not grow without bound
    expect(g.monsters.length).toBeLessThan(600);
    // a save mid-raid comes back without stuck defenders
    const h = roundTrip(g);
    raidRuntime(h);
    expect(h.s.agents.filter((a) => a.task.ref === 'raid').length).toBe(0);
  });

  it('is deterministic for a fixed seed', () => {
    const run = () => {
      const g = warmed();
      for (let t = 0; t < 120; t += 0.5) g.update(0.5);
      g.sim.catchUp(4 * 3600, { step: 900 });
      return JSON.stringify({ gold: g.s.agents.map((a) => a.gold), granary: g.s.granary, mk: g.s.market.orders.length });
    };
    expect(run()).toBe(run());
  });
});

describe('QA12: new player at the Granary', () => {
  it('a fresh player answers the seasonal call: paid, ledgered, call down, next one later', () => {
    const g = new Game(newGame('Sprout', SEED), SEED);
    g.s.time = 2000;
    const b = ensureGranary(g.s);
    tickGranary(g, new RNG(9));
    const o = b.seasonal!;
    expect(o).toBeTruthy();
    const f = g.world.station('field');
    g.p.x = f.x + 0.5;
    g.p.y = f.y + 0.5;
    g.p.inv[0] = { kind: 'mat', id: o.mat, qty: o.qty } as any;
    const u0 = unaccounted(g);
    const gold0 = g.p.gold;
    expect(fillOrder(g, o.id)).toBe(true);
    expect(g.p.gold - gold0).toBe(o.gold);
    expect(b.seasonal).toBeNull();
    expect(b.nextSeasonalAt!).toBeGreaterThan(g.now);
    expect(b.seasonalFilled).toBe(1);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
    expect(fillOrder(g, o.id)).toBe(false);
    sane(g);
  });

  it('a damaged Chronicle baseline never prints NaN granary counts', () => {
    const g = warmed();
    ensureChronicle(g.s);
    tickChronicle(g, true);
    const c = g.s.chronicle!;
    (c.base as any).gran = { filled: 'x', posted: null };
    const iss = printIssue(g, false);
    expect(JSON.stringify(iss)).not.toMatch(/NaN|undefined/);
  });
});
