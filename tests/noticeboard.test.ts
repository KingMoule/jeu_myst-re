// Q11b: the Notices tab, the round's card and "Owed to you" (src/ui/questbook.ts), as HTML and as a model, headless.
// The words are docs/design/quests3b-text.md §4a and §5. docs/design/quests3b-build.md §4 and §5.
import { describe, expect, it } from 'vitest';
import { longRound } from '../src/game/longround';
import { seenOnRoad } from '../src/game/roundseen';
import type { Game } from '../src/game/game';
import { BOOK_TABS, bookHtml, questbookModel } from '../src/ui/questbook';
import { hero } from './questkit';

const desk = () => null;
const phone = () => false;
const tab = (g: Game, folded: (id: string) => boolean | null = desk) => bookHtml(questbookModel(g), 'notices', folded);
const CH1 = ['q_bread_bristles', 'q_palisade'];
/** Combat `cl`, the first page and a chase quest claimed. */
function reader(cl = 60): Game {
  const g = hero(cl);
  g.p.quests = { v: 1, a: {}, d: [...CH1], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
  return g;
}

describe('the Notices tab', () => {
  it('the tabs keep their order; the board holds the riddle, the round, then the rite, each with its time left', () => {
    expect(BOOK_TABS.map(([t]) => t)).toEqual(['active', 'available', 'done', 'notices', 'journal']);
    const g = reader();
    const b = questbookModel(g).board;
    expect(b.map((s) => [s.id.slice(0, 3), s.line, s.short, !!s.card])).toEqual([
      ['rq_', 'New one in 7d 0h', 'New one in 7d 0h', true],
      ['rq_', 'New one in 7d 0h', 'New one in 7d 0h', true],
      ['rt_', 'Leaves with the season, in 3d 0h', 'Leaves in 3d 0h', true],
    ]);
    const html = tab(g);
    const heads = ['>Bounties<', '>This week<', '>This season<'].map((h) => html.indexOf(h));
    expect(heads.every((i) => i > 0)).toBe(true);
    expect([...heads].sort((x, y) => x - y)).toEqual(heads);
  });

  it('the round\'s card: this week\'s road and hand, who was last seen there, what its chest may pay, and shorter words on the phone', () => {
    const g = reader();
    const r = longRound(g, 0)!;
    expect(tab(g)).not.toContain('Last on this road');
    seenOnRoad(g, r.road.id, 'Bryn');
    const d = tab(g);
    expect(d).toContain(`This week: ${r.road.label}, then ${r.hand.label}`);
    expect(d).toContain('Last on this road: Bryn');
    expect(d).toContain('a reward chest (5% chance of a unique owed to you)');
    expect(d).toContain('<div class="q-page"><b>Bramblecoat</b><div class="q-journal">Grown, not stitched. It does not like being touched.</div></div>');
    const p = tab(g, phone);
    expect(p).toContain('Last seen: Bryn');
    expect(p).not.toMatch(/This week: |Last on this road/);
  });

  it.todo('every state line of quests3b-text.md §5 for the riddle and the round, desktop and phone: running (this week), running from an earlier week (g.s.time += WEEK_LEN after accept: one slot, the old one), claimed this week (rc = { id: 0 }: a card with no button and no steps, `card` undefined)');
  it.todo('the same for the rite: running from an earlier season (still listed beside this season\'s own), claimed this season');
  it.todo('locked: before "Bread and Bristles" (d: []) the riddle and the rite say `Opens after "Bread and Bristles"` / "Not open yet"; the round at Combat 45 "Opens at Combat 46"; at 46 without the goal `stair` "Opens once you have been down the Hollow Stair"');
  it.todo('times: 2 days 3 hours left prints "2d 3h", 3 h 20 min "3h 20m", 20 min "20m" (set g.s.time)');
  it.todo('Available, Active and Done list the notices as they did: the round is in `available` before it is taken, `active` after, `done` once claimed, and its card there has no time line (`notice` undefined) but has its road line');
  it.todo('nothing posted (book closed, or no bounty and an empty board): the empty text of quests3b-text.md §5; the Welcome page has the new Notices line between Available and Active');
  it.todo('no HTML gets in by a name: seenOnRoad(g, road, "<b>x") is printed escaped');
});

describe('levels', () => {
  it.todo('the round reads "Level 46+", a rite "Any level", every authored quest its "Level a-b" (questView(g, id).level)');
});

describe('what is owed', () => {
  it.todo('the Journal: no "Owed to you" before a chase quest is claimed; its two names and lore lines after q_palisade and q_drowned_asks; the empty text when the uniques are in the bags');
  it.todo('the round\'s card with nothing owed: "a reward chest" alone, and "Nothing is owed to you now, ..."; a done round has neither; the owed block is outside a folded card (bookHtml with folded true has no lore line, but has the road line)');
  it.todo('hudQuest(g) with the round pinned gives the same card fields as questCard: no `round`, and owedUniques is not called (spy on questrewards is not needed: compare the object)');
});
