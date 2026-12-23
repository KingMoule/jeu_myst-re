/**
 * The sounds of the roads (procedural WebAudio, no files), from what roadear.ts says is there: a caravan's wheels, harness
 * and bell, a fire by the road, the strokes at a work when something is laid on it.
 * All of it is single strokes with rests between (no layer that runs on): a wagon one walks beside for minutes grumbles
 * over its ruts and falls still again. Six channels at most (placed.ts, `ROAD_CAPS`), nothing built while no road is in
 * earshot. Follows "Ambient sounds of the land"; nothing begins while a creature gives warning.
 */
import { Pace, PlacedSound, type Spot } from './placed';
import type { RoadEar } from './roadear';
import { burst, filter, rnd, tone, type Out } from './synth';

/** Loudness of each sound where it stands (the master volume, 0.6 at first, comes on top). */
export const ROAD_LEVEL = { wheels: 0.075, axle: 0.05, hoof: 0.05, harness: 0.009, snort: 0.03, bell: 0.026, crackle: 0.022, flutter: 0.04, settle: 0.04, stone: 0.04, wood: 0.06 };
/** Most at once: the wagon's, its bell, the fire's, a work's. */
export const ROAD_CAPS = { wagon: 2, bell: 1, fire: 2, site: 1 };
/** What is left of it all while a creature gives warning. */
const STEP_BACK = 0.4;

/** Plays a second of each. */
export const ROAD_RATES = {
  wheels: 0.36,
  hoof: 0.6,
  harness: (rolls: boolean) => (rolls ? 0.2 : 0.07),
  /** The bell: often from one that draws near, now and then beside one or as it goes, hardly ever where it stands. */
  bell: (e: Pick<RoadEar, 'rolls' | 'nears'>) => (e.nears ? 0.3 : e.rolls ? 0.09 : 0.025),
  snort: 0.05,
  crackle: 0.75,
  flutter: 0.16,
  settle: 0.03,
};

export class RoadSound extends PlacedSound<never, keyof typeof ROAD_CAPS> {
  private pace = { wheels: new Pace(), hoof: new Pace(), harness: new Pace(), bell: new Pace(), snort: new Pace(), crackle: new Pace(), flutter: new Pace(), settle: new Pace() };

  constructor() {
    super([], ROAD_CAPS, { bell: 'near', site: 'near' });
  }
  protected make(): AudioNode {
    throw new Error('no layers');
  }

  /** Each frame: `ear` from scanRoad, `out` the effects' output (null: sound off), `back`: a warning sounds. */
  update(dt: number, ear: RoadEar, out: Out | null, back = false) {
    if (!this.gr && !ear.on) return;
    const on = this.begin(out, ear.on, back ? STEP_BACK : 1, back ? 0.12 : 0.3);
    if (!on || back) ear.strokes = 0; // (what is not heard now is not heard late)
    if (!this.gr) return;
    if (!on) return this.rest();
    if (back) return;
    const { ctx } = this.gr;
    const P = this.pace;
    const s = Math.min(dt, 0.1);
    if (ear.wheels.v > 0) {
      if (P.wheels.due(ROAD_RATES.wheels * s)) this.wheels(ctx, ear.wheels);
      if (P.hoof.due(ROAD_RATES.hoof * s)) this.hoof(ctx, ear.wheels);
    }
    if (ear.harness.v > 0) {
      if (P.harness.due(ROAD_RATES.harness(ear.rolls) * s)) this.harness(ctx, ear.harness);
      if (!ear.rolls && P.snort.due(ROAD_RATES.snort * s)) this.snort(ctx, ear.harness);
    }
    if (ear.bell.v > 0 && P.bell.due(ROAD_RATES.bell(ear) * s)) this.bell(ctx, ear.bell);
    if (ear.fire.v > 0) {
      if (P.crackle.due(ROAD_RATES.crackle * s)) this.crackle(ctx, ear.fire);
      if (P.flutter.due(ROAD_RATES.flutter * s)) this.flutter(ctx, ear.fire);
      if (P.settle.due(ROAD_RATES.settle * s)) this.settle(ctx, ear.fire);
    }
    if (ear.strokes > 0) {
      this.strokes(ctx, ear.site, ear.strokes, ear.wood);
      ear.strokes = 0;
    }
  }

  // ------------------------------------------------------------ the wagon
  /** The wheels go over a stretch of ruts: a low grumble that swells and dies, grit under the rims, a board that knocks, at times the axle's complaint. */
  private wheels(ctx: AudioContext, s: Spot) {
    const long = rnd(1.5, 2.6);
    const c = this.at('wagon', s, long, 'wheels');
    if (!c) return;
    const w = this.white!;
    const v = ROAD_LEVEL.wheels * s.v * rnd(0.7, 1);
    burst(ctx, w, c.to, c.t, long, v, 'lowpass', rnd(210, 290), long * 0.4);
    burst(ctx, w, c.to, c.t + 0.1, long - 0.2, v * 0.35, 'bandpass', rnd(700, 1000), long * 0.45, 0.8);
    const knocks = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < knocks; i++) {
      const f = rnd(150, 200);
      tone(ctx, c.to, 'triangle', f, f * 0.62, c.t + rnd(0.3, 0.75) * long, 0.1, v * rnd(0.35, 0.7), 0.004);
    }
    if (Math.random() < 0.3) this.axle(ctx, c.to, c.t + 0.25 * long, 0.55 * long, ROAD_LEVEL.axle * s.v);
  }

  /** Dry wood turning in wood: a rough note that slides up and back. */
  private axle(ctx: AudioContext, to: AudioNode, t: number, long: number, v: number) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const f = rnd(105, 135);
    o.frequency.setValueAtTime(f, t);
    o.frequency.linearRampToValueAtTime(f * 1.35, t + long * 0.5);
    o.frequency.linearRampToValueAtTime(f * 0.95, t + long);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(2e-4, v), t + long * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    o.connect(filter(ctx, 'bandpass', rnd(880, 1100), 6)).connect(g).connect(to);
    o.start(t);
    o.stop(t + long + 0.02);
  }

  /** The ox sets its weight down: two soft hooves, the second lighter. */
  private hoof(ctx: AudioContext, s: Spot) {
    const c = this.at('wagon', s, 0.45, 'hoof');
    if (!c) return;
    const v = ROAD_LEVEL.hoof * s.v * rnd(0.65, 1);
    for (let i = 0; i < 2; i++) {
      const t = c.t + i * rnd(0.22, 0.3);
      const k = v * (i ? 0.6 : 1);
      tone(ctx, c.to, 'sine', rnd(120, 140), 68, t, 0.12, k, 0.006);
      burst(ctx, this.white!, c.to, t, 0.06, k * 0.5, 'lowpass', 620, 0.005);
    }
  }

  /** Buckles and a trace chain that shift: a few small rings, never two alike, and leather under them. */
  private harness(ctx: AudioContext, s: Spot) {
    const n = 3 + Math.floor(Math.random() * 3);
    const c = this.at('wagon', s, n * 0.09 + 0.15, 'harness');
    if (!c) return;
    const v = ROAD_LEVEL.harness * s.v;
    let t = c.t;
    for (let i = 0; i < n; i++) {
      const f = rnd(1900, 3000);
      tone(ctx, c.to, 'sine', f, f * 0.995, t, 0.07, v * rnd(0.4, 1), 0.003);
      t += rnd(0.04, 0.1);
    }
    burst(ctx, this.white!, c.to, c.t, 0.16, v * 1.3, 'bandpass', 760, 0.05, 1.5);
  }

  /** The ox blows through its nose while it waits. */
  private snort(ctx: AudioContext, s: Spot) {
    const c = this.at('wagon', s, 0.7, 'snort');
    if (!c) return;
    const v = ROAD_LEVEL.snort * s.v * rnd(0.7, 1);
    burst(ctx, this.white!, c.to, c.t, 0.34, v, 'bandpass', rnd(420, 540), 0.07, 1.1);
    if (Math.random() < 0.5) burst(ctx, this.white!, c.to, c.t + 0.36, 0.28, v * 0.5, 'bandpass', 380, 0.08, 1.1);
  }

  /**
   * The ox's bell: folded iron, not cast bronze as the town's: a dull hollow note, two partials that do not agree above it,
   * and the clapper's tap. One to three strokes, as the beast sways.
   */
  private bell(ctx: AudioContext, s: Spot) {
    const n = 1 + Math.floor(Math.random() * 3);
    const c = this.at('bell', s, n * 0.62 + 0.5, 'bell');
    if (!c) return;
    const f = 408 * rnd(0.985, 1.015);
    let t = c.t;
    for (let i = 0; i < n; i++) {
      const v = ROAD_LEVEL.bell * s.v * rnd(0.45, 1);
      tone(ctx, c.to, 'triangle', f, f * 0.995, t, 0.5, v, 0.006);
      tone(ctx, c.to, 'sine', f * 1.63, f * 1.62, t, 0.32, v * 0.45, 0.005);
      tone(ctx, c.to, 'sine', f * 2.44, f * 2.43, t, 0.16, v * 0.22, 0.004);
      burst(ctx, this.white!, c.to, t, 0.03, v * 0.3, 'bandpass', 1200, 0.003);
      t += rnd(0.48, 0.7);
    }
  }

  // ------------------------------------------------------------ the fire
  /** One to four dry pops, some of them only ticks. */
  private crackle(ctx: AudioContext, s: Spot) {
    const c = this.at('fire', s, 0.3, 'crackle');
    if (!c) return;
    const n = 1 + Math.floor(Math.random() * 4);
    let t = c.t;
    for (let i = 0; i < n; i++) {
      burst(ctx, this.white!, c.to, t, 0.022, ROAD_LEVEL.crackle * s.v * rnd(0.25, 1), 'highpass', rnd(1500, 2800), 0.002);
      t += rnd(0.02, 0.08);
    }
  }

  /** The flames lean in a breath of air. */
  private flutter(ctx: AudioContext, s: Spot) {
    const long = rnd(0.8, 1.5);
    const c = this.at('fire', s, long, 'flutter');
    if (c) burst(ctx, this.white!, c.to, c.t, long, ROAD_LEVEL.flutter * s.v * rnd(0.5, 1), 'lowpass', rnd(300, 460), long * 0.4);
  }

  /** A log gives way and settles, and sparks go up. */
  private settle(ctx: AudioContext, s: Spot) {
    const c = this.at('fire', s, 0.6, 'settle');
    if (!c) return;
    const v = ROAD_LEVEL.settle * s.v;
    tone(ctx, c.to, 'triangle', 170, 98, c.t, 0.14, v, 0.005);
    burst(ctx, this.white!, c.to, c.t + 0.03, 0.4, v * 0.5, 'bandpass', 1700, 0.05, 0.7);
  }

  // ------------------------------------------------------------ a work
  /** Something is laid: mallet strokes, uneven as an arm is, then it sits. Stone answers high and dry, wood low and round. */
  private strokes(ctx: AudioContext, s: Spot, n: number, wood: boolean) {
    const c = this.at('site', s, n * 0.5 + 0.5, wood ? 'fitting' : 'laying');
    if (!c) return;
    const w = this.white!;
    const vol = (wood ? ROAD_LEVEL.wood : ROAD_LEVEL.stone) * s.v;
    let t = c.t;
    for (let i = 0; i < n; i++) {
      const v = vol * rnd(0.6, 1);
      const j = rnd(0.94, 1.07);
      if (wood) {
        tone(ctx, c.to, 'triangle', 290 * j, 205 * j, t, 0.09, v, 0.003);
        burst(ctx, w, c.to, t, 0.04, v * 0.6, 'bandpass', 950 * j, 0.002, 1.4);
      } else {
        tone(ctx, c.to, 'triangle', 640 * j, 590 * j, t, 0.06, v * 0.7, 0.002);
        burst(ctx, w, c.to, t, 0.035, v, 'bandpass', 1650 * j, 0.002, 1.8);
        tone(ctx, c.to, 'sine', 160 * j, 95 * j, t, 0.07, v * 0.6, 0.003);
      }
      t += rnd(0.34, 0.52);
    }
    // it sits
    tone(ctx, c.to, 'sine', 112, 62, t, 0.2, vol * 1.1, 0.005);
    burst(ctx, w, c.to, t, 0.22, vol * 0.6, 'lowpass', 700, 0.02);
  }
}

export const roadSound = new RoadSound();
