// The Lost-and-Found Thorn (docs/design/first-lands.md §2): six pegs, a real good on each, the same six for everybody.
// Hang one good worth as much or more (base value), take one. `g.s.places.pegs` is what hangs there, once somebody has
// swapped; `places.d.fl_thorn` a player's last day; `g.s.places.passers` who of the adventurers swapped today.
import { RNG } from '../../core/rng';
import { THORN } from '../../data/firstlands';
import { MAT } from '../../data/items';
import { THORN_FROM, THORN_LINES } from '../../data/places';
import { dayPhase, timeOfDay } from '../../render/daylight';
import { charOf } from '../actor';
import type { Game } from '../game';
import type { LandActRow, LandHandler } from '../firstlands';
import { ensurePlaces, placeSay, placeSite } from '../places';
import { actCounts, msUntilPart } from '../quests';
import { RUIN_DAY, realmDay } from '../ruins';
import type { AgentState } from '../state';
import { carried, doneToday, give, goods, markFound, markToday, take } from './common';

const ID = 'fl_thorn';
const SWAP = 'swap:';
/** The quest's step that lights a taper here (its `take` is what burns it, as at the hut's window). */
const QUEST = 'q_other_glove';
const TAPER_STEP = 4;
const TAPER = 'gift_taper';

export interface Peg {
  id: string;
  /** Who hung it: '' when nobody remembers. */
  by: string;
}

/** May it hang there? A plain good of the first two tiers: never a gift, a curio or a keepsake. */
export function thornTakes(id: string): boolean {
  const m = Object.hasOwn(MAT, id) ? MAT[id] : undefined;
  if (!m || !(THORN.tiers as readonly number[]).includes(m.tier) || m.baseValue < THORN.value[0] || m.baseValue > THORN.value[1]) return false;
  return !/^(gift|cur|ks)_/.test(id);
}

const starters = (): Peg[] => THORN.pegs.map((id) => ({ id, by: '' }));
/** The pegs as the turns of the day left them, by the saved list they come from (the list a swap replaces, never edits). */
const FALLEN = new WeakMap<Peg[], { days: number; pegs: Peg[] }>();
/**
 * What hangs there now: always six, in the order of the pegs. Not to be written to. At each turn of the realm's day the
 * THORN.claimed dearest are gone, back to what hung there at first: a swap only ever makes a peg dearer, and six dear ones
 * would shut the tree. Worked out from the day of the last swap, so nothing need run at midnight and the page agrees.
 */
export function thornPegs(g: Game): Peg[] {
  const { pegs, pegDay } = g.s.places ?? {};
  if (!pegs) return starters();
  const days = pegDay === undefined ? 0 : Math.min(realmDay(g.now) - pegDay, THORN.pegs.length);
  if (days <= 0) return pegs;
  let was = FALLEN.get(pegs);
  if (was?.days !== days) FALLEN.set(pegs, (was = { days, pegs: claim(pegs, days * THORN.claimed) }));
  return was.pegs;
}
/** The `n` dearest go back to their first good, whichever stand above it. */
function claim(pegs: readonly Peg[], n: number): Peg[] {
  const out = [...pegs];
  const first = starters();
  for (; n > 0; n--) {
    let top = -1;
    for (let i = 0; i < out.length; i++)
      if (MAT[out[i].id].baseValue > MAT[first[i].id].baseValue && (top < 0 || MAT[out[i].id].baseValue > MAT[out[top].id].baseValue)) top = i;
    if (top < 0) break;
    out[top] = first[top];
  }
  return out;
}
/** A save's pegs, mended one by one (places.ts `ensurePlaces`); undefined: nothing of them can be read. */
export function mendPegs(v: unknown): Peg[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return starters().map((was, i) => {
    const p = v[i] as Partial<Peg> | null | undefined;
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !thornTakes(p.id)) return was;
    return { id: p.id, by: typeof p.by === 'string' && p.by.length <= 40 ? p.by : '' };
  });
}

/** The peg a good is taken from: one somebody is remembered for, if there is any. */
function pegOf(pegs: readonly Peg[], id: string): number {
  const named = pegs.findIndex((p) => p.id === id && p.by);
  return named >= 0 ? named : pegs.findIndex((p) => p.id === id);
}
/** The good on a peg changes. The only writer: what goes up is never worth less than what comes down. */
function hang(g: Game, i: number, id: string, by: string): void {
  const pegs = [...thornPegs(g)];
  pegs[i] = { id, by };
  const s = ensurePlaces(g.s);
  [s.pegs, s.pegDay] = [pegs, realmDay(g.now)];
}

/** What the player would hang for it: the least they carry that is worth as much, and their food only when nothing else is. */
export function thornOffer(g: Game, want: string): string | null {
  const least = MAT[want].baseValue;
  let best: string | null = null;
  for (const e of g.p.inv) {
    if (e?.kind !== 'mat' || e.id === want || !thornTakes(e.id) || MAT[e.id].baseValue < least) continue;
    const d = best === null ? -1 : (MAT[e.id].heal ? 1 : 0) - (MAT[best].heal ? 1 : 0) || MAT[e.id].baseValue - MAT[best].baseValue;
    if (d < 0 || (d === 0 && e.id < best!)) best = e.id;
  }
  return best;
}

/** (what a quest asks for is never held back by the day) */
const spent = (g: Game): boolean => doneToday(g, ID) && !actCounts(g, 'use', ID, 'swap');

export const thorn: LandHandler = {
  line: (g, def) => (spent(g) ? { text: def.spent ?? def.hint, spent: true } : { text: def.hint, spent: false }),
  acts(g) {
    const pegs = thornPegs(g);
    const done = spent(g);
    const rows: LandActRow[] = [];
    for (const id of new Set(pegs.map((p) => p.id))) {
      const { by } = pegs[pegOf(pegs, id)];
      const offer = thornOffer(g, id);
      const row: LandActRow = { act: SWAP + id, label: `Take ${MAT[id].name}`, cost: offer ? goods(offer, 1) : 'something worth as much', gain: by ? `${MAT[id].name}, hung by ${by}` : MAT[id].name };
      if (done) row.why = 'You have had your swap today. The thorn keeps till tomorrow.';
      else if (!offer) row.why = 'Nothing you carry is worth as much and may hang here. It takes plain, early goods: logs, hides, ore.';
      rows.push(row);
    }
    // (set aside, the quest keeps its step but burns nothing and counts nothing)
    const run = g.p.quests?.a[QUEST];
    if (run?.s === TAPER_STEP && !run.x) {
      const light: LandActRow = { act: 'taper', label: 'Light a taper', cost: goods(TAPER, 1), gain: 'A little longer to look' };
      if (timeOfDay(dayPhase(g.wallClock())).part !== 'Dusk') light.why = `Six pegs, and all of them what they seem. Dusk is in ${Math.max(1, Math.ceil(msUntilPart(g.wallClock(), ['Dusk']) / 60_000))} min.`;
      else if (carried(g, TAPER) < 1) light.why = 'The light is going, and you carry no Tallow Taper.';
      rows.unshift(light);
    }
    return rows;
  },
  gone: (_g, act) => (act.startsWith(SWAP) && thornTakes(act.slice(SWAP.length)) ? 'Somebody took that one first. You still have your own.' : undefined),
  run(g, _def, act, site) {
    const first = markFound(g, ID);
    if (act === 'taper') g.toast('The taper catches. Behind the six pegs hangs a glove. It is a left.', '#e8d8a8');
    else {
      const id = act.slice(SWAP.length);
      const offer = thornOffer(g, id)!;
      hang(g, pegOf(thornPegs(g), id), offer, g.p.name);
      markToday(g, ID);
      take(g, offer, 1);
      give(g, id, 1);
      g.toast(`You hang ${goods(offer, 1)} and take ${goods(id, 1)}.`, '#e8d8a8');
      if (first) g.system('The Lost-and-Found Thorn: six pegs, and what people left on them. Hang something worth as much, take something. Nobody watches. Everybody counts.', '#e8d8a8');
    }
    g.addFx('heal', site.x + 0.5, site.y + 0.5);
    g.emit('sfx', 'pickup');
    return act === 'taper' ? 'taper' : 'swap';
  },
};

// ------------------------------------------------------------------ passers-by

/** A second within reach of it: how often one stops. And how long the thorn is then left alone, seconds. */
const STOPS = 1 / 15;
const REST = [600, 2400] as const;
/** One passer in so many says what they did, if they have the word (places.ts CHAT_GAP). */
const TELLS = 0.5;
interface Passing {
  r: RNG;
  next: number;
}
const PASSING = new WeakMap<Game, Passing>();

/** What they would swap: the most gained by their own prices, or a good they are after. Null: nothing here for them. */
export function passerSwap(g: Game, a: AgentState): { take: string; hang: string } | null {
  const pegs = thornPegs(g);
  const worth = (id: string) => a.beliefs[id] ?? MAT[id].baseValue;
  const after = a.goal?.kind === 'mat' ? a.goal.mat : undefined;
  let best: { take: string; hang: string } | null = null;
  let most = -Infinity;
  for (const own in a.bag) {
    if (!(a.bag[own] >= 1) || own === after || !thornTakes(own) || MAT[own].baseValue > THORN.folkMost) continue;
    // (no third of a kind: six pegs that are all alike are no choice to anybody)
    if (pegs.filter((p) => p.id === own).length >= THORN.alike) continue;
    for (const { id } of pegs) {
      if (id === own || MAT[own].baseValue < MAT[id].baseValue) continue;
      const gain = worth(id) - worth(own) + (id === after ? 1000 : 0);
      if (gain >= 0 && gain > most) ((most = gain), (best = { take: id, hang: own }));
    }
  }
  return best;
}

/**
 * From a live body's turn of the second (realm/folk.ts `second`): an adventurer near a player who passes the thorn stops at
 * it now and then, once a realm day each, THORN.folkADay in all. True: they swapped.
 */
export function thornPass(g: Game, a: AgentState): boolean {
  let rt = PASSING.get(g);
  if (!rt) PASSING.set(g, (rt = { r: new RNG((Math.floor(g.now) ^ 0x7404e5) >>> 0), next: g.now }));
  if (g.now < rt.next || a.hp <= 0) return false;
  const site = placeSite(g, ID);
  if (!site || Math.abs(a.x - site.x - 0.5) > THORN.near || Math.abs(a.y - site.y - 0.5) > THORN.near || !rt.r.chance(STOPS)) return false;
  const day = realmDay(g.now);
  const was = g.s.places?.passers;
  const who = was?.d === day ? was.who : [];
  if (who.length >= THORN.folkADay) return ((rt.next = (day + 1) * RUIN_DAY), false);
  if (who.includes(a.id)) return false;
  // (pegs from before the day was kept with them: counted from now, or a tree that had shut would stay so)
  const p = g.s.places;
  if (p?.pegs && p.pegDay === undefined) p.pegDay = day;
  const swap = passerSwap(g, a);
  if (!swap) return false;
  const from = pegOf(thornPegs(g), swap.take);
  const { by } = thornPegs(g)[from];
  hang(g, from, swap.hang, a.name);
  if ((a.bag[swap.hang] -= 1) <= 0) delete a.bag[swap.hang];
  g.ledgerGoods('out', 'firstlands', swap.hang, 1);
  g.giveMat(a.id, swap.take, 1);
  g.ledgerGoods('in', 'firstlands', swap.take, 1);
  ensurePlaces(g.s).passers = { d: day, who: [...who, a.id] };
  rt.next = g.now + rt.r.range(...REST);
  // (what a player hung is always spoken of, with their name; another adventurer's now and then)
  const player = g.roster.some((p) => charOf(g, p).name === by);
  if (player || rt.r.chance(TELLS)) placeSay(g, a, rt.r.pick(by && by !== a.name ? THORN_FROM : THORN_LINES).replaceAll('{by}', () => by).replace('{hung}', MAT[swap.hang].name).replace('{took}', MAT[swap.take].name));
  return true;
}
