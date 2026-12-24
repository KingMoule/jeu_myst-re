// A click on a drop in a heap (its name, or the thing itself): the nearest is meant, and the last free place in the bags is
// for it (shares.ts `lootAt`, Game's step). The first of the list within reach used to be taken.
import { beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { makeItem } from '../src/game/loot';
import { Game } from '../src/game/game';
import { STACK_MAX, bagSize, freeSlots } from '../src/game/inventory';
import { newGame } from '../src/game/save';
import { lootAt } from '../src/game/shares';
import { RealmView, clickIntent } from '../src/net/realmview';
import { newHoverHit, pickHover } from '../src/render/hover';

const SEED = 5117;
let g: Game;
const names = () => g.p.inv.flatMap((e) => (e?.kind === 'item' ? [e.item.name] : []));
/** Three blades in a heap `away` tiles off, on walkable ground, and one free place in the bags. */
function heap(away: number): number {
  const x = g.p.x + away;
  for (const [k, name] of ['first', 'second', 'third'].entries())
    g.dropLoot(x + k * 0.25, g.p.y, { kind: 'item', item: Object.assign(makeItem(new RNG(4), 'sword', 1, 1, 0), { name }) }, 0);
  for (let i = 0; i < bagSize(g.p.inv) - 1; i++) g.p.inv[i] = { kind: 'mat', id: 'ore_copper', qty: STACK_MAX };
  g.p.inv[bagSize(g.p.inv) - 1] = null;
  return x;
}
beforeEach(() => {
  g = new Game(newGame('Wick', SEED), SEED);
  g.monsters.length = 0;
});

describe('a click in a heap', () => {
  it('means the nearest, not the first of the list', () => {
    const x = heap(4);
    const at = (dx: number) => (lootAt(g.loot, x + dx, g.p.y)?.entry as { item: { name: string } } | undefined)?.item.name;
    expect([0, 0.25, 0.5, 3].map(at)).toEqual(['first', 'second', 'third', undefined]);
  });
  it('fills the last free place with the one that was clicked, near or after a walk', () => {
    for (const away of [0.5, 4]) {
      g = new Game(newGame('Wick', SEED), SEED);
      const x = heap(away);
      expect(freeSlots(g.p.inv)).toBe(1);
      g.monsters.length = 0;
      g.clickWorld(x + 0.5, g.p.y);
      for (let i = 0; i < 100 && !names().length; i++) g.update(0.05);
      expect([away, names()]).toEqual([away, ['third']]);
    }
  });
  it('takes the whole heap when there is room', () => {
    const x = heap(4);
    for (let i = 0; i < 10; i++) g.p.inv[i] = null;
    g.clickWorld(x + 0.25, g.p.y);
    for (let i = 0; i < 100; i++) g.update(0.05);
    expect(names().sort()).toEqual(['first', 'second', 'third']);
  });
});

describe('a click on the painted name of a drop', () => {
  /** What the hover, the solo click and the realm's click make of a point, on the name of `named` or on none. */
  const at = (x: number, y: number, named: Game['loot'][number] | null) => {
    const view = new RealmView();
    for (const l of g.loot) view.loot.set(l.id, l);
    for (const m of g.monsters) (view.monsters as Map<number, unknown>).set(m.id, m);
    g.action = null;
    g.clickWorld(x, y, named);
    const a = g.action as { type: string; loot?: object; monster?: object } | null;
    return { hover: pickHover(g, x, y, newHoverHit(), true, named).obj, click: a?.loot ?? a?.monster, intent: clickIntent(g, view, x, y, named) };
  };
  it('takes the drop that lies under a living boss; the same spot of its body is still a blow', () => {
    const boss = g.spawnBoss(g.p.x + 4, g.p.y, 20, 'Test', '#888', '#444');
    if (!g.monsters.includes(boss)) g.monsters.push(boss);
    const y = boss.y - 0.3 * boss.size;
    g.dropLoot(boss.x, y, { kind: 'item', item: makeItem(new RNG(4), 'sword', 1, 1, 0) }, 0);
    const [l] = g.loot;
    expect(at(boss.x, y, l)).toEqual({ hover: l, click: l, intent: { t: 'loot', id: l.id } });
    const body = { hover: boss, click: boss, intent: { t: 'atk', id: boss.id } };
    expect(at(boss.x, y, null)).toEqual(body);
    // (taken since the pointer came to rest there: what stands there is meant again)
    g.loot.length = 0;
    expect(at(boss.x, y, l)).toEqual(body);
  });
  it('fills the last free place with that one, of two that lie on the very same spot', () => {
    for (const k of [0, 1]) {
      g = new Game(newGame('Wick', SEED), SEED);
      heap(4);
      g.monsters.length = 0;
      g.loot.length = 2;
      g.loot[1].x = g.loot[0].x;
      const l = g.loot[k];
      expect(at(l.x, l.y, l)).toEqual({ hover: l, click: l, intent: { t: 'loot', id: l.id } });
      for (let i = 0; i < 100 && !names().length; i++) g.update(0.05);
      expect(names()).toEqual([['first', 'second'][k]]);
    }
  });
});
