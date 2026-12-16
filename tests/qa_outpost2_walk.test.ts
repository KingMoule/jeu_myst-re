import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, newGame } from '../src/game/save';
import { SCORCH_ID } from '../src/data/outpost';

describe('QA Outpost 2: walk and click', () => {
  it('a fresh player clicks every Scorchwell station, walks there by A*, only the factor counter opens a window; 10 min sim no throw', () => {
    const g = new Game(newGame('QA', WORLD_SEED), WORLD_SEED);
    const o = g.world.outposts.find((x) => x.id === SCORCH_ID)!;
    const errs: unknown[] = [];
    g.on('station', (s: unknown) => { if (s) errs.push(['opened', s]); });
    for (const st of g.world.stations.filter((s) => s.site === 'scorchwell')) {
      g.p.x = o.gx + 0.5; g.p.y = o.gy + 2.5; g.path = []; g.action = null;
      g.clickWorld(st.bx + st.w / 2, st.by + st.h / 2);
      expect((g.action as { type: string } | null)?.type, st.id).toBe('station');
      expect(g.path.length, `path to ${st.id}`).toBeGreaterThan(0);
      for (let i = 0; i < 1500 && g.action; i++) g.update(0.05);
      expect(Math.hypot(g.p.x - (st.x + 0.5), g.p.y - (st.y + 0.5)), `arrived ${st.id}`).toBeLessThan(2.2);
      if (st.id === 'scorch_factor') expect(g.openStation).toBe(st);
      else expect(g.openStation).toBeNull();
      g.openStation = null;
    }
    expect(errs.map((e) => ((e as [string, { id: string }])[1]).id)).toEqual(['scorch_factor']);
    // a long walk from town through the gate
    g.p.x = 100.5; g.p.y = 100.5;
    expect(() => g.sim.catchUp(1800)).not.toThrow();
    for (let i = 0; i < 12000; i++) g.update(0.05); // 10 min
  });
});
