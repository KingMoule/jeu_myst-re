// The gate on the open lands' sound: a warning is worth what it says only while the blow is still coming.
import { describe, expect, it } from 'vitest';
import { Warnings } from '../src/audio/warnings';
import type { Game, Monster } from '../src/game/game';
import { fake } from './fakeaudio';

const stage = () => {
  const { ctx, out } = fake();
  const m = { id: 1, x: 4, y: 0, dead: false, hp: 5, maxHp: 10, size: 1, target: 'player', def: { shape: 'beast', aggro: 5 }, leapOff: 101.5 } as unknown as Monster;
  const g = { p: { x: 0, y: 0 }, now: 100, monsters: [m], actor: { ref: 'player' }, stray() {} } as unknown as Game;
  const w = new Warnings();
  const run = (secs: number) => {
    for (let i = 0; i < Math.round(secs * 20); i++) (ctx.currentTime += 0.05), ((g as { now: number }).now += 0.05), w.update(0.05, g, out);
  };
  run(0.3);
  expect([w.played.growl, w.telling, w.busy(ctx.currentTime)]).toEqual([1, true, 1]);
  return { ctx, g, m, w, run };
};

describe('a warning stops with the danger', () => {
  const gone: [string, (g: Game, m: Monster) => void][] = [
    ['the creature dies', (_, m) => (m.dead = true)],
    ['the creature dies and is taken away', (g) => (g.monsters.length = 0)],
    ['it is out of earshot', (_, m) => (m.x = 60)],
    ['the blow is called off', (_, m) => (m.leapOff = undefined)],
  ];
  for (const [name, end] of gone)
    it(name, () => {
      const { ctx, g, m, w, run } = stage();
      end(g, m);
      run(0.3); // a second still to go before the blow would have fallen
      expect([w.telling, w.busy(ctx.currentTime)]).toEqual([false, 0]);
    });
  it('and is held to the end when the creature stays', () => {
    const { w, run } = stage();
    run(0.3);
    expect(w.telling).toBe(true);
  });
});
