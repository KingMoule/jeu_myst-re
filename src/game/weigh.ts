// "Am I close?" (docs/design/town/people.md §8, ticket B2-6): for a riddle they run, a player names a place, an hour and a
// thing; Pell says how many are right, never which. The answer sent is a count (`PlayerTown.weigh.said`), never a fact.
// DOM-free. The first of the realm day is free, then WEIGH_COST WEIGH_MAT each (ledger `matOut.weigh`, at base value).
import { MAT, MATERIALS } from '../data/items';
import { PLACES } from '../data/places';
import type { QuestDef } from '../data/quests';
import type { DayPart } from '../render/daylight';
import type { Game } from './game';
import { removeMat } from './inventory';
import { placeFound } from './places';
import { activeRuns } from './quests';
import { realmDay } from './ruins';
import { WEIGH_COST, WEIGH_MAT } from './townkit';

/** What is weighed: display names as the game shows them ('' : not named). */
export interface Guess {
  place: string;
  part: string;
  item: string;
}

/** Places a riddle can name that are no one spot on the map (nothing to find, no station): always on the list, so they tell nothing. */
export const PLACES_AT_LARGE: readonly string[] = ['Old-realm ruins', 'Hollow Stair'];

/** The three that are weighed, and the hours a list offers, in their order. */
const KINDS = ['place', 'part', 'item'] as const;
const PARTS: readonly DayPart[] = ['Dawn', 'Day', 'Dusk', 'Night'];

/**
 * How many of the three are facts of the riddle (a place named is right when any `place` fact has that name; so for `part`
 * and `item`), and whether that is all there is to find: every kind among the three that the riddle has a fact of is right.
 * `who`, `season` and `moon` facts are not weighed. (A riddle with a place and an hour only: 2 is all.)
 */
export function weighed(def: QuestDef, guess: Guess): { right: number; all: boolean } {
  let right = 0;
  let all = true;
  for (const kind of KINDS) {
    const facts = def.facts?.filter((f) => f.kind === kind);
    if (!facts?.length) continue;
    if (facts.some((f) => f.v === guess[kind])) right++;
    else all = false;
  }
  return { right, all };
}

/** The running riddles that can be weighed: kind 'riddle', in `activeRuns`, not ready to claim, with a place, part or item fact. */
export function weighable(g: Game): QuestDef[] {
  const out: QuestDef[] = [];
  for (const [def, run] of activeRuns(g))
    if (def.kind === 'riddle' && run.s < def.steps.length && def.facts?.some((f) => (KINDS as readonly string[]).includes(f.kind))) out.push(def);
  return out;
}

/** The choices of the three lists, by name: the named places the player has found (`placeFound`), the hub stations and PLACES_AT_LARGE; the four day parts; the materials they carry, hold in the Vault or have a price for. Never the riddle's own facts as such: a place not found yet is not in it. */
export function weighLists(g: Game): { places: string[]; parts: string[]; items: string[] } {
  const places = new Set<string>();
  for (const p of PLACES) if (placeFound(g, p.id)) places.add(p.name);
  // (an outpost's buildings are no hub's)
  for (const s of g.world.stations) if (!s.site && s.name) places.add(s.name);
  for (const name of PLACES_AT_LARGE) places.add(name);
  const held = new Set<string>();
  for (const e of g.p.inv) if (e?.kind === 'mat') held.add(e.id);
  for (const e of g.p.stash) if (e?.kind === 'mat') held.add(e.id);
  const items = new Set<string>();
  for (const m of MATERIALS) if (held.has(m.id) || g.s.market.history[m.id]?.length) items.add(m.name);
  return { places: [...places], parts: [...PARTS], items: [...items] };
}

/**
 * Op `weigh` [quest, place, part, item]: 'none' when it is not weighable; 'bad' when all three are ''; 'missing' when today's
 * free one is spent and the bags lack the essence. Else 'ok': the essence goes (or `day = realmDay(now)`), and
 * `p.town.weigh.said = [quest, right, all ? 1 : 0]`. Pell is asked by his person or his desk (`near`, ops.ts).
 */
export function weigh(g: Game, quest: string, guess: Guess): string {
  const def = weighable(g).find((d) => d.id === quest);
  if (!def) return 'none';
  const word = (v: unknown) => (typeof v === 'string' ? v : '');
  const named: Guess = { place: word(guess?.place), part: word(guess?.part), item: word(guess?.item) };
  if (!named.place && !named.part && !named.item) return 'bad';
  const day = realmDay(g.now);
  const { right, all } = weighed(def, named);
  // the price is the same whatever was named, and asked before anything is told
  if (g.p.town?.weigh?.day === day) {
    if (!removeMat(g.p.inv, WEIGH_MAT, WEIGH_COST)) return 'missing';
    const out = (g.s.ledger.matOut ??= {});
    out.weigh = (out.weigh ?? 0) + WEIGH_COST * MAT[WEIGH_MAT].baseValue;
    g.emit('inv');
    g.checkGoals();
  }
  (g.p.town ??= {}).weigh = { day, said: [def.id, right, all ? 1 : 0] };
  return 'ok';
}
