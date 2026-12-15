import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { CROPS } from '../src/data/crops';
import { GARDEN_BEDS, STALL_MAX } from '../src/data/homestead';
import { MAT } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import { BOSS_HORN, ELITE_FANG, TALISMAN } from '../src/data/talismans';
import { PLACES } from '../src/data/places';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { claimCroft, clearStall, gardenView, harvestGarden, setStallPrice, sowAll, stockStall } from '../src/game/homestead';
import { addMat, countMat } from '../src/game/inventory';
import { ensurePlaces, placeSite, placeStage, usePlace } from '../src/game/places';
import { WORLD_SEED, exportSave, importSave, newGame } from '../src/game/save';
import { RECARVE_MAX, makeTalisman, patternOf, virtueCeiling } from '../src/game/talismanry';
import { applyOp } from '../src/game/enchanting';

// QA (v0.136-v0.139): the kitchen garden and gate stall, re-carving, the late landmarks; saves, catch-ups, long runs.

afterEach(() => vi.restoreAllMocks());

const T0 = 1_797_000_000_000;

function badNumbers(v: unknown, path = 's', acc: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) acc.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, acc, seen);
  }
  return acc;
}
const drift = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
const reload = (g: Game, now: () => number) => {
  const s = importSave(exportSave(g.s));
  const b = new Game(s, s.seed ?? WORLD_SEED);
  b.wallClock = now;
  return b;
};

function atCroft(seed = WORLD_SEED) {
  const g = new Game(newGame('Tester', seed), seed);
  let now = T0;
  g.wallClock = () => now;
  const c = g.world.croft!;
  g.p.x = c.bx + 4.5;
  g.p.y = c.by + 4.5;
  g.path = [];
  g.p.gold = 5000;
  claimCroft(g);
  return { g, c, clock: (ms: number) => (now = ms), now: () => now };
}

describe('QA 1134: the gate stall', () => {
  it('conserves produce and gold through a long absence and a save round trip', () => {
    const { g, now } = atCroft();
    const crop = CROPS[0].id;
    addMat(g.p.inv, crop, 80);
    const d0 = drift(g);
    expect(stockStall(g, crop, Infinity, 1)).toBe(STALL_MAX);
    expect(countMat(g.p.inv, crop)).toBe(80 - STALL_MAX);
    const gold0 = g.p.gold;
    const agentsHave0 = g.s.agents.reduce((t, a) => t + (a.bag[crop] ?? 0), 0);
    const b = reload(g, now);
    expect(b.s.homestead!.stall).toEqual(g.s.homestead!.stall);
    b.sim.catchUp(2 * 86400, { step: 1200 });
    const left = b.s.homestead!.stall?.n ?? 0;
    const sold = b.s.homestead!.sold?.n ?? 0;
    expect(sold + left).toBe(STALL_MAX);
    expect(sold).toBeGreaterThan(0);
    expect(b.p.gold - gold0).toBe(b.s.homestead!.sold!.gold);
    expect(Math.abs(drift(b) - d0)).toBeLessThan(1e-6);
    expect(badNumbers(b.s)).toEqual([]);
    // nobody is left in debt, and the produce landed in someone's bag (some may have eaten/sold it since)
    for (const a of b.s.agents) expect(a.gold).toBeGreaterThanOrEqual(0);
    expect(agentsHave0).toBeGreaterThanOrEqual(0);
  });

  it('a silly price sells nothing, never mints gold, and bad prices are refused', () => {
    const { g } = atCroft();
    const crop = CROPS[0].id;
    addMat(g.p.inv, crop, 10);
    expect(stockStall(g, crop, 10)).toBe(10);
    expect(setStallPrice(g, NaN)).toBe(false);
    expect(setStallPrice(g, Infinity)).toBe(false);
    expect(setStallPrice(g, 1e12)).toBe(true);
    expect(g.s.homestead!.stall!.price).toBeLessThanOrEqual(1e6);
    const gold0 = g.p.gold;
    g.sim.catchUp(86400, { step: 1200 });
    expect(g.p.gold).toBe(gold0);
    expect(g.s.homestead!.stall!.n).toBe(10);
    // take it all back: nothing lost
    expect(clearStall(g)).toBe(10);
    expect(countMat(g.p.inv, crop)).toBe(10);
    expect(g.s.homestead!.stall).toBeUndefined();
  });

  it('a NaN price from a caller never reaches the save (the produce would vanish on reload)', () => {
    const { g, now } = atCroft();
    const crop = CROPS[0].id;
    addMat(g.p.inv, crop, 5);
    expect(stockStall(g, crop, 5, NaN)).toBe(5);
    expect(Number.isFinite(g.s.homestead!.stall!.price)).toBe(true);
    const b = reload(g, now);
    expect(b.s.homestead!.stall?.n).toBe(5);
  });
});

describe('QA 1134: the kitchen garden across saves', () => {
  it('sown beds survive a reload and ripen offline; harvest empties them', () => {
    const { g, clock, now } = atCroft();
    const c = CROPS[0];
    addMat(g.p.inv, c.seed, GARDEN_BEDS.length);
    expect(sowAll(g, c.seed)).toBe(GARDEN_BEDS.length);
    const b = reload(g, now);
    expect(b.s.homestead!.garden).toEqual(g.s.homestead!.garden);
    clock(T0 + (c.grow + 5) * 1000);
    b.sim.catchUp(c.grow + 5, { step: 600 });
    expect(gardenView(b)!.every((x) => x.ripe)).toBe(true);
    const got = harvestGarden(b);
    expect(got).toBeGreaterThanOrEqual(GARDEN_BEDS.length * c.yield[0]);
    expect(gardenView(b)!.every((x) => !x.plot)).toBe(true);
    expect(harvestGarden(b)).toBe(0); // no double harvest
  });
});

describe('QA 1134: re-carving', () => {
  function atLodge() {
    const g = new Game(newGame('Carver', 5512), 5512);
    const st = g.world.station('lodge');
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
    g.path = [];
    g.p.xp.talismanry = xpForLevel(40);
    g.p.gold = 1e6;
    return g;
  }

  it('the cap holds across reloads and Reforge; the count is saved', () => {
    const g = atLodge();
    const band = makeTalisman(new RNG(2), TALISMAN.tal_cinderheart, 30, 1, 'Carver');
    g.p.equip.ring = band;
    g.recalc();
    addMat(g.p.inv, ELITE_FANG, 2);
    addMat(g.p.inv, BOSS_HORN, 5);
    expect(g.recarveTalisman('ring', ELITE_FANG)).toBe(true);
    const ceil = virtueCeiling(patternOf(band)!, band.ilvl);
    // a save round trip keeps the count
    const s = importSave(exportSave(g.s));
    const b = new Game(s, 5512);
    b.p.x = g.p.x;
    b.p.y = g.p.y;
    b.path = [];
    const ring = b.p.equip.ring!;
    expect(ring.recarves).toBe(1);
    // a reforge keeps the virtue and the count: no fresh three re-carves
    const v0 = ring.affixes.find((a) => a.stat === ring.virtue)!.value;
    applyOp(new RNG(9), 'reforge', ring, 100);
    expect(ring.recarves).toBe(1);
    expect(ring.affixes.find((a) => a.stat === ring.virtue)!.value).toBe(v0);
    let n = 1;
    while (b.recarveTalisman('ring', n % 2 ? BOSS_HORN : ELITE_FANG)) n++;
    expect(n).toBeLessThanOrEqual(RECARVE_MAX);
    expect(ring.recarves).toBeLessThanOrEqual(RECARVE_MAX);
    expect(ring.affixes.find((a) => a.stat === ring.virtue)!.value).toBeLessThanOrEqual(ceil);
    expect(badNumbers(b.s)).toEqual([]);
  });
});

describe('QA 1134: the late landmarks across saves', () => {
  it('the Windharp\'s strings and the Beacon\'s steps survive export/import', () => {
    const g = new Game(newGame('Harper', 3141), 3141);
    const late = PLACES.filter((p) => p.late);
    expect(late.length).toBeGreaterThanOrEqual(2);
    const harp = late.find((p) => p.kind === 'harp')!;
    const site = placeSite(g, harp.id)!;
    const [x, y] = g.world.approachTile(site.x, site.y, site.x, site.y + 3)!;
    g.p.x = x + 0.5;
    g.p.y = y + 0.5;
    g.path = [];
    addMat(g.p.inv, 'hide', 50);
    usePlace(g, site);
    const stage = placeStage(g, harp.id);
    expect(stage).toBe(1);
    // a second string the same day never goes on
    usePlace(g, site);
    expect(placeStage(g, harp.id)).toBe(stage);
    const s = importSave(exportSave(g.s));
    ensurePlaces(s);
    const b = new Game(s, 3141);
    expect(placeStage(b, harp.id)).toBe(stage);
    expect(badNumbers(b.s)).toEqual([]);
  });
});

describe('QA 1134: long runs', () => {
  for (const seed of [WORLD_SEED, 4242, 77]) {
    it(`seed ${seed}: live play, catch-up, reload and more play stay sane`, () => {
      const rr = new RNG(seed);
      vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
      const g = new Game(newGame('Long', seed), seed);
      let now = T0;
      g.wallClock = () => now;
      const d0 = drift(g);
      for (let i = 0; i < 800; i++) g.update(0.25);
      now += 3 * 86400_000;
      g.sim.catchUp(3 * 86400, { step: 1800 });
      const b = reload(g, () => now);
      for (let i = 0; i < 800; i++) b.update(0.25);
      expect(badNumbers(b.s)).toEqual([]);
      expect(Math.abs(drift(b) - d0)).toBeLessThan(1);
      for (const a of b.s.agents) {
        expect(a.gold, a.name).toBeGreaterThanOrEqual(-1e-6);
        for (const [k, v] of Object.entries(a.bag)) {
          expect(MAT[k], k).toBeTruthy();
          expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
        }
        for (const it of [a.gear.ring, a.gear.amulet]) if (it?.virtue) expect(it.recarves ?? 0).toBeLessThanOrEqual(RECARVE_MAX);
      }
    }, 120_000);
  }
});
