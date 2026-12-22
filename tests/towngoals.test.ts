// Goals in a walled town (docs/design/town/layout.md §5, ticket 2): the text of the places that moved, and the arrow
// that leads out through a gate. Offsets of the plan stand for world tiles (the hub at 0,0).
import { describe, expect, it } from 'vitest';
import { BRINDLEHOLLOW } from '../src/data/towns/brindlehollow';
import { GOALS, GOAL_TEXT_REALM, goalText } from '../src/game/goals';
import { findGoalTarget, throughGate, type GoalTarget, type MarkerGate } from '../src/game/goalmarker';

const gates: MarkerGate[] = BRINDLEHOLLOW.gates.map((g) => ({ x: g.at[0], y: g.at[1], out: g.out, shut: g.shut }));
/** Inside the plan's outline. */
const inTown = (x: number, y: number) => {
  let inside = false;
  const o = BRINDLEHOLLOW.outline;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [xi, yi] = o[i], [xj, yj] = o[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const gateAt = (id: string) => {
  const g = BRINDLEHOLLOW.gates.find((q) => q.id === id)!;
  return { x: g.at[0] + 0.5, y: g.at[1] + 0.5 };
};
const wellStand = BRINDLEHOLLOW.props.find((p) => p.id === 'well')!.stand!;
const WELL = [wellStand[0] + 0.5, wellStand[1] + 0.5] as const;

/** The first goal's target: one pine at (x, y), seen from (px, py). */
const pine = (x: number, y: number, px: number, py: number): GoalTarget =>
  findGoalTarget('chop', { px, py, nodes: [{ x, y, charges: 1, def: { id: 'tree_pine' } }], stations: [], monsters: [] })!;
const marked = (t: GoalTarget, px: number, py: number) => throughGate(t, px, py, gates, inTown);

describe('goal text on the realm', () => {
  it('names the places where the town plan puts them', () => {
    const hint = (id: string, realm: boolean) => goalText(GOALS.find((g) => g.id === id)!, realm).hint;
    expect(hint('tan', true)).toContain("at the end of Sawyers' Way, past the Workbench");
    expect(hint('talisman', true)).toContain('Highside');
    for (const [id, text] of Object.entries(GOAL_TEXT_REALM)) {
      const solo = GOALS.find((g) => g.id === id)!.hint;
      expect(hint(id, true), id).toBe(text);
      expect(hint(id, false), id).toBe(solo);
    }
    expect(hint('tan', false)).toContain('outside the north wall');
  });
});

describe('through the gate', () => {
  it('from the well, leads to the gate on the way to the target', () => {
    for (const [x, y, gate] of [[-4, 33, 'croft'], [57, -9, 'bridge']] as const) {
      const t = pine(x, y, ...WELL);
      const m = marked(t, ...WELL);
      expect(m, gate).toEqual({ ...t, ...gateAt(gate), dist: Math.hypot(gateAt(gate).x - WELL[0], gateAt(gate).y - WELL[1]) });
    }
  });

  it('keeps the target once outside', () => {
    const t = pine(-4, 33, 4.5, 38.5);
    expect(marked(t, 4.5, 38.5)).toBe(t);
  });

  it('keeps the target from 3 tiles inside the gate to the other side, without flicker', () => {
    const g = gateAt('croft');
    expect(inTown(g.x, g.y - 3)).toBe(true);
    for (const dy of [-3, -2, -1, 0, 1, 0, -1, 0, 1, 2]) {
      const t = pine(-4, 33, g.x, g.y + dy);
      expect(marked(t, g.x, g.y + dy), `${dy} from the gate`).toBe(t);
    }
    expect(marked(pine(-4, 33, g.x, g.y - 4), g.x, g.y - 4)).toMatchObject(g);
  });

  it('leaves a target inside the walls alone', () => {
    const t = pine(0, 10, ...WELL);
    expect(marked(t, ...WELL)).toBe(t);
  });

  it('never leads to a walled-up gate', () => {
    // just outside the Stair Gate, from just inside it: the way round by Bridge Gate
    const t = pine(56, 14, 46.5, 14.5);
    expect(marked(t, 46.5, 14.5)).toMatchObject(gateAt('bridge'));
  });

  it('gives the target itself where the world tells no gates or walls', () => {
    const t = pine(-4, 33, ...WELL);
    expect(throughGate(t, ...WELL)).toBe(t);
    expect(throughGate(t, ...WELL, [], inTown)).toBe(t);
    expect(throughGate(t, ...WELL, gates)).toBe(t);
  });
});
