import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { MAX_TRAILS, SwingTrails, TRAIL_SEGS } from '../src/render/three/trails';
import { TRAIL_INNER } from '../src/render/weapons';

describe('swing trail pool (3D)', () => {
  it('lays an arc from tail to head around the grip, its outer edge on the tip circle', () => {
    const t = new SwingTrails();
    const white = new Color(1, 1, 1);
    t.begin();
    expect(t.add(10, 0.5, 20, 0.6, Math.PI / 2, 0, 2, 1, white)).toBe(true);
    t.end();
    expect(t.mesh.visible).toBe(true);
    expect(t.mesh.geometry.drawRange.count).toBe(TRAIL_SEGS * 6);
    const p = t.pos;
    // tail (first step): straight up from the grip, y stretched by vs
    expect(p[0]).toBeCloseTo(10);
    expect(p[1]).toBeCloseTo(0.5 + 0.6 * 2);
    expect(p[2]).toBeCloseTo(20);
    // head (last step): ahead of the grip; its inner edge at TRAIL_INNER of the radius
    const h = TRAIL_SEGS * 6;
    expect(p[h]).toBeCloseTo(10.6);
    expect(p[h + 1]).toBeCloseTo(0.5);
    expect(p[h + 3]).toBeCloseTo(10 + 0.6 * TRAIL_INNER);
    // everything on the item's plane
    for (let i = 2; i < (TRAIL_SEGS + 1) * 6; i += 3) expect(p[i]).toBe(20);
  });

  it('is a fixed pool: extra trails are skipped, and it hides when empty', () => {
    const t = new SwingTrails();
    const c = new Color(1, 1, 1);
    t.begin();
    for (let i = 0; i < MAX_TRAILS; i++) expect(t.add(0, 0, 0, 1, 0, 1, 1, 1, c)).toBe(true);
    expect(t.add(0, 0, 0, 1, 0, 1, 1, 1, c)).toBe(false);
    t.end();
    expect(t.mesh.geometry.drawRange.count).toBe(MAX_TRAILS * TRAIL_SEGS * 6);
    t.begin();
    expect(t.add(0, 0, 0, 1, 0, 1, 1, 0, c)).toBe(false); // no strength: nothing to draw
    t.end();
    expect(t.mesh.visible).toBe(false);
    expect(t.mesh.geometry.drawRange.count).toBe(0);
  });
});
