import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { CAMP_KINDS, MONSTER } from '../src/data/monsters';
import { UNIQUE, UNIQUES } from '../src/data/uniques';
import { guarding } from '../src/game/behaviors';
import { CAMP_REF, campHeld, campRuntime, campTarget, campTrophy, flankSpot, spawnCamp } from '../src/game/camps';
import { applyElite, rollEliteMods } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { newGame } from '../src/game/save';
import { rollSpecialDrop } from '../src/game/sets';

const SEED = 4404;
const game = () => new Game(newGame('T', SEED), SEED);

const campOf = (g: Game, zone: number) => g.world.camps.find((c) => c.zone === zone)!;

/** Respawn a camp fresh (old members removed) at a new moment, so its leader rolls again. */
function respawn(g: Game, zone: number, t: number): Monster[] {
  const c = campOf(g, zone);
  g.monsters = g.monsters.filter((m) => m.camp !== c.i);
  campRuntime(g).live.delete(c.i);
  g.s.time = t;
  return spawnCamp(g, c).members;
}

function forceElite(m: Monster) {
  if (m.elite) return;
  const { mods, title } = rollEliteMods(new RNG(7));
  applyElite(m, mods, title);
}

/** Only this agent online, nobody toggling during the test. */
function soloAgent(g: Game) {
  for (const b of g.s.agents) {
    b.online = false;
    b.toggleAt = 1e12;
  }
  const a = g.s.agents[0];
  a.online = true;
  a.hp = 1e7;
  a.xp.combat = 1e8;
  a.quitAt = 1e12;
  (g.sim as any).restat(a);
  return a;
}

describe('Monsters 4.0: elite camp leaders and their trophies', () => {
  it('each camp kind has exactly one trophy unique, never in the ordinary drop pool', () => {
    for (const k of CAMP_KINDS) {
      const t = campTrophy(k.zone)!;
      expect(t).toBeTruthy();
      expect(UNIQUES.filter((u) => u.campZone === k.zone).length).toBe(1);
      expect(UNIQUE[t.id]).toBe(t);
    }
    const r = new RNG(1);
    for (let i = 0; i < 3000; i++) {
      const it = rollSpecialDrop(r, 80, 'rift', 150);
      if (it?.uniqueId) expect(UNIQUE[it.uniqueId].campZone).toBeUndefined();
    }
  });

  it('some leaders come back as elites, members never; elite leaders stay sane', () => {
    const g = game();
    let elites = 0;
    for (let i = 0; i < 40; i++) {
      const ms = respawn(g, 2, 1000 + i * 37);
      const lead = ms.find((m) => m.leader)!;
      expect(ms.filter((m) => !m.leader).every((m) => !m.elite)).toBe(true);
      if (lead.elite) {
        elites++;
        expect(Number.isFinite(lead.hp) && lead.hp === lead.maxHp).toBe(true);
        expect(lead.maxHp).toBeLessThan(MONSTER[lead.def.id].hpMul * 1e5);
        expect(lead.name).toBe(lead.elite.title);
      }
    }
    expect(elites).toBeGreaterThan(3);
    expect(elites).toBeLessThan(30);
  });

  it('a plain leader never leaves a trophy; an elite leader sometimes does, at the banner', () => {
    const g = game();
    g.p.hp = 1e9;
    let trophies = 0;
    let plainTrophies = 0;
    for (let i = 0; i < 60; i++) {
      const ms = respawn(g, 1, 2000 + i * 53);
      const lead = ms.find((m) => m.leader)!;
      const elite = i % 2 === 0;
      if (elite) forceElite(lead);
      else lead.elite = undefined;
      const loot0 = g.loot.length;
      for (const m of ms) g.hitMonster(m, 1e9, 'player');
      const got = g.loot.slice(loot0).filter((l) => l.entry?.kind === 'item' && l.entry.item.uniqueId === campTrophy(1)!.id);
      if (elite) trophies += got.length;
      else plainTrophies += got.length;
    }
    expect(plainTrophies).toBe(0);
    expect(trophies).toBeGreaterThan(0);
    expect(trophies).toBeLessThan(30);
  });

  it('an adventurer crew can carry a trophy off (deed, item in hand or on the market)', () => {
    const g = game();
    const a = soloAgent(g);
    let took = false;
    for (let i = 0; i < 80 && !took; i++) {
      const ms = respawn(g, 3, 5000 + i * 41);
      forceElite(ms.find((m) => m.leader)!);
      for (const m of ms) g.hitMonster(m, 1e9, a.id);
      took = (a.deeds ?? []).some((d) => d.text.startsWith('Took ['));
    }
    expect(took).toBe(true);
  });
});

describe('Monsters 4.0: crews fight smarter', () => {
  it('menders are focused first, shield-bearers last', () => {
    const g = game();
    const ms = respawn(g, 4, 3000); // drift_lurker, rime_bulwark, wraith (mend) + troll leader
    const mender = ms.find((m) => m.def.behavior === 'mend')!;
    const shield = ms.find((m) => m.def.behavior === 'shield')!;
    expect(mender && shield).toBeTruthy();
    for (let i = 0; i < 20; i++) expect(campTarget(g, ms, null)).toBe(mender);
    expect(campTarget(g, ms, shield)).toBe(mender);
    mender.dead = true;
    const alive = ms.filter((m) => !m.dead);
    for (let i = 0; i < 30; i++) expect(campTarget(g, alive, null)).not.toBe(shield);
    // a fitting current target is kept
    const other = alive.find((m) => m !== shield)!;
    expect(campTarget(g, alive, other)).toBe(other);
    expect(campTarget(g, [shield], null)).toBe(shield);
  });

  it('a clearer flanks a shield-bearer that guards against it, then strikes it in full', () => {
    const g = game();
    g.monsters = [];
    const c = campOf(g, 1);
    const a = soloAgent(g);
    const x = c.x + 0.5;
    const y = c.y + 0.5;
    const m = g.spawnLoose(MONSTER['bandit'], 10, x, y);
    m.hp = m.maxHp = 1e9;
    m.camp = c.i;
    // the bandit faces the player standing on its right; the agent comes from that side too
    g.p.x = x + 1;
    g.p.y = y;
    m.target = 'player';
    m.atkTimer = 99;
    a.x = x + 1.2;
    a.y = y + 0.4;
    expect(guarding(g, m, a.id)).toBe(true);
    const spot = flankSpot(g, a, m, g.sim.stats(a).range)!;
    expect(spot).toBeTruthy();
    expect(spot[0] + 0.5).toBeLessThan(m.x);
    // its own quarry cannot get round it
    m.target = a.id;
    expect(flankSpot(g, a, m, 1.3)).toBeNull();
    m.target = 'player';
    // run the adventurer: it walks round, then hits from behind
    a.task = { kind: 'fight', ref: CAMP_REF, tx: c.i, until: g.now + 300 };
    const rt = (g.sim as any).runtime(a);
    rt.target = m;
    rt.path = [];
    for (let i = 0; i < 200; i++) {
      g.s.time += 0.05;
      g.sim.update(0.05);
      m.x = x;
      m.y = y;
      m.target = 'player';
      m.atkTimer = 99;
      if (m.hp < m.maxHp) break;
    }
    expect(a.x).toBeLessThan(m.x);
    expect(guarding(g, m, a.id)).toBe(false);
    expect(m.hp).toBeLessThan(m.maxHp);
  });
});

describe('Monsters 4.0: camps in the offline catch-up', () => {
  it('crews clear camps while the player is away, and the camps come back', () => {
    const g = game();
    for (const a of g.s.agents) a.xp.combat = 1e8;
    for (const a of g.s.agents) (g.sim as any).restat(a);
    const cleared0 = campRuntime(g).cleared;
    g.sim.catchUp(8 * 3600);
    expect(campRuntime(g).cleared).toBeGreaterThan(cleared0);
    expect(g.s.agents.some((a) => (a.deeds ?? []).some((d) => d.text.startsWith('Cleared the')))).toBe(true);
    for (const m of g.monsters) expect(Number.isFinite(m.hp)).toBe(true);
    // every camp is either held or on a timer
    for (const c of g.world.camps) expect(campHeld(g, c.i) || (g.s.camps?.[c.i] ?? 0) > 0).toBe(true);
    // no chatter came from the silent catch-up
    expect(g.chat.some((l) => l.text.includes('has been cleared'))).toBe(false);
  });
});
