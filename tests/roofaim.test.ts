import { beforeEach, describe, expect, it } from 'vitest';
import '../scripts/lib/nocanvas';
import * as THREE from 'three';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import type { Station, World } from '../src/game/world';
import { newHoverHit, pickHover } from '../src/render/hover';
import { Renderer } from '../src/render/renderer';
import { inHull } from '../src/render/roofaim';
import { stationTop } from '../src/render/three/buildings3d';
import { PITCH, VS } from '../src/render/three/consts';

const SEED = 4242, W = 1280, H = 720;
type View = { to: (x: number, y: number, h?: number) => [number, number]; ground: (sx: number, sy: number) => [number, number]; three: boolean };
let g: Game, st: Station;
const flat = (): View => ({ three: false, to: (x, y, h = 0) => [(x - g.p.x) * 40 + W / 2, (y - h - g.p.y) * 40 + H / 2], ground: (sx, sy) => [(sx - W / 2) / 40 + g.p.x, (sy - H / 2) / 40 + g.p.y] });
function tilted(): View {
  const d = H / 40 / (2 * Math.tan((30 * Math.PI) / 360)), cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 500);
  cam.position.set(g.p.x, d * Math.sin(PITCH), g.p.y + d * Math.cos(PITCH));
  cam.lookAt(g.p.x, 0, g.p.y);
  cam.updateMatrixWorld();
  return {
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
/** Renderer.aim as it is, over a view of our own, then the click; what the hover shows there. `sign`: the box of `st`'s name. */
function click(v: View, [sx, sy]: readonly [number, number], sign?: { x: number; y: number; w: number; h: number }) {
  const me = Object.create(Renderer.prototype);
  Object.defineProperties(me, { three: { value: v.three ? {} : null } });
  Object.assign(me, { g, namedUnder: null, drawnMons: new Map(), aimed: newHoverHit(), worldToScreen: v.to, groundPoint: v.ground, screenToWorld: v.ground, waysiderAt: () => null });
  if (sign) Object.assign(me, { signBoxN: 1, signBoxes: [sign], signKeys: [st], signSee: new Map() });
  const [x, y] = me.aim(sx, sy) as [number, number];
  const hover = pickHover(g, x, y, newHoverHit(), v.three, me.namedUnder).obj;
  g.action = null;
  g.clickWorld(x, y, me.namedUnder);
  return { hover, action: g.action as { type: string; station?: Station; loot?: unknown } | null, x, y };
}
beforeEach(() => {
  g = new Game(newGame('Wick', SEED), SEED);
  g.monsters.length = g.loot.length = 0;
  for (const a of g.s.agents) a.online = false;
  (g.world as World).nodeAt.clear();
  st = g.world.stations.find((s) => s.id === 'forge')!;
  g.p.x = st.x + 0.5;
  g.p.y = st.by + st.h + 2;
});
/** On its roof, near the ridge, over the ground behind it. */
const ridge = (v: View) => v.to(st.bx + st.w / 2, st.by + st.h / 2, stationTop(st) - 0.15);
const opens = (c: ReturnType<typeof click>) => c.action?.type === 'station' && c.action.station === st && c.hover === st;

describe('a click on a building as drawn', () => {
  it('knows the inside of a hull', () => {
    const box = [0, 0, 4, 0, 4, 4, 0, 4, 2, 2];
    expect(inHull(box, 1, 1)).toBe(true);
    expect(inHull(box, 5, 1)).toBe(false);
    expect(inHull(box, -0.1, 2)).toBe(false);
  });
  it('on its roof it goes to its door, though the ground there is behind it (3D)', () => {
    const v = tilted(), p = ridge(v);
    expect(v.ground(...p)[1]).toBeLessThan(st.by);
    expect(opens(click(v, p))).toBe(true);
  });
  it('on its name it does too, in both views; beside it the ground is the ground', () => {
    for (const v of [flat(), tilted()]) {
      const [x, y] = v.to(st.bx + st.w / 2, st.by - 0.3, v.three ? stationTop(st) : 0), box = { x: x - 40, y: y - 10, w: 80, h: 14 };
      expect(opens(click(v, [x - 30, y - 6], box))).toBe(true);
      expect(click(v, [x, y - 30], box).action?.type).not.toBe('station');
    }
  });
  it('is the ground’s again while the player stands behind it, and the building is see-through', () => {
    const v = tilted(), p = ridge(v);
    g.p.y = st.by - 0.4;
    expect(click(v, p).action?.type).not.toBe('station');
  });
  it('who stands before the roof keeps the click, whoever a roof covers does not', () => {
    const v = tilted(), p = ridge(v), [wx, wy] = v.ground(...p), a = g.s.agents[0];
    Object.assign(a, { online: true, x: wx, y: wy + 0.4 });
    expect(opens(click(v, p))).toBe(true);
    // (before it, on the front row)
    Object.assign(a, { x: st.bx + 0.5, y: st.by + st.h + 0.8 });
    expect(click(v, v.to(a.x, a.y - 0.4)).hover).toBe(a);
  });
  it('a drop in sight behind it stays a drop', () => {
    const v = tilted();
    g.dropLoot(st.bx + 1, st.by - 3, { kind: 'mat', id: 'log_pine', qty: 1 }, 0);
    const l = g.loot[g.loot.length - 1], c = click(v, v.to(l.x, l.y));
    expect(c.action?.type).toBe('loot');
  });
});
