// The sound of a hand-drawn town: what is heard follows what is there (townear.ts), and the sound graph keeps to its
// voices, starts and ends softly and leaves nothing behind (townsound.ts). Levels and spectra: scripts/soundcheck.mjs.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ambienceFor } from '../src/audio/ambience';
import { newHearing, type Hearing } from '../src/audio/hearing';
import { RealmSound, luteGain } from '../src/audio/realm';
import { IDLE_STOP } from '../src/audio/scene';
import { REACH, TRADES, birdRate, brightness, creakRate, fullness, groundStep, hearAt, lampAt, newTownEar, scanTown, supperAt, thingsOf, throughWalls, townBed, wallsBetween, type TownEar } from '../src/audio/townear';
import { BELL_STROKES, Pace, TOWN_CAPS, TownSound, songOf } from '../src/audio/townsound';
import { BRINDLEHOLLOW as plan } from '../src/data/towns/brindlehollow';
import type { Game } from '../src/game/game';
import { townOf } from '../src/game/realm/town';
import { DUSK_AT } from '../src/game/realm/townsfolk';
import { SEASON_LEN } from '../src/game/seasons';
import { setTownWire, type Stage } from '../src/game/townkit';
import { DAY_CYCLE_MS, daylight } from '../src/render/daylight';
import { lampBurns } from '../src/render/townmarks';
import { Residents } from '../src/render/townsfolk';

vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: (_, k) => (w: number, h: number) => (k === 'createImageData' ? { data: new Uint8ClampedArray(w * h * 4) } : { addColorStop() {} }), set: () => true }) }) });

const HUB = { x: 500, y: 700 };
const NOON = 0.3;
const NIGHT = 0.82;
const SUPPER = 0.64;
const town = townOf('brindlehollow')!;

interface Who { at: readonly [number, number]; craft?: true; path?: true }
/** The realm's page as the scan reads it: the player at an offset of the plan, adventurers where they are said to be. */
function stage(at: readonly [number, number], phase: number, o: { folk?: Who[]; season?: number; mark?: Stage; solo?: true } = {}) {
  const rt = new Map<string, unknown>();
  const agents = (o.folk ?? []).map((f, i) => {
    rt.set(`a${i}`, { path: f.path ? [[0, 0]] : [], target: null, node: null });
    return { id: `a${i}`, name: `Boots${i}`, online: true, x: HUB.x + f.at[0] + 0.5, y: HUB.y + f.at[1] + 0.5, task: { kind: f.craft ? 'craft' : 'trade' } };
  });
  const g = {
    delve: null, now: ((o.season ?? 0) + 0.4) * SEASON_LEN, s: { agents }, sim: { rt }, wallClock: () => 0,
    world: { towns: o.solo ? undefined : [{ plan, ...HUB }], tile: () => 1 },
  } as unknown as Game;
  if (o.mark !== undefined) setTownWire(g, { beasts: [], pot: [0, []], marks: [['gate', 0, o.mark, []], ['lamps', 0, o.mark, []]], heads: 0, news: [], fair: {} });
  const folk = new Residents();
  folk.on = true;
  const h: Hearing = newHearing();
  h.settled = true;
  h.hearthD = 5;
  h.rain = o.season === 2;
  const ear = newTownEar();
  let t = 0;
  const scan = (p: readonly [number, number] = at, ph = phase) => {
    h.x = HUB.x + p[0] + 0.5;
    h.y = HUB.y + p[1] + 0.5;
    folk.clock = (1000 + ph) * DAY_CYCLE_MS;
    folk.update(g, (t += 0.25));
    scanTown(g, h, ear, { phase: ph, night: daylight(ph).night, residents: folk });
    return ear;
  };
  scan();
  return { g, h, ear, folk, scan };
}
const crowd = (n: number, at: readonly [number, number]): Who[] => Array.from({ length: n }, () => ({ at }));

describe('a town heard from its plan', () => {
  it('finds its things in the plan', () => {
    const t = thingsOf(plan);
    expect(t.gutters.length).toBeGreaterThan(30);
    expect(t.trees.length).toBeGreaterThan(4);
    expect([t.market, t.hearth, t.bell, t.leaf].every(Boolean)).toBe(true);
    expect(t.benches.map((b) => b.trade).sort()).toEqual(['brew', 'chisel', 'hammer', 'saw', 'scrape']);
    expect(t.leaf).toEqual(plan.gates.find((g) => g.id === 'bridge')!.at);
  });
  it('walls dull and soften, distance too, and what is behind', () => {
    // Nosebag Lane and the Cartmarket: the Trading Post stands between. Well Square: nothing does
    expect(wallsBetween(town, -14.5, -11.5, -14.5, -0.5)).toBe(1);
    expect(wallsBetween(town, 0.5, 0.5, 12.5, -2.5)).toBe(0);
    expect(throughWalls(1)).toBeLessThan(1);
    expect(brightness(1, 0, 0)).toBeGreaterThan(brightness(0.4, 0, 0));
    expect(brightness(1, 1, 0)).toBeLessThan(brightness(1, 0, 0));
    expect(brightness(1, 0, 1)).toBeLessThan(brightness(1, 0, 0));
    expect(brightness(0, 3, 1)).toBeGreaterThanOrEqual(260);
    const { ear } = stage([0, 0], NOON);
    const at = (x: number, y: number, r: readonly [number, number] = [2, 30]) => hearAt(ear, x, y, r, { v: 0, hz: 0, pan: 0 });
    expect(at(8, 0.5).v).toBeGreaterThan(at(14, 0.5).v);
    expect(at(14, 0.5).pan).toBeGreaterThan(0.4);
    expect(at(-14, 0.5).pan).toBeLessThan(-0.4);
    expect(at(40, 0.5).v).toBe(0);
  });
  it('the day: birds at dawn, few at noon, none at night; the Hearth at supper', () => {
    expect(birdRate(0.98, false, false)).toBeGreaterThan(4 * birdRate(NOON, false, false));
    expect(birdRate(NIGHT, false, false)).toBe(0);
    expect(birdRate(0.98, true, false)).toBeLessThan(birdRate(0.98, false, false));
    for (let p = 0; p < 1; p += 0.01) {
      expect(birdRate(p, false, false)).toBeGreaterThanOrEqual(0);
      expect(supperAt(p)).toBeGreaterThan(0.3);
      // (no step anywhere, round midnight included)
      expect(Math.abs(supperAt((p + 0.001) % 1) - supperAt(p))).toBeLessThan(0.03);
      expect(Math.abs(birdRate((p + 0.001) % 1, false, false) - birdRate(p, false, false))).toBeLessThan(0.05);
    }
    expect(supperAt(SUPPER)).toBe(1);
    expect(supperAt(NOON)).toBeLessThan(0.5);
    expect([fullness(0, 9), fullness(1, 9), fullness(9, 9), fullness(90, 9)]).toEqual([0, 0, 1, 1]);
  });
  it('the forge: Hilde by day, nobody at night; an adventurer who crafts at its counter, not one who walks by', () => {
    const yard = [12, -1] as const;
    const day = stage(yard, NOON).ear;
    expect(day.smith?.body.key).toBe('smith');
    expect(day.forge.v).toBeGreaterThan(0.3);
    expect(day.jobs.hammer.at.v).toBeGreaterThan(0.5);
    const night = stage(yard, NIGHT).ear;
    expect([night.smith, night.jobs.hammer.n, night.forge.v]).toEqual([null, 0, 0]);
    const at: Who = { at: [12, -3], craft: true };
    expect(stage(yard, NIGHT, { folk: [at, at] }).ear.jobs.hammer.n).toBe(2);
    expect(stage(yard, NIGHT, { folk: [at] }).ear.forge.v).toBeGreaterThan(0.3);
    expect(stage(yard, NIGHT, { folk: [{ ...at, path: true }, { at: [12, -3] }] }).ear.forge.v).toBe(0);
    // far off it is there still, softer; past its reach it is not
    const well = stage([0, 1], NOON).ear;
    expect(well.jobs.hammer.at.v).toBeGreaterThan(0.05);
    expect(well.jobs.hammer.at.v).toBeLessThan(day.jobs.hammer.at.v / 2);
    expect(stage([-30, 20], NOON).ear.jobs.hammer.at.v).toBe(0);
  });
  it('every other trade where it is worked at; keys and pestle with who holds them', () => {
    for (const { trade, door } of thingsOf(plan).benches) {
      const e = stage([door[0], door[1] + 1], NIGHT, { folk: [{ at: door, craft: true }] }).ear;
      expect(TRADES.filter((k) => e.jobs[k].n && e.jobs[k].at.v > 0.5), trade).toEqual([trade]);
    }
    expect(stage([-10, -12], NOON).ear.jobs.keys.at.v).toBeGreaterThan(0.5);
    expect(stage([12, -10], NOON).ear.jobs.pestle.at.v).toBeGreaterThan(0.5);
    expect(stage([-10, -12], NIGHT).ear.jobs.keys.n).toBe(0);
    expect(stage([12, -10], NIGHT).ear.jobs.pestle.n).toBe(0);
  });
  it('the market is as loud as it is full, and silent when nobody is there', () => {
    const at = [-16, 3] as const;
    const busy = (n: number) => stage(at, NIGHT, { folk: crowd(n, [-16, 0]) }).h.busy;
    expect(busy(0)).toBe(0);
    expect(busy(4)).toBeGreaterThan(0);
    expect(busy(14)).toBeGreaterThan(busy(4));
    // (they are in Bell Yard: not in the market)
    expect(stage(at, NIGHT, { folk: crowd(14, [12, 0]) }).h.busy).toBe(0);
    // behind the Trading Post it is softer
    expect(stage([-14, -12], NIGHT, { folk: crowd(14, [-16, 0]) }).h.busy).toBeLessThan(busy(14));
  });
  it('the Hearth and its lute need people there', () => {
    const at = [-9, 17] as const;
    const full = stage(at, SUPPER, { folk: crowd(6, [-6, 16]) });
    expect(full.ear.inn.v).toBeGreaterThan(0.3);
    expect(full.ear.guests).toBeGreaterThanOrEqual(6);
    // the depth of the night: Mother Ressa alone at her door
    const late = stage(at, NIGHT);
    expect([late.ear.guests, late.ear.inn.v]).toEqual([1, 0]);
    expect(luteGain(1, late.h.settled, late.h.hearthD)).toBe(0);
    const one = stage(at, NIGHT, { folk: crowd(1, [-6, 16]) });
    expect(luteGain(1, one.h.settled, one.h.hearthD)).toBeGreaterThan(0);
  });
  it('the gate creaks until it is mended', () => {
    const at = [42, 0] as const;
    expect([creakRate(0) > creakRate(1), creakRate(1) > 0, creakRate(2), creakRate(undefined)]).toEqual([true, true, 0, 0]);
    expect(stage(at, NOON, { mark: 0 }).ear.gate.v).toBeGreaterThan(0.3);
    expect(stage(at, NOON, { mark: 2 }).ear.gate.v).toBe(0);
    expect(stage([0, 0], NOON, { mark: 0 }).ear.gate.v).toBe(0);
  });
  it('the Rinse runs where its gutter is', () => {
    expect(stage([0, 12], NOON).ear.water.v).toBeGreaterThan(0.4);
    expect(stage([-20, -10], NOON).ear.water.v).toBe(0);
  });
  it('the bell rings as the dusk begins, once, and never for a jump of the clock', () => {
    const s = stage([0, 0], DUSK_AT - 0.0003);
    s.ear.ring = false;
    s.scan([0, 0], DUSK_AT - 0.0001);
    expect(s.ear.ring).toBe(false);
    s.scan([0, 0], DUSK_AT);
    expect(s.ear.ring).toBe(true);
    s.ear.ring = false;
    s.scan([0, 0], DUSK_AT + 0.0001);
    expect(s.ear.ring).toBe(false);
    s.scan([0, 0], NOON);
    s.scan([0, 0], NIGHT);
    expect([s.ear.ring, s.ear.lit]).toEqual([false, []]);
    // (the picture's dark may follow its clock by a scan)
    s.ear.night = 0;
    s.scan([0, 0], NIGHT);
    expect(s.ear.lit).toEqual([]);
  });
  it('every lamp that burns catches once in a dusk, a dark one never', () => {
    for (const mark of [0, 1, 2] as const) {
      const s = stage([0, 0], 0.55, { mark });
      const lit: number[] = [];
      for (let p = 0.55; p < 0.72; p += 0.0002) {
        s.scan([0, 0], p);
        lit.push(...s.ear.lit.splice(0));
      }
      expect(lit.sort((a, b) => a - b)).toEqual(plan.lamps.map((_, i) => i).filter((i) => lampBurns(plan, i, mark)));
    }
    expect(new Set(plan.lamps.map((_, i) => lampAt(i))).size).toBe(plan.lamps.length);
  });
  it('rain drums in a lane and hisses on a square; steps say what is underfoot', () => {
    const lane = stage([-9, -7], NOON, { season: 2 });
    const square = stage([0, 1], NOON, { season: 2 });
    expect(lane.h.roofs).toBeGreaterThan(square.h.roofs + 0.2);
    const { g } = square;
    const step = (x: number, y: number) => groundStep(g, HUB.x + x + 0.5, HUB.y + y + 0.5);
    const [gx, gy] = thingsOf(plan).gutters[5];
    expect([step(0, 0), step(gx, gy)]).toEqual(['stone', 'wet']);
    const kinds = new Set<string>();
    for (let y = -30; y < 30; y++) for (let x = -30; x < 40; x++) kinds.add(step(x, y));
    expect([...kinds].sort()).toEqual(['earth', 'grass', 'gravel', 'stone', 'wet']);
  });
  it('changes nothing where no town is drawn, and gives way outside the walls', () => {
    const solo = stage([0, 0], NOON, { solo: true, folk: crowd(9, [-16, 0]) });
    expect([solo.ear.on, solo.h.roofs, solo.h.hearthD, solo.h.busy]).toEqual([false, -1, 5, 0]);
    expect(townBed(ambienceFor(0, 0, false, false), solo.ear)).toEqual(ambienceFor(0, 0, false, false));
    expect(groundStep(solo.g, HUB.x, HUB.y)).toBe('stone');
    const { ear } = stage([0, 0], NOON);
    expect(townBed(ambienceFor(0, 0, false, false), ear).events).toEqual({});
    const out = stage([60, 0], NOON).ear;
    expect([out.on, out.inside]).toEqual([true, false]);
    expect(townBed(ambienceFor(1, 0, false, false), out)).toEqual(ambienceFor(1, 0, false, false));
    expect(stage([90, 0], NOON).ear.on).toBe(false);
  });
});

// ------------------------------------------------------------------ a stub AudioContext that remembers its sources
class Param {
  sets = 0;
  constructor(public value = 0) {}
  private set(v: number) {
    expect(Number.isFinite(v)).toBe(true);
    this.sets++;
    this.value = v;
    return this;
  }
  setValueAtTime = (v: number) => this.set(v);
  setTargetAtTime = (v: number) => this.set(v);
  linearRampToValueAtTime = (v: number) => this.set(v);
  exponentialRampToValueAtTime = (v: number) => (expect(v).toBeGreaterThan(0), this.set(v));
}
class Ctx {
  currentTime = 0;
  sampleRate = 4000;
  nodes = 0;
  live = new Set<object>();
  params: Param[] = [];
  private node(more: Record<string, unknown> = {}): any {
    this.nodes++;
    for (const v of Object.values(more)) if (v instanceof Param) this.params.push(v);
    return { connect: (n: unknown) => n, disconnect() {}, ...more };
  }
  private source(more: Record<string, unknown>) {
    const n = this.node(more);
    n.start = () => this.live.add(n);
    n.stop = (at?: number) => (at === undefined ? this.live.delete(n) : (n.until = at));
    return n;
  }
  createGain = () => this.node({ gain: new Param(1) });
  createBiquadFilter = () => this.node({ frequency: new Param(350), Q: new Param(1), gain: new Param(0) });
  createStereoPanner = () => this.node({ pan: new Param(0) });
  createOscillator = () => this.source({ frequency: new Param(440) });
  createBufferSource = () => this.source({ playbackRate: new Param(1), loop: false });
  createBuffer = (_: number, len: number, sr: number) => ({ duration: len / sr, getChannelData: () => new Float32Array(len) });
  sets = () => this.params.reduce((n, p) => n + p.sets, 0);
}
const fake = () => {
  const ctx = new Ctx();
  return { ctx, out: { ctx, master: ctx.createGain() } as unknown as { ctx: AudioContext; master: GainNode } };
};
type Out = ReturnType<typeof fake>['out'] | null;
function run(s: TownSound, ctx: Ctx, ear: TownEar, out: Out, secs: number, each?: () => void) {
  for (let i = 0; i < secs * 20; i++) {
    ctx.currentTime += 0.05;
    each?.();
    s.update(0.05, ear, 0.55, out);
  }
}

describe('the sound of a town', () => {
  beforeEach(() => {
    let seed = 11;
    vi.spyOn(Math, 'random').mockImplementation(() => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296));
  });
  it('makes no node at all away from a town, or with the setting off', () => {
    const { ctx, out } = fake();
    const s = new TownSound();
    const before = ctx.nodes;
    run(s, ctx, stage([0, 0], NOON, { solo: true }).ear, out, 5);
    s.enabled = false;
    run(s, ctx, stage([12, -1], NOON).ear, out, 5);
    expect([ctx.nodes, s.built]).toEqual([before, false]);
  });
  it('hammers with the hammer one sees, and never past its caps', () => {
    const { ctx, out } = fake();
    const s = new TownSound();
    const st = stage([12, -1], NOON, { folk: [{ at: [12, -3], craft: true }, { at: [12, -3], craft: true }, { at: [12, -3], craft: true }] });
    let most = 0;
    let t = 0;
    run(s, ctx, st.ear, out, 60, () => {
      st.folk.update(st.g, (t += 0.05));
      most = Math.max(most, s.busy(ctx.currentTime));
    });
    expect(s.played.hammer).toBeGreaterThan(15);
    expect(most).toBeLessThanOrEqual(Object.values(TOWN_CAPS).reduce((a, b) => a + b));
    // the smith alone: at most a blow a swing (2.4 s), and some swings only rest
    const alone = new TownSound();
    const one = stage([12, -1], NOON);
    t = 0;
    run(alone, ctx, one.ear, out, 120, () => one.folk.update(one.g, (t += 0.05)));
    expect(alone.played.hammer).toBeGreaterThan(20);
    expect(alone.played.hammer).toBeLessThanOrEqual(51);
  });
  it('with nothing due, a frame touches nothing', () => {
    const { ctx, out } = fake();
    const s = new TownSound();
    const { ear } = stage([-20, -10], NIGHT);
    ear.green.v = 0;
    run(s, ctx, ear, out, 5);
    const [nodes, sets] = [ctx.nodes, ctx.sets()];
    run(s, ctx, ear, out, 60);
    expect([ctx.nodes, ctx.sets()]).toEqual([nodes, sets]);
  });
  it('a layer is not sent the same target twice', () => {
    const { ctx, out } = fake();
    const s = new TownSound();
    const { ear } = stage([0, 12], NIGHT);
    ear.green.v = 0;
    s.update(0.05, { ...ear, water: { ...ear.water } }, 0.55, out);
    expect(s.levels().water).toBeGreaterThan(0);
    const sets = ctx.sets();
    for (let i = 0; i < 9; i++) s.update(0.0001, ear, 0.55, out);
    expect(ctx.sets()).toBe(sets);
  });
  it('sound off or a long way off: layers fade, stop, and the whole graph goes', () => {
    const { ctx, out } = fake();
    const s = new TownSound();
    const st = stage([4, 6], SUPPER, { folk: crowd(6, [-6, 16]) });
    run(s, ctx, st.ear, out, 5);
    expect(s.levels().water).toBeGreaterThan(0);
    const loops = () => [...ctx.live].filter((n: any) => n.until === undefined).length;
    expect(loops()).toBeGreaterThan(3);
    run(s, ctx, st.ear, null, 2);
    expect(s.levels()).toEqual({ out: 0, water: 0, forge: 0, inn: 0 });
    run(s, ctx, st.ear, null, IDLE_STOP + 3);
    expect([loops(), s.built]).toEqual([0, false]);
    // and back again
    run(s, ctx, st.ear, out, 1);
    expect(s.levels().water).toBeGreaterThan(0);
  });
  it('rings the bell once, in three strokes, and forgets one it could not play', () => {
    const { ctx, out } = fake();
    const s = new TownSound();
    const { ear } = stage([0, 0], DUSK_AT);
    ear.ring = true;
    s.update(0.05, ear, 0.55, null);
    expect(ear.ring).toBe(false);
    ear.ring = true;
    run(s, ctx, ear, out, 1);
    expect([ear.ring, s.played.bell, BELL_STROKES]).toEqual([false, 1, 3]);
    ear.lit.push(1, 2, 3);
    s.enabled = false;
    run(s, ctx, ear, out, 1);
    expect([ear.lit, s.played.lamp]).toEqual([[], undefined]);
  });
  it('chance has its pauses, and keeps its rate', () => {
    const p = new Pace();
    let n = 0;
    for (let i = 0; i < 200_000; i++) if (p.due(0.01)) n++;
    expect(n).toBeGreaterThan(1200);
    expect(n).toBeLessThan(2400);
    expect(p.due(0)).toBe(false);
    expect(new Set(thingsOf(plan).trees.map((_, i) => songOf(i).kind)).size).toBe(4);
    for (const { hz } of thingsOf(plan).trees.map((_, i) => songOf(i))) expect(hz * 1.3).toBeLessThan(3900);
  });
  it('the realm around it: the rain follows the roofs, and solo keeps its own', () => {
    const { ctx, out } = fake();
    const level = (roofs: number, settled = true) => {
      const r = new RealmSound();
      const h = newHearing();
      Object.assign(h, { rain: true, settled, roofs });
      ctx.currentTime += 0.05;
      r.update(0.05, h, out);
      return r.levels().rain;
    };
    expect(level(-1)).toBeCloseTo(level(1), 9);
    expect(level(-1, false)).toBeCloseTo(level(0), 9);
    expect(level(0.5)).toBeGreaterThan(level(0));
    expect(level(0.5)).toBeLessThan(level(1));
  });
  it('reach: only the bell carries over the whole town', () => {
    for (const [k, [near, far]] of Object.entries(REACH)) {
      expect(near).toBeLessThan(far);
      if (k !== 'bell') expect(far, k).toBeLessThan(40);
    }
  });
});
