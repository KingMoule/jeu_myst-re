/**
 * The sounds of a hand-drawn town (procedural WebAudio, no files), from what townear.ts says is there: the Rinse, the
 * forge's fire and hammers, the other trades stroke by stroke, the Hearth behind its wall, the gate's leaf, birds,
 * crickets, the lamps catching at dusk and the bell.
 * Every sound has its place: a low-pass for the air and the walls between, then a pan. Three long layers at most (water,
 * fire, room), built when first heard and taken down IDLE_STOP seconds after they fell silent; the strokes share nine
 * channels (`TOWN_CAPS`), so no more than nine sound at once (placed.ts). Away from such a town there is nothing at all. It
 * plays through the effects' master gain and follows "Ambient sounds of
 * the land". Its chances are cosmetic (Math.random), never the game's.
 */
import type { TownPlan } from '../data/towns/types';
import { CRICKET_SECS, chirp, phraseOf, sing, songOf } from './calls';
import { Pace, PlacedSound, type Spot } from './placed';
import { gust } from './scene';
import { burst, filter, rnd, tone, type Out } from './synth';
import { INN_FULL, REACH, TRADES, birdRate, fullness, hearAt, thingsOf, type Job, type TownEar, type Trade } from './townear';

/** Loudness of each sound where it stands (the master volume, 0.6 at first, comes on top). */
export const TOWN_LEVEL = {
  water: 0.05, forge: 0.05, inn: 0.06,
  hammer: 0.043, saw: 0.045, scrape: 0.045, brew: 0.016, chisel: 0.03, pestle: 0.03, keys: 0.008, pot: 0.026,
  cup: 0.011, pop: 0.02, drop: 0.011, bird: 0.02, cricket: 0.011, lamp: 0.035, creak: 0.09, bell: 0.055, door: 0.1, cloth: 0.06,
};
/** Most strokes at once: anvils, birds, the bell (its three strokes are one voice), and all the rest. */
export const TOWN_CAPS = { anvil: 2, bird: 2, bell: 1, small: 4 };

/** How often each trade is heard, plays a second for one at work (three count at most). The smith's own hammer is seen, not timed. */
const TRADE_RATE: Record<Trade, number> = { hammer: 0.4, saw: 0.16, scrape: 0.16, brew: 0.3, chisel: 0.18, pestle: 0.17, keys: 0.04, pot: 0.22 };
/** The bell: three slow strokes. */
export const BELL_STROKES = 3;
const BELL_GAP = 2.9;

const LAYERS = ['water', 'forge', 'inn'] as const;
type LayerKey = (typeof LAYERS)[number];

export class TownSound extends PlacedSound<LayerKey, keyof typeof TOWN_CAPS> {
  private pace = {
    trade: Object.fromEntries(TRADES.map((k) => [k, new Pace()])) as Record<Trade, Pace>,
    cup: new Pace(), pop: new Pace(), drop: new Pace(), bird: new Pace(), cricket: new Pace(), creak: new Pace(), cloth: new Pace(),
  };
  // Hilde's hammer: up again since the last blow, blows left in this heat (below 0: the swings she lets it rest)
  private up = false;
  private heat = 6;
  private spare: Spot = { v: 0, hz: 300, pan: 0 };

  constructor() {
    super(LAYERS, TOWN_CAPS, { bell: 'near' });
  }
  protected make(k: LayerKey, ctx: AudioContext): AudioNode {
    return this[k](ctx);
  }

  /** Each frame: `ear` from scanTown, `wind` the gusts' strength, `out` the effects' output (null: sound off). */
  update(dt: number, ear: TownEar, wind: number, out: Out | null) {
    if (!this.gr && !ear.on) return;
    const on = this.begin(out, ear.on);
    if (!on) {
      // (what is not heard now is not heard late)
      ear.ring = false;
      ear.lit.length = ear.doorN = 0;
    }
    if (!this.gr) return;
    this.layer('water', on ? TOWN_LEVEL.water * ear.water.v * (ear.rain ? 1.5 : 1) : 0, ear.water);
    this.layer('forge', on ? TOWN_LEVEL.forge * ear.forge.v : 0, ear.forge);
    this.layer('inn', on ? TOWN_LEVEL.inn * ear.inn.v * ear.supper * fullness(ear.guests, INN_FULL) : 0, ear.inn);
    if (on) this.strokes(this.gr.ctx, ear, wind, Math.min(dt, 0.1));
    else this.rest();
  }

  // ------------------------------------------------------------ what is due
  private strokes(ctx: AudioContext, ear: TownEar, wind: number, dt: number) {
    const P = this.pace;
    for (const k of TRADES) {
      const j = ear.jobs[k];
      if (j.n && P.trade[k].due(TRADE_RATE[k] * Math.min(3, j.n) * dt)) this.trade(ctx, k, j);
    }
    if (ear.smith) this.smith(ctx, ear.smith.swing, ear.jobs.hammer.at);
    if (ear.forge.v > 0 && P.pop.due(1.1 * dt)) this.pop(ctx, ear.forge);
    if (ear.inn.v > 0 && P.cup.due(0.09 * Math.min(6, ear.guests) * ear.supper * dt)) this.cup(ctx, ear.inn);
    if (ear.water.v > 0 && P.drop.due((ear.rain ? 2.2 : 1.3) * dt)) this.drop(ctx, ear.water);
    if (ear.gate.v > 0 && P.creak.due(ear.creak * (0.4 + 2.5 * gust(wind)) * dt)) this.creak(ctx, ear.gate);
    // (what hangs is wet in the rain, stiff in the snow: it does not snap)
    if (ear.cloth.v > 0 && !ear.rain && !ear.snow && P.cloth.due(0.45 * gust(wind) ** 1.5 * dt)) this.cloth(ctx, ear.cloth, gust(wind));
    for (; ear.doorN > 0; ear.doorN--) {
      const d = ear.doors[ear.doorN - 1];
      this.door(ctx, hearAt(ear, d.x, d.y, REACH.door, this.spare), d.shut);
    }
    if (ear.town && ear.inside) {
      if (P.bird.due(birdRate(ear.phase, ear.rain, ear.snow) * dt)) this.bird(ctx, ear, ear.town.plan);
      if (ear.green.v > 0 && !ear.rain && !ear.snow && P.cricket.due(0.6 * Math.max(0, ear.night - 0.3) * dt)) this.cricket(ctx, ear.green);
    }
    if (ear.ring) {
      ear.ring = false;
      const at = ear.town && thingsOf(ear.town.plan).bell;
      if (at) this.bell(ctx, hearAt(ear, at[0] + 0.5, at[1] + 0.5, REACH.bell, this.spare));
    }
    if (ear.lit.length) {
      let after = 0;
      for (const i of ear.lit) {
        const l = ear.town!.plan.lamps[i];
        if (this.lamp(ctx, hearAt(ear, l[0] + 0.5, l[1] + 0.5, REACH.lamp, this.spare), after)) after += rnd(0.25, 0.6);
      }
      ear.lit.length = 0;
    }
  }

  /** Hilde's hammer falls when the one in her hand does: a heat of six to eleven blows, then a few that only rest on the anvil. */
  private smith(ctx: AudioContext, swing: number, s: Spot) {
    if (swing < 0.3) this.up = true;
    if (!this.up || swing < 0.93) return;
    this.up = false;
    if (this.heat === 0) this.heat = -3 - Math.floor(Math.random() * 5);
    if (this.heat > 0) this.anvil(ctx, s, this.heat-- % 4 === 1 ? 0.45 : rnd(0.85, 1), 1180);
    else {
      if (Math.random() < 0.5) this.anvil(ctx, s, 0.16, 1180);
      if (++this.heat === 0) this.heat = 6 + Math.floor(Math.random() * 6);
    }
  }

  // ------------------------------------------------------------ the layers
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
  /** An anvil: two partials that do not agree, the thud of the block under them, and sometimes the hammer's little bounce. */
  private anvil(ctx: AudioContext, s: Spot, force: number, hz: number) {
    const c = this.at('anvil', s, 0.75, 'hammer');
    if (!c) return;
    const v = TOWN_LEVEL.hammer * s.v * force;
    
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

  private trade(ctx: AudioContext, k: Trade, j: Job) {
    const s = j.at;
    if (k === 'hammer') return this.anvil(ctx, s, rnd(0.55, 0.85), 1040);
    
    const w = this.white!;
    const vol = TOWN_LEVEL[k] * s.v;
    const n = { saw: 4, scrape: 2, brew: 5, chisel: 4, pestle: 3, keys: 4, pot: 4 }[k] + Math.floor(Math.random() * 3);
    const gap = { saw: 0.36, scrape: 0.7, brew: 0.09, chisel: 0.29, pestle: 0.42, keys: 0.075, pot: 0.13 }[k];
    const c = this.at('small', s, n * gap * 1.1 + 0.5, k);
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
  private pop(ctx: AudioContext, s: Spot) {
    const c = this.at('small', s, 0.16, 'pop');
    if (!c) return;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) burst(ctx, this.white!, c.to, c.t + i * rnd(0.025, 0.05), 0.022, TOWN_LEVEL.pop * s.v * rnd(0.5, 1), 'highpass', rnd(1800, 3000), 0.002);
  }

  /** Two cups, or a cup set down. */
  private cup(ctx: AudioContext, s: Spot) {
    const c = this.at('small', s, 0.25, 'cup');
    if (!c) return;
    const v = TOWN_LEVEL.cup * s.v;
    const f = rnd(1250, 1900);
    tone(ctx, c.to, 'triangle', f, f * 0.99, c.t, 0.1, v, 0.003);
    if (Math.random() < 0.5) tone(ctx, c.to, 'triangle', f * 1.27, f * 1.26, c.t + rnd(0.02, 0.09), 0.09, v * 0.7, 0.003);
    else tone(ctx, c.to, 'sine', 210, 150, c.t, 0.08, v * 1.6, 0.004);
  }

  /** A drop falling back into the Rinse. */
  private drop(ctx: AudioContext, s: Spot) {
    const c = this.at('small', s, 0.1, 'drop');
    if (!c) return;
    const f = rnd(620, 1250);
    tone(ctx, c.to, 'sine', f, f * rnd(1.25, 1.6), c.t, 0.055, TOWN_LEVEL.drop * s.v * rnd(0.4, 1), 0.006);
  }

  private bird(ctx: AudioContext, ear: TownEar, plan: TownPlan) {
    const { trees } = thingsOf(plan);
    if (!trees.length) return;
    const i = Math.floor(Math.random() * trees.length);
    const s = hearAt(ear, trees[i][0] + 0.5, trees[i][1] + 0.5, REACH.bird, this.spare);
    const { kind, hz } = songOf(i);
    const { n, secs } = phraseOf(kind);
    const c = this.at('bird', s, secs, 'bird');
    if (c) sing(ctx, c.to, c.t, kind, hz, n, TOWN_LEVEL.bird * s.v * rnd(0.6, 1));
  }

  private cricket(ctx: AudioContext, s: Spot) {
    const c = this.at('small', s, CRICKET_SECS, 'cricket');
    if (c) chirp(ctx, c.to, c.t, TOWN_LEVEL.cricket * s.v);
  }

  /** A lamp catches: the striker's tick, then a soft breath of flame. */
  private lamp(ctx: AudioContext, s: Spot, after: number): boolean {
    const c = this.at('small', s, 0.55, 'lamp', after);
    if (!c) return false;
    const v = TOWN_LEVEL.lamp * s.v;
    burst(ctx, this.white!, c.to, c.t, 0.03, v * 0.5, 'bandpass', 2600, 0.003);
    burst(ctx, this.white!, c.to, c.t + 0.14, 0.36, v, 'lowpass', rnd(650, 900), 0.07);
    return true;
  }

  /** A door: the latch lifts and the boards swing free; or they come home in the frame, and the latch falls. */
  private door(ctx: AudioContext, s: Spot, shut: boolean) {
    const c = this.at('small', s, 0.6, 'door');
    if (!c) return;
    const w = this.white!;
    const v = TOWN_LEVEL.door * s.v * rnd(0.75, 1);
    const j = rnd(0.9, 1.1);
    const latch = (t: number, k: number) => {
      burst(ctx, w, c.to, t, 0.022, v * k, 'bandpass', 1700 * j, 0.002, 2.5);
      tone(ctx, c.to, 'triangle', 520 * j, 430 * j, t, 0.035, v * 0.4 * k, 0.002);
    };
    const boards = (t: number, k: number) => {
      tone(ctx, c.to, 'triangle', 138 * j, 82 * j, t, 0.13, v * k, 0.004);
      burst(ctx, w, c.to, t, 0.08, v * 0.5 * k, 'lowpass', 520, 0.004);
    };
    if (shut) boards(c.t, 1), latch(c.t + rnd(0.1, 0.18), 0.6);
    else latch(c.t, 0.8), boards(c.t + rnd(0.07, 0.12), 0.45), burst(ctx, w, c.to, c.t + 0.12, 0.3, v * 0.25, 'bandpass', 640, 0.13, 3);
  }

  /** Cloth in a gust: it fills, then snaps two or three times. */
  private cloth(ctx: AudioContext, s: Spot, g: number) {
    const n = 2 + Math.floor(Math.random() * 2);
    const c = this.at('small', s, 0.35 + n * 0.14, 'cloth');
    if (!c) return;
    const w = this.white!;
    const v = TOWN_LEVEL.cloth * s.v * (0.5 + 0.5 * g);
    burst(ctx, w, c.to, c.t, 0.3, v * 0.6, 'lowpass', 480, 0.16);
    let t = c.t + 0.2;
    for (let i = 0; i < n; i++) {
      burst(ctx, w, c.to, t, 0.07, v * rnd(0.6, 1), 'bandpass', rnd(620, 1050), 0.012, 0.9);
      t += rnd(0.09, 0.16);
    }
  }

  /** The leaf on its bad hinge: a low rasp that slides and catches, and now and then the wood coming to rest. */
  private creak(ctx: AudioContext, s: Spot) {
    const long = rnd(0.7, 1.3);
    const c = this.at('small', s, long + 0.25, 'creak');
    if (!c) return;
    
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
  private bell(ctx: AudioContext, s: Spot) {
    const c = this.at('bell', s, BELL_STROKES * BELL_GAP + 4, 'bell');
    if (!c) return;
    c.t += 0.05;
    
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
