// S3.4c: a caravan guarded by several players: shares, pay, who is told what, a guard who has left the game
// (docs/design/server-s3.md "Build plan S3.4c" §3). The first test is the worked example of the step's tests.
import { describe, expect, it, vi } from 'vitest';
import { CARAVAN_SAID, plural } from '../src/data/caravans';
import { MAT } from '../src/data/items';
import { charOf, refOf, type Actor } from '../src/game/actor';
import {
  CV_SLOT, HEAR, MIN_SHARE, PAY_ROUND, TELE_LEAD, activeCaravan, caravanCoarse, caravanDest, caravanRuntime, guardGoods, guardPay, guardsNear, playerShare,
  sharePay, shareRefs, slotStart, slotZone, spillCrates, type Caravan,
} from '../src/game/caravans';
import type { Game } from '../src/game/game';
import { countMat } from '../src/game/inventory';
import { fresh, heard, second, withKeeper } from './s33b-kit';
import { drift, inRealm, leave, purse, rejoin } from './s34-kit';
import { beside, found, nearHome, noAgents, off, raider, roll, tick, wagon, walked } from './s34c-kit';

/** Three players with empty bags and purses, no adventurer about. */
function three() {
  const g = fresh();
  const a = g.actor;
  const b = second(g);
  const c = second(g, 'Corin');
  noAgents(g);
  for (const x of [a, b, c]) purse(g, x, 0), off(g, x);
  return { g, a, b, c };
}

/** Who was said (or toasted) exactly this, in order. */
const who = (said: { ref: string; text: string }[], text: string) => said.filter((e) => e.text === text).map((e) => e.ref);
/** How many lines hold these words. */
const lines = (said: { text: string }[], words: string) => said.filter((e) => e.text.includes(words)).length;
/** Whose quests hear of a caravan brought home (`Game.act`), by ref, from now on. */
function quests(g: Game): string[] {
  const out: string[] = [];
  g.on('act', (kind: string) => void (kind === 'caravan' && out.push(refOf(g))));
  return out;
}
const goldOf = (g: Game, x: Actor) => charOf(g, x).gold;
const caravansOf = (g: Game, x: Actor) => charOf(g, x).stats.caravans ?? 0;
const bagsOf = (g: Game, x: Actor) => charOf(g, x).inv.filter(Boolean);
const gearOf = (g: Game, x: Actor) => charOf(g, x).inv.flatMap((e) => (e?.kind === 'item' ? [e.item] : []));

/** A guard's pay as the master rounds it, a tenth either way (`k`: half for a wagon turned back). */
function paidFor(gold: number, cv: Caravan, share: number, k = 1) {
  const pay = sharePay(guardPay(cv.level), share) * k;
  expect(gold).toBeGreaterThanOrEqual(Math.round(pay * PAY_ROUND[0]));
  expect(gold).toBeLessThanOrEqual(Math.round(pay * PAY_ROUND[1]));
}

/** The wagon half way along its road, on the way out. */
function outbound(cv: Caravan, i = Math.floor(cv.route.length / 2)) {
  Object.assign(cv, { phase: 'out', i, x: cv.route[i][0] + 0.5, y: cv.route[i][1] + 0.5 });
}

/**
 * The wagon a few tiles short of its first ambush, ticked until the pack has risen: a beside it, b HEAR.raiders + 1 tiles
 * off, c beside it but below the Stair. `step` is one such tick.
 */
function brush() {
  const { g, a, b, c } = three();
  const cv = wagon(g);
  outbound(cv, cv.ambushes[0] - TELE_LEAD);
  cv.sprung = 0;
  c.rt.delve = {} as never;
  const said = heard(g);
  const step = () => {
    beside(g, a, cv);
    beside(g, b, cv, HEAR.raiders + 1);
    beside(g, c, cv);
    tick(g);
  };
  for (let k = 0; k < 200 && !cv.raiders.length; k++) step();
  expect(cv.raiders.length).toBeGreaterThan(0);
  return { g, a, b, c, cv, said, step };
}

describe('S3.4c guards', () => {
  it("each player's share is their own, seconds beside the wagon plus their part of its raiders' damage; it stays theirs when they leave, and goes on when they come back", () => {
    const { g, a, b, c } = three();
    const cv = wagon(g);
    roll(g, cv, [a, b], (x) => x.rolled >= 5); // both beside it for 5 s, then b alone
    off(g, a);
    roll(g, cv, [b], (x) => x.rolled >= 10);
    expect([a, b, c].map((x) => playerShare(cv, x.ref))).toEqual([0.5, 1, 0]);
    expect(playerShare(cv)).toBe(playerShare(cv, a.ref)); // (no ref: the solo player, as the caravan's banner asks)
    // a raider still up counts, and the same once it has fallen
    const m = raider(g, cv, { [a.ref]: 10, [c.ref]: 30, [g.s.agents[0].id]: 60 });
    const withRaider = [0.6, 1, 0.3];
    [a, b, c].forEach((x, i) => expect(playerShare(cv, x.ref)).toBeCloseTo(withRaider[i], 9));
    const gone = leave(g, b);
    m.dead = true;
    roll(g, cv, [], (x) => x.rolled >= 20);
    expect(cv.raiders).toEqual([]);
    expect(cv.pDmg).toEqual({ [a.ref]: 10, [c.ref]: 30 });
    expect(playerShare(cv, b.ref)).toBe(0.5); // (10 s of 20: the wagon rolled on without them)
    expect(shareRefs(g, cv)).toEqual([a.ref, c.ref, b.ref]); // those in the game in join order, then the absent
    const back = rejoin(g, gone);
    roll(g, cv, [back], (x) => x.rolled >= 40);
    expect(playerShare(cv, b.ref)).toBe(0.75);
  });

  it("arrival: a (here, share 0.5) and b (here, share 1; walked(cv, [[a, 0.5], [b, 1], [c, 0.1]]) after nearHome) are each paid between 0.9 and 1.1 times sharePay(guardPay(cv.level), their own share), rounded, and 2 + min(3, zone) of cv.goods[cv.slot % cv.goods.length]; each alone hears CARAVAN_SAID.paid with their own figures and CARAVAN_SAID.home, once; stats.caravans is 1 for both; c, under MIN_SHARE, gets and hears nothing; ledger goldIn.caravan goes up by exactly the two pays and drift(g) stays 0", () => {
    const { g, a, b, c } = three();
    const cv = wagon(g);
    nearHome(cv, 2);
    walked(cv, [[a, 0.5], [b, 1], [c, 0.1]]);
    const said = heard(g);
    const d0 = drift(g);
    const paid0 = g.s.ledger.goldIn.caravan ?? 0;
    const heardOf = quests(g);
    roll(g, cv, [a, b]);
    expect(activeCaravan(g)).toBeNull();
    expect(heardOf).toEqual([a.ref, b.ref]); // (each one's quests hear of it, never c's)
    const good = cv.goods[cv.slot % cv.goods.length];
    const qty = guardGoods(cv.zone);
    expect(playerShare(cv, a.ref)).toBeCloseTo(0.5, 2);
    expect(playerShare(cv, b.ref)).toBe(1);
    expect(playerShare(cv, c.ref)).toBeLessThan(MIN_SHARE);
    for (const x of [a, b]) {
      const share = playerShare(cv, x.ref);
      const gold = goldOf(g, x);
      paidFor(gold, cv, share);
      expect(countMat(charOf(g, x).inv, good)).toBe(qty);
      expect(who(said, CARAVAN_SAID.paid(gold, `${qty} ${MAT[good].name}`, share))).toEqual([x.ref]);
      expect(who(said, CARAVAN_SAID.home(gold, false))).toEqual([x.ref]);
      expect(caravansOf(g, x)).toBe(1);
    }
    expect([goldOf(g, c), bagsOf(g, c), caravansOf(g, c)]).toEqual([0, [], 0]);
    expect(said.filter((e) => e.ref === c.ref)).toEqual([]);
    expect((g.s.ledger.goldIn.caravan ?? 0) - paid0).toBe(goldOf(g, a) + goldOf(g, b));
    expect(drift(g) - d0).toBeCloseTo(0, 6);
  });
  it("b (share 1) and c (share 0.1) leave before it arrives: at the gate nobody hears of b; away[b.ref] holds the pay, the goods, stats.caravans 1 and the note CARAVAN_SAID.paidAway(gold, 1), c has no entry; b rejoins: purse, goods and counter are theirs, b alone hears that note and one toast that starts 'Waiting for you', away is gone; a second leave and rejoin gives nothing; drift(g) stays 0 throughout", () => {
    const { g, a, b, c } = three();
    const cv = wagon(g);
    nearHome(cv, 2);
    walked(cv, [[b, 1], [c, 0.1]]);
    const d0 = drift(g);
    const gone = leave(g, b);
    leave(g, c);
    const said = heard(g);
    roll(g, cv, []);
    expect(activeCaravan(g)).toBeNull();
    const good = cv.goods[cv.slot % cv.goods.length];
    const qty = guardGoods(cv.zone);
    const share = playerShare(cv, b.ref);
    expect(share).toBeCloseTo(1, 2);
    const mail = g.s.market.away![b.ref];
    const gold = mail.gold;
    paidFor(gold, cv, share);
    const note = CARAVAN_SAID.paidAway(gold, 1);
    expect(mail.mats).toEqual({ [good]: qty });
    expect(mail.stats).toEqual({ caravans: 1 });
    expect(mail.notes).toEqual([note]);
    expect(g.s.market.away![c.ref]).toBeUndefined();
    // at the gate nobody hears of b: no line to them, none of their name, their pay or their note
    expect(said.filter((e) => e.ref === b.ref || e.text.includes('Bryn') || e.text.includes(`${gold}g`))).toEqual([]);
    expect(drift(g) - d0).toBeCloseTo(0, 6);
    const at = said.length;
    const back = rejoin(g, gone);
    const joined = said.slice(at);
    expect(goldOf(g, back)).toBe(gold);
    expect(countMat(charOf(g, back).inv, good)).toBe(qty);
    expect(caravansOf(g, back)).toBe(1);
    expect(who(joined, note)).toEqual([b.ref]);
    expect(joined.filter((e) => e.text.startsWith('Waiting for you')).map((e) => e.ref)).toEqual([b.ref]);
    expect(g.s.market.away).toBeUndefined();
    expect(drift(g) - d0).toBeCloseTo(0, 6);
    const again = leave(g, back);
    const at2 = said.length;
    const twice = rejoin(g, again);
    expect(goldOf(g, twice)).toBe(gold);
    expect(countMat(charOf(g, twice).inv, good)).toBe(qty);
    expect(caravansOf(g, twice)).toBe(1);
    expect(said.slice(at2).filter((e) => e.text === note || e.text.startsWith('Waiting for you'))).toEqual([]);
    expect(goldOf(g, a)).toBe(0);
    expect(drift(g) - d0).toBeCloseTo(0, 6);
  });
  it("the gate line counts who is there: with a beside the wagon, b dead (hp 0) beside it, c beside it but below the Stair (c.rt.delve = {} as never) the event line, said once, has '1 guard at its side' and guardsNear(g, cv) was 2 (it counts the fallen too); rolled 10 s like that, only a has seconds (cv.pNear is { player: 10 })", () => {
    const { g, a, b, c } = three();
    const cv = wagon(g);
    charOf(g, b).hp = 0;
    c.rt.delve = {} as never;
    cv.phase = 'out';
    roll(g, cv, [a, b, c], (x) => x.rolled >= 10);
    expect(cv.pNear).toEqual({ player: 10 });
    nearHome(cv, 2);
    for (const x of [a, b, c]) beside(g, x, cv);
    expect(guardsNear(g, cv)).toBe(2);
    const said = heard(g);
    roll(g, cv, [a, b, c]);
    expect(activeCaravan(g)).toBeNull();
    expect(lines(said, 'rolls through the gate')).toBe(1);
    expect(lines(said, '1 guard at its side')).toBe(1);
  });
  it("turned back (cv.turned = true): a and b are paid between 0.9 and 1.1 times half of sharePay(guardPay(cv.level), share), no goods, no counter, and hear CARAVAN_SAID.home(gold, true)", () => {
    const { g, a, b } = three();
    const cv = wagon(g);
    nearHome(cv, 2);
    walked(cv, [[a, 0.5], [b, 1]]);
    cv.turned = true;
    const said = heard(g);
    roll(g, cv, [a, b]);
    expect(activeCaravan(g)).toBeNull();
    for (const x of [a, b]) {
      const gold = goldOf(g, x);
      paidFor(gold, cv, playerShare(cv, x.ref), 0.5);
      expect(bagsOf(g, x)).toEqual([]);
      expect(caravansOf(g, x)).toBe(0);
      expect(who(said, CARAVAN_SAID.home(gold, true))).toEqual([x.ref]);
    }
  });
  it("resolved while the realm runs alone (cv.phase = 'out', walked, b away, g.sim.r.chance forced true, inRealm caravanCoarse): a and b are paid exactly round(sharePay(guardPay(cv.level), share)); a hears CARAVAN_SAID.paidAway and has stats.caravans 1; b's gold, counter and note wait and come at the join, once; no goods for either; caravanRuntime(g).coarse.arrived is 1", () => {
    const { g, a, b } = three();
    const cv = wagon(g);
    cv.phase = 'out';
    walked(cv, [[a, 0.5], [b, 1]]);
    const gone = leave(g, b);
    const said = heard(g);
    const heardOf = quests(g);
    const dice = vi.spyOn(g.sim.r, 'chance').mockReturnValue(true);
    inRealm(g, () => caravanCoarse(g));
    dice.mockRestore();
    expect(heardOf).toEqual([a.ref]); // (a quest is only for those in the game)
    const goldA = Math.round(sharePay(guardPay(cv.level), 0.5));
    const goldB = Math.round(sharePay(guardPay(cv.level), 1));
    expect(goldOf(g, a)).toBe(goldA);
    expect(who(said, CARAVAN_SAID.paidAway(goldA, 0.5))).toEqual([a.ref]);
    expect(caravansOf(g, a)).toBe(1);
    const note = CARAVAN_SAID.paidAway(goldB, 1);
    const mail = g.s.market.away![b.ref];
    expect([mail.gold, mail.stats, mail.notes, mail.mats]).toEqual([goldB, { caravans: 1 }, [note], {}]);
    expect(who(said, note)).toEqual([]);
    const at = said.length;
    const back = rejoin(g, gone);
    expect([goldOf(g, back), caravansOf(g, back)]).toEqual([goldB, 1]);
    expect(who(said.slice(at), note)).toEqual([b.ref]);
    expect(g.s.market.away).toBeUndefined();
    const at2 = said.length;
    const twice = rejoin(g, leave(g, back));
    expect([goldOf(g, twice), caravansOf(g, twice)]).toEqual([goldB, 1]);
    expect(who(said.slice(at2), note)).toEqual([]);
    expect(bagsOf(g, a)).toEqual([]);
    expect(bagsOf(g, twice)).toEqual([]);
    expect(caravanRuntime(g).coarse.arrived).toBe(1);
  });
  it("the rare find (g.r.chance forced true for the last ticks): a gets a piece of gear of rarity 2 or more in their bags and alone hears CARAVAN_SAID.find with its name; b, away, has one in away[b.ref].items and gets it at the join", () => {
    const { g, a, b } = three();
    const cv = wagon(g);
    nearHome(cv, 2);
    walked(cv, [[a, 1], [b, 1]]);
    const gone = leave(g, b);
    const said = heard(g);
    const dice = vi.spyOn(g.r, 'chance').mockReturnValue(true);
    roll(g, cv, [a]);
    dice.mockRestore();
    expect(activeCaravan(g)).toBeNull();
    const mine = gearOf(g, a);
    expect(mine.length).toBe(1);
    expect(mine[0].rarity).toBeGreaterThanOrEqual(2);
    const opening = CARAVAN_SAID.find('|').split('|')[0];
    expect(said.filter((e) => e.text.startsWith(opening))).toEqual([{ ref: a.ref, text: CARAVAN_SAID.find(mine[0].name) }]);
    const held = g.s.market.away![b.ref].items;
    expect(held.length).toBe(1);
    expect(held[0].rarity).toBeGreaterThanOrEqual(2);
    const name = held[0].name;
    const back = rejoin(g, gone);
    expect(gearOf(g, back).map((it) => it.name)).toEqual([name]);
    expect(g.s.market.away).toBeUndefined();
  });
  it("the brush and the pack: a beside the wagon, b HEAR.raiders + 1 tiles off, c beside it but below the Stair, cv.sprung = 0 a few tiles short of cv.ambushes[0]: CARAVAN_SAID.brush is heard by a and b, CARAVAN_SAID.raiders by a only, once each, and by c never; the 'pack falls on the caravan' event is said once", () => {
    const { a, b, c, cv, said, step } = brush();
    for (let k = 0; k < 8; k++) step();
    expect(who(said, CARAVAN_SAID.brush)).toEqual([a.ref, b.ref]);
    expect(who(said, CARAVAN_SAID.raiders(plural(cv.mob)))).toEqual([a.ref]);
    expect(said.filter((e) => e.ref === c.ref)).toEqual([]);
    expect(lines(said, 'pack falls on the caravan')).toBe(1);
  });
  it("then hard pressed (cv.hp = cv.maxHp * 0.2 with that pack on it): it turns back, CARAVAN_SAID.turn is heard once by a and by b (HEAR.raiders + 1 is within HEAR.turn), 'turns back for Brindlehollow' is said once", () => {
    const { a, b, cv, said, step } = brush();
    cv.hp = cv.maxHp * 0.2;
    for (let k = 0; k < 8; k++) step();
    expect([cv.turned, cv.phase]).toEqual([true, 'back']);
    expect(HEAR.raiders + 1).toBeLessThan(HEAR.turn);
    expect(who(said, CARAVAN_SAID.turn)).toEqual([a.ref, b.ref]);
    expect(lines(said, 'turns back for Brindlehollow')).toBe(1);
  });
  it("a cracked axle (wagon(g, 3) once a has found Scorchwell, cv.phase = 'out', cv.axle = { at: 5, until: 0, wave: 0 }, the wagon at route[6]): CARAVAN_SAID.axle is heard once by a and b within HEAR.brush, not by c farther off", () => {
    const { g, a, b, c } = three();
    found(a);
    const cv = wagon(g, 3);
    expect(cv.dest).toBe('scorchwell');
    outbound(cv, 6);
    cv.axle = { at: 5, until: 0, wave: 0 };
    const said = heard(g);
    for (let k = 0; k < 8; k++) {
      beside(g, a, cv);
      beside(g, b, cv, HEAR.brush - 1);
      beside(g, c, cv, HEAR.brush + 1);
      tick(g);
    }
    expect(cv.axle!.until).toBeGreaterThan(0);
    expect(who(said, CARAVAN_SAID.axle)).toEqual([a.ref, b.ref]);
  });
  it("plundered (cv.hp = 0 on the way out): with b within HEAR.crates and a far off, 3 + min(3, zone) crates lie in g.loot without an owner and CARAVAN_SAID.crates is heard by b alone; with everybody far off, or the only one near below the Stair, no crate falls and nobody hears it; 'has been plundered' is said once each time", () => {
    /** A wagon plundered on the way out, everybody far off until `place` puts someone by it. */
    const lost = (place: (t: ReturnType<typeof three>, cv: Caravan) => void) => {
      const t = three();
      const cv = wagon(t.g);
      outbound(cv);
      place(t, cv);
      const said = heard(t.g);
      const before = t.g.loot.length;
      cv.hp = 0;
      tick(t.g);
      expect(activeCaravan(t.g)).toBeNull();
      expect(lines(said, 'has been plundered')).toBe(1);
      return { ...t, cv, said, crates: t.g.loot.slice(before) };
    };
    const one = lost(({ g, b }, cv) => beside(g, b, cv, HEAR.crates - 1));
    expect(one.crates.length).toBe(spillCrates(one.cv.zone));
    expect(one.crates.map((l) => l.owner)).toEqual(one.crates.map(() => undefined));
    expect(who(one.said, CARAVAN_SAID.crates)).toEqual([one.b.ref]);
    const nobody = lost(() => {});
    const below = lost(({ g, c }, cv) => {
      beside(g, c, cv);
      c.rt.delve = {} as never;
    });
    for (const t of [nobody, below]) {
      expect(t.crates).toEqual([]);
      expect(who(t.said, CARAVAN_SAID.crates)).toEqual([]);
    }
  });
  it("a crate that would fall where nobody can walk (g.world.walkable replaced by one that is true on that player's own tile only) lies at the position of the first player near, with a keeper (withKeeper()) too: never at the keeper's corner", () => {
    /** The wagon is plundered with `near` 3 tiles off it (`later` in join order 5 off), and nobody can walk but on `near`'s tile. */
    const spill = (g: Game, near: Actor, later?: Actor) => {
      const cv = wagon(g);
      outbound(cv);
      beside(g, near, cv, 3);
      if (later) beside(g, later, cv, 5);
      const { x, y } = charOf(g, near);
      const before = g.loot.length;
      cv.hp = 0;
      const ground = vi.spyOn(g.world, 'walkable').mockImplementation((tx, ty) => tx === Math.floor(x) && ty === Math.floor(y));
      tick(g);
      ground.mockRestore();
      const crates = g.loot.slice(before);
      expect(crates.length).toBe(spillCrates(cv.zone));
      expect(crates.map((l) => [l.x, l.y])).toEqual(crates.map(() => [x, y]));
      return { cv, crates };
    };
    const solo = three();
    spill(solo.g, solo.b, solo.c);
    const t = withKeeper();
    noAgents(t.g);
    off(t.g, t.a);
    const kept = spill(t.g, t.b);
    const corner = charOf(t.g, t.k);
    for (const l of kept.crates) expect([l.x, l.y]).not.toEqual([corner.x, corner.y]);
  });
  it("the realm's own muster by the clock (caravanRuntime(g).done = slot - 1, the time just before slotStart, one tick): with every player below the Stair none starts and the slot is not used up; with one of three above ground it starts, 'is mustering at the gate' is said once and CARAVAN_SAID.muster(caravanDest(cv)) heard by all three", () => {
    const { g, a, b, c } = three();
    const rt = caravanRuntime(g);
    let slot = Math.floor(g.now / CV_SLOT) + 1;
    while (slotZone(slot) !== 1) slot++;
    const due = () => {
      g.s.time = slotStart(g.s.seed, slot) - 0.1;
      rt.done = slot - 1;
    };
    const up = c.rt.delve;
    for (const x of [a, b, c]) x.rt.delve = {} as never;
    const said = heard(g);
    due();
    tick(g);
    expect(activeCaravan(g)).toBeNull();
    expect(rt.done).toBe(slot - 1);
    expect(lines(said, 'is mustering at the gate')).toBe(0);
    c.rt.delve = up;
    due();
    tick(g);
    const cv = activeCaravan(g)!;
    expect(cv).not.toBeNull();
    expect(cv.slot).toBe(slot);
    expect(lines(said, 'is mustering at the gate')).toBe(1);
    expect(who(said, CARAVAN_SAID.muster(caravanDest(cv)))).toEqual([a.ref, b.ref, c.ref]);
  });
});
