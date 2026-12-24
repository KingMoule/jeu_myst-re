import type { Shelf } from '../itembook';

/** Items 2, wave 3 (docs/design/items2.md), §4.2: what is made to be used, each with its rows of §4.4 (`made`), its firing and its buyers (`wanted`). `goods` only. */
export const W3_MADE: Shelf = {
  goods: [
    {
      id: 'lure_scentrag', name: 'Scent Rag', tier: 1, worth: 48, icon: '🧣', look: 'roll:cloth+blood', color: '#b0a08a', group: 'Tools',
      desc: 'Smells of a wolf that has been insulted. Wave it in the woods, and the proudest thing that hears of it will come and see.',
      lure: 1,
      made: [
        { id: 'tan_scentrag', skill: 'leatherwork', level: 13, in: { pt_wolfruff: 1, pt_boartusk: 1, herb_dawnpetal: 1 }, xp: 70, time: 2.4, name: 'Rub up a scent rag' },
        { id: 'tan_scentrag_brow', skill: 'leatherwork', level: 13, in: { pt_browplate: 1, pt_milktooth: 1, hide: 1 }, xp: 70, time: 2.4, name: 'Rub up a rag with ram and whelp' },
      ],
      wanted: { who: ['hunters', 'casuals'], skill: 'combat', from: 10, to: 22, purse: 300 },
    },
    {
      id: 'lure_bogbell', name: 'Bog Bell', tier: 2, worth: 130, icon: '🔔', look: 'bell:metal+moss', color: '#8a9a6a', group: 'Tools',
      desc: "It makes no sound above the water. Ring it at the fen's edge, and the proudest thing below will come and see.",
      lure: 2,
      made: [
        { id: 'forge_bogbell', skill: 'smithing', level: 26, in: { bar_iron: 1, pt_gulletstone: 1, essence: 1 }, xp: 190, time: 2.8, name: 'Cast a bog bell' },
        { id: 'forge_bogbell_tin', skill: 'smithing', level: 28, in: { bar_iron: 1, pt_unblinking: 1, essence: 1 }, xp: 200, time: 2.8, name: 'Cast a bog bell round an eye' },
      ],
      wanted: { who: ['hunters', 'casuals'], skill: 'combat', from: 20, to: 34, purse: 800 },
    },
    {
      id: 'lure_cindercake', name: 'Cinder Cake', tier: 3, worth: 155, icon: '🍥', look: 'cake:crust+ember', color: '#a04a2a', group: 'Tools',
      desc: 'Nobody should eat this. Set it down in the ash, and the proudest thing about will take it as an invitation.',
      lure: 3,
      made: [
        { id: 'cook_cindercake', skill: 'cooking', level: 36, in: { crop_cinderpepper: 2, cinder: 2, pt_houndcoal: 1 }, n: 2, xp: 240, time: 2.8, name: 'Bake cinder cakes' },
        { id: 'cook_cindercake_fox', skill: 'cooking', level: 36, in: { fd_foxlarder: 1, crop_cinderpepper: 2, cinder: 2 }, n: 2, xp: 240, time: 2.8, name: "Bake a fox's larder black" },
      ],
      wanted: { who: ['hunters'], skill: 'combat', from: 32, to: 46, purse: 1100 },
    },
    {
      id: 'lure_whitehorn', name: 'White Horn', tier: 4, worth: 260, icon: '📯', look: 'horn:bone+frost', color: '#e4ecf2', group: 'Tools',
      desc: 'One low note. Everything in the snow knows it, and the proudest of them will answer.',
      lure: 4,
      made: [
        { id: 'wood_whitehorn', skill: 'woodcraft', level: 48, in: { frost_shard: 2, pt_quietpaw: 1, log_iron: 1 }, n: 2, xp: 520, time: 3.2, name: 'Bore white horns' },
      ],
      wanted: { who: ['hunters'], skill: 'combat', from: 47, purse: 2000 },
    },
  ],
};
