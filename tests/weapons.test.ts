import { describe, expect, it } from 'vitest';
import { BASE } from '../src/data/items';
import {
  ARROW_DEF,
  blowTrail,
  HELD_DEFS,
  heldAngle,
  heldPivot,
  nockedArrow,
  rhythmTrail,
  strike,
  STRIKE_IN,
  tipOffset,
  toolKind,
  TRAIL_FADE,
  TRAIL_INNER,
  TRAIL_LAG,
  trailArc,
  trailGlow,
  trailInner,
  weaponKind,
  workSwing,
  type HeldKind,
  twoHanded,
} from '../src/render/weapons';
import { PX } from '../src/render/three/voxel';

describe('held items', () => {
  const kinds = Object.keys(HELD_DEFS) as HeldKind[];

  it('every sprite is rectangular, gripped on a solid pixel and stands on a solid bottom row', () => {
    for (const k of kinds) {
      const d = HELD_DEFS[k];
      const w = d.rows[0].length;
      for (const r of d.rows) expect(r.length, k).toBe(w);
      expect(d.rows[d.grip[1]][d.grip[0]], k).not.toBe('.');
      expect(d.rows[d.rows.length - 1].replace(/\./g, '').length, k).toBeGreaterThan(0);
    }
  });

  it('mirroring moves the grip to the other side and mirrors the swing', () => {
    for (const k of kinds) {
      const a = heldPivot(k);
      const b = heldPivot(k, true);
      expect(b.pivX).toBeCloseTo(-a.pivX);
      expect(b.pivY).toBeCloseTo(a.pivY);
      expect(a.pivY).toBeGreaterThan(0);
      expect(a.pivY).toBeLessThan(HELD_DEFS[k].rows.length * PX);
    }
    const h = { ...heldPivot('sword'), rest: 0.6, arc: 1.6 } as Parameters<typeof heldAngle>[0];
    expect(heldAngle(h, -1, 0.5)).toBeCloseTo(-heldAngle(h, 1, 0.5));
  });

  it('every weapon base shows something, and gathering shows a tool', () => {
    for (const b of Object.values(BASE)) if (b.slot === 'weapon') expect(weaponKind(b.id), b.id).toBeDefined();
    expect(weaponKind(undefined)).toBeUndefined();
    expect(toolKind('logging', 'staff')).toBe('axe');
    expect(toolKind('mining', undefined)).toBe('pick');
    expect(toolKind('herbalism', undefined)).toBe('sickle');
    expect(toolKind('fishing', 'sword')).toBe('rod');
    expect(toolKind('something-else', 'bow')).toBe('bow');
  });

  it('every tip is a solid pixel; the rod leans out ahead and only sways', () => {
    for (const k of kinds) {
      const d = HELD_DEFS[k];
      expect(d.rows[d.tip[1]][d.tip[0]], k).not.toBe('.');
    }
    const o = { x: 0, y: 0 };
    // facing right at rest: the rod tip is ahead of the grip and well above it, and mirrors facing left
    const rest = heldAngle(HELD_DEFS.rod, 1, 0.5);
    tipOffset('rod', false, rest, o);
    expect(o.x).toBeGreaterThan(8);
    expect(o.y).toBeGreaterThan(8);
    const ox = o.x;
    tipOffset('rod', true, heldAngle(HELD_DEFS.rod, -1, 0.5), o);
    expect(o.x).toBeCloseTo(-ox);
    // untilted, a tip sits where the sprite says (y up)
    tipOffset('sword', false, 0, o);
    expect(o.x).toBeCloseTo(0);
    expect(o.y).toBeCloseTo(9);
    // a rod sways gently in [0, 1]; other tools strike in their rhythm
    for (let ph = 0; ph < 30; ph += 0.37) {
      expect(workSwing('rod', ph)).toBeGreaterThanOrEqual(0);
      expect(workSwing('rod', ph)).toBeLessThanOrEqual(1);
      expect(Math.abs(workSwing('rod', ph + 0.1) - workSwing('rod', ph))).toBeLessThan(0.02);
    }
    expect(workSwing('axe', Math.PI / 2)).toBeCloseTo(1);
    expect(workSwing('axe', -1)).toBe(0);
  });
});

describe('motion trails', () => {
  const span = { from: 0, to: 0, a: 0 };

  it('a blow trail follows the tip to where it lands, then fades in ~0.15 s as its tail catches up', () => {
    expect(blowTrail(-1, span).a).toBe(0);
    expect(blowTrail(Number.NaN, span).a).toBe(0);
    expect(blowTrail(0, span).a).toBe(0); // nothing swept yet
    // mid-stroke: the head is where the blade is (the strike curve), the tail behind it
    blowTrail(STRIKE_IN / 2, span);
    expect(span.a).toBe(1);
    expect(span.to).toBeCloseTo(strike(STRIKE_IN / 2));
    expect(span.from).toBe(0);
    // landing: the head on the landing spot, the tail TRAIL_LAG of the stroke behind
    blowTrail(STRIKE_IN, span);
    expect(span.to).toBeCloseTo(1);
    expect(span.from).toBeCloseTo(1 - TRAIL_LAG);
    // then it fades and shrinks, and is gone after TRAIL_FADE
    let a = 1;
    let len = span.to - span.from;
    for (let t = STRIKE_IN + 0.01; t < STRIKE_IN + TRAIL_FADE; t += 0.01) {
      blowTrail(t, span);
      expect(span.a).toBeLessThanOrEqual(a);
      expect(span.to - span.from).toBeLessThanOrEqual(len + 1e-9);
      a = span.a;
      len = span.to - span.from;
    }
    expect(blowTrail(STRIKE_IN + TRAIL_FADE, span).a).toBe(0);
    expect(STRIKE_IN + TRAIL_FADE).toBeLessThan(0.2);
    for (let t = 0; t < 1; t += 0.005) {
      blowTrail(t, span);
      expect(span.from).toBeLessThanOrEqual(span.to);
      expect(span.a).toBeGreaterThanOrEqual(0);
      expect(span.a).toBeLessThanOrEqual(1);
    }
  });

  it('a work rhythm leaves a trail only around each landing', () => {
    // the stroke lands at phase pi/2 (workSwing): the trail's head is there, and it is gone by the return swing
    rhythmTrail(Math.PI / 2, 9, span);
    expect(span.a).toBe(1);
    expect(span.to).toBeCloseTo(1);
    expect(rhythmTrail(Math.PI * 1.5, 9, span).a).toBe(0);
    expect(rhythmTrail(Math.PI / 2 + Math.PI * 2 * 7, 9, span).a).toBeCloseTo(1); // every cycle
    expect(rhythmTrail(Math.PI / 2 - Math.PI * 2 * 3, 9, span).a).toBeCloseTo(1); // negative phases too
  });

  it('the trail arc ends at the tip and mirrors facing left', () => {
    const arc = { r: 0, a0: 0, a1: 0 };
    const o = { x: 0, y: 0 };
    blowTrail(STRIKE_IN, span);
    for (const k of ['sword', 'axe', 'pick'] as HeldKind[]) {
      expect(HELD_DEFS[k].trail, k).toBe(true);
      trailArc(k, 1, span, arc);
      tipOffset(k, false, heldAngle(HELD_DEFS[k], 1, span.to), o);
      expect(Math.cos(arc.a1) * arc.r).toBeCloseTo(o.x);
      expect(Math.sin(arc.a1) * arc.r).toBeCloseTo(o.y);
      // the blow sweeps clockwise facing right
      expect(arc.a1).toBeLessThan(arc.a0);
      const r = arc.r;
      const a1 = arc.a1;
      trailArc(k, -1, span, arc);
      expect(arc.r).toBeCloseTo(r);
      expect(Math.cos(arc.a1)).toBeCloseTo(-Math.cos(a1));
      expect(Math.sin(arc.a1)).toBeCloseTo(Math.sin(a1));
    }
    for (const k of ['bow', 'staff', 'sickle', 'rod'] as HeldKind[]) expect(HELD_DEFS[k].trail, k).toBeFalsy();
    // the ribbon is widest and brightest at its head
    expect(trailInner(1)).toBeCloseTo(TRAIL_INNER);
    expect(trailInner(0)).toBeGreaterThan(trailInner(1));
    expect(trailGlow(0)).toBe(0);
    expect(trailGlow(1)).toBe(1);
  });
});

describe('the nocked arrow', () => {
  it('is loosed with the shot, then slides back onto the string before the next one', () => {
    expect(nockedArrow(-1, 1)).toBe(1); // not fighting yet: ready
    expect(nockedArrow(0, 1)).toBe(0); // the shot
    expect(nockedArrow(0.1, 1)).toBe(0);
    expect(nockedArrow(0.3, 1)).toBeGreaterThan(0);
    expect(nockedArrow(0.3, 1)).toBeLessThan(1);
    expect(nockedArrow(0.5, 1)).toBe(1);
    for (let t = 0; t < 1; t += 0.01) expect(nockedArrow(t + 0.01, 1)).toBeGreaterThanOrEqual(nockedArrow(t, 1));
    // a fast archer is ready again well before the next shot
    expect(nockedArrow(0.4 * 0.75, 0.4)).toBe(1);
  });

  it('lies across the bow: nock on the string, shaft over the grip, point ahead', () => {
    const bow = HELD_DEFS.bow;
    const w = ARROW_DEF.rows[0].length;
    for (const r of ARROW_DEF.rows) expect(r.length).toBe(w);
    expect(ARROW_DEF.rows[ARROW_DEF.grip[1]][ARROW_DEF.grip[0]]).not.toBe('.');
    expect(ARROW_DEF.rows[ARROW_DEF.rows.length - 1].replace(/\./g, '').length).toBeGreaterThan(0);
    // the arrow's grip pixel is as far from its nock (column 0) as the bow's grip is from its string (column 0)
    expect(ARROW_DEF.grip[0]).toBe(bow.grip[0]);
    expect(bow.rows[bow.grip[1]][0]).toBe('s');
    expect(ARROW_DEF.rows[ARROW_DEF.grip[1]][0]).toBe('n');
    // the point sticks out past the bow
    expect(w).toBeGreaterThan(bow.rows[0].length + 2);
  });
});

describe('the lantern hand', () => {
  it('hangs from the belt when both hands are busy', () => {
    for (const k of ['bow', 'staff', 'pick', 'rod', 'axe'] as const) expect(twoHanded(k)).toBe(true);
    for (const k of ['sword', 'sickle', undefined] as const) expect(twoHanded(k)).toBe(false);
  });
});
