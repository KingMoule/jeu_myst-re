import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { MAT, MATERIALS } from '../src/data/items';
import { RECIPE, RECIPES } from '../src/data/recipes';
import { SKILL_BY_ID, xpForLevel } from '../src/data/skills';
import { SNARE_CAP, TRAP_TIERS } from '../src/data/trapping';
import { countMat, addMat } from '../src/game/inventory';
import { avgPrice } from '../src/game/market';
import { snareCatches, snareSlots, snareViews, tendWarren } from '../src/game/trapping';
import { TOWN_X, TOWN_Y, type Warren, type World } from '../src/game/world';

const SEED = 2207;
const T0 = 1_800_000_000_000;

function standAt(g: Game, w: Warren) {
  const ap = g.world.approachTile(w.x, w.y, w.x, w.y + 1)!;
  g.p.x = ap[0] + 0.5;
  g.p.y = ap[1] + 0.5;
  g.path = [];
}
const tierWarrens = (g: Game, tier: number) => g.world.warrens.filter((w) => w.tier === tier);

describe('trapping', () => {
  it('defines the skill, goods and recipes that use them', () => {
    expect(SKILL_BY_ID.trapping.kind).toBe('gathering');
    expect(TRAP_TIERS.map((t) => t.tier)).toEqual([1, 2, 3, 4]);
    for (const t of TRAP_TIERS) expect(MAT[t.good]).toBeTruthy();
    // (talismans carved from critter goods are gear, not goods: tests/talismanry.test.ts covers them)
    const uses = RECIPES.filter((r) => r.outMat && r.inputs.some((i) => i.id.startsWith('trap_')));
    // the four v0.28 brews/meals, plus snare kits and rare-critter brews (Trapping 2.0)
    expect(uses.length).toBeGreaterThanOrEqual(4);
    // (and the Tannery's smokecured leather, cured with a smoulderfox pelt: tests/leatherwork.test.ts)
    expect(new Set(uses.map((r) => r.skill))).toEqual(new Set(['alchemy', 'cooking', 'woodcraft', 'leatherwork']));
    expect(RECIPES.some((r) => r.skill === 'talismanry' && r.inputs.some((i) => i.id.startsWith('trap_')))).toBe(true);
    for (const r of uses) {
      for (const i of r.inputs) expect(MAT[i.id]).toBeTruthy();
      expect(MAT[r.outMat!.id]).toBeTruthy();
      // the product is worth more than its inputs at base value
      const cost = r.inputs.reduce((s, i) => s + MAT[i.id].baseValue * i.qty, 0);
      expect(MAT[r.outMat!.id].baseValue * r.outMat!.qty).toBeGreaterThan(cost);
    }
  });

  it('places reachable warrens in every zone, clear of nodes and stations', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const w = g.world as World; // the solo map (its flat arrays)
    for (const t of TRAP_TIERS) expect(tierWarrens(g, t.tier).length).toBeGreaterThanOrEqual(4);
    // beginner warrens near the walls
    expect(w.warrens.some((x) => x.tier === 1 && Math.hypot(x.x - TOWN_X, x.y - TOWN_Y) < 26)).toBe(true);
    for (const x of w.warrens) {
      expect(w.zoneAt(x.x, x.y)).toBe(x.tier);
      expect(w.walkable(x.x, x.y)).toBe(true);
      expect(w.nodeAt.has(w.idx(x.x, x.y))).toBe(false);
      expect(w.warrenAt.get(w.idx(x.x, x.y))).toBe(x);
    }
    // deterministic
    const g2 = new Game(newGame('T', SEED), SEED);
    expect(g2.world.warrens.map((x) => [x.x, x.y])).toEqual(w.warrens.map((x) => [x.x, x.y]));
  });

  it('clicking a warren walks there and sets a snare', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const w = tierWarrens(g, 1).sort((a, b) => Math.hypot(a.x - TOWN_X, a.y - TOWN_Y) - Math.hypot(b.x - TOWN_X, b.y - TOWN_Y))[0];
    g.p.x = TOWN_X + 0.5;
    g.p.y = TOWN_Y + 0.5;
    g.clickWorld(w.x + 0.5, w.y + 0.5);
    expect(g.action?.type).toBe('snare');
    for (let i = 0; i < 1200 && g.action; i++) {
      for (const m of g.monsters) m.dead = true; // nothing interrupts the walk
      g.update(0.05);
    }
    expect(g.p.snares!.length).toBe(1);
    expect(g.p.snares![0].w).toBe(w.i);
  }, 30000);

  it('fills over real time, caps, collects and keeps partial progress', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const t = TRAP_TIERS[0];
    const w = tierWarrens(g, 1)[0];
    standAt(g, w);
    expect(tendWarren(g, w.i, T0)).toBe('set');
    const s = g.p.snares![0];
    expect(snareCatches(s, t, T0 + (t.every - 1) * 1000)).toBe(0);
    expect(snareCatches(s, t, T0 + t.every * 2.5 * 1000)).toBe(2);
    expect(snareCatches(s, t, T0 + 1e12)).toBe(SNARE_CAP);
    const xp0 = g.p.xp.trapping;
    expect(tendWarren(g, w.i, T0 + t.every * 2.5 * 1000)).toBe('collect');
    expect(countMat(g.p.inv, t.good)).toBeGreaterThanOrEqual(2 * t.yield[0]);
    expect(g.p.xp.trapping - xp0).toBeGreaterThanOrEqual(2 * t.xp);
    // half a catch of progress kept; the snare stays set
    expect(g.p.snares!.length).toBe(1);
    expect(snareCatches(s, t, T0 + t.every * 3 * 1000)).toBe(1);
    // an empty snare is lifted on click
    expect(tendWarren(g, w.i, T0 + t.every * 2.6 * 1000)).toBe('lift');
    expect(g.p.snares!.length).toBe(0);
  });

  it('must stand at the warren; level and snare count limits apply', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const w1 = tierWarrens(g, 1);
    g.p.x = TOWN_X + 0.5;
    g.p.y = TOWN_Y + 0.5;
    expect(tendWarren(g, w1[0].i, T0)).toBe('none');
    const w2 = tierWarrens(g, 2)[0];
    standAt(g, w2);
    expect(tendWarren(g, w2.i, T0)).toBe('none');
    expect(snareSlots(0)).toBe(2);
    for (let k = 0; k < 2; k++) {
      standAt(g, w1[k]);
      expect(tendWarren(g, w1[k].i, T0)).toBe('set');
    }
    standAt(g, w1[2]);
    expect(tendWarren(g, w1[2].i, T0)).toBe('none');
    g.p.xp.trapping = xpForLevel(15);
    expect(tendWarren(g, w1[2].i, T0)).toBe('set');
    standAt(g, w2);
    g.p.xp.trapping = xpForLevel(40);
    expect(tendWarren(g, w2.i, T0)).toBe('set');
    expect(snareSlots(g.p.xp.trapping)).toBe(5);
  });

  it('keeps filling while offline (save, close a week, load)', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const w = tierWarrens(g, 1)[0];
    standAt(g, w);
    tendWarren(g, w.i);
    const saved = JSON.parse(JSON.stringify(g.s));
    saved.player.snares[0].at -= 7 * 86400_000;
    const g2 = new Game(migrate(saved), SEED);
    expect(snareViews(g2)[0].full).toBe(true);
    standAt(g2, w);
    expect(tendWarren(g2, w.i)).toBe('collect');
    expect(countMat(g2.p.inv, 'trap_quill')).toBeGreaterThanOrEqual(SNARE_CAP);
  });

  it('loads an old save without trapping, and drops broken snares', () => {
    const old: any = JSON.parse(JSON.stringify(newGame('Old')));
    delete old.player.snares;
    delete old.player.xp.trapping;
    const g0 = new Game(newGame('X', SEED), SEED);
    const a: any = JSON.parse(JSON.stringify(g0.s.agents[0]));
    delete a.xp.trapping;
    for (const m of MATERIALS) if (m.id.startsWith('trap_')) delete a.beliefs[m.id];
    old.agents = [a];
    const s = migrate(old);
    expect(s.player.snares).toEqual([]);
    expect(s.player.xp.trapping).toBe(0);
    expect(s.agents[0].xp.trapping).toBe(0);
    expect(s.agents[0].beliefs.trap_rimedown).toBeGreaterThan(0);
    const bad: any = JSON.parse(JSON.stringify(newGame('Bad')));
    bad.player.snares = [{ w: 0, at: 5 }, { w: 0, at: 6 }, { w: 'x', at: 1 }, null, { w: 99999, at: 1 }];
    const g = new Game(migrate(bad), SEED);
    expect(g.p.snares).toEqual([{ w: 0, at: 5 }]);
    for (let i = 0; i < 100; i++) g.update(0.05);
  });

  it('catches cook and brew into new goods', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.xp.cooking = xpForLevel(25);
    const st = g.world.station('hearth');
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
    addMat(g.p.inv, 'trap_mirevole', 2);
    addMat(g.p.inv, 'crop_hearthroot', 1);
    g.craftStart('cook_fenjerky', 1);
    for (let i = 0; i < 200 && g.action; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'food_fenjerky')).toBe(1);
    expect(RECIPE.brew_quillguard.station).toBe('alembic');
    expect(MAT.pot_owlsight.buff?.stat).toBe('xpGain');
  });

  it('adventurers run trap lines and trade the catch', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.sim.catchUp(12 * 3600);
    expect(g.s.agents.some((a) => a.xp.trapping > xpForLevel(5))).toBe(true);
    // A trap line is a 22% roll on a gatherer's or hunter's "gather" pick, so the realm starts only ~2-3 lines per
    // ten minutes: a fixed 10-minute window missed them all ~1 seed in 10 (pure RNG luck). Watch up to 40 minutes
    // and stop at the first line seen (P(no line) < 0.1%), so the check is about the behaviour, not the stream.
    let trapping = 0;
    for (let i = 0; i < 20 * 2400 && !trapping; i++) {
      g.update(0.05);
      if (i % 200 === 0) trapping = Math.max(trapping, g.s.agents.filter((a) => a.online && a.task.kind === 'trap').length);
    }
    expect(trapping).toBeGreaterThan(0);
    const m = g.s.market;
    const traded = Object.keys(m.history).some((k) => k.startsWith('trap_') && m.history[k].length > 0);
    const onBook = m.orders.some((o) => o.mat.startsWith('trap_'));
    expect(traded || onBook).toBe(true);
    const p = avgPrice(m, 'trap_quill', g.now, 7200);
    expect(Number.isFinite(p) && p > 0).toBe(true);
  }, 60000);
});
