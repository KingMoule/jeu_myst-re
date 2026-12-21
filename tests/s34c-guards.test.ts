// S3.4c: a caravan guarded by several players: shares, pay, who is told what, a guard who has left the game
// (docs/design/server-s3.md "Build plan S3.4c" §3). The first test is the worked example of the step's tests.
import { describe, expect, it } from 'vitest';
import { playerShare, shareRefs } from '../src/game/caravans';
import { fresh, second } from './s33b-kit';
import { leave, purse, rejoin } from './s34-kit';
import { noAgents, off, raider, roll, wagon } from './s34c-kit';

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

  it.todo("arrival: a (here, share 0.5) and b (here, share 1; walked(cv, [[a, 0.5], [b, 1], [c, 0.1]]) after nearHome) are each paid between 0.9 and 1.1 times sharePay(guardPay(cv.level), their own share), rounded, and 2 + min(3, zone) of cv.goods[cv.slot % cv.goods.length]; each alone hears CARAVAN_SAID.paid with their own figures and CARAVAN_SAID.home, once; stats.caravans is 1 for both; c, under MIN_SHARE, gets and hears nothing; ledger goldIn.caravan goes up by exactly the two pays and drift(g) stays 0");
  it.todo("b (share 1) and c (share 0.1) leave before it arrives: at the gate nobody hears of b; away[b.ref] holds the pay, the goods, stats.caravans 1 and the note CARAVAN_SAID.paidAway(gold, 1), c has no entry; b rejoins: purse, goods and counter are theirs, b alone hears that note and one toast that starts 'Waiting for you', away is gone; a second leave and rejoin gives nothing; drift(g) stays 0 throughout");
  it.todo("the gate line counts who is there: with a beside the wagon, b dead (hp 0) beside it, c beside it but below the Stair (c.rt.delve = {} as never) the event line, said once, has '1 guard at its side' and guardsNear(g, cv) was 2 (it counts the fallen too); rolled 10 s like that, only a has seconds (cv.pNear is { player: 10 })");
  it.todo("turned back (cv.turned = true): a and b are paid between 0.9 and 1.1 times half of sharePay(guardPay(cv.level), share), no goods, no counter, and hear CARAVAN_SAID.home(gold, true)");
  it.todo("resolved while the realm runs alone (cv.phase = 'out', walked, b away, g.sim.r.chance forced true, inRealm caravanCoarse): a and b are paid exactly round(sharePay(guardPay(cv.level), share)); a hears CARAVAN_SAID.paidAway and has stats.caravans 1; b's gold, counter and note wait and come at the join, once; no goods for either; caravanRuntime(g).coarse.arrived is 1");
  it.todo("the rare find (g.r.chance forced true for the last ticks): a gets a piece of gear of rarity 2 or more in their bags and alone hears CARAVAN_SAID.find with its name; b, away, has one in away[b.ref].items and gets it at the join");
  it.todo("the brush and the pack: a beside the wagon, b HEAR.raiders + 1 tiles off, c beside it but below the Stair, cv.sprung = 0 a few tiles short of cv.ambushes[0]: CARAVAN_SAID.brush is heard by a and b, CARAVAN_SAID.raiders by a only, once each, and by c never; the 'pack falls on the caravan' event is said once");
  it.todo("then hard pressed (cv.hp = cv.maxHp * 0.2 with that pack on it): it turns back, CARAVAN_SAID.turn is heard once by a and by b (HEAR.raiders + 1 is within HEAR.turn), 'turns back for Brindlehollow' is said once");
  it.todo("a cracked axle (wagon(g, 3) once a has found Scorchwell, cv.phase = 'out', cv.axle = { at: 5, until: 0, wave: 0 }, the wagon at route[6]): CARAVAN_SAID.axle is heard once by a and b within HEAR.brush, not by c farther off");
  it.todo("plundered (cv.hp = 0 on the way out): with b within HEAR.crates and a far off, 3 + min(3, zone) crates lie in g.loot without an owner and CARAVAN_SAID.crates is heard by b alone; with everybody far off, or the only one near below the Stair, no crate falls and nobody hears it; 'has been plundered' is said once each time");
  it.todo("a crate that would fall where nobody can walk (g.world.walkable replaced by one that is true on that player's own tile only) lies at the position of the first player near, with a keeper (withKeeper()) too: never at the keeper's corner");
  it.todo("the realm's own muster by the clock (caravanRuntime(g).done = slot - 1, the time just before slotStart, one tick): with every player below the Stair none starts and the slot is not used up; with one of three above ground it starts, 'is mustering at the gate' is said once and CARAVAN_SAID.muster(caravanDest(cv)) heard by all three");
});
