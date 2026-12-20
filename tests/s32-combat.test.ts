// S3.2: refs and combat per actor, the kernel (game.ts combat, shares.ts). docs/design/server-s3.md "Build plan S3.2".
// Solo is pinned by simhash; these tests pin what two players on the solo map do.
import { describe, expect, it } from 'vitest';
import { Game, type Monster } from '../src/game/game';
import { newGame } from '../src/game/save';
import { SOLO_REF } from '../src/game/actor';
import { killPayees } from '../src/game/shares';

const SEED = 3202;
const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
const second = (g: Game, name = 'Bryn', dx = 0, dy = 0) => {
  const ch = newGame(name, SEED).player;
  ch.x = g.p.x + dx;
  ch.y = g.p.y + dy;
  return g.addActor(name.toLowerCase(), `p:${name}`, ch);
};
/** Moss slimes: slow, never aggressive (the S3.1b tests' quiet target). */
const plain = (g: Game) => g.monsters.filter((m) => !m.dead && m.def.id === 'moss_slime' && !m.boss && !m.elite && !m.lurk);
/** Records every `rewardPlayerKill` call as [acting actor id, weight]. */
const spyPay = (g: Game) => {
  const calls: [string, number][] = [];
  const orig = g.rewardPlayerKill;
  g.rewardPlayerKill = function (m: Monster, bonus = 0, w = 1) {
    calls.push([g.actor.id, w]);
    return orig.call(this, m, bonus, w);
  };
  return calls;
};

describe('S3.2 shares (killPayees)', () => {
  // the worked example of the pattern every share test follows: set the contributions, kill, read who was paid
  it('two players at 50/50 on a plain monster are each paid 0.6, in the order they first struck, loot their own', () => {
    const g = fresh();
    const b = second(g);
    const m = plain(g)[0];
    m.contrib.set(SOLO_REF, 50);
    m.contrib.set(b.ref, 50);
    expect(killPayees(g, m, SOLO_REF, false).map((p) => [p.a.id, p.w])).toEqual([
      [SOLO_REF, expect.closeTo(0.6, 9)],
      [b.id, expect.closeTo(0.6, 9)],
    ]);
    const calls = spyPay(g);
    const before = g.loot.length;
    g.killMonster(m, SOLO_REF);
    expect(calls.map(([id]) => id)).toEqual([SOLO_REF, b.id]);
    for (const [, w] of calls) expect(w).toBeCloseTo(0.6, 9);
    const gold = g.loot.slice(before).filter((l) => l.gold > 0);
    expect(gold.map((l) => l.owner)).toEqual([SOLO_REF, b.ref]);
  });

  it.todo('one player on a kill keeps the old rule: killer, or > 30 % of max health, else unpaid; weight 1');
  it.todo('an adventurer counts half: players 50/50 with an adventurer at 100 are paid 0.4 each');
  it.todo('a player under 5 % of all the damage is not paid, even with the killing blow');
  it.todo('a player who left (removeActor) is not paid, but their damage still counts in the pool');
  it.todo('weights cap at 1: a player with 90 % beside one with 10 % is paid 1 and 0.12');
  it.todo('XP and gold scale with the weight; pity grows by the weight; a sure drop (chance 1) is still rolled whole');
});

describe('S3.2 personal loot', () => {
  it.todo("solo: no loot ever carries an owner (a kill, an elite's spoils, a cache)");
  it.todo("with two players: one's kill loot is not picked up by the other standing on it, nor found by their click");
  it.todo('loot dropped in a realm phase (monsters, the world tick) is free: either player picks it up');
  it.todo('canTake: free loot to anyone, owned loot to its owner only');
});

describe('S3.2 monsters target any player', () => {
  it.todo('an idle aggressive monster picks the nearest engageable player (not the acting one)');
  it.todo("an invulnerable, safe-ground or far-outlevelled player is skipped for the other");
  it.todo("a monster's blow on the second player hurts that player only (hp, lastHurt), never the first");
  it.todo("a boss's quake hurts every player within 3 tiles and no one farther");
  it.todo('posOf gives each player their own position; a removed player has none');
});

describe('S3.2 death per actor', () => {
  it.todo("one player dying keeps the other's hp, gold, position, path, action and monsters' targets on them");
  it.todo("a player's blows land in their own name: contribution under their ref, their own lifeOnHit heal");
});

describe('S3.2 scaled elites and bosses', () => {
  it.todo('an elite struck by a second player grows +50 % of its own health, damage taken kept; a third: +100 %');
  it.todo('a boss grows +70 % per extra player; capped at 5 players; never shrinks while it fights');
  it.todo('a leashed elite goes back to its own health (unscale) and heals to it');
  it.todo('solo: a lone player never scales anything (maxHp unchanged after many hits)');
});
