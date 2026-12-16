import { xpForLevel } from '../src/data/skills';
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { edgePct } from '../src/game/hones';
import { addMat, countMat } from '../src/game/inventory';
import { migrate, newGame } from '../src/game/save';

const SEED = 4242;
describe('Stonewright QA scenario', () => {
  it('fresh player: quarry, block, hone, edge, kill, save/load mid-edge, expiry after load', () => {
    const g = new Game(newGame('Qa', SEED), SEED);
    g.p.goalsDone.push('chop', 'slime', 'post', 'fish', 'cook', 'mine', 'smelt', 'gear');
    const crag = g.world.nodes.find((n) => n.def.id === 'crag_field')!;
    g.p.x = crag.x + 0.5; g.p.y = crag.y + 1.5;
    g.startGather(crag);
    for (let i = 0; i < 4000 && countMat(g.p.inv, 'st_fieldstone') < 2; i++) { for (const m of g.monsters) m.dead = true; g.update(0.05); }
    expect(countMat(g.p.inv, 'st_fieldstone')).toBeGreaterThanOrEqual(2);
    const st = g.world.station('workbench');
    g.p.x = st.x + 0.5; g.p.y = st.y + 0.5; g.path = [];
    addMat(g.p.inv, 'log_pine', 1);
    g.craftStart('mason_block_1', 1);
    for (let i = 0; i < 400 && g.action; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'blk_field')).toBe(1);
    g.p.xp.stonewright = Math.max(g.p.xp.stonewright, xpForLevel(5));
    g.craftStart('mason_hone_1', 1);
    for (let i = 0; i < 400 && g.action; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'hone_field')).toBe(1);
    g.useConsumable(g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'hone_field'));
    expect(edgePct(g.p, g.now)).toBe(5);
    const dmg = g.stats.dmg;
    // advance, then save/load
    for (let i = 0; i < 200; i++) g.update(0.05);
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    expect(g2.p.edge?.id).toBe('hone_field');
    expect(g2.stats.dmg).toBeCloseTo(dmg, 5);
    // expiry after load
    for (let i = 0; i < 700 && g2.p.edge; i++) { for (const m of g2.monsters) m.dead = true; g2.update(1); }
    expect(g2.p.edge).toBeUndefined();
    expect(g2.stats.dmg).toBeLessThan(dmg);
  });
});
