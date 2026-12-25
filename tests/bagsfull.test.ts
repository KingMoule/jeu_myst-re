// The word that the bags are full: what lies in reach is tried every tick, the player is told now and then.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { STACK_MAX, bagSize } from '../src/game/inventory';
import type { GroundLoot } from '../src/game/game';

const SEED = 3101;
const DT = 1 / 60;
type Bag = ReturnType<typeof newGame>['player'];
/** Every place taken by a stack that cannot grow by another good. */
const fill = (p: Bag) => {
  for (let i = 0; i < bagSize(p.inv); i++) p.inv[i] = { kind: 'mat', id: 'ore_copper', qty: STACK_MAX };
};
const drop = (g: Game, x: number, y: number, entry: GroundLoot['entry']) => {
  const l: GroundLoot = { id: 900000 + g.loot.length, x, y, entry, gold: 0, expires: 1e9 };
  g.loot.push(l);
  return l;
};
const listen = (g: Game) => {
  const said: string[] = [];
  g.on('toast', (text: string) => void (/bags are full/i.test(text) && said.push(g.actor.ref)));
  return said;
};
const run = (g: Game, secs: number) => {
  for (let t = 0; t < secs; t += DT) g.update(DT);
};

describe('the bags are full', () => {
  it('beside goods that do not fit, the player is told once in a while, not every tick', () => {
    const g = new Game(newGame('Wick', SEED), SEED);
    fill(g.p);
    for (let i = 0; i < 3; i++) drop(g, g.p.x + 0.3 * i, g.p.y, { kind: 'mat', id: 'log_oak', qty: 4 });
    const said = listen(g);
    run(g, 5);
    expect(said.length).toBe(1);
    run(g, 15);
    expect(said.length).toBeGreaterThan(1);
    expect(said.length).toBeLessThan(5);
    expect(g.loot.filter((l) => l.entry?.kind === 'mat').length).toBeGreaterThanOrEqual(3);
  });

  it('a drop the player goes for is answered, though the same was said a moment before', () => {
    const g = new Game(newGame('Wick', SEED), SEED);
    fill(g.p);
    const l = drop(g, g.p.x + 0.5, g.p.y, { kind: 'mat', id: 'log_oak', qty: 4 });
    const said = listen(g);
    run(g, 3);
    expect(said.length).toBe(1);
    g.action = { type: 'loot', loot: l };
    run(g, 1);
    expect(said.length).toBe(2);
  });

  it('two players in one realm are each told, on their own count', () => {
    const g = new Game(newGame('Wick', SEED), SEED);
    const ch = newGame('Bryn', SEED).player;
    ch.x = g.p.x + 1;
    ch.y = g.p.y;
    const b = g.addActor('bryn', 'p:1', ch);
    fill(g.p);
    fill(ch);
    drop(g, g.p.x + 0.5, g.p.y, { kind: 'mat', id: 'log_oak', qty: 4 });
    const said = listen(g);
    run(g, 5);
    expect(said.filter((r) => r === 'player').length).toBe(1);
    expect(said.filter((r) => r === b.ref).length).toBe(1);
  });

  it('gear that does not fit asks the dice as before, so that what is rolled next is the same', () => {
    const g = new Game(newGame('Wick', SEED), SEED);
    fill(g.p);
    const l = drop(g, g.p.x, g.p.y, { kind: 'item', item: { id: 1, base: 'rusty_sword', name: 'Sword', rarity: 0, ilvl: 1, affixes: [] } } as unknown as GroundLoot['entry']);
    const said = listen(g);
    const chance = g.r.chance.bind(g.r);
    let asked = 0;
    g.r.chance = (p: number) => (asked++, chance(p), true);
    for (let i = 0; i < 50; i++) g.pickUp(l);
    expect(asked).toBe(50);
    expect(said.length).toBe(1);
  });

  const SWORD = { kind: 'item', item: { id: 1, base: 'rusty_sword', name: 'Sword', rarity: 0, ilvl: 1, affixes: [] } } as unknown as GroundLoot['entry'];
  for (const [what, entry] of [['goods', { kind: 'mat', id: 'log_oak', qty: 4 }], ['gear', SWORD]] as [string, GroundLoot['entry']][])
    it(`every click on ${what} that does not fit is answered, right after the last word too`, () => {
      const g = new Game(newGame('Wick', SEED), SEED);
      fill(g.p);
      const l = drop(g, g.p.x + 0.5, g.p.y, entry);
      g.r.chance = () => false; // (no luck with the die: only the click asks for the word)
      const said = listen(g);
      run(g, 0.5);
      const before = said.length;
      for (let i = 1; i <= 5; i++) {
        run(g, 0.3);
        g.clickWorld(l.x, l.y, l);
        run(g, 0.4);
        expect(said.length - before, `click ${i}`).toBe(i);
      }
      // clicks on each other's heels, and one click with a long walk in reach, are not a flood
      run(g, 1);
      const n = said.length;
      for (let i = 0; i < 20; i++) {
        g.clickWorld(l.x, l.y, l);
        run(g, 0.05);
      }
      expect(said.length - n).toBeLessThanOrEqual(3);
      expect(said.length - n).toBeGreaterThanOrEqual(1);
    });
});
