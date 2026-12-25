import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { MAT, MATERIALS, NODE_DEFS } from '../src/data/items';
import { BOOK_RECIPES } from '../src/data/itembook';
import { RECIPE, RECIPES } from '../src/data/recipes';
import { SKILL_BY_ID, xpForLevel } from '../src/data/skills';
import { addMat, countMat } from '../src/game/inventory';
import { avgPrice } from '../src/game/market';
import type { World } from '../src/game/world';

/** Seed for the game + sim RNGs so these runs are reproducible. */
const SEED = 1106;

const HERBS = NODE_DEFS.filter((n) => n.skill === 'herbalism');

function standAt(g: Game, x: number, y: number) {
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
}

describe('herbalism & alchemy', () => {
  it('defines the skills, herbs, potions and alembic recipes', () => {
    expect(SKILL_BY_ID.herbalism.kind).toBe('gathering');
    expect(SKILL_BY_ID.alchemy.kind).toBe('crafting');
    expect(HERBS.map((h) => h.tier).sort()).toEqual([1, 2, 3, 4]);
    for (const h of HERBS) expect(MAT[h.yields]).toBeTruthy();
    const brews = RECIPES.filter((r) => r.station === 'alembic' && !r.patron);
    // (the item book's brews have rules of their own, tests/itemrules.test.ts: the count is of the others, the shape below of all)
    expect(brews.filter((r) => !r.id.startsWith('brew_sn_') && !BOOK_RECIPES.includes(r)).length).toBe(24); // shard philter (monster lore), + undercroft tonic (ML3), + waxsalve (homestead 3), featherlight (homestead 5), gravenscript (ruinwalks), pepperfire, rootmend (cultivation), quillguard/emberhide/owlsight/tracker/hushwing (trapping), webmend (monsters 6), scutehide (monsters 7); seasonal brews in seasons.test.ts
    for (const r of brews) {
      expect(r.skill).toBe('alchemy');
      for (const i of r.inputs) expect(MAT[i.id]).toBeTruthy();
      // (or, of the item book, something to cook and cure with: its rime salt)
      const out = r.outMat!.id;
      expect(MAT[out].heal || MAT[out].buff || (BOOK_RECIPES.includes(r) && RECIPES.some((x) => x.inputs.some((i) => i.id === out))), r.id).toBeTruthy();
    }
  });

  it('places reachable herb patches in every zone', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const w = g.world as World; // the solo map (its flat arrays)
    const herbs = w.nodes.filter((n) => n.def.skill === 'herbalism');
    for (let z = 1; z <= 4; z++) {
      const inZone = herbs.filter((n) => w.zoneAt(n.x, n.y) === z);
      expect(inZone.length).toBeGreaterThan(5);
      expect(inZone.some((n) => n.def.tier === z)).toBe(true);
    }
    for (const n of herbs) {
      expect(w.reach[w.idx(n.x, n.y)]).toBe(1);
      expect(w.walkable(n.x, n.y)).toBe(true);
      expect(w.nodeAt.get(w.idx(n.x, n.y))).toBe(n);
    }
    // indices stay consistent
    w.nodes.forEach((n, i) => expect(n.idx).toBe(i));
    // alembic is in town and its door tile is walkable
    const st = w.station('alembic');
    expect(w.inTown(st.x, st.y)).toBe(true);
    expect(w.walkable(st.x, st.y)).toBe(true);
    expect(w.findPath(100, 100, st.x, st.y)).not.toBeNull();
  });

  it('gathering a herb gives herbs and xp', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const node = g.world.nodes.find((n) => n.def.id === 'herb_dawnpetal')!;
    standAt(g, node.x, node.y);
    g.startGather(node);
    expect(g.action?.type).toBe('gather');
    const charges = node.charges;
    for (let i = 0; i < 200 && countMat(g.p.inv, 'herb_dawnpetal') === 0; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'herb_dawnpetal')).toBeGreaterThan(0);
    expect(g.p.xp.herbalism).toBeGreaterThan(0);
    expect(node.charges).toBeLessThan(charges);
  });

  it('herb level requirements are enforced', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const node = g.world.nodes.find((n) => n.def.id === 'herb_rimebell')!;
    g.startGather(node);
    expect(g.action).toBeNull();
  });

  it('brewing consumes inputs and makes a potion', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const st = g.world.station('alembic');
    standAt(g, st.x, st.y);
    addMat(g.p.inv, 'herb_dawnpetal', 4);
    g.craftStart('brew_heal_1', 2);
    for (let i = 0; i < 200 && g.action; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'herb_dawnpetal')).toBeLessThanOrEqual(1);
    expect(countMat(g.p.inv, 'pot_heal_1')).toBe(2);
    expect(g.p.xp.alchemy).toBeGreaterThanOrEqual(RECIPE.brew_heal_1.xp * 2);
  });

  it('healing draughts heal', () => {
    const g = new Game(newGame('T', SEED), SEED);
    addMat(g.p.inv, 'pot_heal_1', 1);
    g.p.hp = 5;
    const slot = g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'pot_heal_1');
    g.useConsumable(slot);
    expect(g.p.hp).toBeCloseTo(Math.min(g.stats.maxHp, 5 + MAT.pot_heal_1.heal!));
    expect(countMat(g.p.inv, 'pot_heal_1')).toBe(0);
  });

  it('tonic buffs apply, persist through save and expire', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.xp.combat = xpForLevel(40);
    g.recalc();
    const dmg0 = g.stats.dmg;
    const gs0 = g.stats.gatherSpeed;
    addMat(g.p.inv, 'pot_wrath', 1);
    addMat(g.p.inv, 'pot_swift', 1);
    for (const id of ['pot_wrath', 'pot_swift']) g.drink(g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === id));
    expect(g.p.tonics!.length).toBe(2);
    expect(g.stats.dmg).toBeCloseTo(dmg0 * 1.15);
    expect(g.stats.gatherSpeed).toBe(gs0 + 15);
    // survives a save round-trip
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))));
    expect(g2.stats.dmg).toBeCloseTo(dmg0 * 1.15);
    // expires
    g2.s.time += 301;
    g2.update(0.05);
    expect(g2.p.tonics!.length).toBe(0);
    expect(g2.stats.dmg).toBeCloseTo(dmg0);
    expect(g2.stats.gatherSpeed).toBe(gs0);
  });

  it('loads an old save without the new fields', () => {
    const old: any = JSON.parse(JSON.stringify(newGame('Old')));
    delete old.player.tonics;
    delete old.player.xp.herbalism;
    delete old.player.xp.alchemy;
    // an agent from before herbs existed
    const g0 = new Game(newGame('X', SEED), SEED);
    const a: any = JSON.parse(JSON.stringify(g0.s.agents[0]));
    delete a.xp.herbalism;
    delete a.xp.alchemy;
    for (const m of MATERIALS) if (m.id.startsWith('herb_') || m.id.startsWith('pot_')) delete a.beliefs[m.id];
    old.agents = [a];
    const s = migrate(old);
    expect(s.player.tonics).toEqual([]);
    expect(s.player.xp.herbalism).toBe(0);
    expect(s.agents[0].xp.alchemy).toBe(0);
    expect(s.agents[0].beliefs.pot_heal_2).toBeGreaterThan(0);
    const g = new Game(s);
    for (let i = 0; i < 100; i++) g.update(0.05);
    expect(Number.isFinite(g.stats.dmg)).toBe(true);
  });

  it('agents gather herbs, brew and trade potions', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.sim.catchUp(12 * 3600);
    for (let i = 0; i < 20 * 600; i++) g.update(0.05);
    const agents = g.s.agents;
    expect(agents.some((a) => a.xp.herbalism > xpForLevel(5))).toBe(true);
    expect(agents.some((a) => a.xp.alchemy > xpForLevel(3))).toBe(true);
    const m = g.s.market;
    const traded = (pre: string) => Object.keys(m.history).filter((k) => k.startsWith(pre) && m.history[k].length > 0);
    const onBook = (pre: string) => m.orders.some((o) => o.mat.startsWith(pre));
    expect(traded('herb_').length > 0 || onBook('herb_')).toBe(true);
    expect(traded('pot_').length > 0 || onBook('pot_')).toBe(true);
    for (const id of ['herb_dawnpetal', 'pot_heal_1']) {
      const p = avgPrice(m, id, g.now, 7200);
      expect(Number.isFinite(p) && p > 0).toBe(true);
    }
  }, 60000);
});
