// Polish: 'zone' quest marks get a marker (an edge arrow toward the land, quiet inside it) and an area chip on the HUD
// quest line; a give role held by an adventurer points at the Contract Board, whose reserved notice is marked.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { GOAL_ORDER } from '../src/game/goals';
import { findTarget, zoneLabel, type MarkerWorld } from '../src/game/goalmarker';
import { STAND_IN, accept, markerSpec, pinQuest, tickQuests } from '../src/game/quests';
import { roleNeed } from '../src/game/needs';
import { hudArea, hudQuest, hudQuestHtml } from '../src/ui/questbook';
import { needsBoardHtml } from '../src/ui/needsboard';
import type { AgentState } from '../src/game/state';

const SEED = 4242;
const C1 = 'q_palisade';

/** A flat little world: zone 1 west of x = 50, zone 2 east of it. */
const flat = (px: number, py: number): MarkerWorld => ({ px, py, nodes: [], stations: [], monsters: [], zoneAt: (x) => (x < 50 ? 1 : 2), mapW: 100, mapH: 100 });

describe('goalmarker: a zone target', () => {
  it('points a few tiles into the nearest land from outside, with the distance to its edge', () => {
    const t = findTarget({ zone: [2] }, flat(10, 40))!;
    expect(t).toMatchObject({ kind: 'zone', ref: '2', label: 'The Mirefen' });
    expect(t.x).toBeGreaterThan(50);
    expect(Math.abs(t.y - 40)).toBeLessThan(3);
    expect(t.dist).toBeGreaterThan(38);
    expect(t.dist).toBeLessThan(43);
  });

  it('keeps quiet inside the land, and without a zone lookup', () => {
    expect(findTarget({ zone: [2] }, flat(70, 40))).toBeNull();
    expect(findTarget({ zone: [1, 2] }, flat(10, 40))).toBeNull();
    expect(findTarget({ zone: [2] }, { ...flat(10, 40), zoneAt: undefined })).toBeNull();
    expect(findTarget({ zone: [3] }, flat(10, 40))).toBeNull();
  });

  it('names lands the way the cards do', () => {
    expect(zoneLabel(0)).toBe('Brindlehollow');
    expect(zoneLabel(1)).toBe('The Greenwood');
    expect(zoneLabel(2)).toBe('the Mirefen');
  });
});

describe('quests: zone marks and the role board', () => {
  function hero(online: number): Game {
    const g = new Game(newGame('Q', SEED), SEED);
    g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
    g.p.xp.combat = xpForLevel(18);
    const keep = g.s.agents.slice(0, online);
    for (const a of g.s.agents) {
      a.toggleAt = g.now + 1e9;
      a.quitAt = Infinity;
      a.online = keep.includes(a);
    }
    g.s.nextAgentAt = Infinity;
    for (const a of keep as AgentState[]) {
      a.xp.combat = xpForLevel(18);
      a.personality = 'crafter';
      a.gold = 5000;
      a.task = { kind: 'idle', until: g.now + 1e6 };
      (g.sim as any).runtime(a);
      (g.sim as any).restat(a);
      a.hp = g.sim.stats(a).maxHp;
    }
    expect(accept(g, C1)).toBe(true);
    pinQuest(g, C1);
    return g;
  }
  const inZone = (g: Game, z: number) => {
    for (let y = 0; y < g.world.mapH; y += 2) for (let x = 0; x < g.world.mapW; x += 2) if (g.world.zoneAt(x, y) === z && g.world.walkable(x, y)) return [x, y];
    throw new Error('no tile');
  };

  it('a camp step marks its land: an arrow from town, an area chip that turns green inside', () => {
    const g = hero(0);
    const run = g.p.quests!.a[C1];
    run.s = 3;
    expect(markerSpec(g)).toEqual({ key: `q:${C1}:3`, spec: { zone: [2] } });
    expect(hudArea(g, C1)).toEqual({ icon: '🧭', text: 'Head to the Mirefen', here: false });
    expect(hudQuestHtml(hudQuest(g), '')).toContain('Head to the Mirefen');
    const [x, y] = inZone(g, 2);
    g.p.x = x + 0.5;
    g.p.y = y + 0.5;
    expect(hudArea(g, C1)).toMatchObject({ here: true, text: 'Somewhere here, in the Mirefen' });
    expect(hudQuestHtml(hudQuest(g), '')).toContain('q-area here');
  });

  it("a role held by an adventurer points at the Contract Board, whose notice is marked as kept for the player's quest", () => {
    const g = hero(3);
    const run = g.p.quests!.a[C1];
    run.s = 2;
    tickQuests(g);
    expect(run.who).not.toBe(STAND_IN);
    expect(roleNeed(g.s, C1)).toBeTruthy();
    expect(markerSpec(g)).toEqual({ key: `q:${C1}:2:r`, spec: { station: 'contracts' } });
    expect(hudArea(g, C1)?.text).toBe('Their notice is on the Contract Board');
    const html = needsBoardHtml(g);
    expect(html).toContain('nd-reserved');
    expect(html).toContain('Kept for you: Stakes Against the Silt');
    // the reserved notice comes first
    expect(html.indexOf('class="recipe nd-reserved"')).toBe(html.indexOf('class="recipe'));
  });

  it('with the stand-in holding the role, the step falls back to its land', () => {
    const g = hero(0);
    const run = g.p.quests!.a[C1];
    run.s = 2;
    tickQuests(g);
    expect(run.who).toBe(STAND_IN);
    expect(markerSpec(g)?.spec).toEqual({ zone: [2] });
  });
});
