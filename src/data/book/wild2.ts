import type { Shelf } from '../itembook';

/** The wild between the towns (docs/design/wild2.md §5): what its beasts leave, and what is made of it. */
export const WILD2: Shelf = {
  goods: [
    { id: 'pt_blacktip', name: 'Black Ear-Tip', tier: 1, worth: 11, icon: '🐇', look: 'lock', color: '#4a3c34', group: 'Monster parts',
      desc: 'Soft as soot. Lay it on a table and it turns, a little, toward whoever comes in.',
      hint: 'The last of it that you see in the furze, and the first of it that saw you.',
      from: [{ beast: 'whinhare', odds: 0.07, dry: 36 }],
      ask: { patron: 'wynna', skill: 'combat', why: 'for brushes that can draw one hair' } },
    { id: 'pt_pilferclaw', name: "Pilferer's Claw", tier: 2, worth: 28, icon: '🐾', look: 'claw:bone+moss', color: '#cbb98a', group: 'Monster parts',
      desc: 'Hooked, and worn to a shine on the inner side, where things were held. It still will not let go of wool.',
      hint: 'Look at the edge of the hole. It stops there to get a better grip.',
      from: [{ beast: 'filchbrock', odds: 0.06, dry: 42 }],
      ask: { patron: 'haldric', skill: 'combat', why: 'for a hook that has to hold a wet barrel' } },
    { id: 'pt_capstone', name: 'Cairn Capstone', tier: 4, worth: 130, icon: '⛰️', look: 'stone:stone+frost', color: '#8d97a3', group: 'Monster parts',
      desc: 'The one off the top. Set it down anywhere, on anything, and by morning it is level.',
      hint: 'It keeps its hat on until the very end. Then you may lift it off.',
      from: [{ beast: 'cairnback', odds: 0.06, dry: 42, agents: 0.0015 }],
      ask: { patron: 'pell', skill: 'combat', why: 'for holding down a map that rolls itself up' } },
    { id: 'pt_yokelink', name: 'Yoke Link', tier: 3, worth: 60, icon: '🔗', look: 'ring:metal+soot', color: '#8b8078', group: 'Monster parts',
      desc: 'As thick as a wrist, and worn thin on one side only: they always pulled the same way.',
      hint: 'It takes two to stretch it. Have one of them let go.',
      from: [{ beast: 'slagyoke', odds: 0.06, dry: 42, agents: 0.005 }],
      ask: { patron: 'bellfounders', skill: 'combat', why: 'for hanging a bell that is not to come down' } },
  ],
  patterns: [
    { id: 'pat_boltboots', name: 'Bolthole Boots', skill: 'leatherwork', level: 10, in: { leather_barktan: 2, pt_blacktip: 2 }, base: 'lth_boots', tier: 1, stat: 'moveSpeed', look: 'roadboots~#2e2822#a58a5c', xp: 85, time: 3.4 },
    { id: 'pat_pilfergloves', name: "Pilferer's Mitts", skill: 'leatherwork', level: 25, in: { leather_miretan: 2, pt_pilferclaw: 2 }, base: 'lth_gloves', tier: 2, stat: 'magicFind', look: 'mitts~#ece4d0#6d675c', xp: 270, time: 3.4 },
    { id: 'pat_capshield', name: 'Capstone Shield', skill: 'woodcraft', level: 51, in: { plank_iron: 3, pt_capstone: 2 }, base: 'shield', tier: 4, stat: 'armor', look: 'capshield~#8f979f', xp: 1000, time: 3.6 },
    { id: 'pat_yokegreaves', name: 'Yokebearer Greaves', skill: 'smithing', level: 37, in: { bar_cobalt: 3, pt_yokelink: 2 }, base: 'greaves', tier: 3, stat: 'hp', look: 'greaves+soot~#b08d57#6e6660', xp: 540, time: 3.6 },
  ],
  rows: [
    { id: 'brew_blacktip', skill: 'alchemy', level: 8, in: { pt_blacktip: 1, herb_dawnpetal: 1 }, out: 'pot_swift', xp: 38, time: 2.4, name: 'Steep a black ear-tip' },
    { id: 'wood_snare_claw', skill: 'woodcraft', level: 24, in: { plank_oak: 1, pt_pilferclaw: 1 }, out: 'snare_sinew', xp: 115, time: 2.6, name: 'Set a snare with a claw' },
    { id: 'smelt_yokelink', skill: 'smithing', level: 35, in: { ore_cobalt: 2, pt_yokelink: 1 }, out: 'bar_cobalt', n: 2, xp: 145, time: 3, name: 'Melt down a yoke link' },
  ],
};
