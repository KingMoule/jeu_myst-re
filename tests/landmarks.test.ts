import { describe, expect, it } from 'vitest';
import { MAP_H, MAP_W, T, TOWN_X, TOWN_Y, World } from '../src/game/world';
import { WORLD_SEED } from '../src/game/save';

const LANDMARK = new Set(['signpost', 'menhir', 'pillar']);

/** Tiles reachable from the town square by orthogonal steps (world gen's rule); `open` tiles count as walkable. */
function flood(w: World, open?: Set<number>): Uint8Array {
  const seen = new Uint8Array(MAP_W * MAP_H);
  const q = [TOWN_Y * MAP_W + TOWN_X];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop()!;
    const x = i % MAP_W;
    const y = (i / MAP_W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const ni = ny * MAP_W + nx;
      if (!w.walkable(nx, ny) && !open?.has(ni)) continue;
      if (seen[ni]) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  return seen;
}

describe('landmarks', () => {
  for (const seed of [WORLD_SEED, 4242, 99]) {
    it(`seed ${seed}: signposts by the forks, stone rings and ruins, none cutting a path`, () => {
      const w = new World(seed);
      const lm = w.decor.filter((d) => LANDMARK.has(d.kind));
      const count = (k: string) => lm.filter((d) => d.kind === k).length;
      expect(count('signpost')).toBeGreaterThan(5);
      expect(count('menhir')).toBeGreaterThanOrEqual(12);
      expect(count('pillar')).toBeGreaterThanOrEqual(3);
      for (const d of lm) {
        const t = w.tiles[d.y * MAP_W + d.x];
        expect(t === T.ROAD || t === T.BRIDGE).toBe(false);
        expect(w.zoneAt(d.x, d.y)).toBeGreaterThan(0);
      }
      // the landmarks wall nothing off: every open tile reachable with them gone is reachable with them standing
      const without = flood(w, new Set(lm.map((d) => d.y * MAP_W + d.x)));
      const now = flood(w);
      let cut = 0;
      for (let i = 0; i < now.length; i++) if (without[i] && !now[i] && w.walkable(i % MAP_W, (i / MAP_W) | 0)) cut++;
      expect(cut).toBe(0);
    });
  }

  it('is deterministic', () => {
    const a = new World(4242).decor.filter((d) => LANDMARK.has(d.kind));
    const b = new World(4242).decor.filter((d) => LANDMARK.has(d.kind));
    expect(a).toEqual(b);
  });
});
