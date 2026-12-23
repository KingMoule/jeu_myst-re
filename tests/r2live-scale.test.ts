// A realm of many adventurers (docs/design/r2-live.md §13): room in the town, a realm that grows, and hands that go where goods are dear.
import { beforeAll, describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import type { Game } from '../src/game/game';
import { startFolk, type Folk } from '../src/game/realm/folk';
import type { Body } from '../src/game/realm/folkkit';
import { absentGoods } from '../src/game/sim';
import type { AgentState } from '../src/game/state';
import { peopled } from './r2live-kit';

type Turns = { errand(a: AgentState): Body; inside(x: number, y: number): boolean };
const turns = (f: Folk) => f as unknown as Turns;
/** What the arrivals' part of the sim does, alone. */
const arrivals = (g: Game) => (g.sim as unknown as { arrive(): void }).arrive();
const inTown = (f: Folk) => [...f.bodies.values()].filter((b) => turns(f).inside(b.x, b.y)).length;

describe('a realm of many', () => {
  // (the plan of the realm is made once a file, some ten seconds: not on the first test's time)
  beforeAll(() => void peopled(1), 120_000);

  it('the town has room for 48 errands: whoever comes after works or rests by a road, clear of every hub; craft is still craft', () => {
    const g = peopled(160);
    const f = g.sim.folk as Folk;
    for (const a of g.s.agents) g.sim.setOnline(a, true);
    const hubs = f.w.big.plan.hubs();
    const out = { craft: 0, idle: 0 };
    let most = 0;
    for (let k = 0; k < 6; k++)
      for (const a of g.s.agents) {
        const full = inTown(f) >= 48;
        const b = turns(f).errand(a);
        most = Math.max(most, inTown(f));
        if (!full || turns(f).inside(b.x, b.y)) continue;
        expect(b.act).not.toBe('trade');
        if (b.act !== 'craft' && b.act !== 'idle') continue;
        out[b.act]++;
        expect(b.apart).toBe(true);
        expect(g.world.walkable(Math.floor(b.x), Math.floor(b.y))).toBe(true);
        for (const h of hubs) expect(Math.hypot(b.x - h.x, b.y - h.y)).toBeGreaterThan(h.safe);
        if (b.act === 'craft') expect(f.act(a)).toBe('craft');
      }
    expect(most).toBeGreaterThanOrEqual(40);
    // (one more now and then: no road near them suits their level)
    expect(most).toBeLessThanOrEqual(52);
    expect(out.craft).toBeGreaterThan(10);
    expect(out.idle).toBeGreaterThan(3);
  });

  it('a realm that began smaller grows by arrivals, nobody lost, to the new number and a quarter more; then no further', () => {
    const g = peopled(40);
    const there = g.s.agents.map((a) => a.id);
    const n = there.length;
    startFolk(g, 80);
    expect(g.s.agents.map((a) => a.id)).toEqual(there);
    let last = g.now;
    const gaps: [number, number][] = [];
    for (let i = 0; i < 200_000 && g.s.agents.length < 100; i++) {
      g.s.time += 10;
      const was = g.s.agents.length;
      arrivals(g);
      if (g.s.agents.length === was) continue;
      expect(g.s.agents.length).toBe(was + 1);
      gaps.push([was, g.now - last]);
      last = g.now;
    }
    expect(g.s.agents.length).toBe(100);
    const mean = (l: [number, number][]) => l.reduce((s, x) => s + x[1], 0) / l.length;
    expect(mean(gaps.filter(([w]) => w > n && w < 80))).toBeLessThan(700);
    expect(mean(gaps.filter(([w]) => w > 80))).toBeGreaterThan(850);
    for (let i = 0; i < 2000; i++) (g.s.time += 10), arrivals(g);
    expect(g.s.agents.length).toBe(100);
    for (const id of there) expect(g.sim.byId(id)).toBeDefined();
  });

  it('gatherers go out sooner for what is dear, and still for everything', () => {
    const g = peopled(30);
    const a = g.s.agents[0];
    for (const s of ['logging', 'mining', 'fishing', 'herbalism'] as const) a.xp[s] = xpForLevel(5);
    const share = () => {
      const n: Record<string, number> = {};
      for (let i = 0; i < 3000; i++) {
        const s = g.sim.gatherSkill(a, (g.sim.folk as Folk).r);
        n[s] = (n[s] ?? 0) + 1;
      }
      return n;
    };
    for (const m of ['log_pine', 'ore_copper', 'fish_minnow', 'herb_dawnpetal']) a.beliefs[m] = MAT[m].baseValue * 0.35;
    const glut = share();
    a.beliefs.fish_minnow = MAT.fish_minnow.baseValue * 2;
    const dear = share();
    expect(dear.fishing).toBeGreaterThan(glut.fishing * 1.5);
    for (const s of ['logging', 'mining', 'herbalism']) expect(dear[s], s).toBeGreaterThan(30);
  });

  it('hunters go sooner for the beasts whose leavings are dear', () => {
    const g = peopled(30);
    const pull = (drops: { id: string; chance: number }[]) => (g.sim as unknown as { dropPull(a: AgentState, d: typeof drops): number }).dropPull(g.s.agents[0], drops);
    g.s.agents[0].beliefs.hide = MAT.hide.baseValue * 3;
    g.s.agents[0].beliefs.cinder = MAT.cinder.baseValue * 0.35;
    expect(pull([{ id: 'hide', chance: 0.5 }])).toBeGreaterThan(5 * pull([{ id: 'cinder', chance: 0.5 }]));
    expect(pull([])).toBeGreaterThan(0);
  });

  it('nobody bids for what the realm does not have, nor for what is made of it; what they hold of it is for sale', () => {
    const g = peopled(60);
    const absent = absentGoods(g)!;
    for (const id of ['wb_heartstone', 'sigil_gloam', 'pot_heartbrew', 'rift_ember']) expect(absent.has(id), id).toBe(true);
    const rich = g.s.agents[0];
    rich.gold = 50_000;
    rich.xp.combat = xpForLevel(50);
    rich.bag.sigil_thorn = 1;
    for (let k = 0; k < 40; k++) for (const a of g.s.agents) g.sim.tradeAtPost(a);
    const bids = new Set(g.s.market.orders.filter((o) => o.side === 'buy' && o.owner !== 'player').map((o) => o.mat));
    // (a smith's few splinters, for the sigils players carry, are bid for all the same)
    for (const id of absent) if (id !== 'warden_shard') expect(bids.has(id), id).toBe(false);
    expect(rich.bag.sigil_thorn ?? 0).toBe(0);
  });
});
