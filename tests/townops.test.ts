// The residents' ops (docs/design/town/people.md §7, ticket P10), run as the server runs them (arguments, place, then the
// op), with the arguments the cards give; and the click on a resident.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { MARKS, TOWNSFOLK, type MarkId, type SeatId } from '../src/data/townsfolk';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { repOf } from '../src/game/contracts';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { ensureNeeds } from '../src/game/needs';
import { MARKET_TAX } from '../src/game/market';
import { OPS, REFUSAL, opArgs, opAt, type OpDef, type OpName } from '../src/game/ops';
import { DAWN_AT, NIGHT_AT, whereIs } from '../src/game/realm/townsfolk';
import { townOf } from '../src/game/realm/town';
import { maxDurability, playerRepairCost, playerRepairables } from '../src/game/repair';
import { realmDay } from '../src/game/ruins';
import { newGame } from '../src/game/save';
import { seasonAt } from '../src/game/seasons';
import { townAnswer } from '../src/game/townanswers';
import { markRow } from '../src/game/townanswers/common';
import { BOWL, setTownWire, type CardAct } from '../src/game/townkit';
import { newTown } from '../src/game/townwork';
import { peopled } from './r2live-kit';

/** The first wall-clock time from the kit's own at which the town's day stands at `phase`. */
const atPhase = (phase: number): number => {
  const from = 1_800_000_000_000;
  return from + Math.round(((phase - dayPhase(from) + 1) % 1) * DAY_CYCLE_MS);
};
const NOON = atPhase((DAWN_AT + 0.3) % 1);
/** Well into the night: whoever goes home is in. */
const NIGHT = atPhase(NIGHT_AT + 0.15);

/** The capital at noon, a quiet book, empty bags. */
function town() {
  const g = peopled(3);
  g.monsters.length = 0;
  g.wallClock = () => NOON;
  g.s.market.orders = [];
  g.s.contracts.open = [];
  ensureNeeds(g.s).open = [];
  g.p.inv.fill(null);
  g.p.stash.fill(null);
  g.p.equip = {};
  g.p.gold = 1000;
  const t = g.world.towns![0];
  const station = (seat: SeatId) => g.world.stations.find((s) => s.id === TOWNSFOLK[seat].station && Math.hypot(s.x - t.x, s.y - t.y) < 60)!;
  /** Where a seat's first body stands on the map now (null: home). */
  const person = (seat: SeatId) => {
    const w = whereIs(townOf(t.plan.hub)!, TOWNSFOLK[seat].bodies[0].key, g.wallClock(), seasonAt(g.now).def.id);
    return w.home ? null : { x: t.x + w.x + 0.5, y: t.y + w.y + 0.5 };
  };
  const stand = (x: number, y: number) => void ([g.p.x, g.p.y] = [x, y]);
  const atStation = (seat: SeatId) => stand(station(seat).x + 0.5, station(seat).y + 0.5);
  const atPerson = (seat: SeatId) => stand(person(seat)!.x, person(seat)!.y);
  const bid = (id: number, mat: string, price: number, qty: number, owner = 'a1') => void g.s.market.orders.push({ id, owner, side: 'buy', mat, price, qty, created: g.now });
  const ask = (id: number, mat: string, price: number, qty: number, owner = 'a1') => void g.s.market.orders.push({ id, owner, side: 'sell', mat, price, qty, created: g.now });
  return { g, t, station, person, stand, atStation, atPerson, bid, ask };
}

/** As server/realm.ts `runOp`: null when done, else the refusal code. */
function op(g: Game, name: OpName, ...raw: unknown[]): string | null {
  const def = OPS[name] as OpDef;
  const args = opArgs(def, raw, g);
  if (!args) return 'bad';
  if (!opAt(def, g)) return 'range';
  return def.ok!(def.run(g, ...args));
}
/** What a card's button sends. */
const press = (g: Game, act: CardAct) => op(g, act.op as OpName, ...act.args);
const button = (g: Game, seat: SeatId, name: string): CardAct => townAnswer(g, seat, g.now).rows.find((r) => r.act?.op === name)!.act!;

/** Everything an op could move for this player. */
const held = (g: Game) => JSON.stringify([g.p.gold, g.p.inv, g.p.stash, g.p.equip, g.p.town ?? null, g.p.tonics ?? [], g.s.town ?? null, g.s.market.orders, g.s.ledger]);

/** All the gold there is: the player's, the adventurers', the book's escrow and what the tax took. */
const allGold = (g: Game) => g.p.gold + g.s.agents.reduce((n, a) => n + a.gold, 0) + g.s.market.orders.reduce((n, o) => n + (o.side === 'buy' ? o.price * o.qty : 0), 0) + g.s.market.taxCollected;

/** What each op needs in the bags, the Vault and the book to be done, and the arguments its card gives. */
const STAGED: { name: OpName; seat: SeatId; set: (k: ReturnType<typeof town>) => unknown[] }[] = [
  { name: 'townSell', seat: 'trader', set: ({ g, bid }) => (bid(1, 'ore_copper', 9, 5), addMat(g.p.inv, 'ore_copper', 5), ['ore_copper', 5, 9]) },
  { name: 'townFetch', seat: 'vault_clerk', set: ({ g }) => (addMat(g.p.stash, 'ore_copper', 6), ['ore_copper', 6]) },
  { name: 'townBelt', seat: 'apothecary', set: ({ ask }) => (ask(1, 'pot_heal_1', MAT.pot_heal_1.baseValue, 3), [MAT.pot_heal_1.baseValue * 3]) },
  { name: 'townRepair', seat: 'smith', set: ({ g }) => ((g.p.equip.weapon = { ...makeItem(new RNG(1), 'sword', 1, 5, 0), dur: 1 }), [playerRepairCost(g, playerRepairables(g))]) },
  { name: 'potGive', seat: 'innkeeper', set: ({ g }) => (addMat(g.p.inv, 'fish_minnow', 4), ['fish_minnow', 4]) },
  { name: 'potEat', seat: 'innkeeper', set: ({ g }) => (((g.s.town = newTown()).pot.pts = BOWL), []) },
  { name: 'markGive', seat: 'smith', set: ({ g }) => (addMat(g.p.inv, 'bar_iron', 3), ['gate', 3]) },
];

describe('the ops', () => {
  it('each from the card, at the person', () => {
    const { g, atPerson, bid, ask } = town();
    bid(1, 'ore_copper', 9, 5);
    addMat(g.p.inv, 'ore_copper', 5);
    atPerson('trader');
    expect(press(g, button(g, 'trader', 'townSell'))).toBeNull();
    expect([countMat(g.p.inv, 'ore_copper'), g.p.gold]).toEqual([0, 1000 + 45 * (1 - MARKET_TAX)]);

    addMat(g.p.stash, 'ore_copper', 6);
    atPerson('vault_clerk');
    expect(op(g, 'townFetch', 'ore_copper', 6)).toBeNull();
    expect([countMat(g.p.inv, 'ore_copper'), countMat(g.p.stash, 'ore_copper')]).toEqual([6, 0]);

    const price = MAT.pot_heal_1.baseValue;
    ask(2, 'pot_heal_1', price, 3);
    atPerson('apothecary');
    const gold = g.p.gold;
    expect(press(g, button(g, 'apothecary', 'townBelt'))).toBeNull();
    expect([countMat(g.p.inv, 'pot_heal_1'), gold - g.p.gold]).toEqual([3, price * 3]);

    const sword = makeItem(new RNG(1), 'sword', 1, 5, 0);
    g.p.equip.weapon = { ...sword, dur: 1 };
    atPerson('smith');
    expect(press(g, button(g, 'smith', 'townRepair'))).toBeNull();
    expect(g.p.equip.weapon.dur ?? maxDurability(sword)).toBe(maxDurability(sword));

    g.p.inv.fill(null);
    addMat(g.p.inv, 'fish_minnow', 40);
    atPerson('innkeeper');
    expect(press(g, button(g, 'innkeeper', 'potGive'))).toBeNull();
    const pts = 10 * MAT.fish_minnow.baseValue;
    expect([g.s.town!.pot.pts, countMat(g.p.inv, 'fish_minnow'), g.s.ledger.matOut!.pot]).toEqual([pts, 30, pts]);
    g.s.town!.pot.pts = 2 * BOWL;
    expect(op(g, 'potEat')).toBeNull();
    expect(g.s.town!.pot.pts).toBe(BOWL);
    expect(g.p.town).toEqual({ bowl: realmDay(g.now) });
    expect(g.p.tonics).toEqual([{ id: 'boon_commonpot', until: g.now + 1200 }]);
    expect(op(g, 'potEat')).toBe('had');

    addMat(g.p.inv, 'bar_iron', 3);
    atPerson('smith');
    setTownWire(g, { beasts: [], pot: [0, []], marks: [['gate', 0, 0, []]], heads: 0, news: [], fair: {} });
    expect(press(g, markRow(g, 'gate')!.act!)).toBeNull();
    expect([g.s.town!.marks.gate.pts, countMat(g.p.inv, 'bar_iron')]).toEqual([3, 0]);
  });

  it('each at the station by night, everyone home', () => {
    for (const { name, seat, set } of STAGED) {
      const k = town();
      k.g.wallClock = () => NIGHT;
      // (Ressa stays up at her Hearth; the others of these seats are in)
      if (seat !== 'innkeeper') expect(k.person(seat), seat).toBeNull();
      const args = set(k);
      k.atStation(seat);
      expect(op(k.g, name, ...args), name).toBeNull();
    }
  });

  it('4.6 tiles from the person and from the station: `range`, nothing moves; 4.4 from the station: done', () => {
    for (const { name, seat, set } of STAGED) {
      const k = town();
      k.g.wallClock = () => NIGHT;
      const args = set(k);
      const s = k.station(seat);
      const who = k.person(seat);
      // a side of the door where nobody of this seat is near either
      const away = [[0, 4.6], [0, -4.6], [4.6, 0], [-4.6, 0]].find(([dx, dy]) => !who || Math.hypot(s.x + 0.5 + dx - who.x, s.y + 0.5 + dy - who.y) > 4.6)!;
      k.stand(s.x + 0.5 + away[0], s.y + 0.5 + away[1]);
      const before = held(k.g);
      expect(op(k.g, name, ...args), name).toBe('range');
      expect(held(k.g), name).toBe(before);
      k.stand(s.x + 0.5 + (away[0] * 4.4) / 4.6, s.y + 0.5 + (away[1] * 4.4) / 4.6);
      expect(op(k.g, name, ...args), name).toBeNull();
    }
  });

  it('a hostile argument takes and gives nothing', () => {
    const k = town();
    const { g, atStation } = k;
    for (const s of STAGED) s.set(k);
    const before = held(g);
    const bad: unknown[] = [undefined, null, -1, 0, 0.5, NaN, Infinity, 1e308, '', 'p:2', 'constructor', '__proto__', [], {}, true];
    for (const { name, seat } of STAGED) {
      const def = OPS[name] as OpDef;
      if (!def.args.length) continue;
      atStation(seat);
      for (const v of bad) {
        expect(op(g, name, ...def.args.map(() => v)), `${name} ${String(v)}`).not.toBeNull();
        expect(op(g, name, v), `${name} ${String(v)}`).not.toBeNull();
      }
    }
    atStation('trader');
    expect(op(g, 'townSell', 'ore_copper', -5, 9)).toBe('bad');
    atStation('smith');
    expect(op(g, 'markGive', 'well', 1)).toBe('bad');
    expect(held(g)).toBe(before);
  });

  it('townSell: only what the bids of others take at that price or better, nothing left on the book', () => {
    const { g, atStation, bid } = town();
    bid(1, 'ore_copper', 9, 2);
    bid(2, 'ore_copper', 8, 5);
    bid(3, 'ore_copper', 12, 4, 'player');
    addMat(g.p.inv, 'ore_copper', 10);
    atStation('trader');
    expect(op(g, 'townSell', 'ore_copper', 10, 9)).toBeNull();
    expect(countMat(g.p.inv, 'ore_copper')).toBe(8);
    expect(g.s.market.orders.map((o) => [o.id, o.qty])).toEqual([[2, 5], [3, 4]]);
    const before = held(g);
    expect(op(g, 'townSell', 'ore_copper', 8, 9)).toBe('first');
    expect(op(g, 'townSell', 'hide', 1, 1)).toBe('missing');
    expect(held(g)).toBe(before);
  });

  it('townFetch: all or nothing into the bags, never more than the Vault holds', () => {
    const { g, atStation } = town();
    atStation('vault_clerk');
    expect(op(g, 'townFetch', 'ore_copper', 3)).toBe('gone');
    addMat(g.p.stash, 'ore_copper', 3);
    g.p.inv.forEach((_, i) => (g.p.inv[i] = { kind: 'mat', id: 'hide', qty: 1 }));
    const before = held(g);
    expect(op(g, 'townFetch', 'ore_copper', 3)).toBe('bags');
    expect(held(g)).toBe(before);
    g.p.inv[0] = null;
    expect(op(g, 'townFetch', 'ore_copper', 99)).toBeNull();
    expect([countMat(g.p.inv, 'ore_copper'), countMat(g.p.stash, 'ore_copper')]).toEqual([3, 0]);
  });

  it('townBelt: a total that rose is refused, nothing taken; one that fell costs the new one', () => {
    const { g, atStation, ask } = town();
    const base = MAT.pot_heal_1.baseValue;
    atStation('apothecary');
    expect(op(g, 'townBelt', 100)).toBe('stock');
    ask(1, 'pot_heal_1', base, 4);
    const shown = base * 4;
    g.s.market.orders[0].price = base + 1;
    let before = held(g);
    expect(op(g, 'townBelt', shown)).toBe('risen');
    expect(held(g)).toBe(before);
    g.s.market.orders[0].price = base - 1;
    g.p.gold = 3;
    before = held(g);
    expect(op(g, 'townBelt', shown)).toBe('gold');
    expect(held(g)).toBe(before);
    g.p.gold = 1000;
    g.p.inv.forEach((_, i) => (g.p.inv[i] = { kind: 'mat', id: 'hide', qty: 1 }));
    before = held(g);
    expect(op(g, 'townBelt', shown)).toBe('bags');
    expect(held(g)).toBe(before);
    g.p.inv[0] = null;
    expect(op(g, 'townBelt', shown)).toBeNull();
    expect([countMat(g.p.inv, 'pot_heal_1'), g.p.gold]).toEqual([4, 1000 - (base - 1) * 4]);
    expect(g.s.market.orders).toEqual([]);
  });

  it('townRepair by the Forge, with no General Goods near', () => {
    const { g, atStation } = town();
    g.p.equip.weapon = { ...makeItem(new RNG(1), 'sword', 1, 5, 0), dur: 1 };
    atStation('smith');
    expect(g.nearStation('vendor', 3.5)).toBe(false);
    g.p.gold = 0;
    expect(op(g, 'townRepair', 1000)).toBe('said');
    g.p.gold = 1000;
    expect(op(g, 'townRepair', 1000)).toBeNull();
    expect(g.p.gold).toBeLessThan(1000);
    expect(op(g, 'townRepair', 1000)).toBe('said');
  });

  it('townRepair: a bill that rose is refused; an equal one is paid, a lower one costs the lower', () => {
    const { g, atStation } = town();
    const sword = makeItem(new RNG(1), 'sword', 1, 30, 0);
    const half = Math.floor(maxDurability(sword) / 2);
    const bill = () => playerRepairCost(g, playerRepairables(g));
    const worn = (dur: number) => void (g.p.equip.weapon = { ...sword, dur });
    atStation('smith');
    worn(half);
    const shown = button(g, 'smith', 'townRepair');
    expect(shown.args).toEqual([bill()]);
    worn(1);
    expect(bill()).toBeGreaterThan(shown.cost!);
    const before = held(g);
    expect(press(g, shown)).toBe('risen');
    expect(held(g)).toBe(before);
    worn(half);
    expect(press(g, shown)).toBeNull();
    expect(g.p.gold).toBe(1000 - shown.cost!);
    worn(maxDurability(sword) - 1);
    const less = bill();
    expect(less).toBeLessThan(shown.cost!);
    expect(press(g, shown)).toBeNull();
    expect(g.p.gold).toBe(1000 - shown.cost! - less);
  });

  it('townRepair: a total missing, NaN, negative, zero, huge or not a number mends and takes nothing', () => {
    const { g, atStation } = town();
    g.p.equip.weapon = { ...makeItem(new RNG(1), 'sword', 1, 5, 0), dur: 1 };
    atStation('smith');
    const before = held(g);
    expect(op(g, 'townRepair')).toBe('bad');
    for (const total of [null, NaN, -5, 0, Infinity, 1e308, '1000', [1000]]) expect(op(g, 'townRepair', total), String(total)).toBe('bad');
    expect(op(g, 'townRepair', 1000, 1000)).toBe('bad');
    expect(held(g)).toBe(before);
  });

  it('the last bowl to one of two in the same tick', () => {
    const { g, atStation } = town();
    (g.s.town = newTown()).pot.pts = BOWL;
    atStation('innkeeper');
    const bryn = g.addActor('bryn', 'p:Bryn', { ...structuredClone(g.p), name: 'Bryn' });
    expect(op(g, 'potEat')).toBeNull();
    g.withActor(bryn, () => {
      expect(op(g, 'potEat')).toBe('empty');
      expect([g.p.town, g.p.tonics ?? []]).toEqual([undefined, []]);
    });
    expect(g.s.town.pot.pts).toBe(0);
  });

  it('markGive: standing with its patron; whole takes nothing and gives none', () => {
    const { g, atStation } = town();
    g.s.town = newTown();
    for (const id of Object.keys(MARKS) as MarkId[]) {
      const { seat, mat, whole, patron } = MARKS[id];
      g.p.inv.fill(null);
      addMat(g.p.inv, mat, whole + 5);
      g.s.town.marks[id].pts = whole - 10;
      atStation(seat);
      const before = repOf(g.actor.mine, patron);
      expect(op(g, 'markGive', id, whole), id).toBeNull();
      expect(countMat(g.p.inv, mat), id).toBe(whole - 5);
      expect(repOf(g.actor.mine, patron) - before, id).toBe(Math.floor(MAT[mat].baseValue));
      const after = held(g);
      expect(op(g, 'markGive', id, 1), id).toBe('whole');
      expect(held(g), id).toBe(after);
    }
    expect(g.s.ledger.matOut!.marks).toBe(10 * (MAT.bar_iron.baseValue + MAT.hide.baseValue + MAT.gift_taper.baseValue));
  });

  it('selling and buying create no gold', () => {
    const { g, atStation, bid, ask } = town();
    bid(1, 'ore_copper', 9.3, 7);
    ask(2, 'pot_heal_1', 11.7, 5);
    addMat(g.p.inv, 'ore_copper', 7);
    const before = allGold(g);
    atStation('trader');
    expect(op(g, 'townSell', 'ore_copper', 7, 9.3)).toBeNull();
    atStation('apothecary');
    expect(op(g, 'townBelt', 1000)).toBeNull();
    expect(allGold(g)).toBeCloseTo(before, 6);
  });

  it('every refusal code has its words', () => {
    for (const code of ['range', 'bad', 'missing', 'first', 'gone', 'bags', 'stock', 'risen', 'gold', 'had', 'empty', 'full', 'whole']) expect(REFUSAL[code], code).toBeTruthy();
  });
});

describe('the click', () => {
  it('the Vault door: the Vault; Linus on its front row: Linus; the row with nobody on it: the Vault', () => {
    const { g, t, station, person } = town();
    const v = station('vault_clerk');
    const linus = person('vault_clerk')!;
    expect(Math.floor(linus.y)).toBe(v.by + v.h);
    [g.p.x, g.p.y] = [t.x + 0.5, t.y + 0.5];
    g.clickWorld(v.x + 0.5, v.y + 0.5);
    expect(g.action).toMatchObject({ type: 'station', station: v });
    g.clickWorld(linus.x, linus.y);
    expect(g.action).toEqual({ type: 'resident', seat: 'vault_clerk', key: 'vault_clerk' });
    const x = [...Array(v.w).keys()].map((i) => v.bx + i + 0.5).find((x) => Math.floor(x) !== v.x && Math.abs(x - linus.x) > 1)!;
    g.clickWorld(x, linus.y);
    expect(g.action).toMatchObject({ type: 'station', station: v });
  });

  it('walks up to them and says who it reached, once', () => {
    const { g, station, person } = town();
    const v = station('vault_clerk');
    const linus = person('vault_clerk')!;
    [g.p.x, g.p.y] = [v.x + 0.5, v.y + 3.5];
    const reached: string[] = [];
    g.on('resident', (seat: string) => reached.push(seat));
    g.clickWorld(linus.x, linus.y);
    for (let i = 0; i < 400 && g.action; i++) g.update(0.05);
    expect(reached).toEqual(['vault_clerk']);
    expect(g.action).toBeNull();
    expect(Math.hypot(g.p.x - linus.x, g.p.y - linus.y)).toBeLessThanOrEqual(1.2);
  });

  it('the solo game has nobody to click and refuses every op', () => {
    const g = new Game(newGame('Wren', 7), 7);
    expect(g.residentUnder(g.p.x, g.p.y)).toBeNull();
    for (const s of Object.keys(TOWNSFOLK) as SeatId[]) expect(g.nearSeat(s), s).toBe(false);
    for (const { name } of STAGED) if (name !== 'markGive') expect(opAt(OPS[name] as OpDef, g), name).toBe(false);
    expect(op(g, 'markGive', 'gate', 1)).toBe('range');
  });
});
