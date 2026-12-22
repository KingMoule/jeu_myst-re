// Q11b H3 and H16: a Rift guardian's `rift` act, a depth's `from`, and who was last seen on each road of the round (src/game/roundseen.ts).
// docs/design/quests3b-build.md §1 and §5.
import { describe, expect, it } from 'vitest';
import type { Monster } from '../src/game/game';
import { RNG } from '../src/core/rng';
import { SIGILS, agentDelve } from '../src/game/dungeon';
import { SOLO_REF } from '../src/game/actor';
import { ROAD_DEPTH, SIGIL_ROAD, lastOnRoad, seenOnRoad } from '../src/game/roundseen';
import { hero, reload } from './questkit';

describe('last on the road', () => {
  it('keeps one name a road, per realm, and forgets them on a load', () => {
    const g = hero(60);
    expect(lastOnRoad(g, 'rime')).toBeNull();
    seenOnRoad(g, 'rime', 'Bryn');
    seenOnRoad(g, 'rime', 'Cara');
    expect([lastOnRoad(g, 'rime'), lastOnRoad(g, 'thorn'), lastOnRoad(hero(60), 'rime')]).toEqual(['Cara', null, null]);
    expect(lastOnRoad(reload(g), 'rime')).toBeNull();
  });

  // (worked example: ticket W3.1 removes this skip)
  it.skip('an adventurer back alive from a round\'s sigil at its depth is seen on that road, and on no other', () => {
    const g = hero(60);
    const a = g.s.agents[0];
    a.xp.combat = 5e6;
    for (const [sigil, road] of Object.entries(SIGIL_ROAD)) {
      for (let n = 0; n < 40; n++) {
        const before = lastOnRoad(g, road!);
        a.bag = { [sigil]: 1 };
        a.deepest = 14;
        const res = agentDelve(g, a, new RNG(n));
        const counts = res.sigil === sigil && !res.died && res.depth >= ROAD_DEPTH;
        expect(lastOnRoad(g, road!)).toBe(counts ? a.name : before);
      }
      expect(lastOnRoad(g, road!), `${sigil} was walked`).toBe(a.name);
    }
    expect(SIGILS.filter((s) => SIGIL_ROAD[s.id])).toHaveLength(2);
  });

  it.todo('a third sigil (one of SIGILS not in SIGIL_ROAD), a run with no sigil and a dead run stamp nothing');
  it.todo('a camp of zone 4 cleared by adventurers stamps `rime` with a winner\'s name (spawnCamp from campRuntime, g.hitMonster(m, 1e9, a.id) on each member); one of zone 2, or cleared by the player alone, stamps nothing');
  it.todo('a Rift guardian and a colossus stamp `giant` with an adventurer who had a share: g.s.rift.contrib = { [agent.id]: 600 } then g.sim.onRiftBossKilled(m) (tests/s32-rift.test.ts `riftBoss`); an ordinary kill (rewardAgentKill without `boss`) does not');
  it.todo('g.sim.catchUp(3 * 86400, { step: 600 }) does not throw and leaves only names of g.s.agents on the four roads');
});

describe('the acts', () => {
  // (worked example: ticket W3.1 removes this skip)
  it.skip('a Rift guardian: `rift` once for each player with a share', () => {
    const g = hero(60);
    const acts: unknown[][] = [];
    const act = g.act.bind(g);
    g.act = (...a: Parameters<typeof act>) => (acts.push([g.actor.id, ...a]), act(...a));
    g.s.rift.active = true;
    const m: Monster = g.spawnBoss(g.p.x + 3, g.p.y, 20, 'The Hollow Warden', '#aa44aa', '#ffccff');
    g.s.rift.contrib = { [SOLO_REF]: 600 };
    g.sim.onRiftBossKilled(m);
    expect(acts.filter((a) => a[1] === 'rift')).toEqual([[SOLO_REF, 'rift']]);
  });
  it.todo('two players, one with 60% of the damage, one with 1%: `rift` for the first only');
  it.todo('`from` (quests.ts actBranch): with the round of a delve road running (find a week with road `thorn`, g.s.time = week * WEEK_LEN) and its first step done by g.act("craft", "sigil_thorn"), g.act("delve","thornwake",1,"9") counts nothing, "10" and "14" count 1 each, no extra counts nothing, "gildsepulchre" counts nothing');
});
