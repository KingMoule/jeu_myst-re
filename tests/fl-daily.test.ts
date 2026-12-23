// Ticket A, the daily places. docs/design/first-lands.md §2, §5
import { describe, expect, it } from 'vitest';
import { BOWL_FINDS, GAUGE_LOADS } from '../src/data/firstlands';
import { mine } from '../src/game/actor';
import { landAct, landCard, landPlate } from '../src/game/firstlands';
import { rowsShown } from '../src/game/firstlands/daily';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { mailboxOf } from '../src/game/mail';
import { ensurePlaces, usePlace } from '../src/game/places';
import { RUIN_DAY } from '../src/game/ruins';
import { peopled } from './r2live-kit';

function player() {
  const g = peopled(0);
  g.monsters.length = 0;
  g.p.inv.fill(null);
  const heard: string[] = [];
  g.on('toast', (t: string) => heard.push(t));
  return { g, heard };
}
function standBy(g: Game, id: string) {
  const at = g.world.placeSpot!(id, true)!;
  g.p.x = at.x + 0.5;
  g.p.y = at.y + 1.5;
  g.world.follow?.(g.p.x, g.p.y, 99);
  return g.world.places.find((p) => p.id === id)!;
}
const row = (g: Game, id: string, act: string) => landCard(g, id)!.acts.find((a) => a.act === act)!;
const nextDay = (g: Game) => (g.s.time += RUIN_DAY);

describe('Ticket A, the daily places', () => {
  it('the gauge: 10 or 20 logs from its card, Light Load for 15 or 30 minutes, once a realm day; walking is 8% faster while it lasts', () => {
    for (const { act, qty, dur } of GAUGE_LOADS) {
      const { g } = player();
      standBy(g, 'fl_gauge');
      g.recalc();
      const speed = g.stats.moveSpeed;
      addMat(g.p.inv, 'log_pine', 50);
      expect(landAct(g, 'fl_gauge', act)).toBe(true);
      expect(countMat(g.p.inv, 'log_pine')).toBe(50 - qty);
      expect(g.p.tonics).toContainEqual({ id: 'boon_lightload', until: g.now + dur });
      expect(g.stats.moveSpeed).toBe(speed + 8);
      expect(g.s.ledger.matOut!.firstlands).toBeGreaterThan(0);
      for (const l of GAUGE_LOADS) expect(landAct(g, 'fl_gauge', l.act)).toMatch(/light already/);
      expect(landPlate(g, 'fl_gauge')!.spent).toBe(true);
      g.s.time += dur + 1;
      g.recalc();
      expect(g.stats.moveSpeed).toBe(speed);
      nextDay(g);
      expect(row(g, 'fl_gauge', act).why).toBeUndefined();
    }
  });

  it("the bowl: a click washes it, one find by the player's own day, the same if asked twice, once a realm day", () => {
    const { g, heard } = player();
    const site = standBy(g, 'fl_bowl');
    const seen = new Set<string>();
    for (let day = 0; day < 40; day++) {
      const gold = g.p.gold;
      g.p.inv.fill(null);
      expect(usePlace(g, site)).toBe('land');
      const found = heard.at(-1)!;
      expect(found).toMatch(/Under the silt/);
      const stack = g.p.inv.find((s) => s);
      const id = stack?.kind === 'mat' ? stack.id : undefined;
      const n = id ? countMat(g.p.inv, id) : g.p.gold - gold;
      const def = BOWL_FINDS.find((f) => f.id === id)!;
      expect(n).toBeGreaterThanOrEqual(def.qty[0]);
      expect(n).toBeLessThanOrEqual(def.qty[1]);
      seen.add(id ?? 'gold');
      // once a day
      expect(usePlace(g, site)).toBe('done');
      expect(heard.at(-1)).toBe('Clean, for now.');
      // the same day asked again finds the same
      delete mine(g).places!.d.fl_bowl;
      usePlace(g, site);
      expect(heard.at(-1)).toBe(found);
      nextDay(g);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it('the rows: pull gives 2; a seed put back gives one more the next day, 5 at most; pulled without giving, 2 again', () => {
    const { g } = player();
    standBy(g, 'fl_rows');
    addMat(g.p.inv, 'seed_hearthroot', 10);
    const crop = () => countMat(g.p.inv, 'crop_hearthroot');
    const pull = () => {
      const had = crop();
      expect(landAct(g, 'fl_rows', 'pull')).toBe(true);
      return crop() - had;
    };
    expect(landAct(g, 'fl_rows', 'seed')).toMatch(/Pull some first/);
    for (const n of [2, 3, 4, 5, 5]) {
      expect(pull()).toBe(n);
      expect(landAct(g, 'fl_rows', 'pull')).toMatch(/today/);
      expect(landPlate(g, 'fl_rows')!.spent).toBe(false);
      expect(landAct(g, 'fl_rows', 'seed')).toBe(true);
      expect(landAct(g, 'fl_rows', 'seed')).toMatch(/enough/);
      expect(landPlate(g, 'fl_rows')!.spent).toBe(true);
      // the save keeps what grows
      ensurePlaces(mine(g));
      nextDay(g);
    }
    expect(countMat(g.p.inv, 'seed_hearthroot')).toBe(5);
    expect(pull()).toBe(5);
    // what the row shows: never the owed mark
    expect(rowsShown(g)).toBe(5);
    ensurePlaces(mine(g));
    nextDay(g);
    expect(rowsShown(g)).toBe(2);
    // too late for yesterday's seed
    expect(landAct(g, 'fl_rows', 'seed')).toMatch(/Pull some first/);
    expect(pull()).toBe(2);
  });

  it('bags full: nothing is lost (the mailbox)', () => {
    const { g } = player();
    standBy(g, 'fl_rows');
    for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] = { kind: 'mat', id: 'ore_iron', qty: 1e9 };
    expect(landAct(g, 'fl_rows', 'pull')).toBe(true);
    expect(mailboxOf(g).mats.crop_hearthroot).toBe(2);
  });

  it("a card's first click takes nothing; a row that cannot be pressed says why", () => {
    const { g } = player();
    addMat(g.p.inv, 'log_pine', 9);
    addMat(g.p.inv, 'seed_hearthroot', 1);
    for (const id of ['fl_gauge', 'fl_rows']) expect(usePlace(g, standBy(g, id))).toBe('card');
    expect([countMat(g.p.inv, 'log_pine'), countMat(g.p.inv, 'seed_hearthroot'), countMat(g.p.inv, 'crop_hearthroot')]).toEqual([9, 1, 0]);
    standBy(g, 'fl_gauge');
    expect(row(g, 'fl_gauge', 'load10').why).toBe('Not a load yet. The notch says ten.');
    expect(row(g, 'fl_gauge', 'load20').why).toBe('Not a load yet. The notch says twenty.');
    expect(landAct(g, 'fl_gauge', 'load10')).toMatch(/Not a load/);
    expect(countMat(g.p.inv, 'log_pine')).toBe(9);
    standBy(g, 'fl_rows');
    g.p.inv.fill(null);
    expect(landAct(g, 'fl_rows', 'pull')).toBe(true);
    expect(row(g, 'fl_rows', 'seed').why).toMatch(/carry no/);
  });
});
