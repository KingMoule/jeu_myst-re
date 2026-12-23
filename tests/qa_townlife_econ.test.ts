// QA, slice B2 of the starting town, part 2: gold, the adventurers and the evenings on the whole (docs/design/town/people.md §8, §10).
import { describe, expect, it } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { MARK_IDS, MARKS, POT_TAKES } from '../src/data/townsfolk';
import type { Game } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { carriedRow, parcelTake, sendParcel } from '../src/game/parcels';
import type { Folk } from '../src/game/realm/folk';
import type { Body } from '../src/game/realm/folkkit';
import { insideTown, townOf } from '../src/game/realm/town';
import { prepareTown, townTick } from '../src/game/realm/townview';
import { DUSK_AT } from '../src/game/realm/townsfolk';
import { realmDay } from '../src/game/ruins';
import { holdSupper, noteGiver, serveSupper } from '../src/game/supper';
import { talliesLeft, tallyTake } from '../src/game/tally';
import { BOWL, PARCEL_LIFE, POT_KEPT, SUPPER_SEATS, residentsTown, townWire, type ParcelSave } from '../src/game/townkit';
import { folkPot, markGive, newTown, potEat } from '../src/game/townwork';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import type { AgentState } from '../src/game/state';
import { peopled } from './r2live-kit';

const DT = 0.05;
const rows = (g: Game) => g.s.town?.parcels ?? [];
/** Every coin (the fees Kit holds too) less the books: it never moves. */
const rest = (g: Game) => {
  const { gin, gout } = ledgerTotals(g.s);
  return moneySupply(g.s, g) - gin + gout; // (the fees on their way are in it)
};
/** The whole population, a player of level 40 by the well, the wall clock going on with the realm's, `phase` of the day's round at the start. */
function live(phase = 0, near = true, folk = 320) {
  const g = peopled(folk);
  const from = g.now;
  g.wallClock = () => (20_000 + phase) * DAY_CYCLE_MS + (g.now - from) * 1000;
  prepareTown(g);
  g.p.xp.combat = xpForLevel(40);
  const h = residentsTown(g)!;
  const well = () => void ([g.p.x, g.p.y] = near ? [h.x + 0.5, h.y + 6.5] : [8.5, 8.5]);
  well();
  const run = (seconds: number, done: () => boolean = () => false) => {
    for (let i = 0; i < seconds / DT && !done(); i++) {
      g.p.hp = 1e9;
      g.update(DT);
      townTick(g);
    }
  };
  return { g, h, run, well, f: g.sim.folk as Folk };
}
/** Somebody of the realm hands Kit a parcel. */
function sent(g: Game, k: number): ParcelSave {
  // (one in three has something to send, by the minute; how many are online follows the hour of this machine's time zone:
  // when those of this minute have all sent, the next minute has others)
  for (let wait = 0; wait < 15; wait++, g.s.time += 60) {
    const on = g.sim.online().filter((a) => a.gold >= 600);
    for (let i = 0; i < on.length; i++) if (sendParcel(g, on[(k * 7 + i) % on.length], townWire(g).posts!)) return rows(g)[rows(g).length - 1];
  }
  throw new Error('nobody sends');
}

describe('gold', () => {
  it('a hundred parcels among the whole population (brought, late, the carrier killed, the sender gone): every coin is in a purse, a row or the ledger', () => {
    const { g, run, well } = live();
    const before = rest(g);
    const { posts } = townWire(g);
    let bags = 0;
    let lost = 0;
    for (let k = 0; k < 100; k++) {
      const row = sent(g, k);
      const fate = k % 5; // 0 brought, 1 late with Kit, 2 brought by one who died, 3 brought, its sender gone, 4 late in hand, its sender gone
      if (fate !== 1) {
        if (g.p.town?.parcel) g.p.town.parcel.n = 0; // (as on another day)
        expect(parcelTake(g, row.id)).toBe('ok');
      }
      if (fate >= 3) (g.sim as unknown as { removeAgent(a: AgentState): void }).removeAgent(g.sim.byId(row.by)!);
      if (fate === 2) g.playerDie('a boar');
      if (fate === 1 || fate === 4) row.at -= PARCEL_LIFE;
      else {
        [, , g.p.x, g.p.y] = posts!.find((p) => p[0] === row.to)!;
        // (somebody stands by the post: a bag for the way home)
        const by = fate === 0 && g.sim.online().find((a) => a.gold >= 600 && a.id !== row.by);
        if (by) [by.x, by.y] = [g.p.x, g.p.y];
      }
      if (fate === 4) lost += row.gold;
      run(1.1);
      expect(rows(g).some((p) => p.id === row.id)).toBe(false);
      if (carriedRow(g)) bags++;
      well();
      run(1.1);
      expect(carriedRow(g)).toBeUndefined();
      expect(Math.abs(rest(g) - before), `parcel ${k}`).toBeLessThan(0.01);
    }
    expect(g.s.ledger.goldIn).not.toHaveProperty('parcels');
    expect(g.s.ledger.goldOut.parcels).toBe(lost);
    expect(bags).toBeGreaterThanOrEqual(15);
  }, 60_000);

  // history.ts `moneySupply` is "every coin in the realm" (Realm > Economy, the snapshots, the Chronicle): what Kit holds is not in it.
  it("the realm's count of its coin has the parcels' fees in it", () => {
    const { g } = live();
    const before = moneySupply(g.s, g);
    const row = sent(g, 0);
    expect(row.gold).toBeGreaterThan(40);
    expect(moneySupply(g.s, g)).toBeCloseTo(before, 6);
  });
});

describe('an evening', () => {
  it('a full table: the twelve called come and sit, each on a tile of their own; after it all are back at something, and nobody stands still on the way', () => {
    const { g, f, h, run } = live(DUSK_AT - 200 / 2160);
    const shape = townOf('brindlehollow')!;
    const inside = (a: AgentState) => insideTown(shape, Math.floor(a.x) - h.x, Math.floor(a.y) - h.y);
    const before = rest(g);
    run(190);
    const town = (g.s.town ??= newTown());
    town.pot.pts = (POT_KEPT + 5) * BOWL;
    for (const a of g.sim.online().filter(inside).slice(0, 20)) noteGiver(town, a.id, a.name);
    const gave = town.supper!.givers.length;
    run(30, () => !!townWire(g).supper);
    const seats = (f as unknown as { guest: WeakMap<Body, unknown> }).guest;
    const guests = () => [...f.bodies].filter(([, b]) => seats.has(b));
    let most: [number, number, number] = [0, 0, 0];
    const still = new Map<string, [number, number, number]>();
    let stuck = 0;
    const watch = () => {
      const sat = guests().filter(([, b]) => b.phase === 'work');
      if (sat.length > most[0]) most = [sat.length, new Set(sat.map(([, b]) => `${b.x},${b.y}`)).size, Math.round(g.now - townWire(g).supper!.at)];
      for (const [id, b] of guests()) {
        const a = g.sim.byId(id)!;
        const was = still.get(id);
        if (b.phase !== 'go' || !was || Math.hypot(was[0] - a.x, was[1] - a.y) > 0.5) still.set(id, [a.x, a.y, g.now]);
        else if (g.now - was[2] > 20) stuck++;
      }
    };
    for (let s = 0; s < 290; s++) run(1), watch();
    expect(most[0]).toBeGreaterThanOrEqual(Math.min(gave, SUPPER_SEATS) * 0.6);
    expect(most[1]).toBe(most[0]);
    expect(stuck).toBe(0);
    run(40);
    expect(guests()).toEqual([]);
    expect(Math.abs(rest(g) - before)).toBeLessThan(0.01);
  }, 60_000);

  it('nobody in the town to see it: no parcel is sent, nothing given, no table laid', () => {
    const { g, run } = live(DUSK_AT - 300 / 2160, false);
    run(480);
    expect(g.s.town).toBeUndefined();
    expect(townWire(g).supper ?? { look: 0, names: [] }).toMatchObject({ look: 0, names: [] });
  }, 30_000);
});

describe('a week of evenings', () => {
  // Measured on the realm of 320, a player in town two hours a day for a week: 16 to 46 gifts a visit, and 20 suppers of 21 full.
  // Adventurers eat only while more than POT_KEPT (20) bowls are left, and 20 bowls are a full evening: it never goes down again.
  it('is not always full: with a player there and few gifts, a half or a thin supper comes again after the first full one', () => {
    const g = peopled(8);
    const town = (g.s.town = newTown());
    const mine = {};
    town.pot.pts = POT_KEPT * BOWL;
    const looks: number[] = [];
    for (let day = 0; day < 7; day++) {
      potEat(town, mine, day);
      for (let k = 0; k < 3; k++) {
        for (let i = 0; i < 5; i++) folkPot(town, POT_TAKES[0], 2, `Giver ${i}`);
        looks.push(holdSupper(g, day * 40 + k, g.now)!.look);
        serveSupper(g, { x: 0, y: 0 });
      }
    }
    expect(looks.slice(1).filter((l) => l < 2)).not.toEqual([]);
  });
});

describe('a realm that slept three days', () => {
  it('late parcels go back once, one tally waits beside the one that runs, the marks have worn one day, the pot is as it was', () => {
    const { g, run } = live(0, true, 80); // (fewer: the sleep is the slow part)
    const town = (g.s.town = newTown());
    town.pot.pts = 300;
    run(61);
    for (const id of MARK_IDS) markGive(town, id, 999, 'Wick', false, realmDay(g.now));
    const rowsOf = [sent(g, 0), sent(g, 1), sent(g, 2)];
    expect(parcelTake(g, rowsOf[0].id)).toBe('ok');
    const before = rest(g);
    const pot = town.pot.pts;
    g.sim.catchUp(3 * 86_400, { maxSeconds: 3 * 86_400 });
    expect(rows(g)).toHaveLength(3);
    const purses = rowsOf.map((r) => g.sim.byId(r.by)?.gold);
    const out = g.s.ledger.goldOut.parcels ?? 0;
    run(0.05);
    expect(rows(g)).toEqual([]);
    const back = rowsOf.map((r, i) => (purses[i] === undefined ? r.gold : g.sim.byId(r.by)!.gold - purses[i]!));
    expect(back.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(g.s.ledger.goldOut.parcels ?? 0).toBe(out + rowsOf.reduce((n, r, i) => n + (purses[i] === undefined ? r.gold : 0), 0));
    expect(rest(g)).toBeCloseTo(before, 2);
    expect(talliesLeft(g, g.now)).toBe(1); // (never asked: one)
    expect(tallyTake(g)).toBe('ok');
    g.s.time += 3 * 86_400;
    expect(talliesLeft(g, g.now)).toBe(1); // (and the one that runs)
    run(61);
    expect(town.pot.pts).toBeGreaterThanOrEqual(pot);
    for (const id of MARK_IDS) expect(town.marks[id].pts).toBeGreaterThanOrEqual(MARKS[id].whole * (1 - 2 / 30) - 1e-6);
  }, 60_000);
});
