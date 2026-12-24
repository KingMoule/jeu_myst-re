import type { Shelf } from '../../src/data/itembook';

/**
 * A made-up shelf with one of everything the item book can say (tests/itembook.test.ts puts it in the real one's place):
 * no item of the game, nothing to translate or draw. A new kind of source, use or row in the format gets an entry here.
 */
const HINT = 'Something about where this one hides.';
const g = { tier: 1, icon: '🧣', color: '#a8a8b0', desc: 'A thing made up for a test, and good for nothing else.' };

export const FIXTURE: Shelf = {
  goods: [
    { ...g, id: 'zz_tuft', name: 'Test Tuft', worth: 14, look: 'hide:fur+spark', group: 'Monster parts', hint: HINT, from: [{ beast: 'wolf', odds: 0.06, dry: 42 }, { beast: 'gw_rootgrubber', odds: 1, qty: [2, 2] }], ask: { patron: 'quartermaster', skill: 'combat', why: 'for a wall that is cold' } },
    { ...g, id: 'zz_deep', name: 'Test Brow', worth: 14, look: 'block:bone+crack+spark', group: 'Monster parts', hint: HINT, from: [{ beast: 'stonebrow_ram', odds: 0.06, dry: 42 }] },
    { ...g, id: 'zz_bud', name: 'Test Bud', worth: 11, look: 'bell:petal+spark', group: 'Finds', hint: HINT, from: [{ find: 'tree_pine' }, { find: 'crop_hearthroot' }, { find: 'warren_thistlehog', level: 8 }, { find: 'crag_field', odds: 0.5, dry: 3 }] },
    { ...g, id: 'zz_ochre', name: 'Test Ochre', worth: 8, look: 'ore:clay+spark', group: 'Ore', from: [{ node: 'rock_copper', level: 8, xp: 20, time: 4 }] },
    { ...g, id: 'zz_crown', name: 'Test Crown', worth: 60, look: 'crown:bone+spark', group: 'Trophies', hint: HINT, from: [{ boss: 'wb_mossback', odds: 0.35, dry: 5 }, { boss: 'rift:The Hungering Maw', odds: 0.4, dry: 4 }, { boss: 'warden', odds: 0.2, dry: 9, depth: 5 }, { boss: 'camp:1', odds: 0.2, dry: 9 }] },
    { ...g, id: 'zz_salt', name: 'Test Salt', worth: 10, look: 'pouch:cloth+spark', group: 'Tools', from: [{ shop: 11 }] },
    {
      ...g, id: 'zz_hook', name: 'Test Hook', worth: 48, look: 'hook:metal+spark', group: 'Tools', tool: 1,
      made: [{ id: 'zz_forge_hook', skill: 'smithing', level: 9, in: { bar_copper: 1, zz_tuft: 1, zz_salt: 1 }, xp: 70, time: 2.8, name: 'Forge a test hook' }],
      wanted: { who: ['fighters'], skill: 'combat', from: 8, to: 22, purse: 250 },
    },
    {
      ...g, id: 'zz_brew', name: 'Test Draught', worth: 44, look: 'flask/wave+spark', group: 'Tonics', buff: { stat: 'moveSpeed', value: 8, dur: 600 }, verb: 'Sniff',
      made: [{ id: 'zz_brew_it', skill: 'alchemy', level: 5, in: { zz_bud: 2, herb_dawnpetal: 1 }, xp: 74, time: 2.6, name: 'Brew a test draught' }],
      wanted: { who: ['hunters', 'casuals'], skill: 'combat', from: 1, purse: 100 },
    },
    {
      ...g, id: 'zz_pie', name: 'Test Pie', worth: 20, look: 'pie:leaf+spark', group: 'Food', heal: 75,
      made: [{ id: 'zz_bake', skill: 'cooking', level: 5, in: { crop_hearthroot: 2, zz_bud: 1 }, n: 2, xp: 48, time: 2, name: 'Bake a test pie' }],
      wanted: { skill: 'total', from: 1, purse: 90, keep: 2, instead: 'food_rootstew' },
    },
    {
      ...g, id: 'zz_kit', name: 'Test Wrap', worth: 60, look: 'roll:cloth+spark', group: 'Hones and mending', mend: { pct: 20, bestPct: 30, best: 'leather' },
      made: [{ id: 'zz_wrap', skill: 'leatherwork', level: 5, in: { zz_tuft: 2, hide: 1 }, xp: 44, time: 2.2, name: 'Wind a test wrap' }],
      wanted: { who: ['fighters'], skill: 'combat', from: 1, purse: 100 },
    },
    {
      ...g, id: 'zz_snare', name: 'Test Snare', worth: 54, look: 'snare:bark+spark', group: 'Snares and bait', snare: { speed: 1.3, cap: 13, uses: 45, rare: 1.1 },
      made: [{ id: 'zz_bend', skill: 'woodcraft', level: 5, in: { plank_pine: 1, zz_bud: 2 }, xp: 76, time: 2.4, name: 'Bend a test snare' }],
      wanted: { skill: 'trapping', from: 8, to: 15, purse: 50 },
    },
    {
      ...g, id: 'zz_mash', name: 'Test Mash', worth: 12, look: 'bowl:crust+spark', group: 'Snares and bait', bait: { catches: 5, extra: 0.4, rare: 3 },
      made: [{ id: 'zz_pound', skill: 'cooking', level: 5, in: { crop_hearthroot: 2, zz_salt: 1 }, n: 2, xp: 30, time: 2, name: 'Pound a test mash' }],
      wanted: { skill: 'trapping', from: 1, to: 29, purse: 50, keep: 3 },
    },
    {
      ...g, id: 'zz_stove', name: 'Test Stove', worth: 13, look: 'jar:clay/flame+spark', group: 'Clay and ware', buff: { stat: 'gatherSpeed', value: 8, dur: 600 }, verb: 'Light',
      fired: { level: 13, clay: { clay_red: 12, zz_ochre: 3 }, colour: 'orange', hold: 50, xp: 56, bank: 6 }, wanted: { who: ['gatherers'], skill: 'total', from: 1, purse: 120 },
    },
  ],
  patterns: [
    { id: 'zz_hood', name: 'Test-Ruff Hood', skill: 'leatherwork', level: 5, in: { leather_barktan: 2, zz_tuft: 1 }, base: 'lth_hood', tier: 1, stat: 'regen', xp: 100, time: 3.4 },
    { id: 'zz_ramshield', name: 'Test-Brow Shield', skill: 'woodcraft', level: 5, in: { plank_pine: 2, zz_deep: 2 }, base: 'shield', tier: 1, stat: 'armor', xp: 100, time: 3.4 },
  ],
  talismans: [{ id: 'zz_band', name: 'Test Band', base: 'ring', level: 5, tier: 1, xp: 90, inputs: [{ id: 'zz_crown', qty: 1 }, { id: 'ore_copper', qty: 1 }], virtue: 'crit', trophy: 'A crown on copper: made up, and it shows.' }],
  rows: [{ id: 'zz_smelt', skill: 'smithing', level: 5, in: { ore_copper: 1, zz_ochre: 1 }, out: 'bar_copper', xp: 20, time: 2, name: 'Smelt with test ochre' }],
};
