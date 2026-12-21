// S3.4b: requests, commissions, the Moot's order, gear orders, standing and titles with several players
// (docs/design/server-s3.md "Build plan S3.4b" §3). The first test is the worked example of the step's tests.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { charOf, type Actor } from '../src/game/actor';
import {
  MAX_CONTRACTS, PATRONS, PATRON_BY_ID, PATRON_BY_NAME, REP_TIERS, RIVAL_SHARE, SECRET_TIER, TITLE_TIER, WEEK,
  agentsTakeContracts, contractRep, grandDeliver, grandOf, isFor, makeGearContract, noticesSeen, patronSecret,
  playerGearHandIn, playerGearReward, playerHandIn, playerKnowsRecipe, playerRep, playerReward, playerTitle, repOf,
  sanitizeContracts3, sanitizeContracts4, setPlayerTitle, tickContracts, type Contract,
} from '../src/game/contracts';
import type { Game } from '../src/game/game';
import { sanitizeContracts5 } from '../src/game/gatherings';
import { countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { wearTitle } from '../src/game/quests';
import { as, fresh, heard, put, second } from './s33b-kit';
import { inRealm, leave, purse, rejoin } from './s34-kit';
import { gearOrder, request, standing } from './s34b-kit';

const honoured = Object.fromEntries(PATRONS.map((p) => [p.id, 400]));
const QM = PATRON_BY_NAME['the Quartermaster'];
const paidByContracts = (g: Game) => g.s.ledger.goldIn.contracts ?? 0;
const onBoard = (g: Game, id: number) => g.s.contracts.open.some((c) => c.id === id);
const linesOf = (lines: { mat: string; qty: number }[]) => lines.map((l) => ({ mat: l.mat, qty: l.qty }));
/** A sword a gear order will take, alone in the player's bags. */
function sword(g: Game, a: Actor) {
  purse(g, a, 0);
  g.giveItem(a.ref, makeItem(new RNG(3), 'sword', 1, 10, 2));
}
const swords = (g: Game, a: Actor) => charOf(g, a).inv.filter((e) => e?.kind === 'item' && e.item.base === 'sword').length;

describe('S3.4b the board', () => {
  it('a commission is posted to one player by that player\'s own standing, and never takes a notice away from another', () => {
    const g = fresh();
    const a = g.actor; // no standing with anyone
    const b = second(g); // Honoured by every patron
    standing(b, honoured);
    g.s.contracts.open = [];
    const seen = new Map<number, Contract>();
    let least = Infinity;
    for (let i = 0; i < 200; i++) {
      g.s.time += 300;
      inRealm(g, () => tickContracts(g.s, g.roster));
      for (const c of g.s.contracts.open) seen.set(c.id, c);
      for (const x of [a, b]) least = Math.min(least, g.s.contracts.open.filter((c) => isFor(c, x.ref)).length);
      expect(noticesSeen(g.s.contracts.open, g.roster)).toBeLessThanOrEqual(5);
    }
    const mine = [...seen.values()].filter((c) => c.forYou);
    expect(mine.length).toBeGreaterThan(10);
    // the odd ids are b's turn round the roster; a, a stranger to every patron, is never sent one
    expect(mine.every((c) => c.to === b.ref && c.id % 2 === 1)).toBe(true);
    expect(mine.some((c) => isFor(c, a.ref))).toBe(false);
    expect(least).toBeGreaterThanOrEqual(3);
  });

  it('one request, two players: the first hand-in is paid by their own standing (a at 0 points gets c.gold, b Honoured by the patron gets playerReward(b.mine, c), the bonus included), the other gets "gone" and keeps every hide; byPlayer counts on the filler\'s own record only, fulfilled on the realm\'s goes up by one, the ledger\'s contracts by exactly what was paid', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    standing(b, { [QM.id]: 400 });
    for (const [first, other] of [[a, b], [b, a]]) {
      const c = request(g);
      purse(g, a, 0, { [c.mat]: c.qty });
      purse(g, b, 0, { [c.mat]: c.qty });
      const gold = first === a ? c.gold : playerReward(b.mine, c);
      if (first === b) expect(gold).toBeGreaterThan(c.gold);
      const before = { fulfilled: g.s.contracts.fulfilled, ledger: paidByContracts(g), mine: first.mine.contracts?.byPlayer ?? 0, theirs: other.mine.contracts?.byPlayer ?? 0 };
      expect(as(g, first, () => playerHandIn(g, c.id))).toBe('ok');
      expect(as(g, other, () => playerHandIn(g, c.id))).toBe('gone');
      expect(charOf(g, first).gold).toBe(gold);
      expect(countMat(charOf(g, first).inv, c.mat)).toBe(0);
      expect(charOf(g, other).gold).toBe(0);
      expect(countMat(charOf(g, other).inv, c.mat)).toBe(c.qty);
      expect(first.mine.contracts!.byPlayer).toBe(before.mine + 1);
      expect(other.mine.contracts?.byPlayer ?? 0).toBe(before.theirs);
      expect(g.s.contracts.fulfilled).toBe(before.fulfilled + 1);
      expect(paidByContracts(g)).toBe(before.ledger + gold);
    }
  });
  it('a commission with to = b: a hands in the goods and gets "gone" (goods, gold and the notice untouched); agentsTakeContracts at chance 1 with every adventurer online and holding the goods leaves it; b hands it in and is paid by their standing', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    standing(b, { [QM.id]: REP_TIERS[SECRET_TIER].at });
    const c = request(g, { forYou: true, to: b.ref });
    purse(g, a, 0, { [c.mat]: c.qty });
    expect(as(g, a, () => playerHandIn(g, c.id))).toBe('gone');
    expect(charOf(g, a).gold).toBe(0);
    expect(countMat(charOf(g, a).inv, c.mat)).toBe(c.qty);
    expect(g.s.contracts.open.find((x) => x.id === c.id)).toEqual(c);

    const plain = request(g);
    for (const w of g.s.agents) {
      w.online = true;
      w.bag[c.mat] = 100;
    }
    inRealm(g, () => agentsTakeContracts(g, new RNG(1), 1, true));
    expect(onBoard(g, plain.id)).toBe(false); // they were looking: a plain request goes
    expect(onBoard(g, c.id)).toBe(true);

    purse(g, b, 0, { [c.mat]: c.qty });
    const gold = playerReward(b.mine, c);
    expect(gold).toBeGreaterThan(c.gold);
    expect(as(g, b, () => playerHandIn(g, c.id))).toBe('ok');
    expect(charOf(g, b).gold).toBe(gold);
    expect(countMat(charOf(g, b).inv, c.mat)).toBe(0);
    expect(onBoard(g, c.id)).toBe(false);
  });
  it('a commission without to (an older save) and the ones tickContracts(g.s) posts in a solo game with every patron Honoured (no key to on any of them) are the player\'s: isFor is true for "player", false for p:Bryn', () => {
    const g = fresh();
    standing(g.actor, honoured);
    g.s.contracts.open = [];
    const old = request(g, { forYou: true });
    const seen = new Map<number, Contract>();
    for (let i = 0; i < 200; i++) {
      g.s.time += 300;
      tickContracts(g.s);
      for (const c of g.s.contracts.open) seen.set(c.id, c);
    }
    const posted = [...seen.values()].filter((c) => c.id !== old.id);
    expect(posted.every((c) => !('to' in c))).toBe(true);
    const mine = posted.filter((c) => c.forYou);
    expect(mine.length).toBeGreaterThan(10);
    for (const c of [old, ...mine]) {
      expect(isFor(c, 'player')).toBe(true);
      expect(isFor(c, 'p:Bryn')).toBe(false);
    }
  });
  it('b leaves: their commission stays on the board until expiresAt, a still sees at least 3 notices at every tick, and is told "gone" for it; b rejoins before it expires and fills it; a second one that ran out while b was away is off the board', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    g.s.contracts.open = [];
    const c = request(g, { forYou: true, to: b.ref, expiresAt: g.now + 3000 });
    const late = request(g, { forYou: true, to: b.ref, expiresAt: g.now + 600 });
    const away = leave(g, b);
    purse(g, a, 0, { [c.mat]: c.qty });
    for (let i = 0; i < 10; i++) {
      g.s.time += 100;
      inRealm(g, () => tickContracts(g.s, g.roster));
      expect(onBoard(g, c.id)).toBe(g.s.time < c.expiresAt);
      expect(onBoard(g, late.id)).toBe(g.s.time < late.expiresAt);
      expect(g.s.contracts.open.filter((x) => isFor(x, a.ref)).length).toBeGreaterThanOrEqual(3);
    }
    expect(as(g, a, () => playerHandIn(g, c.id))).toBe('gone');
    expect(countMat(charOf(g, a).inv, c.mat)).toBe(c.qty);
    expect(g.s.time).toBeGreaterThan(late.expiresAt);
    expect(g.s.time).toBeLessThan(c.expiresAt);
    const back = rejoin(g, away);
    purse(g, back, 0, { [c.mat]: c.qty });
    expect(as(g, back, () => playerHandIn(g, late.id))).toBe('gone');
    expect(as(g, back, () => playerHandIn(g, c.id))).toBe('ok');
    expect(countMat(charOf(g, back).inv, c.mat)).toBe(0);
    expect(onBoard(g, late.id)).toBe(false);
  });
  it('tickContracts(g.s, []) (nobody in the game) keeps 3 to 5 notices up over 100 ticks of 300 s, none of them forYou, and a gear order made for nobody equals one made for a stranger', () => {
    const g = fresh();
    standing(g.actor, honoured); // not in the list: nobody to send a commission to
    g.s.contracts.open = [];
    for (let i = 0; i < 100; i++) {
      g.s.time += 300;
      tickContracts(g.s, []);
      expect(g.s.contracts.open.length).toBeGreaterThanOrEqual(3);
      expect(g.s.contracts.open.length).toBeLessThanOrEqual(MAX_CONTRACTS);
      expect(g.s.contracts.open.some((c) => c.forYou)).toBe(false);
    }
    const stranger = fresh().roster;
    for (let id = 1; id <= 60; id++) expect(makeGearContract(g.s, id, 0, [])).toEqual(makeGearContract(g.s, id, 0, stranger));
  });
  it('the Moot\'s order: grandOf as a and as b give the same goods and quantities; a delivers everything ("done") while b\'s got stay 0 and done false; b then delivers everything too: each got the gold, the reward goods, gc.rep points with every patron and one grandsDone of their own, and the ledger\'s contracts grew by twice the gold', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    inRealm(g, () => tickContracts(g.s, g.roster));
    const ga = as(g, a, () => grandOf(g))!;
    const gb = as(g, b, () => grandOf(g))!;
    expect(linesOf(gb.lines)).toEqual(linesOf(ga.lines));
    const goods = Object.fromEntries(ga.lines.map((l) => [l.mat, l.qty]));
    const ledger = paidByContracts(g);
    const deliver = (x: Actor) => {
      purse(g, x, 0, goods);
      const before = PATRONS.map((p) => repOf(x.mine, p.id));
      const results = as(g, x, () => ga.lines.map((l) => grandDeliver(g, l.mat)));
      expect(results).toEqual(ga.lines.map((_, i) => (i === ga.lines.length - 1 ? 'done' : 'ok')));
      expect(charOf(g, x).gold).toBe(ga.gold);
      for (const rw of ga.reward) expect(countMat(charOf(g, x).inv, rw.mat)).toBe(rw.qty);
      expect(PATRONS.map((p) => repOf(x.mine, p.id))).toEqual(before.map((v) => v + ga.rep));
      expect(x.mine.contracts!.grandsDone).toBe(1);
    };
    deliver(a);
    const bs = as(g, b, () => grandOf(g))!;
    expect(bs.lines.map((l) => l.got)).toEqual(bs.lines.map(() => 0));
    expect(bs.done).toBe(false);
    expect(b.mine.contracts!.grandsDone ?? 0).toBe(0);
    deliver(b);
    expect(a.mine.contracts!.grandsDone).toBe(1);
    expect(paidByContracts(g)).toBe(ledger + 2 * ga.gold);
  });
  it('the Moot\'s week: b delivers part of a line, the week rolls over (g.s.time to the next WEEK, tickContracts), b\'s order is the new week\'s with got 0; a player who joins now sees the same lines with got 0', () => {
    const g = fresh();
    const b = second(g);
    inRealm(g, () => tickContracts(g.s, g.roster));
    const week = g.s.contracts.grand!.week;
    const first = as(g, b, () => grandOf(g))!.lines[0];
    purse(g, b, 0, { [first.mat]: 2 });
    expect(as(g, b, () => grandDeliver(g, first.mat))).toBe('ok');
    expect(as(g, b, () => grandOf(g))!.lines[0].got).toBe(2);

    g.s.time = (week + 1) * WEEK;
    inRealm(g, () => tickContracts(g.s, g.roster));
    const realm = g.s.contracts.grand!;
    expect(realm.week).toBe(week + 1);
    const next = as(g, b, () => grandOf(g))!;
    expect(next.week).toBe(week + 1);
    expect(linesOf(next.lines)).toEqual(linesOf(realm.lines));
    expect(next.lines.map((l) => l.got)).toEqual(next.lines.map(() => 0));
    expect(next.done).toBe(false);

    // the solo player (whose record is the realm's) has given something: a newcomer starts from nothing all the same
    purse(g, g.actor, 0, { [realm.lines[0].mat]: 1 });
    expect(grandDeliver(g, realm.lines[0].mat)).toBe('ok');
    const t = second(g, 'Tamsin');
    const theirs = as(g, t, () => grandOf(g))!;
    expect(theirs.week).toBe(week + 1);
    expect(linesOf(theirs.lines)).toEqual(linesOf(realm.lines));
    expect(theirs.lines.map((l) => l.got)).toEqual(theirs.lines.map(() => 0));
    expect(theirs.done).toBe(false);
  });
  it('titles: playerRep(…, 400 points) as b names b (the line says "Bryn is named"), sets b\'s own title and leaves a\'s record without one; setPlayerTitle as a for that patron is false; b wearing a quest title (wearTitle) takes b\'s patron title off and leaves a\'s patron title on', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const said = heard(g);
    as(g, b, () => playerRep(g, QM.name, 400));
    expect(said.some((m) => m.text.includes(`Bryn is named "${QM.title}"`))).toBe(true);
    expect(b.mine.contracts!.title).toBe(QM.id);
    expect(g.s.contracts.title).toBeUndefined();
    expect(as(g, a, () => setPlayerTitle(g, QM.id))).toBe(false);
    expect(g.s.contracts.title).toBeUndefined();

    standing(a, { wynna: REP_TIERS[TITLE_TIER].at });
    expect(as(g, a, () => setPlayerTitle(g, 'wynna'))).toBe(true);
    (charOf(g, b).quests ??= { a: {}, d: [], titles: [] } as never).titles.push('Of the Road');
    expect(as(g, b, () => wearTitle(g, 'Of the Road'))).toBe(true);
    expect(charOf(g, b).quests!.title).toBe('Of the Road');
    expect(b.mine.contracts!.title).toBe('');
    expect(playerTitle(b.mine)).toBeNull();
    expect(g.s.contracts.title).toBe('wynna');
    expect(playerTitle(a.mine)).toBe(PATRON_BY_ID.wynna.title);
  });
  it('a trade secret (patronSecret) is known to the player who is Trusted by its patron and not to the other: playerKnowsRecipe(b.mine, r) and not (a.mine, r); g.craftStart(r.id, 1) as a, with the skill at the recipe\'s level, ends in the "trade secret" toast, as b in the "stand at the station" one', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const r = patronSecret(QM.id)!;
    standing(b, { [QM.id]: REP_TIERS[SECRET_TIER].at });
    expect(playerKnowsRecipe(b.mine, r)).toBe(true);
    expect(playerKnowsRecipe(a.mine, r)).toBe(false);
    for (const x of [a, b]) {
      charOf(g, x).xp[r.skill] = xpForLevel(r.level);
      put(g, x, 1.5, 1.5);
    }
    const said = heard(g);
    as(g, a, () => g.craftStart(r.id, 1));
    as(g, b, () => g.craftStart(r.id, 1));
    expect(said.map((m) => m.ref)).toEqual([a.ref, b.ref]);
    expect(said[0].text).toMatch(/trade secret/);
    expect(said[1].text).toMatch(/stand at the station/);
  });
  it('work for a patron cools that player\'s rival only: b hands in a request with 60 points with the rival, b\'s rep and rivalLost move, a\'s rep and rivalLost do not; the "cools a little" line was said to p:Bryn', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const rival = PATRON_BY_ID[QM.rival];
    standing(a, { [rival.id]: 60 });
    standing(b, { [rival.id]: 60 });
    const c = request(g);
    purse(g, b, 0, { [c.mat]: c.qty });
    const lost = Math.round(contractRep(c) * RIVAL_SHARE);
    expect(lost).toBeGreaterThan(0);
    const said = heard(g);
    expect(as(g, b, () => playerHandIn(g, c.id))).toBe('ok');
    expect(repOf(b.mine, QM.id)).toBe(contractRep(c));
    expect(repOf(b.mine, rival.id)).toBe(60 - lost);
    expect(b.mine.contracts!.rivalLost).toBe(lost);
    expect(repOf(a.mine, rival.id)).toBe(60);
    expect(repOf(a.mine, QM.id)).toBe(0);
    expect(a.mine.contracts!.rivalLost ?? 0).toBe(0);
    expect(said.filter((m) => m.text.includes('cools a little')).map((m) => m.ref)).toEqual(['p:Bryn']);
  });
  it('a gear order\'s band follows the best standing in the game: for ids 1 to 60 makeGearContract(g.s, id, 0, g.roster) with b Honoured equals the solo call after a is given b\'s standing; after b leaves it equals a stranger\'s; one order, two players: the first is paid and counts gearDone, the second gets "gone" and keeps the sword', () => {
    const g = fresh();
    const a = g.actor;
    let b = second(g);
    standing(b, honoured);
    const alone = fresh();
    standing(alone.actor, honoured);
    const stranger = fresh();
    const ids = Array.from({ length: 60 }, (_, i) => i + 1);
    const withB = ids.map((id) => makeGearContract(g.s, id, 0, g.roster));
    expect(withB).toEqual(ids.map((id) => makeGearContract(alone.s, id, 0)));
    const asStranger = ids.map((id) => makeGearContract(stranger.s, id, 0));
    expect(withB).not.toEqual(asStranger); // the standing does show in these sixty
    const away = leave(g, b);
    expect(ids.map((id) => makeGearContract(g.s, id, 0, g.roster))).toEqual(asStranger);

    b = rejoin(g, away);
    const gc = gearOrder(g);
    sword(g, a);
    sword(g, b);
    const gold = playerGearReward(b.mine, gc);
    expect(gold).toBeGreaterThan(gc.gold);
    expect(as(g, b, () => playerGearHandIn(g, gc.id))).toBe('ok');
    expect(as(g, a, () => playerGearHandIn(g, gc.id))).toBe('gone');
    expect(charOf(g, b).gold).toBe(gold);
    expect(swords(g, b)).toBe(0);
    expect(b.mine.contracts!.gearDone).toBe(1);
    expect(charOf(g, a).gold).toBe(0);
    expect(swords(g, a)).toBe(1);
    expect(a.mine.contracts!.gearDone ?? 0).toBe(0);
  });
  it('a player\'s record travels: leave and rejoin keep b\'s rep, title, rivalLost, byPlayer, gearDone, grandsDone and Moot deliveries; sanitizeContracts3, 4 and 5 on { time: g.now, contracts: <a copy of b\'s record> } change none of them; g.s.contracts holds none of b\'s numbers', () => {
    const g = fresh();
    const b = second(g);
    inRealm(g, () => tickContracts(g.s, g.roster));
    standing(b, { [QM.rival]: 60 });
    const c = request(g);
    purse(g, b, 0, { [c.mat]: c.qty });
    expect(as(g, b, () => playerHandIn(g, c.id))).toBe('ok');
    as(g, b, () => playerRep(g, QM.name, 400));
    const gc = gearOrder(g);
    sword(g, b);
    expect(as(g, b, () => playerGearHandIn(g, gc.id))).toBe('ok');
    const lines = as(g, b, () => grandOf(g))!.lines;
    purse(g, b, 0, Object.fromEntries(lines.map((l) => [l.mat, l.qty])));
    as(g, b, () => lines.forEach((l) => grandDeliver(g, l.mat)));

    const before = JSON.parse(JSON.stringify(b.mine.contracts)) as NonNullable<Actor['mine']['contracts']>;
    expect(before).toMatchObject({ title: QM.id, byPlayer: 1, gearDone: 1, grandsDone: 1, grand: { done: true } });
    expect(before.rivalLost).toBeGreaterThan(0);
    expect(before.rep![QM.id]).toBeGreaterThanOrEqual(REP_TIERS[TITLE_TIER].at);
    expect(before.grand!.lines.map((l) => l.got)).toEqual(lines.map((l) => l.qty));

    const back = rejoin(g, leave(g, b));
    expect(back.mine.contracts).toEqual(before);
    const raw = { time: g.now, contracts: JSON.parse(JSON.stringify(back.mine.contracts)) };
    sanitizeContracts3(raw);
    sanitizeContracts4(raw);
    sanitizeContracts5(raw);
    expect(raw.contracts).toEqual(before);

    const realm = g.s.contracts;
    expect(realm.rep ?? {}).toEqual({});
    expect(realm.title).toBeUndefined();
    expect(realm.rivalLost ?? 0).toBe(0);
    expect(realm.byPlayer).toBe(0);
    expect(realm.gearDone ?? 0).toBe(0);
    expect(realm.grandsDone ?? 0).toBe(0);
    expect(realm.grand!.done).toBe(false);
    expect(realm.grand!.lines.map((l) => l.got)).toEqual(lines.map(() => 0));
  });
});
