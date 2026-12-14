import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MONSTER } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import { AID_GAP, AID_REF, ESCORT_REF, ESCORT_TIME, alliesRuntime, alliesTick } from '../src/game/allies';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

const SEED = 4404;

function setup() {
  const g = new Game(newGame('Tess', SEED), SEED);
  g.monsters = [];
  g.sim.r = new RNG(11);
  const c = g.world.camps.find((k) => k.zone === 1)!;
  const t = g.world.randomTileInZone(g.r, 1, { x: c.x, y: c.y, rad: 12 })!;
  g.p.x = t[0] + 0.5;
  g.p.y = t[1] + 0.5;
  for (const a of g.s.agents) {
    a.online = false;
    a.toggleAt = 1e12;
  }
  return g;
}

function adv(g: Game, i: number, level: number, dx: number, personality: AgentState['personality'] = 'hunter'): AgentState {
  const a = g.s.agents[i];
  a.online = true;
  a.toggleAt = 1e12;
  a.personality = personality;
  a.xp.combat = xpForLevel(level);
  a.x = g.p.x + dx;
  a.y = g.p.y;
  a.task = { kind: 'gather', until: g.now + 1e6 };
  a.bonds = {};
  g.sim.rt.delete(a.id);
  a.hp = g.sim.stats(a).maxHp;
  return a;
}

/** Put an adventurer in a losing fight against a wolf. */
function losing(g: Game, w: AgentState) {
  const def = MONSTER['wolf'] ?? Object.values(MONSTER).find((d) => d.zone === 1 && !d.campOnly)!;
  const m = g.spawnLoose(def, 5, w.x + 1, w.y);
  m.target = w.id;
  w.task = { kind: 'fight', until: g.now + 1e6 };
  g.sim.rt.get(w.id)!.target = m;
  w.hp = g.sim.stats(w).maxHp * 0.2;
  return m;
}

function tick(g: Game, n: number, until?: () => boolean) {
  for (let i = 0; i < n && !(until && until()); i++) {
    g.s.time += 1;
    alliesTick(g, 1);
  }
}

describe('Adventurers help each other', () => {
  it('a nearby able adventurer comes to fight alongside a fellow losing a fight, then both warm to each other', () => {
    const g = setup();
    const w = adv(g, 0, 6, 0);
    const h = adv(g, 1, 30, 5);
    const m = losing(g, w);
    tick(g, 120, () => h.task.ref === AID_REF);
    expect(h.task.ref).toBe(AID_REF);
    expect(h.task.kind).toBe('fight');
    expect(g.sim.rt.get(h.id)!.target).toBe(m);
    // the line is real and queued
    const before = g.chat.length;
    g.s.time += 2;
    g.sim.update(0.01);
    expect(g.chat.slice(before).some((c) => c.from === h.name)).toBe(true);
    // helper at the ward's side, the wolf falls
    h.x = w.x + 1;
    h.y = w.y;
    w.hp = g.sim.stats(w).maxHp * 0.2;
    tick(g, 1);
    m.dead = true;
    m.hp = 0;
    tick(g, 1);
    expect(h.task.ref).toBeUndefined();
    expect(h.bonds![w.id]).toBeGreaterThan(0);
    expect(w.bonds![h.id]).toBeGreaterThan(0);
    expect(alliesRuntime(g).helped).toBe(1);
  });

  it('rivals, weaklings and busy adventurers do not come; aid is rate-limited realm-wide', () => {
    const g = setup();
    const w = adv(g, 0, 6, 0);
    const h = adv(g, 1, 30, 5);
    h.bonds = { [w.id]: -50 };
    const weak = adv(g, 2, 1, 4);
    const busy = adv(g, 3, 30, 3);
    busy.task = { kind: 'fight', ref: 'camp', until: g.now + 1e6 };
    losing(g, w);
    tick(g, 60);
    expect(h.task.ref).toBeUndefined();
    expect(weak.task.ref).toBeUndefined();
    expect(busy.task.ref).toBe('camp');
    // a friend shows up: one aid, then the gap holds for a second ward
    const f = adv(g, 4, 30, 6);
    tick(g, 120, () => f.task.ref === AID_REF);
    expect(f.task.ref).toBe(AID_REF);
    const w2 = adv(g, 5, 6, -4);
    const f2 = adv(g, 6, 30, -8);
    losing(g, w2);
    tick(g, 30);
    expect(f2.task.ref).toBeUndefined();
    g.s.time += AID_GAP;
    tick(g, 120, () => f2.task.ref === AID_REF);
    expect(f2.task.ref).toBe(AID_REF);
  });

  it('a seasoned adventurer escorts a newcomer heading above their level, walks with them, then parts ways', () => {
    const g = setup();
    // newcomer in town-side greenwood, setting out far into the wilds
    const n = adv(g, 0, 2, 0, 'casual');
    const vet = adv(g, 1, 35, 3);
    const far = g.world.spawners.filter((s) => g.world.zoneAt(s.x, s.y) !== 0).sort((a, b) => g.world.dangerAt(b.x, b.y) - g.world.dangerAt(a.x, a.y))[0];
    let tries = 0;
    const setOut = () => {
      n.task = { kind: 'fight', until: g.now + 400 };
      g.sim.rt.get(n.id)!.target = null;
      expect(g.sim.walk(n, far.x, far.y)).toBe(true);
    };
    setOut();
    while (vet.task.ref !== ESCORT_REF && tries++ < 40) {
      setOut();
      tick(g, 6);
    }
    expect(vet.task.ref).toBe(ESCORT_REF);
    expect(n.task.until).toBeGreaterThanOrEqual(g.now + ESCORT_TIME - 10);
    // the newcomer walks off; the escort follows
    for (let i = 0; i < 300; i++) {
      g.s.time += 0.1;
      g.update(0.1);
      n.hp = g.sim.stats(n).maxHp; // keep the newcomer out of a retreat for this test
      if (vet.task.ref !== ESCORT_REF) break;
    }
    expect(Number.isFinite(vet.x)).toBe(true);
    if (vet.task.ref === ESCORT_REF) expect(Math.hypot(vet.x - n.x, vet.y - n.y)).toBeLessThan(10);
    // the walk ends with a goodbye and warmer bonds
    g.s.time += ESCORT_TIME;
    tick(g, 2);
    expect(vet.task.ref).toBeUndefined();
    expect(vet.bonds![n.id] ?? 0).toBeGreaterThan(0);
    expect(alliesRuntime(g).escorted).toBe(1);
  });

  it('runs headless with many adventurers without errors', () => {
    const g = setup();
    for (let i = 0; i < 30; i++) adv(g, i, 3 + i * 2, i - 15, i % 2 ? 'hunter' : 'grinder');
    for (let i = 0; i < 1500; i++) g.update(0.1);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.hp)).toBe(true);
      expect(Number.isFinite(a.x)).toBe(true);
    }
  });
});
