import { describe, expect, it } from 'vitest';
import { Game, POTION_CD, pickDraught } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { GUILD_CAP, guildBankTotal, PLAYER_FOUND_FEE } from '../src/game/guilds';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { addMat, countMat } from '../src/game/inventory';
import { totalLevel } from '../src/game/state';

const SEED = 9001;
const seeded = (seed = SEED) => new Game(newGame('QA4', seed), seed);
const unaccounted = (g: Game) => {
  const L = ledgerTotals(g.s);
  return moneySupply(g.s) - (L.gin - L.gout);
};
function warmed(seed = SEED) {
  const g = seeded(seed);
  g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 600 });
  return g;
}
/** Every guild invariant we care about. */
function checkGuilds(g: Game) {
  const G = g.sim.guilds;
  const seen = new Set<string>();
  const tags = new Set<string>();
  for (const gd of G.list) {
    expect(Number.isFinite(gd.bank) && gd.bank >= 0, `bank ${gd.bank}`).toBe(true);
    expect(gd.members.length).toBeGreaterThan(0);
    expect(gd.members.length).toBeLessThanOrEqual(GUILD_CAP);
    expect(gd.members).toContain(gd.leader);
    expect(tags.has(gd.tag)).toBe(false);
    tags.add(gd.tag);
    for (const m of gd.members) {
      expect(seen.has(m), `duplicate member ${m}`).toBe(false);
      seen.add(m);
      if (m !== 'player') expect(g.sim.byId(m), `member ${m}`).toBeTruthy();
    }
  }
  expect(G.list.length).toBeLessThanOrEqual(9); // 8 agent guilds + the player's own
}

describe('QA4: player-founded guilds', () => {
  it('refuses bad names, taken names and empty purses without touching gold or the ledger', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const taken = (G.list.find((gd) => gd.name.length <= 24) ?? G.list[0]).name;
    g.p.gold = PLAYER_FOUND_FEE * 3;
    const u0 = unaccounted(g);
    expect(G.found('!!')).toMatch(/name/);
    expect(G.found('a1 2 3 4')).toMatch(/name/);
    expect(G.found(taken.toUpperCase())).toMatch(/taken/);
    expect(g.p.gold).toBe(PLAYER_FOUND_FEE * 3);
    expect(unaccounted(g)).toBeCloseTo(u0, 3);
    g.p.gold = PLAYER_FOUND_FEE - 1;
    expect(G.found('Brass Lanterns')).toMatch(/costs/);
    expect(g.p.gold).toBe(PLAYER_FOUND_FEE - 1);
    expect(G.playerGuild).toBeNull();
    g.p.gold = PLAYER_FOUND_FEE;
    const u1 = unaccounted(g);
    expect(G.found('Brass Lanterns')).toBeNull();
    expect(g.p.gold).toBe(0);
    expect(unaccounted(g)).toBeCloseTo(u1, 3);
    expect(G.playerGuild!.tag).toMatch(/^[A-Z0-9]{3,4}$/);
    checkGuilds(g);
  });

  it('a digits-heavy name still gets a valid, unique tag', () => {
    const g = warmed();
    g.p.gold = PLAYER_FOUND_FEE;
    expect(g.sim.guilds.found("12 Ox-'s 99")).toBeNull();
    const gd = g.sim.guilds.playerGuild!;
    expect(gd.tag).toMatch(/^[A-Z0-9]{3,4}$/);
    checkGuilds(g);
  });

  it('founding clears a pending invite; accepting it afterwards does nothing', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const other = G.list[0];
    G.invite = { guild: other, expires: g.now + 90 };
    g.p.gold = PLAYER_FOUND_FEE;
    expect(G.found('Quiet Kettle')).toBeNull();
    expect(G.invite).toBeNull();
    G.invite = { guild: other, expires: g.now + 90 };
    expect(G.acceptInvite()).toBe(false);
    expect(other.members).not.toContain('player');
    checkGuilds(g);
  });

  it('invites: accept joins once, a full or dissolved guild refuses, expiry declines', () => {
    const g = warmed();
    const G = g.sim.guilds;
    const gd = G.list[0];
    // fill to cap
    for (const a of g.s.agents) if (gd.members.length < GUILD_CAP && !G.guildOf(a.id)) G.join(gd, a);
    G.join(gd, g.s.agents.find((a) => !G.guildOf(a.id))!);
    expect(gd.members.length).toBeLessThanOrEqual(GUILD_CAP);
    if (gd.members.length >= GUILD_CAP) {
      G.invite = { guild: gd, expires: g.now + 90 };
      expect(G.acceptInvite()).toBe(false);
      expect(gd.members).not.toContain('player');
    }
    const open = G.list.find((x) => x.members.length < GUILD_CAP)!;
    G.invite = { guild: open, expires: g.now + 90 };
    expect(G.acceptInvite()).toBe(true);
    expect(G.playerGuild).toBe(open);
    expect(G.tagForName(g.p.name)).toBe(open);
    expect(G.acceptInvite()).toBe(false);
    expect(open.members.filter((m) => m === 'player').length).toBe(1);
    G.leave();
    expect(G.playerGuild).toBeNull();
    // an invite that runs out is declined by update()
    G.invite = { guild: open, expires: g.now + 1 };
    for (let i = 0; i < 30; i++) g.update(0.1);
    expect(G.invite).toBeNull();
    checkGuilds(g);
  });

  it('a lone founder leaving dissolves the guild and its bank leaves through the ledger', () => {
    const g = warmed();
    const G = g.sim.guilds;
    g.p.gold = PLAYER_FOUND_FEE;
    G.found('Solitary Lamp');
    const gd = G.playerGuild!;
    gd.bank = 123; // e.g. a grant reserve left over
    g.p.gold -= 123;
    g.ledger('out', 'test', 0);
    const u0 = unaccounted(g);
    const out0 = g.s.ledger.goldOut.guild ?? 0;
    G.leave();
    expect(G.list).not.toContain(gd);
    expect((g.s.ledger.goldOut.guild ?? 0) - out0).toBe(123);
    // moving gold player -> bank was not ledgered, so the ledger gap is what we started with
    expect(unaccounted(g)).toBeCloseTo(u0, 3);
  });
});

describe('QA4: guilds over time', () => {
  it('a player-led guild survives a week offline; counts stay bounded and gold accounted', () => {
    const g = warmed();
    const G = g.sim.guilds;
    g.p.gold = PLAYER_FOUND_FEE + 10;
    expect(G.found('Long Night Watch')).toBeNull();
    for (const a of g.s.agents.filter((x) => !G.guildOf(x.id)).slice(0, 5)) G.join(G.playerGuild!, a);
    const u0 = unaccounted(g);
    g.sim.catchUp(7 * 86400, { maxSeconds: 7 * 86400, step: 900 });
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
    const mine = G.playerGuild!;
    expect(mine).toBeTruthy();
    checkGuilds(g);
    expect(Number.isFinite(guildBankTotal(g.s))).toBe(true);
    for (const a of g.s.agents) expect(Number.isFinite(a.gold) && a.gold >= 0).toBe(true);
    for (let i = 0; i < 600; i++) g.update(0.25);
    checkGuilds(g);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
  }, 120_000); // a simulated week: ~15 s alone, slower when the whole suite runs in parallel

  it('save/load keeps guilds, membership lookups and the player tag', () => {
    const g = warmed();
    g.p.gold = PLAYER_FOUND_FEE;
    g.sim.guilds.found('Round Trip');
    const before = JSON.stringify(g.s.guilds);
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    expect(JSON.stringify(g2.s.guilds)).toBe(before);
    const G2 = g2.sim.guilds;
    expect(G2.playerGuild?.name).toBe('Round Trip');
    expect(G2.tagForName(g2.p.name)?.name).toBe('Round Trip');
    const member = g2.s.guilds!.list.find((x) => x.members.some((m) => m !== 'player'))!;
    const id = member.members.find((m) => m !== 'player')!;
    expect(G2.guildOf(id)).toBe(member);
    // a save from before guilds existed loads with an empty registry
    const old = JSON.parse(JSON.stringify(g.s));
    delete old.guilds;
    const g3 = new Game(migrate(old), SEED);
    expect(g3.sim.guilds.list).toEqual([]);
    expect(g3.sim.guilds.playerGuild).toBeNull();
    for (let i = 0; i < 200; i++) g3.update(0.25);
  });

  it('a corrupted guild registry (NaN bank, ghosts, duplicates) is repaired on load', () => {
    const g = warmed();
    const raw = JSON.parse(JSON.stringify(g.s));
    const [a, b] = raw.guilds.list;
    a.bank = null; // NaN serialises as null
    a.members.push('ghost_agent');
    b.members.push(a.members[0]); // same agent in two guilds
    b.members.push(b.members[0]); // twice in one guild
    const g2 = new Game(migrate(raw), SEED);
    for (let i = 0; i < 400; i++) g2.update(0.25);
    g2.sim.guilds.tick(3600);
    checkGuilds(g2);
  });

  it('the invite timer only recruits players with enough levels and never into a full guild', () => {
    const g = warmed();
    const G = g.sim.guilds;
    let invites = 0;
    g.on('guildInvite', () => invites++);
    expect(totalLevel(g.p.xp)).toBeLessThan(80);
    for (let i = 0; i < 1200; i++) g.update(0.25);
    expect(invites).toBe(0);
    for (const k of Object.keys(g.p.xp) as (keyof typeof g.p.xp)[]) g.p.xp[k] = 2000;
    for (const a of g.s.agents) a.online = true;
    for (let i = 0; i < 3000 && !G.invite; i++) g.update(0.25);
    if (G.invite) {
      expect(G.invite.guild.members.length).toBeLessThan(GUILD_CAP);
      expect(G.acceptInvite()).toBe(true);
      checkGuilds(g);
    }
  }, 60000);
});

describe('QA4: potion quick-slot', () => {
  it('no potions, full health and cooldown are all refused without consuming anything', () => {
    const g = seeded();
    g.p.hp = g.stats.maxHp;
    g.quickDrink();
    expect(g.p.stats.quaffs ?? 0).toBe(0);
    g.p.hp = 1;
    g.quickDrink(); // no draughts
    expect(g.p.hp).toBe(1);
    // tonics are not healing draughts
    addMat(g.p.inv, 'pot_bark', 2);
    g.quickDrink();
    expect(g.p.hp).toBe(1);
    expect(countMat(g.p.inv, 'pot_bark')).toBe(2);
    addMat(g.p.inv, 'pot_heal_1', 2);
    addMat(g.p.inv, 'pot_heal_4', 1);
    g.quickDrink();
    expect(g.p.stats.quaffs).toBe(1);
    expect(g.p.hp).toBeGreaterThan(1);
    expect(g.p.hp).toBeLessThanOrEqual(g.stats.maxHp);
    g.p.hp = 1;
    g.quickDrink(); // on cooldown
    expect(g.p.hp).toBe(1);
    expect(g.p.stats.quaffs).toBe(1);
    g.potionCdUntil = g.now - 0.01;
    g.quickDrink();
    expect(g.p.stats.quaffs).toBe(2);
    expect(g.potionCdUntil).toBeCloseTo(g.now + POTION_CD, 5);
    expect(countMat(g.p.inv, 'pot_heal_1') + countMat(g.p.inv, 'pot_heal_4')).toBe(1);
  });

  it('pickDraught prefers the smallest draught that covers the wound, else the biggest', () => {
    const inv: any[] = [null, { kind: 'mat', id: 'pot_heal_1', qty: 1 }, { kind: 'mat', id: 'pot_heal_3', qty: 1 }, { kind: 'mat', id: 'pot_heal_2', qty: 1 }, { kind: 'mat', id: 'pot_wrath', qty: 1 }];
    expect(pickDraught(inv, 50)).toBe(1);
    expect(pickDraught(inv, 100)).toBe(3);
    expect(pickDraught(inv, 5000)).toBe(2);
    expect(pickDraught([null, null], 10)).toBe(-1);
    expect(pickDraught(inv, NaN)).toBeGreaterThanOrEqual(0);
  });
});

describe('QA4: long live sim', () => {
  it('two hours of live ticks keep gold, hp and prices finite and the ledger balanced', () => {
    const g = warmed(777);
    const u0 = unaccounted(g);
    for (let i = 0; i < 2 * 3600 * 2; i++) g.update(0.5);
    expect(Math.abs(unaccounted(g) - u0)).toBeLessThan(1);
    expect(Number.isFinite(g.p.gold) && Number.isFinite(g.p.hp)).toBe(true);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.gold) && a.gold >= 0, `${a.name} gold ${a.gold}`).toBe(true);
      expect(Number.isFinite(a.hp), `${a.name} hp`).toBe(true);
      for (const [k, v] of Object.entries(a.beliefs)) expect(Number.isFinite(v) && v > 0, `${a.name} belief ${k}=${v}`).toBe(true);
    }
    for (const o of g.s.market.orders) expect(Number.isFinite(o.price) && o.price > 0 && o.qty > 0).toBe(true);
    for (const l of g.s.market.listings) expect(Number.isFinite(l.price) && l.price > 0).toBe(true);
    checkGuilds(g);
  }, 120_000);
});
