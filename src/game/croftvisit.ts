// S3.5b (docs/design/server-s3.md "Build plan S3.5b" §3): looking in on another player's croft. The plot of ground is one place and
// everyone sees their own croft on it; at its fence a player may look at another's instead: a copy of what stands there to be seen
// (`CroftFace`), never the thing itself. While they look, no croft op of theirs runs (`atOwnCroft`): they act on their own, or not at all.
import { charOf, mine, type Actor } from './actor';
import type { Game } from './game';
import { mountedTrophies, nearCroft, type HomesteadSave } from './homestead';

/** What a visitor sees of a croft, in the shape of one so what draws and lists a croft can take it: nothing kept in it is told. */
export interface CroftFace {
  /** Its owner's name. */
  owner: string;
  /** `store` and `ready` always empty, no `rack`, `last`, `sold` or `swapped`; the hive and the coop stand, their goods 0; `wall`: what hangs. */
  home: HomesteadSave;
}
/** What a page is told at the croft: whose there are to look at (players in the game, not themselves), and the one they look at. */
export interface CroftVisits {
  owners: string[];
  face: CroftFace | null;
}

/** Server: whom each player is looking at. Page: what the server said last. */
const LOOKING = new WeakMap<Actor, Actor>();
const TOLD = new WeakMap<Game, CroftVisits>();

/** The croft the acting player is looking at, if it is another's: they stand by the plot and its owner is in the game. */
export function lookingAt(g: Game): Actor | undefined {
  const who = LOOKING.get(g.actor);
  if (!who) return undefined;
  if (nearCroft(g) && who.mine.homestead && g.roster.includes(who)) return who;
  LOOKING.delete(g.actor);
  return undefined;
}

/** Where a croft op may run: at the plot, one's own croft before one. */
export const atOwnCroft = (g: Game): boolean => nearCroft(g) && !lookingAt(g);

/** Look at the croft of the player called `name` (null: back to one's own). False: no such croft to see now. */
export function lookAtCroft(g: Game, name: string | null): boolean {
  if (name === null) return LOOKING.delete(g.actor), true;
  const key = name.toLowerCase();
  const who = g.roster.find((a) => a !== g.actor && !!a.mine.homestead && charOf(g, a).name.toLowerCase() === key);
  if (!who || !nearCroft(g)) return false;
  LOOKING.set(g.actor, who);
  return true;
}

/** The face of the acting player's own croft (a copy). */
function ownFace(g: Game): CroftFace | null {
  const h = mine(g).homestead;
  if (!h) return null;
  const home: HomesteadSave = { at: h.at, lv: { ...h.lv }, store: {}, ready: {}, visits: h.visits, wall: mountedTrophies(g.s, mine(g)).map((t) => t.id) };
  if (h.garden) home.garden = h.garden.map((b) => (b ? { ...b } : null));
  if (h.stall) home.stall = { ...h.stall };
  if (h.up) home.up = [...h.up];
  if (h.decor) home.decor = [...h.decor];
  if (h.shelf) home.shelf = [...h.shelf];
  if (h.hive) home.hive = { at: h.hive.at, combs: 0 };
  if (h.coop) home.coop = { at: h.coop.at, eggs: 0 };
  return { owner: g.p.name, home };
}

/** Server: what the acting player's page is told (`mirrorFor`): null away from the plot. */
export function croftVisitsFor(g: Game): CroftVisits | null {
  const who = lookingAt(g); // (first: a step away ends it)
  if (!nearCroft(g)) return null;
  return {
    owners: g.roster.filter((a) => a !== g.actor && a.mine.homestead).map((a) => charOf(g, a).name),
    face: who ? g.withActor(who, () => ownFace(g)) : null,
  };
}

/** Page: the server's word (realmview.ts `mirror`). */
export function tellCroftVisits(g: Game, v: CroftVisits | null) {
  if (v) TOLD.set(g, v);
  else TOLD.delete(g);
}
/** Page: whose crofts there are to look at from here (solo and away from the plot: none). */
export const croftOwners = (g: Game): readonly string[] => TOLD.get(g)?.owners ?? [];
/** What stands on the plot for the player to see: another's croft while they look at one (`owner`), else their own. */
export function shownCroft(g: Game): { owner: string | null; home: HomesteadSave | undefined } {
  const face = TOLD.get(g)?.face;
  return face ? face : { owner: null, home: mine(g).homestead };
}
