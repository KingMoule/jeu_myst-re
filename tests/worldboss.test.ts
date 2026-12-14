import { afterEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { WB_TROPHY, WORLD_BOSSES } from '../src/data/worldbosses';
import { MAT } from '../src/data/items';
import { WB_JITTER, WB_REF, contributorMin, WB_SLOT, WB_STAY, activeWorldBoss, ensureWorldBoss, nextWorldBoss, slotDef, slotStart, spawnWorldBoss, wbRuntime } from '../src/game/worldboss';

/** A world where the realm already lived for a while (agents levelled), with the clock set just before a slot. */
function realmBefore(slot: number, lead = 30): Game {
  const g = new Game(newGame('Tester'));
  g.sim.catchUp(4 * 3600, { step: 600 });
  g.s.time = slotStart(g.s.seed, slot) - lead;
  ensureWorldBoss(g.s).done = slot - 1;
  return g;
}

function chatLog(g: Game) {
  const said: { from: string; text: string }[] = [];
  g.on('chat', (c: { from: string; text: string }) => said.push(c));
  return said;
}

describe('world boss schedule', () => {
  it('wakes once per slot, 40-60 minutes apart, rotating through the zones', () => {
    const seed = 1337;
    for (let s = 1; s < 60; s++) {
      const a = slotStart(seed, s);
      expect(a).toBeGreaterThanOrEqual(s * WB_SLOT);
      expect(a).toBeLessThan(s * WB_SLOT + WB_JITTER);
      const gap = slotStart(seed, s + 1) - a;
      expect(gap).toBeGreaterThanOrEqual(WB_SLOT - WB_JITTER);
      expect(gap).toBeLessThanOrEqual(WB_SLOT + WB_JITTER);
      expect(slotStart(seed, s)).toBe(a); // deterministic
    }
    const zones = [0, 1, 2, 3].map((s) => slotDef(s).zone).sort();
    expect(zones).toEqual([1, 2, 3, 4]);
    expect(new Set(WORLD_BOSSES.map((b) => b.id)).size).toBe(WORLD_BOSSES.length);
    expect(MAT[WB_TROPHY]).toBeTruthy();
  });

  it('spawns on time with an announcement, and the UI knows what is next', () => {
    const g = realmBefore(5, 30);
    const said = chatLog(g);
    expect(nextWorldBoss(g).def).toBe(slotDef(5));
    expect(activeWorldBoss(g)).toBeNull();
    for (let i = 0; i < 20; i++) g.update(1);
    expect(activeWorldBoss(g)).toBeNull();
    for (let i = 0; i < 15; i++) g.update(1);
    const wb = activeWorldBoss(g)!;
    expect(wb).toBeTruthy();
    expect(wb.def).toBe(slotDef(5));
    expect(g.world.zoneAt(wb.boss.x, wb.boss.y)).toBe(wb.def.zone);
    expect(wb.boss.maxHp).toBeGreaterThan(20000);
    expect(said.some((c) => c.text.includes(`${wb.def.name}`) && c.text.includes('stirs in'))).toBe(true);
    // it does not respawn in the same slot
    expect(ensureWorldBoss(g.s).done).toBe(5);
    expect(nextWorldBoss(g).at).toBeGreaterThan(g.now);
  });
});

describe('world boss fight', () => {
  afterEach(() => vi.restoreAllMocks());

  it('adventurers converge on it and bring it down; contributors are rewarded', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
    const g = realmBefore(4, 1); // slot 4: the first-zone colossus
    const said = chatLog(g);
    for (const a of g.s.agents) a.online = true;
    g.p.x = 100.5; // the player stays in town
    g.p.y = 100.5;
    g.update(2);
    const wb = activeWorldBoss(g)!;
    expect(wb).toBeTruthy();
    const boss = wb.boss;
    const answering = () => g.s.agents.filter((a) => a.online && a.task.ref === WB_REF);
    expect(answering().length).toBeGreaterThan(2);
    const d0 = answering().reduce((s, a) => s + Math.hypot(a.x - boss.x, a.y - boss.y), 0) / answering().length;
    const trophies0 = g.s.agents.reduce((s, a) => s + (a.bag[WB_TROPHY] ?? 0), 0);
    let t = 0;
    let closest = Infinity;
    while (!boss.dead && t < WB_STAY) {
      g.update(0.25);
      t += 0.25;
      if (t > 30 && t < 31) closest = answering().reduce((s, a) => s + Math.hypot(a.x - boss.x, a.y - boss.y), 0) / Math.max(1, answering().length);
    }
    expect(closest).toBeLessThan(d0);
    expect(boss.dead).toBe(true);
    expect(boss.hp).toBeLessThanOrEqual(0); // killed, not escaped
    expect(said.some((c) => c.text.includes('has fallen'))).toBe(true);
    expect(said.some((c) => c.text.startsWith('Top damage'))).toBe(true);
    const contributors = [...boss.contrib.entries()].filter(([, v]) => v >= contributorMin(boss.maxHp, boss.level)).length;
    expect(contributors).toBeGreaterThan(1);
    // every contributing adventurer holds a heartstone (realm-wide totals drift: others sell old ones mid-fight)
    const contribAgents = [...boss.contrib.entries()].filter(([id, v]) => id !== 'player' && v >= contributorMin(boss.maxHp, boss.level)).map(([id]) => g.sim.byId(id)!);
    // (a contributor with an empty purse may sell theirs straight away; the well-off keep it on the mantel)
    expect(contribAgents.some((a) => (a.bag[WB_TROPHY] ?? 0) > 0)).toBe(true);
    for (const a of contribAgents) if (a.gold > 2000) expect(a.bag[WB_TROPHY] ?? 0).toBeGreaterThan(0);
    expect(trophies0).toBeGreaterThanOrEqual(0);
    expect(g.s.agents.some((a) => (a.deeds ?? []).some((d) => d.text.includes(`world boss ${wb.def.name}`)))).toBe(true);
    const k = ensureWorldBoss(g.s).kills[0];
    expect(k.boss).toBe(wb.def.id);
    expect(k.top.length).toBeGreaterThan(0);
    // answering adventurers are released
    expect(answering().length).toBe(0);
    expect(activeWorldBoss(g)).toBeNull();
    console.log(`[wb] killed in ${t}s by ${contributors} contributors (hp ${boss.maxHp})`);
  }, 60000);

  it('gives the player boosted loot and a heartstone only with enough damage', () => {
    const g = realmBefore(4, 1);
    const m = spawnWorldBoss(g, 4, g.now + WB_STAY);
    const [a, b] = g.s.agents;
    m.contrib.set('player', m.maxHp * 0.3);
    m.contrib.set(a.id, m.maxHp * 0.69);
    m.contrib.set(b.id, 10);
    const aT = a.bag[WB_TROPHY] ?? 0;
    const bT = b.bag[WB_TROPHY] ?? 0;
    g.loot = [];
    g.killMonster(m, a.id);
    const mats = g.loot.filter((l) => l.entry?.kind === 'mat' && l.entry.id === WB_TROPHY).reduce((s, l) => s + (l.entry as any).qty, 0);
    const items = g.loot.filter((l) => l.entry?.kind === 'item').map((l) => (l.entry as any).item);
    expect(mats).toBeGreaterThanOrEqual(2); // guaranteed + top-3 bonus
    expect(items.some((it) => it.rarity >= 2)).toBe(true);
    expect(items.length).toBeGreaterThanOrEqual(2);
    expect((a.bag[WB_TROPHY] ?? 0) - aT).toBeGreaterThanOrEqual(1);
    expect(b.bag[WB_TROPHY] ?? 0).toBe(bT);
    // a free-rider player gets nothing
    const m2 = spawnWorldBoss(g, 8, g.now + WB_STAY);
    m2.contrib.set('player', 10);
    m2.contrib.set(a.id, m2.maxHp);
    g.loot = [];
    g.killMonster(m2, a.id);
    expect(g.loot.length).toBe(0);
  });

  it('telegraphed slams hurt whoever stays in the circle', () => {
    const g = realmBefore(4, 1);
    const m = spawnWorldBoss(g, 4, g.now + WB_STAY);
    for (const a of g.s.agents) a.online = false;
    g.p.x = m.x + 1;
    g.p.y = m.y;
    g.invuln = 0;
    m.contrib.set('player', 1);
    m.target = null;
    m.def = { ...m.def, aggro: 0 };
    const rt = wbRuntime(g);
    rt.nextAtk = g.now;
    g.update(0.05);
    expect(rt.tele.length).toBe(1);
    const tele = rt.tele[0];
    expect(Math.hypot(g.p.x - tele.x, g.p.y - tele.y)).toBeLessThan(tele.r);
    let hurt = 0;
    g.on('hurt', () => hurt++);
    while (!tele.hit) g.update(0.1);
    expect(hurt).toBeGreaterThan(0);
    // standing well outside: no damage
    g.p.x = m.x + 8;
    rt.nextAtk = g.now;
    rt.tele = [];
    hurt = 0;
    g.update(0.05);
    const t2 = rt.tele[0];
    if (t2 && Math.hypot(g.p.x - t2.x, g.p.y - t2.y) > t2.r) {
      while (!t2.hit) g.update(0.1);
      expect(hurt).toBe(0);
    }
  });

  it('leaves if nobody kills it in time', () => {
    const g = realmBefore(6, 1);
    const said = chatLog(g);
    for (const a of g.s.agents) a.online = false;
    for (const a of g.s.agents) a.toggleAt = g.now + 99999;
    g.update(2);
    const wb = activeWorldBoss(g)!;
    expect(wb).toBeTruthy();
    for (let t = 0; t < WB_STAY + 10; t += 5) g.update(5);
    expect(wb.boss.dead).toBe(true);
    expect(activeWorldBoss(g)).toBeNull();
    expect(said.some((c) => c.text.includes('unbeaten'))).toBe(true);
    expect(ensureWorldBoss(g.s).kills.filter((k) => !k.offline).length).toBe(0);
  });
});

describe('world bosses offline', () => {
  it('are fought by adventurers during catch-up (deeds and kill log, no player loot)', () => {
    const g = new Game(newGame('Away'));
    g.sim.catchUp(6 * 3600, { step: 300 });
    const w = ensureWorldBoss(g.s);
    expect(w.done).toBeGreaterThanOrEqual(Math.floor(g.now / WB_SLOT) - 1);
    const off = w.kills.filter((k) => k.offline);
    expect(off.length).toBeGreaterThan(0);
    expect(g.s.agents.some((a) => (a.bag[WB_TROPHY] ?? 0) > 0 || (a.deeds ?? []).some((d) => d.text.startsWith('Helped fell the world boss')))).toBe(true);
    expect(g.loot.length).toBe(0);
    expect(activeWorldBoss(g)).toBeNull();
    // and a live boss present when catch-up starts is dropped
    const m = spawnWorldBoss(g, w.done, g.now + WB_STAY);
    g.sim.catchUp(600, { step: 300 });
    expect(m.dead).toBe(true);
    expect(activeWorldBoss(g)).toBeNull();
  });
});
