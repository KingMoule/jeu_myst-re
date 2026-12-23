/**
 * The sounds of the open lands (procedural WebAudio, no files), from what wildear.ts says is there: a river that runs, a
 * sea that breaks, the leaves in the gusts the trees bend in, still water lapping, and now and then a voice from where
 * it stands: birds in the trees, a pecker on a trunk, larks over the heath, gulls, crickets, frogs that answer one
 * another, an owl, a heron over the reeds at night, the wind in old stones.
 * Three long layers and six channels at most (placed.ts, `WILD_CAPS`). Follows "Ambient sounds of the land"; steps back
 * while a creature gives warning (warnings.ts).
 */
import { CRICKET_SECS, chirp, phraseOf, sing, songOf } from './calls';
import { Pace, PlacedSound, spot } from './placed';
import { gust } from './scene';
import { burst, filter, rnd, tone, type Out } from './synth';
import { birdRate, heard } from './townear';
import { WILD_REACH, type Perch, type Perches, type WildEar } from './wildear';

/** Loudness of each sound where it stands (the master volume, 0.6 at first, comes on top). */
export const WILD_LEVEL = {
  river: 0.06, sea: 0.075, leaves: 0.03,
  lap: 0.045, drop: 0.012, bird: 0.02, lark: 0.011, knock: 0.028, gull: 0.013, cricket: 0.011, frog: 0.02, owl: 0.026, heron: 0.035, stones: 0.04,
};
/** Most strokes at once: birds of every kind, and all the rest. */
export const WILD_CAPS = { bird: 2, small: 4 };
/** What is left of the lands while a creature gives warning. */
export const STEP_BACK = 0.45;

const LAYERS = ['river', 'sea', 'leaves'] as const;
type LayerKey = (typeof LAYERS)[number];

/** How loud the leaves are: as thick as the wood is, in a gust far more than in calm air. */
export const leafGain = (trees: number, wind: number): number => Math.sqrt(trees) * (0.12 + 0.88 * gust(wind) ** 1.4);

/** Plays a second of each voice, by the hour, the weather and the ground. */
export const RATES = {
  bird: (e: WildEar) => birdRate(e.phase, e.rain, e.snow) * (0.35 + 0.9 * e.trees),
  knock: (e: WildEar) => (dry(e) && e.trees > 0.45 ? 0.035 * day(e) : 0),
  lark: (e: WildEar) => (dry(e) && e.wet < 0.3 && e.trees < 0.2 ? 0.05 * day(e) * Math.max(0, 1 - 3 * Math.abs(e.open - 0.7)) : 0),
  gull: (e: WildEar) => 0.07 * day(e) * (e.rain ? 0.4 : 1),
  cricket: (e: WildEar) => (dry(e) ? 0.55 * Math.max(0, e.night - 0.3) : 0),
  frog: (e: WildEar) => (e.snow ? 0 : 0.05 + 0.28 * e.night + (e.rain ? 0.1 : 0)),
  owl: (e: WildEar) => (e.rain ? 0 : 0.028 * Math.max(0, e.night - 0.4) * e.trees * 1.6),
  heron: (e: WildEar) => (e.snow || e.wet < 0.35 ? 0 : 0.03 * Math.max(0, e.night - 0.2)),
} satisfies Record<string, (e: WildEar) => number>;
const day = (e: WildEar) => 1 - e.night;
const dry = (e: WildEar) => !e.rain && !e.snow;

export class WildSound extends PlacedSound<LayerKey, keyof typeof WILD_CAPS> {
  private pace = {
    bird: new Pace(), knock: new Pace(), lark: new Pace(), gull: new Pace(), cricket: new Pace(), frog: new Pace(), owl: new Pace(), heron: new Pace(),
    lap: new Pace(), drop: new Pace(), stones: new Pace(),
  };
  private spare = spot();
  /** The leaves: all round, as bright as their kind. */
  private boughs = spot();

  constructor() {
    super(LAYERS, WILD_CAPS);
  }
  protected make(k: LayerKey, ctx: AudioContext): AudioNode {
    return this[k](ctx);
  }

  /** Each frame: `ear` from scanWild, `wind` the gusts' strength, `out` the effects' output (null: sound off), `back`: a warning sounds. */
  update(dt: number, ear: WildEar, wind: number, out: Out | null, back = false) {
    if (!this.gr && !ear.on) return;
    const on = this.begin(out, ear.on, back ? STEP_BACK : 1, back ? 0.12 : 0.5);
    if (!this.gr) return;
    const full = ear.rain ? 1.25 : 1;
    this.layer('river', on ? WILD_LEVEL.river * ear.river.v * full : 0, ear.river);
    this.layer('sea', on ? WILD_LEVEL.sea * ear.sea.v * (0.7 + 0.5 * gust(wind)) : 0, ear.sea);
    // (pines sough lower and darker than leaves; in the Stillwhite the branches are bare or laden)
    this.boughs.hz = Math.round(5200 - 3200 * ear.pines);
    this.layer('leaves', on && ear.wild ? WILD_LEVEL.leaves * leafGain(ear.trees, wind) * (ear.snow ? 0.5 : 1) : 0, this.boughs);
    if (!on) this.rest();
    else if (!back) this.voices(this.gr.ctx, ear, wind, Math.min(dt, 0.1));
  }

  // ------------------------------------------------------------ what is due
  private voices(ctx: AudioContext, ear: WildEar, wind: number, dt: number) {
    const P = this.pace;
    if (ear.still.v > 0 && P.lap.due(0.4 * dt)) this.lap(ctx, ear);
    if (ear.river.v > 0.15 && P.drop.due(1.1 * dt)) this.drop(ctx, ear);
    if (!ear.wild) return;
    const { singers, frogs, grass } = ear;
    if (singers.n) {
      if (P.bird.due(RATES.bird(ear) * dt)) this.bird(ctx, one(singers));
      if (P.knock.due(RATES.knock(ear) * dt)) this.knock(ctx, one(singers));
      if (P.owl.due(RATES.owl(ear) * dt)) this.owl(ctx, one(singers));
    }
    if (grass.n && P.lark.due(RATES.lark(ear) * dt)) this.lark(ctx);
    if (ear.sea.v > 0.02 && P.gull.due(RATES.gull(ear) * dt)) this.gull(ctx, ear);
    if (grass.n && P.cricket.due(RATES.cricket(ear) * dt)) this.cricket(ctx, one(grass));
    if (frogs.n) {
      if (P.frog.due(RATES.frog(ear) * dt)) this.frog(ctx, frogs);
      if (P.heron.due(RATES.heron(ear) * dt)) this.heron(ctx, one(frogs));
    }
    if (ear.stones.v > 0 && P.stones.due(0.3 * gust(wind) * dt)) this.stones(ctx, ear);
  }

  private from(p: Perch, reach: readonly [number, number]) {
    return heard(p.dx, p.dy, reach, 0, this.spare);
  }

  // ------------------------------------------------------------ the layers
  /** A river: the weight of the water, its run over the bed, and a bright gurgle that comes and goes; three speeds, so no loop is heard. */
  private river(ctx: AudioContext): AudioNode {
    const mix = this.times(ctx, 1);
    const run = filter(ctx, 'bandpass', 520, 0.7);
    this.lfo(ctx, 0.13, 110, run.frequency);
    const src = this.loop(ctx, 0.71);
    src.connect(run).connect(this.times(ctx, 0.75)).connect(mix);
    src.connect(filter(ctx, 'lowpass', 230, 0.6)).connect(this.times(ctx, 0.55)).connect(mix);
    const high = filter(ctx, 'bandpass', 1450, 1.8);
    this.lfo(ctx, 0.31, 420, high.frequency);
    const g = this.times(ctx, 0.36);
    this.lfo(ctx, 1.9, 0.1, g.gain);
    this.lfo(ctx, 3.1, 0.08, g.gain);
    this.loop(ctx, 0.93).connect(high).connect(g).connect(mix);
    return mix;
  }

  /** The sea: a low wash that swells on two slow beats which never quite agree, and after each crest the hiss of it drawing back. */
  private sea(ctx: AudioContext): AudioNode {
    const mix = this.times(ctx, 1);
    const wash = this.times(ctx, 0.55);
    this.lfo(ctx, 0.107, 0.3, wash.gain);
    this.lfo(ctx, 0.071, 0.15, wash.gain);
    const src = this.loop(ctx, 0.59);
    src.connect(filter(ctx, 'lowpass', 520, 0.5)).connect(wash).connect(mix);
    const back = this.times(ctx, 0.13);
    this.lfo(ctx, 0.107, 0.09, back.gain, 1.7);
    this.lfo(ctx, 0.071, 0.035, back.gain, 1.7);
    this.loop(ctx, 0.87).connect(filter(ctx, 'bandpass', 2100, 0.6)).connect(back).connect(mix);
    return mix;
  }

  /** Leaves: a bright rustle with a shiver in it, over the lower sough of the boughs. */
  private leaves(ctx: AudioContext): AudioNode {
    const mix = this.times(ctx, 1);
    const src = this.loop(ctx, 1);
    const top = this.times(ctx, 0.5);
    this.lfo(ctx, 0.67, 0.14, top.gain);
    this.lfo(ctx, 2.7, 0.1, top.gain);
    src.connect(filter(ctx, 'bandpass', 3300, 0.6)).connect(top).connect(mix);
    const low = filter(ctx, 'bandpass', 880, 0.8);
    this.lfo(ctx, 0.19, 190, low.frequency);
    src.connect(low).connect(this.times(ctx, 0.7)).connect(mix);
    return mix;
  }

  // ------------------------------------------------------------ the voices
  /** Still water laps at its edge: one soft push, sometimes a lesser one after it. */
  private lap(ctx: AudioContext, ear: WildEar) {
    const c = this.at('small', ear.still, 1.2, 'lap');
    if (!c) return;
    const v = WILD_LEVEL.lap * ear.still.v * rnd(0.6, 1);
    burst(ctx, this.white!, c.to, c.t, 0.6, v, 'lowpass', rnd(420, 620), 0.2);
    if (Math.random() < 0.5) burst(ctx, this.white!, c.to, c.t + 0.45, 0.6, v * 0.5, 'lowpass', 380, 0.25);
  }

  /** The river falls over something. */
  private drop(ctx: AudioContext, ear: WildEar) {
    const c = this.at('small', ear.river, 0.2, 'drop');
    if (!c) return;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const f = rnd(420, 980);
      tone(ctx, c.to, 'sine', f, f * rnd(1.2, 1.6), c.t + i * rnd(0.04, 0.07), 0.06, WILD_LEVEL.drop * ear.river.v * rnd(0.4, 1), 0.008);
    }
  }

  private bird(ctx: AudioContext, p: Perch) {
    const s = this.from(p, WILD_REACH.bird);
    const { kind, hz } = songOf(p.id % 997);
    const { n, secs } = phraseOf(kind);
    const c = this.at('bird', s, secs, 'bird');
    if (c) sing(ctx, c.to, c.t, kind, hz, n, WILD_LEVEL.bird * s.v * rnd(0.6, 1));
  }

  /** A pecker: a roll on a hollow trunk that slows as it dies. */
  private knock(ctx: AudioContext, p: Perch) {
    const s = this.from(p, WILD_REACH.knock);
    const c = this.at('small', s, 0.9, 'knock');
    if (!c) return;
    const f = 620 + (p.id % 7) * 45;
    const n = 7 + Math.floor(Math.random() * 5);
    let t = c.t;
    for (let i = 0; i < n; i++) {
      const v = WILD_LEVEL.knock * s.v * (1 - (0.6 * i) / n);
      tone(ctx, c.to, 'triangle', f, f * 0.9, t, 0.04, v, 0.002);
      t += 0.05 + 0.003 * i;
    }
  }

  /** A lark, high over open ground, never quite where one looks: a long thin ripple of small notes. */
  private lark(ctx: AudioContext) {
    const s = heard(rnd(-20, 20), -rnd(2, 14), WILD_REACH.bird, 0, this.spare);
    const n = 14 + Math.floor(Math.random() * 12);
    const c = this.at('bird', s, n * 0.085 + 0.2, 'lark');
    if (!c) return;
    let f = rnd(2300, 2800);
    let t = c.t;
    for (let i = 0; i < n; i++) {
      f = Math.max(2100, Math.min(3400, f * rnd(0.88, 1.13)));
      const v = WILD_LEVEL.lark * Math.sqrt(s.v) * Math.sin((Math.PI * (i + 1)) / (n + 1));
      tone(ctx, c.to, 'sine', f, f * rnd(0.94, 1.1), t, 0.07, v, 0.014);
      t += rnd(0.06, 0.1);
    }
  }

  /** Gulls over the water: two to four calls that break upward and fall off. */
  private gull(ctx: AudioContext, ear: WildEar) {
    const s = this.spare;
    s.v = Math.sqrt(ear.sea.v);
    s.hz = Math.max(2600, ear.sea.hz);
    s.pan = Math.max(-0.8, Math.min(0.8, ear.sea.pan + rnd(-0.4, 0.4)));
    const n = 2 + Math.floor(Math.random() * 3);
    const c = this.at('bird', s, n * 0.48 + 0.2, 'gull');
    if (!c) return;
    const f = rnd(980, 1240);
    for (let i = 0; i < n; i++) {
      const t = c.t + i * rnd(0.4, 0.48);
      const v = WILD_LEVEL.gull * s.v * (1 - 0.18 * i);
      tone(ctx, c.to, 'triangle', f * 0.82, f * 1.22, t, 0.12, v, 0.03);
      tone(ctx, c.to, 'triangle', f * 1.2, f * 0.86, t + 0.09, 0.27, v, 0.03);
    }
  }

  private cricket(ctx: AudioContext, p: Perch) {
    const s = this.from(p, WILD_REACH.cricket);
    const c = this.at('small', s, CRICKET_SECS, 'cricket');
    if (c) chirp(ctx, c.to, c.t, WILD_LEVEL.cricket * s.v);
  }

  /** A frog, each its own pitch; at times another answers from where it sits. */
  private frog(ctx: AudioContext, all: Perches) {
    const answers = Math.random() < 0.45 ? 2 : 1;
    let after = 0;
    for (let k = 0; k < answers; k++) {
      const p = one(all);
      const s = this.from(p, WILD_REACH.frog);
      const n = 1 + Math.floor(Math.random() * 3);
      const c = this.at('small', s, n * 0.2 + 0.1, 'frog', after);
      after += n * 0.2 + rnd(0.25, 0.7);
      if (!c) continue;
      const f = 210 + (p.id % 11) * 22;
      for (let i = 0; i < n; i++) {
        const t = c.t + i * 0.2;
        // a throat of two notes that rub against each other
        tone(ctx, c.to, 'triangle', f, f * 1.16, t, 0.14, WILD_LEVEL.frog * s.v, 0.025);
        tone(ctx, c.to, 'triangle', f * 1.13, f * 1.3, t, 0.12, WILD_LEVEL.frog * s.v * 0.6, 0.025);
      }
    }
  }

  private owl(ctx: AudioContext, p: Perch) {
    const s = this.from(p, WILD_REACH.owl);
    const c = this.at('bird', s, 1.7, 'owl');
    if (!c) return;
    const f = 360 + (p.id % 5) * 18;
    const v = WILD_LEVEL.owl * s.v;
    tone(ctx, c.to, 'sine', f, f * 0.96, c.t, 0.36, v, 0.07);
    tone(ctx, c.to, 'sine', f * 0.97, f * 1.02, c.t + 0.62, 0.2, v * 0.6, 0.05);
    tone(ctx, c.to, 'sine', f, f * 0.88, c.t + 0.86, 0.75, v, 0.1);
  }

  /** The heron's boom over the reeds at night: two hollow breaths, felt more than heard. */
  private heron(ctx: AudioContext, p: Perch) {
    const s = this.from(p, WILD_REACH.heron);
    const c = this.at('small', s, 1.9, 'heron');
    if (!c) return;
    for (let i = 0; i < 2; i++) {
      const v = WILD_LEVEL.heron * s.v * (i ? 1 : 0.6);
      tone(ctx, c.to, 'sine', 148, 122, c.t + i * 0.85, 0.75, v, 0.16);
      tone(ctx, c.to, 'triangle', 298, 246, c.t + i * 0.85, 0.5, v * 0.25, 0.16);
    }
  }

  /** The wind finds a gap in old stones: a breath with a low note in it. */
  private stones(ctx: AudioContext, ear: WildEar) {
    const long = rnd(1.8, 2.8);
    const c = this.at('small', ear.stones, long, 'stones');
    if (!c) return;
    const f = rnd(210, 270);
    const v = WILD_LEVEL.stones * ear.stones.v;
    burst(ctx, this.white!, c.to, c.t, long, v * 2, 'bandpass', f * 2, long * 0.45, 14);
    tone(ctx, c.to, 'sine', f, f * 0.94, c.t, long, v * 0.35, long * 0.45);
  }
}
const one = (p: Perches): Perch => p.at[Math.floor(Math.random() * p.n)];

export const wildSound = new WildSound();
