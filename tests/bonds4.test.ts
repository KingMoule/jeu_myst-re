import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game, type ChatMsg } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { adjustBond, affinity } from '../src/game/bonds';
import { FEUD_LEN, TRUCE_LEN, WAGER_SHARE, WAGER_TAX } from '../src/game/feuds';
import { moneySupply } from '../src/game/history';
import type { Guild } from '../src/game/guilds';
import type { AgentState } from '../src/game/state';

const SEED = 7319;

function game(): Game {
  const g = new Game(newGame('Tester', SEED), SEED);
  const r = new RNG(SEED);
  g.sim.r = r;
  for (const k of ['ties', 'bonds', 'parties', 'guilds', 'merchants']) (g.sim as any)[k].r = r;
  return g;
}

function pick(g: Game, n: number): AgentState[] {
  const out = g.s.agents.slice(0, n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = g.now + 99999;
    a.quitAt = g.now + 9e6;
    a.bonds = {};
  }
  return out;
}

function twoGuilds(g: Game): { ga: Guild; gb: Guild; A: AgentState[]; B: AgentState[] } {
  const G = g.sim.guilds;
  G.S.list.length = 0;
  (G as any).reindex();
  const ag = pick(g, 6);
  const ga = (G as any).create(ag[0].id, 'warband', 'The Ashen Anvil', 'AAN') as Guild;
  const gb = (G as any).create(ag[3].id, 'artisans', 'Quill Lodge', 'QLO') as Guild;
  G.join(ga, ag[1]);
  G.join(ga, ag[2]);
  G.join(gb, ag[4]);
  G.join(gb, ag[5]);
  return { ga, gb, A: ag.slice(0, 3), B: ag.slice(3) };
}

const banks = (ga: Guild, gb: Guild) => ga.bank + gb.bank;
const out = (g: Game, k: string) => g.s.ledger.goldOut[k] ?? 0;

describe('bonds 4.0: feud wagers', () => {
  it('both banks stake gold; the winner takes the pot minus a ledgered house cut', () => {
    const g = game();
    const { ga, gb, A, B } = twoGuilds(g);
    ga.bank = 3000;
    gb.bank = 1000;
    const supply = moneySupply(g.s);
    const chat: ChatMsg[] = [];
    g.on('chat', (m: ChatMsg) => chat.push(m));
    const Fd = g.sim.guilds.feuds;
    const f = Fd.start(ga, gb, A[1], B[1]);
    const st = Math.floor(1000 * WAGER_SHARE);
    expect(f.stake).toBe(st);
    expect(ga.bank).toBe(3000 - st);
    expect(gb.bank).toBe(1000 - st);
    expect(moneySupply(g.s)).toBe(supply); // escrow is still in the realm
    expect(chat.some((m) => m.kind === 'event' && m.text.includes('stake') && m.text.includes(`${st * 2}g pot`))).toBe(true);
    g.sim.guilds.xpBoost(A[0].id, 'combat', 800);
    g.s.time = f.ends + 1;
    Fd.tick(20);
    const pot = st * 2;
    const tax = Math.round(pot * WAGER_TAX);
    expect(ga.bank).toBe(3000 - st + pot - tax);
    expect(gb.bank).toBe(1000 - st);
    expect(out(g, 'feud wager')).toBe(tax);
    expect(moneySupply(g.s)).toBe(supply - tax);
    expect(Fd.history.at(-1)!.pot).toBe(pot);
    expect(chat.some((m) => m.kind === 'event' && m.text.includes(`${pot}g pot goes to <${ga.tag}>`))).toBe(true);
  });

  it('a draw refunds both; poor banks wager nothing; a dissolved guild forfeits its stake', () => {
    const g = game();
    const { ga, gb, A, B } = twoGuilds(g);
    ga.bank = 2000;
    gb.bank = 2000;
    const Fd = g.sim.guilds.feuds;
    let f = Fd.start(ga, gb, A[1], B[1]);
    g.s.time = f.ends + 1;
    Fd.tick(20);
    expect(Fd.history.at(-1)!.winner).toBe('');
    expect(ga.bank).toBe(2000);
    expect(gb.bank).toBe(2000);
    expect(out(g, 'feud wager')).toBe(0);
    // poor banks
    ga.bank = 50;
    g.s.guilds!.truces = [];
    f = Fd.start(ga, gb, A[1], B[1]);
    expect(f.stake).toBeUndefined();
    expect(ga.bank).toBe(50);
    // forfeit
    g.s.guilds!.feud = undefined;
    ga.bank = 2000;
    f = Fd.start(ga, gb, A[1], B[1]);
    const st = f.stake!;
    const before = moneySupply(g.s);
    (g.sim.guilds as any).dissolve(gb);
    expect(Fd.cur).toBeNull();
    expect(ga.bank).toBe(2000 + st);
    expect(moneySupply(g.s)).toBe(before - (2000 - st)); // only gb's leftover bank left the realm (ledger `guild`)
  });

  it('a player-led guild is challenged and the leader accepts from the bank', () => {
    const g = game();
    const { ga, gb, A, B } = twoGuilds(g);
    ga.members.push('player');
    ga.leader = 'player';
    (g.sim.guilds as any).reindex();
    ga.bank = 1000;
    gb.bank = 1000;
    const chat: ChatMsg[] = [];
    g.on('chat', (m: ChatMsg) => chat.push(m));
    const Fd = g.sim.guilds.feuds;
    const f = Fd.start(ga, gb, A[1], B[1]);
    expect(f.stake).toBeUndefined();
    expect(ga.bank).toBe(1000);
    const o = Fd.wagerOffer()!;
    expect(o.gold).toBe(200);
    expect(o.foe).toBe(gb);
    expect(chat.some((m) => m.kind === 'system' && m.text.includes('challenges your guild to a wager'))).toBe(true);
    ga.bank = 10;
    expect(Fd.acceptWager()).toMatch(/bank needs/);
    ga.bank = 1000;
    expect(Fd.acceptWager()).toBeNull();
    expect(f.stake).toBe(200);
    expect(ga.bank).toBe(800);
    expect(gb.bank).toBe(800);
    expect(Fd.wagerOffer()).toBeNull();
    expect(Fd.acceptWager()).not.toBeNull();
    g.addXp('mining', 2000);
    g.s.time = f.ends + 1;
    Fd.tick(20);
    expect(ga.bank).toBe(800 + 400 - Math.round(400 * WAGER_TAX));
    expect(chat.some((m) => m.kind === 'system' && m.text.includes('Your guild won the feud') && m.text.includes('pot'))).toBe(true);
  });

  it('the offer lapses after the window', () => {
    const g = game();
    const { ga, gb, A, B } = twoGuilds(g);
    gb.members.push('player');
    gb.leader = 'player';
    (g.sim.guilds as any).reindex();
    ga.bank = gb.bank = 1000;
    const Fd = g.sim.guilds.feuds;
    Fd.start(ga, gb, A[1], B[1]);
    expect(Fd.wagerOffer()).toBeTruthy();
    g.s.time += FEUD_LEN / 2 + 1;
    expect(Fd.wagerOffer()).toBeNull();
    expect(Fd.acceptWager()).not.toBeNull();
  });
});

describe('bonds 4.0: truces', () => {
  it('the third bout in a row ends in a truce: grudges cool and the pair cannot feud for a day', () => {
    const g = game();
    const { ga, gb, A, B } = twoGuilds(g);
    ga.bank = gb.bank = 0; // no wagers: only rivalry fatigue
    adjustBond(A[1], B[1].id, -60);
    adjustBond(B[1], A[1].id, -60);
    const chat: ChatMsg[] = [];
    g.on('chat', (m: ChatMsg) => chat.push(m));
    const Fd = g.sim.guilds.feuds;
    for (let i = 0; i < 3; i++) {
      const f = Fd.start(ga, gb, A[1], B[1]);
      g.sim.guilds.xpBoost(A[0].id, 'combat', 500);
      g.s.time = f.ends + 1;
      Fd.tick(20);
      expect(!!Fd.history.at(-1)!.truce).toBe(i === 2);
    }
    expect(Fd.truceOf(gb.id, ga.id)).toBeTruthy();
    expect(chat.some((m) => m.kind === 'event' && m.text.startsWith('🕊 Truce'))).toBe(true);
    expect(affinity(A[1], B[1].id)).toBeGreaterThan(-60);
    expect(Fd.hottest()).toBeNull();
    g.s.guilds!.feudNext = 0;
    for (let i = 0; i < 200; i++) {
      g.s.time += 20;
      Fd.tick(20);
    }
    expect(Fd.cur).toBeNull();
    // the truce runs out; the count starts over
    g.s.time += TRUCE_LEN;
    expect(Fd.truces).toEqual([]);
    expect(Fd.hottest()).toBeTruthy();
    const f = Fd.start(ga, gb, A[1], B[1]);
    g.s.time = f.ends + 1;
    Fd.tick(20);
    expect(Fd.history.at(-1)!.truce).toBeFalsy();
  });

  it('save/load round-trips wagers and truces and repairs damaged values', () => {
    const g = game();
    const { ga, gb, A, B } = twoGuilds(g);
    ga.bank = gb.bank = 1000;
    const Fd = g.sim.guilds.feuds;
    Fd.start(ga, gb, A[1], B[1]);
    g.s.guilds!.truces = [{ a: ga.id, b: gb.id, tagA: ga.tag, tagB: gb.tag, until: g.now + 3600 }];
    const raw = JSON.parse(JSON.stringify(g.s));
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(raw))), SEED);
    expect(g2.sim.guilds.feuds.cur!.stake).toBe(200);
    expect(g2.sim.guilds.feuds.truces.length).toBe(1);
    expect(moneySupply(g2.s)).toBe(moneySupply(g.s));
    raw.guilds.feud.stake = 'lots';
    raw.guilds.feud.offer = -5;
    raw.guilds.truces = [null, { a: ga.id, b: 'g999', until: 1e15 }, { a: ga.id, b: gb.id, until: 'x' }];
    raw.guilds.feuds = [{ t: 1, tagA: 'A', tagB: 'B', ptsA: 1, ptsB: 2, winner: 'b', pot: NaN }];
    const g3 = new Game(migrate(raw), SEED);
    const F3 = g3.sim.guilds.feuds;
    expect(F3.cur!.stake).toBeUndefined();
    expect(F3.cur!.offer).toBeUndefined();
    expect(F3.truces).toEqual([]);
    expect(F3.history[0].pot).toBeUndefined();
    // a damaged feud naming a lost guild refunds the escrow it can
    const raw2 = JSON.parse(JSON.stringify(g.s));
    raw2.guilds.feud.b = 'g999';
    const g4 = new Game(migrate(raw2), SEED);
    expect(g4.sim.guilds.feuds.cur).toBeNull();
    expect(g4.sim.guilds.list.find((x) => x.id === ga.id)!.bank).toBe(1000);
  });

  it('offline catch-up settles wagers quietly and keeps gold flows ledgered', () => {
    const g = game();
    const { ga, gb, A, B } = twoGuilds(g);
    for (const a of g.s.agents) a.quitAt = g.now + 9e6;
    ga.bank = gb.bank = 2000;
    g.sim.guilds.feuds.start(ga, gb, A[1], B[1]);
    const chat: ChatMsg[] = [];
    g.on('chat', (m: ChatMsg) => chat.push(m));
    g.sim.catchUp(4 * 3600, { step: 600 });
    const last = g.sim.guilds.feuds.history.at(-1)!;
    expect(last).toBeTruthy();
    expect(g.sim.guilds.feuds.escrow).toBe(0);
    if (last.winner) expect(out(g, 'feud wager')).toBeGreaterThan(0);
    expect(chat.filter((m) => m.kind !== 'system').map((m) => m.text)).toEqual([]);
  });
});
