import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import {
  ATTUNE_TREES,
  GATHER_TREES,
  activeAttunements,
  agentAttunePicks,
  agentGatherPicks,
  attunePoints,
  gatherPoints,
  gatherResetCost,
  pickAttunement,
  pickGatherAttunement,
  resetGatherAttunements,
} from '../src/game/attune';
import { Game, type Monster } from '../src/game/game';
import { makeItem } from '../src/game/loot';
import { agentProfile } from '../src/game/profile';
import { exportSave, importSave, migrate, newGame } from '../src/game/save';
import type { GatherNode } from '../src/game/world';

/** QA11: a fixed wall clock (Game.r is seeded from Date.now, newGame stamps created/savedAt): no run depends on the hour. */
const PIN_CLOCK = 1_798_000_000_000;
function pinned<T>(make: () => T): T {
  const real = Date.now;
  Date.now = () => PIN_CLOCK;
  try {
    return make();
  } finally {
    Date.now = real;
  }
}
function game(level: number, weapon = 'sword') {
  const s = pinned(() => newGame('T', 5));
  s.player.xp.combat = xpForLevel(level);
  s.player.equip.weapon = makeItem(new RNG(3), weapon, 1, 10, 0);
  const g = pinned(() => new Game(s, 5));
  g.wallClock = () => PIN_CLOCK;
  g.recalc();
  g.p.hp = g.stats.maxHp;
  return g;
}

function plainMonster(g: Game, dx = 1): Monster {
  const sp = g.world.spawners.find((s) => s.def.id === 'boar' && s.level >= 5)!;
  const m = g.spawnMonster(sp.idx);
  m.elite = undefined;
  m.x = g.p.x + dx;
  m.y = g.p.y;
  m.armor = 0;
  m.hp = m.maxHp = 1e9;
  return m;
}

/**
 * Answers only Light Touch / Gentle Picking's 25 % roll. Other harvest rolls can also be 0.25 (the season's yield bonus
 * follows the wall clock), so it says yes only once the harvest's 'sfx' event has fired: the spare roll is the one after.
 */
function spareOnly(g: Game) {
  let after = false;
  g.on('sfx', () => (after = true));
  g.r.chance = (p: number) => after && p === 0.25;
}

/** Stand next to a node of `skill` and harvest once (returns bag gain, charges used, seconds needed). */
function harvestOnce(g: Game, skill: string) {
  const n = g.world.nodes.find((x) => x.def.skill === skill && x.def.tier === 1)! as GatherNode;
  n.charges = 5;
  n.respawnAt = 0;
  g.p.x = n.x + 0.5;
  g.p.y = n.y + 1.5;
  g.path = [];
  g.action = { type: 'gather', node: n, timer: 0 };
  const before = g.p.inv.reduce((s, e) => s + (e && e.kind === 'mat' ? e.qty : 0), 0);
  let t = 0;
  while (n.charges === 5 && g.action && t < 20 && g.p.inv.reduce((s, e) => s + (e && e.kind === 'mat' ? e.qty : 0), 0) === before) {
    (g as any).updatePlayer(0.05);
    t += 0.05;
  }
  const after = g.p.inv.reduce((s, e) => s + (e && e.kind === 'mat' ? e.qty : 0), 0);
  return { gained: after - before, used: 5 - n.charges, secs: t, node: n };
}

describe('attunements 2.0 — combat tiers', () => {
  it('tiers 4 and 5 unlock at combat 45 and 60', () => {
    expect(attunePoints(30)).toBe(3);
    expect(attunePoints(44)).toBe(3);
    expect(attunePoints(45)).toBe(4);
    expect(attunePoints(59)).toBe(4);
    expect(attunePoints(60)).toBe(5);
    expect(attunePoints(120)).toBe(5);
    const g = game(50);
    for (const id of ['edge_deep', 'edge_thirst', 'edge_tally']) expect(pickAttunement(g, 'sword', id)).toBe('ok');
    expect(pickAttunement(g, 'sword', 'edge_headsman')).toBe('ok');
    expect(pickAttunement(g, 'sword', 'edge_titan')).toBe('locked');
  });

  it("Titan's Grip, Deadeye and Windrunner change stats", () => {
    const g = game(60);
    const hp0 = g.stats.maxHp;
    for (const id of ['edge_bulwark', 'edge_thirst', 'edge_tally', 'edge_headsman', 'edge_titan']) pickAttunement(g, 'sword', id);
    expect(g.stats.maxHp).toBe(Math.round(hp0 * 1.1));
    const b = game(60, 'bow');
    const { crit, critDmg, moveSpeed } = b.stats;
    for (const id of ['string_eye', 'string_quick', 'string_first', 'string_wind', 'string_dead']) pickAttunement(b, 'bow', id);
    expect(b.stats.crit).toBeCloseTo(crit + 13);
    expect(b.stats.critDmg).toBeCloseTo(critDmg + 25);
    expect(b.stats.moveSpeed).toBeCloseTo(moveSpeed + 12);
  });

  it('Headsman and Cleaving Strikes apply in real hits', () => {
    const g = game(60);
    g.r.range = (a: number, b: number) => (a + b) / 2;
    g.r.chance = () => false;
    for (const id of ['edge_deep', 'edge_thirst', 'edge_tally', 'edge_headsman', 'edge_cleave']) pickAttunement(g, 'sword', id);
    const m = plainMonster(g);
    const o = plainMonster(g, 1.5);
    o.x = m.x + 1;
    g.playerHit(m, 1, true);
    const main = 1e9 - m.hp;
    expect(1e9 - o.hp).toBeCloseTo(main * 0.35, 0);
    // below 30% health: +30%
    m.hp = m.maxHp * 0.2;
    const hp1 = m.hp;
    g.playerHit(m, 1, false);
    expect(hp1 - m.hp).toBeCloseTo(main * 1.3, 0);
  });

  it('Gathering Storm empowers every 4th basic attack', () => {
    const g = game(60, 'staff');
    g.r.range = (a: number, b: number) => (a + b) / 2;
    g.r.chance = () => false;
    for (const id of ['rod_well', 'rod_flow', 'rod_pyre', 'rod_static']) pickAttunement(g, 'staff', id);
    const m = plainMonster(g);
    const hits: number[] = [];
    for (let i = 0; i < 4; i++) {
      const h = m.hp;
      g.playerHit(m, 1, true);
      hits.push(h - m.hp);
    }
    expect(hits[3] / hits[0]).toBeCloseTo(2.2, 3);
  });
});

describe('attunements 2.0 — gathering', () => {
  it('points come from the best skill in the group', () => {
    const g = game(1);
    expect(gatherPoints(14)).toBe(0);
    expect(gatherPoints(30)).toBe(2);
    expect(pickGatherAttunement(g, 'hew', 'hew_rhythm')).toBe('locked');
    g.p.xp.mining = xpForLevel(30);
    expect(pickGatherAttunement(g, 'hew', 'hew_rhythm')).toBe('ok');
    expect(pickGatherAttunement(g, 'hew', 'hew_spare')).toBe('ok');
    expect(pickGatherAttunement(g, 'hew', 'hew_heart')).toBe('locked');
    expect(pickGatherAttunement(g, 'wild', 'hew_split')).toBe('bad');
    expect(g.p.gattune?.hew).toEqual(['hew_rhythm', 'hew_spare']);
  });

  it('Steady Swing speeds up real harvests and Light Touch spares charges', () => {
    const plain = game(1);
    plain.r.chance = () => false;
    const base = harvestOnce(plain, 'logging');
    // a bonus yield can come from the wall-clock season or day part: the test checks speed and charges, not yield
    expect(base.gained).toBeGreaterThanOrEqual(1);
    expect(base.used).toBe(1);

    const g = game(1);
    g.p.xp.logging = xpForLevel(30);
    pickGatherAttunement(g, 'hew', 'hew_rhythm');
    pickGatherAttunement(g, 'hew', 'hew_spare');
    spareOnly(g); // only Light Touch rolls succeed
    const r = harvestOnce(g, 'logging');
    expect(r.gained).toBeGreaterThanOrEqual(1);
    expect(r.used).toBe(0);
    expect(r.secs).toBeLessThan(base.secs);
    // wild tree does not apply to trees
    const w = game(1);
    w.p.xp.fishing = xpForLevel(30);
    pickGatherAttunement(w, 'wild', 'wild_still');
    pickGatherAttunement(w, 'wild', 'wild_tend');
    spareOnly(w);
    expect(harvestOnce(w, 'logging').used).toBe(1);
  });

  it('Hidden Trove turns up next-tier finds; Clean Split doubles', () => {
    const g = game(1);
    g.p.xp.herbalism = xpForLevel(30);
    pickGatherAttunement(g, 'wild', 'wild_eye');
    pickGatherAttunement(g, 'wild', 'wild_trove');
    g.r.chance = () => true;
    const r = harvestOnce(g, 'herbalism');
    expect(r.gained).toBe(3); // double + 1 find
    expect(g.p.inv.some((e) => e && e.kind === 'mat' && e.id === 'herb_mirewort')).toBe(true);
  });

  it('re-attuning a gathering tree costs gold (ledger attune)', () => {
    const g = game(1);
    g.p.xp.mining = xpForLevel(20);
    pickGatherAttunement(g, 'hew', 'hew_split');
    const cost = gatherResetCost(20);
    g.p.gold = cost - 1;
    expect(resetGatherAttunements(g, 'hew')).toBe(false);
    g.p.gold = cost;
    expect(resetGatherAttunements(g, 'hew')).toBe(true);
    expect(g.p.gold).toBe(0);
    expect(g.s.ledger.goldOut.attune).toBe(cost);
  });
});

describe('attunements 2.0 — adventurers', () => {
  it('agents pick attunements by level, use them, and show them on their profile', () => {
    const g = game(1);
    const a = g.s.agents[0];
    a.xp.combat = xpForLevel(50);
    a.xp.mining = xpForLevel(46);
    a.gear.weapon = makeItem(new RNG(1), 'bow', 1, 10, 0);
    const picks = agentAttunePicks(a, 'bow');
    expect(picks.length).toBe(4);
    picks.forEach((id, t) => expect(ATTUNE_TREES.bow.tiers[t].some((n) => n.id === id)).toBe(true));
    expect(agentAttunePicks(a, 'bow')).toEqual(picks); // stable
    expect(agentGatherPicks(a, 'hew').length).toBe(3);
    (g.sim as any).restat(a);
    const st = g.sim.stats(a);
    if (picks.includes('string_eye')) expect(st.crit).toBeGreaterThanOrEqual(13);
    if (picks.includes('string_quick')) expect(st.atkInterval).toBeLessThan(1.0);
    const prof = agentProfile(g, a);
    expect(prof.attune.length).toBe(4 + 3 + agentGatherPicks(a, 'wild').length);
    // across many adventurers, both choices of a tier get taken
    const seen = new Set(g.s.agents.map((x) => (x.xp.combat = xpForLevel(15), agentAttunePicks(x, 'sword')[0])));
    expect(seen.size).toBe(2);
  });

  it('agent gathering uses their gathering attunements', () => {
    const g = game(1);
    const a = g.s.agents[0];
    for (const k of ['logging', 'mining']) (a.xp as any)[k] = xpForLevel(30);
    const picks = agentGatherPicks(a, 'hew');
    expect(picks.length).toBe(2);
    const n = g.world.nodes.find((x) => x.def.skill === 'logging' && x.def.tier === 1)!;
    n.charges = 5;
    a.x = n.x + 0.5;
    a.y = n.y + 1.5;
    a.bag = {};
    const rt = (g.sim as any).runtime(a);
    rt.node = n;
    rt.path = [];
    rt.timer = 0;
    g.sim.r.chance = (p: number) => p === 0.25 || p === 0.05; // Light Touch / Seam Sense only
    (g.sim as any).doGather(a, rt, 10);
    if (picks[1] === 'hew_spare') expect(n.charges).toBe(5);
    else {
      expect(n.charges).toBe(4);
      expect(a.bag['log_oak']).toBe(1);
    }
  });
});

describe('attunements 2.0 — saves', () => {
  it('round-trips picks and repairs damaged data', () => {
    const g = game(50);
    g.p.xp.fishing = xpForLevel(20);
    pickAttunement(g, 'sword', 'edge_deep');
    pickGatherAttunement(g, 'wild', 'wild_still');
    const back = importSave(exportSave(g.s));
    expect(back.player.attune?.sword).toEqual(['edge_deep']);
    expect(back.player.gattune?.wild).toEqual(['wild_still']);

    const bad = JSON.parse(JSON.stringify(g.s));
    bad.player.xp.combat = xpForLevel(22); // 2 points
    bad.player.attune = { sword: ['edge_deep', 'edge_wide', 'edge_tally', 'edge_headsman'], bow: ['nope', 'string_quick'], axe: ['x'], staff: 'junk' };
    bad.player.gattune = { wild: ['wild_still', 'wild_tend'], hew: ['hew_split'], moon: [] };
    const m = migrate(bad).player;
    expect(m.attune).toEqual({ sword: ['edge_deep', 'edge_wide'], bow: [], staff: [] });
    expect(m.gattune).toEqual({ wild: ['wild_still'], hew: [] });
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(bad))), 5);
    expect(activeAttunements(g2.p, 'sword')).toEqual(new Set(['edge_deep', 'edge_wide']));

    const junk = JSON.parse(JSON.stringify(g.s));
    junk.player.gattune = [1, 2];
    expect(migrate(junk).player.gattune).toBeUndefined();
    const old = JSON.parse(JSON.stringify(g.s));
    delete old.player.gattune;
    expect(migrate(old).player.gattune).toBeUndefined();
  });

  it('every node id is unique across all trees', () => {
    const ids = [...Object.values(ATTUNE_TREES), ...Object.values(GATHER_TREES)].flatMap((t) => t.tiers.flat().map((n) => n.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
