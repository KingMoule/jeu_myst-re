// The pictures of people (render/figures.ts): kept while they are drawn, let go of when there are many, and whatever comes
// and goes, everybody is drawn in their own clothes.
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { RNG } from '../src/core/rng';
import { crownOf, figureFrame, figurePic, figureRows, LEATHER, LYING, NONE, PER_FRAME, PICS_KEPT, picsKept, REST, SITTING, sweepFigures, type Figure, type Pic } from '../src/render/figures';
import { headroom, spritePixels } from '../src/render/sprites';
import { MixedBatch } from '../src/render/three/mixed';
import { forgetVoxels, voxelModel, type VoxelModel } from '../src/render/three/voxel';

beforeAll(() => {
  const ctx = { createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), putImageData: () => undefined };
  (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});

const plain: Figure = { tunic: '#8b2e2e', hair: '#2b1d0e', skin: '#f1c6a5', style: 0, head: NONE, chest: NONE, legs: NONE, hands: NONE, feet: NONE, crest: NONE, cloak: NONE };
const TUNICS = ['#8b2e2e', '#2e5a8b', '#2e8b57', '#8b7a2e', '#5a2e8b', '#444444', '#b0b0b0'];
const PIECES = [NONE, 0, 1, 2, 3, 4, LEATHER, LEATHER + 2, LEATHER + 4];
const someone = (r: RNG): Figure => {
  const p = () => r.pick(PIECES);
  return { ...plain, tunic: r.pick(TUNICS), style: r.int(0, 31), head: p(), chest: p(), legs: p(), hands: p(), feet: p(), crest: r.pick([NONE, 2, 3, 5]), cloak: r.pick([NONE, 3, 4]) };
};
const pixels = (p: Pic) => Buffer.from(spritePixels(p.spr!)!.data).toString('base64');

describe('pictures of people', () => {
  it('a thousand met: few are kept, none in view is let go of, and each is drawn in their own clothes', () => {
    const r = new RNG(11);
    const folk = Array.from({ length: 1000 }, () => ({ f: someone(r), pics: [] as (Pic | null)[], own: [] as string[] }));
    const batch = new MixedBatch(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const mats = new Float32Array(16);
    const cols = new Float32Array(3).fill(1);
    let most = 0;
    let gone = 0;
    let again = 0;
    // a crowd of 40 about the player, another every 5 seconds, each group met twice; ten frames a second
    for (let step = 0; step < 50; step++) {
      const group = folk.slice((step % 25) * 40, (step % 25) * 40 + 40);
      for (let k = 0; k < 50; k++) {
        figureFrame(step * 5 + k / 10);
        const drawn: [Pic, VoxelModel][] = [];
        group.forEach((a, n) => {
          const i = (Math.floor(k / 3) + n) % 6;
          let p = a.pics[i];
          if (!p?.spr) {
            if (p) again++;
            p = figurePic(a.f, i >> 1, (i & 1) === 1);
            if (!p) return;
            a.pics[i] = p;
          }
          p.used = step * 5 + k / 10;
          const geo = voxelModel(p.spr!);
          batch.add(geo, mats, cols, 0);
          drawn.push([p, geo]);
          // the same clothes as the first time
          if (k % 7 === 0) expect(pixels(p) === (a.own[i] ??= pixels(p))).toBe(true);
        });
        batch.end();
        if (k % 10 === 9)
          drawn.forEach(([, geo], slot) => {
            const at = batch.mesh.getGeometryRangeAt(batch.mesh.getGeometryIdAt(slot))!;
            const own = geo.getAttribute('color').array;
            const there = batch.mesh.geometry.getAttribute('color').array.slice(at.vertexStart * 3, at.vertexStart * 3 + own.length);
            expect(at.vertexCount * 3 === own.length && Buffer.from(there.buffer).equals(Buffer.from(own.buffer, own.byteOffset, own.byteLength))).toBe(true);
          });
        for (const spr of sweepFigures()) {
          gone++;
          expect(drawn.some(([p]) => p.spr === spr)).toBe(false);
          for (const g of forgetVoxels(spr)) batch.forget(g);
        }
        expect(drawn.every(([p]) => p.spr)).toBe(true);
        most = Math.max(most, picsKept());
      }
    }
    console.info(`1000 people: at most ${most} pictures kept, ${gone} let go of, ${again} made again; ${batch.models} models in the batch`);
    expect(gone).toBeGreaterThan(4000);
    expect(again).toBeGreaterThan(500);
    // (the crowd in view when a sweep comes, and what one second adds)
    expect(most).toBeLessThan(PICS_KEPT + 260);
    // two dressed otherwise are never the same picture
    const looks = new Map<string, string>();
    for (const a of folk) if (a.own[0]) expect(looks.get(a.own[0]) ?? figureRows(a.f, 0).join()).toBe((looks.set(a.own[0], figureRows(a.f, 0).join()), figureRows(a.f, 0).join()));
  });

  it('makes a few a frame and leaves the rest to the next, but the one it must', () => {
    figureFrame(1000);
    const made = Array.from({ length: PER_FRAME + 5 }, (_, i) => figurePic({ ...plain, tunic: `#0000${(16 + i).toString(16)}` }, 0, false));
    expect(made.filter(Boolean)).toHaveLength(PER_FRAME);
    expect(figurePic({ ...plain, tunic: '#010101' }, 0, false, true)).not.toBeNull();
    // one already there costs nothing
    expect(figurePic({ ...plain, tunic: '#000010' }, 0, false)).toBe(made[0]);
    figureFrame(1000.1);
    expect(figurePic({ ...plain, tunic: `#0000${(16 + PER_FRAME).toString(16)}` }, 0, false)).not.toBeNull();
    expect(REST).toBeGreaterThan(2);
  });

  it('by the fire only the helm comes off', () => {
    const f: Figure = { ...plain, head: 4, crest: 3, chest: 3, legs: 3, hands: 3, feet: 3, cloak: 4 };
    const sit = figureRows(f, SITTING);
    for (const row of sit) expect(row).toHaveLength(16);
    const has = (rows: string[], s: string) => [...s].every((ch) => rows.join('').includes(ch));
    expect(has(sit, 'PQRzZKGh')).toBe(true);
    expect(sit.join('')).not.toMatch(/[MWmxv]/);
    expect(figureRows({ ...f, head: NONE, crest: NONE }, SITTING)).toEqual(sit);
    // as they sat before, with nothing on; every tier its own
    expect(figureRows(plain, SITTING).join('')).not.toMatch(/[PQRzKG]/);
    expect(new Set(PIECES.map((chest) => figureRows({ ...plain, chest }, SITTING).join('\n'))).size).toBe(7);
    expect(figureRows(f, LYING)).toHaveLength(6);
  });

  it('a name makes way for what is on the head', () => {
    const px = (o: Partial<Figure>) => crownOf({ ...plain, ...o }) * 16;
    expect([px({}), px({ head: 0 }), px({ head: 1 }), px({ head: 2 }), px({ head: 4 }), px({ head: LEATHER }), px({ head: 2, crest: 3 })]).toEqual([0, 0, 1, 1, 2, 1, 2]);
    expect([headroom('raider') * 16, headroom('wolf'), headroom('mole')]).toEqual([2, 0, 0]);
  });
});
