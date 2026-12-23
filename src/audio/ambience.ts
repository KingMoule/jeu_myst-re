/**
 * The sound of the place you stand in (procedural WebAudio, no files): a soft bed of filtered noise (wind in the
 * trees, the marsh's hush, the ash hills' rumble, the frost wind, the town's murmur, the cave's hum) that swells in
 * gusts, and small sounds now and then (birds by day, crickets and owls at night, frogs in the marsh, embers
 * crackling, drips underground, water lapping by a shore, a far anvil in town). Plays through the sound effects'
 * master gain, so the Sound toggle and volume apply; its own toggle is `settings.ambience` (the zone figures follow
 * `settings.music`). Sound 5: the bed swells in the same gusts the trees bend in (when the caller passes the wind), it
 * is taken down after IDLE_STOP seconds of silence (rebuilt from its kept buffer when heard again), and the small
 * sounds cut their noise from one shared buffer instead of making one per sound.
 */

import { IDLE_STOP } from './scene';

export type AmbientEvent = 'bird' | 'cricket' | 'owl' | 'frog' | 'crackle' | 'drip' | 'lap' | 'clank' | 'patter';

/** What the ground under a footstep sounds like. */
export type StepKind = 'grass' | 'stone' | 'sand' | 'mud' | 'ash' | 'snow' | 'wood' | 'earth' | 'gravel' | 'wet';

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
 * The ambience of a place: `zone` (0 town … 4 Whitewold), `night` 0..1, below ground, beside water, and the season's
 * index (seasons.ts: 2 the Greyrun's drizzle patters, 3 the Stillwhite's snow muffles the land).
 */
export function ambienceFor(zone: number, night: number, delve: boolean, water: boolean, season = -1): AmbienceSpec {
  const day = 1 - night;
  let s: AmbienceSpec;
  if (delve) s = { freq: 140, q: 0.6, gain: 0.5, gust: 0.15, events: { drip: 0.45 } };
  else if (zone === 0) s = { freq: 420, q: 0.5, gain: 0.3, gust: 0.2, events: { clank: 0.06 * day, bird: 0.12 * day, cricket: 0.5 * night } };
  else if (zone === 2) s = { freq: 320, q: 0.7, gain: 0.35, gust: 0.25, events: { frog: 0.35 + 0.5 * night, drip: 0.08, cricket: 0.4 * night } };
  else if (zone === 3) s = { freq: 170, q: 0.8, gain: 0.45, gust: 0.35, events: { crackle: 0.9 } };
  else if (zone === 4) s = { freq: 950, q: 0.9, gain: 0.42, gust: 1, events: {} };
  else s = { freq: 650, q: 0.55, gain: 0.38, gust: 0.6, events: { bird: 0.4 * day, cricket: 1.1 * night, owl: 0.03 * night } };
  if (water && !delve) s.events.lap = 0.35;
  // (the drizzle's steady hiss on roofs and leaves is realm.ts's rain layer; these are the odd near drops)
  if (!delve && season === 2) (s.events.patter = 3), (s.gain *= 1.1);
  if (!delve && season === 3) (s.freq *= 0.8), (s.gain *= 0.85);
  return s;
}

/** The ground a footstep falls on, from the tile's type (world.ts T). */
export function stepKind(tile: number): StepKind {
  switch (tile) {
    case 1: // road
    case 8: // floor
      return 'stone';
    case 4:
      return 'sand';
    case 5:
      return 'mud';
    case 6:
      return 'ash';
    case 7: // snow
    case 12: // ice
      return 'snow';
    case 10:
      return 'wood';
    default:
      return 'grass';
  }
}

/** A short rising figure per zone, played softly when you cross into it (zone 0 town … 4 Whitewold). Hz. */
export const ZONE_STINGS: readonly (readonly number[])[] = [
  [392, 494, 587],
  [330, 415, 494],
  [294, 349, 440],
  [220, 262, 330],
  [523, 659, 784],
];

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
    const gain = ctx.createGain();
    gain.gain.value = 0;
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
    const { ctx, master } = out;
    const t = ctx.currentTime + 0.005;
    const j = 0.9 + Math.random() * 0.2;
    if (k === 'grass') this.noise(ctx, master, t, 0.07, 0.035, 'lowpass', 900 * j);
    else if (k === 'sand') this.noise(ctx, master, t, 0.09, 0.03, 'bandpass', 2400 * j);
    else if (k === 'snow') this.noise(ctx, master, t, 0.11, 0.04, 'bandpass', 1500 * j, 0.02);
    else if (k === 'mud') this.noise(ctx, master, t, 0.12, 0.04, 'lowpass', 380 * j, 0.02);
    else if (k === 'ash') this.noise(ctx, master, t, 0.06, 0.035, 'bandpass', 1100 * j);
    else if (k === 'earth') {
      // (a hand-drawn town's paving: townear.ts groundStep)
      this.noise(ctx, master, t, 0.08, 0.045, 'lowpass', 520 * j);
      this.noise(ctx, master, t + 0.01, 0.03, 0.01, 'bandpass', 1500 * j);
    } else if (k === 'gravel') {
      this.noise(ctx, master, t, 0.05, 0.03, 'bandpass', 1900 * j);
      this.noise(ctx, master, t + 0.035, 0.07, 0.024, 'bandpass', 2700 * j);
    } else if (k === 'wet') {
      this.noise(ctx, master, t, 0.1, 0.035, 'bandpass', 1000 * j, 0.015);
      this.tone(ctx, master, 'sine', 520 * j, 900 * j, t + 0.04, 0.05, 0.012);
    } else if (k === 'wood') {
      this.tone(ctx, master, 'triangle', 190 * j, 150, t, 0.08, 0.05);
      this.noise(ctx, master, t, 0.04, 0.02, 'bandpass', 700 * j);
    } else {
      this.tone(ctx, master, 'sine', 140 * j, 90, t, 0.05, 0.04);
      this.noise(ctx, master, t, 0.035, 0.03, 'highpass', 1800 * j);
    }
  }

  /** The zone's figure, when you cross into it (the Music setting's). */
  sting(zone: number, out: { ctx: AudioContext; master: GainNode } | null) {
    if (!out || !this.music || this.hidden) return;
    const notes = ZONE_STINGS[zone];
    if (!notes) return;
    const t = out.ctx.currentTime + 0.02;
    notes.forEach((f, i) => this.tone(out.ctx, out.master, 'sine', f, f, t + i * 0.16, 1.4 - i * 0.2, 0.035, 0.04));
  }

  // ------------------------------------------------------------ small sounds
  private event(k: AmbientEvent, ctx: AudioContext, dest: AudioNode) {
    const t = ctx.currentTime + 0.01;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    const to = pan ? (pan.connect(dest), pan) : dest;
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    switch (k) {
      case 'bird': {
        const n = 2 + Math.floor(Math.random() * 3);
        const f = r(2300, 3400);
        for (let i = 0; i < n; i++) this.tone(ctx, to, 'sine', f * r(0.95, 1.1), f * r(1.15, 1.4), t + i * r(0.08, 0.12), 0.06, 0.05);
        break;
      }
      case 'cricket':
        for (let i = 0; i < 3; i++) this.tone(ctx, to, 'triangle', 4300, 4250, t + i * 0.035, 0.022, 0.02);
        break;
      case 'owl':
        this.tone(ctx, to, 'sine', 430, 395, t, 0.32, 0.06, 0.06);
        this.tone(ctx, to, 'sine', 420, 380, t + 0.5, 0.5, 0.05, 0.08);
        break;
      case 'frog':
        for (let i = 0; i < 2; i++) this.tone(ctx, to, 'sawtooth', r(130, 160), 90, t + i * 0.22, 0.16, 0.03, 0.02);
        break;
      case 'crackle': {
        const n = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) this.noise(ctx, to, t + i * r(0.03, 0.08), 0.025, 0.08, 'highpass', 2500);
        break;
      }
      case 'drip':
        this.tone(ctx, to, 'sine', r(1200, 1700), 550, t, 0.09, 0.05);
        break;
      case 'lap':
        this.noise(ctx, to, t, 0.7, 0.07, 'lowpass', 520, 0.25);
        break;
      case 'patter':
        this.noise(ctx, to, t, 0.03, 0.03, 'highpass', r(3000, 5000));
        break;
      case 'clank':
        this.tone(ctx, to, 'triangle', 880, 875, t, 0.35, 0.025);
        this.tone(ctx, to, 'sine', 1320, 1310, t, 0.3, 0.015);
        break;
    }
  }

  private tone(ctx: AudioContext, dest: AudioNode, type: OscillatorType, f0: number, f1: number, at: number, dur: number, vol: number, attack = 0.005) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), at + dur);
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(dest);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  /** A burst cut from one shared second of white noise (no buffer made per sound). */
  private noise(ctx: AudioContext, dest: AudioNode, at: number, dur: number, vol: number, type: BiquadFilterType, freq: number, attack = 0.004) {
    let buf = this.white;
    if (!buf) {
      const len = ctx.sampleRate;
      buf = this.white = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(at, Math.random() * Math.max(0, buf.duration - dur - 0.05), Math.min(buf.duration, dur + 0.03));
  }
}

export const ambience = new Ambience();
