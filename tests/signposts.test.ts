import { describe, expect, it } from 'vitest';
import { World, TOWN_X, TOWN_Y } from '../src/game/world';
import { WORLD_SEED } from '../src/game/save';
import { arrowFor, signpostAt, signpostWays } from '../src/render/signposts';
import { ZONES } from '../src/data/monsters';

describe('signposts', () => {
  it('arrows follow the screen (x east, y south)', () => {
    expect(arrowFor(1, 0)).toBe('→');
    expect(arrowFor(0, 1)).toBe('↓');
    expect(arrowFor(-1, 0)).toBe('←');
    expect(arrowFor(0, -1)).toBe('↑');
    expect(arrowFor(1, -1)).toBe('↗');
  });

  it('every signpost points home and out to the next zone', () => {
    const w = new World(WORLD_SEED);
    const posts = w.decor.filter((d) => d.kind === 'signpost');
    expect(posts.length).toBeGreaterThan(5);
    for (const d of posts) {
      expect(signpostAt(w, d.x, d.y)).toBe(true);
      const [home, out] = signpostWays(w, d.x, d.y);
      expect(home).toContain(ZONES[0].name);
      expect(home[0]).toBe(arrowFor(TOWN_X - d.x, TOWN_Y - d.y));
      const z = w.zoneAt(d.x, d.y);
      expect(out).toContain(z < 4 ? ZONES[z + 1].name : ZONES[z].name);
    }
    expect(signpostAt(w, TOWN_X, TOWN_Y)).toBe(false);
  });
});
