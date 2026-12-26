// The Three-Door Sett (docs/design/wild2.md, release 2): a bank with three holes. Behind one the tenant, behind one
// nothing, behind one what the tenant has put by; which is which is the player's own for the day, and each hole's row says
// what is to be seen at it. One door a realm day.
import { SETT_FINDS, SETT_LEVELS } from '../../data/wildlands';
import type { LandHandler } from '../firstlands';
import { dayRoll, doneToday, give, goods, markFound, markToday } from '../firstlands/common';
import type { Game } from '../game';
import { tooStrong, wakeWild, wokenAt } from '../wild/wake';

const ID = 'wl_sett';
export type SettRoom = 'tenant' | 'empty' | 'hoard';

const ORDERS: readonly (readonly SettRoom[])[] = [
  ['tenant', 'empty', 'hoard'],
  ['tenant', 'hoard', 'empty'],
  ['empty', 'tenant', 'hoard'],
  ['empty', 'hoard', 'tenant'],
  ['hoard', 'tenant', 'empty'],
  ['hoard', 'empty', 'tenant'],
];
const DOORS = [
  { act: 'door1', label: 'The left hole' },
  { act: 'door2', label: 'The middle hole' },
  { act: 'door3', label: 'The right hole' },
] as const;
/** What is to be seen at the mouth of each: the only word on what is behind it. */
export const SETT_SIGNS: Readonly<Record<SettRoom, readonly string[]>> = {
  tenant: ['Scratches at the lip, and the earth is fresh', 'Warm air comes out of it, and it smells', 'A tuft of grey hair on the root, still moving'],
  empty: ['A cobweb right across, and dew on it', "Last year's leaves, a drift of them, not one out of place", 'Grass has seeded itself in the doorway'],
  hoard: ['No prints. Something far in catches the light', 'The floor is swept. Who sweeps a hole?', 'A button on the sill, set down with care'],
};

/** What is behind the three today, left to right, for this player. */
export const settRooms = (g: Game): readonly SettRoom[] => ORDERS[dayRoll(g, ID, ORDERS.length)];
const levelToday = (g: Game): number => SETT_LEVELS.least + dayRoll(g, `${ID}:level`, SETT_LEVELS.span);

export const sett: LandHandler = {
  line(g, def) {
    const spent = doneToday(g, ID);
    return { text: spent ? def.spent! : def.hint, spent };
  },
  acts(g) {
    const rooms = settRooms(g);
    const why = doneToday(g, ID) ? 'Stopped up from inside. Tomorrow.' : wokenAt(g, ID) ? 'Somebody has the tenant out already. Let them settle it first.' : tooStrong(g, levelToday(g));
    return DOORS.map((d, i) => ({ ...d, cost: '', gain: SETT_SIGNS[rooms[i]][dayRoll(g, `${ID}:say:${rooms[i]}`, 3)], ...(why && { why }) }));
  },
  run(g, _def, act, site) {
    const room = settRooms(g)[DOORS.findIndex((d) => d.act === act)];
    if (markFound(g, ID)) g.system("The Three-Door Sett: one door to live behind, one to be looked for behind, and one that is nobody's business.", '#e8d8a8');
    markToday(g, ID);
    if (room === 'tenant') {
      wakeWild(g, 'filchbrock', site.x + 0.5, site.y + 1.5, ID, levelToday(g));
      g.toast('Somebody was in.', '#ffb46a');
    } else if (room === 'empty') g.toast('Dust, and the spider is upset.', '#cccccc');
    else {
      const roll = dayRoll(g, `${ID}:find`, 100);
      const find = SETT_FINDS.find((f) => roll < f.upTo)!;
      give(g, find.id, find.qty);
      g.toast(`Tidy rows of other people's things. You take what nobody will miss: ${goods(find.id, find.qty)}.`, '#9fc6d6');
      g.addFx('heal', site.x + 0.5, site.y + 0.5);
      g.emit('sfx', 'pickup');
    }
    const near = g.remoteOp ? undefined : g.sim.chatter.onlooker(g.p.x, g.p.y);
    if (near) g.sim.chatter.saw('wild.door', near, undefined, { p: g.p.name }, 4, 120);
    return 'door';
  },
};
