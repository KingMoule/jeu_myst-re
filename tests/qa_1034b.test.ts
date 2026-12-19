import { describe, expect, it } from 'vitest';
import { PLAYER_TALK } from '../src/data/chatbank';
import { xpForLevel } from '../src/data/skills';
import { SWEEP_FIRST, SWEEP_RANGE, THORN_FIRST, THORN_WIND, inArc, thornCoat } from '../src/game/behaviors';
import { ChatDirector, PLAYER_GAP, PLAYER_QUIET, type ChatHost } from '../src/game/chatdirector';
import { Game } from '../src/game/game';
import { spawnRealm2 } from '../src/game/regionals';
import { exportSave, importSave, newGame, WORLD_SEED } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { skillPctLabel, skillXpLine } from '../src/ui/skillrow';
import type { World } from '../src/game/world';

const SEED = 5151;
const game = () => {
  const g = new Game(newGame('T', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  for (const a of g.s.agents) a.online = false;
  return g;
};
const walkable = (g: Game) => {
  for (let r = 3; r < 200; r++)
    for (let dx = -r; dx <= r; dx += 3) {
      const x = 400 + dx, y = 400 + r;
      if (!(g.world as World).solid[g.world.idx(x, y)] && !g.world.safeAt(x, y)) return [x + 0.5, y + 0.5] as const;
    }
  throw new Error('no ground');
};
function tick(g: Game, secs: number, dt = 0.02) {
  for (let t = 0; t < secs; t += dt) {
    g.s.time += dt;
    g.updateMonsters(dt);
  }
}

function host() {
  const q: { from: string; text: string; delay: number }[] = [];
  let i = 0;
  const h = { t: 0, quiet: false, get now() { return this.t; }, pick: <T,>(a: T[]) => a[i++ % a.length], range: (a: number) => a, chance: () => true, queue: (from: string, text: string, delay: number) => q.push({ from, text, delay }) };
  return { h: h as unknown as ChatHost & { t: number; quiet: boolean }, q };
}
const ag = (name: string, x = 10, y = 10) => ({ name, x, y, online: true, lastChat: -999, personality: 'casual' }) as unknown as AgentState;

describe('QA 1034b: chat7 about the player', () => {
  it('every PLAYER_TALK line only uses its declared slots (+{a}), so nothing reaches chat as a raw {slot}', () => {
    for (const [cause, bank] of Object.entries(PLAYER_TALK)) {
      const ok = new Set([...bank.slots, 'a', 'p']);
      const lines = [...Object.values(bank.open).flat(), ...Object.values(bank.byPers).flat(), ...Object.values(bank.answer).flat()];
      for (const l of lines) for (const m of l.matchAll(/\{(\w+)\}/g)) expect(ok.has(m[1]), `${cause}: ${l}`).toBe(true);
    }
  });

  it('budgets: one thread per area per PLAYER_GAP, quiet speakers stay out, NaN positions never throw or speak twice', () => {
    const { h, q } = host();
    const d = new ChatDirector(h);
    const a = ag('A'), b = ag('B'), c = ag('C');
    expect(d.aboutPlayer('level', 10, 10, a, 'plain', b, 'plain', { p: 'Me', skill: 'Mining', lvl: 5 })).toBe(true);
    expect(q.length).toBe(2);
    expect(q[0].text).not.toMatch(/\{/);
    h.t = 3;
    expect(d.aboutPlayer('level', 10, 10, c, 'plain', null, 'plain', { p: 'Me', skill: 'x', lvl: 5 })).toBe(false); // area gap
    h.t = PLAYER_GAP + 1;
    expect(d.aboutPlayer('level', 10, 10, a, 'plain', null, 'plain', {})).toBe(true); // A spoke > QUIET ago
    h.t += 1;
    expect(d.aboutPlayer('level', 500, 500, a, 'plain', null, 'plain', {})).toBe(false); // A still quiet elsewhere
    h.t += PLAYER_QUIET + 40;
    const n = q.length;
    d.aboutPlayer('drop', NaN, NaN, c, 'cold', null, 'plain', { item: 'x', rarity: 'rare' });
    d.aboutPlayer('drop', NaN, NaN, ag('D'), 'cold', null, 'plain', { item: 'x', rarity: 'rare' });
    expect(q.length - n).toBeLessThanOrEqual(2);
    h.quiet = true;
    h.t += 1000;
    const m = q.length;
    expect(d.aboutPlayer('elite', 1, 1, ag('Z', 1, 1), 'fond', null, 'plain', {})).toBe(false);
    expect(q.length).toBe(m);
  });

  it('many adventurers around the player, many events: at most one thread per PLAYER_GAP, never over the gap', () => {
    const g = new Game(newGame('Crowd', WORLD_SEED), WORLD_SEED);
    for (const a of g.s.agents) {
      a.online = true; a.hp = Math.max(1, a.hp); a.x = g.p.x + 1; a.y = g.p.y + 1; a.lastChat = -999;
    }
    (g.sim as unknown as { quiet: boolean }).quiet = false;
    const sim = g.sim as unknown as { reactToPlayerLevel(s: string, l: number): void; reactToPlayerDrop(it: unknown): void };
    const before = g.sim.director.playerThreads;
    for (let i = 0; i < 400; i++) {
      g.s.time += 0.5;
      sim.reactToPlayerLevel('mining', 10);
    }
    const threads = g.sim.director.playerThreads - before;
    expect(threads).toBeGreaterThan(0);
    expect(threads).toBeLessThanOrEqual(Math.ceil(200 / PLAYER_GAP) + 1);
  });

  it('offline catch-up is silent about the player and deterministic', () => {
    const run = () => {
      const g = new Game(newGame('Off', WORLD_SEED), WORLD_SEED);
      const before = g.chat.length;
      g.sim.catchUp(6 * 3600);
      return { chat: (g.chat.length) - before, threads: g.sim.director.playerThreads, gold: g.s.agents.map((a) => Math.round(a.gold)).join(',') };
    };
    const a = run(), b = run();
    expect(a).toEqual(b);
    expect(a.threads).toBe(0);
  });
});

describe('QA 1034b: land E in edge cases', () => {
  it('the stag does not sweep a quarry standing in town (safe ground)', () => {
    const g = game();
    const st = g.world.stations[0];
    const m = spawnRealm2(g, 'hollin_stag', st.x + 0.5, st.y + 0.5, 20);
    g.p.x = st.x + 1.5; g.p.y = st.y + 0.5; g.p.hp = 1e9;
    m.target = 'player';
    expect(g.world.safeAt(st.x + 0.5, st.y + 0.5)).toBe(true);
    tick(g, SWEEP_FIRST * 3);
    expect(m.sweep).toBeUndefined();
    expect(g.p.hp).toBe(1e9);
  });

  it('thorns: the player dying mid-coat leaves no stale coat or NaN hp, and a respawned fight starts clean', () => {
    const g = game();
    const [x, y] = walkable(g);
    const m = spawnRealm2(g, 'hackthorn', x, y, 30);
    g.p.x = x + 1; g.p.y = y; g.p.hp = 1e9;
    m.target = 'player';
    g.quietGround = () => false;
    tick(g, THORN_FIRST + THORN_WIND + 0.3);
    expect(thornCoat(g.now, m)).toBe(true);
    g.p.hp = 1;
    for (let i = 0; i < 20; i++) { g.monsterStrike(m, 'player', 5, false); g.hitMonster?.(m, 1, 'player'); }
    expect(Number.isFinite(g.p.hp)).toBe(true);
    m.target = null;
    tick(g, 0.1);
    expect(m.thornUntil).toBeUndefined();
    expect(m.thornPricked).toBeUndefined();
    expect(thornCoat(g.now, m)).toBe(false);
  });

  it('NaN / negative geometry never lights or hits an arc', () => {
    const S = { x: 0, y: 0, a: 0, r: 3, half: 1, off: 1, hit: [] as string[] };
    expect(inArc(S as never, NaN, 0)).toBe(false);
    expect(inArc(S as never, 1, NaN)).toBe(false);
    expect(inArc(S as never, -1, 0)).toBe(false);
    expect(SWEEP_RANGE).toBeGreaterThan(0);
  });

  it('save/load round trip in the middle of a land E fight, then more play: stays finite', () => {
    const g = game();
    const [x, y] = walkable(g);
    g.p.xp.combat = xpForLevel(40);
    const s = spawnRealm2(g, 'hollin_stag', x, y, 20);
    const t = spawnRealm2(g, 'hackthorn', x + 3, y, 30);
    g.p.x = x + 1.5; g.p.y = y; g.p.hp = 1e9;
    s.target = 'player'; t.target = 'player';
    g.quietGround = () => false;
    tick(g, 5);
    const g2 = new Game(importSave(exportSave(g.s)), WORLD_SEED);
    for (let i = 0; i < 300; i++) g2.update(1 / 30);
    expect(Number.isFinite(g2.p.hp) && Number.isFinite(g2.p.x)).toBe(true);
    for (let i = 0; i < 300; i++) g.update(1 / 30);
    expect(Number.isFinite(g.p.hp)).toBe(true);
  });
});

describe('QA 1034b: skill rows', () => {
  it('labels survive NaN, negative, >1 and Infinity inputs', () => {
    const lp = (o: object) => ({ level: 5, cur: 10, need: 100, pct: 0.1, ...o });
    expect(skillPctLabel(lp({ pct: NaN }))).toBe('');
    expect(skillPctLabel(lp({ pct: Infinity }))).toBe('');
    expect(skillPctLabel(lp({ pct: -0.5 }))).toBe('0%');
    expect(skillPctLabel(lp({ pct: 5 }))).toBe('99%');
    expect(skillPctLabel(lp({ cur: -3 }))).toBe('');
    expect(skillPctLabel(lp({ need: 0 }))).toBe('max');
    expect(skillPctLabel(lp({ need: NaN, cur: NaN }))).toBe('max');
    const f = (n: number) => String(n);
    expect(skillXpLine(lp({ cur: 100, need: 100 }), f)).toContain('to level 6');
    expect(skillXpLine(lp({ need: 0 }), f)).toBe('Highest level reached.');
  });
});
