// S2.4 (docs/design/s24-ops.md "Build plan" §2, §5): the guild tab's actions as ops. For each op: the server's shape
// checks, its reading of the answers, solo parity. Founding and joining are `solo` in the realm until S3.2.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { addMat, countMat } from '../src/game/inventory';
import { OPS } from '../src/game/ops';
import { PLAYER_FOUND_FEE, type Guild } from '../src/game/guilds';
import { act } from '../src/game/ops';
import { parity, serverCheck, verdict } from './s24-opcheck';

const SEED = 2404;

/** A fresh game with plenty of gold; the player founded 'Lantern Hall' when asked. */
function guildGame(o: { founded?: boolean } = {}): Game {
  const g = new Game(newGame('Tester', SEED), SEED);
  g.p.gold = PLAYER_FOUND_FEE + 50_000;
  if (o.founded) expect(g.sim.guilds.found('Lantern Hall')).toBeNull();
  return g;
}

/** A guild of the realm that is not the player's: led by an adventurer, with one more member. */
function rival(g: Game): Guild {
  const G = g.sim.guilds;
  const [a, b] = g.s.agents;
  const gd = (G as unknown as { create: (f: string, e: string, n: string, t: string) => Guild }).create(a.id, 'warband', 'Quill Lodge', 'QLO');
  G.join(gd, b);
  return gd;
}

/** The player leads a guild whose bank can pay for the hall. */
function leaderGame(): Game {
  const g = guildGame({ founded: true });
  g.sim.guilds.playerGuild!.bank = 1_000_000;
  return g;
}

/** Two guilds in a feud; the player leads the first, which has been challenged to a wager (as tests/bonds4.test.ts). */
function wagerGame(): Game {
  const g = guildGame();
  const G = g.sim.guilds;
  G.S.list.length = 0;
  G.reindex();
  const ag = g.s.agents.slice(0, 6);
  for (const a of ag) Object.assign(a, { online: true, toggleAt: g.now + 99999, quitAt: g.now + 9e6, bonds: {} });
  const mk = (i: number, n: string, t: string) => (G as unknown as { create: (f: string, e: string, n: string, t: string) => Guild }).create(ag[i].id, 'warband', n, t);
  const ga = mk(0, 'The Ashen Anvil', 'AAN');
  const gb = mk(3, 'Quill Lodge', 'QLO');
  G.join(ga, ag[1]);
  G.join(gb, ag[4]);
  ga.members.push('player');
  ga.leader = 'player';
  G.reindex();
  ga.bank = gb.bank = 1000;
  G.feuds.start(ga, gb, ag[1], ag[4]);
  return g;
}

describe('S2.4 guild ops', () => {
  // the worked example: copy its shape for every other op
  it('guildDonate: a positive whole amount; into the bank; refused outside a guild; solo act is the plain call', () => {
    const g = guildGame({ founded: true });
    expect(serverCheck(g, 'guildDonate', [100])).toEqual([100]);
    for (const bad of [[0], [-5], [1.5], ['100'], [], [100, 1]]) expect(serverCheck(g, 'guildDonate', bad)).toBe('bad');
    const gd = g.sim.guilds.playerGuild!;
    const bank = gd.bank;
    const gold = g.p.gold;
    expect(act(g, 'guildDonate', 100)).toBe(true);
    expect(gd.bank).toBe(bank + 100);
    expect(g.p.gold).toBe(gold - 100);
    expect(verdict('guildDonate', true)).toEqual({ err: null });
    expect(act(guildGame(), 'guildDonate', 100)).toBe(false); // in no guild
    expect(verdict('guildDonate', false)).toEqual({ err: 'refused' });
    parity(() => guildGame({ founded: true }), 'guildDonate', [1000], (x) => x.sim.guilds.donate(1000));
  });

  it('guildFound: (text); solo in the realm; in the solo game founds, and a refusal answers the words; parity with found', () => {
    const g = guildGame();
    for (const raw of [['Lantern Hall'], [], [1], ['x', 'y']]) expect(serverCheck(g, 'guildFound', raw)).toBe('solo');
    expect(OPS.guildFound.solo).toBe(true);
    const gold = g.p.gold;
    expect(act(g, 'guildFound', 'Lantern Hall')).toBeNull();
    expect(g.sim.guilds.playerGuild?.name).toBe('Lantern Hall');
    expect(g.p.gold).toBe(gold - PLAYER_FOUND_FEE);
    expect(verdict('guildFound', null)).toEqual({ err: null });
    expect(act(g, 'guildFound', 'Another One')).toBe('You are already in a guild.');
    expect(verdict('guildFound', 'You are already in a guild.')).toEqual({ err: 'said', msg: 'You are already in a guild.' });
    expect(act(guildGame(), 'guildFound', 'ab')).toMatch(/3-24 letters/);
    const poor = guildGame();
    poor.p.gold = 10;
    expect(act(poor, 'guildFound', 'Lantern Hall')).toMatch(/costs/);
    const taken = guildGame();
    rival(taken); // 'Quill Lodge'
    expect(act(taken, 'guildFound', 'quill lodge')).toBe('That name is taken.');
    parity(() => guildGame(), 'guildFound', ['Lantern Hall'], (x) => x.sim.guilds.found('Lantern Hall'));
    parity(() => guildGame(), 'guildFound', ['ab'], (x) => x.sim.guilds.found('ab'));
  });

  it('guildAccept and guildDecline: (); accept is solo in the realm; decline answers false without an invite; parity with acceptInvite / declineInvite', () => {
    const g = guildGame();
    for (const raw of [[], [1], ['x']]) expect(serverCheck(g, 'guildAccept', raw)).toBe('solo');
    expect(serverCheck(g, 'guildDecline', [])).toEqual([]);
    for (const bad of [[1], ['x'], [null, null]]) expect(serverCheck(g, 'guildDecline', bad)).toBe('bad');
    const offer = (x: Game) => {
      const gd = rival(x);
      x.sim.guilds.invite = { guild: gd, expires: x.now + 90 };
      return gd;
    };
    // accept: joins the guild
    const gd = offer(g);
    expect(act(g, 'guildAccept')).toBe(true);
    expect(g.sim.guilds.playerGuild).toBe(gd);
    expect(g.sim.guilds.invite).toBeNull();
    expect(verdict('guildAccept', true)).toEqual({ err: null });
    expect(act(g, 'guildAccept')).toBe(false); // nothing to accept now
    expect(verdict('guildAccept', false)).toEqual({ err: 'refused' });
    // decline: drops the offer, remembers it
    const h = guildGame();
    const hd = offer(h);
    expect(act(h, 'guildDecline')).toBe(true);
    expect(h.sim.guilds.invite).toBeNull();
    expect(h.sim.guilds.playerGuild).toBeNull();
    expect((h.sim.guilds as unknown as { declined: Set<string> }).declined.has(hd.id)).toBe(true);
    expect(verdict('guildDecline', true)).toEqual({ err: null });
    expect(act(h, 'guildDecline')).toBe(false); // no invite any more
    expect(verdict('guildDecline', false)).toEqual({ err: 'refused' });
    const make = () => {
      const x = guildGame();
      offer(x);
      return x;
    };
    parity(make, 'guildAccept', [], (x) => x.sim.guilds.acceptInvite());
    parity(() => guildGame(), 'guildAccept', [], (x) => x.sim.guilds.acceptInvite());
    parity(make, 'guildDecline', [], (x) => {
      const had = !!x.sim.guilds.invite;
      x.sim.guilds.declineInvite();
      return had;
    });
    parity(() => guildGame(), 'guildDecline', [], (x) => {
      x.sim.guilds.declineInvite();
      return false;
    });
  });

  it('guildLeave: (); true when in a guild and then in none; false (refused) when in none; parity with leave', () => {
    const g = guildGame({ founded: true });
    expect(serverCheck(g, 'guildLeave', [])).toEqual([]);
    for (const bad of [[1], ['x'], [null, null]]) expect(serverCheck(g, 'guildLeave', bad)).toBe('bad');
    expect(act(g, 'guildLeave')).toBe(true);
    expect(g.sim.guilds.playerGuild).toBeNull();
    expect(verdict('guildLeave', true)).toEqual({ err: null });
    expect(act(g, 'guildLeave')).toBe(false);
    expect(verdict('guildLeave', false)).toEqual({ err: 'refused' });
    parity(() => guildGame({ founded: true }), 'guildLeave', [], (x) => (x.sim.guilds.leave(), true));
    parity(() => guildGame(), 'guildLeave', [], () => false);
  });

  it('guildBuild: only ring|loft|bench|coffer; a leader with the bank builds; the words come back as msg when refused; parity with playerBuild', () => {
    const g = leaderGame();
    const G = g.sim.guilds;
    for (const line of ['ring', 'loft', 'bench', 'coffer']) expect(serverCheck(g, 'guildBuild', [line])).toEqual([line]);
    for (const bad of [['castle'], ['constructor'], [''], [1], [], ['ring', 'x'], [null]]) expect(serverCheck(g, 'guildBuild', bad)).toBe('bad');
    const gd = G.playerGuild!;
    const cost = G.nextCost(gd, 'ring')!;
    const lvl = G.hallLevel(gd, 'ring');
    expect(act(g, 'guildBuild', 'ring')).toBeNull();
    expect(G.hallLevel(gd, 'ring')).toBe(lvl + 1);
    expect(gd.bank).toBe(1_000_000 - cost);
    expect(verdict('guildBuild', null)).toEqual({ err: null });
    // refused, with the words
    const none = guildGame();
    expect(act(none, 'guildBuild', 'ring')).toBe('You are not in a guild.');
    expect(verdict('guildBuild', 'You are not in a guild.')).toEqual({ err: 'said', msg: 'You are not in a guild.' });
    const poor = guildGame({ founded: true });
    poor.sim.guilds.playerGuild!.bank = 0;
    const need = poor.sim.guilds.nextCost(poor.sim.guilds.playerGuild!, 'ring')!;
    expect(act(poor, 'guildBuild', 'ring')).toBe(`The guild bank needs ${need}g.`);
    const led = guildGame();
    const gd2 = rival(led);
    led.sim.guilds.invite = { guild: gd2, expires: led.now + 90 };
    expect(act(led, 'guildAccept')).toBe(true);
    expect(act(led, 'guildBuild', 'ring')).toBe('Only the guild leader can order hall upgrades.');
    const full = leaderGame();
    for (let i = 0; i < 20; i++) act(full, 'guildBuild', 'ring');
    expect(act(full, 'guildBuild', 'ring')).toBe('That part of the hall is fully built.');
    parity(() => leaderGame(), 'guildBuild', ['loft'], (x) => x.sim.guilds.playerBuild('loft'));
    parity(() => guildGame(), 'guildBuild', ['loft'], (x) => x.sim.guilds.playerBuild('loft'));
  });

  it('guildDeliver and guildWager: (); nothing to deliver is refused; no wager answers its words as msg; parity with charters.deliver / feuds.acceptWager', () => {
    const g = guildGame({ founded: true });
    for (const op of ['guildDeliver', 'guildWager'] as const) {
      expect(serverCheck(g, op, [])).toEqual([]);
      for (const bad of [[1], ['x'], [null, null]]) expect(serverCheck(g, op, bad)).toBe('bad');
    }
    // deliver: nothing wanted (no charter yet) answers 0, refused
    expect(act(g, 'guildDeliver')).toBe(0);
    expect(verdict('guildDeliver', 0)).toEqual({ err: 'refused' });
    expect(verdict('guildDeliver', 2)).toEqual({ err: null });
    // deliver: a charter step that wants logs, and logs in the bags
    const charter = () => {
      const x = guildGame({ founded: true });
      const G = x.sim.guilds;
      const gd = G.playerGuild!;
      G.join(gd, x.s.agents[0]);
      const c = G.charters.post(gd);
      c.steps = [
        { kind: 'deliver', skill: 'logging', mat: 'log_pine', need: 5 },
        { kind: 'craft', need: 3 },
        { kind: 'craft', need: 3 },
      ];
      for (const sd of c.sides) Object.assign(sd, { step: 0, have: 0, by: {} });
      c.sides.length = 1;
      addMat(x.p.inv, 'log_pine', 3);
      return x;
    };
    const d = charter();
    expect(act(d, 'guildDeliver')).toBe(3);
    expect(countMat(d.p.inv, 'log_pine')).toBe(0);
    expect(d.sim.guilds.charters.cur!.sides[0].have).toBe(3);
    expect(verdict('guildDeliver', 3)).toEqual({ err: null });
    expect(act(d, 'guildDeliver')).toBe(0); // the bags are empty now
    parity(charter, 'guildDeliver', [], (x) => x.sim.guilds.charters.deliver());
    parity(() => guildGame({ founded: true }), 'guildDeliver', [], (x) => x.sim.guilds.charters.deliver());
    // wager: no offer answers its words; a challenge is accepted from the bank
    const none = guildGame({ founded: true });
    expect(act(none, 'guildWager')).toBe('No wager to accept.');
    expect(verdict('guildWager', 'No wager to accept.')).toEqual({ err: 'said', msg: 'No wager to accept.' });
    const w = wagerGame();
    const F = w.sim.guilds.feuds;
    const mine = w.sim.guilds.playerGuild!;
    expect(F.wagerOffer()).toBeTruthy();
    mine.bank = 10;
    expect(act(w, 'guildWager')).toMatch(/bank needs/);
    mine.bank = 1000;
    expect(act(w, 'guildWager')).toBeNull();
    expect(F.cur!.stake).toBeGreaterThan(0);
    expect(mine.bank).toBe(1000 - F.cur!.stake!);
    expect(verdict('guildWager', null)).toEqual({ err: null });
    expect(act(w, 'guildWager')).toBe('No wager to accept.'); // taken already
    parity(wagerGame, 'guildWager', [], (x) => x.sim.guilds.feuds.acceptWager());
    parity(() => guildGame(), 'guildWager', [], (x) => x.sim.guilds.feuds.acceptWager());
  });
});
