/**
 * The sounds of a hand-drawn town (procedural WebAudio, no files), from what townear.ts says is there: the Rinse, the
 * forge's fire and hammers, the other trades stroke by stroke, the Hearth behind its wall, the gate's leaf, birds,
 * crickets, the lamps catching at dusk and the bell.
 * Every sound has its place: a low-pass for the air and the walls between, then a pan. Three long layers at most (water,
 * fire, room), built when first heard and taken down IDLE_STOP seconds after they fell silent; the strokes share nine
 * channels (`TOWN_CAPS`), so no more than nine sound at once. A frame in which nothing is due only counts down (`Pace`);
 * away from such a town there is nothing at all. It plays through the effects' master gain and follows "Ambient sounds of
 * the land". Its chances are cosmetic (Math.random), never the game's.
 */
import type { TownPlan } from '../data/towns/types';
import { VoiceCap } from './realm';
import { IDLE_STOP, gust } from './scene';
import { aim, burst, filter, tone, type Aim, type Out } from './synth';
import { INN_FULL, REACH, TRADES, birdRate, fullness, hearAt, thingsOf, type Job, type Spot, type TownEar, type Trade } from './townear';

/** Loudness of each sound where it stands (the master volume, 0.6 at first, comes on top). */
export const TOWN_LEVEL = {
  water: 0.05, forge: 0.05, inn: 0.06,
  hammer: 0.043, saw: 0.045, scrape: 0.045, brew: 0.016, chisel: 0.03, pestle: 0.03, keys: 0.008, pot: 0.026,
  cup: 0.011, pop: 0.02, drop: 0.011, bird: 0.02, cricket: 0.011, lamp: 0.035, creak: 0.09, bell: 0.055,
};
/** Most strokes at once: anvils, birds, the bell (its three strokes are one voice), and all the rest. */
export const TOWN_CAPS = { anvil: 2, bird: 2, bell: 1, small: 4 };
type Pool = keyof typeof TOWN_CAPS;
const POOLS = Object.keys(TOWN_CAPS) as Pool[];

/** How often each trade is heard, plays a second for one at work (three count at most). The smith's own hammer is seen, not timed. */
const TRADE_RATE: Record<Trade, number> = { hammer: 0.4, saw: 0.16, scrape: 0.16, brew: 0.3, chisel: 0.18, pestle: 0.17, keys: 0.04, pot: 0.22 };
/** The bell: three slow strokes. */
export const BELL_STROKES = 3;
const BELL_GAP = 2.9;

const LAYERS = ['water', 'forge', 'inn'] as const;
type LayerKey = (typeof LAYERS)[number];
interface Layer {
  gain: Aim;
  hz: Aim;
  pan: Aim | null;
  srcs: AudioScheduledSourceNode[];
  end: AudioNode;
  /** The context's time its gain went to 0 (-1 while it sounds). */
  quiet: number;
}
interface Channel {
  lp: BiquadFilterNode;
  pan: AudioParam | null;
}
interface Graph {
  ctx: AudioContext;
  out: GainNode;
  outAim: Aim;
  layers: Record<LayerKey, Layer | null>;
  chans: Record<Pool, Channel[]>;
}

/** A chance per second spent as a countdown: true when it is due. Mostly as random as chance, now and then a long pause. */
export class Pace {
  private left = Pace.next();
  private static next(): number {
    const e = -Math.log(1 - Math.random() * 0.98);
    return Math.random() < 0.18 ? e + 2.5 : 0.25 + 0.6 * e;
  }
  due(chance: number): boolean {
    if (!(chance > 0)) return false;
    this.left -= chance;
    if (this.left > 0) return false;
    this.left = Pace.next();
    return true;
  }
}

/** A tree's own bird: how it sings, and how high (Hz). The same tree always has the same. */
export function songOf(tree: number): { kind: 0 | 1 | 2 | 3; hz: number } {
  return { kind: ((tree * 3 + 1) % 4) as 0 | 1 | 2 | 3, hz: 1900 + ((tree * 397) % 1000) };
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class TownSound {
  /** "Ambient sounds of the land". */
  enabled = true;
  private hidden = false;
  private gr: Graph | null = null;
  private white: AudioBuffer | null = null;
  private whiteOf: AudioContext | null = null;
  private caps = { anvil: new VoiceCap(TOWN_CAPS.anvil), bird: new VoiceCap(TOWN_CAPS.bird), bell: new VoiceCap(TOWN_CAPS.bell), small: new VoiceCap(TOWN_CAPS.small) };
  private made: AudioScheduledSourceNode[] = [];
  private pace = {
    trade: Object.fromEntries(TRADES.map((k) => [k, new Pace()])) as Record<Trade, Pace>,
    cup: new Pace(), pop: new Pace(), drop: new Pace(), bird: new Pace(), cricket: new Pace(), creak: new Pace(),
  };
  // Hilde's hammer: up again since the last blow, blows left in this heat (below 0: the swings she lets it rest)
  private up = false;
  private heat = 6;
  /** The context's time the town was last in earshot. */
  private heard = 0;
  private spare: Spot = { v: 0, hz: 300, pan: 0 };
  /** Sounds started so far, by kind (tests, debugging: `__realm.town`). */
  readonly played: Record<string, number> = {};
  stopped = 0;

  /** Each layer's target gain, and `out`. */
  levels(): Record<'out' | LayerKey, number> {
    const l = this.gr?.layers;
    return { out: this.gr?.outAim.v ?? 0, water: l?.water?.gain.v ?? 0, forge: l?.forge?.gain.v ?? 0, inn: l?.inn?.gain.v ?? 0 };
  }
  /** Is anything of it built, and the strokes sounding at `t`. */
  get built(): boolean {
    return !!this.gr;
  }
  busy(t: number): number {
    return POOLS.reduce((n, k) => n + this.caps[k].busy(t), 0);
  }

  setHidden(h: boolean, out: Out | null) {
    this.hidden = h;
    if (h && this.gr && out) aim(this.gr.outAim, 0, out.ctx.currentTime, 0.2);
  }

  /** Each frame: `ear` from scanTown, `wind` the gusts' strength, `out` the effects' output (null: sound off). */
  update(dt: number, ear: TownEar, wind: number, out: Out | null) {
    if (!this.gr && !ear.on) return;
    const on = !!out && this.enabled && !this.hidden && ear.on;
    if (!on) {
      // (what is not heard now is not heard late)
      ear.ring = false;
      ear.lit.length = 0;
    }
    if (!this.gr) {
      if (!on || !out) return;
      this.gr = this.build(out);
    }
    const gr = this.gr;
    const t = gr.ctx.currentTime;
    aim(gr.outAim, on ? 1 : 0, t, on ? 0.5 : 0.3);
    this.layer(gr, 'water', on ? TOWN_LEVEL.water * ear.water.v * (ear.rain ? 1.5 : 1) : 0, ear.water, t);
    this.layer(gr, 'forge', on ? TOWN_LEVEL.forge * ear.forge.v : 0, ear.forge, t);
    this.layer(gr, 'inn', on ? TOWN_LEVEL.inn * ear.inn.v * ear.supper * fullness(ear.guests, INN_FULL) : 0, ear.inn, t);
    if (on) {
      this.heard = t;
      this.strokes(gr, ear, wind, Math.min(dt, 0.1));
    } else if (t - this.heard >= IDLE_STOP + 2 && LAYERS.every((k) => !gr.layers[k])) {
      gr.out.disconnect();
      this.gr = null;
      this.stopped++;
    }
  }

  // ------------------------------------------------------------ what is due
  private strokes(gr: Graph, ear: TownEar, wind: number, dt: number) {
    const P = this.pace;
    for (const k of TRADES) {
      const j = ear.jobs[k];
      if (j.n && P.trade[k].due(TRADE_RATE[k] * Math.min(3, j.n) * dt)) this.trade(gr, k, j);
    }
    if (ear.smith) this.smith(gr, ear.smith.swing, ear.jobs.hammer.at);
    if (ear.forge.v > 0 && P.pop.due(1.1 * dt)) this.pop(gr, ear.forge);
    if (ear.inn.v > 0 && P.cup.due(0.09 * Math.min(6, ear.guests) * ear.supper * dt)) this.cup(gr, ear.inn);
    if (ear.water.v > 0 && P.drop.due((ear.rain ? 2.2 : 1.3) * dt)) this.drop(gr, ear.water);
    if (ear.gate.v > 0 && P.creak.due(ear.creak * (0.4 + 2.5 * gust(wind)) * dt)) this.creak(gr, ear.gate);
    if (ear.town && ear.inside) {
      if (P.bird.due(birdRate(ear.phase, ear.rain, ear.snow) * dt)) this.bird(gr, ear, ear.town.plan);
      if (ear.green.v > 0 && !ear.rain && !ear.snow && P.cricket.due(0.6 * Math.max(0, ear.night - 0.3) * dt)) this.cricket(gr, ear.green);
    }
    if (ear.ring) {
      ear.ring = false;
      const at = ear.town && thingsOf(ear.town.plan).bell;
      if (at) this.bell(gr, hearAt(ear, at[0] + 0.5, at[1] + 0.5, REACH.bell, this.spare));
    }
    if (ear.lit.length) {
      let after = 0;
      for (const i of ear.lit) {
        const l = ear.town!.plan.lamps[i];
        if (this.lamp(gr, hearAt(ear, l[0] + 0.5, l[1] + 0.5, REACH.lamp, this.spare), after)) after += rnd(0.25, 0.6);
      }
      ear.lit.length = 0;
    }
  }

  /** Hilde's hammer falls when the one in her hand does: a heat of six to eleven blows, then a few that only rest on the anvil. */
  private smith(gr: Graph, swing: number, s: Spot) {
    if (swing < 0.3) this.up = true;
    if (!this.up || swing < 0.93) return;
    this.up = false;
    if (this.heat === 0) this.heat = -3 - Math.floor(Math.random() * 5);
    if (this.heat > 0) this.anvil(gr, s, this.heat-- % 4 === 1 ? 0.45 : rnd(0.85, 1), 1180);
    else {
      if (Math.random() < 0.5) this.anvil(gr, s, 0.16, 1180);
      if (++this.heat === 0) this.heat = 6 + Math.floor(Math.random() * 6);
    }
  }

  // ------------------------------------------------------------ graph
  private build(out: Out): Graph {
    const { ctx } = out;
    const o = ctx.createGain();
    o.gain.value = 0;
    o.connect(out.master);
    if (this.whiteOf !== ctx || !this.white) {
      // three seconds of noise, its end faded into its start (no click where a loop comes round)
      const len = Math.floor(ctx.sampleRate * 3);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const fade = Math.floor(ctx.sampleRate * 0.1);
      for (let i = 0; i < fade; i++) d[len - fade + i] = d[len - fade + i] * Math.sqrt(1 - i / fade) + d[i] * Math.sqrt(i / fade);
      this.white = buf;
      this.whiteOf = ctx;
      for (const k of POOLS) this.caps[k] = new VoiceCap(TOWN_CAPS[k]);
    }
    const chans = {} as Record<Pool, Channel[]>;
    for (const k of POOLS)
      chans[k] = Array.from({ length: TOWN_CAPS[k] }, () => {
        const lp = filter(ctx, 'lowpass', 3000, 0.5);
        return { lp, pan: this.panned(ctx, lp, o).pan };
      });
    return { ctx, out: o, outAim: { p: o.gain, v: 0 }, layers: { water: null, forge: null, inn: null }, chans };
  }

  private panned(ctx: AudioContext, from: AudioNode, to: AudioNode): { end: AudioNode; pan: AudioParam | null } {
    if (typeof ctx.createStereoPanner !== 'function') {
      from.connect(to);
      return { end: from, pan: null };
    }
    const p = ctx.createStereoPanner();
    from.connect(p).connect(to);
    return { end: p, pan: p.pan };
  }

  private layer(gr: Graph, k: LayerKey, v: number, s: Spot, t: number) {
    let l = gr.layers[k];
    if (v < 2e-4) v = 0;
    if (!l) {
      if (!v) return;
      const g = gr.ctx.createGain();
      g.gain.value = 0;
      const lp = filter(gr.ctx, 'lowpass', s.hz, 0.5);
      this[k](gr.ctx).connect(lp).connect(g);
      const { end, pan } = this.panned(gr.ctx, g, gr.out);
      if (pan) pan.value = s.pan;
      l = gr.layers[k] = { gain: { p: g.gain, v: 0 }, hz: { p: lp.frequency, v: s.hz }, pan: pan && { p: pan, v: s.pan }, srcs: this.made, end, quiet: -1 };
      this.made = [];
    }
    aim(l.gain, v, t, 0.6, v ? 2e-4 : 1e-9);
    if (v) {
      l.quiet = -1;
      aim(l.hz, s.hz, t, 0.5, 20);
      if (l.pan) aim(l.pan, s.pan, t, 0.4, 0.01);
      return;
    }
    if (l.quiet < 0) l.quiet = t;
    else if (t - l.quiet >= IDLE_STOP) {
      for (const n of l.srcs) n.stop();
      l.end.disconnect();
      gr.layers[k] = null;
      this.stopped++;
    }
  }

  private loop(ctx: AudioContext, rate: number): AudioBufferSourceNode {
    const s = ctx.createBufferSource();
    s.buffer = this.white;
    s.loop = true;
    s.loopStart = 0.1;
    s.playbackRate.value = rate;
    s.start(ctx.currentTime, 0.1 + Math.random() * 2.5);
    this.made.push(s);
    return s;
  }
  private times(ctx: AudioContext, v: number): GainNode {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  }
  private lfo(ctx: AudioContext, hz: number, depth: number, p: AudioParam) {
    const o = ctx.createOscillator();
    o.frequency.value = hz;
    o.connect(this.times(ctx, depth)).connect(p);
    o.start();
    this.made.push(o);
  }

  /** The Rinse: two threads of noise, a low one that wanders and a bright one that gurgles, at two speeds so no loop is heard. */
  private water(ctx: AudioContext): AudioNode {
    const mix = this.times(ctx, 1);
    const low = filter(ctx, 'bandpass', 640, 1.1);
    this.lfo(ctx, 0.17, 170, low.frequency);
    this.loop(ctx, 0.77).connect(low).connect(this.times(ctx, 0.8)).connect(mix);
    const high = filter(ctx, 'bandpass', 1750, 2.2);
    this.lfo(ctx, 0.43, 380, high.frequency);
    const g = this.times(ctx, 0.4);
    this.lfo(ctx, 2.3, 0.13, g.gain);
    this.lfo(ctx, 3.7, 0.1, g.gain);
    this.loop(ctx, 1).connect(high).connect(g).connect(mix);
    return mix;
  }

  /** The forge's fire: a low roar and a breath of air on top, both rising and falling with the bellows. */
  private forge(ctx: AudioContext): AudioNode {
    const mix = this.times(ctx, 0.75);
    this.lfo(ctx, 0.29, 0.25, mix.gain);
    this.lfo(ctx, 0.071, 0.12, mix.gain);
    const src = this.loop(ctx, 0.61);
    src.connect(filter(ctx, 'lowpass', 210, 0.8)).connect(this.times(ctx, 1.8)).connect(mix);
    const air = this.times(ctx, 0.12);
    this.lfo(ctx, 0.29, 0.1, air.gain);
    src.connect(filter(ctx, 'bandpass', 900, 0.8)).connect(air).connect(mix);
    return mix;
  }

  /** The Hearth's room, heard through its wall: many voices with no words, warm and dull. */
  private inn(ctx: AudioContext): AudioNode {
    const am = this.times(ctx, 0.75);
    this.lfo(ctx, 3.1, 0.14, am.gain);
    this.lfo(ctx, 0.23, 0.12, am.gain);
    const vowel = filter(ctx, 'peaking', 560, 2, 9);
    this.lfo(ctx, 0.47, 170, vowel.frequency);
    this.loop(ctx, 0.83).connect(filter(ctx, 'bandpass', 380, 0.9)).connect(vowel).connect(filter(ctx, 'lowpass', 850, 0.6)).connect(am);
    return am;
  }

  // ------------------------------------------------------------ strokes
  /** A free channel for a sound heard as `s`, or null: too faint, or all are busy. */
  private at(gr: Graph, pool: Pool, s: Spot, dur: number, kind: string, after = 0): { to: AudioNode; t: number } | null {
    if (s.v < 0.012) return null;
    const t = gr.ctx.currentTime + 0.01 + after;
    const i = this.caps[pool].take(t, dur + 0.05);
    if (i < 0) return null;
    const c = gr.chans[pool][i];
    c.lp.frequency.setValueAtTime(s.hz, t);
    c.pan?.setValueAtTime(s.pan, t);
    this.played[kind] = (this.played[kind] ?? 0) + 1;
    return { to: c.lp, t };
  }

  /** An anvil: two partials that do not agree, the thud of the block under them, and sometimes the hammer's little bounce. */
  private anvil(gr: Graph, s: Spot, force: number, hz: number) {
    const c = this.at(gr, 'anvil', s, 0.75, 'hammer');
    if (!c) return;
    const v = TOWN_LEVEL.hammer * s.v * force;
    const { ctx } = gr;
    const f = hz * rnd(0.988, 1.012);
    const blow = (t: number, v: number) => {
      tone(ctx, c.to, 'sine', f, f * 0.998, t, 0.5, v * 0.55, 0.002);
      tone(ctx, c.to, 'sine', f * 2.71, f * 2.7, t, 0.2, v * 0.2 * force, 0.002);
      tone(ctx, c.to, 'sine', 185, 105, t, 0.08, v * 0.8, 0.003);
      burst(ctx, this.white!, c.to, t, 0.025, v * 0.45, 'bandpass', 2300, 0.002);
    };
    blow(c.t, v);
    if (force > 0.4 && Math.random() < 0.3) blow(c.t + rnd(0.13, 0.18), v * 0.3);
  }

  private trade(gr: Graph, k: Trade, j: Job) {
    const s = j.at;
    if (k === 'hammer') return this.anvil(gr, s, rnd(0.55, 0.85), 1040);
    const { ctx } = gr;
    const w = this.white!;
    const vol = TOWN_LEVEL[k] * s.v;
    const n = { saw: 4, scrape: 2, brew: 5, chisel: 4, pestle: 3, keys: 4, pot: 4 }[k] + Math.floor(Math.random() * 3);
    const gap = { saw: 0.36, scrape: 0.7, brew: 0.09, chisel: 0.29, pestle: 0.42, keys: 0.075, pot: 0.13 }[k];
    const c = this.at(gr, 'small', s, n * gap * 1.1 + 0.5, k);
    if (!c) return;
    let t = c.t;
    for (let i = 0; i < n; i++) {
      const j = rnd(0.93, 1.07);
      const u = vol * rnd(0.7, 1);
      // there and back, through wood
      if (k === 'saw') burst(ctx, w, c.to, t, 0.3, u, 'bandpass', (i & 1 ? 1050 : 1400) * j, 0.09, 1.6);
      // a blade down a wet hide
      else if (k === 'scrape') burst(ctx, w, c.to, t, 0.55, u, 'bandpass', 620 * j, 0.22, 0.9);
      else if (k === 'brew') tone(ctx, c.to, 'sine', 330 * j * (1 + 0.15 * (i % 3)), 540 * j, t, 0.06, u, 0.012);
      else if (k === 'pot') tone(ctx, c.to, 'sine', 170 * j, 290 * j, t, 0.09, u, 0.015);
      else if (k === 'chisel') {
        burst(ctx, w, c.to, t, 0.03, u, 'bandpass', 2100 * j, 0.002, 2);
        tone(ctx, c.to, 'triangle', 790 * j, 760 * j, t, 0.05, u * 0.6, 0.002);
      } else if (k === 'pestle') {
        burst(ctx, w, c.to, t, 0.34, u, 'bandpass', 1500 * j, 0.14, 1.4);
        if (i === 0) tone(ctx, c.to, 'triangle', 640 * j, 600 * j, t, 0.06, u * 0.7, 0.003);
      } else tone(ctx, c.to, 'sine', rnd(2300, 3700), 2300, t, 0.08, u, 0.003);
      t += gap * rnd(0.85, 1.1);
    }
    // a lock tried: the bolt answers
    if (k === 'keys' && j.n > 1) {
      tone(ctx, c.to, 'triangle', 230, 170, t + 0.1, 0.07, vol * 3, 0.003);
      burst(ctx, w, c.to, t + 0.1, 0.04, vol * 1.5, 'bandpass', 900, 0.002);
    }
  }

  /** The fire spits. */
  private pop(gr: Graph, s: Spot) {
    const c = this.at(gr, 'small', s, 0.16, 'pop');
    if (!c) return;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) burst(gr.ctx, this.white!, c.to, c.t + i * rnd(0.025, 0.05), 0.022, TOWN_LEVEL.pop * s.v * rnd(0.5, 1), 'highpass', rnd(1800, 3000), 0.002);
  }

  /** Two cups, or a cup set down. */
  private cup(gr: Graph, s: Spot) {
    const c = this.at(gr, 'small', s, 0.25, 'cup');
    if (!c) return;
    const v = TOWN_LEVEL.cup * s.v;
    const f = rnd(1250, 1900);
    tone(gr.ctx, c.to, 'triangle', f, f * 0.99, c.t, 0.1, v, 0.003);
    if (Math.random() < 0.5) tone(gr.ctx, c.to, 'triangle', f * 1.27, f * 1.26, c.t + rnd(0.02, 0.09), 0.09, v * 0.7, 0.003);
    else tone(gr.ctx, c.to, 'sine', 210, 150, c.t, 0.08, v * 1.6, 0.004);
  }

  /** A drop falling back into the Rinse. */
  private drop(gr: Graph, s: Spot) {
    const c = this.at(gr, 'small', s, 0.1, 'drop');
    if (!c) return;
    const f = rnd(620, 1250);
    tone(gr.ctx, c.to, 'sine', f, f * rnd(1.25, 1.6), c.t, 0.055, TOWN_LEVEL.drop * s.v * rnd(0.4, 1), 0.006);
  }

  private bird(gr: Graph, ear: TownEar, plan: TownPlan) {
    const { trees } = thingsOf(plan);
    if (!trees.length) return;
    const i = Math.floor(Math.random() * trees.length);
    const s = hearAt(ear, trees[i][0] + 0.5, trees[i][1] + 0.5, REACH.bird, this.spare);
    const { kind, hz } = songOf(i);
    const n = [2, 6, 2, 3][kind] + Math.floor(Math.random() * [2, 5, 3, 4][kind]);
    const gap = [0.25, 0.062, 0.21, 0.095][kind];
    const c = this.at(gr, 'bird', s, n * gap * 1.1 + 0.3, 'bird');
    if (!c) return;
    const f = hz * rnd(0.97, 1.03);
    const v = TOWN_LEVEL.bird * s.v * rnd(0.6, 1);
    let t = c.t;
    for (let k = 0; k < n; k++) {
      // a slow falling whistle; a trill; two notes, high and low; a chatter of chirps
      if (kind === 0) tone(gr.ctx, c.to, 'sine', f * (1.2 - 0.12 * k), f * (0.98 - 0.12 * k), t, 0.2, v, 0.03);
      else if (kind === 1) tone(gr.ctx, c.to, 'sine', f * (k & 1 ? 1.12 : 1), f * (k & 1 ? 1.12 : 1), t, 0.05, v * (0.5 + (0.5 * k) / n), 0.01);
      else if (kind === 2) tone(gr.ctx, c.to, 'sine', f * (k & 1 ? 1 : 1.25), f * (k & 1 ? 0.98 : 1.25), t, 0.17, v, 0.025);
      else tone(gr.ctx, c.to, 'sine', f * 0.95, f * rnd(1.15, 1.3), t, 0.055, v * 0.9, 0.012);
      t += gap * rnd(0.92, 1.1);
    }
  }

  private cricket(gr: Graph, s: Spot) {
    const c = this.at(gr, 'small', s, 0.2, 'cricket');
    if (!c) return;
    const f = rnd(3500, 3900);
    const n = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) tone(gr.ctx, c.to, 'sine', f, f * 0.99, c.t + i * 0.038, 0.026, TOWN_LEVEL.cricket * s.v, 0.006);
  }

  /** A lamp catches: the striker's tick, then a soft breath of flame. */
  private lamp(gr: Graph, s: Spot, after: number): boolean {
    const c = this.at(gr, 'small', s, 0.55, 'lamp', after);
    if (!c) return false;
    const v = TOWN_LEVEL.lamp * s.v;
    burst(gr.ctx, this.white!, c.to, c.t, 0.03, v * 0.5, 'bandpass', 2600, 0.003);
    burst(gr.ctx, this.white!, c.to, c.t + 0.14, 0.36, v, 'lowpass', rnd(650, 900), 0.07);
    return true;
  }

  /** The leaf on its bad hinge: a low rasp that slides and catches, and now and then the wood coming to rest. */
  private creak(gr: Graph, s: Spot) {
    const long = rnd(0.7, 1.3);
    const c = this.at(gr, 'small', s, long + 0.25, 'creak');
    if (!c) return;
    const { ctx } = gr;
    const v = TOWN_LEVEL.creak * s.v;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const f = rnd(62, 88);
    o.frequency.setValueAtTime(f, c.t);
    o.frequency.linearRampToValueAtTime(f * rnd(1.3, 1.7), c.t + long * 0.45);
    o.frequency.linearRampToValueAtTime(f * 0.8, c.t + long);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, c.t);
    g.gain.exponentialRampToValueAtTime(Math.max(2e-4, v), c.t + long * 0.35);
    g.gain.exponentialRampToValueAtTime(Math.max(2e-4, v * 0.3), c.t + long * 0.6);
    g.gain.exponentialRampToValueAtTime(Math.max(2e-4, v * 0.7), c.t + long * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, c.t + long);
    o.connect(filter(ctx, 'bandpass', rnd(620, 820), 5)).connect(g).connect(c.to);
    o.start(c.t);
    o.stop(c.t + long + 0.02);
    if (Math.random() < 0.4) tone(ctx, c.to, 'triangle', 105, 70, c.t + long, 0.16, v * 0.8, 0.004);
  }

  /**
   * The dusk bell, three slow strokes: a bronze bell's partials a little flat, soft at the blow and short in the ring (its
   * clapper is muffled), two of them a hair apart, so that it beats: it sounds tired, no more.
   */
  private bell(gr: Graph, s: Spot) {
    const c = this.at(gr, 'bell', s, BELL_STROKES * BELL_GAP + 4, 'bell');
    if (!c) return;
    c.t += 0.05;
    const { ctx } = gr;
    const f = 254;
    for (let i = 0; i < BELL_STROKES; i++) {
      const t = c.t + i * BELL_GAP * rnd(0.98, 1.03);
      const v = TOWN_LEVEL.bell * s.v * [1, 0.85, 0.92][i % 3];
      tone(ctx, c.to, 'sine', f * 0.5, f * 0.5, t, 3.6, v * 0.35, 0.03);
      tone(ctx, c.to, 'sine', f, f, t, 2.6, v * 0.4, 0.012);
      tone(ctx, c.to, 'sine', f * 1.007, f * 1.007, t, 2.4, v * 0.3, 0.012);
      tone(ctx, c.to, 'sine', f * 1.183, f * 1.183, t, 1.7, v * 0.3, 0.01);
      tone(ctx, c.to, 'sine', f * 1.506, f * 1.506, t, 1.1, v * 0.16, 0.01);
      tone(ctx, c.to, 'sine', f * 1.97, f * 1.965, t, 1.2, v * 0.24, 0.008);
      burst(ctx, this.white!, c.to, t, 0.07, v * 0.4, 'lowpass', 420, 0.006);
    }
  }
}

export const townSound = new TownSound();
