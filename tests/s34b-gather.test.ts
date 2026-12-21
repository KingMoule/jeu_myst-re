// S3.4b: gatherings with several players (docs/design/server-s3.md "Build plan S3.4b" §3 "Gatherings", "A player who is
// away"). Worked example: tests/s34b-board.test.ts, first test.
import { describe, expect, it } from 'vitest';
import { charOf, type Actor } from '../src/game/actor';
import { PATRON_BY_ID, REP_TIERS, TITLE_TIER } from '../src/game/contracts';
import type { Game } from '../src/game/game';
import {
  AGENT_SPONSOR_GOLD, GATHER_ATTEND_REP, GATHER_HONOUR_REP, GATHER_KINDS, GATHER_LEAD, GATHER_PLAYER_CAP, GATHER_REP_CAP, SPONSOR_COOLDOWN,
  SPONSOR_FEE, SPONSOR_GUEST_REP, SPONSOR_REP, SPONSOR_TIER, agentArrives, maybeAgentSponsor, playerGive, playerGiftRep, playerGiftRoom,
  playerGiftThanks, sanitizeContracts5, sponsorBlock, sponsorWait, type Gathering,
} from '../src/game/gatherings';
import { countMat } from '../src/game/inventory';
import type { AgentState } from '../src/game/state';
import { as, fresh, heard, second } from './s33b-kit';
import { inRealm, leave, purse, rejoin } from './s34-kit';
import { endIt, gather, gatherTick, goTo, sponsor, standing } from './s34b-kit';

const HOST = 'ressa';
const P = PATRON_BY_ID[HOST];
const K = GATHER_KINDS[HOST];
const TROUT = 'fish_trout';

/** Player `x`'s own standing with the host. */
const rep = (x: Actor) => x.mine.contracts?.rep?.[HOST] ?? 0;

/** Player `x` gives `n` trout from otherwise empty bags and an empty purse. */
function give(g: Game, x: Actor, n: number) {
  purse(g, x, 0, { [TROUT]: n });
  const r = as(g, x, () => playerGive(g, TROUT));
  expect(r.ok).toBe(true);
  return r;
}

/** The players stand at the gathering and the realm's tick greets them. */
function arrive(g: Game, G: Gathering, ...players: Actor[]) {
  for (const x of players) goTo(g, x, G);
  gatherTick(g);
}

/** Who heard a line holding `text`, one entry per line heard. */
const refs = (out: { ref: string; text: string }[], text: string) => out.filter((l) => l.text.includes(text)).map((l) => l.ref);

/** The only adventurer online, rich and Trusted by the host. */
function richAdventurer(g: Game): AgentState {
  for (const x of g.s.agents) x.online = false;
  const w = g.s.agents[0];
  Object.assign(w, { online: true, gold: AGENT_SPONSOR_GOLD + SPONSOR_FEE, patronRep: { [HOST]: REP_TIERS[SPONSOR_TIER].at } });
  return w;
}

describe('S3.4b gatherings', () => {
  it('the realm\'s tick greets every player who stands there: a and b near, both in came once (two ticks), GATHER_ATTEND_REP standing on each one\'s own record, each hears their own "You join"; a third player far off and a fourth near but below the Stair (rt.delve set) are not in came', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const c = second(g, 'Cole');
    const d = second(g, 'Dara');
    const G = gather(g, HOST);
    goTo(g, a, G);
    goTo(g, b, G);
    goTo(g, c, G, true);
    goTo(g, d, G);
    d.rt.delve = {} as never;
    const out = heard(g);
    gatherTick(g);
    g.s.time += 5;
    gatherTick(g);
    expect(G.came).toEqual([a.ref, b.ref]);
    expect([rep(a), rep(b), rep(c), rep(d)]).toEqual([GATHER_ATTEND_REP, GATHER_ATTEND_REP, 0, 0]);
    expect(refs(out, `You join the ${K.name} (+${GATHER_ATTEND_REP} standing)`)).toEqual([a.ref, b.ref]);
    expect(refs(out, `You join ${P.name}'s ${K.name}.`)).toEqual([a.ref, b.ref]);
  });

  it('gifts: a and b each give 12 trout at the same gathering: each has their own room (GATHER_PLAYER_CAP), their own cap (GATHER_REP_CAP: playerGiftRep is 0 for both after it), their own thanks in gold and gatherGifts; repGiven holds a\'s, repBy["p:Bryn"] b\'s; the ledger\'s contracts grew by both thanks', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const G = gather(g, HOST);
    arrive(g, G, a, b);
    const ledger = g.s.ledger.goldIn.contracts ?? 0;
    const thanksA = playerGiftThanks(a.mine, G, TROUT, GATHER_PLAYER_CAP);
    const thanksB = playerGiftThanks(b.mine, G, TROUT, GATHER_PLAYER_CAP);

    const ra = give(g, a, GATHER_PLAYER_CAP);
    expect(playerGiftRoom(G, a.ref)).toBe(0);
    expect(playerGiftRoom(G, b.ref)).toBe(GATHER_PLAYER_CAP);
    expect(playerGiftRep(b.mine, G, TROUT, GATHER_PLAYER_CAP, b.ref)).toBe(GATHER_REP_CAP);
    const mineA = G.repGiven!;
    expect(mineA).toBeGreaterThanOrEqual(GATHER_REP_CAP);
    expect(G.repBy).toBeUndefined();

    const rb = give(g, b, GATHER_PLAYER_CAP);
    expect(playerGiftRoom(G, b.ref)).toBe(0);
    expect(G.repGiven).toBe(mineA);
    // the same gift as a's, so the same count, under b's ref alone
    expect(G.repBy).toEqual({ [b.ref]: mineA });

    for (const [x, r, thanks] of [[a, ra, thanksA], [b, rb, thanksB]] as const) {
      expect(r.rep).toBe(GATHER_REP_CAP);
      expect(rep(x)).toBe(GATHER_ATTEND_REP + GATHER_REP_CAP);
      expect(playerGiftRep(x.mine, G, TROUT, 1, x.ref)).toBe(0);
      expect(thanks).toBeGreaterThan(0);
      expect(r.gold).toBe(thanks);
      expect(charOf(g, x).gold).toBe(thanks);
      expect(countMat(charOf(g, x).inv, TROUT)).toBe(0);
      expect(x.mine.contracts!.gatherGifts).toBe(GATHER_PLAYER_CAP);
    }
    expect((g.s.ledger.goldIn.contracts ?? 0) - ledger).toBe(thanksA + thanksB);
  });

  it('the host\'s perk is the holder\'s: at ressa\'s table with b Honoured by ressa and a a stranger, b\'s gift of 2 trout earns twice a\'s standing, each is paid playerGiftThanks of their own record, and b\'s is the larger', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    standing(b, { [HOST]: REP_TIERS[TITLE_TIER].at });
    const G = gather(g, HOST);
    arrive(g, G, a, b);
    const before = [rep(a), rep(b)];
    const thanksA = playerGiftThanks(a.mine, G, TROUT, 2);
    const thanksB = playerGiftThanks(b.mine, G, TROUT, 2);
    const ra = give(g, a, 2);
    const rb = give(g, b, 2);
    expect(ra.rep).toBeGreaterThan(0);
    expect(rb.rep).toBe(2 * ra.rep!);
    expect([rep(a) - before[0], rep(b) - before[1]]).toEqual([ra.rep, rb.rep]);
    expect([ra.gold, rb.gold]).toEqual([thanksA, thanksB]);
    expect([charOf(g, a).gold, charOf(g, b).gold]).toEqual([thanksA, thanksB]);
    expect(thanksB).toBeGreaterThan(thanksA);
  });

  it('honours: b gave the most: b\'s record gains GATHER_HONOUR_REP, a\'s nothing, the closing line says "to Bryn" once and b alone gets the "A toast to you" toast; the log has top "Bryn", you true (a came) and who ["p:Bryn"]', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const G = gather(g, HOST);
    arrive(g, G, a, b);
    give(g, a, 1);
    give(g, b, 3);
    const before = [rep(a), rep(b)];
    const out = heard(g);
    endIt(g, G);
    expect([rep(a) - before[0], rep(b) - before[1]]).toEqual([0, GATHER_HONOUR_REP]);
    expect(refs(out, 'to Bryn, the most generous guest')).toHaveLength(1);
    expect(refs(out, 'A toast to you')).toEqual([b.ref]);
    expect(g.s.contracts.gatherLog![0]).toMatchObject({ top: 'Bryn', you: true, who: [b.ref] });
  });

  it('an adventurer gave the most: no player\'s standing moves at the end, the adventurer has GATHER_HONOUR_REP more with the host and the deed, and no "A toast to you" is heard', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const w = g.s.agents[0];
    const G = gather(g, HOST);
    arrive(g, G, a, b);
    give(g, a, 1);
    give(g, b, 1);
    inRealm(g, () => agentArrives(g, w, G, false));
    G.by[w.id] = 50;
    const players = () => JSON.stringify([a.mine.contracts!.rep, b.mine.contracts!.rep]);
    const before = players();
    const theirs = w.patronRep![HOST];
    const out = heard(g);
    endIt(g, G);
    expect(players()).toBe(before);
    expect(w.patronRep![HOST] - theirs).toBe(GATHER_HONOUR_REP);
    expect(w.deeds!.map((d) => d.text)).toContain(`Was guest of honour at ${P.name}'s ${K.name}.`);
    expect(refs(out, `to ${w.name}, the most generous guest`)).toHaveLength(1);
    expect(refs(out, 'A toast to you')).toEqual([]);
  });

  it('b sponsors: the fee leaves b\'s purse (ledger sponsorship), sponsorAt and sponsored are on b\'s record and not on a\'s, both players hear the "soon" toast; as a, sponsorBlock says "already announced"; at the end b alone is thanked, with SPONSOR_REP plus one per guest but b (up to 10)', () => {
    // two guests but b (under the cap), then thirteen (over it)
    for (const adventurers of [1, 12]) {
      const g = fresh();
      const a = g.actor;
      const b = second(g);
      purse(g, b, 0);
      const gold = charOf(g, a).gold;
      const sink = g.s.ledger.goldOut.sponsorship ?? 0;
      const out = heard(g);
      const G = sponsor(g, b, HOST); // (b is given the fee on top of an empty purse)
      expect(charOf(g, b).gold).toBe(0);
      expect(charOf(g, a).gold).toBe(gold);
      expect((g.s.ledger.goldOut.sponsorship ?? 0) - sink).toBe(SPONSOR_FEE);
      expect(b.mine.contracts!.sponsorAt).toBe(G.at - GATHER_LEAD); // (when it was announced)
      expect(b.mine.contracts!.sponsored).toBe(1);
      expect(a.mine.contracts!.sponsorAt).toBeUndefined();
      expect(a.mine.contracts!.sponsored).toBeUndefined();
      expect(refs(out, `the ${K.name} soon`)).toEqual([a.ref, b.ref]);
      expect(refs(out, `will host the ${K.name}`)).toHaveLength(1); // the realm's line: once, by name
      expect(refs(out, `the ${K.name}, sponsored by Bryn,`)).toHaveLength(1);
      standing(a, { [HOST]: REP_TIERS[SPONSOR_TIER].at });
      expect(as(g, a, () => sponsorBlock(g, HOST))).toContain('already announced');

      arrive(g, G, a, b);
      const guests = g.s.agents.slice(0, adventurers);
      inRealm(g, () => guests.forEach((w) => agentArrives(g, w, G, false)));
      const others = G.came.filter((x) => x !== b.ref).length;
      expect(others).toBe(adventurers + 1);
      const pts = SPONSOR_REP + Math.min(SPONSOR_GUEST_REP, others);
      const before = [rep(a), rep(b)];
      endIt(g, G);
      expect([rep(a) - before[0], rep(b) - before[1]]).toEqual([0, pts]);
      expect(refs(out, 'thanks you for sponsoring')).toEqual([b.ref]);
      expect(refs(out, `(+${pts} standing)`)).toEqual([b.ref]);
    }
  });

  it('the wait after b\'s gathering: sponsorWait(g.s, b.mine) > 0 and sponsorWait(g.s, a.mine) is 0; a sponsors the next at once; maybeAgentSponsor with dt 1e9 and a rich Trusted adventurer pays nobody while b\'s wait runs, and pays once it is over; after an adventurer\'s both players wait', () => {
    const afterBs = () => {
      const g = fresh();
      const a = g.actor;
      const b = second(g);
      endIt(g, sponsor(g, b, HOST));
      expect(sponsorWait(g.s, b.mine)).toBeGreaterThan(0);
      expect(sponsorWait(g.s, a.mine)).toBe(0);
      return { g, a, b };
    };

    const one = afterBs();
    const next = sponsor(one.g, one.a, HOST); // (throws if refused)
    expect(next.sponsor).toBe(one.a.ref);
    // and the solo player's own wait (their record is the realm's) is not a newcomer's
    expect(sponsorWait(one.g.s, one.a.mine)).toBeGreaterThan(0);
    expect(sponsorWait(one.g.s, second(one.g, 'Cole').mine)).toBe(0);

    const { g, a, b } = afterBs();
    const w = richAdventurer(g);
    const purseBefore = w.gold;
    const tryIt = () => inRealm(g, () => maybeAgentSponsor(g, 1e9, false));
    expect(tryIt()).toBeNull();
    const over = b.mine.contracts!.sponsorAt! + SPONSOR_COOLDOWN;
    g.s.time = over - 1;
    expect(tryIt()).toBeNull();
    expect(w.gold).toBe(purseBefore);
    g.s.time = over;
    expect(tryIt()).toBe(w);
    expect(w.gold).toBe(purseBefore - SPONSOR_FEE);
    expect(sponsorWait(g.s, a.mine)).toBeGreaterThan(0);
    expect(sponsorWait(g.s, b.mine)).toBeGreaterThan(0);
  });

  it('b sponsors, gives the most and leaves before the end: the closing line says "Raise a cup to Bryn" and "to Bryn", market.away["p:Bryn"].rep has SPONSOR_REP + guests + GATHER_HONOUR_REP for the host; b rejoins: that much standing once, the line "did not forget your part", away gone; a second leave and rejoin gives nothing', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const G = sponsor(g, b, HOST);
    arrive(g, G, a, b);
    give(g, a, 1);
    give(g, b, 3);
    const before = rep(b);
    const doc = leave(g, b);
    const out = heard(g);
    endIt(g, G);
    const guests = G.came.filter((x) => x !== doc.ref).length;
    expect(guests).toBe(1);
    const owed = SPONSOR_REP + guests + GATHER_HONOUR_REP;
    const closing = out.filter((l) => l.text.includes(`The ${K.name} ends`));
    expect(closing).toHaveLength(1);
    expect(closing[0].text).toContain('Raise a cup to Bryn');
    expect(closing[0].text).toContain('to Bryn, the most generous guest');
    expect(g.s.market.away![doc.ref].rep).toEqual({ [HOST]: owed });

    const back = rejoin(g, doc);
    expect(rep(back)).toBe(before + owed);
    expect(refs(out, 'did not forget your part')).toEqual([back.ref]);
    expect(g.s.market.away?.[back.ref]).toBeUndefined();
    const again = rejoin(g, leave(g, back));
    expect(rep(again)).toBe(before + owed);
    expect(refs(out, 'did not forget your part')).toHaveLength(1);
  });

  it('b gave the most, did not sponsor and left: the line and the log say "an absent wayfarer"', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const G = gather(g, HOST);
    arrive(g, G, a, b);
    give(g, a, 1);
    give(g, b, 3);
    leave(g, b);
    const out = heard(g);
    endIt(g, G);
    const closing = out.filter((l) => l.text.includes(`The ${K.name} ends`));
    expect(closing).toHaveLength(1);
    expect(closing[0].text).toContain('to an absent wayfarer, the most generous guest');
    expect(closing[0].text).not.toContain('Bryn');
    expect(g.s.contracts.gatherLog![0].top).toBe('an absent wayfarer');
  });

  it('standing that waits can name you: b left with 355 points with the host: the join says the "did not forget" line and then names b (title set on b\'s record); damaged entries in away.rep (an unknown patron, NaN, -5, a string) are left out and the join does not throw', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const G = gather(g, HOST);
    arrive(g, G, a, b);
    give(g, b, 3);
    const had = REP_TIERS[TITLE_TIER].at - 5;
    expect(had).toBe(355);
    standing(b, { [HOST]: had });
    const doc = leave(g, b);
    endIt(g, G);
    const owed = g.s.market.away![doc.ref].rep!;
    expect(owed).toEqual({ [HOST]: GATHER_HONOUR_REP });
    Object.assign(owed as Record<string, unknown>, { nobody: 7, pell: NaN, wynna: -5, haldric: 'ten' });

    const out = heard(g);
    let back!: Actor;
    expect(() => (back = rejoin(g, doc))).not.toThrow();
    const forgot = out.findIndex((l) => l.text.includes('did not forget your part'));
    const named = out.findIndex((l) => l.text.includes(`names you "${P.title}"`));
    expect(forgot).toBeGreaterThanOrEqual(0);
    expect(named).toBeGreaterThan(forgot);
    expect([out[forgot].ref, out[named].ref]).toEqual([back.ref, back.ref]);
    expect(refs(out, 'did not forget your part')).toHaveLength(1);
    expect(back.mine.contracts!.title).toBe(HOST);
    expect(back.mine.contracts!.rep).toEqual({ [HOST]: had + GATHER_HONOUR_REP });
  });

  it('offline (endIt quiet): with b the sponsor and a the most generous, the same standing as live reaches each one\'s own record and the log is the same; the closing line, the thanks and "A toast to you" are not heard', () => {
    const run = (quiet: boolean) => {
      const g = fresh();
      const a = g.actor;
      const b = second(g);
      const G = sponsor(g, b, HOST);
      arrive(g, G, a, b);
      give(g, a, 3);
      give(g, b, 1);
      const before = [rep(a), rep(b)];
      const out = heard(g);
      endIt(g, G, quiet);
      return {
        gains: [rep(a) - before[0], rep(b) - before[1]],
        log: g.s.contracts.gatherLog![0],
        heard: [`The ${K.name} ends`, 'thanks you for sponsoring', 'A toast to you'].map((t) => refs(out, t).length),
      };
    };
    const live = run(false);
    const offline = run(true);
    expect(live.gains).toEqual([GATHER_HONOUR_REP, SPONSOR_REP + 1]);
    expect(offline.gains).toEqual(live.gains);
    expect(offline.log).toEqual(live.log);
    expect(live.heard).toEqual([1, 1, 1]);
    expect(offline.heard).toEqual([0, 0, 0]);
  });

  it('sanitizeContracts5: repBy that is an array or null is dropped, a NaN or negative entry in it too, a good one stays; in a solo game, after a gift at a gathering the player sponsored and its end, JSON.stringify(g.s.contracts) has no key repBy, who, to or sponsorName', () => {
    const g = fresh();
    const loaded = (repBy: unknown) => {
      const gathering = { id: 1, patron: HOST, x: 1, y: 1, at: g.now, ends: g.now + 100, by: {}, came: [], repBy };
      const raw = { time: g.now, contracts: { gathering } };
      sanitizeContracts5(raw);
      expect(raw.contracts.gathering).toBeDefined();
      return raw.contracts.gathering;
    };
    expect(loaded([5])).not.toHaveProperty('repBy');
    expect(loaded(null)).not.toHaveProperty('repBy');
    expect(loaded({ 'p:Bryn': 5, 'p:Cole': NaN, 'p:Dara': -1 }).repBy).toEqual({ 'p:Bryn': 5 });

    const a = g.actor;
    const G = sponsor(g, a, HOST);
    arrive(g, G, a);
    give(g, a, 2);
    endIt(g, G);
    expect(G.done).toBe(true);
    expect(G.repGiven).toBeGreaterThan(0);
    expect(g.s.contracts.gatherLog![0]).toMatchObject({ sponsor: 'Wick', top: 'Wick', you: true });
    const saved = JSON.stringify(g.s.contracts);
    for (const key of ['repBy', 'who', 'to', 'sponsorName']) expect(saved).not.toContain(`"${key}":`);
  });

  // added at the review
  it('three players, the same most: one guest of honour (the first to give), away; the sponsor thanked, away too; the third gets nothing, whatever the order they come back in, and nobody is given another\'s', () => {
    for (const back of [[0, 1], [1, 0]]) {
      const g = fresh();
      const a = g.actor;
      const b = second(g);
      const c = second(g, 'Cole');
      const G = sponsor(g, b, HOST);
      arrive(g, G, a, b, c);
      give(g, c, 3);
      give(g, a, 3);
      const before = [rep(a), rep(b), rep(c)];
      const docs = [leave(g, b), leave(g, c)];
      const out = heard(g);
      endIt(g, G);
      gatherTick(g); // (a second tick after the end closes nothing again)
      const thanks = SPONSOR_REP + 2;
      expect(g.s.market.away![b.ref].rep).toEqual({ [HOST]: thanks });
      expect(g.s.market.away![c.ref].rep).toEqual({ [HOST]: GATHER_HONOUR_REP });
      expect(rep(a)).toBe(before[0]);
      expect(refs(out, `The ${K.name} ends`)).toHaveLength(1);
      expect(refs(out, 'to an absent wayfarer, the most generous guest')).toHaveLength(1);

      // the realm is saved and loaded in between: what it holds is plain data
      g.s.market.away = JSON.parse(JSON.stringify(g.s.market.away));
      const now: Actor[] = [];
      for (const i of back) now[i] = rejoin(g, docs[i]);
      expect([rep(a), rep(now[0]), rep(now[1])]).toEqual([before[0], before[1] + thanks, before[2] + GATHER_HONOUR_REP]);
      expect(refs(out, 'did not forget your part').sort()).toEqual([b.ref, c.ref].sort());
      expect(g.s.market.away).toBeUndefined();
    }
  });
});
