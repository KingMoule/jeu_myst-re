// S3.4c: caravans in realm phases with a keeper (docs/design/server-s3.md "Build plan S3.4c" §1). Pattern: tests/s34b-keeper.test.ts
// (its `watch`, one shared run), staging: tests/s34c-kit.ts.
import { describe, expect, it } from 'vitest';
import { CARAVAN_SAID } from '../src/data/caravans';
import { MAT } from '../src/data/items';
import { OUTPOST_SHORT } from '../src/data/outpost';
import { KEEPER_REF, charOf } from '../src/game/actor';
import {
  PAY_ROUND, SPONSOR_SHARE, activeCaravan, caravanRuntime, caravanTick, guardGoods, guardPay, playerShare, sharePay, sponsorOwner, type Caravan,
} from '../src/game/caravans';
import type { Game } from '../src/game/game';
import { countMat } from '../src/game/inventory';
import { AGENT_ORDER_TTL, MARKET_TAX, expireOrders } from '../src/game/market';
import type { AwayMail } from '../src/game/state';
import { heard, withKeeper } from './s33b-kit';
import { drift, inRealm, leave, purse, rejoin } from './s34-kit';
import { beside, buyCargo, calm, found, nearEnd, nearHome, roll, send, stockPost, wagon, walked } from './s34c-kit';

/** A stack that runs through the wagon's code or the mail's. */
const CARAVAN_CODE = /game[\\/](caravans|mail)\.ts/;

/** `fn` with every stray read from those two files collected (whole stacks, as tests/s34b-keeper.test.ts does). */
function watch(g: Game, fn: () => void): string[] {
  const bad: string[] = [];
  g.onStray = () => {
    const st = new Error().stack ?? '';
    if (CARAVAN_CODE.test(st)) bad.push(st);
  };
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 60;
  try {
    fn();
    return bad;
  } finally {
    Error.stackTraceLimit = limit;
    g.onStray = null;
  }
}

/** Two players and a keeper, `b`'s sponsored wagon mustering with its ambushes left on. */
function stage() {
  const s = withKeeper();
  const { g, a, b } = s;
  purse(g, a, 0);
  purse(g, b, 0);
  found(a, b);
  stockPost(g);
  const said = heard(g);
  const cv = send(g, b);
  cv.sprung = 0;
  return { ...s, said, cv };
}

interface Script {
  ticks: number;
  /** `b` leaves the game, and comes back. */
  leaveAt: number;
  backAt: number;
  /** The realm's own wagon is called (the sponsored one brought down first if it is still out), and brought near home. */
  callAt: number;
  homeAt: number;
}

/** The script: `a` walks beside the wagon of the moment, `b` too until they leave. What was seen on the way. */
function play(s: ReturnType<typeof stage>, p: Script) {
  const { g, a, b, k } = s;
  const first = s.cv;
  let cv: Caravan = first;
  let actor = b;
  let gone: ReturnType<typeof leave> | undefined;
  const keeper = () => JSON.stringify([charOf(g, k).gold, charOf(g, k).inv]);
  const keeperAtStart = keeper();
  let goldAtLeave = 0;
  /** Was the sponsored wagon still out just before the realm's own was called, and was its cargo still aboard? */
  let fell: { cargo: boolean } | undefined;
  let held: AwayMail | undefined;
  let awayKeys: string[] = [];
  let ownersWhileAway: string[] = [];
  let joined: { gold: number; caravans: number; goods: Record<string, number> } | undefined;
  let saidAtJoin = 0;
  for (let i = 0; i < p.ticks; i++) {
    if (i === p.leaveAt) {
      goldAtLeave = charOf(g, b).gold;
      gone = leave(g, b);
    }
    if (i === p.callAt - 1 && activeCaravan(g) === first) {
      fell = { cargo: !!first.cargo };
      first.hp = 0;
    }
    if (i === p.callAt) cv = wagon(g, 1);
    if (i === p.homeAt) {
      nearHome(cv, 2);
      walked(cv, [[a, 1], [b, 0.5]]);
    }
    if (i === p.backAt) {
      held = JSON.parse(JSON.stringify(g.s.market.away?.[b.ref] ?? null)) ?? undefined;
      awayKeys = Object.keys(g.s.market.away ?? {});
      ownersWhileAway = g.s.market.orders.map((o) => o.owner);
      saidAtJoin = s.said.length;
      actor = rejoin(g, gone!);
      actor.rt.invuln = 1e9;
      const c = charOf(g, actor);
      joined = { gold: c.gold, caravans: c.stats.caravans ?? 0, goods: Object.fromEntries(Object.keys(held?.mats ?? {}).map((id) => [id, countMat(c.inv, id)])) };
    }
    beside(g, a, cv);
    if (i < p.leaveAt) beside(g, b, cv, 1);
    g.update(0.1);
  }
  return { first, second: cv, actor, keeperAtStart, keeperAtEnd: keeper(), goldAtLeave, fell, held, awayKeys, ownersWhileAway, joined, saidAtJoin };
}

function longRun() {
  const s = stage();
  const d0 = drift(s.g);
  let out!: ReturnType<typeof play>;
  const bad = watch(s.g, () => {
    out = play(s, { ticks: 1200, leaveAt: 300, backAt: 900, callAt: 700, homeAt: 800 });
  });
  return { ...s, ...out, d0, bad };
}

/** The 1200 updates of the first two tests, played once. */
let shared: ReturnType<typeof longRun> | undefined;
const theRun = () => (shared ??= longRun());

/** A guard's pay line, whatever the master rounded it to (a tenth either way): the lines of `said` that are one. */
function payLines(said: { ref: string; text: string }[], cv: Caravan, share: number, line: (gold: number) => string) {
  const pay = sharePay(guardPay(cv.level), share);
  const out: { ref: string; text: string; gold: number }[] = [];
  for (let gold = Math.round(pay * PAY_ROUND[0]); gold <= Math.round(pay * PAY_ROUND[1]); gold++)
    for (const l of said) if (l.text === line(gold)) out.push({ ...l, gold });
  return out;
}

describe('S3.4c with a keeper', () => {
  it("a drover's cudgel fells a raider with nobody near: no player's run is asked for", () => {
    const { g, a, b, cv } = stage();
    calm(cv).sprung = 0; // (the wagon holds, its ambushes left on)
    let up: Caravan['raiders'][number] | undefined;
    for (let i = 0; i < 6000 && !up; i++) {
      beside(g, a, cv);
      beside(g, b, cv, 1);
      g.update(0.1);
      up = cv.raiders.find((m) => !m.dead);
    }
    expect(up).toBeDefined();
    const bad = watch(g, () => {
      for (let i = 0; i < 40 && !up!.dead; i++) {
        up!.hp = 0.01;
        up!.target = 'caravan';
        up!.x = cv.x + 0.6;
        up!.y = cv.y;
        cv.droverAt = 0;
        caravanRuntime(g).tick = 0;
        inRealm(g, () => caravanTick(g, 0.1));
      }
    });
    expect(up!.dead).toBe(true);
    expect(bad).toEqual([]);
  }, 120000);

  it("1,200 g.update(0.1) with a keeper, a walking beside b's sponsored wagon (its ambushes left on: cv.sprung = 0) and b until tick 300, b away from tick 300 to 900: it unloads or falls on the way, then a wagon of the realm (wagon(g, 1)) is called at tick 700 (if the first is over; else cv.hp = 0 first) and brought home by nearHome at tick 800: zero strays whose stack has game/caravans.ts or game/mail.ts; g.strayP > 0", () => {
    const { g, said, first, second, fell, held, bad } = theRun();
    // the staging held: an ambush rose on b's wagon, it unloaded or fell, the realm's own came and went
    expect(first.sprung).toBeGreaterThan(0);
    expect(said.some((l) => l.text === CARAVAN_SAID.brush)).toBe(true);
    expect(fell !== undefined || first.cargo === null).toBe(true);
    expect(second).not.toBe(first);
    expect(second.sponsor).toBeNull();
    expect(activeCaravan(g)).toBeNull();
    expect(caravanRuntime(g).arrived).toBeGreaterThanOrEqual(1);
    expect(held?.notes?.length).toBeGreaterThan(0);
    // the hook did run (the keeper's realm phases do read the acting player elsewhere), and none came from these two
    expect(g.strayP).toBeGreaterThan(0);
    expect(bad[0] ?? '').toBe('');
    expect(bad).toEqual([]);
  }, 120000);

  it("the same run: the keeper's purse and bags are as at the start and k.mine is {}; no line's text, no order's owner and no away key names KEEPER_REF; a was paid as a guard and b's part of the second trip (walked(cv, [[a, 1], [b, 0.5]]) after nearHome) and the end of their wagon came at their join, each line once; drift(g) moves by less than 1e-6", () => {
    const { g, a, b, k, first, second, actor, said, saidAtJoin, fell, held, joined, goldAtLeave, awayKeys, ownersWhileAway, keeperAtStart, keeperAtEnd, d0 } = theRun();
    expect(keeperAtEnd).toBe(keeperAtStart);
    expect(k.mine).toEqual({});

    expect(said.length).toBeGreaterThan(0);
    expect(said.filter((l) => l.text.includes(KEEPER_REF))).toEqual([]);
    expect(awayKeys).toEqual([b.ref]);
    expect(Object.keys(g.s.market.away ?? {}).filter((x) => x.includes(KEEPER_REF))).toEqual([]);
    expect([...ownersWhileAway, ...g.s.market.orders.map((o) => o.owner)].filter((o) => o.includes(KEEPER_REF))).toEqual([]);

    // a: paid as they came through the gate, once
    const good = second.goods[second.slot % second.goods.length];
    const goods = `${guardGoods(second.zone)} ${MAT[good].name}`;
    const shareA = playerShare(second, a.ref);
    const paidA = payLines(said, second, shareA, (gold) => CARAVAN_SAID.paid(gold, goods, shareA));
    expect(paidA.map((l) => l.ref)).toEqual([a.ref]);
    expect(charOf(g, a).gold).toBeGreaterThanOrEqual(paidA[0].gold);
    expect(charOf(g, a).stats.caravans).toBe(1);

    // b: their part of the same trip, held while they were away and theirs at the join
    const shareB = playerShare(second, b.ref);
    expect(shareB).toBeCloseTo(0.5, 2);
    const paidB = payLines(said, second, shareB, (gold) => CARAVAN_SAID.paidAway(gold, shareB));
    expect(paidB.map((l) => l.ref)).toEqual([b.ref]);
    expect(said.indexOf(said.find((l) => l.text === paidB[0].text)!)).toBeGreaterThanOrEqual(saidAtJoin);
    expect(held!.gold).toBeGreaterThanOrEqual(paidB[0].gold);
    expect(actor).not.toBe(b);
    expect(joined!.gold).toBeCloseTo(goldAtLeave + held!.gold, 6);
    expect(joined!.caravans).toBe(1);
    expect(joined!.goods).toEqual(held!.mats);

    // and the end of their own wagon, which came while they were away
    const end = fell ? CARAVAN_SAID.lost(true, fell.cargo) : CARAVAN_SAID.delivered(true, OUTPOST_SHORT, `${first.sponsor!.qty} ${MAT[first.sponsor!.mat].name}`, `${first.sponsor!.price}g`, SPONSOR_SHARE);
    expect(held!.notes).toContain(end);
    expect(held!.notes).toContain(paidB[0].text);
    for (const t of held!.notes!) {
      expect(said.filter((l) => l.text === t).map((l) => l.ref)).toEqual([b.ref]);
      expect(said.findIndex((l) => l.text === t)).toBeGreaterThanOrEqual(saidAtJoin);
    }
    expect(g.s.market.away).toBeUndefined();

    expect(Math.abs(drift(g) - d0)).toBeLessThan(1e-6);
  }, 120000);

  it("b's wagon unloads while b is away (g.update until its phase is 'trade'), two crates are sold and the rest expires: the crates go up under b's owner; at the join b alone hears CARAVAN_SAID.delivered(true, ...) then .unsold, once, with stats.sponsored 1, 80% of the sales and the crates; the keeper's purse, bags and record do not move; no stray", () => {
    const { g, a, b, k, cv, said } = stage();
    const keeper = () => JSON.stringify([charOf(g, k).gold, charOf(g, k).inv, k.mine, g.s.market.mailbox]);
    const kept = keeper();
    const gold = charOf(g, b).gold;
    const gone = leave(g, b);
    calm(cv);
    nearEnd(cv);
    const { mat, qty, price } = cv.sponsor!;
    const bad = watch(g, () => {
      for (let i = 0; i < 100 && cv.phase !== 'trade'; i++) g.update(0.1);
      expect(cv.phase).toBe('trade');
      expect(g.s.sponsorCargo).toBeUndefined();
      expect(g.s.market.orders.filter((o) => o.owner === sponsorOwner(b.ref)).map((o) => [o.side, o.mat, o.qty])).toEqual([['sell', mat, qty]]);
      expect(buyCargo(g, cv, 2)).toBe(2);
      inRealm(g, () => expireOrders(g.s.market, g.settlement, g.now + AGENT_ORDER_TTL + 5));
    });
    const what = (n: number) => `${n} ${MAT[mat].name}`;
    const told = [CARAVAN_SAID.delivered(true, OUTPOST_SHORT, what(qty), `${price}g`, SPONSOR_SHARE), CARAVAN_SAID.unsold(OUTPOST_SHORT, what(qty - 2))];
    const heardOf = () => said.filter((l) => told.includes(l.text) || l.text === CARAVAN_SAID.reached(OUTPOST_SHORT));
    expect(heardOf()).toEqual([]);
    const back = rejoin(g, gone);
    expect(heardOf()).toEqual(told.map((text) => ({ ref: b.ref, text })));
    expect(charOf(g, back).stats.sponsored).toBe(1);
    expect(charOf(g, back).gold - gold).toBeCloseTo(price * 2 * (1 - MARKET_TAX) * SPONSOR_SHARE, 6);
    expect(countMat(charOf(g, back).inv, mat)).toBe(qty - 2);
    expect(charOf(g, a).stats.sponsored ?? 0).toBe(0);
    expect(keeper()).toBe(kept);
    expect(g.s.market.away).toBeUndefined();
    expect(bad[0] ?? '').toBe('');
  }, 120000);

  it('the same script twice, 600 updates each, gives the same JSON of [g.s.market, a\'s and b\'s stats, everything said]', () => {
    const run = () => {
      const s = stage();
      const out = play(s, { ticks: 600, leaveAt: 200, backAt: 500, callAt: 350, homeAt: 400 });
      return JSON.stringify([s.g.s.market, charOf(s.g, s.a).stats, charOf(s.g, out.actor).stats, s.said]);
    };
    const first = run();
    expect(run()).toBe(first);
    // (not an empty document: the book traded, both were paid for a trip and lines were said)
    const [market, a, b, said] = JSON.parse(first);
    expect(Object.keys(market.history).length).toBeGreaterThan(0);
    expect([a.caravans, b.caravans]).toEqual([1, 1]);
    expect(said.length).toBeGreaterThan(0);
  }, 120000);

  it("two hours of g.sim.catchUp with b's wagon on the road and b away: the trip is resolved once, b finds its end at the join (one line about the wagon: delivered, returned or lost), and no stray comes from caravans.ts or mail.ts", () => {
    const { g, b, cv, said } = stage();
    const gone = leave(g, b);
    roll(g, cv, [], (c) => c.phase === 'out');
    expect(activeCaravan(g)).toBe(cv);
    expect(cv.phase).toBe('out');
    const rt = caravanRuntime(g);
    const trips = () => rt.coarse.arrived + rt.coarse.plundered;
    const trips0 = trips();
    const done0 = rt.done;
    const s0 = g.strayP;
    // (in a realm phase, as the offline pay runs: outside one no read would count as a stray)
    const bad = watch(g, () => void inRealm(g, () => g.sim.catchUp(7200)));
    // one trip more than the musters missed meanwhile: b's wagon, once
    expect(activeCaravan(g)).toBeNull();
    expect(rt.done).toBeGreaterThan(done0);
    expect(trips() - trips0).toBe(rt.done - done0 + 1);
    expect(g.s.sponsorCargo).toBeUndefined();
    const what = `${cv.sponsor!.qty} ${MAT[cv.sponsor!.mat].name}`;
    const ends = [
      CARAVAN_SAID.delivered(true, OUTPOST_SHORT, what, `${cv.sponsor!.price}g`, SPONSOR_SHARE),
      CARAVAN_SAID.returned(true, OUTPOST_SHORT, what),
      CARAVAN_SAID.lost(true, true),
      CARAVAN_SAID.lost(true, false),
    ];
    const held = g.s.market.away![b.ref].notes!.filter((t) => ends.includes(t));
    expect(held).toHaveLength(1);
    const before = said.length;
    const back = rejoin(g, gone);
    const atJoin = said.slice(before).filter((l) => ends.includes(l.text));
    expect(atJoin).toEqual([{ ref: back.ref, text: held[0] }]);
    expect(said.filter((l) => ends.includes(l.text))).toHaveLength(1);
    expect(g.s.market.away).toBeUndefined();
    expect(g.strayP).toBeGreaterThan(s0);
    expect(bad[0] ?? '').toBe('');
    expect(bad).toEqual([]);
  }, 120000);
});
