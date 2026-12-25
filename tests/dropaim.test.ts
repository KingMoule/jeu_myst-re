// A drop is clicked where its picture is drawn (render/dropaim.ts): in a tight heap the ground under the pointer lies nearer
// a neighbour's spot than the drop's own, one time in five.
import { beforeEach, describe, expect, it } from 'vitest';
import '../scripts/lib/nocanvas';
import * as THREE from 'three';
import { RNG } from '../src/core/rng';
import { BASES, MATERIALS } from '../src/data/items';
import { Game, type GroundLoot } from '../src/game/game';
import { makeItem } from '../src/game/loot';
import { newGame } from '../src/game/save';
import type { World } from '../src/game/world';
import { DROP_FORE, dropPicture, dropUnder } from '../src/render/dropaim';
import { newHoverHit, pickHover } from '../src/render/hover';
import { Renderer } from '../src/render/renderer';
import { spritePixels } from '../src/render/sprites';
import { PITCH, VS } from '../src/render/three/consts';
import { voxelModel } from '../src/render/three/voxel';

const SEED = 4242, W = 1280, H = 720, C = { x: 60.5, y: 60.5 };
type View = { to: (x: number, y: number, h?: number) => [number, number]; ground: (sx: number, sy: number) => [number, number]; three: boolean; cam?: THREE.PerspectiveCamera };
const flat = (z: number): View => ({ three: false, to: (x, y, h = 0) => [(x - C.x) * 16 * z + W / 2, (y - h - C.y) * 16 * z + H / 2], ground: (sx, sy) => [(sx - W / 2) / (16 * z) + C.x, (sy - H / 2) / (16 * z) + C.y] });
/** A camera tilted as the 3D view's. */
function tilted(z: number): View {
  const fov = 30, d = H / (16 * z) / (2 * Math.tan((fov * Math.PI) / 360)), cam = new THREE.PerspectiveCamera(fov, W / H, 0.1, 500);
  cam.position.set(C.x, d * Math.sin(PITCH), C.y + d * Math.cos(PITCH));
  cam.lookAt(C.x, 0, C.y);
  cam.updateMatrixWorld();
  return {
    cam,
    three: true,
    to: (x, y, h = 0) => ((v) => [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H] as [number, number])(new THREE.Vector3(x, h * VS, y).project(cam)),
    ground: (sx, sy) => {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((sx / W) * 2 - 1, 1 - (sy / H) * 2), cam);
      const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())!;
      return [p.x, p.z];
    },
  };
}
const VIEWS: [string, View][] = [1.25, 2.5, 4].flatMap((z): [string, View][] => [[`2D x${z}`, flat(z)], [`3D x${z}`, tilted(z)]]);

let g: Game;
beforeEach(() => {
  g = new Game(newGame('Wick', SEED), SEED);
  g.monsters.length = g.loot.length = 0;
  for (const a of g.s.agents) a.online = false;
  (g.world as World).nodeAt.clear();
});
/** Eight drops, goods and gear, within half a tile of each other. */
function heap(r: RNG) {
  g.loot.length = 0;
  for (let i = 0; i < 8; i++) {
    const entry = i % 2 ? { kind: 'mat' as const, id: r.pick(MATERIALS).id, qty: 1 } : { kind: 'item' as const, item: makeItem(new RNG(4), r.pick(BASES).id, 1, 1, 0) };
    g.dropLoot(C.x + r.range(-0.5, 0.5), C.y + r.range(-0.5, 0.5), entry, 0);
  }
}
/** Renderer.aim as it is, over a view of our own. */
function click(v: View, sx: number, sy: number) {
  const me = Object.create(Renderer.prototype);
  Object.defineProperties(me, { three: { value: v.three ? {} : null } });
  Object.assign(me, { g, nameN: 0, nameRows: [], dropLoot: [], namedUnder: null, drawnMons: new Map(), aimed: newHoverHit(), worldToScreen: v.to, groundPoint: v.ground, waysiderAt: () => null });
  const [x, y] = me.aim(sx, sy) as [number, number];
  const hover = pickHover(g, x, y, newHoverHit(), v.three, me.namedUnder).obj;
  g.action = null;
  g.clickWorld(x, y, me.namedUnder);
  return { hover, hit: (g.action as { loot?: GroundLoot } | null)?.loot ?? null };
}
/** What is seen at a screen point: in 3D the nearest of the models World3D stands there, in 2D the picture painted last. */
function sight(v: View): (sx: number, sy: number) => GroundLoot | null {
  if (!v.three)
    return (sx, sy) => {
      const [x, y] = v.ground(sx, sy);
      for (const l of [...g.loot].reverse()) {
        const { spr, k } = dropPicture(l)!, { data, width: w, height: h } = spritePixels(spr)!;
        const px = Math.floor(((x - l.x) * 16) / k + w / 2), py = Math.floor(((y - l.y) * 16) / k + h / 2);
        if (px >= 0 && py >= 0 && px < w && py < h && data[(py * w + px) * 4 + 3] >= 250) return l;
      }
      return null;
    };
  const ray = new THREE.Raycaster(), mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const all = g.loot.map((l) => {
    const { spr, k } = dropPicture(l)!, m = new THREE.Mesh(voxelModel(spr), mat);
    m.position.set(l.x, 0, l.y + DROP_FORE);
    m.scale.set(k, k * VS, k);
    m.updateMatrixWorld();
    return Object.assign(m, { userData: { l } });
  });
  return (sx, sy) => {
    ray.setFromCamera(new THREE.Vector2((sx / W) * 2 - 1, 1 - (sy / H) * 2), v.cam!);
    return (ray.intersectObjects(all, false)[0]?.object.userData.l as GroundLoot) ?? null;
  };
}

describe('a click in a tight heap of drops', () => {
  it('means the picture under the pointer, the front one first; the hover says the same', () => {
    for (const [name, v] of VIEWS) {
      const r = new RNG(7);
      let wrong = 0, all = 0;
      // (one or two clicks in a hundred miss, whatever lies there: six heaps were too few to tell that from the limit, and which
      // things lie in them goes by the list of goods)
      for (let n = 0; n < 24; n++) {
        heap(r);
        const see = sight(v);
        for (let i = 0; i < 150; i++) {
          const [sx, sy] = v.to(C.x + r.range(-0.8, 0.8), C.y + r.range(-0.8, 0.8)), l = see(sx, sy);
          if (!l) continue;
          const c = click(v, sx, sy);
          expect(c.hover).toBe(c.hit);
          all++;
          if (c.hit !== l) wrong++;
        }
      }
      expect(all, name).toBeGreaterThan(40);
      expect(wrong / all, `${name}: ${wrong} of ${all}`).toBeLessThan(0.02);
    }
  });
  it('off every picture the ground decides, as before', () => {
    heap(new RNG(3));
    g.loot.length = 1;
    const l = g.loot[0], v = tilted(2.5), [sx, sy] = v.to(l.x, l.y - 0.5);
    expect(dropUnder(g.loot, ...v.ground(sx, sy), sx, sy, v.to, true)).toBeNull();
    expect(click(v, sx, sy).hit).toBe(l);
    const [fx, fy] = v.to(l.x + 3, l.y);
    expect(click(v, fx, fy)).toEqual({ hover: null, hit: null });
  });
  it('a creature on the heap keeps the click, and coins are had by their discs', () => {
    heap(new RNG(3));
    const v = tilted(2.5), m = g.spawnBoss(C.x, C.y, 5, 'Test', '#888', '#444'), [sx, sy] = v.to(C.x, C.y);
    if (!g.monsters.includes(m)) g.monsters.push(m);
    click(v, sx, sy);
    expect((g.action as { type: string } | null)?.type).toBe('attack');
    g.monsters.length = 0;
    g.dropLoot(C.x, C.y, null, 40);
    const coins = g.loot[g.loot.length - 1], [cx, cy] = v.to(coins.x, coins.y);
    expect(dropUnder(g.loot, coins.x, coins.y, cx, cy, v.to, true)).toBe(coins);
  });
});
