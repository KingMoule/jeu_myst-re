import { describe, expect, it } from 'vitest';
import { BASE } from '../src/data/items';
import { HELD_DEFS, heldAngle, heldPivot, toolKind, weaponKind, type HeldKind } from '../src/render/weapons';
import { PX } from '../src/render/three/voxel';

describe('held items', () => {
  const kinds = Object.keys(HELD_DEFS) as HeldKind[];

  it('every sprite is rectangular, gripped on a solid pixel and stands on a solid bottom row', () => {
    for (const k of kinds) {
      const d = HELD_DEFS[k];
      const w = d.rows[0].length;
      for (const r of d.rows) expect(r.length, k).toBe(w);
      expect(d.rows[d.grip[1]][d.grip[0]], k).not.toBe('.');
      expect(d.rows[d.rows.length - 1].replace(/\./g, '').length, k).toBeGreaterThan(0);
    }
  });

  it('mirroring moves the grip to the other side and mirrors the swing', () => {
    for (const k of kinds) {
      const a = heldPivot(k);
      const b = heldPivot(k, true);
      expect(b.pivX).toBeCloseTo(-a.pivX);
      expect(b.pivY).toBeCloseTo(a.pivY);
      expect(a.pivY).toBeGreaterThan(0);
      expect(a.pivY).toBeLessThan(HELD_DEFS[k].rows.length * PX);
    }
    const h = { ...heldPivot('sword'), rest: 0.6, arc: 1.6 } as Parameters<typeof heldAngle>[0];
    expect(heldAngle(h, -1, 0.5)).toBeCloseTo(-heldAngle(h, 1, 0.5));
  });

  it('every weapon base shows something, and gathering shows a tool', () => {
    for (const b of Object.values(BASE)) if (b.slot === 'weapon') expect(weaponKind(b.id), b.id).toBeDefined();
    expect(weaponKind(undefined)).toBeUndefined();
    expect(toolKind('logging', 'staff')).toBe('axe');
    expect(toolKind('mining', undefined)).toBe('pick');
    expect(toolKind('herbalism', undefined)).toBe('sickle');
    expect(toolKind('fishing', 'sword')).toBeUndefined();
    expect(toolKind('something-else', 'bow')).toBe('bow');
  });
});
