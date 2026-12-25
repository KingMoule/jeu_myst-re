// Quests Q2: the Questbook's model (ui/questbook.ts), pure: the HUD quest line and the coexistence rule, the badge,
// the cards (no spoilers for steps ahead), the welcome page for a save already past goal `gear`, and the op hook.
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame, unpackSave } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { BOOK_GOAL, QUESTS } from '../src/data/quests';
import { MAT } from '../src/data/items';
import { accept, claim, defOf, markSeen, markerSpec, newQuestSave, pinQuest, questView, readWelcome } from '../src/game/quests';
import { WEEK_ID, WEEK_LEN, weekRiddle } from '../src/game/notices';
import { ROUND_ID, longRound } from '../src/game/longround';
import { Questbook, bookBadge, bookHtml, bookTally, cardHtml, freshRiddle, hudQuest, hudQuestHtml, questCard, questbookModel, questOp, stepNeeds, waitLine } from '../src/ui/questbook';
import { rewardBits } from '../src/game/questgives';

const SEED = 4242;
const T0 = 1_800_000_000_000;
const C4 = 'q_bread_bristles';
const R1 = 'q_red_hour';

/** A character just past goal `gear` (plus `cairn`: R1 on offer), guided goals still open, or all of them done. */
function pastGear(goals: 'some' | 'all' = 'some'): Game {
  const g = new Game(newGame('Q', SEED), SEED);
  g.wallClock = () => T0;
  const upTo = GOAL_ORDER.findIndex((x) => x.id === BOOK_GOAL);
  g.p.goalsDone = goals === 'all' ? GOAL_ORDER.map((x) => x.id) : [...GOAL_ORDER.slice(0, upTo + 1).map((x) => x.id), 'cairn'];
  g.p.xp.combat = xpForLevel(10);
  return g;
}

describe('questbook: the HUD line and the coexistence rule', () => {
  it('a new character: no book, no line, no badge', () => {
    const g = new Game(newGame('Q', SEED), SEED);
    expect(hudQuest(g).place).toBe('none');
    expect(bookBadge(g)).toBeNull();
    expect(questbookModel(g).open).toBe(false);
    expect(g.p.quests).toBeUndefined();
  });

  it('past gear with guided goals open: the welcome line under the goal, and the "!" badge, until it is read', () => {
    const g = pastGear();
    expect(hudQuest(g)).toMatchObject({ place: 'second', hint: true, title: 'The Questbook is open' });
    expect(bookBadge(g)).toBe('!');
    expect(questbookModel(g).welcome).toBe(true);
    // reading the welcome page alone leaves the badge for the unseen offers; seeing them clears it
    readWelcome(g);
    expect(hudQuest(g).place).toBe('none');
    expect(bookBadge(g)).toBe('!');
    markSeen(g);
    expect(bookBadge(g)).toBeNull();
  });

  it('a pinned quest is a second "Quest:" line with its icon and count while the guided path runs; the goal keeps the marker', () => {
    const g = pastGear();
    readWelcome(g);
    markSeen(g);
    accept(g, C4);
    expect(hudQuest(g).place).toBe('none'); // accepting never pins
    pinQuest(g, C4);
    let h = hudQuest(g);
    expect(h).toMatchObject({ place: 'second', id: C4, title: 'Bread and Bristles', icon: '🐾', count: '0/4' });
    expect(hudQuestHtml(h, ' (J)')).toContain('Quest:');
    g.act('gather', 'trap_quill', 2);
    expect(hudQuest(g).count).toBe('2/4');
    // one marker: the guided goal's
    const goal = GOAL_ORDER.find((x) => !g.p.goalsDone.includes(x.id) && (!x.requires || g.p.goalsDone.includes(x.requires)))!;
    expect(markerSpec(g)?.key).toBe(goal.id);
    // the guided path done: the pin takes the slot and the marker
    g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
    h = hudQuest(g);
    expect(h).toMatchObject({ place: 'slot', id: C4, count: '2/4' });
    expect(h.step).toMatch(/Thistlehog Quills/);
    expect(markerSpec(g)).toEqual({ key: `q:${C4}:0`, spec: { spot: 'warren' } });
    pinQuest(g, null);
    expect(markerSpec(g)).toBeNull();
    expect(hudQuest(g)).toMatchObject({ place: 'slot', hint: true, title: 'No quest pinned' });
  });

  it('a reward waiting with nothing pinned shows as a line; the pin shows it as ready', () => {
    const g = pastGear();
    readWelcome(g);
    accept(g, R1);
    g.p.quests!.a[R1].s = 1; // every step done
    expect(hudQuest(g)).toMatchObject({ place: 'second', id: R1, ready: true, hint: true });
    pinQuest(g, R1);
    expect(hudQuest(g)).toMatchObject({ place: 'second', id: R1, ready: true, icon: '✓' });
    expect(hudQuest(g).hint).toBeUndefined();
  });

  it('the v1 fixture (a real save past gear, guided goals open): welcome line, badge, then a "Quest:" line under the goal', () => {
    const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
    const g = new Game(migrate(JSON.parse(unpackSave(packed))), SEED);
    expect(hudQuest(g)).toMatchObject({ place: 'second', hint: true });
    expect(bookBadge(g)).toBe('!');
    expect(freshRiddle(g)).toBeNull(); // no riddle card before the welcome page
    questOp(g, 'questWelcome');
    questOp(g, 'questAccept', C4);
    questOp(g, 'questPin', C4);
    expect(hudQuest(g)).toMatchObject({ place: 'second', id: C4 });
    expect(markerSpec(g)?.key).not.toMatch(/^q:/);
  });
});

describe('questbook: the cards', () => {
  it('steps ahead show only their icon; the current one its text, count and countdown', () => {
    const g = pastGear();
    readWelcome(g);
    accept(g, C4);
    accept(g, R1);
    const m = questbookModel(g);
    const c4 = m.active.find((c) => c.id === C4)!;
    expect(c4.found).toBe('Found at the Hearth in Brindlehollow');
    expect(c4.zones).toEqual(['Brindlehollow', 'The Greenwood']);
    expect(c4.gloss.length).toBeGreaterThan(0);
    expect(c4.steps[0]).toMatchObject({ state: 'current' });
    expect(c4.steps.slice(1).every((s) => s.state === 'ahead' && s.text === '')).toBe(true);
    expect(c4.reward).toEqual(['150g', '400 Cooking xp', 'a small reward chest', 'the title Good Company']);
    const html = cardHtml(c4, null);
    expect(html).toContain('Thistlehog Quills');
    expect(html).not.toContain('Hearthroot Stew'); // step 3's words stay hidden
    expect(html).toContain('data-qa="abandon"');
    const r1 = m.active.find((c) => c.id === R1)!;
    // (its hour is one of the things to find: the countdown waits until the second hint has named it)
    expect(r1.wait).toBeFalsy();
    g.p.quests!.a[R1].p = 1e6;
    expect(questbookModel(g).active.find((c) => c.id === R1)!.wait).toMatch(/^Dusk (now|in \d+ min)$/);
    expect(r1.nextHint).toMatch(/A hint after 20 more minutes/);
    // phone: folded cards keep the clue for later
    const folded = cardHtml(r1, true);
    expect(folded).not.toContain('Wayfarers leave a stone');
    expect(folded).toContain('Unfold to see clue');
    expect(cardHtml(r1, false)).toContain('Wayfarers leave a stone');
  });

  it('a ready quest has a visible Claim button; the Done tab and the Journal fill on claim', () => {
    const g = pastGear();
    readWelcome(g);
    accept(g, R1);
    g.p.quests!.a[R1].s = 1;
    let m = questbookModel(g);
    expect(cardHtml(m.active[0], true)).toContain('data-qa="claim"');
    // the header counts it as ready, not "0 running"
    expect(bookHtml(m, 'active', () => null)).toContain('<span class="sub">1 ready</span>');
    questOp(g, 'questClaim', R1);
    expect(bookHtml(questbookModel(g), 'active', () => null)).not.toContain('class="sub"');
    m = questbookModel(g);
    expect(m.done.map((c) => c.id)).toEqual([R1]);
    expect(m.journal.titles).toEqual(['Roadfriend']);
    expect(m.journal.pages[0].title).toBe('The Red Hour');
    expect(bookHtml(m, 'journal', () => null)).toContain('Roadfriend');
    questOp(g, 'questTitle', 'Roadfriend');
    expect(g.p.quests!.title).toBe('Roadfriend');
  });

  it('empty tabs say what fills them; the welcome page comes first', () => {
    const g = pastGear();
    expect(bookHtml(questbookModel(g), 'active', () => null)).toContain('data-qa="welcome"');
    readWelcome(g);
    expect(bookHtml(questbookModel(g), 'active', () => null)).toContain('Pick one from Available');
    g.p.goalsDone = g.p.goalsDone.filter((x) => x !== 'cairn');
    g.p.xp.combat = 0;
    expect(questbookModel(g).available.map((c) => c.id)).toEqual([C4, 'q_feathers_opinion', 'q_listen_first']);
  });

  it('a riddle newly on offer gets its card once (seen afterwards)', () => {
    const g = pastGear();
    readWelcome(g);
    expect(freshRiddle(g)?.id).toBe(R1);
    questOp(g, 'questSeen', [R1, 'q_feathers_opinion']);
    expect(freshRiddle(g)).toBeNull();
  });
});

describe("questbook: a step's goods", () => {
  // (the card of quest `id` standing at the step whose words are `text`)
  const at = (g: Game, text: string) => {
    const def = QUESTS.find((q) => q.steps.some((s) => s.text === text))!;
    g.p.quests = { v: 1, a: { [def.id]: { s: def.steps.findIndex((s) => s.text === text), c: 0, t: g.now } }, d: [], j: [], titles: [], seen: [], rc: {}, pity: 0, w: 1 };
    return questCard(g, questView(g, def.id)!);
  };
  it('a good the words name is a chip with what the bags hold, on the card and folded, and its count is said once', () => {
    const g = pastGear();
    g.giveMat('player', 'bar_iron', 2);
    const c = at(g, 'Have 6 Iron Bars: smelted, bought, or already yours.');
    expect(c.needs).toEqual([{ id: 'bar_iron', need: 6, have: 2 }]);
    for (const html of [cardHtml(c, null), cardHtml(c, true)]) {
      expect(html).toContain('<b>2/6</b> Iron Bar');
      expect(html).not.toContain('class="qs-n"');
    }
  });
  it('every good the words name has its chip, in their order, one they call by its last word too', () => {
    const g = pastGear();
    g.giveMat('player', 'pot_heal_1', 2);
    const c = at(g, 'Give the wardens 1 Pitch-and-Cord Wrap for the bag, with the 3 tonics and the hone.');
    expect(c.needs!.map((n) => [MAT[n.id].name, n.have, n.need])).toEqual([
      ['Pitch-and-Cord Wrap', 0, 1],
      ['Mending Tonic', 2, 3],
      ['Fieldstone Hone', 0, 1],
    ]);
    expect(cardHtml(c, null).match(/class="k-chip /g)).toHaveLength(3);
  });
  it('goods of which one will do stand with an "or" between them', () => {
    const c = at(pastGear(), 'Give the wardens 2 Thornveil Draughts, brewed or bought, or 2 Slate Hones.');
    expect(c.needs!.map((n) => [MAT[n.id].name, !!n.or])).toEqual([['Thornveil Draught', false], ['Slate Hone', true]]);
    expect(cardHtml(c, null).match(/class="k-or"/g)).toHaveLength(1);
  });
  it('what the words only advise is a chip of its own kind: no tick, no red, no count that could be short', () => {
    const g = pastGear();
    const words = 'Bring a Barktan Leather to the Bee Tree. Smoke first: carry 3 Pine Logs, or be stung.';
    g.giveMat('player', 'log_pine', 1);
    expect(at(g, words).needs).toEqual([{ id: 'leather_barktan', need: 1, have: 0 }, { id: 'log_pine', need: 3, have: 1, advised: true }]);
    for (const more of [0, 2]) {
      if (more) g.giveMat('player', 'log_pine', more);
      const html = cardHtml(at(g, words), null);
      expect(html.match(/class="k-chip (?:ok|no)"/g)).toHaveLength(1);
      expect(html).toContain('Advised:');
      expect(html).toContain(`you have ${1 + more}`);
      expect(html).not.toContain(`${1 + more}/3`);
    }
  });
  it('what a step advises is not what it asks for, and its words name it', () => {
    for (const q of QUESTS)
      for (const s of q.steps)
        for (const x of s.advised ?? []) {
          expect(MAT[x.id], `${q.id}: ${x.id}`).toBeTruthy();
          expect(s.holding?.some((h) => h.id === x.id) ?? false, `${q.id}: ${x.id}`).toBe(false);
          expect(stepNeeds(pastGear(), s, s.text, 0).some((n) => n.id === x.id && n.advised), `${q.id}: ${x.id}`).toBe(true);
        }
  });
  it('no step gives away by a chip a good its words do not name', () => {
    const g = pastGear();
    for (const q of QUESTS)
      for (const s of q.steps)
        for (const n of stepNeeds(g, s, s.text, 0)) {
          const last = MAT[n.id].name.toLowerCase().split(' ').pop()!.replace(/y$/, '');
          expect(s.text.toLowerCase(), `${q.id}: ${n.id}`).toContain(last);
        }
  });
  it('a good the words leave to be found out is never told by a chip', () => {
    const c = at(pastGear(), "Answer the shrine's request.");
    expect(c.needs).toBeUndefined();
    expect(cardHtml(c, null)).not.toContain('k-chip');
  });
});

describe('questbook: helpers', () => {
  it('the header tallies running and ready quests in every mix', () => {
    const q = (...st: string[]) => st.map((status) => ({ status }));
    expect(bookTally([])).toBe('');
    expect(bookTally(q('active'))).toBe('1 running');
    expect(bookTally(q('active', 'active'))).toBe('2 running');
    expect(bookTally(q('ready'))).toBe('1 ready');
    expect(bookTally(q('ready', 'ready'))).toBe('2 ready');
    expect(bookTally(q('active', 'ready', 'active'))).toBe('2 running · 1 ready');
  });
  it('formats waits and rewards', () => {
    expect(waitLine({ waitPart: 'Dusk', waitMs: 0 })).toBe('Dusk now');
    expect(waitLine({ waitPart: 'Dusk', waitMs: 11.2 * 60_000 })).toBe('Dusk in 12 min');
    expect(waitLine({})).toBeNull();
    expect(rewardBits({ gold: 450, chest: true, keepsake: 'Palisade Nail', title: 'Stakewright' })).toEqual(['450g', 'a reward chest', 'the keepsake Palisade Nail', 'the title Stakewright']);
  });

  it('in server realm mode every quest action goes through the op adapter, by name', () => {
    const g = pastGear();
    const sent: [string, unknown[]][] = [];
    (g as unknown as { remoteOp: (op: string, a: unknown[]) => unknown }).remoteOp = (op, a) => (sent.push([op, a]), 'sent');
    expect(questOp(g, 'questWelcome')).toBe('sent');
    questOp(g, 'questAccept', C4);
    questOp(g, 'questPin', C4);
    expect(sent).toEqual([
      ['questWelcome', []],
      ['questAccept', [C4]],
      ['questPin', [C4]],
    ]);
    expect(g.p.quests).toBeUndefined(); // nothing ran locally
  });
});

describe('questbook: the reward toast of a claim', () => {
  /** The book's own toasts (no DOM: the panel stays shut). */
  const listen = (g: Game) => {
    const said: string[] = [];
    const el = { addEventListener() {}, classList: { contains: () => false } } as unknown as HTMLElement;
    new Questbook(g, { toast: () => {}, note: (t) => said.push(t), modal: () => () => {}, goalsDirty() {}, beforeOpen() {} }, el, () => false);
    return said;
  };
  /** Notice `id` taken in week `w`, done, and claimed in week `later`. */
  const claimLate = (g: Game, id: string, w: number, later: number) => {
    g.s.time = w * WEEK_LEN + 100;
    expect(accept(g, id)).toBe(true);
    const run = g.p.quests!.a[id];
    run.s = defOf(g, id)!.steps.length;
    g.s.time = later * WEEK_LEN + 100;
    const said = listen(g);
    expect(claim(g, id)).toBe(true);
    return said.filter((t) => t.startsWith('Reward: '));
  };

  it('a step done and what comes next are news shown beside the play, never a toast over it', () => {
    const g = pastGear('all');
    const [notes, toasts]: [string[], string[]] = [[], []];
    const el = { addEventListener() {}, classList: { contains: () => false } } as unknown as HTMLElement;
    new Questbook(g, { toast: (t) => toasts.push(t), note: (t) => notes.push(t), modal: () => () => {}, goalsDirty() {}, beforeOpen() {} }, el, () => false);
    g.p.quests = { ...newQuestSave(), a: { q_held_to_straw: { s: 1, c: 0, t: 0 } } };
    g.emit('quest', 'step', 'q_held_to_straw');
    expect(notes[0]).toMatch(/^✓ Held to Straw: step 1 of 5 done$/);
    expect(notes[1]).toMatch(/^Next: /);
    expect(toasts).toEqual([]);
  });

  it("the week's riddle claimed in a later week tells the gold paid, not the new week's", () => {
    const g = pastGear('all');
    g.p.xp.combat = xpForLevel(60);
    accept(g, C4);
    g.p.quests!.d.push(C4);
    delete g.p.quests!.a[C4];
    const gold = (w: number) => weekRiddle(g, w)!.def.reward.gold!;
    let w = 1;
    while (gold(w) === gold(w + 1)) w++;
    const before = g.p.gold;
    expect(claimLate(g, WEEK_ID, w, w + 1)).toEqual([`Reward: ${gold(w)}g`]);
    expect(g.p.gold - before).toBe(gold(w));
  });

  it('the Long Round claimed in a later week tells its own xp', () => {
    const g = pastGear('all');
    for (const k of Object.keys(g.p.xp) as (keyof typeof g.p.xp)[]) g.p.xp[k] = xpForLevel(60);
    let w = 1;
    while (longRound(g, w)!.road.skill === longRound(g, w + 1)!.road.skill) w++;
    const [bit] = rewardBits({ xp: longRound(g, w)!.def.reward.xp });
    expect(claimLate(g, ROUND_ID, w, w + 1)).toEqual([`Reward: ${bit}`]);
  });
});
