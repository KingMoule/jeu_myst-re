import { describe, expect, it } from 'vitest';
import { AIM_WEAR, LATE_IDS, MORE_IDS, NODE_AIMS, AIM_IDS } from '../src/data/aims';
import { CLAYS, SEEDPOT_CROPS, WARES, WARE, WARE_ROWS, type Ware } from '../src/data/kiln';
import { MAT, MATERIALS, NODE_DEFS, type MaterialDef } from '../src/data/items';
import { AIM_RECIPES, KILN_RECIPES, RECIPES } from '../src/data/recipes';
import { POT_TAKES } from '../src/data/townsfolk';
import { BOOK_IDS } from '../src/data/itembook';
import { KIT_IDS } from '../src/game/repair';
import { vendorFloor } from '../src/game/sim';
import { WAREUSED } from '../src/data/names';
import { MARKET_GROUPS } from '../src/ui/marketgroups';

// Ticket 1.1: docs/design/skills-next.md §5. Tables 3.3 and 4.

const ALL_ROWS = [...RECIPES, ...KILN_RECIPES, ...AIM_RECIPES];
/** Base value of `qty` of a material. */
const worth = (id: string, qty: number): number => MAT[id].baseValue * qty;
/** The plan's cost of one ware (3.3): true, plain, banked. The vendor pays 35% of worth. */
const COSTS: Record<string, readonly [number, number, number]> = {
  ware_flask: [3.6, 4.5, 4.0],
  ware_crock: [5.2, 6.5, 6.0],
  ware_crucible: [5.2, 6.5, 6.0],
  ware_flask_glazed: [12.0, 15.0, 14.5],
  ware_crucible_blue: [16.4, 20.5, 20.0],
  ware_sinker: [3.6, 4.5, 4.0],
  ware_seedpot: [6.0, 7.5, 7.0],
  ware_crock_stone: [15.6, 19.5, 19.0],
};
/** The same by the plan's sum, for the wares of the item book, which are in no table of it: clay and fuel over ten pieces, over eight, and half a coin less. */
const FUEL: Record<string, number> = { cherry: 20, orange: 28, straw: 36 };
const costOf = (w: Ware): [number, number, number] => {
  const all = FUEL[w.colour] + w.clay.reduce((s, c) => s + worth(c.id, c.qty), 0);
  return [all / 10, all / 8, all / 8 - 0.5];
};

describe('kilndata', () => {
  it('ids are unique, LATE_IDS stand last in MATERIALS, and each good has a source and a use', () => {
    const ids = MATERIALS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(MATERIALS.slice(-LATE_IDS.length).map((m) => m.id)).toEqual(LATE_IDS);
    const made = new Set<string>([
      ...ALL_ROWS.map((r) => r.outMat?.id).filter((x): x is string => !!x),
      ...NODE_AIMS.map((a) => a.id),
      ...WARES.map((w) => w.id),
      ...Object.keys(CLAYS),
    ]);
    const used = new Set<string>([
      ...ALL_ROWS.flatMap((r) => r.inputs.map((i) => i.id)),
      ...WARES.flatMap((w) => w.clay.map((c) => c.id)),
      ...POT_TAKES,
      ...KIT_IDS,
      ...WARE_ROWS.map((w) => w.ware),
      ...NODE_AIMS.flatMap((a) => a.gear ?? []),
      'ware_seedpot', // farming.ts plant, sim.ts doFarm
    ]);
    // (the item book's goods come off beasts and bosses too: tests/itemrules.test.ts asks both of every good in the game)
    for (const m of MATERIALS.filter((x) => LATE_IDS.includes(x.id) && !BOOK_IDS.includes(x.id)) as MaterialDef[]) {
      const usable = used.has(m.id) || !!m.edge || !!m.mend || !!m.heal || !!m.buff;
      expect(made.has(m.id), `source of ${m.id}`).toBe(true);
      expect(usable, `use of ${m.id}`).toBe(true);
    }
  });

  // the draughts and the bars trade at the vendor's price most days, a third of their worth: a ware worth more than it
  // wins there finds no buyer (3.2's finding); 0.9 is what a buyer pays at most (kilnfolk.ts)
  it('a ware is worth no more than 90% of the extra its row wins when what it makes sells at the vendor\'s price', () => {
    for (const { ware, plain, row } of WARE_ROWS) {
      const r = KILN_RECIPES.find((x) => x.id === row)!;
      const p = RECIPES.find((x) => x.id === plain)!;
      const main = r.inputs.find((i) => i.id !== ware)!;
      expect(p.inputs[0].id, row).toBe(main.id);
      const scale = main.qty / p.inputs[0].qty;
      const extra = vendorFloor(r.outMat!.id) * (r.outMat!.qty - p.outMat!.qty * scale);
      expect(MAT[ware].baseValue, ware).toBeLessThanOrEqual(0.9 * extra);
    }
  });

  it('every row that uses an aim up makes at least 1.1 times what goes in', () => {
    for (const r of AIM_RECIPES) {
      const out = worth(r.outMat!.id, r.outMat!.qty);
      const inn = r.inputs.reduce((s, i) => s + worth(i.id, i.qty), 0);
      expect(out, r.id).toBeGreaterThanOrEqual(1.1 * inn);
    }
  });

  it('every ware costs less than its worth to fire, plain or banked, and the vendor pays less than that cost', () => {
    for (const w of WARES) {
      const cost = costOf(w);
      if (!BOOK_IDS.includes(w.id)) COSTS[w.id].forEach((c, i) => expect(cost[i], w.id).toBeCloseTo(c, 5));
      for (const c of cost) expect(c, w.id).toBeLessThan(MAT[w.id].baseValue);
      expect(0.35 * MAT[w.id].baseValue, w.id).toBeLessThan(Math.min(...cost));
      expect(WARE[w.id]).toBe(w);
    }
  });

  it('every aim is of a node that exists, at or above its level, and yields its own id', () => {
    for (const a of NODE_AIMS) {
      const node = NODE_DEFS.find((n) => n.id === a.node);
      expect(node, a.id).toBeDefined();
      expect(a.level, a.id).toBeGreaterThanOrEqual(node!.level);
      expect(MAT[a.id], a.id).toBeDefined();
      expect([...AIM_IDS, ...MORE_IDS].includes(a.id), a.id).toBe(true);
      if (a.gear) expect(WARE[a.gear], a.gear).toBeDefined();
    }
  });

  it('every late good stands in one market group; kit_mend_0 is last in KIT_IDS and kitFor never prefers it', () => {
    const listed = MARKET_GROUPS.flatMap(([, ids]) => ids);
    for (const id of LATE_IDS) expect(listed.filter((x) => x === id).length, id).toBe(1);
    expect(KIT_IDS[KIT_IDS.length - 1]).toBe('kit_mend_0');
    // kitFor keeps the first kit that wins strictly: kit_mend_0 ties kit_mend_3 on 'arms' and comes later.
    expect(MAT.kit_mend_0.mend!.best).toBe(MAT.kit_mend_3.mend!.best);
  });

  it('the lines of a ware used up: eight, each short enough with the longest name, none twice', () => {
    const lines = [...WAREUSED.any, ...WAREUSED.flask];
    expect(new Set(lines).size).toBe(8);
    const names = WARE_ROWS.map((w) => MAT[w.ware].name.toLowerCase());
    for (const l of lines) for (const n of names) expect(l.split('{ware}').join(n).length, l).toBeLessThanOrEqual(90);
  });

  it('the pot takes the aims\' fish and their dishes', () => {
    expect(POT_TAKES.slice(-9)).toEqual(['fish_perch', 'fish_bream', 'food_perch', 'food_bream', 'fish_eel', 'fish_barbel', 'food_eelcrock', 'food_barbel', 'food_breamcrock']);
  });

  it('a sinker and a seedpot are worth no more than what they win at the vendor\'s prices', () => {
    for (const a of NODE_AIMS.filter((x) => x.gear)) {
      const node = NODE_DEFS.find((n) => n.id === a.node)!;
      const more = vendorFloor(a.id) - (vendorFloor(node.yields) * a.time) / node.time;
      expect(MAT[a.gear!].baseValue, a.id).toBeLessThanOrEqual((0.9 * more) / AIM_WEAR);
    }
    // (moonbarley's growers; hearthroot's buy one when their root is dear)
    expect(MAT.ware_seedpot.baseValue).toBeLessThanOrEqual(0.9 * SEEDPOT_CROPS * vendorFloor('crop_moonbarley'));
  });

  it('an aim that wants gear is a reason to change, never a must: xp and worth a second within a third of the best without', () => {
    const at = (x: { xp: number; time: number }) => x.xp / x.time;
    const worthAt = (x: { id: string; time: number }) => MAT[x.id].baseValue / x.time;
    for (const a of NODE_AIMS.filter((x) => x.gear)) {
      const others = NODE_AIMS.filter((x) => !x.gear && x.level <= a.level + 1);
      expect(at(a), a.id).toBeLessThanOrEqual(1.34 * Math.max(...others.map(at)));
      expect(worthAt(a) - (AIM_WEAR * MAT[a.gear!].baseValue) / a.time, a.id).toBeLessThanOrEqual(1.34 * Math.max(...others.map(worthAt)));
    }
  });
});
