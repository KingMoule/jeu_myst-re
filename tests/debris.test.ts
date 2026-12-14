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

describe('ambient particles', () => {
  it('smoke puffs fade in, grow, then shrink away', () => {
    const p = part({ grow: 1.6, life: 3, size: 0.1 });
    expect(particleScale({ ...p, t: 0 })).toBe(0);
    const mid = particleScale({ ...p, t: 1.5 });
    expect(mid).toBeGreaterThan(0.1);
    expect(particleScale({ ...p, t: 2.99 })).toBeLessThan(mid / 4);
  });

  it('fireflies wander but stay near where they were born', () => {
    const ps = [part({ y: 0.5, vx: 0, vy: 0, grav: 0, wob: 0.9, life: 8, blink: 4, floor: 0 })];
    for (let i = 0; i < 400; i++) stepParticles(ps, 0.016);
    expect(ps.length).toBe(1);
    expect(Math.hypot(ps[0].x, ps[0].z)).toBeLessThan(3);
    expect(ps[0].y).toBeGreaterThanOrEqual(0);
    expect(particleScale(ps[0])).toBeGreaterThanOrEqual(0);
  });
});

describe('lanterns', () => {
  it('come out after dusk and reach full glow deep in the night', async () => {
    const { lanternGlow } = await import('../src/render/renderer');
    expect(lanternGlow(0)).toBe(0);
    expect(lanternGlow(0.4)).toBe(0);
    expect(lanternGlow(0.55)).toBeGreaterThan(0);
    expect(lanternGlow(0.55)).toBeLessThan(1);
    expect(lanternGlow(1)).toBe(1);
  });

  it('stay dark inside the town walls (the lamp posts light the streets) and fade in past them', async () => {
    const { lanternOutside } = await import('../src/render/renderer');
    const { TOWN_X, TOWN_Y, TOWN_R } = await import('../src/game/world');
    expect(lanternOutside(TOWN_X, TOWN_Y)).toBe(0);
    expect(lanternOutside(TOWN_X + TOWN_R - 1, TOWN_Y)).toBe(0);
    const edge = lanternOutside(TOWN_X, TOWN_Y + TOWN_R + 0.5);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
    expect(lanternOutside(TOWN_X - TOWN_R - 5, TOWN_Y)).toBe(1);
  });
});

describe('moths', () => {
  it('a homed particle keeps circling its home instead of drifting off', () => {
    const p: Particle = { x: 0.4, y: 1, z: 0, vx: 0, vy: 0, vz: 0.8, t: 0, life: 60, size: 0.04, grav: 0, floor: -9, spin: 1, r: 1, g: 1, b: 1, wob: 2.4, pull: 5, hx: 0, hy: 1, hz: 0 };
    const ps = [p];
    let far = 0;
    for (let i = 0; i < 600; i++) {
      stepParticles(ps, 1 / 60);
      far = Math.max(far, Math.hypot(p.x, p.y - 1, p.z));
    }
    expect(ps.length).toBe(1);
    expect(far).toBeLessThan(1.2);
  });
});
