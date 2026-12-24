/**
 * The sound of the place you stand in (procedural WebAudio, no files): a soft bed of filtered noise (wind in the
 * trees, the marsh's hush, the ash hills' rumble, the frost wind, the town's murmur, the cave's hum) that swells in
 * gusts, and small sounds now and then (birds by day, crickets and owls at night, frogs in the marsh, embers
 * crackling, drips underground, a far anvil in town; out in the open lands wildear.ts says which bed it is). Plays through the sound effects'
 * master gain, so the Sound toggle and volume apply; its own toggle is `settings.ambience` (the zone figures follow
 * `settings.music`). Sound 5: the bed swells in the same gusts the trees bend in (when the caller passes the wind), it
 * is taken down after IDLE_STOP seconds of silence (rebuilt from its kept buffer when heard again), and the small
 * sounds cut their noise from one shared buffer instead of making one per sound.
 */

import { footstep, type StepKind } from './calls';
import type { LookName } from '../render/realmlooks';
import { IDLE_STOP } from './scene';
import { burst, slow, throng, tone } from './synth';

export type AmbientEvent = 'bird' | 'cricket' | 'owl' | 'frog' | 'crackle' | 'drip' | 'clank' | 'patter';

export interface AmbienceSpec {
  /** The bed: band-passed noise at `freq` Hz (`q`), at `gain` (0..1, relative to the ambience level). */
  freq: number;
  q: number;
  gain: number;
  /** How much the bed swells and falls in gusts (0..1). */
  gust: number;
  /** Small sounds: mean plays per second. */
  events: Partial<Record<AmbientEvent, number>>;
}

/**
 * The ambience of a place: `zone` (0 town … 4 Whitewold), `night` 0..1, below ground, and the season's
 * index (seasons.ts: 2 the Greyrun's drizzle patters, 3 the Stillwhite's snow muffles the land).
 */
export function ambienceFor(zone: number, night: number, delve: boolean, season = -1): AmbienceSpec {
  const day = 1 - night;
  let s: AmbienceSpec;
  if (delve) s = { freq: 140, q: 0.6, gain: 0.5, gust: 0.15, events: { drip: 0.45 } };
  else if (zone === 0) s = { freq: 420, q: 0.5, gain: 0.3, gust: 0.2, events: { clank: 0.06 * day, bird: 0.12 * day, cricket: 0.5 * night } };
  else if (zone === 2) s = { freq: 320, q: 0.7, gain: 0.35, gust: 0.25, events: { frog: 0.35 + 0.5 * night, drip: 0.08, cricket: 0.4 * night } };
  else if (zone === 3) s = { freq: 170, q: 0.8, gain: 0.45, gust: 0.35, events: { crackle: 0.9 } };
  else if (zone === 4) s = { freq: 950, q: 0.9, gain: 0.42, gust: 1, events: {} };
  else s = { freq: 650, q: 0.55, gain: 0.38, gust: 0.6, events: { bird: 0.4 * day, cricket: 1.1 * night, owl: 0.03 * night } };
  // (the drizzle's steady hiss on roofs and leaves is realm.ts's rain layer; these are the odd near drops)
  if (!delve && season === 2) (s.events.patter = 3), (s.gain *= 1.1);
  if (!delve && season === 3) (s.freq *= 0.8), (s.gain *= 0.85);
  return s;
}

/** The ground a footstep falls on, from the tile's type (world.ts T) and, on a chunked realm, its look (realmlooks.ts). */
export function stepKind(tile: number, look?: LookName): StepKind {
  switch (tile) {
    case 1: // road (out in the realm's lands a road is trodden earth)
      return look ? 'earth' : 'stone';
    case 8: // floor
      return 'stone';
    case 4:
      return look === 'saltflat' ? 'crust' : 'sand';
    case 5:
      return look === 'reeds' ? 'reeds' : 'mud';
    case 6:
      return look === 'rock' || look === 'slag' ? 'scree' : 'ash';
    case 7: // snow
      return 'snow';
    case 12: // ice
      return look ? 'ice' : 'snow';
    case 10:
      return 'wood';
    default:
      return (look && UNDERFOOT[look]) || 'grass';
  }
}
/** What grows (or lies) on the green ground of a look, where it is not plain grass. */
const UNDERFOOT: Partial<Record<LookName, StepKind>> = {
  woods: 'litter', forest: 'litter', pinewood: 'litter', thicket: 'litter',
  heath: 'heather', moor: 'heather', scrub: 'heather', tundra: 'heather',
  marsh: 'reeds', bog: 'reeds', reeds: 'reeds',
};

/** A short rising figure per zone, played softly when you cross into it (zone 0 town … 4 Whitewold). Hz. */
export const ZONE_STINGS: readonly (readonly number[])[] = [
  [392, 494, 587],
  [330, 415, 494],
  [294, 349, 440],
  [220, 262, 330],
  [523, 659, 784],
];

/** The realm's thirteen lands (data/realm2.ts REALM2_REGIONS, A to M), each with a figure of its own: a root, then its steps. */
const LAND_FIGURES: readonly (readonly [root: number, ...semitones: number[]])[] = [
  [330, 0, 4, 7], // Brindle Vale: the forest's own, as it always was
  [294, 0, 3, 5], // the Levels: low, and it stays low
  [392, 7, 5, 12], // Gullwick Shore: up like a gull
  [277, 0, 1, 7], // Mirefen
  [294, 7, 3, 0], // Briarholt: down into the trees
  [392, 0, -2, 5], // Wrackline
  [220, 0, 3, 2], // Ashen Reach
  [262, 0, 7, 6], // Kilnback Ridges
  [349, 0, -5, 2], // Greyfell
  [523, 0, 4, 9], // Whitewold
  [208, 0, 6, 3], // Clinkerlands
  [440, 0, -1, -5], // the Unwatched
  [185, 0, 1, 0], // the Hushlands
];
export const LAND_STINGS: readonly (readonly number[])[] = LAND_FIGURES.map(([root, ...steps]) => steps.map((s) => root * 2 ** (s / 12)));

/** Seconds one stays in a land before its figure plays, and between two figures (a walk along a border is no parade). */
export const CROSS_STAY = 2.5;
export const CROSS_REST = 40;

/** Tells when one has crossed from a land into the next: once well over the border, and not again and again along it. */
export class Crossing {
  private here = -1;
  private next = -1;
  private since = 0;
  private wait = 0;
  /** `land` under one's feet (below 0: none, as on open sea). True once: play its figure. */
  into(land: number, dt: number): boolean {
    this.wait -= dt;
    if (land < 0 || land === this.here) this.next = -1;
    else if (this.here < 0) this.here = land;
    else if (land !== this.next) (this.next = land), (this.since = 0);
    else if ((this.since += dt) >= CROSS_STAY) {
      this.here = land;
      this.next = -1;
      if (this.wait > 0) return false;
      this.wait = CROSS_REST;
      return true;
    }
    return false;
  }
  /** Not listening for a while: wherever one is next is where one is. */
  forget() {
    this.here = this.next = -1;
  }
}

/** Ambience loudness against the effects (kept low: it should be felt more than heard). */
export const AMBIENCE_LEVEL = 0.16;

/** The bed's swell, 0..1, from the wind's strength (world3d.ts windAt: 0.55 calm … 1 the strongest gust). */
export function windSwell(wind: number): number {
  return Math.max(0, Math.min(1, (wind - 0.55) / 0.45));
}

export class Ambience {
  /** The land's sounds ("Ambient sounds of the land"). */
  enabled = true;
  /** The zone figures ("Music"). */
  music = true;
  private bed: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; out: GainNode } | null = null;
  /** The bed's noise and the small sounds' noise, made once per context and kept (the bed is rebuilt from it). */
  private bedBuf: AudioBuffer | null = null;
  private white: AudioBuffer | null = null;
  private ctx: AudioContext | null = null;
  /** The last targets sent to the bed (out level, filter freq and Q, gust gain): the timeline only grows when they move. */
  private sent = [-1, -1, -1, -1];
  /** The context's time the bed went silent (-1 while it plays). */
  private quiet = -1;
  private time = 0;
  private hidden = false;
  /** Times the bed was taken down after a silence (tests, debugging). */
  stopped = 0;

  /** Fade out while the tab is hidden (frames stop, the loop would keep humming). */
  setHidden(h: boolean, out: { ctx: AudioContext } | null) {
    this.hidden = h;
    if (h && this.bed && out) this.send(0, this.bed.out.gain, 0, out.ctx.currentTime, 0.2);
  }

  /** Is the bed built (tests: it is taken down after a long silence)? */
  get playing(): boolean {
    return !!this.bed;
  }

  private send(i: number, p: AudioParam, v: number, t: number, tau: number) {
    if (Math.abs(this.sent[i] - v) < 1e-4) return;
    this.sent[i] = v;
    p.setTargetAtTime(v, t, tau);
  }

  /**
   * Each frame: `out` the effects' output (null while sound is off or locked), `wind` the gusts' strength (world3d.ts
   * windAt; left out, the bed swells on two slow waves of its own). Off, the bed fades and is taken down IDLE_STOP
   * seconds later.
   */
  update(dt: number, spec: AmbienceSpec, out: { ctx: AudioContext; master: GainNode } | null, wind = -1) {
    this.time += dt;
    const ctx = out?.ctx ?? this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const on = !!out && this.enabled && !this.hidden;
    if (!this.bed) {
      if (!on || !out) return;
      this.bed = this.makeBed(out.ctx, out.master);
      this.sent.fill(-1);
      this.quiet = -1;
    }
    const b = this.bed;
    if (!on) {
      this.send(0, b.out.gain, 0, t, 0.8);
      if (this.quiet < 0) this.quiet = t;
      else if (t - this.quiet >= IDLE_STOP) {
        b.src.stop();
        b.out.disconnect();
        this.bed = null;
        this.stopped++;
      }
      return;
    }
    this.quiet = -1;
    this.send(0, b.out.gain, AMBIENCE_LEVEL, t, 0.8);
    this.send(1, b.filter.frequency, spec.freq, t, 1.5);
    this.send(2, b.filter.Q, spec.q, t, 1.5);
    // gusts: the wind's own (what the trees and banners show), else two slow waves so the swell never repeats exactly
    const swell = wind >= 0 ? windSwell(wind) : 0.5 + 0.3 * Math.sin(this.time * 0.37) + 0.2 * Math.sin(this.time * 0.91 + 1.3);
    this.send(3, b.gain.gain, spec.gain * (1 - spec.gust * 0.6 + spec.gust * 0.6 * swell), t, 0.5);
    for (const k in spec.events) {
      const rate = spec.events[k as AmbientEvent] ?? 0;
      if (rate > 0 && Math.random() < rate * Math.min(dt, 0.1)) this.event(k as AmbientEvent, ctx, b.out);
    }
  }

  private makeBed(ctx: AudioContext, master: GainNode) {
    if (this.ctx !== ctx) (this.ctx = ctx), (this.bedBuf = this.white = null);
    const fade = Math.floor(ctx.sampleRate * 0.1);
    if (!this.bedBuf) {
      const len = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      // brownish noise (softer than white), its ends faded into each other so the loop has no click
      let v = 0;
      for (let i = 0; i < len; i++) d[i] = v = (v + (Math.random() * 2 - 1) * 0.08) * 0.985;
      for (let i = 0; i < fade; i++) d[len - fade + i] = d[len - fade + i] * (1 - i / fade) + d[i] * (i / fade);
      this.bedBuf = buf;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.bedBuf;
    src.loop = true;
    src.loopStart = fade / ctx.sampleRate;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    slow(filter.frequency);
    const gain = ctx.createGain();
    slow(gain.gain).value = 0;
    const out = ctx.createGain();
    out.gain.value = 0;
    src.connect(filter).connect(gain).connect(out).connect(master);
    src.start();
    return { src, filter, gain, out };
  }

  /** A footstep of the player's on `k` (soft: felt more than heard). */
  step(k: StepKind, out: { ctx: AudioContext; master: GainNode } | null) {
    if (!out || !this.enabled || this.hidden) return;
    if (this.ctx !== out.ctx) (this.ctx = out.ctx), (this.bedBuf = this.white = null);
    footstep(out.ctx, this.hiss(out.ctx), out.master, out.ctx.currentTime + 0.005, k, 1);
  }

  /** A land's figure (ZONE_STINGS, LAND_STINGS), when you cross into it (the Music setting's). */
  sting(notes: readonly number[] | undefined, out: { ctx: AudioContext; master: GainNode } | null) {
    if (!out || !notes || !this.music || this.hidden) return;
    const t = out.ctx.currentTime + 0.02;
    notes.forEach((f, i) => tone(out.ctx, out.master, 'sine', f, f, t + i * 0.16, 1.4 - i * 0.2, 0.035, 0.04));
  }

  // ------------------------------------------------------------ small sounds
  private event(k: AmbientEvent, ctx: AudioContext, dest: AudioNode) {
    const t = ctx.currentTime + 0.01;
    if (!throng.take(ctx, 'small', t, 0.4)) return;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    const to = pan ? (pan.connect(dest), pan) : dest;
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    switch (k) {
      case 'bird': {
        const n = 2 + Math.floor(Math.random() * 3);
        const f = r(2300, 3400);
        for (let i = 0; i < n; i++) tone(ctx, to, 'sine', f * r(0.95, 1.1), f * r(1.15, 1.4), t + i * r(0.08, 0.12), 0.06, 0.05);
        break;
      }
      case 'cricket':
        for (let i = 0; i < 3; i++) tone(ctx, to, 'triangle', 4300, 4250, t + i * 0.035, 0.022, 0.02);
        break;
      case 'owl':
        tone(ctx, to, 'sine', 430, 395, t, 0.32, 0.06, 0.06);
        tone(ctx, to, 'sine', 420, 380, t + 0.5, 0.5, 0.05, 0.08);
        break;
      case 'frog':
        for (let i = 0; i < 2; i++) tone(ctx, to, 'sawtooth', r(130, 160), 90, t + i * 0.22, 0.16, 0.03, 0.02);
        break;
      case 'crackle': {
        const n = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) burst(ctx, this.hiss(ctx), to, t + i * r(0.03, 0.08), 0.025, 0.08, 'highpass', 2500);
        break;
      }
      case 'drip':
        tone(ctx, to, 'sine', r(1200, 1700), 550, t, 0.09, 0.05);
        break;
      case 'patter':
        burst(ctx, this.hiss(ctx), to, t, 0.03, 0.03, 'highpass', r(3000, 5000));
        break;
      case 'clank':
        tone(ctx, to, 'triangle', 880, 875, t, 0.35, 0.025);
        tone(ctx, to, 'sine', 1320, 1310, t, 0.3, 0.015);
        break;
    }
  }

  /** One shared second of white noise (no buffer made per sound). */
  private hiss(ctx: AudioContext): AudioBuffer {
    if (!this.white) {
      const len = ctx.sampleRate;
      this.white = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.white.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return this.white;
  }
}

export const ambience = new Ambience();
