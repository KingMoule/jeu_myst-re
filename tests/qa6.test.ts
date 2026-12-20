import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { activeAttunements, attuneResetCost, pickAttunement, resetAttunements } from '../src/game/attune';
import { adjustBond, affinity, BOND_CAP, fadeBonds, GIFT_COOLDOWN, GIFT_MIN, goalProgress, RIVAL } from '../src/game/bonds';
import { Game } from '../src/game/game';
import { CONTEST_WEEK, HALL_BY_ID, PLAYER_FOUND_FEE } from '../src/game/guilds';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { makeItem } from '../src/game/loot';
import { exportSave, importSave, migrate, newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

const SEED = 6060;
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function warmed(seed = SEED, name = 'QA6') {
  const g = new Game(newGame(name, seed), seed);
  g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 600 });
  return g;
}
/** Paths of every non-finite number anywhere in a value. */
function badNumbers(v: unknown, path = 's', out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, out, seen);
  }
  return out;
}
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
function armed(level: number, weapon: string) {
  const s = pinned(() => newGame('Atn', SEED));
  s.player.xp.combat = xpForLevel(level);
  s.player.equip.weapon = makeItem(new RNG(3), weapon, 1, 10, 0);
  const g = pinned(() => new Game(s, SEED));
  g.wallClock = () => PIN_CLOCK;
  g.recalc();
  return g;
}
const online = (g: Game, n: number): AgentState[] => {
  const out = g.s.agents.slice(0, n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = g.now + 1e6;
  }
  return out;
};

describe('QA6: attunements', () => {
  it('level thresholds: 9 has no point, 10 one, 29 two; tiers fill in order', () => {
    const g = armed(9, 'sword');
    expect(pickAttunement(g, 'sword', 'edge_deep')).toBe('locked');
    g.p.xp.combat = xpForLevel(10);
    expect(pickAttunement(g, 'sword', 'edge_deep')).toBe('ok');
    expect(pickAttunement(g, 'sword', 'edge_bulwark')).toBe('taken');
    expect(pickAttunement(g, 'staff', 'edge_wide')).toBe('bad'); // node of another family
    expect(pickAttunement(g, 'sword', 'edge_tally')).toBe('order');
    expect(pickAttunement(g, 'sword', 'edge_wide')).toBe('locked');
    g.p.xp.combat = xpForLevel(29);
    expect(pickAttunement(g, 'sword', 'edge_wide')).toBe('ok');
    expect(pickAttunement(g, 'sword', 'edge_tally')).toBe('locked');
    // losing levels is impossible, but a damaged xp value only shrinks the active set
    g.p.xp.combat = xpForLevel(10);
    expect(activeAttunements(g.p, 'sword').size).toBe(1);
  });

  it('re-attune: too poor changes nothing; paid reset is ledgered; save round trip keeps picks', () => {
    const g = armed(30, 'bow');
    expect(pickAttunement(g, 'bow', 'string_eye')).toBe('ok');
    const crit = g.stats.crit;
    const cost = attuneResetCost(g.level('combat'));
    g.p.gold = cost - 1;
    expect(resetAttunements(g, 'bow')).toBe(false);
    expect(g.p.gold).toBe(cost - 1);
    expect(g.p.attune!.bow).toEqual(['string_eye']);
    // weapon swap: the bow's crit bonus does not follow a sword
    g.p.equip.weapon = makeItem(new RNG(4), 'sword', 1, 10, 0);
    g.recalc();
    expect(g.stats.crit).toBeLessThan(crit);
    g.p.equip.weapon = makeItem(new RNG(5), 'bow', 1, 10, 0);
    g.recalc();
    const s2 = importSave(exportSave(g.s));
    expect(s2.player.attune!.bow).toEqual(['string_eye']);
    const g2 = new Game(s2, SEED);
    g2.recalc();
    expect(activeAttunements(g2.p, 'bow').has('string_eye')).toBe(true);
    g2.p.gold = cost + 10;
    const u0 = unaccounted(g2);
    expect(resetAttunements(g2, 'bow')).toBe(true);
    expect(g2.p.gold).toBe(10);
    expect(unaccounted(g2)).toBeCloseTo(u0, 6);
    expect(resetAttunements(g2, 'bow')).toBe(false); // nothing left to clear: free
  });

  it('damaged saved picks are ignored instead of crashing', () => {
    const s = newGame('Atn', SEED);
    (s.player as any).attune = { sword: 'edge_deep', bow: [null, 'string_eye'], staff: ['nope'] };
    s.player.xp.combat = xpForLevel(40);
    const g = new Game(migrate(JSON.parse(JSON.stringify(s))), SEED);
    expect(() => g.recalc()).not.toThrow();
    expect(activeAttunements(g.p, 'sword').size).toBe(0);
    expect(activeAttunements(g.p, 'bow').size).toBe(0);
    expect(pickAttunement(g, 'staff', 'rod_well')).toBe('ok');
  });
});

describe('QA6: bonds & goals', () => {
  it('opinion maps stay bounded, finite and clamped whatever is thrown at them', () => {
    const g = new Game(newGame('B', SEED), SEED);
    const a = g.s.agents[0];
    a.bonds = { ghost: NaN, inf: Infinity } as Record<string, number>;
    expect(affinity(a, 'ghost')).toBe(0);
    adjustBond(a, 'ghost', 5);
    expect(a.bonds!.ghost).toBe(5);
    adjustBond(a, 'x', NaN);
    adjustBond(a, 'x', Infinity);
    adjustBond(a, a.id, 50);
    expect(a.bonds!.x).toBeUndefined();
    expect(a.bonds![a.id]).toBeUndefined();
    for (let i = 0; i < 40; i++) adjustBond(a, 'p' + i, i % 2 ? 1000 : -1000);
    expect(Object.keys(a.bonds!).length).toBeLessThanOrEqual(BOND_CAP);
    for (const v of Object.values(a.bonds!) as number[]) expect(Number.isFinite(v) && Math.abs(v) <= 100).toBe(true);
    fadeBonds(a);
    expect(badNumbers(a.bonds)).toEqual([]);
    expect(goalProgress(a, { kind: 'gear', label: 'x', set: 0, gold: NaN })).toBeGreaterThanOrEqual(0);
    expect(goalProgress(a, { kind: 'mat', label: 'x', set: 0, mat: undefined, qty: 0 })).toBe(0);
  });

  it('agents leaving the realm are forgotten by everyone who had an opinion of them', () => {
    const g = new Game(newGame('B', SEED), SEED);
    const [a, b] = online(g, 2);
    adjustBond(a, b.id, 60);
    b.online = false;
    b.toggleAt = g.now + 1;
    b.quitAt = g.now; // quits at the next login
    g.sim.catchUp(3600, { step: 600 });
    expect(g.sim.byId(b.id)).toBeUndefined();
    expect(a.bonds?.[b.id]).toBeUndefined();
  });

  it('gift cooldown: one gift per 6h, materials move but no gold is created', () => {
    const g = new Game(newGame('B', SEED), SEED);
    const [a] = online(g, 1);
    adjustBond(a, 'player', GIFT_MIN + 1);
    a.bag = { ore_copper: 4 };
    const u0 = unaccounted(g);
    expect(g.sim.bonds.maybeGift(a, true)).toBe(true);
    expect(a.bag.ore_copper).toBeGreaterThanOrEqual(1); // never gives away the last one
    a.bag.ore_copper = 20;
    g.s.time += GIFT_COOLDOWN - 1;
    expect(g.sim.bonds.maybeGift(a, true)).toBe(false);
    g.s.time += 2;
    expect(g.sim.bonds.maybeGift(a, true)).toBe(true);
    expect(unaccounted(g)).toBeCloseTo(u0, 6);
  });

  it('a rival undercuts the player just below their ask, never under the floor and never raises a cheap ask', () => {
    const g = new Game(newGame('B', SEED), SEED);
    const [a] = online(g, 1);
    adjustBond(a, 'player', RIVAL - 5);
    const B = g.sim.bonds;
    expect(B.rivalPrice(a, 'ore_copper', 10.5, { owner: 'player', price: 10 }, 2)).toBeCloseTo(9.7, 5);
    expect(B.rivalPrice(a, 'ore_copper', 10.5, { owner: 'player', price: 10 }, 9.9)).toBe(9.9);
    expect(B.rivalPrice(a, 'ore_copper', 8, { owner: 'player', price: 10 }, 2)).toBe(8);
    expect(B.rivalPrice(a, 'ore_copper', 20, { owner: 'player', price: 10 }, 2)).toBe(20);
    expect(B.rivalPrice(a, 'ore_copper', 10.5, { owner: 'someone', price: 10 }, 2)).toBe(10.5);
    expect(B.rivalPrice(a, 'ore_copper', 10.5, null, 2)).toBe(10.5);
    adjustBond(a, 'player', 100);
    expect(B.rivalPrice(a, 'ore_copper', 10.5, { owner: 'player', price: 10 }, 2)).toBe(10.5);
  });

  it('commissioned gear goals balance the ledger; a broke saver pays nothing', () => {
    const g = new Game(newGame('B', SEED), SEED);
    const [a] = online(g, 1);
    a.goal = { kind: 'gear', label: 'a fine Sword', set: g.now, gold: 300, base: 'sword', tier: 0, ilvl: 3 };
    a.gold = 299;
    const u0 = unaccounted(g);
    g.sim.bonds.completeGoal(a); // forced while short: no charge, no item
    expect(a.gold).toBe(299);
    a.goal = { kind: 'gear', label: 'a fine Sword', set: g.now, gold: 300, base: 'sword', tier: 0, ilvl: 3 };
    a.gold = 450;
    const u1 = unaccounted(g);
    g.sim.bonds.tick(a);
    expect(a.goal).toBeUndefined();
    expect(a.gold).toBeGreaterThanOrEqual(150); // + whatever the old piece sold for
    expect(unaccounted(g)).toBeCloseTo(u1, 6);
    void u0;
    // stale goals are given up after 5 days
    a.goal = { kind: 'mat', label: 'x', set: g.now, mat: 'ore_copper', qty: 1e6 };
    g.s.time += 5 * 86400 + 1;
    g.sim.bonds.tick(a);
    expect(a.goal).toBeUndefined();
  });
});

describe('QA6: guilds 2.0', () => {
  it('hall upgrades: insufficient or damaged banks refuse without touching anything', () => {
    const g = warmed();
    const G = g.sim.guilds;
    g.p.gold = PLAYER_FOUND_FEE;
    expect(G.found('Quiet Lamps')).toBeNull();
    const gd = G.playerGuild!;
    const cost = HALL_BY_ID.coffer.costs[0];
    gd.bank = cost - 1;
    const u0 = unaccounted(g);
    expect(G.playerBuild('coffer')).toMatch(/bank needs/);
    gd.bank = NaN;
    expect(G.playerBuild('coffer')).toMatch(/bank needs/);
    expect(G.hallLevel(gd, 'coffer')).toBe(0);
    gd.bank = cost - 1;
    expect(unaccounted(g)).toBeCloseTo(u0, 6);
    expect(G.donate(0)).toBe(false);
    expect(G.donate(NaN)).toBe(false);
    g.p.gold = 1;
    const u1 = unaccounted(g);
    expect(G.donate(1)).toBe(true);
    expect(G.playerBuild('coffer')).toBeNull();
    expect(gd.bank).toBe(0);
    expect(unaccounted(g)).toBeCloseTo(u1, 6);
    // damaged hall levels are read as a sane level
    gd.hall = { ring: 99, loft: NaN as never, bench: -3 };
    expect(G.hallLevel(gd, 'ring')).toBe(3);
    expect(G.hallLevel(gd, 'loft')).toBe(0);
    expect(G.hallLevel(gd, 'bench')).toBe(0);
    expect(G.playerBuild('ring')).toMatch(/fully built/);
  });

  it('the contest rolls over across an offline week; a save from a "future" week resets instead of freezing', () => {
    const g = warmed();
    const G = g.sim.guilds;
    expect(G.list.length).toBeGreaterThan(0);
    const wk = G.contest.week;
    G.contest.pts[G.list[0].id] = [50, 0, 0];
    const laurels = G.list.reduce((t, x) => t + (x.laurels ?? 0), 0);
    const champs = g.s.guilds!.champions?.length ?? 0;
    g.s.time = (wk + 1) * CONTEST_WEEK - 600;
    g.sim.catchUp(2 * 86400, { step: 1200 });
    expect(G.contest.week).toBeGreaterThan(wk);
    expect(G.list.reduce((t, x) => t + (x.laurels ?? 0), 0)).toBeGreaterThan(laurels);
    expect(g.s.guilds!.champions!.length).toBeGreaterThan(champs);
    expect(G.contestLeft).toBeGreaterThan(0);
    expect(G.contestLeft).toBeLessThanOrEqual(CONTEST_WEEK);
    // damaged save: a contest week ahead of world time
    g.s.guilds!.contest = { week: G.contest.week + 50, pts: {} };
    expect(G.contestLeft).toBeLessThanOrEqual(CONTEST_WEEK);
  });

  it('a guild dissolving mid-contest drops out cleanly; the rest still get crowned', () => {
    const g = warmed();
    const G = g.sim.guilds;
    expect(G.list.length).toBeGreaterThan(1);
    const [gone, stay] = G.list;
    G.contest.pts[gone.id] = [9999, 0, 0];
    G.contest.pts[stay.id] = [5, 0, 0];
    const u0 = unaccounted(g);
    // everyone in `gone` leaves the realm at once
    const ids = new Set(gone.members);
    g.s.agents = g.s.agents.filter((a) => !ids.has(a.id));
    for (const id of ids) (g.sim as any).index.delete(id);
    const bank = gone.bank;
    G.tick(1);
    expect(G.list.includes(gone)).toBe(false);
    expect(G.contest.pts[gone.id]).toBeUndefined();
    expect(G.standings().every((s) => s.gd !== gone)).toBe(true);
    // the bank left through the ledger (the removed agents' gold did not: we removed them by hand)
    expect((g.s.ledger.goldOut.guild ?? 0)).toBeGreaterThanOrEqual(bank);
    void u0;
    const laurels = stay.laurels ?? 0;
    const top = G.standings()[0].gd;
    g.s.time = (G.contest.week + 1) * CONTEST_WEEK + 1;
    G.tick(1);
    expect(G.list.includes(gone)).toBe(false);
    expect((top.laurels ?? 0) - (top === stay ? laurels : 0)).toBeGreaterThan(0);
  });

  it('guild tags are looked up per adventurer, not borrowed by a player sharing their name', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const gd = G.list.find((x) => x.members.length > 0)!;
    const a = g.sim.byId(gd.members.find((m) => m !== 'player')!)!;
    g.p.gold = PLAYER_FOUND_FEE;
    g.p.name = a.name;
    expect(G.found('Name Thieves')).toBeNull();
    expect(G.tagForName(a.name)).toBe(gd);
    expect(G.guildOf(a.id)).toBe(gd);
    expect(G.guildOf('player')).toBe(G.playerGuild);
  });
});

describe('QA6: long live sim', () => {
  it('an hour live: ledger balanced, no NaN anywhere in the saved state', () => {
    const g = warmed(6161);
    const u0 = unaccounted(g);
    for (let i = 0; i < 3600 * 2; i++) g.update(0.5);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
    expect(badNumbers(g.s)).toEqual([]);
    for (const a of g.s.agents) for (const v of Object.values(a.bonds ?? {})) expect(Math.abs(v)).toBeLessThanOrEqual(100);
  }, 60_000);
});
