// Sound 7: the week's riddle solved (audio/questcues.ts, ui/riddlenews.ts): the player's own, and an adventurer's.
import { describe, expect, it } from 'vitest';
import { hookQuestCues } from '../src/audio/questcues';
import { Sfx, type SfxKind } from '../src/audio/sfx';
import { hookRiddleNews, riddleNewsHeard, riddleNewsLine } from '../src/ui/riddlenews';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { addMat } from '../src/game/inventory';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { BOOK_GOAL } from '../src/data/quests';
import { dayPhase, timeOfDay, type DayPart } from '../src/render/daylight';
import { accept, sanitizeQuests } from '../src/game/quests';
import { WEEK_ID, WEEK_LEN, agentPart, firstSolver, noticesCatchUp, riddleWalkAct, weekRiddle } from '../src/game/notices';
import { FORWARD_EVENTS } from '../src/game/realm/wire';

const SEED = 4242;

function game(book = true) {
  const g = new Game(newGame('Q', SEED), SEED);
  if (book) {
    g.p.goalsDone = GOAL_ORDER.slice(0, GOAL_ORDER.findIndex((x) => x.id === BOOK_GOAL) + 1).map((x) => x.id);
    g.p.xp.combat = xpForLevel(40);
    g.p.quests = sanitizeQuests(g.p);
    g.p.quests.d.push('q_bread_bristles'); // the board's notices open after a first quest
  }
  g.s.time = WEEK_LEN * 2 + 50;
  const cues: SfxKind[] = [];
  const toasts: string[] = [];
  return { g, cues, toasts };
}
function hook({ g, cues, toasts }: ReturnType<typeof game>, news: () => boolean) {
  hookQuestCues(g, (k) => cues.push(k), news);
  hookRiddleNews(g, (t) => toasts.push(t));
}
function wallAt(part: DayPart): number {
  for (let t = 1_800_000_000_000; ; t += 60_000) if (timeOfDay(dayPhase(t)).part === part) return t;
}

describe("Sound 7: the week's riddle solved", () => {
  it("the player's solve: its own cue once (not the plain ready one) and one burst where they stand", () => {
    const t = game();
    const { g, cues, toasts } = t;
    const w = weekRiddle(g, 2)!;
    g.wallClock = () => wallAt(w.part);
    expect(accept(g, WEEK_ID)).toBe(true);
    addMat(g.p.inv, w.item, 1);
    const site = g.world.places.find((p) => p.id === w.site.place)!;
    g.p.x = site.x + 0.5;
    g.p.y = site.y + 0.5;
    hook(t, () => riddleNewsHeard(g));
    g.fx = [];
    g.act('use', w.site.place);
    g.act('use', w.site.place);
    expect(cues.filter((c) => c === 'questSolve')).toHaveLength(1);
    expect(cues).not.toContain('questReady');
    expect(cues).not.toContain('questSolveFar');
    expect(g.fx.filter((f) => f.kind === 'levelup')).toHaveLength(1);
    expect(toasts).toEqual([]);
    // any other finished quest keeps the plain cue, without the burst
    g.emit('quest', 'ready', 'q_bread_bristles');
    expect(cues.at(-1)).toBe('questReady');
    expect(g.fx.filter((f) => f.kind === 'levelup')).toHaveLength(1);
  });

  /** An adventurer walks up at the right hour with the thing (the real sim path). */
  function agentSolves(g: Game) {
    const w = weekRiddle(g, 2)!;
    for (let i = 0; i < 2000 && agentPart(g) !== w.part; i++) g.s.time += 60;
    const a = g.s.agents.find((x) => {
      const cl = g.sim.combatLevel(x);
      return cl >= w.site.band[0] - 4 && cl <= w.site.band[1] + 8;
    })!;
    expect(a).toBeTruthy();
    a.bag[w.item] = 1;
    return { a, w };
  }

  it("an adventurer's live solve: one quiet cue and one line with their name, never a second in the week", () => {
    const t = game();
    const { g, cues, toasts } = t;
    const { a, w } = agentSolves(g);
    hook(t, () => riddleNewsHeard(g));
    expect(accept(g, WEEK_ID)).toBe(true);
    cues.length = 0;
    // they stand at the place at its hour (the walk is the sim's: tests/notices.test.ts)
    g.sim.rt.get(a.id)!.path = [];
    a.x = w.x + 0.5;
    a.y = w.y + 0.5;
    riddleWalkAct(g, a);
    expect(firstSolver(g.s, w.week)).toBe(a.name);
    expect(cues).toEqual(['questSolveFar']);
    expect(toasts).toEqual([`${a.name} has solved the week's riddle. Yours still counts.`]);
    expect(g.fx.some((f) => f.kind === 'levelup')).toBe(false);
    a.bag[w.item] = 1;
    riddleWalkAct(g, a);
    noticesCatchUp(g, 8 * 3600);
    expect(cues).toHaveLength(1);
    expect(toasts).toHaveLength(1);
  });

  it('silent for a player whose Questbook is not open yet; without the realm\'s book the line has no name', () => {
    const t = game(false);
    hook(t, () => riddleNewsHeard(t.g));
    t.g.emit('questRealm', 'solve', WEEK_ID);
    expect(t.cues).toEqual([]);
    expect(t.toasts).toEqual([]);
    expect(riddleNewsLine(t.g)).toBe("An adventurer has solved the week's riddle.");
  });

  it('the server path forwards it, and only the sound a visible, audible tab may play is played', () => {
    expect(FORWARD_EVENTS).toContain('questRealm');
    expect(FORWARD_EVENTS).toContain('quest');
    const s = new Sfx();
    // a hidden tab's context is suspended (setHidden): no voice may start
    (s as any).ctx = { state: 'suspended', currentTime: 0 };
    (s as any).master = {};
    expect(s.play('questSolve')).toBe(false);
    expect(s.play('questSolveFar')).toBe(false);
  });
});
