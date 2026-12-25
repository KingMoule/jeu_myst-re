import type { Shelf } from '../itembook';

/** Items 2, wave 2 (docs/design/items2.md), §3.3: what is made to be used, each with its rows of §3.5 (`made`), its firing and its buyers (`wanted`). `goods` only. */
export const W2_MADE: Shelf = {
  goods: [
    { // §3.3 tool, family 3; its row from §3.5; its buyers from §3.6
      id: 'tool_ashtongs', name: 'Ash Tongs', tier: 3, worth: 300, icon: '🗜️', look: 'hook:metal+ember', color: '#5a7ab0', group: 'Tools',
      desc: 'Long blue jaws, so your hands need not. Carry them, and the beasts of the ash leave twice as many parts worth having. They wear out in the end.',
      tool: 3,
      made: [{ id: 'forge_ashtongs', skill: 'smithing', level: 33, in: { bar_cobalt: 1, pt_moleclaw: 1, fd_bluedrip: 1 }, xp: 260, time: 3, name: 'Forge ash tongs' }],
      wanted: { who: ['fighters'], skill: 'combat', from: 32, to: 46, purse: 1500 },
    },
    { // §3.3 tool, family 4; its row from §3.5; its buyers from §3.6. Icon: the table's saw emoji is barred on Windows 10, so the nearest allowed one
      id: 'tool_rimesaw', name: 'Rime Saw', tier: 4, worth: 640, icon: '🪓', look: 'hook:metal+frost', color: '#c0b4e8', group: 'Tools',
      desc: 'Starmetal teeth, set in a knuckle. Carry it, and the beasts of the snow leave twice as many parts worth having. It wears out in the end.',
      tool: 4,
      made: [
        { id: 'forge_rimesaw', skill: 'smithing', level: 46, in: { bar_star: 1, pt_rimeknuckle: 1, fd_ringingwood: 1 }, xp: 520, time: 3.2, name: 'Forge a rime saw' },
        { id: 'wood_rimesaw', skill: 'woodcraft', level: 46, in: { plank_iron: 1, bar_star: 1, pt_rimeknuckle: 1 }, xp: 480, time: 3.2, name: 'Frame a rime saw' },
      ],
      wanted: { who: ['fighters'], skill: 'combat', from: 47, purse: 3000 },
    },
    // Tonics
    {
      id: 'pot_downwind', name: 'Downwind Tonic', tier: 3, worth: 120, icon: '🧪', look: 'flask/wave', color: '#f0c8a0', group: 'Tonics',
      desc: 'You go where the wind is going, only sooner.',
      buff: { stat: 'moveSpeed', value: 10, dur: 600 },
      made: [
        { id: 'brew_downwind', skill: 'alchemy', level: 33, in: { fd_thistlewool: 1, herb_emberthistle: 1 }, xp: 150, time: 2.8, name: 'Steep thistle wool' },
        { id: 'brew_downwind_tail', skill: 'alchemy', level: 33, in: { pt_shedtail: 1, herb_emberthistle: 1 }, xp: 150, time: 2.8, name: 'Steep a shed tail' },
      ],
      wanted: { who: ['hunters', 'casuals'], skill: 'combat', from: 30, to: 46, purse: 900 },
    },
    {
      id: 'pot_skulkstep', name: 'Skulkstep Draught', tier: 3, worth: 155, icon: '🧪', look: 'flask/eye', color: '#a04a38', group: 'Tonics',
      desc: 'Something swings at you. You find that you had already left.',
      buff: { stat: 'evasion', value: 8, dur: 600 },
      made: [{ id: 'brew_skulkstep', skill: 'alchemy', level: 37, in: { pt_skulkpouch: 1, herb_emberthistle: 2 }, xp: 200, time: 2.8, name: 'Boil a cheek-pouch' }],
      wanted: { who: ['fighters'], skill: 'combat', from: 32, to: 48, purse: 1200 },
    },
    {
      id: 'pot_whitemask', name: 'Blank-Face Philter', tier: 4, worth: 270, icon: '🧪', look: 'flask/moon+frost', color: '#eaf2f6', group: 'Tonics',
      desc: 'For ten minutes you have the sort of face that eyes slide off.',
      buff: { stat: 'evasion', value: 10, dur: 600 },
      made: [
        { id: 'brew_whitemask', skill: 'alchemy', level: 51, in: { pt_whitemask: 1, herb_rimebell: 1 }, xp: 340, time: 3, name: 'Render a white mask' },
        { id: 'brew_whitemask_pearl', skill: 'alchemy', level: 47, in: { fd_nightpearl: 1, herb_rimebell: 1 }, xp: 310, time: 3, name: 'Steep a pearl by day' },
      ],
      wanted: { who: ['fighters'], skill: 'combat', from: 47, purse: 2200 },
    },
    {
      id: 'pot_quietstep', name: 'Quietfoot Philter', tier: 4, worth: 285, icon: '🧪', look: 'flask/hand+frost', color: '#b8c4d0', group: 'Tonics',
      desc: 'The snow does not creak. It would like to, and it cannot find you.',
      buff: { stat: 'moveSpeed', value: 12, dur: 900 },
      made: [{ id: 'brew_quietstep', skill: 'alchemy', level: 50, in: { pt_quietpaw: 1, herb_rimebell: 1 }, xp: 370, time: 3, name: 'Simmer a quiet paw' }],
      wanted: { who: ['hunters'], skill: 'combat', from: 47, purse: 2400 },
    },
    // Food
    {
      id: 'food_larderstew', name: 'Larder Stew', tier: 3, worth: 80, icon: '🍲', look: 'bowl/flame', color: '#9a5a40', group: 'Food',
      desc: 'A fox chose the meat and buried it with care. You only added water and an apology. Restores health.',
      heal: 300,
      made: [{ id: 'cook_larderstew', skill: 'cooking', level: 34, in: { fd_foxlarder: 1, fish_pike: 2, crop_hearthroot: 2 }, n: 2, xp: 180, time: 2.6, name: "Stew a fox's larder" }],
      wanted: { who: ['fighters'], skill: 'combat', from: 32, to: 48, purse: 700, keep: 2, oneIn: 3 },
    },
    {
      id: 'food_pepperpike', name: 'Peppered Fillet', tier: 3, worth: 74, icon: '🍽️', look: 'plate', color: '#f0e0b0', group: 'Food',
      desc: 'It bites back, which in a fish is only fair. Restores health.',
      heal: 270,
      made: [{ id: 'cook_pepperpike', skill: 'cooking', level: 38, in: { fd_palepepper: 1, fish_pike: 2 }, n: 2, xp: 190, time: 2.6, name: 'Pepper a pike white' }],
      wanted: { who: ['fighters'], skill: 'combat', from: 32, to: 48, purse: 700, keep: 2, oneIn: 3 },
    },
    {
      id: 'food_longbroth', name: 'Long Broth', tier: 4, worth: 160, icon: '🍲', look: 'bowl+frost', color: '#d8c070', group: 'Food',
      desc: 'Two days on the coals, and nobody was allowed to stir it but the one who started it. Restores health.',
      heal: 460,
      made: [
        { id: 'cook_longbroth', skill: 'cooking', level: 45, in: { fish_glow: 2, crop_frostgourd: 1, salt_rime: 1 }, n: 2, xp: 330, time: 3.2, name: 'Keep a long broth' },
        { id: 'cook_longbroth_knuckle', skill: 'cooking', level: 45, in: { pt_rimeknuckle: 1, fish_glow: 1, salt_rime: 1 }, n: 2, xp: 310, time: 3.2, name: 'Boil a frozen knuckle' },
      ],
      wanted: { who: ['fighters'], skill: 'combat', from: 46, purse: 1300, keep: 2 },
    },
    {
      id: 'food_gourdice', name: 'Gourd Ice', tier: 4, worth: 140, icon: '🍨', look: 'cup:glass+frost', color: '#c0ece4', group: 'Food',
      desc: 'Snow, honey and a pinch of salt. It mends you from the inside, slowly, and your teeth never.',
      buff: { stat: 'regen', value: 18, dur: 1200 }, verb: 'Eat',
      made: [
        { id: 'cook_gourdice', skill: 'cooking', level: 46, in: { fd_gourdsnow: 1, honeycomb: 2, salt_rime: 2 }, n: 3, xp: 350, time: 2.6, name: 'Churn gourd ice' },
        { id: 'cook_gourdice_plain', skill: 'cooking', level: 46, in: { fd_gourdsnow: 1, crop_moonbarley: 2, salt_rime: 2 }, n: 3, xp: 350, time: 2.6, name: 'Churn gourd ice on barley sugar' },
      ],
      wanted: { who: ['fighters'], skill: 'combat', from: 48, purse: 1500 },
    },
    {
      id: 'salt_rime', name: 'Rime Salt', tier: 4, worth: 50, icon: '🧂', look: 'pouch:cloth/flake', color: '#e4f0f4', group: 'Food',
      desc: 'Rime shards, boiled down on a flat stone until only the cold is left.',
      made: [{ id: 'brew_rimesalt', skill: 'alchemy', level: 45, in: { frost_shard: 2, blk_field: 1 }, n: 5, xp: 260, time: 3, name: 'Boil down rime salt' }],
    },
    // Clay and ware
    {
      id: 'brick_slow', name: 'Slow Brick', tier: 3, worth: 52, icon: '🧱', look: 'block:clay+ember', color: '#7a5248', group: 'Clay and ware',
      desc: 'Cinders pressed between slates. Put it in your coat. Take it out again before you sit down.',
      buff: { stat: 'regen', value: 14, dur: 900 }, verb: 'Warm',
      made: [{ id: 'mason_slowbrick', skill: 'stonewright', level: 30, in: { cinder: 2, blk_slate: 1 }, n: 3, xp: 140, time: 2.8, name: 'Press slow bricks' }],
      wanted: { who: ['fighters', 'gatherers'], skill: 'total', from: 28, purse: 450, keep: 2 },
    },
    {
      id: 'ware_coalpot', name: 'Coal Pot', tier: 3, worth: 44, icon: '🏺', look: 'jar:clay/flame+ember', color: '#6a84a0', group: 'Clay and ware',
      desc: "A hound's own coal in a blue clay pot. It warms your hands and growls at strangers.",
      buff: { stat: 'gatherSpeed', value: 14, dur: 900 }, verb: 'Light',
      fired: { level: 31, clay: { clay_blue: 16, pt_houndcoal: 2 }, colour: 'straw', hold: 60, xp: 130, bank: 8 },
      wanted: { who: ['gatherers'], skill: 'total', from: 30, purse: 400 },
    },
    {
      id: 'ware_snowlamp', name: 'Snow Lamp', tier: 4, worth: 66, icon: '🏮', look: 'lamp+frost', color: '#9cc4e8', group: 'Clay and ware',
      desc: 'Half a spark in blue clay. It leans toward its other half, and away from trouble.',
      buff: { stat: 'evasion', value: 7, dur: 1200 }, verb: 'Light',
      fired: { level: 46, clay: { clay_blue: 16, pt_twinspark: 2 }, colour: 'straw', hold: 70, xp: 210, bank: 10 },
      wanted: { who: ['fighters'], skill: 'combat', from: 46, purse: 700 },
    },
    {
      id: 'cup_snowtile', name: 'Winter Tile', tier: 4, worth: 170, icon: '🔲', look: 'tile/flake', color: '#a8bcc8', group: 'Clay and ware',
      desc: 'A slate with a slice of old snowball let into it. You can count the winters, like rings.',
      buff: { stat: 'xpGain', value: 7, dur: 2400 }, verb: 'Study',
      made: [
        { id: 'mason_snowtile', skill: 'stonewright', level: 47, in: { pt_oldsnowball: 1, blk_slate: 3 }, n: 2, xp: 330, time: 3, name: 'Let a snowball into slate' },
        { id: 'wood_snowtile', skill: 'woodcraft', level: 40, in: { pt_oldsnowball: 1, blk_slate: 1, plank_ash: 1 }, n: 2, xp: 290, time: 3, name: 'Frame a snowball in ash' },
      ],
      wanted: { skill: 'total', from: 140, purse: 3000 },
    },
    // Hones and mending
    {
      id: 'hone_drip', name: 'Blue-Drip Hone', tier: 3, worth: 62, icon: '🌑', look: 'hone/drop', color: '#4a7ad0', group: 'Hones and mending',
      desc: 'It weeps a little as it works. +8% damage for 15 minutes, twice that against elites and bosses.',
      edge: { value: 8, dur: 900 },
      made: [
        { id: 'mason_hone_drip', skill: 'stonewright', level: 33, in: { blk_slate: 1, fd_bluedrip: 1 }, n: 2, xp: 150, time: 2.6, name: 'Set blue-drip hones' },
        { id: 'mason_hone_clinker', skill: 'stonewright', level: 42, in: { pt_clinkerheart: 1, blk_slate: 1, cinder: 1 }, n: 3, xp: 230, time: 2.8, name: 'Cut hones from a clinker heart' },
      ],
      wanted: { who: ['hunters'], skill: 'combat', from: 28, to: 46, purse: 700, instead: 'hone_burl' },
    },
    {
      id: 'hone_star', name: 'Star-Seed Hone', tier: 4, worth: 130, icon: '🌑', look: 'hone/star', color: '#b0a0e8', group: 'Hones and mending',
      desc: 'The edge leans toward whatever it is pointed at. +10% damage for 10 minutes, twice that against elites and bosses.',
      edge: { value: 10, dur: 600 },
      made: [
        { id: 'mason_hone_star', skill: 'stonewright', level: 54, in: { fd_starseed: 1, blk_slate: 2 }, n: 2, xp: 360, time: 2.8, name: 'Set star-seed hones' },
        { id: 'forge_hone_star', skill: 'smithing', level: 50, in: { fd_starseed: 1, ore_star: 1 }, n: 2, xp: 330, time: 2.8, name: 'Set a star seed in starmetal' },
      ],
      wanted: { who: ['hunters'], skill: 'combat', from: 47, purse: 1500 },
    },
    // Snares and bait
    {
      id: 'snare_owlwire', name: 'Owlwire Snare', tier: 4, worth: 490, icon: '➰', look: 'snare:metal+frost', color: '#a8c8e0', group: 'Snares and bait',
      desc: 'Down, ironbark and one half of a quarrel between two sparks. Set it at a warren: fills 70% faster and holds 18 catches. Wears out after 70.',
      snare: { speed: 1.7, cap: 18, uses: 70, rare: 1.7 },
      made: [{ id: 'wood_snare_owlwire', skill: 'woodcraft', level: 51, in: { plank_iron: 1, pt_twinspark: 1, trap_rimedown: 1 }, xp: 560, time: 3.2, name: 'String an owlwire snare' }],
      wanted: { skill: 'trapping', from: 48, purse: 1500 },
    },
    {
      id: 'bait_pelletmash', name: 'Pellet Mash', tier: 4, worth: 70, icon: '🥣', look: 'bowl:crust+frost', color: '#9aa89a', group: 'Snares and bait',
      desc: "It smells like the end of somebody's supper. Baits a snare for 7 catches: usually an extra good, and rare critters come far more often.",
      bait: { catches: 7, extra: 0.55, rare: 6 },
      made: [{ id: 'cook_pelletmash', skill: 'cooking', level: 50, in: { fd_owlpellet: 1, crop_frostgourd: 1 }, n: 4, xp: 300, time: 2.6, name: 'Pound a pellet mash' }],
      wanted: { skill: 'trapping', from: 45, purse: 900, keep: 2 },
    },
  ],
};
