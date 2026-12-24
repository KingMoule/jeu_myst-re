/**
 * What the placed sounds share (townsound.ts, wildsound.ts, warnings.ts): each sound has its place, a low-pass for the
 * air and the walls between, then a pan. A few long layers, built when first heard and taken down IDLE_STOP seconds after
 * they fell silent, and a fixed number of channels a pool that the strokes share, so no more than that sound at once.
 * With nothing due a frame touches no node, and out of earshot the whole graph goes. Its chances are cosmetic
 * (Math.random), never the game's.
 */
import { IDLE_STOP } from './scene';
import { VoiceCap, aim, filter, slow, throng, type Aim, type Out, type Rank } from './synth';

/** Seconds a channel is turned to its next sound before it begins. */
const EARLY = 0.006;

/** A thing as it is heard from here: loudness 0..1, how bright what arrives still is (low-pass, Hz), left or right. */
export interface Spot {
  v: number;
  hz: number;
  pan: number;
}
export const spot = (): Spot => ({ v: 0, hz: 300, pan: 0 });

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
export interface Graph<L extends string, P extends string> {
  ctx: AudioContext;
  out: GainNode;
  outAim: Aim;
  layers: Record<L, Layer | null>;
  chans: Record<P, Channel[]>;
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

/** Three seconds of noise a context, its end faded into its start (no click where a loop comes round). */
const NOISE = new WeakMap<AudioContext, AudioBuffer>();
function noiseOf(ctx: AudioContext): AudioBuffer {
  let buf = NOISE.get(ctx);
  if (buf) return buf;
  const len = Math.floor(ctx.sampleRate * 3);
  buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const fade = Math.floor(ctx.sampleRate * 0.1);
  for (let i = 0; i < fade; i++) d[len - fade + i] = d[len - fade + i] * Math.sqrt(1 - i / fade) + d[i] * Math.sqrt(i / fade);
  NOISE.set(ctx, buf);
  return buf;
}

export abstract class PlacedSound<L extends string, P extends string> {
  /** "Ambient sounds of the land". */
  enabled = true;
  /** Sounds started so far, by kind (tests, debugging: `__realm`). */
  readonly played: Record<string, number> = {};
  /** Layers and graphs taken down after a silence. */
  stopped = 0;
  protected gr: Graph<L, P> | null = null;
  protected white: AudioBuffer | null = null;
  private hidden = false;
  private readonly pools: P[];
  private caps!: Record<P, VoiceCap>;
  private made: AudioScheduledSourceNode[] = [];
  /** The context's time there was last something to hear. */
  private heard = 0;

  constructor(
    private readonly keys: readonly L[],
    private readonly room: Readonly<Record<P, number>>,
    /** What each pool is worth on a phone (synth.ts `Throng`): `small` when not said. */
    private readonly worth: Partial<Record<P, Rank>> = {},
  ) {
    this.pools = Object.keys(room) as P[];
    this.free();
  }

  /** The endless source of a layer. */
  protected abstract make(k: L, ctx: AudioContext): AudioNode;

  /** Each layer's target gain, and `out`. */
  levels(): Record<'out' | L, number> {
    const l = { out: this.gr?.outAim.v ?? 0 } as Record<'out' | L, number>;
    for (const k of this.keys) (l as Record<string, number>)[k] = this.gr?.layers[k]?.gain.v ?? 0;
    return l;
  }
  /** Is anything of it built, and the strokes sounding at `t`. */
  get built(): boolean {
    return !!this.gr;
  }
  busy(t: number): number {
    return this.pools.reduce((n, k) => n + this.caps[k].busy(t), 0);
  }

  setHidden(h: boolean, out: Out | null) {
    this.hidden = h;
    if (h && this.gr && out) aim(this.gr.outAim, 0, out.ctx.currentTime, 0.2);
  }

  /** Each frame, first: may it sound (`out` null: sound off; `near`: there is something to hear)? Builds the graph when it may. `tau`: how fast it comes. */
  protected begin(out: Out | null, near: boolean, level = 1, tau = 0.5): boolean {
    const on = !!out && this.enabled && !this.hidden && near;
    if (!this.gr && on) this.gr = this.build(out);
    if (!this.gr) return false;
    const t = this.gr.ctx.currentTime;
    aim(this.gr.outAim, on ? level : 0, t, on ? tau : 0.3);
    if (on) this.heard = t;
    return on;
  }
  /** Each frame it may not sound, last: the graph goes once its layers have. */
  protected rest() {
    const gr = this.gr;
    if (!gr || gr.ctx.currentTime - this.heard < IDLE_STOP + 2 || this.keys.some((k) => gr.layers[k])) return;
    gr.out.disconnect();
    this.gr = null;
    this.stopped++;
  }

  // ------------------------------------------------------------ graph
  private free() {
    this.caps = {} as Record<P, VoiceCap>;
    for (const k of this.pools) this.caps[k] = new VoiceCap(this.room[k]);
  }

  private build(out: Out): Graph<L, P> {
    const { ctx } = out;
    const o = ctx.createGain();
    o.gain.value = 0;
    o.connect(out.master);
    const white = noiseOf(ctx);
    // (another context: another clock)
    if (this.white !== white) (this.white = white), this.free();
    const chans = {} as Record<P, Channel[]>;
    for (const k of this.pools) chans[k] = Array.from({ length: this.room[k] }, () => this.channel(ctx, o));
    const layers = {} as Record<L, Layer | null>;
    for (const k of this.keys) layers[k] = null;
    return { ctx, out: o, outAim: { p: o.gain, v: 0 }, layers, chans };
  }

  private channel(ctx: AudioContext, to: AudioNode): Channel {
    const lp = filter(ctx, 'lowpass', 3000, 0.5);
    return { lp, pan: this.panned(ctx, lp, to).pan };
  }

  private panned(ctx: AudioContext, from: AudioNode, to: AudioNode): { end: AudioNode; pan: AudioParam | null } {
    if (typeof ctx.createStereoPanner !== 'function') {
      from.connect(to);
      return { end: from, pan: null };
    }
    const p = ctx.createStereoPanner();
    from.connect(p).connect(to);
    return { end: p, pan: slow(p.pan) };
  }

  /** Each frame: a layer's loudness and place (built when first heard). */
  protected layer(k: L, v: number, s: Spot) {
    const gr = this.gr!;
    const t = gr.ctx.currentTime;
    let l = gr.layers[k];
    if (v < 2e-4) v = 0;
    if (!l) {
      if (!v) return;
      const g = gr.ctx.createGain();
      slow(g.gain).value = 0;
      const lp = filter(gr.ctx, 'lowpass', s.hz, 0.5);
      this.make(k, gr.ctx).connect(lp).connect(g);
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

  protected loop(ctx: AudioContext, rate: number): AudioBufferSourceNode {
    const s = ctx.createBufferSource();
    s.buffer = this.white;
    s.loop = true;
    s.loopStart = 0.1;
    s.playbackRate.value = rate;
    s.start(ctx.currentTime, 0.1 + Math.random() * 2.5);
    this.made.push(s);
    return s;
  }
  protected times(ctx: AudioContext, v: number): GainNode {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  }
  /** A slow sine moving `p` by +-`depth`, begun `late` seconds from now (so two of one pace follow each other). */
  protected lfo(ctx: AudioContext, hz: number, depth: number, p: AudioParam, late = 0) {
    const o = ctx.createOscillator();
    o.frequency.value = hz;
    o.connect(this.times(ctx, depth)).connect(p);
    o.start(ctx.currentTime + late);
    this.made.push(o);
  }

  /** A free channel (the `i`th of its pool) for a sound heard as `s`, or null: too faint, or all are busy. */
  protected at(pool: P, s: Spot, dur: number, kind: string, after = 0): { to: AudioNode; t: number; i: number } | null {
    if (s.v < 0.012) return null;
    const gr = this.gr!;
    const t = gr.ctx.currentTime + 0.01 + after;
    const i = this.caps[pool].take(t, dur + 0.05);
    if (i < 0) return null;
    if (!throng.take(gr.ctx, this.worth[pool] ?? 'small', t, dur)) return this.caps[pool].free(i), null;
    const c = gr.chans[pool][i];
    // (a block of samples early: both are in place when the sound begins)
    c.lp.frequency.setValueAtTime(s.hz, Math.max(0, t - EARLY));
    c.pan?.setValueAtTime(s.pan, Math.max(0, t - EARLY));
    this.played[kind] = (this.played[kind] ?? 0) + 1;
    return { to: c.lp, t, i };
  }

  /** Does anything of that pool sound now? */
  protected sounding(pool: P): boolean {
    return this.caps[pool].busy(this.gr!.ctx.currentTime) > 0;
  }

  /** Channel `i` is free again before its sound is over: what dies away on it keeps its place, the next one gets a new one. */
  protected release(pool: P, i: number) {
    const gr = this.gr!;
    this.caps[pool].free(i);
    gr.chans[pool][i] = this.channel(gr.ctx, gr.out);
  }
}
