import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { NEED_GATHER_PULL, gatherNodeFor, needGatherWant } from '../src/game/needgather';
import { ensureNeeds, type Need } from '../src/game/needs';
import { travelPurpose } from '../src/game/travel';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

const SEED = 4242;

beforeEach(() => {
  const rr = new RNG(42);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
});
afterEach(() => vi.restoreAllMocks());

const fresh = () => new Game(newGame('Wren', SEED), SEED);

/** A crafter who can mine copper (level 1) but not iron (15), with an empty bag. */
function crafter(g: Game): AgentState {
  const a = g.s.agents[0];
  a.personality = 'crafter';
  a.online = true;
  a.gold = 3000;
  a.bag = {};
  a.xp.mining = xpForLevel(5);
  a.xp.smithing = xpForLevel(10);
  return a;
}

function pin(g: Game, a: AgentState, mat: string, qty = 10): Need {
  const n: Need = { id: 9000, kind: 'inputs', by: a.id, name: a.name, hub: 'town', mat, qty, why: 'test', pay0: 50, postedAt: g.now, expiresAt: g.now + 3600 };
  ensureNeeds(g.s).open.push(n);
  return n;
}

/** Roll the live task choice `k` times: the share of gather tasks, and of those sent for the Need's node. */
function roll(g: Game, a: AgentState, k = 400) {
  const sim = g.sim as any;
  let gather = 0;
  let sent = 0;
  for (let i = 0; i < k; i++) {
    a.task = { kind: 'idle', until: 0 };
    sim.chooseTask(a);
    if (a.task.kind === 'gather') {
      gather++;
      if (sim.runtime(a).gatherFor) sent++;
    }
  }
  return { gather: gather / k, sent: sent / k };
}

describe('needs follow-up: a crafter gathers the input they pinned', () => {
  it('maps raw inputs to their gathering node, and only raw ones', () => {
    expect(gatherNodeFor('ore_copper')?.skill).toBe('mining');
    expect(gatherNodeFor('log_oak')?.level).toBe(15);
    expect(gatherNodeFor('pot_heal_1')).toBeUndefined();
  });

  it('a crafter with the skill and no inputs heads out to gather the missing input', () => {
    const g = fresh();
    const a = crafter(g);
    const base = roll(g, a);
    expect(base.sent).toBe(0);
    pin(g, a, 'ore_copper');
    expect(needGatherWant(g.s, a)?.yields).toBe('ore_copper');
    const pulled = roll(g, a);
    expect(pulled.sent).toBeGreaterThan(0);
    expect(pulled.gather).toBeGreaterThan(base.gather);
    // bounded: the pull is one weight among the others, crafting and idling still happen
    expect(pulled.gather).toBeLessThan(0.85);
    expect(NEED_GATHER_PULL).toBeLessThanOrEqual(0.5);

    // the gather task walks to a copper vein
    a.task = { kind: 'idle', until: 0 };
    const sim = g.sim as any;
    let tries = 0;
    while (!(a.task.kind === 'gather' && sim.runtime(a).gatherFor) && tries++ < 200) sim.chooseTask(a);
    const rt = sim.runtime(a);
    rt.node = null;
    rt.think = 0;
    sim.doGather(a, rt, 0.1);
    expect(rt.node?.def.yields).toBe('ore_copper');
  });

  it('a Need on a made good sends them for its raw input (copper bars: copper ore)', () => {
    const g = fresh();
    const a = crafter(g);
    pin(g, a, 'bar_copper', 4);
    expect(needGatherWant(g.s, a)?.yields).toBe('ore_copper');
    a.bag.ore_copper = 8; // enough for the four bars
    expect(needGatherWant(g.s, a)).toBeNull();
  });

  it('no pull when they already hold the inputs', () => {
    const g = fresh();
    const a = crafter(g);
    pin(g, a, 'ore_copper', 10);
    a.bag.ore_copper = 10;
    expect(needGatherWant(g.s, a)).toBeNull();
  });

  it('no pull without the gathering level for the input', () => {
    const g = fresh();
    const a = crafter(g);
    pin(g, a, 'ore_iron');
    expect(needGatherWant(g.s, a)).toBeNull();
    expect(roll(g, a, 200).sent).toBe(0);
  });

  it("someone else's Need or a quest role's Need pulls nobody", () => {
    const g = fresh();
    const a = crafter(g);
    const b = g.s.agents[1];
    pin(g, b, 'ore_copper');
    const q = pin(g, a, 'ore_copper');
    q.q = 'quest_x';
    expect(needGatherWant(g.s, a)).toBeNull();
  });
});

describe('needs follow-up: the trip shows and is talked about once', () => {
  /** Pick until a need-gather task comes up, then start it (doGather picks the node). */
  function start(g: Game, a: AgentState) {
    const sim = g.sim as any;
    let tries = 0;
    do {
      a.task = { kind: 'idle', until: 0 };
      sim.chooseTask(a);
    } while (!(a.task.kind === 'gather' && sim.runtime(a).gatherFor) && tries++ < 200);
    const rt = sim.runtime(a);
    rt.node = null;
    rt.think = 0;
    sim.doGather(a, rt, 0.1);
    return rt;
  }

  it('names the trip, and the label ends with the task', () => {
    const g = fresh();
    const a = crafter(g);
    pin(g, a, 'ore_copper');
    start(g, a);
    expect(travelPurpose(g, a.id)).toBe('Gathering Copper Ore for the bench');
    a.task = { kind: 'idle', until: g.now + 60 };
    for (let i = 0; i < 40; i++) g.update(0.25);
    expect(travelPurpose(g, a.id)).toBeNull();
  });

  it('one line per Need, and muting it leaves the sim identical', () => {
    const run = (mute: boolean) => {
      const g = fresh();
      const a = crafter(g);
      a.lastChat = -1e9;
      const d = (g.sim as any).director;
      if (mute) d.needGather = () => false;
      pin(g, a, 'ore_copper');
      start(g, a);
      start(g, a);
      return { g, a, lines: d.gatherLines as number };
    };
    const on = run(false);
    expect(on.lines).toBe(1);
    const off = run(true);
    expect(JSON.stringify(off.g.s.agents)).toBe(JSON.stringify(on.g.s.agents));
    expect((off.g.sim as any).r.next()).toBe((on.g.sim as any).r.next());
  });
});
