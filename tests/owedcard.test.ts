// Q11c: a card whose chest pays what is owed says so (src/ui/questbook.ts), as HTML and as a model, headless.
// docs/design/quests3c-build.md §5. The Long Round's own card: tests/noticeboard.test.ts.
import { describe, expect, it } from 'vitest';
import { UNIQUE } from '../src/data/uniques';
import type { Game } from '../src/game/game';
import { OWED_ODDS } from '../src/game/questrewards';
import { bookHtml, questbookModel, type QuestCard } from '../src/ui/questbook';
import { hero } from './questkit';

const DOOR = 'q_door_below';
const HOLDS = 'The chest may hold one of these:';
const NOTHING = 'Nothing is owed to you now, so the chest holds a piece of gear rolled for your level.';
const desk = () => null;

/** A reader of the book at Combat 45 (no Long Round yet) who has claimed these quests. */
function reader(...d: string[]): Game {
  const g = hero(45);
  g.p.quests = { v: 1, a: {}, d, j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
  return g;
}
const card = (g: Game, id: string, list: 'available' | 'active' | 'done' = 'available'): QuestCard => questbookModel(g)[list].find((c) => c.id === id)!;

describe('The Door Below the Door', () => {
  // (W2.2 removes this skip)
  it.skip('on offer with one unique owed: the odds on its reward line, then the name and its lore line', () => {
    const g = reader('q_palisade');
    const u = UNIQUE.u_bramblecoat;
    expect(card(g, DOOR).owed).toEqual([{ name: u.name, lore: u.lore }]);
    expect(card(g, DOOR).reward).toContain(`a reward chest (${Math.round(OWED_ODDS * 100)}% chance of a unique owed to you)`);
    const html = bookHtml(questbookModel(g), 'available', desk);
    expect(html).toContain(HOLDS);
    expect(html).toContain(u.lore);
    expect(html).not.toContain(NOTHING);
  });
  it.todo('with nothing owed: `owed` is [], its reward line says "a reward chest" and no odds, and the card says NOTHING and not HOLDS');
  it.todo('running and ready it says the same as on offer; done, its card has no `owed`, no HOLDS, no NOTHING and a plain "a reward chest", whatever is owed');
  it.todo('folded on the phone (bookHtml with () => true) the card has neither HOLDS nor NOTHING nor a lore line; unfolded there (() => false) it has them');
  it.todo('no other card has them: over every card of `available` for a hero(45) with q_palisade claimed, only q_door_below has `owed`, and HOLDS is in the HTML once');
  it.todo('the HUD does not look: with it pinned, questCard(g, questView(g, DOOR)!) has no `owed` and its reward says "a reward chest" with no odds');
});

describe('the words around it', () => {
  it.todo('the Journal\'s two texts (docs/design/quests3c-text.md §3): some owed, "... Some reward chests may still hold one: their cards say so."; none owed, "Nothing is owed to you: you have every unique your finished quests can pay. If one leaves your hands, it is owed again."; no section at all before a quest with a unique is claimed');
  it.todo('the hint line: q_door_below running says "A hint after 20 more minutes with this errand taken.", "Another hint after 40 more minutes with this errand taken." from NUDGE_AT[0], and nothing from NUDGE_AT[1]; q_looping_hand still says "with this riddle taken."; a running rite of RITES has no such line');
  it.todo('the step icons: sysName("croft") is "Your croft", and q_laid_table on offer shows its chip twice (title="Your croft")');
});
