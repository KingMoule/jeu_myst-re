// The phone's corner in a fight (src/ui/fighthud.ts): when the goal card and the map make room, when they come back; and when a desktop's
// side menu lies along the top (uiscale.ts).
import { describe, expect, it } from 'vitest';
import { CALM, foldNext, goalKept, goalLine, GREAT_FAR, GREAT_NEAR, wantFold, type Fold, type FoldState, type Foe } from '../src/ui/fighthud';
import { tightDesktop } from '../src/ui/uiscale';

const foe = (dist: number, more: Partial<Foe> = {}): Foe => ({ dist, great: false, onMe: false, ...more });
const at = (level: Fold, until = 0): FoldState => ({ level, until });

describe('what the moment asks for', () => {
  it('a walk among foes that mind their own business changes nothing', () => {
    expect(wantFold([], false, Infinity, 0)).toBe(0);
    expect(wantFold([foe(2), foe(5)], false, Infinity, 0)).toBe(0);
  });
  it('a fight, whoever began it: one line', () => {
    expect(wantFold([], true, Infinity, 0)).toBe(1);
    expect(wantFold([foe(4, { onMe: true })], false, Infinity, 0)).toBe(1);
    expect(wantFold([], false, 0.5, 0)).toBe(1);
  });
  it('a great foe in sight: the map too, before a blow is struck, and until it is well away', () => {
    const great = (d: number) => [foe(d, { great: true })];
    expect(wantFold(great(GREAT_NEAR), false, Infinity, 0)).toBe(2);
    expect(wantFold(great(GREAT_NEAR + 1), false, Infinity, 0)).toBe(0);
    expect(wantFold(great(GREAT_NEAR + 1), false, Infinity, 2)).toBe(2);
    expect(wantFold(great(GREAT_FAR + 1), true, Infinity, 2)).toBe(1);
  });
});

describe('how it folds and comes back', () => {
  it('makes room at once', () => {
    expect(foldNext(at(0), 1, 10, false).level).toBe(1);
    expect(foldNext(at(1, 99), 2, 10, false).level).toBe(2);
  });
  it('comes back only after a calm, so that it does not flap from one foe to the next', () => {
    let s = foldNext(at(0), 1, 0, false);
    s = foldNext(s, 1, 5, false);
    expect(foldNext(s, 0, 5 + CALM - 0.1, false).level).toBe(1);
    expect(foldNext(s, 1, 5 + CALM - 0.1, false).until).toBeGreaterThan(5 + CALM);
    expect(foldNext(s, 0, 5 + CALM, false).level).toBe(0);
  });
  it('from a great foe back to a common fight, the map alone comes back', () => {
    const s = foldNext(at(0), 2, 0, false);
    expect(foldNext(s, 1, CALM - 1, false).level).toBe(2);
    expect(foldNext(s, 1, CALM, false).level).toBe(1);
  });
  it('nothing moves under a finger, either way', () => {
    expect(foldNext(at(0), 2, 10, true).level).toBe(0);
    expect(foldNext(at(2, 5), 0, 100, true).level).toBe(2);
    expect(foldNext(at(2, 5), 0, 100, false).level).toBe(0);
  });
});

it('the line says what the goal is and how far, and is a button', () => {
  expect(goalLine('x', 'First <b>', '2/6')).toMatch(/^<button[^>]*data-unfold[^>]*>.*First &lt;b&gt;.*<b>2\/6<\/b><\/button>$/);
  expect(goalLine('x', 'A walk')).not.toContain('<b>');
});

it('the side menu lies along the top only where windows would run over it', () => {
  expect(tightDesktop(1366, 1, false)).toBe(false);
  expect(tightDesktop(1280, 1, false)).toBe(false);
  expect(tightDesktop(1366, 1.5, false)).toBe(true);
  expect(tightDesktop(1920, 1.5, false)).toBe(false);
  expect(tightDesktop(1366, 1.5, true)).toBe(false);
  // (no room between the player's frame and the map for it)
  expect(tightDesktop(800, 1, false)).toBe(false);
});

it("a tip leaves the goal's title, count and instruction above it", () => {
  const both = goalKept('🎯', 'First Timber', '2/6', 'Tap a <b>pine</b>');
  expect(both).toMatch(/^<div class="g-kept">.*First Timber.*2\/6.*Tap a <b>pine<\/b>.*<\/div>$/);
  expect(goalKept('🎯', 'First Timber', '2/6')).toBe('<div class="g-title g-kept">🎯 First Timber <span class="g-n">2/6</span></div>');
  expect(goalKept('📜', "A <b> thing")).not.toMatch(/<b>|g-n/);
});
