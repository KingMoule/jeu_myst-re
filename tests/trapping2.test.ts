import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { MAT } from '../src/data/items';
import { RECIPE, RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { BAIT, BAITS, SNARE_CAP, SNARE_KIT, SNARE_KITS, TRAP_TIERS } from '../src/data/trapping';
import { addMat, countMat } from '../src/game/inventory';
import { agentTrapLine, rollCatches, snareCap, snareCatches, snareViews, tendWarren } from '../src/game/trapping';
import type { SnareState } from '../src/game/state';
import type { Warren } from '../src/game/world';

const SEED = 2207;
const T0 = 1_800_000_000_000;
const t1 = TRAP_TIERS[0];

function standAt(g: Game, w: Warren) {
  const ap = g.world.approachTile(w.x, w.y, w.x, w.y + 1)!;
  g.p.x = ap[0] + 0.5;
  g.p.y = ap[1] + 0.5;
  g.path = [];
}
function fresh() {
  const g = new Game(newGame('T', SEED), SEED);
  const w = g.world.warrens.filter((x) => x.tier === 1)[0];
  standAt(g, w);
  return { g, w };
}

describe('trapping 2.0', () => {
  it('defines snare kits, bait and rare goods, each made and used by a recipe', () => {
    for (const k of SNARE_KITS) {
      expect(MAT[k.id]).toBeTruthy();
      expect(RECIPES.some((r) => r.outMat?.id === k.id && r.station === 'workbench')).toBe(true);
      expect(k.speed).toBeGreaterThan(1);
      expect(k.cap).toBeGreaterThan(SNARE_CAP);
    }
    for (const b of BAITS) expect(RECIPES.some((r) => r.outMat?.id === b.id && r.station === 'hearth')).toBe(true);
    // hearthroot is the base of every bait
    expect(RECIPE.cook_rootmash.inputs.some((i) => i.id === 'crop_hearthroot')).toBe(true);
    for (const t of TRAP_TIERS) {
      expect(MAT[t.rareGood].baseValue).toBeGreaterThan(MAT[t.good].baseValue * 4);
      expect(RECIPES.some((r) => r.inputs.some((i) => i.id === t.rareGood))).toBe(true);
    }
    // every new product is worth more than its inputs at base value
    for (const id of ['wood_snare_braided', 'wood_snare_sinew', 'wood_snare_emberwire', 'cook_rootmash', 'cook_pepperlure', 'brew_tracker', 'brew_hushwing']) {
      const r = RECIPE[id];
      const cost = r.inputs.reduce((s, i) => s + MAT[i.id].baseValue * i.qty, 0);
      expect(MAT[r.outMat!.id].baseValue * r.outMat!.qty).toBeGreaterThan(cost);
    }
  });

  it('crafts a braided snare at the workbench', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.xp.woodcraft = xpForLevel(6);
    const st = g.world.station('workbench');
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
    addMat(g.p.inv, 'plank_pine', 1);
    addMat(g.p.inv, 'trap_quill', 3);
    g.craftStart('wood_snare_braided', 1);
    for (let i = 0; i < 200 && g.action; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'snare_braided')).toBe(1);
  });

  it('setting a snare uses the best kit carried: faster fill, bigger cap, wears back to plain', () => {
    const { g, w } = fresh();
    addMat(g.p.inv, 'snare_braided', 2);
    addMat(g.p.inv, 'snare_sinew', 1);
    expect(tendWarren(g, w.i, T0)).toBe('set');
    const s = g.p.snares![0];
    expect(s.k).toBe('snare_sinew');
    expect(countMat(g.p.inv, 'snare_sinew')).toBe(0);
    expect(countMat(g.p.inv, 'snare_braided')).toBe(2);
    const plain: SnareState = { w: w.i, at: T0 };
    const at = T0 + t1.every * 3 * 1000;
    expect(snareCatches(plain, t1, at)).toBe(3);
    expect(snareCatches(s, t1, at)).toBe(4); // 3 * 1.4
    expect(snareCatches(s, t1, T0 + 1e12)).toBe(SNARE_KIT.snare_sinew.cap);
    expect(snareViews(g, T0 + 1e12)[0].full).toBe(true);
    // collect a full snare: wear is spent; a nearly worn kit becomes a plain snare
    s.u = 3;
    expect(tendWarren(g, w.i, T0 + 1e12)).toBe('collect');
    expect(s.k).toBeUndefined();
    expect(snareCap(s)).toBe(SNARE_CAP);
    expect(g.p.snares!.length).toBe(1);
  });

  it('lifting an untouched kit packs it away again', () => {
    const { g, w } = fresh();
    addMat(g.p.inv, 'snare_braided', 1);
    tendWarren(g, w.i, T0);
    expect(countMat(g.p.inv, 'snare_braided')).toBe(0);
    expect(tendWarren(g, w.i, T0 + 1000)).toBe('lift');
    expect(countMat(g.p.inv, 'snare_braided')).toBe(1);
  });

  it('bait is loaded on set, spent per catch, and re-loaded from the bags', () => {
    const { g, w } = fresh();
    addMat(g.p.inv, 'bait_rootmash', 2);
    tendWarren(g, w.i, T0);
    const s = g.p.snares![0];
    expect(s.b).toBe('bait_rootmash');
    expect(s.bn).toBe(BAIT.bait_rootmash.catches);
    expect(countMat(g.p.inv, 'bait_rootmash')).toBe(1);
    // collect 5 catches: the 4 baited are spent, then a fresh portion goes in
    expect(tendWarren(g, w.i, T0 + t1.every * 5 * 1000 + 10)).toBe('collect');
    expect(s.b).toBe('bait_rootmash');
    expect(s.bn).toBe(BAIT.bait_rootmash.catches);
    expect(countMat(g.p.inv, 'bait_rootmash')).toBe(0);
  });

  it('bait and kits make rare critters likelier (seeded)', () => {
    const count = (s: SnareState) => {
      const r = new RNG(99);
      let rare = 0;
      let qty = 0;
      for (let i = 0; i < 400; i++) {
        if (s.b) s.bn = 1e6;
        if (s.k) s.u = 1e6;
        const o = rollCatches(s, t1, 10, 1, r);
        rare += o.rare;
        qty += o.qty;
      }
      return { rare, qty };
    };
    const plain = count({ w: 0, at: 0 });
    const baited = count({ w: 0, at: 0, k: 'snare_emberwire', b: 'bait_pepperlure', bn: 1 });
    expect(plain.rare).toBeGreaterThan(20);
    expect(plain.rare).toBeLessThan(160);
    expect(baited.rare).toBeGreaterThan(plain.rare * 4);
    expect(baited.qty / (4000 - baited.rare)).toBeGreaterThan(plain.qty / (4000 - plain.rare)); // extra goods
  });

  it('a rare critter in the player snare gives its rare good', () => {
    const { g, w } = fresh();
    tendWarren(g, w.i, T0);
    g.r.next = () => 0; // every roll lands: all rare
    expect(tendWarren(g, w.i, T0 + t1.every * 2 * 1000 + 10)).toBe('collect');
    expect(countMat(g.p.inv, t1.rareGood)).toBe(2);
  });

  it('kit snares keep filling offline and survive save/load', () => {
    const { g, w } = fresh();
    addMat(g.p.inv, 'snare_emberwire', 1);
    addMat(g.p.inv, 'bait_pepperlure', 1);
    tendWarren(g, w.i);
    const saved = JSON.parse(JSON.stringify(g.s));
    saved.player.snares[0].at -= 7 * 86400_000;
    const g2 = new Game(migrate(saved), SEED);
    const s = g2.p.snares![0];
    expect(s).toMatchObject({ k: 'snare_emberwire', u: SNARE_KIT.snare_emberwire.uses, b: 'bait_pepperlure', bn: BAIT.bait_pepperlure.catches });
    expect(snareViews(g2)[0].catches).toBe(SNARE_KIT.snare_emberwire.cap);
    standAt(g2, w);
    expect(tendWarren(g2, w.i)).toBe('collect');
    expect(countMat(g2.p.inv, 'trap_quill') + countMat(g2.p.inv, 'trap_silverquill')).toBeGreaterThanOrEqual(SNARE_KIT.snare_emberwire.cap / 2);
    expect(s.u).toBe(SNARE_KIT.snare_emberwire.uses - SNARE_KIT.snare_emberwire.cap);
  });

  it('repairs damaged kit and bait fields on load', () => {
    const bad: any = JSON.parse(JSON.stringify(newGame('Bad')));
    bad.player.snares = [
      { w: 0, at: 5, k: 'snare_nope', u: 3, b: 'bait_rootmash', bn: 'x' },
      { w: 1, at: 5, k: 'snare_braided', u: 9999.2, b: 'bait_pepperlure', bn: 2.5 },
      { w: 2, at: 5, k: 'snare_sinew', u: -1 },
    ];
    const s = migrate(bad);
    expect(s.player.snares).toEqual([
      { w: 0, at: 5 },
      { w: 1, at: 5, k: 'snare_braided', u: SNARE_KIT.snare_braided.uses, b: 'bait_pepperlure', bn: 3 },
      { w: 2, at: 5 },
    ]);
  });

  it('adventurers use kits and bait on their trap lines', () => {
    const bag: Record<string, number> = { snare_sinew: 1, bait_rootmash: 5 };
    const r = new RNG(7);
    let rare = 0;
    let qty = 0;
    for (let i = 0; i < 40; i++) {
      const y = agentTrapLine(bag, 20, 120, r);
      rare += y.rare;
      qty += y.qty;
    }
    expect(bag.snare_sinew ?? 0).toBe(0); // worn out over 80 minutes
    expect(bag.bait_rootmash ?? 0).toBe(0);
    expect(qty).toBeGreaterThan(100);
    expect(bag.trap_mirevole).toBe(qty);
    expect(rare).toBeGreaterThan(0);
  });

  it('the simulated market trades snare kits, bait and rare goods', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.sim.catchUp(12 * 3600);
    const m = g.s.market;
    const seen = (id: string) => (m.history[id]?.length ?? 0) > 0 || m.orders.some((o) => o.mat === id) || g.s.agents.some((a) => (a.bag[id] ?? 0) > 0);
    expect(SNARE_KITS.some((k) => (m.history[k.id]?.length ?? 0) > 0)).toBe(true);
    expect(seen('bait_rootmash')).toBe(true);
    expect(TRAP_TIERS.some((t) => seen(t.rareGood))).toBe(true);
  }, 30000);
});
