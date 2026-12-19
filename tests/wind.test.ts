import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { decodeSrgbMap, FEET, leafRate, leavesFor, PART_R, SEASON_AIR, SEASON_LEAVES, windAt, withSway, withTintGlow } from '../src/render/three/world3d';
import { SEASONS } from '../src/data/seasons';

describe('wind in the foliage', () => {
  it('blows between a calm base and full gusts, never still', () => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let t = 0; t < 600; t += 0.25) {
      const w = windAt(t);
      lo = Math.min(lo, w);
      hi = Math.max(hi, w);
    }
    expect(lo).toBeGreaterThanOrEqual(0.55);
    expect(hi).toBeLessThanOrEqual(1);
    expect(hi - lo).toBeGreaterThan(0.3); // gusts come and go
  });

  it('bends from the base up and keeps the tint glow it was given', () => {
    const glow = { uGlowK: { value: 0.3 } };
    const u = { uSway: { value: 0.03 }, uWind: { value: new THREE.Vector2(0, 1) } };
    const mat = withSway(withTintGlow(new THREE.MeshLambertMaterial({ vertexColors: true }), glow), u);
    expect(mat.customProgramCacheKey()).toBe('tint-glow|sway');
    const sh = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <common>\n#include <begin_vertex>\n#include <color_vertex>\n',
      fragmentShader: '#include <common>\n#include <opaque_fragment>\n',
    };
    mat.onBeforeCompile(sh as never, {} as never);
    expect(sh.uniforms.uSway).toBe(u.uSway);
    expect(sh.uniforms.uGlowK).toBe(glow.uGlowK);
    expect(sh.vertexShader).toContain('uSway * hy * hy');
    expect(sh.vertexShader).toContain('vTintGlow');
  });

  it('casts swaying shadows too (a depth material takes the same bend)', () => {
    const u = { uSway: { value: 0.1 }, uWind: { value: new THREE.Vector2(0, 1) } };
    const depth = withSway(new THREE.MeshDepthMaterial(), u);
    const sh = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>\n#include <begin_vertex>\n', fragmentShader: '' };
    depth.onBeforeCompile(sh as never, {} as never);
    expect(sh.vertexShader).toContain('transformed.xz += wd * along');
  });
});

describe('blades parting around feet', () => {
  it('tufts get the feet uniform; trees keep a strength-0 one', () => {
    const u = { uSway: { value: 0.2 }, uWind: { value: new THREE.Vector2(0, 1) } };
    const feet = { value: Array.from({ length: FEET }, (_, i) => new THREE.Vector4(3, 4, PART_R, i ? 0 : 1)) };
    const tuft = withSway(new THREE.MeshLambertMaterial(), { ...u, uPush: feet });
    const tree = withSway(new THREE.MeshLambertMaterial(), u);
    const sh = () => ({ uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <begin_vertex>\n', fragmentShader: '' });
    const a = sh();
    const b = sh();
    tuft.onBeforeCompile(a as never, {} as never);
    tree.onBeforeCompile(b as never, {} as never);
    expect(a.uniforms.uPush).toBe(feet);
    expect((b.uniforms.uPush.value as THREE.Vector4[]).every((v) => v.w === 0)).toBe(true);
    expect(a.vertexShader).toContain(`uniform vec4 uPush[${FEET}]`);
    expect(a.vertexShader).toContain(`for (int i = 0; i < ${FEET}; i++)`);
    expect(a.vertexShader).toContain('transformed.y *= 1.0 - 0.35 * squash');
    // GLSL keywords must not be used as names (`flat` is an interpolation qualifier)
    expect(a.vertexShader).not.toMatch(/\b(float|vec2) (flat|smooth|out|in|centroid|sample|patch)\b/);
    // one shader program for both (the uniform differs, the source does not)
    expect(tuft.customProgramCacheKey()).toBe(tree.customProgramCacheKey());
    expect(a.vertexShader).toBe(b.vertexShader);
  });
});

describe('leaves in the gusts', () => {
  it('fall only in strong gusts, and not at the lowest quality', () => {
    expect(leafRate(0.6, 2)).toBe(0);
    expect(leafRate(0.78, 2)).toBe(0);
    expect(leafRate(1, 2)).toBeGreaterThan(4);
    expect(leafRate(1, 2)).toBeLessThan(6);
    expect(leafRate(1, 1)).toBeCloseTo(leafRate(1, 2) / 2);
    expect(leafRate(1, 0)).toBe(0);
  });
  it('a calm spell sheds nothing over a long stretch of the clock', () => {
    // the wind spends most of its time below the leaf threshold: leaves are an occasional sight, not a snowfall
    let gusty = 0;
    for (let t = 0; t < 1200; t += 0.5) if (leafRate(windAt(t), 2) > 0) gusty++;
    expect(gusty / 2400).toBeLessThan(0.4);
    expect(gusty).toBeGreaterThan(0);
  });
});

describe('leaves by the season', () => {
  it('each season has its own leaves; the Cinderwane sheds the most, the Stillwhite the fewest', () => {
    expect(SEASON_LEAVES.length).toBe(SEASONS.length);
    const rates = SEASONS.map((_, i) => leavesFor(i).rate);
    expect(Math.max(...rates)).toBe(leavesFor(SEASONS.findIndex((s) => s.id === 'cinderwane')).rate);
    expect(Math.min(...rates)).toBe(leavesFor(SEASONS.findIndex((s) => s.id === 'stillwhite')).rate);
    for (const k of SEASON_LEAVES) for (const c of k.colors) for (const v of c) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1);
    expect(leavesFor(SEASONS.length + 1)).toBe(leavesFor(1));
    expect(leavesFor(null).rate).toBe(1);
  });
});

describe('the season in the air', () => {
  it("the Sapwake and the Cinderwane have air particles; the Greyrun's drizzle and the Stillwhite's snow are sheets (sky.ts)", () => {
    expect(SEASON_AIR.length).toBe(SEASONS.length);
    const sheets = ['greyrun', 'stillwhite'];
    SEASON_AIR.forEach((r, i) => (sheets.includes(SEASONS[i].id) ? expect(r).toBe(0) : expect(r).toBeGreaterThan(0)));
  });
});

describe('ground decal colours', () => {
  it('the decal shader decodes its sRGB map itself (the texture stays untagged: a fast upload)', () => {
    const sh = { fragmentShader: 'void main() {\n#include <map_fragment>\n}' };
    decodeSrgbMap(sh);
    expect(sh.fragmentShader).toContain('sRGBTransferEOTF( texture2D( map, vMapUv ) )');
    expect(sh.fragmentShader).not.toContain('#include <map_fragment>');
  });
});
