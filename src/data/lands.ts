// The realm's small places with something to do (game/firstlands.ts runs them all): the first lands round Brindlehollow
// (firstlands.ts) and those of the wild between the towns (wildlands.ts). Not in PLACES: the solo generator walks that
// list, and the solo world has none of them.
import { FIRST_LANDS, type FirstKind } from './firstlands';
import { WILD_LANDS, type WildKind } from './wildlands';

export type LandKind = FirstKind | WildKind;

/** What every one of them says of itself. */
export interface LandDef {
  /** A content id (saves and quests hold it): never renamed. */
  id: string;
  kind: LandKind;
  name: string;
  /** The kind of country it stands in, as a zone (the Marchbook files it there). Default 1. */
  zone?: number;
  /** The plate's second line, and what it says once there is nothing more to do today. */
  hint: string;
  spent?: string;
  /** Once this quest is done (docs/design/quests5.md §5): the plate's second line in place of `hint`, and at a sign (the Rub) what it says when read. */
  after?: { quest: string; line: string; read?: string };
  /**
   * `card`: it takes goods or has two acts, so a click opens its small card, a button an act, cost and gain said; the
   * click itself takes nothing. `act`: one act, free: the click does it.
   */
  opens: 'card' | 'act';
}

export const LANDS: readonly LandDef[] = [...FIRST_LANDS, ...WILD_LANDS];
// (no prototype: ids come from players and saves, and 'constructor' is no land)
export const LAND: Readonly<Record<string, LandDef>> = Object.assign(Object.create(null), Object.fromEntries(LANDS.map((l) => [l.id, l])));
