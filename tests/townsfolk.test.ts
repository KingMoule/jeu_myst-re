// The residents of the starting town, slice B1 (docs/design/town/people.md): who they are against the real plan.
import { describe, expect, it } from 'vitest';
import { BOONS, MAT } from '../src/data/items';
import { MARK_IDS, MARKS, POT_BOON, POT_TAKES, SEATS, TOWNSFOLK, TOWNSFOLK_HUB, TOWN_BODIES, FAIR_MATS } from '../src/data/townsfolk';
import type { XY } from '../src/data/towns/types';
import { PATRON_BY_ID } from '../src/game/contracts';
import { cellBlocks, insideTown, townOf } from '../src/game/realm/town';
import { townWays } from '../src/game/realm/townways';

const town = townOf(TOWNSFOLK_HUB)!;
const { plan } = town;
const spots = (key: string): XY[] => {
  const s = plan.seats[key];
  return [...s.work, s.rain, ...s.dusk, ...(s.night ? [s.night] : [])];
};
const same = (a: XY, b: XY) => a[0] === b[0] && a[1] === b[1];
/** The service whose front row (the tiles under its south wall) a spot is on. */
const frontOf = ([x, y]: XY) => plan.plots.find((p) => p.service && x >= p.rect[0] && x < p.rect[0] + p.rect[2] && y === p.rect[1] + p.rect[3])?.service;

describe('the cast on the plan', () => {
  it('each has its spots and its home, a name of two words, a patron the board knows', () => {
    // (a new seat goes last: the order of TOWN_BODIES gives the places round a gathering)
    expect(SEATS).toEqual(['trader', 'vault_clerk', 'apothecary', 'smith', 'gate_wardens', 'courier', 'innkeeper', 'registrar']);
    expect(new Set(TOWN_BODIES.map((b) => b.body.key)).size).toBe(TOWN_BODIES.length);
    for (const seat of SEATS) {
      const d = TOWNSFOLK[seat];
      expect(d.id).toBe(`tf_${seat}`);
      expect(d.question.endsWith('?')).toBe(true);
      if (d.patron) expect(PATRON_BY_ID[d.patron], seat).toBeTruthy();
      for (const b of d.bodies) {
        expect(b.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
        const s = plan.seats[b.key];
        expect(s, b.key).toBeTruthy();
        expect(plan.plots.find((p) => p.key === s.home)?.door, b.key).toBeTruthy();
      }
    }
  });

  it('the place on the card is a street or a gate of the plan', () => {
    const places = new Set([...plan.plots.map((p) => p.street?.toLowerCase()), ...plan.gates.map((g) => g.name.toLowerCase())]);
    for (const seat of SEATS) expect(places.has(TOWNSFOLK[seat].place.toLowerCase()), seat).toBe(true);
  });

  it('every spot can be walked on, lies inside the outline, and is no door and no stand', () => {
    const taken = [...plan.plots.map((p) => p.door), ...plan.props.map((p) => p.stand)].filter((p): p is XY => !!p);
    for (const { body } of TOWN_BODIES)
      for (const at of spots(body.key)) {
        const c = town.cell(at[0], at[1]);
        expect(c > 0 && !cellBlocks(c), `${body.key} ${at}`).toBe(true);
        expect(insideTown(town, at[0], at[1]), `${body.key} ${at}`).toBe(true);
        expect(taken.some((t) => same(t, at)), `${body.key} ${at}`).toBe(false);
      }
  });

  it('the spots on the front row of a service, where a click must find the person first, are these', () => {
    const on: string[] = [];
    for (const { body } of TOWN_BODIES) for (const at of new Set(spots(body.key).map(String))) {
      const f = frontOf(at.split(',').map(Number) as unknown as XY);
      if (f) on.push(`${body.key} ${at} ${f}`);
    }
    // (Sabeth and Kit in the rain moved a tile, out from under the Post's stalls; Linus tries the General Goods' lock from
    // before its awning, no longer on its front row: they were hidden, tests/townsight.test.ts)
    expect(on.sort()).toEqual([
      'apothecary 13,-12 alembic', 'courier -17,-3 market', 'innkeeper -5,15 hearth', 'smith 14,-3 forge', 'trader -13,-3 market',
      'vault_clerk -12,-14 bank', 'vault_clerk -13,-14 bank', 'vault_clerk -13,-3 market', 'vault_clerk 10,-3 forge',
    ]);
  });

  it("each leg of their day is open ground by the town's own ways, and none is longer than 45 s of their pace", () => {
    for (const { body } of TOWN_BODIES) {
      const s = plan.seats[body.key];
      const door = plan.plots.find((p) => p.key === s.home)!.door!;
      const day = (work: readonly XY[]) => [door, ...work, ...s.dusk, s.night ?? door, work[0]];
      for (const round of [day(s.work), day([s.rain])])
        for (let i = 1; i < round.length; i++) {
          const mid: [number, number][] = [];
          townWays(town).lead(round[i - 1][0], round[i - 1][1], round[i][0], round[i][1], 0, 0, mid);
          const pts = [round[i - 1], ...mid, round[i]];
          let len = 0;
          for (let k = 1; k < pts.length; k++) {
            const [ax, ay] = pts[k - 1];
            const [bx, by] = pts[k];
            const d = Math.hypot(bx - ax, by - ay);
            len += d;
            for (let q = 0; q <= d * 8; q++) {
              const u = d ? q / (d * 8) : 0;
              expect(cellBlocks(town.cell(Math.floor(ax + (bx - ax) * u + 0.5), Math.floor(ay + (by - ay) * u + 0.5))), `${body.key} ${pts[k - 1]} ${pts[k]}`).toBe(false);
            }
          }
          expect(len / 2.2, body.key).toBeLessThan(45);
        }
    }
  });
});

describe('the marks and the pot', () => {
  it('what they take exists, and a third of a mark is a whole number of goods', () => {
    for (const id of MARK_IDS) {
      const m = MARKS[id];
      expect(MAT[m.mat], id).toBeTruthy();
      expect(PATRON_BY_ID[m.patron], id).toBeTruthy();
      expect(m.whole % 3, id).toBe(0);
    }
    for (const mat of [...POT_TAKES, ...FAIR_MATS]) expect(MAT[mat], mat).toBeTruthy();
    expect(BOONS[POT_BOON].buff).toEqual({ stat: 'regen', value: 3, dur: 1200 });
  });
});
