import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { BOOK_RECIPES } from '../src/data/itembook';
import { AIM_RECIPES, RECIPE, RECIPES, UNDERCROFT_RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { SNARE_KIT } from '../src/data/trapping';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { newGame } from '../src/game/save';
import { GOALS } from '../src/game/goals';

const SEED = 2207;

describe('content 1: the pinion snare (combat -> woodcraft -> trapping)', () => {
  it('turns an early Greenwood drop into a snare kit, appended after every older recipe', () => {
    const r = RECIPE.wood_snare_pinion;
    expect(r).toBeTruthy();
    expect(RECIPES[RECIPES.length - 1 - UNDERCROFT_RECIPES.length - AIM_RECIPES.length - BOOK_RECIPES.length]).toBe(r); // (ML3's two, the gathering aims' and the item book's came after)
    expect(r.station).toBe('workbench');
    expect(r.skill).toBe('woodcraft');
    expect(r.level).toBeLessThanOrEqual(RECIPE.wood_snare_braided.level);
    expect(r.outMat?.id).toBe('snare_braided');
    expect(SNARE_KIT.snare_braided).toBeTruthy();
    // the pinion comes from a first-hour monster (and the first-hour goal that asks for three of them)
    expect(MONSTER.bramblekite.drops.some((d) => d.id === 'kite_pinion')).toBe(true);
    expect(MONSTER.bramblekite.zone).toBe(1);
    expect(r.inputs.find((i) => i.id === 'kite_pinion')?.qty).toBe(3);
    expect(GOALS.some((gl) => gl.id === 'pinion')).toBe(true);
    // worth more made than its inputs at base value, and the original quill recipe is untouched (found first)
    const cost = r.inputs.reduce((s, i) => s + MAT[i.id].baseValue * i.qty, 0);
    expect(MAT.snare_braided.baseValue).toBeGreaterThan(cost);
    expect(RECIPES.find((x) => x.outMat?.id === 'snare_braided')?.id).toBe('wood_snare_braided');
  });

  it('the player fletches one at the workbench from pinions, no quills needed', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.p.xp.woodcraft = xpForLevel(4);
    const st = g.world.station('workbench');
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 0.5;
    addMat(g.p.inv, 'plank_pine', 1);
    addMat(g.p.inv, 'kite_pinion', 3);
    expect(countMat(g.p.inv, 'trap_quill')).toBe(0);
    g.craftStart('wood_snare_pinion', 1);
    for (let i = 0; i < 200 && g.action; i++) g.update(0.05);
    expect(countMat(g.p.inv, 'snare_braided')).toBe(1);
    expect(countMat(g.p.inv, 'kite_pinion')).toBe(0);
    expect(g.p.xp.woodcraft).toBeGreaterThan(xpForLevel(4));
  });

  it('adventurers who carry pinions fletch it too', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const a = g.s.agents[0];
    for (const k of Object.keys(a.xp)) a.xp[k as keyof typeof a.xp] = 0;
    a.xp.woodcraft = xpForLevel(4);
    a.bag = { plank_pine: 1, kite_pinion: 3 };
    let seen = false;
    for (let i = 0; i < 20 && !seen; i++) {
      const r = (g.sim as unknown as { pickRecipe(a: unknown): { id: string } | null }).pickRecipe(a);
      if (r?.id === 'wood_snare_pinion') seen = true;
    }
    expect(seen).toBe(true);
  });
});
