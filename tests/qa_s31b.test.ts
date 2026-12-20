// QA gate for S3.1b (the phased tick, the keeper, the player-ref sweep): join/leave/join with stale actors, per-actor
// runtimes kept apart, and the order book's player-to-player trades telling both players (sweep rule R4).
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { addMat, countMat } from '../src/game/inventory';
import { invitedAllies, inviteAlly } from '../src/game/delveallies';
import { marketBuy, marketSell } from '../src/game/playerops';
import { actorOf } from '../src/game/actor';
import { xpForLevel } from '../src/data/skills';

const SEED = 3102;
const fresh = () => new Game(newGame('Wick', SEED), SEED);
const join = (g: Game, name = 'Bryn') => {
  const ch = newGame(name, SEED).player;
  ch.x = g.p.x + 1;
  ch.y = g.p.y;
  return g.addActor(name.toLowerCase(), `p:${name}`, ch);
};

describe('QA S3.1b: join, leave, join', () => {
  it('a player who left: their resting order still fills, nothing throws, the rejoined actor ticks', () => {
    const g = fresh();
    const b = join(g);
    addMat(b.ch.inv, 'ore_copper', 20);
    g.withActor(b, () => marketSell(g, 'ore_copper', 999, 5));
    expect(g.s.market.orders.some((o) => o.owner === 'p:Bryn')).toBe(true);
    g.removeActor('bryn');
    expect(actorOf(g, 'p:Bryn')).toBeUndefined();
    // a stale actor is refused, by design; nothing in the Game still holds it
    expect(() => g.withActor(b, () => 0)).toThrow();
    g.p.gold = 100_000;
    expect(() => marketBuy(g, 'ore_copper', 999, 5)).not.toThrow();
    expect(() => {
      for (let i = 0; i < 30 * 30; i++) g.update(1 / 30);
    }).not.toThrow();
    const b2 = join(g);
    expect(b2).not.toBe(b);
    expect(() => g.withActor(b2, () => g.p.name)).not.toThrow();
    expect(() => {
      for (let i = 0; i < 30 * 30; i++) g.update(1 / 30);
    }).not.toThrow();
  });
});

describe('QA S3.1b: per-actor runtimes', () => {
  it("one player's ally invitations are theirs alone (delveallies `invited`, W)", () => {
    const g = fresh();
    for (let i = 0; i < 30 * 60; i++) g.update(1 / 30);
    const b = join(g);
    for (const x of g.s.agents) x.xp.combat = Math.max(x.xp.combat, xpForLevel(8));
    const a = g.s.agents.find((x) => x.online && x.hp > 0 && inviteAlly(g, x, 1, 0).ok);
    expect(a, 'someone says yes to a sure roll').toBeTruthy();
    expect(invitedAllies(g).map((x) => x.id)).toContain(a!.id);
    expect(g.withActor(b, () => invitedAllies(g).length)).toBe(0);
  });
});

describe('QA S3.1b: player-to-player trades (R4, Settlement.onTrade)', () => {
  // Known defect (QA S3.1b #1): game.ts onTrade tells the seller only when the buyer is not a player
  // (`ps = pb ? undefined : ...`). `it.fails` keeps the suite green; turn it into `it` with the fix.
  it.fails('both players hear their side of a trade between them', () => {
    const g = fresh();
    const b = join(g);
    addMat(b.ch.inv, 'ore_copper', 20);
    g.withActor(b, () => marketSell(g, 'ore_copper', 777, 3));
    const heard: string[] = [];
    g.on('act', (kind: string, id: string) => {
      if (id === 'ore_copper') heard.push(`${g.actor.id}:${kind}`);
    });
    g.p.gold = 100_000;
    marketBuy(g, 'ore_copper', 777, 3);
    expect(countMat(g.p.inv, 'ore_copper')).toBe(3);
    expect(heard).toContain('player:buy');
    expect(heard).toContain('bryn:sell');
  });
});
