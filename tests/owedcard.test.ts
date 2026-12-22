// Q11c: a card whose chest pays what is owed says so (src/ui/questbook.ts), as HTML and as a model, headless.
// docs/design/quests3c-build.md §5. The Long Round's own card: tests/noticeboard.test.ts.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { escapeHtml } from '../src/core/util';
import { NUDGE_AT, QUEST } from '../src/data/quests';
import { RITES } from '../src/data/questrites';
import { UNIQUE } from '../src/data/uniques';
import type { Game } from '../src/game/game';
import { accept, pinQuest, questView } from '../src/game/quests';
import { OWED_ODDS } from '../src/game/questrewards';
import { makeUnique } from '../src/game/sets';
import { bookHtml, cardHtml, questCard, questbookModel, sysName, type QuestCard } from '../src/ui/questbook';
import { hero } from './questkit';

const DOOR = 'q_door_below';
const TABLE = 'q_laid_table';
const HAND = 'q_looping_hand';
const HOLDS = 'The chest may hold one of these:';
const NOTHING = 'Nothing is owed to you now, so the chest holds a piece of gear rolled for your level.';
const PLAIN = 'a reward chest';
const desk = () => null;

/** A reader of the book at Combat 45 (no Long Round yet) who has claimed these quests. */
function reader(...d: string[]): Game {
  const g = hero(45);
  g.p.quests = { v: 1, a: {}, d, j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
  return g;
}
const card = (g: Game, id: string, list: 'available' | 'active' | 'done' = 'available'): QuestCard => questbookModel(g)[list].find((c) => c.id === id)!;
/** Its unique in the bags: the claimed quest owes nothing. */
function held(g: Game): Game {
  g.p.inv[0] = { kind: 'item', item: makeUnique(new RNG(3), UNIQUE.u_bramblecoat, 50) };
  return g;
}
const lore = escapeHtml(UNIQUE.u_bramblecoat.lore);
const times = (html: string, part: string) => html.split(part).length - 1;

describe('The Door Below the Door', () => {
  it('on offer with one unique owed: the odds on its reward line, then the name and its lore line', () => {
    const g = reader('q_palisade');
    const u = UNIQUE.u_bramblecoat;
    expect(card(g, DOOR).owed).toEqual([{ name: u.name, lore: u.lore }]);
    expect(card(g, DOOR).reward).toContain(`a reward chest (${Math.round(OWED_ODDS * 100)}% chance of a unique owed to you)`);
    const html = bookHtml(questbookModel(g), 'available', desk);
    expect(html).toContain(HOLDS);
    expect(html).toContain(u.lore);
    expect(html).not.toContain(NOTHING);
  });
  it('with nothing owed: `owed` is [], its reward line says "a reward chest" and no odds, and the card says NOTHING and not HOLDS', () => {
    for (const g of [reader(), held(reader('q_palisade'))]) {
      const c = card(g, DOOR);
      expect(c.owed).toEqual([]);
      expect(c.reward).toContain(PLAIN);
      expect(c.reward.join()).not.toContain(`${PLAIN} (`);
      const html = cardHtml(c, null);
      expect(html).toContain(NOTHING);
      expect(html).not.toContain(HOLDS);
    }
  });
  it('running and ready it says the same as on offer; done, no `owed`, no HOLDS, no NOTHING, a plain "a reward chest", whatever is owed', () => {
    const g = reader('q_palisade');
    const offered = card(g, DOOR);
    expect(accept(g, DOOR)).toBe(true);
    for (const status of ['active', 'ready'] as const) {
      if (status === 'ready') g.p.quests!.a[DOOR].s = QUEST[DOOR].steps.length;
      const c = card(g, DOOR, 'active');
      expect(c.status).toBe(status);
      expect(c.owed).toEqual(offered.owed);
      expect(c.reward).toEqual(offered.reward);
      const html = cardHtml(c, null);
      expect(html).toContain(HOLDS);
      expect(html).toContain(lore);
      expect(html).not.toContain(NOTHING);
    }
    for (const d of [reader('q_palisade', DOOR), held(reader('q_palisade', DOOR)), reader(DOOR)]) {
      d.p.quests!.pity = 3;
      const c = card(d, DOOR, 'done');
      expect(c.owed).toBeUndefined();
      expect(c.reward).toContain(PLAIN);
      expect(c.reward.join()).not.toContain(`${PLAIN} (`);
      const html = bookHtml(questbookModel(d), 'done', desk);
      expect(html).not.toContain(HOLDS);
      expect(html).not.toContain(NOTHING);
      expect(html).not.toContain(lore);
    }
  });
  it('folded on the phone (bookHtml with () => true) the card has neither HOLDS nor NOTHING nor a lore line; unfolded there (() => false) it has them', () => {
    const owing = reader('q_palisade');
    const unowed = reader();
    for (const g of [owing, unowed]) {
      const html = bookHtml(questbookModel(g), 'available', () => true);
      expect(html).toContain(`data-qcard="${DOOR}"`);
      expect(html).not.toContain(HOLDS);
      expect(html).not.toContain(NOTHING);
      expect(html).not.toContain(lore);
    }
    const open = bookHtml(questbookModel(owing), 'available', () => false);
    expect(open).toContain(HOLDS);
    expect(open).toContain(lore);
    expect(bookHtml(questbookModel(unowed), 'available', () => false)).toContain(NOTHING);
  });
  it('no other card has them: for a hero(45) with q_palisade claimed, only q_door_below has `owed`, and HOLDS is in the HTML once', () => {
    const m = questbookModel(reader('q_palisade'));
    expect(m.available.length).toBeGreaterThan(1);
    expect(m.available.filter((c) => c.owed).map((c) => c.id)).toEqual([DOOR]);
    const html = bookHtml(m, 'available', desk);
    expect(times(html, HOLDS)).toBe(1);
    expect(html).not.toContain(NOTHING);
  });
  it('the HUD does not look: with it pinned, questCard(g, questView(g, DOOR)!) has no `owed` and its reward says "a reward chest" with no odds', () => {
    const g = reader('q_palisade');
    expect(accept(g, DOOR)).toBe(true);
    expect(pinQuest(g, DOOR)).toBe(true);
    const c = questCard(g, questView(g, DOOR)!);
    expect(c.owed).toBeUndefined();
    expect(c.reward).toContain(PLAIN);
    expect(c.reward.join()).not.toContain(`${PLAIN} (`);
  });
});

describe('the words around it', () => {
  it('the Journal\'s two texts (quests3c-text.md §3): some owed, none owed, and no section before a quest with a unique is claimed', () => {
    const journal = (g: Game) => bookHtml(questbookModel(g), 'journal', desk);
    const title = '<div class="sect title">Owed to you</div>';
    const owing = journal(reader('q_palisade'));
    expect(owing).toContain(title);
    expect(owing).toContain('Uniques from quests you have finished, and do not have now. Some reward chests may still hold one: their cards say so.');
    expect(owing).toContain(lore);
    const all = journal(held(reader('q_palisade')));
    expect(all).toContain(title);
    expect(all).toContain('Nothing is owed to you: you have every unique your finished quests can pay. If one leaves your hands, it is owed again.');
    expect(all).not.toContain(lore);
    for (const g of [reader(), reader('q_bread_bristles')]) expect(journal(g)).not.toContain('Owed to you');
  });
  it('the hint line: an errand says "with this errand taken." until the second hint, a riddle "with this riddle taken.", a running rite none', () => {
    const g = reader();
    expect(accept(g, DOOR)).toBe(true);
    expect(accept(g, HAND)).toBe(true);
    const line = (id: string) => card(g, id, 'active').nextHint;
    const first = `A hint after ${NUDGE_AT[0] / 60} more minutes with this errand taken.`;
    expect(line(DOOR)).toBe(first);
    expect(cardHtml(card(g, DOOR, 'active'), null)).toContain(first);
    expect(line(HAND)).toBe(`A hint after ${NUDGE_AT[0] / 60} more minutes with this riddle taken.`);
    g.p.quests!.a[DOOR].p = NUDGE_AT[0];
    expect(line(DOOR)).toBe(`Another hint after ${(NUDGE_AT[1] - NUDGE_AT[0]) / 60} more minutes with this errand taken.`);
    g.p.quests!.a[DOOR].p = NUDGE_AT[1];
    expect(line(DOOR)).toBeUndefined();
    for (const r of RITES) {
      g.p.quests!.a[r.id] = { s: 0, c: 0, t: g.now };
      const c = card(g, r.id, 'active');
      expect(c.status).toBe('active');
      expect(c.nextHint).toBeUndefined();
    }
  });
  it('the step icons: sysName("croft") is "Your croft", and q_laid_table on offer shows its chip twice (title="Your croft")', () => {
    expect(sysName('croft')).toBe('Your croft');
    const c = card(reader(), TABLE);
    expect(c.status).toBe('available');
    expect(times(cardHtml(c, null), 'title="Your croft"')).toBe(2);
  });
});
