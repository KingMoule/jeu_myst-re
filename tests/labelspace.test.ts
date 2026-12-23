import { describe, expect, it } from 'vitest';
import { HOLD_EDGE, LabelSpace, clearHud, clearShift, holdName, labelOpacity, slideClear } from '../src/render/labelspace';
import { RNG } from '../src/core/rng';

describe('screen label placement', () => {
  it("holds a service's name on the screen while its door is in view", () => {
    const out = { dx: 0, dy: 0, edge: 0 };
    const hold = (l: number, t: number, doorX: number, doorY: number, roof = true) => (holdName(l, t, l + 80, t + 20, doorX, doorY, roof, 1280, 720, out), { ...out });
    expect(hold(600, 200, 640, 400)).toEqual({ dx: 0, dy: 0, edge: 1 }); // all in view: untouched
    expect(hold(600, -150, 640, 200)).toEqual({ dx: 0, dy: 150 + HOLD_EDGE, edge: 1 }); // the roof is past the top
    expect(hold(-50, 200, 40, 400)).toEqual({ dx: 50 + HOLD_EDGE, dy: 0, edge: 1 }); // cut by a side
    expect(hold(1240, 200, 1250, 400).dx).toBe(1280 - HOLD_EDGE - 1320);
    expect(hold(600, -150, 640, 30).edge).toBe(0); // the door is up there too
    expect(hold(600, -150, 640, 730).edge).toBe(0); // or out of view
    expect(hold(600, -30, 640, 60, false)).toEqual({ dx: 0, dy: 0, edge: 0 }); // a board's name leaves with the board
    // no step as the door comes in, from the top or from a side
    for (const at of [(k: number) => hold(600, k - 260, 640, k), (k: number) => hold(k - 90, 200, k, 400)]) {
      let last = 0;
      for (let k = 0; k < 320; k++) {
        const { edge } = at(k);
        expect(Math.abs(edge - last)).toBeLessThan(0.11);
        last = edge;
      }
      expect(last).toBe(1);
    }
  });

  it('keeps the linear scan result for fractional boxes, multiple heights and hover priorities', () => {
    const rng = new RNG(91);
    const space = new LabelSpace();
    const boxes: number[][] = [];
    let mismatch = 0;
    for (let frame = 0; frame < 8; frame++) {
      space.clear();
      boxes.length = 0;
      expect(space.tests).toBe(0);
      for (let i = 0; i < 350; i++) {
        const l = rng.next() * 1280 - 50;
        const t = rng.next() * 720 - 40;
        const r = l + 1 + rng.next() * 160;
        const b = t + 1 + rng.next() * 90;
        const skip = i % 7 === 0;
        const reference = !boxes.some(([x, y, endX, endY, badge]) =>
          !(skip && badge) && l < endX && r > x && t < endY && b > y);
        if (space.fits(l, t, r, b, skip) !== reference) mismatch++;
        if (reference || i < 8) {
          boxes.push([l, t, r, b, Number(i < 8)]);
          space.reserve(l, t, r, b, i < 8);
        }
      }
    }
    expect(mismatch).toBe(0);
  });

  it('handles shared edges, cross-band overlap, badges and clearing', () => {
    const space = new LabelSpace();
    space.reserve(20, 31, 30, 97, true);
    expect(space.fits(21, 96, 25, 98)).toBe(false);
    expect(space.fits(21, 96, 25, 98, true)).toBe(true);
    expect(space.fits(21, 97, 25, 98)).toBe(true);
    expect(space.fits(30, 32, 35, 36)).toBe(true);
    space.clear();
    expect(space.fits(21, 96, 25, 98)).toBe(true);
  });

  it('reduces rectangle checks in a dense, non-overlapping layout', () => {
    const space = new LabelSpace();
    for (let i = 0; i < 160; i++) {
      const x = (i % 12) * 100, y = Math.floor(i / 12) * 47;
      expect(space.fits(x, y, x + 80, y + 30)).toBe(true);
      space.reserve(x, y, x + 80, y + 30);
    }
    expect(space.tests).toBeLessThan((160 * 159 / 2) / 4);
  });

  it('fades both lines as one, never leaving a clipped edge', () => {
    const alpha = (x: number, y: number) => labelOpacity(x, y, x + 40, y + 25, 200, 100);
    expect(alpha(20, 20)).toBe(1);
    expect(alpha(20, 7)).toBe(0.5);
    for (const [x, y] of [[-1, 15], [10, 0], [159, 15], [10, 75]]) expect(alpha(x, y)).toBe(0);
  });
});

describe('a name under the HUD', () => {
  const chip = { x: 500, y: 8, w: 280, h: 22 };
  const move = (l: number, t: number, doorY: number, roof = true, rects = [chip]) => {
    const out = { dx: 0, dy: 0 };
    clearHud(l, t, l + 80, t + 20, l + 40, doorY, roof, 1280, rects, out);
    return [out.dx, out.dy];
  };
  it('steps down from under the chip while its door is clear, else aside, else stays', () => {
    expect(move(600, 13, 200)).toEqual([0, 21]);
    // (it comes back up as the roof comes down: no jump)
    expect(move(600, 33, 200)).toEqual([0, 1]);
    expect(move(600, 34, 200)).toEqual([0, 0]);
    // the door just under it, or a low thing's name: to the nearer side
    expect(move(440, 13, 50)).toEqual([-24, 0]);
    expect(move(760, 13, 200, false)).toEqual([24, 0]);
    // no short way out
    expect(move(600, 13, 50)).toEqual([0, 0]);
    // up from under the chat; a building's name goes further than a sign's
    const chat = [{ x: 10, y: 480, w: 430, h: 130 }];
    expect(move(100, 475, 640, true, chat)).toEqual([0, -19]);
    expect([move(100, 520, 640, true, chat), move(100, 520, 640, false, chat)]).toEqual([[0, -64], [0, -64]]);
    expect([move(100, 530, 640, true, chat), move(100, 530, 640, false, chat)]).toEqual([[0, -74], [0, 0]]);
    // its door is under the panel as well: nothing to name
    expect(move(100, 475, 600, true, chat)).toEqual([0, 0]);
    // not under another panel, nor off the screen
    expect(move(600, 13, 200, true, [chip, { x: 590, y: 34, w: 100, h: 30 }])).toEqual([0, 0]);
    expect(move(20, 20, 30, true, [{ x: 40, y: 10, w: 300, h: 60 }])).toEqual([0, 0]);
    expect(move(900, 300, 400)).toEqual([0, 0]);
  });
});

describe("a place's plate", () => {
  it('lies on no name: the nearest clear line, kept while it stays clear, back once its own is free', () => {
    const name = [100, 90, 160, 110];
    const shift = (boxes: number[], was = 0, height = 720) => {
      const space = new LabelSpace();
      for (let i = 0; i < boxes.length; i += 4) space.reserve(boxes[i], boxes[i + 1], boxes[i + 2], boxes[i + 3]);
      return clearShift(space, 80, 80, 200, 104, 13, 8, was, height);
    };
    expect(shift([300, 90, 360, 110])).toBe(0);
    expect(shift(name)).toBe(-26); // up two lines: its foot is at 78, the name's top at 90
    expect(shift([...name, 100, 40, 160, 80])).toBe(39); // somebody above as well: down
    expect(shift(name, 39)).toBe(39); // no hop between two ways out
    expect(shift([300, 90, 360, 110], 39)).toBe(0);
    expect(shift([0, 0, 400, 720])).toBe(0); // nowhere: where it always was
    expect(shift(name, 0, 110)).toBe(-26);
  });
});

describe('a plate beside a panel', () => {
  const goals = [{ x: 258, y: 199, w: 124, h: 124 }];
  it('slides out from under it, keeps the start of its words in sight, and stays put when nothing cuts it', () => {
    expect(slideClear(80, 260, 330, 280, 390, goals)).toBe(-76);
    expect(slideClear(80, 340, 330, 360, 390, goals)).toBe(0);
    expect(slideClear(20, 260, 330, 280, 390, goals)).toBe(-16); // too wide for the room: from the edge on
    expect(slideClear(-30, 500, 200, 520, 390, [])).toBe(34);
    expect(slideClear(60, 20, 200, 40, 390, [{ x: 8, y: 8, w: 100, h: 80 }])).toBe(52);
  });
});
