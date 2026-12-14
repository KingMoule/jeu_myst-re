import { describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import { stepParticles, type Particle } from '../src/render/three/debris';
import { turnMatrix } from '../src/render/three/world3d';
import { VS } from '../src/render/three/consts';
import {
  arcVy,
  bump,
  flightYaw,
  howlSparks,
  mendProgress,
  moteRate,
  PLATE_ANGLES,
  PLATE_STAGGER,
  plateAngle,
  plateDelay,
  plateGlow,
  plateRise,
  plateYaw,
  threadPhase,
} from '../src/render/behaviorfx';
import { MEND_CAST } from '../src/game/behaviors';

const FX_LIFE = 0.8; // Game.update drops effects at this age

describe('guard plates', () => {
  it('spring up fast with a small overshoot, hold, then sink back before the effect ends', () => {
    expect(plateRise(-0.1)).toBe(0);
    expect(plateRise(0)).toBe(0);
    expect(plateRise(0.04)).toBeGreaterThan(0.5);
    const peak = Math.max(...[0.06, 0.08, 0.09, 0.1, 0.12].map(plateRise));
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThan(1.2);
    expect(plateRise(0.25)).toBe(1);
    expect(plateRise(0.5)).toBeLessThan(1);
    expect(plateRise(0.5)).toBeGreaterThan(0);
    // even the last plate to rise is down again before the effect is dropped
    const last = Math.max(...PLATE_ANGLES.map((_, i) => plateDelay(i)));
    expect(plateRise(FX_LIFE - 0.01 - last)).toBe(0);
  });

  it('rise smoothly (no jump between frames)', () => {
    let prev = plateRise(0);
    for (let t = 0.005; t < FX_LIFE; t += 0.005) {
      const v = plateRise(t);
      expect(Math.abs(v - prev)).toBeLessThan(0.15);
      prev = v;
    }
  });

  it('the middle plate rises first, the outer ones a beat later; a flash that settles', () => {
    expect(plateDelay(1)).toBe(0);
    expect(plateDelay(0)).toBeCloseTo(PLATE_STAGGER);
    expect(plateDelay(2)).toBeCloseTo(PLATE_STAGGER);
    expect(plateGlow(0)).toBeGreaterThan(plateGlow(0.1));
    expect(plateGlow(0.3)).toBe(1);
  });

  it('stand on the struck side, mirrored for a blow from the left, and turn their faces toward the camera', () => {
    for (let i = 0; i < PLATE_ANGLES.length; i++) {
      const r = plateAngle(i, 1);
      const l = plateAngle(i, -1);
      expect(Math.cos(r)).toBeGreaterThan(0);
      expect(Math.cos(l)).toBeCloseTo(-Math.cos(r));
      expect(Math.sin(l)).toBeCloseTo(Math.sin(r));
      for (const a of [r, l]) {
        // the face looks along (-sin yaw, cos yaw): toward the camera (+y) and out to the struck side
        const yaw = plateYaw(a);
        const fx = -Math.sin(yaw);
        const fy = Math.cos(yaw);
        expect(fy).toBeGreaterThan(0.3);
        expect(Math.sign(fx)).toBe(Math.sign(Math.cos(a)));
      }
    }
    // a plate straight in front of the guard faces the camera square on
    expect(plateYaw(Math.PI / 2)).toBeCloseTo(0);
  });
});

describe('turned models (arrows, plates)', () => {
  const at = (m: Matrix4, x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(m);
  it("point the sprite's +x along the yaw on the ground, stretched up like standing models, thinned in depth", () => {
    const m = new Matrix4();
    const tmp = new Matrix4();
    for (const yaw of [0, 0.7, Math.PI / 2, -2.4]) {
      turnMatrix(m, tmp, 10, 0.5, 20, yaw, 2, 0.5);
      const o = at(m, 0, 0, 0);
      expect([o.x, o.y, o.z]).toEqual([10, 0.5, 20]);
      const ax = at(m, 1, 0, 0).sub(o);
      expect(ax.x).toBeCloseTo(2 * Math.cos(yaw));
      expect(ax.y).toBeCloseTo(0);
      expect(ax.z).toBeCloseTo(2 * Math.sin(yaw)); // three.js z is world y
      const up = at(m, 0, 1, 0).sub(o);
      expect(up.y).toBeCloseTo(2 * VS);
      const face = at(m, 0, 0, 1).sub(o);
      expect(face.x).toBeCloseTo(-Math.sin(yaw));
      expect(face.z).toBeCloseTo(Math.cos(yaw));
    }
  });

  it("an arrow's yaw follows its flight on the ground", () => {
    expect(flightYaw(0, 0, 5, 0)).toBeCloseTo(0);
    expect(flightYaw(0, 0, 0, 3)).toBeCloseTo(Math.PI / 2);
    expect(Math.abs(flightYaw(4, 1, 1, 1))).toBeCloseTo(Math.PI);
  });
});

describe('mend motes', () => {
  it("track the channel's progress", () => {
    expect(mendProgress(10, 10 + MEND_CAST, MEND_CAST)).toBe(0);
    expect(mendProgress(10, 10 + MEND_CAST / 2, MEND_CAST)).toBeCloseTo(0.5);
    expect(mendProgress(10, 9, MEND_CAST)).toBe(1);
    expect(mendProgress(10, 50, MEND_CAST)).toBe(0);
  });

  it('a mote thrown with arcVy lands on its patient as its life ends (and arcs above the straight line)', () => {
    const life = 0.55;
    const grav = 6;
    const dh = -0.3;
    const p: Particle = { x: 0, y: 1, z: 0, vx: 4 / life, vy: arcVy(dh, life, grav), vz: -2 / life, t: 0, life: life + 1, size: 0.06, grav, floor: -9, spin: 0, r: 1, g: 1, b: 1 };
    const ps = [p];
    let mid = 0;
    const steps = 110;
    for (let i = 0; i < steps; i++) {
      stepParticles(ps, life / steps);
      if (i === steps / 2 - 1) mid = p.y;
    }
    expect(p.x).toBeCloseTo(4, 2);
    expect(p.z).toBeCloseTo(-2, 2);
    expect(p.y).toBeCloseTo(1 + dh, 1);
    // halfway it rides about grav * life^2 / 8 over the straight line between the hands and the patient
    expect(mid - (1 + dh / 2)).toBeCloseTo((grav * life * life) / 8, 1);
  });

  it('the classic-2D thread: motes in a steady file, bumped up midway, never at a negative phase', () => {
    for (const t of [0, 0.3, 7.77, 123.4]) {
      const ph = [0, 1, 2, 3, 4, 5].map((i) => threadPhase(t, i, 6));
      for (const u of ph) {
        expect(u).toBeGreaterThanOrEqual(0);
        expect(u).toBeLessThan(1);
      }
      const sorted = [...ph].sort((a, b) => a - b);
      for (let i = 1; i < 6; i++) expect(sorted[i] - sorted[i - 1]).toBeCloseTo(1 / 6);
    }
    expect(bump(0)).toBe(0);
    expect(bump(1)).toBe(0);
    expect(bump(0.5)).toBe(1);
  });
});

describe('quality scaling', () => {
  it('howl rings and mote emitters thin out at low adaptive quality', () => {
    expect(howlSparks(0)).toBeLessThan(howlSparks(1));
    expect(howlSparks(1)).toBeLessThan(howlSparks(2));
    expect(howlSparks(3)).toBe(howlSparks(2));
    expect(moteRate(0)).toBeLessThan(moteRate(1));
    expect(moteRate(2)).toBe(1);
    expect(moteRate(3)).toBe(1);
  });
});
