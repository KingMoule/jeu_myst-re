// The wild between the towns (docs/design/wild2.md): its tests' shared staging. No assertions here.
import { xpForLevel } from '../src/data/skills';
import { Game, type Monster } from '../src/game/game';
import { spawnRealm2 } from '../src/game/regionals';
import { newGame } from '../src/game/save';
import { T, World } from '../src/game/world';
import { peopled } from './r2live-kit';

const SEED = 5151;

/** Open ground in the Greenwood, its trees and rocks cleared (each game has its own copy of the world). */
function wildSpot(g: Game, hw = 12, hh = 6): [number, number] {
  const w = g.world as World;
  const ground = (x: number, y: number) => ![T.WATER, T.DEEP, T.WALL, T.LAVA].includes(w.tile(x, y)) && !w.safeAt(x, y) && w.zoneAt(x, y) === 1;
  for (const sp of w.spawners) {
    if (w.zoneAt(sp.x, sp.y) !== 1) continue;
    let ok = true;
    for (let dy = -hh; dy <= hh && ok; dy++) for (let dx = -hw; dx <= hw && ok; dx++) ok = ground(sp.x + dx, sp.y + dy);
    if (!ok) continue;
    for (let dy = -hh; dy <= hh; dy++) for (let dx = -hw; dx <= hw; dx++) w.solid[w.idx(sp.x + dx, sp.y + dy)] = 0;
    return [sp.x + 0.5, sp.y + 0.5];
  }
  throw new Error('no open spot');
}

/** `n` of a kind on open ground, untroubled, and the player `dx` tiles east of the first. */
export function setup(id: string, dx: number, n = 1) {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  for (const a of g.s.agents) a.online = false;
  const [x, y] = wildSpot(g);
  g.p.x = x + dx;
  g.p.y = y;
  g.p.hp = 1e9;
  g.p.xp.combat = xpForLevel(60);
  g.quietGround = () => false;
  const herd: Monster[] = [];
  for (let k = 0; k < n; k++) {
    const m = spawnRealm2(g, id, x - k, y);
    m.spawner = 3; // (of one haunt: one round for all of them)
    m.hp = m.maxHp = 1e7;
    herd.push(m);
  }
  return { g, m: herd[0], herd, x, y };
}
export function tick(g: Game, secs: number, each?: () => void, dt = 0.02) {
  for (let t = 0; t < secs - 1e-9; t += dt) {
    g.s.time += dt;
    each?.();
    g.updateMonsters(dt);
  }
}

/** One player by a place of the live realm, no beasts about, and what the page is told. */
export function by(id: string) {
  const g = peopled(0);
  g.monsters.length = 0;
  const heard: string[] = [];
  g.on('toast', (t: string) => heard.push(t));
  const at = g.world.placeSpot!(id, true)!;
  g.p.x = at.x + 0.5;
  g.p.y = at.y + 1.5;
  g.world.follow?.(g.p.x, g.p.y, 99);
  g.p.inv.fill(null);
  return { g, heard, site: g.world.places.find((p) => p.id === id)! };
}
