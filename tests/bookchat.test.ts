/** What adventurers say of the item book's goods (items2.md §2.7): each on the real event, its slots filled. */
import { describe, expect, it } from 'vitest';
import { PATTERNS, findRows, toolsOf } from '../src/data/itembook';
import { MAT, NODE_DEF } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { BOOKSAID } from '../src/data/names';
import { RECIPE, type Recipe } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { agentFinds, agentPart } from '../src/game/bookdrops';
import { fillLine } from '../src/game/chatter';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';

type Row = { id: string; a: AgentState; slots: Record<string, string> };
type Kind = keyof typeof BOOKSAID;

/** A solo game in which nobody but the chat's own hand moves, and one adventurer is there. */
function lone() {
  const g = new Game(newGame('Tess', 7), 7);
  for (const o of g.s.agents) o.online = false;
  const a = g.s.agents[0];
  Object.assign(a, { online: true, hp: 50, lastChat: -1e6, bag: {} });
  g.s.time += 1000;
  const got: { text: string; t: number }[] = [];
  g.on('chat', (m: { from: string; text: string }) => m.from === a.name && got.push({ text: m.text, t: g.now }));
  const sim = g.sim as unknown as { sayQueued(): void; online(): AgentState[] };
  sim.online = () => [a];
  const pass = (s: number) => {
    for (let i = 0; i < s * 2; i++) {
      g.s.time += 0.5;
      g.sim.chatter.tick();
      sim.sayQueued();
    }
  };
  const rows = () => (g.sim.chatter as unknown as { lately: Row[] }).lately.filter((x) => x.id.startsWith('book.'));
  return { g, a, got, pass, rows };
}
const lines = (kind: Kind, slots: Record<string, string>) => BOOKSAID[kind].one.map((t) => fillLine(t, slots));

/** The event told: the slots the talk asks for are filled, and one of its lines is said whole. */
function heard(k: ReturnType<typeof lone>, kind: Kind, slots: Record<string, string>) {
  expect(k.rows().map((x) => [x.id, x.a, x.slots])).toContainEqual([`book.${kind}`, k.a, slots]);
  expect(Object.keys(slots)).toEqual(BOOKSAID[kind].slots.split(' '));
  k.pass(290);
  const said = k.got.filter((l) => lines(kind, slots).includes(l.text));
  expect(said).toHaveLength(1);
  expect(said[0].text).not.toMatch(/\{\w*\}|undefined/);
}

const wolf = MONSTER.wolf;
const ruff = wolf.drops.find((d) => d.late)!;
type Kill = { rewardAgentKill(a: AgentState, level: number, xp: number, gold: number, drops: unknown[], mob: string, boss: boolean, gearMul: number, def: unknown): void };
/** Kills until the wolf leaves its part. */
function hunt(k: ReturnType<typeof lone>) {
  for (let i = 0; i < 2000 && !k.a.bag[ruff.id]; i++) (k.g.sim as unknown as Kill).rewardAgentKill(k.a, 1, 0, 0, [ruff], wolf.name, false, 0, wolf);
  expect(k.a.bag[ruff.id]).toBeGreaterThan(0);
}

describe('the item book is spoken of', () => {
  it('a part, off the beast it came from', () => {
    const k = lone();
    // (out of the player's sight: in it, the find on a beast may be told first, and then it is not told twice)
    k.a.x = k.g.p.x + 200;
    hunt(k);
    heard(k, 'part', { part: MAT[ruff.id].name, beast: wolf.name });
  });

  it('a find', () => {
    const k = lone();
    const at = Object.keys(NODE_DEF).find((id) => findRows(id).some((r) => !r.level))!;
    const row = findRows(at).find((r) => !r.level)!;
    agentFinds(k.g, k.a, at, 1000, 1);
    expect(k.a.bag[row.id]).toBeGreaterThan(0);
    heard(k, 'find', { find: MAT[row.id].name });
  });

  it('a named piece made', () => {
    const k = lone();
    const p = PATTERNS[0];
    const rcp = RECIPE[p.id];
    k.a.xp[p.skill] = xpForLevel(p.level);
    for (const i of rcp.inputs) k.a.bag[i.id] = i.qty;
    (k.g.sim as unknown as { craftOnce(a: AgentState, r: Recipe): void }).craftOnce(k.a, rcp);
    const made = k.rows().find((x) => x.id === 'book.gear')!;
    expect(made.slots.gear).toContain(p.name);
    heard(k, 'gear', { gear: made.slots.gear });
  });

  it('a tool worn out', () => {
    const k = lone();
    const tool = toolsOf(wolf.zone)[0];
    k.a.bag[tool] = 2;
    for (let i = 0; i < 4000 && k.a.bag[tool] === 2; i++, k.a.kills++) agentPart(k.g, k.a, ruff as never, wolf.zone, 1);
    expect(k.a.bag[tool]).toBe(1);
    heard(k, 'tool', { tool: MAT[tool].name });
  });

  it('one such word in 150 s, not one while the realm is silent, and no die of the sim for any of it', () => {
    const k = lone();
    const sim = k.g.sim as unknown as { quiet: boolean };
    sim.quiet = true;
    agentFinds(k.g, k.a, 'tree_pine', 1000, 1);
    expect(k.rows()).toHaveLength(0);
    sim.quiet = false;
    const dice = [k.g.r.state, k.g.sim.r.state];
    k.g.sim.chatter.saw('book.gear', k.a, undefined, { gear: 'Iron Rose' });
    k.g.sim.chatter.saw('book.tool', k.a, undefined, { tool: 'Paring Hook' });
    k.pass(290);
    const all = [...lines('gear', { gear: 'Iron Rose' }), ...lines('tool', { tool: 'Paring Hook' })];
    const said = k.got.filter((l) => all.includes(l.text));
    expect(said).toHaveLength(2);
    expect(said[1].t - said[0].t).toBeGreaterThanOrEqual(150);
    expect([k.g.r.state, k.g.sim.r.state]).toEqual(dice);
  });
});
