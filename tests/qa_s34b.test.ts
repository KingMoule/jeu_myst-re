// QA S3.4b (the Contract Board, needs and gatherings by player): attacks beyond the swarm's tests. docs/design/server-s3.md
// "Build plan S3.4b" §3 (the rules), §9 "QA attacks". Every order of a sponsor and a guest of honour leaving, joining and
// being saved round one gathering's end; refs and patrons named like an object's own keys; damaged boards; a scripted
// three-player attack on coin, goods and standing through the ops; a keeper over ten minutes, twice; the S2 realm host
// over a restart. Staging: tests/s33b-kit.ts, tests/s34-kit.ts, tests/s34b-kit.ts.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { RNG } from '../src/core/rng';
import { charOf, type Actor } from '../src/game/actor';
import { PATRONS, WEEK, contractsOf, grandOf, isFor, makeGrand, playerReward, tickContracts, type ContractsState } from '../src/game/contracts';
import { Game } from '../src/game/game';
import {
  GATHER_ATTEND_REP, GATHER_HONOUR_REP, GATHER_KINDS, GATHER_LEN, GATHER_PLAYER_CAP, GATHER_REP_CAP, SPONSOR_COOLDOWN, SPONSOR_FEE, SPONSOR_GUEST_REP, SPONSOR_REP,
  maybeAgentSponsor, playerGive, sponsorGathering, tickGatherings, type Gathering,
} from '../src/game/gatherings';
import { ledgerTotals } from '../src/game/history';
import { addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { needsTick, postRoleNeed, roleNeed } from '../src/game/needs';
import { act, OPS, opArgs, type OpDef } from '../src/game/ops';
import { migrate, newGame, saveJson } from '../src/game/save';
import { as, fresh, heard, SEED, second, withKeeper } from './s33b-kit';
import { type Away, drift, inRealm, leave, purse, rejoin } from './s34-kit';
import { endIt, gather, gatherTick, gearOrder, goTo, pin, request, sponsor, standing } from './s34b-kit';
import { oneActs } from './s36-kit';
import { rest } from './rest';

// the wall clock and Math.random pinned: whole saves are compared
let rnd = 1;
beforeAll(() => {
  vi.useFakeTimers({ now: 1797000000000, toFake: ['Date'] });
  vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const load = (g: Game) => new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
const rep = (a: Actor, id: string) => a.mine.contracts?.rep?.[id] ?? 0;
/** What is a player's own in their record (the board's fields are the realm's: the solo player's record holds both). */
const own = (C?: ContractsState) =>
  JSON.stringify([C?.rep ?? {}, C?.title ?? null, C?.rivalLost ?? 0, C?.byPlayer ?? 0, C?.gearDone ?? 0, C?.grandsDone ?? 0, C?.gatherGifts ?? 0, C?.sponsorAt ?? null, C?.sponsored ?? 0]);
/** An op as the server runs it: the arguments through `opArgs`, then `act` as that player; 'bad' when they are refused. */
function op(g: Game, a: Actor, name: 'playerHandIn' | 'playerGearHandIn' | 'grandDeliver' | 'playerFill' | 'sponsorGathering' | 'playerGive' | 'setPlayerTitle', arg: unknown): unknown {
  const args = opArgs(OPS[name] as OpDef, [arg], g);
  return args ? as(g, a, () => act(g, name, ...(args as [never]))) : 'bad';
}

describe('QA S3.4b: a gathering ends round its absent sponsor and guest of honour', () => {
  // B the sponsor comes or goes, C the guest of honour comes or goes, S the realm saved and loaded (those in the game
  // leave with their documents and come back after it), E the gathering ends (once)
  const paths: string[] = [];
  const walk = (p: string) => {
    if (p.length === 4) return void (p.includes('E') && paths.push(p));
    for (const c of 'BCSE') if (!(c === 'E' && p.includes('E')) && !(c === 'S' && p.endsWith('S'))) walk(p + c);
  };
  walk('');

  it(`${paths.length} scripts of four steps: the thanks and the honour come once each, to the right one, with one line; the end is told once, by name`, () => {
    for (const path of paths) {
      let g = fresh();
      let b: Actor | null = second(g);
      let c: Actor | null = second(g, 'Cara');
      const G0 = sponsor(g, b, 'ressa');
      for (const x of [g.actor, b, c]) goTo(g, x, G0);
      purse(g, c, 0, { fish_trout: 3 });
      gatherTick(g);
      expect(as(g, c, () => playerGive(g, 'fish_trout')).ok).toBe(true);
      const before = [rep(g.actor, 'ressa'), rep(b, 'ressa'), rep(c, 'ressa')];
      const said: { ref: string; text: string }[] = [];
      let ears = heard(g);
      let docB: Away | null = null;
      let docC: Away | null = null;
      for (const s of path) {
        const G = g.s.contracts.gathering!;
        if (s === 'B') b ? ((docB = leave(g, b)), (b = null)) : (b = rejoin(g, docB!));
        else if (s === 'C') c ? ((docC = leave(g, c)), (c = null)) : (c = rejoin(g, docC!));
        else if (s === 'E') endIt(g, G);
        else {
          const inB: boolean = b !== null;
          const inC: boolean = c !== null;
          if (b) docB = leave(g, b);
          if (c) docC = leave(g, c);
          said.push(...ears);
          g = load(g);
          ears = heard(g);
          b = inB ? rejoin(g, docB!) : null;
          c = inC ? rejoin(g, docC!) : null;
        }
      }
      b ??= rejoin(g, docB!);
      c ??= rejoin(g, docC!);
      gatherTick(g);
      said.push(...ears);
      expect([rep(g.actor, 'ressa'), rep(b, 'ressa'), rep(c, 'ressa')], path).toEqual([before[0], before[1] + SPONSOR_REP + 2, before[2] + GATHER_HONOUR_REP]);
      expect(g.s.market.away, path).toBeUndefined();
      const ends = said.filter((l) => / ends: 3 guests, 3 gifts\./.test(l.text));
      expect(ends.length, path).toBe(1);
      expect(ends[0].text, path).toContain('Raise a cup to Bryn, who');
      expect(ends[0].text, path).toMatch(/to (Cara|an absent wayfarer), the most generous guest/);
      // each is told once, as themself: the toast on the spot, or the line at the join
      const told = (n: number) => said.filter((l) => l.text.includes(`(+${n} standing)`)).map((l) => l.ref);
      expect([told(SPONSOR_REP + 2), told(GATHER_HONOUR_REP)], path).toEqual([[b.ref], [c.ref]]);
    }
    expect(paths.length).toBeGreaterThan(60);
  }, 300_000);

  it('the sponsor and most generous guest in one, the realm saved between the end and the join, joined, gone and joined twice in the same tick: paid once; a second join of the same player is refused and takes nothing', () => {
    let g = fresh();
    const b = second(g);
    const G = sponsor(g, b, 'pell');
    goTo(g, g.actor, G, true);
    goTo(g, b, G);
    purse(g, b, 0, { hide: 5 });
    gatherTick(g);
    as(g, b, () => playerGive(g, 'hide'));
    const r0 = rep(b, 'pell');
    let doc = leave(g, b);
    endIt(g, G);
    const waits = JSON.stringify(g.s.market.away);
    g = load(g);
    expect(JSON.stringify(g.s.market.away)).toBe(waits);
    let x = rejoin(g, doc);
    expect(rep(x, 'pell')).toBe(r0 + SPONSOR_REP + GATHER_HONOUR_REP);
    for (let i = 0; i < 2; i++) (doc = leave(g, x)), (x = rejoin(g, doc));
    expect(rep(x, 'pell')).toBe(r0 + SPONSOR_REP + GATHER_HONOUR_REP);
    g.s.market.away = { [x.ref]: { gold: 0, mats: {}, items: [], sales: 0, rep: { pell: 6 } } };
    expect(() => rejoin(g, doc)).toThrow();
    expect(() => rejoin(g, { ...doc, id: 'other' })).toThrow();
    expect(g.s.market.away[x.ref].rep).toEqual({ pell: 6 });
  });

  it('it ends in the hours the realm runs alone (catchUp): the sponsor here, the guest of honour away: each is paid once, nothing is said of it, coin follows the ledger', () => {
    const g = fresh();
    const b = second(g);
    const c = second(g, 'Cara');
    const G = sponsor(g, b, 'pell');
    for (const x of [g.actor, b]) goTo(g, x, G, true);
    goTo(g, c, G);
    purse(g, c, 0, { hide: 12 });
    gatherTick(g);
    as(g, c, () => playerGive(g, 'hide'));
    G.by[c.ref] = 500; // (nobody who turns up offline brings more)
    const r0 = [rep(g.actor, 'pell'), rep(b, 'pell'), rep(c, 'pell')];
    const doc = leave(g, c);
    const d0 = drift(g);
    const said = heard(g);
    g.sim.catchUp(3 * 3600);
    expect(G.done).toBe(true);
    const guests = G.came.filter((x) => x !== b.ref).length;
    const x = rejoin(g, doc);
    expect([rep(g.actor, 'pell'), rep(b, 'pell'), rep(x, 'pell')]).toEqual([r0[0], r0[1] + SPONSOR_REP + Math.min(SPONSOR_GUEST_REP, guests), r0[2] + GATHER_HONOUR_REP]);
    expect(g.s.contracts.gatherLog!.find((l) => l.sponsor === 'Bryn')).toMatchObject({ patron: 'pell', top: 'an absent wayfarer', who: [c.ref] });
    expect(said.filter((l) => / ends: |thanks you for sponsoring|A toast to you/.test(l.text))).toEqual([]);
    expect(drift(g) - doc.ch.gold).toBeCloseTo(d0, 4);
  }, 120_000);

  it('a guest who leaves, comes back and is saved in the middle of it has the same 12 gifts, the same cap and one welcome', () => {
    let g = fresh();
    let b = second(g);
    let G: Gathering = gather(g, 'ressa');
    goTo(g, g.actor, G, true);
    goTo(g, b, G);
    purse(g, b, 0, { fish_trout: 40 });
    const r0 = rep(b, 'ressa');
    let given = 0;
    for (let i = 0; i < 6; i++) {
      gatherTick(g);
      // three at a time: the rest of the trout is set aside
      const all = countMat(charOf(g, b).inv, 'fish_trout');
      purse(g, b, charOf(g, b).gold, { fish_trout: 3 });
      as(g, b, () => playerGive(g, 'fish_trout'));
      const left = countMat(charOf(g, b).inv, 'fish_trout');
      given += 3 - left;
      purse(g, b, charOf(g, b).gold, { fish_trout: all - 3 + left });
      const doc = leave(g, b);
      if (i % 2) g = load(g);
      b = rejoin(g, doc);
      G = g.s.contracts.gathering!;
    }
    expect(given).toBe(GATHER_PLAYER_CAP);
    expect(G.by[b.ref]).toBe(GATHER_PLAYER_CAP);
    expect(G.came).toEqual([b.ref]);
    expect(rep(b, 'ressa')).toBe(r0 + GATHER_ATTEND_REP + GATHER_REP_CAP);
  });
});

describe('QA S3.4b: the board, players coming and going', () => {
  it('one request, one gear order and one need, three players in every order in one tick, the first leaving at once: one is paid, the others keep their goods', () => {
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      const g = fresh();
      const P = [g.actor, second(g), second(g, 'Cara')];
      const c = request(g);
      const gc = gearOrder(g);
      const n = pin(g, g.s.agents[0]);
      for (const p of P) {
        purse(g, p, 0, { hide: 10 });
        g.giveItem(p.ref, makeItem(new RNG(4), 'sword', 1, 9, 2));
      }
      const got: string[] = [];
      let out: Away | null = null;
      for (const i of order) {
        got.push([op(g, P[i], 'playerHandIn', c.id), op(g, P[i], 'playerGearHandIn', gc.id), op(g, P[i], 'playerFill', n.id)].join());
        if (!out && P[i] !== g.actor) out = leave(g, P[i]);
      }
      expect(got, String(order)).toEqual(['ok,ok,ok', 'gone,gone,gone', 'gone,gone,gone']);
      P.forEach((p, i) => {
        const ch = out?.ref === p.ref ? out.ch : charOf(g, p);
        const first = i === order[0];
        expect([countMat(ch.inv, 'hide'), ch.inv.some((e) => e?.kind === 'item'), ch.gold > 0], `${order}: ${p.ref}`).toEqual(first ? [0, false, true] : [10, true, false]);
      });
    }
  });

  it("a commission's player who never comes back: it hangs out its time unseen, the others always see 3 to 5 notices, and the board is bounded", () => {
    const g = fresh();
    g.s.contracts.open = [];
    const honoured = Object.fromEntries(PATRONS.map((p) => [p.id, 400]));
    for (let k = 0; k < 6; k++) {
      const b = second(g, `B${k}`);
      standing(b, honoured);
      for (let i = 0; i < 20; i++) (g.s.time += 250), tickContracts(g.s, g.roster);
      leave(g, b);
      for (let i = 0; i < 4; i++) {
        g.s.time += 250;
        tickContracts(g.s, g.roster);
        const seen = g.s.contracts.open.filter((c) => isFor(c, 'player')).length;
        expect(seen).toBeGreaterThanOrEqual(3);
        expect(seen).toBeLessThanOrEqual(6); // (5, and one more posted while a commission of B's stood between)
        expect(g.s.contracts.open.length).toBeLessThanOrEqual(12);
      }
    }
    expect(g.s.contracts.open.some((c) => c.to)).toBe(true);
    g.s.time += 7300;
    tickContracts(g.s, g.roster);
    expect(g.s.contracts.open.filter((c) => c.to)).toEqual([]);
  });

  it("the Moot's order: half delivered, away over the week's turn and a realm save: the new week's lines, nothing carried; within one week a leave, a save and a join keep the half, and a finished one pays no second time", () => {
    let g = fresh();
    let b = second(g);
    inRealm(g, () => tickContracts(g.s, g.roster));
    const all = g.s.contracts.grand!;
    const [l0, ...others] = all.lines;
    purse(g, b, 0, { [l0.mat]: l0.qty - 1 });
    expect(op(g, b, 'grandDeliver', l0.mat)).toBe('ok');
    let doc = leave(g, b);
    g = load(g);
    b = rejoin(g, doc);
    expect(as(g, b, () => grandOf(g)!.lines[0].got)).toBe(l0.qty - 1);
    for (const l of [{ mat: l0.mat, qty: 1 }, ...others]) purse(g, b, charOf(g, b).gold, { [l.mat]: l.qty }), op(g, b, 'grandDeliver', l.mat);
    expect(charOf(g, b).gold).toBe(all.gold);
    doc = leave(g, b);
    g = load(g);
    b = rejoin(g, doc);
    for (const l of all.lines) purse(g, b, charOf(g, b).gold, { [l.mat]: l.qty }), expect(op(g, b, 'grandDeliver', l.mat)).toBe('none');
    expect([charOf(g, b).gold, b.mine.contracts!.grandsDone]).toEqual([all.gold, 1]);
    expect(g.s.contracts.grand!.lines.every((l) => l.got === 0)).toBe(true);
    // half of the next one, then away over the turn
    const turn = () => {
      g.s.time = (Math.floor(g.s.time / WEEK) + 1) * WEEK + 5;
      inRealm(g, () => tickContracts(g.s, g.roster));
    };
    turn();
    const two = g.s.contracts.grand!.lines[0];
    purse(g, b, 0, { [two.mat]: two.qty - 1 });
    expect(op(g, b, 'grandDeliver', two.mat)).toBe('ok');
    doc = leave(g, b);
    turn();
    g = load(g);
    b = rejoin(g, doc);
    const now = as(g, b, () => grandOf(g)!);
    expect(now.week).toBe(g.s.contracts.grand!.week);
    expect(now.lines).toEqual(makeGrand(g.s, now.week).lines);
  });

  it('two role needs of one quest, both players away in turn, the realm saved with them up: each comes back to their own, neither to the other\'s, and a filled one pays once', () => {
    let g = fresh();
    let b = second(g);
    let c = second(g, 'Cara');
    const [w, v] = g.s.agents;
    w.gold = v.gold = 5000;
    const nb = as(g, b, () => postRoleNeed(g, w, 'q', 'hide', 4, 'the drums'))!;
    const nc = as(g, c, () => postRoleNeed(g, v, 'q', 'hide', 4, 'the drums'))!;
    for (const x of [b, c]) purse(g, x, 0, { hide: 8 });
    const docs = [leave(g, b), leave(g, c)];
    g = load(g);
    expect([roleNeed(g.s, 'q', 'p:Bryn')?.id, roleNeed(g.s, 'q', 'p:Cara')?.id, roleNeed(g.s, 'q')]).toEqual([nb.id, nc.id, undefined]);
    c = rejoin(g, docs[1]);
    expect(op(g, c, 'playerFill', nb.id)).toBe('gone');
    expect([op(g, c, 'playerFill', nc.id), op(g, c, 'playerFill', nc.id)]).toEqual(['ok', 'gone']);
    expect(countMat(charOf(g, c).inv, 'hide')).toBe(4);
    g.s.time = nb.expiresAt - 1;
    inRealm(g, () => needsTick(g, 5, false, new RNG(5)));
    b = rejoin(g, docs[0]);
    g.s.time = nb.expiresAt + 1;
    inRealm(g, () => needsTick(g, 5, false, new RNG(5)));
    expect(op(g, b, 'playerFill', nb.id)).toBe('ok');
  });

  // §3: "After a player's gathering that player and the adventurers wait 4 h". The player's wait is on their own record;
  // S3.4c: the adventurers' is on the realm's too (`guestSponsorAt`), so it holds when the sponsor leaves.
  it("the adventurers' wait after a player's gathering holds when its sponsor has left the game, and over a realm save; then it ends", () => {
    const g = fresh();
    const b = second(g);
    const G = sponsor(g, b, 'ressa');
    const w = g.s.agents[0];
    for (const x of g.s.agents) x.online = false;
    Object.assign(w, { gold: 9000, online: true, patronRep: { ressa: 200 } });
    endIt(g, G);
    expect(inRealm(g, () => maybeAgentSponsor(g, 1e9, true))).toBeNull(); // (b is here: they wait)
    leave(g, b);
    expect(inRealm(g, () => maybeAgentSponsor(g, 1e9, true))).toBeNull();
    const at = g.s.contracts.guestSponsorAt!;
    expect(load(g).s.contracts.guestSponsorAt).toBe(at);
    g.s.time = at + SPONSOR_COOLDOWN;
    expect(inRealm(g, () => maybeAgentSponsor(g, 1e9, true))).toBe(w);
  });
});

describe('QA S3.4b: names and damage', () => {
  const NAMES = ['constructor', '__proto__', 'toString', 'hasOwnProperty'];

  it("players called like an object's own keys: a commission, gifts, honours, thanks and what waits are theirs like anyone's", () => {
    for (const n of NAMES) {
      const g = fresh();
      let b = second(g, n);
      const G = sponsor(g, b, 'ressa');
      goTo(g, g.actor, G, true);
      goTo(g, b, G);
      purse(g, b, 0, { fish_trout: 4, hide: 5 });
      gatherTick(g);
      expect(as(g, b, () => playerGive(g, 'fish_trout')).ok, n).toBe(true);
      expect(Object.keys(G.repBy!), n).toEqual([`p:${n}`]);
      const c = request(g, { forYou: true, to: b.ref });
      expect([op(g, g.actor, 'playerHandIn', c.id), op(g, b, 'playerHandIn', c.id)], n).toEqual(['gone', 'ok']);
      const r0 = rep(b, 'ressa');
      const doc = leave(g, b);
      endIt(g, G);
      expect(Object.keys(g.s.market.away!), n).toEqual([`p:${n}`]);
      b = rejoin(g, doc);
      expect(rep(b, 'ressa'), n).toBe(r0 + SPONSOR_REP + GATHER_HONOUR_REP);
      expect(rep(g.actor, 'ressa'), n).toBe(0);
    }
  });

  it("the ops with patrons, goods and ids named like an object's own keys, or of another shape: refused, nothing moves", () => {
    const g = fresh();
    const b = second(g);
    standing(b, Object.fromEntries(PATRONS.map((p) => [p.id, 400])));
    purse(g, b, 5000, { hide: 40, fish_trout: 40 });
    inRealm(g, () => (tickContracts(g.s, g.roster), needsTick(g, 0, false)));
    const c = request(g, { forYou: true, to: 'player' });
    const G = gather(g, 'ressa');
    goTo(g, b, G);
    gatherTick(g);
    const state = () => JSON.stringify([g.s.contracts, charOf(g, b).gold, charOf(g, b).inv, own(b.mine.contracts), g.s.ledger]);
    const s0 = state();
    for (const n of [...NAMES, '', null, 5, {}, ['ressa'], NaN]) {
      for (const f of ['sponsorGathering', 'setPlayerTitle', 'playerGive', 'grandDeliver'] as const) {
        if (f === 'setPlayerTitle' && n === '') continue; // (takes the title off)
        expect(() => op(g, b, f, n), `${f} ${String(n)}`).not.toThrow();
      }
    }
    for (const id of [c.id, -1, 1e12, NaN, '9000', null, 'constructor', [c.id]]) for (const f of ['playerHandIn', 'playerGearHandIn', 'playerFill'] as const) expect(op(g, b, f, id), `${f} ${String(id)}`).not.toBe('ok');
    G.done = true; // (else "already announced" is said before the patron is looked at)
    for (const n of NAMES) expect(op(g, b, 'sponsorGathering', n)).not.toMatchObject({ ok: true });
    delete G.done;
    expect(state()).toBe(s0);
  });

  it('commissions, needs and a gathering with damaged refs load, tick, end and are never paid to anyone else', () => {
    for (const bad of [null, 5, 'constructor', '__proto__', 'p:', {}, ['p:Bryn'], '~keeper', 'a1']) {
      let g = fresh();
      const w = g.s.agents[0];
      const c = request(g, { forYou: true, to: bad as never });
      const n = pin(g, w, { q: 'q', to: bad as never });
      const G = gather(g, 'ressa');
      Object.assign(G, { sponsor: bad, sponsorName: bad, repBy: JSON.parse('{"__proto__":3,"p:Bryn":"9","constructor":null}'), by: JSON.parse('{"__proto__":50,"constructor":40,"p:Bryn":2}'), came: [bad, 'p:Bryn', 'p:Bryn', null] });
      g.s.market.away = JSON.parse('{"p:Bryn":{"rep":{"__proto__":7,"constructor":7,"ressa":2,"pell":"8"}}}');
      g = load(g);
      const what = JSON.stringify(bad);
      const a = g.actor;
      purse(g, a, 0, { hide: 5 });
      inRealm(g, () => (tickContracts(g.s, g.roster), needsTick(g, 5, false, new RNG(5)), tickGatherings(g, 5, false)));
      expect(g.s.contracts.open.filter((x) => isFor(x, 'player')).length, what).toBeGreaterThanOrEqual(3);
      const r = op(g, a, 'playerHandIn', c.id);
      expect(r, what).toBe(bad === null ? 'ok' : 'gone'); // (null reads as missing: the solo player's)
      const back = g.s.contracts.needs!.open.find((x) => x.id === n.id);
      expect(back === undefined || back.to === undefined || back.to.startsWith('p:'), what).toBe(true);
      const said = heard(g);
      endIt(g, g.s.contracts.gathering!);
      expect(said.filter((l) => / ends: /.test(l.text)).length, what).toBe(1);
      expect(said.some((l) => /undefined|NaN|\[object|null/.test(l.text)), what).toBe(false);
      const b = second(g);
      // (2 held, and the honour of the only gifts that count)
      expect(b.mine.contracts?.rep, what).toEqual({ ressa: 2 + GATHER_HONOUR_REP });
      expect(Object.values(a.mine.contracts!.rep ?? {}).every(Number.isFinite), what).toBe(true);
      g.update(0.1);
      load(g);
    }
  });
});

describe('QA S3.4b: a scripted attack on coin, goods and standing', () => {
  it('three players, 600 ops at random (requests, commissions, gear orders, the Moot, needs, gifts, sponsoring, leaves, joins, saves): coin follows the ledger at each step, every reward is what the rule says, nobody\'s record moves with another\'s', () => {
    let g = fresh();
    const r = new RNG(3434);
    const names = ['player', 'p:Bryn', 'p:Cara'];
    const docs: Record<string, Away> = {};
    second(g);
    second(g, 'Cara');
    const actor = (ref: string) => g.byRef.get(ref);
    // (coin put in a purse by the staging is counted: `base` moves with it)
    let base = 0;
    const out = () => Object.values(docs).reduce((t, d) => t + d.ch.gold, 0);
    const give = (a: Actor, goods: Record<string, number>, gold = 0) => {
      const ch = charOf(g, a);
      ch.inv = ch.inv.map(() => null);
      for (const [m, q] of Object.entries(goods)) addMat(ch.inv, m, q);
      ch.gold += gold;
      base += gold;
    };
    for (const p of g.roster) standing(p, Object.fromEntries(PATRONS.map((q, i) => [q.id, 100 + 45 * i])));
    base = drift(g);
    const done: Record<string, number> = {};
    for (let i = 0; i < 600; i++) {
      g.s.time += r.range(20, 400);
      inRealm(g, () => (tickContracts(g.s, g.roster), tickGatherings(g, 5, false)));
      const ref = r.pick(names);
      const a = actor(ref);
      const kind = r.pick(['request', 'request', 'gear', 'moot', 'need', 'role', 'gift', 'gift', 'sponsor', 'door', 'door', 'save', 'end']);
      const others = () => names.filter((n) => n !== ref).map((n) => own((actor(n)?.mine ?? docs[n]?.mine)?.contracts));
      const what = `${i} ${ref} ${kind}`;
      let o0 = others();
      if (kind === 'door') {
        if (a && a !== g.actor) docs[ref] = leave(g, a);
        else if (!a) rejoin(g, docs[ref]), delete docs[ref];
      } else if (kind === 'save') {
        for (const p of g.roster.slice(1)) docs[p.ref] = leave(g, p);
        const before = [g.s.contracts, g.s.market.away].map((x) => JSON.stringify(x));
        g = load(g);
        expect([g.s.contracts, g.s.market.away].map((x) => JSON.stringify(x)), what).toEqual(before);
        o0 = others();
      } else if (kind === 'end') {
        const G = g.s.contracts.gathering;
        if (G && !G.done) (g.s.time = Math.max(g.s.time, G.ends + 1)), gatherTick(g);
        o0 = []; // (honours and thanks: the first block of this file)
      } else if (a) {
        const ch = () => charOf(g, a);
        if (kind === 'request') {
          const c = r.pick(g.s.contracts.open);
          give(a, { [c.mat]: c.qty + 1 });
          const [gold, pay, mine] = [ch().gold, playerReward(a.mine, c), isFor(c, ref)];
          const res = [op(g, a, 'playerHandIn', c.id), op(g, a, 'playerHandIn', c.id)];
          expect(res, what).toEqual([mine ? 'ok' : 'gone', 'gone']);
          expect([ch().gold - gold, countMat(ch().inv, c.mat)], what).toEqual(mine ? [pay, 1] : [0, c.qty + 1]);
          if (mine && c.forYou) done.commission = (done.commission ?? 0) + 1;
        } else if (kind === 'gear') {
          const gc = g.s.contracts.gear?.[0];
          if (!gc) continue;
          give(a, {});
          g.giveItem(ref, makeItem(r, gc.base, 4, 60, 3));
          expect([op(g, a, 'playerGearHandIn', gc.id), op(g, a, 'playerGearHandIn', gc.id)], what).toEqual(['ok', 'gone']);
        } else if (kind === 'moot') {
          const l = r.pick(as(g, a, () => grandOf(g)!).lines);
          const [got, qty, gold, wins] = [l.got, l.qty, ch().gold, a.mine.contracts?.grandsDone ?? 0];
          const n = r.int(1, qty);
          give(a, { [l.mat]: n });
          const res = op(g, a, 'grandDeliver', l.mat);
          const G = as(g, a, () => grandOf(g)!);
          expect(G.lines.find((x) => x.mat === l.mat)!.got, what).toBe(Math.min(qty, got + n));
          expect(ch().gold - gold, what).toBe(res === 'done' ? G.gold : 0);
          expect((a.mine.contracts?.grandsDone ?? 0) - wins, what).toBe(res === 'done' ? 1 : 0);
          if (res === 'done') done.moot = (done.moot ?? 0) + 1;
        } else if (kind === 'need' || kind === 'role') {
          const w = r.pick(g.s.agents);
          base += 5000 - w.gold;
          const n = kind === 'need' ? pin(g, w) : ((w.gold = 5000), as(g, a, () => postRoleNeed(g, w, `q${i}`, 'hide', 4, 'the drums'))!);
          const other = g.roster.find((p) => p !== a);
          give(a, { hide: 5 });
          if (other && kind === 'role') give(other, { hide: 5 }), expect(op(g, other, 'playerFill', n.id), what).toBe('gone');
          expect([op(g, a, 'playerFill', n.id), op(g, a, 'playerFill', n.id)], what).toEqual(['ok', 'gone']);
        } else if (kind === 'gift') {
          const G = g.s.contracts.gathering;
          if (!G || G.done || g.now >= G.ends) continue;
          g.s.time = Math.max(g.s.time, G.at);
          goTo(g, a, G);
          const m = r.pick(GATHER_KINDS[G.patron].wants);
          give(a, { [m]: 9 });
          const room = GATHER_PLAYER_CAP - (G.by[ref] ?? 0);
          op(g, a, 'playerGive', m);
          expect(countMat(ch().inv, m), what).toBe(9 - Math.min(9, room));
        } else if (kind === 'sponsor') {
          give(a, {}, SPONSOR_FEE);
          const gold = ch().gold;
          const [x, y] = [op(g, a, 'sponsorGathering', r.pick(PATRONS).id), op(g, a, 'sponsorGathering', 'pell')] as { ok: boolean }[];
          expect(y.ok && x.ok, what).toBe(false);
          expect(gold - ch().gold, what).toBe(x.ok || y.ok ? SPONSOR_FEE : 0);
        }
      }
      // (the tick after the last op may have closed a gathering: only the op itself is watched here)
      if (o0.length && kind !== 'door') expect(others(), what).toEqual(o0);
      done[kind] = (done[kind] ?? 0) + 1;
      expect(drift(g) + out() - base, what).toBeCloseTo(0, 4);
      for (const p of g.roster) for (const v of Object.values(p.mine.contracts?.rep ?? {})) expect(v >= 0 && Number.isFinite(v), what).toBe(true);
    }
    for (const k of ['request', 'commission', 'gear', 'moot', 'need', 'role', 'gift', 'sponsor', 'save', 'end']) expect(done[k] ?? 0, k).toBeGreaterThan(k === 'moot' || k === 'commission' ? 0 : 5);
    expect(Number.isFinite(ledgerTotals(g.s).gin)).toBe(true);
  }, 300_000);
});

describe('QA S3.4b: a keeper over ten minutes', () => {
  const FILES = /game[\\/](contracts|needs|gatherings|aftermath|mail)\.ts/;
  const EARLY = 1500;
  /** `ticks` updates (6000: ten minutes) of three Honoured players on the boards, b and c coming and going, gatherings in turn. */
  async function run(ticks: number) {
    rnd = 77;
    const { g, a, b } = withKeeper();
    let x = b;
    let c = second(g, 'Cara');
    c.rt.invuln = 1e9;
    for (const p of [a, x, c]) standing(p, Object.fromEntries(PATRONS.map((q) => [q.id, 400]))), purse(g, p, 9000);
    const bad = new Set<string>();
    g.onStray = () => {
      const st = new Error().stack ?? '';
      if (FILES.test(st)) bad.add(st.split('\n').slice(2, 8).join('\n'));
    };
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    const said = heard(g);
    const d0 = drift(g);
    let docB: Away | null = null;
    let docC: Away | null = null;
    let worst = 0;
    let ended = 0;
    let waited = 0;
    let early = '';
    let G: Gathering | undefined;
    const state = () => saveJson(g.s) + JSON.stringify([x, c].map((p) => [charOf(g, p), p.mine])).replace(/"created":\d+/g, '');
    try {
      for (let i = 0; i < ticks; i++) {
        if (i % 300 === 299) await rest();
        if (i % 600 === 10) {
          // someone calls the next one: it opens at once and lasts 45 s
          const by = [a, docB ? a : x, docC ? a : c][(i / 600) % 3 | 0];
          delete by.mine.contracts!.sponsorAt;
          delete g.s.contracts.agentSponsorAt;
          if (G && !G.done) G.ends = g.now;
          g.s.contracts.gathering = undefined;
          const res = as(g, by, () => sponsorGathering(g, PATRONS[(i / 600 | 0) % PATRONS.length].id));
          if (res.ok) (G = g.s.contracts.gathering!), (G.at = g.now), (G.ends = g.now + 45), ended++;
        }
        if (G && !G.done && i % 50 === 0) for (const p of g.roster) goTo(g, p, G);
        if (i % 1200 === 300) docB = leave(g, x);
        if (i % 1200 === 550) {
          if (g.s.market.away?.[x.ref]?.rep) waited++;
          x = rejoin(g, docB!);
          x.rt.invuln = 1e9;
          docB = null;
        }
        if (i % 700 === 400) docC = leave(g, c);
        if (i % 700 === 401) (c = rejoin(g, docC!)), (c.rt.invuln = 1e9), (docC = null);
        if (i % 40 === 20) {
          const p = g.roster[(i / 40 | 0) % g.roster.length];
          const n = g.s.contracts.open.find((q) => isFor(q, p.ref));
          if (n) as(g, p, () => (g.giveMat(p.ref, n.mat, n.qty), op(g, p, 'playerHandIn', n.id)));
          if (G && !G.done) as(g, p, () => (g.giveMat(p.ref, GATHER_KINDS[G!.patron].wants[0], 2), op(g, p, 'playerGive', GATHER_KINDS[G!.patron].wants[0])));
        }
        g.update(0.1);
        if (i === EARLY - 1) early = state();
        if (i % 25 === 0) worst = Math.max(worst, Math.abs(drift(g) + (docB?.ch.gold ?? 0) + (docC?.ch.gold ?? 0) - d0));
      }
    } finally {
      Error.stackTraceLimit = limit;
      g.onStray = null;
    }
    return { g, said, bad: [...bad], worst, ended, waited, early, k: g.keeper! };
  }
  let first: Awaited<ReturnType<typeof run>>;

  it('no stray read from the five files, coin and ledger agree, the keeper earns nothing, every end is told once and names no keeper', async () => {
    first = await run(6000);
    expect(first.bad).toEqual([]);
    expect(first.worst).toBeLessThan(1e-3);
    expect(first.waited).toBeGreaterThan(0);
    expect(first.k.mine).not.toHaveProperty('contracts');
    expect(JSON.stringify([first.g.s.contracts, first.g.s.market.away ?? null])).not.toContain('~keeper');
    expect(first.said.filter((l) => /Keeper\b(?! of the Long Table)|~keeper|undefined|NaN/.test(l.text))).toEqual([]);
    expect(first.ended).toBeGreaterThan(8);
    expect(first.said.filter((l) => / ends: \d+ guest/.test(l.text)).length).toBe(first.g.s.contracts.gatherings);
  }, 300_000);

  it('the same script again gives the same bytes (its first 1500 updates)', async () => {
    expect(first.early.length).toBeGreaterThan(1000);
    expect((await run(EARLY)).early === first.early).toBe(true);
  }, 300_000);
});

describe('QA S3.4b: the realm host', () => {
  const root = mkdtempSync(join(tmpdir(), 'hm-qa-s34b-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('a restart with a gathering under way (the seat gave, another ref sponsored it) and an honour waiting: the board comes back byte for byte, ends once after it, the seat is thanked as in solo, the absent one is paid at their join, once', async () => {
    const errors: unknown[] = [];
    const open = async () => {
      const storage = await openStorage({ dataDir: join(root, 'data'), saveVersionsKeep: 2 });
      const host = oneActs(await RealmHost.open({ storage, log: () => {}, warm: 'none', loop: false, onError: (e) => errors.push(e) }));
      host.game.wallClock = () => 1797000000000;
      return { storage, host };
    };
    // (the realm's town has no Contract Board yet: one stands by the forge here, as in tests/server-realmops.test.ts)
    const board = (h: RealmHost) => {
      const f = h.world.stations.find((s) => s.id === 'forge')!;
      const s = { ...f, id: 'contracts' as const, name: 'Contract Board' };
      h.world.stations.push(s);
      return s;
    };
    let { storage, host } = await open();
    let p = await host.join('p1', 'Tester');
    for (let i = 0; i < 40; i++) host.tick();
    const C = host.game.s.contracts;
    C.gatherNextAt = host.game.now + 1e9;
    const st = board(host);
    C.gathering = { id: C.gatherNextId ?? 1, patron: 'ressa', x: st.x - 3, y: st.y + 1, at: host.game.now, ends: host.game.now + GATHER_LEN, by: { 'p:7': 2 }, came: ['p:7'], repBy: { 'p:7': 10 }, sponsor: 'p:7', sponsorName: 'Seven' };
    C.gatherNextId = C.gathering.id + 1;
    host.game.s.market.away = { 'p:7': { gold: 0, mats: {}, items: [], sales: 0, rep: { pell: 6 } } };
    p.x = st.x + 0.5;
    p.y = st.y + 1.5;
    p.inv = p.inv.map(() => null);
    host.game.giveMat('p:1', 'fish_trout', 5);
    expect(host.op('p1', 'playerGive', ['fish_trout']).err).toBeNull();
    expect(C.gathering.repBy!['p:1']).toBeGreaterThan(0);
    await host.leave('p1');
    const saved = JSON.stringify([C, host.game.s.market.away]);
    await host.close();
    await storage.close();

    ({ storage, host } = await open());
    try {
      const g = host.game;
      expect(JSON.stringify([g.s.contracts, g.s.market.away])).toBe(saved);
      p = await host.join('p1');
      const said = heard(g);
      const rep = () => contractsOf(g.actor.mine).rep?.ressa ?? 0;
      const r0 = rep();
      const G = g.s.contracts.gathering!;
      for (let i = 0; i < 40; i++) host.tick();
      endIt(g, G); // (a chunked realm has no sim before R2: the board ticks by hand)
      expect(G.done).toBe(true);
      const ends = said.filter((l) => / ends: /.test(l.text));
      expect(ends.length).toBe(1);
      expect(ends[0].text).toMatch(/Raise a cup to Seven, .*to you, the most generous guest/);
      expect(rep() - r0).toBe(GATHER_HONOUR_REP);
      const pts = SPONSOR_REP + G.came.filter((x) => x !== 'p:7').length;
      expect(g.s.market.away!['p:7'].rep).toEqual({ pell: 6, ressa: pts });
      const seven = g.addActor('seven', 'p:7', newGame('Seven', SEED).player);
      expect(contractsOf(seven.mine).rep).toMatchObject({ pell: 6, ressa: pts });
      expect(g.s.market.away).toBeUndefined();
      expect(rep() - r0).toBe(GATHER_HONOUR_REP);
      g.removeActor('seven');
      expect(errors).toEqual([]);
    } finally {
      await host.close();
      await storage.close();
    }
  }, 120_000);
});
