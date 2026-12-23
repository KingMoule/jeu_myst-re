import { describe, expect, it } from 'vitest';
import {
  ARCH_H,
  ARCH_OPEN,
  ARCH_W,
  CHEEK_UP,
  CHEST,
  CHEST_BOX,
  CHEST_HALF,
  CHEST_LID,
  CHEST_LID_BACK,
  STAIRWELL, sealRows,
  STEPS,
  STEP_DEPTH,
  STEP_HALF,
  STEP_RISE,
  STEP_W,
  archRows,
  menhirRows,
  stepRows,
  stepY,
} from '../src/render/delveprops';
import { PX, voxelFromPixels } from '../src/render/three/voxel';
import { emberEvery, torchShadows } from '../src/render/three/world3d';

/** RGBA pixels of sprite rows ('.' clear, anything else opaque grey), as fromMatrix would paint them (no outline). */
function pixels(rows: string[]): { data: Uint8ClampedArray; w: number; h: number } {
  const w = Math.max(...rows.map((r) => r.length));
  const h = rows.length;
  const data = new Uint8ClampedArray(w * h * 4);
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      if (r[x] === '.') continue;
      const i = (y * w + x) * 4;
      data.set([120, 110, 100, 255], i);
    }
  });
  return { data, w, h };
}
const silhouette = (rows: string[]) => rows.map((r) => r.replace(/[^.]/g, '#'));
const mirrored = (rows: string[]) => silhouette(rows).every((r) => r === [...r].reverse().join(''));

describe('Hollow Stair props', () => {
  it('the chest sprites line up: same width, the open lid stands behind the box and shows above it', () => {
    for (const rows of [CHEST, CHEST_BOX, CHEST_LID]) {
      expect(rows.every((r) => r.length === CHEST[0].length)).toBe(true);
      expect(mirrored(rows)).toBe(true);
    }
    // the lid's feet sit just past the box's back face (half its depth), and it rises above the box
    expect(CHEST_LID_BACK).toBeGreaterThan(CHEST_HALF / 16);
    expect(CHEST_LID_BACK).toBeLessThan(CHEST_HALF / 16 + 0.15);
    expect(CHEST_LID.length).toBeGreaterThan(CHEST_BOX.length + 3);
    // shut, there is a lock; open, the box's top row is the dark hollow
    expect(CHEST.join('')).toContain('L');
    expect(new Set(CHEST_BOX[0].slice(1, -1))).toEqual(new Set(['k']));
  });

  it('the steps of the way up climb by one rise each and touch front to back in 3D', () => {
    let prevTop = 0;
    for (let i = 0; i < STEPS; i++) {
      const rows = stepRows(i, 0);
      expect(rows.every((r) => r.length === STEP_W)).toBe(true);
      expect(mirrored(rows)).toBe(true);
      expect(rows.length).toBe(CHEEK_UP + STEP_RISE * (i + 1));
      // the tread (the first full row under the cheeks) is a rise above the step in front of it
      const tread = rows.length - CHEEK_UP;
      expect(tread - prevTop).toBe(STEP_RISE);
      prevTop = tread;
      // the solid block is exactly a step deep, and the next one stands a step further back
      const { data, w, h } = pixels(rows);
      const geo = voxelFromPixels(data, w, h, { flat: true, maxHalf: STEP_HALF });
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      expect(bb.max.z - bb.min.z).toBeCloseTo(STEP_DEPTH, 5);
      expect(bb.max.y).toBeCloseTo(rows.length * PX, 5);
      expect(stepY(10, i) - stepY(10, i + 1)).toBeCloseTo(STEP_DEPTH, 5);
    }
  });

  it('in classic 2D each step hides the foot of the one behind it', () => {
    for (let i = 1; i < STEPS; i++) {
      // the back step's feet are drawn STEP_DEPTH tiles higher: still under the top of the step in front
      const front = stepRows(i - 1, 3).length;
      expect(STEP_DEPTH * 16).toBeLessThanOrEqual(front);
      // ...and it shows above it (its tread and a course of its riser)
      expect(stepRows(i, 3).length + STEP_DEPTH * 16 * i).toBeGreaterThan(front + STEP_DEPTH * 16 * (i - 1));
    }
  });

  it('the gate over the way down is symmetric, open down the middle, with the rune in its keystone', () => {
    const rows = archRows();
    expect(rows.length).toBe(ARCH_H);
    expect(rows.every((r) => r.length === ARCH_W)).toBe(true);
    expect(mirrored(rows)).toBe(true);
    const mid = (ARCH_W - 1) / 2;
    // the opening runs to the ground, a stairwell wide
    const bottom = rows[ARCH_H - 1];
    expect(bottom.slice(mid - ARCH_OPEN + 1, mid + ARCH_OPEN)).toBe('.'.repeat(ARCH_OPEN * 2 - 1));
    expect(bottom[0]).not.toBe('.');
    // the crown is solid stone above it, and the rune sits on the centre line
    for (let y = 0; y < 5; y++) expect(rows[y][mid]).not.toBe('.');
    const rune = rows.findIndex((r) => r[mid] === 'R');
    expect(rune).toBeGreaterThan(0);
    expect(rune).toBeLessThan(8);
    // the opening's top is round: narrower near the crown than at the foot
    const width = (r: string) => r.split('').filter((c) => c === '.').length;
    const crown = rows.findIndex((r, y) => y > 1 && width(r) > 0);
    expect(width(rows[crown])).toBeLessThan(width(bottom));
  });

  it('standing stones stand on a centred foot and carry a rune', () => {
    for (const lean of [-1, 1]) {
      const rows = menhirRows(19, lean);
      expect(rows.length).toBe(19);
      const w = rows[0].length;
      const foot = rows[rows.length - 1];
      const a = foot.indexOf(foot.replace(/\./g, '')[0]);
      const b = foot.length - 1 - [...foot].reverse().join('').search(/[^.]/);
      expect((a + b) / 2).toBeCloseTo((w - 1) / 2, 5);
      expect(rows.join('')).toContain('R');
      // the lean tips the top one way
      const top = rows[1].search(/[^.]/);
      expect(Math.sign(top - a)).toBe(Math.sign(lean));
    }
  });
});

describe('torch light below ground', () => {
  it('the carried torch casts the shadows below ground only, while shadows are allowed', () => {
    expect(torchShadows(true, 3)).toBe(true);
    expect(torchShadows(true, 1)).toBe(true);
    expect(torchShadows(true, 0)).toBe(false);
    expect(torchShadows(false, 3)).toBe(false);
  });

  it('embers rise about twice a second per flame, a crowded room capped', () => {
    expect(emberEvery(0)).toBe(Infinity);
    expect(1 / emberEvery(1)).toBeCloseTo(2, 5);
    expect(1 / emberEvery(4) / 4).toBeCloseTo(2, 5);
    expect(emberEvery(100)).toBeGreaterThanOrEqual(0.06);
  });
});

describe('the stairwell', () => {
  it('is a closed ring of stones around the hole, 2 tiles wide and even (it centres on its tile)', () => {
    expect(STAIRWELL.length % 2).toBe(0);
    for (const r of STAIRWELL) expect(r.length).toBe(32);
    const hole = /[wk1-5a-e]/;
    STAIRWELL.forEach((r, y) =>
      [...r].forEach((c, x) => {
        if (!hole.test(c)) return;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(STAIRWELL[y + dy]?.[x + dx] ?? '.').not.toBe('.');
      }),
    );
  });
});

describe('the seal over a shut way down', () => {
  it('is an even, mirrored ring that lies inside the stairwell (it centres on its tile)', () => {
    const rows = sealRows();
    expect(rows.length % 2).toBe(0);
    expect(rows.length).toBeLessThan(STAIRWELL.length);
    for (const [i, r] of rows.entries()) {
      expect(r).toHaveLength(22);
      expect(r).toBe([...r].reverse().join(''));
      expect(r).toBe(rows[rows.length - 1 - i]);
    }
  });
});
