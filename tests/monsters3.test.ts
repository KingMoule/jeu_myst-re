import { describe, expect, it } from 'vitest';
import { CAMP_KINDS, MONSTER, MONSTERS } from '../src/data/monsters';
import { BURROW_CD, BURROW_TIME, GUARD_MUL, GUARD_OPEN, MEND_CAST, MEND_MAX, burrowed, guarding, mendTarget } from '../src/game/behaviors';
import { Game, type Monster } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';

const SEED = 3303;
const game = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  return g;
};

function wildSpot(g: Game, zone = 1): [number, number] {
  const c = g.world.camps.find((k) => k.zone === zone)!;
  return [c.x + 0.5, c.y + 0.5];
}

const noNaN = (g: Game) => {
  for (const m of g.monsters) expect(Number.isFinite(m.hp)).toBe(true);
};

describe('Monsters 3.0 behaviours', () => {
  it('each new behaviour is given out, and new kinds are camp-only members of their zone camp', () => {
    for (const b of ['shield', 'mend', 'burrow']) expect(MONSTERS.filter((m) => m.behavior === b).length).toBeGreaterThanOrEqual(2);
    for (const id of ['fen_tender', 'cinder_mole', 'rime_bulwark']) {
      expect(MONSTER[id].campOnly).toBe(true);
      expect(CAMP_KINDS.some((k) => k.zone === MONSTER[id].zone && k.members.includes(id))).toBe(true);
    }
  });

  it('shield-bearers guard their front, open up after a swing and take full blows from behind', () => {
    const g = game();
    const [x, y] = wildSpot(g, 1);
    g.p.x = x + 0.8;
    g.p.y = y;
    g.p.hp = 1e6;
    const m = g.spawnLoose(MONSTER['bandit'], 10, x, y);
    // the opening blow lands in full (not yet guarding)
    expect(guarding(g, m, 'player')).toBe(false);
    m.target = 'player';
    m.atkTimer = 5;
    expect(guarding(g, m, 'player')).toBe(true);
    m.hp = m.maxHp = 1e6;
    g.hitMonster(m, 1000, 'player');
    const guarded = 1e6 - m.hp;
    expect(g.fx.some((f) => f.kind === 'guard')).toBe(true);
    // its swing opens the guard
    m.atkTimer = 0;
    g.updateMonsters(0.01);
    expect(m.guardOpenUntil).toBeCloseTo(g.now + GUARD_OPEN, 3);
    expect(guarding(g, m, 'player')).toBe(false);
    const hp1 = m.hp;
    g.hitMonster(m, 1000, 'player');
    const open = hp1 - m.hp;
    expect(guarded).toBeLessThan(open * (GUARD_MUL + 0.05));
    // a second fighter behind it is not blocked
    const a = g.s.agents[0];
    a.online = true;
    a.hp = 1e6;
    a.x = x - 0.8;
    a.y = y;
    g.s.time += GUARD_OPEN + 0.1;
    expect(guarding(g, m, 'player')).toBe(true);
    expect(guarding(g, m, a.id)).toBe(false);
    noNaN(g);
  });

  it('menders channel a heal on wounded kin; a blow breaks the channel; heals are capped', () => {
    const g = game();
    const [x, y] = wildSpot(g, 2);
    g.p.x = x + 3;
    g.p.y = y;
    g.p.hp = 1e9;
    const md = g.spawnLoose(MONSTER['fen_tender'], 15, x, y);
    const kin = g.spawnLoose(MONSTER['mud_gulper'], 15, x + 1, y);
    md.target = 'player';
    kin.target = 'player';
    kin.hp = kin.maxHp * 0.3;
    expect(mendTarget(g, md)).toBe(kin);
    g.updateMonsters(0.01);
    expect(md.mendCast).toBeDefined();
    // interrupted by a blow: no heal
    g.hitMonster(md, 1, 'player');
    expect(md.mendCast).toBeUndefined();
    const hp0 = kin.hp;
    g.s.time += MEND_CAST + 0.1;
    g.updateMonsters(0.01);
    expect(kin.hp).toBeLessThanOrEqual(hp0 + 0.01 * kin.maxHp);
    // left alone, it heals
    let healed = 0;
    for (let i = 0; i < 400 && !healed; i++) {
      g.s.time += 0.1;
      const before = kin.hp;
      g.updateMonsters(0.01);
      if (kin.hp > before + kin.maxHp * 0.05) healed = kin.hp - before;
    }
    expect(healed).toBeGreaterThan(0);
    expect(kin.hp).toBeLessThanOrEqual(kin.maxHp);
    // capped per life
    md.mends = MEND_MAX;
    kin.hp = kin.maxHp * 0.2;
    for (let i = 0; i < 100; i++) {
      g.s.time += 0.1;
      g.updateMonsters(0.01);
    }
    expect(md.mends).toBe(MEND_MAX);
    noNaN(g);
  });

  it('burrowers dive when their quarry stands off, cannot be struck, then burst out next to it', () => {
    const g = game();
    const [x, y] = wildSpot(g, 2);
    g.p.x = x + 4.8;
    g.p.y = y;
    g.p.hp = 1e9;
    const m = g.spawnLoose(MONSTER['toad'], 15, x, y);
    m.target = 'player';
    g.updateMonsters(0.01);
    expect(burrowed(m)).toBe(true);
    const hp = m.hp;
    g.hitMonster(m, 1e9, 'player');
    expect(m.hp).toBe(hp);
    expect(m.dead).toBe(false);
    expect(g.nearestMonster(50)).toBeNull();
    const d0 = Math.hypot(m.x - g.p.x, m.y - g.p.y);
    let t = 0;
    while (burrowed(m) && t < BURROW_TIME + 0.5) {
      g.s.time += 0.05;
      t += 0.05;
      g.updateMonsters(0.05);
    }
    expect(burrowed(m)).toBe(false);
    expect(t).toBeLessThanOrEqual(BURROW_TIME + 0.06);
    expect(Math.hypot(m.x - g.p.x, m.y - g.p.y)).toBeLessThan(d0);
    expect(m.burrowAt).toBeGreaterThan(g.now + BURROW_CD - 1);
    // can be struck again
    g.hitMonster(m, 1, 'player');
    expect(m.hp).toBeLessThan(hp);
    noNaN(g);
  });

  it('burrowers also dive once when badly hurt, and a lost quarry brings them up at once', () => {
    const g = game();
    const [x, y] = wildSpot(g, 3);
    const a = g.s.agents[0];
    a.online = true;
    a.hp = 1e6;
    a.x = x + 1;
    a.y = y;
    const m = g.spawnLoose(MONSTER['cinder_mole'], 30, x, y);
    m.target = a.id;
    m.hp = m.maxHp * 0.4;
    g.updateMonsters(0.01);
    expect(burrowed(m)).toBe(true);
    expect(m.dug).toBe(true);
    a.online = false;
    g.updateMonsters(0.01);
    expect(burrowed(m)).toBe(false);
  });

  it('adventurers still finish their fights against the new kinds (no stalls, no NaN)', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const [x, y] = wildSpot(g, 2);
    g.monsters = g.monsters.filter((m) => Math.hypot(m.x - x, m.y - y) > 25);
    g.p.x = x + 40;
    g.p.y = y;
    const kinds = ['toad', 'fen_tender', 'bandit', 'cinder_mole', 'rime_bulwark'];
    const foes: Monster[] = kinds.map((id, i) => g.spawnLoose(MONSTER[id], 14, x + (i % 2) * 2, y + i));
    const a = g.s.agents.find((q) => q.online) ?? g.s.agents[0];
    a.online = true;
    a.x = x + 1;
    a.y = y;
    a.xp.combat = 3e6;
    const sim = g.sim as unknown as { runtime(a: unknown): { target: Monster | null } };
    let burrowStreak = 0;
    let maxStreak = 0;
    for (let i = 0; i < 6000 && foes.some((m) => !m.dead); i++) {
      a.hp = 1e6;
      a.task = { kind: 'fight', until: g.now + 999 };
      const rt = sim.runtime(a);
      if (!rt.target || rt.target.dead) rt.target = foes.find((m) => !m.dead) ?? null;
      g.update(0.05);
      if (foes.some((m) => !m.dead && burrowed(m))) burrowStreak += 0.05;
      else burrowStreak = 0;
      maxStreak = Math.max(maxStreak, burrowStreak);
      for (const m of foes) expect(Number.isFinite(m.hp)).toBe(true);
    }
    expect(foes.every((m) => m.dead)).toBe(true);
    expect(maxStreak).toBeLessThan(BURROW_TIME * 2 + 0.2);
  });

  it('nothing of it is saved: a save taken mid-fight round-trips', () => {
    const g = game();
    const [x, y] = wildSpot(g, 2);
    const m = g.spawnLoose(MONSTER['toad'], 15, x, y);
    m.target = 'player';
    g.p.x = x + 4.8;
    g.p.y = y;
    g.updateMonsters(0.01);
    expect(burrowed(m)).toBe(true);
    const raw = JSON.stringify(g.s);
    expect(raw).not.toContain('burrowUntil');
    const s2 = migrate(JSON.parse(raw));
    const g2 = new Game(s2, SEED);
    expect(g2.p.x).toBeCloseTo(g.p.x, 5);
    for (const q of g2.monsters) {
      expect(burrowed(q)).toBe(false);
      expect(Number.isFinite(q.hp)).toBe(true);
    }
  });
});
