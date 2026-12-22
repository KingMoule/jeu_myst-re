import { describe, expect, it } from 'vitest';
import type { Station } from '../src/game/world';
import { newInSight } from '../src/render/three/world3d';

const at = (bx: number, by: number): Station => ({ id: 'forge', name: 'Forge', x: bx + 2, y: by + 4, bx, by, w: 5, h: 4 });

describe('a town found by the awake ring (World3D.raiseStations)', () => {
  const home = at(10, 10);
  it('is built at once when one of its houses, not standing yet, is in sight (arriving in it)', () => {
    expect(newInSight([home, at(100, 50)], new Set([home]), 80, 40, 140, 80)).toBe(true);
    expect(newInSight([home, at(76, 50)], new Set([home]), 80, 40, 140, 80)).toBe(true); // half in
  });
  it('is spread over frames while it lies outside the view (walking towards it), whatever already stands in sight', () => {
    expect(newInSight([home, at(141, 50)], new Set([home]), 80, 40, 140, 80)).toBe(false);
    expect(newInSight([home, at(200, 50)], new Set([home]), 0, 0, 60, 40)).toBe(false);
  });
});
