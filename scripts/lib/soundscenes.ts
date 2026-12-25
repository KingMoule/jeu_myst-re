// The page side of scripts/soundcheck.mjs: the real sound code (scans, layers, strokes, the bed, the realm around), in the
// starting town and at spots of the realm's own ground,
// rendered faster than it plays by an OfflineAudioContext, so it can be measured, and heard as a file, with no speaker.
import { Ambience, ambienceFor } from '../../src/audio/ambience';
import { CRY_SECS, KIND_CRY, SHAPE_CRY, cry } from '../../src/audio/beasts';
import { dinOf, newFieldEar, scanField, type Bench, type Weapon } from '../../src/audio/field';
import { BENCH, FIELD_LEVEL, FieldSound, OWN_LIFT } from '../../src/audio/fieldsound';
import { newHearing, scanRealm } from '../../src/audio/hearing';
import { RealmSound } from '../../src/audio/realm';
import { newRoadEar, scanRoad } from '../../src/audio/roadear';
import { RoadSound } from '../../src/audio/roadsound';
import { throng } from '../../src/audio/synth';
import { Sfx, type SfxKind } from '../../src/audio/sfx';
import { groundStep, newTownEar, scanTown, thingsOf, townBed } from '../../src/audio/townear';
import { TownSound } from '../../src/audio/townsound';
import { MOVES, Warnings } from '../../src/audio/warnings';
import { newWildEar, scanWild, wildBed } from '../../src/audio/wildear';
import { WildSound } from '../../src/audio/wildsound';
import { BRINDLEHOLLOW as plan } from '../../src/data/towns/brindlehollow';
import { MONSTER } from '../../src/data/monsters';
import { caravanRuntime, type Caravan } from '../../src/game/caravans';
import { campRuntime } from '../../src/game/roadcamps';
import type { Game, Monster } from '../../src/game/game';
import { buildHarnessWorld, harnessRealm, type RealmGameWorld } from '../../src/game/realm/harness';
import { townOf } from '../../src/game/realm/town';
import { SEASON_LEN } from '../../src/game/seasons';
import { setTownWire, type Stage } from '../../src/game/townkit';
import { DAY_CYCLE_MS, daylight } from '../../src/render/daylight';
import { windAt } from '../../src/render/three/world3d';
import { Residents } from '../../src/render/townsfolk';

export interface Scene {
  name: string;
  /** Where the player stands (or walks to, over the scene): in the plan's offsets, `lands` in tiles of the realm's map. */
  at: [number, number];
  to?: [number, number];
  lands?: true;
  phase: number;
  /** Every few seconds a creature a few tiles east gathers itself, one move after the other; `for` others than the player. */
  danger?: 'mine' | 'others';
  /** 0 Sapwake, 1 Cinderwane, 2 Greyrun, 3 Stillwhite. */
  season?: number;
  secs?: number;
  /** Adventurers: how many stand about a spot, crafting or not. */
  folk?: { n: number; at: [number, number]; craft?: true; walk?: true }[];
  wind?: number;
  marks?: Stage;
  /** Only the town's own sounds, without the bed, the crowd and the steps. */
  alone?: true;
  /** Seconds at which the sound is cut (settings) and given back. */
  cut?: [number, number];
  /** Adventurers who fight creatures in a ring round the player, one creature for every two; the player fights one too. */
  melee?: number;
  /** Adventurers at work on trees and veins round the player. */
  gang?: number;
  /** The player at work on a node beside them: strokes, and a harvest every 2.8 s. */
  toil?: 'logging' | 'mining' | 'herbalism' | 'fishing';
  /** The player at a bench: strokes, and a piece done every `secs`. */
  bench?: { at: Bench; secs: number };
  /** The weapon in the player's hand in a melee (a sword). */
  arm?: Weapon;
  /** Creatures standing about, by id. */
  herd?: string[];
  /** A wagon that rolls from one spot to another over the scene, or stands (tiles from where the player starts). */
  wagon?: { from: [number, number]; to: [number, number] };
  /** A fire by the road that far away. */
  fire?: [number, number];
  /** As a phone plays it (synth.ts `Throng`). */
  lite?: boolean;
  /** Every param worked out at every sample, as before `slow` (synth.ts): what does that cost? */
  fine?: boolean;
  /** Left out (what does each part cost?): town, wild, field, realm, bed, cues, road, warn. */
  without?: string[];
  /** Of a melee, heard: all of it, the player's own cues alone, all but them (soundmask). */
  bus?: 'cues' | 'rest';
}

const HUB = { x: 500, y: 700 };
const FRAME = 0.05;
let realmWorld: RealmGameWorld | null = null;
/** The realm's own ground, made as it is walked on. */
function lands(): RealmGameWorld {
  return (realmWorld ??= buildHarnessWorld(harnessRealm()));
}

function fakeGame(s: Scene): Game {
  const rt = new Map<string, unknown>();
  const agents: unknown[] = [];
  let k = 0;
  for (const f of s.folk ?? [])
    for (let i = 0; i < f.n; i++, k++) {
      const a = k * 2.4;
      const r = f.craft ? 1 : 0.8 + 0.7 * Math.sqrt(i);
      const id = `a${k}`;
      agents.push({ id, name: `Boots${k * 37}`, online: true, x: HUB.x + f.at[0] + 0.5 + Math.cos(a) * r, y: HUB.y + f.at[1] + 0.5 + Math.sin(a) * r * 0.7, task: { kind: f.craft ? 'craft' : 'trade' } });
      rt.set(id, { path: f.walk ? [[0, 0]] : [], target: null, node: null });
    }
  const [ox, oy] = s.lands ? [0, 0] : [HUB.x, HUB.y];
  const g = {
    delve: null,
    monsters: [],
    fx: [],
    stray() {},
    on() {},
    actor: { ref: 'player', mine: {} },
    now: ((s.season ?? 0) + 0.4) * SEASON_LEN,
    p: { x: ox + s.at[0] + 0.5, y: oy + s.at[1] + 0.5 },
    s: { agents, rift: {}, market: { taxCollected: 0, history: {} }, seed: 1 },
    sim: { rt, byId: () => undefined },
    world: s.lands ? lands() : {
      towns: [{ plan, x: HUB.x, y: HUB.y }], croft: null, outpost: null, outposts: [], nodes: [], warrens: [], decor: [], ruins: [], rings: [], mapW: 0, mapH: 0,
      stations: [{ id: 'hearth', bx: HUB.x - 11, by: HUB.y + 10, w: 8, h: 5 }],
      zoneAt: () => 1, tile: () => 1, inTown: () => true, inOutpost: () => false, outpostAt: () => null,
    },
    clock: 0,
    wallClock: () => g.clock,
  };
  return g as unknown as Game;
}

/** What every source does, so the sources that sound at once can be counted. */
const spans: [number, number][] = [];
for (const C of [OscillatorNode, AudioBufferSourceNode]) {
  const { start, stop } = C.prototype;
  C.prototype.start = function (this: any, at = 0, ...rest: any[]) {
    const len = rest[1] ?? (this.buffer && !this.loop ? this.buffer.duration : Infinity);
    spans.push((this.__span = [Math.max(at, this.context.currentTime), at + len]));
    (start as any).call(this, at, ...rest);
  };
  C.prototype.stop = function (this: any, at = 0) {
    this.__span[1] = Math.max(at, this.context.currentTime);
    stop.call(this, at);
  };
}

const RATE = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'automationRate')!;
/** Every node made (what a minute asks of the page), counted since the last render began. */
let made = 0;
for (const k of ['createOscillator', 'createGain', 'createBufferSource', 'createBiquadFilter', 'createStereoPanner', 'createDelay'] as const) {
  const make = BaseAudioContext.prototype[k] as () => AudioNode;
  (BaseAudioContext.prototype as any)[k] = function (this: BaseAudioContext) {
    made++;
    return make.call(this);
  };
}

async function render(s: Scene) {
  const secs = s.secs ?? 30;
  const sr = 44100;
  const ctx = new OfflineAudioContext(2, secs * sr, sr);
  const master = ctx.createGain();
  master.gain.value = 0.6;
  master.connect(ctx.destination);
  const land = ctx.createGain();
  const mine = ctx.createGain();
  land.gain.value = s.bus === 'cues' ? 0 : 1;
  mine.gain.value = s.bus === 'rest' ? 0 : 1;
  land.connect(master);
  mine.connect(master);
  const out = { ctx: ctx as unknown as AudioContext, master: land };
  const g = fakeGame(s);
  const own = cues(ctx, mine);
  const sounded: [number, string][] = [];
  const fight = s.melee || s.gang || s.herd || s.toil || s.bench ? new Melee(g, s, (kind, arg) => !s.without?.includes('cues') && own.play(kind, arg) && sounded.push([ctx.currentTime, kind])) : null;
  const marks = s.marks;
  if (marks !== undefined) setTownWire(g, { beasts: [], pot: [0, []], marks: [['gate', 0, marks, []], ['lamps', 0, marks, []]], heads: 0, news: [], fair: {} });
  const folk = new Residents();
  folk.on = true;
  // (no quests here, so no scrolls over their heads)
  Object.assign(folk, { listening: g, asked: NaN });
  const h = newHearing();
  const ear = newTownEar();
  const town = new TownSound();
  const realm = new RealmSound();
  const bed = new Ambience();
  const wild = new WildSound();
  const wildEar = newWildEar();
  const warn = new Warnings();
  const field = new FieldSound();
  const fieldEar = newFieldEar();
  const road = new RoadSound();
  const roadEar = newRoadEar();
  throng.lite = !!s.lite;
  if (s.fine) Object.defineProperty(AudioParam.prototype, 'automationRate', { set() {}, configurable: true });
  else Object.defineProperty(AudioParam.prototype, 'automationRate', RATE);
  throng.held = 0;
  const [sx, sy] = [g.p.x, g.p.y];
  if (s.fire) campRuntime(g).camps.push({ lit: 1, x: sx + s.fire[0], y: sy + s.fire[1] } as never);
  spans.length = 0;
  made = 0;
  let pageMs = 0;
  let scan = 0;
  let scans = 0;
  let frames = 0;
  let costScan = 0;
  let costFrame = 0;
  let walked = 0;
  let voices = 0;
  let spec = ambienceFor(1, 0, false);
  const [ox, oy] = s.lands ? [0, 0] : [HUB.x, HUB.y];
  // (the chunks about are made before the clock runs)
  if (s.lands) for (const [x, y] of [s.at, s.to ?? s.at]) for (let k = 0; k < 9; k++) lands().follow(x, y, 9);
  const step = (t: number) => {
    fight?.step(t);
    if (s.danger) threaten(g, s.danger, t, fight?.foes);
    const phase = (s.phase + (t * 1000) / DAY_CYCLE_MS) % 1;
    const night = daylight(phase).night;
    folk.clock = g.clock = (1000 + phase) * DAY_CYCLE_MS;
    if (s.to) {
      const u = t / secs;
      const [x, y] = [ox + s.at[0] + 0.5 + (s.to[0] - s.at[0]) * u, oy + s.at[1] + 0.5 + (s.to[1] - s.at[1]) * u];
      walked += Math.hypot(x - g.p.x, y - g.p.y);
      g.p.x = x;
      g.p.y = y;
      if (walked >= 1.3) (walked = 0), !s.alone && bed.step(groundStep(g, x, y), out);
    }
    if (s.wagon) {
      const { from, to } = s.wagon;
      caravanRuntime(g).cv = { slot: 1, x: sx + from[0] + ((to[0] - from[0]) * t) / secs, y: sy + from[1] + ((to[1] - from[1]) * t) / secs } as Caravan;
    }
    folk.update(g, t);
    const wind = s.wind ?? windAt(t);
    scan -= FRAME;
    if (scan <= 1e-6) {
      scan = 0.25;
      scanRealm(g, h, night, wind);
      const a = performance.now();
      scanTown(g, h, ear, { phase, night, residents: folk });
      scanWild(g, h, ear, wildEar, { phase, night });
      scanField(g, fieldEar);
      own.din = dinOf(fieldEar.crowd, h.rain);
      scanRoad(g, roadEar);
      costScan += performance.now() - a;
      scans++;
      spec = wildBed(townBed(ambienceFor(h.zone, night, false, s.season ?? 0), ear), wildEar);
    }
    const o = s.cut && t >= s.cut[0] && t < s.cut[1] ? null : out;
    const a = performance.now();
    const skip = (k: string) => (s.without?.includes(k) ? null : o);
    warn.update(FRAME, g, skip('warn'));
    town.update(FRAME, ear, h.wind, skip('town'));
    wild.update(FRAME, wildEar, h.wind, skip('wild'), warn.telling);
    field.update(FRAME, g, fieldEar, t, night, skip('field'), own.own, warn.telling, own.reaped);
    road.update(FRAME, roadEar, skip('road'), warn.telling);
    costFrame += performance.now() - a;
    frames++;
    if (!s.alone) bed.update(FRAME, spec, skip('bed'), h.wind), realm.update(FRAME, h, skip('realm'));
    voices = Math.max(voices, town.busy(t) + wild.busy(t) + warn.busy(t) + field.busy(t) + road.busy(t));
  };
  step(0);
  for (let k = 1; k * FRAME < secs - 0.02; k++) void ctx.suspend(k * FRAME).then(() => {
    // (a step that fails is told, and the render goes on: it would wait for ever)
    const a = performance.now();
    try {
      step(ctx.currentTime);
    } finally {
      pageMs += performance.now() - a;
      void ctx.resume();
    }
  });
  const t0 = performance.now();
  const buf = await ctx.startRendering();
  const took = performance.now() - t0;
  return { buf, took, made, pageMs: pageMs / secs, drawMs: (took - pageMs) / secs, voices, scanMs: costScan / scans, frameMs: costFrame / frames, played: { ...town.played, ...wild.played, ...warn.played, ...field.played, ...road.played }, held: throng.held, sources: together(secs), cues: sounded };
}

/** A stand-up fight, a work gang, a herd: who strikes when follows its own fixed dice (never the sound's). */
class Melee {
  private seed = 11;
  foes: Monster[] = [];
  private men: { a: any; rt: any; foe: number }[] = [];
  private own = 0.6;
  private hurt = 1.4;
  private was = 0;
  private id = 1;
  constructor(private g: Game, private s: Scene, private cue: (k: SfxKind, arg?: number) => void) {
    const { agents } = g.s;
    const { rt } = g.sim;
    g.fx ??= [];
    const [cx, cy] = [g.p.x, g.p.y];
    const kinds = ['wolf', 'boar', 'bandit', 'mossweaver', 'snagroot'];
    for (let i = 0; i < Math.ceil((s.melee ?? 0) / 2); i++) this.foes.push(this.beast(kinds[i % kinds.length], cx + Math.cos(i * 2.4) * (1.3 + 0.95 * i), cy + Math.sin(i * 2.4) * (0.8 + 0.75 * i)));
    (s.herd ?? []).forEach((k, i) => this.foes.push(this.beast(k, cx + Math.cos(i * 2.4) * (4 + i), cy + Math.sin(i * 2.4) * (3 + i))));
    const man = (i: number, x: number, y: number) => {
      const a = { id: `m${i}`, name: `Sword${i}`, online: true, x, y, gear: { weapon: { base: ['sword', 'axe', 'bow', 'staff'][i % 4] } }, task: { kind: 'fight' } };
      const r = { path: [], target: null as Monster | null, node: null as unknown, timer: this.roll() * 1.4, stats: { atkInterval: 1 + 0.5 * this.roll(), range: 1.4 } };
      agents.push(a as never);
      rt.set(a.id, r as never);
      return { a, rt: r, foe: i >> 1 };
    };
    for (let i = 0; i < (s.melee ?? 0); i++) {
      const m = this.foes[i >> 1];
      this.men.push(man(i, m.x + (i & 1 ? 1 : -1), m.y));
    }
    for (let i = 0; i < (s.gang ?? 0); i++) {
      const [x, y] = [cx + Math.cos(i * 1.9) * (3 + i), cy + Math.sin(i * 1.9) * (2.5 + 0.8 * i)];
      man(100 + i, x, y).rt.node = { x: x + 1, y, def: { id: 'n', skill: ['logging', 'mining', 'herbalism', 'fishing'][i % 4] } };
    }
    g.monsters = this.foes;
  }
  private roll() {
    return (this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0) / 4294967296;
  }
  private beast(kind: string, x: number, y: number): Monster {
    const def = MONSTER[kind];
    return { id: this.id++, def, x, y, hp: 60, maxHp: 60, size: 1, dead: false, target: null, color: def.color } as unknown as Monster;
  }
  step(t: number) {
    const { g } = this;
    const dt = t - this.was;
    this.was = t;
    for (const f of g.fx) f.t += dt;
    g.fx = g.fx.filter((f) => f.t < 0.8);
    const { toil } = this.s;
    if (toil) {
      const a = ((g as any).action ??= { type: 'gather', node: { x: Math.floor(g.p.x) + 1, y: Math.floor(g.p.y), def: { id: 'n', skill: toil } }, timer: 0 });
      g.path = [];
      g.playerGatherTime = () => 2.8;
      if ((a.timer += dt) >= 2.8) (a.timer = 0), this.cue('gather', toil as never);
    }
    const { bench } = this.s;
    if (bench) {
      const recipe = { skill: 'x', level: 0, time: bench.secs, station: bench.at === 'bellows' ? 'forge' : bench.at, outMat: bench.at === 'bellows' ? { id: 'bar_copper', qty: 1 } : undefined };
      const a = ((g as any).action ??= { type: 'craft', recipe, left: 99, timer: 0 });
      g.path = [];
      g.level = () => 0;
      if ((a.timer += dt) >= bench.secs) (a.timer = 0), this.cue('craft');
    }
    if (!this.s.melee) return;
    for (const man of this.men) {
      man.rt.target = this.foes[man.foe];
      if ((man.rt.timer -= dt) > 0) continue;
      man.rt.timer = man.rt.stats.atkInterval;
      this.strike(man.foe, 8, false);
    }
    if ((this.own -= dt) <= 0) {
      this.own = 1.1;
      this.cue(this.roll() < 0.2 ? 'crit' : 'hit', (this.s.arm ?? 'sword') as never);
      this.strike(0, 12, true);
    }
    if ((this.hurt -= dt) <= 0) (this.hurt = 2.3), this.cue('hurt');
  }
  private strike(i: number, dmg: number, mine: boolean) {
    const m = this.foes[i];
    if ((m.hp -= dmg) > 0) return;
    m.dead = true;
    this.g.fx.push({ kind: 'death', x: m.x, y: m.y, t: 0, tag: m.color } as never);
    if (mine || i === 0) this.cue('kill'), this.cue('coin'), this.cue('loot', this.id % 4);
    this.foes[i] = this.beast(m.def.id, m.x, m.y);
  }
}

/** A creature 5 tiles east begins its next move every three seconds. */
function threaten(g: Game, whom: 'mine' | 'others', t: number, foes: Monster[] = []) {
  const k = Math.floor(t / 3) % MOVES.length;
  const off = Math.floor(t / 3) * 3 + 2.2;
  const F = ['charge', 'volley', 'surge', 'sweep', 'thornOff', 'thornBurst', 'shellSnap', 'lungeOff', 'rallyOff', 'leapOff', 'hurl', 'swoopOff', 'webOff', 'rootOff', 'dragOff', 'smokeOff', 'dustOff', 'thrum', 'ring', 'banner'][k];
  const was = g.monsters.find((x: any) => x.k === k);
  const m = was ?? ({ k, x: 0, y: 0, dead: false, target: whom === 'mine' ? 'player' : 'other', size: 1, hp: 1, maxHp: 2, def: { aggro: 5, shape: 'beast' } } as any);
  m.x = g.p.x + 5;
  m.y = g.p.y;
  const from: number = ((g as any).from ??= g.now);
  g.now = from + t;
  const at = from + off;
  if (t % 3 >= 1) Object.assign(m, F === 'thornBurst' ? { thornBurst: true, thornUntil: at } : F === 'shellSnap' ? { shellSnap: true, shellUntil: at } : { [F]: F.endsWith('Off') ? at : { off: at, end: at, up: at } });
  g.monsters = [...foes, m as Monster];
}

function together(secs: number): number {
  let most = 0;
  for (let t = 0; t < secs; t += 0.02) most = Math.max(most, spans.reduce((n, [a, b]) => n + (a <= t && t < b ? 1 : 0), 0));
  return most;
}

/** In-place FFT of a power-of-two length. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) ([re[i], re[j]] = [re[j], re[i]]), ([im[i], im[j]] = [im[j], im[i]]);
  }
  for (let len = 2; len <= n; len <<= 1) {
    const w = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < len / 2; k++) {
        const [c, s] = [Math.cos(w * k), Math.sin(w * k)];
        const p = i + k;
        const q = p + len / 2;
        const x = re[q] * c - im[q] * s;
        const y = re[q] * s + im[q] * c;
        (re[q] = re[p] - x), (im[q] = im[p] - y), (re[p] += x), (im[p] += y);
      }
  }
}

/** The ear's own weighting (A) of the power at `f` Hz. */
function weight(f: number): number {
  const f2 = f * f;
  return ((1.2589 * 12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2))) ** 2;
}

/** The open lands' voices and the warnings, alone. */
const WILD_ALONE = ['lap', 'drop', 'bird', 'knock', 'lark', 'gull', 'cricket', 'frog', 'owl', 'heron', 'stones'];

/** One sound alone, eight times over at its own place (nothing between): its loudest tenth of a second, in dBA, and its peak. */
async function solo(kind: string) {
  if (kind.startsWith('sfx:')) return soloCue(kind.slice(4));
  const sr = 44100;
  const ctx = new OfflineAudioContext(2, 8 * 12 * sr, sr);
  const master = ctx.createGain();
  master.gain.value = 0.6;
  master.connect(ctx.destination);
  const town = new TownSound() as any;
  const wild = new WildSound() as any;
  const warn = new Warnings() as any;
  const wildEar = newWildEar();
  const p = { dx: 1, dy: 0, id: 1 };
  const ear = newTownEar();
  const { trees } = thingsOf(plan);
  Object.assign(ear, { on: true, town: townOf(plan.hub), x: trees[0][0] + 0.5, y: trees[0][1] + 1.5 });
  const s = { v: 1, hz: 12000, pan: 0 };
  const [of, name] = kind.split(':');
  const field = new FieldSound() as any;
  const road = new RoadSound() as any;
  const fieldEar = newFieldEar();
  fieldEar.on = true;
  const idle = { fx: [], p: {}, wallClock: () => 0 };
  const last = (o: Record<string, readonly [string, number]>) => Object.entries(o).filter(([, c]) => c[0] === name).pop();
  Object.assign(wildEar, { on: true, wild: true });
  for (const k of ['sea', 'river', 'still', 'stones'] as const) Object.assign(wildEar[k], { v: 1, hz: 12000 });
  const go = () => {
    if (of === 'wild') {
      wild.update(0.0001, { ...wildEar, sea: { ...wildEar.sea, v: 0 }, river: { ...wildEar.river, v: 0 } }, 0.55, { ctx, master });
      if (['lap', 'drop', 'gull', 'stones'].includes(name)) wild[name](ctx, wildEar);
      else if (name === 'lark') wild.lark(ctx);
      else if (name === 'frog') wild.frog(ctx, { n: 1, at: [p] });
      else wild[name](ctx, p);
      return;
    }
    if (of === 'cry' || of === 'fall') {
      const c = last(SHAPE_CRY as any) ?? last(KIND_CRY as any)!;
      return cry(ctx as never, town.white, master, ctx.currentTime + 0.01, c[1] as never, of === 'fall' ? FIELD_LEVEL.fall : FIELD_LEVEL.call, of === 'fall');
    }
    if (of === 'field') {
      field.update(0.0001, idle, fieldEar, 0, 0, { ctx, master });
      if (name === 'chop') field.chop(s, 1);
      else if (name === 'rope' || name === 'sack') field.sack(s, name === 'rope');
      else if (name.startsWith('hit-')) field.hit(name.split('-')[1], name.endsWith('hard'), field.at('blow', s, 0.3, 'x'), FIELD_LEVEL.blow);
      else if (name === 'own-fishing') field.dip(s, OWN_LIFT.fishing);
      else if (name.slice(4) in BENCH) field.atBench(name.slice(4), BENCH[name.slice(4) as Bench][1], FIELD_LEVEL.work * BENCH[name.slice(4) as Bench][2]);
      else if (name.startsWith('own-')) field.work(name.slice(4), s, OWN_LIFT[name.slice(4) as 'mining'], 0.92 + 0.16 * Math.random(), name);
      else field.work(name, s, 1);
      return;
    }
    if (of === 'road') {
      road.update(0.0001, { ...newRoadEar(), on: true }, { ctx, master });
      if (name === 'laying' || name === 'fitting') road.strokes(ctx, s, 4, name === 'fitting');
      else road[name](ctx, s);
      return;
    }
    if (of === 'warn') return void warn.tell({ ctx, master }, { size: 1 }, 3, 0, true, MOVES[+name].voice, MOVES[+name].hz, 1.2, 1);
    town.update(0.0001, ear, 0.55, { ctx, master });
    if (kind === 'hammer') town.anvil(ctx, s, 1, 1180);
    else if (['pop', 'cup', 'drop', 'cricket', 'creak', 'bell'].includes(kind)) town[kind](ctx, s);
    else if (kind === 'lamp') town.lamp(ctx, s, 0);
    else if (kind === 'open' || kind === 'shut') town.door(ctx, s, kind === 'shut');
    else if (kind === 'cloth') town.cloth(ctx, s, 1);
    else if (kind === 'bird') for (let i = 0; i < 40; i++) town.bird(ctx, ear, plan);
    else town.trade(ctx, kind, { n: 3, at: s });
  };
  town.update(0.05, ear, 0.55, { ctx, master });
  for (let k = 0; k < 8; k++) void ctx.suspend(3 + k * 11.5).then(() => (go(), ctx.resume()));
  const L = (await ctx.startRendering()).getChannelData(0);
  const N = 4096;
  let most = 0;
  let peak = 0;
  for (const x of L) peak = Math.max(peak, Math.abs(x));
  for (let i = 0; i + N <= L.length; i += N / 2) {
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    let any = 0;
    for (let k = 0; k < N; k++) (re[k] = L[i + k] * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N))), (any = Math.max(any, Math.abs(re[k])));
    if (any < 1e-5) continue;
    fft(re, im);
    let sum = 0;
    for (let k = 1; k < N / 2; k++) sum += ((re[k] ** 2 + im[k] ** 2) * weight((k * sr) / N) * 2) / (N * N * 0.375);
    most = Math.max(most, sum);
  }
  // (a panner in the middle takes 3 dB off each side)
  return { kind, dBA: db(Math.sqrt(most * 2)), peak: db(peak) };
}

/** The game's own cues, playing into a context that renders. */
function cues(ctx: BaseAudioContext, to: AudioNode): Sfx {
  const s = new Sfx();
  Object.assign(s, { ctx: Object.create(ctx, { state: { value: 'running' }, currentTime: { get: () => ctx.currentTime } }) });
  for (const k of ['createOscillator', 'createGain', 'createBuffer', 'createBufferSource', 'createBiquadFilter'] as const) (s as any).ctx[k] = (ctx as any)[k].bind(ctx);
  Object.defineProperty((s as any).ctx, 'sampleRate', { value: ctx.sampleRate });
  (s as any).master = to;
  return s;
}

/** A cue eight times over: its loudest tenth of a second, its peak, its length, and how much one play differs from the next. */
async function soloCue(name: string) {
  const [kind, arg] = name.split('.');
  const sr = 44100;
  const GAPS = 7;
  const ctx = new OfflineAudioContext(1, 8 * GAPS * sr, sr);
  const master = ctx.createGain();
  master.gain.value = 0.6;
  master.connect(ctx.destination);
  const s = cues(ctx, master);
  (s as any).throttle.gaps = {};
  for (let k = 0; k < 8; k++) void ctx.suspend(k * GAPS + 0.5).then(() => (kind === 'fire' ? s.kilnFire(arg === 'low' ? 90 : arg === 'high' ? 255 : 160, arg as never) : s.play(kind as SfxKind, arg), ctx.resume()));
  const x = (await ctx.startRendering()).getChannelData(0);
  let peak = 0;
  let most = -99;
  let secs = 0;
  const levels: number[] = [];
  const mids: number[] = [];
  for (let k = 0; k < 8; k++) {
    const from = Math.floor(k * GAPS * sr);
    let top = 0;
    for (let i = from; i < from + GAPS * sr; i++) top = Math.max(top, Math.abs(x[i]));
    peak = Math.max(peak, top);
    let end = from;
    for (let i = from; i < from + GAPS * sr; i++) if (Math.abs(x[i]) > top / 100) end = i;
    let first = from;
    while (first < end && Math.abs(x[first]) <= top / 100) first++;
    secs = Math.max(secs, (end - first) / sr);
    let best = -99;
    let mid = 0;
    for (let i = Math.max(0, first - 3072); i < end; i += 512) {
      const b = weighed(x, i, 4096, sr);
      if (b.level > best) (best = b.level), (mid = b.mid);
    }
    most = Math.max(most, best);
    levels.push(best);
    mids.push(mid);
  }
  const spread = (v: number[]) => {
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
  };
  const mid = mids.reduce((a, b) => a + b, 0) / 8;
  return { kind: 'sfx:' + name, dBA: Math.round(most * 10) / 10, peak: db(peak), secs: Math.round(secs * 100) / 100, spread: Math.round(spread(levels) * 10) / 10, hue: Math.round((1000 * spread(mids)) / mid) / 10, mid: Math.round(mid) };
}

/** Third-octave bands from 100 Hz to 10 kHz. */
const THIRDS = Array.from({ length: 21 }, (_, i) => 100 * 2 ** (i / 3));
/** `n` samples from `from` to the ear: their level (dBA), their centre (Hz), and the power in each third of an octave. */
function weighed(x: Float32Array, from: number, n: number, sr: number) {
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let k = 0; k < n; k++) re[k] = (x[from + k] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / n));
  fft(re, im);
  const bands = new Float64Array(THIRDS.length);
  let sum = 1e-14;
  let mid = 0;
  for (let k = 1; k < n / 2; k++) {
    const f = (k * sr) / n;
    const p = ((re[k] ** 2 + im[k] ** 2) * weight(f) * 2) / (n * n * 0.375);
    sum += p;
    mid += p * f;
    const b = Math.round(3 * Math.log2(f / 100));
    if (b >= 0 && b < bands.length) bands[b] += p;
  }
  return { level: 10 * Math.log10(sum), mid: mid / sum, bands };
}

/**
 * Is the player's own cue heard over everything else? The same scene twice with the same chances, once with the cues alone,
 * once with all the rest: how far each cue stands over the rest in the tenth of a second from its start (dBA), and in the
 * third of an octave where it is strongest.
 */
async function mask(s: Scene, fresh: () => void) {
  fresh();
  const own = await render({ ...s, bus: 'cues' });
  fresh();
  const rest = await render({ ...s, bus: 'rest' });
  const mono = (b: AudioBuffer) => {
    const [l, r] = [b.getChannelData(0), b.getChannelData(1)];
    return l.map((v, i) => (v + r[i]) / 2);
  };
  const [a, b] = [mono(own.buf), mono(rest.buf)];
  const by: Record<string, { over: number[]; band: number[] }> = {};
  for (const [t, kind] of own.cues) {
    const from = Math.max(0, Math.floor((t - 0.025) * 44100));
    const c = weighed(a, from, 4096, 44100);
    const r = weighed(b, from, 4096, 44100);
    let top = 0;
    c.bands.forEach((p, i) => p > c.bands[top] && (top = i));
    const e = (by[kind] ??= { over: [], band: [] });
    e.over.push(c.level - r.level);
    e.band.push(10 * Math.log10((c.bands[top] + 1e-14) / (r.bands[top] + 1e-14)));
  }
  const say = (v: number[]) => {
    const o = [...v].sort((p, q) => p - q);
    return { least: Math.round(o[0] * 10) / 10, half: Math.round(o[o.length >> 1] * 10) / 10 };
  };
  return Object.entries(by).map(([kind, e]) => ({ kind, n: e.over.length, over: say(e.over), band: say(e.band) }));
}

const EDGES = [0, 200, 800, 3000, 6000, 22050];
const db = (x: number) => Math.round(200 * Math.log10(Math.max(1e-6, x))) / 10;

/** Levels (dBFS), the share of each band after the ear's own weighting (A), sudden jumps. */
function measure(buf: AudioBuffer) {
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);
  const sr = buf.sampleRate;
  let peak = 0;
  let peakAt = 0;
  let eL = 0;
  let eR = 0;
  // a click: a sample that leaves the line of the two before it far more than its neighbourhood does
  let jump = 0;
  let jumpAt = 0;
  let rough = 1e-5;
  for (let i = 3; i < L.length; i++) {
    const top = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (top > peak) (peak = top), (peakAt = i / sr);
    eL += L[i] * L[i];
    eR += R[i] * R[i];
    const e = Math.abs(L[i] - 3 * L[i - 1] + 3 * L[i - 2] - L[i - 3]) + Math.abs(R[i] - 3 * R[i - 1] + 3 * R[i - 2] - R[i - 3]);
    if (e > 1e-3 && e / rough > jump) (jump = e / rough), (jumpAt = i / sr);
    rough += (Math.max(e, 1e-5) - rough) * 0.002;
  }
  let loud = 0;
  const N = 16384;
  const bands = new Array(EDGES.length - 1).fill(0);
  let weighed = 0;
  let blocks = 0;
  for (let i = 0; i + N <= L.length; i += N) {
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let k = 0; k < N; k++) re[k] = ((L[i + k] + R[i + k]) / 2) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N));
    fft(re, im);
    let sum = 0;
    for (let k = 1; k < N / 2; k++) {
      const f = (k * sr) / N;
      const p = ((re[k] ** 2 + im[k] ** 2) * weight(f) * 2) / (N * N * 0.375);
      sum += p;
      for (let b = 0; b < bands.length; b++) if (f >= EDGES[b] && f < EDGES[b + 1]) bands[b] += p;
    }
    weighed += sum;
    loud = Math.max(loud, sum);
    blocks++;
  }
  const n = L.length;
  return {
    peak: db(peak), rms: db(Math.sqrt((eL + eR) / 2 / n)), dBA: db(Math.sqrt(weighed / blocks)), most: db(Math.sqrt(loud)), side: Math.round((db(Math.sqrt(eR / n)) - db(Math.sqrt(eL / n))) * 10) / 10,
    bands: bands.map((b) => Math.round((100 * b) / (weighed || 1))), jump: Math.round(jump), jumpAt: Math.round(jumpAt * 1000) / 1000, peakAt: Math.round(peakAt * 1000) / 1000, bad: L.some((x) => !Number.isFinite(x)),
  };
}

function wav(buf: AudioBuffer): string {
  const n = buf.length;
  const v = new DataView(new ArrayBuffer(44 + n * 4));
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'), v.setUint32(4, 36 + n * 4, true), text(8, 'WAVEfmt '), v.setUint32(16, 16, true), v.setUint16(20, 1, true), v.setUint16(22, 2, true);
  v.setUint32(24, buf.sampleRate, true), v.setUint32(28, buf.sampleRate * 4, true), v.setUint16(32, 4, true), v.setUint16(34, 16, true), text(36, 'data'), v.setUint32(40, n * 4, true);
  for (let c = 0; c < 2; c++) buf.getChannelData(c).forEach((x, i) => v.setInt16(44 + i * 4 + c * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  let s = '';
  const b = new Uint8Array(v.buffer);
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}

(window as any).soundsolo = solo;
const ARMS: Weapon[] = ['sword', 'axe', 'bow', 'staff', 'fist'];
/** Every cue of the player's own, with the arguments that change it. */
const CUES = ['hit', ...ARMS.map((k) => `hit.${k}`), 'crit', ...ARMS.map((k) => `crit.${k}`), 'hurt', 'kill', 'death', 'levelup', 'levelup.level', 'levelup.great', 'loot.0', 'loot.1', 'loot.3', 'loot.5', 'gather.mining', 'gather.herbalism', 'gather.fishing', 'gather.woodcraft', 'craft', 'coin', 'rift', 'click', 'drink',
  'questFind', 'questStep', 'questReady', 'questClaim', 'questHint', 'questSolve', 'questSolveFar', 'questBell', 'bounty', 'bountyFar', 'pickup', 'rare', 'page', 'ring', 'ring.full', 'wash', 'pull',
  'kilnlog', 'kilnring', 'kilnset', 'kilnset.bank', 'kilnclear', 'kilnfall', 'kilndone', 'kilndone.true', 'fire.low', 'fire.steady', 'fire.sinking', 'fire.climbing', 'fire.high'];
const ROAD = ['wheels', 'hoof', 'harness', 'snort', 'bell', 'crackle', 'flutter', 'settle', 'laying', 'fitting'];
const FIELD = ['hit-sword', 'hit-axe', 'hit-bow', 'hit-staff', 'hit-fist', 'hit-sword-hard', 'chop', 'mining', 'stonewright', 'herbalism', 'rope', 'sack', 'own-logging', 'own-mining', 'own-herbalism', 'own-fishing', ...Object.keys(BENCH).map((k) => `own-${k}`)];
(window as any).soundkinds = [...CUES.map((k) => `sfx:${k}`), ...FIELD.map((k) => `field:${k}`), ...ROAD.map((k) => `road:${k}`), ...Object.keys(CRY_SECS).flatMap((k) => [`cry:${k}`, `fall:${k}`]), ...WILD_ALONE.map((k) => `wild:${k}`), ...MOVES.map((_, i) => `warn:${i}`)];
(window as any).soundmoves = MOVES.map((m) => m.voice);
/** The same chances every run, so two runs can be compared. */
function dice() {
  let seed = 7;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}
(window as any).soundmask = (s: Scene) => mask(s, dice);
(window as any).soundcheck = async (s: Scene, file: boolean) => {
  dice();
  const { buf, ...rest } = await render(s);
  return { ...measure(buf), ...rest, wav: file ? wav(buf) : null };
};
