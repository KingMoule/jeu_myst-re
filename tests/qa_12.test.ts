// QA12: hunt on v0.200.1-v0.203.0: the buyers' chat lines (chat9), land B's Reedback Snapper (shellup) and Gristlejaw
// (lunge), the `bounty` sound cue on the wire. Headless; Date.now pinned, no timing asserts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game, type Monster } from '../src/game/game';
import { migrate, newGame, saveJson } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { LUNGE_FIRST, LUNGE_WIND, SHELL_TIME, SNAP_EVERY, burrowed, hazardMonsters, inRipples, inSnapRing, shellShut } from '../src/game/behaviors';
import { spawnRealm2 } from '../src/game/regionals';
import { BUY_AGENT_GAP, BUY_GAP } from '../src/game/chatdirector';
import { FORWARD_EVENTS, monsterExtra } from '../src/game/realm/wire';
import { T, World } from '../src/game/world';

const SEED = 1212;
const FIXED = Date.UTC(2026, 11, 20, 12);
beforeEach(() => void vi.spyOn(Date, 'now').mockReturnValue(FIXED));
afterEach(() => vi.restoreAllMocks());

function wildSpot(g: Game): [number, number] {
  const w = g.world as World;
  const ground = (x: number, y: number) => {
    const t = w.tile(x, y);
    return t !== T.WATER && t !== T.DEEP && t !== T.WALL && t !== T.LAVA && !w.safeAt(x, y) && w.zoneAt(x, y) === 1;
  };
  for (const sp of w.spawners) {
    if (w.zoneAt(sp.x, sp.y) !== 1) continue;
    let ok = true;
    for (let dy = -4; dy <= 4 && ok; dy++) for (let dx = -6; dx <= 6 && ok; dx++) ok = ground(sp.x + dx, sp.y + dy);
    if (!ok) continue;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -6; dx <= 6; dx++) w.solid[w.idx(sp.x + dx, sp.y + dy)] = 0;
    return [sp.x + 0.5, sp.y + 0.5];
  }
  throw new Error('no open spot');
}

function arena(id: string, dx = 3) {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  for (const a of g.s.agents) a.online = false;
  const home = [g.p.x, g.p.y] as const;
  const [x, y] = wildSpot(g);
  g.p.x = x + dx;
  g.p.y = y;
  g.p.hp = 1e9;
  g.p.xp.combat = xpForLevel(60);
  g.quietGround = () => false;
  const m = spawnRealm2(g, id, x, y);
  m.target = 'player';
  m.hp = m.maxHp = 1e7;
  const strikes: number[] = [];
  const strike = g.monsterStrike.bind(g);
  g.monsterStrike = (mm, ref, dmg, melee = true) => {
    strikes.push(dmg);
    strike(mm, ref, dmg, melee);
  };
  const floats: string[] = [];
  const float = g.floatSeen.bind(g);
  g.floatSeen = ((...a: Parameters<Game['floatSeen']>) => {
    floats.push(String(a[2]));
    return float(...a);
  }) as Game['floatSeen'];
  return { g, m, x, y, strikes, floats, home };
}

function tick(g: Game, secs: number, dt = 0.02) {
  for (let t = 0; t < secs - 1e-9; t += dt) {
    g.s.time += dt;
    g.updateMonsters(dt);
  }
}

const shut = (g: Game, m: Monster) => {
  m.hp = m.maxHp;
  for (let k = 0; k < 3; k++) g.hitMonster(m, m.maxHp / 10, 'player');
};

describe('QA12: Gristlejaw (lunge) edge cases', () => {
  it('its quarry leaves mid wind-up: it surfaces at once, struck again, no burst, no ripples left', () => {
    const { g, m, strikes } = arena('gristlejaw');
    tick(g, LUNGE_FIRST + 0.05);
    expect(burrowed(m)).toBe(true);
    const spot = [m.lungeX!, m.lungeY!] as const;
    m.target = null; // the quarry is gone (left the realm, or the fight dropped)
    tick(g, 0.1);
    expect(burrowed(m)).toBe(false);
    expect(m.lungeOff).toBeUndefined();
    expect(inRipples(g, spot[0], spot[1])).toBe(false);
    const hp = m.hp;
    g.hitMonster(m, 1000, 'player');
    expect(m.hp).toBeLessThan(hp);
    // (struck, it takes up the fight again: a fresh count, so no dive for LUNGE_FIRST and no burst at the old spot)
    tick(g, LUNGE_FIRST - 0.1);
    expect(strikes.length).toBe(0);
    expect(burrowed(m)).toBe(false);
  });

  it('its quarry is off to town mid wind-up: the dive is dropped, it surfaces where it sank', () => {
    const { g, m, strikes, home } = arena('gristlejaw');
    tick(g, LUNGE_FIRST + 0.05);
    expect(burrowed(m)).toBe(true);
    expect(g.world.safeAt(home[0], home[1])).toBe(true);
    const [sx, sy] = [m.x, m.y];
    const spot = [m.lungeX!, m.lungeY!] as const;
    // the quarry is carried off to town (a death, a recall): no burst at its old spot
    g.p.x = home[0];
    g.p.y = home[1];
    tick(g, LUNGE_WIND + 0.2);
    expect(strikes.length).toBe(0);
    expect(burrowed(m)).toBe(false);
    expect(m.lungeOff).toBeUndefined();
    expect(inRipples(g, spot[0], spot[1])).toBe(false);
    // (it may have begun its walk home, but it never leapt to the spot)
    expect(Math.hypot(m.x - sx, m.y - sy)).toBeLessThan(1);
    expect(Math.hypot(m.x - spot[0], m.y - spot[1])).toBeGreaterThan(1);
    for (let k = 0; k < 20; k++) tick(g, 1);
    expect(burrowed(m)).toBe(false);
    expect(Number.isFinite(m.x) && Number.isFinite(m.y)).toBe(true);
  });

  it('a lunger taken away while under leaves no ghost ripples (stale hazard)', () => {
    const { g, m } = arena('gristlejaw');
    tick(g, LUNGE_FIRST + 0.05);
    const [sx, sy] = [m.lungeX!, m.lungeY!];
    m.dead = true; // a despawn (its spawner gone) or any death while under: it never ticks again
    g.monsters = g.monsters.filter((x) => !x.dead);
    g.s.time += LUNGE_WIND + 5;
    expect(inRipples(g, sx, sy)).toBe(false);
  });
});

describe('QA12: the Reedback Snapper (shellup) edge cases', () => {
  it('a blow that kills it on the count does not shut a shell on a corpse (no float, no snap ring)', () => {
    const { g, m, floats } = arena('reedback_snapper', 1);
    for (let n = 1; n < SNAP_EVERY; n++) {
      shut(g, m);
      tick(g, SHELL_TIME + 0.1);
    }
    g.hitMonster(m, m.maxHp / 10, 'player');
    g.hitMonster(m, m.maxHp / 10, 'player');
    const before = floats.filter((f) => f.startsWith('shell shut')).length;
    m.hp = 1;
    g.hitMonster(m, m.maxHp / 10, 'player');
    expect(m.dead).toBe(true);
    expect(floats.filter((f) => f.startsWith('shell shut')).length).toBe(before);
    expect(inSnapRing(g, m.x, m.y)).toBe(false);
  });

  it('its quarry leaves while the shell is shut: it opens at once, and a later snap never hits', () => {
    const { g, m, strikes } = arena('reedback_snapper', 1);
    for (let n = 1; n < SNAP_EVERY; n++) {
      shut(g, m);
      tick(g, SHELL_TIME + 0.1);
    }
    shut(g, m);
    expect(m.shellSnap).toBe(true);
    m.target = null;
    tick(g, 0.1);
    expect(shellShut(g.now, m)).toBe(false);
    expect(m.shellSnap).toBeUndefined();
    tick(g, SHELL_TIME + 1);
    expect(strikes.length).toBe(0);
    // a fresh fight counts afresh: its first shutting does not snap
    m.target = 'player';
    shut(g, m);
    expect(m.shellSnap).toBeFalsy();
  });
});

describe('QA12: saves and the wire mid-behaviour', () => {
  it('a save taken mid lunge and mid shell carries none of it; the reload runs; the wire sends the state as JSON', () => {
    const a = arena('gristlejaw');
    tick(a.g, LUNGE_FIRST + 0.05);
    const b = arena('reedback_snapper', 1);
    shut(b.g, b.m);
    for (const { g, m } of [a, b]) {
      const ex = monsterExtra(m)!;
      expect(ex).toBeTruthy();
      expect(JSON.parse(JSON.stringify(ex))).toEqual(ex);
      if (m.def.id === 'gristlejaw') expect(Object.keys(ex)).toEqual(expect.arrayContaining(['lungeOff', 'lungeX', 'lungeY', 'burrowUntil']));
      else expect(Object.keys(ex)).toEqual(expect.arrayContaining(['shellUntil']));
      const json = saveJson(g.s);
      expect(json).not.toMatch(/lungeOff|shellUntil|shellLost|shellCreaked|burrowUntil/);
      const back = new Game(migrate(JSON.parse(json)), SEED);
      for (let k = 0; k < 200; k++) back.update(0.05);
      expect(back.monsters.some((x) => x.def.realm === 'realm2')).toBe(false);
    }
    expect(FORWARD_EVENTS).toContain('bounty');
  });

  it('a damaged save (junk beliefs, missing lastChat) never throws on a fill or puts NaN or a slot into a line', () => {
    const s = newGame('Hero', SEED);
    const raw = JSON.parse(saveJson(s)) as any;
    for (const [i, a] of (raw.agents as any[]).entries()) {
      if (i % 3 === 0) delete a.lastChat;
      if (i % 3 === 1) a.beliefs = { ...a.beliefs, ore_copper: 'x', log_pine: null };
    }
    const g = new Game(migrate(raw), SEED);
    const lines: string[] = [];
    g.on('chat', (c: any) => lines.push(String(c?.text ?? '')));
    for (const a of g.s.agents.slice(0, 6)) {
      a.online = true;
      a.x = g.p.x + 1;
      a.y = g.p.y;
    }
    const sim = g.sim as any;
    expect(() => {
      for (const a of g.s.agents.slice(0, 6)) {
        sim.onTrade('ore_copper', 3, 2, a.id, g.s.agents[10].id);
        sim.onTrade('log_pine', 50, 4, a.id, g.s.agents[11].id);
      }
      for (let k = 0; k < 600; k++) g.update(0.1);
    }).not.toThrow();
    for (const l of lines) {
      expect(l).not.toMatch(/NaN|undefined|\{item\}|\{gold\}|\{each\}|\{worth\}/);
    }
  });
});

describe('QA12: buyer lines: budgets, catch-up, rng neutrality', () => {
  function town(seed: number) {
    const g = new Game(newGame('Hero', seed), seed);
    const said: { id: string; t: number; x: number; y: number }[] = [];
    const bought = g.sim.director.bought.bind(g.sim.director);
    g.sim.director.bought = (cause, a, ...rest) => {
      const ok = bought(cause, a, ...rest);
      if (ok) said.push({ id: a.id, t: g.now, x: a.x, y: a.y });
      return ok;
    };
    return { g, said };
  }

  it('over 20 min of play every buyer waits BUY_AGENT_GAP and lines are deterministic', () => {
    const run = () => {
      const { g, said } = town(SEED);
      for (let k = 0; k < 12000; k++) g.update(0.1);
      return { said, chat: g.chat.map((c) => `${c.from}|${c.text}`) };
    };
    const A = run();
    const B = run();
    expect(B.chat).toEqual(A.chat);
    expect(B.said).toEqual(A.said);
    const last = new Map<string, number>();
    for (const s of A.said) {
      if (last.has(s.id)) expect(s.t - last.get(s.id)!).toBeGreaterThanOrEqual(BUY_AGENT_GAP - 1e-6);
      last.set(s.id, s.t);
    }
    expect(BUY_GAP).toBeGreaterThan(0);
  });

  it('buyer lines never move the sim: muting them leaves every adventurer where it was', () => {
    const snap = (g: Game) => JSON.stringify(g.s.agents.map((a) => [a.id, a.gold, Math.round(a.x * 100), Math.round(a.y * 100), a.lastChat]));
    const run = (mute: boolean) => {
      const g = new Game(newGame('Hero', SEED), SEED);
      if (mute) g.sim.director.bought = () => false;
      for (let k = 0; k < 6000; k++) g.update(0.1);
      return { s: snap(g), r: g.sim.r.state, buys: g.sim.director.buyLines };
    };
    const on = run(false);
    const off = run(true);
    expect(on.s).toBe(off.s);
    expect(on.r).toBe(off.r);
  });

  it('a catch-up with land B kinds mid-trick nearby: silent buyers, no throw, the fight resumes cleanly', () => {
    const { g, m } = arena('gristlejaw');
    const snapper = spawnRealm2(g, 'reedback_snapper', m.x + 2, m.y);
    snapper.target = 'player';
    tick(g, LUNGE_FIRST + 0.05);
    shut(g, snapper);
    for (const a of g.s.agents.slice(0, 20)) a.online = true;
    const buys = g.sim.director.buyLines;
    const chatLen = g.chat.length;
    expect(() => g.sim.catchUp(3 * 3600, { step: 600 })).not.toThrow();
    expect(g.sim.director.buyLines).toBe(buys);
    expect(g.chat.length).toBeGreaterThanOrEqual(chatLen);
    expect(() => {
      for (let k = 0; k < 400; k++) g.update(0.05);
    }).not.toThrow();
    for (const x of [m, snapper]) {
      if (x.dead) continue;
      expect(Number.isFinite(x.hp)).toBe(true);
      // never stuck under or shut for good
      expect(x.lungeOff === undefined || x.lungeOff > g.now - 0.1).toBe(true);
      expect(x.shellUntil === undefined || x.shellUntil > g.now - 0.1).toBe(true);
    }
    expect(hazardMonsters(g).every((x) => !x.dead || x.lungeOff === undefined)).toBe(true);
  });
});
