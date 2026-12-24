import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { delveEntrance } from '../src/game/dungeon';
import { WORLD_SEED } from '../src/game/save';
import { MAP_H, MAP_W, T, TOWN_R, TOWN_X, TOWN_Y, World } from '../src/game/world';
import {
  GrassTufts, groundOn, TUFT_ART, TUFT_BOG, TUFT_CELL, TUFT_COLD, TUFT_DARK, TUFT_DRY, TUFT_GRASS, TUFT_HEATH, TUFT_MARSH, TUFT_STRAW, TUFT_TALL, TUFT_TIPS,
  tuftClump, tuftCount, tuftDensity, tuftGeometry, tuftZoomK, tuftKind, tuftMask, tuftPlace, type TuftPlace,
} from '../src/render/three/grass';
import { LOOK_NAMES, type LookName } from '../src/render/realmlooks';
import { PX } from '../src/render/three/voxel';
import { withSway, withTintGlow } from '../src/render/three/world3d';

const place = (): TuftPlace => ({ x: 0, y: 0, scale: 1, tall: 1, yaw: 0, shade: 1, dry: false });
const world = new World(WORLD_SEED);

describe('grass tufts: where they grow', () => {
  it('none at the lowest quality, fewer at 1, never more than one per tile', () => {
    expect(tuftDensity(0)).toBe(0);
    expect(tuftDensity(1)).toBeGreaterThan(0);
    expect(tuftDensity(1)).toBeLessThan(tuftDensity(2));
    expect(tuftDensity(2)).toBeLessThanOrEqual(tuftDensity(3));
    expect(tuftDensity(3)).toBeLessThanOrEqual(1);
  });

  it('a tile keeps its tufts: deterministic, and the same tiles keep theirs as the density rises', () => {
    let lo = 0;
    let hi = 0;
    for (let y = 0; y < 100; y++)
      for (let x = 0; x < 100; x++) {
        const a = tuftCount(x, y, tuftDensity(1));
        const b = tuftCount(x, y, tuftDensity(3));
        expect(tuftCount(x, y, tuftDensity(1))).toBe(a);
        expect(b).toBeGreaterThanOrEqual(a);
        expect(tuftCount(x, y, 0)).toBe(0);
        lo += a;
        hi += b;
      }
    // about the density, on average
    expect(lo / 10000).toBeCloseTo(tuftDensity(1), 1);
    expect(hi / 10000).toBeCloseTo(tuftDensity(3), 1);
  });

  it('stands inside its tile, off the edges, with a look that never glows; half of them mirrored', () => {
    let mirrored = 0;
    let dry = 0;
    for (let i = 0; i < 400; i++) {
      const x = 40 + (i % 20);
      const y = 60 + Math.floor(i / 20);
      const p = tuftPlace(x, y, 0, place());
      expect(tuftPlace(x, y, 0, place())).toEqual(p);
      expect(p.x).toBeGreaterThanOrEqual(x + 0.1);
      expect(p.x).toBeLessThanOrEqual(x + 0.9);
      expect(p.y).toBeGreaterThanOrEqual(y + 0.1);
      expect(p.y).toBeLessThanOrEqual(y + 0.9);
      expect(p.shade).toBeLessThanOrEqual(1);
      expect(p.scale * p.tall).toBeLessThan(1.25);
      if (Math.abs(Math.cos(p.yaw)) < 0.5) throw new Error('turned side-on'); // never seen edge-on
      if (Math.cos(p.yaw) < 0) mirrored++;
      if (p.dry) dry++;
    }
    expect(mirrored).toBeGreaterThan(150);
    expect(mirrored).toBeLessThan(250);
    expect(dry).toBeGreaterThan(0);
    expect(dry).toBeLessThan(50);
  });

  it('grows on grass and marsh only, never on paths, water, sand, rock or the town paving', () => {
    const m = tuftMask(world);
    expect(tuftMask(world)).toBe(m); // built once per world
    const seen = new Set<number>();
    for (let i = 0; i < MAP_W * MAP_H; i++) {
      if (!m[i]) continue;
      const t = world.tiles[i];
      seen.add(t);
      expect([T.GRASS, T.DARKGRASS, T.SWAMP]).toContain(t);
      expect(world.solid[i]).toBe(0);
      expect(world.inTown(i % MAP_W, Math.floor(i / MAP_W))).toBe(false);
    }
    expect([...seen].sort()).toEqual([T.GRASS, T.DARKGRASS, T.SWAMP].sort());
    expect(tuftKind(T.ROAD)).toBe(0);
    expect(tuftKind(T.SAND)).toBe(0);
    expect(tuftKind(T.WATER)).toBe(0);
    expect(tuftKind(T.FLOOR)).toBe(0);
    expect(tuftKind(T.ASH)).toBe(0);
  });

  it('leaves room for what stands or lies on the ground', () => {
    const m = tuftMask(world);
    const at = (x: number, y: number) => m[y * MAP_W + x];
    for (const d of world.decor) expect(at(d.x, d.y)).toBe(0);
    for (const i of world.nodeAt.keys()) expect(m[i]).toBe(0);
    for (const i of world.warrenAt.keys()) expect(m[i]).toBe(0);
    for (const st of world.stations)
      for (let y = st.by - 1; y <= st.by + st.h; y++) for (let x = st.bx - 1; x <= st.bx + st.w; x++) expect(at(x, y)).toBe(0);
    for (const c of world.camps) expect(at(c.x + 1, c.y + 1)).toBe(0);
    const [ex, ey] = delveEntrance(world);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) expect(at(ex + dx, ey + dy)).toBe(0);
    for (let y = TOWN_Y - TOWN_R; y <= TOWN_Y + TOWN_R; y++) for (let x = TOWN_X - TOWN_R; x <= TOWN_X + TOWN_R; x++) expect(at(x, y)).toBe(0);
  });

  it('turns dry (straw) by the sand, and only there', () => {
    const m = tuftMask(world);
    let dry = 0;
    for (let y = 1; y < MAP_H - 1; y++)
      for (let x = 1; x < MAP_W - 1; x++) {
        if (m[y * MAP_W + x] !== TUFT_DRY) continue;
        dry++;
        let sand = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sand ||= world.tile(x + dx, y + dy) === T.SAND;
        expect(sand).toBe(true);
      }
    expect(dry).toBeGreaterThan(10);
  });

  it('stands on the terrain: flat ground at 0, sloping down toward the water on a shore', () => {
    const flat = () => T.GRASS;
    expect(groundOn(flat, 10.3, 10.7)).toBe(0);
    // water east of x = 11: the tile's east edge sinks, its west edge stays up
    const shore = (x: number) => (x >= 11 ? T.WATER : T.GRASS);
    const west = groundOn(shore, 10.1, 10.5);
    const east = groundOn(shore, 10.9, 10.5);
    expect(west).toBeLessThanOrEqual(0);
    expect(east).toBeLessThan(west);
    expect(groundOn(shore, 11, 10.5)).toBeCloseTo(-0.12); // the corner's mean of 2 grass and 2 water
  });
});

describe('grass of each land', () => {
  const own: Partial<Record<LookName, number>> = {
    heath: TUFT_HEATH, moor: TUFT_HEATH, marsh: TUFT_BOG, bog: TUFT_BOG, reeds: TUFT_BOG,
    tundra: TUFT_COLD, snow: TUFT_COLD, frost: TUFT_COLD, steppe: TUFT_STRAW, dunes: TUFT_STRAW, saltflat: TUFT_STRAW,
  };

  it('gives each look its kind, on grass and dark grass only', () => {
    for (const look of LOOK_NAMES) {
      expect(tuftKind(T.GRASS, look), look).toBe(own[look] ?? TUFT_GRASS);
      expect(tuftKind(T.DARKGRASS, look), look).toBe(own[look] ?? TUFT_DARK);
      expect(tuftKind(T.SWAMP, look), look).toBe(TUFT_MARSH);
      expect(tuftKind(T.ROAD, look), look).toBe(0);
    }
  });

  it('gathers them in clumps and clearings, about as many in all', () => {
    for (const q of [1, 2, 3]) {
      let before = 0, after = 0, clear = 0;
      for (let y = 0; y < 80; y++)
        for (let x = 0; x < 80; x++) {
          const n = tuftClump(x, y, tuftDensity(q));
          expect(tuftClump(x, y, tuftDensity(q))).toBe(n);
          before += tuftCount(x, y, tuftDensity(q));
          after += n;
          if (!n) clear++;
        }
      expect(Math.abs(after / before - 1), `quality ${q}`).toBeLessThan(0.08);
      expect(clear).toBeGreaterThan(80 * 80 * 0.3);
    }
  });
});

describe('grass tufts: the model and the draw', () => {
  it('a low model of a few thin blades, cheap enough to draw by the hundred', () => {
    const g = tuftGeometry();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < p.count; i++) {
      lo = Math.min(lo, p.getY(i));
      hi = Math.max(hi, p.getY(i));
      expect(n.getY(i)).toBeGreaterThan(-0.5); // no bottoms: never seen
    }
    expect(lo).toBeCloseTo(0);
    expect(hi).toBeCloseTo(TUFT_ART.length * PX);
    expect(p.count / 3).toBeLessThan(130);
  });

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

  it('one instanced mesh out of the shadow pass, tufts only on growing tiles, tinted without glow', () => {
    const g = new GrassTufts(mat);
    g.update(world, 120, 110, 150, 130, tuftDensity(3));
    const m = g.mesh;
    expect(m.visible).toBe(true);
    expect(m.castShadow).toBe(false);
    expect(m.receiveShadow).toBe(true);
    expect(m.count).toBeGreaterThan(50);
    const mask = tuftMask(world);
    const e = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, e);
      const x = e.elements[12];
      const y = e.elements[14];
      expect(mask[Math.floor(y) * MAP_W + Math.floor(x)]).toBeGreaterThan(0);
      m.getColorAt(i, c);
      expect(Math.max(c.r, c.g, c.b)).toBeLessThanOrEqual(1);
      expect(c.g).toBeGreaterThan(c.b); // green or straw, never grey
    }
    expect(TUFT_TIPS.length).toBe(9);
    expect(TUFT_TALL.length).toBe(TUFT_TIPS.length);
  });

  it('placed again only when the view leaves its window; the same tufts either way (no swimming)', () => {
    const g = new GrassTufts(mat);
    g.update(world, 120, 110, 150, 130, 0.55);
    expect(g.builds).toBe(1);
    const spots = (m: THREE.InstancedMesh) => {
      const out = new Set<string>();
      const e = new THREE.Matrix4();
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, e);
        out.add(`${e.elements[12].toFixed(4)},${e.elements[14].toFixed(4)}`);
      }
      return out;
    };
    const before = spots(g.mesh);
    // nudged within the cell margin: nothing to do
    g.update(world, 121, 111, 151, 131, 0.55);
    g.update(world, 119, 109, 149, 129, 0.55);
    expect(g.builds).toBe(1);
    // a few cells on: placed again, and the tufts both windows cover are the very same
    g.update(world, 120 + 3 * TUFT_CELL, 110, 150 + 3 * TUFT_CELL, 130, 0.55);
    expect(g.builds).toBe(2);
    const after = spots(g.mesh);
    let shared = 0;
    for (const s of after) {
      const [x, y] = s.split(',').map(Number);
      if (x >= 132 && x < 150 && y >= 110 && y < 130) {
        expect(before.has(s)).toBe(true);
        shared++;
      }
    }
    expect(shared).toBeGreaterThan(20);
    // the quality changes: placed again; below ground or at the lowest quality: hidden, no work
    g.update(world, 132, 110, 162, 130, 0.25);
    expect(g.builds).toBe(3);
    g.update(world, 132, 110, 162, 130, 0);
    expect(g.mesh.visible).toBe(false);
    g.update(null, 132, 110, 162, 130, 0.55);
    expect(g.mesh.visible).toBe(false);
    expect(g.builds).toBe(3);
  });

  it('grows its mesh for a wide view, in place in the scene', () => {
    const scene = new THREE.Scene();
    const g = new GrassTufts(mat, 16);
    scene.add(g.mesh);
    g.update(world, 100, 60, 160, 100, 0.55);
    expect(g.mesh.count).toBeGreaterThan(16);
    expect(g.mesh.parent).toBe(scene);
    expect(scene.children.length).toBe(1);
  });
});

describe('grass tufts lean with the gusts', () => {
  it('a steady lean on top of the wave, in one program with the trees (which lean not at all)', () => {
    const shader = () => ({
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <common>\n#include <begin_vertex>\n#include <color_vertex>\n',
      fragmentShader: '#include <common>\n#include <opaque_fragment>\n',
    });
    const wind = { value: new THREE.Vector2(0, 1) };
    const glow = { uGlowK: { value: 0.3 } };
    const tree = withSway(withTintGlow(new THREE.MeshLambertMaterial({ vertexColors: true }), glow), { uSway: { value: 0.03 }, uWind: wind });
    const tuft = withSway(withTintGlow(new THREE.MeshLambertMaterial({ vertexColors: true }), glow), { uSway: { value: 0.8 }, uWind: wind, uLean: { value: 1 } });
    const a = shader();
    const b = shader();
    tree.onBeforeCompile(a as never, {} as never);
    tuft.onBeforeCompile(b as never, {} as never);
    expect(a.vertexShader).toBe(b.vertexShader); // one shader program for all the swaying things
    expect(tree.customProgramCacheKey()).toBe(tuft.customProgramCacheKey());
    expect(a.uniforms.uLean.value).toBe(0);
    expect(b.uniforms.uLean.value).toBe(1);
    expect(b.vertexShader).toContain('uLean + sin(ph)');
    // the wind keeps the world's direction through a turned (mirrored) instance
    expect(b.vertexShader).toContain('instanceMatrix[0][0], instanceMatrix[2][0]');
  });
});

describe('tufts when zoomed out', () => {
  it('keeps them all at usual zooms and thins them in steps on wide views', () => {
    expect(tuftZoomK(900)).toBe(1);
    expect(tuftZoomK(1400)).toBe(1);
    expect(tuftZoomK(2000)).toBeLessThan(1);
    expect(tuftZoomK(4600)).toBeLessThan(tuftZoomK(3000));
    let last = 1;
    for (let a = 500; a < 9000; a += 50) {
      const k = tuftZoomK(a);
      expect(k).toBeLessThanOrEqual(last);
      expect(k).toBeGreaterThan(0);
      last = k;
    }
  });

  it('keeps its share of tufts while the view wavers round a zoom step', () => {
    // the tile count of a view moves by a few per cent as the camera pans: the share must not follow it
    for (const step of [1500, 2600, 4000]) {
      let k = tuftZoomK(step);
      const first = k;
      for (let i = 0; i < 50; i++) expect((k = tuftZoomK(step * (1 + 0.05 * Math.sin(i)), k))).toBe(first);
      expect(tuftZoomK(step * 1.2, k)).toBeLessThan(first); // a real zoom still changes it
      expect(tuftZoomK(step * 0.8, tuftZoomK(step * 1.2))).toBe(first);
    }
  });

  it('tells when it was placed over ground still on its way', () => {
    let ready = false;
    const g = { tuftGround: true as const, mapW: 100, mapH: 100, rev: 0, holes: false, tile: () => T.GRASS, kind: () => (ready ? 1 : ((g.holes = true), 0)) };
    const t = new GrassTufts(new THREE.MeshBasicMaterial());
    t.update(g, 20, 20, 40, 40, 0.5);
    expect(g.holes).toBe(true);
    expect(t.mesh.count).toBe(0);
    ready = true;
    g.rev++;
    t.update(g, 20, 20, 40, 40, 0.5);
    expect(g.holes).toBe(false);
    expect(t.mesh.count).toBeGreaterThan(0);
    const n = t.builds;
    for (let i = 0; i < 5; i++) t.update(g, 20, 20, 40, 40, 0.5);
    expect(t.builds).toBe(n);
  });
});
