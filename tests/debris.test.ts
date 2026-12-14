import { describe, expect, it } from 'vitest';
import { particleScale, stepParticles, type Particle } from '../src/render/three/debris';
import { chipColors } from '../src/render/renderer';

const part = (o: Partial<Particle> = {}): Particle => ({
  x: 0, y: 1, z: 0, vx: 1, vy: 2, vz: 0, t: 0, life: 1, size: 0.1, grav: 9, floor: 0, spin: 0, r: 1, g: 1, b: 1, ...o,
});

describe('voxel debris', () => {
  it('flies, falls and never sinks under its floor', () => {
    const ps = [part()];
    let maxY = 1;
    for (let i = 0; i < 50; i++) {
      stepParticles(ps, 0.016);
      if (!ps.length) break;
      maxY = Math.max(maxY, ps[0].y);
      expect(ps[0].y).toBeGreaterThanOrEqual(ps[0].floor + ps[0].size / 2 - 1e-9);
    }
    expect(maxY).toBeGreaterThan(1.1);
    expect(ps[0].x).toBeGreaterThan(0.3);
  });

  it('expires at the end of its life and shrinks before that', () => {
    const ps = [part({ life: 0.5 }), part({ life: 5 })];
    stepParticles(ps, 0.6);
    expect(ps.length).toBe(1);
    expect(ps[0].life).toBe(5);
    expect(particleScale(part({ t: 0.1 }))).toBeCloseTo(0.1);
    expect(particleScale(part({ t: 0.8 }))).toBeLessThan(0.1);
    expect(particleScale(part({ t: 1 }))).toBeCloseTo(0);
  });

  it('negative gravity floats sparks upward', () => {
    const ps = [part({ vy: 0, grav: -2 })];
    stepParticles(ps, 0.5);
    expect(ps[0].y).toBeGreaterThan(1);
  });

  it('gives every gathering node chip colors', () => {
    for (const id of ['tree_pine', 'rock_star', 'herb_rimebell', 'fish_glow', undefined, 'nope']) {
      const c = chipColors(id);
      expect(c.length).toBeGreaterThan(0);
      for (const h of c) expect(h).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
