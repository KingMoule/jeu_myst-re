import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { behaviorTakenMul, hazardMonsters, sidestep } from '../src/game/behaviors';
import { applyElite } from '../src/game/elites';
import { Game, type Monster, type Ref } from '../src/game/game';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { spawnRealm2 } from '../src/game/regionals';
import { newGame } from '../src/game/save';
import { LEASH_R } from '../src/game/shares';
import { CHAIN_CD, CHAIN_FIRST, CHAIN_LONG, CHAIN_MUL, CHAIN_SPEED, CHAIN_WIDE, CHAIN_WIND, MISS_DOWN, SNAG_DOWN, SNAG_MUL, WIDOW_SLOW, chainWindup, inChain, planRun, sprawling } from '../src/game/wild/yoked';
import type { World } from '../src/game/world';
import { RealmView, bindGame } from '../src/net/realmview';
import { WICK, as, open, put, viewer } from './s36-kit';
import { setup, tick } from './wild-kit';

const YOKE = 'slagyoke';
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const floats = (g: Game, text: string) => g.floaters.filter((f) => f.text === text).length;

/** Every sweep from here on (ordinary swings at a player do not go this way). */
function marks(g: Game) {
  const out: { ref: Ref; dmg: number }[] = [];
  const strike = g.monsterStrike.bind(g);
  g.monsterStrike = (m: Monster, ref: Ref, dmg: number, melee?: boolean) => {
    out.push({ ref, dmg });
    strike(m, ref, dmg, melee);
  };
  return out;
}
/** Two of one haunt, paired and up to their first run: its warning just laid at a player who stands still `dx` east. */
function warned(dx = 2) {
  const s = setup(YOKE, dx, 2);
  const [a, b] = s.herd;
  tick(s.g, 1.1);
  a.target = 'player';
  for (let t = 0; t < 8 && !a.chain; t += 0.02) tick(s.g, 0.02);
  expect(a.chain).toBeDefined();
  return { ...s, a, b, C: a.chain! };
}
/** The tile the middle of the chain passes `along` tiles from where its run begins. */
const trunk = (g: Game, C: { x0: number; y0: number; ux: number; uy: number }, along: number) => {
  const w = g.world as World;
  w.solid[w.idx(Math.floor(C.x0 + C.ux * along), Math.floor(C.y0 + C.uy * along))] = 1;
};

describe('the yoked (src/game/wild/yoked.ts)', () => {
  it('two of one haunt pair for life; one alone, or one of another haunt, is an ordinary beast that never runs', () => {
    const { g, herd } = setup(YOKE, 9, 3);
    const [a, b, c] = herd;
    c.spawner = 4;
    tick(g, 1.1);
    expect([a.mate, b.mate, c.mate]).toEqual([b.id, a.id, undefined]);
    // the lone one takes its quarry like any other
    const lone = setup(YOKE, 1);
    lone.m.target = 'player';
    const hp = lone.g.p.hp;
    tick(lone.g, 20);
    expect([lone.m.chain, lone.m.chainAt, lone.m.mate]).toEqual([undefined, undefined, undefined]);
    expect(lone.g.p.hp).toBeLessThan(hp);
    // its fellow comes: from then on they are a pair
    const late = spawnRealm2(lone.g, YOKE, lone.x - 2, lone.y);
    late.spawner = 3;
    tick(lone.g, 1.1);
    expect([lone.m.mate, late.mate]).toEqual([late.id, lone.m.id]);
  });

  it('a rock where the straight run would begin turns it, and does not call it off', () => {
    const { g, herd: [a, b], C } = warned();
    const { x: tx, y: ty } = g.p;
    trunk(g, C, 0);
    trunk(g, C, 1.5);
    const D = planRun(g, a, b, tx, ty)!;
    expect(D).not.toBeNull();
    expect(D.ux * C.ux + D.uy * C.uy).toBeLessThan(0.95);
    expect(inChain(D, tx, ty)).toBe(true);
  });

  it('a blow on one is a quarry for both', () => {
    const { g, herd } = setup(YOKE, 9, 2);
    tick(g, 1.1);
    expect(herd.map((q) => q.target)).toEqual([null, null]);
    g.hitMonster(herd[1], 10, 'player');
    expect(herd.map((q) => q.target)).toEqual(['player', 'player']);
  });

  it('the run: they part to either side in CHAIN_WIND, then the chain sweeps whoever stands in its way, once, for CHAIN_MUL blows', () => {
    const { g, a, b, C } = warned();
    expect(b.chain).toBe(C);
    expect([C.wind, C.at, C.lead]).toEqual([CHAIN_WIND, 0, a.id]);
    expect(C.off).toBeCloseTo(g.now + CHAIN_WIND, 1);
    expect(inChain(C, g.p.x, g.p.y)).toBe(true);
    expect(hazardMonsters(g)).toEqual(expect.arrayContaining([a, b]));
    expect(chainWindup(g.now, a)).toBeLessThan(0.05);
    const hit = marks(g);
    tick(g, CHAIN_WIND - 0.04);
    expect(hit).toEqual([]);
    expect(gap(a, b)).toBeCloseTo(CHAIN_WIDE, 0);
    tick(g, 0.1);
    expect(chainWindup(g.now, a)).toBe(-1);
    let wide = [Infinity, 0];
    tick(g, CHAIN_LONG / CHAIN_SPEED + 0.2, () => a.chain && (wide = [Math.min(wide[0], gap(a, b)), Math.max(wide[1], gap(a, b))]));
    expect(wide[0]).toBeCloseTo(CHAIN_WIDE, 6);
    expect(wide[1]).toBeCloseTo(CHAIN_WIDE, 6);
    expect(hit).toEqual([{ ref: 'player', dmg: a.dmg * CHAIN_MUL }]);
    expect([a.chain, b.chain, a.sprawlUntil, floats(g, 'Swept off your feet!')]).toEqual([undefined, undefined, undefined, 1]);
    // the next one is not before CHAIN_CD
    const next = a.chainAt! - g.now;
    expect(next).toBeGreaterThan(CHAIN_CD - 0.5);
    expect(next).toBeLessThanOrEqual(CHAIN_CD);
  });

  it('the first run comes CHAIN_FIRST into a fight', () => {
    const { g, herd } = setup(YOKE, 9, 2);
    tick(g, 1.1);
    g.p.x = herd[0].x + 1;
    g.p.y = herd[0].y;
    herd[0].target = 'player';
    tick(g, CHAIN_FIRST - 0.1);
    expect(herd[0].chain).toBeUndefined();
    tick(g, 0.2);
    expect(herd[0].chain).toBeDefined();
  });

  it('everybody in the lane is swept, each once; whoever stands beside it is not', () => {
    const { g, a, C } = warned();
    const add = (name: string, x: number, y: number) => {
      const ch = newGame(name, 9).player;
      Object.assign(ch, { x, y, hp: 1e9 });
      ch.xp.combat = xpForLevel(60);
      return g.addActor(name.toLowerCase(), `p:${name}`, ch);
    };
    const at = (along: number, side: number): [number, number] => [C.x0 + C.ux * along - C.uy * side, C.y0 + C.uy * along + C.ux * side];
    add('Bryn', ...at(5, 1.5));
    add('Aud', ...at(4, CHAIN_WIDE / 2 + 0.6));
    const ag = g.s.agents[0];
    const [x, y] = at(4, -1);
    Object.assign(ag, { online: true, x, y, hp: 1e9 });
    const hit = marks(g);
    tick(g, CHAIN_WIND + CHAIN_LONG / CHAIN_SPEED + 0.2);
    expect(a.chain).toBeUndefined();
    expect(hit.map((h) => h.ref).sort()).toEqual(['p:Bryn', 'player', ag.id].sort());
  });

  it('something solid under the chain stops it dead: whoever is past it is spared, both lie sprawling and take SNAG_MUL', () => {
    const { g, a, b, C } = warned();
    trunk(g, C, 1.6);
    const hit = marks(g);
    expect(behaviorTakenMul(g, a, 'player')).toBe(1);
    tick(g, CHAIN_WIND + 0.4);
    expect([a.chain, b.chain, hit.length]).toEqual([undefined, undefined, 0]);
    expect([sprawling(g.now, a), sprawling(g.now, b), floats(g, 'Sprawling!')]).toEqual([true, true, 2]);
    expect([behaviorTakenMul(g, a, 'player'), behaviorTakenMul(g, b, 'player')]).toEqual([SNAG_MUL, SNAG_MUL]);
    // they neither move nor strike while they lie
    const [ax, bx, hp] = [a.x, b.x, g.p.hp];
    g.p.x = a.x + 0.8;
    g.p.y = a.y;
    tick(g, SNAG_DOWN - 0.6);
    expect([a.x, b.x]).toEqual([ax, bx]);
    expect(g.p.hp).toBeGreaterThanOrEqual(hp);
    tick(g, 0.7);
    expect([sprawling(g.now, a), behaviorTakenMul(g, a, 'player')]).toEqual([false, 1]);
    tick(g, 3);
    expect(g.p.hp).toBeLessThan(hp);
  });

  it('a run that meets nobody only winds them', () => {
    const { g, a, b, C } = warned();
    const hit = marks(g);
    let up = 0;
    tick(g, CHAIN_WIND + CHAIN_LONG / CHAIN_SPEED + 0.1, () => {
      g.p.x = C.x0 - C.uy * 4;
      g.p.y = C.y0 + C.ux * 4;
      if (a.chain) up = g.now;
    });
    expect([hit.length, a.chain, a.sprawlUntil]).toEqual([0, undefined, undefined]);
    for (const m of [a, b]) expect(m.windedUntil! - up).toBeCloseTo(MISS_DOWN, 1);
  });

  it('a player on foot who starts within half a second of the warning is clear before they run', () => {
    const { g, C } = warned();
    const hit = marks(g);
    let t = 0;
    tick(g, CHAIN_WIND + 1.5, () => {
      if ((t += 0.02) < 0.5 || !inChain(C, g.p.x, g.p.y, 0.2)) return;
      g.p.x -= C.uy * 4.4 * 0.02;
      g.p.y += C.ux * 4.4 * 0.02;
    });
    expect(hit).toEqual([]);
  });

  it('an adventurer who sees it steps out by the nearer side', () => {
    const { g, C } = warned();
    const who = { id: 'a', x: g.p.x - C.uy * 0.4, y: g.p.y + C.ux * 0.4 };
    tick(g, CHAIN_WIND - 0.05, () => void sidestep(g, who, 4, 0.02, 1));
    expect(inChain(C, who.x, who.y)).toBe(false);
    expect((who.y - C.y0) * C.ux - (who.x - C.x0) * C.uy).toBeGreaterThan(CHAIN_WIDE / 2);
  });

  it('one dead, the other drags the chain: slow for good, no run ever, and it takes no new fellow', () => {
    const { g, a, b } = warned();
    g.killMonster(a, 'player');
    expect([b.mate, b.chain, b.chainAt, b.slowPct, floats(g, 'drags the chain')]).toEqual([-1, undefined, undefined, WIDOW_SLOW, 1]);
    const c = spawnRealm2(g, YOKE, b.x + 1, b.y);
    c.spawner = b.spawner;
    c.hp = c.maxHp = 1e7;
    b.target = c.target = 'player';
    let ran = false;
    tick(g, 30, () => (ran ||= !!b.chain || !!c.chain));
    expect([ran, b.mate, c.mate]).toEqual([false, -1, undefined]);
    // another's slow wears off, the chain does not
    b.slowPct = 10;
    b.slowUntil = g.now + 0.5;
    tick(g, 0.6);
    expect([b.slowPct, b.slowUntil! > g.now + 1000]).toEqual([WIDOW_SLOW, true]);
    // a weaker slow never makes it faster; a stronger one holds for its time
    b.slowPct = 10;
    b.slowUntil = g.now + 5;
    tick(g, 0.1);
    expect(b.slowPct).toBe(WIDOW_SLOW);
    b.slowPct = 60;
    b.slowUntil = g.now + 0.5;
    tick(g, 0.2);
    expect(b.slowPct).toBe(60);
    tick(g, 0.6);
    expect(b.slowPct).toBe(WIDOW_SLOW);
    // two newcomers do find each other, beside it
    const d = spawnRealm2(g, YOKE, b.x - 1, b.y);
    d.spawner = b.spawner;
    tick(g, 1.1);
    expect([c.mate, d.mate, b.mate]).toEqual([d.id, c.id, -1]);
  });

  it('one gone with its part of the land, not dead: the other is as it was before they met', () => {
    const { g, a, b } = warned();
    g.monsters = g.monsters.filter((q) => q !== a);
    tick(g, 0.04);
    expect([b.mate, b.chain, b.slowUntil]).toEqual([undefined, undefined, undefined]);
  });

  it('they hold to their home and stay out of safe places, on a run too', () => {
    // far from home when the run is due: a line only as long as their leash
    const { g, a, b } = setup2(-9);
    let far = 0;
    const ran = { n: 0 };
    tick(g, 40, () => {
      g.p.x = Math.min(a.homeX + 11, Math.max(a.x, b.x) + 1);
      if (a.chain && a.chain.at > 0) {
        ran.n++;
        far = Math.max(far, gap(a, { x: a.homeX, y: a.homeY }), gap(b, { x: b.homeX, y: b.homeY }));
      }
    });
    expect(ran.n).toBeGreaterThan(0);
    expect(far).toBeLessThanOrEqual(LEASH_R);
    // whoever is somewhere safe is let go: no run is laid there, and none reaches in
    const s = warned();
    const hit = marks(s.g);
    s.g.world.safeAt = (x: number) => x > s.C.x0 + 1.5;
    tick(s.g, 20);
    expect(hit).toEqual([]);
    expect([s.a.chain, s.a.target]).toEqual([undefined, null]);
  });

  it('an elite pairs with a plain one: its runs come at its own pace', () => {
    const { g, herd } = setup(YOKE, 2, 2);
    applyElite(herd[0], ['swift'], 'Test');
    tick(g, 1.1);
    expect(herd[0].mate).toBe(herd[1].id);
    herd[0].target = 'player';
    for (let t = 0; t < 10 && !herd[0].chain; t += 0.02) tick(g, 0.02);
    for (let t = 0; t < 5 && herd[0].chain; t += 0.02) tick(g, 0.02);
    expect(herd[0].elite!.atkMul).toBeLessThan(1);
    expect(herd[0].chainAt! - g.now).toBeCloseTo(CHAIN_CD * herd[0].elite!.atkMul, 5);
  });

  it('over the wire the page holds the pair, its lane and its fall as the server does', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yoke-'));
    const o = await open(dir, { folk: 0 });
    try {
      const h = o.host;
      const g = h.game;
      await h.join(WICK, 'Wick');
      const ref = g.roster[0].ref;
      const at = g.world.approachTile(856, 931, 858, 931)!;
      put(h, WICK, at[0], at[1]);
      for (let k = 0; k < 30; k++) h.tick();
      g.world.walkable = () => true; // (open ground, whichever way their lane lies)
      g.monsters = [];
      put(h, WICK, at[0], at[1]);
      const pair = [0, 1].map((k) => {
        const m = spawnRealm2(g, YOKE, at[0] - 1 - k, at[1] + 0.5);
        m.spawner = 3;
        m.hp = m.maxHp = 1e8;
        return m;
      });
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
      const { step } = bindGame(page, v, { send: () => {} });
      const seen = (m: Monster) => page.monsters.find((q) => q.id === m.id)!;
      let laid = 0;
      let ran = 0;
      for (let f = 0; f < 200 && !(ran && !pair[0].chain); f++) {
        as(h, WICK, () => {
          g.p.hp = g.stats.maxHp = 1e6;
          g.path = [];
          [g.p.x, g.p.y] = [at[0] + 0.5, at[1] + 0.5];
        });
        if (f > 12) pair[0].target ??= ref;
        g.monsters = [...pair];
        const d = vw.frame(2);
        clk += 0.1;
        wire('d', d);
        step(0.1);
        const C = pair[0].chain;
        for (const m of pair) {
          expect(seen(m).mate).toBe(m.mate);
          expect(!!seen(m).chain).toBe(!!m.chain);
          if (!C) continue;
          const { at: along, hit: _h, ...lane } = seen(m).chain!;
          const { at: truth, hit: _t, ...was } = C;
          for (const k of Object.keys(was) as (keyof typeof was)[]) expect(lane[k]).toBeCloseTo(was[k], 1);
          expect(Math.abs(along - truth)).toBeLessThan(CHAIN_SPEED * 0.25);
        }
        if (C) (laid++, C.at > 0 && ran++);
      }
      expect([laid > 5, ran > 3]).toEqual([true, true]);
      expect(seen(pair[0]).chainAt).toBeUndefined(); // (the server's own reckoning: not the page's matter)
      for (const m of pair) m.sprawlUntil = g.now + 3;
      wire('d', vw.frame(1));
      step(0.05);
      for (const m of pair) expect(sprawling(page.now, seen(m))).toBe(true);
      g.killMonster(pair[0], ref);
      wire('d', vw.frame(1));
      step(0.05);
      expect(seen(pair[1]).mate).toBe(-1);
    } finally {
      await o.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

/** A pair already on the player, with the player `dx` tiles from the first. */
function setup2(dx: number) {
  const s = setup(YOKE, dx, 2);
  const [a, b] = s.herd;
  tick(s.g, 1.1);
  a.target = 'player';
  return { ...s, a, b };
}
