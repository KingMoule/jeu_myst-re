import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { NOTICE, PERSON, WIND_UP, bend, bodyPose, follow, gladHop, holdAt, mood, moveOf, newGait, newPose, squeeze, stepOf, stepTo, windUp } from '../src/render/bodylang';
import { BOAR_ROWS, HUMAN_ROWS, STRIDES, WHELP_ROWS, WOLF_ROWS, lookOfMonster } from '../src/render/sprites';
import { HELD_DEFS } from '../src/render/weapons';
import { MONSTERS } from '../src/data/monsters';

const DT = 1 / 60;
/** Walk a body along x at `v` tiles/s for `secs`, noting each picture shown and the pose's extremes. */
function walk(v: number, secs: number, shape = 'humanoid', dt = DT) {
  const m = moveOf(shape);
  const b = newGait(0, 0);
  const p = newPose();
  const seen: number[] = [];
  let hi = 0;
  let lean = 0;
  let low = 9;
  for (let t = 0, x = 0; t < secs; t += dt) {
    follow(b, (x += v * dt), 0, dt, m.stride);
    const s = stepOf(b);
    if (s !== seen[seen.length - 1]) seen.push(s);
    bodyPose(b, m, t, 0, p);
    hi = Math.max(hi, p.lift);
    low = Math.min(low, p.sy);
    lean = Math.abs(p.lean) > Math.abs(lean) ? p.lean : lean;
  }
  return { b, seen, hi, low, lean };
}

describe('body language', () => {
  it('walks on the ground covered: both steps in turn, more of them when faster, the same at any frame rate', () => {
    const slow = walk(1.5, 4).seen.filter(Boolean);
    const fast = walk(4, 4).seen.filter(Boolean);
    for (let i = 1; i < fast.length; i++) expect(fast[i]).not.toBe(fast[i - 1]);
    expect(fast.length).toBeGreaterThan(slow.length * 2);
    expect(Math.abs(walk(4, 4, 'humanoid', 1 / 30).seen.filter(Boolean).length - fast.length)).toBeLessThan(3);
  });
  it('stands still when standing, and is not stirred by a small correction or a jump', () => {
    expect(walk(0, 2).seen).toEqual([0]);
    expect(walk(0.1, 2).seen).toEqual([0]);
    const { b } = walk(4, 1);
    follow(b, 90, 40, DT, PERSON.stride);
    expect([b.v, b.walk, stepOf(b)]).toEqual([0, 0, 0]);
    // and comes to rest within a blink once it stops
    const w = walk(4, 1).b;
    for (let i = 0; i < 30; i++) follow(w, w.x, w.y, DT, PERSON.stride);
    expect(stepOf(w)).toBe(0);
  });
  it('leans the way it goes, and stays within a sober reach', () => {
    expect(walk(4, 1).lean).toBeGreaterThan(0.05);
    expect(walk(-4, 1).lean).toBeLessThan(-0.05);
    for (const shape of ['humanoid', 'slime', 'toad', 'wolf', 'boar', 'golem', 'wraith', 'serpent', 'beast']) {
      const w = walk(3, 3, shape);
      expect(Math.abs(w.lean), shape).toBeLessThan(0.2);
      expect(w.hi, shape).toBeLessThan(0.3);
      expect(w.low, shape).toBeGreaterThan(0.75);
    }
    expect(walk(1.4, 2, 'slime').hi).toBeGreaterThan(0.12);
  });
  it('shows a creature noticing, drawing back, hurt and badly hurt', () => {
    const m = moveOf('wolf');
    const b = newGait(0, 0);
    const at = (t: number, hunts: boolean, hp = 1) => ({ ...mood(b, m, t, 0, hunts, hp, bodyPose(b, m, t, 0, newPose())) });
    expect(at(5, false).lift).toBe(0);
    at(5.1, true);
    expect(at(5.1 + NOTICE / 2, true).lift).toBeGreaterThan(0.1);
    expect(at(5.1 + NOTICE * 1.1, true).lift).toBe(0);
    // lost for a moment and found again: it does not start twice
    at(6, false);
    at(6.1, true);
    expect(at(6.1 + NOTICE / 2, true).lift).toBe(0);
    expect(at(6, true, 0.2).sy).toBeLessThan(at(6, true, 1).sy);
    expect(windUp(newPose(), newGait(0, 0), WIND_UP / 10, 1, DT).lean).toBeLessThan(-0.1);
    // no blow to come: it does not draw back, and lets go of one within a moment
    expect(windUp(newPose(), newGait(0, 0), 0, 1, DT)).toEqual(newPose());
    const tense = newGait(0, 0);
    windUp(newPose(), tense, WIND_UP / 10, 1, DT);
    expect(windUp(newPose(), tense, Infinity, 1, DT).lean).toBeLessThan(-0.05);
    expect(windUp(newPose(), tense, Infinity, 1, 0.2)).toEqual(newPose());
    expect(squeeze(0, 1)).toBeGreaterThan(0.2);
    expect(squeeze(0.05, 1, 0.07)).toBe(squeeze(0, 1));
    expect([squeeze(1, 1), squeeze(-1, 1), squeeze(NaN, 1)]).toEqual([0, 0, 0]);
    expect(gladHop(0.13, newPose()).lift).toBeGreaterThan(0.05);
    expect(gladHop(3, newPose())).toEqual(newPose());
  });
  it('carries a blade clear of the face, and raises it for use', () => {
    const { rest, carry } = HELD_DEFS.sword;
    const b = newGait(0, 0);
    expect(rest + holdAt(b, rest, carry, false, DT)).toBeCloseTo(carry!);
    for (let i = 0; i < 40; i++) holdAt(b, rest, carry, true, DT);
    expect(rest + holdAt(b, rest, carry, true, DT)).toBeCloseTo(rest, 1);
    expect(holdAt(newGait(0, 0), 0.1, undefined, false, DT)).toBe(0);
  });
  it('steps into a blow and back from it, never onto whoever it strikes', () => {
    const out: [number, number] = [0, 0];
    expect(stepTo(out, 0.2, 0, 0, { x: 3, y: 4 }, -1)).toBe(out);
    expect([out[0], out[1]]).toEqual([expect.closeTo(0.12), expect.closeTo(0.16)]);
    // back is away from them
    expect(stepTo(out, -0.1, 1, 1, { x: 2, y: 1 }, 1)[0]).toBeCloseTo(-0.1);
    // a great step stops at half the room between the two, the less the bigger the creature; at someone close it still shows
    expect(stepTo(out, 0.9, 0, 0, { x: 1.2, y: 0 }, 1)[0]).toBeCloseTo(0.2);
    expect(stepTo(out, 0.9, 0, 0, { x: 1.6, y: 0 }, 1, 2)[0]).toBeCloseTo(0.2);
    expect(stepTo(out, 0.9, 0, 0, { x: 0.5, y: 0 }, 1)[0]).toBeCloseTo(0.05);
    expect(stepTo(out, 0.3, 2, 2, { x: 2, y: 2 }, 1)).toEqual([0, 0]);
    // nobody known there: the way it faces, and not far (they may be right before it)
    expect(stepTo(out, 0.2, 0, 0, null, -1)).toEqual([-0.2, 0]);
    expect(stepTo(out, 1, 0, 0, null, 1)).toEqual([0.22, 0]);
    expect(stepTo(out, 0, 0, 0, { x: 1, y: 1 }, 1)).toEqual([0, 0]);
  });
  it('bends a model from its feet up', () => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(5, 0, 7), new THREE.Quaternion(), new THREE.Vector3(2, 2.6, 2));
    bend(m.elements, { lean: 0.1, sx: 1.1, sy: 0.9, lift: 0 }, 2);
    expect(new THREE.Vector3(0, 0, 0).applyMatrix4(m).toArray()).toEqual([5, 0, 7]);
    const top = new THREE.Vector3(0, 1, 0).applyMatrix4(m);
    expect(top.x - 5).toBeCloseTo(0.1 * 2 * 0.9);
    expect(top.y).toBeCloseTo(2.6 * 0.9);
  });
  it('gives the first beasts pictures of their own, every row the same width', () => {
    for (const set of [HUMAN_ROWS, BOAR_ROWS, WOLF_ROWS, WHELP_ROWS]) {
      expect(set).toHaveLength(3);
      for (const f of set) {
        expect(f).toHaveLength(set[0].length);
        for (const row of f) expect(row, row).toHaveLength(16);
      }
    }
    for (const id of ['boar', 'wolf', 'thicket_whelp']) {
      const look = lookOfMonster(id, MONSTERS.find((m) => m.id === id)!.shape);
      expect(look).not.toBe('beast');
      expect(STRIDES.has(look)).toBe(true);
    }
    expect(lookOfMonster('lampmoth', 'moth')).toBe('moth');
    expect(lookOfMonster('moss_slime', 'slime')).toBe('slime');
  });
});
