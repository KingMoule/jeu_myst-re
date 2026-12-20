// S3.2 W1.4: the rift boss's spoils per player (sim.ts onRiftBossKilled). docs/design/server-s3.md "Build plan S3.2" §5.
import { describe, expect, it } from 'vitest';
import { Game, type Monster } from '../src/game/game';
import { newGame } from '../src/game/save';
import { SOLO_REF } from '../src/game/actor';

const SEED = 3204;
const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
const second = (g: Game, name = 'Bryn') => {
  const ch = newGame(name, SEED).player;
  ch.x = g.p.x;
  ch.y = g.p.y;
  return g.addActor(name.toLowerCase(), `p:${name}`, ch);
};
/** An open rift with its boss, the damage set as given (ref -> damage). */
const riftBoss = (g: Game, contrib: Record<string, number>): Monster => {
  g.s.rift.active = true;
  g.s.rift.bossName = 'The Hollow Warden';
  const m = g.spawnBoss(g.p.x + 3, g.p.y, 20, 'The Hollow Warden', '#aa44aa', '#ffccff');
  g.s.rift.contrib = { ...contrib };
  return m;
};
const topLine = (g: Game) => g.chat.filter((c) => c.text.startsWith('Top damage:')).map((c) => c.text);

describe('S3.2 rift boss with two players', () => {
  it('two players with 3 % or more of the rift damage are each paid as themselves (rifts +1 each, kills +1 each)', () => {
    const g = fresh();
    const b = second(g);
    const m = riftBoss(g, { [SOLO_REF]: 600, [b.ref]: 400 });
    const aStart = { rifts: g.p.stats.rifts, kills: g.p.stats.kills };
    const bStart = { rifts: b.ch.stats.rifts, kills: b.ch.stats.kills };
    const paid: string[] = [];
    const orig = g.rewardPlayerKill;
    g.rewardPlayerKill = function (mm: Monster, bonus = 0, w = 1) {
      paid.push(g.actor.id);
      return orig.call(this, mm, bonus, w);
    };
    g.sim.onRiftBossKilled(m);
    expect(paid).toEqual([SOLO_REF, b.id]);
    expect(g.p.stats.rifts).toBe(aStart.rifts + 1);
    expect(g.p.stats.kills).toBe(aStart.kills + 1);
    expect(b.ch.stats.rifts).toBe(bStart.rifts + 1);
    expect(b.ch.stats.kills).toBe(bStart.kills + 1);
    expect(g.actor.id).toBe(SOLO_REF);
    expect(g.s.rift.active).toBe(false);
  });

  it('the top damage line names each player by their own name', () => {
    const g = fresh();
    const b = second(g, 'Bryn');
    const m = riftBoss(g, { [SOLO_REF]: 600, [b.ref]: 400 });
    g.sim.onRiftBossKilled(m);
    expect(topLine(g)).toEqual(['Top damage: Wick (60%), Bryn (40%)']);
  });

  it('a player under 3 % gets nothing; a player who left is skipped without a throw', () => {
    const g = fresh();
    const b = second(g, 'Bryn');
    const c = second(g, 'Cara');
    const d = second(g, 'Dane');
    const m = riftBoss(g, { [SOLO_REF]: 500, [b.ref]: 400, [d.ref]: 50, [c.ref]: 10 });
    g.removeActor(d.id);
    const before = (a: { ch: { stats: { rifts: number; kills: number } } }) => ({ r: a.ch.stats.rifts, k: a.ch.stats.kills });
    const a0 = { r: g.p.stats.rifts, k: g.p.stats.kills };
    const b0 = before(b);
    const c0 = before(c);
    const d0 = before(d);
    expect(() => g.sim.onRiftBossKilled(m)).not.toThrow();
    expect([g.p.stats.rifts, g.p.stats.kills]).toEqual([a0.r + 1, a0.k + 1]);
    expect([b.ch.stats.rifts, b.ch.stats.kills]).toEqual([b0.r + 1, b0.k + 1]);
    expect([c.ch.stats.rifts, c.ch.stats.kills]).toEqual([c0.r, c0.k]);
    expect([d.ch.stats.rifts, d.ch.stats.kills]).toEqual([d0.r, d0.k]);
    // the one who left (5 % of the damage, enough had they stayed) is still on the ranking, by a question mark
    expect(topLine(g)[0]).toContain('? (5%)');
  });

  it('a rift boss struck by both and killed through hitMonster', () => {
    const g = fresh();
    const b = second(g);
    const m = riftBoss(g, {});
    const base = m.maxHp;
    const aRifts = g.p.stats.rifts;
    const bRifts = b.ch.stats.rifts;
    g.hitMonster(m, 4000, SOLO_REF);
    g.hitMonster(m, 4000, b.ref);
    expect(g.s.rift.bossMaxHp).toBe(Math.round(base * 1.7));
    // both are over the 3 % floor of the scaled bar, so both are paid
    expect(g.s.rift.contrib[SOLO_REF]).toBeGreaterThanOrEqual(0.03 * g.s.rift.bossMaxHp);
    expect(g.s.rift.contrib[b.ref]).toBeGreaterThanOrEqual(0.03 * g.s.rift.bossMaxHp);
    g.hitMonster(m, 1e9, b.ref);
    expect(g.p.stats.rifts).toBe(aRifts + 1);
    expect(b.ch.stats.rifts).toBe(bRifts + 1);
    expect(g.s.rift.active).toBe(false);
  });
});
