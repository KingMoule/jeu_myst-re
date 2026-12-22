// Q11c H14: a role that eats what it is given (RoleDef.eats, src/game/quests.ts), and the hint clock of errands.
// docs/design/quests3c-build.md §2 and §4. The kit is tests/questkit.ts; a role that carries goods away: tests/questroles.test.ts.
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { NUDGE_AT, QUEST, ROLE_AWAY, ROLE_LINES } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { needsRng, playerFill, roleNeed } from '../src/game/needs';
import { STAND_IN, abandon, accept, actCounts, countingStep, handOverTo, newQuestSave, questStatus, questView, tickQuests } from '../src/game/quests';
import { saveJson } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { hear, hero, reload, setPart, standAt } from './questkit';
import { as, second } from './s33b-kit';

const TABLE = 'q_laid_table';
const DOOR = 'q_door_below';
const CAKE = 'food_honeycake';
const run = (g: Game, id = TABLE) => g.p.quests!.a[id];

/** Every line given to an adventurer to say (`who: text`, `(whisper)` at the end), and every deed (`* who: text`). */
function voices(g: Game): string[] {
  const out: string[] = [];
  const sim = g.sim as unknown as { queueLine: (...a: unknown[]) => void; recordDeed: (a: { name: string }, t: string) => void };
  const say = sim.queueLine.bind(g.sim);
  sim.queueLine = (who, text, wait, channel) => (out.push(`${who}: ${text}${channel ? ` (${channel})` : ''}`), say(who, text, wait, channel));
  const deed = sim.recordDeed.bind(g.sim);
  sim.recordDeed = (a, t) => (out.push(`* ${a.name}: ${t}`), deed(a, t));
  return out;
}
/** A Table Laid for Strangers at its last step, with `n` adventurers about who fit the guest's part. */
function atTable(n = 1, before?: (g: Game) => void): { g: Game; about: AgentState[]; said: string[] } {
  const g = hero(26);
  for (const a of g.s.agents) (a.online = false), (a.toggleAt = a.quitAt = 1e12);
  g.s.nextAgentAt = Infinity;
  const about = g.s.agents.slice(0, n);
  for (const a of about) (a.online = true), (a.gold = 1e5), (a.xp.combat = xpForLevel(26));
  const said = voices(g);
  before?.(g);
  expect(accept(g, TABLE)).toBe(true);
  run(g).s = QUEST[TABLE].steps.findIndex((s) => s.role?.eats);
  tickQuests(g);
  return { g, about, said };
}
/** The words of a bank with every slot filled. */
const said1 = (bank: readonly string[], vars: Record<string, string>) => bank.map((t) => Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), t));
const role = () => QUEST[TABLE].steps.at(-1)!.role!;
const deedOf = (g: Game, a: AgentState) => `* ${a.name}: Shared 3 Honeycakes with ${g.p.name}.`;
const hush = (g: Game) => void ((g.sim as unknown as { quiet: boolean }).quiet = true);
/** The player bakes three and fills the guest's Need. */
function serve(g: Game) {
  addMat(g.p.inv, CAKE, 3);
  expect(playerFill(g, roleNeed(g.s, TABLE)!.id)).toBe('ok');
}
const ticks = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) tickQuests(g);
};

describe('the guest eats here', () => {
  it('served through their Need: thanks in a whisper, one deed, the plate empty, no walk, and the quest is done', () => {
    const { g, about, said } = atTable();
    const [a] = about;
    expect(run(g).who).toBe(a.id);
    const why = QUEST[TABLE].steps.at(-1)!.role!.why;
    const vars = { goods: '3 Honeycakes', why, at: 'the Brindlehollow board', p: g.p.name };
    expect(said1(ROLE_LINES.eatPost, vars).map((t) => `${a.name}: ${t}`)).toContain(said.pop());
    said.length = 0; // (before the post came their word on the quest being taken: only the meal is counted below)
    const task = JSON.stringify(a.task);
    addMat(g.p.inv, CAKE, 3);
    expect(playerFill(g, roleNeed(g.s, TABLE)!.id)).toBe('ok');
    expect(questStatus(g, TABLE)).toBe('ready');
    expect(said).toHaveLength(3);
    expect(said1(ROLE_LINES.eatThanks, vars).map((t) => `${a.name}: ${t} (whisper)`)).toContain(said[0]);
    expect(said[1]).toBe(`* ${a.name}: Shared 3 Honeycakes with ${g.p.name}.`);
    expect(said1(ROLE_LINES.eaten, vars).map((t) => `${a.name}: ${t}`)).toContain(said[2]);
    expect(a.bag[CAKE] ?? 0).toBe(0);
    expect(JSON.stringify(a.task)).toBe(task);
  });
  it('a guest who already had 2 Honeycakes in the bag has those 2 left: only what was shared is eaten', () => {
    const { g, about } = atTable();
    const [a] = about;
    a.bag[CAKE] = 2;
    serve(g);
    expect(a.bag[CAKE]).toBe(2);
  });
  it('nothing is left to put to use later: after the meal, 40 minutes of realm time and the guest teleported into the outpost say nothing more, add no deed and take nothing from the bag', () => {
    const { g, about, said } = atTable();
    const [a] = about;
    serve(g);
    a.bag[CAKE] = 3;
    const o = g.world.outpost!;
    a.x = o.bx + o.w / 2;
    a.y = o.by + o.h / 2;
    expect(g.world.inOutpost(a.x, a.y)).toBe(true);
    const lines = said.length;
    const deeds = JSON.stringify(a.deeds);
    for (let i = 0; i < 40; i++) (g.s.time += 60), tickQuests(g);
    expect(said).toHaveLength(lines);
    expect(JSON.stringify(a.deeds)).toBe(deeds);
    expect(a.bag[CAKE]).toBe(3);
  });
  it('a guest who went offline after posting (before ROLE_AWAY has passed) is still thanked for and the goods are eaten, with the deed, but no `eaten` line is said', () => {
    const { g, about, said } = atTable();
    const [a] = about;
    said.length = 0;
    a.online = false;
    g.s.time += ROLE_AWAY - 5;
    tickQuests(g);
    expect(run(g).who).toBe(a.id);
    serve(g);
    const vars = { goods: '3 Honeycakes', why: role().why, p: g.p.name };
    expect(said).toHaveLength(2);
    expect(said1(ROLE_LINES.eatThanks, vars).map((t) => `${a.name}: ${t} (whisper)`)).toContain(said[0]);
    expect(said[1]).toBe(deedOf(g, a));
    expect(a.bag[CAKE] ?? 0).toBe(0);
    expect(questStatus(g, TABLE)).toBe('ready');
  });
  it('while the realm is quiet: no line at all, the deed and the empty plate all the same', () => {
    const { g, about, said } = atTable(1, hush);
    const [a] = about;
    serve(g);
    expect(said).toEqual([deedOf(g, a)]);
    expect(a.bag[CAKE] ?? 0).toBe(0);
    expect(questStatus(g, TABLE)).toBe('ready');
  });
  it("nobody fits: the cook stands in, the card reads `alone`, and handOverTo at the Hearth with 3 Honeycakes in the bags finishes the step: no deed, no adventurer's line, the 3 gone from the bags and counted in g.s.ledger.matOut.quest", () => {
    const { g, said } = atTable(0);
    expect(run(g).who).toBe(STAND_IN);
    expect(roleNeed(g.s, TABLE)).toBeUndefined();
    expect(questView(g, TABLE)!.steps.at(-1)!.text).toBe(role().alone);
    const hearth = g.world.stations.find((s) => s.id === 'hearth' && !s.site)!;
    standAt(g, hearth.x, hearth.y);
    addMat(g.p.inv, CAKE, 3);
    const out = g.s.ledger.matOut?.quest ?? 0;
    expect(handOverTo(g, TABLE)).toBe(true);
    expect(questStatus(g, TABLE)).toBe('ready');
    expect(said).toEqual([]);
    expect(countMat(g.p.inv, CAKE)).toBe(0);
    expect(g.s.ledger.matOut!.quest).toBe(out + MAT[CAKE].baseValue * 3);
  });
  it('a role with no `eats` is as before: q_palisade\'s builder is thanked from ROLE_LINES.thanks, has the "Was given" deed, and still holds the 8 planks when the step is done', () => {
    const g = hero(18);
    for (const x of g.s.agents) (x.online = false), (x.toggleAt = x.quitAt = 1e12);
    g.s.nextAgentAt = Infinity;
    const a = g.s.agents[0];
    Object.assign(a, { online: true, gold: 5000, personality: 'crafter', task: { kind: 'idle', until: g.now + 1e6 } });
    a.xp.combat = xpForLevel(18);
    const sim = g.sim as unknown as { runtime: (x: AgentState) => void; restat: (x: AgentState) => void };
    sim.runtime(a);
    sim.restat(a);
    a.hp = g.sim.stats(a).maxHp;
    const said = voices(g);
    expect(accept(g, 'q_palisade')).toBe(true);
    run(g, 'q_palisade').s = 2;
    tickQuests(g);
    expect(run(g, 'q_palisade').who).toBe(a.id);
    const why = QUEST.q_palisade.steps[2].role!.why;
    const had = a.bag.plank_oak ?? 0;
    said.length = 0;
    addMat(g.p.inv, 'plank_oak', 8);
    expect(playerFill(g, roleNeed(g.s, 'q_palisade')!.id)).toBe('ok');
    expect(run(g, 'q_palisade').s).toBe(3);
    const vars = { goods: '8 Oak Planks', why, p: g.p.name };
    expect(said1(ROLE_LINES.thanks, vars).map((t) => `${a.name}: ${t} (whisper)`)).toContain(said[0]);
    expect(said).toContain(`* ${a.name}: Was given 8 Oak Planks by ${g.p.name} for ${why}.`);
    expect(a.bag.plank_oak).toBe(had + 8);
  });
  it('no dice: posting, serving and eating leave g.r.state, g.sim.r.state and needsRng(g).state as they were', () => {
    const dice = (x: Game) => [x.r.state, x.sim.r.state, needsRng(x).state];
    let before: number[] = [];
    const { g, about, said } = atTable(1, (x) => void (before = dice(x)));
    expect(run(g).who).toBe(about[0].id);
    expect(dice(g)).toEqual(before);
    serve(g);
    tickQuests(g);
    expect(said).toContain(deedOf(g, about[0]));
    expect(dice(g)).toEqual(before);
  });
  it("two players at the same step, two adventurers about: each has a Need of their own, the first player's cakes finish the first player's quest only, and after tickQuests as each of them the second's Need is still on the board (playerFill of the other's Need is \"gone\")", () => {
    const { g } = atTable(2);
    const b = second(g, 'Bryn');
    const goals = g.p.goalsDone;
    // (the quest is not on offer to one with no croft, so their run is staged by state, at the same step)
    as(g, b, () => {
      g.p.goalsDone = [...goals];
      g.p.quests = newQuestSave();
      g.p.quests.a[TABLE] = { s: QUEST[TABLE].steps.length - 1, c: 0, t: g.now };
      tickQuests(g);
    });
    const mine = roleNeed(g.s, TABLE)!;
    const theirs = roleNeed(g.s, TABLE, b.ref)!;
    expect(theirs.id).not.toBe(mine.id);
    addMat(g.p.inv, CAKE, 3);
    expect(playerFill(g, theirs.id)).toBe('gone');
    expect(playerFill(g, mine.id)).toBe('ok');
    expect(questStatus(g, TABLE)).toBe('ready');
    expect(as(g, b, () => run(g).s)).toBe(QUEST[TABLE].steps.length - 1);
    tickQuests(g);
    as(g, b, () => tickQuests(g));
    expect(roleNeed(g.s, TABLE)).toBeUndefined();
    expect(roleNeed(g.s, TABLE, b.ref)).toBe(theirs);
    expect(playerFill(g, theirs.id)).toBe('gone');
  });
});

describe('the hint clock', () => {
  const nudged = `!nudge:${DOOR}`;
  it('an errand with hints: over NUDGE_AT[1] ticks, q_door_below emits its nudge exactly at NUDGE_AT[0] and NUDGE_AT[1], and its view has 0, then 1, then 2 of them', () => {
    const g = hero(40);
    expect(accept(g, DOOR)).toBe(true);
    const heard = hear(g);
    const at: number[] = [];
    const counts = new Map<number, number>();
    for (let i = 1; i <= NUDGE_AT[1]; i++) {
      const n = heard.filter((t) => t === nudged).length;
      tickQuests(g);
      if (heard.filter((t) => t === nudged).length > n) at.push(i);
      if ([1, NUDGE_AT[0] - 1, NUDGE_AT[0], NUDGE_AT[1] - 1, NUDGE_AT[1]].includes(i)) counts.set(i, questView(g, DOOR)!.nudges.length);
    }
    expect(at).toEqual([NUDGE_AT[0], NUDGE_AT[1]]);
    expect([...counts.values()]).toEqual([0, 0, 1, 1, 2]);
  });
  it('an errand without hints keeps no clock: after 100 ticks q_smoke_first has no p and its saved run has no "p"', () => {
    const g = hero(40);
    expect(QUEST.q_smoke_first.nudges).toBeUndefined();
    expect(accept(g, 'q_smoke_first')).toBe(true);
    ticks(g, 100);
    expect(run(g, 'q_smoke_first').p).toBeUndefined();
    const saved = JSON.parse(saveJson(g.s)).player.quests.a.q_smoke_first;
    expect(saved).toBeTruthy();
    expect(saved).not.toHaveProperty('p');
  });
  it('set aside, the clock stands still; taken again, it goes on from where it was; saved and loaded, it is the same', () => {
    const g = hero(40);
    accept(g, DOOR);
    ticks(g, 10);
    expect(abandon(g, DOOR)).toBe(true);
    ticks(g, 20);
    expect(run(g, DOOR).p).toBe(10);
    expect(accept(g, DOOR)).toBe(true);
    ticks(g, 5);
    expect(run(g, DOOR).p).toBe(15);
    const g2 = reload(g);
    expect(run(g2, DOOR).p).toBe(15);
    tickQuests(g2);
    expect(run(g2, DOOR).p).toBe(16);
  });
  it('the clock runs on whatever the step: q_door_below moved to its last step at NUDGE_AT[0] keeps its first hint and gets the second at NUDGE_AT[1]', () => {
    const g = hero(40);
    accept(g, DOOR);
    ticks(g, NUDGE_AT[0]);
    run(g, DOOR).s = QUEST[DOOR].steps.length - 1;
    expect(questView(g, DOOR)!.nudges).toHaveLength(1);
    ticks(g, NUDGE_AT[1] - NUDGE_AT[0] - 1);
    expect(questView(g, DOOR)!.nudges).toHaveLength(1);
    tickQuests(g);
    expect(run(g, DOOR).s).toBe(QUEST[DOOR].steps.length - 1);
    expect(questView(g, DOOR)!.nudges).toHaveLength(2);
  });
});

describe('a croft of one\'s own', () => {
  it('q_laid_table is on offer to the solo player with the goal `skep`, not without it; to a second player of the same Game with the same goals and level its status is "locked" and accept answers in words, while q_door_below is on offer to both', () => {
    const g = hero(40);
    expect(questStatus(g, TABLE)).toBe('available');
    const goals = g.p.goalsDone;
    expect(goals).toContain('skep');
    g.p.goalsDone = goals.filter((x) => x !== 'skep');
    expect(questStatus(g, TABLE)).toBe('locked');
    g.p.goalsDone = goals;
    const b = second(g, 'Bryn');
    as(g, b, () => {
      g.p.goalsDone = [...goals];
      g.p.xp.combat = xpForLevel(40);
      expect(questStatus(g, TABLE)).toBe('locked');
      expect(accept(g, TABLE)).toEqual(expect.any(String));
      expect(questStatus(g, DOOR)).toBe('available');
    });
    expect(questStatus(g, TABLE)).toBe('available');
    expect(questStatus(g, DOOR)).toBe('available');
  });
});

describe('what an act would do (the kernel)', () => {
  it('actCounts: the step asks for it, and its hour, place and goods hold', () => {
    const g = hero(12);
    const at = g.world.places!.find((p) => p.id === 'gw_cairn')!;
    expect(actCounts(g, 'use', 'gw_cairn')).toBe(false);
    accept(g, 'q_red_hour');
    standAt(g, at.x, at.y);
    expect(actCounts(g, 'use', 'gw_cairn'), 'by day').toBe(false);
    setPart(g, 'Dusk');
    expect(actCounts(g, 'use', 'gw_cairn')).toBe(true);
    expect(actCounts(g, 'use', 'gw_lookout'), 'another place').toBe(false);
  });
  it('countingStep: a step that has begun to count and is not done, for the player who runs it', () => {
    const g = hero(12);
    const b = second(g, 'Bryn');
    accept(g, 'q_bread_bristles');
    const heard = hear(g);
    expect(countingStep(g, 'gather', 'trap_quill')).toBeNull();
    g.act('gather', 'trap_quill', 3);
    expect(countingStep(g, 'gather', 'trap_quill')).toEqual({ title: QUEST.q_bread_bristles.title, have: 3, need: 4 });
    expect(countingStep(g, 'gather', 'log_pine')).toBeNull();
    expect(as(g, b, () => countingStep(g, 'gather', 'trap_quill'))).toBeNull();
    g.act('gather', 'trap_quill', 1);
    expect(countingStep(g, 'gather', 'trap_quill')).toBeNull();
    expect(heard.at(-1)).toBe('!step:q_bread_bristles');
  });
});
