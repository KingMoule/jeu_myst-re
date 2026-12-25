import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MOON_RIM, withSway, withTintGlow } from '../src/render/three/world3d';

const shader = () => ({
  uniforms: {} as Record<string, { value: unknown }>,
  vertexShader: '#include <common>\n#include <color_vertex>\n#include <begin_vertex>\n',
  fragmentShader: '#include <common>\n#include <opaque_fragment>\n',
});
const lambert = () => new THREE.MeshLambertMaterial({ vertexColors: true });
const compile = (mat: THREE.Material, sh = shader()) => (mat.onBeforeCompile(sh as never, {} as never), sh);
const RIM = 'vMoon = uMoon * (0.35 + 0.65 * tintBase) * (uRim.y * max(normal.y, 0.0) + max(-normal.x * uRim.x, 0.0));';

describe('the moon on what stands', () => {
  it('lights the tops and the left sides: declared, worked out at the end of the colour block, added to the light', () => {
    const uMoon = { value: new THREE.Vector3(0.2, 0.3, 0.4) };
    const sh = compile(withTintGlow(lambert(), { uGlowK: { value: 0.3 }, uMoon }));
    expect(sh.uniforms.uMoon).toBe(uMoon);
    expect(sh.vertexShader).toContain('uniform vec3 uMoon;');
    expect(sh.vertexShader).toContain('uniform vec2 uRim;');
    expect((sh.uniforms.uRim.value as THREE.Vector2).toArray()).toEqual([1, 0.55]); // from the left, about half on tops, unless told otherwise
    expect(sh.vertexShader).toContain('varying vec3 vMoon;');
    // after the tint's glow (it needs tintBase), before what follows the colour block
    const at = sh.vertexShader.indexOf(RIM);
    expect(at).toBeGreaterThan(sh.vertexShader.indexOf('vTintGlow = tintBase'));
    expect(at).toBeLessThan(sh.vertexShader.indexOf('#include <begin_vertex>'));
    expect(sh.fragmentShader).toContain('varying vec3 vMoon;');
    expect(sh.fragmentShader).toContain('outgoingLight += vTintGlow * uGlowK + vMoon;\n#include <opaque_fragment>');
  });

  it('finds its places in the shader three.js draws with', () => {
    const lib = THREE.ShaderLib.lambert;
    const sh = compile(withTintGlow(lambert(), { uGlowK: { value: 0.3 } }), { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader });
    expect(sh.vertexShader).toContain(RIM);
    expect(sh.fragmentShader).toContain('+ vMoon;');
  });

  it('leaves what was given no moon dark, in the same program', () => {
    const glow = { uGlowK: { value: 0.3 } };
    const lit = withTintGlow(lambert(), { ...glow, uMoon: { value: new THREE.Vector3(1, 1, 1) } });
    const plain = withTintGlow(lambert(), glow);
    const a = compile(lit);
    const b = compile(plain);
    expect((b.uniforms.uMoon.value as THREE.Vector3).toArray()).toEqual([0, 0, 0]);
    expect(b.vertexShader).toBe(a.vertexShader);
    expect(b.fragmentShader).toBe(a.fragmentShader);
    expect(plain.customProgramCacheKey()).toBe('tint-glow');
    expect(lit.customProgramCacheKey()).toBe('tint-glow');
    // what sways is built so, with no moon
    const tree = withSway(withTintGlow(lambert(), glow), { uSway: { value: 0.03 }, uWind: { value: new THREE.Vector2(0, 1) } });
    expect((compile(tree).uniforms.uMoon.value as THREE.Vector3).lengthSq()).toBe(0);
  });

  it('gives a low sun the square of a model\'s share, and the moon the share itself', () => {
    const uShy = { value: 1 };
    const sh = compile(withTintGlow(lambert(), { uGlowK: { value: 0.3 }, uShy }));
    expect(sh.uniforms.uShy).toBe(uShy);
    expect(sh.vertexShader).toContain('uniform float uShy;');
    // the normal's length is the share (voxel.ts edgeLength): once in RIM, once more here
    expect(sh.vertexShader.indexOf('vMoon *= mix(1.0, length(normal), uShy);')).toBeGreaterThan(sh.vertexShader.indexOf(RIM));
    expect(compile(withTintGlow(lambert(), { uGlowK: { value: 0.3 } })).uniforms.uShy.value).toBe(0);
  });

  it('is as strong as the look bench chose', () => {
    expect(MOON_RIM).toBe(0.36);
  });
});
