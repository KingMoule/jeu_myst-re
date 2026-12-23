// What the player did at the town's counters by the panels' own buttons, for the residents' words (docs/design/town/voice.md:
// "your own last act there, which your page remembers until you reload"). Never saved, never sent. The residents' card
// is loaded late, so this small part stands apart: ui.ts notes what a button asked for, and it is only told once the
// character's own state shows that it happened.
import { MAT } from '../data/items';
import { RECIPE } from '../data/recipes';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { insideTown, townOf } from '../game/realm/town';
import { residentsTown } from '../game/townkit';

interface Deeds {
  /** A good sent to the Vault, and how many were there before. */
  store?: { mat: string; had: number };
  /** The craft begun last, and the player's count of crafts before it. */
  craft?: { kind: 'brewed' | 'lastPiece'; name: string; had: number };
  brewed?: string;
  lastPiece?: string;
}
const DEEDS = new WeakMap<Game, Deeds>();
const of = (g: Game): Deeds => {
  let d = DEEDS.get(g);
  if (!d) DEEDS.set(g, (d = {}));
  return d;
};

/** The craft begun last is done: it is what they made. */
function settle(g: Game, d: Deeds) {
  if (d.craft && g.p.stats.crafted > d.craft.had) (d[d.craft.kind] = d.craft.name), (d.craft = undefined);
}

/** Just before the bags' slot `i` goes to the Vault (no slot: every material goes, the first one stands for them). */
export function noteStore(g: Game, i = g.p.inv.findIndex((e) => e?.kind === 'mat')) {
  const e = g.p.inv[i];
  if (e?.kind === 'mat' && residentsTown(g)) of(g).store = { mat: e.id, had: countMat(g.p.stash, e.id) };
}

/** Just before a craft begins: a draught at the town's Alembic, a piece at its Forge; any other ends the wait. */
export function noteCraft(g: Game, recipe: string) {
  const t = residentsTown(g);
  if (!t) return;
  const d = of(g);
  settle(g, d);
  d.craft = undefined;
  const r = RECIPE[recipe];
  if (!r || !insideTown(townOf(t.plan.hub)!, Math.floor(g.p.x) - t.x, Math.floor(g.p.y) - t.y)) return;
  const had = g.p.stats.crafted;
  if (r.station === 'forge' && r.outGear) d.craft = { kind: 'lastPiece', name: r.name, had };
  else if (r.station === 'alembic' && r.outMat && (MAT[r.outMat.id].heal || MAT[r.outMat.id].buff)) d.craft = { kind: 'brewed', name: MAT[r.outMat.id].name, had };
}

/** The good stored last, once: the next call has none. */
export function takeStored(g: Game): { n: number; mat: string } | undefined {
  const d = DEEDS.get(g);
  const s = d?.store;
  if (!s || countMat(g.p.stash, s.mat) <= s.had) return undefined;
  d!.store = undefined;
  return { n: g.p.stash.filter(Boolean).length, mat: s.mat };
}

/** The last draught brewed, the last piece forged in the town. */
export function madeOf(g: Game, kind: 'brewed' | 'lastPiece'): string | undefined {
  const d = DEEDS.get(g);
  if (d) settle(g, d);
  return d?.[kind];
}
