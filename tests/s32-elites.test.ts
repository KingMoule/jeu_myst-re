// S3.2 W1.2: elites' death per paid player (elites.ts onEliteDeath). docs/design/server-s3.md "Build plan S3.2" §4, §5.
import { describe, expect, it } from 'vitest';
import { ELITE_LOOT } from '../src/data/elites';
import { applyElite } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { newGame } from '../src/game/save';
import { SOLO_REF, charOf } from '../src/game/actor';

const SEED = 3203;
const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
const second = (g: Game, name = 'Bryn', dx = 0, dy = 0) => {
  const ch = newGame(name, SEED).player;
  ch.x = g.p.x + dx;
  ch.y = g.p.y + dy;
  return g.addActor(name.toLowerCase(), `p:${name}`, ch);
};
/** Moss slimes: slow, never aggressive (the S3.1b tests' quiet target). */
const plain = (g: Game) => g.monsters.filter((m) => !m.dead && m.def.id === 'moss_slime' && !m.boss && !m.elite && !m.lurk);
/** A plain monster turned into a volatile elite, standing where the first player stands. */
const elite = (g: Game, mods: Parameters<typeof applyElite>[1] = ['volatile']): Monster => {
  const m = plain(g)[0];
  applyElite(m, mods, 'X the Kindled');
  m.x = g.p.x;
  m.y = g.p.y;
  return m;
};
const slain = (g: Game) => g.chat.filter((c) => /the elite/.test(c.text)).map((c) => c.text);

describe('S3.2 elite deaths with two players', () => {
  it('a volatile burst hurts every player within 2.5 tiles of the elite and no player farther', () => {
    const g = fresh();
    const near = second(g, 'Bryn', 1, 1);
    const far = second(g, 'Cole', 8, 0);
    const m = elite(g);
    const hp = (a: typeof near) => charOf(g, a).hp;
    const before = [g.p.hp, hp(near), hp(far)];
    g.killMonster(m, SOLO_REF);
    expect(g.p.hp).toBeLessThan(before[0]);
    expect(hp(near)).toBeLessThan(before[1]);
    expect(hp(far)).toBe(before[2]);
  });

  it("two paid players each get the elite's spoils as their own loot, an elite kill on their stats, their own line", () => {
    const g = fresh();
    const b = second(g);
    const m = elite(g, ['hardened']);
    m.contrib.set(SOLO_REF, 50);
    m.contrib.set(b.ref, 50);
    const before = g.loot.length;
    g.killMonster(m, SOLO_REF);
    const fresh_ = g.loot.slice(before);
    for (const ref of [SOLO_REF, b.ref]) {
      const mine = fresh_.filter((l) => l.owner === ref);
      // the spoils block alone drops ELITE_LOOT.items pieces of gear, whatever the kill's own roll gave
      expect(mine.filter((l) => l.entry?.kind === 'item').length).toBeGreaterThanOrEqual(ELITE_LOOT.items);
    }
    expect(fresh_.every((l) => l.owner === SOLO_REF || l.owner === b.ref)).toBe(true);
    expect(g.p.stats.eliteKills).toBe(1);
    expect(charOf(g, b).stats.eliteKills).toBe(1);
    expect(slain(g)).toHaveLength(2);
  });

  it('the killer reads "You slew", the other paid player "You helped slay"', () => {
    const g = fresh();
    const b = second(g);
    const m = elite(g, ['hardened']);
    m.contrib.set(SOLO_REF, 50);
    m.contrib.set(b.ref, 50);
    g.killMonster(m, b.ref);
    const lines = slain(g);
    expect(lines).toHaveLength(2);
    // paid in join order: Wick (not the killer) first, then Bryn (the killer)
    expect(lines[0]).toMatch(/^You helped slay the elite /);
    expect(lines[1]).toMatch(/^You slew the elite /);
  });

  it('a player under 5 % of the damage gets no spoils and no elite kill', () => {
    const g = fresh();
    const b = second(g);
    const m = elite(g, ['hardened']);
    m.contrib.set(SOLO_REF, 97);
    m.contrib.set(b.ref, 3);
    const before = g.loot.length;
    g.killMonster(m, b.ref); // (the killing blow earns nothing more)
    expect(g.p.stats.eliteKills).toBe(1);
    expect(charOf(g, b).stats.eliteKills ?? 0).toBe(0);
    expect(g.loot.slice(before).some((l) => l.owner === b.ref)).toBe(false);
    expect(slain(g)).toEqual([expect.stringMatching(/^You helped slay the elite /)]);
  });

  it('an elite struck by two players had grown +50 % before it fell (scaled in game.ts), and still pays both', () => {
    const g = fresh();
    const b = second(g);
    const m = elite(g, ['hardened']);
    const base = m.maxHp;
    g.hitMonster(m, 1, SOLO_REF);
    expect(m.maxHp).toBe(base);
    g.hitMonster(m, 1, b.ref);
    expect(m.maxHp).toBe(Math.round(base * 1.5));
    m.contrib.set(SOLO_REF, m.maxHp / 2);
    m.contrib.set(b.ref, m.maxHp / 2);
    g.killMonster(m, b.ref);
    expect(g.p.stats.eliteKills).toBe(1);
    expect(charOf(g, b).stats.eliteKills).toBe(1);
    expect(slain(g)).toHaveLength(2);
  });
});
