// The mechanics of the realm's small places (data/lands.ts; docs/design/first-lands.md §2, §2c; wild2.md §4): one handler
// a kind, under firstlands/ and wildplaces/. The rule of all
// of them: the first click on a place that takes something, or has two acts, takes nothing: it opens the place's card, and
// a button there sends the op `landAct`. Per player: `places.d[id]` (the realm day of the daily act) and `places.n[id]`
// (a number of the place's own), both optional and mended on load by places.ts `ensurePlaces`.
import { LAND_PLATE_NEAR } from '../data/firstlands';
import { LAND, type LandDef, type LandKind } from '../data/lands';
import { bowl, gauge, rows } from './firstlands/daily';
import { hut } from './firstlands/hut';
import { knock } from './firstlands/knock';
import { rub } from './firstlands/rub';
import { sack } from './firstlands/sack';
import { thorn } from './firstlands/thorn';
import { weir } from './firstlands/weir';
import { lamp } from './wildplaces/lamp';
import { reeds } from './wildplaces/reeds';
import { cairnRow } from './wildplaces/row';
import { sett } from './wildplaces/sett';
import type { Game } from './game';
import { PLACE_REACH } from './places';
import { dist } from '../core/util';
import type { PlaceSite } from './world';

/** One button of a place's card. `cost` and `gain` are always said ("10 Pine Logs", "Light Load, 15 minutes"). */
export interface LandActRow {
  act: string;
  label: string;
  /** What it takes: '' for nothing. */
  cost: string;
  gain: string;
  /** Why it cannot be done now, as a whole sentence; absent: it can. */
  why?: string;
}

export interface LandHandler {
  /** The plate's second line now, and whether there is nothing more to do today. */
  line(g: Game, def: LandDef): { text: string; spent: boolean };
  /** What can be done there now, in order. An `act` place has one row. */
  acts(g: Game, def: LandDef): LandActRow[];
  /**
   * Does an act whose row has no `why`: takes, gives, says so (a toast), and marks the day. Returns the quest `extra` it
   * counts as (undefined: a plain `use`), or false: it counts for nothing yet (the sack counts its own swings).
   */
  run(g: Game, def: LandDef, act: string, site: PlaceSite): string | undefined | false;
  /** Why an act the card may have shown a moment ago is no longer there, if there is a word for it (`act`: as it was sent). */
  gone?(g: Game, act: string): string | undefined;
}

// (read when asked, not when this file loads: the handlers and places.ts import one another, so whichever of them is
// loaded first would leave its own handler empty here)
export const LAND_HANDLERS: Readonly<Record<LandKind, LandHandler>> = {
  get gauge() { return gauge; },
  get weir() { return weir; },
  get sack() { return sack; },
  get bowl() { return bowl; },
  get knock() { return knock; },
  get rub() { return rub; },
  get rows() { return rows; },
  get hut() { return hut; },
  get thorn() { return thorn; },
  // the wild between the towns (docs/design/wild2.md)
  get reeds() { return reeds; },
  get wrecklamp() { return lamp; },
  get sett() { return sett; },
  get cairnrow() { return cairnRow; },
};

/** A place's card, as the page draws it (ui/waysidecard.ts). Null: no first land of that id. */
export interface LandCard {
  id: string;
  name: string;
  line: string;
  acts: LandActRow[];
}
export function landCard(g: Game, id: string): LandCard | null {
  const def = LAND[id];
  if (!def) return null;
  const h = LAND_HANDLERS[def.kind];
  return { id, name: def.name, line: h.line(g, def).text, acts: h.acts(g, def) };
}

/** The name and the line over a first land. */
export function landPlate(g: Game, id: string): { name: string; line: string; spent: boolean } | null {
  const def = LAND[id];
  if (!def) return null;
  const { text, spent } = LAND_HANDLERS[def.kind].line(g, def);
  return { name: def.name, line: text, spent };
}

/** The first land whose plate shows without a mouse on it: the nearest within LAND_PLATE_NEAR tiles, on every device. */
export function landNear(g: Game): PlaceSite | null {
  if (g.delve) return null;
  let best: PlaceSite | null = null;
  let bd: number = LAND_PLATE_NEAR;
  for (const p of g.world.places ?? []) {
    if (!LAND[p.id]) continue;
    const d = dist(g.p.x, g.p.y, p.x + 0.5, p.y + 0.5);
    if (d <= bd) ((bd = d), (best = p));
  }
  return best;
}

/** `usePlace` on a first land, the player standing by it: an `act` place does its one act, a `card` place nothing at all. */
export function useFirstLand(g: Game, site: PlaceSite): 'land' | 'card' | 'done' {
  const def = LAND[site.id];
  if (def.opens === 'card') return 'card';
  const [row] = LAND_HANDLERS[def.kind].acts(g, def);
  if (row.why) {
    g.toast(row.why, '#cccccc');
    return 'done';
  }
  landAct(g, site.id, row.act);
  return 'land';
}

/** Op `landAct`: a button of a place's card. True, or the reason in words: then nothing was taken. */
export function landAct(g: Game, id: string, act: string): true | string {
  const def = LAND[id];
  const site = def && !g.delve ? (g.world.places ?? []).find((p) => p.id === id) : undefined;
  if (!site || g.p.hp <= 0 || dist(g.p.x, g.p.y, site.x + 0.5, site.y + 0.5) > PLACE_REACH) return 'Go closer first.';
  const h = LAND_HANDLERS[def.kind];
  const row = h.acts(g, def).find((r) => r.act === act);
  if (!row) return h.gone?.(g, act) ?? 'There is nothing like that to do here.';
  if (row.why) return row.why;
  const extra = h.run(g, def, act, site);
  if (extra !== false) g.act('use', id, 1, extra);
  g.emit('places');
  return true;
}
