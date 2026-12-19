/**
 * Sound 4: the realm around you (procedural WebAudio, no files), driven by what hearing.ts reads from the game:
 *  - an open rift hums and a world boss rumbles, heard from far off: louder, brighter and more to one side as you near
 *    them; the boss's slams boom where they land (a touch late from afar);
 *  - a crowd murmurs (more voices, a fuller murmur), the adventurers walking near you have soft footsteps of their
 *    own, and when one of them speaks you hear a few muffled syllables from where they stand;
 *  - at night, inside the walls, a lute plays short folk phrases by the hearth.
 * Sound 5 (rules in scene.ts): the Greyrun's drizzle on the roofs (softer out in the wilds) and drops from the eaves,
 * the wind rising in the gusts the trees bend in, the Trading Post's bustle with its calls, knocks and the clink of
 * real fills, a camp's fight heard from afar, a hearth's fire crackling, and tonight's guest at the croft humming or
 * playing the lute.
 * Every layer is quiet, placed left or right by where its source is, and plays through the effects' master gain (the
 * Sound toggle and volume apply). The land's sounds follow the "Ambient sounds of the land" setting, the lute and the
 * songs the "Music" one. Persistent nodes are built the first time a layer is heard, and a layer left silent for
 * IDLE_STOP seconds is taken down (its oscillators and loops stopped) until it is heard again; one-shot voices are
 * capped per kind and reuse a few panned channels.
 */

import type { Telegraph } from '../game/worldboss';
import type { StepKind } from './ambience';
import type { Hearing } from './hearing';
import { LUTE_DRONES, LUTE_EIGHTH, LUTE_PHRASES, luteHz, pickPhrase, renderPluck } from './lute';
import {
  BATTLE,
  CROFT,
  IDLE_STOP,
  MARKET,
  RAIN,
  battleRate,
  bustleGain,
  callRate,
  clinks,
  crackleRate,
  croftGain,
  eaveRate,
  guestPlaysLute,
  humTonic,
  rainGain,
  renderRain,
  whistleGain,
  windGain,
  windHz,
} from './scene';

type Out = { ctx: AudioContext; master: GainNode };

export interface RumbleSpec {
  /** Full loudness within `near` tiles, silent past `far`. */
  near: number;
  far: number;
  /** Gain at full loudness. */
  level: number;
}
export const RIFT_RUMBLE: RumbleSpec = { near: 6, far: 75, level: 0.06 };
export const BOSS_RUMBLE: RumbleSpec = { near: 8, far: 95, level: 0.1 };
export const BOOM = { near: 5, far: 110, level: 0.16 };
/** The crowd's murmur at its fullest (about 15 adventurers close by). */
export const CROWD_LEVEL = 0.06;
export const CROWD_FULL = 15;
/** An adventurer's step against the player's own (ambience.ts step volumes). */
export const STEP_SCALE = 0.4;
export const MURMUR_LEVEL = 0.02;
export const LUTE = { near: 4, far: 22, level: 0.14, night: 0.6 };
/** Most one-shot voices at once, per kind (`ticks`: coins, crackles, drips, knocks; `battle`: a far fight's din). */
export const VOICE_CAPS = { steps: 4, murmurs: 3, booms: 2, notes: 8, battle: 3, ticks: 4 };
/** A guest's hummed tune: one eighth note (a touch slower than the lute's). */
const HUM_EIGHTH = 0.42;
/** The persistent layers, in the order they are looked after. */
const LAYERS = ['rift', 'boss', 'crowd', 'lute', 'rain', 'wind', 'bustle', 'hum'] as const;
type LayerKey = (typeof LAYERS)[number];
/** Offsets (tiles) that pan fully to one side (±0.8): about half the screen. */
export const PAN_SPAN = 12;
/** The lute's plucks are rendered at this rate (its tone stays under 4 kHz): half the memory of 44.1 kHz. */
const LUTE_SR = 22050;

// ------------------------------------------------------------------ pure rules

/** 1 within `near`, 0 past `far`, an eased (squared) fall between: loudness against distance. */
export function falloff(d: number, near: number, far: number): number {
  if (!(d < far)) return 0;
  if (d <= near) return 1;
  const u = (far - d) / (far - near);
  return u * u;
}

/** 1 within `near`, 0 past `far`, linear between (how bright a far sound still is). */
export function closeness(d: number, near: number, far: number): number {
  if (!(d < far)) return 0;
  return d <= near ? 1 : (far - d) / (far - near);
}

/** Pan for a source `dx` tiles east at distance `d`: by its place on screen when close, by its direction when far. */
export function panToward(dx: number, d: number): number {
  if (!Number.isFinite(dx) || !Number.isFinite(d)) return 0;
  return Math.max(-0.8, Math.min(0.8, (0.8 * dx) / Math.max(d, PAN_SPAN)));
}

/** The air takes the highs off far sounds: low-pass cutoff (Hz) for a closeness 0..1. */
export function airCutoff(c: number): number {
  return 180 * Math.pow(1400 / 180, Math.max(0, Math.min(1, c)));
}

/** A rift's or a world boss's rumble at distance `d` (Infinity: none). */
export function rumbleGain(spec: RumbleSpec, d: number): number {
  return spec.level * falloff(d, spec.near, spec.far);
}

/** The crowd's murmur, 0..1, for an effective crowd of `n` (one adventurer alone is no crowd). */
export function crowdGain(n: number): number {
  if (!(n > 1)) return 0;
  return Math.min(1, Math.sqrt((n - 1) / (CROWD_FULL - 1)));
}

/** Murmured phrases a second from the crowd (besides the lines adventurers actually say). */
export function murmurRate(n: number): number {
  return n > 1 ? 0.08 * Math.min(n, 12) : 0;
}

/** Footsteps a second from `walkers` adventurers walking near. */
export function stepRate(walkers: number): number {
  return 1.4 * Math.max(0, Math.min(walkers, 5));
}

/** The lute's loudness 0..1: only at night, inside a settlement's walls, near the hearth. */
export function luteGain(night: number, settled: boolean, hearthD: number): number {
  if (!settled || night < LUTE.night) return 0;
  return falloff(hearthD, LUTE.near, LUTE.far);
}

/** A voice's pitch (Hz) from its speaker's name: the same adventurer always sounds alike. */
export function voicePitch(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return 95 + ((h >>> 0) % 125);
}

/** At most `max` voices at once: each slot is busy until its voice ends. No allocation once built. */
export class VoiceCap {
  private ends: Float64Array;
  constructor(readonly max: number) {
    this.ends = new Float64Array(max).fill(-Infinity);
  }
  /** A free slot for a voice from `at` lasting `dur` seconds (marked busy), or -1 when all are taken. */
  take(at: number, dur: number): number {
    for (let i = 0; i < this.max; i++)
      if (this.ends[i] <= at) {
        this.ends[i] = at + dur;
        return i;
      }
    return -1;
  }
  /** Voices still sounding at `t`. */
  busy(t: number): number {
    let n = 0;
    for (let i = 0; i < this.max; i++) if (this.ends[i] > t) n++;
    return n;
  }
}

// ------------------------------------------------------------------ the sound

/** An AudioParam with the last target sent to it (the timeline only grows when the target moves). */
interface Aim {
  p: AudioParam;
  v: number;
}
interface Channel {
  node: AudioNode;
  pan: AudioParam | null;
}
interface Layer {
  gain: Aim;
  pan: Aim | null;
  air: Aim | null;
  /** Its oscillators and loops (stopped when it is taken down) and the nodes to cut loose then. */
  srcs: AudioScheduledSourceNode[];
  cut: AudioNode[];
  /** The context's time its gain went to 0 (-1 while it sounds). */
  quiet: number;
}
interface Graph {
  ctx: AudioContext;
  out: GainNode;
  outAim: Aim;
  white: AudioBuffer;
  brown: AudioBuffer;
  rainBuf: AudioBuffer | null;
  steps: Channel[];
  murmurs: Channel[];
  booms: Channel[];
  battle: Channel[];
  ticks: Channel[];
  rift: Layer | null;
  boss: Layer | null;
  crowd: (Layer & { depth: Aim }) | null;
  lute: (Layer & { input: GainNode }) | null;
  rain: (Layer & { tone: Aim; ring: Aim }) | null;
  wind: (Layer & { whoosh: Aim; whistle: Aim; whistleHz: Aim }) | null;
  bustle: Layer | null;
  hum: (Layer & { input: GainNode }) | null;
}

const FORMANTS = [480, 560, 650, 760, 880, 1000];

export class RealmSound {
  /** The land's sounds ("Ambient sounds of the land"). */
  enabled = true;
  /** The lute and the songs ("Music"). */
  music = true;
  private hidden = false;
  private gr: Graph | null = null;
  private caps = {
    steps: new VoiceCap(VOICE_CAPS.steps),
    murmurs: new VoiceCap(VOICE_CAPS.murmurs),
    booms: new VoiceCap(VOICE_CAPS.booms),
    notes: new VoiceCap(VOICE_CAPS.notes),
    battle: new VoiceCap(VOICE_CAPS.battle),
    ticks: new VoiceCap(VOICE_CAPS.ticks),
  };
  /** Sources made while a layer is being built (handed to its tail). */
  private made: AudioScheduledSourceNode[] = [];
  // a guest's hummed tune: the next phrase may start at `humFrom`
  private humFrom = 0;
  private lastHum = -1;
  /** Layers taken down after a silence (tests, debugging). */
  stopped = 0;
  private lastSlam = -Infinity;
  private plucks = new Map<number, AudioBuffer>();
  // the lute's hand: the phrase being played (-1: resting), its next note and when
  private phrase = -1;
  private lastPhrase = -1;
  private noteI = 0;
  private beat = 0;
  private nextAt = 0;
  private restUntil = 0;
  /** The context's clock at the last update. */
  private now = 0;
  /** Voices scheduled so far, by kind (tests and the debug handle read it). */
  readonly played = { notes: 0, murmurs: 0, steps: 0, booms: 0, hums: 0, battle: 0, clinks: 0, calls: 0, ticks: 0 };

  /** Each layer's current target gain (tests, debugging: `__realm.realm.levels()`). */
  levels(): Record<'out' | LayerKey, number> {
    const gr = this.gr;
    const lv = { out: gr?.outAim.v ?? 0 } as Record<'out' | LayerKey, number>;
    for (const k of LAYERS) lv[k] = gr?.[k]?.gain.v ?? 0;
    return lv;
  }

  /** The layers built right now (a silent one is taken down after IDLE_STOP seconds). */
  built(): LayerKey[] {
    const gr = this.gr;
    return gr ? LAYERS.filter((k) => !!gr[k]) : [];
  }

  /** Lute notes still ringing (or about to start) at the last update. */
  busyNotes(): number {
    return this.caps.notes.busy(this.now);
  }

  /** Fade out while the tab is hidden. */
  setHidden(h: boolean, out: Out | null) {
    this.hidden = h;
    if (h && this.gr && out) this.aim(this.gr.outAim, 0, out.ctx.currentTime, 0.2);
  }

  /** May the land's sounds play right now? */
  private on(out: Out | null): out is Out {
    return !!out && this.enabled && !this.hidden;
  }

  /** May the lute and the songs play right now? */
  private tuneOn(out: Out | null): out is Out {
    return !!out && this.music && !this.hidden;
  }

  /**
   * Each frame: `h` from scanRealm, `out` the effects' output (null while sound is off or not yet unlocked). With
   * nothing to play, every layer fades to 0 and is taken down IDLE_STOP seconds later (sound off included).
   */
  update(dt: number, h: Hearing, out: Out | null) {
    const ctx = out?.ctx ?? this.gr?.ctx;
    if (!ctx) return;
    const land = this.on(out);
    const tune = this.tuneOn(out);
    if (!this.gr) {
      // (music alone builds nothing until a tune is within earshot)
      if (!out || !(land || (tune && (luteGain(h.night, h.settled, h.hearthD) > 0 || (!!h.guest && croftGain(h.night, h.guestD) > 0))))) return;
      this.gr = this.build(out);
    }
    const gr = this.gr;
    const t = (this.now = ctx.currentTime);
    this.aim(gr.outAim, land || tune ? 1 : 0, t, 0.4);
    // far rumbles
    const rg = land ? rumbleGain(RIFT_RUMBLE, h.riftD) : 0;
    if (rg > 0 && !gr.rift) gr.rift = this.makeRift(ctx, gr);
    if (gr.rift) this.place(gr.rift, rg, h.riftDx, h.riftD, closeness(h.riftD, RIFT_RUMBLE.near, RIFT_RUMBLE.far), t, 1.2);
    const bg = land ? rumbleGain(BOSS_RUMBLE, h.bossD) : 0;
    if (bg > 0 && !gr.boss) gr.boss = this.makeBoss(ctx, gr);
    if (gr.boss) this.place(gr.boss, bg, h.bossDx, h.bossD, closeness(h.bossD, BOSS_RUMBLE.near, BOSS_RUMBLE.far), t, 1.2);
    // the crowd
    const cg = land ? CROWD_LEVEL * crowdGain(h.crowd) : 0;
    if (cg > 0 && !gr.crowd) gr.crowd = this.makeCrowd(ctx, gr);
    if (gr.crowd) {
      this.place(gr.crowd, cg, h.crowdDx, PAN_SPAN, -1, t, 0.8);
      // a few voices bob in and out; a big crowd smooths into one murmur
      if (cg > 0) this.aim(gr.crowd.depth, 0.3 / Math.sqrt(Math.max(1, h.crowd)), t, 0.8);
    }
    // the weather: the drizzle (on the roofs inside the walls) and the wind in the gusts
    const ra = land ? RAIN.level * rainGain(h.rain, h.delve, h.settled) : 0;
    if (ra > 0 && !gr.rain) gr.rain = this.makeRain(ctx, gr);
    if (gr.rain) {
      this.place(gr.rain, ra, 0, PAN_SPAN, -1, t, 2);
      if (ra > 0) {
        this.aim(gr.rain.tone, h.settled ? RAIN.roofHz : RAIN.wildsHz, t, 1.5);
        this.aim(gr.rain.ring, h.settled ? 5 : 0, t, 1.5);
      }
    }
    const wg = land ? windGain(h.zone, h.wind, h.delve) : 0;
    if (wg > 0 && !gr.wind) gr.wind = this.makeWind(ctx, gr);
    if (gr.wind) {
      // from the west, the way the grass leans
      this.place(gr.wind, wg, -0.25 * PAN_SPAN, PAN_SPAN, -1, t, 0.6);
      if (wg > 0) {
        const hz = windHz(h.wind);
        this.aim(gr.wind.whoosh, hz, t, 0.6);
        this.aim(gr.wind.whistleHz, hz * 1.7, t, 0.8);
        this.aim(gr.wind.whistle, whistleGain(h.zone, h.wind), t, 0.6);
      }
    }
    // the Trading Post's bustle
    const pg = land ? bustleGain(h.busy, h.postD) : 0;
    if (pg > 0 && !gr.bustle) gr.bustle = this.makeBustle(ctx, gr);
    if (gr.bustle) this.place(gr.bustle, MARKET.level * pg, h.postDx, h.postD, -1, t, 1.2);
    if (land) this.oneShots(out, h, dt, pg);
    else h.tax = 0;
    // music: the lute (the town's hearth at night, or tonight's guest at the croft) and a guest's hummed tune
    const guest = h.guest;
    const croft = tune && guest ? croftGain(h.night, h.guestD) : 0;
    const lutist = !!guest && guestPlaysLute(guest.name);
    const town = tune ? luteGain(h.night, h.settled, h.hearthD) : 0;
    const lg = Math.max(town, lutist ? croft : 0);
    if (lg > 0 && !gr.lute) gr.lute = this.makeLute(ctx, gr);
    if (gr.lute) {
      const fromTown = town >= (lutist ? croft : 0);
      this.place(gr.lute, LUTE.level * lg, fromTown ? h.hearthDx : h.guestDx, fromTown ? h.hearthD : h.guestD, -1, t, 1.5);
    }
    if (lg > 0) this.playLute(ctx, t);
    else this.phrase = -1;
    const hg = lutist ? 0 : croft;
    if (hg > 0 && !gr.hum) gr.hum = this.makeHum(ctx, gr);
    if (gr.hum) this.place(gr.hum, CROFT.hum * hg, h.guestDx, h.guestD, -1, t, 1.5);
    if (hg > 0 && guest) this.playHum(ctx, t, humTonic(voicePitch(guest.name)));
    this.retire(t);
  }

  /** The land's small sounds this frame: footsteps and murmurs nearby, the market's, a far fight's, a hearth's fire. */
  private oneShots(out: Out, h: Hearing, dt: number, market: number) {
    const step = Math.min(dt, 0.1);
    if (h.nearN > 1 && Math.random() < murmurRate(h.crowd) * step) {
      const a = h.near[Math.floor(Math.random() * h.nearN)];
      if (a) this.murmur(out, a.name, false, a.x - h.x, Math.hypot(a.x - h.x, a.y - h.y));
    }
    if (h.stepN > 0 && Math.random() < stepRate(h.stepN) * step) {
      const i = Math.floor(Math.random() * h.stepN);
      const a = h.steppers[i];
      if (a) this.step(out, h.stepKinds[i], a.x - h.x, Math.hypot(a.x - h.x, a.y - h.y));
    }
    // the market: coins for its real fills (once per scan), calls from the stalls, crates set down
    if (market > 0) {
      const n = clinks(h.tax);
      for (let i = 0; i < n; i++) this.clink(out, h.postDx, h.postD, i * (0.09 + Math.random() * 0.16));
      if (Math.random() < callRate(h.busy) * market * step) {
        const a = h.nearN > 0 ? h.near[Math.floor(Math.random() * h.nearN)] : null;
        if (a) this.murmur(out, a.name, false, a.x - h.x, Math.hypot(a.x - h.x, a.y - h.y), true);
      }
      if (Math.random() < 0.5 * callRate(h.busy) * market * step) this.knock(out, h.postDx, h.postD);
    }
    h.tax = 0;
    if (h.battleN > 0 && h.battleD < BATTLE.far && Math.random() < battleRate(h.battleN) * step) this.clash(out, h.battleDx, h.battleD);
    if (Math.random() < crackleRate(h.fireD) * step) this.crackle(out, h.fireDx, h.fireD);
    if (Math.random() < eaveRate(h.rain, h.delve, h.settled) * step) this.drip(out);
  }

  /** Take down the layers silent for IDLE_STOP seconds: their oscillators and loops stop, their nodes are let go. */
  private retire(t: number) {
    const gr = this.gr!;
    for (const k of LAYERS) {
      const l = gr[k];
      if (!l || l.gain.v !== 0 || l.quiet < 0 || t - l.quiet < IDLE_STOP) continue;
      for (const s of l.srcs)
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
      for (const n of l.cut) n.disconnect();
      gr[k] = null;
      this.stopped++;
      if (k === 'lute') this.phrase = -1;
    }
  }

  /** An adventurer near the player said something (a real chat line): a few muffled syllables from where they stand. */
  chat(from: string, text: string, h: Hearing, out: Out | null) {
    if (!this.on(out) || !this.gr || h.delve) return;
    for (let i = 0; i < h.nearN; i++) {
      const a = h.near[i];
      if (a && a.name === from) {
        this.murmur(out, a.name, text.trimEnd().endsWith('?'), a.x - h.x, Math.hypot(a.x - h.x, a.y - h.y));
        return;
      }
    }
  }

  /** Each frame: the world boss's slams and novas that just landed boom where they hit. */
  hearSlams(tele: readonly Telegraph[], h: Hearing, out: Out | null) {
    for (const s of tele) {
      if (!s.hit || s.at <= this.lastSlam) continue;
      this.lastSlam = s.at;
      if (!this.on(out) || !this.gr || h.delve) continue;
      const dx = s.x - h.x;
      this.boom(out, dx, Math.hypot(dx, s.y - h.y));
    }
  }

  // ------------------------------------------------------------ graph

  private aim(a: Aim, v: number, t: number, tau: number) {
    if (Math.abs(a.v - v) < 1e-4) return;
    a.v = v;
    a.p.setTargetAtTime(v, t, tau);
  }

  /** Loudness, pan and air of a persistent layer (`c` < 0: no air filter to move). */
  private place(l: Layer, gain: number, dx: number, d: number, c: number, t: number, tau: number) {
    if (!(gain >= 1e-4)) gain = 0;
    this.aim(l.gain, gain, t, tau);
    if (gain <= 0) {
      if (l.quiet < 0) l.quiet = t;
      return;
    }
    l.quiet = -1;
    if (l.pan) this.aim(l.pan, panToward(dx, d), t, 0.5);
    if (l.air && c >= 0) this.aim(l.air, airCutoff(c), t, 1);
  }

  private build(out: Out): Graph {
    const ctx = out.ctx;
    const o = ctx.createGain();
    o.gain.value = 0;
    o.connect(out.master);
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 2);
    const white = ctx.createBuffer(1, len, sr);
    const w = white.getChannelData(0);
    for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;
    const brown = ctx.createBuffer(1, len, sr);
    const b = brown.getChannelData(0);
    let v = 0;
    for (let i = 0; i < len; i++) b[i] = v = (v + (Math.random() * 2 - 1) * 0.08) * 0.985;
    // the loops' ends faded into their starts (no click)
    const fade = Math.floor(sr * 0.1);
    for (const d of [w, b]) for (let i = 0; i < fade; i++) d[len - fade + i] = d[len - fade + i] * (1 - i / fade) + d[i] * (i / fade);
    const chans = (n: number) => Array.from({ length: n }, () => this.channel(ctx, o));
    return {
      ctx,
      out: o,
      outAim: { p: o.gain, v: 0 },
      white,
      brown,
      rainBuf: null,
      steps: chans(VOICE_CAPS.steps),
      murmurs: chans(VOICE_CAPS.murmurs),
      booms: chans(VOICE_CAPS.booms),
      battle: chans(VOICE_CAPS.battle),
      ticks: chans(VOICE_CAPS.ticks),
      rift: null,
      boss: null,
      crowd: null,
      lute: null,
      rain: null,
      wind: null,
      bustle: null,
      hum: null,
    };
  }

  private channel(ctx: AudioContext, dest: AudioNode): Channel {
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.connect(dest);
      return { node: p, pan: p.pan };
    }
    const g = ctx.createGain();
    g.connect(dest);
    return { node: g, pan: null };
  }

  private loop(ctx: AudioContext, buf: AudioBuffer): AudioBufferSourceNode {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.loopStart = 0.1;
    s.start(ctx.currentTime, Math.random() * Math.max(0, buf.duration - 0.2));
    this.made.push(s);
    return s;
  }

  private osc(ctx: AudioContext, type: OscillatorType, hz: number): OscillatorNode {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.start();
    this.made.push(o);
    return o;
  }

  private filter(ctx: AudioContext, type: BiquadFilterType, hz: number, q: number, gainDb = 0): BiquadFilterNode {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    if (gainDb) f.gain.value = gainDb;
    return f;
  }

  private gain(ctx: AudioContext, v: number): GainNode {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  }

  /** A slow sine moving `param` by ±`depth` around its value. */
  private lfo(ctx: AudioContext, hz: number, depth: number, param: AudioParam): GainNode {
    const d = this.gain(ctx, depth);
    this.osc(ctx, 'sine', hz).connect(d).connect(param);
    return d;
  }

  /** The tail every layer shares: [air low-pass] → gain → pan → out; it takes the sources made since the last one. */
  private tail(ctx: AudioContext, gr: Graph, from: AudioNode, air: boolean): Layer {
    const g = this.gain(ctx, 0);
    let a: BiquadFilterNode | null = null;
    if (air) {
      a = this.filter(ctx, 'lowpass', airCutoff(0), 0.5);
      from.connect(a).connect(g);
    } else from.connect(g);
    const ch = this.channel(ctx, gr.out);
    g.connect(ch.node);
    const srcs = this.made;
    this.made = [];
    return { gain: { p: g.gain, v: 0 }, pan: ch.pan ? { p: ch.pan, v: 0 } : null, air: a ? { p: a.frequency, v: airCutoff(0) } : null, srcs, cut: [ch.node], quiet: -1 };
  }

  /** The rift: two low triangles a few hertz apart (a slow, uneasy beat) and a swirl of band-passed noise. */
  private makeRift(ctx: AudioContext, gr: Graph): Layer {
    const mix = this.gain(ctx, 1);
    this.osc(ctx, 'triangle', 58).connect(this.gain(ctx, 0.35)).connect(mix);
    this.osc(ctx, 'triangle', 61.5).connect(this.gain(ctx, 0.35)).connect(mix);
    const swirl = this.filter(ctx, 'bandpass', 260, 4);
    this.lfo(ctx, 0.11, 90, swirl.frequency);
    this.loop(ctx, gr.white).connect(swirl).connect(this.gain(ctx, 0.9)).connect(mix);
    return this.tail(ctx, gr, mix, true);
  }

  /**
   * The world boss: deep brown noise and a low triangle, throbbing slowly like a great weight shifting, and a growl
   * around 190 Hz on top (the rumble alone sits under 100 Hz, which small speakers hardly play).
   */
  private makeBoss(ctx: AudioContext, gr: Graph): Layer {
    const throb = this.gain(ctx, 0.7);
    this.lfo(ctx, 0.23, 0.3, throb.gain);
    const deep = this.loop(ctx, gr.brown);
    deep.connect(this.filter(ctx, 'lowpass', 140, 0.9)).connect(this.gain(ctx, 1.6)).connect(throb);
    deep.connect(this.filter(ctx, 'bandpass', 190, 1.3)).connect(this.gain(ctx, 0.9)).connect(throb);
    this.osc(ctx, 'triangle', 44).connect(this.gain(ctx, 0.3)).connect(throb);
    return this.tail(ctx, gr, throb, true);
  }

  /** The crowd: noise in the voice band, a vowel-like peak wandering through it, and a syllable-rate flutter. */
  private makeCrowd(ctx: AudioContext, gr: Graph): Layer & { depth: Aim } {
    const peak = this.filter(ctx, 'peaking', 850, 1.8, 9);
    this.lfo(ctx, 0.6, 260, peak.frequency);
    const am = this.gain(ctx, 0.7);
    const depth = this.lfo(ctx, 3.9, 0.3, am.gain);
    this.loop(ctx, gr.white).connect(this.filter(ctx, 'bandpass', 600, 0.8)).connect(peak).connect(am);
    return { ...this.tail(ctx, gr, am, false), depth: { p: depth.gain, v: 0.3 } };
  }

  /** The lute's bus: a warm body resonance, the highs rolled off, and a little room (a short, soft echo). */
  private makeLute(ctx: AudioContext, gr: Graph): Layer & { input: GainNode } {
    const input = this.gain(ctx, 1);
    const tone = this.filter(ctx, 'lowpass', 3200, 0.5);
    input.connect(this.filter(ctx, 'peaking', 230, 1.1, 4)).connect(tone);
    const mix = this.gain(ctx, 1);
    tone.connect(mix);
    const delay = ctx.createDelay(0.5);
    delay.delayTime.value = 0.137;
    const fb = this.gain(ctx, 0.28);
    tone.connect(delay);
    delay.connect(this.filter(ctx, 'lowpass', 1500, 0.5)).connect(fb).connect(delay);
    delay.connect(this.gain(ctx, 0.22)).connect(mix);
    const l = this.tail(ctx, gr, mix, false);
    // the echo's loop is cut too when the lute is taken down
    l.cut.push(delay, input);
    return { ...l, input };
  }

  /**
   * The drizzle: a loop of rain rendered once (scene.ts renderRain: a hiss and a few hundred faint taps a second),
   * its rumble cut, then a tone filter: bright with a ring around 3.2 kHz on the roofs, darker out in the wilds.
   */
  private makeRain(ctx: AudioContext, gr: Graph): Layer & { tone: Aim; ring: Aim } {
    if (!gr.rainBuf) {
      const sr = LUTE_SR;
      const data = renderRain(sr, 2);
      gr.rainBuf = ctx.createBuffer(1, data.length, sr);
      gr.rainBuf.getChannelData(0).set(data);
    }
    const tone = this.filter(ctx, 'lowpass', RAIN.wildsHz, 0.6);
    const ring = this.filter(ctx, 'peaking', 3200, 1.2, 0.01);
    this.loop(ctx, gr.rainBuf).connect(this.filter(ctx, 'highpass', 350, 0.7)).connect(tone).connect(ring);
    return { ...this.tail(ctx, gr, ring, false), tone: { p: tone.frequency, v: RAIN.wildsHz }, ring: { p: ring.gain, v: 0 } };
  }

  /** The wind: noise through a broad band that rises as the gust builds, and a thin whistle riding the strong gusts. */
  private makeWind(ctx: AudioContext, gr: Graph): Layer & { whoosh: Aim; whistle: Aim; whistleHz: Aim } {
    const src = this.loop(ctx, gr.white);
    const mix = this.gain(ctx, 1);
    const whoosh = this.filter(ctx, 'bandpass', windHz(0.55), 0.8);
    src.connect(whoosh).connect(mix);
    const thin = this.filter(ctx, 'bandpass', windHz(0.55) * 1.7, 14);
    const wg = this.gain(ctx, 0);
    src.connect(thin).connect(wg).connect(mix);
    return {
      ...this.tail(ctx, gr, mix, false),
      whoosh: { p: whoosh.frequency, v: windHz(0.55) },
      whistleHz: { p: thin.frequency, v: windHz(0.55) * 1.7 },
      whistle: { p: wg.gain, v: 0 },
    };
  }

  /** The Trading Post: chatter brighter and quicker than a crowd's murmur (a vowel wandering faster, a quicker flutter). */
  private makeBustle(ctx: AudioContext, gr: Graph): Layer {
    const peak = this.filter(ctx, 'peaking', 1150, 1.6, 7);
    this.lfo(ctx, 0.9, 320, peak.frequency);
    const am = this.gain(ctx, 0.75);
    this.lfo(ctx, 5.3, 0.25, am.gain);
    this.loop(ctx, gr.white).connect(this.filter(ctx, 'bandpass', 950, 0.7)).connect(peak).connect(am);
    return this.tail(ctx, gr, am, false);
  }

  /** A guest's song: each hummed phrase plays into this bus (a little room, like the lute's). */
  private makeHum(ctx: AudioContext, gr: Graph): Layer & { input: GainNode } {
    const input = this.gain(ctx, 1);
    const l = this.tail(ctx, gr, input, false);
    l.cut.push(input);
    return { ...l, input };
  }

  // ------------------------------------------------------------ one-shot voices

  private tone(ctx: AudioContext, dest: AudioNode, type: OscillatorType, f0: number, f1: number, at: number, dur: number, vol: number, attack = 0.005) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(dest);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  /** A burst cut from a shared noise loop (no buffer made per sound). */
  private burst(ctx: AudioContext, buf: AudioBuffer, dest: AudioNode, at: number, dur: number, vol: number, type: BiquadFilterType, hz: number, attack = 0.004) {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const f = this.filter(ctx, type, hz, 1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(at, Math.random() * Math.max(0, buf.duration - dur - 0.05), dur + 0.03);
  }

  /** A channel for a voice from `at` lasting `dur` (panned toward `pan`), or null when the kind is at its cap. */
  private voice(cap: VoiceCap, chans: Channel[], at: number, dur: number, pan: number): Channel | null {
    const i = cap.take(at, dur);
    if (i < 0) return null;
    const ch = chans[i];
    ch.pan?.setValueAtTime(pan, at);
    return ch;
  }

  /** An adventurer's footstep: the player's own recipe (ambience.ts), softer, placed where they walk. */
  private step(out: Out, k: StepKind, dx: number, d: number) {
    const gr = this.gr!;
    const v = STEP_SCALE * falloff(d, 1.5, 11);
    if (v <= 0.001) return;
    const ctx = out.ctx;
    const t = ctx.currentTime + 0.005;
    const ch = this.voice(this.caps.steps, gr.steps, t, 0.14, panToward(dx, d));
    if (!ch) return;
    this.played.steps++;
    const j = 0.88 + Math.random() * 0.24;
    const dest = ch.node;
    const w = gr.white;
    if (k === 'grass') this.burst(ctx, w, dest, t, 0.07, 0.035 * v, 'lowpass', 900 * j);
    else if (k === 'sand') this.burst(ctx, w, dest, t, 0.09, 0.03 * v, 'bandpass', 2400 * j);
    else if (k === 'snow') this.burst(ctx, w, dest, t, 0.11, 0.04 * v, 'bandpass', 1500 * j, 0.02);
    else if (k === 'mud') this.burst(ctx, w, dest, t, 0.12, 0.04 * v, 'lowpass', 380 * j, 0.02);
    else if (k === 'ash') this.burst(ctx, w, dest, t, 0.06, 0.035 * v, 'bandpass', 1100 * j);
    else if (k === 'wood') {
      this.tone(ctx, dest, 'triangle', 190 * j, 150, t, 0.08, 0.05 * v);
      this.burst(ctx, w, dest, t, 0.04, 0.02 * v, 'bandpass', 700 * j);
    } else {
      this.tone(ctx, dest, 'sine', 140 * j, 90, t, 0.05, 0.04 * v);
      this.burst(ctx, w, dest, t, 0.035, 0.03 * v, 'highpass', 1800 * j);
    }
  }

  /**
   * A few muffled syllables: one sawtooth at the speaker's pitch through a resonant low-pass that jumps between
   * vowel-like peaks, one short swell per syllable; the last one falls (or rises for a question). A stallholder's
   * `call` is two or three longer syllables, pitched up and carrying a little further.
   */
  private murmur(out: Out, name: string, question: boolean, dx: number, d: number, call = false) {
    const gr = this.gr!;
    const vol = MURMUR_LEVEL * (call ? 1.3 : 1) * falloff(d, 2, call ? 16 : 13);
    if (vol <= 0.0005) return;
    const ctx = out.ctx;
    const at = ctx.currentTime + 0.02;
    const n = call ? 2 + Math.floor(Math.random() * 2) : 3 + Math.floor(Math.random() * 4);
    const ch = this.voice(this.caps.murmurs, gr.murmurs, at, n * (call ? 0.36 : 0.23) + 0.1, panToward(dx, d));
    if (!ch) return;
    if (call) this.played.calls++;
    else this.played.murmurs++;
    const f0 = voicePitch(name) * (call ? 1.25 : 1);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const lp = this.filter(ctx, 'lowpass', 650, 5);
    const env = ctx.createGain();
    env.gain.value = 0.0001;
    o.connect(lp).connect(env).connect(ch.node);
    let t = at;
    for (let i = 0; i < n; i++) {
      const dur = call ? 0.16 + Math.random() * 0.14 : 0.08 + Math.random() * 0.09;
      const last = i === n - 1;
      const f = f0 * (0.92 + Math.random() * 0.18) * (call && i === 0 ? 1.12 : 1);
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(last ? f * (question ? 1.15 : 0.86) : f * (0.97 + Math.random() * 0.06), t + dur);
      lp.frequency.setValueAtTime(FORMANTS[Math.floor(Math.random() * FORMANTS.length)], t);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(vol, t + 0.025);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      t += dur + 0.025 + Math.random() * 0.05;
    }
    o.start(at);
    o.stop(t + 0.05);
  }

  /** A slam landing: a falling sine thump and a burst of deep noise, duller and a little late from far off. */
  private boom(out: Out, dx: number, d: number) {
    const gr = this.gr!;
    const vol = BOOM.level * falloff(d, BOOM.near, BOOM.far);
    if (vol <= 0.001) return;
    const ctx = out.ctx;
    const at = ctx.currentTime + 0.01 + Math.min(0.45, d * 0.004);
    const ch = this.voice(this.caps.booms, gr.booms, at, 1, panToward(dx, d));
    if (!ch) return;
    this.played.booms++;
    const c = closeness(d, BOOM.near, BOOM.far);
    this.tone(ctx, ch.node, 'sine', 68, 34, at, 0.9, vol, 0.01);
    this.burst(ctx, gr.brown, ch.node, at, 0.6, vol * 0.8, 'lowpass', airCutoff(c) * 0.6, 0.005);
  }

  /** A small sound from the `ticks` channels (coins, crackles, drips, knocks), or null when they are all busy. */
  private tick(out: Out, pan: number, dur: number, delay = 0.005): { ch: Channel; at: number } | null {
    const at = out.ctx.currentTime + delay;
    const ch = this.voice(this.caps.ticks, this.gr!.ticks, at, dur, pan);
    if (!ch) return null;
    this.played.ticks++;
    return { ch, at };
  }

  /** Coins changing hands at the post: two bright, slightly detuned pings, a hair apart. */
  private clink(out: Out, dx: number, d: number, after: number) {
    const v = 0.012 * falloff(d, MARKET.near, MARKET.far);
    if (v <= 0.0005) return;
    const k = this.tick(out, panToward(dx, d), 0.16, 0.01 + after);
    if (!k) return;
    this.played.clinks++;
    const f = 2900 + Math.random() * 1300;
    this.tone(out.ctx, k.ch.node, 'sine', f, f * 0.995, k.at, 0.12, v, 0.002);
    this.tone(out.ctx, k.ch.node, 'sine', f * 1.49, f * 1.48, k.at + 0.025 + Math.random() * 0.02, 0.09, v * 0.7, 0.002);
  }

  /** A crate or a sack set down on the boards by a stall. */
  private knock(out: Out, dx: number, d: number) {
    const v = falloff(d, MARKET.near, MARKET.far);
    if (v <= 0.01) return;
    const k = this.tick(out, panToward(dx, d), 0.12);
    if (!k) return;
    const j = 0.85 + Math.random() * 0.3;
    this.tone(out.ctx, k.ch.node, 'triangle', 170 * j, 120 * j, k.at, 0.09, 0.03 * v);
    this.burst(out.ctx, this.gr!.white, k.ch.node, k.at, 0.05, 0.015 * v, 'bandpass', 520 * j);
  }

  /** A hearth's fire: one to three sharp little pops. */
  private crackle(out: Out, dx: number, d: number) {
    const k = this.tick(out, panToward(dx, d), 0.2);
    if (!k) return;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++)
      this.burst(out.ctx, this.gr!.white, k.ch.node, k.at + i * (0.025 + Math.random() * 0.05), 0.02, 0.03 * (0.6 + Math.random() * 0.4), 'highpass', 2400 + Math.random() * 1800);
  }

  /** A heavy drop from the eaves: a short falling plink, somewhere left or right. */
  private drip(out: Out) {
    const k = this.tick(out, Math.random() * 1.4 - 0.7, 0.1);
    if (!k) return;
    const f = 950 + Math.random() * 500;
    this.tone(out.ctx, k.ch.node, 'sine', f, f * 0.5, k.at, 0.07, 0.014);
  }

  /**
   * A far fight, one sound at a time: a clash of steel (two inharmonic partials, the upper one lost with distance, and
   * a scrape of noise), a heavy thud (a blow on a shield or a body hitting the ground), or a shout. Dulled and a touch
   * late from afar, from the fight's side.
   */
  private clash(out: Out, dx: number, d: number) {
    const gr = this.gr!;
    const vol = BATTLE.level * falloff(d, BATTLE.near, BATTLE.far);
    if (vol <= 0.0005) return;
    const ctx = out.ctx;
    const at = ctx.currentTime + 0.01 + Math.min(0.3, d * 0.004);
    const ch = this.voice(this.caps.battle, gr.battle, at, 0.45, panToward(dx, d));
    if (!ch) return;
    this.played.battle++;
    const c = closeness(d, BATTLE.near, BATTLE.far);
    const r = Math.random();
    if (r < 0.6) {
      const f = (900 + Math.random() * 700) * (0.75 + 0.25 * c);
      this.tone(ctx, ch.node, 'sine', f, f * 0.98, at, 0.26, vol * 0.7, 0.002);
      if (c > 0.15) this.tone(ctx, ch.node, 'sine', f * 2.76, f * 2.7, at, 0.14, vol * 0.35 * c, 0.002);
      this.burst(ctx, gr.white, ch.node, at, 0.05, vol * 0.5, 'bandpass', airCutoff(c) * 2);
    } else if (r < 0.85) {
      this.tone(ctx, ch.node, 'sine', 120, 55, at, 0.16, vol * 1.1, 0.004);
      this.burst(ctx, gr.brown, ch.node, at, 0.1, vol * 0.8, 'lowpass', 300 + 300 * c);
    } else {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const f = 150 + Math.random() * 90;
      o.frequency.setValueAtTime(f, at);
      o.frequency.linearRampToValueAtTime(f * 1.2, at + 0.08);
      o.frequency.linearRampToValueAtTime(f * 0.8, at + 0.32);
      const lp = this.filter(ctx, 'lowpass', 500 + 500 * c, 4);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, at);
      env.gain.exponentialRampToValueAtTime(vol * 0.5, at + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
      o.connect(lp).connect(env).connect(ch.node);
      o.start(at);
      o.stop(at + 0.38);
    }
  }

  // ------------------------------------------------------------ the guest's song

  /**
   * Hum one of the realm's folk phrases (lute.ts) at `tonic`, when the last one (and a rest) is over: a triangle
   * through a closed-mouth low-pass, gliding from note to note, with a slow vibrato that sets in on long notes; it
   * swells in and fades out over the phrase. One oscillator (and its vibrato) per phrase, stopped at its end.
   */
  private playHum(ctx: AudioContext, t: number, tonic: number) {
    const hum = this.gr?.hum;
    if (!hum || t + 0.15 < this.humFrom) return;
    const ph = LUTE_PHRASES[(this.lastHum = pickPhrase(this.lastHum))];
    const at = Math.max(t + 0.05, this.humFrom);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    const lp = this.filter(ctx, 'lowpass', 620, 2.2);
    const env = ctx.createGain();
    env.gain.value = 0.0001;
    o.connect(lp).connect(env).connect(hum.input);
    const vib = ctx.createOscillator();
    vib.frequency.value = 4.8 + Math.random() * 0.8;
    const depth = ctx.createGain();
    depth.gain.value = 0;
    vib.connect(depth).connect(o.detune);
    let x = at;
    let beat = 0;
    o.frequency.setValueAtTime(tonic * Math.pow(2, ph[0][0] / 12), at);
    for (const [semi, len] of ph) {
      const f = tonic * Math.pow(2, semi / 12);
      o.frequency.setTargetAtTime(f, x, 0.03);
      env.gain.setTargetAtTime(beat % 6 === 0 ? 0.85 : 0.65 + Math.random() * 0.1, x, 0.06);
      depth.gain.setTargetAtTime(len >= 2 ? 12 : 3, x + 0.15, 0.2);
      beat += len;
      x += len * HUM_EIGHTH * (0.97 + Math.random() * 0.06);
    }
    env.gain.setTargetAtTime(0.0001, x - 0.1, 0.25);
    o.start(at);
    vib.start(at);
    o.stop(x + 1.4);
    vib.stop(x + 1.4);
    this.played.hums++;
    this.humFrom = x + 2.5 + Math.random() * 5;
  }

  // ------------------------------------------------------------ the lute

  /** Schedule the lute's next notes a little ahead of the clock (one phrase, a rest, another phrase…). */
  private playLute(ctx: AudioContext, t: number) {
    const ahead = t + 0.15;
    for (let guard = 0; guard < 8; guard++) {
      if (this.phrase < 0) {
        if (this.restUntil > ahead) return;
        this.phrase = pickPhrase(this.lastPhrase);
        this.lastPhrase = this.phrase;
        this.noteI = 0;
        this.beat = 0;
        this.nextAt = Math.max(this.restUntil, t + 0.05);
      }
      if (this.nextAt > ahead) return;
      const ph = LUTE_PHRASES[this.phrase];
      const [semi, len] = ph[this.noteI];
      const at = Math.max(t, this.nextAt + (Math.random() - 0.5) * 0.024);
      const down = this.beat % 6 === 0;
      this.pluck(ctx, semi, at, (down ? 0.5 : 0.38) + Math.random() * 0.08);
      if (down && Math.random() < 0.7) this.pluck(ctx, LUTE_DRONES[this.beat === 0 ? 0 : Math.random() < 0.5 ? 1 : 0], at + 0.012, 0.22 + Math.random() * 0.05);
      this.beat += len;
      this.nextAt += len * LUTE_EIGHTH;
      if (++this.noteI >= ph.length) {
        this.phrase = -1;
        this.restUntil = this.nextAt + (Math.random() < 0.35 ? 0.4 : 1.8 + Math.random() * 3.5);
      }
    }
  }

  private pluck(ctx: AudioContext, semi: number, at: number, vel: number) {
    const lute = this.gr?.lute;
    if (!lute) return;
    let buf = this.plucks.get(semi);
    if (!buf) {
      const data = renderPluck(luteHz(semi), LUTE_SR);
      buf = ctx.createBuffer(1, data.length, LUTE_SR);
      buf.getChannelData(0).set(data);
      this.plucks.set(semi, buf);
    }
    if (this.caps.notes.take(at, buf.duration) < 0) return;
    this.played.notes++;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const g = this.gain(ctx, vel);
    s.connect(g).connect(lute.input);
    s.start(at);
  }
}

export const realm = new RealmSound();
