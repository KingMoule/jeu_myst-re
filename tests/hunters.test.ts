import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MONSTER } from '../src/data/monsters';
import { RESCUE_GAP, RESCUE_REF, hunterRuntime, huntersTick, riftRally } from '../src/game/hunters';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { xpForLevel } from '../src/data/skills';

const SEED = 4404;

function setup() {
  const g = new Game(newGame('Tess', SEED), SEED);
  g.monsters = [];
  g.invuln = 0;
  g.sim.r = new RNG(7);
  const c = g.world.camps.find((k) => k.zone === 1)!;
  // a spot in the wilds, away from the camp itself
  const t = g.world.randomTileInZone(g.r, 1, { x: c.x, y: c.y, rad: 12 })!;
  g.p.x = t[0] + 0.5;
  g.p.y = t[1] + 0.5;
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = 1e12;
  }
  return g;
}

function hero(g: Game, dx = 4): AgentState {
  const a = g.s.agents[0];
  a.online = true;
  a.toggleAt = 1e12;
  a.personality = 'hunter';
  a.xp.combat = xpForLevel(30);
  a.x = g.p.x + dx;
  a.y = g.p.y;
  a.task = { kind: 'gather', until: g.now + 1e6 };
  (a.bonds ??= {}).player = 40;
  // fresh runtime with the new level
  g.sim.rt.delete(a.id);
  a.hp = g.sim.stats(a).maxHp;
  return a;
}

function inTrouble(g: Game) {
  const m = g.spawnLoose(MONSTER['wolf'] ?? Object.values(MONSTER).find((d) => d.zone === 1 && !d.campOnly)!, 3, g.p.x + 1, g.p.y);
  m.target = 'player';
  g.p.hp = g.stats.maxHp * 0.2;
  g.lastHurt = g.now;
  return m;
}

/** Run the rescue check every second until someone answers (the willingness roll may say no a few times). */
function untilRescue(g: Game, a: AgentState, max = 80) {
  for (let i = 0; i < max && a.task.ref !== RESCUE_REF; i++) {
    g.s.time += 1;
    g.lastHurt = g.now;
    huntersTick(g, 1);
  }
}

describe('Adventurers x monsters', () => {
  it('a nearby able adventurer drops their chore to help a wounded player, and says so', () => {
    const g = setup();
    const a = hero(g);
    const m = inTrouble(g);
    const before = g.chat.length;
    untilRescue(g, a);
    expect(a.task.ref).toBe(RESCUE_REF);
    expect(a.task.kind).toBe('fight');
    expect(g.sim.rt.get(a.id)!.target).toBe(m);
    // the line is queued: let the sim deliver it
    g.s.time += 2;
    g.sim.update(0.01);
    expect(g.chat.slice(before).some((c) => c.from === a.name && c.text.length > 0)).toBe(true);
  });

  it('nobody comes when the player is healthy or the helper is a rival', () => {
    const g = setup();
    const a = hero(g);
    inTrouble(g);
    g.p.hp = g.stats.maxHp;
    untilRescue(g, a, 20);
    expect(a.task.ref).toBeUndefined();
    g.p.hp = g.stats.maxHp * 0.2;
    a.bonds!.player = -50;
    untilRescue(g, a, 20);
    expect(a.task.ref).toBeUndefined();
  });

  it('once the attackers are down the rescuer warms to the player, and rescues are rate-limited', () => {
    const g = setup();
    const a = hero(g);
    const m = inTrouble(g);
    untilRescue(g, a);
    expect(a.task.ref).toBe(RESCUE_REF);
    const bond = a.bonds!.player;
    // the rescuer reached the player's side and the attacker fell
    a.x = g.p.x + 1;
    huntersTick(g, 1);
    m.dead = true;
    m.hp = 0;
    huntersTick(g, 1);
    expect(a.task.ref).toBeUndefined();
    expect(a.bonds!.player).toBeGreaterThan(bond);
    expect(hunterRuntime(g).saved).toBe(1);
    // trouble again right away: the realm-wide gap holds
    a.task = { kind: 'gather', until: g.now + 1e6 };
    inTrouble(g);
    for (let i = 0; i < 20; i++) {
      g.lastHurt = g.now;
      huntersTick(g, 1);
    }
    expect(a.task.ref).toBeUndefined();
    g.s.time += RESCUE_GAP;
    untilRescue(g, a);
    expect(a.task.ref).toBe(RESCUE_REF);
  });

  it('runs headless for a while with a wounded player without errors', () => {
    const g = setup();
    const a = hero(g);
    inTrouble(g);
    g.p.hp = 1e-9 + g.stats.maxHp * 0.3;
    let rescued = false;
    for (let i = 0; i < 600; i++) {
      g.update(0.1);
      if (a.task.ref === RESCUE_REF) rescued = true;
    }
    expect(rescued).toBe(true);
    expect(Number.isFinite(a.hp)).toBe(true);
    expect(Number.isFinite(g.p.hp)).toBe(true);
  });

  it('a fresh rift draws nearby able adventurers off their chores', () => {
    const g = setup();
    const hs: AgentState[] = [];
    for (let i = 0; i < 5; i++) {
      const a = g.s.agents[i];
      a.online = true;
      a.personality = 'grinder';
      a.xp.combat = xpForLevel(30);
      a.x = g.p.x + i;
      a.y = g.p.y;
      a.task = { kind: 'gather', until: g.now + 1e6 };
      g.sim.rt.delete(a.id);
      g.sim.stats(a);
      hs.push(a);
    }
    g.s.rift.closesAt = g.now + 480;
    let n = 0;
    for (let k = 0; k < 10 && !n; k++) n = riftRally(g, g.p.x + 5, g.p.y, 10, 1);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(3);
    expect(hs.filter((a) => a.task.kind === 'rift').length).toBe(n);
    // busy adventurers (a camp call) are left alone
    const b = g.s.agents[6];
    b.online = true;
    b.xp.combat = xpForLevel(30);
    b.personality = 'grinder';
    b.x = g.p.x;
    b.y = g.p.y;
    b.task = { kind: 'fight', ref: 'camp', tx: 0, until: g.now + 300 };
    g.sim.rt.delete(b.id);
    g.sim.stats(b);
    for (let k = 0; k < 10; k++) riftRally(g, g.p.x + 5, g.p.y, 10, 1);
    expect(b.task.ref).toBe('camp');
  });
});
