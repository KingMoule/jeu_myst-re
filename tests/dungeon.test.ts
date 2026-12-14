import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import {
  agentDelve,
  bfs,
  delveClick,
  delveEntrance,
  depthLevel,
  descend,
  enterDelve,
  generateFloor,
  leaveDelve,
  openChest,
  populateFloor,
  simulateDelve,
} from '../src/game/dungeon';

/** Seed for the game + sim RNGs so these runs are reproducible. */
const SEED = 1110;

function killWarden(g: Game) {
  const w = g.monsters.find((m) => m.id === g.delve!.wardenId)!;
  g.p.x = w.x;
  g.p.y = w.y;
  g.hitMonster(w, 1e9, 'player');
}

describe('Hollow Stair floors', () => {
  it('generates deterministically from depth + run seed', () => {
    const a = generateFloor(3, 777);
    const b = generateFloor(3, 777);
    expect(Array.from(a.world.tiles)).toEqual(Array.from(b.world.tiles));
    expect(a.stairs).toEqual(b.stairs);
    expect(a.chest).toEqual(b.chest);
    const c = generateFloor(4, 777);
    expect(Array.from(c.world.tiles)).not.toEqual(Array.from(a.world.tiles));
  });

  it('every room, the stairs and the chest are reachable from the start', () => {
    for (let seed = 1; seed < 40; seed++)
      for (const depth of [1, 5, 12, 40]) {
        const f = generateFloor(depth, seed * 9973);
        expect(f.rooms.length).toBeGreaterThanOrEqual(4);
        const d = bfs(f.world, f.start[0], f.start[1]);
        for (const rm of f.rooms) expect(d[f.world.idx(rm.x + 1, rm.y + 1)]).toBeGreaterThanOrEqual(0);
        expect(d[f.world.idx(f.stairs[0], f.stairs[1])]).toBeGreaterThan(0);
        expect(d[f.world.idx(f.chest[0], f.chest[1])]).toBeGreaterThanOrEqual(0);
        expect(f.world.walkable(f.start[0], f.start[1] + 1)).toBe(true);
        expect(f.world.inTown(f.start[0], f.start[1])).toBe(false);
      }
  });

  it('monsters scale with depth and there is exactly one warden', () => {
    const shallow = populateFloor(generateFloor(1, 5), new RNG(1));
    const deep = populateFloor(generateFloor(15, 5), new RNG(1));
    const avg = (ms: { maxHp: number; level: number }[]) => ms.reduce((s, m) => s + m.level, 0) / ms.length;
    expect(avg(deep.monsters)).toBeGreaterThan(avg(shallow.monsters) + 30);
    const ws = deep.monsters.find((m) => m.id === deep.wardenId)!;
    expect(ws.level).toBe(depthLevel(15) + 2);
    expect(ws.maxHp).toBeGreaterThan(Math.max(...deep.monsters.filter((m) => m !== ws && !m.elite).map((m) => m.maxHp)));
    for (const m of [...shallow.monsters, ...deep.monsters]) {
      expect(Number.isFinite(m.hp) && Number.isFinite(m.dmg) && Number.isFinite(m.xp)).toBe(true);
      expect(m.def.aggro).toBeGreaterThan(0);
    }
  });
});

describe('delving', () => {
  it('enters, unlocks the stair on the warden kill, descends and records depth, then leaves to the entrance', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const over = g.world;
    const overMonsters = g.monsters.length;
    const run = enterDelve(g, 1, 4242);
    expect(g.world).not.toBe(over);
    expect(g.p.deepest).toBe(1);
    expect(g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y))).toBe(true);
    expect(descend(g)).toBe(false); // sealed
    killWarden(g);
    expect(run.stairsOpen).toBe(true);
    expect(descend(g)).toBe(true);
    expect(g.delve!.depth).toBe(2);
    expect(g.p.deepest).toBe(2);
    expect(g.chat.some((c) => /record: you reached depth 2/.test(c.text))).toBe(true);
    // overworld keeps living while below
    for (let i = 0; i < 60; i++) g.update(0.1);
    expect(g.world).toBe(g.delve!.floor.world);
    leaveDelve(g);
    expect(g.delve).toBeNull();
    expect(g.world).toBe(over);
    expect(g.monsters.length).toBeGreaterThan(overMonsters * 0.5);
    const [ex, ey] = delveEntrance(g.world);
    expect(Math.floor(g.p.x)).toBe(ex);
    expect(Math.floor(g.p.y)).toBe(ey + 1);
    expect(g.world.walkable(Math.floor(g.p.x), Math.floor(g.p.y))).toBe(true);
    expect(g.p.inDelve).toBeUndefined();
  });

  it('clicking the entrance walks there and enters', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const [ex, ey] = delveEntrance(g.world);
    g.p.x = ex + 0.5;
    g.p.y = ey + 2.5;
    expect(delveClick(g, ex + 0.5, ey + 0.5)).toBe(true);
    for (let i = 0; i < 40 && !g.delve; i++) g.update(0.05);
    expect(g.delve).not.toBeNull();
  });

  it('the chest drops depth-scaled loot once', () => {
    const g = new Game(newGame('T', SEED), SEED);
    enterDelve(g, 10, 99);
    openChest(g);
    const items = g.loot.filter((l) => l.entry?.kind === 'item');
    expect(items.length).toBeGreaterThanOrEqual(4);
    for (const l of items) expect((l.entry as any).item.ilvl).toBeGreaterThanOrEqual(depthLevel(10));
    openChest(g);
    expect(g.loot.filter((l) => l.entry?.kind === 'item').length).toBe(items.length);
  });

  it('dying below returns to the overworld with the normal penalty only', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const over = g.world;
    g.p.gold = 1000;
    enterDelve(g, 3, 1);
    g.playerDie('a test');
    expect(g.delve).toBeNull();
    expect(g.world).toBe(over);
    expect(g.p.gold).toBe(900);
    expect(g.p.deepest).toBe(3);
  });

  it('a save made inside loads at the entrance, with deepest kept', () => {
    const g = new Game(newGame('T', SEED), SEED);
    enterDelve(g, 1, 5);
    killWarden(g);
    descend(g);
    const json = JSON.parse(JSON.stringify(g.s));
    expect(json.player.inDelve).toBe(true);
    const g2 = new Game(migrate(json));
    expect(g2.delve).toBeNull();
    const [ex, ey] = delveEntrance(g2.world);
    expect(Math.floor(g2.p.x)).toBe(ex);
    expect(Math.floor(g2.p.y)).toBe(ey + 1);
    expect(g2.p.deepest).toBe(2);
    expect(g2.p.inDelve).toBeUndefined();
  });

  it('old saves get deepest = 0', () => {
    const raw = JSON.parse(JSON.stringify(newGame('Old')));
    delete raw.player.deepest;
    expect(migrate(raw).player.deepest).toBe(0);
  });

  it('no NaN anywhere after a long fight below', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.xp.combat = 5e6;
    g.recalc();
    g.p.hp = g.stats.maxHp;
    enterDelve(g, 4, 31337);
    for (let i = 0; i < 600; i++) {
      if (!g.delve) break;
      const m = g.monsters.find((x) => !x.dead);
      if (m && !g.action) g.clickWorld(m.x, m.y - 0.3 * m.size);
      g.update(0.1);
    }
    expect(Number.isFinite(g.p.hp) && Number.isFinite(g.p.x) && Number.isFinite(g.p.y) && Number.isFinite(g.p.gold)).toBe(true);
    for (const m of g.monsters) expect(Number.isFinite(m.x) && Number.isFinite(m.hp)).toBe(true);
  });
});

describe('simulated delvers', () => {
  it('stronger adventurers go deeper on average', () => {
    const r = new RNG(3);
    const avg = (cl: number) => {
      let s = 0;
      for (let i = 0; i < 400; i++) s += simulateDelve(r, cl).depth;
      return s / 400;
    };
    expect(avg(60)).toBeGreaterThan(avg(15) + 5);
  });

  it('an agent delve posts a chat line and records their best depth', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.sim.catchUp(3600);
    const a = g.s.agents[0];
    a.xp.combat = 2e5;
    const before = g.chat.length;
    const res = agentDelve(g, a, new RNG(8));
    expect(g.chat.length).toBe(before + 1);
    expect(g.chat[g.chat.length - 1].text).toContain(String(res.depth));
    expect(a.deepest).toBe(res.depth);
  });
});
