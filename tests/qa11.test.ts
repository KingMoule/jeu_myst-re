import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { agentDelve } from '../src/game/dungeon';
import { Game } from '../src/game/game';
import { PLAYER_FOUND_FEE, QUEST_BANK_CUT, QUEST_TIME, questPurse, type GuildQuest } from '../src/game/guilds';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { addRep, agentHandIn, playerTitle, repOf, setPlayerTitle, PATRONS, REP_TIERS, TITLE_TIER } from '../src/game/contracts';
import { migrate, newGame } from '../src/game/save';

const SEED = 1111;
let warmSave: string | null = null;
/** A realm one day in (simulated once, then cloned through a save round-trip). */
function warmed(): Game {
  if (!warmSave) {
    const g = new Game(newGame('Questor', SEED), SEED);
    g.sim.catchUp(86400, { maxSeconds: 86400, step: 600 });
    warmSave = JSON.stringify(g.s);
  }
  return new Game(migrate(JSON.parse(warmSave)), SEED);
}
const roundTrip = (g: Game, mut?: (raw: any) => void) => {
  const raw = JSON.parse(JSON.stringify(g.s));
  mut?.(raw);
  return new Game(migrate(raw), SEED);
};
function badNumbers(v: unknown, path = 's', out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(`${path}=${v}`);
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, out, seen);
  }
  return out;
}
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
/** The player founds a guild and is handed an open quest. */
function withQuest(g: Game, q: Partial<GuildQuest>) {
  const G = g.sim.guilds;
  g.p.gold = PLAYER_FOUND_FEE;
  expect(G.found('Brass Lanterns')).toBeNull();
  const gd = G.playerGuild!;
  const quest: GuildQuest = { kind: 'skill', skill: 'mining', need: 10, have: 0, posted: g.now, ends: g.now + QUEST_TIME, by: {}, state: 'open', ...q };
  G.quests[gd.id] = quest;
  return { G, gd, q: quest };
}

describe('QA11: a living realm over days', () => {
  it('live play plus three days offline: no NaN, no empty or negative bag stacks, unique ids, bounded logs', () => {
    const g = warmed();
    for (let t = 0; t < 600; t += 0.5) g.update(0.5);
    g.sim.catchUp(3 * 86400, { step: 900 });
    expect(badNumbers(g.s)).toEqual([]);
    for (const a of g.s.agents) for (const [k, v] of Object.entries(a.bag)) expect(v, `${a.name} ${k}`).toBeGreaterThan(0);
    expect(new Set(g.s.agents.map((a) => a.id)).size).toBe(g.s.agents.length);
    expect(new Set(g.s.agents.map((a) => a.name)).size).toBe(g.s.agents.length);
    for (const a of g.s.agents) expect(a.deeds?.length ?? 0).toBeLessThanOrEqual(8);
    for (const h of Object.values(g.s.market.history)) expect(h.length).toBeLessThanOrEqual(400);
    const oid = g.s.market.orders.map((o) => o.id);
    expect(new Set(oid).size).toBe(oid.length);
    const gids = g.sim.guilds.list.map((gd) => gd.id);
    expect(new Set(gids).size).toBe(gids.length);
    // the round trip keeps the realm as it was
    const h = roundTrip(g);
    expect(h.s.agents.length).toBe(g.s.agents.length);
    expect(badNumbers(h.s)).toEqual([]);
  });
});

describe('QA11: guild quests', () => {
  it('damaged contributions are dropped on load instead of concatenating, and the payout stays ledgered', () => {
    const g = warmed();
    const { q } = withQuest(g, { by: { player: 'abc' as any, ghost: NaN as any, other: -4 } });
    q.have = -3;
    const g2 = roundTrip(g);
    const G2 = g2.sim.guilds;
    const q2 = G2.questOf(G2.playerGuild)!;
    expect(q2.by).toEqual({});
    expect(q2.have).toBe(0);
    const u0 = unaccounted(g2);
    const gold0 = g2.p.gold;
    for (let i = 0; i < 10; i++) g2.addXp('mining', 5);
    expect(q2.state).toBe('done');
    expect(typeof q2.by.player).toBe('number');
    const purse = questPurse(q2);
    expect(g2.p.gold - gold0).toBe(purse - Math.round(purse * QUEST_BANK_CUT));
    expect(Math.abs(unaccounted(g2) - u0)).toBeLessThan(1);
    expect(badNumbers(g2.s)).toEqual([]);
  });

  it('an open quest saved over its line completes on the next deed (no negative top-up offline)', () => {
    const g = warmed();
    withQuest(g, { have: 50, need: 10 });
    const g2 = roundTrip(g);
    const G2 = g2.sim.guilds;
    const q2 = G2.questOf(G2.playerGuild)!;
    expect(q2.have).toBe(10);
    g2.addXp('mining', 5);
    expect(q2.state).toBe('done');
    expect(Object.values(q2.by).every((v) => v > 0)).toBe(true);
  });

  it('damaged guild prestige counters are healed instead of staying NaN', () => {
    const g = warmed();
    const G = g.sim.guilds;
    expect(G.list.length).toBeGreaterThan(0);
    const g2 = roundTrip(g, (raw) => {
      raw.guilds.list[0].renown = 'lots';
      raw.guilds.list[0].crowns = NaN;
      raw.guilds.list[0].questsDone = -2;
    });
    g2.sim.guilds.tick(20);
    const gd = g2.sim.guilds.list.find((x) => x.id === G.list[0].id)!;
    expect(gd.renown).toBe(0);
    expect(gd.crowns).toBe(0);
    expect(gd.questsDone).toBe(0);
    g2.sim.catchUp(6 * 3600, { step: 600 });
    expect(badNumbers(g2.s.guilds)).toEqual([]);
  });
});

describe('QA11: party delves', () => {
  it('a party run on damaged adventurers keeps every counter finite and the gold ledgered', () => {
    const g = roundTrip(warmed(), (raw) => {
      raw.agents[1].deaths = undefined;
      raw.agents[1].kills = 'x';
      raw.agents[2].deepest = 'x';
      raw.agents[0].bag.sigil_gilt = 3;
    });
    const ags = g.s.agents.slice(0, 3);
    expect(ags[1].deaths).toBe(0);
    expect(ags[1].kills).toBe(0);
    const u0 = unaccounted(g);
    for (let i = 0; i < 60; i++) agentDelve(g, ags[0], new RNG(i), [ags[1], ags[2], ags[1]]);
    expect(badNumbers(g.s.agents)).toEqual([]);
    for (const a of ags) for (const v of Object.values(a.bag)) expect(v).toBeGreaterThan(0);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
  });
});

describe('QA11: contracts with titles', () => {
  it('string or broken standing is repaired on load (no "4025" Exalted by concatenation)', () => {
    const g = warmed();
    const g2 = roundTrip(g, (raw) => {
      raw.contracts.rep = { pell: '40', wynna: NaN, nobody: 99, haldric: -5, wardens: 12 };
      raw.contracts.title = 'pell';
    });
    expect(g2.s.contracts.rep).toEqual({ pell: 40, wardens: 12 });
    addRep(g2.s, 'pell', 25);
    expect(repOf(g2.s, 'pell')).toBe(65);
    // not earned yet: the title isn't worn
    expect(playerTitle(g2.s)).toBeNull();
    const g3 = roundTrip(g, (raw) => (raw.contracts.rep = ['junk']));
    expect(g3.s.contracts.rep).toEqual({});
  });

  it('earning a title, wearing it, and keeping it through a save', () => {
    const g = warmed();
    const p = PATRONS[0];
    addRep(g.s, p.id, REP_TIERS[TITLE_TIER].at);
    expect(setPlayerTitle(g, p.id)).toBe(true);
    expect(setPlayerTitle(g, PATRONS[1].id)).toBe(false);
    const g2 = roundTrip(g);
    expect(playerTitle(g2.s)).toBe(p.title);
  });

  it('an adventurer filling a request leaves no empty stack in the bag', () => {
    const g = warmed();
    const a = g.s.agents[0];
    a.bag = { hide: 2 };
    const id = 9001;
    g.s.contracts.open.push({ id, patron: PATRONS[0].name, mat: 'hide', qty: 2, gold: 20, skill: 'combat', xp: 5, postedAt: 0, expiresAt: g.s.time + 9999 });
    expect(agentHandIn(g, a, id, false)).toBe(true);
    expect('hide' in a.bag).toBe(false);
  });
});

describe('QA11: damaged saves never crash the load', () => {
  it('a broken roster, missing stats and NaN xp are repaired', () => {
    const g = warmed();
    const n = g.s.agents.length;
    const g2 = roundTrip(g, (raw) => {
      raw.agents.push(null, 7, { ...raw.agents[0] }, { id: 'noxp' });
      raw.agents[3].bag = { log_pine: 0, ore_copper: 2 };
      raw.player.stats = null;
      raw.player.xp.mining = NaN;
      raw.agents[4].xp.combat = 'x';
    });
    expect(g2.s.agents.length).toBe(n);
    expect(g2.s.agents[3].bag).toEqual({ ore_copper: 2 });
    expect(g2.p.stats.kills).toBe(0);
    expect(g2.p.xp.mining).toBe(0);
    expect(g2.s.agents[4].xp.combat).toBe(0);
    for (let t = 0; t < 30; t += 0.5) g2.update(0.5);
    g2.sim.catchUp(3600, { step: 600 });
    expect(badNumbers(g2.s)).toEqual([]);
    const g3 = roundTrip(g, (raw) => (raw.agents = 'nope'));
    expect(Array.isArray(g3.s.agents)).toBe(true);
  });

  it('a fresh player can walk, fight and save from minute one', () => {
    const g = new Game(newGame('Newbie', 77), 77);
    for (let t = 0; t < 120; t += 0.25) g.update(0.25);
    const g2 = roundTrip(g);
    expect(g2.p.name).toBe('Newbie');
    expect(badNumbers(g2.s)).toEqual([]);
  });
});
