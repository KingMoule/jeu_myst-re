// Q11b H3 and H16: a Rift guardian's `rift` act, a depth's `from`, and who was last seen on each road of the round (src/game/roundseen.ts).
// docs/design/quests3b-build.md §1 and §5.
import { describe, expect, it } from 'vitest';
import type { Game, Monster, Ref } from '../src/game/game';
import { RNG } from '../src/core/rng';
import { SIGILS, agentDelve } from '../src/game/dungeon';
import { SOLO_REF } from '../src/game/actor';
import { campRuntime, spawnCamp } from '../src/game/camps';
import { ROUND_ID, longRound } from '../src/game/longround';
import { WEEK_LEN } from '../src/game/notices';
import { accept } from '../src/game/quests';
import { newGame } from '../src/game/save';
import { WB_STAY, spawnWorldBoss } from '../src/game/worldboss';
import { applyElite } from '../src/game/elites';
import { ROAD_CAMP_ZONE, ROAD_DEPTH, SIGIL_ROAD, lastOnRoad, seenOnRoad } from '../src/game/roundseen';
import { SEED, hero, reload } from './questkit';
import { ROUND_ROADS } from '../src/data/questround';

const stamps = (g: Game) => ROUND_ROADS.map((r) => lastOnRoad(g, r.id));
const NOBODY = ROUND_ROADS.map(() => null);
/** Every member of the zone's camp struck down by `by`. */
function clearCamp(g: Game, zone: number, by: Ref) {
  const c = g.world.camps.find((x) => x.zone === zone)!;
  const live = campRuntime(g).live.get(c.i) ?? spawnCamp(g, c);
  for (const m of live.members) for (let k = 0; k < 20 && !m.dead; k++) g.hitMonster(m, 1e9, by);
  expect(campRuntime(g).live.has(c.i), `the camp of zone ${zone} is cleared`).toBe(false);
}
/** Each player's acts from here on, as [actor id, kind, ...]. */
function actsOf(g: Game): unknown[][] {
  const acts: unknown[][] = [];
  const act = g.act.bind(g);
  g.act = (...a: Parameters<typeof act>) => (acts.push([g.actor.id, ...a]), act(...a));
  return acts;
}
/** An open rift with its guardian, the damage set as given (ref -> damage). */
function riftBoss(g: Game, contrib: Record<string, number>): Monster {
  g.s.rift.active = true;
  const m = g.spawnBoss(g.p.x + 3, g.p.y, 20, 'The Hollow Warden', '#aa44aa', '#ffccff');
  g.s.rift.contrib = { ...contrib };
  return m;
}

describe('last on the road', () => {
  it('keeps one name a road, per realm, and forgets them on a load', () => {
    const g = hero(60);
    expect(lastOnRoad(g, 'rime')).toBeNull();
    seenOnRoad(g, 'rime', 'Bryn');
    seenOnRoad(g, 'rime', 'Cara');
    expect([lastOnRoad(g, 'rime'), lastOnRoad(g, 'thorn'), lastOnRoad(hero(60), 'rime')]).toEqual(['Cara', null, null]);
    expect(lastOnRoad(reload(g), 'rime')).toBeNull();
  });

  it('an adventurer back alive from a round\'s sigil at its depth is seen on that road, and on no other', () => {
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

  it('a third sigil (one of SIGILS not in SIGIL_ROAD), a run with no sigil and a dead run stamp nothing', () => {
    const g = hero(60);
    const a = g.s.agents[0];
    a.xp.combat = 5e6;
    const run = (sigil: string | undefined, n: number) => {
      a.bag = sigil ? { [sigil]: 1 } : {};
      a.deepest = 14;
      const res = agentDelve(g, a, new RNG(n));
      expect(res.sigil).toBe(sigil);
      return res;
    };
    const others = SIGILS.filter((s) => !SIGIL_ROAD[s.id]).map((s) => s.id);
    expect(others.length).toBeGreaterThan(0);
    for (const sigil of [...others, undefined]) {
      let deep = 0;
      for (let n = 0; n < 40; n++) {
        const res = run(sigil, n);
        if (!res.died && res.depth >= ROAD_DEPTH) deep++;
        expect(stamps(g), `${sigil ?? 'no sigil'}, run ${n}`).toEqual(NOBODY);
      }
      expect(deep, `${sigil ?? 'no sigil'}: back alive from the depth`).toBeGreaterThan(0);
    }
    for (const r of ROUND_ROADS) seenOnRoad(g, r.id, 'before');
    for (const sigil of Object.keys(SIGIL_ROAD)) {
      let dead = 0;
      for (let n = 0; n < 200; n++) {
        for (const r of ROUND_ROADS) seenOnRoad(g, r.id, 'before');
        const res = run(sigil, n);
        if (!res.died) continue;
        if (res.depth >= ROAD_DEPTH) dead++;
        expect(stamps(g), `${sigil}, run ${n}`).toEqual(ROUND_ROADS.map(() => 'before'));
      }
      expect(dead, `${sigil}: died at the depth`).toBeGreaterThan(0);
    }
  });
  it('a camp of zone 4 cleared by adventurers stamps `rime` with a winner\'s name (spawnCamp from campRuntime, g.hitMonster(m, 1e9, a.id) on each member); one of zone 2, or cleared by the player alone, stamps nothing', () => {
    const g = hero(60);
    const a = g.s.agents[0];
    clearCamp(g, ROAD_CAMP_ZONE, a.id);
    expect(lastOnRoad(g, 'rime')).toBe(a.name);
    const low = hero(60);
    clearCamp(low, 2, low.s.agents[0].id);
    expect(stamps(low)).toEqual(NOBODY);
    const alone = hero(60);
    clearCamp(alone, ROAD_CAMP_ZONE, SOLO_REF);
    expect(stamps(alone)).toEqual(NOBODY);
  });
  it('an elite stamps `edge` with the adventurer who struck it down; one the player fells alone stamps nothing', () => {
    for (const byAgent of [true, false]) {
      const g = hero(60);
      const a = g.s.agents[0];
      const m = g.spawnLoose(g.monsters.find((x) => !x.def.regional && !x.boss)!.def, 20, g.p.x + 2, g.p.y);
      applyElite(m, ['hardened'], 'X the Stubborn');
      for (let k = 0; k < 30 && !m.dead; k++) g.hitMonster(m, 1e9, byAgent ? a.id : SOLO_REF);
      expect(m.dead).toBe(true);
      expect(lastOnRoad(g, 'edge')).toBe(byAgent ? a.name : null);
    }
  });
  it('a Rift guardian and a colossus stamp `giant` with an adventurer who had a share: g.s.rift.contrib = { [agent.id]: 600 } then g.sim.onRiftBossKilled(m) (tests/s32-rift.test.ts `riftBoss`); an ordinary kill (rewardAgentKill without `boss`) does not', () => {
    const rift = hero(60);
    const a = rift.s.agents[0];
    rift.sim.onRiftBossKilled(riftBoss(rift, { [a.id]: 600 }));
    expect(lastOnRoad(rift, 'giant')).toBe(a.name);

    const wild = hero(60);
    const b = wild.s.agents[0];
    const colossus = spawnWorldBoss(wild, 4, wild.now + WB_STAY)!;
    expect(lastOnRoad(wild, 'giant')).toBeNull();
    wild.hitMonster(colossus, 1e9, b.id);
    expect(colossus.dead).toBe(true);
    expect(lastOnRoad(wild, 'giant')).toBe(b.name);

    const g = hero(60);
    g.sim.rewardAgentKill(g.s.agents[0], 20, 10, 1, [], 'Dire Wolf');
    expect(stamps(g)).toEqual(NOBODY);
  });
  it('g.sim.catchUp(3 * 86400, { step: 600 }) does not throw and leaves only names of g.s.agents on the five roads', () => {
    const g = hero(60);
    expect(() => g.sim.catchUp(3 * 86400, { step: 600 })).not.toThrow();
    expect(ROUND_ROADS).toHaveLength(5);
    const names = g.s.agents.map((a) => a.name);
    const seen = stamps(g).filter((n): n is string => n !== null);
    expect(seen.length, 'somebody walked a road').toBeGreaterThan(0);
    for (const n of seen) expect(names).toContain(n);
  });
});

describe('the acts', () => {
  it('a Rift guardian: `rift` once for each player with a share', () => {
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
  it('two players, one with 60% of the damage, one with 1%: `rift` for the first only', () => {
    const g = hero(60);
    const ch = newGame('Bryn', SEED).player;
    ch.x = g.p.x;
    ch.y = g.p.y;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    const acts = actsOf(g);
    // (an adventurer makes up the rest of the damage)
    g.sim.onRiftBossKilled(riftBoss(g, { [SOLO_REF]: 600, [g.s.agents[0].id]: 390, [b.ref]: 10 }));
    expect(acts.filter((a) => a[1] === 'rift')).toEqual([[SOLO_REF, 'rift']]);
  });
  it('`from` (quests.ts actBranch): with the round of a delve road running (find a week with road `thorn`, g.s.time = week * WEEK_LEN) and its first step done by g.act("craft", "sigil_thorn"), g.act("delve","thornwake",1,"9") counts nothing, "10" and "14" count 1 each, no extra counts nothing, "gildsepulchre" counts nothing', () => {
    const g = hero(60);
    let w = 0;
    while (longRound(g, w)!.road.id !== 'thorn') w++;
    g.s.time = w * WEEK_LEN;
    expect(accept(g, ROUND_ID)).toBe(true);
    const run = g.p.quests!.a[ROUND_ID];
    expect(longRound(g, w)!.def.steps[1].goal).toMatchObject({ act: 'delve', id: 'thornwake', from: ROAD_DEPTH });
    g.act('craft', 'sigil_thorn');
    expect([run.s, run.c]).toEqual([1, 0]);
    const delve = (id: string, depth?: number) => {
      g.act('delve', id, 1, depth === undefined ? undefined : String(depth));
      return [run.s, run.c];
    };
    expect(delve('thornwake', ROAD_DEPTH - 1)).toEqual([1, 0]);
    expect(delve('thornwake', ROAD_DEPTH)).toEqual([1, 1]);
    expect(delve('thornwake', ROAD_DEPTH + 4)).toEqual([1, 2]);
    expect(delve('thornwake')).toEqual([1, 2]);
    expect(delve('gildsepulchre', ROAD_DEPTH + 4)).toEqual([1, 2]);
  });
});
