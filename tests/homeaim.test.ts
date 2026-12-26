// A drop behind a townsfolk's house in a hub with no drawn plan (every one but the capital): the house hides it from the
// pointer, as a station does (render/roofaim.ts `homeOver`); before the house, or behind a see-through one, it is in sight.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import '../scripts/lib/nocanvas';
import * as THREE from 'three';
import { REALM2_HUBS } from '../src/data/realm2';
import { Game } from '../src/game/game';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { townOf } from '../src/game/realm/town';
import type { Station } from '../src/game/world';
import { newHoverHit, pickHover } from '../src/render/hover';
import { Renderer } from '../src/render/renderer';
import { stationTop } from '../src/render/three/buildings3d';
import { PITCH, VS } from '../src/render/three/consts';

const W = 1280, H = 720;
let g: Game, st: Station;
beforeAll(() => {
  const cfg = harnessRealm(), w = buildHarnessWorld(cfg);
  g = new Game(harnessState('Probe', 7), 7, cfg, w);
  const hub = w.big.plan.hub(REALM2_HUBS.find((h) => h.id === 'beaconhold')!.id)!;
  w.follow(hub.x, hub.y, Infinity);
  // (the one hub of today's realm with such a house)
  expect(townOf(hub.id)).toBeFalsy();
  st = w.houses.find((s) => !s.plot && Math.hypot(s.x - hub.x, s.y - hub.y) < 40)!;
}, 60_000);
beforeEach(() => {
  g.monsters.length = g.loot.length = 0;
  g.p.x = st.x + 0.5;
  g.p.y = st.by + st.h + 3;
});
/** The 3D view's camera over the player: what `Renderer.aim` makes of the screen point `to(p)`, and the drop hovered and clicked there. */
function click(p: (to: (x: number, y: number, h?: number) => [number, number]) => [number, number]) {
  const d = H / 40 / (2 * Math.tan((30 * Math.PI) / 360)), cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 500), [cx, cy] = [st.x + 0.5, st.by + st.h + 2];
  cam.position.set(cx, d * Math.sin(PITCH), cy + d * Math.cos(PITCH));
  cam.lookAt(cx, 0, cy);
  cam.updateMatrixWorld();
  const to = (x: number, y: number, h = 0) => ((v) => [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H] as [number, number])(new THREE.Vector3(x, h * VS, y).project(cam));
  const ground = (sx: number, sy: number): [number, number] => {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((sx / W) * 2 - 1, 1 - (sy / H) * 2), cam);
    const q = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())!;
    return [q.x, q.z];
  };
  const me = Object.create(Renderer.prototype);
  Object.defineProperties(me, { three: { value: {} } });
  Object.assign(me, { g, nameN: 0, nameRows: [], dropLoot: [], namedUnder: null, drawnMons: new Map(), aimed: newHoverHit(), worldToScreen: to, groundPoint: ground, screenToWorld: ground, waysiderAt: () => null });
  const [x, y] = me.aim(...p(to)) as [number, number];
  const hover = pickHover(g, x, y, newHoverHit(), true, me.namedUnder).obj;
  g.action = null;
  g.clickWorld(x, y, me.namedUnder);
  return { hover, loot: (g.action as { loot?: unknown } | null)?.loot ?? null };
}
const drop = (x: number, y: number) => (g.dropLoot(x, y, { kind: 'mat', id: 'log_pine', qty: 1 }, 0), g.loot[g.loot.length - 1]);

describe('a drop and a house that is no station', () => {
  it('behind it, under its roof as drawn: neither hovered nor picked, by its picture or by the ground', () => {
    for (const back of [0.15, 0.4, 0.7]) {
      g.loot.length = 0;
      const l = drop(st.bx + st.w / 2, st.by - back);
      // (the roof's ridge stands well above it)
      expect(stationTop(st)).toBeGreaterThan(1);
      for (const up of [0.05, 0.15, 0.3]) expect(click((to) => to(l.x, l.y + 0.3, up)), `${back} ${up}`).toEqual({ hover: null, loot: null });
    }
  });
  it('before it, on its doorstep, the drop is picked', () => {
    const l = drop(st.x + 0.5, st.by + st.h + 0.3);
    for (const up of [0.1, 0.3]) expect(click((to) => to(l.x, l.y + 0.3, up))).toEqual({ hover: l, loot: l });
  });
  it('the player stands behind it, and it is see-through: the drop there is picked', () => {
    g.p.x = st.bx + st.w / 2;
    g.p.y = st.by - 0.5;
    const l = drop(st.bx + st.w / 2, st.by - 0.4);
    expect(click((to) => to(l.x, l.y + 0.3, 0.15))).toEqual({ hover: l, loot: l });
  });
});
