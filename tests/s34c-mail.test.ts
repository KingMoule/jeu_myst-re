// S3.4c: what waits for a player who is away besides gold and goods (lines, counters), and a sponsor's sales and unsold
// crates by owner (docs/design/server-s3.md "Build plan S3.4c" §3, mail.ts, caravans.ts sponsorOf). Pattern: the first test
// of tests/s34c-guards.test.ts.
import { describe, expect, it } from 'vitest';
import { CARAVAN_SAID } from '../src/data/caravans';
import { MAT } from '../src/data/items';
import { OUTPOST_SHORT } from '../src/data/outpost';
import { charOf, type Actor } from '../src/game/actor';
import { CARAVAN_REF, SCORCH_CV_REF, SPONSOR_REF, SPONSOR_SHARE, sponsorOf, sponsorOwner } from '../src/game/caravans';
import { Game } from '../src/game/game';
import { countMat } from '../src/game/inventory';
import { AWAY_NOTES, countFor, tellFor } from '../src/game/mail';
import { migrate, saveJson } from '../src/game/save';
import { fresh, heard, SEED, second } from './s33b-kit';
import { drift, inRealm, leave, purse, rejoin } from './s34-kit';
import { noAgents } from './s34c-kit';

/** Two players with empty bags and purses, no adventurer about. */
function two() {
  const g = fresh();
  const a = g.actor;
  const b = second(g);
  noAgents(g);
  for (const x of [a, b]) purse(g, x, 0);
  return { g, a, b };
}

const stats = (g: Game, x: Actor) => charOf(g, x).stats;

describe('S3.4c the mail', () => {
  it("b in the game: tellFor(g, b.ref, 'x') is heard at once by b alone (a system line); countFor adds to charOf(g, b).stats at once (caravans 1 and 1 more is 2; sponsorGold 0.26 is 0.3, 0.26 more 0.6: kept to a tenth); a's stats do not move and g.s.market.away stays undefined", () => {
    const { g, a, b } = two();
    const mine = JSON.parse(JSON.stringify(stats(g, a)));
    const said = heard(g);
    tellFor(g, b.ref, 'x');
    expect(said).toEqual([{ ref: b.ref, text: 'x' }]);
    expect(g.chat[g.chat.length - 1]).toMatchObject({ text: 'x', kind: 'system' });
    countFor(g, b.ref, 'caravans', 1);
    expect(stats(g, b).caravans).toBe(1);
    countFor(g, b.ref, 'caravans', 1);
    expect(stats(g, b).caravans).toBe(2);
    countFor(g, b.ref, 'sponsorGold', 0.26);
    expect(stats(g, b).sponsorGold).toBe(0.3);
    countFor(g, b.ref, 'sponsorGold', 0.26);
    expect(stats(g, b).sponsorGold).toBe(0.6);
    expect(stats(g, a)).toEqual(mine);
    expect(g.s.market.away).toBeUndefined();
  });

  it('b away: the same calls in a realm phase are heard by nobody and wait in away[b.ref].notes and .stats; at the join b alone hears the lines, in order, once each, without a toast (no gold, no goods), and has the counters added to their own; away is undefined; a second leave and rejoin says and adds nothing', () => {
    const { g, b } = two();
    Object.assign(stats(g, b), { caravans: 3, sponsorGold: 1 });
    const gone = leave(g, b);
    const said = heard(g);
    inRealm(g, () => {
      tellFor(g, b.ref, 'x');
      tellFor(g, b.ref, 'y');
      countFor(g, b.ref, 'caravans', 1);
      countFor(g, b.ref, 'caravans', 1);
      countFor(g, b.ref, 'sponsorGold', 0.26);
      countFor(g, b.ref, 'sponsorGold', 0.26);
    });
    expect(said).toEqual([]);
    expect(g.s.market.away?.[b.ref].notes).toEqual(['x', 'y']);
    expect(g.s.market.away?.[b.ref].stats).toEqual({ caravans: 2, sponsorGold: 0.6 });
    const back = rejoin(g, gone);
    // (the whole of what was said: two lines, no toast)
    const lines = [{ ref: b.ref, text: 'x' }, { ref: b.ref, text: 'y' }];
    expect(said).toEqual(lines);
    expect(stats(g, back).caravans).toBe(5);
    expect(stats(g, back).sponsorGold).toBe(1.6);
    expect(g.s.market.away).toBeUndefined();
    const again = rejoin(g, leave(g, back));
    expect(said).toEqual(lines);
    expect(stats(g, again).caravans).toBe(5);
    expect(stats(g, again).sponsorGold).toBe(1.6);
    expect(g.s.market.away).toBeUndefined();
  });

  it('more than AWAY_NOTES lines for one absent player: the last AWAY_NOTES are kept, in order', () => {
    const { g, b } = two();
    const gone = leave(g, b);
    const lines = Array.from({ length: AWAY_NOTES + 3 }, (_, i) => `line ${i}`);
    inRealm(g, () => lines.forEach((t) => tellFor(g, b.ref, t)));
    const kept = lines.slice(-AWAY_NOTES);
    expect(kept.length).toBe(AWAY_NOTES);
    expect(g.s.market.away?.[b.ref].notes).toEqual(kept);
    const said = heard(g);
    rejoin(g, gone);
    expect(said).toEqual(kept.map((text) => ({ ref: b.ref, text })));
  });

  it("sponsorOf(sponsorOwner(ref)) is ref for 'player', 'p:Bryn', 'p:constructor' and 'p:a:b', and sponsorOwner('player') is SPONSOR_REF; sponsorOf is null for 'a1', CARAVAN_REF, SCORCH_CV_REF, 'sponsor:', 'sponsor:a1', 'p:Bryn' and ''", () => {
    for (const ref of ['player', 'p:Bryn', 'p:constructor', 'p:a:b']) expect(sponsorOf(sponsorOwner(ref))).toBe(ref);
    expect(sponsorOwner('player')).toBe(SPONSOR_REF);
    for (const owner of ['a1', CARAVAN_REF, SCORCH_CV_REF, 'sponsor:', 'sponsor:a1', 'p:Bryn', '']) expect(sponsorOf(owner)).toBeNull();
  });

  it("a sale at the factor, 100 gold credited in a realm phase to sponsorOwner(b.ref): b here gets 100 * SPONSOR_SHARE in their purse and as much in stats.sponsorGold, the ledger's goldOut 'caravan goods' the rest, a nothing; credited to 'sponsor' a gets it; b away: it waits in away[b.ref].gold and .stats.sponsorGold (sales stays 0) and is theirs at the join, once; each time drift(g) goes up by exactly the 100 no buyer paid", () => {
    const { g, a, b } = two();
    const part = 100 * SPONSOR_SHARE;
    const cut = () => g.s.ledger.goldOut['caravan goods'] ?? 0;
    const sale = (owner: string) => inRealm(g, () => g.credit(owner, 100, 'market sale'));
    // b in the game
    const mine = JSON.parse(JSON.stringify(stats(g, a)));
    let d0 = drift(g);
    let c0 = cut();
    sale(sponsorOwner(b.ref));
    expect(charOf(g, b).gold).toBeCloseTo(part, 6);
    expect(stats(g, b).sponsorGold).toBeCloseTo(part, 6);
    expect(cut() - c0).toBeCloseTo(100 - part, 6);
    expect(charOf(g, a).gold).toBe(0);
    expect(stats(g, a)).toEqual(mine);
    expect(drift(g) - d0).toBeCloseTo(100, 6);
    // the solo player's own owner
    d0 = drift(g);
    c0 = cut();
    sale(SPONSOR_REF);
    expect(charOf(g, a).gold).toBeCloseTo(part, 6);
    expect(stats(g, a).sponsorGold).toBeCloseTo(part, 6);
    expect(charOf(g, b).gold).toBeCloseTo(part, 6);
    expect(stats(g, b).sponsorGold).toBeCloseTo(part, 6);
    expect(cut() - c0).toBeCloseTo(100 - part, 6);
    expect(drift(g) - d0).toBeCloseTo(100, 6);
    // b away
    purse(g, b, 0);
    const gone = leave(g, b);
    d0 = drift(g);
    c0 = cut();
    sale(sponsorOwner(b.ref));
    const held = g.s.market.away?.[b.ref];
    expect(held?.gold).toBeCloseTo(part, 6);
    expect(held?.stats?.sponsorGold).toBeCloseTo(part, 6);
    expect(held?.sales).toBe(0);
    expect(cut() - c0).toBeCloseTo(100 - part, 6);
    expect(charOf(g, a).gold).toBeCloseTo(part, 6);
    expect(drift(g) - d0).toBeCloseTo(100, 6);
    const back = rejoin(g, gone);
    expect(charOf(g, back).gold).toBeCloseTo(part, 6);
    expect(stats(g, back).sponsorGold).toBeCloseTo(2 * part, 6);
    expect(g.s.market.away).toBeUndefined();
    expect(drift(g) - d0).toBeCloseTo(100, 6);
    const again = rejoin(g, leave(g, back));
    expect(charOf(g, again).gold).toBeCloseTo(part, 6);
    expect(stats(g, again).sponsorGold).toBeCloseTo(2 * part, 6);
    expect(drift(g) - d0).toBeCloseTo(100, 6);
  });

  it("unsold crates, 7 hide given in a realm phase to sponsorOwner(b.ref): b here has them in b.mine.mailbox.mats, not in their bags, and hears nothing; given to 'sponsor' they are in g.s.market.mailbox.mats; b away: away[b.ref].mats.hide is 7 with the note CARAVAN_SAID.unsold(OUTPOST_SHORT, '7 ' + MAT.hide.name), g.s.market.mailbox is untouched, and at the join b has 7 hide in their bags, that line and one toast that starts 'Waiting for you'", () => {
    const { g, a, b } = two();
    const crates = (owner: string) => inRealm(g, () => g.giveMat(owner, 'hide', 7));
    const said = heard(g);
    // b in the game
    crates(sponsorOwner(b.ref));
    expect(b.mine.mailbox?.mats.hide).toBe(7);
    expect(countMat(charOf(g, b).inv, 'hide')).toBe(0);
    expect(said).toEqual([]);
    // the solo player's own owner
    const realm0 = g.s.market.mailbox.mats.hide ?? 0;
    crates(SPONSOR_REF);
    expect((g.s.market.mailbox.mats.hide ?? 0) - realm0).toBe(7);
    expect(countMat(charOf(g, a).inv, 'hide')).toBe(0);
    expect(b.mine.mailbox?.mats.hide).toBe(7);
    // b away
    const gone = leave(g, b);
    const box = JSON.parse(JSON.stringify(g.s.market.mailbox));
    const told = said.length;
    crates(sponsorOwner(b.ref));
    const line = CARAVAN_SAID.unsold(OUTPOST_SHORT, `7 ${MAT.hide.name}`);
    expect(g.s.market.away?.[b.ref].mats.hide).toBe(7);
    expect(g.s.market.away?.[b.ref].notes).toEqual([line]);
    expect(g.s.market.mailbox).toEqual(box);
    expect(said.length).toBe(told);
    const back = rejoin(g, gone);
    expect(countMat(charOf(g, back).inv, 'hide')).toBe(7);
    expect(said.slice(told)).toEqual([
      { ref: b.ref, text: line },
      { ref: b.ref, text: expect.stringMatching(/^Waiting for you/) },
    ]);
    expect(g.s.market.mailbox).toEqual(box);
    expect(g.s.market.away).toBeUndefined();
  });

  it("an absent player's market sale alone still says 'Your sell orders filled while you were away: +100g' at the join; the same with one tellFor line says 'Waiting for you: +100g'", () => {
    const { g, b } = two();
    const said = heard(g);
    let gone = leave(g, b);
    inRealm(g, () => g.credit(b.ref, 100, 'market sale'));
    const back = rejoin(g, gone);
    expect(said).toEqual([{ ref: b.ref, text: 'Your sell orders filled while you were away: +100g' }]);
    said.length = 0;
    gone = leave(g, back);
    inRealm(g, () => {
      g.credit(b.ref, 100, 'market sale');
      tellFor(g, b.ref, 'x');
    });
    rejoin(g, gone);
    expect(said).toEqual([
      { ref: b.ref, text: 'x' },
      { ref: b.ref, text: 'Waiting for you: +100g' },
    ]);
  });

  it("the realm saved with b's gold, lines and counters waiting, loaded (new Game(migrate(JSON.parse(saveJson(g.s))), SEED)): b joins it and gets all of it once", () => {
    const { g, b } = two();
    const gone = leave(g, b);
    inRealm(g, () => {
      g.credit(b.ref, 100, 'market sale');
      tellFor(g, b.ref, 'x');
      tellFor(g, b.ref, 'y');
      countFor(g, b.ref, 'caravans', 1);
      countFor(g, b.ref, 'sponsored', 1);
      countFor(g, b.ref, 'sponsorGold', 0.6);
    });
    const counters = { caravans: 1, sponsored: 1, sponsorGold: 0.6 };
    const h = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    expect(h.s.market.away?.[b.ref]).toMatchObject({ gold: 100, sales: 1, notes: ['x', 'y'], stats: counters });
    const said = heard(h);
    const back = rejoin(h, gone);
    const lines = [
      { ref: b.ref, text: 'x' },
      { ref: b.ref, text: 'y' },
      { ref: b.ref, text: 'Waiting for you: +100g' },
    ];
    expect(said).toEqual(lines);
    expect(charOf(h, back).gold).toBe(100);
    expect(stats(h, back)).toMatchObject(counters);
    expect(h.s.market.away).toBeUndefined();
    const again = rejoin(h, leave(h, back));
    expect(said).toEqual(lines);
    expect(charOf(h, again).gold).toBe(100);
    expect(stats(h, again)).toMatchObject(counters);
    expect(h.s.market.away).toBeUndefined();
  });

  it("damaged entries never throw and pay nothing odd: notes 'x', notes [1, null, 'ok'] (only 'ok' is said), stats [], stats { caravans: -3, sponsored: 'x', sponsorGold: NaN, constructor: 5 } (no counter moves, no key is added to b's stats)", () => {
    const { g, b } = two();
    Object.assign(stats(g, b), { caravans: 2, sponsored: 1, sponsorGold: 0.5 });
    const cases: [Record<string, unknown>, string[]][] = [
      [{ notes: 'x' }, []],
      [{ notes: [1, null, 'ok'] }, ['ok']],
      [{ stats: [] }, []],
      [{ stats: { caravans: -3, sponsored: 'x', sponsorGold: NaN, constructor: 5 } }, []],
    ];
    const said = heard(g);
    let who = b;
    for (const [damage, texts] of cases) {
      const gone = leave(g, who);
      const before = { ...gone.ch.stats };
      g.s.market.away = { [b.ref]: { gold: 0, mats: {}, items: [], sales: 0, ...damage } } as never;
      said.length = 0;
      expect(() => (who = rejoin(g, gone))).not.toThrow();
      expect(said).toEqual(texts.map((text) => ({ ref: b.ref, text })));
      expect(stats(g, who)).toEqual(before);
      expect(Object.keys(stats(g, who))).toEqual(Object.keys(before));
      expect(charOf(g, who).gold).toBe(0);
      expect(charOf(g, who).inv.filter(Boolean)).toEqual([]);
      expect(g.s.market.away).toBeUndefined();
    }
  });
});
