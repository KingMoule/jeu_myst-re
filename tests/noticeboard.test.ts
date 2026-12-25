// Q11b: the Notices tab, the round's card and "Owed to you" (src/ui/questbook.ts), as HTML and as a model, headless.
// The words are docs/design/quests3b-text.md §4a and §5. docs/design/quests3b-build.md §4 and §5.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { escapeHtml } from '../src/core/util';
import { QUESTS } from '../src/data/quests';
import { RITES } from '../src/data/questrites';
import { UNIQUE } from '../src/data/uniques';
import { ROUND_COMBAT, ROUND_GOAL, ROUND_ID, longRound } from '../src/game/longround';
import { WEEK_ID, WEEK_LEN, weekIndex } from '../src/game/notices';
import { accept, claim, pinQuest, questView } from '../src/game/quests';
import { seenOnRoad } from '../src/game/roundseen';
import { SEASON_LEN, seasonAt, seasonIndex } from '../src/game/seasons';
import { makeUnique } from '../src/game/sets';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { BOOK_TABS, Questbook, bookHtml, hudArea, hudQuest, questCard, questbookModel, welcomeHtml } from '../src/ui/questbook';
import { SEED, hero } from './questkit';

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
const slot = (g: Game, id: string) => questbookModel(g).board.find((s) => s.id === id)!;
/** The rite of the season in force. */
const riteNow = (g: Game) => RITES.find((r) => r.season === seasonAt(g.now).def.id)!.id;
/** This week's round, and its road and hand as the card names them. */
const round = (g: Game) => longRound(g, weekIndex(g.now))!;
const roadLine = (g: Game) => `${round(g).road.label}, then ${round(g).hand.label}`;
/** A card's status line (Notices tab), and the whole of a slot with no card: a title and a line, no button, no steps. */
const statusLine = (line: string) => `<div class="q-next fs-xs">${escapeHtml(line)}</div>`;
const twoLines = (title: string, line: string) => `<div class="card q-card"><div class="q-head"><span class="q-name">${escapeHtml(title)}</span></div><div class="q-next dim fs-xs">${escapeHtml(line)}</div></div>`;
/** A slot with these words and a card, which shows the desktop line on desktop and the short one on the phone. */
function running(g: Game, id: string, line: string, short: string) {
  const s = slot(g, id);
  expect(s).toMatchObject({ line, short });
  expect(s.card).toBeDefined();
  expect(tab(g)).toContain(statusLine(line));
  expect(tab(g, phone)).toContain(statusLine(short));
}
/** A slot with these words and no card: two lines, on desktop and on the phone. */
function noCard(g: Game, id: string, line: string, short: string) {
  const s = slot(g, id);
  expect(s).toMatchObject({ line, short });
  expect(s.card).toBeUndefined();
  expect(tab(g)).toContain(twoLines(s.title, line));
  expect(tab(g, phone)).toContain(twoLines(s.title, short));
}
/** Take a notice, finish its steps and claim it. */
function finish(g: Game, id: string) {
  expect(accept(g, id)).toBe(true);
  g.p.quests!.a[id].s = questView(g, id)!.steps.length;
  expect(claim(g, id)).toBe(true);
}

describe('the Timed tab (notices)', () => {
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
    expect(d).toContain('a reward chest (it may hold a unique owed to you)');
    expect(d).toContain('<div class="q-page"><b>Bramblecoat</b><div class="q-journal">Grown, not stitched. It does not like being touched.</div></div>');
    const p = tab(g, phone);
    expect(p).toContain('Last seen: Bryn');
    expect(p).not.toMatch(/This week: |Last on this road/);
  });

  it('every state line of quests3b-text.md §5 for the riddle and the round, desktop and phone: running (this week), running from an earlier week (g.s.time += WEEK_LEN after accept: one slot, the old one), claimed this week (rc = { id: 0 }: a card with no button and no steps, `card` undefined)', () => {
    const ids = [WEEK_ID, ROUND_ID];
    const g = reader();
    for (const id of ids) expect(accept(g, id)).toBe(true);
    for (const id of ids) running(g, id, 'Yours until it is done · the board changes in 7d 0h', 'Yours to finish');
    const clue = slot(g, WEEK_ID).card!.clue;
    const names = roadLine(g);
    expect(slot(g, ROUND_ID).card!.round).toMatchObject({ names, now: true });
    // the next week: the run of the old one keeps the only slot
    g.s.time += WEEK_LEN;
    for (const id of ids) {
      expect(questbookModel(g).board.filter((s) => s.id === id)).toHaveLength(1);
      running(g, id, 'From an earlier week · it still pays', 'It still pays');
    }
    expect(slot(g, WEEK_ID).card!.clue).toBe(clue);
    expect(slot(g, ROUND_ID).card!.round).toMatchObject({ names, now: false });
    expect(tab(g)).toContain(names);
    expect(tab(g)).not.toContain('This week: ');
    // claimed this week
    const done = reader();
    done.p.quests!.rc = Object.fromEntries(ids.map((id) => [id, weekIndex(done.now)]));
    for (const id of ids) noCard(done, id, 'Done this week · next one in 7d 0h', 'Next one in 7d 0h');
  });
  it('the same for the rite: running from an earlier season (still listed beside this season\'s own), claimed this season', () => {
    const g = reader();
    const old = riteNow(g);
    expect(accept(g, old)).toBe(true);
    g.s.time += SEASON_LEN;
    const now = riteNow(g);
    expect(now).not.toBe(old);
    expect(questbookModel(g).board.filter((s) => s.rite).map((s) => s.id).sort()).toEqual([old, now].sort());
    running(g, old, 'From an earlier season · it still pays', 'It still pays');
    running(g, now, 'Leaves with the season, in 3d 0h', 'Leaves in 3d 0h');
    const done = reader();
    const rite = riteNow(done);
    done.p.quests!.rc = { [rite]: seasonIndex(done.now) };
    noCard(done, rite, 'Done this season · next rite in 3d 0h', 'Next one in 3d 0h');
  });
  it('locked: before "Bread and Bristles" (d: []) the riddle and the rite say `Opens after "Bread and Bristles"` / "Not open yet"; the round at Combat 45 "Opens at Combat 46"; at 46 without the goal `stair` "Opens once you have been down the Hollow Stair"', () => {
    const fresh = reader();
    fresh.p.quests!.d = [];
    for (const id of [WEEK_ID, riteNow(fresh)]) noCard(fresh, id, 'Opens after "Bread and Bristles"', 'Not open yet');
    const low = reader(ROUND_COMBAT - 1);
    noCard(low, ROUND_ID, `Opens at Combat ${ROUND_COMBAT}`, `Opens at Combat ${ROUND_COMBAT}`);
    const above = reader(ROUND_COMBAT);
    above.p.goalsDone = above.p.goalsDone.filter((x) => x !== ROUND_GOAL);
    noCard(above, ROUND_ID, 'Opens once you have been down the Hollow Stair', 'Not open yet');
  });
  it('times: 2 days 3 hours left prints "2d 3h", 3 h 20 min "3h 20m", 20 min "20m" (set g.s.time)', () => {
    const HOUR = 3600;
    const cases: [number, string][] = [
      [2 * 24 * HOUR + 3 * HOUR, '2d 3h'],
      [3 * HOUR + 20 * 60, '3h 20m'],
      [20 * 60, '20m'],
    ];
    const g = reader();
    for (const [left, t] of cases) {
      g.s.time = WEEK_LEN - left;
      for (const id of [WEEK_ID, ROUND_ID]) running(g, id, `New one in ${t}`, `New one in ${t}`);
      g.s.time = SEASON_LEN - left;
      running(g, riteNow(g), `Leaves with the season, in ${t}`, `Leaves in ${t}`);
    }
  });
  it('Available, Active and Done list the notices as they did: the round is in `available` before it is taken, `active` after, `done` once claimed, and its card there has no time line (`notice` undefined) but has its road line', () => {
    const g = reader();
    const names = roadLine(g);
    const lists = ['active', 'available', 'done'] as const;
    const listedIn = (list: (typeof lists)[number]) => {
      const m = questbookModel(g);
      expect(lists.filter((t) => m[t].some((c) => c.id === ROUND_ID))).toEqual([list]);
      const c = m[list].find((x) => x.id === ROUND_ID)!;
      expect(c.notice).toBeUndefined();
      expect(c.round?.names).toBe(names);
      const html = bookHtml(m, list, desk);
      expect(html).toContain(names);
      expect(html).not.toContain('<div class="q-next fs-xs">');
    };
    expect(questbookModel(g).available.map((c) => c.id)).toEqual(expect.arrayContaining([WEEK_ID, ROUND_ID, riteNow(g)]));
    listedIn('available');
    expect(accept(g, ROUND_ID)).toBe(true);
    listedIn('active');
    g.p.quests!.a[ROUND_ID].s = round(g).def.steps.length;
    expect(claim(g, ROUND_ID)).toBe(true);
    listedIn('done');
  });
  it('nothing posted (no bounty, an empty board): the empty text of quests3b-text.md §5, on desktop and phone; before the book opens the board holds nothing; the Welcome page tells of Timed right after Available', () => {
    const g = reader();
    const bareBook = { ...questbookModel(g), notices: [], board: [] };
    for (const folded of [desk, phone]) {
      const html = bookHtml(bareBook, 'notices', folded);
      expect(html).toContain("Nothing is pinned up right now. Bounties, the week's riddle, the season's rite and the Long Round are posted here.");
      expect(html).not.toContain('What the board posts for a while');
    }
    // (a closed book is never drawn: Questbook.toggle and render refuse it. Its bounties hang on the Contract Board all the same)
    const shut = new Game(newGame('Q', SEED), SEED);
    expect(questbookModel(shut).open).toBe(false);
    expect(questbookModel(shut).board).toEqual([]);
    const page = welcomeHtml();
    expect([...page.matchAll(/<li>(?:<b>(\w+)<\/b>)?/g)].map((m) => m[1]).slice(0, 3)).toEqual(['Available', 'Timed', 'Pin']);
    expect(page).toContain('<li><b>Timed</b>: what comes and goes by the day, the week and the season.</li>');
  });
  it('the panel: offers shown on the tab are marked seen when the book closes; a claimed round\'s "Reward:" toast tells what was paid (its def is already the posted week\'s), an authored quest has one too', () => {
    const g = reader();
    const toasts: string[] = [];
    const open = new Set<string>();
    const el = { classList: { contains: (c: string) => open.has(c), add: (c: string) => open.add(c), remove: (c: string) => open.delete(c) }, addEventListener: () => {}, querySelector: () => null, innerHTML: '', scrollTop: 0 };
    const book = new Questbook(g, { toast: () => {}, note: (t) => void toasts.push(t), modal: () => () => {}, goalsDirty: () => {}, beforeOpen: () => {} }, el as unknown as HTMLElement, () => false);
    const fresh = () => questbookModel(g).board.filter((s) => s.card?.fresh).map((s) => s.id);
    expect(fresh()).toEqual([WEEK_ID, ROUND_ID, riteNow(g)]);
    // (with a quest running, the book opens on the tab it was left on)
    expect(accept(g, 'q_drowned_asks')).toBe(true);
    book.tab = 'notices';
    book.toggle(true);
    expect(book.tab).toBe('notices');
    expect(el.innerHTML).toContain('The Long Round');
    expect(fresh()).toHaveLength(3);
    book.toggle(false);
    expect(fresh()).toEqual([]);

    const old = round(g);
    finish(g, ROUND_ID);
    expect(old.def.reward.xp).toHaveLength(1);
    const told = toasts.filter((t) => t.startsWith('Reward:'));
    expect(told).toHaveLength(1);
    expect(told[0]).toContain(`${old.def.reward.xp![0].n}`);
    toasts.length = 0;
    g.p.quests!.a.q_drowned_asks.s = questView(g, 'q_drowned_asks')!.steps.length;
    expect(claim(g, 'q_drowned_asks')).toBe(true);
    expect(toasts.some((t) => t.startsWith('Reward:'))).toBe(true);
  });
  it('no HTML gets in by a name: seenOnRoad(g, road, "<b>x") is printed escaped', () => {
    const g = reader();
    seenOnRoad(g, round(g).road.id, '<b>x');
    for (const html of [tab(g), tab(g, phone), bookHtml(questbookModel(g), 'available', desk)]) {
      expect(html).toContain('&lt;b&gt;x');
      expect(html).not.toContain('<b>x');
    }
  });
});

describe('levels', () => {
  it('the round reads "Level 46+", a rite "Any level", every authored quest its "Level a-b" (questView(g, id).level)', () => {
    const g = reader();
    expect(questView(g, ROUND_ID)!.level).toBe(`Level ${ROUND_COMBAT}+`);
    for (const r of RITES) expect(questView(g, r.id)!.level).toBe('Any level');
    for (const q of QUESTS) expect(questView(g, q.id)!.level).toBe(`Level ${q.band[0]}-${q.band[1]}`);
  });
});

describe('what is owed', () => {
  it('the Journal: no "Owed to you" before a chase quest is claimed; its two names and lore lines after q_palisade and q_drowned_asks; the empty text when the uniques are in the bags', () => {
    const journal = (g: Game) => bookHtml(questbookModel(g), 'journal', desk);
    const row = (u: { name: string; lore: string }) => `<div class="q-page"><b>${escapeHtml(u.name)}</b><div class="q-journal">${escapeHtml(u.lore)}</div></div>`;
    const due = [UNIQUE.u_bramblecoat, UNIQUE.u_grieving_lantern];
    const g = reader();
    g.p.quests!.d = ['q_bread_bristles'];
    expect(journal(g)).not.toContain('Owed to you');
    g.p.quests!.d.push('q_palisade', 'q_drowned_asks');
    expect(questbookModel(g).journal.owed).toEqual(due.map((u) => ({ id: u.id, name: u.name, lore: u.lore })));
    const owing = journal(g);
    expect(owing).toContain('<div class="title sect">Owed to you');
    expect(owing).toContain('Uniques from quests you have finished, and do not have now. When a reward chest may hold one, its card says so.');
    for (const u of due) expect(owing).toContain(row(u));
    due.forEach((u, i) => (g.p.inv[i] = { kind: 'item', item: makeUnique(new RNG(3), u, 50) }));
    const held = journal(g);
    expect(held).toContain('<div class="title sect">Owed to you');
    expect(held).toContain('Nothing is owed to you: you have every unique your finished quests can pay. If one leaves your hands, it is owed again.');
    for (const u of due) expect(held).not.toContain(u.lore);
  });
  it('the round\'s card with nothing owed: "a reward chest" alone, and "Nothing is owed to you now, ..."; a done round has neither; the owed block is outside a folded card (bookHtml with folded true has no lore line, but has the road line)', () => {
    const HOLDS = 'The chest may hold one of these:';
    const NOTHING = 'Nothing is owed to you now, so the chest holds a piece of gear rolled for your level.';
    const lore = UNIQUE.u_bramblecoat.lore;
    const unowed = () => {
      const g = reader();
      g.p.quests!.d = ['q_bread_bristles'];
      return g;
    };
    const g = unowed();
    expect(slot(g, ROUND_ID).card!.reward).toContain('a reward chest');
    for (const html of [tab(g), tab(g, phone)]) {
      expect(html).toContain('a reward chest');
      expect(html).not.toContain('a reward chest (');
      expect(html).toContain(NOTHING);
      expect(html).not.toContain(HOLDS);
    }
    // done, with nothing owed and with something owed: no word of it
    for (const d of [unowed(), reader()]) {
      finish(d, ROUND_ID);
      expect(questbookModel(d).done.find((c) => c.id === ROUND_ID)?.round).toBeDefined();
      const html = bookHtml(questbookModel(d), 'done', desk);
      expect(html).not.toContain(HOLDS);
      expect(html).not.toContain(NOTHING);
      expect(html).not.toContain(lore);
    }
    // folded: the road line stays, the owed block does not
    const owing = reader();
    expect(tab(owing)).toContain(HOLDS);
    expect(tab(owing)).toContain(lore);
    for (const t of ['notices', 'available'] as const)
      for (const who of [owing, unowed()]) {
        const html = bookHtml(questbookModel(who), t, () => true);
        expect(html).toContain(roadLine(who));
        expect(html).not.toContain(lore);
        expect(html).not.toContain(HOLDS);
        expect(html).not.toContain(NOTHING);
      }
  });
  it('hudQuest(g) with the round pinned gives the same card fields as questCard: no `round`, and owedUniques is not called (spy on questrewards is not needed: compare the object)', () => {
    const g = reader();
    expect(accept(g, ROUND_ID)).toBe(true);
    expect(pinQuest(g, ROUND_ID)).toBe(true);
    // Bramblecoat is owed here, and questCard does not look: no `round`, a plain chest
    const c = questCard(g, questView(g, ROUND_ID)!);
    expect(c.round).toBeUndefined();
    expect(c.reward.at(-1)).toBe('a reward chest');
    const cur = c.steps[c.stepNo];
    const h = hudQuest(g);
    expect(h).not.toHaveProperty('round');
    expect(h).toEqual({ place: 'slot', id: ROUND_ID, icon: cur.icon, title: c.title, step: cur.text, count: c.need && c.need > 1 ? `${c.have}/${c.need}` : undefined, wait: c.wait, ready: false, area: hudArea(g, ROUND_ID) });
  });
});
