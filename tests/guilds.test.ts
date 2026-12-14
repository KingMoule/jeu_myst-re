import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { GUILD_CAP, guildBankTotal, PLAYER_FOUND_FEE, sanitizeGuildName } from '../src/game/guilds';
import { moneySupply, ledgerTotals } from '../src/game/history';

const SEED = 4242;

function warmed() {
  const g = new Game(newGame('Guildless', SEED), SEED);
  g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 600 });
  return g;
}

describe('guilds', () => {
  it('form during a catch-up with valid, unique members', () => {
    const g = warmed();
    const G = g.sim.guilds;
    expect(G.list.length).toBeGreaterThanOrEqual(3);
    expect(G.list.length).toBeLessThanOrEqual(8);
    const seen = new Set<string>();
    const tags = new Set<string>();
    for (const gd of G.list) {
      expect(gd.tag).toMatch(/^[A-Z0-9]{3,4}$/);
      expect(tags.has(gd.tag)).toBe(false);
      tags.add(gd.tag);
      expect(gd.members.length).toBeGreaterThan(0);
      expect(gd.members.length).toBeLessThanOrEqual(GUILD_CAP);
      expect(gd.members).toContain(gd.leader);
      expect(Number.isFinite(gd.bank) && gd.bank >= 0).toBe(true);
      for (const m of gd.members) {
        expect(m).not.toBe('player');
        expect(g.sim.byId(m), `member ${m}`).toBeTruthy();
        expect(seen.has(m)).toBe(false);
        seen.add(m);
      }
    }
    expect(G.list.reduce((s, gd) => s + gd.members.length, 0)).toBeGreaterThan(G.list.length);
  });

  it('dues and grants conserve gold (bank counts in the money supply)', () => {
    const g = warmed();
    const before = moneySupply(g.s);
    const l0 = ledgerTotals(g.s);
    for (const a of g.s.agents) a.online = true;
    for (let i = 0; i < 40; i++) g.sim.guilds.tick(3600);
    const l1 = ledgerTotals(g.s);
    const delta = l1.gin - l0.gin - (l1.gout - l0.gout);
    expect(moneySupply(g.s) - before).toBeCloseTo(delta, 3);
    expect(guildBankTotal(g.s)).toBeGreaterThan(0);
    for (const a of g.s.agents) expect(a.gold).toBeGreaterThanOrEqual(0);
  });

  it('the player can found (fee is a ledgered sink), get joined and leave', () => {
    const g = warmed();
    const G = g.sim.guilds;
    g.p.gold = 100;
    expect(G.found('Lantern Keepers')).toMatch(/costs/);
    g.p.gold = PLAYER_FOUND_FEE + 50;
    const out0 = g.s.ledger.goldOut.guild ?? 0;
    expect(G.found('  <b>Night</b>   Owls!!  ')).toBeNull();
    const mine = G.playerGuild!;
    expect(mine.name).toBe('bNightb Owls');
    expect(mine.leader).toBe('player');
    expect(g.p.gold).toBe(50);
    expect((g.s.ledger.goldOut.guild ?? 0) - out0).toBe(PLAYER_FOUND_FEE);
    expect(G.tagForName(g.p.name)).toBe(mine);
    expect(G.found('Another One')).toMatch(/already/);
    // an agent joins, then the player leaves: leadership passes on
    const a = g.s.agents.find((x) => !G.guildOf(x.id))!;
    G.join(mine, a);
    expect(G.guildOf(a.id)).toBe(mine);
    G.leave();
    expect(G.playerGuild).toBeNull();
    expect(mine.leader).toBe(a.id);
  });

  it('sanitizes typed names', () => {
    expect(sanitizeGuildName('ab')).toBe('');
    expect(sanitizeGuildName('<script>')).toBe('script');
    expect(sanitizeGuildName('x'.repeat(60)).length).toBe(24);
  });

  it('survives a save round trip, and old saves without guilds load', () => {
    const g = warmed();
    const json = JSON.parse(JSON.stringify(g.s));
    const g2 = new Game(migrate(json), SEED);
    expect(g2.s.guilds!.list.map((x) => x.tag)).toEqual(g.s.guilds!.list.map((x) => x.tag));
    expect(g2.sim.guilds.guildOf(g.s.guilds!.list[0].members[0])?.id).toBe(g.s.guilds!.list[0].id);

    const old = JSON.parse(JSON.stringify(newGame('Oldtimer', 7)));
    delete old.guilds;
    const s = migrate(old);
    expect(s.guilds).toEqual({ list: [], nextId: 1 });
    const g3 = new Game(s, 7);
    g3.sim.catchUp(86400, { step: 900 });
    expect(Array.isArray(g3.s.guilds!.list)).toBe(true);
  });
});
