// A beast called up at a place (src/game/wild/wake.ts) led away from it by a player who keeps out of its reach: it gives
// up as any beast does at its leash, once, and walks back to where it was called up.
import { describe, expect, it } from 'vitest';
import { dist } from '../src/core/util';
import { xpForLevel } from '../src/data/skills';
import { LEASH_R } from '../src/game/shares';
import { wakeWild } from '../src/game/wild/wake';
import type { World } from '../src/game/world';
import { setup, tick } from './wild-kit';

describe('a woken Filchbrock led off to its leash', () => {
  function led() {
    const { g, x, y } = setup('filchbrock', 3);
    const w = g.world as World;
    g.monsters = [];
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 30; dx++) w.solid[w.idx(Math.floor(x) + dx, Math.floor(y) + dy)] = 0;
    g.p.xp.combat = xpForLevel(30);
    const m = wakeWild(g, 'filchbrock', x, y, 'here', 20);
    m.hp = m.maxHp = 1e6;
    tick(g, 3);
    expect(m.target).toBe(g.actor.ref);
    // (3 tiles ahead of it, and on past the leash)
    for (let t = 0; t < 60 && dist(m.x, m.y, m.homeX, m.homeY) <= LEASH_R - 1; t++) tick(g, 0.5, () => (g.p.x = m.x + 3));
    g.p.x = m.homeX + LEASH_R + 4;
    return { g, m };
  }

  it('is home again with the player still standing where it gave up, and says no more than once that it is cornered', () => {
    const { g, m } = led();
    g.floaters.length = 0;
    tick(g, 25);
    expect(g.floaters.filter((f) => f.text === 'cornered!').length).toBeLessThanOrEqual(1);
    expect(m.target).toBeNull();
    expect(dist(m.x, m.y, m.homeX, m.homeY)).toBeLessThan(5);
    // (and it turns on them when they come back to it)
    g.p.x = m.homeX + 2;
    tick(g, 1);
    expect(m.target).toBe(g.actor.ref);
  });

  it('takes no quarry on safe ground either: an adventurer who fled there with it still in mind', () => {
    const { g, x, y } = setup('filchbrock', 60);
    g.monsters = [];
    const m = wakeWild(g, 'filchbrock', x, y, 'here', 20);
    const a = g.s.agents[0];
    Object.assign(a, { online: true, x: x + 5, y, hp: 1e6 });
    g.sim.rt.get(a.id)!.target = m;
    tick(g, 0.1);
    expect(m.target).toBe(a.id);
    const w = g.world;
    const safe = w.safeAt.bind(w);
    w.safeAt = (tx, ty) => (Math.abs(tx - a.x) < 1 && Math.abs(ty - a.y) < 1) || safe(tx, ty);
    g.floaters.length = 0;
    tick(g, 5);
    expect(m.target).toBeNull();
    expect(g.floaters.filter((f) => f.text === 'cornered!')).toEqual([]);
    // (nor does that one keep it from another, farther from it, whom it can have)
    Object.assign(g.p, { x: x - 8, y });
    g.p.xp.combat = xpForLevel(30);
    tick(g, 0.1);
    expect(m.target).toBe(g.actor.ref);
  });
});
