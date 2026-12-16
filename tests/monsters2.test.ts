import { describe, expect, it } from 'vitest';
import { CAMP_KINDS, HURLER_HAUNTS, MONSTER, MONSTERS } from '../src/data/monsters';
import { AMBUSH_MUL, FLEE_TIME } from '../src/game/behaviors';
import { CAMP_REF, campCall, campHeld, campRuntime, repairCamps } from '../src/game/camps';
import { Game, type Monster } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { World } from '../src/game/world';

const SEED = 2214;
const game = () => new Game(newGame('T', SEED), SEED);

/** A plain monster of `defId`, placed at (x, y) in the wilds, nothing around it targeting. */
function lone(g: Game, defId: string, x: number, y: number): Monster {
  const m = g.spawnLoose(MONSTER[defId], 10, x, y);
  return m;
}

function wildSpot(g: Game, zone = 1): [number, number] {
  const c = g.world.camps.find((k) => k.zone === zone)!;
  return [c.x + 0.5, c.y + 0.5];
}

describe('monster behaviours', () => {
  it('new kinds are camp-only and every behaviour is showcased', () => {
    const extra = MONSTERS.filter((m) => m.campOnly);
    expect([...new Set(extra.map((m) => m.zone))].sort()).toEqual([1, 2, 3, 4]);
    for (const b of ['pack', 'skittish', 'ambush']) expect(MONSTERS.some((m) => m.behavior === b)).toBe(true);
    const g = game();
    // ordinary spawners never place camp-only kinds (Monsters 5.2: only the wild hurlers' own haunts, appended last)
    expect(g.world.spawners.some((s) => s.def.campOnly && !HURLER_HAUNTS.some((h) => h.id === s.def.id))).toBe(false);
    for (const k of CAMP_KINDS) for (const id of [...k.members, k.leader]) expect(MONSTER[id]?.zone).toBe(k.zone);
  });

  it('pack kin join the fight when one is struck', () => {
    const g = game();
    g.monsters = [];
    const [x, y] = wildSpot(g);
    const a = lone(g, 'wolf', x, y);
    const b = lone(g, 'wolf', x + 2, y);
    const far = lone(g, 'wolf', x + 30, y);
    const other = lone(g, 'boar', x + 1, y);
    g.hitMonster(a, 1, 'player');
    expect(a.target).toBe('player');
    expect(b.target).toBe('player');
    expect(far.target).toBeNull();
    expect(other.target).toBeNull();
  });

  it('skittish ones flee at low health, then come back mended', () => {
    const g = game();
    g.monsters = [];
    const [x, y] = wildSpot(g);
    g.p.x = x + 1;
    g.p.y = y;
    const m = lone(g, 'boar', x, y);
    m.target = 'player';
    m.hp = m.maxHp * 0.2;
    const hp0 = m.hp;
    g.updateMonsters(0.05);
    expect(m.fled).toBe(true);
    expect(m.fleeUntil).toBeGreaterThan(g.now);
    const d0 = Math.hypot(m.x - g.p.x, m.y - g.p.y);
    g.updateMonsters(0.5);
    expect(Math.hypot(m.x - g.p.x, m.y - g.p.y)).toBeGreaterThan(d0);
    g.s.time += FLEE_TIME + 0.1;
    g.updateMonsters(0.05);
    expect(m.fleeUntil).toBeUndefined();
    expect(m.hp).toBeGreaterThan(hp0);
    // only once per life
    m.hp = m.maxHp * 0.1;
    g.updateMonsters(0.05);
    expect(m.fleeUntil).toBeUndefined();
  });

  it('ambushers lie hidden until someone comes close, then strike first and hard', () => {
    const g = game();
    g.monsters = [];
    const [x, y] = wildSpot(g, 2);
    const m = g.spawnLoose(MONSTER['mud_gulper'], 1, x, y);
    m.lurk = true;
    g.p.x = x + 4;
    g.p.y = y;
    g.updateMonsters(0.1);
    expect(m.lurk).toBe(true);
    expect(m.target).toBeNull();
    g.p.x = x + 1;
    g.p.hp = 1e6;
    const before = g.p.hp;
    g.updateMonsters(0.1);
    expect(m.lurk).toBe(false);
    expect(m.target).toBe('player');
    g.updateMonsters(0.01);
    expect(g.p.hp).toBeLessThan(before);
    expect(m.ambushHit).toBe(false);
    expect(AMBUSH_MUL).toBeGreaterThan(1);
    // struck while hidden: revealed, no opening bonus
    const n = g.spawnLoose(MONSTER['mud_gulper'], 1, x + 10, y);
    n.lurk = true;
    g.hitMonster(n, 1, 'player');
    expect(n.lurk).toBe(false);
    expect(n.ambushHit).toBeFalsy();
  });
});

describe('monster camps', () => {
  it('camps are placed deterministically, a few per wild zone', () => {
    const a = new World(4242);
    const b = new World(4242);
    expect(a.camps.length).toBeGreaterThanOrEqual(8);
    expect(a.camps).toEqual(b.camps);
    for (let z = 1; z <= 4; z++) expect(a.camps.filter((c) => c.zone === z).length).toBeGreaterThanOrEqual(2);
    for (const c of a.camps) expect(a.walkable(c.x, c.y)).toBe(true);
  });

  it('a cleared camp is announced, leaves a cache, saves its timer and respawns', () => {
    const g = game();
    const c = g.world.camps[0];
    expect(campHeld(g, c.i)).toBe(true);
    const members = g.monsters.filter((m) => m.camp === c.i);
    expect(members.length).toBe(4);
    expect(members.filter((m) => m.leader).length).toBe(1);
    const chat0 = g.chat.length;
    const loot0 = g.loot.length;
    for (const m of members) g.hitMonster(m, 1e9, 'player');
    expect(campHeld(g, c.i)).toBe(false);
    expect(g.chat.slice(chat0).some((m) => m.kind === 'event' && m.text.includes('cleared'))).toBe(true);
    expect(g.loot.length).toBeGreaterThan(loot0 + 4);
    expect(g.p.stats.camps).toBe(1);
    const back = g.s.camps![c.i];
    expect(back).toBeGreaterThan(g.now);
    // save round trip keeps the timer; a reload does not refill it early
    const raw = JSON.parse(JSON.stringify(g.s));
    const s2 = migrate(raw);
    expect(s2.camps![c.i]).toBe(back);
    const g2 = new Game(s2, SEED);
    expect(campHeld(g2, c.i)).toBe(false);
    expect(g2.monsters.some((m) => m.camp === c.i)).toBe(false);
    // later it is held again
    g.s.time = back + 1;
    g.worldTick(0.1);
    expect(campHeld(g, c.i)).toBe(true);
    expect(g.s.camps![c.i]).toBeUndefined();
  });

  it('repairs broken camp timers on load', () => {
    const raw: any = { time: 100, camps: { 0: 'x', 1: 400, 2: 1e12, foo: 5 } };
    repairCamps(raw);
    expect(raw.camps).toEqual({ 1: 400, 2: 700 });
    const bad: any = { time: 0, camps: [1, 2] };
    repairCamps(bad);
    expect(bad.camps).toBeUndefined();
  });

  it('strong adventurers set out to clear a camp and the realm hears about it', () => {
    const g = game();
    campRuntime(g).nextCallAt = 0;
    const c = g.world.camps[0];
    const a = g.sim.online()[0] ?? g.s.agents[0];
    a.online = true;
    a.hp = 1e6;
    a.x = c.x + 3;
    a.y = c.y;
    a.xp.combat = 1e8;
    a.personality = 'hunter';
    a.task = { kind: 'idle', until: 0 };
    let ok = false;
    for (let i = 0; i < 400 && !ok; i++) ok = campCall(g, a);
    expect(ok).toBe(true);
    expect(a.task.ref).toBe(CAMP_REF);
    expect(a.task.tx).toBe(c.i);
    // the agent's blows clear it: chat comes from the real clear event
    const chat0 = g.chat.length;
    for (const m of g.monsters.filter((m) => m.camp === c.i)) g.hitMonster(m, 1e9, a.id);
    expect(campHeld(g, c.i)).toBe(false);
    expect(g.chat.slice(chat0).some((m) => m.text.includes(a.name))).toBe(true);
    expect(a.task.ref).toBeUndefined();
  });
});
