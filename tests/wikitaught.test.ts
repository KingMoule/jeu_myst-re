// What a quest teaches, in the Marchbook: not a word before the quest is taken, "Not taught yet" while it runs, a recipe like
// the others once it is done.
import { describe, expect, it } from 'vitest';
import { QUEST, taughtLine } from '../src/data/quests';
import { QUEST_RECIPES, RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { SAY } from '../src/data/wiki/site';
import type { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { newQuestSave } from '../src/game/quests';
import { known } from '../src/game/wikiknown';
import { listPage } from '../src/game/wikilists';
import { page } from '../src/game/wikipages';
import { asPage, faultsOf, field, inRealm, strangersIn } from './fixtures/wikifield';

const ID = 'q_listen_first', TAUGHT = RECIPE.quest_two_heat;
function smith(): Game {
  const g = field();
  g.p.xp[TAUGHT.skill] = xpForLevel(TAUGHT.level);
  for (const i of TAUGHT.inputs) addMat(g.p.inv, i.id, i.qty);
  return g;
}
const running = (g: Game) => ((g.p.quests = { ...newQuestSave(), a: { [ID]: { s: QUEST[ID].steps.length - 1, c: 0, t: g.now } } }), g);
const done = (g: Game) => ((g.p.quests = { ...newQuestSave(), d: [ID] }), g);
const good = (g: Game) => page(g, `item.${TAUGHT.outMat!.id}`)!;
const box = (g: Game) => good(g).sections.flatMap((s) => s.boxes ?? []).find((b) => b.id === TAUGHT.id);
const bench = (g: Game) => listPage(g, `list.making.${TAUGHT.station}`)!;
const row = (g: Game) => bench(g).table.rows.find((r) => r.id === TAUGHT.id);
const ready = (g: Game) => listPage(g, 'list.ready')!.table.rows.some((r) => r.id === TAUGHT.id);

describe('a recipe a quest teaches', () => {
  it('is in no page and no list before the quest is taken', () => {
    const g = smith();
    expect([box(g), row(g), ready(g)]).toEqual([undefined, undefined, false]);
    expect(JSON.stringify([good(g), bench(g), page(g, `skill.${TAUGHT.skill}`)])).not.toContain(TAUGHT.name);
  });
  it('says who teaches it while the quest is under way, and is not ready', () => {
    const g = running(smith());
    expect(box(g)?.facts).toContainEqual({ label: SAY.taught, value: taughtLine(ID) });
    expect(row(g)?.cells).toContain(SAY.taught);
    expect(row(g)?.tags).not.toContain('ready');
    expect(ready(g)).toBe(false);
  });
  it('is one like the others once the quest is done', () => {
    const g = done(smith());
    expect(box(g)?.facts.map((f) => f.label)).not.toContain(SAY.taught);
    expect(row(g)?.cells).not.toContain(SAY.taught);
    expect(row(g)?.tags).toContain('ready');
    expect(ready(g)).toBe(true);
  });
  it('leaves every page it is on without a fault, alone and in a realm', () => {
    for (const world of [(g: Game) => g, inRealm]) for (const r of QUEST_RECIPES) {
      const g = field();
      g.p.xp[r.skill] = xpForLevel(r.level);
      g.p.quests = { ...newQuestSave(), a: { [r.quest!]: { s: 0, c: 0, t: g.now } } };
      world(g);
      const k = known(g);
      const l = listPage(g, `list.making.${r.station}`, k);
      const pages = [...(l ? [asPage(l)] : []), ...(k.entries.has(`item.${r.outMat!.id}`) ? [page(g, `item.${r.outMat!.id}`, k)!] : [])];
      expect(pages.length, r.id).toBeGreaterThan(0);
      for (const p of pages) expect([...faultsOf(k, p), ...strangersIn(g, k, p)], r.id).toEqual([]);
    }
  });
});
