// An evening of a player's in company, played as a page would (docs/design/realm-parties.md §1): what is offered is read from
// what the server sends, what is pressed goes through the ops. No assertions here.
import { vi } from 'vitest';
import { mirrorFor } from '../server/viewer';
import { RNG } from '../src/core/rng';
import { REALM_OPEN } from '../src/data/realmclosed';
import { xpForLevel } from '../src/data/skills';
import type { Monster } from '../src/game/game';
import { ledgerTotals, moneySupply } from '../src/game/history';
import { OPS, opArgs, opAt, type OpDef, type OpName } from '../src/game/ops';
import type { Band } from '../src/game/realm/band';
import { bandOf, setBand, type BandMirror, type Drawn, type Key } from '../src/game/realm/bandkit';
import type { Folk } from '../src/game/realm/folk';
import { prepareTown, townTick } from '../src/game/realm/townview';
import type { AgentState } from '../src/game/state';
import { tallyView } from '../src/game/tally';
import { wardens } from '../src/game/townanswers/road';
import { setTownWire, townWire, type CardRow } from '../src/game/townkit';
import type { Station } from '../src/game/world';
import { audit } from './band-kit';
import { peopled, plain } from './r2live-kit';

export const DT = 0.05;
export type XY = [number, number];
type Bodies = {
  way(ax: number, ay: number, bx: number, by: number): XY[];
  desks: ReadonlyMap<Station['id'], { tiles: readonly XY[] }>;
  stored: WeakMap<AgentState, Drawn>;
  snap(x: number, y: number, r: number): XY | null;
};

export function open() {
  REALM_OPEN.party = true;
  vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
  const r = new RNG(5);
  vi.spyOn(Math, 'random').mockImplementation(() => r.next());
}
export function shut() {
  REALM_OPEN.party = false;
  vi.restoreAllMocks();
  vi.useRealTimers();
}

/** By the hour of the wall clock (this machine's own): 28% of a realm are online at 8, 40% (130 of 320) towards 13, 60% at 20. */
export const hour = (h: number) => new Date(2027, 0, 15, h, 0).getTime();

/** Five days of the realm; two of them on GitHub, whose machines are slow, all by hand: `DIAG=1`. */
export const SEEDS = process.env.DIAG ? [7, 11, 23, 42, 101] : [7, 11];
export const far = (a: { x: number; y: number }, [x, y]: readonly [number, number]) => Math.hypot(a.x - x, a.y - y);

/** `n` people of that seed in their own day; the player, `lv` in Combat, before the board. */
export function town(seed: number, lv: number, { n = 320, clock = hour(13), settle = 40 } = {}) {
  const g = peopled(n, { shared: true, seed, clock });
  prepareTown(g);
  const f = g.sim.folk as Folk;
  const fb = f as unknown as Bodies;
  const band = g.sim.band as Band;
  const errors: unknown[] = [];
  g.sim.onFolkError = (where, e) => errors.push([where, e]);
  const stand = fb.desks.get('contracts')!.tiles[0];
  [g.p.x, g.p.y] = stand;
  const level = (l: number) => {
    g.p.xp.combat = xpForLevel(l);
    g.recalc();
  };
  level(lv);
  const watch: (() => void)[] = [];
  const tick = (dt = DT) => {
    g.invuln = 1e9;
    g.stats.dmg = 60;
    g.p.hp = g.stats.maxHp;
    g.update(dt);
    townTick(g);
    for (const w of watch) w();
  };
  const run = (seconds: number, done: () => boolean = () => false, dt = DT) => {
    for (let i = 0; i < seconds / dt; i++) {
      if (done()) return true;
      tick(dt);
    }
    return done();
  };
  run(settle, undefined, 0.2);
  // the page: a Game of its own as far as the card asks one
  const page = Object.create(g) as typeof g;
  /** What the page was last sent, and the wardens' card made of it. */
  const told = (): BandMirror => {
    setBand(page, JSON.parse(JSON.stringify(mirrorFor(g).band)) as BandMirror);
    return bandOf(page)!;
  };
  const card = (): CardRow[] => {
    told();
    setTownWire(page, townWire(g));
    return wardens(page, g.now).rows;
  };
  /** As the server takes an op: its arguments, its place, then the op. */
  const op = (name: OpName, ...args: unknown[]): unknown => {
    const def = OPS[name] as OpDef;
    const as = opArgs(def, JSON.parse(JSON.stringify(args)), g);
    return as && opAt(def, g) ? (def.run as (...x: unknown[]) => unknown)(g, ...as) : 'refused';
  };
  return { g, f, fb, band, errors, stand, level, watch, tick, run, told, card, op };
}

/**
 * The player's evening for the tally or the nearest named beast that is up. `mates`: who came, each with what was drawn for
 * them before, and an `audit` of what they own.
 */
export function evening(seed: number, what: 'tally' | 'beast', most = 2, o: { n?: number; clock?: number; settle?: number; staged?: boolean } = {}) {
  const s = town(seed, 20, o);
  const { g, f, fb, band, run, stand } = s;
  const wire = townWire(g);
  const [beast, haunt] = Object.entries(wire.haunts!).filter(([id]) => wire.beasts.some(([b, up]) => b === id && up === 1)).sort((x, y) => x[1][3] - y[1][3])[0];
  if (what === 'beast') s.level(haunt[2]);
  const key: Key = what === 'tally' ? 'tally' : `beast:${beast}`;
  const purse = () => {
    const { gin, gout } = ledgerTotals(g.s);
    return moneySupply(g.s, g) - gin + gout;
  };
  const coin = purse();
  if (what === 'tally' && s.op('tallyTake') !== 'ok') throw new Error('no tally');
  const t = tallyView(g, g.now)!;
  const mob = what === 'tally' ? t.mob! : beast;
  const ground: XY = what === 'tally' ? [t.at![1], t.at![2]] : [haunt[0], haunt[1]];
  // (few people: some of them are of the player's level, in the town, and were going there)
  if (o.staged)
    g.s.agents.slice(0, 4).forEach((a, i) => {
      g.sim.setOnline(a, true);
      g.sim.schedule(a, g.now + 7200);
      plain(a);
      a.bonds = {};
      a.xp.combat = xpForLevel(20);
      [a.x, a.y] = fb.desks.get('contracts')!.tiles[1 + i] ?? stand;
      g.sim.grid.move(a);
      f.bodies.set(a.id, { act: 'idle', phase: 'work', x: a.x, y: a.y, way: [], until: g.now + 1e6, live: false, wait: 0, stuck: 0, yields: '', deaths: a.deaths });
      fb.stored.set(a, { act: 'fight', at: ground, yields: '' });
    });
  const mates: { a: AgentState; drawn: Drawn; books: ReturnType<typeof audit>; gold: number }[] = [];
  const said: string[] = [];
  const queue = g.sim.queueLine.bind(g.sim);
  g.sim.queueLine = (from, text, delay, kind, to) => (kind === 'whisper' && said.push(`${from}: ${text}`), queue(from, text, delay, kind, to));
  /** Of the ticks the player walked with somebody who had arrived, those in which one was over 8 tiles behind. */
  const lag = { walked: 0, behind: 0 };
  s.watch.push(() => {
    if (g.moving && !g.action) for (const m of band.view('player').run?.mates ?? []) if (m.doing !== 'coming') (lag.walked++, far(g.sim.byId(`a${m.n}`)!, [g.p.x, g.p.y]) > 8 && lag.behind++);
  });
  /** The row for it on the card, once there is one. */
  const row = () => s.card().find((r) => r.id === `company:${key}`);
  /** Press it; true if they came. */
  const ask = (seconds: number): boolean => {
    let r: CardRow | undefined;
    if (!run(seconds, () => Math.round(g.now / DT) % 20 === 0 && !!(r = row()))) return false;
    const a = g.sim.byId(`a${r!.act!.args[1]}`)!;
    const drawn = { ...fb.stored.get(a)! };
    // (they stay up late)
    g.sim.schedule(a, g.now + 7200);
    if (s.op(r!.act!.op as OpName, ...r!.act!.args) !== 'ok') return false;
    mates.push({ a, drawn, books: audit(g, a), gold: a.gold });
    run(3.1);
    return true;
  };
  const all = () => {
    if (ask(60)) while (mates.length < most && ask(20));
    return mates.length;
  };
  /** On foot, by the roads, as a page's pin leads; how far off it ended. */
  const walk = ([x, y]: XY, near = 3) => {
    const there = () => far(g.p, [x, y]) <= near;
    for (const [wx, wy] of fb.way(g.p.x, g.p.y, x, y)) {
      const to = fb.snap(wx, wy, 6);
      if (!to || there()) continue;
      g.path = f.w.findPath(g.p.x, g.p.y, to[0], to[1], 60_000) ?? [];
      run(120, () => !g.path.length || there());
    }
    g.path = [];
    return Math.round(far(g.p, [x, y]));
  };
  /** The player hunts the kind until `done`; one they cannot get at in 6 s is left. */
  const hunt = (seconds: number, done: () => boolean) => {
    const left = new Set<Monster>();
    let [hp, since] = [0, 0];
    return run(seconds, () => {
      if (done()) return true;
      const on = g.action?.type === 'attack' && !g.action.monster.dead ? g.action.monster : null;
      if (on && on.hp !== hp) [hp, since] = [on.hp, g.now];
      if (on && g.now - since < 6) return false;
      if (on) left.add(on);
      const list = g.monsters.filter((m) => !m.dead && m.def.id === mob && !left.has(m)).sort((p, q) => far(p, [g.p.x, g.p.y]) - far(q, [g.p.x, g.p.y]));
      if (list[0]) (g.action = { type: 'attack', monster: list[0] }), (since = g.now);
      return false;
    });
  };
  const isDone = () => band.view('player').run?.done !== 0;
  return { ...s, key, mob, ground, mates, said, lag, ask, all, row, walk, hunt, isDone, coin: () => purse() - coin };
}
