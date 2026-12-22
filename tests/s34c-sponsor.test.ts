// S3.4c: a wagon a player pays for, among several: whose it is, whose goods, who is told, a sponsor who has left the game
// (docs/design/server-s3.md "Build plan S3.4c" §3). Pattern: the first test of tests/s34c-guards.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { CARAVAN_SAID } from '../src/data/caravans';
import { MAT } from '../src/data/items';
import { OUTPOST_NAME, OUTPOST_SHORT } from '../src/data/outpost';
import { SOLO_REF, charOf, type Actor } from '../src/game/actor';
import {
  SPONSOR_SHARE, SPONSOR_WAIT, activeCaravan, caravanCoarse, caravanRuntime, caravanTick, cargoChoices, sponsorBlock, sponsorCaravan,
  sponsorFee, sponsorOf, sponsorOnBook, sponsorOwner, type Caravan,
} from '../src/game/caravans';
import { Game } from '../src/game/game';
import { countMat } from '../src/game/inventory';
import { AGENT_ORDER_TTL, MARKET_TAX, expireOrders } from '../src/game/market';
import { migrate, saveJson } from '../src/game/save';
import { SEED, as, fresh, heard, second } from './s33b-kit';
import { drift, inRealm, leave, purse, rejoin } from './s34-kit';
import { buyCargo, found, nearEnd, nearHome, noAgents, off, roll, send, sentFor, stockPost, tick } from './s34c-kit';

/** Three players with empty bags and purses, no adventurer about, the stockade found and goods on the book. */
function stage() {
  const g = fresh();
  const a = g.actor;
  const b = second(g);
  const c = second(g, 'Corin');
  noAgents(g);
  for (const x of [a, b, c]) purse(g, x, 0), off(g, x);
  found(a, b);
  stockPost(g);
  return { g, a, b, c };
}

/** The wagon reaches the stockade and unloads. */
function deliver(g: Game, cv: Caravan) {
  nearEnd(cv);
  roll(g, cv, [], (x) => x.phase === 'trade');
}

/** Who was told exactly this, by ref (once for each time). */
const toldOf = (said: { ref: string; text: string }[], text: string) => said.filter((x) => x.text === text).map((x) => x.ref);
/** Units of this player's sponsored cargo on the book. */
const onBook = (g: Game, ref: string) => g.s.market.orders.filter((o) => o.owner === sponsorOwner(ref) && o.side === 'sell').reduce((n, o) => n + o.qty, 0);
const held = (g: Game, a: Actor, mat: string) => countMat(charOf(g, a).inv, mat);
const what = (cv: Caravan, n = cv.sponsor!.qty) => `${n} ${MAT[cv.sponsor!.mat].name}`;
const deliveredText = (cv: Caravan, away: boolean) => CARAVAN_SAID.delivered(away, OUTPOST_SHORT, what(cv), `${cv.sponsor!.price}g`, SPONSOR_SHARE);
/** What `n` crates sold at the factor bring their sponsor. */
const partOf = (cv: Caravan, n: number) => cv.sponsor!.price * n * (1 - MARKET_TAX) * SPONSOR_SHARE;
const expire = (g: Game) => inRealm(g, () => expireOrders(g.s.market, g.settlement, g.now + AGENT_ORDER_TTL + 5));

describe('S3.4c the sponsored wagon', () => {
  it("b sends one: b's purse alone pays sentFor(cv), goldOut 'caravan fee' goes up by sponsorFee(), drift(g) stays 0; cv.sponsor.by and g.s.sponsorCargo.by are b.ref; the muster is said once, \"on Bryn's coin\"; b alone hears CARAVAN_SAID.muster(OUTPOST_NAME, true), a and c CARAVAN_SAID.muster(OUTPOST_NAME); alone in the game, a's is said \"on your coin\" and neither cv.sponsor nor g.s.sponsorCargo has a 'by' key", () => {
    const { g, a, b, c } = stage();
    purse(g, b, 5000);
    const said = heard(g);
    const d0 = drift(g);
    const fee0 = g.s.ledger.goldOut['caravan fee'] ?? 0;
    const cv = as(g, b, () => sponsorCaravan(g, cargoChoices(g)[0].mat)) as Caravan;
    expect(typeof cv).toBe('object');
    expect(charOf(g, b).gold).toBeCloseTo(5000 - sentFor(cv), 6);
    expect([a, c].map((x) => charOf(g, x).gold)).toEqual([0, 0]);
    expect(g.s.ledger.goldOut['caravan fee'] - fee0).toBe(sponsorFee());
    expect(drift(g) - d0).toBeCloseTo(0, 6);
    expect(cv.sponsor!.by).toBe(b.ref);
    expect(g.s.sponsorCargo!.by).toBe(b.ref);
    const muster = said.filter((x) => x.text.includes('is mustering at the gate'));
    expect(muster.length).toBe(1);
    expect(muster[0].text).toContain("on Bryn's coin");
    expect(toldOf(said, CARAVAN_SAID.muster(OUTPOST_NAME, true))).toEqual([b.ref]);
    expect(toldOf(said, CARAVAN_SAID.muster(OUTPOST_NAME))).toEqual([a.ref, c.ref]);

    // alone in the game
    const h = fresh();
    noAgents(h);
    purse(h, h.actor, 0);
    found(h.actor);
    stockPost(h);
    const solo = heard(h);
    const own = send(h, h.actor);
    const lone = solo.filter((x) => x.text.includes('is mustering at the gate'));
    expect(lone.length).toBe(1);
    expect(lone[0].text).toContain('on your coin');
    expect('by' in own.sponsor!).toBe(false);
    expect('by' in h.s.sponsorCargo!).toBe(false);
  });

  it("one wagon at a time: with b's on the road sponsorBlock is 'Your caravan is still on the road.' for b and 'The drovers are out with a caravan already.' for a; sponsorCaravan as a gives 'blocked' and a's purse does not move; once it is over (cv.hp = 0, a tick) both a and b are told the drovers rest, until SPONSOR_WAIT after b sent it", () => {
    const { g, a, b } = stage();
    const cv = send(g, b);
    const sentAt = g.now;
    const blocks = () => [a, b].map((x) => as(g, x, () => sponsorBlock(g)));
    expect(blocks()).toEqual(['The drovers are out with a caravan already.', 'Your caravan is still on the road.']);
    purse(g, a, 5000);
    expect(as(g, a, () => sponsorCaravan(g, cv.sponsor!.mat))).toBe('blocked');
    expect(charOf(g, a).gold).toBe(5000);
    expect(activeCaravan(g)).toBe(cv);
    cv.hp = 0;
    tick(g);
    expect(activeCaravan(g)).toBeNull();
    const resting = () => blocks().forEach((t) => expect(t).toMatch(/^The drovers are resting their oxen/));
    resting();
    g.s.time = sentAt + SPONSOR_WAIT - 1;
    resting();
    g.s.time = sentAt + SPONSOR_WAIT;
    expect(blocks()).toEqual([null, null]);
  });

  it("delivered (nearEnd, roll to 'trade'): the crates are on the book under sponsorOwner(b.ref) at cv.sponsor.price, sponsorOnBook lists them for b and nothing for a; b alone hears CARAVAN_SAID.delivered(false, ...) and .reached; stats.sponsored is 1 for b only, g.s.sponsorCargo is gone; the event says 'for its sponsor' and names nobody", () => {
    const { g, a, b, c } = stage();
    const cv = send(g, b);
    const said = heard(g);
    deliver(g, cv);
    const { mat, qty, price } = cv.sponsor!;
    const orders = g.s.market.orders.filter((o) => o.owner === sponsorOwner(b.ref));
    expect(orders.map((o) => [o.side, o.mat, o.qty, o.price])).toEqual([['sell', mat, qty, price]]);
    expect(as(g, b, () => sponsorOnBook(g))).toEqual([{ mat, qty, price }]);
    expect(as(g, a, () => sponsorOnBook(g))).toEqual([]);
    expect(toldOf(said, deliveredText(cv, false))).toEqual([b.ref]);
    expect(toldOf(said, CARAVAN_SAID.reached(OUTPOST_SHORT))).toEqual([b.ref]);
    expect([a, b, c].map((x) => charOf(g, x).stats.sponsored ?? 0)).toEqual([0, 1, 0]);
    expect(g.s.sponsorCargo).toBeUndefined();
    const event = said.filter((x) => x.text.includes('for its sponsor'));
    expect(event.length).toBe(1);
    for (const x of [a, b, c]) expect(event[0].text).not.toContain(charOf(g, x).name);
  });

  it("sold: buyCargo(g, cv, 2) pays b price * 2 * (1 - MARKET_TAX) * SPONSOR_SHARE, the rest of it is goldOut 'caravan goods', a's purse does not move, stats.sponsorGold is b's; drift moves by exactly the 10,000 buyCargo gives its buyer", () => {
    const { g, a, b, c } = stage();
    const cv = send(g, b);
    deliver(g, cv);
    const gold = charOf(g, b).gold;
    const out = g.s.ledger.goldOut['caravan goods'] ?? 0;
    const d0 = drift(g);
    expect(buyCargo(g, cv, 2)).toBe(2);
    expect(charOf(g, b).gold - gold).toBeCloseTo(partOf(cv, 2), 6);
    expect(g.s.ledger.goldOut['caravan goods'] - out).toBeCloseTo(cv.sponsor!.price * 2 * (1 - MARKET_TAX) * (1 - SPONSOR_SHARE), 6);
    expect(charOf(g, a).gold).toBe(0);
    expect(charOf(g, b).stats.sponsorGold).toBeCloseTo(partOf(cv, 2), 1);
    expect([a, c].map((x) => charOf(g, x).stats.sponsorGold ?? 0)).toEqual([0, 0]);
    expect(drift(g) - d0).toBeCloseTo(1e4, 6);
  });

  it("a's crates and b's on the book at once (a sends, delivers, loses the wagon; stockPost; b sends and delivers): each sale pays its own owner; then expireOrders at now + AGENT_ORDER_TTL + 5 in a realm phase: a's rest is in g.s.market.mailbox, b's in b.mine.mailbox, every crate sent is sold or back", () => {
    const { g, a, b } = stage();
    const first = send(g, a);
    deliver(g, first);
    first.hp = 0;
    tick(g);
    expect(activeCaravan(g)).toBeNull();
    stockPost(g);
    const next = send(g, b);
    deliver(g, next);
    expect([onBook(g, a.ref), onBook(g, b.ref)]).toEqual([first.sponsor!.qty, next.sponsor!.qty]);
    const purses = () => [a, b].map((x) => charOf(g, x).gold);
    const p0 = purses();
    expect(buyCargo(g, first, 2)).toBe(2);
    const p1 = purses();
    expect(p1[0] - p0[0]).toBeCloseTo(partOf(first, 2), 6);
    expect(p1[1]).toBe(p0[1]);
    expect(buyCargo(g, next, 3)).toBe(3);
    const p2 = purses();
    expect(p2[0]).toBe(p1[0]);
    expect(p2[1] - p1[1]).toBeCloseTo(partOf(next, 3), 6);
    expire(g);
    expect(g.s.market.mailbox.mats).toEqual({ [first.sponsor!.mat]: first.sponsor!.qty - 2 });
    expect(b.mine.mailbox!.mats).toEqual({ [next.sponsor!.mat]: next.sponsor!.qty - 3 });
    expect(g.s.market.orders.filter((o) => sponsorOf(o.owner) !== null)).toEqual([]);
    expect(g.s.market.away).toBeUndefined();
  });

  it("b leaves with the wagon on the road: delivered without them, nobody hears CARAVAN_SAID.reached; two crates sold, the rest expired; b rejoins: the lines CARAVAN_SAID.delivered(true, ...) then .unsold, stats.sponsored 1, stats.sponsorGold, the gold and the crates are theirs, once; a has none of it", () => {
    const { g, a, b } = stage();
    const cv = send(g, b);
    const gold = charOf(g, b).gold;
    const gone = leave(g, b);
    const said = heard(g);
    deliver(g, cv);
    expect(toldOf(said, CARAVAN_SAID.reached(OUTPOST_SHORT))).toEqual([]);
    expect(buyCargo(g, cv, 2)).toBe(2);
    expire(g);
    const { mat, qty } = cv.sponsor!;
    const unsold = CARAVAN_SAID.unsold(OUTPOST_SHORT, what(cv, qty - 2));
    expect(toldOf(said, deliveredText(cv, true))).toEqual([]);
    expect(toldOf(said, unsold)).toEqual([]);
    const theirs = (x: Actor) => {
      expect(toldOf(said, deliveredText(cv, true))).toEqual([x.ref]);
      expect(toldOf(said, unsold)).toEqual([x.ref]);
      expect(charOf(g, x).stats.sponsored).toBe(1);
      expect(charOf(g, x).stats.sponsorGold).toBeCloseTo(partOf(cv, 2), 1);
      expect(charOf(g, x).gold).toBeCloseTo(gold + partOf(cv, 2), 6);
      expect(held(g, x, mat)).toBe(qty - 2);
      expect(g.s.market.away).toBeUndefined();
    };
    const back = rejoin(g, gone);
    theirs(back);
    const lines = said.map((x) => x.text);
    expect(lines.indexOf(deliveredText(cv, true))).toBeLessThan(lines.indexOf(unsold));
    theirs(rejoin(g, leave(g, back)));
    expect(charOf(g, a).gold).toBe(0);
    expect(held(g, a, mat)).toBe(0);
    expect(g.s.market.mailbox.mats).toEqual({});
    expect(charOf(g, a).stats.sponsored ?? 0).toBe(0);
    expect(charOf(g, a).stats.sponsorGold ?? 0).toBe(0);
  });

  it("plundered before it unloads: b (far off) alone hears CARAVAN_SAID.lost(false, true), nothing goes on the book; with b away the note is CARAVAN_SAID.lost(true, true), said once at the join; plundered on the way home it is lost(..., false) and the crates stay on the book under b's owner", () => {
    {
      const { g, b } = stage();
      const cv = send(g, b);
      const said = heard(g);
      cv.hp = 0;
      tick(g);
      expect(toldOf(said, CARAVAN_SAID.lost(false, true))).toEqual([b.ref]);
      expect(g.s.market.orders.filter((o) => sponsorOf(o.owner) !== null)).toEqual([]);
      expect(g.s.sponsorCargo).toBeUndefined();
    }
    {
      const { g, b } = stage();
      const cv = send(g, b);
      const gone = leave(g, b);
      const said = heard(g);
      cv.hp = 0;
      tick(g);
      const note = CARAVAN_SAID.lost(true, true);
      expect(toldOf(said, note)).toEqual([]);
      expect(g.s.market.away![b.ref].notes).toEqual([note]);
      expect(g.s.market.orders.filter((o) => sponsorOf(o.owner) !== null)).toEqual([]);
      const back = rejoin(g, gone);
      expect(toldOf(said, note)).toEqual([b.ref]);
      rejoin(g, leave(g, back));
      expect(toldOf(said, note)).toEqual([b.ref]);
    }
    for (const away of [false, true]) {
      const { g, b } = stage();
      const cv = send(g, b);
      deliver(g, cv);
      roll(g, cv, [], (x) => x.phase === 'back');
      expect(cv.phase).toBe('back');
      const gone = away ? leave(g, b) : null;
      const said = heard(g);
      cv.hp = 0;
      tick(g);
      if (gone) rejoin(g, gone);
      expect(toldOf(said, CARAVAN_SAID.lost(away, false))).toEqual([b.ref]);
      expect(onBook(g, b.ref)).toBe(cv.sponsor!.qty);
    }
  });

  it("turned back (cv.turned = true, nearHome, ticks): b's crates come to b's bags with CARAVAN_SAID.returned(false, ...), nothing to a; with b away they wait in away[b.ref].mats with returned(true, ...) and come at the join; the drovers keep the fee either way", () => {
    for (const away of [false, true]) {
      const { g, a, b } = stage();
      const fee0 = g.s.ledger.goldOut['caravan fee'] ?? 0;
      const cv = send(g, b);
      const { mat, qty } = cv.sponsor!;
      const gold = charOf(g, b).gold;
      expect(gold).toBeCloseTo(5000 - sentFor(cv), 6);
      const gone = away ? leave(g, b) : null;
      const said = heard(g);
      cv.turned = true;
      nearHome(cv, 2);
      roll(g, cv, []);
      expect(activeCaravan(g)).toBeNull();
      const line = CARAVAN_SAID.returned(away, OUTPOST_SHORT, what(cv));
      let owner = b;
      if (gone) {
        expect(toldOf(said, line)).toEqual([]);
        expect(g.s.market.away![b.ref].mats).toEqual({ [mat]: qty });
        owner = rejoin(g, gone);
      }
      expect(toldOf(said, line)).toEqual([b.ref]);
      expect(held(g, owner, mat)).toBe(qty);
      expect(held(g, a, mat)).toBe(0);
      expect(charOf(g, a).gold).toBe(0);
      expect(charOf(g, owner).gold).toBeCloseTo(gold, 6);
      expect(g.s.ledger.goldOut['caravan fee'] - fee0).toBe(sponsorFee());
      expect(g.s.sponsorCargo).toBeUndefined();
      expect(g.s.market.away).toBeUndefined();
    }
  });

  it("the realm stops with b's wagon on the road: saved, loaded, one caravanTick in a realm phase: no wagon, g.s.sponsorCargo gone, b's crates and CARAVAN_SAID.returned(true, ...) wait for b and come at the join; a's own (no 'by') comes back to a's bags at once, as solo; sponsorCargo { mat: 'hide', qty: 3, by: 7 } goes to a, { mat: 'nothing', qty: 3 } and { mat: 'hide', qty: NaN, by: 'p:Bryn' } to nobody, without a throw", () => {
    const stopAndLoad = (g: Game) => new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    const oneTick = (g: Game) => inRealm(g, () => caravanTick(g, 0.25));
    {
      const { g, b } = stage();
      const cv = send(g, b);
      roll(g, cv, [], (x) => x.phase === 'out');
      const { mat, qty } = cv.sponsor!;
      const gone = leave(g, b);
      const h = stopAndLoad(g);
      const said = heard(h);
      oneTick(h);
      const line = CARAVAN_SAID.returned(true, OUTPOST_SHORT, what(cv));
      expect(activeCaravan(h)).toBeNull();
      expect(h.s.sponsorCargo).toBeUndefined();
      expect(h.s.market.away![b.ref].mats).toEqual({ [mat]: qty });
      expect(h.s.market.away![b.ref].notes).toEqual([line]);
      expect(held(h, h.actor, mat)).toBe(0);
      expect(toldOf(said, line)).toEqual([]);
      const back = rejoin(h, gone);
      expect(held(h, back, mat)).toBe(qty);
      expect(toldOf(said, line)).toEqual([b.ref]);
      expect(h.s.market.away).toBeUndefined();
    }
    {
      const { g, a } = stage();
      const cv = send(g, a);
      roll(g, cv, [], (x) => x.phase === 'out');
      expect('by' in g.s.sponsorCargo!).toBe(false);
      const { mat, qty } = cv.sponsor!;
      const h = stopAndLoad(g);
      const said = heard(h);
      expect(h.actor.ref).toBe(SOLO_REF);
      oneTick(h);
      expect(activeCaravan(h)).toBeNull();
      expect(h.s.sponsorCargo).toBeUndefined();
      expect(held(h, h.actor, mat)).toBe(qty);
      expect(toldOf(said, CARAVAN_SAID.returned(true, OUTPOST_SHORT, what(cv)))).toEqual([SOLO_REF]);
      expect(h.s.market.away).toBeUndefined();
    }
    const damaged: [object, number][] = [
      [{ mat: 'hide', qty: 3, by: 7 }, 3],
      [{ mat: 'nothing', qty: 3 }, 0],
      [{ mat: 'hide', qty: NaN, by: 'p:Bryn' }, 0],
    ];
    for (const [cargo, toA] of damaged) {
      const g = fresh();
      const a = g.actor;
      const b = second(g);
      noAgents(g);
      purse(g, a, 0);
      purse(g, b, 0);
      g.s.sponsorCargo = cargo as never;
      expect(() => oneTick(g)).not.toThrow();
      expect(activeCaravan(g)).toBeNull();
      expect(g.s.sponsorCargo).toBeUndefined();
      expect(held(g, a, 'hide')).toBe(toA);
      expect(held(g, b, 'hide')).toBe(0);
      for (const x of [a, b]) expect(charOf(g, x).inv.filter(Boolean).length).toBe(x === a && toA ? 1 : 0);
      expect(g.s.market.away).toBeUndefined();
    }
  });

  it("resolved while the realm runs alone (caravanCoarse in a realm phase, g.sim.r.chance forced true, then false): delivered under b's owner, or lost; b here hears the 'away' wording at once, b away at the join, once", () => {
    for (const arrives of [true, false]) {
      for (const away of [false, true]) {
        const { g, b } = stage();
        const cv = send(g, b);
        const gone = away ? leave(g, b) : null;
        const said = heard(g);
        const spy = vi.spyOn(g.sim.r, 'chance').mockReturnValue(arrives);
        inRealm(g, () => caravanCoarse(g));
        spy.mockRestore();
        expect(activeCaravan(g)).toBeNull();
        expect(caravanRuntime(g).coarse).toEqual(arrives ? { arrived: 1, plundered: 0 } : { arrived: 0, plundered: 1 });
        const line = arrives ? deliveredText(cv, true) : CARAVAN_SAID.lost(true, true);
        expect(toldOf(said, line)).toEqual(away ? [] : [b.ref]);
        expect(onBook(g, b.ref)).toBe(arrives ? cv.sponsor!.qty : 0);
        expect(g.s.sponsorCargo).toBeUndefined();
        if (!gone) continue;
        const back = rejoin(g, gone);
        expect(toldOf(said, line)).toEqual([b.ref]);
        rejoin(g, leave(g, back));
        expect(toldOf(said, line)).toEqual([b.ref]);
      }
    }
  });

  it("resolved while the realm runs alone after it had turned back (cv.turned, the dice forced true): b's crates come back with CARAVAN_SAID.returned(true, ...), to b's bags, or (b away) at the join, once; nothing on the book, nothing to a", () => {
    for (const away of [false, true]) {
      const { g, a, b } = stage();
      const cv = send(g, b);
      const { mat, qty } = cv.sponsor!;
      Object.assign(cv, { phase: 'back', turned: true });
      const gone = away ? leave(g, b) : null;
      const said = heard(g);
      const spy = vi.spyOn(g.sim.r, 'chance').mockReturnValue(true);
      inRealm(g, () => caravanCoarse(g));
      spy.mockRestore();
      const line = CARAVAN_SAID.returned(true, OUTPOST_SHORT, what(cv));
      expect(toldOf(said, line)).toEqual(away ? [] : [b.ref]);
      let owner = gone ? rejoin(g, gone) : b;
      owner = rejoin(g, leave(g, owner));
      expect(toldOf(said, line)).toEqual([b.ref]);
      expect(held(g, owner, mat)).toBe(qty);
      expect(held(g, a, mat)).toBe(0);
      expect(g.s.market.orders.filter((o) => sponsorOf(o.owner) !== null)).toEqual([]);
      expect(g.s.sponsorCargo).toBeUndefined();
    }
  });

  it("the cargo board is each player's own: a's delivered crates, listed at 0.1 gold, are the cheapest ask of that good for b (cargoChoices as b) and are left out for a; the same with b's crates, for a", () => {
    for (const mine of ['a', 'b'] as const) {
      const t = stage();
      const { g } = t;
      const owner = t[mine];
      const other = mine === 'a' ? t.b : t.a;
      const cv = send(g, owner, 0.1);
      deliver(g, cv);
      const { mat, qty } = cv.sponsor!;
      expect(onBook(g, owner.ref)).toBe(qty);
      stockPost(g); // (a full wagon's load of others' asks again, so the good stays on the owner's board too)
      const choice = (x: Actor) => as(g, x, () => cargoChoices(g)).find((o) => o.mat === mat)!;
      const others = Math.min(...g.s.market.orders.filter((o) => o.side === 'sell' && o.mat === mat && o.owner !== sponsorOwner(owner.ref)).map((o) => o.price));
      expect(others).toBeGreaterThan(0.1);
      const theirs = choice(other);
      const cheap = Math.min(qty, theirs.qty);
      expect(theirs.ask).toBe(0.1);
      expect(theirs.cost).toBeCloseTo(cheap * 0.1 + (theirs.qty - cheap) * others, 1);
      const own = choice(owner);
      expect(own.ask).toBe(others);
      expect(own.cost).toBeCloseTo(own.qty * others, 1);
    }
  });

  it("b's wagon loads a's crates off the book: they pay the price, a gets their sponsor's part of it and the rest leaves; no crate is lost or doubled and drift(g) stays 0", () => {
    const { g, a, b } = stage();
    const first = send(g, a, 0.1);
    deliver(g, first);
    first.hp = 0;
    tick(g);
    stockPost(g); // (lifts the drovers' rest; its asks are dearer than a's)
    purse(g, b, 5000);
    const { mat, qty } = first.sponsor!;
    const goldA = charOf(g, a).gold;
    const units = () => g.s.market.orders.filter((o) => o.side === 'sell' && o.mat === mat).reduce((n, o) => n + o.qty, 0);
    const [d0, u0, out0] = [drift(g), units(), g.s.ledger.goldOut['caravan goods'] ?? 0];
    const next = as(g, b, () => sponsorCaravan(g, mat)) as Caravan;
    expect(typeof next).toBe('object');
    const got = next.sponsor!.qty;
    const fromA = qty - onBook(g, a.ref);
    expect(fromA).toBe(Math.min(qty, got));
    expect(u0 - units()).toBe(got);
    const paid = 0.1 * fromA * (1 - MARKET_TAX);
    expect(charOf(g, a).gold - goldA).toBeCloseTo(paid * SPONSOR_SHARE, 6);
    expect(g.s.ledger.goldOut['caravan goods'] - out0).toBeCloseTo(paid * (1 - SPONSOR_SHARE), 6);
    expect(charOf(g, b).gold).toBeCloseTo(5000 - sentFor(next), 6);
    expect(held(g, b, mat)).toBe(0);
    expect(drift(g) - d0).toBeCloseTo(0, 6);
  });
});
