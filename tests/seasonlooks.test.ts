// The season's work as it is drawn (docs/design/works2.md 7; src/render/seasonlooks.ts). The states are staged on the save.
import { describe, expect, it, vi } from 'vitest';
import '../scripts/lib/nocanvas';
import { SEASON_WORKS } from '../src/data/seasonwork';
import { Game } from '../src/game/game';
import type { SeasonWorkSave } from '../src/game/seasonsave';
import { WORLD_SEED, newGame } from '../src/game/save';
import { seasonSite } from '../src/game/worksite';
import type { CroftHost } from '../src/render/homestead';
import { FLAG, FOUNDATIONS, LOAD, LOOK_H, LOOK_W, SCAFFOLD, SEASON_PAL, SEASON_TOPS, STAKES, UNLIT_PAL, badgeUp, drawSeasonWork, lookHeight, scaffoldRows, topRows } from '../src/render/seasonlooks';

const solid = (rows: readonly string[]) => rows.join('').replace(/\./g, '').length;
/** Rows from the highest painted one down to the ground. */
const tall = (rows: readonly string[]) => rows.length - rows.findIndex((r) => /[^.]/.test(r));

describe("the season's work: drawings", () => {
  it('seven drawings on one footprint 26 wide, the crown 40 tall: even rows, palette complete, each stage taller than the last', () => {
    expect(Object.keys(SEASON_TOPS).sort()).toEqual(SEASON_WORKS.map((w) => w.id).sort());
    const shared = [STAKES, FOUNDATIONS, SCAFFOLD];
    for (const m of [...shared, ...Object.values(SEASON_TOPS)]) for (const r of m) expect(r.length, r).toBe(LOOK_W);
    for (const m of [LOAD, FLAG]) for (const r of m) expect(r.length, r).toBe(m[0].length);
    for (const m of [...shared, LOAD, FLAG, ...Object.values(SEASON_TOPS)])
      for (const ch of new Set(m.join(''))) if (ch !== '.') expect(SEASON_PAL[ch] && UNLIT_PAL[ch], ch).toBeTruthy();
    expect([0, 1, 2, 3].map(lookHeight)).toEqual([STAKES.length, scaffoldRows(1).length, scaffoldRows(2).length, LOOK_H]);
    for (let i = 1; i < 4; i++) expect(lookHeight(i)).toBeGreaterThan(lookHeight(i - 1));
    // a crown is well over the scaffold it was raised in, and never over the rope's head of a raising (row 41)
    for (const w of SEASON_WORKS) {
      expect(tall(topRows(w.id, true)), w.id).toBeGreaterThan(tall(scaffoldRows(2)) + 10);
      expect(tall(topRows(w.id, true)), w.id).toBeLessThanOrEqual(40);
    }
    expect(FLAG.length).toBeGreaterThan(tall(scaffoldRows(2)));
  });

  it('a half-raised top is the crown cut down: the same pixels, fewer of them, none above the scaffold', () => {
    for (const w of SEASON_WORKS) {
      const whole = topRows(w.id, true), half = topRows(w.id, false);
      expect(whole).toHaveLength(LOOK_H);
      expect(half).toHaveLength(LOOK_H);
      half.forEach((r, y) => [...r].forEach((c, x) => c !== '.' && expect(c).toBe(whole[y][x])));
      expect(tall(half), w.id).toBeLessThanOrEqual(tall(scaffoldRows(2)));
      expect(solid(half) / solid(whole), w.id).toBeGreaterThan(0.2);
      expect(solid(half) / solid(whole), w.id).toBeLessThan(0.85);
    }
  });
});

function stage(over: Partial<SeasonWorkSave> = {}, three = true) {
  const g = new Game(newGame('Tester', 7), WORLD_SEED);
  const work: SeasonWorkSave = { idx: 0, at: g.now, pts: [0, 0, 0, 0], ready: 0, raised: 0, chest: 0, next: g.now + 1e6, lastRaise: 0, ...over };
  g.s.works = { ...g.s.works, season: work } as typeof g.s.works;
  const at = seasonSite(g)!;
  g.p.x = at.x + 0.5;
  g.p.y = at.y + 2;
  const drawn: HTMLCanvasElement[] = [], said: string[] = [], saidAt: number[] = [];
  const host = {
    three, t: 0, night: 0, draw: vi.fn((s: HTMLCanvasElement) => void drawn.push(s)), turned: vi.fn(), shadow: vi.fn(), light: vi.fn(), smoke: vi.fn(),
  } satisfies CroftHost;
  const badge = (text: string, _x: number, y: number) => (said.push(text), void saidAt.push(y - at.y));
  const frame = (seen = true) => {
    drawn.length = said.length = saidAt.length = 0;
    const list = drawSeasonWork(g, host, () => seen, badge);
    for (const d of list) d.f();
    return list;
  };
  return { g, work, host, drawn, said, saidAt, frame };
}

describe("the season's work: in the world", () => {
  it('says its name, its stage, what it waits for and the last load', () => {
    const s = stage({ raised: 2, ready: 2, last: 'Maren' });
    s.frame();
    expect(s.said).toEqual(['The Green Arch, 2 of 3', 'Last load: Maren']);
    expect(Math.min(...s.saidAt)).toBeGreaterThan(1);
    s.work.ready = 3;
    s.frame();
    expect(s.said).toEqual(['The Green Arch, 2 of 3', 'Ready to raise', 'Last load: Maren']);
    s.work.raise = { at: s.g.now - 1, until: s.g.now + 60, crew: [], ropes: [] };
    s.frame();
    // one line while it goes up, at the title's own place
    expect(s.said).toEqual(['The Green Arch, raising now']);
    expect(s.saidAt).toEqual([1.75]);
    delete s.work.raise;
    s.work.raised = 3;
    s.work.last = 'Odo';
    s.frame();
    expect(s.said).toEqual(['The Green Arch, 3 of 3', 'Last load: Odo']);
    s.g.p.x += 7;
    s.frame();
    expect(s.said).toEqual([]);
  });

  it("its lines stand clear of the player's own name, and move for nobody whose name is not in their way", () => {
    // (the name stands 1.3 over the feet; the lines at 1.75, 2.2 and 2.65)
    for (const lines of [1, 2, 3])
      for (let dy = 0; dy <= 6; dy += 0.25) {
        const up = badgeUp(lines, 0, dy) * 0.45;
        const near = Math.min(...Array.from({ length: lines }, (_, i) => Math.abs(1.75 + i * 0.45 - up - (dy - 1.3))));
        expect(near, `${lines} lines, ${dy}`).toBeGreaterThan(0.39);
      }
    expect([1, 2, 3].map((n) => badgeUp(n, 0, 3.5))).toEqual([0, 1, 2]);
    expect([badgeUp(3, 4, 3.5), badgeUp(3, 0, 2), badgeUp(3, 0, 5)]).toEqual([0, 0, 0]);
  });

  it('only the stage raised changes the work; a stage that lies ready adds two pictures, the load and its flag', () => {
    for (const raised of [0, 1, 2]) {
      const s = stage({ raised, ready: raised });
      s.frame();
      const before = [...s.drawn];
      s.work.pts = [300, 300, 300, 300];
      s.frame();
      expect(s.drawn).toEqual(before);
      s.work.ready = raised + 1;
      s.frame();
      expect(s.drawn.slice(0, -2)).toEqual(before);
      expect(s.drawn).toHaveLength(before.length + 2);
      // while a crew raises it, the load is on their rope
      s.work.raise = { at: s.g.now - 1, until: s.g.now + 60, crew: [], ropes: [] };
      s.frame();
      expect(s.drawn).toEqual(before);
      // its time is over, and the sim (every 5 s) has not ended it yet: the load does not flash back
      s.work.raise.until = s.g.now - 0.5;
      s.frame();
      expect(s.drawn).toEqual(before);
      expect(s.said).toEqual(['The Green Arch, raising now']);
    }
  });

  it('the crown stands without its scaffold, a different one each season, and is lit by night only', () => {
    for (const three of [true, false]) {
      const tops = new Set<HTMLCanvasElement>();
      for (let idx = 0; idx < 4; idx++) {
        const up = stage({ idx, raised: 1, ready: 1 }, three), s = stage({ idx, raised: 3, ready: 3 }, three);
        up.frame();
        s.frame();
        const base = up.drawn[0], frames = up.drawn.slice(1);
        expect(s.drawn[0]).toBe(base);
        expect(frames.length).toBeGreaterThan(0);
        for (const f of frames) expect(s.drawn).not.toContain(f);
        if (!three) expect(s.drawn).toHaveLength(2);
        tops.add(s.drawn[1]);
        expect(s.host.light).not.toHaveBeenCalled();
        s.host.night = 1;
        s.frame();
        expect(s.host.light).toHaveBeenCalled();
      }
      expect(tops.size).toBe(4);
    }
  });

  it('is nowhere in a rift, out of view or before a work has begun', () => {
    const s = stage({ raised: 1 });
    expect(s.frame()).toHaveLength(2); // the work, its words
    expect(s.frame(false)).toHaveLength(0);
    (s.g as { delve: unknown }).delve = {};
    expect(s.frame()).toHaveLength(0);
    (s.g as { delve: unknown }).delve = null;
    delete (s.g.s.works as { season?: SeasonWorkSave }).season;
    expect(s.frame()).toHaveLength(0);
  });

  it('a second frame makes nothing: the same list, the same drawable, the same pictures', () => {
    for (const three of [true, false]) {
      const s = stage({ raised: 2, ready: 3, idx: 2 }, three);
      const list = s.frame(), d = list[0], pics = [...s.drawn];
      expect(s.frame()).toBe(list);
      expect(list[0]).toBe(d);
      s.drawn.forEach((p, i) => expect(p).toBe(pics[i]));
    }
  });
});
