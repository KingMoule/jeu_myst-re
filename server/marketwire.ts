// R2-live (docs/design/r2-live.md §6): the market as parts, for a realm with adventurers: a whole one is ~460 kB and
// changes every other second. A part that reads as before stays the same frozen array, and of one that changed a view sends
// the rows that did (wire.ts `mirrorDiff`); net/marketview.ts puts them together on the page. Read only.
import type { Game, Ref } from '../src/game/game';
import { asPlayer } from './viewer';

/** The newest trades of a material a page is told. */
const TRADES = 60;

type Part = readonly unknown[];
interface Made {
  /** The game second the parts were made in. */
  sec: number;
  /** By key, the JSON the part was made from (a part once made is sent ever after, empty when nothing is left). */
  json: Map<string, string>;
  parts: Map<string, Part>;
}
const made = new WeakMap<Game, Made>();
/** A part as each viewer reads it. */
const seen = new WeakMap<Part, Map<Ref, Part>>();

/** The rows of every part, as the market stands. */
function rows(g: Game): Map<string, unknown[]> {
  const m = g.s.market;
  const out = new Map<string, unknown[]>();
  const add = (k: string, v: unknown) => {
    const l = out.get(k);
    if (l) l.push(v);
    else out.set(k, [v]);
  };
  for (const o of m.orders) add(`mo.${o.mat}`, [o.id, o.owner, o.side === 'buy' ? 0 : 1, o.price, o.qty, o.created]);
  for (const [mat, h] of Object.entries(m.history)) if (h.length) out.set(`mh.${mat}`, h.slice(-TRADES).map((t) => [t.t, t.p, t.q]));
  for (const l of m.listings) add(`ml.${l.id & 15}`, l);
  return out;
}

/** The parts everyone shares, made at most once a second of game time. */
function shared(g: Game): Map<string, Part> {
  const sec = Math.floor(g.now);
  let c = made.get(g);
  if (c?.sec === sec) return c.parts;
  if (!c) made.set(g, (c = { sec, json: new Map(), parts: new Map() }));
  c.sec = sec;
  const now = rows(g);
  for (const k of c.parts.keys()) if (!now.has(k)) now.set(k, []);
  for (const [k, v] of now) {
    const j = JSON.stringify(v);
    if (c.json.get(k) === j) continue;
    c.json.set(k, j);
    // (a copy: a listing written in later must not change the part it was sent in)
    c.parts.set(k, Object.freeze(JSON.parse(j) as unknown[]));
  }
  return c.parts;
}

/** The market's parts for the viewer `me`: their own ref reads `player`, in a copy no one else is given. */
export function marketParts(g: Game, me: Ref): Record<string, Part> {
  const out: Record<string, Part> = {};
  for (const [k, part] of shared(g)) {
    let by = seen.get(part);
    if (!by) seen.set(part, (by = new Map()));
    let v = by.get(me);
    // (`asPlayer` gives the part itself back when nothing in it is theirs)
    if (!v) by.set(me, (v = Object.freeze(asPlayer(part, me))));
    out[k] = v;
  }
  return out;
}
