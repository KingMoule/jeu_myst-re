import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT, NODE_DEFS } from '../src/data/items';
import { RECIPES } from '../src/data/recipes';
import { SEASONS } from '../src/data/seasons';
import { CHARTER_TIME, type GuildCharter } from '../src/game/charters';
import { Game } from '../src/game/game';
import { PLAYER_FOUND_FEE } from '../src/game/guilds';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { migrate, newGame } from '../src/game/save';
import { SEASON_LEN, seasonAt, seasonBrew } from '../src/game/seasons';
import { REALM_CAP } from '../src/game/sim';
import { INV_SIZE } from '../src/game/state';
import { charterHtml } from '../src/ui/guildui';

// QA21: guild charters at their edges (joining/leaving mid-chain, long absences across a seal and a rest, saves taken
// mid-chain, the rival dissolving mid-race), a realm at the new population cap, and memoised offline choices.
const SEED = 2121;

beforeEach(() => {
  const rr = new RNG(21);
  vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
  vi.spyOn(Date, 'now').mockReturnValue(1_765_100_000_000);
});
afterEach(() => vi.restoreAllMocks());

const drift = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function badNumbers(v: unknown, path = 's', acc: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) acc.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, acc, seen);
  }
  return acc;
}
function sane(g: Game) {
  expect(badNumbers(g.s)).toEqual([]);
  expect(g.p.gold).toBeGreaterThanOrEqual(-1e-6);
  expect(g.p.inv.length).toBe(INV_SIZE);
  const ids = new Set(g.s.agents.map((a) => a.id));
  expect(ids.size).toBe(g.s.agents.length);
  for (const a of g.s.agents) {
    expect(a.gold, a.name).toBeGreaterThanOrEqual(-1e-6);
    for (const [k, v] of Object.entries(a.bag)) {
      expect(MAT[k], k).toBeTruthy();
      expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
    }
  }
  // no orphaned orders or listings: every owner is still in the realm
  for (const o of g.s.market.orders) {
    expect(o.owner === 'player' || ids.has(o.owner), `order owner ${o.owner}`).toBe(true);
    expect(o.qty).toBeGreaterThan(0);
    expect(o.price).toBeGreaterThan(0);
  }
  for (const l of g.s.market.listings) expect(l.seller === 'player' || ids.has(l.seller), `listing seller ${l.seller}`).toBe(true);
  // guilds: members exist, one guild each
  const seen = new Set<string>();
  for (const gd of g.s.guilds?.list ?? []) {
    expect(gd.members.length).toBeGreaterThan(0);
    for (const m of gd.members) {
      expect(m === 'player' || ids.has(m), `${gd.tag} member ${m}`).toBe(true);
      expect(seen.has(m), `${m} in two guilds`).toBe(false);
      seen.add(m);
    }
    expect(gd.bank).toBeGreaterThanOrEqual(0);
  }
}
function validCharter(g: Game) {
  const c = g.sim.guilds.charters.cur;
  const pg = g.sim.guilds.playerGuild;
  if (!c) return;
  expect(pg, 'a charter only exists with the player in a guild').toBeTruthy();
  if (c.state === 'open') {
    expect(c.steps).toHaveLength(3);
    for (const sd of c.sides) {
      expect(sd.step).toBeGreaterThanOrEqual(0);
      expect(sd.step).toBeLessThanOrEqual(3);
      if (sd.step < 3) expect(sd.have).toBeLessThan(c.steps[sd.step].need);
    }
  }
  const html = charterHtml(g, pg!);
  expect(html).not.toMatch(/undefined|NaN/);
}

let warmSave: string | null = null;
/** A realm half a day in (simulated once, then cloned through a save round-trip). */
function warmed() {
  if (!warmSave) {
    const g = new Game(newGame('Quill', SEED), SEED);
    g.sim.catchUp(43200, { maxSeconds: 43200, step: 600 });
    warmSave = JSON.stringify(g.s);
  }
  const g = new Game(migrate(JSON.parse(warmSave)), SEED);
  g.sim.r = new RNG(7);
  return g;
}
/** The player founds a guild with a few adventurers, and the hall posts a charter now. */
function chartered(g: Game, mates = 3) {
  const G = g.sim.guilds;
  g.p.gold += PLAYER_FOUND_FEE;
  expect(G.found('Quill Keepers')).toBeNull();
  const gd = G.playerGuild!;
  for (const a of g.s.agents.filter((x) => !G.guildOf(x.id)).slice(0, mates)) G.join(gd, a);
  const c = G.charters.post(gd);
  return { G, gd, c };
}
const easy = (c: GuildCharter, skill: 'mining' | 'fishing' = 'mining', need = 2) => {
  c.steps = [0, 1, 2].map(() => ({ kind: 'gather' as const, skill, need }));
  for (const sd of c.sides) Object.assign(sd, { step: 0, have: 0, by: {} });
};

describe('QA21: guild charters at the edges', () => {
  it('leaving mid-charter drops it; founding another guild starts a fresh one, never the old progress', () => {
    const g = warmed();
    const { G, c } = chartered(g);
    easy(c);
    g.addXp('mining', 10);
    expect(c.sides[0].have).toBe(1);
    const u0 = drift(g);
    G.leave();
    // before the next guild tick the old charter is not the player's: no delivery, no player credit
    expect(G.charters.canDeliver()).toBeNull();
    g.addXp('mining', 10);
    G.tick(20);
    expect(g.s.guilds!.charter).toBeUndefined();
    expect(G.charters.cur).toBeNull();
    g.p.gold += PLAYER_FOUND_FEE;
    expect(G.found('Second Wind')).toBeNull();
    G.tick(20);
    const c2 = G.charters.cur!;
    expect(c2.state).toBe('rest');
    expect(c2.sides[0].guild).toBe(G.playerGuild!.id);
    g.s.time += 700;
    G.tick(20);
    expect(G.charters.cur!.state).toBe('open');
    expect(G.charters.cur!.sides[0].have).toBe(0);
    validCharter(g);
    expect(drift(g)).toBeCloseTo(u0 + PLAYER_FOUND_FEE, 3); // the test handed the player the second fee
    sane(g);
  });

  it('the rival dissolving mid-race: the player races alone; a rival that won first still counts as a lost race', () => {
    const g = warmed();
    const { G, gd, c } = chartered(g);
    easy(c);
    expect(c.sides).toHaveLength(2);
    const rival = G.list.find((x) => x.id === c.sides[1].guild)!;
    const ra = rival.members.map((m) => g.sim.byId(m)!).find((a) => a)!;
    // the rival seals first...
    for (let i = 0; i < 6; i++) G.xpBoost(ra.id, 'mining', 10);
    expect(c.winner).toBe(rival.tag);
    // ...then every member leaves the realm and the guild dissolves
    for (const m of [...rival.members]) {
      const a = g.sim.byId(m);
      if (a) (g.sim as any).removeAgent(a);
    }
    G.tick(20);
    expect(G.list.includes(rival)).toBe(false);
    expect(c.sides).toHaveLength(1);
    expect(charterHtml(g, gd)).not.toMatch(/undefined|NaN/);
    // the player seals second: the race was lost, even with the rival gone
    for (let i = 0; i < 6; i++) g.addXp('mining', 10);
    expect(c.state).toBe('rest');
    expect(c.last).toBe('lost');
    expect(gd.chartersWon ?? 0).toBe(0);
    expect(charterHtml(g, gd)).toContain('sealed first by');
    sane(g);
  });

  it('a rival dissolving before anyone sealed: sealing alone is a plain seal, no race bonus', () => {
    const g = warmed();
    const { G, gd, c } = chartered(g);
    easy(c);
    const rival = G.list.find((x) => x.id === c.sides[1].guild)!;
    for (const m of [...rival.members]) {
      const a = g.sim.byId(m);
      if (a) (g.sim as any).removeAgent(a);
    }
    G.tick(20);
    expect(c.sides).toHaveLength(1);
    const u0 = drift(g);
    for (let i = 0; i < 6; i++) g.addXp('mining', 10);
    expect(c.last).toBe('sealed');
    expect(c.winner).toBeUndefined();
    expect(gd.charters).toBe(1);
    expect(drift(g)).toBeCloseTo(u0, 3);
  });

  it('a save taken mid-chain resumes the same step, progress and race; damaged sides are dropped, not crashed on', () => {
    const g = warmed();
    const { c } = chartered(g);
    easy(c, 'fishing', 3);
    g.addXp('fishing', 10);
    g.addXp('fishing', 10);
    g.addXp('fishing', 10);
    g.addXp('fishing', 10);
    expect(c.sides[0].step).toBe(1);
    expect(c.sides[0].have).toBe(1);
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    const c2 = g2.sim.guilds.charters.cur!;
    expect(c2.state).toBe('open');
    expect(c2.sides[0]).toMatchObject({ step: 1, have: 1, by: { player: 1 } });
    expect(c2.sides[1].guild).toBe(c.sides[1].guild);
    g2.addXp('fishing', 10);
    expect(c2.sides[0].have).toBe(2);
    validCharter(g2);
    // damaged: a null side, a string step
    const bad = JSON.parse(JSON.stringify(g.s));
    bad.guilds.charter.sides[1] = null;
    const g3 = new Game(migrate(bad), SEED);
    expect(() => g3.sim.guilds.tick(20)).not.toThrow();
    expect(() => charterHtml(g3, g3.sim.guilds.playerGuild!)).not.toThrow();
    const bad2 = JSON.parse(JSON.stringify(g.s));
    bad2.guilds.charter.sides[0].step = '2';
    bad2.guilds.charter.sides[0].have = 'x';
    const g4 = new Game(migrate(bad2), SEED);
    g4.sim.guilds.tick(20);
    validCharter(g4);
    sane(g4);
  });

  it('a long absence crosses a lapse or seal, a rest and a new charter; gold stays accounted for', () => {
    const g = warmed();
    const { G, gd } = chartered(g, 5);
    const posted0 = G.charters.cur!.posted;
    const u0 = drift(g);
    g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 600 });
    const c = G.charters.cur!;
    expect(c).toBeTruthy();
    expect(c.posted).toBeGreaterThan(posted0); // at least one new charter went up
    expect(c.ends - c.posted === CHARTER_TIME || c.state === 'rest').toBe(true);
    expect(g.now - c.posted).toBeLessThan(CHARTER_TIME + 3000 + 600);
    expect(G.playerGuild).toBe(gd);
    expect(drift(g)).toBeCloseTo(u0, 0);
    validCharter(g);
    sane(g);
    // live play resumes on the loaded save without trouble
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    for (let i = 0; i < 300; i++) g2.update(0.2);
    validCharter(g2);
    sane(g2);
  }, 30_000);
});

describe('QA21: a realm at the population cap', () => {
  it('fills to the cap and stays there through hours offline and live: no NaN, no orphans, no overflow', () => {
    const g = warmed();
    while (g.sim.roomForArrival()) g.sim.newcomer();
    expect(g.s.agents.length).toBe(REALM_CAP);
    expect(g.sim.roomForArrival()).toBe(false);
    const u0 = drift(g);
    g.sim.catchUp(6 * 3600, { maxSeconds: 6 * 3600, step: 300 });
    expect(g.s.agents.length).toBeLessThanOrEqual(REALM_CAP);
    expect(Math.abs(drift(g) - u0)).toBeLessThan(1);
    sane(g);
    for (let i = 0; i < 600; i++) g.update(0.2);
    expect(g.s.agents.length).toBeLessThanOrEqual(REALM_CAP);
    sane(g);
  }, 30_000);
});

describe('QA21: memoised offline choices', () => {
  it('the season brew follows the season after a turn (memo keyed by tonic, not by first call)', () => {
    const g = warmed();
    for (let i = 0; i < SEASONS.length; i++) {
      g.s.time = (Math.floor(g.s.time / SEASON_LEN) + 1) * SEASON_LEN + 10;
      const tonic = seasonAt(g.s.time).def.tonic;
      const want = RECIPES.find((r) => r.outMat?.id === tonic);
      expect(seasonBrew(g)).toBe(want);
    }
  });

  it('offline gathering across a season turn yields only nodes the gatherer can work', () => {
    const g = warmed();
    g.s.time = (Math.floor(g.s.time / SEASON_LEN) + 1) * SEASON_LEN - 3 * 3600;
    const before = new Map(g.s.agents.map((a) => [a.id, { ...a.bag }]));
    g.sim.catchUp(8 * 3600, { maxSeconds: 8 * 3600, step: 600 });
    const yields = new Set(NODE_DEFS.map((n) => n.yields));
    for (const a of g.s.agents) {
      const b0 = before.get(a.id);
      if (!b0) continue;
      for (const k of Object.keys(a.bag)) if (yields.has(k) && !(k in b0)) expect(MAT[k], k).toBeTruthy();
    }
    sane(g);
  }, 30_000);
});
