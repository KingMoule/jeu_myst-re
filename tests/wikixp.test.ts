// What the book says an action is worth is what it gives: XP a minute and "N more to the next level" (docs/design/wiki2.md §4.2, §4.3).
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { PLAYER_RECIPES, type Recipe } from '../src/data/recipes';
import { levelProgress, SKILL_BY_ID, type SkillId } from '../src/data/skills';
import { SAY } from '../src/data/wiki/site';
import { fmtNum } from '../src/core/util';
import { harvest as reap } from '../src/game/farming';
import type { Game } from '../src/game/game';
import { PLAYER_FOUND_FEE } from '../src/game/guilds';
import { addMat } from '../src/game/inventory';
import { craftSecs, harvestXp, workSecs, xpText, xpWorth } from '../src/game/wikikit';
import { RESOURCE } from '../src/game/wikiknown';
import { listPage } from '../src/game/wikilists';
import { page } from '../src/game/wikipages';
import { field, levels } from './fixtures/wikifield';

/** Level 30 in all, with `pct` more XP from gear; `loft`: a guild whose hall has so many levels of it. */
function gifted(pct: number, loft = 0): Game {
  const g = levels(field(), 30);
  const plain = g.recalc.bind(g);
  g.recalc = () => (plain(), void (g.stats.xpGain = pct));
  g.recalc();
  if (loft) {
    g.p.gold = PLAYER_FOUND_FEE;
    expect(g.sim.guilds.found('Lamp Wardens')).toBeNull();
    g.sim.guilds.playerGuild!.hall = { loft, bench: 0, coffer: 0, ring: 0 };
  }
  return g;
}
const gain = (g: Game, skill: SkillId, act: () => void): number => {
  const had = g.p.xp[skill];
  act();
  return g.p.xp[skill] - had;
};
const rateOf = (g: Game, list: string, id: string): unknown => {
  const l = listPage(g, list)!;
  return l.table.rows.find((r) => r.id === id)!.cells[l.table.cols.findIndex((c) => c.key === 'rate')];
};
const more = (g: Game, skill: SkillId, gained: number): string => {
  const at = levelProgress(g.p.xp[skill]);
  return SAY.xpTo(Math.ceil((at.need - at.cur) / gained), SKILL_BY_ID[skill].name, at.level + 1);
};
const CASES = [[0, 0], [25, 0], [0, 3], [25, 3]] as const;

describe('an action gives what the book says', () => {
  it.each(CASES)('a craft, at %i %% from gear and a hall of %i', (pct, loft) => {
    const g = gifted(pct, loft);
    const r = PLAYER_RECIPES.find((x) => x.id === 'smelt_cru_1')!;
    for (const i of r.inputs) addMat(g.p.inv, i.id, i.qty);
    const said = xpText(g, r.skill, r.level, r.xp), wanted = (n: number) => `${fmtNum(r.xp)} (${more(g, r.skill, n)})`;
    const rate = rateOf(g, `list.making.${r.station}`, r.id), sec = craftSecs(g, r), book = xpWorth(g, r.skill, r.xp);
    const words = wanted(book);
    const got = gain(g, r.skill, () => (g as unknown as { finishCraft(r: Recipe): void }).finishCraft(r));
    expect(got).toBeCloseTo(book, 6);
    expect(rate).toBe(Math.round((got * 60) / sec));
    expect(said).toBe(words);
    // (the bench window's own XP stands beside it, as it was)
    const l = listPage(g, `list.making.${r.station}`)!;
    expect(l.table.rows.find((x) => x.id === r.id)!.cells[l.table.cols.findIndex((c) => c.key === 'xp')]).toBe(r.xp);
    if (!pct && !loft) expect(got).toBe(r.xp);
    else expect(got).toBeGreaterThan(r.xp);
  });

  it.each(CASES)('a harvest, at %i %% from gear and a hall of %i', (pct, loft) => {
    const g = gifted(pct, loft);
    const res = RESOURCE.tree_pine;
    // (and the logger's own trick, for the last of them)
    if (pct && loft) {
      levels(g, 60);
      g.p.gattune = { hew: ['hew_rhythm', 'hew_spare', 'hew_lore'] };
      expect(harvestXp(g, res)).toBe(Math.round(res.xp * 1.2));
    }
    const node = g.world.nodes.find((n) => n.def.id === res.key && g.world.approachTile(n.x, n.y, n.x, n.y + 1))!;
    const a = g.world.approachTile(node.x, node.y, node.x, node.y + 1)!;
    g.p.x = a[0] + 0.5;
    g.p.y = a[1] + 0.5;
    const rate = rateOf(g, 'list.res.logging', `res.${res.key}`), sec = workSecs(g, res)!, book = xpWorth(g, res.skill, harvestXp(g, res));
    const xp = page(g, `res.${res.key}`)!.facts.find((f) => typeof f.value === 'string' && f.value.includes('more to'))!.value;
    expect(xp).toBe(`${fmtNum(res.xp)} (${more(g, res.skill, book)})`);
    const got = gain(g, res.skill, () => {
      const had = g.p.xp[res.skill];
      g.startGather(node);
      for (let i = 0; i < 400 && g.p.xp[res.skill] === had; i++) g.update(0.1);
    });
    expect(got).toBeCloseTo(book, 6);
    expect(rate).toBe(Math.round((got * 60) / sec));
  });

  it('a crop of the field', () => {
    const g = gifted(25, 3);
    const res = Object.values(RESOURCE).find((r) => r.word === 'crop')!;
    const t = g.world.plotTile(0)!;
    g.p.x = t[0] + 0.5;
    g.p.y = t[1] + 0.5;
    g.p.plots = [{ crop: res.key, at: 0 }];
    expect(MAT[res.yields]).toBeDefined();
    const book = xpWorth(g, res.skill, harvestXp(g, res));
    expect(gain(g, res.skill, () => reap(g, 0))).toBeCloseTo(book, 6);
  });
});
