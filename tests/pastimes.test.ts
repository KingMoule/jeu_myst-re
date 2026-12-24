// What adventurers at rest in town do with themselves (src/render/pastimes.ts), and how a kill told by the realm falls.
import { describe, expect, it } from 'vitest';
import { BRINDLEHOLLOW } from '../src/data/towns/brindlehollow';
import type { Game, Monster } from '../src/game/game';
import type { AgentState } from '../src/game/state';
import { FolkView } from '../src/net/folkview';
import { RealmView } from '../src/net/realmview';
import { falling, fallOf, newGait, newPose, stung, thrown } from '../src/render/bodylang';
import { figureFrame, figurePic, figureRows, LEATHER, PICS_KEPT, picsKept, sweepFigures, LEANING, NONE, PERCHED, READING, SHOWING, STRETCHING, WARMING, type Figure } from '../src/render/figures';
import { atMeeting, bear, FIRES, FIND_KINDS, handsFree, Pastimes, pick, restFrame, spotOn, type Pastime, type Rest, type Spot } from '../src/render/pastimes';
import { peopled } from './r2live-kit';

const DT = 1 / 30;
/** Somebody's own number, 0 to 1. */
const hash01 = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7919) / 9973;
const bare: Figure = { tunic: '#8b2e2e', hair: '#2b1d0e', skin: '#f1c6a5', style: 0, head: NONE, chest: NONE, legs: NONE, hands: NONE, feet: NONE, crest: NONE, cloak: NONE };
const STANCES = [WARMING, SHOWING, READING, LEANING, STRETCHING, PERCHED];
const NOWHERE: Spot = { fire: NaN, wall: 0 };

describe('the pictures', () => {
  it('are as high and as wide as those of the walk, whatever is worn, and none is another', () => {
    for (let t = NONE; t <= LEATHER + 4; t++) {
      if (t > 4 && t < LEATHER) continue;
      const f = { ...bare, style: t + 1, head: t, chest: t, legs: t, hands: t, feet: t, crest: 3, cloak: 4 };
      const seen = new Set([figureRows(f, 0).join('\n')]);
      for (const s of STANCES) {
        const rows = figureRows(f, s);
        expect(rows).toHaveLength(16);
        for (const r of rows) expect(r, `${s} ${r}`).toHaveLength(16);
        seen.add(rows.join('\n'));
      }
      expect(seen.size).toBe(STANCES.length + 1);
    }
  });
  it('keep the helm, its crest and the gloves on', () => {
    for (const s of STANCES) {
      const all = figureRows({ ...bare, head: 2, crest: 3, hands: 2, chest: 3, legs: 2 }, s).join('');
      for (const ch of 'MxGPK') expect(all, `${s} ${ch}`).toContain(ch);
    }
  });
});

describe('the pictures kept', () => {
  it('a town full of people at rest for minutes stays under the cap', () => {
    const ctx = { createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), putImageData: () => undefined };
    (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
    const p = new Pastimes();
    const who = Array.from({ length: 200 }, (_, i) => ({ o: {}, seed: hash01(`p${i}`), f: { ...bare, tunic: `#${(100000 + i * 977) % 1000000}`.padEnd(7, '0'), style: i % 32, head: i % 5, chest: (i * 3) % 5 } }));
    let most = 0;
    for (let t = 5; t < 185; t += 0.1) {
      figureFrame(t);
      p.frame(t, true, false, false);
      who.forEach((w, i) => {
        const r = p.at(w.o, w.seed, i % 20, Math.floor(i / 20), { fire: i % 3 ? NaN : 1, wall: 0 }, t, 0.1);
        figurePic(w.f, restFrame(r), r.face < 0);
      });
      sweepFigures();
      most = Math.max(most, picsKept());
    }
    expect(most).toBeGreaterThan(200);
    expect(most).toBeLessThanOrEqual(PICS_KEPT + 20);
  });
});

describe('where they rest', () => {
  it('the fires stand clear of everybody: on no paving, no seat, no door, by a meeting spot', () => {
    const { rows, origin, legend, seats, plots, props, lamps, meet } = BRINDLEHOLLOW;
    const kept = new Set<string>();
    for (const s of Object.values(seats)) for (const p of [...s.work, s.rain, ...s.dusk, s.night]) if (p) kept.add(`${p}`);
    for (const p of plots) if (p.door) kept.add(`${p.door}`);
    for (const p of props) if (p.stand) kept.add(`${p.stand}`);
    for (const l of lamps) kept.add(`${l}`);
    for (const [x, y] of FIRES) {
      expect(['grass', 'yard', 'bed', 'own'], `${x},${y}`).toContain(legend[rows[y - origin[1]][x - origin[0]]]);
      expect(kept.has(`${x},${y}`)).toBe(false);
      expect(Object.values(meet).some(([mx, my]) => Math.abs(mx - x) <= 3 && Math.abs(my - y) <= 3)).toBe(true);
    }
  });
  it('at the meeting spots of the drawn town and nowhere else; a fire warms only while it burns', () => {
    const g = peopled(0);
    const t = g.world.towns![0];
    const at = (x: number, y: number, lit = true, supper = false) => spotOn(g, t.x + x, t.y + y, lit, supper);
    expect(at(0, -23)!.fire).toBe(2);
    expect(at(0, -23, false)!.fire).toBeNaN();
    expect(at(-4, 17)!.fire).toBe(1);
    expect(at(-4, 17, true, true)!.fire).toBeNaN();
    expect(at(20, 0)).toBeNull();
    expect(atMeeting(t.plan, 0, -23)).toBe(true);
    // against the forge's front
    expect(at(11, -3)!.wall).toBe(2);
  });
});

/** A dozen people on the tiles of a spot, `secs` of frames; what each was at, and when they changed. */
function crowd(secs: number, spot: Spot, calm = false) {
  const p = new Pastimes();
  const who = Array.from({ length: 12 }, (_, i) => ({ o: {}, seed: hash01(`a${i}`), x: 100.5 + (i % 4), y: 50.5 + Math.floor(i / 4) }));
  const kinds = new Map<Pastime, number>();
  const turns: number[] = [];
  const was: Pastime[] = [];
  let pairs = 0;
  for (let t = 5; t < 5 + secs; t += DT) {
    p.frame(t, true, false, calm);
    let moved = 0;
    const now = who.map((w) => p.at(w.o, w.seed, w.x, w.y, spot, t, DT));
    now.forEach((r, i) => {
      kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + DT);
      if (was[i] && was[i] !== r.kind) moved++;
      was[i] = r.kind;
      if (r.kind === 'show' && t - r.from < DT / 2) {
        pairs++;
        const m = r.mate!;
        // turned to each other, the other one looking
        expect((m.x - r.x) * r.face).toBeGreaterThan(0);
        expect((r.x - m.x) * m.face).toBeGreaterThan(0);
        expect(m.kind).toBe('look');
        expect(r.find).toBeLessThan(FIND_KINDS);
      }
    });
    if (moved) turns.push(moved);
  }
  return { kinds, turns, pairs };
}

describe('what they do', () => {
  it('a bit of everything the place offers, shown to one another, and never all at one beat', () => {
    const plain = crowd(600, NOWHERE);
    for (const k of ['stand', 'look', 'show', 'sit', 'read', 'stretch'] as const) expect(plain.kinds.get(k), k).toBeGreaterThan(5);
    for (const k of ['warm', 'lean', 'ground'] as const) expect(plain.kinds.has(k), k).toBe(false);
    expect(plain.pairs).toBeGreaterThan(8);
    // (two at once where one shows the other something)
    expect(Math.max(...plain.turns.slice(1))).toBeLessThanOrEqual(5);
    expect(plain.turns.filter((n) => n > 2).length / plain.turns.length).toBeLessThan(0.05);
    const warm = crowd(600, { fire: 1, wall: 2 });
    for (const k of ['warm', 'lean', 'ground'] as const) expect(warm.kinds.get(k), k).toBeGreaterThan(20);
    expect(warm.kinds.get('warm')!).toBeGreaterThan(warm.kinds.get('read')!);
    expect(crowd(200, NOWHERE, true).kinds.has('stretch')).toBe(false);
  });
  it('come into view in the middle of something; who has just walked up stands a moment first', () => {
    const p = new Pastimes();
    const seen = new Set<Pastime>();
    for (let i = 0; i < 60; i++) (p.frame(9, false, false, false), seen.add(p.at({}, hash01(`b${i}`), i * 9, 0, NOWHERE, 9, DT).kind));
    expect(seen.size).toBeGreaterThan(3);
    for (let i = 0; i < 20; i++) {
      const o = {}, s = hash01(`c${i}`);
      p.at(o, s, 0, i * 9, NOWHERE, 1, DT);
      p.walked(o, DT);
      p.frame(3, false, false, false);
      const r = p.at(o, s, 1, i * 9, NOWHERE, 3, DT);
      expect([r.kind, r.until - 3 > 1, r.until - 3 < 5]).toEqual(['stand', true, true]);
    }
  });
  it('lean by easing over to the wall, and are let go of when they walk on', () => {
    const p = new Pastimes(), o = {};
    let r!: Rest, t = 5;
    for (; !(r?.kind === 'lean' && t - r.from > 1) && t < 900; t += DT) (p.frame(t, false, false, false), (r = p.at(o, 0.31, 0.5, 0.5, { fire: NaN, wall: 1 }, t, DT)));
    expect([r.kind, r.ox, r.face]).toEqual(['lean', 0.2, -1]);
    expect(bear(r, t, newPose(), true).lean).toBeCloseTo(0.1);
    let n = 0;
    while (p.walked(o, DT) && n < 200) n++;
    expect(n).toBeGreaterThan(3);
    expect(n).toBeLessThan(40);
  });
  it('holds a weapon only with a hand free for it, and picks nothing twice', () => {
    for (let u = 0; u < 1; u += 0.01) expect(pick(u, 'sit', { fire: 1, wall: 1 }, true, false)).not.toBe('sit');
    for (const kind of ['sit', 'warm', 'show', 'read', 'lean', 'stretch', 'ground'] as const) expect([handsFree(kind), restFrame({ kind } as Rest) > 2]).toEqual([false, true]);
    expect([handsFree('stand'), handsFree('look')]).toEqual([true, true]);
  });
  it('on the realm whoever rests at a spot, by tile; asks the map once', () => {
    const g = peopled(0);
    const t = g.world.towns![0];
    const p = new Pastimes();
    p.frame(1, false, false, false);
    const a = { x: t.x + 0.5, y: t.y - 22.5, task: { kind: 'trade' } } as AgentState;
    const s = p.spotAt(g, a);
    expect(s).not.toBeNull();
    expect(p.spotAt(g, a)).toBe(s);
    expect(p.spotAt(g, { ...a, x: t.x + 20.5, y: t.y + 0.5 })).toBeNull();
    // the solo town: only who idles
    const solo = { world: { mapW: 100, inTown: () => true, tile: () => 0, walkable: () => true } } as unknown as Game;
    expect(p.spotAt(solo, a)).toBeNull();
    expect(p.spotAt(solo, { ...a, task: { kind: 'idle' } } as AgentState)).not.toBeNull();
  });
});

describe('blows and falls', () => {
  it('a blow shows on whoever takes it, a scratch and a first sight do not', () => {
    const b = newGait(0, 0);
    expect(stung(b, 80, 100, 1)).toBeGreaterThan(5);
    expect(stung(b, 79.5, 100, 2)).toBeGreaterThan(5);
    expect(stung(b, 60, 100, 3)).toBe(0);
    expect(stung(b, 70, 100, 3.5)).toBeCloseTo(0.5);
    expect([thrown(0), thrown(-1)]).toEqual([0, 0]);
    expect(thrown(1)).toBe(thrown(4));
  });
  it('a body goes down the way it is built, its lowest point on the ground', () => {
    expect([fallOf('humanoid'), fallOf('beast'), fallOf('slime'), fallOf('stag')]).toEqual(['side', 'over', 'heap', 'over']);
    const d = { roll: 0, mid: 0, sx: 1, sy: 1 };
    for (const how of ['side', 'over', 'heap'] as const) {
      expect(falling(how, 1, 0.8, 0, 1, d)).toEqual({ roll: 0, mid: 0.4, sx: 1, sy: 1 });
      const right = falling(how, 1, 0.8, 1, 1, d).roll;
      expect(falling(how, 1, 0.8, 1, -1, d).roll).toBeCloseTo(-right);
      expect(d.mid).toBeGreaterThan(0.1);
      expect(d.mid).toBeLessThan(0.62);
    }
  });
  it('what the realm takes away wounded, or in a fight, was killed; what wanders off was not', () => {
    const v = new RealmView();
    const ms = [[1, 5, null], [2, 10, null], [3, 10, 'other']].map(([id, hp, target]) => ({ id, hp, maxHp: 10, target, dead: false }) as unknown as Monster);
    for (const m of ms) v.monsters.set(m.id, m as never);
    v.apply({ t: 'd', d: { k: 1, time: 1, del: [1, 2, 3] } } as never);
    expect(v.monsters.size).toBe(0);
    expect(ms.map((m) => m.dead)).toEqual([true, false, true]);
  });
  it('nothing falls for being left behind (a recall, the edge of the view); what the player fells at one blow does', () => {
    const v = new RealmView();
    const put = (id: number, x: number, hp: number, target: string | null) => {
      const m = { id, bx: x, by: 100, hp, maxHp: 10, target, dead: false } as unknown as Monster;
      v.monsters.set(id, m as never);
      return m;
    };
    v.me.x = v.me.y = 100;
    const edge = put(1, 155, 4, 'other'), close = put(2, 110, 4, 'other'), whole = put(3, 111, 10, null), mine = put(4, 102, 10, null);
    v.me.ac = ['attack', 4];
    v.apply({ t: 'd', d: { k: 1, time: 1, me: { ac: 0 }, del: [1, 2, 3, 4] } } as never);
    expect([edge, close, whole, mine].map((m) => m.dead)).toEqual([false, true, false, true]);
    // the same by a keyframe, the player gone to the other end of the realm in that very message
    const chaser = put(5, 101, 3, 'player');
    v.apply({ t: 'd', d: { k: 2, time: 2, key: 1, me: { x: 900, y: 900 }, kf: [] } } as never);
    expect([v.monsters.size, chaser.dead]).toEqual([0, false]);
  });
  it('nobody falls by a whole view anew (a connection back after a while), nor left behind in a fight', () => {
    const g = peopled(0);
    const row = (n: number) => [n, `N${n}`, 100 * 16, 100 * 16, 20, 9, 2, 0, '#444444', '#222222', '#eeccaa', 'sword', 0, 0];
    const falls = (me: { x: number; y: number } | null, m: object) => {
      const v = new FolkView();
      v.apply({ a: [row(911)] } as never, 1, { x: 100, y: 100 });
      v.step(g, 1, DT);
      const was = g.sim.byId('a911')!.deaths;
      v.apply(m as never, 60, me);
      return g.sim.byId('a911')!.deaths - was;
    };
    expect(falls(null, { all: 1 })).toBe(0);
    expect(falls(null, { all: 1, u: [[911, 300 * 16, 100 * 16, 100, 0, 0]] })).toBe(0);
    expect(falls({ x: 900, y: 900 }, { d: [911] })).toBe(0);
    expect(falls({ x: 105, y: 100 }, { d: [911] })).toBe(1);
  });
  it('an adventurer gone from a losing fight at one bound fell; one who walked away did not', () => {
    const g = peopled(0);
    const v = new FolkView();
    const row = (n: number, hp: number, doing: number) => [n, `N${n}`, 100 * 16, 100 * 16, hp, 9, doing, 0, '#444444', '#222222', '#eeccaa', 'sword', 0, 0];
    v.apply({ a: [row(901, 20, 2), row(902, 90, 2), row(903, 20, 1), row(904, 20, 2)] } as never, 1);
    v.step(g, 1, DT);
    const of = (n: number) => g.sim.byId('a' + n)!;
    const was = [901, 902, 903, 904].map(of);
    v.apply({ u: [[901, 300 * 16, 100 * 16, 100, 0, 0], [902, 300 * 16, 100 * 16, 100, 0, 0], [904, 101 * 16, 100 * 16, 15, 2, 0]], d: [903] } as never, 2);
    expect(was.map((a) => a.deaths)).toEqual([1, 0, 0, 0]);
  });
});
