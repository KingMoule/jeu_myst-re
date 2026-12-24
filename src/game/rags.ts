// What a red rag on a stake says to whoever comes near it (data/firstwalks.ts): the dens past it, as they stand.
import { plural } from '../data/caravans';
import { CAMP_KIND } from '../data/monsters';
import { RAG_NEAR, RAG_TITLE, ragLine } from '../data/firstwalks';
import type { Game } from './game';
import type { GameWorld } from './worldlike';

/** Dens this near a rag are the ones it warns of. */
const PAST = 14;
interface Rag {
  x: number;
  y: number;
  title: string;
  line: string;
  /** The nearest kind of beast past it, in the plural; '' when it warns of a camp alone. */
  what: string;
}
const RAGS = new WeakMap<GameWorld, { rev: number | undefined; list: Rag[] }>();

function read(w: GameWorld, x: number, y: number): Rag {
  const past: { name: string; lo: number; hi: number; d: number }[] = [];
  const d = (o: { x: number; y: number }) => Math.hypot(o.x - x, o.y - y);
  for (const c of w.awakeCamps?.() ?? w.camps ?? []) if (d(c) <= PAST) past.push({ name: `the ${CAMP_KIND[c.zone]?.name ?? 'camp'}`, lo: c.level, hi: c.level + 2, d: d(c) });
  for (const s of w.spawnersIn(x - PAST, y - PAST, x + PAST + 1, y + PAST + 1)) if (s.def.aggro > 0 && d(s) <= PAST) past.push({ name: plural(s.def.name), lo: s.level, hi: s.level, d: d(s) });
  past.sort((a, b) => a.d - b.d);
  const names = [...new Set(past.map((p) => p.name))].slice(0, 2);
  const told = past.filter((p) => names.includes(p.name));
  const line = told.length ? ragLine(names.join(', '), Math.min(...told.map((p) => p.lo)), Math.max(...told.map((p) => p.hi))) : 'Somebody else read this one too late';
  return { x, y, title: RAG_TITLE, line, what: names.find((n) => !n.startsWith('the ')) ?? '' };
}

/** The rag within RAG_NEAR tiles of the player, and what it says; null when none is. */
export const ragNear = (g: Game): Rag | null => ragBy(g.world, g.p.x, g.p.y, RAG_NEAR);
/** The nearest rag within `r` tiles of (x, y). */
export function ragBy(w: GameWorld, x: number, y: number, within: number): Rag | null {
  let all = RAGS.get(w);
  if (!all || all.rev !== w.layoutRev) RAGS.set(w, (all = { rev: w.layoutRev, list: w.decor.filter((d) => d.kind === 'rag').map((d) => read(w, d.x, d.y)) }));
  let best: Rag | null = null;
  let bd = within;
  for (const r of all.list) {
    const d = Math.hypot(r.x + 0.5 - x, r.y + 0.5 - y);
    if (d < bd) (bd = d), (best = r);
  }
  return best;
}
