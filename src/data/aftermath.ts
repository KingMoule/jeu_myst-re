/**
 * Aftermath orders (loops ML1): when a world boss falls, a monster camp is cleared or a caravan is plundered, the
 * town posts a crafted-goods order on the Contract Board for a few hours. Pure data (kinds are saved on the
 * contract as `from`: never rename them).
 */

export type AftermathKind = 'boss' | 'camp' | 'caravan';

export interface AftermathNeed {
  /** What the goods are for, completing "...to {why}" on the board and in chat. */
  why: string;
  /** Patron id (contracts.ts PATRONS) who posts it. */
  patron: string;
  /** Crafted goods by tier of the event's zone (index 0 = tier 1). Each must be a CONTRACT_GOODS entry. */
  goods: [string, string, string, string];
}

export interface AftermathDef {
  /** Chance the event posts an order at all (the board is also rate-limited, see AFTERMATH_GAP). */
  chance: number;
  needs: AftermathNeed[];
}

export const AFTERMATH: Record<AftermathKind, AftermathDef> = {
  boss: {
    chance: 1,
    needs: [
      { why: 'feed the wounded', patron: 'ressa', goods: ['food_minnow', 'food_trout', 'food_pike', 'food_glow'] },
      { why: 'steady the nerves of the watch', patron: 'wardens', goods: ['pot_heal_2', 'pot_heal_2', 'pot_heal_3', 'pot_heal_4'] },
    ],
  },
  camp: {
    chance: 0.3,
    needs: [
      { why: 'mend the palisade', patron: 'haldric', goods: ['plank_pine', 'plank_oak', 'plank_ash', 'plank_iron'] },
      { why: 'reforge the broken gate bands', patron: 'wardens', goods: ['bar_copper', 'bar_iron', 'bar_cobalt', 'bar_star'] },
    ],
  },
  caravan: {
    chance: 0.6,
    needs: [
      { why: 're-shoe the drays', patron: 'quartermaster', goods: ['bar_copper', 'bar_iron', 'bar_cobalt', 'bar_star'] },
      { why: 'rebuild the smashed wagons', patron: 'haldric', goods: ['plank_pine', 'plank_oak', 'plank_ash', 'plank_iron'] },
    ],
  },
};

/** World seconds an aftermath order stays on the board (a few hours). */
export const AFTERMATH_LIFE: [number, number] = [2 * 3600, 4 * 3600];
/** Pay premium over a plain request of the same goods. */
export const AFTERMATH_PREMIUM = 1.15;
/** Share of a plain request's quantity asked (smaller, urgent orders). */
export const AFTERMATH_QTY = 0.6;
/** World seconds between two aftermath postings, realm-wide (keeps the contracts faucet in check). */
export const AFTERMATH_GAP = 7200;
/** Most aftermath orders open at once. */
export const AFTERMATH_MAX = 2;
/** How much more often adventurers look at an aftermath order than at a plain request. */
export const AFTERMATH_LOOK = 4;
export const AFTERMATH_COLOR = '#e8a86a';

/** Board announcement when one is posted ({patron}, {goods}, {why}, {event}). */
export const AFTERMATH_POST = '{Patron} posts an urgent order on the Contract Board: {goods} to {why} after {event}.';
/** Event phrases ({name} = boss / camp / mob, {zone}). */
export const AFTERMATH_EVENT: Record<AftermathKind, string> = {
  boss: 'the fight with {name}',
  camp: 'the clearing of the {name} in {zone}',
  caravan: 'the caravan lost in {zone}',
};
/** An adventurer filling one (a real fill only). */
export const AFTERMATH_FILL = [
  '{name} brought {goods} to {patron} to {why}.',
  '{name} answered {patron}\'s urgent order: {goods} to {why}.',
];
