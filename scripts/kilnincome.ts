// What an hour at the kiln earns beside two older crafts (docs/design/skills-next.md §3.8), at worth and at the prices
// the realm really pays. Everything by one's own hand, no walking, no gear; the player has level L in every skill used.
//   npx vite-node scripts/kilnincome.ts [price=x,price=x ...]   e.g. pot_heal_1=5.3,bar_copper=4.8
import { BANK_SECS, CLAYS, KILN_TRUE, WARES, type ClayId } from '../src/data/kiln';
import { MAT, NODE_DEFS } from '../src/data/items';
import { NODE_AIMS } from '../src/data/aims';
import { RECIPE } from '../src/data/recipes';

const real: Record<string, number> = Object.fromEntries((process.argv[2] ?? '').split(',').filter(Boolean).map((x) => [x.split('=')[0], Number(x.split('=')[1])]));
const cut = (time: number, over: number) => time * (1 - Math.min(0.45, Math.max(0, over) * 0.012));
/** Seconds of the hand for one of a good, from the ground. */
function hand(id: string, L: number): number {
  const clay = CLAYS[id as ClayId];
  if (clay) return cut(clay.time, L - clay.level);
  const node = NODE_DEFS.find((n) => n.yields === id) ?? NODE_AIMS.find((a) => a.id === id)!;
  return cut(node.time, L - node.level);
}
const craftSecs = (r: { time: number; level: number }, L: number) => r.time * Math.max(0.5, 1 - (L - r.level) * 0.01);
const at = (id: string, today: boolean) => (today ? (real[id] ?? MAT[id].baseValue) : MAT[id].baseValue);
/** Seconds a warm kiln takes to true-fire a colour on pine (§3.2, start 22 to 50), and the logs it burns. */
const TEND = { cherry: { secs: 45, logs: 4 }, orange: { secs: 65, logs: 6 }, straw: { secs: 85, logs: 8 } };

for (const L of [10, 30, 50]) {
  const row = (name: string, secs: number, id: string, n: number, more = '') =>
    console.log(`${String(L).padEnd(3)} ${name.padEnd(34)} ${Math.round((3600 / secs) * n * at(id, false))} at worth, ${Math.round((3600 / secs) * n * at(id, true))} at today's prices${more}`);
  for (const id of ['smelt_1', 'smelt_2', 'smelt_3', 'smelt_4', 'brew_heal_1', 'brew_heal_2', 'brew_heal_3', 'brew_heal_4', 'mason_block_1', 'mason_block_2']) {
    const r = RECIPE[id];
    if (r.level <= L) row(id, craftSecs(r, L) + r.inputs.reduce((s, i) => s + i.qty * hand(i.id, L), 0), r.outMat!.id, r.outMat!.qty);
  }
  for (const w of WARES) {
    if (w.level > L) continue;
    const clay = w.clay.reduce((s, c) => s + c.qty * hand(c.id, L), 0);
    const t = TEND[w.colour];
    row(`${w.id} tended true`, clay + t.logs * hand('log_pine', L) + t.secs, w.id, KILN_TRUE);
    const busy = clay + w.bank * hand('log_pine', L);
    // (banked batches fire one after another: more places are a longer absence, not more ware an hour)
    row(`${w.id} banked`, Math.max(busy, BANK_SECS), w.id, KILN_TRUE, `, the hands busy ${Math.round((100 * busy) / BANK_SECS)}% of it`);
  }
}
