// The final gate of company on the realm (docs/design/realm-parties.md): two things a player could try, on real bodies.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Monster } from '../src/game/game';
import { evening, open, shut } from './band-stage';

beforeEach(open);
afterEach(shut);
const staged = () => evening(7, 'tally', 2, { n: 40, clock: undefined, settle: 20, staged: true });

it('asked and sent home over and over: no gold is made, nobody is held', () => {
  const e = staged();
  const coin = e.coin(); // (what the staging itself gave them)
  for (let i = 0; i < 12; i++) {
    expect(e.ask(30), `${i}`).toBe(true);
    expect(e.op('bandPart')).toBe('ok');
  }
  expect(Math.abs(e.coin() - coin)).toBeLessThan(0.01);
  expect(e.mates.some((m) => e.band.has(m.a))).toBe(false);
  expect(e.errors).toEqual([]);
});

it('mates sent home just before a beast falls: it pays the player once, as anybody, and them nothing', () => {
  const e = staged();
  const { g } = e;
  expect(e.all()).toBe(2);
  e.walk(e.ground, 10);
  let m: Monster | undefined;
  expect(e.hunt(200, () => !!(m = g.monsters.find((x) => !x.dead && x.def.id === e.mob && e.mates.some(({ a }) => (x.contrib.get(a.id) ?? 0) > 0))))).toBe(true);
  g.action = null;
  expect(e.op('bandPart')).toBe('ok');
  const mates = vi.spyOn(g.sim, 'rewardAgentKill');
  const xp = g.p.xp.combat;
  g.hitMonster(m!, 1e6, 'player');
  expect(m!.dead).toBe(true);
  expect(g.p.xp.combat - xp).toBeCloseTo(m!.xp, 6);
  expect(mates).not.toHaveBeenCalled();
  expect(e.errors).toEqual([]);
});
