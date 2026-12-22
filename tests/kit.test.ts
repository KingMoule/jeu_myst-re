import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { behind, buildKit, edgeRun, hides, type Add, type Kit, type KitDef, type KitSpec, type KitType, type Storeys } from '../src/render/three/kit/kit';
import { homeLook, LOOKS } from '../src/render/three/kit/looks';
import { kitMaterial, movePort, portOpen } from '../src/render/three/kit/material';
import { CELL, SH, SHEET_USED, sheetPixels, SW } from '../src/render/three/kit/sheet';
import { KIT_DEFS } from '../src/render/three/kit/types';

const spec = (type: KitType, seed: number, opt?: KitSpec['opt'], more?: Partial<KitSpec>): KitSpec => ({ type, seed, look: LOOKS.wellside, opt, ...more });
const built = (Object.entries(KIT_DEFS) as [KitType, KitDef][]).filter(([, d]) => d.build);
const waiting = (Object.entries(KIT_DEFS) as [KitType, KitDef][]).filter(([, d]) => !d.build);
/** What a plan may add, at its heaviest. */
const FULL: Add[][] = [[], ['awning', 'counter', 'sign', 'stores'], ['glass', 'sign', 'planter', 'bench', 'ivy'], ['hoist', 'sign', 'stores'], ['lantern', 'hood', 'planter']];

describe('the town kit: every built type keeps its promises', () => {
  for (const [type, def] of built) {
    it(`${type}: vertices, hidden ground, sound numbers`, () => {
      let most = 0;
      for (const [w, h] of def.sizes) for (const s of Object.keys(def.hides).map(Number) as Storeys[]) for (let seed = 0; seed < 10; seed++) for (const service of [false, true]) {
        const k = buildKit(spec(type, seed, { storeys: s, add: seed < FULL.length ? FULL[seed] : undefined }, { service }), w, h);
        most = Math.max(most, k.vertices);
        expect(k.vertices).toBeLessThanOrEqual(def.max);
        expect(k.hides(), `${type} ${w}x${h} ${s} seed ${seed}`).toBeLessThanOrEqual(def.hides[s]!);
        for (const a of [k.pos, k.nor, k.col, k.uv, k.panes, k.halos]) expect(a.every(Number.isFinite)).toBe(true);
        expect([k.nor.length, k.col.length, (k.uv.length / 2) * 3]).toEqual([k.pos.length, k.pos.length, k.pos.length]);
      }
      expect(most).toBeGreaterThan(def.max * 0.55); // a ceiling far over the truth would hold nobody
    });
    it(`${type}: the same seed gives the same body, another seed another`, () => {
      const [w, h] = def.sizes[0], a = buildKit(spec(type, 7), w, h), b = buildKit(spec(type, 7), w, h);
      expect([b.pos, b.col, b.uv, b.panes]).toEqual([a.pos, a.col, a.uv, a.panes]);
      expect(new Set([1, 2, 3, 4, 5, 6].map((s) => { const k = buildKit(spec(type, s), w, h); return JSON.stringify([k.pos, k.col, k.uv]); })).size).toBeGreaterThan(3);
    });
  }
  for (const [type] of waiting) it.todo(`${type}: its ticket fills ${type}'s file`);

  it('draws a plain house for a type whose ticket is not done', () => {
    for (const [type] of waiting) expect(buildKit(spec(type, 3), 5, 4).pos).toEqual(buildKit(spec('house', 3), 5, 4).pos);
  });
});

describe('hidden ground', () => {
  // measured in the look study on the plan's own plots, in the 3D view
  it.each([
    ['cottage', 5, 4, 1, 1.19], ['row', 3, 5, 1, 1.51], ['row', 4, 5, 1.5, 2.11], ['row', 3, 5, 2, 2.66], ['house', 6, 5, 1, 1.4], ['house', 6, 5, 1.5, 2.02],
  ] as [KitType, number, number, Storeys, number][])('%s %dx%d, %d storeys: about %d tiles', (type, w, h, storeys, was) => {
    for (let seed = 0; seed < 8; seed++) expect(Math.abs(hides(spec(type, seed, { storeys }), w, h) - was)).toBeLessThan(0.25);
  });
  it('stays within what the plan counts on: 2 tiles at one storey, 3 above, 5 for a tower, 4 for an oak', () => {
    // the plan's tiles are whole: a tile is hidden once its middle is
    for (const [type, d] of Object.entries(KIT_DEFS)) for (const [s, v] of Object.entries(d.hides)) expect(Math.round(v!), type).toBeLessThanOrEqual(type === 'oak' ? 4 : Number(s) === 1 ? 2 : Number(s) === 3 ? 5 : 3);
  });
  it('makes one oak the biggest tree in town: half as big again as the biggest other', () => {
    const wide = (k: Kit) => { const xs = k.pos.filter((_, i) => i % 3 === 0); return Math.max(...xs) - Math.min(...xs); };
    const oaks = (great: boolean) => Array.from({ length: 8 }, (_, seed) => buildKit({ ...spec('oak', seed), opt: { great } }, 1, 1)), small = oaks(false), big = oaks(true);
    expect(Math.min(...big.map((k) => k.top()))).toBeGreaterThan(1.4 * Math.max(...small.map((k) => k.top())));
    expect(Math.min(...big.map(wide))).toBeGreaterThan(1.4 * Math.max(...small.map(wide)));
    expect(Math.max(...big.map((k) => k.vertices))).toBeLessThanOrEqual(600);
    expect(Math.max(...small.map((k) => k.vertices))).toBeLessThanOrEqual(400);
  });
  it('knows who stands behind a building', () => {
    expect(behind(2.1, 10, 20, 4, 5, 12, 19)).toBe(true);
    expect(behind(2.1, 10, 20, 4, 5, 12, 17.5)).toBe(false); // seen over the roof
    expect(behind(2.1, 10, 20, 4, 5, 12, 24.8)).toBe(true); // within its walls, hard by its front
    expect(behind(2.1, 10, 20, 4, 5, 12, 25.5)).toBe(false); // before its door
    expect(behind(2.1, 10, 20, 4, 5, 15, 19)).toBe(false); // beside it
  });
});

describe('what a building says', () => {
  it('gives counters, awnings and hanging signs to services only', () => {
    const add: Add[] = ['awning', 'counter', 'sign'], n = (a: Add[], service: boolean) => buildKit(spec('house', 4, { storeys: 1.5, add: a }, { service }), 6, 5).vertices;
    expect(n(add, false)).toBe(n([], false));
    expect(n(add, true)).toBeGreaterThan(n([], true));
  });
  it('keeps blue for the Vault and the limewashed roof for one house', () => {
    const hsl = (c: string) => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace), blue: string[] = [], pale: string[] = [];
    for (const [name, l] of Object.entries(LOOKS)) { const { h, s, l: v } = hsl(l.roofC); if (h > 0.52 && h < 0.7 && s > 0.12) blue.push(name); if (v > 0.75) pale.push(name); }
    expect(blue).toEqual(['vault']);
    expect(pale).toEqual(['limewash']);
  });
  it('gives a street one roof hue and its neighbours other walls', () => {
    const l = [0, 1, 2, 3].map((n) => homeLook('wellside', n)), hue = (c: string) => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }).h;
    for (const q of l) expect(hue(q.roofC)).toBeCloseTo(hue(LOOKS.wellside.roofC), 1);
    for (let i = 1; i < l.length; i++) expect(l[i].upC).not.toBe(l[i - 1].upC);
  });
});

describe('the town wall', () => {
  const line = [[0, 0], [10, 0], [18, 6], [18, 20]] as const, long = 10 + 10 + 14, k = edgeRun(line, 'wall', LOOKS.wall, 5);
  it('is low, uneven and cheap', () => {
    expect(k.top()).toBeLessThan(1.45);
    expect(k.vertices / long).toBeLessThan(20); // 270 tiles of it: under 5,400
    expect(k.pos.every(Number.isFinite)).toBe(true);
    const tops = new Set<number>();
    for (let i = 1; i < k.pos.length; i += 3) if (k.pos[i] > 1) tops.add(Math.round(k.pos[i] * 100));
    expect(tops.size).toBeGreaterThan(6);
  });
  it('stays on its line, corners closed', () => {
    for (let i = 0; i < k.pos.length; i += 3) {
      const x = k.pos[i], z = k.pos[i + 2];
      const d = Math.min(...line.slice(1).map(([bx, bz], j) => { const [ax, az] = line[j], vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))); return Math.hypot(x - ax - vx * t, z - az - vz * t); }));
      expect(d).toBeLessThan(0.62);
    }
  });
});

describe('the sheet and its material', () => {
  it('fits, painted without a canvas', () => {
    expect(SHEET_USED).toBeLessThanOrEqual(SH);
    const d = sheetPixels(), w = CELL.white, o = ((w.y + 1) * SW + w.x + 1) * 4;
    expect([...d.slice(o, o + 4)]).toEqual([255, 255, 255, 255]);
    const holes = (n: 'picket' | 'plaster') => { const c = CELL[n]; let q = 0; for (let y = c.y; y < c.y + c.h; y++) for (let x = 0; x < SW; x++) if (!d[(y * SW + x) * 4 + 3]) q++; return q; };
    expect(holes('plaster')).toBe(0);
    expect(holes('picket')).toBeGreaterThan(50);
  });
  it('keeps the porthole when the town merges its materials', () => {
    const m = kitMaterial(new THREE.Texture()), c = m.clone().clone();
    expect(c.customProgramCacheKey()).toBe('kit');
    const s = { uniforms: {} as Record<string, unknown>, fragmentShader: '#include <common>\nvoid main() {\n}' };
    c.onBeforeCompile(s as never, null as never);
    expect(Object.keys(s.uniforms)).toEqual(['uPortK', 'uPort']);
    expect(s.fragmentShader).toContain('discard');
    expect([c.vertexColors, c.alphaTest, c.map === m.map]).toEqual([true, 0.5, true]);
  });
  it('opens the porthole over a few frames and closes it', () => {
    movePort(true, 0.05, 1, 2, 0.5, 16, 100);
    expect(portOpen()).toBeCloseTo(1 / 3);
    for (let i = 0; i < 5; i++) movePort(true, 0.05, 1, 2, 0.5, 16, 100);
    expect(portOpen()).toBe(1);
    for (let i = 0; i < 5; i++) movePort(false, 0.05, 1, 2, 0.5, 16, 100);
    expect(portOpen()).toBe(0);
  });
});
