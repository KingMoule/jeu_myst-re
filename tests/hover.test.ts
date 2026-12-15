import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { newHoverHit, pickHover, stationRingRect } from '../src/render/hover';

describe('hovered station ring', () => {
  it('a station under the cursor is picked, and its ring encloses its footprint (wider in 3D)', () => {
    const g = new Game(newGame('Tester'));
    for (const a of g.s.agents) a.online = false; // nobody standing in the way
    const st = g.world.stations.find((s) => s.id === 'forge')!;
    const hit = pickHover(g, st.bx + st.w / 2, st.by + st.h / 2, newHoverHit());
    expect(hit.kind).toBe('friend');
    expect(hit.obj).toBe(st);
    const flat = stationRingRect(st);
    const deep = stationRingRect(st, true);
    for (const r of [flat, deep]) {
      expect(r.x0).toBeLessThan(st.bx);
      expect(r.x1).toBeGreaterThan(st.bx + st.w);
      expect(r.y1).toBeGreaterThan(st.by + st.h);
    }
    expect(deep.y1).toBeGreaterThan(flat.y1);
    expect(deep.x1 - deep.x0).toBeGreaterThan(flat.x1 - flat.x0);
  });
});

describe('hovered adventurer', () => {
  it('an online adventurer under the cursor is picked (a click opens their profile), not one offline', () => {
    const g = new Game(newGame('Tester'));
    g.monsters.length = 0;
    const a = g.s.agents[0];
    a.online = true;
    a.x = 130.5;
    a.y = 131.5;
    const hit = pickHover(g, a.x, a.y - 0.4, newHoverHit());
    expect(hit.kind).toBe('ally');
    expect(hit.obj).toBe(a);
    a.online = false;
    expect(pickHover(g, a.x, a.y - 0.4, newHoverHit()).obj).not.toBe(a);
  });
});
