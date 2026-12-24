import type { Shelf } from '../itembook';

/** Items 2, wave 4 (docs/design/items2.md), §5.1: what is found, fought for or gathered, with its odd ask. `goods` only. */
export const W4_RAW: Shelf = {
  goods: [
    {
      id: 'ore_ochre', name: 'Vale Ochre', tier: 1, worth: 8, icon: '🟧', look: 'ore:clay', color: '#d08a3a', group: 'Ore',
      desc: 'Yellow earth from between the copper. It gets on your hands, your bread and your friends.',
      from: [{ node: 'rock_copper', level: 8, xp: 20, time: 4 }],
      ask: { patron: 'pell', skill: 'mining', why: 'the red line in the ledger has run out' },
    },
    {
      id: 'ore_lead', name: 'Soft Lead', tier: 2, worth: 18, icon: '⬜', look: 'ore:metal', color: '#8a90a0', group: 'Ore',
      desc: 'Heavy, dull and obliging. You can sign it with a thumbnail.',
      from: [{ node: 'rock_iron', level: 21, xp: 45, time: 4 }],
      ask: { patron: 'haldric', skill: 'mining', why: 'for a roof that a jackdaw has been at' },
    },
    {
      id: 'ore_vitriol', name: 'Blue Vitriol', tier: 3, worth: 36, icon: '🔷', look: 'crystal', color: '#3a9ad8', group: 'Ore',
      desc: 'Pretty as a jewel, and it will take the skin off your tongue. Somebody found that out for you.',
      from: [{ node: 'rock_cobalt', level: 37, xp: 88, time: 4 }],
    },
    {
      id: 'ore_skyslag', name: 'Sky Slag', tier: 4, worth: 76, icon: '🌑', look: 'ore:glass+spark', color: '#6a5a8a', group: 'Ore',
      desc: 'The crust off a fallen star, all bubbles. It is lighter than it looks, and it looks surprised.',
      from: [{ node: 'rock_star', level: 52, xp: 165, time: 4.2 }],
    },
    {
      id: 'root_dawnpetal', name: 'Dawnpetal Root', tier: 1, worth: 8, icon: '🥕', look: 'root:petal', color: '#e0b878', group: 'Herbs',
      desc: 'The part that stays in bed. Milder than the flower, and there is more of it.',
      from: [{ node: 'herb_dawnpetal', level: 8, xp: 18, time: 3.6 }],
    },
    {
      id: 'stalk_mirewort', name: 'Mirewort Stalk', tier: 2, worth: 17, icon: '🎋', look: 'skein:leaf', color: '#7a9a58', group: 'Herbs',
      desc: 'Strip the leaves and there is cord inside, bitter and tough.',
      from: [{ node: 'herb_mirewort', level: 21, xp: 42, time: 3.6 }],
      ask: { patron: 'quartermaster', skill: 'herbalism', why: 'for rope that rats will not eat' },
    },
    {
      id: 'sap_ember', name: 'Emberthistle Sap', tier: 3, worth: 36, icon: '🍯', look: 'jar:liquid+ember', color: '#e87a3a', group: 'Herbs',
      desc: 'It runs orange and sets like glue, and it will not hold still while it is warm.',
      from: [{ node: 'herb_emberthistle', level: 37, xp: 86, time: 3.8 }],
    },
    {
      id: 'dew_rimebell', name: 'Rimebell Dew', tier: 4, worth: 74, icon: '💧', look: 'bottle:liquid+frost', color: '#a8c8f8', group: 'Herbs',
      desc: 'One drop from each bell, before the wind gets up. It rings very faintly in the bottle.',
      from: [{ node: 'herb_rimebell', level: 52, xp: 163, time: 4 }],
    },
    {
      id: 'bark_char', name: 'Ashwood Char', tier: 3, worth: 32, icon: '⬛', look: 'log:crust+soot', color: '#6a6460', group: 'Logs',
      desc: 'Black, crisp and squeaky. It writes, it filters, and it will not come out of a shirt.',
      from: [{ node: 'tree_ash', level: 37, xp: 80, time: 3.9 }],
      ask: { patron: 'wynna', skill: 'logging', why: 'to clear a well' },
    },
    {
      id: 'gum_ironbark', name: 'Ironbark Gum', tier: 4, worth: 68, icon: '🟫', look: 'stone:wax+gilt', color: '#9a4a3a', group: 'Logs',
      desc: 'It oozes one tear a week and sets like a grudge.',
      from: [{ node: 'tree_iron', level: 52, xp: 152, time: 4.1 }],
    },
    {
      id: 'fish_tench', name: 'Raw Doctor Tench', tier: 3, worth: 28, icon: '🐟', look: 'fish+soot', color: '#7a8a3a', group: 'Fish',
      desc: 'Other fish are said to rub against it when they are poorly. Nobody has asked the tench.',
      from: [{ node: 'fish_pike', level: 37, xp: 74, time: 3.8 }],
      ask: { patron: 'wynna', skill: 'fishing', why: 'for company, she says, and not for supper' },
    },
    {
      id: 'fish_glasseel', name: 'Raw Glass Eel', tier: 4, worth: 60, icon: '🐍', look: 'tail:glass', color: '#c8e8f0', group: 'Fish',
      desc: 'You can read a page through it, if it will keep still, and if you have something to read.',
      from: [{ node: 'fish_glow', level: 52, xp: 142, time: 4 }],
    },
  ],
};
