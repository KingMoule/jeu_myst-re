// Ticket B0 (docs/design/realm-parties.md §4): the seam. Closed, the realm is as it was; with a company in place, whoever is
// in it earns nothing by the book, and each hook reaches it once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { BAND_LINES, TONE, WHY_WORDS, bandLine, type BandMoment } from '../src/data/bandlines';
import type { Personality } from '../src/data/names';
import { REALM_OPEN } from '../src/data/realmclosed';
import { agentsTakeContracts } from '../src/game/contracts';
import type { Game, Monster } from '../src/game/game';
import { OPS, opArgs, refusalOf, type OpDef } from '../src/game/ops';
import { Band } from '../src/game/realm/band';
import { bandOf, setBand } from '../src/game/realm/bandkit';
import type { Folk } from '../src/game/realm/folk';
import { ViewEncoder, takeGs } from '../src/game/realm/wire';
import { exportSave, importSave, migrate, newGame } from '../src/game/save';
import { freeSeat } from '../src/game/socialops';
import type { AgentState } from '../src/game/state';
import { mirrorFor } from '../server/viewer';
import { FakeBand, FakeBodies, mirror } from './band-kit';
import { peopled } from './r2live-kit';

const DT = 0.05;
/** The Sim's own steps, and what they call. */
type Steps = { coarseStep(a: AgentState, step: number): void; abstractAct(a: AgentState, dt: number): void; tradeAtPost(a: AgentState): void; upkeep(a: AgentState, dt: number): void; agentMendKit(a: AgentState): boolean };
const OPEN = REALM_OPEN.party;
const steps = (g: Game) => g.sim as unknown as Steps;

beforeEach(() => {
  REALM_OPEN.party = false;
  // (the Sim's and the guilds' rolls are begun on the clock)
  vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
  const r = new RNG(5);
  vi.spyOn(Math, 'random').mockImplementation(() => r.next());
});
afterEach(() => {
  REALM_OPEN.party = false;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Ten minutes of a realm: every message of a page, and the state at the end. */
function tenMinutes(set?: (g: Game) => void): { sent: string[]; state: string } {
  const g = peopled(40);
  set?.(g);
  const enc = new ViewEncoder(g, () => ({}), {}, { mirror: () => mirrorFor(g) });
  const sent = [JSON.stringify(enc.snap())];
  for (let i = 0; i < 600 / DT; i++) {
    g.update(DT);
    if (i % 20 === 0) sent.push(JSON.stringify(enc.delta()));
  }
  return { sent, state: JSON.stringify(g.s, (k, v) => (k === 'tele' ? undefined : v)) };
}

describe('company: the seam', () => {
  it('it is open to players', () => expect(OPEN).toBe(true));

  it('closed: no company, no key of it in any message; and one with nobody in it, changes neither state nor messages', () => {
    const off = tenMinutes((g) => expect(g.sim.band).toBeNull());
    expect(off.sent.some((m) => m.includes('"band"'))).toBe(false);
    const nobody = tenMinutes((g) => (g.sim.band = new Band(g, g.sim.folk as Folk)));
    expect(nobody.state).toBe(off.state);
    // (its own key aside, told once)
    const told = ',"band":{"run":null,"offers":[],"end":null}';
    expect(nobody.sent.filter((m) => m.includes(told))).toHaveLength(1);
    expect(nobody.sent.map((m) => m.replace(told, ''))).toEqual(off.sent);
  }, 240_000);

  it('open: the realm makes one, it runs right after the bodies, and answers nothing before anybody is named', () => {
    REALM_OPEN.party = true;
    const g = peopled(6);
    const band = g.sim.band as Band;
    expect(band).toBeInstanceOf(Band);
    expect(band.bodies).toBe(g.sim.folk);
    const order: string[] = [];
    vi.spyOn(g.sim.folk as Folk, 'tick').mockImplementation(() => void order.push('folk'));
    vi.spyOn(band, 'tick').mockImplementation(() => void order.push('band'));
    g.update(DT);
    expect(order).toEqual(['folk', 'band']);
    expect(mirrorFor(g).band).toEqual({ run: null, offers: [], end: null });
    expect([g.sim.band!.ask('tally', 1), g.sim.band!.part(), g.sim.band!.seen(1)]).toEqual(['none', 'none', 'none']);
  });

  it('the coarse step books nothing for a mate but upkeep, their kit, ties and bonds; for the others all of it', () => {
    const g = peopled(12);
    const f = g.sim.folk as Folk;
    // (how many of twelve are online is the hour's and chance's)
    for (const a of g.s.agents.slice(0, 6)) g.sim.setOnline(a, true);
    const on = g.sim.online();
    const [mate, ...others] = on;
    g.sim.band = new FakeBand(mate);
    const did = new Map<string, Set<string>>();
    const note = (what: string) => (a: AgentState) => void (did.get(what) ?? did.set(what, new Set()).get(what)!).add(a.id);
    vi.spyOn(steps(g), 'abstractAct').mockImplementation(note('act'));
    vi.spyOn(steps(g), 'tradeAtPost').mockImplementation(note('trade'));
    vi.spyOn(steps(g), 'upkeep').mockImplementation(note('upkeep'));
    vi.spyOn(steps(g), 'agentMendKit').mockImplementation((a) => (note('kit')(a), false));
    vi.spyOn(g.sim.ties, 'coarse').mockImplementation(note('ties'));
    vi.spyOn(g.sim.bonds, 'coarse').mockImplementation(note('bonds'));
    vi.spyOn(f, 'owe').mockImplementation(note('owe'));
    const paid = vi.spyOn(f, 'paid');
    for (let i = 0; i < 40; i++) for (const a of on) steps(g).coarseStep(a, 30);
    for (const what of ['act', 'trade', 'owe']) expect(did.get(what)?.has(mate.id) ?? false, what).toBe(false);
    for (const what of ['upkeep', 'kit', 'ties', 'bonds']) expect([...did.get(what)!].sort(), what).toEqual(on.map((a) => a.id).sort());
    for (const a of others) {
      expect(did.get('act')?.has(a.id) || did.get('owe')?.has(a.id), a.id).toBe(true);
      expect(did.get('trade')?.has(a.id) || did.get('owe')?.has(a.id), a.id).toBe(true);
    }
    // (what blows paid them is asked for each time, so none is left for a later step)
    expect(paid.mock.calls.filter(([a]) => a === mate)).toHaveLength(40);
  });

  it('the board leaves a mate be: no request filled by one', () => {
    const g = peopled(12);
    const mate = g.sim.online()[0];
    const c = g.s.contracts.open.find((x) => !x.forYou)!;
    expect(c).toBeTruthy();
    g.s.contracts.open = [c];
    g.s.contracts.gear = [];
    for (const a of g.s.agents) a.bag = {};
    mate.bag = { [c.mat]: c.qty + 5 };
    const band = (g.sim.band = new FakeBand(mate));
    for (let i = 0; i < 20; i++) expect(agentsTakeContracts(g, new RNG(i), 1, false)).toBe(0);
    band.mates.clear();
    expect(agentsTakeContracts(g, new RNG(1), 1, false)).toBe(1);
  });

  it('a kill, a fall and a leaving are told once; a log-off waits while it is held', () => {
    const g = peopled(12);
    const [a, b] = g.sim.online();
    const band = (g.sim.band = new FakeBand(a));
    const m = { ...g.monsters[0], elite: undefined, bounty: undefined, contrib: new Map() } as unknown as Monster;
    expect(m.def).toBeTruthy();
    g.killMonster(m, b.id);
    expect(band.log).toEqual([['killed', m.def.id]]);
    band.log.length = 0;
    for (let i = 0; i < 50 && !band.log.length; i++) {
      a.bag = {};
      g.sim.hurtAgent(a.id, 1e6, m);
    }
    expect(band.log).toEqual([['fell', a.id]]);
    band.log.length = 0;
    g.playerDie('a test');
    freeSeat(g);
    expect(band.log).toEqual([['fell', g.actor.ref], ['gone', g.actor.ref]]);
    band.log.length = 0;
    const off = () => (g.sim as unknown as { session(x: AgentState, now: number, target: number, n: number): void }).session(a, g.now, 0.5, 6);
    band.held.add(a.id);
    off();
    expect([a.online, a.toggleAt, band.log]).toEqual([true, g.now + 2, []]);
    band.held.clear();
    off();
    expect([a.online, band.log]).toEqual([false, [['gone', a.id]]]);
  });

  it('the ops: a key and a number reach it, anything else is refused, and a page has words for a no', () => {
    const g = peopled(3);
    const def = (o: 'bandAsk' | 'bandPart' | 'bandSeen'): OpDef => OPS[o];
    expect(OPS.bandAsk.run(g, 'tally', 4)).toBe('none');
    const band = (g.sim.band = new FakeBand());
    expect([OPS.bandAsk.run(g, 'tally', 4), OPS.bandPart.run(g), OPS.bandSeen.run(g, 3)]).toEqual(['ok', 'ok', 'ok']);
    expect(band.log).toEqual([['ask', 'tally', 4], ['part'], ['seen', 3]]);
    expect(opArgs(def('bandAsk'), ['tally', 4], g)).toEqual(['tally', 4]);
    for (const bad of [[], ['tally'], [4, 'tally'], ['tally', -1], ['tally', 1.5], ['x'.repeat(65), 1], ['tally', 4, 5]]) expect(opArgs(def('bandAsk'), bad, g), JSON.stringify(bad)).toBeNull();
    expect(opArgs(def('bandSeen'), ['3'], g)).toBeNull();
    // (asked at the wardens' only)
    expect(def('bandAsk').near).toBeTypeOf('function');
    expect(refusalOf(g, 'bandAsk', 'full')).not.toContain('pot');
  });

  it('a page keeps what it is told, whole each time', () => {
    const g = peopled(1);
    expect(bandOf(g)).toBeNull();
    const gs: Record<string, unknown> = {};
    takeGs(gs, { band: JSON.parse(JSON.stringify(mirror())) });
    setBand(g, gs.band as ReturnType<typeof mirror>);
    expect(bandOf(g)).toEqual(mirror());
    setBand(g, null);
    expect(bandOf(g)).toBeNull();
  });

  it('the save: nothing is added to one that has no rows, and a damaged list never stops a load', () => {
    const s = newGame('Probe');
    expect('company' in importSave(exportSave(s)).player).toBe(false);
    for (const bad of [null, 7, 'x', {}, [null, 3, ['a']]]) {
      const raw = JSON.parse(JSON.stringify(newGame('Probe')));
      raw.player.company = bad;
      expect(migrate(raw).player.company, JSON.stringify(bad)).toEqual([]);
    }
  });

  it('every moment has a line in each tone, and no brace is left once it is filled', () => {
    const r = new RNG(1);
    const slots = { p: 'Wick', mobs: 'Hedge Bandits', beast: 'Hackthorn', item: '[Rapier]', of: 'Weaver Silk' };
    for (const m of Object.keys(BAND_LINES) as BandMoment[])
      for (const pers of Object.keys(TONE) as Personality[]) expect(bandLine(r, m, pers, slots), m).not.toMatch(/[{}]|^$/);
    expect(Object.keys(WHY_WORDS)).toHaveLength(8);
  });

  it('the fake bodies: an errand is drawn once, a wall is in the way', () => {
    const b = new FakeBodies();
    const a = { id: 'a1', x: 3.5, y: 3.5 } as AgentState;
    expect(b.drawn(a)).toBe(b.drawn(a));
    expect(b.straight(a, [6, 3])).toEqual([[4, 3], [5, 3], [6, 3]]);
    b.walls.add('5,3');
    expect(b.straight(a, [6, 3])).toBeNull();
  });
});
