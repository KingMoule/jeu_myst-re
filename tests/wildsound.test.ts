// The sound of the open lands: what is heard follows the ground (wildear.ts), the graph keeps to its voices and leaves
// nothing behind (wildsound.ts), and a creature's great blow is told before it falls (warnings.ts). Levels and spectra:
// scripts/soundcheck.mjs.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CROSS_REST, CROSS_STAY, Crossing, LAND_STINGS, ambienceFor, stepKind } from '../src/audio/ambience';
import { footstep, type StepKind } from '../src/audio/calls';
import { newHearing } from '../src/audio/hearing';
import { IDLE_STOP, whistleGain, windGain } from '../src/audio/scene';
import { newTownEar } from '../src/audio/townear';
import { MOVES, TURNS, WARN_CAPS, WARN_REACH, Warnings, moveOf } from '../src/audio/warnings';
import { GROUND, PERCHES, WILD_REACH, newWildEar, scanWild, wildBed, type WildEar } from '../src/audio/wildear';
import { RATES, WILD_CAPS, WildSound, leafGain } from '../src/audio/wildsound';
import { MONSTERS, REALM2_MONSTERS } from '../src/data/monsters';
import { REALM2_REGIONS } from '../src/data/realm2';
import type { Game, Monster } from '../src/game/game';
import { SEASON_LEN } from '../src/game/seasons';
import { T } from '../src/game/world';
import { LOOK_NAMES, type LookName } from '../src/render/realmlooks';
import { Ctx, fake } from './fakeaudio';

const NOON = 0.3;
const DAWN = 0.985;
const NIGHT = 0.82;

/** A land laid out by a rule: what the ground looks like and what grows on it. */
interface Land {
  look(x: number, y: number): LookName;
  decor?(x: number, y: number): string;
  tile?(x: number, y: number): number;
  ready?(x: number, y: number): boolean;
  ruins?: { x: number; y: number }[];
}
const WATER: LookName[] = ['sea', 'lake', 'river'];
function scan(land: Land, o: { phase?: number; season?: number; settled?: boolean; solo?: true; at?: [number, number] } = {}) {
  const reads: [number, number][] = [];
  const world = {
    mapW: 200, mapH: 200, ruins: land.ruins ?? [], rings: [], decor: [],
    tile: (x: number, y: number) => (reads.push([x, y]), land.tile?.(x, y) ?? (WATER.includes(land.look(x, y)) ? T.WATER : T.GRASS)),
    zoneAt: () => 1,
    idx: (x: number, y: number) => y * 200 + x,
    ready: land.ready,
    ...(o.solo ? {} : { lookAt: (x: number, y: number) => LOOK_NAMES.indexOf(land.look(x, y)), decorAt: land.decor ?? (() => '') }),
  };
  const g = { world, now: ((o.season ?? 0) + 0.4) * SEASON_LEN } as unknown as Game;
  const h = newHearing();
  [h.x, h.y] = o.at ?? [100.5, 100.5];
  h.settled = !!o.settled;
  h.rain = o.season === 2;
  const phase = o.phase ?? NOON;
  const ear = newWildEar();
  scanWild(g, h, newTownEar(), ear, { phase, night: phase === NIGHT ? 1 : 0 });
  return { ear, h, reads };
}
const wood = (every: number): Land => ({ look: () => 'woods', decor: (x, y) => ((x * 7 + y * 13) % every === 0 ? 'tree' : '') });

describe('the open lands heard from the ground', () => {
  it('water comes from its side, softer and duller the further off, each kind its own', () => {
    const east = (from: number, look: LookName): Land => ({ look: (x) => (x >= 100 + from ? look : 'meadow') });
    const near = scan(east(3, 'river')).ear;
    const far = scan(east(16, 'river')).ear;
    expect(near.river.v).toBeGreaterThan(0.7);
    expect(near.river.pan).toBeGreaterThan(0);
    expect(far.river.v).toBeGreaterThan(0.05);
    expect(far.river.v).toBeLessThan(near.river.v / 2);
    expect(far.river.hz).toBeLessThan(near.river.hz);
    expect(scan(east(38, 'river')).ear.river.v).toBe(0);
    expect(scan(east(33, 'sea')).ear.sea.v).toBeGreaterThan(0);
    expect(scan(east(3, 'lake')).ear.still.v).toBeGreaterThan(0.4);
    expect([near.sea.v, near.still.v]).toEqual([0, 0]);
  });
  it('a river does not flicker as one walks along it', () => {
    const land: Land = { look: (_, y) => (y === 110 || y === 111 ? 'river' : 'meadow') };
    let was = scan(land, { at: [80, 100.5] }).ear.river.v;
    for (let x = 80.25; x < 110; x += 0.25) {
      const v = scan(land, { at: [x, 100.5] }).ear.river.v;
      expect(Math.abs(v - was)).toBeLessThan(0.06);
      was = v;
    }
  });
  it('a wood is as thick as its trees stand; it breaks the wind, and its birds sit in trees that are there', () => {
    const thick = scan(wood(4)).ear;
    const thin = scan(wood(40)).ear;
    expect(thick.trees).toBeGreaterThan(0.7);
    expect(thin.trees).toBeLessThan(0.3);
    expect(thick.open).toBeLessThan(thin.open);
    expect(thick.singers.n).toBe(PERCHES);
    for (const p of thick.singers.at) expect((Math.floor(100.5 + p.dx) * 7 + Math.floor(100.5 + p.dy) * 13) % 4).toBe(0);
    expect(scan({ look: () => 'ash', decor: () => 'deadtree' }).ear.singers.n).toBe(0);
    expect(leafGain(1, 1)).toBeGreaterThan(3 * leafGain(1, 0.55));
    expect(leafGain(0, 1)).toBe(0);
  });
  it('one land gives way to the next: the bed never jumps on the way', () => {
    const land: Land = { look: (x) => (x < 100 ? 'heath' : 'bog') };
    const at = (x: number) => wildBed(ambienceFor(1, 0, false), scan(land, { at: [x, 100.5] }).ear);
    expect(at(60).freq).toBeCloseTo(GROUND.heath[0]);
    expect(at(140).freq).toBeCloseTo(GROUND.bog[0]);
    let was = at(80).freq;
    for (let x = 80.5; x < 120; x += 0.5) {
      const f = at(x).freq;
      expect(Math.abs(f - was)).toBeLessThan(60);
      was = f;
    }
  });
  it('bare heights catch the wind, deep woods hardly', () => {
    const rock = scan({ look: () => 'rock' }).h.open;
    const deep = scan(wood(4)).h.open;
    expect(windGain(1, 0.95, false, rock)).toBeGreaterThan(2 * windGain(1, 0.95, false, deep));
    expect(whistleGain(1, 1, rock)).toBeGreaterThan(10 * whistleGain(1, 1, deep));
  });
  it('reads no ground that is not in memory', () => {
    const { reads } = scan({ look: () => 'meadow', ready: (x) => x < 105 });
    expect(reads.length).toBeGreaterThan(100);
    expect(reads.every(([x]) => x < 105)).toBe(true);
  });
  it('inside walls only the water is heard; below ground nothing', () => {
    const land: Land = { look: (x) => (x >= 103 ? 'river' : 'woods'), decor: () => 'tree' };
    const { ear, h } = scan(land, { settled: true });
    expect([ear.wild, h.open]).toEqual([false, -1]);
    expect(ear.river.v).toBeGreaterThan(0.5);
    expect(wildBed(ambienceFor(1, 0, false), ear)).toEqual(ambienceFor(1, 0, false));
  });
  it('the solo map has no looks: its zones and tiles stand in', () => {
    const { ear } = scan({ look: () => 'meadow', tile: (x) => (x > 104 ? T.WATER : T.GRASS) }, { solo: true });
    expect(ear.still.v).toBeGreaterThan(0.1);
    expect(ear.bed.freq).toBeCloseTo(GROUND.woods[0]);
  });
  it('old stones are heard close by, and every look has its ground', () => {
    expect(scan({ look: () => 'moor', ruins: [{ x: 104, y: 100 }] }).ear.stones.v).toBeGreaterThan(0.5);
    expect(scan({ look: () => 'moor', ruins: [{ x: 130, y: 100 }] }).ear.stones.v).toBe(0);
    for (const l of LOOK_NAMES) if (!WATER.includes(l)) expect(GROUND[l as keyof typeof GROUND], l).toBeTruthy();
  });
  it('by the hour: birds at dawn, crickets, frogs and owls at night, little in the rain', () => {
    const e = (over: Partial<WildEar>): WildEar => ({ ...newWildEar(), trees: 0.7, wet: 0.8, ...over });
    const noon = e({ phase: NOON });
    const night = e({ phase: NIGHT, night: 1 });
    expect(RATES.bird(e({ phase: DAWN }))).toBeGreaterThan(3 * RATES.bird(noon));
    expect(RATES.bird(night)).toBe(0);
    for (const k of ['cricket', 'owl', 'heron'] as const) expect([RATES[k](noon), RATES[k](night) > 0], k).toEqual([0, true]);
    expect(RATES.frog(night)).toBeGreaterThan(3 * RATES.frog(noon));
    expect(RATES.cricket(e({ phase: NIGHT, night: 1, rain: true }))).toBe(0);
    // sparse: even at its busiest a voice comes about once a second, and most far less
    for (const k in RATES) for (const x of [noon, night, e({ phase: DAWN })]) expect(RATES[k as keyof typeof RATES](x), k).toBeLessThan(1);
  });
});

describe('underfoot, and from land to land', () => {
  it('steps say what one walks on', () => {
    expect(stepKind(T.GRASS, 'forest')).toBe('litter');
    expect(stepKind(T.DARKGRASS, 'heath')).toBe('heather');
    expect(stepKind(T.SWAMP, 'reeds')).toBe('reeds');
    expect(stepKind(T.SWAMP, 'bog')).toBe('mud');
    expect(stepKind(T.ASH, 'slag')).toBe('scree');
    expect(stepKind(T.ASH, 'ash')).toBe('ash');
    expect(stepKind(T.SAND, 'saltflat')).toBe('crust');
    expect(stepKind(T.ICE, 'snow')).toBe('ice');
    expect(stepKind(T.ROAD, 'meadow')).toBe('earth');
    expect(stepKind(T.GRASS, 'meadow')).toBe('grass');
  });
  it('every step makes a sound of its own, short and few-noded', () => {
    const kinds: StepKind[] = ['grass', 'stone', 'sand', 'mud', 'ash', 'snow', 'wood', 'earth', 'gravel', 'wet', 'litter', 'heather', 'reeds', 'scree', 'crust', 'ice'];
    for (const k of kinds) {
      const { ctx, out } = fake();
      const before = ctx.nodes;
      footstep(out.ctx, ctx.createBuffer(1, 4000, 4000) as unknown as AudioBuffer, out.master, 0, k, 1);
      expect(ctx.live.size, k).toBeGreaterThan(0);
      expect(ctx.nodes - before, k).toBeLessThanOrEqual(10);
    }
  });
  it('a crossing is told once one is well over, and a walk along the border is no parade', () => {
    const c = new Crossing();
    let told = 0;
    const walk = (land: number, secs: number) => {
      for (let t = 0; t < secs; t += 0.25) if (c.into(land, 0.25)) told++;
    };
    walk(0, 10);
    expect(told).toBe(0);
    walk(1, CROSS_STAY - 0.5);
    walk(0, 1);
    expect(told).toBe(0);
    walk(1, CROSS_STAY + 1);
    expect(told).toBe(1);
    for (let i = 0; i < 4; i++) walk(i & 1, 3);
    expect(told).toBe(1);
    walk(1, CROSS_REST);
    walk(-1, 5);
    walk(2, 5);
    expect(told).toBe(2);
    c.forget();
    walk(3, 60);
    expect(told).toBe(2);
  });
  it('each of the realm\'s lands has its own figure', () => {
    expect(LAND_STINGS.length).toBe(REALM2_REGIONS.length);
    expect(new Set(LAND_STINGS.map((n) => n.map(Math.round).join())).size).toBe(LAND_STINGS.length);
    for (const f of LAND_STINGS.flat()) expect(f > 120 && f < 1100).toBe(true);
  });
});

function seeded() {
  let seed = 11;
  vi.spyOn(Math, 'random').mockImplementation(() => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296));
}

describe('the sound of the open lands', () => {
  beforeEach(seeded);
  const run = (s: WildSound, ctx: Ctx, ear: WildEar, out: Parameters<WildSound['update']>[3], secs: number, each?: () => void) => {
    for (let i = 0; i < secs * 20; i++) {
      ctx.currentTime += 0.05;
      s.update(0.05, ear, 0.8, out);
      each?.();
    }
  };
  it('keeps to its channels and grows by nothing over ten minutes', () => {
    const { ctx, out } = fake();
    const s = new WildSound();
    const { ear } = scan({ look: (x) => (x > 110 ? 'sea' : x < 92 ? 'river' : 'reeds'), decor: (x, y) => ((x + y) % 5 ? '' : 'reed'), ruins: [{ x: 104, y: 100 }] }, { phase: NIGHT });
    let most = 0;
    run(s, ctx, ear, out, 30);
    const loops = ctx.loops();
    run(s, ctx, ear, out, 600, () => (most = Math.max(most, s.busy(ctx.currentTime))));
    expect(ctx.loops()).toBe(loops);
    expect(most).toBeLessThanOrEqual(WILD_CAPS.bird + WILD_CAPS.small);
    for (const k of ['frog', 'heron', 'cricket', 'stones', 'drop']) expect(s.played[k] ?? 0, k).toBeGreaterThan(0);
    // sparse: fewer than one voice a second in the richest of nights, the river's own drops aside
    const voices = Object.entries(s.played).reduce((n, [k, v]) => n + (k === 'drop' ? 0 : v), 0);
    expect(voices).toBeLessThan(700);
  });
  it('by day: gulls over the sea, larks over the heath, a pecker in the wood, and none of the night\'s', () => {
    const day = (land: Land) => {
      const { ctx, out } = fake();
      const s = new WildSound();
      run(s, ctx, scan(land).ear, out, 400);
      return s.played;
    };
    const shore = day({ look: (x) => (x > 104 ? 'sea' : 'beach'), tile: (x) => (x > 104 ? T.WATER : T.SAND) });
    const heath = day({ look: () => 'heath' });
    const deep = day(wood(3));
    expect([shore.gull > 0, shore.lark ?? 0]).toEqual([true, 0]);
    expect([heath.lark > 0, heath.gull ?? 0]).toEqual([true, 0]);
    expect([deep.knock > 0, deep.bird > 0]).toEqual([true, true]);
    for (const p of [shore, heath, deep]) expect([p.owl, p.cricket, p.heron]).toEqual([undefined, undefined, undefined]);
  });
  it('sound off: silent at once, taken down after, and back', () => {
    const { ctx, out } = fake();
    const s = new WildSound();
    const { ear } = scan({ ...wood(4), look: (x) => (x > 104 ? 'river' : 'woods') });
    run(s, ctx, ear, out, 3);
    expect(s.levels().river).toBeGreaterThan(0);
    expect(s.levels().leaves).toBeGreaterThan(0);
    const played = JSON.stringify(s.played);
    run(s, ctx, ear, null, 1);
    expect(s.levels()).toEqual({ out: 0, river: 0, sea: 0, leaves: 0 });
    run(s, ctx, ear, null, IDLE_STOP + 3);
    expect([ctx.loops(), s.built, JSON.stringify(s.played)]).toEqual([0, false, played]);
    s.enabled = false;
    run(s, ctx, ear, out, 1);
    expect(s.built).toBe(false);
    s.enabled = true;
    run(s, ctx, ear, out, 1);
    expect(s.levels().river).toBeGreaterThan(0);
  });
  it('steps back while a warning sounds, and starts nothing new', () => {
    const { ctx, out } = fake();
    const s = new WildSound();
    const { ear } = scan(wood(4), { phase: DAWN });
    run(s, ctx, ear, out, 3);
    expect(s.levels().out).toBe(1);
    const n = s.played.bird;
    for (let i = 0; i < 200; i++) (ctx.currentTime += 0.05), s.update(0.05, ear, 0.8, out, true);
    expect(s.levels().out).toBeLessThan(0.6);
    expect(s.played.bird).toBe(n);
  });
});

describe('danger told before it falls', () => {
  beforeEach(seeded);
  const beast = (over: Partial<Monster> = {}) =>
    ({ id: 1, x: 4, y: 0, dead: false, hp: 10, maxHp: 10, size: 1, target: null, def: { shape: 'beast', aggro: 5 }, ...over }) as unknown as Monster;
  const stage = (...monsters: Monster[]) => {
    const { ctx, out } = fake();
    const g = { p: { x: 0, y: 0 }, now: 100, monsters, actor: { ref: 'player' }, stray() {} } as unknown as Game;
    const w = new Warnings();
    const run = (secs: number, to: typeof out | null = out) => {
      for (let i = 0; i < secs * 20; i++) (ctx.currentTime += 0.05), ((g as { now: number }).now += 0.05), w.update(0.05, g, to);
    };
    const count = () => Object.values(w.played).reduce((a, b) => a + b, 0);
    return { ctx, out, g, w, run, count };
  };
  const lane = (off: number) => ({ off }) as never;

  it('a great blow is told once, with time to act, and the land steps back until it falls', () => {
    const m = beast({ target: 'player', hp: 5 });
    const s = stage(m);
    s.run(0.5);
    expect(s.count()).toBe(0);
    m.charge = lane(s.g.now + 1.5);
    s.run(0.2);
    expect([s.w.played.drum, s.w.telling]).toEqual([1, true]);
    s.run(3);
    expect([s.count(), s.w.telling]).toEqual([1, false]);
    m.charge = lane(s.g.now + 1.5);
    s.run(1);
    expect(s.w.played.drum).toBe(2);
  });
  it('knows every move one sees marked, by its own voice', () => {
    const at = 101;
    const marks: Partial<Monster>[] = [
      { charge: lane(at) }, { volley: lane(at) }, { surge: lane(at) }, { sweep: lane(at) }, { thornOff: at }, { thornBurst: true, thornUntil: at - 0.2 }, { shellSnap: true, shellUntil: at - 0.2 },
      { lungeOff: at }, { rallyOff: at }, { leapOff: at }, { hurl: lane(at) }, { swoopOff: at }, { webOff: at }, { rootOff: at }, { dragOff: at }, { smokeOff: at },
      { dustOff: at }, { thrum: lane(at) as never }, { ring: { end: at } as never }, { banner: { up: at } as never }, { stompOff: at }, { chain: lane(at) as never },
    ];
    expect(marks.length).toBe(MOVES.length);
    marks.forEach((o, i) => {
      expect(moveOf(beast(o), 100), String(i)).toBe(i);
      expect(moveOf(beast(o), 102)).toBe(-1);
      const s = stage(beast({ target: 'player', hp: 5, ...o }));
      s.run(0.3);
      expect(s.w.played, String(i)).toEqual({ [MOVES[i].voice]: 1 });
      s.run(3);
      expect(s.ctx.loops()).toBe(0);
    });
    expect(moveOf(beast({ thornBurst: true, thornUntil: 103 }), 100)).toBe(-1);
  });
  it('one that turns on the player is heard, a hidden one is not, nor one the player struck first', () => {
    const m = beast();
    const s = stage(m);
    s.run(1);
    expect(s.count()).toBe(0);
    m.target = 'player';
    s.run(0.3);
    expect(s.w.played).toEqual({ growl: 1 });
    s.run(20);
    expect(s.count()).toBe(1);
    for (const o of [{ lurk: true }, { hp: 6 }, { target: 'other' }, { x: 40 }, { dead: true }]) {
      const quiet = stage(beast({ target: 'player', ...o }));
      quiet.run(1);
      expect(quiet.count(), JSON.stringify(o)).toBe(0);
    }
    // a pack is told once
    const pack = stage(...[1, 2, 3, 4].map((id) => beast({ id, target: 'player' })));
    pack.run(1);
    expect(pack.count()).toBe(1);
  });
  it('never more than its channels, and the player\'s own come first', () => {
    const crowd = Array.from({ length: 12 }, (_, id) => beast({ id, target: id < 6 ? 'other' : 'player', hp: 5, leapOff: 101.5 }));
    const s = stage(...crowd);
    s.run(0.3);
    expect(s.count()).toBe(WARN_CAPS.mine + WARN_CAPS.others);
    expect(s.w.telling).toBe(true);
  });
  it('sound off is silence, and nothing is told late', () => {
    const m = beast({ target: 'player', hp: 5, charge: lane(101.5) });
    const s = stage(m);
    s.run(0.3, null);
    s.run(1);
    expect(s.count()).toBe(0);
  });
  it('every creature that may start a fight has a voice, and warnings carry over the screen', () => {
    for (const d of [...MONSTERS, ...REALM2_MONSTERS]) if (d.aggro > 0) expect(TURNS[d.shape], d.id).toBeTruthy();
    expect(WARN_REACH[1]).toBeGreaterThan(14);
    expect(WARN_REACH[1]).toBeLessThan(WILD_REACH.river[1]);
  });
});
