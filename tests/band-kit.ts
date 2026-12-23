// The company tests' shared staging (docs/design/realm-parties.md §4): each part of it can be tested without the others.
// No assertions here.
import { ensureNeeds } from '../src/game/needs';
import type { Game, Monster, Ref } from '../src/game/game';
import type { AskWord, BandBodies, BandLink, BandMirror, Drawn, Order } from '../src/game/realm/bandkit';
import type { AgentState } from '../src/game/state';

/** The bodies as a company sees them: a map of places and stored errands. What was asked of them is in `log`: ['join', 'a3']. */
export class FakeBodies implements BandBodies {
  /** Errands by id (none: at rest, a trade). */
  readonly errands = new Map<string, Drawn>();
  /** Who could not leave now, who is far from every player. */
  readonly busy = new Set<string>();
  readonly far = new Set<string>();
  /** Until when each stays. */
  readonly stays = new Map<string, number>();
  /** Tiles nobody walks on ("x,y"): a straight line over one is not clear. */
  readonly walls = new Set<string>();
  readonly log: [what: 'drawn' | 'join' | 'free', id: string][] = [];

  drawn(a: AgentState): Drawn {
    let d = this.errands.get(a.id);
    if (!d) this.errands.set(a.id, (d = { act: 'trade', at: null, yields: '' }));
    this.log.push(['drawn', a.id]);
    return d;
  }
  stay(a: AgentState, until: number) {
    this.stays.set(a.id, until);
  }
  idle(a: AgentState) {
    return !this.busy.has(a.id);
  }
  join(a: AgentState) {
    this.log.push(['join', a.id]);
  }
  free(a: AgentState) {
    this.log.push(['free', a.id]);
  }
  live(a: AgentState) {
    return !this.far.has(a.id);
  }
  straight(a: AgentState, to: readonly [number, number]) {
    const [ax, ay] = [Math.floor(a.x), Math.floor(a.y)];
    const [dx, dy] = [Math.floor(to[0]) - ax, Math.floor(to[1]) - ay];
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    const out: [number, number][] = [];
    for (let s = 1; s <= m; s++) out.push([Math.floor(ax + (dx * s) / m + 0.5), Math.floor(ay + (dy * s) / m + 0.5)]);
    return out.some((t) => this.walls.has(`${t}`)) ? null : out;
  }
}

/** A company with fixed answers: set the fields, put it in `g.sim.band`. What it was told is in `log`: ['fell', 'a3']. */
export class FakeBand implements BandLink {
  /** Who is with a player, by id. */
  readonly mates = new Set<string>();
  /** What each does (none: stands). */
  readonly orders = new Map<string, Order>();
  /** Who is paid for a kill, and their weight; null: no company struck it. */
  paid: ReadonlyMap<Ref, number> | null = null;
  on = 0;
  /** Whose log-off waits. */
  readonly held = new Set<string>();
  answer: AskWord = 'ok';
  told: BandMirror = { run: null, offers: [], end: null };
  ticks = 0;
  readonly log: unknown[][] = [];

  constructor(...mates: AgentState[]) {
    for (const a of mates) this.mates.add(a.id);
  }
  tick() {
    this.ticks++;
  }
  has(a: AgentState) {
    return this.mates.has(a.id);
  }
  together() {
    return false;
  }
  order(a: AgentState): Order {
    return this.orders.get(a.id) ?? { do: 'stand' };
  }
  pay(_m: Monster) {
    return this.paid;
  }
  side(r: Ref): Ref | undefined {
    return r === 'player' || this.mates.has(r) ? 'player' : undefined;
  }
  strikers(_m: Monster) {
    return this.on;
  }
  hold(a: AgentState) {
    return this.held.has(a.id);
  }
  blow() {}
  killed(m: Monster) {
    this.log.push(['killed', m.def.id]);
  }
  fell(ref: Ref) {
    this.log.push(['fell', ref]);
  }
  gone(ref: Ref) {
    this.log.push(['gone', ref]);
  }
  earned(ref: Ref, xp: number, gold: number, gear: number) {
    this.log.push(['earned', ref, xp, gold, gear]);
  }
  ask(key: string, n: number) {
    this.log.push(['ask', key, n]);
    return this.answer;
  }
  part() {
    this.log.push(['part']);
    return this.answer;
  }
  seen(id: number) {
    this.log.push(['seen', id]);
    return this.answer;
  }
  view() {
    return this.told;
  }
}

/** What a page is told with everything in it: a tally with two mates, names for it and for a beast, an end card. A new one each time. */
export function mirror(): BandMirror {
  return {
    run: {
      key: 'tally', mob: 'bandit', done: 0,
      mates: [
        { n: 4, name: 'Mara', lv: 19, hp: 82, far: 3, doing: 'with' },
        { n: 11, name: 'Toma', lv: 21, hp: 34, far: 18, doing: 'coming' },
      ],
    },
    offers: [
      { key: 'tally', n: 7, name: 'Bram', lv: 20, pers: 'hunter', why: 'way' },
      { key: 'tally', n: 9, name: 'Isolde', lv: 18, pers: 'casual', why: 'coin' },
      { key: 'beast:hackthorn', n: 7, name: 'Bram', lv: 20, pers: 'hunter', why: 'beast' },
    ],
    end: {
      id: 3, key: 'tally', mob: 'bandit', secs: 312, kills: 12, xp: 5400, gold: 143, gear: 2,
      mates: [
        { name: 'Mara', kills: 5, gold: 61, bond: 'Warm', next: 'friend', more: 3, fell: 0, kept: 1 },
        { name: 'Toma', kills: 4, gold: 48, bond: 'Neutral', next: 'warm', more: 1, fell: 1, kept: 1 },
      ],
    },
  };
}

/** All one owns that could be traded, made or given. */
export const goods = (a: AgentState) => JSON.stringify([a.gold, a.bag, Object.values(a.gear).map((it) => it && it.name)]);

type Fn = (...x: unknown[]) => unknown;
/**
 * Every way in which §2.2 lets a mate's gold and goods move is a door: whatever moves while none is open is caught, with the
 * second it did. `through`: how often each moved something. `books`: the calls that must never be theirs. `off`: of the
 * doors that pay or cost them by the realm's books, the gold that moved and is not in the ledger.
 */
export function audit(g: Game, a: AgentState) {
  // (what they had asked for on the board before they came is theirs to pay for, whenever somebody brings it: not asked here)
  const board = ensureNeeds(g.s);
  board.open = board.open.filter((n) => n.by !== a.id);
  const through: Record<string, number> = {};
  const loose: string[] = [];
  const books: string[] = [];
  let others = 0;
  let last = goods(a);
  let open = 0;
  let off = 0;
  let shut = false;
  const check = () => {
    if (shut) return;
    const now = goods(a);
    if (now !== last) loose.push(`${g.now}: ${last} -> ${now}`);
    last = now;
  };
  const wrap = (on: unknown, names: string[], as: (was: Fn, args: unknown[], name: string) => unknown) => {
    const o = on as Record<string, Fn>;
    for (const name of names) {
      if (typeof o[name] !== 'function') throw new Error(`no ${name}`);
      const was = o[name].bind(on);
      o[name] = (...args) => (shut ? was(...args) : as(was, args, name));
    }
  };
  const door = (on: unknown, ...names: string[]) =>
    wrap(on, names, (was, args, name) => {
      if (open) return was(...args);
      check();
      open++;
      try {
        return was(...args);
      } finally {
        open--;
        const now = goods(a);
        if (now !== last) through[name] = (through[name] ?? 0) + 1;
        last = now;
      }
    });
  const net = () => {
    const { goldIn, goldOut } = g.s.ledger;
    let n = 0;
    for (const k in goldIn) n += goldIn[k];
    for (const k in goldOut) n -= goldOut[k];
    return n;
  };
  let inTill = false;
  const till = (on: unknown, ...names: string[]) =>
    wrap(on, names, (was, args) => {
      if (inTill || (args[0] !== a && args[0] !== a.id)) return was(...args);
      inTill = true;
      const from = a.gold - net();
      try {
        return was(...args);
      } finally {
        inTill = false;
        off += a.gold - net() - from;
      }
    });
  const { sim } = g;
  till(sim, 'payMate', 'agentDie', 'upkeep', 'agentMendKit', 'agentEat');
  // pay; food (and a fall's toll); upkeep; their own kit; ties and bonds: a loan, a wager, a goal reached; the guild's dues and grants
  door(g, 'killMonster');
  door(sim, 'hurtAgent', 'agentEat', 'upkeep', 'agentMendKit');
  door(sim.ties, 'coarse', 'update');
  door(sim.bonds, 'coarse');
  // (a guild quest pays all its members, whoever's deed was the last)
  door(sim.guilds, 'update', 'completeQuest');
  // orders they already had on the book
  door(g.settlement, 'credit', 'giveMat', 'giveItem');
  wrap(sim, ['abstractAct', 'tradeAtPost', 'repairGear', 'payOwed'], (was, args, name) => {
    if (args[0] === a) books.push(name);
    else others++;
    return was(...args);
  });
  /** Their day is their own again. */
  const close = () => (check(), (shut = true));
  return { through, loose, books, check, close, off: () => off, others: () => others };
}
