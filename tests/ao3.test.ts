import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CREASE, PX, creaseAt, sideCreaseAt, voxelFromPixels } from '../src/render/three/voxel';
import { HOVER_BOB, HOVER_H, TREE_SHADE, contactShade, hoverLift, hoverShade } from '../src/render/groundshade';

/** RGBA pixels from rows of '#' (solid) and '.' (empty), one colour. */
function art(rows: string[], rgb = [200, 100, 50]) {
  const h = rows.length;
  const w = rows[0].length;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rows[y][x] === '#') d.set([...rgb, 255], (y * w + x) * 4);
  return { d, w, h };
}

/** A blob with steps and inner corners: a wide pillow (several depth terraces), a notch, a narrow neck on top. */
const BLOB = [
  '..........######..............',
  '..........######..............',
  '.........########.............',
  '....######################....',
  '...########################...',
  '..##########################..',
  '.############################.',
  '##############################',
  '##############################',
  '##############################',
  '############.....#############',
  '############.....#############',
  '##############################',
  '##############################',
  '##############################',
  '.############################.',
  '..##########################..',
  '...########################...',
  '....######################....',
  '......#####.....#########.....',
];

type V = { x: number; y: number; z: number; r: number };
/** The geometry's triangles with their normal, in grid units (x, row boundary, depth in pixels). */
function tris(g: THREE.BufferGeometry, w: number, base: number) {
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color');
  const nrm = g.getAttribute('normal');
  const out: { n: [number, number, number]; v: V[] }[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    const v: V[] = [];
    for (let k = 0; k < 3; k++)
      v.push({ x: pos.getX(i + k) / PX + w / 2, y: base - pos.getY(i + k) / PX, z: pos.getZ(i + k) / PX, r: col.getX(i + k) });
    out.push({ n: [nrm.getX(i), nrm.getY(i), nrm.getZ(i)], v });
  }
  return out;
}

/** Barycentric weights of (px, py) in triangle a b c (2D), or null if outside. */
function bary(px: number, py: number, a: V, b: V, c: V, ax: 'x' | 'y' | 'z', ay: 'x' | 'y' | 'z') {
  const d = (b[ay] - c[ay]) * (a[ax] - c[ax]) + (c[ax] - b[ax]) * (a[ay] - c[ay]);
  if (Math.abs(d) < 1e-9) return null;
  const l1 = ((b[ay] - c[ay]) * (px - c[ax]) + (c[ax] - b[ax]) * (py - c[ay])) / d;
  const l2 = ((c[ay] - a[ay]) * (px - c[ax]) + (a[ax] - c[ax]) * (py - c[ay])) / d;
  const l3 = 1 - l1 - l2;
  const e = -1e-6;
  return l1 >= e && l2 >= e && l3 >= e ? [l1, l2, l3] : null;
}

describe('crease shading (AO 3)', () => {
  it('counts the taller pixels around a front corner', () => {
    const half = [
      [1, 2],
      [1, 1],
    ];
    const hz = (x: number, y: number) => half[y]?.[x] ?? 0;
    expect(creaseAt(hz, 1, 1, 1)).toBe(1); // the corner touching the one taller pixel
    expect(creaseAt(hz, 0, 1, 1)).toBe(0);
    expect(creaseAt(hz, 1, 1, 2)).toBe(0); // the taller face itself sees nothing over it
  });

  it("counts the solid voxels by a side face's corner: a shoulder's top under the neck", () => {
    // a 4-wide bar (rows 1+) under a 1-wide neck at x = 1 (row 0), everything 1 voxel deep each way
    const solid = ['.#..', '####'];
    const hz = (x: number, y: number) => (solid[y]?.[x] === '#' ? 1 : 0);
    // the bar's top face (kind 3, plane = row 1): its corner at x = 2 meets the neck's side, at both depth edges
    expect(sideCreaseAt(hz, 3, 1, 2, 1)).toBe(1);
    expect(sideCreaseAt(hz, 3, 1, 2, -1)).toBe(1);
    expect(sideCreaseAt(hz, 3, 1, 2, 0)).toBe(2); // mid-depth: the neck runs both ways
    expect(sideCreaseAt(hz, 3, 1, 3, 1)).toBe(0); // the far end is open
    expect(sideCreaseAt(hz, 3, 1, 4, 1)).toBe(0);
  });

  it('darkens the foot of each depth step, never the silhouette, and stays off for flat models and grass', () => {
    const { d, w, h } = art(BLOB);
    const g = voxelFromPixels(d, w, h, { ao: false });
    const front = tris(g, w, h).filter((t) => t.n[2] === 1);
    const lit = Math.max(...front.flatMap((t) => t.v.map((v) => v.r)));
    const dark = Math.min(...front.flatMap((t) => t.v.map((v) => v.r)));
    expect(dark).toBeLessThan(lit * 0.95);
    expect(dark).toBeGreaterThanOrEqual(lit * CREASE[3] - 1e-6);
    // the silhouette (outermost columns, x = 0) is a convex edge: fully lit
    for (const t of front) for (const v of t.v) if (Math.abs(v.x) < 1e-6 && v.y > 8 && v.y < 10) expect(v.r).toBeCloseTo(lit, 6);
    for (const opts of [{ flat: true }, { crease: false }]) {
      const fl = tris(voxelFromPixels(d, w, h, { ao: false, ...opts }), w, h).filter((t) => t.n[2] === 1);
      const rs = fl.flatMap((t) => t.v.map((v) => v.r));
      expect(Math.min(...rs)).toBeCloseTo(Math.max(...rs), 6);
    }
  });

  it('merged quads stay exact: every grid corner on a face reads its own crease shading', () => {
    const { d, w, h } = art(BLOB);
    const g = voxelFromPixels(d, w, h, { ao: false });
    const all = tris(g, w, h);
    const front = all.filter((t) => t.n[2] === 1);
    // the half-depth map, read back from the front faces
    const half = new Float32Array(w * h);
    for (const t of front)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) if (bary(x + 0.5, y + 0.5, t.v[0], t.v[1], t.v[2], 'x', 'y')) half[y * w + x] = Math.round(t.v[0].z);
    const hz = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : half[y * w + x]);
    const lit = Math.max(...front.flatMap((t) => t.v.map((v) => v.r)));
    let checked = 0;
    // front faces: every integer corner inside or on a triangle
    for (const t of front) {
      const dz = Math.round(t.v[0].z);
      for (let cy = 0; cy <= h; cy++)
        for (let cx = 0; cx <= w; cx++) {
          const l = bary(cx, cy, t.v[0], t.v[1], t.v[2], 'x', 'y');
          if (!l) continue;
          const r = l[0] * t.v[0].r + l[1] * t.v[1].r + l[2] * t.v[2].r;
          expect(r).toBeCloseTo(lit * CREASE[creaseAt(hz, cx, cy, dz)], 5);
          checked++;
        }
    }
    // sides, tops and bottoms: every integer corner along their edges of constant depth
    const DIM: Record<string, number> = { '1,0': 0.96, '-1,0': 0.96, '0,1': 1.04, '0,-1': 0.85 };
    for (const t of all) {
      if (t.n[2] !== 0) continue;
      const kind = t.n[0] === 1 ? 1 : t.n[0] === -1 ? 2 : t.n[1] === 1 ? 3 : 4;
      const along = kind <= 2 ? 'y' : 'x';
      const plane = Math.round(kind <= 2 ? t.v[0].x : t.v[0].y);
      for (let i = 0; i < 3; i++) {
        const a = t.v[i];
        const b = t.v[(i + 1) % 3];
        if (Math.abs(a.z - b.z) > 1e-6) continue;
        const [c0, c1] = [Math.round(Math.min(a[along], b[along])), Math.round(Math.max(a[along], b[along]))];
        for (let c = c0; c <= c1; c++) {
          const k = (c - a[along]) / (b[along] - a[along]);
          const r = a.r + (b.r - a.r) * k;
          expect(r).toBeCloseTo(lit * DIM[`${t.n[0]},${t.n[1]}`] * CREASE[sideCreaseAt(hz, kind, plane, c, Math.round(a.z))], 5);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
  });

  it('costs a bounded number of extra triangles', () => {
    // a worst case: one colour (plain greedy meshing merges it into few big quads) and deep terraces; real sprites
    // have many colours and cost 2-30% more
    const { d, w, h } = art(BLOB);
    const n = voxelFromPixels(d, w, h).getAttribute('position').count;
    const plain = voxelFromPixels(d, w, h, { crease: false }).getAttribute('position').count;
    expect(n).toBeGreaterThanOrEqual(plain);
    expect(n).toBeLessThan(plain * 2);
  });
});

describe('ground shade (AO 3)', () => {
  it('floats wraiths only, bobbing around their height, still in a hit-stop', () => {
    expect(hoverLift('beast', 1, 3)).toBe(0);
    expect(hoverLift('humanoid', 1, 3)).toBe(0);
    for (let t = 0; t < 4; t += 0.37) {
      const h = hoverLift('wraith', t, 5);
      expect(h).toBeGreaterThanOrEqual(HOVER_H - HOVER_BOB - 1e-9);
      expect(h).toBeLessThanOrEqual(HOVER_H + HOVER_BOB + 1e-9);
    }
    expect(hoverLift('wraith', 2, 5, true)).toBe(HOVER_H);
  });

  it('the shade under a floating monster spreads and fades as it rises, and scales with its size', () => {
    const lo = { ...hoverShade(HOVER_H - HOVER_BOB, 1, { rx: 0, ry: 0, a: 0 }) };
    const hi = { ...hoverShade(HOVER_H + HOVER_BOB, 1, { rx: 0, ry: 0, a: 0 }) };
    expect(hi.rx).toBeGreaterThan(lo.rx);
    expect(hi.a).toBeLessThan(lo.a);
    expect(lo.a).toBeLessThanOrEqual(0.5);
    expect(hi.a).toBeGreaterThan(0.2);
    expect(hoverShade(HOVER_H, 2, { rx: 0, ry: 0, a: 0 }).rx).toBeCloseTo(2 * hoverShade(HOVER_H, 1, { rx: 0, ry: 0, a: 0 }).rx);
    expect(hoverShade(5, 1, { rx: 0, ry: 0, a: 0 }).a).toBe(0); // far up: no shade
  });

  it('tree shade is soft: wider than deep, light', () => {
    expect(TREE_SHADE.rx).toBeGreaterThan(TREE_SHADE.ry);
    expect(TREE_SHADE.a).toBeLessThanOrEqual(0.4);
  });
  it('contact shade under walkers: a faint ellipse that scales with the 2D shadow size, reusing its out object', () => {
    const out = { rx: 0, ry: 0, a: 0 };
    const one = { ...contactShade(1, out) };
    expect(contactShade(2, out)).toBe(out);
    expect(out.rx).toBeCloseTo(2 * one.rx);
    expect(one.rx).toBeGreaterThan(one.ry);
    expect(one.a).toBeGreaterThan(0.2);
    expect(one.a).toBeLessThan(0.5); // the sun's own shadow falls on top in daylight
    // smaller than a wraith's pool at rest, so floating still reads apart from standing
    expect(one.rx).toBeLessThan(hoverShade(0, 1, { rx: 0, ry: 0, a: 0 }).rx * 1.3);
  });
});
