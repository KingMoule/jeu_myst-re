// QA of feat/y-regional: the Lampmoth, Thrumgill, the Ashrunner and Ashbanner Vell on the shared realm, on the server's
// side and on the page's. Each test here is a defect until it is mended.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { THRUM_MUL, hazardMonsters, ringRun, winded } from '../src/game/behaviors';
import { Game, type Monster } from '../src/game/game';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { spawnRealm2 } from '../src/game/regionals';
import { newGame } from '../src/game/save';
import { T, World } from '../src/game/world';
import { RealmView, bindGame } from '../src/net/realmview';
import { drawHazards } from '../src/render/hazards';
import { WICK, as, open, put, viewer } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-qayreg-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const SEED = 5151;

/** The creature `id` on open ground, after a player `dx` tiles east of it who cannot die. */
function setup(id: string, dx = 1.2) {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  for (const a of g.s.agents) a.online = false;
  const w = g.world as World;
  const open = (x: number, y: number) => ![T.WATER, T.DEEP, T.WALL, T.LAVA].includes(w.tile(x, y)) && !w.safeAt(x, y) && w.zoneAt(x, y) === 1;
  const sp = w.spawners.find((s) => {
    for (let dy = -6; dy <= 6; dy++) for (let ddx = -7; ddx <= 7; ddx++) if (!open(s.x + ddx, s.y + dy)) return false;
    return true;
  })!;
  for (let dy = -6; dy <= 6; dy++) for (let ddx = -7; ddx <= 7; ddx++) w.solid[w.idx(sp.x + ddx, sp.y + dy)] = 0;
  const [x, y] = [sp.x + 0.5, sp.y + 0.5];
  g.p.xp.combat = xpForLevel(60);
  Object.assign(g.p, { x: x + dx, y, hp: 1e9 });
  g.quietGround = () => false;
  const m = spawnRealm2(g, id, x, y);
  m.target = 'player';
  m.hp = m.maxHp = 1e7;
  return { g, w, m, x, y };
}
const step = (g: Game, dt = 0.05) => {
  g.s.time += dt;
  g.updateMonsters(dt);
};

describe('the Ashrunner', () => {
  it('tripped while it scrambles over a trunk, it gets up and gives chase: it is not held in the trunk', () => {
    const { g, w, m, x } = setup('ashrunner');
    while (!m.ring) step(g);
    // (well inside a tile, not at its edge)
    const deep = (v: number) => Math.abs(v - Math.floor(v) - 0.5) < 0.25;
    while (ringRun(g.now, m.ring) < 0.3 || !deep(m.x) || !deep(m.y)) step(g, 0.01);
    w.solid[w.idx(Math.floor(m.x), Math.floor(m.y))] = 1;
    // somebody steps in its way there
    const [fx, fy] = [m.x, m.y];
    Object.assign(g.p, { x: fx, y: fy });
    step(g, 0.001);
    expect(m.ring).toBeUndefined();
    expect(winded(g, m)).toBe(true);
    Object.assign(g.p, { x: x + 6.5 });
    for (let k = 0; k < 20 * 5; k++) step(g);
    expect(Math.hypot(m.x - fx, m.y - fy)).toBeGreaterThan(1);
  });
});

describe('Thrumgill', () => {
  it('the pulse strikes whoever runs into its front as surely as whoever stands (each once)', () => {
    let struck = 0;
    for (let i = 0; i < 20; i++) {
      const { g, m, x, y } = setup('thrumgill', 3);
      const pin = () => Object.assign(m, { x, y });
      while (!m.thrum) (pin(), step(g));
      const P = m.thrum;
      while (g.now < P.off) step(g);
      let hits = 0;
      g.monsterStrike = (_m, _r, dmg) => void (dmg >= m.dmg * Math.min(1, THRUM_MUL) && hits++);
      for (let d = 4.9 - i * 0.05; m.thrum === P; d = Math.max(0.6, d - 4.4 * 0.05)) {
        if (!hits) Object.assign(g.p, { x: P.x, y: P.y + d });
        step(g);
      }
      struck += hits;
    }
    expect(struck).toBe(20);
  });
});

describe('Old Clatterjack', () => {
  /** His wave about to roll (it comes from the east, the player's side), and the blows it lands. */
  const drums = () => {
    const s = setup('old_clatterjack', 2);
    while (!s.m.surge) (Object.assign(s.m, { x: s.x, y: s.y }), step(s.g));
    const W = s.m.surge;
    while (s.g.now < W.off) step(s.g);
    const log: number[] = [];
    s.g.monsterStrike = (_m, _r, dmg) => void log.push(dmg);
    return { ...s, W, log };
  };
  it('the wave strikes whoever runs into its front as surely as whoever stands (each once)', () => {
    let struck = 0;
    for (let i = 0; i < 20; i++) {
      const { g, m, W, log, x, y } = drums();
      for (let d = 1.2 + i * 0.05; m.surge === W; d += 4.4 * 0.05) {
        if (!log.length) Object.assign(g.p, { x: x + d, y: y + 1 });
        step(g);
      }
      struck += log.length;
    }
    expect(struck).toBe(20);
  });
  it('leaves dry whoever waits in the lee, beside the band or behind its start, and then steps in after it has gone by', () => {
    // [where they wait, when (the front so far) they step, where to]
    const ways: [number, number, number, number, number][] = [[-1, 0, 2, 1.5, 0], [2, 4, 1, 2, 1], [6.5, 0, -4, 4.5, 0], [2, -4, -1, 2, 0]];
    for (const [ax, ay, when, bx, by] of ways) {
      const { g, m, W, log, x, y } = drums();
      while (m.surge === W) {
        Object.assign(g.p, W.at < when ? { x: x + ax, y: y + ay } : { x: x + bx, y: y + by });
        step(g);
      }
      expect(log).toEqual([]);
    }
  });
});

describe("the realm's page", () => {
  /** A page at the side of the creature `id`, on the server's word alone, stepped until `on`. */
  async function page(id: string, on: (m: Monster) => boolean) {
    const o = await open(join(root, id), { folk: 0 });
    const h = o.host;
    const g = h.game;
    await h.join(WICK, 'Wick');
    const at = h.world.approachTile(856, 931, 858, 931)!;
    const hale = () => as(h, WICK, () => {
      g.p.xp.combat = xpForLevel(60);
      g.p.hp = g.stats.maxHp = 1e6;
      g.invuln = 0;
    });
    put(h, WICK, at[0], at[1]);
    for (let k = 0; k < 30; k++) h.tick();
    const m = spawnRealm2(g, id, at[0] + 1.5, at[1] + 0.5);
    m.hp = m.maxHp = 1e8;
    m.target = g.roster[0].ref;
    const vw = viewer(h, WICK);
    const v = new RealmView();
    let clk = 0;
    v.clock = () => clk;
    const wire = (t: string, d: unknown) => v.apply(JSON.parse(JSON.stringify({ t, d })));
    wire('snap', vw.snap());
    const cfg = harnessRealm();
    const st = harnessState('Wick', 7);
    st.player = v.player!;
    st.time = v.time;
    const page = new Game(st, 7, cfg, buildHarnessWorld(cfg));
    const { step: go } = bindGame(page, v, { send: () => {} });
    for (let f = 0; f < 200 && !on(m); f++) {
      hale();
      g.monsters = g.monsters.filter((q) => q === m);
      const d = vw.frame(2);
      clk += 0.1;
      wire('d', d);
      go(0.1);
    }
    expect(on(m)).toBe(true);
    const seen = page.monsters.find((q) => q.id === m.id)!;
    await o.close();
    return { page, seen, m };
  }

  it('has the marks to draw: a pulse, a ring, a banner and a shedding that are on the server are on its ground', async () => {
    const got: Record<string, boolean> = {};
    for (const [id, key] of [['lampmoth', 'dustOff'], ['thrumgill', 'thrum'], ['ashrunner', 'ring'], ['ashbanner_vell', 'banner']] as const) {
      const { page: p, seen } = await page(id, (m) => m[key] !== undefined);
      expect(seen[key], id).toBeDefined();
      got[id] = hazardMonsters(p).includes(seen);
    }
    expect(got).toEqual({ lampmoth: true, thrumgill: true, ashrunner: true, ashbanner_vell: true });
  }, 60_000);

  it('shows its own player the dust that clings to them', async () => {
    const { page: p, seen } = await page('lampmoth', (m) => !!m.dusted);
    expect(seen.dusted?.length).toBe(1);
    const at: number[][] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (o, k: string) => (k in o ? o[k] : (...a: number[]) => void (k === 'ellipse' && at.push(a))),
      set: (o, k: string, v) => ((o[k] = v), true),
    }) as unknown as CanvasRenderingContext2D;
    drawHazards(p, ctx, 32, 0, [seen], { toScreen: (x, y) => [x * 32, y * 32], ry: (_x, _y, _sy, r) => r * 32, inView: () => true });
    expect(at.some(([x, y]) => Math.hypot(x - p.p.x * 32, y - p.p.y * 32) < 1)).toBe(true);
  }, 60_000);
});
