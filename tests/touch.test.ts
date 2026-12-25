import { describe, expect, it } from 'vitest';
import { classifyGesture, echoOfTouch, LONG_PRESS_MS, noteTouch, pinchZoom, stickDir, TAP_SLOP, touchWords } from '../src/ui/touch';

describe('touch gestures', () => {
  it('classifies tap, long-press and drag', () => {
    expect(classifyGesture(0, 0, 100)).toBe('tap');
    expect(classifyGesture(TAP_SLOP - 1, 0, 200)).toBe('tap');
    expect(classifyGesture(3, 4, LONG_PRESS_MS + 10)).toBe('long');
    expect(classifyGesture(TAP_SLOP + 1, 0, 50)).toBe('drag');
    expect(classifyGesture(20, 20, LONG_PRESS_MS * 3)).toBe('drag'); // moving wins over holding
  });
  it('pinch zoom scales with finger distance and clamps', () => {
    expect(pinchZoom(2, 100, 150)).toBeCloseTo(3);
    expect(pinchZoom(2, 100, 50)).toBeCloseTo(1.25); // clamped at min
    expect(pinchZoom(3, 100, 400)).toBe(4); // clamped at max
    expect(pinchZoom(2.5, 0, 100)).toBe(2.5); // degenerate start
  });
  it('virtual stick gives a unit vector outside the dead zone', () => {
    expect(stickDir(2, 2)).toEqual({ x: 0, y: 0 });
    const d = stickDir(30, -40);
    expect(d.x).toBeCloseTo(0.6);
    expect(d.y).toBeCloseTo(-0.8);
  });
});

it("a mouse event right after a finger is the finger's echo; a real mouse later is not", () => {
  expect(echoOfTouch(5000)).toBe(false);
  noteTouch(5000);
  expect(echoOfTouch(5300)).toBe(true);
  expect(echoOfTouch(7000)).toBe(false);
});

describe('touch-aware action hints', () => {
  it('leaves desktop text unchanged', () => {
    const s = 'Shift-click or right-click items. Click: equip · Right-click: options';
    expect(touchWords(s, false)).toBe(s);
  });
  it('rewords mouse and keyboard hints for touch', () => {
    expect(touchWords('Shift-click or right-click items in your bags to sell them.', true)).toBe('Long-press items in your bags to sell them.');
    expect(touchWords('Click: equip · Right-click: options', true)).toBe('Tap: equip · Long-press: options');
    expect(touchWords('When hurt, press E (or click the 🧪 slot) to drink.', true)).toBe('When hurt, tap the 🧪 slot to drink.');
    expect(touchWords('Click a monster to attack it.', true)).toBe('Tap a monster to attack it.');
    expect(touchWords('Its traits are shown on hover.', true)).toBe('Its traits are shown on a long press.');
    expect(touchWords('Gathering: click trees', true)).toBe('Gathering: tap trees');
    expect(touchWords('Click or drag items between your bags', true)).toBe('Tap items between your bags');
    expect(touchWords('Nothing listed. Right-click gear in your bags to list it.', true)).toBe('Nothing listed. Long-press gear in your bags to list it.');
  });
});
