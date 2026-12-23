import type { BeastLand, BeastPage } from '../src/game/beastlore';

/**
 * Pages of the hunter's notes as `beastPage` gives them, one for each rank, with release B's things on them (monster-lore.md §2.3): what
 * the view is built and tested from (ticket A4) before the module is written. Shapes only: the numbers are samples.
 */
export const PAGES: Record<string, BeastPage> = {
  // Acquainted: what fell is named, the rest is dark; no hint, no word on how often
  siltcoil: {
    kind: 'siltcoil', name: 'Siltcoil', color: '#6a5f34', zone: 2, levels: 'Level 15-27', rank: 1, marks: 4, next: 15, pct: 3 / 14,
    nextTells: 'where it lives, and how often it leaves each thing',
    habits: 'Lies in the shallows with only its eyes out. It eats once a week, and whole.', trick: 'Its whirl drags you to its jaws: walk out of the silt',
    boxes: [
      { what: 'good', dark: false, icon: '🐍', id: 'coil_skin', name: 'Siltcoil Skin', color: '#e0cf62', from: 'Your 2nd siltcoil' },
      { what: 'good', dark: true, icon: '✨' },
      { what: 'good', dark: true, icon: '🐟' },
      { what: 'gear', dark: true, icon: '⚔', slot: 'weapon' },
      { what: 'gear', dark: true, icon: '🧤', slot: 'hands' },
      { what: 'unique', dark: true, icon: '🦺', slot: 'chest' },
    ],
    dark: 5,
  },
  // Practised: where, how often, the coin; one thing told
  lurker: {
    kind: 'lurker', name: 'Bog Lurker', color: '#3f5a4a', zone: 2, levels: 'Level 18 and up', rank: 2, marks: 22, next: 60, pct: 7 / 45,
    nextTells: 'its goods by name, the odds, and the gear it favours',
    habits: 'Waits where the ground is softest.', trick: 'Lies in wait and strikes first: scout ahead',
    where: 'Mirefen', at: { district: 'The Levels', x: 408, y: 1141 }, coin: 'about 11 g',
    boxes: [
      { what: 'good', dark: false, icon: '✨', id: 'essence', name: 'Essence', color: '#9fe0a0', from: 'Your 1st bog lurker', often: 'now and then' },
      { what: 'good', dark: false, icon: '✦', id: 'mote_bright', name: 'Bright Mote', color: '#ffe08a', from: 'Wren Tallow had one', told: true, often: 'rarely' },
      { what: 'gear', dark: false, icon: '💍', slot: 'ring', id: 'ring', name: 'Ring', from: 'Your 9th bog lurker' },
      { what: 'gear', dark: true, icon: '📿', slot: 'amulet' },
      { what: 'unique', dark: true, icon: '📿', slot: 'amulet' },
    ],
    dark: 2,
  },
  // Seasoned: named, with the odds; the rare and the unique stay dark, with a hint
  bandit: {
    kind: 'bandit', name: 'Hedge Bandit', color: '#5a4a3a', zone: 1, levels: 'Level 11 and up', rank: 3, marks: 75, next: 200, pct: 15 / 140,
    nextTells: 'everything that is left',
    habits: 'Never far from a road, never on it.', trick: 'Guards its front: strike from behind or after it swings',
    where: 'The Greenwood; Briar Hideout', coin: 'about 7 g',
    boxes: [
      { what: 'good', dark: false, icon: '🪨', id: 'ore_copper', name: 'Copper Ore', color: '#d98a4a', from: 'Your 6th hedge bandit', often: 'about 1 in 6', qty: '1-2' },
      { what: 'good', dark: false, icon: '🟫', id: 'leather_barktan', name: 'Barktan Leather', color: '#a87a4a', often: 'about 1 in 14' },
      { what: 'good', dark: true, icon: '🪤', often: 'rarely', hint: 'It had been setting these for something other than rabbits.' },
      { what: 'gear', dark: false, icon: '🗡', slot: 'weapon', id: 'sword', name: 'Sword' },
      { what: 'gear', dark: false, icon: '🛡', slot: 'offhand', id: 'shield', name: 'Shield', from: 'Your 40th hedge bandit' },
      { what: 'unique', dark: true, icon: '👢', slot: 'feet', hint: 'Whoever lost them got home all the same.', note: 'Only its elites carry it' },
    ],
    dark: 2,
  },
  // Steeped: everything
  husk: {
    kind: 'husk', name: 'Rotting Husk', color: '#6b6f4a', zone: 2, levels: 'Level 23 and up', rank: 4, marks: 200, next: null, pct: 1, nextTells: '',
    habits: 'Still walks to work.', trick: 'Guards its front: strike from behind or after it swings',
    where: 'Mirefen; Gulper Wallow', coin: 'about 14 g',
    boxes: [
      { what: 'good', dark: false, icon: '✨', id: 'essence', name: 'Essence', color: '#9fe0a0', from: 'From before your notes', often: 'about 1 in 3', qty: '1-2' },
      { what: 'unique', dark: false, icon: '🗡', slot: 'weapon', id: 'u_mournspike', name: 'Mournspike', color: '#ff9a4a', often: 'about 1 in 75', note: 'Only its elites carry it' },
    ],
    dark: 0,
  },
  // Release A: a kind with one good, no gear and no unique must read as a whole page
  wolf: {
    kind: 'wolf', name: 'Grey Wolf', color: '#8a8a90', zone: 1, levels: 'Level 8 and up', rank: 1, marks: 1, next: 15, pct: 0,
    nextTells: 'where it lives, and how often it leaves each thing',
    habits: 'Keeps to the same few paths and marks every one of them.', trick: 'Hunts in packs: strike one and its kin come running',
    boxes: [{ what: 'good', dark: true, icon: '🟤' }],
    dark: 1,
  },
};

export const LANDS: BeastLand[] = [
  { zone: 1, name: 'The Greenwood', met: ['wolf', 'bandit'], unmet: 6 },
  { zone: 2, name: 'Mirefen', met: ['lurker', 'siltcoil', 'husk'], unmet: 4 },
  { zone: 3, name: 'The Ashen Reach', met: [], unmet: 8 },
  { zone: 4, name: 'The Whitewold', met: [], unmet: 7 },
];
