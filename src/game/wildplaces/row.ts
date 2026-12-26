// The Miscounted Row (docs/design/wild2.md, release 2): seven cairns where the map has six. One of them is no cairn, and
// what is to be seen on it says so; which one is the player's own for the day. One hand on a cairn a realm day.
import { ROW_COUNT, ROW_LEVELS, ROW_WORN } from '../../data/wildlands';
import type { LandHandler } from '../firstlands';
import { dayRoll, doneToday, markFound, markToday } from '../firstlands/common';
import type { Game } from '../game';
import { tooStrong, wakeWild, wokenAt } from '../wild/wake';

const ID = 'wl_row';
const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
/** What is to be seen on the one that is no cairn, and on those that are. */
export const ROW_ODD = ['Green on its south side', 'No moss at all. Dry, on a wet morning', 'The grass before it is pressed flat, in two places'] as const;
export const ROW_PLAIN = ['Green on its north side', 'Moss to the knee, all of it old', 'Lichen, and a snail', 'Somebody has added a pebble'] as const;
/** Tiles between the middles of two cairns, as the picture has them (render/wildlands.ts). */
export const ROW_STEP = 0.6875;

/** Which of the seven is no cairn today, for this player (0 to 6, from the left). */
export const oddCairn = (g: Game): number => dayRoll(g, ID, ROW_COUNT);
const levelToday = (g: Game): number => ROW_LEVELS.least + dayRoll(g, `${ID}:level`, ROW_LEVELS.span);

export const cairnRow: LandHandler = {
  line(g, def) {
    const spent = doneToday(g, ID);
    return { text: spent ? def.spent! : def.hint, spent };
  },
  acts(g) {
    const odd = oddCairn(g);
    const why = doneToday(g, ID) ? 'Six. You counted twice.' : wokenAt(g, ID) ? 'One of them is up already. Let that be settled first.' : tooStrong(g, levelToday(g));
    return NTH.map((nth, i) => ({
      act: `cairn${i + 1}`,
      label: `The ${nth} cairn`,
      cost: '',
      gain: i === odd ? ROW_ODD[dayRoll(g, `${ID}:how`, ROW_ODD.length)] : ROW_PLAIN[dayRoll(g, `${ID}:say:${i}`, ROW_PLAIN.length)],
      ...(why && { why }),
    }));
  },
  run(g, _def, act, site) {
    if (markFound(g, ID)) g.system('The Miscounted Row: the map-makers put down six. They were good map-makers.', '#e8d8a8');
    const odd = oddCairn(g);
    markToday(g, ID);
    if (act === `cairn${odd + 1}`) {
      wakeWild(g, 'cairnback', site.x + 0.5 + (odd - 3) * ROW_STEP, site.y + 1.4, ID, levelToday(g), ROW_WORN);
      g.toast('The cairn says a short word and gets up.', '#ffb46a');
    } else g.toast('A cairn. It was a cairn all along. Behind you, something settles.', '#cccccc');
    const near = g.remoteOp ? undefined : g.sim.chatter.onlooker(g.p.x, g.p.y);
    if (near) g.sim.chatter.saw('wild.count', near, undefined, { p: g.p.name }, 4, 120);
    return 'count';
  },
};
