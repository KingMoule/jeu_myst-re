// S3.2 W1.2: elites' death per paid player (elites.ts onEliteDeath). docs/design/server-s3.md "Build plan S3.2" §4, §5.
import { describe, expect, it } from 'vitest';
import { ELITE_LOOT } from '../src/data/elites';
import { applyElite } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { newGame } from '../src/game/save';
import { SOLO_REF, charOf } from '../src/game/actor';
import { xpForLevel } from '../src/data/skills';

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

  it('two players kill an elite end to end through g.update', () => {
    const g = fresh();
    const b = second(g);
    const m = plain(g)[0];
    applyElite(m, ['hardened'], 'X the Kindled');
    const base = m.maxHp;
    for (const act of [g.actor, b]) {
      charOf(g, act).xp.combat = xpForLevel(60);
      g.withActor(act, () => g.recalc());
      const ch = charOf(g, act);
      ch.x = m.x + 0.4;
      ch.y = m.y;
      act.rt.path = [];
      act.rt.action = { type: 'attack', monster: m };
      act.rt.atkTimer = 0;
    }
    let top = m.maxHp;
    for (let i = 0; i < 900 && !m.dead; i++) {
      g.update(0.1);
      top = Math.max(top, m.maxHp);
    }
    expect(m.dead).toBe(true);
    // grown +50 % for the two who struck it
    expect(top).toBe(Math.round(base * 1.5));
    expect(m.contrib.has(SOLO_REF)).toBe(true);
    expect(m.contrib.has(b.ref)).toBe(true);
    expect(g.p.stats.eliteKills).toBe(1);
    expect(charOf(g, b).stats.eliteKills).toBe(1);
    const items = (ref: string) => g.loot.filter((l) => l.owner === ref && l.entry?.kind === 'item');
    expect(items(SOLO_REF).length).toBeGreaterThanOrEqual(ELITE_LOOT.items);
    expect(items(b.ref).length).toBeGreaterThanOrEqual(ELITE_LOOT.items);
    // each walks over every drop: only their own comes to their bags
    const spots = g.loot.map((l) => [l.x, l.y]);
    expect(spots.length).toBeGreaterThan(0);
    for (let i = 0; i < 30; i++) {
      for (const act of [g.actor, b]) {
        const [x, y] = spots[i % spots.length];
        const ch = charOf(g, act);
        ch.x = x;
        ch.y = y;
        act.rt.action = null;
      }
      g.update(0.1);
    }
    const uids = (a: typeof b) => {
      const out = new Set<string>();
      for (const e of charOf(g, a).inv) if (e?.kind === 'item') out.add(e.item.uid);
      return out;
    };
    const mine = uids(g.actor);
    const his = uids(b);
    for (const u of mine) expect(his.has(u)).toBe(false);
    expect(mine.size + his.size).toBeGreaterThan(0);
  });
});
