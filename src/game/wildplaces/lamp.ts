// The Wreckers' Lamp (docs/design/wild2.md §4.2): a lamp hung to look like a harbour. Lit at Night with Pitchwood; from the
// next Dawn on there is flotsam on the shingle. Once a realm day; left for a week it holds one night's and no more.
// `places.n.wl_lamp`: 0 cold, else the count of the Dawn it holds from.
import type { LandDef } from '../../data/lands';
import { LAMP_BURNS, LAMP_FINDS } from '../../data/wildlands';
import type { LandActRow, LandHandler } from '../firstlands';
import { carried, dayRoll, doneToday, give, goods, landNum, markFound, markToday, setLandNum, take } from '../firstlands/common';
import { dawnsAt } from '../firstlands/weir';
import type { Game } from '../game';
import { actCounts, msUntilPart } from '../quests';

const ID = 'wl_lamp';
const lit = (g: Game) => landNum(g, ID) > 0;
const washedUp = (g: Game) => lit(g) && dawnsAt(g.wallClock()) >= landNum(g, ID);
const minutes = (g: Game, part: 'Dawn' | 'Night') => Math.max(1, Math.ceil(msUntilPart(g.wallClock(), [part]) / 60_000));
/** (what a quest asks for is never held back by the day, nor by a lamp already lit) */
const asked = (g: Game, extra: string) => actCounts(g, 'use', ID, extra);
const burning = (g: Game, def: LandDef) => `${def.spent} (${minutes(g, 'Dawn')} min)`;

export const lamp: LandHandler = {
  line(g, def) {
    if (washedUp(g)) return { text: 'Something is in. Click to search the shingle', spent: false };
    return lit(g) ? { text: burning(g, def), spent: true } : { text: def.hint, spent: false };
  },
  acts(g) {
    const light: LandActRow = { act: 'light', label: 'Light the lamp', cost: goods(LAMP_BURNS.id, LAMP_BURNS.qty), gain: 'What comes in by Dawn' };
    if (lit(g) && !asked(g, 'light')) light.why = 'It is lit.';
    else if (msUntilPart(g.wallClock(), ['Night']) > 0) light.why = `By daylight it is only a lamp. Night is in ${minutes(g, 'Night')} min.`;
    else if (carried(g, LAMP_BURNS.id) < LAMP_BURNS.qty) light.why = `It burns Pitchwood, ${LAMP_BURNS.qty} a night. You carry too little.`;
    const gather: LandActRow = { act: 'gather', label: 'Search the shingle', cost: '', gain: 'Whatever the sea believed' };
    if (!lit(g)) gather.why = 'The lamp is cold. Nothing was called in.';
    else if (!washedUp(g)) gather.why = `Nothing yet. Dawn is in ${minutes(g, 'Dawn')} min.`;
    else if (doneToday(g, ID) && !asked(g, 'gather')) gather.why = 'You searched it today. The rest will keep.';
    return [light, gather];
  },
  run(g, def, act, site) {
    if (markFound(g, ID)) g.system("The Wreckers' Lamp: hung to look like a harbour, by people who wanted what the ships had. The ships have learned. The sea still falls for it.", '#e8d8a8');
    if (act === 'light') {
      take(g, LAMP_BURNS.id, LAMP_BURNS.qty);
      // (lit already: it holds from the Dawn it held from)
      if (!lit(g)) setLandNum(g, ID, dawnsAt(g.wallClock()) + 1);
      g.toast(`${burning(g, def)}.`, '#9fc6d6');
      const near = g.remoteOp ? undefined : g.sim.chatter.onlooker(g.p.x, g.p.y);
      if (near) g.sim.chatter.saw('wild.lit', near, undefined, { p: g.p.name }, 4, 120);
    } else {
      setLandNum(g, ID, 0);
      markToday(g, ID);
      const roll = dayRoll(g, ID, 100);
      const find = LAMP_FINDS.find((f) => roll < f.upTo)!;
      give(g, find.id, find.qty);
      g.toast(`Up on the shingle, and nobody drowned for it: ${goods(find.id, find.qty)}.`, '#9fc6d6');
    }
    g.addFx('heal', site.x + 0.5, site.y + 0.5);
    g.emit('sfx', 'pickup');
    return act;
  },
};
