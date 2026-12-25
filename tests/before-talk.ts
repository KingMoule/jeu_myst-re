/**
 * For tests whose pins hold every spoken line, recorded before the talk's third round (more words in the pools, a reason for
 * each purchase, words for the open ground and a night outside). Import it LAST of the `before-*` files (it loads the game):
 * the lines added then (fixtures/talk3-lines.json) are in no pool, nobody gives a reason, and the whispers that now go through
 * the chat's own picker are the sim's pick again. The old pins must then hold as recorded: they still catch every other change.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { RNG } from '../src/core/rng';
import * as chatbank from '../src/data/chatbank';
import * as chatlately from '../src/data/chatlately';
import * as chattalk from '../src/data/chattalk';
import { MATERIALS } from '../src/data/items';
import { ChatDirector } from '../src/game/chatdirector';
import { Chatter, Words } from '../src/game/chatter';
import type { Game } from '../src/game/game';
import { avgPrice, bestAsk, bestBid } from '../src/game/market';
import type { AgentState } from '../src/game/state';

const ADDED = new Set<unknown>(JSON.parse(readFileSync(join(__dirname, 'fixtures', 'talk3-lines.json'), 'utf8')));
const old = <T>(l: readonly T[]): readonly T[] => (l.some((t) => ADDED.has(t)) ? l.filter((t) => !ADDED.has(t)) : l);

// the talk banks: the added lines go, and with them the talks that have no others
const emptied = new Set<unknown>();
const seen = new Set<unknown>();
/** True: nothing is left of it. */
function prune(o: unknown): boolean {
  if (!o || typeof o !== 'object') return false;
  if (seen.has(o)) return emptied.has(o);
  seen.add(o);
  let gone = false;
  if (Array.isArray(o)) {
    const kept = old(o);
    gone = kept !== o && !kept.length;
    if (kept !== o) o.splice(0, o.length, ...kept);
    else o.forEach(prune);
  } else {
    const all = o as Record<string, unknown>;
    const keys = Object.keys(all).filter((k) => prune(all[k]));
    for (const k of keys) delete all[k];
    gone = keys.length > 0 && !Object.values(all).some((v) => v && typeof v === 'object');
  }
  if (gone) emptied.add(o);
  return gone;
}
for (const bank of [chattalk, chatlately, chatbank]) for (const v of Object.values(bank)) prune(v);

// every other pool: as it was when it is drawn from
let last: unknown;
const pick = RNG.prototype.pick;
RNG.prototype.pick = function <T>(this: RNG, l: readonly T[]): T {
  const t = pick.call(this, old(l) as T[]) as T;
  last = t;
  return t;
};
const words = Words.prototype.pick;
Words.prototype.pick = function (pool, strict) {
  return words.call(this, old(pool), strict);
};

/** Where the sim's own pick was what was said. */
const SIMS_PICK = /game[\\/](allies|camptales|charters|cuttings|favors|feuds|guilds|homestead|questboard|raids)\.ts/;
const own = Chatter.prototype.own;
Chatter.prototype.own = function (pool, spare) {
  const t = last as string;
  const from = new Error().stack!.split('\n').slice(2, 4);
  // (of the Stair's lines, those that name only a depth had the chat's words already)
  const delve = from.some((l) => /game[\\/]dungeon\.ts/.test(l)) && !/^[^{]*\{d\}[^{]*$/.test(pool[0]);
  const farewell = pool[0] === 'Good run, disbanding. o/';
  return SIMS_PICK.test(from[0]) || delve || farewell ? t : own.call(this, pool, spare);
};

// no reasons, no answer in rested words
const thread = Chatter.prototype.thread;
Chatter.prototype.thread = function (cause, a, b, vars) {
  return thread.call(this, cause, a, b, vars);
};
Chatter.prototype.whyLine = () => null;
ChatDirector.prototype.sellerAnswer = () => false;

// a night outside is spoken of as any other rest, and five goods of the book are looked at
type Inner = { g: Game; r: RNG; soloFacts: (a: AgentState) => unknown; bookFacts: (add: (id: string, w: number, slots: object) => void) => void };
const inner = Chatter.prototype as unknown as Inner;
const solo = inner.soloFacts;
inner.soloFacts = function (this: Inner, a) {
  const task = a.task;
  if (task.kind !== 'idle') return solo.call(this, a);
  a.task = { ...task, ref: undefined };
  try {
    return solo.call(this, a);
  } finally {
    a.task = task;
  }
};
inner.bookFacts = function (this: Inner, add) {
  const m = this.g.s.market;
  const now = this.g.now;
  for (let i = 0; i < 5; i++) {
    const { id, name } = this.r.pick(MATERIALS);
    if (!m.history[id]?.length) continue;
    const price = Math.round(avgPrice(m, id, now, 1800));
    const was = Math.round(avgPrice(m, id, now - 3600, 3600));
    if (price >= 4 && was >= 4 && price >= was * 1.25) return add('market.up', 1.6, { mat: name, price, was });
    if (price >= 2 && was >= 4 && price <= was * 0.75) return add('market.down', 1.6, { mat: name, price, was });
    if (bestBid(m, id) && !bestAsk(m, id)) return add('market.none', 1.2, { mat: name });
  }
};
