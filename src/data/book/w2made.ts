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
      made: [{ id: 'forge_rimesaw', skill: 'smithing', level: 49, in: { bar_star: 1, pt_rimeknuckle: 1, fd_ringingwood: 1 }, xp: 520, time: 3.2, name: 'Forge a rime saw' }],
      wanted: { who: ['fighters'], skill: 'combat', from: 47, purse: 3000 },
    },
  ],
};
