/** Trade caravans (game/caravans.ts): colours and the adventurers' chat lines (each said on a real caravan event). */

export const CARAVAN_COLOR = '#e8b86a';
export const CARAVAN_NAME = 'Trade Caravan';

/** The order the caravans' destination zones rotate through (wild zones; the far ones come round less often). */
export const CARAVAN_ROUTE = [1, 2, 1, 3, 2, 1, 4, 2, 3];

/** Drovers' coats (two walk beside the wagon). */
export const DROVERS = [
  { tunic: '#6a4a2a', hair: '#3a2a1a', skin: '#e0b48a' },
  { tunic: '#4a5a3a', hair: '#c8a060', skin: '#c99a70' },
];

export const CARAVAN_LINES = {
  /** An adventurer answering the muster ({zone}). */
  call: [
    'Caravan leaving for {zone}, need guards!',
    'Wagon\'s heading out to {zone}. Who\'s riding shotgun? I am.',
    'Guarding the caravan to {zone}, come along if you can swing a blade.',
    'Caravan to {zone} pays its guards. I\'m in.',
    'Ox is harnessed, {zone} bound. Escorts to the gate!',
  ],
  /** An escort when raiders fall on the wagon ({mobs}: the pack's name, plural). */
  ambush: ['{mobs} on the wagon! Protect the cargo!', 'Ambush! Keep them off the caravan!', 'Here they come, {mobs} from the brush!', 'Guards, to the wagon!'],
  /** An escort when the caravan rolls safely back ({zone}). */
  arrive: ['Caravan\'s home safe. Good work, all.', 'Made it back from {zone} with every crate.', 'Paid and fed. Best guard duty all week.', 'Not a crate lost. {zone} goods are in town.'],
  /** An escort (or bystander) when the wagon is plundered ({mobs}, {zone}). */
  plunder: ['We lost the caravan to {mobs}... grab what you can!', 'They tore the wagon apart in {zone}. Crates everywhere.', 'Caravan\'s gone. Should have brought more guards.', 'The {mobs} got the cargo. Next time we hold the line.'],
};

/** "Grey Wolf" -> "Grey Wolves", "Ash Golem" -> "Ash Golems" (for the chat). */
export function plural(name: string): string {
  if (/[^aeiou]y$/i.test(name)) return name.slice(0, -1) + 'ies';
  if (/(s|x|ch|sh)$/i.test(name)) return name + 'es';
  if (/[^f]f$/i.test(name)) return name.slice(0, -1) + 'ves';
  return name + 's';
}
