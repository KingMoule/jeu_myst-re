import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { CONTEST_WEEK, contestPoints, HALL, HALL_BY_ID, PLAYER_FOUND_FEE } from '../src/game/guilds';
import { levelForXp } from '../src/data/skills';
import { ledgerTotals, moneySupply } from '../src/game/history';

const SEED = 5150;
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function warmed(seed = SEED) {
  const g = new Game(newGame('Hallkeeper', seed), seed);
  g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 600 });
  return g;
}

describe('guilds 2.0: hall upgrades', () => {
  it('a leader buys an upgrade from the bank: ledgered sink, money supply stays consistent', () => {
    const g = warmed();
    const G = g.sim.guilds;
    g.p.gold = PLAYER_FOUND_FEE + 5000;
    expect(G.found('Brass Owls')).toBeNull();
    const gd = G.playerGuild!;
    expect(G.playerBuild('ring')).toMatch(/bank needs/);
    const u0 = unaccounted(g);
    expect(G.donate(3000)).toBe(true);
    expect(gd.bank).toBe(3000);
    expect(unaccounted(g)).toBeCloseTo(u0, 3); // a transfer
    const out0 = g.s.ledger.goldOut.guildhall ?? 0;
    expect(G.playerBuild('ring')).toBeNull();
    expect(G.hallLevel(gd, 'ring')).toBe(1);
    expect(gd.bank).toBe(3000 - HALL_BY_ID.ring.costs[0]);
    expect((g.s.ledger.goldOut.guildhall ?? 0) - out0).toBe(HALL_BY_ID.ring.costs[0]);
    expect(unaccounted(g)).toBeCloseTo(u0, 3);
    // non-leaders can't spend the bank
    const a = g.s.agents.find((x) => !G.guildOf(x.id))!;
    G.join(gd, a);
    gd.leader = a.id;
    expect(G.playerBuild('loft')).toMatch(/leader/);
  });

  it('perks apply: XP, repair cost and monster gold', () => {
    const g = warmed();
    const G = g.sim.guilds;
    g.p.gold = PLAYER_FOUND_FEE;
    expect(G.found('Lamp Wardens')).toBeNull();
    const gd = G.playerGuild!;
    const x0 = g.p.xp.mining;
    g.addXp('mining', 100);
    const plain = g.p.xp.mining - x0;
    gd.hall = { loft: 3, bench: 2, coffer: 1, ring: 2 };
    const x1 = g.p.xp.mining;
    g.addXp('mining', 100);
    expect((g.p.xp.mining - x1) / plain).toBeCloseTo(1 + (3 * HALL_BY_ID.loft.per) / 100, 5);
    expect(G.repairMult('player')).toBeCloseTo(1 - (2 * HALL_BY_ID.bench.per) / 100, 5);
    expect(G.goldMult('player')).toBeCloseTo(1 + HALL_BY_ID.coffer.per / 100, 5);
    expect(G.xpBoost('player', 'combat', 0)).toBe(1);
    // agent members get them too
    const a = g.s.agents.find((x) => !G.guildOf(x.id))!;
    G.join(gd, a);
    const ax = a.xp.combat;
    g.sim.grantXp(a, 'combat', 100);
    expect(a.xp.combat - ax).toBeCloseTo(100 * (1 + (2 * HALL_BY_ID.ring.per) / 100), 5);
  });

  it('agent guilds buy upgrades over a long seeded sim, and the books balance', () => {
    const g = warmed();
    const u0 = unaccounted(g);
    g.sim.catchUp(22 * 86400, { maxSeconds: 22 * 86400, step: 3600 });
    const G = g.sim.guilds;
    const levels = G.list.reduce((t, gd) => t + HALL.reduce((u, h) => u + G.hallLevel(gd, h.id), 0), 0);
    expect(levels).toBeGreaterThan(0);
    expect(g.s.ledger.goldOut.guildhall ?? 0).toBeGreaterThan(0);
    for (const gd of G.list) expect(Number.isFinite(gd.bank) && gd.bank >= 0).toBe(true);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
    // weeks went by: champions were crowned from real points
    expect((g.s.guilds!.champions ?? []).length).toBeGreaterThanOrEqual(2);
    expect(G.list.some((gd) => (gd.laurels ?? 0) > 0)).toBe(true);
  }, 90000);
});

describe('guilds 2.0: weekly contest', () => {
  it('scores member deeds, rolls over weekly and crowns a winner', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const [ga, gb] = G.list;
    // reset to a clean week
    g.s.guilds!.contest = { week: Math.floor(g.s.time / CONTEST_WEEK), pts: {} };
    const a = g.sim.byId(ga.members[0])!;
    const b = g.sim.byId(gb.members[0])!;
    const want = [contestPoints(50000, levelForXp(a.xp.combat)), contestPoints(20000, levelForXp(a.xp.mining)), contestPoints(30000, levelForXp(b.xp.smithing))];
    g.sim.grantXp(a, 'combat', 50000);
    g.sim.grantXp(a, 'mining', 20000);
    g.sim.grantXp(b, 'smithing', 30000);
    if (want[2] >= want[0] + want[1]) g.sim.grantXp(a, 'combat', 1e7); // make sure ga leads
    const st = G.standings();
    const sa = st.find((x) => x.gd === ga)!;
    if (want[2] < want[0] + want[1]) expect(sa.pts[0]).toBeCloseTo(want[0], 5);
    expect(sa.pts[1]).toBeCloseTo(want[1], 5);
    expect(st.find((x) => x.gd === gb)!.pts[2]).toBeCloseTo(want[2], 5);
    expect(st[0].gd).toBe(ga);
    const laurels = ga.laurels ?? 0;
    const champs = (g.s.guilds!.champions ?? []).length;
    // jump past the week's end
    const week = G.contest.week;
    g.s.time = (week + 1) * CONTEST_WEEK + 5;
    g.sim.guilds.tick(1);
    expect(G.contest.week).toBe(week + 1);
    expect(Object.keys(G.contest.pts).length).toBe(0);
    expect(ga.laurels).toBe(laurels + 1);
    const last = g.s.guilds!.champions!.at(-1)!;
    expect(g.s.guilds!.champions!.length).toBe(champs + 1);
    expect(last.tag).toBe(ga.tag);
    expect(last.pts).toBe(Math.round(sa.total));
    expect(g.chat.some((m) => m.text.includes('Weekly Guild Contest') && m.text.includes(ga.tag))).toBe(true);
    // a quiet week crowns nobody
    g.s.time = (week + 2) * CONTEST_WEEK + 5;
    g.sim.guilds.tick(1);
    expect(g.s.guilds!.champions!.length).toBe(champs + 1);
  });

  it('old saves (no hall, contest or laurels) and damaged contest data load and run', () => {
    const g = warmed();
    const json = JSON.parse(JSON.stringify(g.s));
    for (const gd of json.guilds.list) {
      delete gd.hall;
      delete gd.laurels;
    }
    delete json.guilds.contest;
    delete json.guilds.champions;
    const g2 = new Game(migrate(json), SEED);
    expect(g2.sim.guilds.standings().length).toBe(g2.s.guilds!.list.length);
    g2.sim.catchUp(8 * 86400, { maxSeconds: 8 * 86400, step: 900 });
    expect(g2.s.guilds!.champions!.length).toBeGreaterThanOrEqual(1);

    const bad = JSON.parse(JSON.stringify(g2.s));
    bad.guilds.contest = { week: 'x', pts: null };
    bad.guilds.list[0].hall = { ring: 99, loft: -3, bench: 'a' };
    const g3 = new Game(migrate(bad), SEED);
    const gd = g3.s.guilds!.list[0];
    expect(g3.sim.guilds.hallLevel(gd, 'ring')).toBe(3);
    expect(g3.sim.guilds.hallLevel(gd, 'loft')).toBe(0);
    expect(g3.sim.guilds.hallLevel(gd, 'bench')).toBe(0);
    expect(g3.sim.guilds.nextCost(gd, 'ring')).toBeNull();
    g3.sim.catchUp(86400, { step: 900 });
    expect(Number.isFinite(g3.sim.guilds.contest.week)).toBe(true);
  }, 120000);
});
