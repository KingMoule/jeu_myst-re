/**
 * What the fourth wave does to the prices it should and should not move (docs/design/items2.md §5.7): motes hold 85% of
 * what they were, base ores and herbs lose 5% at most, three rare catches rise. A few seeds, some days of catch-up; run it
 * twice and lay the two beside each other:
 *   npx vite-node scripts/motebench.ts [--before] [--from 1] [--seeds 3] [--hours 48]
 */
import './lib/nowave4';
import { ITEMS } from '../src/data/itembook';
import { MAT } from '../src/data/items';
import { CURIO_IDS } from '../src/data/lore';
import { UNPICK_LINES } from '../src/data/namesaid';
import { Game } from '../src/game/game';
import { avgPrice } from '../src/game/market';
import { newGame } from '../src/game/save';

const opt = (k: string, d: number) => (process.argv.includes(`--${k}`) ? Number(process.argv[process.argv.indexOf(`--${k}`) + 1]) : d);
const from = opt('from', 1);
const seeds = opt('seeds', 3);
const hours = opt('hours', 48);
const WATCH = ['mote_faint', 'mote_bright', 'mote_radiant', 'ore_copper', 'ore_iron', 'ore_cobalt', 'ore_star', 'herb_dawnpetal', 'herb_rimebell', 'log_ash', 'trap_lanternmusk', 'trap_ashtail', 'trap_hushfeather'];
const NEW = ITEMS.filter((e) => ['ore_ochre', 'ore_lead', 'ore_vitriol', 'ore_skyslag', 'dew_rimebell', 'charm_motelamp', 'charm_bluelamp', 'charm_longlamp', 'tool_dressedfly', 'tool_loupe'].includes(e.id)).map((e) => e.id);
const rows: Record<string, number[]> = {};
const add = (k: string, v: number) => (rows[k] ??= []).push(v);
for (let s = from; s < from + seeds; s++) {
  const g = new Game(newGame('Bench', s), s);
  let unpicked = 0;
  const say = g.sim.sayNamed.bind(g.sim);
  g.sim.sayNamed = (a, lines, slots) => void ((unpicked += lines === UNPICK_LINES ? 1 : 0), say(a, lines, slots));
  g.sim.catchUp(24 * 3600);
  for (let h = 0; h < hours; h += 6) {
    g.sim.catchUp(6 * 3600);
    for (const id of [...WATCH, ...NEW]) add(id, avgPrice(g.s.market, id, g.now, 6 * 3600) / MAT[id].baseValue);
    add('a curio (mean)', CURIO_IDS.reduce((x, id) => x + avgPrice(g.s.market, id, g.now, 6 * 3600) / MAT[id].baseValue, 0) / CURIO_IDS.length);
  }
  const made = g.s.tele?.b.crafts ?? {};
  for (const id of ['ench_condense_bright', 'ench_condense_radiant', 'ench_motelamp', 'ench_bluelamp', 'ench_longlamp']) add(`made: ${id}`, made[id] ?? 0);
  add('curios unpicked', unpicked);
  add('gold of the adventurers', g.s.agents.reduce((x, a) => x + a.gold, 0) / g.s.agents.length);
}
for (const [k, v] of Object.entries(rows)) console.log(`${k.padEnd(26)} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(3)}`);
