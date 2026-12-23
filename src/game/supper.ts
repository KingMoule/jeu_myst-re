// The supper at dusk (docs/design/town/people.md §8, ticket B2-5): who gave to the pot since the last one, how full the
// evening is, and when Ressa reads which names. The rules; nothing here makes or takes goods but a player's own bowl of the
// day. DOM-free, no dice.
//
// Who calls: `noteGiver` the one way in for gifts (townnews.ts `giveToTown`, ticket B2-2); `holdSupper` as a Dusk begins and
// `serveSupper` SUPPER_READ seconds later (realm/townview.ts, ticket B2-3); `supperWords` the page's bubbles (ticket B2-11).
import { BOONS } from '../data/items';
import type { Facts } from '../data/townlines';
import { POT_BOON } from '../data/townsfolk';
import type { Game, Ref } from './game';
import { insideTown, townOf } from './realm/town';
import { realmDay } from './ruins';
import { SUPPER_KEPT, SUPPER_LONG, SUPPER_NAMES, SUPPER_R, SUPPER_READ, SUPPER_SIT, bowlsIn, residentsTown, supperLook, type SupperSave, type SupperWire, type TownSave } from './townkit';
import { newTown, potEat } from './townwork';

/**
 * The bodies' side of it, for realm/folk.ts (ticket B2-12 adds it to `FolkLink`): these adventurers, all in town, leave what
 * they do for the Hearth and sit there till `until` (game time), at the tables of that evening (`look`; supperyard.ts). One in a
 * fight, on the road out or at a counter comes when done.
 */
export interface SupperFolk {
  sup(ids: readonly string[], until: number, look?: SupperWire['look']): void;
}

/** Seconds from a Dusk's beginning that the guests sit. */
const SUPPER_SITS = 300;

/** The record comes from disk: made if it is not there, put right if it is damaged, left as it was if sound. */
function supperOf(town: TownSave): SupperSave {
  if (typeof town.supper !== 'object' || town.supper === null) town.supper = { dusk: -1, givers: [] };
  const s = town.supper;
  if (!Number.isInteger(s.dusk)) s.dusk = -1;
  const sound = (x: unknown) => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string';
  if (!Array.isArray(s.givers)) s.givers = [];
  else if (!s.givers.every(sound)) s.givers = s.givers.filter(sound);
  return s;
}

/** Somebody put something in the pot (a mark is no supper): last in `town.supper.givers`, each once, the first gone past SUPPER_KEPT. */
export function noteGiver(town: TownSave, ref: Ref, name: string): void {
  if (typeof ref !== 'string' || !ref || typeof name !== 'string') return;
  const s = supperOf(town);
  if (s.givers.some(([r]) => r === ref)) return;
  s.givers.push([ref, name]);
  if (s.givers.length > SUPPER_KEPT) s.givers.splice(0, s.givers.length - SUPPER_KEPT);
}

/**
 * A Dusk begins (number `dusk`, at game time `at`): null when its supper was held already (`town.supper.dusk >= dusk`).
 * `look = supperLook(bowlsIn(pot.pts))`. The guests: the givers, players in the game first, then adventurers online and inside
 * the town's outline, in the order they gave, SUPPER_SIT[look] at most; the adventurers among them are sent
 * (`(g.sim.folk as Partial<SupperFolk> | null)?.sup?.(ids, at + 300, look)`). `names`: the guests', SUPPER_NAMES at most. A giver who
 * is not there is not read and not blamed. `givers` stays until `serveSupper`; `dusk` is written here.
 * Nobody ever gave (no `town.supper`): the evening is held all the same, with no name.
 */
export function holdSupper(g: Game, dusk: number, at: number): SupperWire | null {
  if (!Number.isFinite(dusk)) return null;
  const town = (g.s.town ??= newTown());
  const s = supperOf(town);
  if (s.dusk >= dusk) return null;
  s.dusk = dusk;
  const pts = town.pot?.pts;
  const look = supperLook(Number.isFinite(pts) ? bowlsIn(pts) : 0);
  const drawn = residentsTown(g);
  const shape = drawn && townOf(drawn.plan.hub);
  const players: [string, string][] = [];
  const folk: [string, string][] = [];
  for (const giver of s.givers) {
    if (g.byRef.has(giver[0])) players.push(giver);
    else {
      const a = g.sim.byId(giver[0]);
      // (one out with a player is not read out: they do not come)
      if (a?.online && !g.sim.band?.has(a) && shape && insideTown(shape, a.x - drawn.x, a.y - drawn.y)) folk.push(giver);
    }
  }
  const guests = [...players, ...folk].slice(0, SUPPER_SIT[look]);
  const ids = guests.filter(([ref]) => !g.byRef.has(ref)).map(([ref]) => ref);
  if (ids.length) (g.sim.folk as Partial<SupperFolk> | null)?.sup?.(ids, at + SUPPER_SITS, look);
  return { at, look, names: guests.slice(0, SUPPER_NAMES).map(([, name]) => name) };
}

/**
 * The names are read: each player who is a giver, in the game, within SUPPER_R of the Hearth's door (`door`, world tiles) and
 * has not had today's bowl gets it, by the pot's own rule (townwork.ts `potEat`; an empty pot: nothing), and POT_BOON lasts
 * SUPPER_LONG times as long; toast `You put in, and you came. Your bowl lasts forty minutes.` Then `givers` is emptied. Who has
 * eaten already today gets no second bowl. (Dusk comes every 36 minutes: the realm day is what holds it.)
 */
export function serveSupper(g: Game, door: { x: number; y: number }): void {
  const town = g.s.town;
  if (!town?.supper) return;
  const s = supperOf(town);
  for (const [ref] of s.givers) {
    const a = g.byRef.get(ref);
    if (a) g.withActor(a, () => eatAtSupper(g, town, door));
  }
  s.givers = [];
}

/** The acting player's bowl of the day at the supper, if they are at the Hearth's door and have not had it. */
function eatAtSupper(g: Game, town: TownSave, door: { x: number; y: number }): void {
  if (g.delve || !(Math.hypot(g.p.x - door.x, g.p.y - door.y) <= SUPPER_R)) return;
  const mine = g.p.town ?? {};
  if (potEat(town, mine, realmDay(g.now)) !== 'ok') return;
  g.p.town = mine;
  const b = BOONS[POT_BOON];
  g.p.tonics = [...(g.p.tonics ?? []).filter((t) => t.id !== POT_BOON), { id: POT_BOON, until: g.now + SUPPER_LONG * b.buff.dur }];
  g.recalc();
  g.toast('You put in, and you came. Your bowl lasts forty minutes.', b.color);
  g.emit('equip');
}

/**
 * What Ressa says in the slot of `len` seconds that begins at game time `t`, or null: the first slot that begins SUPPER_READ
 * seconds or more after `s.at` and the two after it read the names, two a slot (`table` { who, who2 }; one left over: `one`
 * { who }); the slot after the last name says the evening: `full`, `half` or `small` by `look`. The same on every page.
 */
export function supperWords(s: SupperWire | undefined, t: number, len: number): Facts | null {
  if (!s || !Array.isArray(s.names) || !(len > 0)) return null;
  // (which of the reading's slots this is: 0 is the first that begins SUPPER_READ seconds or more after `at`)
  const i = Math.floor((t - s.at - SUPPER_READ) / len);
  if (!(i >= 0)) return null;
  const n = Math.min(s.names.length, SUPPER_NAMES);
  const tables = Math.ceil(n / 2);
  if (i < tables) return 2 * i + 1 < n ? { table: { who: s.names[2 * i], who2: s.names[2 * i + 1] } } : { one: { who: s.names[2 * i] } };
  if (i > tables) return null;
  return s.look === 2 ? { full: {} } : s.look === 1 ? { half: {} } : { small: {} };
}
