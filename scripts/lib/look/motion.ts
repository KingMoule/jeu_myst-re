/**
 * Blows, moment by moment (docs/design/look3.md, S2): each row is a weapon or a creature's body, each cell a moment
 * before or after the blow lands. Only the timers are set by hand: what the body does with them is the renderer's.
 */
import { RNG } from '../../../src/core/rng';
import { MONSTERS, REALM2_MONSTERS } from '../../../src/data/monsters';
import { makeItem } from '../../../src/game/loot';
import { figures, FRAMES, type FamilyOut, type Finding, type Subject } from './families';
import { apart, clockAt } from './measure';
import { G, is3d, sheet, type Cell } from './stage';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Seconds from the landing: at rest, drawing back, about to land, landing, landed, coming home. */
const MOMENTS = [-0.6, -0.16, -0.03, 0.04, 0.1, 0.2, 0.36];
/** The moments the two readings are taken at, by their place in MOMENTS. */
const REST = 0, WOUND = 2, THROWN = 4;
/** Under this share of two outlines apart, a strike looks like standing. */
const LEAST = 0.2;

const WEAPONS: [string, string | undefined][] = [['sword', 'sword'], ['axe', 'axe'], ['staff', 'staff'], ['bow', 'bow'], ['bare hands', undefined]];
const BEASTS = ['wolf', 'boar', 'slime', 'toad', 'golem', 'bear', 'imp', 'wraith', 'husk', 'bandit', 'serpent', 'troll', 'raider', 'kindlehound', 'crab', 'stag'];
/** What every fighter wears (with a helm, so that hair, which goes by the id, moves no outline). */
const WORN: [string, string][] = [['head', 'helm'], ['chest', 'cuirass'], ['legs', 'greaves']];

/** Stands a creature of this shape or id, its blow's clock at `at`. */
function beast(shape: string, at: number, id: number): Subject['put'] {
  const def = [...MONSTERS, ...REALM2_MONSTERS].find((m) => m.shape === shape || m.id === shape)!;
  return (x, y) => {
    const m = G().spawnLoose(def, 10, x, y);
    // (after somebody the page does not know: taken to be in reach, and struck the way it faces)
    Object.assign(m, { id, face: 1, target: 'nobody', size: Math.min(m.size, 1.3) });
    return (i) => void (m.atkTimer = clockAt(at, i, FRAMES, 1.6));
  };
}

/** Stands an adventurer with this weapon (none: bare hands), a foe a tile to the east, the blow's clock at `at`. */
function fighter(base: string | undefined, at: number, id: number): Subject['put'] {
  return (x, y) => {
    const g = G(), slots = base ? [['weapon', base], ...WORN] : WORN;
    const gear = Object.fromEntries(slots.map(([slot, b]) => [slot, makeItem(new RNG(5), b, 2, 10, 1)]));
    const a = { id: `blow${id}`, name: 'Look', personality: 'grinder', look: { tunic: '#3f6a4a', hair: '#2a2420', skin: '#c68a5c' }, x, y, hp: 1e6, gold: 0, xp: { ...g.p.xp }, gear, bag: {}, online: true, task: { kind: 'idle' }, beliefs: {}, joined: 0, kills: 0, deaths: 0 };
    g.s.agents.push(a);
    const rt = g.sim.runtime(a), foe = { x: x + 1, y, dead: false, hp: 1, id: 1 };
    return (i) => void ((rt.target = foe), (rt.timer = clockAt(at, i, FRAMES, rt.stats.atkInterval)));
  };
}

export async function motion(): Promise<FamilyOut> {
  const rows: [string, (at: number, id: number) => Subject['put']][] = [
    ...WEAPONS.map(([name, base]): (typeof rows)[number] => [name, (at, id) => fighter(base, at, id)]),
    ...BEASTS.map((shape): (typeof rows)[number] => [shape, (at, id) => beast(shape, at, id)]),
  ];
  // (a moment at a time, so that a row stands on the same spot, with the same id, in all of them: from another spot the
  // 3D camera sees another side of the same body, behind other tufts, and the readings would be mostly that)
  const shown: Awaited<ReturnType<typeof figures>>[] = [], findings: Finding[] = [], cells: Cell[] = [];
  for (const [i, at] of MOMENTS.entries())
    shown.push(await figures('A', rows.map(([name, make], r): Subject => ({ id: `${name}.${i}`, label: i ? `${at > 0 ? '+' : ''}${at}` : name, w: 2.2, h: 2.2, put: make(at, 500 + r) }))));
  rows.forEach(([name], r) => {
    const row = shown.map((moment) => moment[r]);
    const wound = apart(row[REST].mask, row[WOUND].mask), thrown = apart(row[WOUND].mask, row[THROWN].mask), worst = Math.min(wound, thrown);
    if (worst < LEAST) findings.push({ kind: 'motion: a strike looks like standing', what: name, value: worst });
    row.forEach((s, i) => {
      // (each reading under the picture it is of)
      const label = i === WOUND ? `${s.label}  back ${Math.round(100 * wound)}` : i === THROWN ? `${s.label}  blow ${Math.round(100 * thrown)}` : s.label;
      cells.push({ id: s.id, label, pic: s.day, read: i === REST ? { wound, thrown } : {} });
    });
  });
  return { sheets: sheet(`motion-${is3d() ? '3d' : '2d'}`, 'Blows: at rest, drawing back, about to land, landing, landed, coming home (back, blow: % of the outline that moved)', cells, MOMENTS.length, 0.8), findings };
}
