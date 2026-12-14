import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { PLAYER_FOUND_FEE, type Guild } from '../src/game/guilds';
import { CHAIN_RENOWN, CHAIN_STEPS, RACE_LEN, RACE_RENOWN, racePrize } from '../src/game/questchains';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { CHAIN_THEMES } from '../src/data/guilds';
import { guildsTabHtml } from '../src/ui/guildui';
import { printIssue } from '../src/game/chronicle';
import type { AgentState } from '../src/game/state';

const SEED = 5151;
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
let warmSave: string | null = null;
/** A realm half a day in (simulated once, then cloned through a save round-trip). */
function warmed() {
  if (!warmSave) {
    const g = new Game(newGame('Chainer', SEED), SEED);
    g.sim.catchUp(43200, { maxSeconds: 43200, step: 600 });
    warmSave = JSON.stringify(g.s);
  }
  return new Game(migrate(JSON.parse(warmSave)), SEED);
}
/** The player founds a guild with two guildless adventurers in it. */
function playerGuild(g: Game): { gd: Guild; mates: AgentState[] } {
  const G = g.sim.guilds;
  g.p.gold = PLAYER_FOUND_FEE;
  expect(G.found('Tin Kettles')).toBeNull();
  const gd = G.playerGuild!;
  const mates = g.s.agents.filter((a) => !G.guildOf(a.id)).slice(0, 2);
  for (const a of mates) {
    G.join(gd, a);
    a.online = true;
  }
  expect(gd.members.length).toBe(3);
  return { gd, mates };
}
/** Let the guild's next quest go up now (through the real quest board tick). */
function postNext(g: Game, gd: Guild) {
  const G = g.sim.guilds;
  if (!G.questOf(gd)) G.tick(20);
  const q = G.questOf(gd);
  if (q) {
    q.state = q.state === 'open' ? 'lapsed' : q.state;
    q.next = g.now;
  }
  G.tick(20);
  const nq = G.questOf(gd)!;
  expect(nq.state).toBe('open');
  return nq;
}
/** Finish the open quest with one last real deed. */
function finish(g: Game, gd: Guild, mate: AgentState) {
  const G = g.sim.guilds;
  const q = G.questOf(gd)!;
  q.have = q.need - 1;
  if (q.kind === 'skill') G.xpBoost('player', q.skill!, 20);
  else if (q.kind === 'craft') G.xpBoost('player', 'smithing', 20);
  else {
    // a slay step counts kills in its zone: put the mate on a spawner there
    const sp = g.world.spawners.find((s) => g.world.zoneAt(s.x, s.y) === q.zone)!;
    mate.x = sp.x;
    mate.y = sp.y;
    G.xpBoost(mate.id, 'combat', 20);
  }
  expect(q.state).toBe('done');
}

describe('guilds 4.0: quest chains', () => {
  it('a chain sets its steps in order, completes and pays a ledgered bonus with renown', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const C = G.chains;
    const { gd, mates } = playerGuild(g);
    const u0 = unaccounted(g);
    C.begin(gd, 0);
    const kinds = CHAIN_THEMES[0].kinds;
    const renown0 = gd.renown;
    const done0 = gd.questsDone ?? 0;
    const bank0 = gd.bank;
    for (let i = 0; i < CHAIN_STEPS; i++) {
      const q = postNext(g, gd);
      expect(q.chain).toBe(i + 1);
      expect(q.kind).toBe(kinds[i]);
      expect(g.chat.some((m) => m.kind === 'system' && m.text.includes(`step ${i + 1}/${CHAIN_STEPS}`))).toBe(true);
      expect(guildsTabHtml(g)).toContain('⛓');
      finish(g, gd, mates[0]);
      if (i < CHAIN_STEPS - 1) expect(C.chainOf(gd)!.step).toBe(i + 1);
    }
    expect(C.chainOf(gd)).toBeNull();
    expect(gd.chainsDone).toBe(1);
    expect(gd.questsDone).toBe(done0 + CHAIN_STEPS);
    expect(gd.renown).toBe(renown0 + 3 * CHAIN_STEPS + CHAIN_RENOWN);
    expect(gd.bank).toBeGreaterThan(bank0);
    expect(g.s.ledger.goldIn.guildchain ?? 0).toBeGreaterThan(0);
    expect(C.chainLog.at(-1)!.chain).toBe(CHAIN_THEMES[0].name);
    expect(g.chat.some((m) => m.kind === 'event' && m.text.includes(`completed the quest chain "${CHAIN_THEMES[0].name}"`))).toBe(true);
    expect(g.chat.some((m) => m.kind === 'guild')).toBe(true);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1e-6);
    // the next quest is a plain one or a fresh chain, never a stale step
    const q = postNext(g, gd);
    expect(q.chain === undefined || q.chain === 1).toBe(true);
  });

  it('a lapsed step breaks the chain', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const { gd } = playerGuild(g);
    G.chains.begin(gd, 2);
    const q = postNext(g, gd);
    expect(q.chain).toBe(1);
    g.s.time = q.ends + 1;
    G.tick(20);
    expect(q.state).toBe('lapsed');
    expect(G.chains.chainOf(gd)).toBeNull();
    expect(g.chat.some((m) => m.text.includes('broke at step 1'))).toBe(true);
  });

  it('guilds take on chains by themselves over a few simulated days, offline too', () => {
    const g = warmed();
    const u0 = unaccounted(g);
    g.sim.catchUp(3 * 86400, { maxSeconds: 3 * 86400, step: 600 });
    const G = g.sim.guilds;
    const chained = G.list.some((gd) => G.chains.chainOf(gd)) || G.chains.chainLog.length > 0;
    expect(chained).toBe(true);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
  });
});

describe('guilds 4.0: inter-guild quest races', () => {
  function rival(g: Game, mine: Guild): Guild {
    const G = g.sim.guilds;
    let other = G.list.find((x) => x !== mine && x.members.length >= 2);
    if (!other) {
      other = G.list.find((x) => x !== mine)!;
      const a = g.s.agents.find((x) => !G.guildOf(x.id))!;
      G.join(other, a);
    }
    return other;
  }

  it('the first guild to reach the mark wins renown, a pennant and a ledgered bank prize', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const C = G.chains;
    const { gd } = playerGuild(g);
    const other = rival(g, gd);
    const u0 = unaccounted(g);
    const R = C.startRace(gd, other, 'craft');
    expect(R.need).toBeGreaterThanOrEqual(15);
    expect(g.chat.some((m) => m.kind === 'event' && m.text.includes('guild race is called'))).toBe(true);
    expect(guildsTabHtml(g)).toContain('Guild Race');
    const renown0 = gd.renown;
    const bank0 = gd.bank;
    const in0 = g.s.ledger.goldIn.guildrace ?? 0;
    G.xpBoost('player', 'logging', 10); // not a craft: no progress
    expect(C.raceScore()!.ha).toBe(0);
    // the rival gets a head start, the player still gets there first
    R.have[other.id] = R.need - 5;
    R.have[gd.id] = R.need - 3;
    for (let i = 0; i < 3; i++) G.xpBoost('player', 'smithing', 10);
    expect(C.race).toBeNull();
    expect(gd.racesWon).toBe(1);
    expect(gd.renown).toBe(renown0 + RACE_RENOWN);
    expect(gd.bank - bank0).toBe(racePrize(R.need));
    expect((g.s.ledger.goldIn.guildrace ?? 0) - in0).toBe(racePrize(R.need));
    const res = C.raceLog.at(-1)!;
    expect(res.winner).toBe('a');
    expect(res.bell).toBe(false);
    expect(g.chat.some((m) => m.text.includes('Your guild won the race'))).toBe(true);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1e-6);
    expect(g.s.guilds!.raceNext!).toBeGreaterThan(g.now);
  });

  it('on the bell the guild further along takes it without a prize; draws give nobody anything', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const C = G.chains;
    const { gd } = playerGuild(g);
    const other = rival(g, gd);
    const R = C.startRace(gd, other, 'skill');
    R.have[other.id] = 4;
    const bank0 = other.bank;
    const won0 = other.racesWon ?? 0;
    g.s.time = R.start + RACE_LEN + 1;
    C.tick(20);
    expect(C.race).toBeNull();
    expect(other.racesWon).toBe(won0 + 1);
    expect(other.bank).toBe(bank0);
    expect(C.raceLog.at(-1)!.bell).toBe(true);
    // a dead heat
    g.s.guilds!.raceNext = 0;
    const R2 = C.startRace(gd, other, 'slay');
    g.s.time = R2.ends;
    C.tick(20);
    expect(C.raceLog.at(-1)!.winner).toBe('');
  });

  it('races are called and resolved during offline catch-up with the gold accounted', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const { gd } = playerGuild(g);
    G.chains.startRace(gd, rival(g, gd), 'skill');
    const u0 = unaccounted(g);
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
    expect(G.chains.raceLog.length).toBeGreaterThan(0);
    for (const r of G.chains.raceLog) {
      expect(r.haveA).toBeLessThanOrEqual(r.need);
      expect(r.haveB).toBeLessThanOrEqual(r.need);
    }
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
    expect(() => printIssue(g, true)).not.toThrow();
  });

  it("uses its own dice: the realm's shared RNG is untouched by chains and races", () => {
    const g = warmed();
    const G = g.sim.guilds;
    const { gd } = playerGuild(g);
    const other = rival(g, gd);
    const st = g.sim.r.state;
    G.chains.begin(gd);
    G.chains.onPost(gd);
    G.chains.startRace(gd, other);
    expect(g.sim.r.state).toBe(st);
  });
});

describe('guilds 4.0: saves', () => {
  it('a chain and a race survive a save round-trip mid-way', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const { gd, mates } = playerGuild(g);
    G.chains.begin(gd, 5);
    postNext(g, gd);
    finish(g, gd, mates[0]);
    const other = G.list.find((x) => x !== gd)!;
    const R = G.chains.startRace(gd, other, 'craft');
    G.xpBoost('player', 'cooking', 10);
    expect(R.have[gd.id]).toBe(1);
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    const G2 = g2.sim.guilds;
    const gd2 = G2.playerGuild!;
    const c = G2.chains.chainOf(gd2)!;
    expect(c.name).toBe(CHAIN_THEMES[5].name);
    expect(c.step).toBe(1);
    expect(c.by.player).toBeGreaterThan(0);
    expect(G2.chains.raceScore()!.ha).toBe(1);
    const q = postNext(g2, gd2);
    expect(q.chain).toBe(2);
    expect(q.kind).toBe(CHAIN_THEMES[5].kinds[1]);
  });

  it('old saves without chain/race fields, and damaged ones, load and run', () => {
    const g = warmed();
    const s = JSON.parse(JSON.stringify(g.s));
    for (const k of ['chains', 'chainLog', 'race', 'races', 'raceNext']) delete s.guilds[k];
    for (const gd of s.guilds.list) {
      delete gd.chainsDone;
      delete gd.racesWon;
      for (const q of Object.values(s.guilds.quests ?? {}) as { chain?: number }[]) delete q.chain;
    }
    const g1 = new Game(migrate(s), SEED);
    const u1 = unaccounted(g1);
    g1.sim.guilds.tick(20);
    expect(() => guildsTabHtml(g1)).not.toThrow();
    g1.sim.catchUp(4 * 3600, { maxSeconds: 4 * 3600, step: 600 });
    expect(Math.abs(unaccounted(g1) - u1)).toBeLessThan(1);

    const d = JSON.parse(JSON.stringify(g.s));
    d.guilds.chains = { [d.guilds.list[0].id]: { theme: 99, step: 'x' }, junk: 'no' };
    d.guilds.chainLog = [null, { t: 'x' }];
    d.guilds.race = { a: 'nope', b: d.guilds.list[0].id, kind: 'skill', need: 10 };
    d.guilds.races = 'bad';
    d.guilds.raceNext = 'soon';
    d.guilds.list[0].chainsDone = -3;
    d.guilds.list[0].racesWon = NaN;
    const g2 = new Game(migrate(d), SEED);
    const G2 = g2.sim.guilds;
    const u2 = unaccounted(g2);
    G2.tick(20);
    expect(G2.chains.chainOf(G2.list[0])).toBeNull();
    expect(G2.chains.race).toBeNull();
    expect(G2.chains.raceLog).toEqual([]);
    expect(G2.chains.chainLog).toEqual([]);
    expect(G2.list[0].chainsDone).toBe(0);
    expect(() => guildsTabHtml(g2)).not.toThrow();
    g2.sim.catchUp(3600, { maxSeconds: 3600, step: 600 });
    expect(Math.abs(unaccounted(g2) - u2)).toBeLessThan(1);
    // a damaged running race repaired in place: progress clamped, strangers dropped
    const a = G2.list[0];
    const b = G2.list[1] ?? G2.list[0];
    if (a !== b) {
      const R = G2.chains.startRace(a, b, 'craft');
      R.have = { [a.id]: 1e9, [b.id]: -4, ghost: 3 } as Record<string, number>;
      R.ends = R.start + 1e9;
      const sc = G2.chains.raceScore()!;
      expect(sc.ha).toBe(R.need);
      expect(sc.hb).toBe(0);
      expect(R.ends).toBe(R.start + RACE_LEN);
      expect(R.have.ghost).toBeUndefined();
    }
  });
});
