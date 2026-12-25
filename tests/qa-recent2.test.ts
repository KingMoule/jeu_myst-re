import { afterEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { EVASION_CAP, MAT } from '../src/data/items';
import { LEATHER_PATTERN, PACKS } from '../src/data/leather';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { aloft, leaping } from '../src/game/behaviors';
import { CARAVAN_REF, activeCaravan, caravanRuntime, slotStart, toStockade } from '../src/game/caravans';
import { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { addMat, countMat } from '../src/game/inventory';
import { makeLeather } from '../src/game/leatherwork';
import { ROADCAMP_REF, campRuntime, roadCamps } from '../src/game/roadcamps';
import { exportSave, importSave, migrate, newGame } from '../src/game/save';
import { INV_SIZE } from '../src/game/state';
import { DAY_CYCLE_MS } from '../src/render/daylight';

// QA (recent 2): Leatherwork's Evasion and packs, road camps, caravans to the stockade, the croft; saves, offline
// catch-ups (also in the middle of a session) and long runs across several worlds.

afterEach(() => vi.restoreAllMocks());

/** Pin Math.random and the wall clock (a dusk, so road camps can be pitched). */
const DUSK = 1_797_000_000_000 - (1_797_000_000_000 % DAY_CYCLE_MS) + 0.63 * DAY_CYCLE_MS;
function pin(seed: number, clock = DUSK) {
  const rr = new RNG(seed);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(clock);
}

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

/** Everyone and everything standing somewhere they can stand (a leaper or a swooper in the air excepted). */
function offGround(g: Game): string[] {
  const out: string[] = [];
  for (const a of g.s.agents) if (!g.world.walkable(Math.floor(a.x), Math.floor(a.y))) out.push(`agent ${a.name} ${a.x.toFixed(1)},${a.y.toFixed(1)}`);
  for (const m of g.monsters) if (!m.dead && !leaping(m) && !aloft(m) && !g.world.walkable(Math.floor(m.x), Math.floor(m.y))) out.push(`monster ${m.def.id} ${m.x.toFixed(1)},${m.y.toFixed(1)}`);
  return out;
}

function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  expect(g.p.gold).toBeGreaterThanOrEqual(-1e-6);
  for (const a of g.s.agents) {
    expect(a.gold, a.name).toBeGreaterThanOrEqual(-1e-6);
    for (const [k, v] of Object.entries(a.bag)) {
      expect(MAT[k], k).toBeTruthy();
      expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
    }
  }
  expect(offGround(g)).toEqual([]);
}

/** A jerkin with Evasion, worn. */
function wearJerkin(g: Game, rarity: 1 | 2 | 3 = 2) {
  const it = makeLeather(new RNG(5), LEATHER_PATTERN.tan_jerkin_1, 40, rarity, 'Tan');
  expect(it.affixes[0].stat).toBe('evasion');
  return it;
}

describe('QA recent 2: Evasion', () => {
  it('the player slips about the jerkin\'s share of blows, never more than the cap, and none without one', () => {
    pin(1);
    const g = new Game(newGame('Ev', 501), 501);
    const hits = (n: number) => {
      let missed = 0;
      for (let i = 0; i < n; i++) {
        g.p.hp = 1e9;
        g.invuln = 0;
        const before = g.p.hp;
        g.hurtPlayer(10, 1, 'a test');
        if (g.p.hp === before) missed++;
      }
      return missed / n;
    };
    expect(g.stats.evasion ?? 0).toBe(0);
    expect(hits(400)).toBe(0);
    g.p.equip.chest = wearJerkin(g);
    g.recalc();
    const ev = g.stats.evasion!;
    expect(ev).toBeGreaterThan(0);
    expect(ev).toBeLessThanOrEqual(EVASION_CAP);
    expect(Math.abs(hits(3000) - ev / 100)).toBeLessThan(0.04);
    // a stat past the cap is held to it
    g.stats.evasion = 90;
    expect(Math.abs(hits(3000) - EVASION_CAP / 100)).toBeLessThan(0.04);
  });

  it('an adventurer in a jerkin slips blows too; one without never does', () => {
    pin(2);
    const g = new Game(newGame('Ev', 502), 502);
    const [a, b] = g.s.agents;
    for (const x of [a, b]) {
      x.online = true;
      x.xp.combat = xpForLevel(20);
    }
    a.gear.chest = wearJerkin(g);
    for (const x of [a, b]) (g.sim as any).restat(x);
    expect(g.sim.stats(a).evasion).toBeGreaterThan(0);
    const m = g.monsters.find((x) => !x.dead)!;
    const rate = (x: typeof a) => {
      let missed = 0;
      for (let i = 0; i < 1500; i++) {
        x.hp = 1e9;
        g.sim.hurtAgent(x.id, 5, m);
        if (x.hp === 1e9) missed++;
      }
      return missed / 1500;
    };
    expect(rate(b)).toBe(0);
    expect(Math.abs(rate(a) - g.sim.stats(a).evasion! / 100)).toBeLessThan(0.05);
  });
});

describe('QA recent 2: bags past 40', () => {
  it('every pack sewn in turn: 72 slots that fill, overflow to the mailbox, sort and survive save and load', () => {
    pin(3);
    const g = new Game(newGame('Bags', 503), 503);
    const st = g.world.station('tannery');
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
    g.path = [];
    g.p.xp.leatherwork = xpForLevel(60);
    g.invuln = 1e9;
    for (const p of PACKS) {
      g.p.inv = [...g.p.inv.map(() => null)];
      for (const i of RECIPE[p.id].inputs) addMat(g.p.stash, i.id, i.qty * 2);
      for (const i of RECIPE[p.id].inputs) addMat(g.p.inv, i.id, i.qty);
      g.craftStart(p.id, 3);
      for (let k = 0; k < 4000 && g.action; k++) {
        for (const m of g.monsters) m.dead = true;
        g.update(0.05);
      }
      expect(g.p.inv.length, p.id).toBe(p.bags);
    }
    const full = PACKS[PACKS.length - 1].bags;
    expect(full).toBeGreaterThan(INV_SIZE);
    // fill every slot with distinct gear, then nothing more fits
    for (let i = 0; i < full; i++) g.p.inv[i] = { kind: 'item', item: wearJerkin(g, 1) };
    expect(addMat(g.p.inv, 'log_pine', 3)).toBe(3);
    // round trip through the export string and a migrate
    const back = new Game(importSave(exportSave(g.s)), 503);
    expect(back.p.inv.length).toBe(full);
    expect(back.p.inv.every(Boolean)).toBe(true);
    const again = new Game(migrate(JSON.parse(JSON.stringify(back.s))), 503);
    expect(again.p.inv.length).toBe(full);
    // empty the tail: the last slots take materials like the first
    for (let i = 0; i < full; i++) again.p.inv[i] = null;
    again.p.inv[0] = { kind: 'item', item: wearJerkin(again, 1) };
    expect(addMat(again.p.inv, 'hide', 5)).toBe(0);
    expect(countMat(again.p.inv, 'hide')).toBe(5);
  });
});

describe('QA recent 2: catch-ups', () => {
  for (const seed of [1, 77]) {
    it(`seed ${seed}: a catch-up in the middle of a session leaves no stale walk (nobody cuts through walls after it)`, () => {
      pin(seed);
      const g = new Game(newGame('Mid', seed), seed);
      for (let i = 0; i < 600; i++) g.update(0.25);
      g.sim.catchUp(3600);
      for (const a of g.s.agents) expect(g.sim.rt.get(a.id)?.path.length ?? 0, a.name).toBe(0);
      const bad = new Set<string>();
      for (let i = 0; i < 240; i++) {
        g.update(0.25);
        for (const s of offGround(g)) bad.add(s.split(' ').slice(0, 2).join(' '));
      }
      expect([...bad]).toEqual([]);
    }, 20000);
  }

  it('saved with a caravan rolling and camps lit, back two days later: a sane realm, gold accounted for', () => {
    // nine wagons in ten find an escort (256 of 280 worlds), so one of three worlds has one whatever moved the rolls
    let seed = 4242;
    let g!: Game;
    let rolled = false;
    while (!rolled && seed < 4245) {
      pin(++seed);
      g = new Game(newGame('Away', seed), seed);
      g.sim.catchUp(2 * 3600, { step: 1200 });
      // the clock just before a stockade-bound caravan
      let slot = Math.floor(g.now / 1800) + 2;
      while (!toStockade(g.world, slot)) slot++;
      g.s.time = slotStart(g.s.seed, slot) - 10;
      caravanRuntime(g).done = slot - 1;
      g.invuln = 1e9;
      for (let i = 0; i < 1600 && !rolled; i++) {
        g.update(0.25);
        const cv = activeCaravan(g);
        if (cv) {
          g.p.x = cv.x;
          g.p.y = cv.y + 1;
          rolled = g.s.agents.some((a) => a.task.ref === CARAVAN_REF);
        }
      }
    }
    expect(rolled, 'a caravan under way with escorts').toBe(true);
    for (let i = 0; i < 200; i++) g.update(0.25);
    const d0 = drift(g);
    const text = exportSave(g.s);
    // the tab goes to the background with the wagon on the road, and comes back two hours later
    g.sim.catchUp(7200, { step: 1200 });
    expect(activeCaravan(g)).toBeNull();
    for (let i = 0; i < 300; i++) g.update(0.25);
    sane(g);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1);
    const back = new Game(importSave(text), seed);
    // nobody keeps a camp or a wagon that did not come back with the save once the realm has run
    back.sim.catchUp(2 * 86400, { step: 3600 });
    sane(back);
    expect(Math.abs(drift(back) - d0)).toBeLessThan(1);
    for (let i = 0; i < 600; i++) back.update(0.25);
    sane(back);
    expect(Math.abs(drift(back) - d0)).toBeLessThan(1);
    const camps = new Set(roadCamps(back).flatMap((c) => c.members));
    for (const a of back.s.agents) {
      if (a.task.ref === CARAVAN_REF) expect(activeCaravan(back), a.name).toBeTruthy();
      if (a.task.ref === ROADCAMP_REF) expect(camps.has(a.id), a.name).toBe(true);
    }
    expect(campRuntime(back)).toBeTruthy();
  }, 30000);
});

describe('QA recent 2: long runs', () => {
  for (const seed of [31337]) {
    it(`seed ${seed}: a long dusk-to-night run with camps; no agent or monster on unwalkable ground`, () => {
      pin(seed);
      const g = new Game(newGame('Long', seed), seed);
      g.p.hp = 1e9;
      const bad = new Set<string>();
      for (let t = 0; t < 600; t++) {
        for (let i = 0; i < 6; i++) {
          g.p.hp = 1e9;
          g.update(0.25);
        }
        for (const s of offGround(g)) bad.add(s.split(' ').slice(0, 2).join(' '));
      }
      expect([...bad]).toEqual([]);
      expect(badNumbers(g.s)).toEqual([]);
    }, 20000);
  }
});
