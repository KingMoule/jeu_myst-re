// What is drawn of a sprite's model, and what casts its shadow (render/three/voxel.ts): fewer faces than the whole of it,
// never another picture.
import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import '../scripts/lib/nocanvas';
import { NATURE } from '../scripts/lib/nature';
import { MONSTERS } from '../src/data/monsters';
import { bend, PERSON } from '../src/render/bodylang';
import { daylight } from '../src/render/daylight';
import { lookOfMonster, monsterSprite, spritePixels } from '../src/render/sprites';
import { PITCH } from '../src/render/three/consts';
import { forgetVoxels, modelFromPixels, ROLL, SEEN, SHADES, TURN, UP, voxelFromPixels, voxelModel } from '../src/render/three/voxel';

const some = [...MONSTERS.filter((_, i) => i % 5 === 0).map((m) => monsterSprite(lookOfMonster(m.id, m.shape), m.color, m.accent, 0, false)), ...NATURE().filter((_, i) => i % 5 === 0).map((n) => n[1])];
const INSIDE = [[0.21, 0.13], [0.83, 0.11], [0.13, 0.81]] as const;

/** Every pixel of surface of a mesh (its direction and place) -> its colour at three points of it (-1: it has none). */
function surface(g: THREE.BufferGeometry, w: number, keep: (n: number[]) => boolean = () => true, bare = false): Map<string, number[]> {
  const [p, n, c, ix] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('color'), g.getIndex()];
  const out = new Map<string, number[]>();
  const { start, count } = g.drawRange;
  for (let t = start; t < Math.min(start + count, (ix ?? p).count); t += 3) {
    const v = [0, 1, 2].map((k) => (ix ? ix.getX(t + k) : t + k));
    const P = v.map((i) => [p.getX(i) * 16 + w / 2, p.getY(i) * 16, p.getZ(i) * 16]);
    // its direction, by the turn of its corners
    const axis = [0, 1, 2].find((k) => P[0][k] === P[1][k] && P[1][k] === P[2][k])!;
    const [u, r] = [(axis + 1) % 3, (axis + 2) % 3];
    const area = (P[1][u] - P[0][u]) * (P[2][r] - P[0][r]) - (P[2][u] - P[0][u]) * (P[1][r] - P[0][r]);
    const normal = [0, 0, 0];
    normal[axis] = Math.sign(area);
    if (!bare) expect([n.getX(v[0]), n.getY(v[0]), n.getZ(v[0])]).toEqual(normal);
    if (!keep(normal)) continue;
    const span = (k: number) => [Math.min(...P.map((q) => q[k])), Math.max(...P.map((q) => q[k]))];
    for (let a = span(u)[0]; a < span(u)[1]; a++)
      for (let b = span(r)[0]; b < span(r)[1]; b++)
        INSIDE.forEach(([i, j], at) => {
          const [x, y] = [a + i, b + j];
          const l1 = ((P[1][u] - x) * (P[2][r] - y) - (P[2][u] - x) * (P[1][r] - y)) / area;
          const l2 = ((P[2][u] - x) * (P[0][r] - y) - (P[0][u] - x) * (P[2][r] - y)) / area;
          const l = [l1, l2, 1 - l1 - l2];
          if (l.some((k) => k < 0)) return;
          const key = `${normal} ${P[0][axis]} ${a} ${b} ${at}`;
          expect(out.has(key), 'two faces in one place').toBe(false);
          out.set(key, !bare ? [0, 1, 2].map((k) => l.reduce((s, m, q) => s + m * c.getComponent(v[q], k), 0)) : [-1]);
        });
  }
  return out;
}

describe('the lit edge', () => {
  it('is all for a rigid model, none for one that sways, or the share asked for: in how long its normals are', () => {
    const c = some[0], px = spritePixels(c)!.data;
    const long = (opts: object) => {
      const n = modelFromPixels(px, c.width, c.height, opts, SEEN[UP]).getAttribute('normal');
      return Math.max(...Array.from({ length: n.count }, (_, i) => Math.hypot(n.getX(i), n.getY(i), n.getZ(i))));
    };
    expect(long({})).toBe(1);
    expect(long({ sway: 0.03 })).toBeLessThan(0.01);
    expect(long({ sway: 0.03 })).toBeGreaterThan(0); // (a normal of no length has no direction to be lit from)
    expect(long({ edge: 0.25 })).toBeCloseTo(0.25, 1);
    expect(long({ sway: 0.03, edge: 0.8 })).toBeCloseTo(0.8, 1);
  });
});

describe('what is drawn of a model', () => {
  it('is every surface that can be seen as it stands, in the same colours', () => {
    let worst = 0;
    for (const c of some) {
      const px = spritePixels(c)!.data;
      const all = voxelFromPixels(px, c.width, c.height);
      for (const stand of [UP, ROLL, TURN]) {
        const want = surface(all, c.width, (n) => (n[2] >= 0 || stand === TURN) && (n[1] >= 0 || stand !== UP));
        const got = surface(modelFromPixels(px, c.width, c.height, {}, SEEN[stand]), c.width);
        expect(got.size).toBe(want.size);
        for (const [k, a] of want) got.get(k)!.forEach((v, i) => (worst = Math.max(worst, Math.abs(v - a[i]))));
      }
    }
    expect(worst).toBeLessThan(1e-5);
  });

  it('casts the whole shadow: every surface turned away from the light, whatever its colour', () => {
    for (const c of some) {
      const px = spritePixels(c)!.data;
      const all = voxelFromPixels(px, c.width, c.height);
      for (const stand of [UP, ROLL, TURN]) {
        const want = surface(all, c.width, (n) => (n[2] <= 0 || stand === TURN) && (n[1] <= 0 || stand !== UP));
        const g = modelFromPixels(px, c.width, c.height, {}, SEEN[stand], SHADES[stand]);
        g.setDrawRange(g.userData.shade.start, g.userData.shade.count);
        expect([...surface(g, c.width, undefined, true).keys()].sort()).toEqual([...want.keys()].sort());
      }
    }
  });

  it('costs less than half of the whole model drawn twice', () => {
    let [whole, cut] = [0, 0];
    for (const c of some) {
      const px = spritePixels(c)!.data;
      whole += (2 * voxelFromPixels(px, c.width, c.height).getAttribute('position').count) / 3;
      cut += modelFromPixels(px, c.width, c.height, {}, SEEN[UP], SHADES[UP]).getIndex()!.count / 3;
    }
    expect(cut / whole).toBeLessThan(0.5);
  });

  it('the sun and the moon stand over the land and south of it all day, so an upright front never faces away', () => {
    for (let p = 0; p < 1; p += 0.01) expect(daylight(p).sunY).toBeGreaterThan(0);
  });

  it('no pose turns the underside or the back toward the camera', () => {
    // (bend: scales and leans sideways only)
    for (const lean of [-0.4, 0, 0.4]) {
      const e = [1, 0, 0, 0, 0, 1.2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      bend(e, { ...PERSON, sx: 1.1, sy: 0.9, lean } as never, 1);
      // the back's and the underside's normals stay along -z and -y: no height or depth mixes into the other
      expect([e[1], e[2], e[6], e[8], e[9]]).toEqual([0, 0, 0, 0, 0]);
      expect([e[0], e[5], e[10]].every((v) => v > 0)).toBe(true);
    }
    // the view's lowest ray still looks north
    expect(PITCH + (15 * Math.PI) / 180).toBeLessThan(Math.PI / 2);
  });

  it('is kept once a sprite, an options object and a stand, and let go of with the picture', () => {
    const c = some[0];
    const up = voxelModel(c);
    expect(voxelModel(c)).toBe(up);
    expect(voxelModel(c, { ao: false })).not.toBe(up);
    expect(voxelModel(c, undefined, ROLL)).not.toBe(up);
    // below ground the torch among the models casts the shadows: any side may be the far one
    expect(voxelModel(c, undefined, UP, true).userData.shade.count).toBeGreaterThan(up.userData.shade.count);
    expect(forgetVoxels(c)).toHaveLength(4);
    expect(voxelModel(c)).not.toBe(up);
  });
});
