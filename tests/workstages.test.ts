import { describe, expect, it } from 'vitest';
import { WORKS } from '../src/data/works';
import { WORK_LOOKS, workSites, workStage } from '../src/render/workstages';
import { World } from '../src/game/world';
import { WORLD_SEED } from '../src/game/save';

describe('work stages (Stonewright ticket 5)', () => {
  it('draws the stage of the finished courses, clamped', () => {
    expect([0, 1, 2, 3].map(workStage)).toEqual([0, 1, 2, 3]);
    expect(workStage(-1)).toBe(0);
    expect(workStage(NaN)).toBe(0);
    expect(workStage(7)).toBe(3);
  });

  it('every work has four stages of even rows, each taller than the last, palette complete', () => {
    for (const w of WORKS) {
      const look = WORK_LOOKS[w.id];
      expect(look, w.id).toBeTruthy();
      expect(look.stages.length).toBe(4);
      const width = look.stages[0][0].length;
      for (const m of look.stages) for (const r of m) expect(r.length, `${w.id}: "${r}"`).toBe(width);
      for (let i = 1; i < 4; i++) expect(look.stages[i].length).toBeGreaterThan(look.stages[i - 1].length);
      for (const m of look.stages) for (const r of m) for (const ch of r) if (ch !== '.') expect(look.pal[ch as 's'], ch).toBeTruthy();
    }
  });

  it('strings the warren fence with fine wire in 3D: posts without wire, a model a third the pixel size on the same rows', () => {
    const { stages, solid } = WORK_LOOKS.wk_mire_fence;
    expect(solid).toBeTruthy();
    stages.forEach((rows, i) => {
      expect(solid!.stages[i].map((r) => r.length)).toEqual(rows.map((r) => r.length));
      expect(solid!.stages[i].join('')).not.toContain('g');
      const wire = solid!.wire[i];
      expect(!!wire).toBe(rows.join('').includes('g'));
      if (!wire) return;
      expect(wire).toHaveLength(rows.length * solid!.fine);
      for (const r of wire) expect(r).toHaveLength(rows[0].length * solid!.fine);
      for (const ch of new Set(wire.join(''))) if (ch !== '.') expect(solid!.pal[ch]).toBeTruthy();
    });
  });

  it('lets water through the mill-race only once it is finished', () => {
    const wet = WORK_LOOKS.wk_greenwood_millrace.stages.map((m) => /[aAf]/.test(m.join('')));
    expect(wet).toEqual([false, false, false, true]);
  });

  it('places both works on open ground near their anchors, off the roads', () => {
    const world = new World(WORLD_SEED);
    const sites = workSites(world);
    expect(sites.map((s) => s.id).sort()).toEqual(WORKS.map((w) => w.id).sort());
    for (const s of sites) expect(world.walkable(s.x, s.y)).toBe(true);
    const yard = world.stations.find((s) => s.id === 'yard')!;
    const way = sites.find((s) => s.id === 'wk_brindle_way')!;
    expect(Math.hypot(way.x - yard.x, way.y - yard.y)).toBeLessThan(9);
    const fen = sites.find((s) => s.id === 'wk_fen_footing')!;
    expect(world.inOutpost(fen.x, fen.y)).toBe(false);
    expect(Math.hypot(fen.x - world.outpost!.gx, fen.y - world.outpost!.gy)).toBeLessThan(12);
    expect(workSites(world)).toBe(sites);
  });
});
