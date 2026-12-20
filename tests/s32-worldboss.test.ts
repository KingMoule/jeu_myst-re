// S3.2 W1.3: the world boss against every player (worldboss.ts). docs/design/server-s3.md "Build plan S3.2" §5.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { SOLO_REF, charOf, type Actor } from '../src/game/actor';
import { WB_STAY, contributorMin, ensureWorldBoss, onWorldBossDeath, spawnWorldBoss, wbRuntime, worldBossTick } from '../src/game/worldboss';

const SEED = 3203;
const fresh = () => {
  const g = new Game(newGame('Wick', SEED), SEED);
  for (const a of g.s.agents) a.online = false; // players only: no adventurer answers the call or reads the ground
  return g;
};
const join = (g: Game, name: string) => g.addActor(name.toLowerCase(), `p:${name}`, newGame(name, SEED).player);
/** The first-zone colossus, awake, and the clock where a slam falls due at once. */
const boss = (g: Game) => spawnWorldBoss(g, 4, g.now + WB_STAY);
const put = (g: Game, a: Actor, x: number, y: number) => {
  const c = charOf(g, a);
  c.x = x;
  c.y = y;
};
/** Chat lines of the run, with the ref of the player acting when each was said. */
const chatLog = (g: Game) => {
  const said: { by: string; text: string }[] = [];
  const orig = g.say;
  g.say = function (from, text, kind, color) {
    said.push({ by: g.actor.ref, text });
    return orig.call(this, from, text, kind, color);
  };
  return said;
};
const solo = (g: Game) => g.byRef.get(SOLO_REF)!;

describe('S3.2 world boss with two players', () => {
  it("a telegraph's blow hurts every player inside its radius (not one below in the Stair) and no one outside", () => {
    const g = fresh();
    const a = solo(g);
    const b = join(g, 'Bryn');
    const c = join(g, 'Cade'); // in the Stair
    const d = join(g, 'Dara'); // outside
    const m = boss(g);
    const rt = wbRuntime(g);
    rt.nextAtk = Infinity;
    rt.tele = [{ kind: 'slam', name: 'Test Slam', x: m.x, y: m.y, r: 3, start: g.now, at: g.now, dmg: 5, color: '#fff' }];
    put(g, a, m.x + 1, m.y);
    put(g, b, m.x, m.y + 2);
    put(g, c, m.x - 1, m.y);
    put(g, d, m.x + 6, m.y);
    c.rt.delve = {} as never;
    const all = [a, b, c, d];
    const hp = all.map((x) => charOf(g, x).hp);
    worldBossTick(g, 0.01);
    expect(rt.tele[0].hit).toBe(true);
    expect(all.map((x, i) => charOf(g, x).hp < hp[i])).toEqual([true, true, false, false]);
    // only the two inside were struck: their own hit time, not the others'
    expect(a.rt.lastHurt).toBe(g.now);
    expect(b.rt.lastHurt).toBe(g.now);
    expect(c.rt.lastHurt).toBeLessThan(0);
    expect(d.rt.lastHurt).toBeLessThan(0);
  });

  it("the next blow is aimed at players near the boss: any of them, none in the Stair, none far away", () => {
    const g = fresh();
    const a = solo(g);
    const b = join(g, 'Bryn');
    const m = boss(g);
    const rt = wbRuntime(g);
    m.contrib.set(SOLO_REF, 1);
    put(g, a, m.x + 30, m.y); // far
    put(g, b, m.x + 2, m.y); // near
    rt.nextAtk = g.now;
    worldBossTick(g, 0.01);
    expect(rt.tele.length).toBe(1);
    const t = rt.tele[0];
    const at = t.kind === 'nova' ? m : charOf(g, b);
    expect([t.x, t.y]).toEqual([at.x, at.y]);
    // the one near is below in the Stair, the other far: nobody to aim at
    rt.tele = [];
    rt.nextAtk = g.now;
    b.rt.delve = {} as never;
    worldBossTick(g, 0.01);
    expect(rt.tele.length).toBe(0);
  });

  it('two players over contributorMin are each paid as themselves: worldBosses +1, a rare-or-better spoil of their own', () => {
    const g = fresh();
    const a = solo(g);
    const b = join(g, 'Bryn');
    const m = boss(g);
    expect(m.maxHp * 0.4).toBeGreaterThan(contributorMin(m.maxHp, m.level));
    m.contrib.set(SOLO_REF, m.maxHp * 0.4);
    m.contrib.set(b.ref, m.maxHp * 0.4);
    g.loot = [];
    onWorldBossDeath(g, m, SOLO_REF);
    expect(charOf(g, a).stats.worldBosses).toBe(1);
    expect(charOf(g, b).stats.worldBosses).toBe(1);
    for (const x of [a, b]) {
      const spoils = g.loot.filter((l) => l.owner === x.ref && l.entry?.kind === 'item').map((l) => (l.entry as { item: { rarity: number } }).item);
      expect(spoils.some((it) => it.rarity >= 2)).toBe(true);
    }
    // each of the two is among the top three: their own heartstone, theirs alone
    for (const x of [a, b]) expect(g.loot.some((l) => l.owner === x.ref && l.entry?.kind === 'mat')).toBe(true);
    expect(g.loot.filter((l) => l.owner !== a.ref && l.owner !== b.ref && l.entry?.kind === 'item')).toEqual([]);
  });

  it('a world boss killed through killMonster pays both players', () => {
    const g = fresh();
    const a = solo(g);
    const b = join(g, 'Bryn');
    const m = boss(g);
    const min = contributorMin(m.maxHp, m.level);
    expect(m.maxHp * 0.4).toBeGreaterThan(min);
    m.contrib.set(SOLO_REF, m.maxHp * 0.4);
    m.contrib.set(b.ref, m.maxHp * 0.4);
    g.loot = [];
    const before = [a, b].map((x) => charOf(g, x).stats.worldBosses ?? 0);
    expect(() => g.killMonster(m, b.ref)).not.toThrow();
    const rare = (e: unknown) => {
      const x = e as { kind?: string; item?: { rarity: number } } | null;
      return x?.kind === 'item' && x.item!.rarity >= 2;
    };
    [a, b].forEach((x, i) => {
      const ch = charOf(g, x);
      expect(ch.stats.worldBosses ?? 0).toBe(before[i] + 1);
      const onGround = g.loot.filter((l) => l.owner === x.ref && rare(l.entry)).length;
      const inBags = ch.inv.filter(rare).length;
      expect(onGround + inBags).toBeGreaterThanOrEqual(1);
    });
    // every item of the kill is someone's own
    expect(g.loot.filter((l) => l.entry?.kind === 'item' && !l.owner)).toEqual([]);
  });

  it('the top damage line names each player by their own name', () => {
    const g = fresh();
    const b = join(g, 'Bryn');
    const m = boss(g);
    m.contrib.set(SOLO_REF, m.maxHp * 0.6);
    m.contrib.set(b.ref, m.maxHp * 0.4);
    const said = chatLog(g);
    onWorldBossDeath(g, m, SOLO_REF);
    const top = said.find((s) => s.text.startsWith('Top damage'))!;
    expect(top.text).toContain('Wick (60%)');
    expect(top.text).toContain('Bryn (40%)');
    expect(top.text.indexOf('Wick')).toBeLessThan(top.text.indexOf('Bryn'));
    expect(ensureWorldBoss(g.s).kills[0].top).toEqual(['Wick', 'Bryn']);
  });

  it('a player under contributorMin alone is told "You did not deal enough damage", once; the other is not', () => {
    for (const underIsSolo of [false, true]) {
      const g = fresh();
      const b = join(g, 'Bryn');
      const m = boss(g);
      const [over, under] = underIsSolo ? [b.ref, SOLO_REF] : [SOLO_REF, b.ref];
      m.contrib.set(over, m.maxHp * 0.5);
      m.contrib.set(under, 1);
      expect(1).toBeLessThan(contributorMin(m.maxHp, m.level));
      const said = chatLog(g);
      onWorldBossDeath(g, m, over);
      const told = said.filter((s) => s.text.startsWith('You did not deal enough damage'));
      expect(told.map((s) => s.by)).toEqual([under]);
      expect(said.filter((s) => s.text.startsWith('You earned a share')).map((s) => s.by)).toEqual([over]);
      expect(charOf(g, g.byRef.get(under)!).stats.worldBosses ?? 0).toBe(0);
    }
  });

  it('a player who left before the kill is skipped without a throw (their damage still ranks as "a stranger")', () => {
    const g = fresh();
    const b = join(g, 'Bryn');
    const m = boss(g);
    m.contrib.set(b.ref, m.maxHp * 0.5);
    m.contrib.set(SOLO_REF, m.maxHp * 0.4);
    g.removeActor(b.id);
    g.loot = [];
    const said = chatLog(g);
    expect(() => onWorldBossDeath(g, m, SOLO_REF)).not.toThrow();
    expect(said.find((s) => s.text.startsWith('Top damage'))!.text).toMatch(/^Top damage on .+: a stranger \(56%\), Wick \(44%\)/);
    expect(charOf(g, solo(g)).stats.worldBosses).toBe(1);
    expect(b.ch.stats.worldBosses ?? 0).toBe(0);
    expect(g.loot.some((l) => l.owner === b.ref)).toBe(false);
    expect(said.some((s) => s.text.startsWith('You did not deal enough damage'))).toBe(false);
    expect(said.filter((s) => s.text.startsWith('You earned a share')).map((s) => s.by)).toEqual([SOLO_REF]);
  });
});
