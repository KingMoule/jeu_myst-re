// Q11 A2.3 (H4): driving raiders off a warren is an act a quest can ask for. docs/design/quests3a-build.md §2.3.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { RAID_STAY, TRAP_TIERS } from '../src/data/trapping';
import { activeRaid, raidCoarse, raidRuntime, startRaid } from '../src/game/raids';

const SEED = 3301;
const t1 = TRAP_TIERS[0];

/** A game, a warren, and every `raid` act it sends: its arguments, and stats.raids as it arrived. */
function fresh() {
  const g = new Game(newGame('T', SEED), SEED);
  const w = g.world.warrens.filter((x) => x.tier === 1)[0];
  const acts: unknown[][] = [];
  g.on('act', (kind, id, n, extra) => {
    if (kind === 'raid') acts.push([kind, id, n, extra, g.p.stats.raids]);
  });
  return { g, w, acts };
}
const killAll = (g: Game, by: 'player' | string) => {
  for (const m of activeRaid(g)!.pack) g.hitMonster(m, m.maxHp * 50, by);
};

describe('the raid act', () => {
  it('the player drives the pack off: one act `raid`, n 1, no id, sent once stats.raids counts it', () => {
    const { g, w, acts } = fresh();
    startRaid(g, w.i);
    killAll(g, 'player');
    g.update(0.05);
    expect(activeRaid(g)).toBeNull();
    expect(acts).toEqual([['raid', undefined, 1, undefined, 1]]);
  });

  it('a pack that slinks away, or one driven off by adventurers alone, sends none', () => {
    const left = fresh();
    startRaid(left.g, left.w.i);
    left.g.s.time += RAID_STAY + 1;
    left.g.update(0.05);
    expect(activeRaid(left.g)).toBeNull();
    expect(raidRuntime(left.g).fled).toBe(1);
    expect(left.acts).toEqual([]);

    const { g, w, acts } = fresh();
    const a = g.s.agents[0];
    a.online = true;
    a.personality = 'hunter';
    a.xp.combat = xpForLevel(40);
    a.hp = 1e6;
    a.x = w.x + 2.5;
    a.y = w.y + 0.5;
    a.task = { kind: 'trap', tx: w.x, ty: w.y, until: g.now + 999 };
    startRaid(g, w.i);
    const before = a.bag[t1.good] ?? 0;
    killAll(g, a.id);
    g.update(0.05);
    expect(activeRaid(g)).toBeNull();
    expect(raidRuntime(g).repelled).toBe(1);
    expect(a.bag[t1.good] ?? 0).toBeGreaterThan(before);
    expect(acts).toEqual([]);
  });

  it('a player who only scratched one raider (under a fair share) sends none', () => {
    const { g, w, acts } = fresh();
    startRaid(g, w.i);
    g.hitMonster(activeRaid(g)!.pack[0], 1, 'player');
    killAll(g, g.s.agents[0].id);
    g.update(0.05);
    expect(raidRuntime(g).repelled).toBe(1);
    expect(acts).toEqual([]);
  });

  it('a raid ended by the catch-up sends none', () => {
    const { g, w, acts } = fresh();
    startRaid(g, w.i);
    raidCoarse(g);
    expect(activeRaid(g)).toBeNull();
    g.update(0.05);
    expect(acts).toEqual([]);
  });
});
