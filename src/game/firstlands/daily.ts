// Ticket A (docs/design/first-lands.md §2, §5): the Back-Load Gauge, the Button Bowl, the Runaway Rows. As weir.ts.
// `places.n.fl_rows`: how many grow (0: ROWS.least), plus OWED from a pull until a seed goes back.
import { BOWL_FINDS, GAUGE_BOON, GAUGE_LOADS, GAUGE_TAKES, ROWS } from '../../data/firstlands';
import { BOONS, MAT } from '../../data/items';
import { refOf } from '../actor';
import type { Game } from '../game';
import type { LandActRow, LandHandler } from '../firstlands';
import { actCounts } from '../quests';
import type { PlaceSite } from '../world';
import { carried, dayRoll, doneToday, give, goods, landNum, markFound, markToday, plateLine, setLandNum, take } from './common';

const GAUGE = 'fl_gauge';
const BOWL = 'fl_bowl';
const ROW = 'fl_rows';
const OWED = 10;

/** (what a quest asks for is never held back by the day) */
const asked = (g: Game, id: string, extra?: string) => actCounts(g, 'use', id, extra);

function done(g: Game, site: PlaceSite) {
  g.addFx('heal', site.x + 0.5, site.y + 0.5);
  if (site.id === BOWL) g.emit('sfx', 'wash');
  else g.emit('sfx', site.id === ROW ? 'pull' : 'pickup');
}

const weighed = (g: Game) => doneToday(g, GAUGE) && !asked(g, GAUGE, 'load');

// acts 'load10' and 'load20', both counted as the extra 'load'
export const gauge: LandHandler = {
  line: (g, def) => (weighed(g) ? { text: def.spent!, spent: true } : { text: def.hint, spent: false }),
  acts: (g) =>
    GAUGE_LOADS.map(({ act, qty, dur }, i) => {
      const row: LandActRow = { act, label: i ? 'Leave a double load' : 'Leave a load', cost: goods(GAUGE_TAKES, qty), gain: `${BOONS[GAUGE_BOON].name}: walk ${BOONS[GAUGE_BOON].buff.value}% faster, ${dur / 60} minutes` };
      if (weighed(g)) row.why = 'Your back is light already.';
      else if (carried(g, GAUGE_TAKES) < qty) row.why = `Not a load yet. The notch says ${i ? 'twenty' : 'ten'}.`;
      return row;
    }),
  run(g, _def, act, site) {
    const { qty, dur } = GAUGE_LOADS.find((l) => l.act === act)!;
    const boon = BOONS[GAUGE_BOON];
    markFound(g, GAUGE);
    markToday(g, GAUGE);
    take(g, GAUGE_TAKES, qty);
    // a fresh boon replaces the old, as a place's (places.ts)
    g.p.tonics = (g.p.tonics ?? []).filter((t) => t.id !== GAUGE_BOON);
    g.p.tonics.push({ id: GAUGE_BOON, until: g.now + dur });
    g.recalc();
    g.float(g.p.x, g.p.y - 1, boon.name, boon.color, true);
    g.toast(`You leave the load in the notch. ${boon.name}: +${boon.buff.value}% walking for ${dur / 60} minutes.`, boon.color);
    g.emit('equip');
    done(g, site);
    return 'load';
  },
};

/** Nothing left to do at the bowl today. */
const washed = (g: Game) => doneToday(g, BOWL) && !asked(g, BOWL);

// act 'wash', a plain use
export const bowl: LandHandler = {
  line: (g, def) => (washed(g) ? { text: def.spent!, spent: true } : { text: plateLine(g, def), spent: false }),
  acts(g) {
    const row: LandActRow = { act: 'wash', label: 'Wash it', cost: '', gain: 'Something somebody lost' };
    if (washed(g)) row.why = 'Clean, for now.';
    else if (doneToday(g, BOWL)) row.gain = 'Nothing more today';
    return [row];
  },
  run(g, _def, _act, site) {
    markFound(g, BOWL);
    // (washed today already, and a quest asks for it: it counts, and gives nothing more)
    if (doneToday(g, BOWL)) {
      g.toast('Clean already. You go round it once more.', '#9fc6d6');
      done(g, site);
      return undefined;
    }
    markToday(g, BOWL);
    const roll = dayRoll(g, BOWL, 100);
    const { id, qty } = BOWL_FINDS.find((f) => roll < f.upTo)!;
    const n = qty[0] + dayRoll(g, `${BOWL}:qty`, qty[1] - qty[0] + 1);
    if (id) give(g, id, n);
    else {
      g.credit(refOf(g), n, 'firstlands');
      g.ledger('in', 'firstlands', n);
    }
    g.toast(`Under the silt: ${id ? goods(id, n) : `${n} gold`}.`, '#9fc6d6');
    done(g, site);
    return undefined;
  },
};

const owed = (g: Game) => landNum(g, ROW) >= OWED;
/** What the next pull gives: a pull with no seed put back falls to the least. */
const growing = (g: Game) => (owed(g) ? ROWS.least : landNum(g, ROW) || ROWS.least);
/** How many to draw in the row: what was pulled today and what grows, never the owed mark (render/firstlands.ts). */
export const rowsShown = (g: Game): number => (seedDue(g) ? landNum(g, ROW) - OWED : growing(g));
const pulled = (g: Game) => doneToday(g, ROW) && !asked(g, ROW, 'pull');
/** A seed can go back the day of the pull, once. */
const seedDue = (g: Game) => owed(g) && doneToday(g, ROW);

// acts 'pull' and 'seed', each its own extra
export const rows: LandHandler = {
  line(g, def) {
    if (!pulled(g)) return { text: plateLine(g, def), spent: false };
    if (seedDue(g) && carried(g, ROWS.seed) > 0) return { text: 'Put a seed back. Click to plant one', spent: false };
    return { text: def.spent!, spent: true };
  },
  acts(g) {
    const pull: LandActRow = { act: 'pull', label: 'Pull some', cost: '', gain: goods(ROWS.crop, growing(g)) };
    if (pulled(g)) pull.why = 'You pulled some today. Leave it to grow.';
    const next = Math.min(ROWS.most, (owed(g) ? landNum(g, ROW) - OWED : growing(g)) + 1);
    const seed: LandActRow = { act: 'seed', label: 'Put a seed back', cost: goods(ROWS.seed, 1), gain: `${goods(ROWS.crop, next)} to pull tomorrow` };
    if (!seedDue(g)) seed.why = doneToday(g, ROW) ? 'One seed is enough. It will keep.' : 'Pull some first. The seed goes where they came up.';
    else if (carried(g, ROWS.seed) < 1) seed.why = `You carry no ${MAT[ROWS.seed].name}.`;
    return [pull, seed];
  },
  run(g, _def, act, site) {
    markFound(g, ROW);
    if (act === 'pull') {
      const n = growing(g);
      setLandNum(g, ROW, n + OWED);
      markToday(g, ROW);
      give(g, ROWS.crop, n);
      g.toast(`You pull ${goods(ROWS.crop, n)}. The row has gaps in it now.`, '#9fc6d6');
    } else {
      take(g, ROWS.seed, 1);
      setLandNum(g, ROW, Math.min(ROWS.most, landNum(g, ROW) - OWED + 1));
      g.toast('You put a seed back. There will be more tomorrow.', '#9fc6d6');
    }
    done(g, site);
    return act;
  },
};
