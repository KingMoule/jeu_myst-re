import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { delveEntrance } from '../src/game/dungeon';
import { HOVER_CURSOR, HOVER_RGB, newHoverHit, pickHover, treeOver } from '../src/render/hover';
import type { World } from '../src/game/world';

const SEED = 4242;
const fresh = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters.length = 0;
  g.loot.length = 0;
  return g;
};

describe('hover 2.0: pick and kind', () => {
  it('a monster is a foe, and a click there attacks that same monster', () => {
    const g0 = new Game(newGame('T', SEED), SEED);
    const m = g0.monsters.find((m) => !m.dead && m.def.aggro > 0)!;
    expect(m).toBeTruthy();
    const hit = pickHover(g0, m.x, m.y - 0.3 * m.size, newHoverHit());
    expect(hit.kind).toBe('foe');
    expect(hit.obj).toBe(m);
    g0.clickWorld(m.x, m.y - 0.3 * m.size);
    expect(g0.action?.type).toBe('attack');
    expect((g0.action as { monster: unknown }).monster).toBe(m);
  });

  it('a live node is gold to gather, a station is friendly, the delve entrance is a door', () => {
    const g = fresh();
    const out = newHoverHit();
    const n = [...(g.world as World).nodeAt.values()].find((n) => n.charges > 0)!;
    pickHover(g, n.x + 0.5, n.y + 0.5, out);
    expect(out.kind).toBe('gather');
    expect(out.obj).toBe(n);
    const st = g.world.stations.find((s) => s.id === 'market') ?? g.world.stations[0];
    pickHover(g, st.bx + 0.5, st.by + 0.5, out);
    expect(out.kind).toBe('friend');
    expect(out.obj).toBe(st);
    const [ex, ey] = delveEntrance(g.world);
    pickHover(g, ex + 0.5, ey + 0.5, out);
    expect(out.kind).toBe('door');
  });

  it('a warren is gatherable; empty ground picks nothing; the result object is reused', () => {
    const g = fresh();
    const out = newHoverHit();
    const w = g.world.warrens[0];
    if (w) {
      expect(pickHover(g, w.x + 0.5, w.y + 0.5, out)).toBe(out);
      expect(out.kind).toBe('gather');
      expect(out.obj).toBe(w);
    }
    // find an empty, walkable tile away from everything
    let found = false;
    for (let y = 5; y < 200 && !found; y++)
      for (let x = 5; x < 200 && !found; x++) {
        const i = g.world.idx(x, y);
        if (!g.world.walkable(x, y) || (g.world as World).nodeAt.has(i) || g.world.warrenAt?.has(i)) continue;
        if (g.world.stations.some((s) => x >= s.bx - 1 && x <= s.bx + s.w && y >= s.by - 1 && y <= s.by + s.h + 1)) continue;
        const [ex, ey] = delveEntrance(g.world);
        if (Math.abs(x - ex) < 3 && Math.abs(y - ey) < 3) continue;
        found = true;
        expect(pickHover(g, x + 0.5, y + 0.5, out).kind).toBeNull();
        expect(out.obj).toBeNull();
      }
    expect(found).toBe(true);
  });

  it('every kind has a cursor and a tint that brightens', () => {
    for (const k of Object.keys(HOVER_RGB) as (keyof typeof HOVER_RGB)[]) {
      expect(HOVER_CURSOR[k]).toBeTruthy();
      expect(Math.max(...HOVER_RGB[k])).toBeGreaterThan(1);
      expect(Math.min(...HOVER_RGB[k])).toBeGreaterThan(0);
    }
    expect(HOVER_CURSOR.foe).toBe('crosshair');
  });
});

describe('a tree is clicked where it is drawn', () => {
  // (a flat view, 40 px a tile, as the classic 2D one)
  const px = (x: number, y: number, h = 0): [number, number] => [x * 40, (y - h) * 40];
  const node = (id: string, x: number, y: number, charges = 3) => ({ def: { id, skill: id.startsWith('tree') ? 'logging' : 'mining' }, x, y, charges });
  const world = (...ns: ReturnType<typeof node>[]) => ({ nodeOn: (x: number, y: number) => ns.find((n) => n.x === x && n.y === y) }) as unknown as Parameters<typeof treeOver>[0];
  const at = (w: ReturnType<typeof world>, wx: number, wy: number) => treeOver(w, wx, wy, ...px(wx, wy), px, () => ({ w: 1.15, h: 1.6 }));
  const pine = node('tree_pine', 5, 5);
  const vein = node('rock_copper', 5, 4);

  it('from its foot to its tip, over whatever ground is behind; beside it, the ground', () => {
    const w = world(pine, vein);
    for (const wy of [5.9, 5.5, 5.05, 4.8, 4.5]) expect(at(w, 5.5, wy), `at ${wy}`).toBe(pine);
    expect(at(w, 5.5, 4.2)).toBeNull();
    expect(at(w, 6.3, 5.5)).toBeNull();
    // (narrow at the tip)
    expect(at(w, 5.95, 4.6)).toBeNull();
  });

  it('the one in front wins, and a felled one is not there', () => {
    const front = node('tree_pine', 5, 6);
    expect(at(world(pine, front), 5.5, 5.6)).toBe(front);
    expect(at(world(pine, node('tree_pine', 5, 6, 0)), 5.5, 5.6)).toBe(pine);
  });
});
