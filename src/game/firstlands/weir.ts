// The Withy Weir (docs/design/first-lands.md §2): a stone shuts its gap; from the next Dawn on, fish wait in it. The worked
// example of a `card` place. `places.n.fl_weir`: 0 open, else the count of the Dawn it holds fish from.
import { WEIR_GIVES, WEIR_TAKES } from '../../data/firstlands';
import { DAY_CYCLE_MS } from '../../render/daylight';
import type { Game } from '../game';
import type { LandActRow, LandHandler } from '../firstlands';
import { actCounts, msUntilPart } from '../quests';
import { DAWN_AT } from '../realm/townsfolk';
import { carried, doneToday, give, goods, landNum, markFound, markToday, setLandNum, take } from './common';

const ID = 'fl_weir';
/** How many Dawns the wall clock has seen. */
export const dawnsAt = (wallMs: number): number => Math.floor(wallMs / DAY_CYCLE_MS - DAWN_AT);
const shut = (g: Game) => landNum(g, ID) > 0;
const full = (g: Game) => shut(g) && dawnsAt(g.wallClock()) >= landNum(g, ID);
const minutes = (g: Game) => Math.max(1, Math.ceil(msUntilPart(g.wallClock(), ['Dawn']) / 60_000));
/** (what a quest asks for is never held back by the day, nor by a weir already shut) */
const asked = (g: Game, extra: string) => actCounts(g, 'use', ID, extra);

export const weir: LandHandler = {
  line(g, def) {
    if (full(g)) return { text: 'Full, and thumping. Click to lift the basket', spent: false };
    return shut(g) ? { text: `${def.spent}. Dawn in ${minutes(g)} min`, spent: true } : { text: def.hint, spent: false };
  },
  acts(g) {
    const set: LandActRow = { act: 'stone', label: 'Set a stone', cost: goods(WEIR_TAKES.id, WEIR_TAKES.qty), gain: `${goods(WEIR_GIVES.id, WEIR_GIVES.qty)} from the next Dawn on` };
    if (shut(g) && !asked(g, 'stone')) set.why = 'The gap is shut. One stone is enough.';
    else if (carried(g, WEIR_TAKES.id) < WEIR_TAKES.qty) set.why = `You carry no Fieldstone. Any crag gives it.`;
    const lift: LandActRow = { act: 'lift', label: 'Lift the basket', cost: '', gain: goods(WEIR_GIVES.id, WEIR_GIVES.qty) };
    if (!shut(g)) lift.why = 'The gap stands open. Nothing stays in it.';
    else if (!full(g)) lift.why = `Nothing in it yet. Dawn is in ${minutes(g)} min.`;
    else if (doneToday(g, ID) && !asked(g, 'lift')) lift.why = 'You lifted it today. They will keep.';
    return [set, lift];
  },
  run(g, _def, act, site) {
    const first = markFound(g, ID);
    if (act === 'stone') {
      take(g, WEIR_TAKES.id, WEIR_TAKES.qty);
      if (!shut(g)) setLandNum(g, ID, dawnsAt(g.wallClock()) + 1);
      g.toast(`You set the stone. Come back after Dawn, in ${minutes(g)} min.`, '#9fc6d6');
      if (first) g.system('The Withy Weir: two rows of woven rods across the stream, older than the road. It does the waiting for you.', '#e8d8a8');
    } else {
      setLandNum(g, ID, 0);
      markToday(g, ID);
      give(g, WEIR_GIVES.id, WEIR_GIVES.qty);
      g.toast(`${goods(WEIR_GIVES.id, WEIR_GIVES.qty)} in the basket. The stone has rolled off again.`, '#9fc6d6');
    }
    g.addFx('heal', site.x + 0.5, site.y + 0.5);
    g.emit('sfx', 'pickup');
    return act;
  },
};
