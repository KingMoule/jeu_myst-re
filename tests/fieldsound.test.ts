// What people and beasts do about the player (audio/field.ts, fieldsound.ts, beasts.ts): only what is there is heard, blows
// and strokes when they fall, a crowd never louder than its channels, the player's own cues first, silence when sound is
// off or the tab is hidden. Levels and masking are measured by scripts/soundcheck.mjs.
import { describe, expect, it } from 'vitest';
import { CRY_SECS, KIND_CRY, SHAPE_CRY, cry, cryOf, type Throat } from '../src/audio/beasts';
import { FIELD_KEEP, FIELD_REACH, blowGap, callRate, craftLeft, crowdShare, dinOf, familyOf, newFieldEar, ownBench, ownStrokeOf, ownWork, scanField, strokeOf } from '../src/audio/field';
import { BENCH, CLEAR, FIELD_CAPS, FieldSound, HOLD, OWN_WORK } from '../src/audio/fieldsound';
import { newHearing, scanRealm } from '../src/audio/hearing';
import { IDLE_STOP } from '../src/audio/scene';
import { APART, turn } from '../src/audio/sfx';
import { RECIPES } from '../src/data/recipes';
import { MONSTER, MONSTERS, REALM2_MONSTERS } from '../src/data/monsters';
import type { Game } from '../src/game/game';
import { fake } from './fakeaudio';

const beast = (o: Record<string, unknown> = {}, kind = 'wolf') => ({ id: 1, def: MONSTER[kind], x: 54, y: 50, size: 1, hp: 10, maxHp: 10, target: null, dead: false, ...o }) as any;
interface Man { x: number; y: number; target?: any; node?: any; timer?: number; path?: number[][]; online?: boolean }

function stage(o: { men?: Man[]; beasts?: any[]; places?: any[]; delve?: boolean | 'lightless' } = {}) {
  const rt = new Map<string, any>();
  const agents = (o.men ?? []).map((m, i) => {
    rt.set('a' + i, { target: m.target ?? null, node: m.node ?? null, path: m.path ?? [], timer: m.timer ?? 1, stats: { atkInterval: 1 } });
    return { id: 'a' + i, name: 'N' + i, online: m.online ?? true, x: m.x, y: m.y, gear: { weapon: { base: 'sword' } }, task: { kind: 'fight' } };
  });
  const g = {
    delve: o.delve ? { floor: { biome: { mod: { id: o.delve === 'lightless' ? 'lightless' : 'none' } } } } : null, p: { x: 50, y: 50 }, monsters: o.beasts ?? [], fx: [] as any[], now: 0,
    s: { agents, rift: {}, market: { taxCollected: 0, history: {} } }, sim: { rt, byId: () => undefined },
    world: { places: o.places ?? [], stations: [], tile: () => 1, zoneAt: () => 1, inTown: () => false, inOutpost: () => false, outpostAt: () => null },
    wallClock: () => clock * 1000,
  };
  const ear = newFieldEar();
  const s = new FieldSound();
  const { ctx, out } = fake();
  let clock = 0;
  const run = (secs: number, how: { out?: typeof out | null; each?: (t: number) => void; own?: () => number; back?: boolean; reaped?: () => number } = {}) => {
    for (let i = Math.round(secs / 0.05); i > 0; i--) {
      clock += 0.05;
      ctx.currentTime += 0.05;
      for (const r of rt.values()) if ((r.timer -= 0.05) <= 0) r.timer = 1;
      how.each?.(clock);
      if (i % 5 === 0) scanField(g as unknown as Game, ear);
      s.update(0.05, g as unknown as Game, ear, clock, 0, how.out === undefined ? out : how.out, how.own?.() ?? -9, how.back, how.reaped?.());
    }
  };
  return { g, ear, s, ctx, run, rt, count: () => Object.values(s.played).reduce((a, b) => a + b, 0), scan: () => scanField(g as unknown as Game, ear) };
}

describe('what is done about the player', () => {
  it('keeps the nearest, counts them all, and leaves out who is away, walking or far', () => {
    const foe = beast();
    const men = Array.from({ length: 14 }, (_, i) => ({ x: 51 + i, y: 50, target: foe }));
    const { ear, scan } = stage({ men: [...men.reverse(), { x: 51, y: 51, target: foe, online: false }, { x: 90, y: 50, target: foe }, { x: 52, y: 52, node: { def: { skill: 'mining' } } }, { x: 52, y: 53, node: { def: { skill: 'mining' } }, path: [[1, 1]] }] });
    scan();
    scan();
    expect([ear.crowd, ear.fighters.n, ear.workers.n]).toEqual([14, FIELD_KEEP.fighters, 1]);
    expect(ear.fighters.at.map((f) => f.a!.x)).toEqual([51, 52, 53, 54, 55, 56, 57, 58]);
  });
  it('a crowd is fuller, not louder: each blow softer, fewer of them heard', () => {
    for (let n = 1; n < 30; n++) {
      expect(crowdShare(n + 1)).toBeLessThanOrEqual(crowdShare(n));
      expect(blowGap(n + 1)).toBeGreaterThanOrEqual(blowGap(n));
      expect(callRate(n, 0)).toBeLessThanOrEqual(0.2);
    }
    expect(callRate(0, 0)).toBe(0);
    const heardOf = (n: number) => {
      const s = stage({ men: Array.from({ length: n }, (_, i) => ({ x: 51 + (i % 5), y: 50, target: beast(), timer: 0.1 + (i % 10) / 10 })) });
      s.run(10);
      return s.count();
    };
    expect(heardOf(20)).toBeLessThanOrEqual(10 / (0.8 * blowGap(20)));
    expect(heardOf(20)).toBeGreaterThan(heardOf(1));
  });
  it('a blow is heard as it falls, and none that fell while nobody listened', () => {
    const s = stage({ men: [{ x: 52, y: 50, target: beast(), timer: 0.5 }] });
    s.run(0.4);
    expect(s.count()).toBe(0);
    s.run(0.2);
    expect(s.s.played).toEqual({ sword: 1 });
    s.run(5, { out: null });
    expect(s.count()).toBe(1);
    // (a fighter who comes into view with a full timer struck nobody here)
    const t = stage();
    t.run(1);
    t.rt.set('z', { target: beast(), node: null, path: [], timer: 0.9, stats: {} });
    (t.g.s.agents as any[]).push({ id: 'z', online: true, x: 51, y: 50, gear: {}, task: {} });
    t.run(0.5);
    expect(t.count()).toBe(0);
  });
  it("the player's own cue and a warning come first", () => {
    const men = Array.from({ length: 10 }, (_, i) => ({ x: 51 + (i % 4), y: 50, target: beast(), timer: 0.05 + i / 10 }));
    const s = stage({ men });
    // (a cue of the player's own every tenth of a second: never a moment free)
    s.run(5, { own: () => s.ctx.currentTime - HOLD / 2 });
    expect(s.count()).toBe(0);
    const w = stage({ men, beasts: [beast({ x: 55 })] });
    w.run(5, { back: true });
    expect(w.count()).toBe(0);
  });
  it('those at work strike on the beat one sees, a run and then a rest', () => {
    const s = stage({ men: [{ x: 52, y: 50, node: { def: { skill: 'mining' } } }] });
    s.run(120);
    const strokes = strokeOf(120, 52) - strokeOf(0, 52);
    expect(s.s.played.mining).toBeGreaterThan(strokes * 0.25);
    expect(s.s.played.mining).toBeLessThan(strokes * 0.7);
  });
  it('creatures call now and then; not one that lies in wait, digs, or is in a fight', () => {
    const s = stage({ beasts: [beast({ x: 53 }), beast({ x: 55, id: 2 }, 'boar')] });
    s.run(300);
    expect(Object.keys(s.s.played).sort()).toEqual(['grunt', 'howl']);
    expect(s.count()).toBeGreaterThan(10);
    expect(s.count()).toBeLessThan(60);
    for (const o of [{ lurk: true }, { burrowUntil: 9 }, { target: 'a1' }, { dead: true }, { x: 50 + FIELD_REACH.call[1] + 1 }]) {
      const q = stage({ beasts: [beast(o)] });
      q.run(120);
      expect(q.count(), JSON.stringify(o)).toBe(0);
    }
  });
  it('a creature that falls near by is heard once, by its own voice, even gone from the list, and below ground too', () => {
    for (const delve of [false, true]) {
      const m = beast({ target: 'player' }, 'moss_slime');
      const s = stage({ beasts: [m], delve });
      s.run(0.5);
      m.dead = true;
      s.g.monsters = [];
      s.g.fx = [{ kind: 'death', x: m.x, y: m.y, t: 0 }];
      s.run(1);
      expect(s.s.played).toEqual({ squelch: 1 });
      // (another's, where no creature was known: nothing to say)
      s.g.fx = [{ kind: 'death', x: 20, y: 20, t: 0 }];
      s.run(0.2);
      expect(s.count()).toBe(1);
    }
  });
  it('below ground no creature is heard past the light of the player, calling or falling', () => {
    for (const [delve, light] of [[true, 7.5], ['lightless', 4.2]] as const) {
      const at = (d: number) => stage({ beasts: [beast({ x: 50 + d })], delve });
      const unseen = at(light + 0.1);
      unseen.run(300);
      expect(unseen.count()).toBe(0);
      const seen = at(light - 1.5);
      seen.run(300);
      expect(seen.count()).toBeGreaterThan(3);
      // (seen a moment ago, felled out in the dark)
      const m = beast({ x: 50 + light - 0.2, target: 'player' });
      const s = stage({ beasts: [m], delve });
      s.run(0.5);
      expect(s.ear.beasts.n).toBe(1);
      Object.assign(m, { dead: true, x: 50 + light + 0.5 });
      s.g.fx = [{ kind: 'death', x: m.x, y: m.y, t: 0 }];
      s.run(1);
      expect(s.count()).toBe(0);
    }
    // (the same creature in the open is heard)
    const open = stage({ beasts: [beast({ x: 58 })] });
    open.run(300);
    expect(open.count()).toBeGreaterThan(3);
  });
  it('a chest that bursts open or a caravan lost beside a living creature is no creature that falls', () => {
    const s = stage({ beasts: [beast({ target: 'player' }, 'bandit')] });
    s.run(0.5);
    s.g.fx = [{ kind: 'death', x: 54.5, y: 50, t: 0 }]; // (dungeon.ts openChest, caravans.ts plunder: the same puff)
    s.run(1);
    expect(s.s.played).toEqual({});
  });
  it('the sack: its rope as it is drawn back, then its swing, on the clock one sees', () => {
    const s = stage({ places: [{ id: 'fl_sack', x: 52, y: 50 }] });
    s.run(20);
    expect(s.s.played.rope).toBe(4);
    expect(s.s.played.sack).toBeGreaterThanOrEqual(3);
    const away = stage({ places: [{ id: 'fl_sack', x: 90, y: 50 }] });
    away.run(20);
    expect(away.count()).toBe(0);
  });
  it('never more at once than its channels, nothing left behind, silent in a hidden tab', () => {
    const foes = Array.from({ length: 10 }, (_, i) => beast({ id: i, x: 52 + i, target: 'a0' }));
    const men = Array.from({ length: 30 }, (_, i) => ({ x: 51 + (i % 9), y: 50 + (i % 3), ...(i % 3 ? { target: foes[i % 10] } : { node: { def: { skill: ['mining', 'logging', 'herbalism', 'fishing'][i % 4] } } }), timer: (i % 11) / 10 }));
    const s = stage({ men, beasts: [...foes, beast({ id: 99, x: 51 })], places: [{ id: 'fl_weir', x: 52, y: 50 }, { id: 'fl_sack', x: 53, y: 50 }] });
    const most = Object.values(FIELD_CAPS).reduce((a, b) => a + b, 0);
    s.run(30, { each: () => expect(s.s.busy(s.ctx.currentTime)).toBeLessThanOrEqual(most) });
    expect(s.count()).toBeGreaterThan(60);
    expect(s.ctx.loops()).toBeGreaterThan(0); // the weir
    const n = s.count();
    s.s.setHidden(true, { ctx: s.ctx, master: null } as any);
    s.run(5);
    expect(s.count()).toBe(n);
    expect(s.s.levels().out).toBe(0);
    s.run(IDLE_STOP + 5);
    expect([s.s.built, s.ctx.loops()]).toEqual([false, 0]);
    // (the setting: the same)
    s.s.setHidden(false, null);
    s.s.enabled = false;
    s.run(3);
    expect([s.count(), s.s.built]).toEqual([n, false]);
  });
  it('a quiet place touches no sound node from one frame to the next', () => {
    const s = stage({ men: [{ x: 52, y: 50, path: [[1, 1]] }] });
    s.run(3);
    const [nodes, sets] = [s.ctx.nodes, s.ctx.sets()];
    s.run(10);
    expect([s.ctx.nodes, s.ctx.sets()]).toEqual([nodes, sets]);
  });
});

describe('voices', () => {
  it('every kind has one, in the time its channel is held, and the first lands\' are all apart', () => {
    for (const d of [...MONSTERS, ...REALM2_MONSTERS]) expect(CRY_SECS[cryOf(d)[0]], d.id).toBeGreaterThan(0);
    for (const id of Object.keys(KIND_CRY)) expect(MONSTER[id], id).toBeTruthy();
    const first = ['moss_slime', 'boar', 'wolf', 'bandit', 'bramblekite', 'mossweaver', 'snagroot', 'stonebrow_ram'].map((id) => cryOf(MONSTER[id])[0]);
    expect(new Set(first).size).toBe(first.length);
    const all = new Map<Throat, number>([...Object.values(SHAPE_CRY), ...Object.values(KIND_CRY)].map(([t, hz]) => [t, hz]));
    expect(all.size).toBe(Object.keys(CRY_SECS).length);
    for (const [throat, hz] of all)
      for (const fall of [false, true])
        for (let k = 0; k < 20; k++) {
          const { ctx } = fake();
          cry(ctx as any, ctx.createBuffer(1, 12000, 4000) as any, ctx.createGain(), 0, [throat, hz], 0.05, fall);
          const ends = [...ctx.live].map((n: any) => n.until ?? 0);
          expect(ctx.live.size, throat).toBeGreaterThan(0);
          expect(Math.max(...ends), throat).toBeLessThan(CRY_SECS[throat] + 0.25);
        }
  });
  it('no cue comes twice alike', () => {
    let last = 1;
    for (const r of Array.from({ length: 400 }, (_, i) => ((i * 7919) % 101) / 101)) {
      const j = turn(last, () => r);
      expect(Math.abs(j - last)).toBeGreaterThanOrEqual(APART - 1e-9);
      expect(j).toBeGreaterThan(0.9);
      expect(j).toBeLessThan(1.1);
      last = j;
    }
  });
});

it('the crowd: closeness and side as before', () => {
  const { g } = stage({ men: [{ x: 52, y: 50 }, { x: 58, y: 50, path: [[1, 1]] }] });
  const h = newHearing();
  scanRealm(g as unknown as Game, h, 0);
  expect(h.crowd).toBeCloseTo(1 + 4 / 9);
  expect(h.crowdDx).toBeCloseTo((2 + (8 * 4) / 9) / (1 + 4 / 9));
  expect([h.nearN, h.stepN]).toEqual([2, 1]);
  // twenty who fight do not make a market's murmur
  const fight = stage({ men: Array.from({ length: 20 }, () => ({ x: 52, y: 50, target: beast() })) });
  scanRealm(fight.g as unknown as Game, h, 0);
  expect(h.crowd).toBeCloseTo(4);
});

describe("the player's own work", () => {
  const TAU = Math.PI * 2;
  /** The player at a node: a harvest every `need` seconds, told as the page tells it. */
  const toil = (skill: string, o: { type?: string; path?: number[][]; men?: Man[]; need?: number } = {}) => {
    const s = stage({ men: o.men });
    const need = o.need ?? 1e9;
    const a = { type: o.type ?? 'gather', node: { x: 51, y: 50, def: { skill } }, timer: 0 };
    Object.assign(s.g, { action: a, path: o.path ?? [], playerGatherTime: () => need });
    let reaped = -9;
    const at: number[] = [];
    const reaps: number[] = [];
    const most = { busy: 0 };
    let was = 0;
    const own = () => Object.entries(s.s.played).reduce((n, [k, v]) => n + (k.startsWith('own ') ? v : 0), 0);
    const work = (secs: number, how: Parameters<typeof s.run>[1] = {}) =>
      s.run(secs, {
        ...how,
        reaped: () => reaped,
        each: (t) => {
          // (called before each update: what sounded, sounded a frame ago)
          if (own() > was) (was = own()), at.push(t - 0.05);
          most.busy = Math.max(most.busy, s.s.busy(s.ctx.currentTime));
          if ((a.timer += 0.05) >= need) (a.timer = 0), (reaped = s.ctx.currentTime), reaps.push(t);
        },
      });
    return { ...s, at, reaps, most, own, work };
  };

  it('sounds at each stroke, as the tool lands, and never on the way there', () => {
    const s = toil('mining');
    s.work(30);
    expect(Math.abs(s.own() - ownStrokeOf(30) + ownStrokeOf(0))).toBeLessThanOrEqual(1);
    // (the swing is at its end at a quarter of its turn: heard within a frame of it)
    for (const t of s.at) expect((((t * 9 - Math.PI / 2) % TAU) + TAU) % TAU).toBeLessThan(0.05 * 9 + 1e-6);
    const walking = toil('mining', { path: [[51, 50]] });
    walking.work(10);
    expect(walking.own()).toBe(0);
  });
  it('has a sound for each trade, clay dug as ore is, and none for what is no work of the hands', () => {
    for (const k of ['logging', 'mining', 'herbalism']) {
      const s = toil(k);
      s.work(5);
      expect(Object.keys(s.s.played)).toEqual([`own ${k}`]);
    }
    const dig = toil('mining', { type: 'dig' });
    dig.work(5);
    expect(dig.s.played['own mining']).toBeGreaterThan(4);
    expect(ownWork({ action: null, path: [] } as unknown as Game)).toBeNull();
  });
  /** The player at a bench: a piece every `need` seconds, told as the page tells it. */
  const make = (recipe: { station: string; outMat?: { id: string } }, need = 3, how: { path?: number[][]; back?: boolean; out?: null } = {}) => {
    const s = stage();
    const a = { type: 'craft', recipe: { skill: 'x', level: 0, time: need, ...recipe }, left: 9, timer: 0 };
    Object.assign(s.g, { action: a, path: how.path ?? [], level: () => 0 });
    let reaped = -9;
    const at: number[] = [];
    const told: number[] = [];
    let was = 0;
    const work = (secs: number) =>
      s.run(secs, {
        ...how,
        reaped: () => reaped,
        each: (t) => {
          if (s.count() > was) (was = s.count()), at.push(t - 0.05);
          if ((a.timer += 0.05) >= need) (a.timer = 0), (reaped = s.ctx.currentTime), told.push(t);
        },
      });
    return { ...s, a, at, told, work };
  };
  it('every bench a recipe is made at has its own stroke; ore on the fire is blown, not struck', () => {
    const benches = new Set(RECIPES.map((r) => ownBench({ action: { type: 'craft', recipe: r }, path: [] } as unknown as Game)));
    benches.delete(null);
    expect([...benches].sort()).toEqual(Object.keys(BENCH).sort());
    for (const k of Object.keys(BENCH)) {
      const s = make(k === 'bellows' ? { station: 'forge', outMat: { id: 'bar_iron' } } : { station: k });
      s.work(12);
      expect(Object.keys(s.s.played)).toEqual([`own ${k}`]);
      expect(s.count()).toBeGreaterThan(5);
    }
  });
  it('the strokes at a bench are over before the piece is told and wait after it; none on the way, under a warning or muted', () => {
    for (const [station, need] of [['forge', 3], ['hearth', 1.6], ['workbench', 1.8]] as const) {
      const s = make({ station }, need);
      s.work(60);
      expect(s.told.length).toBeGreaterThan(15);
      for (const t of s.at) for (const c of s.told) if (Math.abs(t - c) < 1) expect(t < c ? c - t >= BENCH[station][1] - 0.01 : t - c >= CLEAR.after - 0.06, `${station} ${t} ${c}`).toBe(true);
    }
    for (const how of [{ path: [[51, 50]] }, { back: true }, { out: null }]) {
      const s = make({ station: 'forge' }, 3, how);
      s.work(12);
      expect(s.count()).toBe(0);
    }
  });
  it('counts a piece as the game does: a skilled hand is faster, never past half the time', () => {
    const g = (level: number) => ({ action: { type: 'craft', recipe: { time: 4, level: 10, skill: 'x' }, timer: 1 }, level: () => level }) as unknown as Game;
    expect([10, 30, 90].map((l) => craftLeft(g(l)))).toEqual([3, 4 * 0.8 - 1, 1]);
  });
  it('the din is a crowd that fights or the rain, and nothing in a quiet fight', () => {
    expect([dinOf(0, false), dinOf(4, false), dinOf(16, false), dinOf(40, true), dinOf(0, true)]).toEqual([0, 0, 0.4, 1, 0.6]);
    expect([familyOf(undefined), familyOf('sword')]).toEqual(['fist', 'sword']);
  });
  it('a line on the water is heard now and then only', () => {
    const s = toil('fishing');
    s.work(300);
    const sways = 300 / (TAU / 2.25);
    expect(s.own()).toBeGreaterThan(sways * OWN_WORK.rod * 0.5);
    expect(s.own()).toBeLessThan(sways * OWN_WORK.rod * 1.5);
  });
  it('leaves the harvest its room, before and after', () => {
    const s = toil('logging', { need: 2.8 });
    s.work(120);
    expect(s.own()).toBeGreaterThan(100);
    expect(s.reaps.length).toBeGreaterThan(40);
    for (const t of s.at)
      for (const r of s.reaps) expect(t < r ? r - t : t - r).toBeGreaterThan(t < r ? CLEAR.before - 0.051 : CLEAR.after - 1e-6);
  });
  it('is silent under a warning and with the sound off, and makes up for nothing after', () => {
    for (const how of [{ back: true }, { out: null }]) {
      const s = toil('mining');
      s.work(5, how);
      expect(s.own()).toBe(0);
      s.work(1);
      expect(s.own()).toBeLessThanOrEqual(2);
    }
  });
  it('is always heard among others at work, within the same two channels', () => {
    const men = Array.from({ length: 5 }, (_, i) => ({ x: 51 + i * 0.7, y: 51, node: { def: { skill: 'mining' } } }));
    const s = toil('mining', { men });
    s.work(20);
    expect(Math.abs(s.own() - ownStrokeOf(20) + ownStrokeOf(0))).toBeLessThanOrEqual(1);
    expect(s.s.played.mining).toBeGreaterThan(0);
    expect(s.most.busy).toBe(FIELD_CAPS.work);
  });
});
