// The residents of the starting town (docs/design/town/people.md §2, §5, §6): who they are, the marks they keep, what the
// pot takes. Data only. Ids are content ids once released: add, never rename. The spots they stand on are the plan's
// (src/data/towns, `seats`, by body), their words src/data/townlines.ts, what they answer src/game/townanswers/.
import type { Station } from '../game/world';
import { WAYSIDERS, type WaysideId } from './waysiders';
import { whenKiln, whenMore } from './kilnopen';

/** The hub they live in (HubDef.id). A hub gets residents when its plan has `seats` for them and its own cast is written. */
export const TOWNSFOLK_HUB = 'brindlehollow';

/** A resident's seat: one question, one card, one bank of words. The gate wardens are two bodies in one seat. */
export type SeatId = 'trader' | 'vault_clerk' | 'apothecary' | 'smith' | 'gate_wardens' | 'courier' | 'innkeeper' | 'registrar';

/** What a resident carries: never a weapon. (The renderer draws them: ticket P11 widens `HeldKind` of render/weapons.ts.) */
export type TradeTool = 'scales' | 'keys' | 'pestle' | 'hammer' | 'lantern' | 'book' | 'satchel' | 'ladle';

/** One body on the map. */
export interface TownBody {
  /** Its key in `TownPlan.seats`. */
  key: string;
  /** On the plate over the head: always two words, so nobody takes them for an adventurer. */
  name: string;
  tool: TradeTool;
}

export interface TownsfolkDef {
  /** `tf_<seat>`. */
  id: string;
  /** The card's title. */
  name: string;
  /** The card's sub-title and the plate's second line. */
  trade: string;
  /** Where the card says they are: a street of the plan, or a gate. */
  place: string;
  /** Where their errand at Dusk takes them, when that is another end of the town (docs/design/town/people.md §4). */
  dusk?: string;
  /** Printed on every card. */
  question: string;
  bodies: readonly TownBody[];
  /** The station their answer is also shown in, and that the card's foot opens (a `Station.id`, not a hub service). */
  station: Station['id'];
  /** The board's patron they are, or work for (contracts.ts PATRONS id): the card shows the player's standing. */
  patron?: string;
}

export const TOWNSFOLK: Readonly<Record<SeatId, TownsfolkDef>> = {
  trader: {
    id: 'tf_trader', name: 'Sabeth Crane', trade: 'trader', place: 'Cartmarket', question: 'What should I sell?',
    bodies: [{ key: 'trader', name: 'Sabeth Crane', tool: 'scales' }], station: 'market',
  },
  vault_clerk: {
    id: 'tf_vault_clerk', name: 'Linus Thrupp', trade: 'vault clerk', place: 'Nosebag Lane', question: 'What do I already have that somebody wants?',
    bodies: [{ key: 'vault_clerk', name: 'Linus Thrupp', tool: 'keys' }], station: 'vault',
  },
  apothecary: {
    id: 'tf_apothecary', name: 'Dorcas Venn', trade: 'apothecary', place: 'Slack Lane', question: 'Am I ready to leave?',
    bodies: [{ key: 'apothecary', name: 'Dorcas Venn', tool: 'pestle' }], station: 'alembic',
  },
  smith: {
    id: 'tf_smith', name: 'Hilde Toll', trade: 'smith', place: 'Bell Yard', question: 'What should I wear next?',
    bodies: [{ key: 'smith', name: 'Hilde Toll', tool: 'hammer' }], station: 'forge', patron: 'bellfounders',
  },
  gate_wardens: {
    id: 'tf_gate_wardens', name: 'Wilf and Tib', trade: 'gate wardens', place: 'Bridge Gate', dusk: 'Levels Gate', question: 'What is out there?',
    bodies: [{ key: 'gate_warden_1', name: 'Wilf Harrow', tool: 'lantern' }, { key: 'gate_warden_2', name: 'Tib Lanner', tool: 'book' }], station: 'contracts', patron: 'wardens',
  },
  courier: {
    id: 'tf_courier', name: 'Kit Arley', trade: 'courier', place: 'Cartmarket', question: 'Where do I find it?',
    bodies: [{ key: 'courier', name: 'Kit Arley', tool: 'satchel' }], station: 'contracts',
  },
  innkeeper: {
    id: 'tf_innkeeper', name: 'Mother Ressa', trade: 'innkeeper', place: 'Wagon Row', question: "What's in the pot?",
    bodies: [{ key: 'innkeeper', name: 'Mother Ressa', tool: 'ladle' }], station: 'hearth', patron: 'ressa',
  },
  // (slice B2; new seats go last: the order of TOWN_BODIES gives the places round a gathering)
  registrar: {
    id: 'tf_registrar', name: 'Archivist Pell', trade: 'archivist', place: 'Highside', question: 'Am I close?',
    bodies: [{ key: 'registrar', name: 'Archivist Pell', tool: 'book' }], station: 'guildhall', patron: 'pell',
  },
};
export const SEATS = Object.keys(TOWNSFOLK) as SeatId[];

/** Whom a quest may name: a giver, a stand-in, somebody to talk to: a resident by their seat, or a wayside person. */
export type PersonId = SeatId | WaysideId;
/** What the two have in common. (A wayside person has no station: one stands by them, or nowhere.) */
export type PersonDef = Pick<TownsfolkDef, 'name' | 'trade' | 'place' | 'dusk' | 'question'> & { bodies: readonly { key: string; name: string }[]; station?: Station['id'] };
export const PERSON: Readonly<Record<PersonId, PersonDef>> = { ...TOWNSFOLK, ...WAYSIDERS };

/** Every body, with its seat, in a fixed order (the hash of who is late and the places round a gathering follow it). */
export const TOWN_BODIES: readonly { seat: SeatId; body: TownBody }[] = SEATS.flatMap((seat) => TOWNSFOLK[seat].bodies.map((body) => ({ seat, body })));

/** The trade of one body of a seat: "gate warden", though the wardens' card says "gate wardens". */
export const tradeOf = (seat: SeatId): string => (TOWNSFOLK[seat].bodies.length > 1 ? TOWNSFOLK[seat].trade.replace(/s$/, '') : TOWNSFOLK[seat].trade);

/** A thing of the town everybody mends together (people.md §5). */
export type MarkId = 'gate' | 'awnings' | 'lamps';

export interface MarkDef {
  /** The keeper's row, before the count: "The gate's hinges: 14 of 48 bars". */
  label: string;
  /** What is counted there. */
  unit: string;
  /** What it takes (a material id), how many make it whole, how many it starts with. `whole` divides by 3. */
  mat: string;
  whole: number;
  start: number;
  /** Who keeps it, and the patron whose standing a gift earns. */
  seat: SeatId;
  patron: string;
}

export const MARKS: Readonly<Record<MarkId, MarkDef>> = {
  gate: { label: "The gate's hinges", unit: 'bars', mat: 'bar_iron', whole: 48, start: 0, seat: 'smith', patron: 'bellfounders' },
  awnings: { label: "The stalls' awnings", unit: 'hides', mat: 'hide', whole: 120, start: 40, seat: 'trader', patron: 'quartermaster' },
  lamps: { label: 'The street lamps', unit: 'tapers', mat: 'gift_taper', whole: 60, start: 20, seat: 'gate_wardens', patron: 'wardens' },
};
export const MARK_IDS = Object.keys(MARKS) as MarkId[];

/** What the common pot takes, at base value: raw fish, crops, plain meals (nothing that carries a tonic). */
export const POT_TAKES: readonly string[] = [
  'fish_minnow', 'fish_trout', 'fish_pike', 'fish_glow',
  'crop_hearthroot', 'crop_moonbarley', 'crop_cinderpepper', 'crop_frostgourd', 'crop_undercap', 'crop_gloomroot',
  'food_minnow', 'food_trout', 'food_pike', 'food_glow',
  ...whenKiln(['fish_perch', 'fish_bream', 'food_perch', 'food_bream']),
  ...whenMore(['fish_eel', 'fish_barbel', 'food_eelcrock', 'food_barbel', 'food_breamcrock']),
];
/** The bowl's gift (data/items.ts BOONS). */
export const POT_BOON = 'boon_commonpot';

/** Dorcas's shelves, by tier (index 0: tier 1), and so the goods whose fair price the realm remembers. */
export const BELT_DRAUGHTS: readonly string[] = ['pot_heal_1', 'pot_heal_2', 'pot_heal_3', 'pot_heal_4'];
export const BELT_MEALS: readonly string[] = ['food_minnow', 'food_trout', 'food_pike', 'food_glow'];
export const FAIR_MATS: readonly string[] = [...BELT_DRAUGHTS, ...BELT_MEALS];
