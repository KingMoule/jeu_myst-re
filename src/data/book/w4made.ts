import type { Shelf } from '../itembook';

/** Items 2, wave 4 (docs/design/items2.md), §5.2: what is made to be used, each with its rows of §5.5 (`made`), its firing and its buyers (`wanted`). `goods` only. */
export const W4_MADE: Shelf = {
  goods: [
    {
      id: 'food_glasseel', name: 'Salted Glass Eel', tier: 4, worth: 130, icon: '🍽️', look: 'plate:glass+frost', color: '#c8e8f0', group: 'Food',
      desc: 'It turns white in the pan, as if it had only now noticed you. Restores health.',
      heal: 440,
      made: [
        { id: 'cook_glasseel', skill: 'cooking', level: 49, in: { fish_glasseel: 2, salt_rime: 1 }, n: 2, xp: 330, time: 2.8, name: 'Salt a glass eel' },
        { id: 'cook_glasseel_bell', skill: 'cooking', level: 48, in: { fish_glasseel: 2, herb_rimebell: 1 }, n: 2, xp: 320, time: 2.8, name: 'Steam a glass eel over rimebell' },
      ],
      wanted: { who: ['fighters'], skill: 'combat', from: 48, purse: 1200, keep: 2, oneIn: 2 },
    },
    {
      id: 'tool_dressedfly', name: 'Dressed Fly', tier: 2, worth: 120, icon: '🦟', look: 'feather:cloth+gilt', color: '#a86a9a', group: 'Tools',
      desc: 'Feather, quill and a caddis jewel. Carry it, and the odd things of the water come up twice as often. It wears out in the end.',
      tool: { finds: 'water' },
      made: [
        { id: 'wood_dressedfly', skill: 'woodcraft', level: 28, in: { kite_pinion: 2, trap_silverquill: 1, fd_caddis: 1 }, xp: 180, time: 2.8, name: 'Dress a fly' },
        { id: 'wood_dressedfly_ruff', skill: 'woodcraft', level: 24, in: { fd_caddis: 3, pt_wolfruff: 1 }, xp: 150, time: 2.8, name: "Dress a fly in wolf's ruff" },
      ],
      wanted: { skill: 'fishing', from: 20, purse: 700 },
    },
    {
      id: 'tool_loupe', name: 'Bluedrop Loupe', tier: 3, worth: 250, icon: '🔍', look: 'eye:metal+gilt', color: '#4a8ad8', group: 'Tools',
      desc: 'Hold a stone up to it, and the stone stops pretending. Carry it, and the odd things in rock turn up twice as often. It wears out in the end.',
      tool: { finds: 'rock' },
      made: [
        { id: 'forge_loupe', skill: 'smithing', level: 42, in: { bar_cobalt: 1, fd_bluedrip: 1, mote_bright: 1 }, xp: 330, time: 3, name: 'Set a blue drip in cobalt' },
      ],
      wanted: { skill: 'mining', from: 30, purse: 1400 },
    },
    {
      id: 'charm_motelamp', name: 'Mote Lamp', tier: 2, worth: 72, icon: '🏮', look: 'lamp+glow', color: '#c8b8f0', group: 'Motes',
      desc: 'A pinch of motes under glass, or stuck to a sundew, bumping gently. Nothing quite likes to hit you while they are watching.',
      buff: { stat: 'ward', value: 9, dur: 900 }, verb: 'Light',
      made: [
        { id: 'ench_motelamp', skill: 'enchanting', level: 18, in: { mote_faint: 3, ware_flask_glazed: 1 }, xp: 95, time: 2.6, name: 'Bottle a pinch of motes' },
        { id: 'ench_motelamp_sundew', skill: 'enchanting', level: 18, in: { mote_faint: 3, fd_sundew: 1 }, xp: 85, time: 2.6, name: 'Stick motes to a sundew' },
      ],
      wanted: { who: ['fighters'], skill: 'combat', from: 18, to: 34, purse: 700 },
    },
    {
      id: 'charm_bluelamp', name: 'Blue Mote Lamp', tier: 3, worth: 145, icon: '🏮', look: 'lamp+glow+spark', color: '#5aa8f0', group: 'Motes',
      desc: 'The vitriol turns them blue and makes them stern.',
      buff: { stat: 'ward', value: 12, dur: 1200 }, verb: 'Light',
      made: [
        { id: 'ench_bluelamp', skill: 'enchanting', level: 35, in: { mote_bright: 2, ore_vitriol: 1 }, xp: 230, time: 2.8, name: 'Feed motes on vitriol' },
      ],
      wanted: { who: ['fighters'], skill: 'combat', from: 34, to: 48, purse: 1400 },
    },
    {
      id: 'charm_longlamp', name: 'Evening Lamp', tier: 4, worth: 310, icon: '🏮', look: 'lamp+glow+gilt', color: '#f0e0ff', group: 'Motes',
      desc: 'Something bright, with a drop of dew to drink or a pearl for company. It will last the evening.',
      buff: { stat: 'ward', value: 15, dur: 2400 }, verb: 'Light',
      made: [
        { id: 'ench_longlamp', skill: 'enchanting', level: 48, in: { mote_radiant: 1, dew_rimebell: 1 }, xp: 480, time: 3.2, name: 'Give a mote a drink' },
        { id: 'ench_longlamp_pearl', skill: 'enchanting', level: 44, in: { fd_nightpearl: 1, mote_bright: 3 }, xp: 400, time: 3.2, name: 'Wake a night pearl' },
      ],
      wanted: { who: ['fighters'], skill: 'combat', from: 50, purse: 3000 },
    },
    {
      id: 'ware_crucible_vitriol', name: 'Vitriol Crucible', tier: 3, worth: 48, icon: '🏺', look: 'cup:clay+frost', color: '#3a8ab8', group: 'Clay and ware',
      desc: 'Blue clay with blue vitriol fired into it. Cobalt lets go of the walls, and thanks you by weighing more.',
      fired: { level: 38, clay: { clay_blue: 16, ore_vitriol: 4 }, colour: 'straw', hold: 60, xp: 170, bank: 8 },
    },
    {
      id: 'ware_flask_sky', name: 'Sky-Glazed Flask', tier: 4, worth: 64, icon: '🏺', look: 'bottle:clay+spark', color: '#7a6ab0', group: 'Clay and ware',
      desc: 'Glazed with the crust of a star. What is brewed in it settles, and stays settled.',
      fired: { level: 54, clay: { clay_blue: 8, ore_skyslag: 4 }, colour: 'straw', hold: 70, xp: 260, bank: 10 },
    },
  ],
};
