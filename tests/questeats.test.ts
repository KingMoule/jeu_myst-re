// Q11c H14: a role that eats what it is given (RoleDef.eats, src/game/quests.ts), and the hint clock of errands.
// docs/design/quests3c-build.md §2 and §4. The kit is tests/questkit.ts; a role that carries goods away: tests/questroles.test.ts.
import { describe, expect, it } from 'vitest';
import { NUDGE_AT, QUEST, ROLE_LINES } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import type { Game } from '../src/game/game';
import { addMat } from '../src/game/inventory';
import { playerFill, roleNeed } from '../src/game/needs';
import { accept, actCounts, countingStep, questStatus, tickQuests } from '../src/game/quests';
import type { AgentState } from '../src/game/state';
import { hear, hero, setPart, standAt } from './questkit';
import { as, second } from './s33b-kit';

const TABLE = 'q_laid_table';
const DOOR = 'q_door_below';
const CAKE = 'food_honeycake';
const run = (g: Game, id = TABLE) => g.p.quests!.a[id];

/** Every line given to an adventurer to say (`who: text`, `(whisper)` at the end), and every deed (`* who: text`). */
function voices(g: Game): string[] {
  const out: string[] = [];
  const sim = g.sim as unknown as { queueLine: (...a: unknown[]) => void; recordDeed: (a: { name: string }, t: string) => void };
  sim.queueLine = (who, text, _wait, channel) => void out.push(`${who}: ${text}${channel ? ` (${channel})` : ''}`);
  const deed = sim.recordDeed.bind(g.sim);
  sim.recordDeed = (a, t) => (out.push(`* ${a.name}: ${t}`), deed(a, t));
  return out;
}
/** A Table Laid for Strangers at its last step, with `n` adventurers about who fit the guest's part. */
function atTable(n = 1): { g: Game; about: AgentState[]; said: string[] } {
  const g = hero(26);
  for (const a of g.s.agents) (a.online = false), (a.toggleAt = a.quitAt = 1e12);
  g.s.nextAgentAt = Infinity;
  const about = g.s.agents.slice(0, n);
  for (const a of about) (a.online = true), (a.gold = 1e5), (a.xp.combat = xpForLevel(26));
  const said = voices(g);
  expect(accept(g, TABLE)).toBe(true);
  run(g).s = QUEST[TABLE].steps.findIndex((s) => s.role?.eats);
  tickQuests(g);
  return { g, about, said };
}
/** The words of a bank with every slot filled. */
const said1 = (bank: readonly string[], vars: Record<string, string>) => bank.map((t) => Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), t));

describe('the guest eats here', () => {
  // (W2.1 removes this skip)
  it.skip('served through their Need: thanks in a whisper, one deed, the plate empty, no walk, and the quest is done', () => {
    const { g, about, said } = atTable();
    const [a] = about;
    expect(run(g).who).toBe(a.id);
    const why = QUEST[TABLE].steps.at(-1)!.role!.why;
    const vars = { goods: '3 Honeycakes', why, at: 'the Brindlehollow board', p: g.p.name };
    expect(said1(ROLE_LINES.eatPost, vars).map((t) => `${a.name}: ${t}`)).toContain(said.pop());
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
  it.todo('a guest who already had 2 Honeycakes in the bag has those 2 left: only what was shared is eaten');
  it.todo('nothing is left to put to use later: after the meal, 40 minutes of realm time (g.s.time += 60 and tickQuests(g), 40 times) and the guest teleported into the outpost say nothing more, add no deed and take nothing from the bag');
  it.todo('a guest who went offline after posting (a.online = false, before ROLE_AWAY has passed) is still thanked for and the goods are eaten, with the deed, but no `eaten` line is said');
  it.todo('while the realm is quiet (sim.quiet = true): no line at all, the deed and the empty plate all the same');
  it.todo('nobody fits: the cook stands in, the card reads `alone`, and handOverTo at the Hearth with 3 Honeycakes in the bags finishes the step: no deed, no adventurer\'s line, the 3 gone from the bags and counted in g.s.ledger.matOut.quest');
  it.todo('a role with no `eats` is as before: q_palisade\'s builder is thanked from ROLE_LINES.thanks, has the "Was given" deed, and still holds the 8 planks when the step is done');
  it.todo('no dice: posting, serving and eating leave g.r.state, g.sim.r.state and needsRng(g).state as they were');
  it.todo('two players at the same step (second(g, "Bryn"), as in tests/s33b-kit.ts), two adventurers about: each has a Need of their own, the first player\'s cakes finish the first player\'s quest only, and after tickQuests as each of them the second\'s Need is still on the board (playerFill of the other\'s Need is "gone")');
});

describe('the hint clock', () => {
  it.todo('an errand with hints: over tickQuests(g) called NUDGE_AT[1] times, q_door_below emits `!nudge:q_door_below` exactly at NUDGE_AT[0] and NUDGE_AT[1] (hear(g)), and questView(g, id).nudges has 0, then 1, then 2 of them');
  it.todo('an errand without hints keeps no clock: after 100 ticks run(g, "q_smoke_first").p is undefined and its saved run has no "p"');
  it.todo('set aside, the clock stands still; taken again, it goes on from where it was; saved and loaded (reload), it is the same');
  it.todo('the clock runs on whatever the step: q_door_below moved to its last step at NUDGE_AT[0] keeps its first hint and gets the second at NUDGE_AT[1]');
});

describe('a croft of one\'s own', () => {
  it.todo('q_laid_table is on offer to the solo player with the goal `skep`, not without it; to a second player of the same Game with the same goals and level its status is "locked" and accept answers in words, while q_door_below is on offer to both');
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
void [NUDGE_AT, DOOR];
