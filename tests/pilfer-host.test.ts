// The Filchbrock on a realm host with two players about it (src/game/wild/pilfer.ts): one falls or leaves at a hole, its
// ground sleeps and wakes, the server starts again in the middle of a run, a full bag where its find falls.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import { refOf } from '../src/game/actor';
import type { Game, Monster } from '../src/game/game';
import { DEN_TIME, denned } from '../src/game/wild/pilfer';
import { BRYN, WICK, as, layOut, open, v1, type Opened } from './s36-kit';

let dir = '';
let o: Opened;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'pilfer-'));
  await layOut(dir, v1());
  o = await open(dir, { maxPlayers: 2 });
  await o.host.join(WICK);
  await o.host.join(BRYN);
});
afterEach(async () => {
  await o.close();
  rmSync(dir, { recursive: true, force: true });
});
const stand = (pid: string, x: number, y: number) =>
  as(o.host, pid, (g) => {
    g.p.x = x;
    g.p.y = y;
    g.path = [];
    g.action = null;
    g.p.hp = g.stats.maxHp;
  });
const ticks = (secs: number, each?: () => void) => {
  for (let i = 0; i < secs * o.host.hz; i++) (each?.(), o.host.tick());
};
/** Open wild ground: a clear strip of tiles 14 either way. */
function strip(g: Game): [number, number] {
  const w = g.world;
  for (let r = 60; r < 400; r += 7)
    for (let k = 0; k < 24; k++) {
      const x = Math.floor(528 + Math.cos(k) * r);
      const y = Math.floor(1000 + Math.sin(k) * r);
      let ok = !w.safeAt(x, y) && !g.quietGround(x, y);
      for (let dx = -14; dx <= 14 && ok; dx++) for (let dy = -2; dy <= 2 && ok; dy++) ok = w.walkable(x + dx, y + dy) && !w.nodeOn(x + dx, y + dy);
      if (ok) return [x + 0.5, y + 0.5];
    }
  throw new Error('no strip');
}
/** One with holes at x and x + 6, itself between them, Wick at the first and Bryn at the other. */
function held(): { g: Game; m: Monster; x: number; y: number } {
  const g = o.host.game;
  const [x, y] = strip(g);
  for (const p of [WICK, BRYN]) as(o.host, p, (g) => ((g.p.xp.combat = xpForLevel(40)), g.recalc()));
  stand(WICK, x, y);
  stand(BRYN, x + 6, y);
  ticks(1);
  g.monsters = [];
  const m = g.spawnLoose(MONSTER.filchbrock, 20, x + 3, y);
  m.den = [x, y];
  m.den2 = [x + 6, y];
  m.carrying = true;
  m.find = 0;
  return { g, m, x, y };
}
const only = (g: Game, m: Monster) => (g.monsters = g.monsters.filter((x) => x === m));

describe('two players at its two holes', () => {
  it('both held, it turns; one falls or leaves, and it is home by that hole, whole again', async () => {
    for (const how of ['falls', 'leaves'] as const) {
      const { g, m, x, y } = held();
      ticks(0.5, () => only(g, m));
      expect(m.target, how).toBeTruthy();
      expect(denned(m)).toBe(false);
      const at = as(o.host, WICK, refOf) === m.target ? WICK : BRYN;
      expect(as(o.host, at, refOf)).toBe(m.target);
      if (how === 'falls')
        as(o.host, at, (g) => {
          (g.actor as any).rt.invuln = 0;
          g.hurtPlayer(1e9, 60, m.name);
        });
      else await o.host.leave(at);
      let home = false;
      ticks(12, () => (only(g, m), (home ||= denned(m))));
      expect([home, m.target, Math.round(m.x - x)], how).toEqual([true, null, at === WICK ? 0 : 6]);
      // the other stands by the other hole: nobody's any more, it is whole when it comes up
      stand(at === WICK ? BRYN : WICK, x - 40, y);
      m.hp = 1;
      ticks(DEN_TIME, () => only(g, m));
      expect([denned(m), m.hp, m.contrib.size], how).toEqual([false, m.maxHp, 0]);
      await o.host.join(at);
    }
    expect(o.errors).toEqual([]);
  });

  it('a full bag: the find lies where it fell, for its own', () => {
    const { g, m } = held();
    ticks(0.5, () => only(g, m));
    as(o.host, WICK, (g) => {
      for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] ??= { kind: 'mat', id: 'log1', qty: 1 };
      m.heaped = false;
      g.hitMonster(m, 1e9, refOf(g));
      expect(m.dead).toBe(true);
    });
    const finds = () => g.loot.filter((l) => l.entry?.kind === 'mat' && l.entry.id === 'honeycomb').map((l) => l.owner);
    const his = as(o.host, WICK, refOf);
    expect(finds()).toEqual([his]);
    stand(WICK, m.x, m.y);
    ticks(5);
    expect(finds()).toEqual([his]);
    expect(o.errors).toEqual([]);
  });
});

describe('asleep, and the server started again', () => {
  it('real ones: leave their ground in mid-run and come back', async () => {
    let g = o.host.game;
    let sp = -1;
    // a haunt of theirs, looked for with the player walking the lands
    const seen = new Set<string>();
    for (let r = 40; r < 1400 && sp < 0; r += 60)
      for (let k = 0; k < 16 && sp < 0; k++) {
        const x = 528 + Math.cos(k * 0.39) * r;
        const y = 1000 + Math.sin(k * 0.39) * r;
        if (x < 8 || y < 8 || x > g.world.mapW - 8 || y > g.world.mapH - 8) continue;
        const key = `${x >> 6},${y >> 6}`;
        if (seen.has(key)) continue;
        seen.add(key);
        stand(WICK, x, y);
        ticks(0.5);
        const m = g.monsters.find((m) => m.def.id === 'filchbrock' && m.spawner >= 0);
        if (m) sp = m.spawner;
      }
    expect(sp).toBeGreaterThanOrEqual(0);
    const { max } = g.world.spawners[sp];
    /** Whole, at a hole of its own, with something in its jaws, and nothing left of a run. */
    const fresh = (m: Monster) => m.hp === m.maxHp && !!m.den && !!m.carrying && m.fleeUntil === undefined && !m.target;
    /** Struck, and off. */
    const strike = (m: Monster) => {
      as(o.host, WICK, (g) => g.hitMonster(m, 1, refOf(g)));
      expect(m.fleeUntil).toBeDefined();
    };
    const m = g.monsters.find((m) => m.spawner === sp)!;
    const [hx, hy] = [m.homeX, m.homeY];
    strike(m);
    stand(WICK, 528.5, 1000.5);
    stand(BRYN, 528.5, 1000.5);
    ticks(3);
    expect(g.monsters.some((x) => x.id === m.id)).toBe(false);
    stand(WICK, hx + 9, hy);
    ticks(3);
    const again = g.monsters.filter((x) => x.spawner === sp);
    expect(again.length).toBeGreaterThan(0);
    expect(again.length).toBeLessThanOrEqual(max);
    expect(g.world.spawners[sp].alive).toBe(again.length);
    expect(again.every(fresh)).toBe(true);
    strike(again[0]);
    await o.close();
    o = await open(dir, { maxPlayers: 2 });
    await o.host.join(WICK);
    await o.host.join(BRYN);
    g = o.host.game;
    ticks(3);
    const third = g.monsters.filter((x) => x.def.id === 'filchbrock');
    expect(third.length).toBeGreaterThan(0);
    expect(third.every(fresh)).toBe(true);
    expect(o.errors).toEqual([]);
  }, 60000);
});
