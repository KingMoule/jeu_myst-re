// The page side of scripts/soundcheck.mjs: the real sound code (scans, layers, strokes, the bed, the realm around), in the
// starting town and at spots of the realm's own ground,
// rendered faster than it plays by an OfflineAudioContext, so it can be measured, and heard as a file, with no speaker.
import { Ambience, ambienceFor } from '../../src/audio/ambience';
import { newHearing, scanRealm } from '../../src/audio/hearing';
import { RealmSound } from '../../src/audio/realm';
import { groundStep, newTownEar, scanTown, thingsOf, townBed } from '../../src/audio/townear';
import { TownSound } from '../../src/audio/townsound';
import { MOVES, Warnings } from '../../src/audio/warnings';
import { newWildEar, scanWild, wildBed } from '../../src/audio/wildear';
import { WildSound } from '../../src/audio/wildsound';
import { BRINDLEHOLLOW as plan } from '../../src/data/towns/brindlehollow';
import type { Game } from '../../src/game/game';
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
    stray() {},
    actor: { ref: 'player', mine: {} },
    now: ((s.season ?? 0) + 0.4) * SEASON_LEN,
    p: { x: ox + s.at[0] + 0.5, y: oy + s.at[1] + 0.5 },
    s: { agents, rift: {}, market: { taxCollected: 0, history: {} }, seed: 1 },
    sim: { rt, byId: () => undefined },
    world: s.lands ? lands() : {
      towns: [{ plan, x: HUB.x, y: HUB.y }], croft: null, outpost: null, outposts: [], decor: [], ruins: [], rings: [], mapW: 0, mapH: 0,
      stations: [{ id: 'hearth', bx: HUB.x - 11, by: HUB.y + 10, w: 8, h: 5 }],
      zoneAt: () => 1, tile: () => 1, inTown: () => true, inOutpost: () => false, outpostAt: () => null,
    },
    wallClock: () => 0,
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

async function render(s: Scene) {
  const secs = s.secs ?? 30;
  const sr = 44100;
  const ctx = new OfflineAudioContext(2, secs * sr, sr);
  const master = ctx.createGain();
  master.gain.value = 0.6;
  master.connect(ctx.destination);
  const out = { ctx: ctx as unknown as AudioContext, master };
  const g = fakeGame(s);
  const marks = s.marks;
  if (marks !== undefined) setTownWire(g, { beasts: [], pot: [0, []], marks: [['gate', 0, marks, []], ['lamps', 0, marks, []]], heads: 0, news: [], fair: {} });
  const folk = new Residents();
  folk.on = true;
  const h = newHearing();
  const ear = newTownEar();
  const town = new TownSound();
  const realm = new RealmSound();
  const bed = new Ambience();
  const wild = new WildSound();
  const wildEar = newWildEar();
  const warn = new Warnings();
  spans.length = 0;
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
    if (s.danger) threaten(g, s.danger, t);
    const phase = (s.phase + (t * 1000) / DAY_CYCLE_MS) % 1;
    const night = daylight(phase).night;
    folk.clock = (1000 + phase) * DAY_CYCLE_MS;
    if (s.to) {
      const u = t / secs;
      const [x, y] = [ox + s.at[0] + 0.5 + (s.to[0] - s.at[0]) * u, oy + s.at[1] + 0.5 + (s.to[1] - s.at[1]) * u];
      walked += Math.hypot(x - g.p.x, y - g.p.y);
      g.p.x = x;
      g.p.y = y;
      if (walked >= 1.3) (walked = 0), !s.alone && bed.step(groundStep(g, x, y), out);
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
      costScan += performance.now() - a;
      scans++;
      spec = wildBed(townBed(ambienceFor(h.zone, night, false, s.season ?? 0), ear), wildEar);
    }
    const o = s.cut && t >= s.cut[0] && t < s.cut[1] ? null : out;
    const a = performance.now();
    warn.update(FRAME, g, o);
    town.update(FRAME, ear, h.wind, o);
    wild.update(FRAME, wildEar, h.wind, o, warn.telling);
    costFrame += performance.now() - a;
    frames++;
    if (!s.alone) bed.update(FRAME, spec, o, h.wind), realm.update(FRAME, h, o);
    voices = Math.max(voices, town.busy(t) + wild.busy(t) + warn.busy(t));
  };
  step(0);
  for (let k = 1; k * FRAME < secs - 0.02; k++) void ctx.suspend(k * FRAME).then(() => (step(ctx.currentTime), ctx.resume()));
  const t0 = performance.now();
  const buf = await ctx.startRendering();
  const took = performance.now() - t0;
  return { buf, took, voices, scanMs: costScan / scans, frameMs: costFrame / frames, played: { ...town.played, ...wild.played, ...warn.played }, sources: together(secs) };
}

/** A creature 5 tiles east begins its next move every three seconds. */
function threaten(g: Game, whom: 'mine' | 'others', t: number) {
  const k = Math.floor(t / 3) % MOVES.length;
  const off = Math.floor(t / 3) * 3 + 2.2;
  const F = ['charge', 'volley', 'surge', 'sweep', 'thornOff', 'thornBurst', 'shellSnap', 'lungeOff', 'rallyOff', 'leapOff', 'hurl', 'swoopOff', 'webOff', 'rootOff', 'dragOff', 'smokeOff'][k];
  const m = (g.monsters[0] as any)?.k === k ? g.monsters[0] : ({ k, x: 0, y: 0, dead: false, target: whom === 'mine' ? 'player' : 'other', size: 1, hp: 1, maxHp: 2, def: { aggro: 5, shape: 'beast' } } as any);
  m.x = g.p.x + 5;
  m.y = g.p.y;
  const from: number = ((g as any).from ??= g.now);
  g.now = from + t;
  const at = from + off;
  if (t % 3 >= 1) Object.assign(m, F === 'thornBurst' ? { thornBurst: true, thornUntil: at } : F === 'shellSnap' ? { shellSnap: true, shellUntil: at } : { [F]: F.endsWith('Off') ? at : { off: at } });
  g.monsters = [m];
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
    if (of === 'warn') return void warn.tell({ ctx, master }, { size: 1 }, 3, 0, true, MOVES[+name].voice, MOVES[+name].hz, 1.2, 1);
    town.update(0.0001, ear, 0.55, { ctx, master });
    if (kind === 'hammer') town.anvil(ctx, s, 1, 1180);
    else if (['pop', 'cup', 'drop', 'cricket', 'creak', 'bell'].includes(kind)) town[kind](ctx, s);
    else if (kind === 'lamp') town.lamp(ctx, s, 0);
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
(window as any).soundkinds = [...WILD_ALONE.map((k) => `wild:${k}`), ...MOVES.map((_, i) => `warn:${i}`)];
(window as any).soundmoves = MOVES.map((m) => m.voice);
(window as any).soundcheck = async (s: Scene, file: boolean) => {
  // (the same chances every run, so two runs can be compared)
  let seed = 7;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const { buf, ...rest } = await render(s);
  return { ...measure(buf), ...rest, wav: file ? wav(buf) : null };
};
