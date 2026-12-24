import { describe, expect, it } from 'vitest';
import '../scripts/lib/nocanvas';
import * as THREE from 'three';
import { MONSTERS, RIFT_BOSSES } from '../src/data/monsters';
import { WORLD_BOSSES } from '../src/data/worldbosses';
import type { Monster } from '../src/game/game';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import type { World } from '../src/game/world';
import { bodyUnder, middleOf, type Drawn } from '../src/render/bossaim';
import { newHoverHit, pickHover } from '../src/render/hover';
import { lookOfMonster, monsterSprite, spritePixels } from '../src/render/sprites';
import { PITCH, VS } from '../src/render/three/consts';

const SEED = 4242, W = 1280, H = 720;
const at0 = { x: 60.5, y: 60.5 };
type View = { to: (x: number, y: number, h?: number) => [number, number]; ground: (sx: number, sy: number) => [number, number]; three: boolean };
const flat = (z: number): View => ({ three: false, to: (x, y, h = 0) => [(x - at0.x) * 16 * z + W / 2, (y - h - at0.y) * 16 * z + H / 2], ground: (sx, sy) => [(sx - W / 2) / (16 * z) + at0.x, (sy - H / 2) / (16 * z) + at0.y] });
/** A camera tilted as the 3D view's, near enough that the top of a tall body looms. */
function tilted(z: number): View {
  const fov = 30, d = H / (16 * z) / (2 * Math.tan((fov * Math.PI) / 360)), cam = new THREE.PerspectiveCamera(fov, W / H, 0.1, 500);
  cam.position.set(at0.x, d * Math.sin(PITCH), at0.y + d * Math.cos(PITCH));
  cam.lookAt(at0.x, 0, at0.y);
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
const VIEWS: [string, View][] = [1.25, 2.5, 4].flatMap((z): [string, View][] => [[`2D x${z}`, flat(z)], [`3D x${z}`, tilted(z)]]);
const NINE = [...WORLD_BOSSES.map((b) => ({ ...b, size: 2.4 })), ...RIFT_BOSSES.map((b) => ({ ...b, id: 'rift_boss', shape: 'boss', size: 2 }))];

const empty = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters.length = g.loot.length = 0;
  for (const a of g.s.agents) a.online = false;
  (g.world as World).nodeAt.clear();
  return g;
};
const put = (g: Game, b: { id: string; name: string; shape: string; color: string; accent: string; size: number }, x: number, y: number, boss = true): [Monster, Drawn] => {
  const m = g.spawnBoss(x, y, 20, b.name, b.color, b.accent);
  if (!g.monsters.includes(m)) g.monsters.push(m);
  Object.assign(m, { size: b.size, boss, def: { ...m.def, id: b.id, shape: b.shape as typeof m.def.shape } });
  return [m, { spr: monsterSprite(lookOfMonster(b.id, b.shape, b.color), b.color, b.accent, 0, false), x, y: y + 0.05, scale: b.size }];
};
/** Renderer.aim's rule for a boss, then what a click there attacks. */
const aim = (g: Game, v: View, drawn: Map<Monster, Drawn>, sx: number, sy: number): [number, number] => {
  const p = v.ground(sx, sy), on = bodyUnder(drawn, pickHover(g, p[0], p[1], newHoverHit(), v.three), sx, sy, v.to, v.three);
  return on ? middleOf(on) : p;
};
const click = (g: Game, v: View, drawn: Map<Monster, Drawn>, sx: number, sy: number) => {
  const p = aim(g, v, drawn, sx, sy);
  const hovered = pickHover(g, p[0], p[1], newHoverHit(), v.three).obj;
  g.action = null;
  g.clickWorld(p[0], p[1]);
  const hit = g.action as { type: string; monster?: Monster; loot?: object } | null;
  return { hovered, hit: hit?.monster ?? hit?.loot ?? null };
};

describe('a boss is clicked where it is drawn', () => {
  it('half way up, three quarters and at the crown: all nine, both views, every zoom; the hover says the same', () => {
    const g = empty();
    for (const b of NINE) {
      g.monsters.length = 0;
      const [m, d] = put(g, b, at0.x, at0.y);
      const px = spritePixels(d.spr)!;
      for (const [name, v] of VIEWS)
        for (const part of [0.5, 0.75, 0.96]) {
          const [sx, sy] = v.to(d.x, d.y, ((px.height - 2) * part * b.size) / 16);
          expect(click(g, v, new Map([[m, d]]), sx, sy), `${b.name} ${name} at ${part}`).toEqual({ hovered: m, hit: m });
        }
    }
  });

  it('beside it and above it, the ground', () => {
    const g = empty(), [m, d] = put(g, NINE[0], at0.x, at0.y);
    for (const [name, v] of VIEWS)
      for (const [x, h] of [[3.2, 2], [-3.2, 2], [0, 5]]) {
        const s = v.to(d.x + x, d.y, h);
        expect(bodyUnder(new Map([[m, d]]), newHoverHit(), s[0], s[1], v.to, v.three), `${name} ${x} ${h}`).toBeNull();
      }
  });

  it('what is before it keeps the click, what is behind it is hidden: a creature, loot, a person', () => {
    const wolf = MONSTERS.find((q) => q.id === 'wolf')!;
    for (const [name, v] of VIEWS) {
      const g = empty(), [m, d] = put(g, NINE[1], at0.x, at0.y);
      const [near, nd] = put(g, { ...wolf, size: 1 }, at0.x, at0.y + 0.9, false);
      let s = v.to(nd.x, nd.y, 0.4);
      expect(click(g, v, new Map([[m, d], [near, nd]]), s[0], s[1]).hit, `${name} before`).toBe(near);
      g.monsters.splice(g.monsters.indexOf(near), 1);
      // (the ground its crown hides: a creature there, loot there, somebody there)
      s = v.to(d.x, d.y, 3);
      const p = v.ground(s[0], s[1]);
      const [far, fd] = put(g, { ...wolf, size: 1 }, p[0], p[1] + 0.3, false);
      expect(click(g, v, new Map([[far, fd], [m, d]]), s[0], s[1]).hit, `${name} behind`).toBe(m);
      const hit = (kind: 'loot' | 'ally', y: number) => bodyUnder(new Map([[m, d]]), { ...newHoverHit(), kind, obj: { x: d.x, y } }, s[0], s[1], v.to, v.three);
      for (const kind of ['loot', 'ally'] as const) {
        expect(hit(kind, d.y + 0.5), `${name} ${kind} before`).toBeNull();
        expect(hit(kind, p[1]), `${name} ${kind} behind`).toBe(m);
      }
      m.dead = true;
      expect(bodyUnder(new Map([[m, d]]), newHoverHit(), s[0], s[1], v.to, v.three)).toBeNull();
    }
  });
});
