// A town's plan as the ground's painter reads it (ticket G1, docs/design/town/kit.md).
import { describe, expect, it } from 'vitest';
import { BRINDLEHOLLOW } from '../src/data/towns/brindlehollow';
import type { TownPlan, XY } from '../src/data/towns/types';
import { townGround } from '../src/render/townground';
import { lineDistance, paintTownGround } from '../src/render/townsurface';

/** A plan with a grid of its own and nothing else unless given. */
const plan = (rows: string[], more: Partial<TownPlan> = {}): TownPlan => ({
  ...BRINDLEHOLLOW, origin: [0, 0], rows, plots: [], streets: [],
  legend: { '.': 'own', ',': 'grass', _: 'yard', ':': 'earth', '%': 'gravel', '=': 'cobble', '+': 'sett', '/': 'steps', '"': 'bed', '~': 'gutter', p: 'plank', w: 'water', '#': { edge: 'wall' } },
  ...more,
});
/** The surfaces of a plan's rows, tile by tile. */
const read = (p: TownPlan, at: XY = [0, 0]) => {
  const g = townGround(p, at);
  return p.rows.map((r, j) => [...r].map((_, i) => g.tile(at[0] + p.origin[0] + i, at[1] + p.origin[1] + j)));
};
const PLOT = { id: 'h', key: 'h', rect: [0, 0, 1, 1], storeys: 1, type: 'cottage', door: null, quarter: 'q' } as const;

describe("a town's plan for the ground's painter", () => {
  it('gives each legend kind its surface, the land to own and water', () => {
    expect(read(plan(['.,_:%=+/"~pw'], { plots: [] }))[0]).toEqual([null, 'grass', 'yard', 'earth', 'gravel', 'cobble', 'sett', 'steps', 'bed', 'gutter', 'plank', null]);
  });

  it('lays yard under a house', () => {
    expect(read(plan(['+++', '+h+', '+++'], { plots: [PLOT] }))[1][1]).toBe('yard');
  });

  it('gives a prop in the middle of a square the square', () => {
    expect(read(plan(['+++', '+*+', '+++']))[1][1]).toBe('sett');
  });

  it('takes the commonest of the eight around, the harder on a tie', () => {
    expect(read(plan([':::', ':*+', '+++']))[1][1]).toBe('sett'); // four of each
    expect(read(plan(['___', '_*+', '++.']))[1][1]).toBe('yard'); // four against three
  });

  it('looks a ring further, then lays yard', () => {
    expect(read(plan(['=====', '=***=', '=***=', '=***=', '====='])).map((r) => r[2])).toEqual(['cobble', 'cobble', 'cobble', 'cobble', 'cobble']);
    expect(read(plan(['...', '.*.', '...']))[1][1]).toBe('yard');
  });

  it("gives an edge the town side's ground, though the land lies outside", () => {
    expect(read(plan(['...', '###', '___'], { outline: [[-1, 0.5], [9, 0.5], [9, 9], [-1, 9]] }))[1]).toEqual(['yard', 'yard', 'yard']);
  });

  it('leaves the land its own ground at the outer foot of the wall', () => {
    expect(read(plan(['...', '###', '___'], { outline: [[-1, 1.5], [9, 1.5], [9, 9], [-1, 9]] }))[1]).toEqual([null, null, null]);
  });

  it('lays a street with what is commonest under its middle line, earth when nothing will do', () => {
    const street = (rows: string[]) => townGround(plan(rows, { streets: [{ name: 's', line: [[0, 0], [4, 0]], width: 2 }] }), [0, 0]).streets[0].surface;
    expect(street(['==::_'])).toBe('cobble'); // a tie: the harder
    expect(street(['=:::_'])).toBe('earth');
    expect(street(['__,,~'])).toBe('earth');
    expect(street(['__//,'])).toBe('sett'); // steps are plain setts (ruling A11)
    expect(street(['+____'])).toBe('sett'); // yard is no street's surface
  });

  it('moves with the origin and with the hub', () => {
    const p = plan([':%', '_+'], { origin: [-3, -2], streets: [{ name: 's', line: [[-3, -2], [-2, -2]], width: 1.5 }] });
    const g = townGround(p, [100, 200]);
    expect([g.tile(97, 198), g.tile(98, 198), g.tile(97, 199), g.tile(98, 199)]).toEqual(['earth', 'gravel', 'yard', 'sett']);
    expect([g.tile(96, 198), g.tile(99, 198), g.tile(97, 197), g.tile(97, 200)]).toEqual([null, null, null, null]);
    expect(g.streets[0].width).toBe(1.5);
    expect([g.streets[0].line[0], g.streets[0].line.at(-1)]).toEqual([[97.5, 198.5], [98.5, 198.5]]);
    expect(townGround(p, [100, 200])).toBe(g);
    expect(townGround(p, [0, 0]).tile(-3, -2)).toBe('earth');
  });

  it('paints a street over the tiles the plan counts in it, and no others', () => {
    const p = plan(['.'], { streets: [{ name: 's', line: [[2, 7], [13, 7]], width: 3 }] }), d = new Uint8ClampedArray(256 * 256 * 4);
    paintTownGround(d, 256, 0, 0, townGround(p, [0, 0]));
    const rows = Array.from({ length: 16 }, (_, y) => y).filter((y) => d[((y * 16 + 8) * 256 + 8 * 16) * 4 + 3]);
    expect(rows).toEqual([6, 7, 8]);
  });
});

describe("Brindlehollow's ground", () => {
  const p = BRINDLEHOLLOW, at: XY = [640, -300], g = townGround(p, at);
  const tile = (x: number, y: number) => g.tile(at[0] + x, at[1] + y);

  it('keeps every street, its width, and the surface its tiles give it', () => {
    expect(g.streets.slice(0, p.streets.length).map((s) => s.width)).toEqual(p.streets.map((s) => s.width));
    expect(Object.fromEntries(p.streets.map((s, i) => [s.name, g.streets[i].surface]))).toEqual({
      Highside: 'cobble', 'Nosebag Lane': 'cobble', 'Lodge steps': 'earth', 'the Snicket': 'earth', 'Slack lane': 'earth', 'Fell lane': 'earth',
      'Slack footpath': 'earth', 'north street': 'cobble', 'Ledger Steps': 'sett', 'Axle Street': 'cobble', 'the Long Wait': 'cobble', 'west way': 'earth',
      'South Street': 'cobble', 'Croft Gate path': 'earth', "Sawyers' Way": 'earth', 'Stair Street': 'cobble', 'Quiet Street': 'cobble', 'Wagon Row': 'cobble',
      'the lane by the Hearth': 'cobble', 'Tailboard Lane': 'cobble', 'Linen Lane': 'earth', 'the Cut': 'earth',
    });
  });

  it('paves the well and the fingerpost like the square they stand in', () => {
    for (const id of ['well', 'fingerpost']) {
      const [x, y, w, h] = p.props.find((q) => q.id === id)!.rect;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) expect(tile(x + i, y + j), id).toBe('sett');
    }
  });

  it('runs the Rinse as one line through its tiles, over every street that crosses it', () => {
    const lines = g.streets.slice(p.streets.length), bare: string[] = [];
    expect(lines.map((l) => l.surface)).toEqual(['gutter']);
    p.rows.forEach((r, j) => [...r].forEach((c, i) => { if (c === '~') expect(tile(p.origin[0] + i, p.origin[1] + j)).not.toBe('gutter'); }));
    p.rows.forEach((r, j) => [...r].forEach((c, i) => {
      if (c !== '~') return;
      const x = at[0] + p.origin[0] + i, y = at[1] + p.origin[1] + j, all = new Uint8ClampedArray(32 * 32 * 4), alone = new Uint8ClampedArray(32 * 32 * 4);
      if (lineDistance(lines[0].line, x + 0.5, y + 0.5) > 1) bare.push(`${x - at[0]},${y - at[1]} is off the line`);
      paintTownGround(all, 32, x, y, g);
      paintTownGround(alone, 32, x, y, { tile: () => null, streets: lines });
      let shown = 0;
      for (let o = 0; o < alone.length; o += 4) if (alone[o + 3]) {
        shown++;
        // (its edge blocks are darker where they meet other paving)
        const q = o / 4, mid = lineDistance(lines[0].line, x + ((q % 32) + 0.5) / 16, y + (Math.floor(q / 32) + 0.5) / 16) < 0.2;
        if (mid && all[o] !== alone[o]) bare.push(`${x - at[0]},${y - at[1]} is paved over`);
      }
      if (!shown) bare.push(`${x - at[0]},${y - at[1]} has none`);
    }));
    expect([...new Set(bare)]).toEqual([]);
  });

  it('knows where houses and the wall stand', () => {
    const v = p.plots.find((q) => q.key === 'V')!.rect;
    expect([g.built!(at[0] + v[0], at[1] + v[1]), g.built!(at[0] + v[0], at[1] + v[1] + v[3]), g.built!(at[0], at[1])]).toEqual([true, false, false]);
  });

  it('leaves no tile inside the outline without a surface', () => {
    const inside = (x: number, y: number) => p.outline.reduce((c, [ax, ay], i) => {
      const [bx, by] = p.outline.at(i - 1)!;
      return by > y !== ay > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !c : c;
    }, false);
    const bare: XY[] = [];
    p.rows.forEach((r, j) => [...r].forEach((_, i) => { const x = p.origin[0] + i, y = p.origin[1] + j; if (inside(x, y) && !tile(x, y)) bare.push([x, y]); }));
    expect(bare).toEqual([]);
  });

  /** The paving of the town alone, block by block, in the box (x, y, w x h) of offsets: its tones tell a sett from a cobble. */
  const shown = (x: number, y: number, w: number, h: number) => {
    const d = new Uint8ClampedArray(128 * 128 * 4), out: number[] = [];
    for (let j = 0; j < h * 2; j++) for (let i = 0; i < w * 2; i++) {
      const X = at[0] + x + i / 2, Y = at[1] + y + j / 2, tx = Math.floor(X / 8) * 8, ty = Math.floor(Y / 8) * 8;
      d.fill(0);
      paintTownGround(d, 128, tx, ty, g);
      let sum = 0;
      for (let q = 0; q < 8; q++) for (let r = 0; r < 8; r++) sum += d[((((Y - ty) * 16 + q) | 0) * 128 + (((X - tx) * 16 + r) | 0)) * 4];
      out.push(sum / 64);
    }
    return out;
  };

  it('lays the Ledger Steps square, by the tiles alone', () => {
    const i = p.streets.findIndex((s) => s.name === 'Ledger Steps');
    expect(g.streets[i].tiled).toBe(true);
    const steps: XY[] = [];
    for (let y = -26; y < -12; y++) for (let x = -10; x < 10; x++) if (tile(x, y) === 'steps') steps.push([x, y]);
    const xs = steps.map((s) => s[0]), ys = steps.map((s) => s[1]), w = Math.max(...xs) - Math.min(...xs) + 1, h = Math.max(...ys) - Math.min(...ys) + 1;
    expect(steps.length).toBe(w * h);
    // paved to its corners: pale setts there, not the ground beside
    for (const [x, y] of [[Math.min(...xs), Math.max(...ys)], [Math.max(...xs), Math.max(...ys)]]) expect(Math.min(...shown(x, y, 1, 1))).toBeGreaterThan(112);
  });

  it('ends no paved street in a round stub, and starts the Rinse at the well', () => {
    p.streets.forEach((s, i) => {
      if (g.streets[i].surface !== 'cobble') return;
      s.line.forEach(([x, y], k) => {
        if (k && k < s.line.length - 1) return;
        const same = p.streets.some((t, j) => j !== i && g.streets[j].surface === 'cobble' && lineDistance(t.line, x, y) < t.width / 2 + 0.4);
        expect(g.streets[i].ends![k ? 1 : 0] === 'round', `${s.name} at ${x},${y}`).toBe(same);
      });
    });
    const [wx, wy, ww, wh] = p.props.find((q) => q.id === 'well')!.rect, line = g.streets[p.streets.length].line;
    const near = Math.min(...[line[0], line[line.length - 1]].map(([x, y]) => Math.max(at[0] + wx - x, x - (at[0] + wx + ww), at[1] + wy - y, y - (at[1] + wy + wh))));
    expect(near).toBeLessThan(0.3);
  });

  it('grows grass in the path across the Slack only', () => {
    expect(p.streets.filter((_, i) => g.streets[i].green).map((s) => s.name)).toContain('Slack footpath');
    expect(p.streets.filter((_, i) => g.streets[i].green).map((s) => s.name)).not.toContain('west way');
  });
});
